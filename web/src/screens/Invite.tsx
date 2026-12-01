import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { DIETS, VIBES } from '../../../server/shared.ts'
import { api, list, maps, useApp, useLoad, when, type Ev } from '../api.ts'
import { Avatar, DietPicker, Empty, Go, Icon, Loading, Logo, Table } from '../ui.tsx'
import { Chat } from './Chat.tsx'
import { Feedback } from './Feedback.tsx'
import { SAY } from './Event.tsx'
const ICE: Record<string, string> = { deep: 'What have you changed your mind about lately?', fun: 'What’s the funniest way you’ve met a friend?', creative: 'What are you making, or wishing you were?', network: 'What could someone here help you with?', lowkey: 'What’s been the best small thing this week?' }
export function Invite() {
  const { token } = useParams(), path = '/invite/' + token, { data: e, set, error, retry } = useLoad<Ev>(path), { attempt, toast } = useApp(), [tab, setTab] = useState('plan'), [diet, setDiet] = useState(false), [fb, setFb] = useState(false), [other, setOther] = useState('')
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) api<Ev>(path).then(set, () => {}) }, 10000); return () => clearInterval(t) }, [path])
  if (!e) return <Loading error={error} retry={retry} />
  const me = e.guests.find(g => g.id === e.me)!, rsvp = (b: unknown) => attempt(async () => { set(await api<Ev>(path + '/rsvp', 'POST', b)); return true })
  const vote = (optionId: string) => attempt(async () => set(await api<Ev>(path + '/vote', 'POST', { optionId })))
  const going = me.status === 'yes' || me.status === 'maybe', live = e.status === 'live' && !e.over, circles = [...new Set(e.guests.map(g => g.circle))]
  if (e.status === 'cancelled') return <div className="stack lg"><Logo /><Empty title="This one’s off"><p>{e.host} had to call off {e.title.toLowerCase()}. Hopefully another time soon.</p></Empty></div>
  if (fb) return <div className="stack lg"><Logo /><Feedback e={e} base={path} onDone={x => { set(x); setFb(false); toast('Thank you! See you at the next one.') }} /></div>
  const Reply = ({ s, l, c }: { s: string; l: string; c: string }) => <Go className={`btn ${me.status === s ? '' : c}`} onClick={async () => { if (await rsvp({ status: s })) toast(s === 'yes' ? 'You’re in!' : s === 'maybe' ? 'Got it, maybe.' : `Thanks for telling ${e.host}.`) }}>{me.status === s ? '✓ ' : ''}{l}</Go>
  return <div className="stack lg"><Logo />
    {going && <div className="tabs"><button aria-pressed={tab === 'plan'} onClick={() => setTab('plan')}>The plan</button><button aria-pressed={tab === 'chat'} onClick={() => setTab('chat')}>Chat</button></div>}
    {going && tab === 'chat' ? <Chat base={path} /> : <>
      <section className="invite aura"><p>{e.host} saved you a seat, {me.name}</p><h1>{e.title}</h1><p><b>{e.startsAt ? when(e.startsAt, e.tz) : 'Help pick the date'}</b><br />{e.venue ?? (e.venues.length ? 'Vote on the place' : 'Place coming soon')}</p><Table size={290} seats={e.guests}>{VIBES[e.vibe].label}</Table>{e.note && <p>“{e.note}”</p>}</section>
      {e.over ? me.status === 'yes' && (e.feedback ? <p className="soft" style={{ textAlign: 'center' }}>Thanks for telling us how it went.</p> : <button className="btn warm full" onClick={() => setFb(true)}>How was it?</button>)
        : <div className="stack"><div className="row" style={{ display: 'grid', gridTemplateColumns: '1.600fr 1fr 1fr', gap: 8 }}><Reply s="yes" l="I’m in" c="warm" /><Reply s="maybe" l="Maybe" c="tint" /><Reply s="no" l="Can’t" c="tint" /></div></div>}
      <p>{circles.length > 1 ? `${e.host} is mixing ${list(circles)}. You’re the ${me.circle} side of things.` : `${e.host} thinks you’ll get along.`}{e.guests.filter(g => g.circle === me.circle).length > 1 && ` You’ll know ${list(e.guests.filter(g => g.circle === me.circle && g.id !== me.id).map(g => g.name))} already, most likely.`}</p>
      <div className="card list">
        {e.startsAt ? <div className="fact"><Icon n="clock" /><span><b>{when(e.startsAt, e.tz)}</b>{live && <a className="small" style={{ display: 'inline-block', padding: '8px 0' }} href={`/api${path}/ics`}>Add to calendar</a>}</span></div>
          : <div className="stack" style={{ padding: '12px 0' }}><b>Which dates work for you?</b>{e.dates.map(d => <button key={d.id} className="vote" disabled={me.status === 'no'} aria-pressed={d.mine} onClick={() => vote(d.id)}><span className="grow">{when(d.startsAt, e.tz)}</span><span className="small">{d.mine ? '✓ ' : ''}{d.votes}</span></button>)}</div>}
        {e.venue || !e.venues.length ? <div className="fact"><Icon n="pin" /><span><b>{e.venue ?? 'Place coming soon'}</b>{e.venue && <a className="small" style={{ display: 'inline-block', padding: '8px 0' }} href={maps(e.venue)} target="_blank" rel="noreferrer">Find it on the map</a>}</span></div>
          : <div className="stack" style={{ padding: '12px 0' }}><b>Where sounds good?</b>{e.venues.map(v => <button key={v.id} className="vote" disabled={me.status === 'no'} aria-pressed={v.mine} onClick={() => vote(v.id)}><span className="grow">{v.name}</span><span className="small">{v.mine ? '✓ ' : ''}{v.votes}</span></button>)}</div>}</div>
      <section className="stack"><h2>Who’s coming</h2><div className="card list"><div className="person"><Avatar name={e.host} color={3} /><span className="grow"><b>{e.host}</b><span className="small soft">Your host</span></span></div>{e.guests.map(g => <div className="person" key={g.id}><Avatar {...g} /><span className="grow"><b>{g.id === me.id ? 'You' : g.name}</b><span className="small soft">{g.circle}</span></span><span className={'pill ' + g.status}>{SAY[g.status]}</span></div>)}</div></section>
      {going && live && <><section className="card stack"><h3>Anything you don’t eat?</h3>{diet || me.dietary!.length ? <><DietPicker value={me.dietary!} options={DIETS} onChange={dietary => rsvp({ dietary })} /><form className="row" onSubmit={async x => { x.preventDefault(); if (other.trim() && await rsvp({ dietary: [...me.dietary!, other.trim()] })) setOther('') }}><input className="field grow" aria-label="Something else" placeholder="Something else" maxLength={60} value={other} onChange={x => setOther(x.target.value)} /><button className="btn tint sm" disabled={!other.trim()}>Add</button></form></> : <button className="btn tint sm" onClick={() => setDiet(true)}>Tell {e.host}</button>}<p className="small soft">Only {e.host} sees this.</p></section>
        <section className="card stack"><span className="soft">One to have up your sleeve</span><h3>{ICE[e.vibe]}</h3></section></>}
      {(me.status !== 'pending' || e.over) && <section className="stack mid"><h2>Got circles of your own?</h2><Link className="btn ghost" to="/welcome">Host your own mix</Link></section>}</>}
  </div>
}
