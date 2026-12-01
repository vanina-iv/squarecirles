// Vercel entry. Functions have no lasting disk, so the SQLite file is kept in Postgres: each request
// starts from the latest copy, and a save only lands if nobody else saved first (otherwise it reruns).
// Right for a demo. With many simultaneous hosts, move to a plain Postgres schema or a server with a disk.
import { readFileSync } from 'node:fs'
import { getRequestListener } from '@hono/node-server'
import pg from 'pg'
import { app, page } from './app.ts'
import { changes, dump, load } from './db.ts'
import { seed } from './seed.ts'
import { DEMO } from './util.ts'

const html = readFileSync(new URL('./app.html', import.meta.url), 'utf8')
const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL
const pool = url ? new pg.Pool({ connectionString: url, max: 1, idleTimeoutMillis: 5000, connectionTimeoutMillis: 8000 }) : null
pool?.on('error', e => console.error('database connection', e.message))
let table: Promise<unknown> | null = null, version = -1, clean = 0, queue: Promise<unknown> = Promise.resolve()

async function pull() {
  if (!pool) throw new Error('DATABASE_URL is missing. Add a Neon database under Storage in Vercel, then redeploy.')
  // Two cold starts can race to create the table; the loser just retries.
  const make = () => pool.query('CREATE TABLE IF NOT EXISTS square_circles (id int PRIMARY KEY, version int NOT NULL, data bytea NOT NULL)')
  await (table ??= make().catch(make).catch(e => { table = null; throw e }))
  const now = (await pool.query('SELECT version FROM square_circles WHERE id=1')).rows[0]?.version ?? 0
  if (now !== version || changes() !== clean) {
    if (now === 0) { load(null); version = 0; clean = changes(); if (DEMO) seed(); return }
    const r = (await pool.query('SELECT version,data FROM square_circles WHERE id=1')).rows[0]
    load(r.data); version = r.version; clean = changes()
  }
}
async function push() {
  if (changes() === clean) return true
  const data = dump(), n = version === 0
    ? await pool!.query('INSERT INTO square_circles VALUES (1,1,$1) ON CONFLICT DO NOTHING', [data])
    : await pool!.query('UPDATE square_circles SET version=version+1, data=$1 WHERE id=1 AND version=$2', [data, version])
  if (n.rowCount !== 1) { version = -1; return false }
  version++; clean = changes(); return true
}
/** One request at a time per instance, so nobody's half-finished work is saved or reloaded over. */
function alone<T>(fn: () => Promise<T>): Promise<T> { const r = queue.then(fn, fn); queue = r.catch(() => {}); return r }

async function handle(req: Request, env: any): Promise<Response> {
  const path = new URL(req.url).pathname
  const head = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }
  try {
    if (path.startsWith('/i/')) return await alone(async () => { await pull(); const h = page(html, path); return await push() ? new Response(h, { headers: head }) : new Response(page(html, '/'), { headers: head }) })
    if (!path.startsWith('/api/')) return new Response(page(html, path), { headers: head })
    if (Number(req.headers.get('content-length')) > 200_000) return Response.json({ error: 'That’s too big to send.' }, { status: 413 })
    const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer()
    return await alone(async () => {
      for (let i = 0; i < 12; i++) {
        await pull()
        const res = await app.fetch(new Request(req.url, { method: req.method, headers: req.headers, body }), env)
        if (await push()) return res
        await new Promise(r => setTimeout(r, Math.random() * 60 * (i + 1)))
      }
      return Response.json({ error: 'It’s busy at the table. Try again in a moment.' }, { status: 503 })
    })
  } catch (e) {
    version = -1; console.error(e)
    return Response.json({ error: 'We couldn’t reach our address book. Try again in a moment.' }, { status: 503 })
  }
}
export default getRequestListener(async (req, env) => {
  const res = await handle(req, env), h = new Headers(res.headers)
  h.set('referrer-policy', 'same-origin'); h.set('x-frame-options', 'DENY'); h.set('strict-transport-security', 'max-age=31536000')
  if (DEMO) h.set('x-robots-tag', 'noindex')
  return new Response(res.body, { status: res.status, headers: h })
}, { overrideGlobalObjects: false })
