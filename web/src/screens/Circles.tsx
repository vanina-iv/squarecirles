import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { CIRCLE_IDEAS, DIETS, DISTANCES, FREE, INTERESTS, VIBE_TAGS } from '../../../server/shared.ts'
import { api, first, list, toggle, useApp, useS, type Circle, type Person } from '../api.ts'
import { Avatar, Chip, DietPicker, Dot, Empty, Go, Icon, Sheet } from '../ui.tsx'

export function AddPeople({ start = [], onDone }: { start?: string[]; onDone: () => void }) {
  const s = useS(), { set, attempt, toast } = useApp(), [names, setNames] = useState(''), [cs, setCs] = useState(start.length ? start : s.circles.slice(0, 1).map(c => c.id))
  return <form className="stack" onSubmit={e => { e.preventDefault(); attempt(async () => { const r = await api('/people', 'POST', { names, circles: cs }); set(r); toast(r.added.length === 1 ? 'Added.' : `Added ${r.added.length} friends.`); onDone() }) }}>
    <label>Names<textarea className="field" autoFocus placeholder={'Ana, Ben, Chloe'} value={names} onChange={e => setNames(e.target.value)} /><span className="small soft">Commas or new lines between people.</span></label>
    <div className="chips" role="group" aria-label="Circles">{s.circles.map(c => <Chip key={c.id} color={c.color} on={cs.includes(c.id)} onClick={() => setCs(toggle(cs, c.id))}>{c.name}</Chip>)}</div>
    <Go type="submit" className="btn full" disabled={!names.trim() || !cs.length}>Add to my circles</Go></form>
}
function NewCircle({ onDone }: { onDone: () => void }) {
  const s = useS(), { set, attempt } = useApp(), [name, setName] = useState('')
  const save = (n: string) => attempt(async () => { set(await api('/circles', 'POST', { name: n })); onDone() })
  return <form className="stack" onSubmit={e => { e.preventDefault(); save(name) }}><div className="chips">{CIRCLE_IDEAS.filter(n => !s.circles.some(c => c.name === n)).map(n => <Chip key={n} onClick={() => save(n)}>{n}</Chip>)}</div><input className="field" aria-label="Circle name" placeholder="Or name your own" maxLength={40} value={name} onChange={e => setName(e.target.value)} /><Go type="submit" className="btn full" disabled={!name.trim()}>Create circle</Go></form>
}
function EditCircle({ c, onDone }: { c: Circle; onDone: () => void }) {
  const { set, attempt } = useApp(), [name, setName] = useState(c.name), [sure, setSure] = useState(false)
  return <form className="stack" onSubmit={e => { e.preventDefault(); attempt(async () => { set(await api('/circles/' + c.id, 'PATCH', { name })); onDone() }) }}><input className="field" aria-label="Circle name" value={name} maxLength={40} onChange={e => setName(e.target.value)} /><p className="small soft">Guests see this name on invites.</p><Go type="submit" className="btn full" disabled={!name.trim()}>Save name</Go>
    {sure ? <Go className="btn ghost full" onClick={() => attempt(async () => { set(await api('/circles/' + c.id, 'DELETE')); onDone() })}>Yes, remove {c.name}. Keep the people.</Go> : <button type="button" className="link danger" onClick={() => setSure(true)}>Remove this circle</button>}</form>
}
export function CircleList() {
  const s = useS(), [pick, setPick] = useState<string | null>(null), [sheet, setSheet] = useState<'people' | 'circle' | 'edit' | null>(null), [q, setQ] = useState('')
  const c = s.circles.find(x => x.id === pick), ppl = s.people.filter(p => (!c || p.circles.includes(c.id)) && p.name.toLowerCase().includes(q.toLowerCase())), close = () => setSheet(null)
  return <div className="stack lg"><h1>Your circles</h1>
    <div className="chips"><Chip on={!c} onClick={() => setPick(null)}>Everyone</Chip>{s.circles.map(x => <Chip key={x.id} color={x.color} on={pick === x.id} onClick={() => setPick(x.id)}>{x.name}<span className="soft">{s.people.filter(p => p.circles.includes(x.id)).length}</span></Chip>)}<Chip onClick={() => setSheet('circle')}>+ New circle</Chip></div>
    <div className="row"><button className="btn grow" disabled={!s.circles.length} onClick={() => setSheet('people')}>Add friends</button>{c && <button className="btn ghost" onClick={() => setSheet('edit')}>Edit</button>}</div>
    {s.people.length > 10 && <input className="field" type="search" aria-label="Find a friend" placeholder="Find a friend" value={q} onChange={e => setQ(e.target.value)} />}
    {ppl.length ? <div className="card list">{ppl.map(p => <Link key={p.id} className="person" to={'/people/' + p.id}><Avatar name={p.name} photo={p.photo} color={s.circles.find(x => x.id === (c?.id ?? p.circles[0]))?.color} /><span className="grow"><b>{p.name}</b><span className="small soft">{[...p.vibes, ...p.interests].slice(0, 3).join(', ') || list(p.circles.map(x => s.circles.find(y => y.id === x)?.name ?? ''))|| 'No circle yet'}</span></span><Icon n="next" /></Link>)}</div>
      : <Empty title={q ? 'No one by that name' : 'Nobody here yet'}><p className="soft">{s.circles.length ? 'Names are enough to start. Details can wait.' : 'Make a circle first, like Work or Gym.'}</p></Empty>}
    {sheet === 'people' && <Sheet title="Add friends" onClose={close}><AddPeople start={c ? [c.id] : []} onDone={close} /></Sheet>}
    {sheet === 'circle' && <Sheet title="New circle" onClose={close}><NewCircle onDone={close} /></Sheet>}
    {sheet === 'edit' && c && <Sheet title="Edit circle" onClose={close}><EditCircle c={c} onDone={() => { close(); setPick(null) }} /></Sheet>}</div>
}
/** Shrinks a photo to a 240px square JPEG on the device before it is sent. */
async function shrink(f: File) {
  const b = await createImageBitmap(f), n = Math.min(b.width, b.height), c = document.createElement('canvas'); c.width = c.height = 240
  c.getContext('2d')!.drawImage(b, (b.width - n) / 2, (b.height - n) / 2, n, n, 0, 0, 240, 240); return c.toDataURL('image/jpeg', .8)
}
export function PersonPage() {
  const s = useS(), { id } = useParams(), { set, attempt, toast } = useApp(), go = useNavigate(), [apart, setApart] = useState(false), [sure, setSure] = useState(false)
  const p = s.people.find(x => x.id === id)
  if (!p) return <Empty title="They’re not in your circles"><Link className="btn" to="/circles">Back to circles</Link></Empty>
  const save = (b: Partial<Person>) => { set({ ...s, people: s.people.map(x => x.id === p.id ? { ...x, ...b } : x) }); attempt(async () => { try { set(await api('/people/' + p.id, 'PATCH', b)) } catch (e) { set(s); throw e } }) }
  const Pickers = ({ k, o }: { k: 'vibes' | 'interests'; o: string[] }) => <div className="chips">{o.map(x => <Chip key={x} on={p[k].includes(x)} onClick={() => save({ [k]: toggle(p[k], x) })}>{x}</Chip>)}</div>
  return <div className="stack lg"><div className="top"><Link className="round" to="/circles" aria-label="Back to circles"><Icon n="back" /></Link></div>
    <div className="stack mid"><label className="photo-in"><Avatar name={p.name} photo={p.photo} size={112} color={s.circles.find(c => c.id === p.circles[0])?.color} /><input type="file" accept="image/*" aria-label={`Photo of ${p.name}`} onChange={async e => { const f = e.target.files?.[0]; if (f) try { save({ photo: await shrink(f) }) } catch { toast('That photo didn’t work. Try another one.') } }} /><span className="small">{p.photo ? 'Change photo' : 'Add a photo'}</span></label>
      <input className="field" style={{ font: '400 1.800rem var(--serif)', textAlign: 'center', border: 0, background: 'none' }} aria-label="Name" key={p.id} defaultValue={p.name} maxLength={60} onBlur={e => { const v = e.target.value.trim(); if (!v) e.target.value = p.name; else if (v !== p.name) save({ name: v }) }} />
      <div className="chips" style={{ justifyContent: 'center' }}>{s.circles.map(c => <Chip key={c.id} color={c.color} on={p.circles.includes(c.id)} onClick={() => { const n = toggle(p.circles, c.id); n.length ? save({ circles: n }) : toast('Everyone needs at least one circle.') }}>{c.name}</Chip>)}</div></div>
    <section className="stack"><h2>What are they like?</h2><Pickers k="vibes" o={VIBE_TAGS} /></section>
    <section className="stack"><h2>What are they into?</h2><Pickers k="interests" o={INTERESTS} /></section>
    <div className="stack">
      <details><summary>Where and when</summary><div className="stack"><div className="chips">{Object.entries(DISTANCES).map(([k, l]) => <Chip key={k} on={p.distance === k} onClick={() => save({ distance: p.distance === k ? '' : k })}>{l}</Chip>)}</div><p className="small soft">Usually free</p><div className="chips">{Object.entries(FREE).map(([k, l]) => <Chip key={k} on={p.free.includes(k)} onClick={() => save({ free: toggle(p.free, k) })}>{l}</Chip>)}</div></div></details>
      <details><summary>Food needs</summary><div><DietPicker value={p.dietary} options={DIETS} onChange={dietary => save({ dietary })} /></div></details>
      <details><summary>Better at separate tables</summary><div className="stack"><p className="small soft">We’ll never seat them together. Only you can see this.</p><div className="chips">{p.apart.map(a => { const o = s.people.find(x => x.id === a); return o && <Chip key={a} on onClick={() => save({ apart: p.apart.filter(x => x !== a) })}>{first(o.name)}</Chip> })}<Chip onClick={() => setApart(true)}>+ Add</Chip></div></div></details>
      <details><summary>Private notes</summary><div><textarea className="field" aria-label="Notes" placeholder="Just moved here. Loves ceramics." maxLength={1000} defaultValue={p.notes} onBlur={e => e.target.value.trim() !== p.notes && save({ notes: e.target.value })} /></div></details></div>
    {sure ? <Go className="btn ghost full" onClick={() => attempt(async () => { const r = await api('/people/' + p.id, 'DELETE'); go('/circles'); set(r) })}>Yes, remove {first(p.name)}</Go> : <button className="link danger" onClick={() => setSure(true)}>Remove {first(p.name)}</button>}
    {apart && <Sheet title="Keep apart from" onClose={() => setApart(false)}><div className="chips">{s.people.filter(x => x.id !== p.id).map(x => <Chip key={x.id} on={p.apart.includes(x.id)} onClick={() => save({ apart: toggle(p.apart, x.id) })}>{x.name}</Chip>)}</div></Sheet>}</div>
}
