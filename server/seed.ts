// Fills a demo account: npm run seed, then sign in as demo@example.com.
import { get, id, run, tx } from './db.ts'
import { DEMO, PROD } from './util.ts'
const EMAIL = 'demo@example.com'
const P: [string, string[], string, string, string, string][] = [
  ['Maya Lindqvist', ['Work'], 'creative,funny', 'food,travel,design', 'near', 'weeknight,weekendday'], ['Tom Okafor', ['Work'], 'analytical,chill', 'tech,food,music', 'near', 'weeknight'], ['Priya Shah', ['Work'], 'ambitious,connector', 'startups,books,travel', 'across', 'weeknight,weekendnight'],
  ['Luca Romano', ['Gym'], 'sporty,funny', 'fitness,food,nature', 'near', 'weeknight,weekendday'], ['Hana Kim', ['Gym', 'Creative friends'], 'introvert friendly,creative', 'art,wellness,photography', 'near', 'weeknight,weekendday'], ['Dre Wilson', ['Gym'], 'sporty,chill', 'fitness,music,travel', 'across', 'weekendday'],
  ['Inês Duarte', ['Creative friends'], 'creative,deep thinker', 'film,art,food', 'near', 'weeknight,weekendnight'], ['Noor Haddad', ['Creative friends'], 'funny,connector', 'music,fashion,travel', 'near', 'weeknight'], ['Oskar Weber', ['Creative friends'], 'deep thinker,analytical', 'books,design,film', 'far', 'weekendday'],
  ['Zoe Martin', ['College'], 'chill,introvert friendly', 'books,nature,food', 'near', 'weeknight,weekendday'], ['Ben Adeyemi', ['College'], 'ambitious,funny', 'startups,games,food', 'across', 'weeknight'], ['Clara Novak', ['College'], 'connector,creative', 'travel,music,food', 'near', 'weeknight,weekendnight'],
]
export const seed = () => tx(() => {
  if (PROD && !DEMO) throw new Error('Sample data is for local development and demos only.')
  if (get('SELECT 1 FROM users WHERE email=?', EMAIL)) return
  const now = Date.now(), u = id(); run('INSERT INTO users (id,email,name,style,onboarded,created_at) VALUES (?,?,?,?,1,?)', u, EMAIL, 'Vee Demo', JSON.stringify({ type: 'dinner', vibe: 'deep', size: 6, when: 'weeknight', bold: 'bold' }), now)
  const cs = Object.fromEntries(['Work', 'Gym', 'Creative friends', 'College'].map((n, i) => { const c = id(); run('INSERT INTO circles VALUES (?,?,?,?,?)', c, u, n, i, now + i); return [n, { id: c, n, i }] }))
  const ids: Record<string, string> = {}
  for (const [name, circles, vibes, interests, distance, free] of P) { const c = id(); ids[name] = c; run('INSERT INTO contacts (id,user_id,name,interests,vibes,free,distance,dietary,created_at) VALUES (?,?,?,?,?,?,?,?,?)', c, u, name, JSON.stringify(interests.split(',')), JSON.stringify(vibes.split(',')), JSON.stringify(free.split(',')), distance, name.startsWith('Inês') ? '["vegetarian"]' : '[]', now); for (const x of circles) run('INSERT INTO contact_circles VALUES (?,?)', c, cs[x].id) }
  const e = id(), who: [string, string][] = [['Maya Lindqvist', 'Work'], ['Tom Okafor', 'Work'], ['Luca Romano', 'Gym'], ['Inês Duarte', 'Creative friends']]
  run('INSERT INTO events (id,user_id,title,type,vibe,size,starts_at,tz,venue,venue_mode,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', e, u, 'Brunch', 'brunch', 'fun', 4, new Date(now - 3 * 864e5).toISOString(), 'Europe/London', 'Sunny brunch café', 'host', now - 10 * 864e5)
  for (const [n, c] of who) run(`INSERT INTO guests (id,event_id,contact_id,name,circle_name,circle_color,token,status,shared) VALUES (?,?,?,?,?,?,?,'yes',1)`, id(), e, ids[n], n, c, cs[c].i, id() + id())
})
if (import.meta.main) { seed(); console.log('Ready. Sign in as ' + EMAIL) }
