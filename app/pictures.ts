import type { AtlasOptions, ModelInput } from '@trohde/capviz'

type Base = typeof import('@trohde/capviz')

/** The model of the pictures that follow, or the view of one picture. */
export type Order =
  | { model: ModelInput; options: AtlasOptions; dark: boolean; turn: number }
  | { view: string }
export interface Picture {
  turn: number
  view: string
  svg: string
  ground: string
}

/** A small picture of a view, for the list of views. */
export function small(base: Base, atlas: ReturnType<Base['createAtlas']>, view: string, dark: boolean) {
  const scene = base.draw(atlas, base.viewOf(view), {
    width: 960,
    height: 600,
    legend: false,
    theme: dark ? 'dark' : 'light',
  })
  return { view, svg: base.toSvg(scene), ground: scene.ground }
}

// As a worker, this file draws the pictures of a large model, so that the page never waits for them. A worker does not
// know the short names of an import map.
if (!('document' in globalThis)) {
  const library = import(new URL('../lib/capviz.js', import.meta.url).href) as Promise<Base>
  let atlas: ReturnType<Base['createAtlas']> | undefined
  let now: Extract<Order, { model: ModelInput }> | undefined
  addEventListener('message', ({ data }: MessageEvent<Order>) => {
    if ('model' in data) {
      now = data
      atlas = undefined
      return
    }
    const order = now!
    void library.then((base) => {
      // The person opened another model in the meantime.
      if (order !== now) return
      atlas ??= base.createAtlas(order.model, order.options)
      postMessage({ turn: order.turn, ...small(base, atlas, data.view, order.dark) } satisfies Picture)
    })
  })
}
