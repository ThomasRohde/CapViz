import { readFileSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

// The parts of a page that works alone: the modules of the library as text, their needs, the loader and the fonts.
// The project has no bundler, because its lock file cannot change. TypeScript is there, and it can make a function
// from each module. `tools/cli.mjs` puts the same functions into the file of the command line.
//
// `node tools/page-kit.mjs` writes dist/page-kit.json for the Atlas app. The app loads it only when a person asks
// for a page. The package for npm does not have it: there, the command line has the same parts in its own file.

export const text = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n')

/** Each of these modules and the modules that they need, as the text of a method. The paths begin in `dist`. */
export function bundle(...names) {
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
  names.forEach(add)
  return {
    code: Object.fromEntries([...modules].map(([name, m]) => [name, m.code])),
    needs: Object.fromEntries([...modules].map(([name, m]) => [name, [...m.needs]])),
  }
}

/** What each page starts with. A page takes the modules of its own views, and no others. */
export const pageModules = (views) => [
  'base.js',
  'answer/reader.js',
  'answer/filter.js',
  'answer/only.js',
  ...views.map((v) => `views/${v.id}.js`),
]

/** The style sheet with the fonts inside it. */
export const fonts = text('fonts/fonts.css').replace(
  /url\('\.\/([^']+)'\)/g,
  (_, file) => `url(data:font/woff2;base64,${readFileSync('fonts/' + file, 'base64')})`,
)
export const { version } = JSON.parse(text('package.json'))

/** This function starts a module, and all modules that it needs. It is also in each page, so it stands alone. */
export function open(modules, outside) {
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

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { views } = await import('../dist/capviz.js')
  const { code, needs } = bundle(...pageModules(views))
  const kit = JSON.stringify({ version, open: String(open), fonts, needs, modules: code })
  writeFileSync('dist/page-kit.json', kit + '\n')
  console.error(
    `dist/page-kit.json: ${Math.round(kit.length / 1000)} KB, ${Object.keys(code).length} modules`,
  )
}
