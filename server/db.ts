import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomBytes } from 'node:crypto'

const VERCEL = !!process.env.VERCEL
const path = VERCEL ? '/tmp/square-circles.db' : process.env.DATABASE_PATH ?? 'data/square-circles.db'
if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
let db: DatabaseSync

const migrations = [`
CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT UNIQUE, phone TEXT UNIQUE, name TEXT NOT NULL DEFAULT '',
  style TEXT NOT NULL DEFAULT '{}', onboarded INTEGER NOT NULL DEFAULT 0,
  plan TEXT NOT NULL DEFAULT 'free', trial_used INTEGER NOT NULL DEFAULT 0, credits INTEGER NOT NULL DEFAULT 0,
  stripe_customer TEXT UNIQUE, stripe_subscription TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE identities (provider TEXT NOT NULL, subject TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY(provider,subject));
CREATE TABLE sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE login_codes (identifier TEXT PRIMARY KEY, hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL);
CREATE TABLE circles (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL, color INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE contacts (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL, photo TEXT,
  interests TEXT NOT NULL DEFAULT '[]', vibes TEXT NOT NULL DEFAULT '[]', dietary TEXT NOT NULL DEFAULT '[]',
  free TEXT NOT NULL DEFAULT '[]', distance TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
CREATE TABLE contact_circles (contact_id TEXT NOT NULL REFERENCES contacts ON DELETE CASCADE, circle_id TEXT NOT NULL REFERENCES circles ON DELETE CASCADE, PRIMARY KEY(contact_id,circle_id));
CREATE TABLE apart (a TEXT NOT NULL REFERENCES contacts ON DELETE CASCADE, b TEXT NOT NULL REFERENCES contacts ON DELETE CASCADE, PRIMARY KEY(a,b));
CREATE TABLE rituals (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, cadence TEXT NOT NULL, next_at TEXT NOT NULL, tz TEXT NOT NULL, anchor_day INTEGER NOT NULL, source_event TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE events (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, title TEXT NOT NULL, type TEXT NOT NULL, vibe TEXT NOT NULL,
  size INTEGER NOT NULL, starts_at TEXT, tz TEXT NOT NULL, venue TEXT, venue_mode TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', mix TEXT NOT NULL DEFAULT '{}',
  why TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'live', ritual_id TEXT REFERENCES rituals ON DELETE SET NULL, created_at INTEGER NOT NULL
);
CREATE TABLE date_options (id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events ON DELETE CASCADE, starts_at TEXT NOT NULL);
CREATE TABLE venue_options (id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events ON DELETE CASCADE, name TEXT NOT NULL);
CREATE TABLE guests (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events ON DELETE CASCADE, contact_id TEXT REFERENCES contacts ON DELETE SET NULL,
  name TEXT NOT NULL, photo TEXT, circle_name TEXT NOT NULL, circle_color INTEGER NOT NULL, token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending', dietary TEXT NOT NULL DEFAULT '[]', shared INTEGER NOT NULL DEFAULT 0, UNIQUE(event_id,contact_id)
);
CREATE TABLE votes (guest_id TEXT NOT NULL REFERENCES guests ON DELETE CASCADE, option_id TEXT NOT NULL, PRIMARY KEY(guest_id,option_id));
CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL REFERENCES events ON DELETE CASCADE, author TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE reactions (message_id INTEGER NOT NULL REFERENCES messages ON DELETE CASCADE, author TEXT NOT NULL, emoji TEXT NOT NULL, PRIMARY KEY(message_id,author,emoji));
CREATE TABLE feedback (event_id TEXT NOT NULL REFERENCES events ON DELETE CASCADE, author TEXT NOT NULL, rating INTEGER NOT NULL, again TEXT NOT NULL, clicked TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, PRIMARY KEY(event_id,author));
CREATE TABLE favorites (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE, name TEXT NOT NULL, contact_ids TEXT NOT NULL);
CREATE TABLE stripe_events (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL);
CREATE INDEX i_circles ON circles(user_id); CREATE INDEX i_contacts ON contacts(user_id); CREATE INDEX i_events ON events(user_id);
CREATE INDEX i_guests ON guests(event_id); CREATE INDEX i_messages ON messages(event_id,id);
`]
function open() {
  db = new DatabaseSync(path)
  // On Vercel the whole database must live in the one file, with no write-ahead log beside it.
  db.exec(`PRAGMA journal_mode=${VERCEL ? 'MEMORY' : 'WAL'}; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;`)
  const at = (db.prepare('PRAGMA user_version').get() as any).user_version as number
  for (let i = at; i < migrations.length; i++) {
    db.exec('BEGIN')
    try { db.exec(migrations[i]); db.exec(`PRAGMA user_version=${i + 1}`); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
  }
}
if (VERCEL) rmSync(path, { force: true })
open()
/** Used on Vercel to swap the whole database in and out. */
export function load(data: Uint8Array | null) { db.close(); rmSync(path, { force: true }); if (data) writeFileSync(path, data); open() }
export const dump = () => readFileSync(path)
export const changes = () => (db.prepare('SELECT total_changes() n').get() as any).n as number

export const id = () => randomBytes(9).toString('base64url')
export const all = <T = any>(sql: string, ...p: any[]) => db.prepare(sql).all(...p) as T[]
export const get = <T = any>(sql: string, ...p: any[]) => db.prepare(sql).get(...p) as T | undefined
export const run = (sql: string, ...p: any[]) => db.prepare(sql).run(...p)
/** Callers must be synchronous: an await inside would let other requests join the transaction. */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
}
