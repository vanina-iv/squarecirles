import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { bodyLimit } from 'hono/body-limit'
import { all, get, id, run, tx } from './db.ts'
import { auth, need, user } from './auth.ts'
import { billing, prices, stripe } from './billing.ts'
import { canCreate, events, invite, people, rituals, smart } from './events.ts'
import { COLORS, DISTANCES, FREE } from './shared.ts'
import { body, fail, json, ORIGIN, ORIGINS, PROD, str, strs } from './util.ts'

export const app = new Hono()
app.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ error: e.message || 'Something went wrong.' }, e.status)
  console.error(e); return c.json({ error: 'Something went wrong on our side. Try again.' }, 500)
})
app.use('/api/*', bodyLimit({ maxSize: 200_000, onError: () => fail('That’s too big to send.', 413) }))
app.use('/api/*', async (c, next) => {
  c.header('cache-control', 'no-store'); c.header('x-content-type-options', 'nosniff')
  // Only same-origin pages may change anything. Stripe signs its calls and Apple posts back with a state cookie.
  const exempt = c.req.path === '/api/billing/webhook' || c.req.path === '/api/auth/oauth/apple/callback'
  if (!exempt && !['GET', 'HEAD'].includes(c.req.method)) {
    const o = c.req.header('origin')
    if (o && !ORIGINS.includes(o) && (PROD || !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(o))) fail('That request came from somewhere unexpected.', 403)
    if (!o && c.req.header('sec-fetch-site') && c.req.header('sec-fetch-site') !== 'same-origin') fail('That request came from somewhere unexpected.', 403)
  }
  await next()
})
app.route('/api/auth', auth); app.route('/api/billing', billing); app.route('/api/events', events); app.route('/api/invite', invite)

