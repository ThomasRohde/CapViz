import type { Atlas } from '../model/atlas.js'
import { slideSize } from '../office/size.js'
import { detailed, reach } from './detail.js'
import type { Detail } from './detail.js'
import { drawView } from './frame.js'
import type { DrawOptions, Scene } from './frame.js'
import { isSign } from './names.js'
import { h } from './node.js'
import type { Mark } from './node.js'
import { systemFonts, TextTools } from './text.js'
import { support } from '../views/view.js'
import type { View } from '../views/view.js'

// A slide is small, and people look at it from far away. So a picture for a slide has fewer and larger names than the
// same view on a screen: CapViz draws it in a smaller space, and at a higher level when the names do not fit.

/** The place of a picture on a slide, in units of 1/86 inch. */
export interface Place {
  width: number
  height: number
  /** The place over the full width of the slide, with the sentences below it. Without it, no picture is so wide. */
  wide?: { width: number; height: number }
  /**
   * All the room of a slide without sentences. Give it only when the slide can go without them: a picture takes it when
   * its names have no room beside or above them, and then `isAlone` is true.
   */
  whole?: { width: number; height: number }
}

type Size = Readonly<{ width: number; height: number }>
/** True when this drawing has the shape of the complete slide, so no sentence has room beside it. */
export const isAlone = ({ width, height }: Size, { whole, wide }: Place) => {
  const far = (p: Size) => Math.abs(width / height - p.width / p.height)
  return whole !== undefined && far(whole) < 0.02 && (!wide || far(whole) < far(wide))
}

/** The points of one unit of a place on a normal slide. */
const point = (9.3 * 72) / slideSize.width
/** The smallest letters of a name that a board must read, and of a number at an axis, in points. */
const leastName = 10
const leastTick = 10
/** A drawing rounds its sizes, so a little less is the same size. */
const near = 0.05

/** What a view needs on a slide. All views without an entry have the usual values. */
interface Rule {
  /** How large the space of the drawing is, next to the place on the slide. The best one first. */
  sizes?: readonly number[]
  /** The same for a picture over the full width of the slide. These come before `sizes`. */
  wide?: readonly number[]
  /** The most capabilities, or what the view counts, that have readable names. */
  most?: number
  /** In place of the smallest space of the view, when it also draws well in a smaller one. */
  least?: number
  /** The drawing without its small names has holes, so it keeps them. */
  keep?: boolean
  /**
   * The texts with fewer points than this say nothing that a board needs, such as a second line with dates. So they go.
   */
  trim?: number
  /** The small names and numbers become larger in their place. A name over another one is then a fault. */
  grow?: boolean
  /** The least height of a place. In a lower one, the parts of the drawing lie over each other. */
  low?: number
  /** Each capability has a cell, and a cell without a name says nothing. */
  each?: boolean
  /** The names of all cells are more important than the sentences beside the picture. */
  whole?: boolean
  /** Each domain has its name in its colour in the picture, so the legend of the usual colours says nothing new. */
  named?: boolean
  /** The settings that suit a slide. A setting of the person is stronger. */
  params?: Readonly<Record<string, string | number>>
}
const usual = [1, 0.84, 0.72] as const
/** From this fault, a slide has almost no names, or its texts stand on each other. */
const hopeless = 20
/** More capabilities than this make each drawing slow. */
const large = 500
const rules: Readonly<Record<string, Rule>> = {
  autumn: { sizes: [0.78, 0.7] },
  arrivals: { wide: [1], sizes: [1] },
  balance: { sizes: [0.72, 0.65] },
  bedrock: { wide: [1.08, 1] },
  circuit: { most: 40, sizes: [0.84, 0.72], keep: true, grow: true },
  chains: { wide: [1], sizes: [1, 0.84] },
  clockwork: { wide: [0.8] },
  compass: { wide: [1, 0.84, 0.72] },
  division: { wide: [0.9, 0.78], sizes: [0.78] },
  eyes: { trim: 9 },
  fortress: { sizes: [0.84] },
  freight: { wide: [1], sizes: [1] },
  garden: { wide: [1, 0.84, 0.72] },
  iris: { sizes: [0.95, 0.84], named: true },
  ladders: { each: true, low: 380, wide: [0.92, 0.76] },
  contact: { wide: [1], sizes: [0.72] },
  forecast: { sizes: [0.82] },
  loom: { wide: [1] },
  map: { each: true, most: 100, wide: [1], sizes: [1], whole: true },
  orchard: { wide: [0.92, 0.84, 1] },
  mobile: { wide: [0.8, 0.72], sizes: [0.77, 0.72], keep: true },
  outage: { sizes: [0.84] },
  patchwork: { each: true, most: 40 },
  periodic: { each: true, most: 48 },
  pinball: { sizes: [0.72] },
  pulse: { wide: [1, 0.84, 0.72] },
  receipt: { wide: [1], sizes: [1] },
  redline: { each: true, most: 48, sizes: [1] },
  regatta: { wide: [0.76] },
  relief: { each: true, most: 40, sizes: [1] },
  fog: { each: true, most: 40, sizes: [1] },
  sealevel: { most: 40, sizes: [1] },
  spread: { most: 120, wide: [1], sizes: [1] },
  stadium: { least: 480, trim: 9, sizes: [0.9], params: { names: 5 } },
  table: { trim: 9, wide: [1, 0.72] },
  tenants: { wide: [1] },
  transit: { wide: [0.9, 1] },
  wordmap: { most: 40, sizes: [1] },
  zipper: { wide: [1] },
}

