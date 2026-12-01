import { Hono, type Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { createHash, createPrivateKey, randomBytes, randomInt, sign, timingSafeEqual } from 'node:crypto'
import { get, id, run, tx } from './db.ts'
import { body, DEMO, fail, ip, json, limit, ORIGIN, PROD, str } from './util.ts'

const E = process.env
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const secure = ORIGIN.startsWith('https://')
export const providers = {
  google: !!(E.GOOGLE_CLIENT_ID && E.GOOGLE_CLIENT_SECRET),
  apple: !!(E.APPLE_CLIENT_ID && E.APPLE_TEAM_ID && E.APPLE_KEY_ID && E.APPLE_PRIVATE_KEY),
  email: !!(E.RESEND_API_KEY && E.MAIL_FROM) || !PROD || !!DEMO,
  phone: !!(E.TWILIO_SID && E.TWILIO_TOKEN && E.TWILIO_FROM) || (!PROD && !DEMO),
}
export const user = (c: Context) => {
  const t = getCookie(c, 'sc')
  return (t && get('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires_at>?', sha(t), Date.now())) || null
}
export const need = (c: Context): any => user(c) ?? fail('Please sign in first.', 401)
function login(c: Context, userId: string) {
  const t = randomBytes(32).toString('base64url'), days = 60
  run('DELETE FROM sessions WHERE expires_at<?', Date.now())
  run('INSERT INTO sessions VALUES (?,?,?)', sha(t), userId, Date.now() + days * 864e5)
  setCookie(c, 'sc', t, { httpOnly: true, sameSite: 'Lax', secure, path: '/', maxAge: days * 86400 })
}
function findOrCreate(col: 'email' | 'phone', value: string, name = '') {
  return tx(() => {
    const u = get(`SELECT id FROM users WHERE ${col}=?`, value); if (u) return u.id as string
    const n = id(); run(`INSERT INTO users (id,${col},name,created_at) VALUES (?,?,?,?)`, n, value, name, Date.now()); return n
  })
}
export function normalize(raw: unknown): { kind: 'email' | 'phone'; value: string } {
  const s = str(raw, 200, 'This')
  if (s.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? { kind: 'email', value: s.toLowerCase() } : fail('That email looks off. Check it once more?')
  const p = s.replace(/[\s().-]/g, '').replace(/^00/, '+')
  return /^\+[1-9]\d{7,14}$/.test(p) ? { kind: 'phone', value: p } : fail('Start your phone number with a country code, like +44.')
}
async function deliver(kind: 'email' | 'phone', to: string, code: string) {
  const text = `${code} is your Square Circles code. It works for 10 minutes.`
  let res: Response | null = null
  if (kind === 'email' && E.RESEND_API_KEY && E.MAIL_FROM) res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${E.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: E.MAIL_FROM, to, subject: `${code} is your Square Circles code`, text }) })
  else if (kind === 'phone' && E.TWILIO_SID && E.TWILIO_TOKEN && E.TWILIO_FROM) res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${E.TWILIO_SID}/Messages.json`, { method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(`${E.TWILIO_SID}:${E.TWILIO_TOKEN}`).toString('base64') }, body: new URLSearchParams({ To: to, From: E.TWILIO_FROM, Body: text }) })
  if (res) { if (!res.ok) { console.error('code delivery failed', res.status, await res.text()); fail('We couldn’t send your code. Try again in a minute.', 503) } return true }
  if (PROD) fail('This sign-in option isn’t available yet.', 503)
  return false
}

export const auth = new Hono()
auth.get('/options', c => c.json({ ...providers, dev: !PROD && !DEMO }))
auth.post('/code', async c => {
  const { kind, value } = normalize((await body(c)).identifier)
  limit('code:' + ip(c), DEMO ? 300 : 20, 36e5); limit('code:' + value, 5, 9e5)
  const code = DEMO || String(randomInt(1e6)).padStart(6, '0')
  run('INSERT INTO login_codes VALUES (?,?,0,?) ON CONFLICT(identifier) DO UPDATE SET hash=excluded.hash, attempts=0, expires_at=excluded.expires_at', value, sha(value + code), Date.now() + 6e5)
  if (DEMO) return c.json({ identifier: value, demo: true })
  const sent = await deliver(kind, value, code)
  return c.json({ identifier: value, devCode: sent ? undefined : code })
})
auth.post('/verify', async c => {
  const b = await body(c), { kind, value } = normalize(b.identifier)
  limit('verify:' + ip(c), DEMO ? 300 : 60, 36e5)
  // Everyone shares the demo code, so guesses are capped across all addresses and visitors.
  if (DEMO) {
    const g = get("SELECT attempts,expires_at FROM login_codes WHERE identifier='demo-guesses'"), live = g && g.expires_at > Date.now()
    if (live && g.attempts >= 300) return fail('That’s a lot of tries. Take a breather and try again soon.', 429)
    run("INSERT INTO login_codes VALUES ('demo-guesses','',?,?) ON CONFLICT(identifier) DO UPDATE SET attempts=excluded.attempts, expires_at=excluded.expires_at", live ? g.attempts + 1 : 1, live ? g.expires_at : Date.now() + 36e5)
  }
  const row = get('SELECT * FROM login_codes WHERE identifier=?', value)
  if (!row || row.expires_at < Date.now() || row.attempts >= 5) return fail('That code has expired. Ask for a fresh one.')
  run('UPDATE login_codes SET attempts=attempts+1 WHERE identifier=?', value)
  if (!timingSafeEqual(Buffer.from(sha(value + str(b.code, 6))), Buffer.from(row.hash))) return fail('Not quite. Check the code and try again.')
  run('DELETE FROM login_codes WHERE identifier=?', value)
  login(c, findOrCreate(kind, value)); return c.json({ ok: true })
})
auth.post('/logout', c => { const t = getCookie(c, 'sc'); if (t) run('DELETE FROM sessions WHERE hash=?', sha(t)); deleteCookie(c, 'sc', { path: '/' }); return c.json({ ok: true }) })

const OIDC = {
  google: { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', iss: ['https://accounts.google.com', 'accounts.google.com'], scope: 'openid email profile', client: () => E.GOOGLE_CLIENT_ID!, secret: () => E.GOOGLE_CLIENT_SECRET! },
  apple: { auth: 'https://appleid.apple.com/auth/authorize', token: 'https://appleid.apple.com/auth/token', iss: ['https://appleid.apple.com'], scope: 'name email', client: () => E.APPLE_CLIENT_ID!, secret: appleSecret },
}
function appleSecret() {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000)
  const data = `${enc({ alg: 'ES256', kid: E.APPLE_KEY_ID })}.${enc({ iss: E.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: E.APPLE_CLIENT_ID })}`
  return `${data}.${sign('sha256', Buffer.from(data), { key: createPrivateKey(E.APPLE_PRIVATE_KEY!.replace(/\\n/g, '\n')), dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
}
const which = (c: Context) => { const p = c.req.param('p') as 'google' | 'apple'; return (p === 'google' || p === 'apple') && providers[p] ? p : fail('This sign-in option isn’t available yet.', 404) }
auth.get('/oauth/:p', c => {
  const p = which(c), o = OIDC[p], state = randomBytes(16).toString('hex'), nonce = randomBytes(16).toString('hex')
  // Apple posts back cross-site, so its state cookie has to be SameSite=None (needs https).
  setCookie(c, 'sc_oauth', `${state}.${nonce}`, { httpOnly: true, secure: secure || p === 'apple', sameSite: p === 'apple' ? 'None' : 'Lax', path: '/', maxAge: 600 })
  return c.redirect(`${o.auth}?${new URLSearchParams({ client_id: o.client(), redirect_uri: `${ORIGIN}/api/auth/oauth/${p}/callback`, response_type: 'code', scope: o.scope, state, nonce, ...(p === 'apple' ? { response_mode: 'form_post' } : {}) })}`)
})
auth.on(['GET', 'POST'], '/oauth/:p/callback', async c => {
  const p = which(c), o = OIDC[p], q: any = c.req.method === 'POST' ? await c.req.parseBody() : c.req.query()
  const [state, nonce] = (getCookie(c, 'sc_oauth') ?? '').split('.'); deleteCookie(c, 'sc_oauth', { path: '/' })
  if (!state || q.state !== state || !q.code) return c.redirect('/auth?oops=1', 303)
  const res = await fetch(o.token, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: q.code, client_id: o.client(), client_secret: o.secret(), redirect_uri: `${ORIGIN}/api/auth/oauth/${p}/callback` }) })
  if (!res.ok) { console.error('oauth token', p, res.status); return c.redirect('/auth?oops=1', 303) }
  // The token comes straight from the provider over TLS, so claims are checked without a signature check (OIDC core 3.1.3.7).
  const claims = json(Buffer.from(((await res.json()) as any).id_token.split('.')[1], 'base64url').toString())
  const verified = claims.email_verified === true || claims.email_verified === 'true'
  if (!o.iss.includes(claims.iss) || claims.aud !== o.client() || claims.nonce !== nonce || claims.exp * 1000 < Date.now() || !claims.sub) return c.redirect('/auth?oops=1', 303)
  let uid = get('SELECT user_id FROM identities WHERE provider=? AND subject=?', p, claims.sub)?.user_id
  if (!uid) {
    if (!claims.email || !verified) return c.redirect('/auth?oops=1', 303)
    let name = str(claims.name, 60); try { const n = json(q.user).name; name ||= str(`${n.firstName ?? ''} ${n.lastName ?? ''}`, 60) } catch {}
    uid = findOrCreate('email', claims.email.toLowerCase(), name); run('INSERT INTO identities VALUES (?,?,?)', p, claims.sub, uid)
  }
  login(c, uid); return c.redirect('/home', 303)
})
