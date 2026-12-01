import { createContext, useContext, useEffect, useState } from 'react'
import type { EventType, Vibe } from '../../server/shared.ts'
export class ApiError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s } }
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response
  try { r = await fetch('/api' + path, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }) } catch { throw new ApiError('You seem to be offline. Check your connection and try again.', 0) }
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(j?.error ?? 'Something went wrong. Try again.', r.status)
  return j
}
export interface Me { id: string; name: string; email?: string; phone?: string; style: any; onboarded: boolean; plan: string; trialUsed: boolean; credits: number; smart: boolean; canCreate: boolean; prices: { event: string; premium: string; demo: boolean; live: boolean } }
export interface Circle { id: string; name: string; color: number }
export interface Person { id: string; name: string; photo: string | null; notes: string; circles: string[]; interests: string[]; vibes: string[]; dietary: string[]; free: string[]; distance: string; apart: string[] }
export interface State { me: Me; circles: Circle[]; people: Person[]; rituals: { id: string; cadence: string; nextAt: string; tz: string; title: string; type: EventType }[]; favorites: { id: string; name: string; contactIds: string[] }[] }
export interface Guest { id: string; name: string; photo: string | null; circle: string; color: number; status: 'pending' | 'yes' | 'maybe' | 'no'; contactId?: string | null; link?: string; shared?: boolean; dietary?: string[] }
export interface Ev { id: string; title: string; type: EventType; vibe: Vibe; size: number; startsAt: string | null; tz: string; venue: string | null; venueMode: string; note: string; status: string; over: boolean; host: string; me: string; createdAt: number; dates: { id: string; startsAt: string; votes: number; mine: boolean }[]; venues: { id: string; name: string; votes: number; mine: boolean }[]; guests: Guest[]; feedback: { rating: number; again: string; clicked: string[] } | null; why?: string[]; mix?: Record<string, number>; ritual?: { id: string; cadence: string; nextAt: string } | null }
export interface Msg { id: number; kind: string; body: string; at: number; mine: boolean; name: string; host: boolean; reactions: { emoji: string; n: number; mine: boolean }[] }
export interface Pick { ids: string[]; seats: Record<string, string>; why: string[]; headsUp: string[] }

interface Ctx { state: State | null; set: (s: State | null) => void; refresh: () => Promise<State | null>; toast: (m: string) => void; attempt: <T>(f: () => Promise<T>) => Promise<T | undefined> }
export const App = createContext<Ctx>(null!)
export const useApp = () => useContext(App)
/** For signed-in screens, where state always exists. */
export const useS = () => useApp().state!
export function useLoad<T>(path: string) {
  const [data, set] = useState<T | null>(null), [error, setError] = useState(''), [n, setN] = useState(0)
  useEffect(() => { let on = true; setError(''); api<T>(path).then(d => on && set(d), e => on && setError(e.message)); return () => { on = false } }, [path, n])
  return { data, set, error, retry: () => setN(x => x + 1) }
}
export const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone
export const first = (s: string) => s.split(' ')[0]
export const when = (iso: string, tz = TZ) => `${new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso))}, ${clock(iso, tz)}`
export const day = (iso: string, tz = TZ) => new Intl.DateTimeFormat(undefined, { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso))
export const clock = (iso: string, tz = TZ) => new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
export const list = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`
export const maps = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
export const toggle = <T,>(a: T[], x: T) => a.includes(x) ? a.filter(y => y !== x) : [...a, x]
/** Next four sensible days for a plan, given when the host usually likes to meet. */
export function nextDays(hour: number, pref: string | undefined, n = 4) {
  const out: string[] = []
  for (let i = 2; out.length < n && i < 40; i++) { const d = new Date(); d.setDate(d.getDate() + i); const w = d.getDay(); const ok = pref === 'weeknight' ? w >= 1 && w <= 4 : pref === 'weekend' ? w === 0 || w === 6 || (w === 5 && hour >= 17) : true; if (ok) { d.setHours(Math.floor(hour), (hour % 1) * 60, 0, 0); out.push(d.toISOString()) } }
  return out
}
export async function share(text: string, url: string): Promise<'shared' | 'copied' | 'no'> {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) try { await navigator.share({ text, url }); return 'shared' } catch (e: any) { if (e.name === 'AbortError') return 'no' }
  try { await navigator.clipboard.writeText(`${text} ${url}`.trim()); return 'copied' } catch { return 'no' }
}
