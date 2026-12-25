import { mix } from '../scene/color.js'
import { circle, g, n, path, rect } from '../scene/node.js'
import type { Attrs, Mark } from '../scene/node.js'
import { halo } from './parts.js'
import type { Context } from './view.js'

/** The three tones of one metal. */
export interface Metal {
  base: string
  light: string
  dark: string
}
export interface Tones {
  steel: Metal
  /** The weakest link. */
  rust: Metal
  /** A link after its repair. */
  fresh: Metal
  /** What is missing between the steel and the target. */
  pale: string
  /** A link without a value. */
  doubt: string
  /** Beams, hooks and ropes, which have no data. */
  iron: Metal
  crate: Metal
  sea: string
  far: string
  quay: string
  quayTop: string
}

const metal = (base: string, light: number, dark: number): Metal => ({
  base,
  light: mix(base, '#FFFFFF', light),
  dark: mix(base, '#08161D', dark),
})

export function tonesOf(c: Context): Tones {
  const night = c.theme.dark
  const { ground } = c
  return {
    steel: metal(night ? '#8FA5B0' : '#768B97', 0.55, night ? 0.45 : 0.42),
    rust: metal(night ? '#E0763C' : '#C2571A', 0.42, 0.4),
    fresh: metal(night ? '#2FAE8E' : '#168A6E', 0.45, 0.42),
    pale: mix(ground, night ? '#7FA3B3' : '#5E8496', night ? 0.24 : 0.2),
    doubt: mix(ground, night ? '#A9C4D0' : '#3F6374', 0.8),
    iron: metal(night ? '#3E6071' : '#2C4350', 0.22, 0.45),
    crate: metal(night ? '#2A6C8C' : '#1F5C7C', 0.16, 0.3),
    sea: mix(ground, night ? '#2F6076' : '#7FB0C4', night ? 0.42 : 0.34),
    far: mix(ground, night ? '#4A7486' : '#6E97A9', night ? 0.34 : 0.3),
    quay: night ? '#1C313C' : '#2C4350',
    quayTop: night ? '#35525F' : '#8FA3AD',
  }
}

/** The size of a link: the opening is the same for all, and the steel goes round it. */
export interface Link {
  x: number
  /** The top and the bottom of the opening. */
  top: number
  bottom: number
  /** Half of the width of the opening. */
  half: number
}

const at = (x: number, y: number) => n(x) + ' ' + n(y)
const arc = (r: number, sweep: 0 | 1, x: number, y: number) =>
  'A' + n(r) + ' ' + n(r) + ' 0 0 ' + sweep + ' ' + at(x, y)

/** An oval with straight sides that goes `out` pixels past the opening of the link. */
function oval({ x, top, bottom, half }: Link, out: number) {
  const r = half + out
  const y0 = top + half,
    y1 = bottom - half
  return 'M' + at(x - r, y0) + arc(r, 1, x + r, y0) + 'V' + n(y1) + arc(r, 1, x - r, y1) + 'Z'
}

/** The steel of a link that is seen from the front: a ring with the same thickness all the way round. */
export const front = (l: Link, thick: number, attrs: Attrs) =>
  path(oval(l, thick) + oval(l, 0), { 'fill-rule': 'evenodd', ...attrs })

/** The steel of a link that is seen from the side: one bar. */
export const side = (l: Link, thick: number, attrs: Attrs) =>
  rect(l.x - thick / 2, l.top - thick, thick, l.bottom - l.top + 2 * thick, { rx: thick / 2, ...attrs })

/**
 * A link has a crack, or it is open. The numbers are parts of the full thickness: half of the space between
 * the two ends, and how far the ends bend away.
 */
const breaks = { crack: { gap: 0.045, bend: 0 }, open: { gap: 0.17, bend: 0.5 } }
export type Break = keyof typeof breaks

/**
 * A link that is seen from the front and that has a break on its right side. The break has teeth. The
 * thickness stays the same, because it is the data.
 */
