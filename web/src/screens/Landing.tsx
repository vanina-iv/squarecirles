import { Link } from 'react-router'
import { Logo, Table } from '../ui.tsx'
export const SAMPLE = [{ name: 'Maya', color: 0 }, { name: 'Jo', color: 1 }, { name: 'Sam', color: 2 }, { name: 'Noor', color: 0 }, { name: 'Luca', color: 1 }, { name: 'Inês', color: 2 }]
const Quarter = ({ n }: { n: number }) => <svg viewBox="0 0 88 88" aria-hidden="true"><circle cx="44" cy="44" r="39" fill="none" stroke="#1E1A26" strokeWidth="6" />{n > 0 && <path d="M44 44V8A36 36 0 0 0 8 44Z" fill="#F47435" />}{n > 1 && <path d="M44 44V80A36 36 0 0 0 80 44Z" fill="#6866D6" />}{n > 2 && <path d="M44 44V8A36 36 0 0 1 80 44Z" fill="#E88BA5" />}</svg>
const HOW = [['Sort your people', 'Work, gym, college, the neighbors. Type a few names into each circle.'], ['Get a table that clicks', 'Pick a plan and a vibe. We suggest who to mix, and tell you why.'], ['Send the invites', 'Everyone gets their own link and answers in one tap. No app needed.']]
export function Landing() {
  return <div className="land">
    <header><Logo /><Link to="/auth" className="btn ghost sm">Sign in</Link></header>
    <main>
      <section className="hero">
        <h1>Mix your worlds.</h1>
        <p>Your friends from work, college and the gym have never met. Bring six of them to one table.</p>
        <Table seats={SAMPLE} size={320} label="A table of six friends from three different circles">Work, gym and college</Table>
        <Link to="/welcome" className="btn">Plan your first hangout</Link>
        <p className="small">Your first one is free.</p>
      </section>
      <section className="sec"><h2>New friends, minus the strangers.</h2><ol className="how">{HOW.map(([t, d], i) => <li key={t}><Quarter n={i + 1} /><h3>{t}</h3><p className="soft">{d}</p></li>)}</ol></section>
      <section className="band"><div className="sec"><h2>Everyone at the table knows you. Most have never met.</h2><p style={{ maxWidth: '46ch', fontSize: '1.150rem' }}>You vouch for both sides, so nobody walks into a room of strangers. We handle the dates, the places, the replies and the “running late” texts.</p><div><Link to="/welcome" className="btn">Bring your favorite people together</Link></div></div></section>
      <section className="sec" style={{ justifyItems: 'center', textAlign: 'center' }}><h2>Small group. Big chemistry.</h2><Link to="/welcome" className="btn warm">Start with one table</Link></section>
    </main>
  </div>
}
