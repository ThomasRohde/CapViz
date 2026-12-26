import type { Atlas } from '../model/atlas.js'
import { detailed, reach } from '../scene/detail.js'
import type { Detail } from '../scene/detail.js'
import { drawView } from '../scene/frame.js'
import type { DrawOptions, Scene } from '../scene/frame.js'
import type { Mark } from '../scene/node.js'
import { support } from '../views/view.js'
import type { View } from '../views/view.js'
import { slideSize } from './size.js'

// A slide is small, and people look at it from far away. So a picture for a slide has fewer and larger names than the
// same view on a screen: CapViz draws it in a smaller space, and at a higher level when the names do not fit.

/** The place of a picture on a slide, in units of 1/86 inch. */
export interface Place {
  width: number
  height: number
  /** The place over the full width of the slide, with the sentences below it. Without it, no picture is so wide. */
  wide?: { width: number; height: number }
}

/** The points of one unit of a place on a normal slide. */
const point = (9.3 * 72) / slideSize.width
/** The smallest letters of a name that a board must read, and of a number at an axis, in points. */
const leastName = 10
const leastTick = 9
/** The drawings have sizes in half pixels, so a little less is the same size. */
const near = 0.06

/** What a view needs on a slide. All views without an entry have the usual values. */
interface Rule {
  /** How large the space of the drawing is, next to the place on the slide. The best one first. */
  sizes?: readonly number[]
  /** The picture takes the full width of the slide. */
  wide?: boolean
  /** The most capabilities, or what the view counts, that have readable names. */
  most?: number
  /** In place of the smallest space of the view, when it also draws well in a smaller one. */
  least?: number
  /** The settings that suit a slide. A setting of the person is stronger. */
  params?: Readonly<Record<string, string | number>>
}
const usual = [1, 0.84, 0.72] as const
const rules: Readonly<Record<string, Rule>> = {}

/** What is wrong with the texts of a drawing on a slide. */
export interface Reading {
  /** The smallest text in points. */
  least: number
  /** Names with less than 10 points, and other texts with less than 9 points. */
  small: number
  /** Names that lost their end. */
  cut: number
  /** The names of capabilities and of items in the picture. */
  names: number
  texts: number
}

const wordsOf = (m: Mark): string =>
  m.children.map((c) => (typeof c === 'string' ? c : wordsOf(c))).join(' ')
const tight = (s: string) => s.replace(/[\s\u00AD]+/g, '')
const namesOf = (atlas: Atlas) =>
  atlas.full.memo('slide names', () => {
    const all = new Set<string>()
    for (const n of atlas.full.nodes) all.add(tight(n.name)).add(tight(n.short))
    for (const s of atlas.full.sets.values()) for (const i of s.items) if (i.name) all.add(tight(i.name))
    return all
  })

/** Read all texts of a drawing. `points` is the size of one unit of the drawing on the slide. */
export function readingOf(scene: Scene, points: number): Reading {
  const known = namesOf(scene.atlas)
  const out = { least: Infinity, small: 0, cut: 0, names: 0, texts: 0 }
  const visit = (mark: Mark, scale: number) => {
    const move = mark.attrs.transform
    if (move)
      for (const [, s] of String(move).matchAll(/scale\(\s*(-?[\d.]+)/g)) scale *= Math.abs(Number(s))
    if (mark.tag !== 'text') {
      for (const c of mark.children) if (typeof c !== 'string') visit(c, scale)
      return
    }
    const text = wordsOf(mark).trim()
    if (!text) return
    const size = Number(mark.attrs['font-size'] ?? 13) * scale * points
    out.texts++
    out.least = Math.min(out.least, size)
    const cut = text.endsWith('…')
    const word = /\p{L}{4}/u.test(text)
    if (size < (word ? leastName : leastTick) - near) out.small++
    if (cut) out.cut++
    if (cut || known.has(tight(text).replace(/-(?=\p{Ll})/gu, '')) || known.has(tight(text))) out.names++
  }
  for (const m of scene.marks) visit(m, 1)
  return out
}

/** How much a person cannot read. Zero is a good slide. */
const faultOf = (r: Reading, scene: Scene) => {
  const wanted = Math.min(4, scene.atlas.leaves.length)
  const free = Math.max(1, Math.floor(r.names * 0.05))
  return r.small * 3 + Math.max(0, r.cut - free) + (r.names < wanted ? 20 : 0)
}

/** The levels that a slide can show, the best one first. */
export function slideLevels(
  atlas: Atlas,
  view: View,
  place: Place = slideSize,
  { detail = 'auto', encode }: Pick<DrawOptions, 'detail' | 'encode'> = {},
): readonly Detail[] {
  if (detail !== 'auto') return [detail]
  if (atlas.options.level !== undefined) return [atlas.options.level]
  const rule = rules[view.id] ?? {}
  const first = detailed(atlas, view, place.width, place.height, detail, encode)
  const start = Math.min(first.options.level ?? atlas.levels.length, reach(atlas, view))
  const out: Detail[] = []
  for (let level = start; level >= 1; level--) {
    const shows = level === start ? first : atlas.with({ level })
    if (rule.most !== undefined && level > 1 && shows.leaves.length > rule.most) continue
    if (support(shows, view, encode).ready) out.push(level < atlas.levels.length ? level : 'all')
  }
  return out.length ? out : ['auto']
}

/**
 * Draw a view for a slide, with names of 10 points or more. The picture has the shape of its place, or the shape of
 * the wide place. When a person chose the level, it stays.
 */
export function slideScene(
  atlas: Atlas,
  view: View,
  place: Place = slideSize,
  options: Omit<DrawOptions, 'width' | 'height'> = {},
): Scene {
  const { focus, ...rest } = options
  const part = focus ? atlas.with({ focus }) : atlas
  const rule = rules[view.id] ?? {}
  const box = rule.wide && place.wide ? place.wide : place
  const params = rule.params && { ...rule.params, ...rest.params }
  const drawn: View = rule.least === undefined ? view : { ...view, least: rule.least }
  let best: { scene: Scene; fault: number } | undefined
  for (const detail of slideLevels(part, view, place, options)) {
    for (const size of rule.sizes ?? usual) {
      const scene = drawView(part, drawn, {
        ...rest,
        ...(params && { params }),
        detail,
        width: Math.round(box.width * size),
        height: Math.round(box.height * size),
        minText: ((leastName - near) * size) / point,
      })
      const fault = faultOf(readingOf(scene, point / size), scene)
      if (!best || fault < best.fault) best = { scene, fault }
      if (!fault) break
    }
    if (!best!.fault) break
  }
  const { scene } = best!
  return drawn === view ? scene : { ...scene, view }
}
