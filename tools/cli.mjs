import { chmodSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { brotliCompressSync } from 'node:zlib'
import { views } from '../dist/capviz.js'
import { pages } from '../site/content/views.mjs'
import { bundle, fonts, open, pageModules, text, version } from './page-kit.mjs'
import { about, plain } from './skill.mjs'

// `node tools/cli.mjs` puts the command line, the library, the guides, the skills, the samples and the fonts into
// one file: dist/bin/capviz.mjs. It needs Node.js and nothing else, so a person can copy it to any place.
// `bundle` makes a function from each module. The page of `capviz draw --out map.html` gets the same functions.

// The command line itself, and the modules that a page starts in the browser.
const { code, needs } = bundle('cli/main.js', ...pageModules(views))

const inside = (folder, end) =>
  readdirSync(folder, { recursive: true })
    .map((f) => `${folder}/${f.replaceAll('\\', '/')}`)
    .filter((f) => end.test(f))
    .sort()
const notes = Object.fromEntries(
  views.map((v) => {
    const { find = [], not } = pages[v.id] ?? {}
    return [v.id, { text: about(v), find, ...(not && { not: plain(not) }) }]
  }),
)
// The guides about the study and the layout engine are for people who work on them.
const guides = 'cli start model library recipes custom-views atlas questions'.split(' ')
const texts = {
  ...Object.fromEntries(
    [
      ...guides.map((g) => `docs/${g}.md`),
      ...inside('skills', /\.(md|mjs)$/),
      ...inside('models', /\.tsv$/),
      'schema/model-v1.json',
      'fonts/LICENSE',
      'LICENSE',
    ].map((path) => [path, text(path)]),
  ),
  ...Object.fromEntries(
    inside('models', /\.json$/).map((path) => [path, JSON.stringify(JSON.parse(text(path)))]),
  ),
  'notes.json': JSON.stringify(notes),
}

const file = `#!/usr/bin/env node
// CapViz ${version}, https://github.com/ThomasRohde/CapViz. The MIT License, Copyright (c) 2026 Thomas Klok Rohde.
// This is one complete program: the command line, the library, the guides, the skills, the samples and the fonts.
// It needs Node.js 22 or newer and no other file. It sends no data. Start with: node capviz.mjs
// The fonts have the SIL Open Font License. A program makes this file from src/cli, so do not change it by hand.
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { brotliDecompressSync } from 'node:zlib'

${open}
const modules = {
${Object.values(code).join(',\n')},
}
const needs = ${JSON.stringify(needs)}
const fonts = ${JSON.stringify(fonts)}
// The guides, the skills, the samples and the schema, with Brotli.
const packed = '${brotliCompressSync(JSON.stringify(texts)).toString('base64')}'
let texts
const host = {
  version: '${version}',
  file: fileURLToPath(import.meta.url),
  get texts() {
    return (texts ??= JSON.parse(brotliDecompressSync(Buffer.from(packed, 'base64')).toString()))
  },
  fonts,
  modules,
  needs,
  open,
}
await open(modules, createRequire(import.meta.url))('cli/main.js').main(host)
`
mkdirSync('dist/bin', { recursive: true })
writeFileSync('dist/bin/capviz.mjs', file)
chmodSync('dist/bin/capviz.mjs', 0o755)
// `npm pack --json` runs this program too, and gives its own result on stdout.
console.error(
  `dist/bin/capviz.mjs: ${Math.round(file.length / 1000)} KB, ${Object.keys(code).length} modules`,
)
