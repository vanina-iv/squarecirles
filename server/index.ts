import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { getRequestListener } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { app, page } from './app.ts'
import { seed } from './seed.ts'
import { DEMO, PROD } from './util.ts'

const port = Number(process.env.PORT ?? 3100)
if (DEMO) seed()
if (PROD) {
  if (!process.env.APP_URL && !process.env.RENDER_EXTERNAL_URL) throw new Error('Set APP_URL to your public https address before starting in production.')
  const html = readFileSync('dist/index.html', 'utf8')
  app.use('*', async (c, next) => { await next(); c.header('referrer-policy', 'same-origin'); c.header('x-frame-options', 'DENY'); c.header('strict-transport-security', 'max-age=31536000'); if (DEMO) c.header('x-robots-tag', 'noindex') })
  app.get('/assets/*', serveStatic({ root: './dist', onFound: (_, c) => { c.header('cache-control', 'public, max-age=31536000, immutable') } }))
  app.get('/:file{.+\\.(png|svg|ico|webmanifest)}', serveStatic({ root: './dist' }))
  app.get('*', c => c.html(page(html, c.req.path), 200, { 'cache-control': 'no-cache' }))
  createServer(getRequestListener(app.fetch)).listen(port, () => console.log(`Square Circles on ${port}`))
} else {
  const { createServer: vite } = await import('vite')
  const api = getRequestListener(app.fetch), server = createServer()
  const v = await vite({ server: { middlewareMode: true, hmr: { server } } })
  server.on('request', (req, res) => {
    if (req.url?.startsWith('/api/')) return void api(req, res)
    v.middlewares(req, res, async () => {
      try { res.setHeader('content-type', 'text/html'); res.end(page(await v.transformIndexHtml(req.url!, readFileSync('web/index.html', 'utf8')), req.url!.split('?')[0])) } catch (e) { res.statusCode = 500; res.end(String(e)) }
    })
  })
  server.listen(port, () => console.log(`Square Circles on http://localhost:${port}`))
}
