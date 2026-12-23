import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pages } from './site/index.mjs'
import { html as wall } from './site/wall.mjs'

// Preserve the project prefix during local preview and browser tests.
const root = '.tmp/pages/CapViz'
rmSync(root, { recursive: true, force: true })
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

// The public page. Its film pipeline in site/film stays out of the site.
copy('site/base.css', 'base.css')
copy('site/site.css', 'site.css')
copy('site/pages.css', 'pages.css')
copy('site/preview.png', 'preview.png')
include('site/js', /\.js$/, 'js')
include('site/voice', /^(voice\.json|.*\.mp3)$/, 'voice')
include('site/media', /\.(mp4|webp|vtt)$/, 'media')
copy('web/index.html', 'workbench/index.html')
copy('web/mark.svg')
copy('web/touch.png')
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
include(
  'dist',
  /^(capviz|index|core|algorithms|evaluation|render|model|scene|views|dom|office)\b.*\.js$/,
  'lib',
)
include('schema', /\.json$/)
include('models', /\.(json|tsv)$/)
include('fonts', /\.(woff2|css)$|^LICENSE$/)
// A finished package of each version, for tools that do not build a package from GitHub. The files are
// in the repository and are not made here: a lock file holds the hash of the file, so it can never change.
include('site/packages', /^capviz-\d+\.\d+\.\d+\.tgz$/, 'packages')
// The home page, with its wall of views.
const place = '<div class="wall" id="wall">'
writeFileSync(
  join(root, 'index.html'),
  readFileSync('site/index.html', 'utf8').replace(place, () => place + wall()),
)
// The pages for each view, the templates, the demos and the guides.
for (const { path, text, from } of await pages()) {
  const file = join(root, path)
  mkdirSync(dirname(file), { recursive: true })
  if (from) copyFileSync(from, file)
  else writeFileSync(file, text)
}