const me = (u: any) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, style: json(u.style), onboarded: !!u.onboarded, plan: u.plan, trialUsed: !!u.trial_used, credits: u.credits, smart: smart(u), canCreate: canCreate(u), prices })
const circles = (uid: string) => all('SELECT id,name,color FROM circles WHERE user_id=? ORDER BY created_at,rowid', uid)
const state = (u: any) => ({ me: me(u), circles: circles(u.id), people: people(u.id), rituals: rituals(u.id), favorites: all('SELECT * FROM favorites WHERE user_id=?', u.id).map(f => ({ id: f.id, name: f.name, contactIds: json(f.contact_ids) })) })
const fresh = (u: any) => get('SELECT * FROM users WHERE id=?', u.id)
app.get('/api/state', c => { const u = user(c); return c.json(u ? state(u) : null) })
app.patch('/api/me', async c => {
  const u = need(c), b = await body(c)
  if (b.name !== undefined) run('UPDATE users SET name=? WHERE id=?', str(b.name, 60, 'Your name'), u.id)
  if (b.style && typeof b.style === 'object') { const s: any = {}; for (const k of ['type', 'vibe', 'size', 'when', 'bold']) if (b.style[k] !== undefined) s[k] = str(String(b.style[k]), 20); run('UPDATE users SET style=? WHERE id=?', JSON.stringify(s), u.id) }
  if (b.onboarded === true) run('UPDATE users SET onboarded=1 WHERE id=?', u.id)
  return c.json(state(fresh(u)))
})
app.delete('/api/me', async c => {
  const u = need(c)
  if (u.stripe_subscription) { if (!stripe) return fail('Cancel your subscription first.', 409); await stripe.subscriptions.cancel(u.stripe_subscription) }
  run('DELETE FROM users WHERE id=?', u.id); return c.json({ ok: true })
})
const addCircle = (uid: string, name: string) => {
  const dup = get('SELECT id FROM circles WHERE user_id=? AND name=? COLLATE NOCASE', uid, name); if (dup) return dup.id as string
  const used = circles(uid); if (used.length >= 30) fail('Thirty circles is plenty. Remove one first.')
  const free = COLORS.findIndex((_, i) => !used.some(c => c.color === i)), n = id()
  run('INSERT INTO circles VALUES (?,?,?,?,?)', n, uid, name, free >= 0 ? free : used.length % COLORS.length, Date.now()); return n
}
const addPerson = (uid: string, name: string, cs: string[]) => {
  if (get('SELECT COUNT(*) n FROM contacts WHERE user_id=?', uid)!.n >= 500) fail('Your address book is full.')
  const n = id(); run('INSERT INTO contacts (id,user_id,name,created_at) VALUES (?,?,?,?)', n, uid, name, Date.now()); for (const c of cs) run('INSERT INTO contact_circles VALUES (?,?)', n, c); return n
}
const ownCircles = (uid: string, v: unknown) => { const ok = new Set(circles(uid).map(c => c.id)); return strs(v, 30, 40).filter(c => ok.has(c)) }
/** Splits "Ana, Ben and friends" style input: commas and new lines separate people. */
const names = (v: unknown) => [...new Set(str(v, 3000).split(/[,\n;]+/).map(s => s.trim().slice(0, 60)).filter(Boolean))].slice(0, 60)
app.post('/api/circles', async c => {
  const u = need(c), b = await body(c)
  tx(() => { const cid = addCircle(u.id, str(b.name, 40, 'The circle name')); for (const n of names(b.people)) addPerson(u.id, n, [cid]) })
  return c.json(state(fresh(u)))
})
app.patch('/api/circles/:id', async c => { const u = need(c); run('UPDATE circles SET name=? WHERE id=? AND user_id=?', str((await body(c)).name, 40, 'The circle name'), c.req.param('id'), u.id); return c.json(state(u)) })
app.delete('/api/circles/:id', c => { const u = need(c); run('DELETE FROM circles WHERE id=? AND user_id=?', c.req.param('id'), u.id); return c.json(state(u)) })
app.post('/api/people', async c => {
  const u = need(c), b = await body(c), cs = ownCircles(u.id, b.circles), list = names(b.names)
  if (!list.length) return fail('Type at least one name.'); if (!cs.length) return fail('Pick a circle for them.')
  const ids = tx(() => list.map(n => addPerson(u.id, n, cs))); return c.json({ ...state(u), added: ids })
})
app.patch('/api/people/:id', async c => {
  const u = need(c), b = await body(c), pid = c.req.param('id')
  if (!get('SELECT 1 FROM contacts WHERE id=? AND user_id=?', pid, u.id)) return fail('We couldn’t find that friend.', 404)
  tx(() => {
    const set = (col: string, v: any) => run(`UPDATE contacts SET ${col}=? WHERE id=?`, v, pid)
    if (b.name !== undefined) set('name', str(b.name, 60, 'Their name'))
    if (b.notes !== undefined) set('notes', str(b.notes, 1000))
    if (b.distance !== undefined) set('distance', Object.hasOwn(DISTANCES, b.distance) ? b.distance : '')
    for (const k of ['interests', 'vibes', 'dietary'] as const) if (b[k] !== undefined) set(k, JSON.stringify(strs(b[k])))
    if (b.free !== undefined) set('free', JSON.stringify(strs(b.free).filter(x => Object.hasOwn(FREE, x))))
    if (b.photo !== undefined) { if (b.photo !== null && !(typeof b.photo === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.photo) && b.photo.length < 80_000)) fail('That photo didn’t work. Try another one.'); set('photo', b.photo) }
    if (b.circles !== undefined) { const cs = ownCircles(u.id, b.circles); if (!cs.length) fail('Everyone needs at least one circle.'); run('DELETE FROM contact_circles WHERE contact_id=?', pid); for (const x of cs) run('INSERT INTO contact_circles VALUES (?,?)', pid, x) }
    if (b.apart !== undefined) {
      const ok = new Set(all('SELECT id FROM contacts WHERE user_id=?', u.id).map(x => x.id)); run('DELETE FROM apart WHERE a=? OR b=?', pid, pid)
      for (const o of strs(b.apart, 50, 40)) if (ok.has(o) && o !== pid) run('INSERT OR IGNORE INTO apart VALUES (?,?)', ...[pid, o].sort())
    }
  })
  return c.json(state(u))
})
app.delete('/api/people/:id', c => { const u = need(c); run('DELETE FROM contacts WHERE id=? AND user_id=?', c.req.param('id'), u.id); return c.json(state(u)) })
app.post('/api/favorites', async c => {
  const u = need(c), b = await body(c), ok = new Set(people(u.id).map(p => p.id)), ids = strs(b.contactIds, 8, 40).filter(x => ok.has(x))
  if (ids.length < 2) return fail('A favorite mix needs at least two friends.')
  if (!all('SELECT contact_ids FROM favorites WHERE user_id=?', u.id).some(f => (json(f.contact_ids) as string[]).slice().sort().join() === ids.slice().sort().join())) run('INSERT INTO favorites VALUES (?,?,?,?)', id(), u.id, str(b.name, 60, 'The name'), JSON.stringify(ids))
  return c.json(state(u))
})
app.delete('/api/favorites/:id', c => { const u = need(c); run('DELETE FROM favorites WHERE id=? AND user_id=?', c.req.param('id'), u.id); return c.json(state(u)) })
app.all('/api/*', () => fail('Nothing here.', 404))

const esc = (s: string) => s.replace(/[&<>"']/g, x => `&#${x.charCodeAt(0)};`)
/** Gives invite links a friendly preview in WhatsApp, iMessage and friends. */
export function page(html: string, path: string) {
  const t = path.match(/^\/i\/([\w-]+)/)?.[1], e = t ? get('SELECT e.title,u.name FROM guests g JOIN events e ON e.id=g.event_id JOIN users u ON u.id=e.user_id WHERE g.token=?', t) : null
  const title = e ? `${e.name.split(' ')[0] || 'A friend'} saved you a seat` : 'Square Circles. Mix your worlds.'
  const desc = e ? `${e.title}. Small group, big chemistry. Tap to see who’s coming.` : 'Small hangouts that bring your favorite people together.'
  return html.replace('<!--og-->', () => `<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="${ORIGIN}/logo.png">${t ? '<meta name="robots" content="noindex">' : ''}`)
}
