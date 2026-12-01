import { useEffect, useRef, useState } from 'react'
import { EMOJI } from '../../../server/shared.ts'
import { api, clock, maps, useApp, type Msg } from '../api.ts'
import { Go, Icon, Loading } from '../ui.tsx'
export function Chat({ base, closed }: { base: string; closed?: boolean }) {
  const { attempt, toast } = useApp(), [msgs, set] = useState<Msg[] | null>(null), [err, setErr] = useState(''), [text, setText] = useState(''), [open, setOpen] = useState<number | null>(null), end = useRef<HTMLDivElement>(null), seq = useRef(0)
  useEffect(() => { let on = true; const load = () => { if (document.hidden) return; const n = seq.current; api<Msg[]>(base + '/chat').then(m => { if (on && n === seq.current) { set(m); setErr('') } }, e => on && setErr(e.message)) }; load(); const t = setInterval(load, 4000); return () => { on = false; clearInterval(t) } }, [base])
  const last = msgs?.at(-1)?.id; useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [last])
  const send = (b: unknown, path = '/chat') => attempt(async () => { seq.current++; const m = await api<Msg[]>(base + path, 'POST', b); seq.current++; set(m); return true })
  const place = () => new Promise<void>(done => navigator.geolocation ? navigator.geolocation.getCurrentPosition(async p => { await send({ kind: 'place', lat: p.coords.latitude, lng: p.coords.longitude }); done() }, () => { toast('We couldn’t get your location. Check your browser permissions.'); done() }, { timeout: 10000 }) : (toast('This browser can’t share a location.'), done()))
  if (!msgs) return <Loading error={err} />
  return <><div className="msgs" aria-live="polite">{!msgs.length && <p className="soft" style={{ textAlign: 'center', padding: 32 }}>Break the ice. Say hi.</p>}
    {msgs.map(m => <div key={m.id} className={'msg' + (m.mine ? ' mine' : '')}><span className="small soft">{m.mine ? 'You' : m.name}{m.host ? ', host' : ''} · {clock(new Date(m.at).toISOString())}</span>
      <button className={'bubble ' + m.kind} aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>{m.kind === 'late' ? `🏃 Running about ${m.body} minutes late` : m.kind === 'place' ? '📍 Shared a location' : m.body}</button>
      {m.kind === 'place' && <a className="small" style={{ padding: '8px 0' }} href={maps(m.body)} target="_blank" rel="noreferrer">Open in maps</a>}
      {(open === m.id || m.reactions.length > 0) && <div className="react">{open === m.id && !closed ? EMOJI.map(e => { const r = m.reactions.find(x => x.emoji === e); return <button key={e} aria-pressed={!!r?.mine} aria-label={'React with ' + e} onClick={() => { send({ emoji: e }, `/chat/${m.id}/react`); setOpen(null) }}>{e}{r ? ' ' + r.n : ''}</button> }) : m.reactions.map(r => <button key={r.emoji} aria-pressed={r.mine} aria-label={`${r.n} reacted with ${r.emoji}`} disabled={closed} onClick={() => send({ emoji: r.emoji }, `/chat/${m.id}/react`)}>{r.emoji} {r.n}</button>)}</div>}</div>)}</div><div ref={end} style={{ scrollMarginBottom: 240 }} />
    {!closed && <div className="composer"><div><div className="row"><Go className="chip" onClick={() => send({ kind: 'late', minutes: 10 })}>🏃 Running late</Go><Go className="chip" onClick={place}>📍 Share location</Go></div>
      <form className="row" onSubmit={async e => { e.preventDefault(); const t = text.trim(); if (!t) return; setText(''); if (!await send({ kind: 'text', body: t })) setText(t) }}><input className="field grow" aria-label="Message" placeholder="Say something nice" maxLength={1000} value={text} onChange={e => setText(e.target.value)} /><button className="round" style={{ background: 'var(--ink)', color: '#fff' }} aria-label="Send" disabled={!text.trim()}><Icon n="send" /></button></form></div></div>}</>
}
