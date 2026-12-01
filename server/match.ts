import type { EventType, Slot, Vibe } from './shared.ts'

export interface Person { id: string; name: string; circles: string[]; interests: string[]; vibes: string[]; dietary: string[]; free: string[]; distance: string }
export interface MatchInput {
  people: Person[]; quotas: Record<string, number>; vibe: Vibe; type: EventType; slot?: Slot
  apart: Set<string>; affinity: Map<string, number>; metBefore: Set<string>; goodTogether: Set<string>
  bold?: boolean; exclude?: string[]
}
export interface Pick { ids: string[]; seats: Record<string, string>; score: number; why: string[]; headsUp: string[] }
export const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

// Personalities that bring something out in each other, and ones that tend to grate.
const COMPLEMENT: [string, string][] = [['creative', 'analytical'], ['funny', 'deep thinker'], ['ambitious', 'creative'], ['connector', 'introvert friendly'], ['chill', 'ambitious'], ['sporty', 'chill'], ['funny', 'introvert friendly']]
const VIBE_FIT: Record<Vibe, string[]> = {
  deep: ['deep thinker', 'analytical', 'introvert friendly'], fun: ['funny', 'sporty', 'connector'], creative: ['creative', 'deep thinker'],
  network: ['ambitious', 'connector', 'analytical'], lowkey: ['chill', 'introvert friendly'],
}
const ACTIVE: EventType[] = ['walk', 'picnic']
const has = (p: Person, v: string) => p.vibes.includes(v)

