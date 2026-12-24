import { chmodSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import ts from 'typescript'
import { views } from '../dist/capviz.js'
import { pages } from '../site/content/views.mjs'
import { about, plain } from './skill.mjs'

// `node tools/cli.mjs` puts the command line, the library, the guides, the skills, the samples and the fonts into
// one file: dist/bin/capviz.mjs. It needs Node.js and nothing else, so a person can copy it to any place.
// The project has no bundler, because its lock file cannot change. TypeScript is there, and it can make a function
// from each module. The page of `capviz draw --out map.html` gets the same functions.

/** Each module that the command line can load, as the text of a method, and the modules that it needs. */
const modules = new Map()
function add(name) {
  if (modules.has(name)) return
  const needs = new Set()
  modules.set(name, { needs })
  const { outputText } = ts.transpileModule(readFileSync('dist/' + name, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      removeComments: true,
      noEmitHelpers: true,
    },
  })
  const code = outputText.replace(/\brequire\((["'])(\.[^"']+)\1\)/g, (_, quote, path) => {
    const to = posix.join(posix.dirname(name), path)
    needs.add(to)
    return `require(${JSON.stringify(to)})`
  })
  modules.get(name).code = `${JSON.stringify(name)}(exports, require, __exportStar) {\n${code.trim()}\n}`
  needs.forEach(add)
}
add('cli/main.js')

const text = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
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
const fonts = text('fonts/fonts.css').replace(
  /url\('\.\/([^']+)'\)/g,
  (_, file) => `url(data:font/woff2;base64,${readFileSync('fonts/' + file, 'base64')})`,
)
const { version } = JSON.parse(text('package.json'))

/** This function starts a module, and all modules that it needs. It is also in each page, so it stands alone. */
function open(modules, outside) {
  const loaded = {}
  const star = (from, to) => {
    for (const key of Object.keys(from))
      if (key !== 'default' && !Object.hasOwn(to, key))
        Object.defineProperty(to, key, { enumerable: true, get: () => from[key] })
  }
  const load = (name) => {
    if (loaded[name]) return loaded[name]
    if (!modules[name]) return outside(name)
    const exports = (loaded[name] = {})
    modules[name](exports, load, star)
    return exports
  }
  return load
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
${[...modules.values()].map((m) => m.code).join(',\n')},
}
const needs = ${JSON.stringify(Object.fromEntries([...modules].map(([name, m]) => [name, [...m.needs]])))}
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
console.error(`dist/bin/capviz.mjs: ${Math.round(file.length / 1000)} KB, ${modules.size} modules`)
