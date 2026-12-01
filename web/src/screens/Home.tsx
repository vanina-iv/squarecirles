import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { CADENCE, TYPES } from '../../../server/shared.ts'
import { api, first, list, TZ, useApp, useLoad, useS, when, type Ev, type Pick } from '../api.ts'
import { Avatar, Empty, Go, Icon, Loading, Logo, Table } from '../ui.tsx'
import { surprise, type Draft } from './Create.tsx'

export const EventCard = ({ e }: { e: Ev }) => { const yes = e.guests.filter(g => g.status === 'yes')
  return <Link to={'/events/' + e.id} className="card stack"><div className="row between"><h3>{TYPES[e.type].emoji} {e.title}</h3>{e.status === 'cancelled' ? <span className="pill no">Called off</span> : e.over ? <span className="pill">Done</span> : <span className="pill yes">{yes.length} of {e.guests.filter(g => g.status !== 'no').length} in</span>}</div>
    <div className="row between"><span className="soft">{e.startsAt ? when(e.startsAt, e.tz) : 'Voting on a date'}</span><span className="faces">{e.guests.slice(0, 5).map(g => <Avatar key={g.id} {...g} size={32} />)}</span></div></Link> }
function nudges(evs: Ev[]) {
  return evs.filter(e => e.status === 'live').flatMap(e => {
    if (e.over) return e.feedback || !e.guests.some(g => g.status === 'yes') ? [] : [{ e, t: `How was ${e.title.toLowerCase()}?`, d: 'Thirty seconds makes your next table better.', q: '?feedback' }]
    const unsent = e.guests.filter(g => !g.shared && g.status === 'pending').length; if (unsent) return [{ e, t: `${unsent} invite${unsent > 1 ? 's' : ''} to send`, d: `For ${e.title}.`, q: '' }]
    const open = e.guests.filter(g => g.status === 'pending').length
    if (!e.startsAt && !open) return [{ e, t: 'Everyone answered', d: `Lock in the date for ${e.title}.`, q: '' }]
    const gaps = e.size - e.guests.filter(g => g.status !== 'no').length; return gaps > 0 ? [{ e, t: `${gaps} seat${gaps > 1 ? 's' : ''} opened up`, d: `We have someone in mind for ${e.title}.`, q: '' }] : []
  })
}
export function Home() {
  const s = useS(), { attempt, refresh, toast } = useApp(), go = useNavigate(), ev = useLoad<Ev[]>('/events'), [mix, setMix] = useState<{ d: Draft; p: Pick } | null>(null)
  useEffect(() => { let on = true; const d = surprise(s); if (d) api('/events/suggest', 'POST', { quotas: d.quotas, vibe: d.vibe, type: d.type, startsAt: d.dates[0], tz: TZ }).then(r => on && r.ok && setMix({ d, p: r.picks[0] }), () => {}); return () => { on = false } }, [])
  const todo = nudges(ev.data ?? []), next = (ev.data ?? []).filter(e => e.status === 'live' && !e.over).sort((a, b) => (a.startsAt ?? '9').localeCompare(b.startsAt ?? '9'))
  const due = s.rituals.filter(r => Date.parse(r.nextAt) - Date.now() < 14 * 864e5)
  const person = (id: string) => s.people.find(p => p.id === id)!
  return <div className="stack lg"><Logo />
    <h1>Hi {first(s.me.name)}. Who should meet?</h1>
    {mix ? <section className="invite aura"><Table size={290} seats={mix.p.ids.map(i => ({ name: person(i).name, photo: person(i).photo, color: s.circles.find(c => c.id === mix.p.seats[i])?.color ?? 0 }))}>{list(Object.keys(mix.d.quotas).filter(q => mix.d.quotas[q]).map(q => s.circles.find(c => c.id === q)!.name).slice(0, 3))}</Table>
      <div className="stack"><h2>{TYPES[mix.d.type].label} for {mix.d.size}, {when(mix.d.dates[0])}</h2><p>{mix.p.why[0]}</p></div><Link className="btn full" to="/create?go">Use this mix</Link></section>
      : <section className="invite aura"><h2>{s.people.length < 4 ? 'Add a few friends and we’ll set the table' : 'Your table’s waiting'}</h2><p>{s.people.length < 4 ? 'Four people from two circles is all it takes.' : 'Pick a plan and see who clicks.'}</p>{s.people.length < 4 ? <Link className="btn" to="/circles">Add friends</Link> : <Link className="btn" to="/create">Create an event</Link>}</section>}
    {(todo.length > 0 || due.length > 0) && <section className="stack"><h2>Next up for you</h2>
      {due.map(r => <div className="card stack" key={r.id}><h3>Your {CADENCE[r.cadence as keyof typeof CADENCE].toLowerCase()} {r.title.toLowerCase()}</h3><p className="soft">{when(r.nextAt, r.tz)}, same people.</p><Go className="btn tint sm" onClick={() => attempt(async () => { const x = await api('/events/rituals/' + r.id + '/next', 'POST', {}); await refresh(); toast('Set. Now send the invites.'); go('/events/' + x.id) })}>Set it up</Go></div>)}
      {todo.slice(0, 3).map(n => <Link key={n.e.id} to={'/events/' + n.e.id + n.q} className="card row between"><span><h3>{n.t}</h3><span className="soft">{n.d}</span></span><Icon n="next" /></Link>)}</section>}
    {ev.error && !ev.data && <Loading error={ev.error} retry={ev.retry} />}
    {next.length > 0 && <section className="stack"><h2>Coming up</h2>{next.slice(0, 3).map(e => <EventCard key={e.id} e={e} />)}</section>}
    {s.favorites.length > 0 && <section className="stack"><h2>Favorite mixes</h2><div className="chips">{s.favorites.map(f => <Link key={f.id} className="chip" style={{ textDecoration: 'none' }} to={'/create?fav=' + f.id}>{f.name}</Link>)}</div></section>}
  </div>
}
export function Events() {
  const { data, error, retry } = useLoad<Ev[]>('/events'), [past, set] = useState(false)
  if (!data) return <Loading error={error} retry={retry} />
  const isPast = (e: Ev) => e.over || e.status !== 'live', shown = data.filter(e => isPast(e) === past)
  return <div className="stack lg"><h1>Your hangouts</h1><div className="tabs"><button aria-pressed={!past} onClick={() => set(false)}>Coming up</button><button aria-pressed={past} onClick={() => set(true)}>Been and gone</button></div>
    {shown.length ? <div className="stack">{shown.map(e => <EventCard key={e.id} e={e} />)}</div> : <Empty title={past ? 'No stories yet' : 'Nothing planned yet'}><p className="soft">{past ? 'Your past hangouts will live here.' : 'Bring your favorite people together.'}</p><Link className="btn" to="/create">Create an event</Link></Empty>}</div>
}
