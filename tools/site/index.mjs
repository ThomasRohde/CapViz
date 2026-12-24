// All pages below the home page. Each part gives a list of files: { path, text } for a file that
// it makes, or { path, from } for a file that it copies. `listed: false` keeps a page out of the
// site map.
import { address } from './shell.mjs'
import * as docs from './docs.mjs'
import * as missing from './missing.mjs'
import * as play from './play.mjs'
import * as templates from './templates.mjs'
import * as views from './views.mjs'

export async function pages() {
  const files = []
  for (const part of [views, templates, play, docs]) files.push(...(await part.build()))
  files.push(...missing.build(files))
  const listed = files.filter((f) => f.path.endsWith('index.html') && f.listed !== false)
  const addresses = ['', 'atlas/', ...listed.map((f) => f.path.replace(/index\.html$/, ''))]
  const urls = addresses.map((a) => `  <url><loc>${address + a}</loc></url>`).join('\n')
  files.push({
    path: 'sitemap.xml',
    text: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  })
  return files
}
