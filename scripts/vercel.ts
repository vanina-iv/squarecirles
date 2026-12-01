// Packages the site for Vercel (Build Output API): static files plus one function.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { build } from 'vite'
const out = '.vercel/output', fn = out + '/functions/index.func'
rmSync(out, { recursive: true, force: true })
await build()
await build({ configFile: false, publicDir: false, ssr: { noExternal: true, external: ['pg-native', 'pg-cloudflare'] }, build: { ssr: 'server/vercel.ts', outDir: fn, target: 'node24', minify: false, rollupOptions: { output: { format: 'es', entryFileNames: 'index.mjs' } } } })
mkdirSync(out + '/static', { recursive: true }); cpSync('dist', out + '/static', { recursive: true })
// The page itself comes from the function, which fills in link previews.
cpSync('dist/index.html', fn + '/app.html'); rmSync(out + '/static/index.html')
writeFileSync(fn + '/.vc-config.json', JSON.stringify({ runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30, regions: ['fra1'] }))
writeFileSync(out + '/config.json', JSON.stringify({ version: 3, routes: [
  { src: '/assets/.*', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
  { handle: 'filesystem' }, { src: '/.*', dest: '/index' },
] }))