/** The points of one unit of a drawing, in the place that it has on the slide. */
export const pointsOf = ({ width, height }: Size, place: Place) => {
  const { wide = place } = place
  const across = (p: Size) => Math.min(p.width / width, p.height / height)
  if (isAlone({ width, height }, place)) return point * across(place.whole!)
  return point * (across(wide) > across(place) * 1.15 ? across(wide) : across(place))
}

/** What is wrong with the texts of a drawing on a slide. */
export interface Reading {
  /** The smallest text in points. */
  least: number
  /** Names with less than 10 points, and other texts with less than 9 points. */
  small: number
  /** The same, but a text that is only a little too small counts less than one. */
  lack: number
  /** Names that lost their end. */
  cut: number
  /** The names of capabilities and of items in the picture. */
  names: number
  texts: number
  /** The cells without a name, in a view where each capability has one. */
  bare: number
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
  const out = { least: Infinity, small: 0, lack: 0, cut: 0, names: 0, texts: 0, bare: 0 }
  const seen = new Set<string>()
  /** The cells with a text inside them, and the cut names that stand beside their cell. */
  const told = new Set<string>()
  let beside = 0
  const isKnown = (t: string) => known.has(tight(t)) || known.has(tight(t).replace(/-(?=\p{Ll})/gu, ''))
  const visit = (mark: Mark, scale: number, sign = false, cell?: string) => {
    const move = mark.attrs.transform
    if (move)
      for (const [, s] of String(move).matchAll(/scale\(\s*(-?[\d.]+)/g)) scale *= Math.abs(Number(s))
    if (mark.tag !== 'text') {
      const own = mark.attrs['data-cap']
      const inside = own === undefined ? cell : String(own)
      for (const c of mark.children) if (typeof c !== 'string') visit(c, scale, isSign(mark), inside)
      return
    }
    const text = wordsOf(mark).trim()
    if (!text) return
    const size = Number(mark.attrs['font-size'] ?? 13) * scale * points
    out.texts++
    out.least = Math.min(out.least, size)
    const cut = text.includes('…')
    seen.add(tight(text).replace(/-(?=\p{Ll})/gu, ''))
    // A name that breaks inside a word has a hyphen that is not in the model.
    const name =
      !sign && /\p{L}{2}/u.test(text) && (cut || isKnown(text) || isKnown(text.replace(/ [\d.,]+$/, '')))
    // One point too small is a half fault.
    const lack = (name ? leastName : leastTick) - size
    if (lack > 2 * near) {
      out.small++
      out.lack += Math.min(1, lack / 2)
    }
    if (cut) out.cut++
    if (name) out.names++
    if (cell !== undefined && /\p{L}{2}/u.test(text)) told.add(cell)
    else if (cut) beside++
  }
  for (const m of scene.marks) visit(m, 1)
  if (rules[scene.view.id]?.each) {
    const said = (name: string) => seen.has(tight(name).replace(/-(?=\p{Ll})/gu, ''))
    const bare = scene.atlas.leaves.filter((l) => !told.has(l.id) && !said(l.short) && !said(l.name)).length
    out.bare = Math.max(0, bare - beside)
  }
  return out
}

/** True when the place is too low for the parts of this view. */
export const isLow = (view: View, { height, wide }: Place) =>
  (wide?.height ?? height) < (rules[view.id]?.low ?? 0)

/** How much a person cannot read. Zero is a good slide. */
export function faultOf(r: Reading, scene: Scene): number {
  const wanted = Math.min(4, scene.atlas.leaves.length / 2)
  const free = Math.max(1, Math.floor(r.names * 0.05))
  return r.lack * 2 + Math.max(0, r.cut + r.bare - free) + (r.names < wanted ? 20 : 0)
}

/**
 * The drawing without its texts below a size. A number, and the name of a capability or of an item, stay. A name that
 * is cut on more than its last line goes, because `Paym… proce…` tells a board nothing.
 */
function trimmed(scene: Scene, points: number, least: number): Scene {
  const known = namesOf(scene.atlas)
  const visit = (mark: Mark, scale: number): Mark | undefined => {
    const move = mark.attrs.transform
    if (move)
      for (const [, s] of String(move).matchAll(/scale\(\s*(-?[\d.]+)/g)) scale *= Math.abs(Number(s))
    if (mark.tag === 'text') {
      const small = Number(mark.attrs['font-size'] ?? 13) * scale * points < least - near
      const text = wordsOf(mark)
      if (/…\s*\p{L}/u.test(text)) return undefined
      return small && /\p{L}/u.test(text) && !known.has(tight(text)) ? undefined : mark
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

/**
 * The drawing with larger letters for the names and the numbers that are too small. The first line stays in its place,
 * and a name that has no room in its column takes a second line, or it is the short name.
 */
function grown(scene: Scene, points: number): Scene {
  const tools = new TextTools(systemFonts.body)
  const known = namesOf(scene.atlas)
  const short = new Map(scene.atlas.full.nodes.map((n) => [tight(n.name), n.short]))
  const sizeOf = (mark: Mark) => Number(mark.attrs['font-size'] ?? 13)
  const weightOf = (mark: Mark) => Number(mark.attrs['font-weight'] ?? 500)
  // A name on one line of its own has room to the right. A name with lines stands in a column.
  const inColumn = (mark: Mark) =>
    !mark.attrs['text-anchor'] && typeof mark.children[0] !== 'string' && known.has(tight(wordsOf(mark)))
  const texts = (mark: Mark): Mark[] =>
    mark.tag === 'text' ? [mark] : mark.children.flatMap((c) => (typeof c === 'string' ? [] : texts(c)))
  const places = scene.marks
    .flatMap(texts)
    .filter(inColumn)
    .map((m) => Number((m.children[0] as Mark).attrs.x))
  const pitch = Math.min(...places.flatMap((x) => places.map((y) => y - x)).filter((d) => d > 40))
  /** The room for a name in its column. A part of it is for the shape at the left of the next one. */
  const roomAt = (x: number) =>
    0.63 * Math.min(pitch * 1.15, ...places.map((next) => next - x).filter((d) => d > 40))
  const visit = (mark: Mark | string, scale: number): Mark | string => {
    if (typeof mark === 'string') return mark
    const move = mark.attrs.transform
    if (move)
      for (const [, s] of String(move).matchAll(/scale\(\s*(-?[\d.]+)/g)) scale *= Math.abs(Number(s))
    if (mark.tag !== 'text')
      return mark.children.length ? { ...mark, children: mark.children.map((c) => visit(c, scale)) } : mark
    const text = wordsOf(mark).replace(/\s+/g, ' ')
    if (!text.trim()) return mark
    const old = sizeOf(mark)
    const more = (known.has(tight(text)) ? leastName : leastTick) / (old * scale * points)
    if (more <= 1) return mark
    const size = old * more
    const [first] = mark.children
    const at = typeof first === 'string' ? mark.attrs : first.attrs
    const [x, y] = [at.x, at.y].map(Number)
    if (inColumn(mark)) {
      const wide = roomAt(x)
      const lines = [text, short.get(tight(text)) ?? text]
        .map((name) => tools.wrap(name, size, wide, weightOf(mark)))
        .find((l) => l.length < 3 && l.every((w) => tools.width(w, size, weightOf(mark)) <= wide * 1.03))
      if (lines) {
        const { x: _, y: __, ...attrs } = mark.attrs
        const children = lines.map((l, i) => h('tspan', { x, y: y + i * size * 1.1 }, l))
        return { ...mark, attrs: { ...attrs, 'font-size': size }, children }
      }
    }
    const children = mark.children.map((c) =>
      typeof c === 'string' || c.attrs.y === undefined
        ? c
        : { ...c, attrs: { ...c.attrs, y: y + (Number(c.attrs.y) - y) * more } },
    )
    return { ...mark, attrs: { ...mark.attrs, 'font-size': size }, children }
  }
  return { ...scene, marks: scene.marks.map((m) => visit(m, 1) as Mark) }
}

/** How many lines of text stand over another line, or go out of the drawing. */
export function clashesIn(scene: Scene): number {
  type Line = { left: number; right: number; top: number; bottom: number }
  const lines: Line[] = []
  const visit = (mark: Mark, x0: number, y0: number, k: number) => {
    const move = String(mark.attrs.transform ?? '')
    if (/rotate|matrix/.test(move)) return
    for (const [, kind, a, b] of move.matchAll(/(translate|scale)\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?/g))
      if (kind === 'scale') k *= Number(a)
      else {
        x0 += Number(a) * k
        y0 += Number(b ?? 0) * k
      }
    if (mark.tag !== 'text') {
      for (const c of mark.children) if (typeof c !== 'string') visit(c, x0, y0, k)
      return
    }
    const size = Number(mark.attrs['font-size'] ?? 13)
    const own = mark.children.filter((c): c is Mark => typeof c !== 'string' && c.attrs.y !== undefined)
    for (const part of own.length ? own : [mark]) {
      const wide = systemFonts.body.width(wordsOf(part), size, Number(mark.attrs['font-weight'] ?? 500))
      const anchor = mark.attrs['text-anchor']
      const x = Number(part.attrs.x ?? 0) - (anchor === 'middle' ? wide / 2 : anchor === 'end' ? wide : 0)
      const y = Number(part.attrs.y ?? 0)
      lines.push({
        left: x0 + x * k,
        right: x0 + (x + wide) * k,
        top: y0 + (y - size * 0.68) * k,
        bottom: y0 + (y + size * 0.05) * k,
      })
    }
  }
  for (const m of scene.marks) visit(m, 0, 0, 1)
  lines.sort((a, b) => a.top - b.top)
  let count = 0
  lines.forEach((a, i) => {
    if (a.left < -1 || a.right > scene.width + 1 || a.bottom > scene.height + 1) count++
    for (let j = i + 1; j < lines.length && lines[j].top < a.bottom; j++)
      if (lines[j].left < a.right - 1 && a.left < lines[j].right - 1) count++
  })
  return count
}

/** The last small texts become larger, when no text then stands over another one. */
function enlarged(scene: Scene, points: number): Scene {
  if (!readingOf(scene, points).small) return scene
  const large = grown(scene, points)
  return clashesIn(large) > clashesIn(scene) ? scene : large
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
  const { wide } = place
  const tries = [
    ...((wide && rule.wide) ?? []).map((size) => ({ box: wide!, size })),
    ...(rule.sizes ?? (wide && rule.wide ? [] : usual)).map((size) => ({ box: place, size })),
  ]
  /** Another place, and the names in the legend. They are for a slide on which a person can read almost nothing. */
  const others = [...(wide ? [wide] : []), place].flatMap((box) =>
    // The boxes of a map take the size that their names need, so another size of the space changes nothing.
    (rule.whole ? [1] : [1, 0.84, 0.72, 0.6]).map((size) => ({ box, size, legend: true })),
  )
  const alone = rule.whole && place.whole ? [{ box: place.whole, size: 1, legend: false }] : []
  const params = rule.params && { ...rule.params, ...rest.params }
  const drawn: View = rule.least === undefined ? view : { ...view, least: rule.least }
  type Try = { box: Size; size: number; legend: boolean }
  type Found = { scene: Scene; fault: number }
  const drawAt = (detail: Detail, { box, size, legend }: Try): Found => {
    const raw = drawView(part, drawn, {
      ...(rule.named && !rest.encode && !legend && { legend: false }),
      ...rest,
      ...(params && { params }),
      detail,
      width: Math.round(box.width * size),
      height: Math.round(box.height * size),
      ...(!rule.keep && {
        minText: ((leastName + near) * size) / point,
        minNumber: ((leastTick + near) * size) / point,
      }),
    })
    const points = pointsOf(raw, place)
    const less = trimmed(raw, points, rule.trim ?? 0)
    const scene = rule.grow ? grown(less, points) : enlarged(less, points)
    // A cut name that went away is also a name that the board does not get.
    const { cut } = readingOf(raw, points)
    return { scene, fault: faultOf({ ...readingOf(scene, points), cut }, scene) + 2 * clashesIn(scene) }
  }
  /** The easiest picture to read at one level. */
  const search = (detail: Detail, list: readonly Try[], from?: Found): Found | undefined => {
    let here = from
    for (const one of list) {
      if (one.legend && here && here.fault < hopeless) break
      const found = drawAt(detail, one)
      if (!here || found.fault < here.fault) here = found
      if (!found.fault) break
    }
    return here
  }
  const levels = slideLevels(part, view, place, options).slice(0, 3)
  // Each drawing of a large model takes time. A higher level is then a better answer than ten more drawings of a level
  // that nobody can read, so the other places come last.
  const late = part.leaves.length > large
  const usualTries = [...tries.map((t) => ({ ...t, legend: false })), ...alone, ...(late ? [] : others)]
  let best: Found | undefined
  const first = new Map<Detail, Found>()
  for (const detail of levels) {
    const here = search(detail, usualTries)!
    first.set(detail, here)
    // A higher level says less, so it must be much easier to read.
    if (!best || here.fault < best.fault / 2) best = here
    if (!best.fault) break
  }
  if (late && best!.fault >= hopeless) {
    best = undefined
    for (const detail of levels) {
      const here = search(detail, others, first.get(detail))!
      if (!best || here.fault < best.fault / 2) best = here
      if (!best.fault) break
    }
  }
  const { scene } = best!
  return drawn === view ? scene : { ...scene, view }
}
