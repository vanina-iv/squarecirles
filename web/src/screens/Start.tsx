import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { CIRCLE_IDEAS } from '../../../server/shared.ts'
import { api, useApp, toggle, type State } from '../api.ts'
import { Chip, Go, Icon, Logo, Table } from '../ui.tsx'
import { SAMPLE } from './Landing.tsx'
const keep = (k: string, v?: string) => { try { if (v !== undefined) sessionStorage.setItem(k, v); return sessionStorage.getItem(k) ?? '' } catch { return '' } }

export function Welcome() {
  const go = useNavigate(), [name, set] = useState(keep('name'))
  return <main className="app bare stack lg" style={{ alignContent: 'space-between' }}>
    <Logo />
    <div className="invite aura"><Table seats={SAMPLE} size={270} label="Friends from three circles at one table">One table, many worlds</Table></div>
    <form className="stack" onSubmit={e => { e.preventDefault(); keep('name', name.trim()); go('/auth') }}>
      <h1>Hey, who’s hosting?</h1><p className="soft">This is the name your friends will see on invites.</p>
      <input className="field" aria-label="Your first name" placeholder="Your first name" autoComplete="given-name" maxLength={60} value={name} onChange={e => set(e.target.value)} required />
      <button className="btn full" disabled={!name.trim()}>Let’s go</button>
    </form>
  </main>
}
export function Auth() {
  const { state, refresh, toast, attempt } = useApp(), [opt, setOpt] = useState<any>(null), [id, setId] = useState(''), [sent, setSent] = useState<{ identifier: string; devCode?: string; demo?: boolean } | null>(null), [code, setCode] = useState(''), [phone, setPhone] = useState(false)
  useEffect(() => { api('/auth/options').then(setOpt, e => toast(e.message)); if (location.search.includes('oops')) toast('That sign-in didn’t go through. Try again or use another way.') }, [])
  if (state) return <Navigate to={state.me.onboarded ? '/home' : '/onboarding'} replace />
  const send = () => attempt(async () => setSent(await api('/auth/code', 'POST', { identifier: id })))
  const verify = (c: string) => attempt(async () => { try { await api('/auth/verify', 'POST', { identifier: sent!.identifier, code: c }) } catch (e) { setCode(''); throw e } const n = keep('name'); const s = await api<State>('/state'); if (n && !s.me.name) await api('/me', 'PATCH', { name: n }); await refresh() })
  const oauth = (p: 'google' | 'apple') => (opt?.[p] || opt?.dev) && <button type="button" className="btn ghost full" onClick={() => opt[p] ? location.assign('/api/auth/oauth/' + p) : toast(`${p === 'google' ? 'Google' : 'Apple'} sign-in needs its keys in .env first. Use email for now.`)}>Continue with {p === 'google' ? 'Google' : 'Apple'}</button>
  return <main className="app bare stack lg" style={{ alignContent: 'start' }}>
    <div className="top"><Link className="round" to="/" aria-label="Back to start"><Icon n="back" /></Link><Logo /></div>
    {sent ? <div className="stack step"><h1>{sent.demo ? 'Enter your code' : `Check your ${sent.identifier.includes('@') ? 'inbox' : 'texts'}`}</h1><p className="soft">{sent.demo ? 'This is a private demo. Use the six-digit code from your host.' : `We sent six digits to ${sent.identifier}.`}</p>
      <input className="field" style={{ fontSize: '1.700rem', letterSpacing: '.3em', textAlign: 'center' }} aria-label="Six-digit code" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} value={code} onChange={e => { const c = e.target.value.replace(/[^0-9]/g, ''); setCode(c); if (c.length === 6) verify(c) }} />
      {sent.devCode && <div className="card stack"><p className="small">Local development, so nothing was sent. Your code is <b>{sent.devCode}</b>.</p><Go className="btn tint sm" onClick={() => verify(sent.devCode!)}>Use this code</Go></div>}
      <button className="link" onClick={() => { setSent(null); setCode('') }}>Use a different {phone ? 'number' : 'address'}</button></div>
      : <><form className="stack" onSubmit={e => { e.preventDefault(); send() }}><h1>Pull up a chair</h1><p className="soft">New or returning, it’s the same door. No password to remember.</p>
        <input key={String(phone)} className="field" aria-label={phone ? 'Phone number' : 'Email'} type={phone ? 'tel' : 'email'} placeholder={phone ? '+44 7700 900123' : 'you@example.com'} autoComplete={phone ? 'tel' : 'email'} value={id} onChange={e => setId(e.target.value)} required />
        <Go type="submit" className="btn full" disabled={!id.trim()}>Send me a code</Go>
        {(phone ? opt?.email : opt?.phone) && <button type="button" className="link" onClick={() => { setPhone(!phone); setId('') }}>Use {phone ? 'email' : 'phone'} instead</button>}</form>
        {(opt?.google || opt?.apple || opt?.dev) && <div className="stack">{oauth('google')}{oauth('apple')}</div>}</>}
  </main>
}
export const QUIZ: { k: string; q: string; a: [any, string, string][] }[] = [
  { k: 'type', q: 'Your kind of get-together?', a: [['dinner', '🍝', 'A long dinner'], ['drinks', '🍸', 'Drinks somewhere good'], ['brunch', '🥐', 'Slow brunch'], ['walk', '🌿', 'Out and about'], ['game', '🎲', 'Games at home']] },
  { k: 'vibe', q: 'What makes a night great?', a: [['deep', '🌙', 'A talk that goes deep'], ['fun', '🎈', 'Laughing till it hurts'], ['creative', '🎨', 'Making something'], ['network', '✨', 'Useful new people'], ['lowkey', '🕯️', 'Nobody in a rush']] },
  { k: 'size', q: 'Your ideal table?', a: [[4, '🪑', 'Four guests, one conversation'], [6, '🍽️', 'Six guests, the sweet spot'], [8, '🎉', 'Eight guests, a proper party']] },
  { k: 'when', q: 'When are you usually up for it?', a: [['weeknight', '🌆', 'Weeknights'], ['weekend', '☀️', 'Weekends'], ['any', '🤷', 'Whenever works']] },
  { k: 'bold', q: 'How do you like to mix?', a: [['bold', '🌶️', 'Surprise me. Total opposites'], ['soft', '🍯', 'Gently. Some common ground']] },
]
export function Onboarding() {
  const { state, set, attempt } = useApp(), [dest, setDest] = useState('/home'), [step, setStep] = useState(0), [q, setQ] = useState(0), [style, setStyle] = useState<any>({}), [picked, setPicked] = useState<string[]>(state?.circles.map(c => c.name) ?? []), [who, setWho] = useState<Record<string, string>>({}), [own, setOwn] = useState(''), [name, setName] = useState('')
  if (!state) return <Navigate to="/auth" replace />
  if (state.me.onboarded) return <Navigate to={dest} replace />
  const finish = (to: string) => attempt(async () => { const s = await api('/me', 'PATCH', { onboarded: true }); setDest(to); set(s) })
  if (!state.me.name) return <main className="app bare"><form className="stack" onSubmit={e => { e.preventDefault(); attempt(async () => set(await api('/me', 'PATCH', { name }))) }}><h1>What should friends call you?</h1><input className="field" aria-label="Your first name" value={name} onChange={e => setName(e.target.value)} autoComplete="given-name" maxLength={60} /><Go type="submit" className="btn full" disabled={!name.trim()}>That’s me</Go></form></main>
  if (step === 0) { const c = QUIZ[q]; return <main className="app bare"><div className="top">{q > 0 ? <button className="round" aria-label="Previous question" onClick={() => setQ(q - 1)}><Icon n="back" /></button> : <span className="round" />}<div className="steps" role="img" aria-label={`Question ${q + 1} of 5`}>{QUIZ.map((_, i) => <i key={i} className={i <= q ? 'on' : ''} />)}</div></div>
    <div className="stack lg step" key={q}><h1>{c.q}</h1><div className="opts one">{c.a.map(([v, e, l]) => <button key={l} className="opt" aria-pressed={style[c.k] === v} onClick={() => { const s = { ...style, [c.k]: v }; setStyle(s); if (q < 4) setQ(q + 1); else attempt(async () => { set(await api('/me', 'PATCH', { style: s })); setStep(1) }) }}><em aria-hidden="true">{e}</em>{l}</button>)}</div></div></main> }
  if (step === 1) { const names = [...new Set([...CIRCLE_IDEAS, ...picked])]
    const add = () => { const n = own.trim(); if (n) { setPicked(p => p.includes(n) ? p : [...p, n]); setOwn('') } }
    return <main className="app bare stack lg step"><div className="stack"><h1>Who’s in your life?</h1><p className="soft">Pick two or more circles. Add a few names now, or later.</p></div>
      <div className="chips">{names.map(n => <Chip key={n} on={picked.includes(n)} onClick={() => setPicked(toggle(picked, n))}>{n}</Chip>)}</div>
      <form className="row" onSubmit={e => { e.preventDefault(); add() }}><input className="field grow" aria-label="Your own circle" placeholder="Your own circle" maxLength={40} value={own} onChange={e => setOwn(e.target.value)} /><button className="btn tint sm" disabled={!own.trim()}>Add</button></form>
      {picked.map(n => <label key={n}>{n}<input className="field" placeholder="Ana, Ben, Chloe" value={who[n] ?? ''} onChange={e => setWho({ ...who, [n]: e.target.value })} /></label>)}
      <div className="foot"><Go className="btn full" disabled={picked.length < 2} onClick={() => attempt(async () => { let s: any; for (const n of picked) { s = await api('/circles', 'POST', { name: n, people: who[n] ?? '' }); setWho(w => ({ ...w, [n]: '' })) } set(s); setStep(2) })}>{picked.length < 2 ? 'Pick two circles' : 'Looks right'}</Go></div></main> }
  const seats = (state.people.length >= 4 ? state.people.slice(0, 6) : SAMPLE).map((p: any) => ({ name: p.name, color: p.circles ? state.circles.find(c => c.id === p.circles[0])?.color ?? 0 : p.color }))
  return <main className="app bare stack lg step mid"><div className="invite aura" style={{ width: '100%' }}><Table seats={seats} size={280}>Ready when you are</Table></div><h1>You’re all set, {state.me.name.split(' ')[0]}.</h1><p className="soft">Your first hangout is on us.</p><Go className="btn warm full" onClick={() => finish('/create')}>Create your first event</Go><Go className="link" onClick={() => finish('/home')}>Look around first</Go></main>
}