function pairScore(a: Person, b: Person, m: MatchInput) {
  const k = pair(a.id, b.id)
  let s = Math.min(3, a.interests.filter(i => b.interests.includes(i)).length) * 2
  for (const [x, y] of COMPLEMENT) if ((has(a, x) && has(b, y)) || (has(b, x) && has(a, y))) s += 1.5
  s += (m.affinity.get(k) ?? 0) * 3
  if (m.goodTogether.has(k)) s += 2
  // The point is new connections, so people who have already met at a table are worth a little less.
  if (!a.circles.some(c => b.circles.includes(c)) && !m.metBefore.has(k)) s += m.bold ? 3 : 1.5
  if (a.distance === 'far' && b.distance === 'far') s += 1
  return s
}
function soloScore(p: Person, m: MatchInput) {
  let s = VIBE_FIT[m.vibe].filter(v => has(p, v)).length * 3
  if (p.distance === 'near') s += 1.5
  if (p.distance === 'far') s -= 12
  if (m.slot && p.free.length) s += p.free.includes(m.slot) ? 4 : -9
  if (ACTIVE.includes(m.type) && has(p, 'sporty')) s += 2
  return s
}
/** Everyone needs a different pick of the group, but no single circle may contain the whole table. */
function valid(g: Person[], m: MatchInput) {
  for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (m.apart.has(pair(g[i].id, g[j].id))) return false
  return !g[0].circles.some(c => g.every(p => p.circles.includes(c)))
}
function score(g: Person[], m: MatchInput) {
  let s = 0, n = 0
  for (let i = 0; i < g.length; i++) { s += soloScore(g[i], m); for (let j = i + 1; j < g.length; j++) { s += (pairScore(g[i], g[j], m) * 2) / (g.length - 1); n++ } }
  // A table of only big talkers or only quiet people rarely takes off.
  const loud = g.filter(p => has(p, 'funny') || has(p, 'connector')).length, quiet = g.filter(p => has(p, 'introvert friendly')).length
  if (g.length > 2 && loud === 0 && quiet > 0) s -= 4
  if (g.length > 2 && loud === g.length) s -= 3
  return s
}
const list = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`

/** Reasons are only ever built from facts the host entered or hangouts they ran. Guests' private feedback never shows up here. */
export function explain(g: Person[], m: MatchInput) {
  const why: string[] = [], headsUp: string[] = []
  const count = (f: (p: Person) => string[]) => [...g.flatMap(f).reduce((c, x) => c.set(x, (c.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])
  const common = count(p => p.interests).filter(([, n]) => n >= 2).slice(0, 2).map(x => x[0])
  const combo = COMPLEMENT.find(([x, y]) => g.some(p => has(p, x)) && g.some(p => has(p, y) && !has(p, x)))
  if (combo && common.length) why.push(`Great mix of ${combo[0]} and ${combo[1]} personalities with a shared interest in ${list(common)}.`)
  else if (combo) why.push(`Nice balance of ${combo[0]} and ${combo[1]} people.`)
  else if (common.length) why.push(`Easy conversation starters: shared love of ${list(common)}.`)
  const fit = g.filter(p => VIBE_FIT[m.vibe].some(v => has(p, v)))
  if (fit.length >= 2) why.push(`${list(fit.slice(0, 2).map(p => p.name.split(' ')[0]))} suit the vibe you picked.`)
  let fresh = 0; const known: string[] = []
  for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const k = pair(g[i].id, g[j].id)
    if (m.goodTogether.has(k)) known.push(`${g[i].name.split(' ')[0]} and ${g[j].name.split(' ')[0]}`)
    if (!g[i].circles.some(c => g[j].circles.includes(c)) && !m.metBefore.has(k)) fresh++
  }
  if (known.length) why.push(`${known[0]} were together at a hangout you loved.`)
  if (fresh) why.push(`${fresh} possible first hello${fresh > 1 ? 's' : ''} at this table.`)
  if (g.length > 2 && g.every(p => p.distance === 'near')) why.push('Everyone lives nearby.')
  if (m.slot) {
    const told = g.filter(p => p.free.length), busy = told.filter(p => !p.free.includes(m.slot!))
    if (told.length === g.length && !busy.length) why.push('This time usually works for everyone.')
    if (busy.length) headsUp.push(`${list(busy.map(p => p.name.split(' ')[0]))} ${busy.length > 1 ? 'are' : 'is'} usually busy then.`)
  }
  const far = g.filter(p => p.distance === 'far')
  if (far.length) headsUp.push(`${list(far.map(p => p.name.split(' ')[0]))} would be coming from out of town.`)
  if (!why.length) why.push('A balanced mix of your circles. Add a few interests to make suggestions sharper.')
  return { why: why.slice(0, 3), headsUp }
}

function rng(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

/** Fills every seat with a distinct person, even when people belong to several circles (augmenting paths). */
function assign(slots: string[], order: Person[]): Person[] | null {
  const at: (Person | null)[] = slots.map(() => null)
  const place = (p: Person, seen: Set<number>): boolean => {
    for (let i = 0; i < slots.length; i++) if (p.circles.includes(slots[i]) && !seen.has(i)) {
      seen.add(i); if (!at[i] || place(at[i]!, seen)) { at[i] = p; return true }
    }
    return false
  }
  for (const p of order) place(p, new Set())
  return at.every(Boolean) ? at as Person[] : null
}

export type MatchResult = { ok: true; picks: Pick[] } | { ok: false; reason: 'mix' | 'short' | 'apart'; circle?: string; missing?: number }
export function suggest(m: MatchInput, take = 3): MatchResult {
  const slots = Object.entries(m.quotas).flatMap(([c, n]) => Array<string>(n).fill(c))
  if (new Set(slots).size < 2) return { ok: false, reason: 'mix' }
  const pool = m.people.filter(p => !m.exclude?.includes(p.id) && p.circles.some(c => m.quotas[c] > 0))
  for (const [c, n] of Object.entries(m.quotas)) { const have = pool.filter(p => p.circles.includes(c)).length; if (have < n) return { ok: false, reason: 'short', circle: c, missing: n - have } }
  if (!assign(slots, pool)) return { ok: false, reason: 'short', missing: 1 }
  const rand = rng(7), found = new Map<string, { g: Person[]; s: number }>()
  for (let t = 0; t < (pool.length > 80 ? 20 : 60); t++) {
    const order = pool.map(p => ({ p, r: rand() + (t % 2 ? soloScore(p, m) / 20 : 0) })).sort((a, b) => b.r - a.r).map(x => x.p)
    let g = assign(slots, order)!
    // Climb on "conflicts first, then score", so a start with a clash can still walk its way out.
    const rank = (x: Person[]) => (valid(x, m) ? 0 : -1000 * (1 + conflicts(x, m))) + score(x, m)
    let cur = rank(g)
    for (let improved = true; improved;) {
      improved = false
      for (let i = 0; i < slots.length && !improved; i++) for (const p of pool) {
        if (!p.circles.includes(slots[i]) || g.includes(p)) continue
        const next = g.with(i, p), r = rank(next)
        if (r > cur + 1e-9) { g = next; cur = r; improved = true; break }
      }
      if (valid(g, m)) found.set(g.map(p => p.id).sort().join(), { g, s: cur })
    }
  }
  if (!found.size) return { ok: false, reason: 'apart' }
  const ranked = [...found.values()].sort((a, b) => b.s - a.s), out: typeof ranked = []
  // Prefer options that differ by more than one person, then relax if the pool is small.
  for (const min of [Math.min(3, slots.length - 1), 2, 1]) for (const c of ranked) {
    if (out.length >= take) break
    if (!out.includes(c) && out.every(o => c.g.filter(p => !o.g.includes(p)).length >= min)) out.push(c)
  }
  out.sort((a, b) => b.s - a.s)
  return { ok: true, picks: out.map(({ g, s }) => ({ ids: g.map(p => p.id), seats: Object.fromEntries(g.map((p, i) => [p.id, slots[i]])), score: s, ...explain(g, m) })) }
}
function conflicts(g: Person[], m: MatchInput) {
  let n = 0
  for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (m.apart.has(pair(g[i].id, g[j].id))) n++
  return n
}
/** Best person to fill one empty seat next to people already coming. */
export function replacement(stay: Person[], m: MatchInput): Person | null {
  let best: Person | null = null, bestScore = -Infinity
  for (const p of m.people) {
    if (stay.some(s => s.id === p.id) || m.exclude?.includes(p.id)) continue
    const g = [...stay, p]
    if (g.length > 1 && !valid(g, m)) continue
    const s = score(g, m); if (s > bestScore) { best = p; bestScore = s }
  }
  return best
}
/** Spread a group size evenly over circles, biggest circles first, never past who is available. */
export function balance(size: number, circles: { id: string; count: number }[]): Record<string, number> {
  const q: Record<string, number> = Object.fromEntries(circles.map(c => [c.id, 0]))
  const order = [...circles].sort((a, b) => b.count - a.count)
  for (let left = size; left > 0;) { let moved = false; for (const c of order) if (left > 0 && q[c.id] < c.count) { q[c.id]++; left--; moved = true } if (!moved) break }
  return q
}
