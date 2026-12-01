process.env.TRUST_PROXY = '1'; process.env.DATABASE_PATH = ':memory:'; process.env.STRIPE_SECRET_KEY = 'sk_test_x'; process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
import test from 'node:test'
import assert from 'node:assert/strict'
const { app, page } = await import('./app.ts'); const { get, run } = await import('./db.ts'); const { stripe } = await import('./billing.ts'); const { nextDate } = await import('./util.ts')

const call = async (cookie: string, method: string, path: string, b?: any, headers: any = {}) => {
  const r = await app.request('/api' + path, { method, headers: { 'content-type': 'application/json', cookie, 'x-forwarded-for': 'test-' + n, ...headers }, body: b === undefined ? undefined : JSON.stringify(b) })
  return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() as any : await r.text(), cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' }
}
let n = 0
async function host() {
  const identifier = `h${++n}@example.com`, code = (await call('', 'POST', '/auth/code', { identifier })).body.devCode
  const ck = (await call('', 'POST', '/auth/verify', { identifier, code })).cookie
  await call(ck, 'PATCH', '/me', { name: 'Vee Test' })
  await call(ck, 'POST', '/circles', { name: 'Work', people: 'Ana, Ben, Cy, Dot' })
  const s = (await call(ck, 'POST', '/circles', { name: 'Gym', people: 'Eli\nFay\nGus' })).body
  const p = (x: string) => s.people.find((y: any) => y.name === x).id, [work, gym] = s.circles.map((c: any) => c.id)
  const soon = new Date(Date.now() + 5 * 864e5).toISOString()
  const draft = { type: 'dinner', vibe: 'fun', size: 4, dates: [soon], tz: 'Europe/London', venueMode: 'host', venue: 'Bistro', seats: { [p('Ana')]: work, [p('Ben')]: work, [p('Eli')]: gym, [p('Fay')]: gym } }
  return { ck, p, work, gym, draft, soon, identifier, uid: s.me.id }
}
const tokens = (e: any) => e.guests.map((g: any) => g.link.split('/i/')[1])
async function made(over: any = {}) { const h = await host(), r = await call(h.ck, 'POST', '/events', { ...h.draft, ...over }); assert.equal(r.status, 200, JSON.stringify(r.body)); const e = (await call(h.ck, 'GET', '/events/' + r.body.id)).body; return { ...h, e, t: tokens(e) } }
const past = (id: string) => run('UPDATE events SET starts_at=? WHERE id=?', new Date(Date.now() - 864e5).toISOString(), id)

