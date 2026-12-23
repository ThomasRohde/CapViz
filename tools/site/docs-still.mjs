// The still picture of a live example. The build runs each example in Node, so the picture is in
// the page before a script runs, and an example with a fault stops the build.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { draw, toSvg } from '../../dist/capviz.js'

const file = (path) => pathToFileURL(path).href

// A page has `mount`, which needs a browser. Here, `mount` keeps the options, and the drawing is made
// from them at the end.
const bench = `
export * from '${file('dist/capviz.js')}'
import { Atlas, createAtlas, draw } from '${file('dist/capviz.js')}'
export function mount(_, options) {
  const all = { ...options }
  const view = {
    atlas: null,
    scene: null,
    update(more) {
      Object.assign(all, more, more?.params ? { params: { ...all.params, ...more.params } } : {})
      view.atlas = all.model instanceof Atlas ? all.model : createAtlas(all.model)
      view.scene = draw(view.atlas, all.view ?? 'map', { ...all, width: all.minWidth ?? 1000 })
      globalThis.capvizStill.scene = view.scene
      all.onDraw?.(view.scene, view.scene.support)
      return view
    },
    select: () => view,
    destroy() {},
  }
  return view.update({})
}
export const defineCapView = () => {}
export const embedFonts = async () => ''
`
const module = (text) => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64')
const library = module(bench)

// Each element of the page accepts all that an example does with it.
const element = () =>
  new Proxy(function () {}, {
    get: (_, key) =>
      key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? [].values.bind([]) : element(),
    set(_, key, value) {
      if (key === 'innerHTML' && String(value).startsWith('<svg')) globalThis.capvizStill.svg = value
      return true
    },
    apply: () => element(),
  })

/** Give the ids in a drawing a prefix, because one page has many drawings. */
export const own = (svg, prefix) =>
  svg
    .replace(/ id="/g, ` id="${prefix}-`)
    .replace(/url\(#/g, `url(#${prefix}-`)
    .replace(/ href="#/g, ` href="#${prefix}-`)

/** The first drawing of an example, as SVG. */
export async function still(code, language) {
  if (language === 'html') {
    const tag = /<cap-view([^>]*)>/.exec(code)?.[1]
    if (tag) {
      const get = (key) => new RegExp(`\\b${key}="([^"]*)"`).exec(tag)?.[1]
      const params = Object.fromEntries(
        [...tag.matchAll(/param-([\w-]+)="([^"]*)"/g)].map((m) => m.slice(1)),
      )
      const model = JSON.parse(
        readFileSync(new URL(get('src')).pathname.replace(/^\/CapViz\//, ''), 'utf8'),
      )
      return toSvg(draw(model, get('view') ?? 'map', { theme: get('theme'), fonts: 'atlas', params }))
    }
    code = /<script type="module">([\s\S]*?)<\/script>/.exec(code)[1]
  }
  const log = console.log
  const out = (globalThis.capvizStill = {})
  globalThis.document = element()
  console.log = () => {}
  try {
    await import(
      module(
        code
          .replace(/import '[^']*\.css'/g, '')
          .replace(/from '(capviz|https:[^']*\/capviz\.js)'/g, `from '${library}'`)
          .replaceAll("'capviz/models/", `'${file('models')}/`)
          .replace(
            /fetch\('https:\/\/[^']*\/CapViz\/([^']+)'\)/g,
            (_, path) => `new Response(${JSON.stringify(readFileSync(path, 'utf8'))})`,
          ),
      )
    )
  } catch (error) {
    throw new Error(`This example has a fault: ${error.message}\n${code}`)
  } finally {
    console.log = log
    delete globalThis.document
  }
  const { scene, svg } = out
  if (!scene && !svg) throw new Error('This example draws nothing:\n' + code)
  return svg ?? toSvg(scene)
}
