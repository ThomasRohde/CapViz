// The home page: site/index.html with the wall of views, and with a list of the modules that the first
// view needs. With the list, the browser loads all of them at the same time.
import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { html } from './wall.mjs'

/** The views of the opening and the story. site/js/main.js loads them at the start. */
const first = ['territory', 'iris', 'map', 'shockwave', 'fog', 'sealevel']

function modules() {
  const seen = new Set()
  const visit = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    const imports = /^(?:import|export)\s(?:[^'";]*?\sfrom\s)?['"](\.[^'"]+)['"]/gm
    for (const [, to] of readFileSync(file, 'utf8').matchAll(imports))
      visit(join(dirname(file), to.replace(/^\.\.\/lib\//, '../../dist/')))
  }
  visit('site/js/main.js')
  for (const id of first) visit(`dist/views/${id}.js`)
  return [...seen].map((f) =>
    f.startsWith('dist') ? 'lib/' + relative('dist', f).replaceAll('\\', '/') : f.replace(/^site\//, ''),
  )
}

/** `talks` comes from tools/site/ask.mjs. */
export function home(talks, wall = html()) {
  const links = modules().map((m) => `<link rel="modulepreload" href="${m}" />`)
  return readFileSync('site/index.html', 'utf8')
    .replace(/<!-- tools\/site\/home\.mjs[^>]*-->/, () => links.join('\n    '))
    .replace('<div class="wall" id="wall">', (place) => place + wall)
    .replace(/<div class="chips" id="askWhat"[^>]*>/, (place) => place + talks.buttons)
    .replace('<div class="script">', (place) => place + talks.talks)
}
