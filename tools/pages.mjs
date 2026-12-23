import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { layout, renderSvg } from '../dist/index.js'
import { mapArt } from './map-art.mjs'

// Preserve the project prefix during local preview and browser tests.
const root = '.tmp/pages/CapViz'
function copy(from, to = from) {
  const file = join(root, to)
  mkdirSync(dirname(file), { recursive: true })
  copyFileSync(from, file)
}
function include(dir, allowed, to = dir) {
  for (const name of readdirSync(dir, { recursive: true })) {
    if (allowed.test(name)) copy(join(dir, name), join(to, name))
  }
}

mkdirSync(root, { recursive: true })
const html = readFileSync('site/index.html', 'utf8').replace('<!-- artwork -->', mapArt())
writeFileSync(join(root, 'index.html'), html)
const telecom = JSON.parse(readFileSync('data/telecom.json', 'utf8'))
writeFileSync(join(root, 'telecom.svg'), renderSvg(layout(telecom)))
for (const name of [
  'home.css',
  'examples.js',
  'preview.png',
  'fonts/LICENSE',
  'fonts/dm-sans-latin-wght-normal.woff2',
])
  copy('site/' + name, name)
copy('web/index.html', 'workbench/index.html')
copy('web/mark.svg')
copy('web/studio.css')
copy('web/workbench.css')
copy('examples/fulfilment.json')
copy('LICENSE', 'LICENSE.txt')
include('dist', /\.js$/)
include('data', /\.(json|txt)$/)
include('research/gallery', /\.(html|css|js|png|svg)$/)
include('research/results', /\.json$/)
// The demo app, and beside it the library as browser modules, the sample models and the fonts.
include('app', /\.(html|css|svg)$/, 'atlas')
include('dist/atlas', /\.js$/, 'atlas')
include('dist', /^(capviz|index|core|algorithms|evaluation|render|model|scene|views|dom)\b.*\.js$/, 'lib')
include('schema', /\.json$/)
include('models', /\.(json|tsv)$/)
include('fonts', /\.(woff2|css)$|^LICENSE$/)
