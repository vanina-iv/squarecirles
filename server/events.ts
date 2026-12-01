import { randomBytes } from 'node:crypto'
import { Hono, type Context } from 'hono'
import { all, get, id, run, tx } from './db.ts'
import { need } from './auth.ts'
import { replacement, pair, suggest, type MatchInput, type Person } from './match.ts'
import { CADENCE, EMOJI, SIZES, slotOf, TYPES, VIBES, TEMPLATES, type EventType, type Vibe } from './shared.ts'
import { body, date, fail, json, limit, ip, nextDate, oneOf, ORIGIN, str, strs, tz, wallDay } from './util.ts'

const AFTER = 2 * 36e5
const first = (s: string) => s.split(' ')[0]
export const over = (e: any) => e.status === 'live' && e.starts_at && Date.parse(e.starts_at) + AFTER < Date.now()
export const smart = (u: any) => u.plan === 'premium' || !u.trial_used
export const canCreate = (u: any) => u.plan === 'premium' || !u.trial_used || u.credits > 0

export function people(uid: string): (Person & { photo: string | null; notes: string; apart: string[] })[] {
  const cc = all('SELECT cc.* FROM contact_circles cc JOIN contacts c ON c.id=cc.contact_id WHERE c.user_id=?', uid)
  const ap = all('SELECT a.* FROM apart a JOIN contacts c ON c.id=a.a WHERE c.user_id=?', uid)
  return all('SELECT * FROM contacts WHERE user_id=? ORDER BY name COLLATE NOCASE', uid).map(c => ({
    id: c.id, name: c.name, photo: c.photo, notes: c.notes, distance: c.distance, interests: json(c.interests), vibes: json(c.vibes), dietary: json(c.dietary), free: json(c.free),
    circles: cc.filter(x => x.contact_id === c.id).map(x => x.circle_id), apart: ap.flatMap(x => x.a === c.id ? [x.b] : x.b === c.id ? [x.a] : []),
  }))
}
/** Turns past hangouts and private feedback into what the matcher needs. */
export function history(uid: string) {
  const affinity = new Map<string, number>(), metBefore = new Set<string>(), goodTogether = new Set<string>(), apart = new Set<string>()
  for (const x of all('SELECT a.* FROM apart a JOIN contacts c ON c.id=a.a WHERE c.user_id=?', uid)) apart.add(pair(x.a, x.b))
  for (const e of all('SELECT * FROM events WHERE user_id=?', uid).filter(over)) {
    const came = all(`SELECT * FROM guests WHERE event_id=? AND status='yes' AND contact_id IS NOT NULL`, e.id), fb = all('SELECT * FROM feedback WHERE event_id=?', e.id)
    const loved = (fb.find(f => f.author === 'host')?.rating ?? 0) >= 4
    for (let i = 0; i < came.length; i++) for (let j = i + 1; j < came.length; j++) { const k = pair(came[i].contact_id, came[j].contact_id); metBefore.add(k); if (loved) goodTogether.add(k) }
    for (const f of fb) {
      const me = came.find(g => g.id === f.author); if (!me) continue
      const clicked: string[] = json(f.clicked)
      for (const g of came) if (g !== me) { const k = pair(me.contact_id, g.contact_id), d = clicked.includes(g.id) ? 1 : f.again === 'no' ? -0.5 : 0; if (d) affinity.set(k, (affinity.get(k) ?? 0) + d) }
    }
  }
  return { affinity, metBefore, goodTogether, apart }
}
function matchInput(u: any, b: { vibe: Vibe; type: EventType; quotas?: Record<string, number>; startsAt?: string; tz: string; exclude?: string[] }): MatchInput {
  return { people: people(u.id), quotas: b.quotas ?? {}, vibe: b.vibe, type: b.type, slot: b.startsAt ? slotOf(b.startsAt, b.tz) : undefined, bold: json(u.style).bold === 'bold', exclude: b.exclude, ...history(u.id) }
}
const own = (c: Context, u: any): any => get('SELECT * FROM events WHERE id=? AND user_id=?', c.req.param('id')!, u.id) ?? fail('We couldn’t find that hangout.', 404)
const live = (e: any) => { if (e.status !== 'live') fail('This hangout was called off.', 409); if (over(e)) fail('This hangout has already happened.', 409) }

