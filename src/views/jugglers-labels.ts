import { groupWords } from '../model/count.js'
import { overlap, range, sum } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { circle, g, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { countOf, groupsOf } from './jugglers-load.js'
import type { Ball, Loads, Share } from './jugglers-load.js'
import type { Tones } from './jugglers-stage.js'
import { amount } from './jugglers-report.js'
import { halo } from './parts.js'
import { count, decimal } from './view.js'
import type { Bound, Context } from './view.js'

/** How much text the floor has below each juggler. It depends on the space. */
export interface Band {
  height: number
  name: number
  small: number
  /** The most lines for a name. */
  lines: number
  /** The second line, the line about solid balls, and the number of groups. */
  other: boolean
  weak: boolean
  groups: number
}

/** The room for the name of an owner. */
const nameBox = (width: number, name: number, small: number, lines: number) => ({
  width,
  height: lines * name * 1.08 + 1,
  max: name,
  min: Math.max(small, name * 0.76),
  weight: 700,
  lines,
  leading: 1.06,
})

export function bandOf(c: Context, pitch: number, q: Loads, m: Bound | undefined): Band {
  const tiny = c.width < 1000
  const name = tiny ? 11 : 14,
    small = tiny ? 9 : 11
  const wide = pitch > 66
  const other = wide && !!m && c.height > 330
  const weak = wide && !!q.rule && c.height > 420
  const groups = pitch < 84 ? 0 : c.height > 740 ? 5 : c.height > 640 ? 4 : c.height > 560 ? 3 : 0
  // As many lines as the longest name needs, because two names with the same start must not look equal.
  const fits = (k: number) =>
    q.all.every((l) => c.text.fit(l.item.name, nameBox(pitch - (tiny ? 3 : 7), name, small, k)))
  const own = [1, 2, 3].find(fits) ?? 3
  const height =
    name * 1.5 +
    (own - 1) * name * 1.06 +
    (Number(other) + Number(weak)) * small * 1.35 +
    groups * small * 1.32 +
    (groups ? 6 : 0) +
    7
  return { height, name, small, lines: own, other, weak, groups }
}

/** "5 groups", or "2 other domains" when the picture shows only the domains. */
export function groupText(c: Context, value: number, other = ''): string {
  const [one, more] = groupWords(c.atlas)
  return `${decimal(value)} ${other}${value === 1 ? one : more}`
}

/** The groups with their numbers in a few lines. A long name takes two lines, so that it is not cut. */
function groupLines(
  c: Context,
  balls: readonly Ball[],
  size: number,
  width: number,
  most: number,
  sized: boolean,
): string[] {
  const all = groupsOf(balls, sized)
  const single = !sized && all.every((q) => q.load === 1)
  const out: string[] = []
  let left = all.length
  for (const q of all) {
    // The last line is for the groups that have no place.
    const room = most - out.length - (left > 1 ? 1 : 0)
    // The number stays on the line of the last word.
    const lines = c.text
      .wrap(q.group.short + (single ? '' : '_' + decimal(q.load)), size, width)
      .map((s, i, own) => (i < own.length - 1 ? s : s.replace(/_(\S+)$/, ' $1')))
    if (lines.length > Math.min(2, room)) break
    out.push(...lines.map((s) => c.text.cut(s, size, width)))
    left--
  }
  if (left) out.push(left === all.length ? groupText(c, left) : 'and ' + groupText(c, left, 'other '))
  return out
}

/** The text on the floor below one juggler, or below the light. */
export function caption(
  c: Context,
  t: Tones,
  b: Band,
  o: {
    x: number
    y: number
    width: number
    name: string
    lines: readonly string[]
    balls: readonly Ball[]
    groups: number
    /** The numbers of the groups are sizes. */
    sized?: boolean
  },
): Mark[] {
  const mid = { 'text-anchor': 'middle' }
  const fit = c.text.place(o.name, nameBox(o.width, b.name, b.small, b.lines))
  let y = o.y + b.name * 1.5
  const marks = [
    c.lines(o.x, y, fit.lines, fit.size, fit.leading, { ...mid, 'font-weight': 700, fill: t.ink }),
  ]
  y += (b.lines - 1) * b.name * 1.06 + b.small * 0.15
  for (const text of o.lines) {
    y += b.small * 1.35
    marks.push(c.label(o.x, y, c.text.cut(text, b.small, o.width), b.small, { ...mid, fill: t.ink }))
  }
  if (!o.groups) return marks
  y += 6
  for (const text of groupLines(c, o.balls, b.small, o.width, o.groups, !!o.sized)) {
    y += b.small * 1.32
    marks.push(c.label(o.x, y, text, b.small, { ...mid, fill: t.ink }))
  }
  return marks
}

/** The boxes that a new text must not cover. */
export class Taken {
  readonly boxes: Box[] = []
  add(box: Box) {
    this.boxes.push(box)
  }
  free(box: Box, gap = 3) {
    return !this.boxes.some((b) => overlap(b, box, gap))
  }
}

/** A number above a storm, and its box. */
export function total(c: Context, x: number, y: number, text: string, size: number, pale: boolean) {
  const width = c.text.width(text, size, 700)
  return {
    box: { x: x - width / 2, y: y - size * 0.8, width, height: size * 0.85 },
    mark: c.label(x, y, text, size, {
      'text-anchor': 'middle',
      'font-weight': 700,
      ...halo(c.ground, 5),
      ...(pale ? { fill: c.tint(c.quiet, 0.25) } : {}),
    }),
  }
}

/** The name of the wire. It stands on the wire at the first place without a storm, from the right end. */
export function wireName(
  c: Context,
  t: Tones,
  taken: Taken,
  y: number,
  xs: readonly number[],
  text: string,
  end: number,
): Mark {
  const size = c.width < 1000 ? 10 : 13
  const width = c.text.width(text, size, 600)
  for (const [dy, dx] of [
    [-6, 0],
    [size + 3, 0],
  ])
    for (const x of xs) {
      const left = Math.max(0, Math.min(end - width, x + dx - width / 2))
      const box = { x: left, y: y + dy - size * 0.8, width, height: size }
      if (!taken.free(box)) continue
      taken.add(box)
      return c.label(left, y + dy, text, size, { 'font-weight': 600, fill: c.quiet, ...halo(c.ground, 3) })
    }
  // Each place has a storm, so the name gets its own plate.
  const left = Math.max(0, xs[0] - width / 2)
  return g(
    {},
    rect(left - 5, y - size * 0.75, width + 10, size * 1.5, { rx: 3, fill: c.ground, stroke: t.wire }),
    c.label(left, y + size * 0.36, text, size, { 'font-weight': 600, fill: c.quiet }),
  )
}

/** The place of the ruler beside the highest storm. */
export interface Ruler {
  x: number
  /** The top of the storm and the lower edge of its lowest arc, from where all heights count. */
  top: number
  base: number
  /** The height of the mean, and how many times it fits in this load. */
  mean: number
  value: number
}
export const rulerBox = (o: Ruler): Box => ({ x: o.x - 4, y: o.top, width: 6, height: o.base - o.top })

/** A ruler from the hands to the top of a storm, with a mark for each time the mean. */
export function times(c: Context, t: Tones, taken: Taken, o: Ruler): Mark | undefined {
  const size = c.width < 1000 ? 11 : 15
  const lines = [decimal(o.value) + ' times', 'the mean load']
  const width = Math.max(...lines.map((s) => c.text.width(s, size, 700)))
  const free = o.base - o.mean - o.top
  if (free < size * 3) return undefined
  const marks = o.mean < 7 ? [] : range(Math.floor(o.value)).map((i) => o.base - (i + 1) * o.mean)
  for (const part of [0, 0.12, 0.2, 0.3, 0.45]) {
    const y = o.top + free * part + size
    const box = { x: o.x + 9, y: y - size, width, height: size * 2.3 }
    if (box.x + width > c.width || !taken.free(box, 4)) continue
    taken.add(box)
    return g(
      {},
      path(
        'M' +
          n(o.x - 4) +
          ' ' +
          n(o.top) +
          'H' +
          n(o.x) +
          'V' +
          n(o.base) +
          'h-4' +
          marks.map((v) => 'M' + n(o.x) + ' ' + n(v) + 'h-4').join(''),
        { fill: 'none', stroke: t.wire, 'stroke-width': 1.5 },
      ),
      c.lines(o.x + 9, y, lines, size, size * 1.15, { 'font-weight': 700, ...halo(c.ground, 4) }),
    )
  }
  return undefined
}

/** One group in a list, with its load. Its balls light up below the pointer. */
export function groupRow(
  c: Context,
  q: Share,
  o: { x: number; y: number; size: number; text: string; load: string; middle?: boolean },
): Mark {
  const { x, y, size, text, load } = o
  const wide = c.text.width(text, size) + size * 0.45
  const long = wide + c.text.width(load, size, 700)
  const from = o.middle ? x - long / 2 : x + 14
  const box = {
    x: o.middle ? from : x,
    y: y - size,
    width: o.middle ? long : long + 14,
    height: size * 1.4,
  }
  return c.cap(
    q.group,
    box,
    { 'data-group': 1 },
    !o.middle && circle(x + 4, y - size * 0.34, 4, { fill: c.color(q.group), 'data-mark': 1 }),
    c.label(from, y, text, size),
    c.label(from + wide, y, load, size, { 'font-weight': 700 }),
  )
}

/**
 * All that one owner has, in the free sky: each group with its load, and with the colour of its domain.
 * `skies` are the free places. The largest one gets the list.
 */
export function holdings(
  c: Context,
  o: { name: string; balls: readonly Ball[]; skies: readonly Box[]; m?: Bound; least: number },
): Mark | undefined {
  const { m } = o
  const size = c.width < 1000 ? 10 : 12.5
  const step = size * 1.5
  const groups = groupsOf(o.balls, !!m)
  const wide =
    Math.max(
      ...groups.map((q) => c.text.width(q.group.short, size) + c.text.width(decimal(q.load), size, 700)),
    ) + 42
  const roomOf = (b: Box) => Math.floor(b.width / wide) * Math.floor((b.height - size * 3) / step)
  const [sky] = [...o.skies].sort((a, b) => roomOf(b) - roomOf(a))
  if (groups.length < o.least || !sky || roomOf(sky) < Math.min(o.least + 2, groups.length))
    return undefined
  const most = Math.floor(sky.width / wide),
    high = Math.floor((sky.height - size * 3) / step)
  const cut = groups.length > most * high
  const shown = cut ? groups.slice(0, most * high - 1) : groups
  const across = Math.min(most, Math.max(1, Math.ceil(groups.length / Math.min(high, 10))))
  const rows = Math.ceil((shown.length + Number(cut)) / across)
  const cell = (i: number) => ({
    x: sky.x + Math.floor(i / rows) * wide,
    y: sky.y + size * 3.4 + (i % rows) * step,
  })
  const load = m ? amount(m, sum(o.balls.map((b) => b.size))) : count(countOf(o.balls), 'capability')
  const title = `${o.name} has ${load} in ${groupText(c, groups.length)}`
  return g(
    {},
    c.label(sky.x, sky.y + size * 1.3, c.text.cut(title, size * 1.3, sky.width, 700), size * 1.3, {
      'font-weight': 700,
    }),
    shown.map((q, i) => groupRow(c, q, { ...cell(i), size, text: q.group.short, load: decimal(q.load) })),
    cut &&
      c.label(
        cell(shown.length).x + 14,
        cell(shown.length).y,
        'and ' + groupText(c, groups.length - shown.length, 'other '),
        size,
        { fill: c.quiet },
      ),
  )
}
