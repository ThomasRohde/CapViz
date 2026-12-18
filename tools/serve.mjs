import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname } from 'node:path'
const types = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=UTF-8',
  '.txt': 'text/plain; charset=UTF-8',
  '.woff2': 'font/woff2',
}
const pages = process.argv.includes('--pages')
const port = Number(process.env.PORT ?? (pages ? 4187 : process.argv[2]) ?? 4186)
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1')
    let path = decodeURIComponent(url.pathname)
    if (!pages && (path === '/' || path === '/workbench/')) path = '/web/index.html'
    if (path.endsWith('/')) path += 'index.html'
    const allowed = pages
      ? /^\/CapViz\/[a-zA-Z0-9._\/-]+$/
      : /^\/(web|dist|data|research\/gallery|research\/results|docs)\/[a-zA-Z0-9._\/-]+$/
    if (!allowed.test(path) || path.includes('..') || !types[extname(path)]) throw Error()
    const file = await readFile(
      fileURLToPath(new URL((pages ? '../.tmp/pages' : '..') + path, import.meta.url)),
    )
    res.writeHead(200, {
      'Content-Type': types[extname(path)],
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(file)
  } catch {
    res.writeHead(404)
    res.end('Not found')
  }
})
// When the port is in use, try the next ones, then let the system pick one.
let attempt = port
server.on('error', (error) => {
  if (error.code !== 'EADDRINUSE' || attempt === 0) throw error
  const busy = attempt
  attempt = attempt < port + 20 && attempt < 65535 ? attempt + 1 : 0
  console.log('Port ' + busy + ' is in use. Trying ' + (attempt || 'a free port') + '.')
  server.listen(attempt, '127.0.0.1')
})
server.on('listening', () =>
  console.log('CapViz http://127.0.0.1:' + server.address().port + (pages ? '/CapViz/' : '/')),
)
server.listen(port, '127.0.0.1')