/** `me` is 'host' or a guest id. Guests never get other guests' dietary needs, links or private feedback. */
export function view(e: any, me: string) {
  const host = me === 'host', u = get('SELECT name FROM users WHERE id=?', e.user_id)!
  const guests = all('SELECT * FROM guests WHERE event_id=? ORDER BY rowid', e.id), votes = all('SELECT v.* FROM votes v JOIN guests g ON g.id=v.guest_id WHERE g.event_id=?', e.id)
  const opt = (o: any, n: any) => ({ id: o.id, ...n, votes: votes.filter(v => v.option_id === o.id).length, mine: votes.some(v => v.option_id === o.id && v.guest_id === me) })
  const fb = get('SELECT * FROM feedback WHERE event_id=? AND author=?', e.id, me)
  return {
    id: e.id, title: e.title, type: e.type, vibe: e.vibe, size: e.size, startsAt: e.starts_at, tz: e.tz, venue: e.venue, venueMode: e.venue_mode, note: e.note, status: e.status, over: !!over(e),
    host: first(u.name || 'Your host'), me, createdAt: e.created_at,
    dates: e.starts_at ? [] : all('SELECT * FROM date_options WHERE event_id=? ORDER BY starts_at', e.id).map(o => opt(o, { startsAt: o.starts_at })),
    venues: e.venue ? [] : all('SELECT * FROM venue_options WHERE event_id=? ORDER BY rowid', e.id).map(o => opt(o, { name: o.name })),
    guests: guests.map(g => ({ id: g.id, name: host ? g.name : first(g.name), photo: g.photo, circle: g.circle_name, color: g.circle_color, status: g.status, ...(host ? { contactId: g.contact_id, link: `${ORIGIN}/i/${g.token}`, shared: !!g.shared } : {}), ...(host || g.id === me ? { dietary: json(g.dietary) } : {}) })),
    feedback: fb ? { rating: fb.rating, again: fb.again, clicked: json(fb.clicked) } : null,
    ...(host ? { why: json(e.why), mix: json(e.mix), ritual: e.ritual_id ? get('SELECT id,cadence,next_at AS nextAt FROM rituals WHERE id=? AND active=1', e.ritual_id) ?? null : null } : {}),
  }
}
function chat(e: any, me: string, since: number) {
  const names = new Map<string, string>(all('SELECT id,name FROM guests WHERE event_id=?', e.id).map(g => [g.id, first(g.name)]))
  names.set('host', first(get('SELECT name FROM users WHERE id=?', e.user_id)!.name || 'Host'))
  const re = all('SELECT r.* FROM reactions r JOIN messages m ON m.id=r.message_id WHERE m.event_id=?', e.id)
  return all('SELECT * FROM (SELECT * FROM messages WHERE event_id=? AND id>? ORDER BY id DESC LIMIT 200) ORDER BY id', e.id, since).map(m => ({
    id: m.id, kind: m.kind, body: m.body, at: m.created_at, mine: m.author === me, name: names.get(m.author) ?? 'Someone', host: m.author === 'host',
    reactions: EMOJI.map(x => ({ emoji: x, n: re.filter(r => r.message_id === m.id && r.emoji === x).length, mine: re.some(r => r.message_id === m.id && r.emoji === x && r.author === me) })).filter(r => r.n),
  }))
}
function post(e: any, me: string, b: any) {
  if (e.status !== 'live') fail('This hangout was called off.', 409)
  limit(`chat:${e.id}:${me}`, 30, 6e4)
  const kind = oneOf(b.kind, { text: 1, late: 1, place: 1 }, 'message')
  let text = ''
  if (kind === 'text') text = str(b.body, 1000, 'Your message')
  if (kind === 'late') text = String([5, 10, 20].includes(b.minutes) ? b.minutes : 10)
  if (kind === 'place') { const { lat, lng } = b; if (typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) fail('We couldn’t read that location.'); text = `${lat.toFixed(5)},${lng.toFixed(5)}` }
  run('INSERT INTO messages (event_id,author,kind,body,created_at) VALUES (?,?,?,?,?)', e.id, me, kind, text, Date.now())
}
function react(e: any, me: string, mid: number, b: any) {
  if (!EMOJI.includes(b.emoji) || !get('SELECT 1 FROM messages WHERE id=? AND event_id=?', mid, e.id)) fail('That message is gone.', 404)
  if (!run('DELETE FROM reactions WHERE message_id=? AND author=? AND emoji=?', mid, me, b.emoji).changes) run('INSERT INTO reactions VALUES (?,?,?)', mid, me, b.emoji)
}
function saveFeedback(e: any, me: string, b: any) {
  if (!over(e)) fail('Feedback opens once the hangout is over.', 409)
  const rating = Number(b.rating); if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail('Tap how it went first.')
  const again = oneOf(b.again, { yes: 1, maybe: 1, no: 1 }, 'answer'), there = all(`SELECT id FROM guests WHERE event_id=? AND status='yes'`, e.id).map(g => g.id)
  run('INSERT INTO feedback VALUES (?,?,?,?,?,?) ON CONFLICT(event_id,author) DO UPDATE SET rating=excluded.rating, again=excluded.again, clicked=excluded.clicked', e.id, me, rating, again, JSON.stringify(strs(b.clicked).filter(x => x !== me && there.includes(x))), Date.now())
}
function ics(e: any, host: string) {
  const f = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d{3}/g, ''), t = Date.parse(e.starts_at), x = (s: string) => s.replace(/[\\;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n')
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Square Circles//EN', 'BEGIN:VEVENT', `UID:${e.id}@squarecircles`, `DTSTAMP:${f(Date.now())}`, `DTSTART:${f(t)}`, `DTEND:${f(t + AFTER)}`, `SUMMARY:${x(`${e.title} with ${host}`)}`, ...(e.venue ? [`LOCATION:${x(e.venue)}`] : []), 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')
}
const sendIcs = (c: Context, e: any) => { if (!e.starts_at) return fail('The date isn’t set yet.', 409); c.header('content-type', 'text/calendar; charset=utf-8'); c.header('content-disposition', 'attachment; filename="square-circles.ics"'); return c.body(ics(e, first(get('SELECT name FROM users WHERE id=?', e.user_id)!.name || 'friends'))) }

interface Draft { title: string; type: EventType; vibe: Vibe; size: number; dates: string[]; tz: string; venue: string; venueMode: string; venues: string[]; note: string; seats: Record<string, string>; ritual?: string }
/** Checks the whole table again on the server, takes payment entitlement and creates the event in one transaction. */
function create(uid: string, d: Draft, why: string[]) {
  return tx(() => {
    const u = get('SELECT * FROM users WHERE id=?', uid)!, book = new Map(people(uid).map(p => [p.id, p])), circles = new Map(all('SELECT * FROM circles WHERE user_id=?', uid).map(c => [c.id, c]))
    const ids = Object.keys(d.seats)
    if (ids.length !== d.size) fail(`Pick ${d.size} people for this table.`)
    for (const [p, c] of Object.entries(d.seats)) if (!book.get(p)?.circles.includes(c)) fail('Your circles changed. Pick the group once more.', 409)
    if (new Set(Object.values(d.seats)).size < 2 || [...circles.keys()].some(c => ids.every(p => book.get(p)!.circles.includes(c)))) fail('Mix at least two circles. That’s the magic.')
    for (const a of ids) for (const b of book.get(a)!.apart) if (ids.includes(b)) fail(`You asked to keep ${first(book.get(a)!.name)} and ${first(book.get(b)!.name)} apart.`)
    if (u.plan !== 'premium') {
      if (!u.trial_used) run('UPDATE users SET trial_used=1 WHERE id=?', uid)
      else if (!run('UPDATE users SET credits=credits-1 WHERE id=? AND credits>0', uid).changes) fail('You’ve used your free hangout.', 402)
    }
    const eid = id(), mix: Record<string, number> = {}; for (const c of Object.values(d.seats)) mix[c] = (mix[c] ?? 0) + 1
    run('INSERT INTO events (id,user_id,title,type,vibe,size,starts_at,tz,venue,venue_mode,note,mix,why,ritual_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', eid, uid, d.title, d.type, d.vibe, d.size, d.dates.length === 1 ? d.dates[0] : null, d.tz, d.venue || null, d.venueMode, d.note, JSON.stringify(mix), JSON.stringify(why), d.ritual ?? null, Date.now())
    if (d.dates.length > 1) for (const s of d.dates) run('INSERT INTO date_options VALUES (?,?,?)', id(), eid, s)
    if (d.venueMode === 'vote') for (const v of d.venues) run('INSERT INTO venue_options VALUES (?,?,?)', id(), eid, v)
    for (const [p, c] of Object.entries(d.seats)) seat(eid, book.get(p)!, circles.get(c)!)
    return eid
  })
}
function seat(eid: string, p: any, c: any) { run('INSERT INTO guests (id,event_id,contact_id,name,photo,circle_name,circle_color,token,dietary) VALUES (?,?,?,?,?,?,?,?,?)', id(), eid, p.id, p.name, p.photo, c.name, c.color, randomBytes(18).toString('base64url'), JSON.stringify(p.dietary)) }
const quotas = (v: any): Record<string, number> => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([, n]) => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 8).slice(0, 8)) as any

