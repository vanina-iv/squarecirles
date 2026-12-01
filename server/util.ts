import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
export const PROD = process.env.NODE_ENV === 'production'
/** Hosted demo: one private access code signs people in, checkout is free and sample data is loaded. Not for real users. */
export const DEMO = process.env.DEMO_CODE ?? ''
if (DEMO && !/^[0-9]{6}$/.test(DEMO)) throw new Error('DEMO_CODE must be six digits.')
const vercel = process.env.VERCEL ? [process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean).map(h => 'https://' + h) : []
export const ORIGIN = (process.env.APP_URL || vercel[0] || `http://localhost:${process.env.PORT ?? 3100}`).replace(/\/$/, '')
/** Every address this deployment answers on. */
export const ORIGINS = [ORIGIN, ...vercel]
export const fail = (message: string, status: 400 | 401 | 402 | 403 | 404 | 409 | 413 | 429 | 500 | 503 = 400): never => { throw new HTTPException(status, { message }) }
export const str = (v: unknown, max: number, label?: string): string => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : ''
  if (!s && label) fail(`${label} can’t be empty.`)
  return s
}
export const strs = (v: unknown, max = 20, len = 30): string[] => Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string').map(x => x.trim().slice(0, len)).filter(Boolean))].slice(0, max) : []
export const oneOf = <T extends string>(v: unknown, o: Record<T, unknown>, label: string): T => typeof v === 'string' && Object.hasOwn(o, v) ? v as T : fail(`Pick a ${label}.`)
export const json = <T = any>(s: string): T => JSON.parse(s)
export const body = async (c: Context): Promise<any> => { const b = await c.req.json().catch(() => null); return b && typeof b === 'object' && !Array.isArray(b) ? b : fail('Something got lost on the way. Try again.') }
export const tz = (v: unknown) => { try { new Intl.DateTimeFormat('en', { timeZone: String(v) }); return String(v) } catch { return 'UTC' } }
export const date = (v: unknown): string => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : fail('That date doesn’t look right.') }

const hits = new Map<string, { n: number; until: number }>()
export function limit(key: string, max: number, ms: number) {
  const now = Date.now(); if (hits.size > 20_000) for (const [k, h] of hits) if (h.until < now) hits.delete(k)
  const h = hits.get(key); if (!h || h.until < now) { hits.set(key, { n: 1, until: now + ms }); return }
  if (++h.n > max) fail('That’s a lot of tries. Take a breather and try again soon.', 429)
}
export const ip = (c: Context): string => ((process.env.TRUST_PROXY === '1' || process.env.VERCEL) && c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim()) || (c.env as any)?.incoming?.socket?.remoteAddress || 'local'

// Wall-clock date maths, so a 19:30 ritual stays at 19:30 across daylight saving.
const wall = (iso: string, zone: string) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, +x.value])); return { y: p.year, m: p.month, d: p.day, h: p.hour, i: p.minute } }
export const wallDay = (iso: string, zone: string) => wall(iso, zone).d
const toUtc = (y: number, m: number, d: number, h: number, i: number, zone: string) => {
  const want = Date.UTC(y, m - 1, d, h, i); let t = want
  for (let k = 0; k < 2; k++) { const w = wall(new Date(t).toISOString(), zone); t += want - Date.UTC(w.y, w.m - 1, w.d, w.h, w.i) }
  return new Date(t).toISOString()
}
export function nextDate(iso: string, cadence: string, zone: string, anchor: number) {
  const w = wall(iso, zone)
  if (cadence !== 'monthly') return toUtc(w.y, w.m, w.d + (cadence === 'weekly' ? 7 : 14), w.h, w.i, zone)
  const last = new Date(Date.UTC(w.y, w.m + 1, 0)).getUTCDate()
  return toUtc(w.y, w.m + 1, Math.min(anchor, last), w.h, w.i, zone)
}
