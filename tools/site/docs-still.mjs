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
      const width = all.minWidth ?? 1000
      const { shape } = globalThis.capvizStill
      view.scene = draw(view.atlas, all.view ?? 'map', { ...all, width, height: shape && width / shape })
      const path = all.path !== false && !!(all.focus || view.atlas.full.total > 200)
      Object.assign(globalThis.capvizStill, { scene: view.scene, controls: all.controls, path })
      all.onDraw?.(view.scene, view.scene.support)
      return view
    },
    select: () => view,
    destroy() {},
    // A drawing cannot open a part of a model, so these change nothing.
    open: () => view,
    up: () => view,
    reveal: () => view,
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

// The height of the controls below a view, in pixels: one line for each parameter.
const room = ({ params }) => (params.length ? 14 + params.length * 42 : 0)

/**
 * The first drawing of an example as SVG, and the lines that it writes. `more` is the height of what
 * the live example has beside the drawing, so that the page can keep that space free.
 */
export async function still(code, language) {
  let more = 0
  // The size of the element, when the example gives one. The examples for a phone are always small here.
  const [, wide, a, b, margin] =
    /\bwidth: (\d+)px;(?:\s+aspect-ratio: (\d+) \/ (\d+);)?\s+margin: (\w+)/.exec(code) ?? []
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
      const scene = draw(model, get('view') ?? 'map', { theme: get('theme'), fonts: 'atlas', params })
      return { svg: toSvg(scene), lines: [], more: /\scontrols\b/.test(tag) ? room(scene) : 0 }
    }
    // A button, a field and a line of text have these heights in the frame.
    const count = (tag) => code.split(tag).length - 1
    more = 60 * count('<button') + 54 * count('<label') + 40 * count('<p ')
    code = /<script type="module">([\s\S]*?)<\/script>/.exec(code)[1]
  }
  const log = console.log
  const out = (globalThis.capvizStill = { shape: a && a / b })
  globalThis.document = element()
  globalThis.matchMedia = () => ({ matches: true, addEventListener() {} })
  const lines = []
  console.log = (...all) => lines.push(all.join(' '))
  try {
    await import(
      module(
        code
          .replace(/import '[^']*\.css'/g, '')
          .replace(/from '(@trohde\/capviz|https:[^']*\/capviz\.js)'/g, `from '${library}'`)
          .replaceAll("'@trohde/capviz/models/", `'${file('models')}/`)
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
    delete globalThis.matchMedia
  }
  const { scene, svg, controls, path } = out
  // The line above a large model, with the path and the levels.
  if (path) more += 46
  if (!scene && !svg) throw new Error('This example draws nothing:\n' + code)
  const drawing = svg ?? toSvg(scene)
  return {
    svg: wide ? drawing.replace('<svg', `<svg style="max-width: ${wide}px; margin: ${margin}"`) : drawing,
    lines,
    more: controls ? more + room(scene) : more,
  }
}
