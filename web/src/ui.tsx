import { useEffect, useRef, useState, type ReactNode } from 'react'
import { COLORS } from '../../server/shared.ts'
import { first } from './api.ts'

export const Logo = () => <img className="logo" src="/logo-horizontal.png" alt="Square Circles" width={1018} height={119} />
const P: Record<string, string> = {
  home: 'M4 11.5 12 4l8 7.5V20h-5.5v-5.5h-5V20H4Z', events: 'M5 6.5h14V20H5ZM5 10.5h14M9 4v4M15 4v4', plus: 'M12 5v14M5 12h14', back: 'M14.5 5.5 8 12l6.5 6.5', next: 'M9.5 5.5 16 12l-6.5 6.5', check: 'M5 12.5 10 17.5 19.5 7', close: 'M6 6l12 12M18 6 6 18',
  user: 'M12 12.2a3.9 3.9 0 1 0 0-7.8 3.9 3.9 0 0 0 0 7.8ZM4.5 20c.8-3.6 3.8-5.4 7.5-5.4s6.700 1.800 7.500 5.400', pin: 'M12 21s7-6.200 7-11.300A7 7 0 0 0 5 9.700C5 14.800 12 21 12 21ZM12 12.200a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z', clock: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17ZM12 7.500V12l3 2', send: 'M12 19V5M5.500 11.500 12 5l6.500 6.500', heart: 'M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20Z',
}
export const Icon = ({ n }: { n: keyof typeof P | string }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={P[n]} /></svg>
export const CirclesIcon = () => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="12" r="5.500" /><circle cx="15" cy="12" r="5.500" /></svg>

export const Avatar = ({ name, photo, color = 0, size = 44 }: { name: string; photo?: string | null; color?: number; size?: number }) =>
  <span className="avatar" style={{ '--c': COLORS[color % COLORS.length], width: size, height: size, fontSize: size * .36 } as any} aria-hidden="true">{photo ? <img src={photo} alt="" /> : name.split(/\s+/).map(w => [...w][0] ?? '').slice(0, 2).join('').toUpperCase()}</span>

export interface Seat { name: string; photo?: string | null; color: number; status?: string }
/** The table: one seat per guest, one arc of color per circle. Guests from the same circle are spread around it. */
export function Table({ seats, children, size = 300, label }: { seats: Seat[]; children?: ReactNode; size?: number; label?: string }) {
  const order = spread(seats), n = order.length, c = 150, r = 96, seatR = 118, gap = n > 1 ? .09 : 0
  const pt = (a: number, rad: number) => [c + rad * Math.cos(a), c + rad * Math.sin(a)]
  return <div className="table" style={{ width: size }} role="img" aria-label={label ?? `Table with ${seats.map(s => s.name).join(', ')}`}>
    <svg viewBox="0 0 300 300" aria-hidden="true"><circle cx={c} cy={c} r={r - 14} className="cloth" />
      {order.map((s, i) => { const w = 2 * Math.PI / n, mid = -Math.PI / 2 + i * w, [x1, y1] = pt(mid - w / 2 + gap, r), [x2, y2] = pt(mid + w / 2 - gap, r); return <path key={i} d={`M${x1} ${y1}A${r} ${r} 0 ${w > Math.PI ? 1 : 0} 1 ${x2} ${y2}`} stroke={COLORS[s.color % COLORS.length]} className={'arc ' + (s.status ?? '')} style={{ animationDelay: i * 50 + 'ms' }} /> })}
    </svg>
    {order.map((s, i) => { const [x, y] = pt(-Math.PI / 2 + i * 2 * Math.PI / n, seatR); return <div key={i} className={'seat ' + (s.status ?? '')} style={{ left: x / 3 + '%', top: y / 3 + '%', animationDelay: 120 + i * 50 + 'ms' }}><Avatar {...s} size={n > 6 ? 46 : 52} /><b>{first(s.name)}</b></div> })}
    <div className="center">{children}</div>
  </div>
}
function spread(seats: Seat[]) {
  const by = new Map<number, Seat[]>(); for (const s of seats) by.set(s.color, [...(by.get(s.color) ?? []), s])
  const slots: Seat[] = new Array(seats.length), q = [...by.values()].sort((a, b) => b.length - a.length).flat(); let i = 0
  for (const s of q) { if (i >= seats.length) i = 1; slots[i] = s; i += 2 }
  return slots.filter(Boolean)
}
export const Chip = ({ on, children, onClick, color }: { on?: boolean; children: ReactNode; onClick?: () => void; color?: number }) =>
  <button type="button" className="chip" aria-pressed={!!on} onClick={onClick}>{color !== undefined && <Dot color={color} />}{children}</button>
export const Dot = ({ color }: { color: number }) => <i className="dot" style={{ background: COLORS[color % COLORS.length] }} />
/** A button that cannot be double-tapped while its work is running. */
export function Go({ onClick, children, className = 'btn', disabled, type = 'button' }: { onClick?: () => unknown; children: ReactNode; className?: string; disabled?: boolean; type?: 'button' | 'submit' }) {
  const [busy, set] = useState(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  return <button type={type} className={className} disabled={disabled || busy} aria-busy={busy} onClick={async () => { if (!onClick) return; set(true); try { await onClick() } finally { if (alive.current) set(false) } }}>{children}</button>
}
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className="sheet" onClose={e => e.target === e.currentTarget && onClose()} onClick={e => e.target === e.currentTarget && ref.current?.close()} aria-label={title}>
    <div className="sheet-in"><header><h2>{title}</h2><button className="round" aria-label="Close" onClick={() => ref.current?.close()}><Icon n="close" /></button></header>{children}</div>
  </dialog>
}
export const Empty = ({ title, children }: { title: string; children: ReactNode }) => <div className="empty"><div className="quarters" aria-hidden="true"><i /><i /></div><h2>{title}</h2>{children}</div>
export const Loading = ({ error, retry }: { error?: string; retry?: () => void }) => error
  ? <Empty title="That didn’t load"><p>{error}</p>{retry && <button className="btn" onClick={retry}>Try again</button>}</Empty> : <div className="loading" role="status" aria-label="Loading"><i /><i /></div>
export const DietPicker = ({ value, options, onChange }: { value: string[]; options: string[]; onChange: (v: string[]) => void }) =>
  <div className="chips">{[...new Set([...options, ...value])].map(o => <Chip key={o} on={value.includes(o)} onClick={() => onChange(value.includes(o) ? value.filter(x => x !== o) : [...value, o])}>{o}</Chip>)}</div>