export function broken(l: Link, thick: number, full: number, kind: Break, attrs: Attrs) {
  const { x, half } = l
  const y0 = l.top + half,
    y1 = l.bottom - half
  const mid = (y0 + y1) / 2
  const gap = full * breaks[kind].gap
  const bend = full * breaks[kind].bend
  const xi = x + half,
    xo = xi + thick
  const tooth = thick * 0.2
  const teeth = [0.25, 0.5, 0.75].map((t, i) => [xi + thick * t + bend, i % 2 ? tooth : -tooth] as const)
  const up = teeth.map(([a, d]) => at(a, mid - gap + d)).join('L')
  const down = [...teeth].reverse()
  const low = down.map(([a, d]) => at(a, mid + gap + d)).join('L')
  const curve = (a: number, from: number, to: number, b: number) =>
    'C' + at(a, from + (to - from) * 0.55) + ' ' + at(b, from + (to - from) * 0.6) + ' ' + at(b, to)
  const back = (b: number, from: number, to: number, a: number) =>
    'C' + at(b, from + (to - from) * 0.4) + ' ' + at(a, from + (to - from) * 0.45) + ' ' + at(a, to)
  return path(
    'M' +
      at(xo + bend, mid - gap) +
      back(xo + bend, mid - gap, y0, xo) +
      arc(half + thick, 0, x - half - thick, y0) +
      'V' +
      n(y1) +
      arc(half + thick, 0, xo, y1) +
      curve(xo, y1, mid + gap, xo + bend) +
      'L' +
      low +
      'L' +
      at(xi + bend, mid + gap) +
      back(xi + bend, mid + gap, y1, xi) +
      arc(half, 1, x - half, y1) +
      'V' +
      n(y0) +
      arc(half, 1, xi, y0) +
      curve(xi, y0, mid - gap, xi + bend) +
      'L' +
      up +
      'Z',
    attrs,
  )
}

/** A bar with a break in its middle. */
export function snapped(l: Link, thick: number, full: number, kind: Break, attrs: Attrs) {
  const r = thick / 2
  const { x } = l
  const top = l.top - thick,
    low = l.bottom + thick
  const mid = (l.top + l.bottom) / 2
  const gap = full * breaks[kind].gap,
    tooth = thick * 0.22
  const teeth = (y: number, order: 1 | -1) =>
    [-0.5, -0.2, 0.15, 0.5]
      .map((t, i) => at(x + order * thick * t, y + ((order > 0 ? i : 3 - i) % 2 ? tooth : -tooth)))
      .join('L')
  return path(
    'M' +
      at(x - r, top + r) +
      arc(r, 1, x + r, top + r) +
      'L' +
      teeth(mid - gap, -1) +
      'Z' +
      'M' +
      teeth(mid + gap, 1) +
      'V' +
      n(low - r) +
      arc(r, 1, x - r, low - r) +
      'Z',
    attrs,
  )
}

export interface Look {
  front: boolean
  /** The thickness of the steel, and that of a link with all of its strength. */
  thick: number
  full: number
  metal: Metal
  /** The break of a weakest link. */
  broken?: Break
}

/** The pale shape behind the steel. It has the size that the link must have. */
export function missing(l: Link, look: Pick<Look, 'front' | 'full'>, t: Tones, known: boolean): Mark {
  const attrs = known
    ? { fill: t.pale }
    : { fill: 'none', stroke: t.doubt, 'stroke-width': 1.6, 'stroke-dasharray': '5 4' }
  return (look.front ? front : side)(l, look.full, attrs)
}

/** A crack across the steel: a part inside is weaker than the link looks. */
export function crack({ x, top, bottom, half }: Link, look: Look, color: string, edge: string): Mark {
  const { thick } = look
  const from = look.front ? x + half - 1 : x - thick / 2 - 1
  const mid = (top + bottom) / 2
  const step = (thick + 2) / 4
  const tooth = Math.max(2, thick * 0.17)
  const d = 'M' + [0, 1, 2, 3, 4].map((i) => at(from + i * step, mid + (i % 2 ? tooth : -tooth))).join('L')
  const line = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }
  return g(
    {},
    path(d, { ...line, stroke: edge, 'stroke-width': 5 }),
    path(d, { ...line, stroke: color, 'stroke-width': 2.4 }),
  )
}

