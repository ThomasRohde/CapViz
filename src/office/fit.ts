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
/** A drawing rounds its sizes, so a little less is the same size. */
const near = 0.05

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
  /** The drawing without its small names has holes, so it keeps them. */
  keep?: boolean
  /** The texts below 9 points say nothing that a board needs, such as a second line with dates. So they go. */
  trim?: boolean
  /** The settings that suit a slide. A setting of the person is stronger. */
  params?: Readonly<Record<string, string | number>>
}
const usual = [1, 0.84, 0.72] as const
const rules: Readonly<Record<string, Rule>> = {
  autumn: { sizes: [0.78, 0.7] },
  arrivals: { sizes: [0.84] },
  balance: { sizes: [0.72, 0.65] },
  bedrock: { wide: true, sizes: [1.08, 1] },
  circuit: { most: 40, sizes: [0.84, 0.72] },
  chains: { keep: true, wide: true, sizes: [1] },
  clockwork: { wide: true, sizes: [0.84] },
  compass: { wide: true },
  division: { sizes: [0.78] },
  eyes: { trim: true },
  fortress: { sizes: [0.84] },
  garden: { wide: true },
  iris: { sizes: [0.84] },
  ladders: { wide: true, sizes: [0.92, 0.76] },
  contact: { sizes: [0.72] },
  forecast: { sizes: [0.82] },
  loom: { wide: true, sizes: [1] },
  map: { most: 48, sizes: [1] },
  orchard: { wide: true, sizes: [0.84, 1] },
  mobile: { sizes: [0.77, 0.72] },
  outage: { sizes: [0.84] },
  patchwork: { most: 40 },
  pinball: { sizes: [0.72] },
  pulse: { wide: true },
  receipt: { keep: true, wide: true, sizes: [1] },
  redline: { most: 48, sizes: [1] },
  regatta: { wide: true, sizes: [0.76] },
  relief: { most: 40, sizes: [1] },
  fog: { most: 40, sizes: [1] },
  sealevel: { most: 40, sizes: [1] },
  spread: { wide: true, sizes: [1] },
  stadium: { least: 480, trim: true, sizes: [0.9], params: { names: 5 } },
  table: { wide: true, trim: true, sizes: [1, 0.72] },
  tenants: { wide: true, sizes: [1] },
  transit: { wide: true, sizes: [0.9, 1] },
  wordmap: { most: 40, sizes: [1] },
  zipper: { wide: true, sizes: [1] },
}

/** The points of one unit of a drawing, in the place that it has on the slide. */
export const pointsOf = ({ width, height }: { width: number; height: number }, place: Place) => {
  const { wide = place } = place
  const across = (p: { width: number; height: number }) => Math.min(p.width / width, p.height / height)
  return point * (across(wide) > across(place) * 1.15 ? across(wide) : across(place))
}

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
    // A name that breaks inside a word has a hyphen that is not in the model.
    const name =
      /\p{L}{2}/u.test(text) &&
      (cut || known.has(tight(text)) || known.has(tight(text).replace(/-(?=\p{Ll})/gu, '')))
    if (size < (name ? leastName : leastTick) - 2 * near) out.small++
    if (cut) out.cut++
    if (name) out.names++
  }
  for (const m of scene.marks) visit(m, 1)
  return out
}

/** How much a person cannot read. Zero is a good slide. */
export function faultOf(r: Reading, scene: Scene): number {
  const wanted = Math.min(4, scene.atlas.leaves.length)
  const free = Math.max(1, Math.floor(r.names * 0.05))
  return r.small * 2 + Math.max(0, r.cut - free) + (r.names < wanted ? 20 : 0)
}

/** The drawing without its texts below 9 points. A text of a capability or of an item stays. */
function trimmed(scene: Scene, points: number): Scene {
  const known = namesOf(scene.atlas)
  const visit = (mark: Mark, scale: number): Mark | undefined => {
    const move = mark.attrs.transform
    if (move)
      for (const [, s] of String(move).matchAll(/scale\(\s*(-?[\d.]+)/g)) scale *= Math.abs(Number(s))
    if (mark.tag === 'text') {
      const small = Number(mark.attrs['font-size'] ?? 13) * scale * points < leastTick - near
      return small && !known.has(tight(wordsOf(mark))) ? undefined : mark
    }
    return {
      ...mark,
      children: mark.children.flatMap((c): (Mark | string)[] => {
        const kept = typeof c === 'string' ? c : visit(c, scale)
        return kept === undefined ? [] : [kept]
      }),
    }
  }
  return {
    ...scene,
    marks: scene.marks.flatMap((m) => {
      const kept = visit(m, 1)
      return kept ? [kept] : []
    }),
  }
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

/** The part and the first level of the model that a slide can show. It does not draw, so it is fast. */
export function slideAtlas(
  atlas: Atlas,
  view: View,
  place: Place = slideSize,
  options: Pick<DrawOptions, 'detail' | 'encode'> = {},
): Atlas {
  const [detail] = slideLevels(atlas, view, place, options)
  return detailed(atlas, view, place.width, place.height, detail, options.encode)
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
  for (const detail of slideLevels(part, view, place, options).slice(0, 3)) {
    let here: typeof best
    for (const size of rule.sizes ?? usual) {
      const raw = drawView(part, drawn, {
        ...rest,
        ...(params && { params }),
        detail,
        width: Math.round(box.width * size),
        height: Math.round(box.height * size),
        ...(!rule.keep && { minText: ((leastName - near) * size) / point }),
      })
      const scene = rule.trim ? trimmed(raw, pointsOf(raw, place)) : raw
      const fault = faultOf(readingOf(scene, pointsOf(scene, place)), scene)
      if (!here || fault < here.fault) here = { scene, fault }
      if (!fault) break
    }
    // A higher level says less, so it must be much easier to read.
    if (!best || here!.fault < best.fault / 2) best = here
    if (!best!.fault) break
  }
  const { scene } = best!
  return drawn === view ? scene : { ...scene, view }
}