test('wrong codes lock out after five tries', async () => {
  const identifier = 'lock@example.com', code = (await call('', 'POST', '/auth/code', { identifier })).body.devCode, bad = code === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i++) assert.equal((await call('', 'POST', '/auth/verify', { identifier, code: bad })).status, 400)
  assert.equal((await call('', 'POST', '/auth/verify', { identifier, code })).status, 400)
})
test('codes work once', async () => { const identifier = 'once@example.com', code = (await call('', 'POST', '/auth/code', { identifier })).body.devCode; assert.equal((await call('', 'POST', '/auth/verify', { identifier, code })).status, 200); assert.equal((await call('', 'POST', '/auth/verify', { identifier, code })).status, 400) })
test('signed-out people cannot reach host data', async () => { for (const p of ['/events', '/events/x']) assert.equal((await call('', 'GET', p)).status, 401) })
test('cross-site writes are refused', async () => { const h = await host(); assert.equal((await call(h.ck, 'PATCH', '/me', { name: 'x' }, { origin: 'https://evil.example' })).status, 403) })
test('hosts cannot touch each other’s things', async () => {
  const a = await made(), b = await host()
  assert.equal((await call(b.ck, 'GET', '/events/' + a.e.id)).status, 404)
  assert.equal((await call(b.ck, 'PATCH', '/people/' + a.p('Ana'), { name: 'x' })).status, 404)
  await call(b.ck, 'DELETE', '/circles/' + a.work); assert.ok(get('SELECT 1 FROM circles WHERE id=?', a.work))
  assert.equal((await call(b.ck, 'POST', '/events', { ...a.draft })).status, 409)
})
test('one free hangout, then the paywall, then a credit', async () => {
  const h = await made(); assert.equal((await call(h.ck, 'POST', '/events', h.draft)).status, 402)
  run('UPDATE users SET credits=1 WHERE id=?', h.uid)
  assert.equal((await call(h.ck, 'POST', '/events', h.draft)).status, 200); assert.equal((await call(h.ck, 'POST', '/events', h.draft)).status, 402)
})
test('an invalid table does not use up the free hangout', async () => {
  const h = await host(), seats = { [h.p('Ana')]: h.work, [h.p('Ben')]: h.work, [h.p('Cy')]: h.work, [h.p('Dot')]: h.work }
  assert.equal((await call(h.ck, 'POST', '/events', { ...h.draft, seats })).status, 400)
  assert.equal(get('SELECT trial_used t FROM users WHERE id=?', h.uid)!.t, 0)
})
test('keep-apart is enforced when creating', async () => { const h = await host(); await call(h.ck, 'PATCH', '/people/' + h.p('Ana'), { apart: [h.p('Eli')] }); assert.equal((await call(h.ck, 'POST', '/events', h.draft)).status, 400) })
test('keep-apart survives re-saving the other person', async () => { const h = await host(); await call(h.ck, 'PATCH', '/people/' + h.p('Ana'), { apart: [h.p('Eli')] }); const s = (await call(h.ck, 'PATCH', '/people/' + h.p('Eli'), { notes: 'x' })).body; assert.deepEqual(s.people.find((p: any) => p.name === 'Eli').apart, [h.p('Ana')]) })
test('guests see the table but nothing private', async () => {
  const h = await made(); await call('', 'POST', `/invite/${h.t[0]}/rsvp`, { status: 'yes', dietary: ['vegan'] })
  const raw = JSON.stringify((await call('', 'GET', '/invite/' + h.t[1])).body)
  for (const s of ['vegan', '/i/', 'contactId', '"why"', h.identifier]) assert.ok(!raw.includes(s), 'leaks ' + s)
  for (const s of ['Ana', 'Eli', 'Work', 'Gym', 'Vee']) assert.ok(raw.includes(s), 'missing ' + s)
})
test('RSVP flows to the host', async () => { const h = await made(); await call('', 'POST', `/invite/${h.t[0]}/rsvp`, { status: 'maybe' }); assert.equal((await call(h.ck, 'GET', '/events/' + h.e.id)).body.guests[0].status, 'maybe') })
test('chat is for people who are coming', async () => {
  const h = await made(), m = { kind: 'text', body: 'hi' }
  assert.equal((await call('', 'POST', `/invite/${h.t[0]}/chat`, m)).status, 403)
  await call('', 'POST', `/invite/${h.t[0]}/rsvp`, { status: 'yes' }); await call('', 'POST', `/invite/${h.t[0]}/chat`, m); await call('', 'POST', `/invite/${h.t[0]}/chat`, { kind: 'late', minutes: 10 })
  const log = (await call(h.ck, 'GET', `/events/${h.e.id}/chat`)).body; assert.deepEqual(log.map((x: any) => [x.kind, x.body, x.name]), [['text', 'hi', 'Ana'], ['late', '10', 'Ana']])
  const r = async () => (await call(h.ck, 'POST', `/events/${h.e.id}/chat/${log[0].id}/react`, { emoji: '❤️' })).body[0].reactions.length
  assert.equal(await r(), 1); assert.equal(await r(), 0)
})
test('date polls: vote, unvote, lock in, close', async () => {
  const h0 = await host(), later = new Date(Date.now() + 9 * 864e5).toISOString(), h = await made({ dates: [h0.soon, later] }), o = h.e.dates[1].id
  assert.equal(h.e.startsAt, null); const v = async () => (await call('', 'POST', `/invite/${h.t[0]}/vote`, { optionId: o }))
  assert.equal((await v()).body.dates[1].votes, 1); assert.equal((await v()).body.dates[1].votes, 0)
  await call(h.ck, 'PATCH', '/events/' + h.e.id, { startsAt: later }); assert.equal((await v()).status, 409)
})
test('venue votes', async () => { const h = await made({ venueMode: 'vote', venues: ['A place', 'B place'] }); const r = await call('', 'POST', `/invite/${h.t[0]}/vote`, { optionId: h.e.venues[0].id }); assert.equal(r.body.venues[0].votes, 1) })
test('a decline can be filled, and the seat does not come back', async () => {
  const h = await made(); await call('', 'POST', `/invite/${h.t[0]}/rsvp`, { status: 'no' })
  const s = (await call(h.ck, 'GET', `/events/${h.e.id}/swap`)).body; assert.ok(['Cy', 'Dot', 'Gus'].includes(s.name))
  assert.equal((await call(h.ck, 'POST', `/events/${h.e.id}/swap`, { contactId: s.id })).status, 200)
  assert.equal((await call('', 'POST', `/invite/${h.t[0]}/rsvp`, { status: 'yes' })).status, 409)
  assert.equal((await call(h.ck, 'POST', `/events/${h.e.id}/swap`, { contactId: h.p('Dot') })).status, 409)
})
test('feedback only afterwards, only from people who came, and it stays private', async () => {
  const h = await made(); for (const t of h.t.slice(0, 3)) await call('', 'POST', `/invite/${t}/rsvp`, { status: 'yes' })
  const f = { rating: 5, again: 'yes', clicked: [h.e.guests[2].id, 'bogus', h.e.guests[0].id] }
  assert.equal((await call('', 'POST', `/invite/${h.t[0]}/feedback`, f)).status, 409); past(h.e.id)
  assert.equal((await call('', 'POST', `/invite/${h.t[3]}/feedback`, f)).status, 403)
  const r = await call('', 'POST', `/invite/${h.t[0]}/feedback`, f); assert.deepEqual(r.body.feedback.clicked, [h.e.guests[2].id])
  assert.equal((await call(h.ck, 'GET', '/events/' + h.e.id)).body.feedback, null)
  assert.equal((await call('', 'POST', `/invite/${h.t[0]}/rsvp`, { status: 'no' })).status, 409)
})
test('cancelled hangouts are closed', async () => { const h = await made(); await call(h.ck, 'PATCH', '/events/' + h.e.id, { cancel: true }); assert.equal((await call('', 'POST', `/invite/${h.t[0]}/rsvp`, { status: 'yes' })).status, 409) })
test('rituals are premium and roll forward', async () => {
  const h = await made(); assert.equal((await call(h.ck, 'POST', `/events/${h.e.id}/ritual`, { cadence: 'weekly' })).status, 402)
  run(`UPDATE users SET plan='premium' WHERE id=?`, h.uid); const r = (await call(h.ck, 'POST', `/events/${h.e.id}/ritual`, { cadence: 'weekly' })).body
  const n = await call(h.ck, 'POST', `/events/rituals/${r.ritual.id}/next`); assert.equal(n.status, 200, JSON.stringify(n.body))
  const e2 = (await call(h.ck, 'GET', '/events/' + n.body.id)).body; assert.equal(e2.startsAt, r.ritual.nextAt); assert.equal(e2.guests.length, 4); assert.ok(e2.ritual.nextAt > e2.startsAt)
})
test('ritual dates keep their local time and month-end', () => {
  assert.equal(nextDate('2027-03-25T19:30:00.000Z', 'weekly', 'Europe/London', 25), '2027-04-01T18:30:00.000Z')
  const feb = nextDate('2027-01-31T19:30:00.000Z', 'monthly', 'Europe/London', 31); assert.equal(feb, '2027-02-28T19:30:00.000Z')
  assert.equal(nextDate(feb, 'monthly', 'Europe/London', 31), '2027-03-31T18:30:00.000Z')
})
test('suggestions: ranked with reasons on trial, plain after', async () => {
  const h = await host(), q = { quotas: { [h.work]: 2, [h.gym]: 2 }, vibe: 'fun', type: 'dinner', tz: 'UTC' }
  const a = (await call(h.ck, 'POST', '/events/suggest', q)).body; assert.equal(a.picks.length, 3)
  run('UPDATE users SET trial_used=1 WHERE id=?', h.uid); const b = (await call(h.ck, 'POST', '/events/suggest', q)).body; assert.equal(b.locked, true); assert.equal(b.picks.length, 1)
  await call(h.ck, 'POST', '/events', h.draft)
})
test('deleting a contact keeps past guest lists intact', async () => { const h = await made(); await call(h.ck, 'DELETE', '/people/' + h.p('Ana')); assert.equal((await call(h.ck, 'GET', '/events/' + h.e.id)).body.guests.length, 4) })
test('calendar file', async () => { const h = await made({ title: 'Supper; club' }); const r = await call('', 'GET', `/invite/${h.t[0]}/ics`); assert.ok(r.body.includes('SUMMARY:Supper'+String.fromCharCode(92)+'; club with Vee')) })
test('link previews escape names', async () => { const h = await made({ title: '<script>x' }); assert.ok(!page('<!--og-->', '/i/' + h.t[0]).includes('<script>')) })
test('photos must be small jpegs', async () => { const h = await host(); for (const photo of ['data:image/svg+xml;base64,AAAA', 'javascript:1', 'https://x.example/a.jpg']) assert.equal((await call(h.ck, 'PATCH', '/people/' + h.p('Ana'), { photo })).status, 400) })

