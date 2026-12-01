import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { SIZES, TEMPLATES, TYPES, VENUE_IDEAS, VIBES, type EventType, type Vibe } from '../../../server/shared.ts'
import { balance } from '../../../server/match.ts'
import { api, ApiError, day, clock, first, list, maps, nextDays, toggle, TZ, useApp, useS, when, type Ev, type Pick, type State } from '../api.ts'
import { Avatar, Chip, Dot, Empty, Go, Icon, Loading, Sheet, Table } from '../ui.tsx'
import { AddPeople } from './Circles.tsx'

export interface Draft { type: EventType; size: number; quotas: Record<string, number>; vibe: Vibe; dates: string[]; poll: boolean; venueMode: 'host' | 'app' | 'vote'; venue: string; venues: string[]; note: string; seats: Record<string, string>; why: string[]; headsUp: string[]; title?: string; template?: string }
const local = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }
/** Biggest circles first, at most three, with seats spread evenly between them. */
function mixOf(s: State, size: number) {
  const full = s.circles.map(c => ({ id: c.id, count: s.people.filter(p => p.circles.includes(c.id)).length })).filter(c => c.count).sort((a, b) => b.count - a.count)
  return Object.fromEntries(Object.entries(balance(size, full.slice(0, 3))).filter(([, n]) => n))
}
/** A complete plan from the host's quiz answers. Null until there are enough friends to seat. */
export function surprise(s: State): Draft | null {
  const st = s.me.style, type: EventType = st.type in TYPES ? st.type : 'dinner', fit = SIZES.filter(n => n <= s.people.filter(p => p.circles.length).length); if (!fit.length) return null
  const size = fit.includes(+st.size) ? +st.size : fit.includes(6) ? 6 : fit.at(-1)!, quotas = mixOf(s, size)
  if (Object.keys(quotas).length < 2) return null
  return { type, size, quotas, vibe: st.vibe in VIBES ? st.vibe : 'fun', dates: nextDays(TYPES[type].hour, st.when, 1), poll: false, venueMode: 'app', venue: VENUE_IDEAS[type][0], venues: [], note: '', seats: {}, why: [], headsUp: [] }
}
function blank(s: State): Draft { const st = s.me.style; return { type: 'dinner', size: 0, quotas: {}, vibe: 'fun', dates: [], poll: false, venueMode: 'host', venue: '', venues: [], note: '', seats: {}, why: [], headsUp: [], ...(st.size ? {} : {}) } }
function seatsFor(s: State, ids: string[]) { const used: Record<string, number> = {}, out: Record<string, string> = {}; for (const p of ids.map(i => s.people.find(x => x.id === i)!).sort((a, b) => a.circles.length - b.circles.length)) { const c = [...p.circles].sort((a, b) => (used[a] ?? 0) - (used[b] ?? 0))[0]; used[c] = (used[c] ?? 0) + 1; out[p.id] = c } return out }
const KEY = 'draft'
const saved = (): { d: Draft; step: number } | null => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') } catch { return null } }
const store = (v: unknown) => { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY) } catch {} }
const TITLES = ['What’s the plan?', 'How many guests?', 'Which worlds collide?', 'What’s the vibe?', 'When?', 'Where?', 'Here’s your table', 'Looks lovely']

