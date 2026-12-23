// The page for a wrong address, 404.html. It is a map of the site: each box is a page, and one box
// is not there. GitHub Pages shows this file at each depth, so all its addresses start at the host.
import { readFileSync } from 'node:fs'
import { views } from '../../dist/capviz.js'
import { games } from './play.mjs'
import { address, page } from './shell.mjs'

const root = new URL(address).pathname
const title = (id) => views.find((v) => v.id === id)?.title
const model = (id) => JSON.parse(readFileSync(`models/${id}.json`, 'utf8')).name
const game = (id) => games.find((g) => g.id === id)?.name
const guide = (_, text) => /<title>([^<]*?)( \| CapViz docs)?<\/title>/.exec(text)[1]

/** The parts of the site, with a colour from the maps. White or the dark ink is easy to read on it. */
const parts = [
  { at: 'views/', name: 'Views', color: '#2b6cb0', ink: '#fff', of: title },
  { at: 'templates/', name: 'Templates', color: '#d99a00', ink: '#102b35', of: model },
  { at: 'play/', name: 'Games', color: '#c23a3a', ink: '#fff', of: game },
  { at: 'docs/', name: 'Guides', color: '#6b55c9', ink: '#fff', of: guide },
]

const box = (to, name) => `<li><a href="${root + to}">${name}</a></li>`
const part = ({ name, color, ink, id = name.toLowerCase(), to }, boxes) =>
  `<section class="part ${id}" style="--part: ${color}; --part-ink: ${ink}">
  <h2>${to ? `<a href="${root + to}">${name}</a>` : name}</h2>
  <ul>${boxes.join('')}</ul>
</section>`

/** `files` are the other pages: a new view or a new guide comes to the map by itself. */
export function build(files) {
  const below = ({ at, of }) =>
    files.flatMap(({ path, text }) => {
      const id = path.startsWith(at) ? /^([^/]+)\/index\.html$/.exec(path.slice(at.length))?.[1] : undefined
      const name = id && of(id, text)
      return name ? [box(at + id + '/', name)] : []
    })
  const main = `<div class="lost">
  <div class="words">
    <h1>This page fell off the map.</h1>
    <p>There is no page at this address. The rest of the map is complete, and each box is a link.</p>
    <p id="near" role="status"></p>
    <p class="actions"><a class="button" href="${root}">Go to the home page</a><a class="button quiet" href="${root}atlas/">Open the app</a></p>
  </div>
  <nav class="site" id="site" aria-label="All pages">
${parts.map((p) => part({ ...p, to: p.at }, below(p))).join('\n')}
${part({ name: 'Try it', id: 'apps', color: '#087961', ink: '#fff' }, [
  box('atlas/', 'CapViz Atlas'),
  box('#large', '3,000 capabilities'),
  box('#drop', 'Open your file'),
  box('#stop', 'Stop a system'),
  box('workbench/', 'Layout workbench'),
  '<li class="hole" aria-hidden="true"><span>This page</span></li>',
])}
  </nav>
</div>`
  return [
    {
      path: '404.html',
      text: page({
        path: '404.html',
        root,
        listed: false,
        title: 'Page not found | CapViz',
        description: 'There is no page at this address.',
        main,
        styles: ['missing.css'],
        scripts: ['js/missing.js'],
      }),
    },
    { path: 'missing.css', from: 'site/missing.css' },
  ]
}
