import { useState } from 'react'
import { api, toggle, useApp, type Ev } from '../api.ts'
import { Avatar, Go } from '../ui.tsx'
const FACES = [['😬', 'Hmm'], ['😐', 'Okay'], ['🙂', 'Nice'], ['😄', 'Great'], ['🤩', 'Magic']]
export function Feedback({ e, base, onDone }: { e: Ev; base: string; onDone: (e: Ev) => void }) {
  const { attempt } = useApp(), f = e.feedback, [rating, setRating] = useState(f?.rating ?? 0), [again, setAgain] = useState(f?.again ?? ''), [clicked, setClicked] = useState<string[]>(f?.clicked ?? [])
  const others = e.guests.filter(g => g.status === 'yes' && g.id !== e.me)
  return <div className="stack lg step"><h1>How was it?</h1>
    <div className="stars">{FACES.map(([x, l], i) => <button key={l} aria-pressed={rating === i + 1} onClick={() => setRating(i + 1)}>{x}<span>{l}</span></button>)}</div>
    {rating > 0 && <section className="stack step"><h2>Who did you click with?</h2><div className="chips">{others.map(g => <button key={g.id} className="chip" aria-pressed={clicked.includes(g.id)} onClick={() => setClicked(toggle(clicked, g.id))}><Avatar {...g} size={28} />{g.name}</button>)}</div><p className="small soft">Nobody sees this. It only helps us seat the next table.</p></section>}
    {rating > 0 && <section className="stack step"><h2>Meet again?</h2><div className="tabs">{[['yes', 'Yes!'], ['maybe', 'Maybe'], ['no', 'Not really']].map(([k, l]) => <button key={k} aria-pressed={again === k} onClick={() => setAgain(k)}>{l}</button>)}</div></section>}
    <Go className="btn full" disabled={!rating || !again} onClick={() => attempt(async () => onDone(await api<Ev>(base + '/feedback', 'POST', { rating, again, clicked })))}>Done</Go></div>
}
