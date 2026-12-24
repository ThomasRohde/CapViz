import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname } from 'node:path'
const types = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.vtt': 'text/vtt; charset=UTF-8',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=UTF-8',
  '.txt': 'text/plain; charset=UTF-8',
  '.tsv': 'text/plain; charset=UTF-8',
  '.csv': 'text/csv; charset=UTF-8',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
  '.tgz': 'application/gzip',
}
const pages = process.argv.includes('--pages')
const port = Number(process.env.PORT ?? (pages ? 4187 : process.argv[2]) ?? 4186)
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1')
    let path = decodeURIComponent(url.pathname)
    if (!pages && path === '/') {
      res.writeHead(302, { Location: './atlas/' })
      return res.end()
    }
    if (!pages && path === '/workbench/') path = '/web/index.html'
    if (path.endsWith('/')) path += 'index.html'
    // The same addresses as on the public site: the app, and the library beside it.
    if (!pages) {
      path = path.replace(/^\/atlas\/(.+\.js)$/, '/dist/atlas/$1').replace(/^\/atlas\//, '/app/')
      path = path.replace(/^\/lib\//, '/dist/').replace(/^\/(js\/voice\.js|voice\/)/, '/site/$1')
    }
    const allowed = pages
      ? /^\/CapViz\/[a-zA-Z0-9._\/-]+$/
      : /^\/(app|site|web|dist|data|models|fonts|schema|research\/gallery|research\/results|docs)\/[a-zA-Z0-9._\/-]+$/
    if (!allowed.test(path) || path.includes('..') || !types[extname(path)]) throw Error()
    const file = await readFile(
      fileURLToPath(new URL((pages ? '../.tmp/pages' : '..') + path, import.meta.url)),
    )
    const head = {
      'Content-Type': types[extname(path)],
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
    }
    // A video player asks for a part of the file when the reader moves to another time.
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
    const from = Number(range?.[1])
    if (range && from < file.length) {
      const to = Math.min(range[2] ? Number(range[2]) : Infinity, file.length - 1)
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${from}-${to}/${file.length}` })
      return res.end(file.subarray(from, to + 1))
    }
    res.writeHead(200, head)
    res.end(file)
  } catch {
    // GitHub Pages shows 404.html for each address that does not exist.
    const file = pages && fileURLToPath(new URL('../.tmp/pages/CapViz/404.html', import.meta.url))
    const page = file && (await readFile(file).catch(() => null))
    res.writeHead(404, page ? { 'Content-Type': types['.html'], 'Cache-Control': 'no-store' } : {})
    res.end(page || 'Not found')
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