export const events = new Hono()
events.post('/suggest', async c => {
  const u = need(c), b = await body(c), q = quotas(b.quotas), zone = tz(b.tz)
  limit('suggest:' + u.id, 60, 6e4)
  if (Object.values(q).reduce((a, n) => a + n, 0) > 8) return fail('Eight guests is the biggest table.')
  const input = matchInput(u, { vibe: oneOf(b.vibe, VIBES, 'vibe'), type: oneOf(b.type, TYPES, 'plan'), quotas: q, startsAt: b.startsAt ? date(b.startsAt) : undefined, tz: zone })
  if (smart(u)) return c.json(suggest(input))
  // Pay-per-event gets a fair, conflict-free table. Ranking and reasons are premium.
  const r = suggest({ ...input, slot: undefined, affinity: new Map(), metBefore: new Set(), goodTogether: new Set(), people: input.people.map(p => ({ ...p, interests: [], vibes: [], free: [], distance: '' })) }, 1)
  return c.json(r.ok ? { ok: true, locked: true, picks: r.picks.map(p => ({ ...p, why: ['An even mix of your circles.'], headsUp: [] })) } : r)
})
events.get('/', c => { const u = need(c); return c.json(all('SELECT * FROM events WHERE user_id=? ORDER BY created_at DESC', u.id).map(e => view(e, 'host'))) })
events.post('/', async c => {
  const u = need(c), b = await body(c), size = SIZES.includes(b.size) ? b.size as number : fail('Pick a group size.')
  if (b.template && TEMPLATES.some(t => t.id === b.template) && u.plan !== 'premium') return fail('Templates come with Premium.', 402)
  const dates = [...new Set<string>((Array.isArray(b.dates) ? b.dates.slice(0, 4) : []).map(date))].sort()
  if (!dates.length) return fail('Pick a date.'); if (dates.some(d => Date.parse(d) < Date.now())) return fail('Pick a time in the future.')
  const type = oneOf(b.type, TYPES, 'plan'), venueMode = oneOf(b.venueMode, { host: 1, app: 1, vote: 1 }, 'place option'), venues = strs(b.venues, 3, 80)
  if (venueMode === 'vote' && venues.length < 2) return fail('Give your guests at least two places to choose from.')
  const seats = Object.fromEntries(Object.entries(b.seats && typeof b.seats === 'object' ? b.seats : {}).filter(([, v]) => typeof v === 'string').slice(0, 8)) as Record<string, string>
  const eid = create(u.id, { title: str(b.title, 60) || TYPES[type].label, type, vibe: oneOf(b.vibe, VIBES, 'vibe'), size, dates, tz: tz(b.tz), venue: venueMode === 'vote' ? '' : str(b.venue, 120), venueMode, venues, note: str(b.note, 280), seats }, strs(b.why, 3, 200))
  return c.json({ id: eid })
})
events.get('/:id', c => { const u = need(c); return c.json(view(own(c, u), 'host')) })
events.patch('/:id', async c => {
  const u = need(c), e = own(c, u), b = await body(c); live(e)
  if (b.cancel === true) run(`UPDATE events SET status='cancelled' WHERE id=?`, e.id)
  if (b.startsAt) { const d = date(b.startsAt); if (Date.parse(d) < Date.now()) return fail('Pick a time in the future.'); run('UPDATE events SET starts_at=? WHERE id=?', d, e.id) }
  if (typeof b.venue === 'string') run('UPDATE events SET venue=? WHERE id=?', str(b.venue, 120) || null, e.id)
  return c.json(view(get('SELECT * FROM events WHERE id=?', e.id), 'host'))
})
events.post('/:id/shared/:gid', c => { const u = need(c), e = own(c, u); run('UPDATE guests SET shared=1 WHERE id=? AND event_id=?', c.req.param('gid'), e.id); return c.json({ ok: true }) })
const swapInput = (u: any, e: any) => { const gs = all('SELECT * FROM guests WHERE event_id=?', e.id); return { gs, stay: gs.filter(g => g.status !== 'no'), m: matchInput(u, { vibe: e.vibe, type: e.type, startsAt: e.starts_at ?? undefined, tz: e.tz, exclude: gs.map(g => g.contact_id).filter(Boolean) }) } }
events.get('/:id/swap', c => {
  const u = need(c), e = own(c, u), { stay, m } = swapInput(u, e)
  if (stay.length >= e.size) return c.json(null)
  const ids = new Set(stay.map(g => g.contact_id)), p = replacement(m.people.filter(x => ids.has(x.id)), { ...m, people: m.people.filter(x => x.circles.length) })
  return c.json(p && { id: p.id, name: p.name })
})
events.post('/:id/swap', async c => {
  const u = need(c), e = own(c, u), pid = str((await body(c)).contactId, 40); live(e)
  const { stay, m } = swapInput(u, e), p = m.people.find(x => x.id === pid)
  if (!p || !p.circles.length) return fail('We couldn’t find that friend.', 404)
  if (stay.length >= e.size) return fail('This table is already full.', 409)
  if (m.exclude!.includes(pid)) return fail(`${first(p.name)} was already invited.`, 409)
  if (stay.some(g => g.contact_id && m.apart.has(pair(pid, g.contact_id)))) return fail('You asked to keep two of these people apart.', 409)
  const mix = json(e.mix), cid = p.circles.find(x => mix[x]) ?? p.circles[0]
  seat(e.id, p, get('SELECT * FROM circles WHERE id=?', cid)); return c.json(view(e, 'host'))
})
events.get('/:id/chat', c => { const u = need(c); return c.json(chat(own(c, u), 'host', 0)) })
events.post('/:id/chat', async c => { const u = need(c), e = own(c, u); post(e, 'host', await body(c)); return c.json(chat(e, 'host', 0)) })
events.post('/:id/chat/:mid/react', async c => { const u = need(c), e = own(c, u); react(e, 'host', +c.req.param('mid'), await body(c)); return c.json(chat(e, 'host', 0)) })
events.post('/:id/feedback', async c => { const u = need(c), e = own(c, u); saveFeedback(e, 'host', await body(c)); return c.json(view(e, 'host')) })
events.get('/:id/ics', c => { const u = need(c); return sendIcs(c, own(c, u)) })
events.post('/:id/ritual', async c => {
  const u = need(c), e = own(c, u), b = await body(c), cadence = b.cadence === null ? null : oneOf(b.cadence, CADENCE, 'rhythm')
  if (cadence === null) { if (e.ritual_id) run('UPDATE rituals SET active=0 WHERE id=?', e.ritual_id); run('UPDATE events SET ritual_id=NULL WHERE id=?', e.id); return c.json(view({ ...e, ritual_id: null }, 'host')) }
  if (u.plan !== 'premium') return fail('Rituals come with Premium.', 402)
  if (!e.starts_at) return fail('Lock in a date first, then make it a ritual.', 409)
  tx(() => {
    const day = wallDay(e.starts_at, e.tz); let next = nextDate(e.starts_at, cadence, e.tz, day); while (Date.parse(next) < Date.now()) next = nextDate(next, cadence, e.tz, day)
    if (e.ritual_id) run('UPDATE rituals SET cadence=?, next_at=?, active=1 WHERE id=?', cadence, next, e.ritual_id)
    else { const rid = id(); run('INSERT INTO rituals VALUES (?,?,?,?,?,?,?,1)', rid, u.id, cadence, next, e.tz, day, e.id); run('UPDATE events SET ritual_id=? WHERE id=?', rid, e.id) }
  })
  return c.json(view(get('SELECT * FROM events WHERE id=?', e.id), 'host'))
})
export const rituals = (uid: string) => all('SELECT * FROM rituals WHERE user_id=? AND active=1 ORDER BY next_at', uid).map(r => { const e = get('SELECT title,type FROM events WHERE id=?', r.source_event); return { id: r.id, cadence: r.cadence, nextAt: r.next_at, tz: r.tz, title: e?.title, type: e?.type } })
events.post('/rituals/:rid/next', c => {
  const u = need(c), r: any = get('SELECT * FROM rituals WHERE id=? AND user_id=? AND active=1', c.req.param('rid'), u.id) ?? fail('That ritual has ended.', 404)
  if (u.plan !== 'premium') return fail('Rituals come with Premium.', 402)
  const e: any = get('SELECT * FROM events WHERE id=?', r.source_event), book = new Map(people(u.id).map(p => [p.id, p])), cs = all('SELECT * FROM circles WHERE user_id=?', u.id)
  const seats: Record<string, string> = {}
  for (const g of all(`SELECT * FROM guests WHERE event_id=? AND status!='no'`, e.id)) { const p = book.get(g.contact_id); if (!p?.circles.length) continue; seats[p.id] = cs.find(x => x.name === g.circle_name && p.circles.includes(x.id))?.id ?? p.circles[0] }
  let at = r.next_at; while (Date.parse(at) < Date.now()) at = nextDate(at, r.cadence, r.tz, r.anchor_day)
  const eid = create(u.id, { title: e.title, type: e.type, vibe: e.vibe, size: Object.keys(seats).length, dates: [at], tz: r.tz, venue: e.venue ?? '', venueMode: e.venue ? 'host' : e.venue_mode === 'vote' ? 'host' : e.venue_mode, venues: [], note: e.note, seats, ritual: r.id }, json(e.why))
  run('UPDATE rituals SET next_at=? WHERE id=?', nextDate(at, r.cadence, r.tz, r.anchor_day), r.id)
  return c.json({ id: eid })
})

