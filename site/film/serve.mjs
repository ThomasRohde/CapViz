// The finished site from .tmp/pages, with the files in site/ on top of it. So
// a change to the page or the film shows after a reload, without a build.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.vtt': 'text/vtt; charset=utf-8',
}
const base = fileURLToPath(new URL('../../', import.meta.url))

export async function serve(port = 0) {
  const server = createServer(async (request, response) => {
    let path = normalize(decodeURIComponent(request.url.split('?')[0]))
    if (path.endsWith('/')) path += 'index.html'
    const places = [
      join(base, 'site', path),
      join(base, '.tmp/pages/CapViz', path),
      join(base, '.tmp', path),
    ]
    // The build fills the gaps in the source of the home page.
    if (path === '/index.html') places.reverse()
    for (const file of path.includes('..') ? [] : places)
      try {
        const body = await readFile(file)
        response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
        return response.end(body)
      } catch {
        // Not in this folder. Try the next one.
      }
    response.writeHead(404).end()
  })
  await new Promise((done) => server.listen(port, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log((await serve(4190)).url)