/** The question mark in a link without a value, so that nobody takes the gap for a break. */
export function doubt(c: Context, { x, top, bottom }: Link, thick: number): Mark {
  const size = Math.max(12, Math.min(20, thick * 0.85))
  return c.label(x, (top + bottom) / 2 + size * 0.36, '?', size, {
    'text-anchor': 'middle',
    'font-weight': 700,
    fill: c.quiet,
    ...halo(c.ground, 4),
  })
}

/** One link of steel in three tones. The light comes from the left. */
export function steel(l: Link, look: Look, mark: boolean): Mark[] {
  const { thick, full, metal: m, broken: kind } = look
  const body: Attrs = { fill: m.base, stroke: m.dark, 'stroke-width': 1.1, 'stroke-linejoin': 'round' }
  if (mark) body['data-mark'] = 1
  const shine = { fill: 'none', stroke: m.light, 'stroke-linecap': 'round', 'stroke-width': thick * 0.2 }
  const shade = { ...shine, stroke: m.dark, 'stroke-opacity': 0.42, 'stroke-width': thick * 0.24 }
  const { x, top, bottom, half } = l
  const mid = (top + bottom) / 2
  const off = kind ? full * breaks[kind].gap + thick * 0.45 : 0
  /** A line along a straight part. It stops at the break. */
  const along = (at: number, a: number, b: number, attrs: Attrs) =>
    (kind ? [[a, mid - off] as const, [mid + off, b] as const] : [[a, b] as const])
      .filter(([p, q]) => q > p)
      .map(([p, q]) => path('M' + n(at) + ' ' + n(p) + 'V' + n(q), attrs))
  if (!look.front) {
    const a = top - thick * 0.42,
      b = bottom + thick * 0.42
    return [
      kind ? snapped(l, thick, full, kind, body) : side(l, thick, body),
      ...along(x + thick * 0.27, a, b, shade),
      ...along(x - thick * 0.17, a, b, shine),
    ]
  }
  const y0 = top + half,
    y1 = bottom - half
  const r = half + thick * 0.62
  const low = half + thick * 0.24
  return [
    kind ? broken(l, thick, full, kind, body) : front(l, thick, body),
    path('M' + at(x - low, y0) + 'V' + n(y1) + arc(low, 0, x + low, y1), shade),
    path('M' + at(x - r, y1) + 'V' + n(y0) + arc(r, 1, x + r * 0.5, y0 - r * 0.866), shine),
    // The right side of an open link is bent, so it has no straight line.
    ...(kind === 'open' ? [] : along(x + half + thick * 0.4, y0, y1, shine)),
  ]
}

/** A coil of chain that stands for many strong links. Its number is in the middle. */
export function coil(c: Context, x: number, y: number, radius: number, m: Metal, text: string): Mark[] {
  const turn = radius * 0.17
  const size = Math.min(17, radius * 0.78)
  return [
    circle(x, y, radius, { fill: m.dark }),
    ...[0.5, 1.5].map((i) =>
      circle(x, y, radius - 0.8 - turn * i, {
        fill: 'none',
        stroke: i > 1 ? m.base : m.light,
        'stroke-width': turn * 0.78,
      }),
    ),
    circle(x, y, radius - 1.6 - turn * 2, { fill: c.ground }),
    c.label(x, y + size * 0.35, text, size, { 'text-anchor': 'middle', 'font-weight': 700 }),
  ]
}

/** A disc with the number of a repair. It is the same on the links and in the list. */
export function disc(c: Context, x: number, y: number, r: number, text: string, fill: string): Mark {
  return g(
    {},
    circle(x, y, r, { fill }),
    c.label(x, y + r * 0.46, text, r * 1.36, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: c.on(fill),
    }),
  )
}