/** Guest side. The unguessable link is the key, so no account is needed. */
export const invite = new Hono()
const guest = (c: Context) => {
  limit('invite:' + ip(c), 600, 6e4)
  const g: any = get('SELECT * FROM guests WHERE token=?', c.req.param('token')!) ?? fail('This invite link doesn’t work. Ask your host for a new one.', 404)
  return { g, e: get('SELECT * FROM events WHERE id=?', g.event_id)! }
}
const joined = (g: any) => { if (g.status !== 'yes' && g.status !== 'maybe') fail('RSVP first to join the chat.', 403) }
invite.get('/:token', c => { const { g, e } = guest(c); return c.json(view(e, g.id)) })
invite.post('/:token/rsvp', async c => {
  const { g, e } = guest(c), b = await body(c); live(e)
  if (b.status !== undefined) {
    const s = oneOf(b.status, { yes: 1, no: 1, maybe: 1 }, 'reply')
    if (g.status === 'no' && s !== 'no' && get(`SELECT COUNT(*) n FROM guests WHERE event_id=? AND status!='no'`, e.id)!.n >= e.size) return fail('Your seat went to someone else. Message your host to see if there’s room.', 409)
    run('UPDATE guests SET status=? WHERE id=?', s, g.id)
    if (s === 'no') run('DELETE FROM votes WHERE guest_id=?', g.id)
  }
  if (b.dietary !== undefined) run('UPDATE guests SET dietary=? WHERE id=?', JSON.stringify(strs(b.dietary, 10, 60)), g.id)
  return c.json(view(e, g.id))
})
invite.post('/:token/vote', async c => {
  const { g, e } = guest(c), o = str((await body(c)).optionId, 40); live(e)
  if (g.status === 'no') return fail('RSVP first, then vote.', 403)
  const isDate = !e.starts_at && get('SELECT 1 FROM date_options WHERE id=? AND event_id=?', o, e.id), isVenue = !e.venue && get('SELECT 1 FROM venue_options WHERE id=? AND event_id=?', o, e.id)
  if (!isDate && !isVenue) return fail('Voting on that has closed.', 409)
  if (!run('DELETE FROM votes WHERE guest_id=? AND option_id=?', g.id, o).changes) run('INSERT INTO votes VALUES (?,?)', g.id, o)
  return c.json(view(e, g.id))
})
invite.get('/:token/chat', c => { const { g, e } = guest(c); joined(g); return c.json(chat(e, g.id, 0)) })
invite.post('/:token/chat', async c => { const { g, e } = guest(c); joined(g); post(e, g.id, await body(c)); return c.json(chat(e, g.id, 0)) })
invite.post('/:token/chat/:mid/react', async c => { const { g, e } = guest(c); joined(g); react(e, g.id, +c.req.param('mid'), await body(c)); return c.json(chat(e, g.id, 0)) })
invite.post('/:token/feedback', async c => { const { g, e } = guest(c); if (g.status !== 'yes') return fail('Feedback is for people who came along.', 403); saveFeedback(e, g.id, await body(c)); return c.json(view(e, g.id)) })
invite.get('/:token/ics', c => sendIcs(c, guest(c).e))