const hook = async (e: any, secret = 'whsec_test') => { const payload = JSON.stringify(e); return (await app.request('/api/billing/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': await stripe!.webhooks.generateTestHeaderStringAsync({ payload, secret }) } })).status }
test('stripe: signature, credits once, unpaid ignored', async () => {
  const h = await host(), credits = () => get('SELECT credits c FROM users WHERE id=?', h.uid)!.c
  const e = { id: 'evt_1', object: 'event', type: 'checkout.session.completed', data: { object: { payment_status: 'paid', metadata: { user: h.uid, kind: 'event' } } } }
  assert.equal(await hook(e, 'whsec_wrong'), 400); assert.equal(credits(), 0)
  assert.equal(await hook(e), 200); assert.equal(await hook(e), 200); assert.equal(credits(), 1)
  await hook({ ...e, id: 'evt_2', data: { object: { ...e.data.object, payment_status: 'unpaid' } } }); assert.equal(credits(), 1)
})
test('stripe: subscription on, stale cancel ignored, real cancel off', async () => {
  const h = await host(); run('UPDATE users SET stripe_customer=? WHERE id=?', 'cus_1', h.uid)
  const ev = (id: string, type: string, sub: string, status: string) => hook({ id, object: 'event', type: 'customer.subscription.' + type, data: { object: { id: sub, customer: 'cus_1', status } } }), plan = () => get('SELECT plan p FROM users WHERE id=?', h.uid)!.p
  await ev('s1', 'created', 'sub_new', 'active'); assert.equal(plan(), 'premium')
  await ev('s2', 'deleted', 'sub_old', 'canceled'); assert.equal(plan(), 'premium')
  await ev('s3', 'deleted', 'sub_new', 'canceled'); assert.equal(plan(), 'free')
})
