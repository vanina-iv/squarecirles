import test from 'node:test'
import assert from 'node:assert/strict'
import { balance, pair, replacement, suggest, type MatchInput, type Person } from './match.ts'
const P = (id: string, circles: string[], o: Partial<Person> = {}): Person => ({ id, name: id, circles, interests: [], vibes: [], dietary: [], free: [], distance: '', ...o })
const M = (people: Person[], quotas: Record<string, number>, o: Partial<MatchInput> = {}): MatchInput => ({ people, quotas, vibe: 'fun', type: 'dinner', apart: new Set(), affinity: new Map(), metBefore: new Set(), goodTogether: new Set(), ...o })
const two = () => [P('w1', ['w']), P('w2', ['w']), P('w3', ['w']), P('g1', ['g']), P('g2', ['g']), P('g3', ['g'])]
const ok = (r: ReturnType<typeof suggest>) => { assert.ok(r.ok, JSON.stringify(r)); return r.picks }

test('fills each circle quota with distinct people', () => {
  for (const p of ok(suggest(M(two(), { w: 2, g: 2 })))) { assert.equal(new Set(p.ids).size, 4); assert.equal(Object.values(p.seats).filter(c => c === 'w').length, 2) }
})
test('refuses a single circle', () => assert.deepEqual(suggest(M(two(), { w: 3 })), { ok: false, reason: 'mix' }))
test('rejects a table that is secretly all one circle', () => {
  const r = suggest(M([P('a', ['w', 'g']), P('b', ['w', 'g']), P('c', ['w', 'g']), P('d', ['w', 'g'])], { w: 2, g: 2 }))
  assert.equal(r.ok, false)
})
test('says which circle is short', () => assert.deepEqual(suggest(M(two(), { w: 2, g: 4 })), { ok: false, reason: 'short', circle: 'g', missing: 1 }))
test('seats multi-circle people where they are needed', () => {
  const r = ok(suggest(M([P('both', ['w', 'g']), P('w1', ['w']), P('w2', ['w']), P('g1', ['g'])], { w: 2, g: 2 })))
  assert.deepEqual(r[0].ids.slice().sort(), ['both', 'g1', 'w1', 'w2'])
})
test('one person cannot cover two seats', () => assert.equal(suggest(M([P('both', ['w', 'g']), P('w1', ['w'])], { w: 2, g: 1 })).ok, false))
test('never seats people kept apart', () => {
  for (const p of ok(suggest(M(two(), { w: 2, g: 2 }, { apart: new Set([pair('w1', 'g1')]) })))) assert.ok(!(p.ids.includes('w1') && p.ids.includes('g1')))
})
test('says so when keeping people apart makes it impossible', () => {
  const r = suggest(M([P('w1', ['w']), P('g1', ['g'])], { w: 1, g: 1 }, { apart: new Set([pair('w1', 'g1')]) }))
  assert.deepEqual(r, { ok: false, reason: 'apart' })
})
test('prefers shared interests, free time and nearby', () => {
  const ppl = two(); ppl[2].interests = ['food']; ppl[5].interests = ['food']; ppl[0].distance = 'far'; ppl[1].free = ['weekendday']
  const [p] = ok(suggest(M(ppl, { w: 1, g: 1 }, { slot: 'weeknight' })))
  assert.deepEqual(p.ids, ['w3', 'g3'])
})
test('learns from who clicked', () => {
  const [p] = ok(suggest(M(two(), { w: 1, g: 1 }, { affinity: new Map([[pair('w2', 'g3'), 2]]) })))
  assert.deepEqual(p.ids, ['w2', 'g3'])
})
test('reasons never reveal private clicks', () => {
  const run = (aff: MatchInput['affinity']) => ok(suggest(M([P('a', ['w']), P('b', ['g'])], { w: 1, g: 1 }, { affinity: aff })))[0].why
  assert.deepEqual(run(new Map([[pair('a', 'b'), 5]])), run(new Map()))
})
test('warns when the time is bad for someone', () => {
  const [p] = ok(suggest(M([P('a', ['w'], { free: ['weekday'] }), P('b', ['g'])], { w: 1, g: 1 }, { slot: 'weeknight' })))
  assert.match(p.headsUp[0], /a is usually busy/)
})
test('replacement respects keep-apart and exclusions', () => {
  const r = replacement([two()[0]], M(two(), {}, { apart: new Set([pair('w1', 'g1')]), exclude: ['g2'] }))
  assert.equal(r?.id, 'g3')
})
test('balance spreads seats and respects limits', () => {
  assert.deepEqual(balance(6, [{ id: 'a', count: 9 }, { id: 'b', count: 1 }, { id: 'c', count: 9 }]), { a: 3, b: 1, c: 2 })
})
test('stays fast with a big address book', () => {
  const ppl = Array.from({ length: 300 }, (_, i) => P('p' + i, [['w', 'g', 'c'][i % 3]], { interests: [['food', 'art', 'tech'][i % 7 % 3]], vibes: [['funny', 'creative', 'chill'][i % 5 % 3]] }))
  const t = Date.now(); ok(suggest(M(ppl, { w: 3, g: 3, c: 2 }))); const ms = Date.now() - t
  assert.ok(ms < 1500, `took ${ms}ms`)
})