export function Create() {
  const s = useS(), { attempt, toast, refresh } = useApp(), go = useNavigate(), [params] = useSearchParams()
  const [ready, setReady] = useState(false), [d, setD] = useState<Draft>(() => blank(s)), [step, setStep] = useState(0), [back, setBack] = useState<number | null>(null), [add, setAdd] = useState<string[] | null>(null)
  const up = (x: Partial<Draft>) => setD(o => ({ ...o, ...x }))
  useEffect(() => { (async () => {
    const fav = s.favorites.find(f => f.id === params.get('fav')), from = params.get('from'), kept = saved()
    if (params.has('go')) { const x = surprise(s); if (x) { setD(x); setStep(6) } }
    else if (fav || from) {
      let x = surprise(s) ?? blank(s), ids = (fav?.contactIds ?? []).filter(i => s.people.some(p => p.id === i && p.circles.length))
      if (from) { const e = await attempt(() => api<Ev>('/events/' + from)); if (e) { x = { ...x, type: e.type, vibe: e.vibe, title: e.title, venueMode: 'host', venue: e.venue ?? '', dates: nextDays(TYPES[e.type].hour, s.me.style.when, 1) }; ids = e.guests.filter(g => g.status !== 'no').map(g => g.contactId).filter((i): i is string => !!i && s.people.some(p => p.id === i && p.circles.length > 0)) } }
      const seats = seatsFor(s, ids), quotas: Record<string, number> = {}; for (const c of Object.values(seats)) quotas[c] = (quotas[c] ?? 0) + 1
      if (SIZES.includes(ids.length)) { setD({ ...x, size: ids.length, quotas, seats, why: ['A mix you already love.'] }); setStep(4); setBack(7) } else toast('That group has changed size, so let’s build it fresh.')
    } else if (kept) { setD(kept.d); setStep(kept.step) }
    setReady(true)
  })() }, [])
  useEffect(() => { if (ready) store(step > 0 ? { d, step } : null) }, [d, step, ready])
  const next = () => { if (back !== null) { setStep(back); setBack(null) } else setStep(step + 1) }
  const edit = (n: number) => { setBack(n < 6 && n !== 4 && n !== 5 ? null : 7); setStep(n) }
  const total = Object.values(d.quotas).reduce((a, n) => a + n, 0)
  if (!ready) return <Loading />
  if (s.people.filter(p => p.circles.length).length < 4 || s.circles.filter(c => s.people.some(p => p.circles.includes(c.id))).length < 2)
    return <div className="stack lg"><h1>First, a few friends</h1><p className="soft">You need at least four people across two circles. Names are enough.</p>{s.circles.length < 2 ? <button className="btn" onClick={() => go('/circles')}>Set up your circles</button> : <><div className="chips">{s.circles.map(c => <span key={c.id} className="chip"><Dot color={c.color} />{c.name} <span className="soft">{s.people.filter(p => p.circles.includes(c.id)).length}</span></span>)}</div><AddPeople start={[s.circles.find(c => !s.people.some(p => p.circles.includes(c.id)))?.id ?? s.circles[0].id]} onDone={() => {}} key={s.people.length} /></>}</div>

  const pickType = (type: EventType, more: Partial<Draft> = {}) => { up({ type, dates: [], venue: '', venues: [], title: undefined, template: undefined, ...more }) }
  return <div><div className="top">{step > 0 ? <button className="round" aria-label="Back" onClick={() => { setBack(null); setStep(step - 1) }}><Icon n="back" /></button> : <span className="round" />}<div className="steps" role="img" aria-label={`Step ${step + 1} of 8`}>{TITLES.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div></div>
    <div className="stack lg step" key={step}><h1>{TITLES[step]}</h1>
      {step === 0 && <><button className="card aura row between" onClick={() => { const x = surprise(s); if (x) { setD(x); setStep(6) } else toast('Add a couple more friends first.') }}><span><h3>Surprise me</h3><span>Plan, people and place in one tap.</span></span><Icon n="next" /></button>
        <div className="opts">{Object.entries(TYPES).map(([k, t]) => <button key={k} className="opt" aria-pressed={false} onClick={() => { pickType(k as EventType); next() }}><em aria-hidden="true">{t.emoji}</em>{t.label}</button>)}</div>
        <section className="stack"><h2>Ready-made {s.me.plan !== 'premium' && <span className="pill">Premium</span>}</h2>{TEMPLATES.map(t => <button key={t.id} className="card" onClick={() => { if (s.me.plan !== 'premium') return go('/plans'); pickType(t.type, { size: t.size, vibe: t.vibe, title: t.name, note: t.line, template: t.id, quotas: mixOf(s, t.size) }); setStep(2) }}><h3>{t.name}</h3><span className="soft">{t.line}</span></button>)}</section></>}
      {step === 1 && <><div className="three">{SIZES.map(n => <button key={n} className="opt" aria-pressed={d.size === n} onClick={() => { up({ size: n, quotas: mixOf(s, n) }); next() }}><em>{n}</em>{n === 6 ? 'just right' : n === 4 ? 'cosy' : 'lively'}</button>)}</div><p className="soft">Plus you, of course.</p></>}
      {step === 2 && <><div className="card list">{s.circles.map(c => { const n = d.quotas[c.id] ?? 0, have = s.people.filter(p => p.circles.includes(c.id)).length; return <div className="person" key={c.id}><Dot color={c.color} /><span className="grow"><b>{c.name}</b><span className="small soft">{have ? `${have} friend${have > 1 ? 's' : ''}` : <button className="link" style={{ padding: 0 }} onClick={() => setAdd([c.id])}>Add friends</button>}</span></span><div className="stepper"><button aria-label={`One fewer from ${c.name}`} disabled={!n} onClick={() => up({ quotas: { ...d.quotas, [c.id]: n - 1 } })}>−</button><b aria-live="polite">{n}</b><button aria-label={`One more from ${c.name}`} disabled={n >= have || total >= d.size} onClick={() => up({ quotas: { ...d.quotas, [c.id]: n + 1 } })}>+</button></div></div> })}</div>
        {total < d.size && <button className="link" onClick={() => setAdd([])}>Add more friends</button>}
        <div className="foot"><button className="btn full" disabled={total !== d.size || Object.values(d.quotas).filter(Boolean).length < 2} onClick={() => { up({ seats: {} }); next() }}>{total !== d.size ? `${d.size - total} more to go` : Object.values(d.quotas).filter(Boolean).length < 2 ? 'Mix at least two circles' : 'Mix them'}</button></div></>}
      {step === 3 && <div className="opts one">{Object.entries(VIBES).map(([k, v]) => <button key={k} className="opt" aria-pressed={d.vibe === k && !!d.dates.length} onClick={() => { up({ vibe: k as Vibe, seats: {} }); next() }}><em aria-hidden="true">{v.emoji}</em>{v.label}</button>)}</div>}
      {step === 4 && <When d={d} up={up} next={next} pref={s.me.style.when} />}
      {step === 5 && <Where d={d} up={up} next={next} />}
      {step === 6 && <Suggestions d={d} up={up} next={() => { setBack(null); setStep(7) }} onMix={() => setStep(2)} onAdd={() => setAdd([])} />}
      {step === 7 && <Preview d={d} up={up} edit={edit} onCreate={() => attempt(async () => {
        try { const r = await api('/events', 'POST', { ...d, tz: TZ }); store(null); setReady(false); await refresh(); go(`/events/${r.id}?new`, { replace: true }) }
        catch (e) { if (e instanceof ApiError && e.status === 402) return go('/plans?next'); throw e }
      })} />}
    </div>
    {add && <Sheet title="Add friends" onClose={() => setAdd(null)}><AddPeople start={add} onDone={() => setAdd(null)} /></Sheet>}
  </div>
}
function When({ d, up, next, pref }: { d: Draft; up: (x: Partial<Draft>) => void; next: () => void; pref?: string }) {
  const [custom, setCustom] = useState(''), days = nextDays(TYPES[d.type].hour, pref), min = local(new Date(Date.now() + 36e5).toISOString())
  const options = [...new Set([...days, ...d.dates])].sort()
  const put = (iso: string) => d.poll ? up({ dates: d.dates.includes(iso) ? d.dates.filter(x => x !== iso) : [...d.dates, iso].slice(-4).sort() }) : (up({ dates: [iso] }), next())
  const useCustom = () => { if (!custom) return; const t = new Date(custom); if (t.getTime() > Date.now()) { put(t.toISOString()); setCustom('') } }
  return <><div className="tabs"><button aria-pressed={!d.poll} onClick={() => up({ poll: false, dates: d.dates.slice(0, 1) })}>One date</button><button aria-pressed={d.poll} onClick={() => up({ poll: true })}>Let guests vote</button></div>
    {d.poll && <p className="soft">Pick two to four. You lock in the winner.</p>}
    <div className="opts one">{options.map(x => <button key={x} className="opt" aria-pressed={d.dates.includes(x)} onClick={() => put(x)}><span><b>{day(x)}</b><span className="small soft">{clock(x)}</span></span></button>)}</div>
    <label>Another time<div className="row"><input type="datetime-local" className="field grow" min={min} value={custom} onChange={e => setCustom(e.target.value)} /><button className="btn tint sm" disabled={!custom || new Date(custom).getTime() < Date.now()} onClick={useCustom}>{d.poll ? 'Add' : 'Use'}</button></div></label>
    {d.poll && <div className="foot"><button className="btn full" disabled={d.dates.length < 2} onClick={next}>{d.dates.length < 2 ? 'Pick at least two' : `Ask about ${d.dates.length} dates`}</button></div>}</>
}
function Where({ d, up, next }: { d: Draft; up: (x: Partial<Draft>) => void; next: () => void }) {
  const [mode, setMode] = useState<string>(''), [own, setOwn] = useState(d.venueMode === 'host' ? d.venue : ''), ideas = VENUE_IDEAS[d.type]
  if (!mode) return <div className="opts one">{[['app', '✨', 'Suggest something', 'Ideas that fit your plan'], ['host', '📍', 'I know a place', 'Type it in'], ['vote', '🗳️', 'Let guests vote', 'Offer two or three'], ['later', '🤷', 'Decide later', 'You can add it any time']].map(([k, e, l, x]) => <button key={k} className="opt" aria-pressed={false} onClick={() => { if (k === 'later') { up({ venueMode: 'host', venue: '', venues: [] }); next() } else setMode(k) }}><em aria-hidden="true">{e}</em><span>{l}<span className="small soft">{x}</span></span></button>)}</div>
  if (mode === 'app') return <><p className="soft">Pick the kind of place. The map helps you find one near you.</p>{ideas.map(v => <div key={v} className="card row between wrap"><span className="grow"><b>{v}</b><br /><a className="small" style={{ display: 'inline-block', padding: '12px 0' }} href={maps(v)} target="_blank" rel="noreferrer">See some on the map</a></span><button className="btn tint sm" onClick={() => { up({ venueMode: 'app', venue: v, venues: [] }); next() }}>Choose</button></div>)}</>
  if (mode === 'host') return <form className="stack" onSubmit={e => { e.preventDefault(); up({ venueMode: 'host', venue: own.trim(), venues: [] }); next() }}><input className="field" autoFocus aria-label="Place" placeholder="Name or address" maxLength={120} value={own} onChange={e => setOwn(e.target.value)} /><button className="btn full" disabled={!own.trim()}>Set the place</button></form>
  const opts = [...new Set([...ideas, ...d.venues])]
  return <><div className="chips">{opts.map(v => <Chip key={v} on={d.venues.includes(v)} onClick={() => up({ venues: toggle(d.venues, v).slice(-3) })}>{v}</Chip>)}</div><form className="row" onSubmit={e => { e.preventDefault(); const v = own.trim(); if (v) { up({ venues: [...new Set([...d.venues, v])].slice(-3) }); setOwn('') } }}><input className="field grow" aria-label="Add a place" placeholder="Add a place" maxLength={80} value={own} onChange={e => setOwn(e.target.value)} /><button className="btn tint sm" disabled={!own.trim()}>Add</button></form>
    <div className="foot"><button className="btn full" disabled={d.venues.length < 2} onClick={() => { up({ venueMode: 'vote', venue: '' }); next() }}>{d.venues.length < 2 ? 'Pick at least two' : 'Let them vote'}</button></div></>
}
const seatsOf = (s: State, seats: Record<string, string>) => Object.entries(seats).map(([p, c]) => ({ id: p, name: s.people.find(x => x.id === p)?.name ?? '?', photo: s.people.find(x => x.id === p)?.photo, color: s.circles.find(x => x.id === c)?.color ?? 0 }))
function Suggestions({ d, up, next, onMix, onAdd }: { d: Draft; up: (x: Partial<Draft>) => void; next: () => void; onMix: () => void; onAdd: () => void }) {
  const s = useS(), go = useNavigate(), [r, setR] = useState<any>(null), [err, setErr] = useState(''), [i, setI] = useState(0), [swap, setSwap] = useState<string | null>(null), [seats, setSeats] = useState<Record<string, string>>({}), [edited, setEdited] = useState(false), [n, setN] = useState(0)
  useEffect(() => { let on = true; setErr(''); setR(null); api('/events/suggest', 'POST', { quotas: d.quotas, vibe: d.vibe, type: d.type, startsAt: d.dates.length === 1 ? d.dates[0] : undefined, tz: TZ }).then(x => { if (!on) return; setR(x); setI(0); setEdited(false); if (x.ok) setSeats(x.picks[0].seats) }, e => on && setErr(e.message)); return () => { on = false } }, [n, s.people.length])
  if (!r) return <Loading error={err} retry={() => setN(n + 1)} />
  const circle = (id: string) => s.circles.find(c => c.id === id)
  if (!r.ok) return <Empty title={r.reason === 'apart' ? 'Tricky table' : 'Not quite enough people'}><p>{r.reason === 'short' ? r.circle ? `You need ${r.missing} more in ${circle(r.circle)?.name}.` : 'Some friends are in several of these circles, so one seat stays empty.' : r.reason === 'apart' ? 'Everyone left is either all from one circle or better at separate tables. Try another mix.' : 'Mix at least two circles.'}</p><button className="btn" onClick={onAdd}>Add friends</button><button className="btn ghost" onClick={onMix}>Change the mix</button></Empty>
  const p: Pick = r.picks[i], show = (k: number) => { setI(k); setSeats(r.picks[k].seats); setEdited(false) }
  const others = swap ? s.people.filter(x => !seats[x.id] && x.circles.length && !Object.keys(seats).some(y => y !== swap && x.apart.includes(y))) : []
  return <><div className="invite aura"><Table key={i + String(edited)} size={300} seats={seatsOf(s, seats)}>{list([...new Set(Object.values(seats))].map(c => circle(c)?.name ?? '').slice(0, 3))}</Table></div>
    {r.picks.length > 1 && <div className="tabs" aria-label="Suggested tables">{r.picks.map((_: any, k: number) => <button key={k} aria-pressed={i === k} onClick={() => show(k)}>{['Top pick', 'Second', 'Third'][k]}</button>)}</div>}
    {!edited ? <ul className="why">{p.why.map(w => <li key={w}>{w}</li>)}{p.headsUp.map(w => <li className="hm" key={w}>{w}</li>)}</ul> : <p className="soft">Your own twist on it.</p>}
    {r.locked && <button className="card row between" onClick={() => go('/plans')}><span><h3>Want the best match?</h3><span className="soft">Premium compares every possible table and tells you why one clicks.</span></span><Icon n="next" /></button>}
    <div className="card list">{seatsOf(s, seats).map(g => <button key={g.id} className="person" onClick={() => setSwap(g.id)} aria-label={`Swap ${g.name}`}><Avatar {...g} /><span className="grow"><b>{g.name}</b><span className="small soft">{circle(seats[g.id])?.name}</span></span><span className="small" style={{ textDecoration: 'underline' }}>Swap</span></button>)}</div>
    <div className="foot"><button className="btn warm full" onClick={() => { const quotas: Record<string, number> = {}; for (const c of Object.values(seats)) quotas[c] = (quotas[c] ?? 0) + 1; up({ seats, quotas, why: edited ? [] : p.why, headsUp: edited ? [] : p.headsUp }); next() }}>Love this table</button></div>
    {swap && <Sheet title={`Swap ${first(s.people.find(x => x.id === swap)!.name)} for`} onClose={() => setSwap(null)}>{others.length ? <div className="list">{[...others].sort((a, b) => +b.circles.includes(seats[swap]) - +a.circles.includes(seats[swap])).map(x => { const c = x.circles.includes(seats[swap]) ? seats[swap] : x.circles[0]; return <button key={x.id} className="person" onClick={() => { const e = Object.entries(seats).map(([k, v]) => k === swap ? [x.id, c] : [k, v]); setSeats(Object.fromEntries(e)); setEdited(true); setSwap(null) }}><Avatar name={x.name} photo={x.photo} color={circle(c)?.color} /><span className="grow"><b>{x.name}</b><span className="small soft">{circle(c)?.name}</span></span></button> })}</div> : <p>Everyone who could take this seat is already at the table.</p>}</Sheet>}</>
}
function Preview({ d, up, edit, onCreate }: { d: Draft; up: (x: Partial<Draft>) => void; edit: (n: number) => void; onCreate: () => unknown }) {
  const s = useS(), [note, setNote] = useState(!!d.note)
  const Fact = ({ n, i, t, sub }: { n: number; i: string; t: string; sub?: string }) => <button className="person" onClick={() => edit(n)}><Icon n={i} /><span className="grow"><b>{t}</b>{sub && <span className="small soft">{sub}</span>}</span><span className="small" style={{ textDecoration: 'underline' }}>Edit</span></button>
  return <><section className="invite aura"><p>{first(s.me.name)} saved you a seat</p><h2>{d.title ?? TYPES[d.type].label}</h2><Table size={280} seats={seatsOf(s, d.seats)}>{VIBES[d.vibe].label}</Table>{d.note && <p>“{d.note}”</p>}</section>
    <div className="card list"><Fact n={4} i="clock" t={d.dates.length > 1 ? `${d.dates.length} dates to vote on` : when(d.dates[0])} /><Fact n={5} i="pin" t={d.venueMode === 'vote' ? 'Guests vote on the place' : d.venue || 'Place to be decided'} sub={d.venueMode === 'vote' ? d.venues.join(', ') : undefined} /><Fact n={3} i="heart" t={VIBES[d.vibe].label} /><Fact n={6} i="user" t={`${d.size} guests and you`} /></div>
    {note ? <label>A note from you<textarea className="field" maxLength={280} placeholder="You two will get on. Trust me." value={d.note} onChange={e => up({ note: e.target.value })} /></label> : <button className="link" onClick={() => setNote(true)}>Add a personal note</button>}
    <p className="small soft">Guests see first names, photos and which circle each person is from. Tags, notes and food needs stay with you.</p>
    <div className="foot"><Go className="btn warm full" onClick={onCreate}>Create invites</Go></div></>
}
