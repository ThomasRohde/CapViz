import { circle, g, h, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { polar, range, rounded } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import type { Field } from './pinball-table.js'
import type { Context } from './view.js'

// A pinball table is lit from inside, so it has its own dark tones in all themes.
export const night = '#0F0D1E'
export const wood = '#1B1833'
export const ray = '#211D3E'
export const steel = '#8C90B5'
export const shine = '#DADDF2'
export const cream = '#FFF1D2'
export const amber = '#FF9A2E'
export const rubber = '#D9DCEF'

export const deep = '#0A0816'

const digits = [
  '0e11131519110e',
  '040c040404040e',
  '0e11010204081f',
  '1f02040201110e',
  '02060a121f0202',
  '1f101e0101110e',
  '0608101e11110e',
  '1f010204080808',
  '0e11110e11110e',
  '0e11110f01020c',
]
/** A number in lamps, as on the display of a real table. */
export function display(value: number, x: number, y: number, pitch: number, columns: number) {
  const text = String(value)
  const from = columns - text.length * 6
  const on: Mark[] = [],
    off: string[] = []
  for (let row = 0; row < 9; row++)
    for (let col = 0; col < columns; col++) {
      const place = col - from
      const at = Math.floor(place / 6),
        bit = place - at * 6
      const lit =
        row > 0 &&
        row < 8 &&
        place >= 0 &&
        bit < 5 &&
        (parseInt(digits[Number(text[at])].slice((row - 1) * 2, row * 2), 16) >> (4 - bit)) & 1
      const cx = x + (col + 0.5) * pitch,
        cy = y + (row + 0.5) * pitch
      if (lit) on.push(circle(cx, cy, pitch * 0.42, { fill: amber }))
      else off.push('M' + n(cx) + ' ' + n(cy) + 'h0')
    }
  return [
    path(off.join(''), {
      stroke: '#3A2316',
      'stroke-width': pitch * 0.6,
      'stroke-linecap': 'round',
      fill: 'none',
    }),
    on,
  ]
}

/** The table without data: wood, rails, lanes, flippers. */
export function tableOf(c: Context, f: Field): { below: Mark[]; above: Mark[] } {
  const { k, cx } = f
  const right = f.x + f.width,
    low = f.y + f.height
  const outline = (pad: number) =>
    'M' +
    n(f.x + pad) +
    ' ' +
    n(low) +
    'V' +
    n(f.y + f.arch) +
    'A' +
    n(f.width / 2 - pad) +
    ' ' +
    n(f.arch - pad) +
    ' 0 0 1 ' +
    n(right - pad) +
    ' ' +
    n(f.y + f.arch) +
    'V' +
    n(low) +
    'Z'
  const clip = c.uid + '-pinball'
  c.defs.push(h('clipPath', { id: clip }, path(outline(0))))
  const origin: Point = [cx, f.pivot + 60 * k]
  const far = f.width + f.height
  const beams = range(13).map((i) => {
    const a = Math.PI + ((i + 0.5) * Math.PI) / 13
    const w = Math.PI / 52
    return path(
      'M' +
        [origin, polar(...origin, far, a - w), polar(...origin, far, a + w)]
          .map((p) => p.map(n).join(' '))
          .join('L') +
        'Z',
      { fill: ray },
    )
  })
  const rail = (d: string, width = 5) => [
    path(d, {
      fill: 'none',
      stroke: deep,
      'stroke-width': (width + 5) * k,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
    path(d, {
      fill: 'none',
      stroke: steel,
      'stroke-width': width * k,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
    path(d, {
      fill: 'none',
      stroke: shine,
      'stroke-width': width * 0.3 * k,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  ]
  const post = (x: number, y: number, r = 5) => [
    circle(x, y, (r + 2) * k, { fill: deep }),
    circle(x, y, r * k, { fill: rubber }),
    circle(x, y, r * 0.45 * k, { fill: steel }),
  ]
  const mirrored = (make: (s: number) => (Mark | Mark[])[]) => [-1, 1].map(make)
  const X = (s: number, d: number) => cx + s * d
  const at = (s: number, d: number, y: number) => n(X(s, d)) + ' ' + n(y)
  // The dark cover below the flippers.
  const apron = path(
    'M' +
      n(f.x) +
      ' ' +
      n(f.rail.high + 26 * k) +
      'L' +
      at(-1, f.rail.near, f.rail.low + 26 * k) +
      'V' +
      n(f.pivot + 26 * k) +
      'L' +
      at(-1, 46 * k, low - 8 * k) +
      'H' +
      n(X(1, 46 * k)) +
      'L' +
      at(1, f.rail.near, f.pivot + 26 * k) +
      'V' +
      n(f.rail.low + 26 * k) +
      'L' +
      n(f.right) +
      ' ' +
      n(f.rail.high + 26 * k) +
      'H' +
      n(right) +
      'V' +
      n(low) +
      'H' +
      n(f.x) +
      'Z',
    { fill: deep },
  )
  const slings = mirrored((s) => {
    const p: Point[] = [
      [X(s, f.slingWide - 14 * k), f.slingTop],
      [X(s, f.slingWide - 14 * k), f.pivot - 56 * k],
      [X(s, f.slingWide - 78 * k), f.pivot - 22 * k],
    ]
    const mid: Point = [(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2]
    const start: Point = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2]
    const shape = rounded([start, p[1], p[2], mid, p[0], start], 12 * k)
    return [
      path(shape, {
        fill: '#3A3566',
        stroke: rubber,
        'stroke-width': 5 * k,
        'stroke-linejoin': 'round',
      }),
      ...p.flatMap(([x, y], i) => post(x + s * (i === 2 ? 7 : -7) * k, y + (i === 0 ? 13 : -9) * k, 3)),
    ]
  })
  const flippers = mirrored((s) => {
    const a: Point = [X(s, f.reach), f.pivot]
    const long = 74 * k,
      angle = (29 * Math.PI) / 180
    const b: Point = [a[0] - s * long * Math.cos(angle), a[1] + long * Math.sin(angle)]
    const nx = Math.sin(angle),
      ny = Math.cos(angle)
    const r0 = 12.5 * k,
      r1 = 7 * k
    const side = (p: Point, r: number, w: number): Point => [p[0] + w * s * -nx * r, p[1] - w * ny * r]
    const body =
      'M' +
      side(a, r0, 1).map(n).join(' ') +
      'L' +
      side(b, r1, 1).map(n).join(' ') +
      'A' +
      n(r1) +
      ' ' +
      n(r1) +
      ' 0 0 ' +
      (s < 0 ? 1 : 0) +
      ' ' +
      side(b, r1, -1).map(n).join(' ') +
      'L' +
      side(a, r0, -1).map(n).join(' ') +
      'A' +
      n(r0) +
      ' ' +
      n(r0) +
      ' 0 0 ' +
      (s < 0 ? 1 : 0) +
      ' ' +
      side(a, r0, 1).map(n).join(' ') +
      'Z'
    return [
      path(body, { fill: cream, stroke: '#E8503A', 'stroke-width': 4.5 * k, 'stroke-linejoin': 'round' }),
      circle(a[0], a[1], 5 * k, { fill: '#B9B2C9' }),
    ]
  })
  const guides = mirrored((s) => [
    ...rail(
      'M' +
        n(s < 0 ? f.left + 2 : f.right - 4 * k) +
        ' ' +
        n(f.rail.high) +
        'L' +
        at(s, f.rail.near, f.rail.low) +
        'V' +
        n(f.pivot + 12 * k),
    ),
    ...rail(
      'M' +
        at(s, f.slingWide + 18 * k, f.slingTop + 14 * k) +
        'V' +
        n(f.pivot - 48 * k) +
        'L' +
        at(s, f.reach + 15 * k, f.pivot - 5 * k),
    ),
  ])
  const separator = rail('M' + n(f.right) + ' ' + n(low - 10 * k) + 'V' + n(f.y + f.arch + 40 * k), 5)
  const lanes = range(f.gates.length + 1).flatMap((i) => {
    const x = f.gates[0] + (i - 0.5) * 46 * k
    return rail('M' + n(x) + ' ' + n(f.gateTop) + 'V' + n(f.gateLow), 6)
  })
  const spring = range(9).map((i) => {
    const y = low - (24 + i * 7) * k
    return line(f.launch - 9 * k, y, f.launch + 9 * k, y + 3.5 * k, {
      stroke: steel,
      'stroke-width': 2.4 * k,
      'stroke-linecap': 'round',
    })
  })
  const wall = path(outline(5 * k), { fill: 'none', stroke: '#4B4680', 'stroke-width': 10 * k })
  const edge = path(outline(10.5 * k), { fill: 'none', stroke: shine, 'stroke-width': 1.6 * k })
  return {
    below: [
      path(outline(0), { fill: wood }),
      g({ 'clip-path': 'url(#' + clip + ')' }, ...beams, apron),
      wall,
      edge,
      ...lanes,
      ...separator,
      ...spring,
      rect(f.launch - 11 * k, low - 92 * k, 22 * k, 7 * k, { rx: 3 * k, fill: shine }),
    ],
    above: [...guides.flat(2), ...slings.flat(2), ...flippers.flat(2)],
  }
}

/** The way of the ball before the first bumper: up the launch lane, round the top and into a gate. */
function launch(f: Field, [gx]: Point) {
  const { k } = f
  const rx = f.width / 2 - 31 * k,
    ry = f.arch - 29 * k
  const mid = f.x + f.width / 2
  const x = Math.min(gx + 86 * k, mid + rx * 0.86)
  const flat = Math.sqrt(1 - ((x - mid) / rx) ** 2)
  const y = f.y + f.arch - ry * flat
  const slope = (ry * (x - mid)) / (rx * rx * flat)
  return (
    'M' +
    [f.launch, f.y + f.height - 108 * k].map(n).join(' ') +
    'V' +
    n(f.y + f.arch) +
    'A' +
    [rx, ry, 0, 0, 0, x, y].map(n).join(' ') +
    'C' +
    [x - 48 * k, y - 48 * k * slope, gx, y - 6 * k, gx, f.gateTop - 6 * k].map(n).join(' ') +
    'V' +
    n(f.gateLow - 9 * k)
  )
}

/**
 * The line of the ball in parts, one for each hit. A later part goes over an earlier one, so that a
 * reader can follow the line at each crossing.
 */
export function track(f: Field, points: readonly Point[]) {
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const all: Point[] = [...points, [f.cx, f.y + f.height - 16 * f.k]]
  const gate: Point = [points[0][0], f.gateLow - 9 * f.k]
  return [
    launch(f, points[0]) + rounded([gate, all[0], mid(all[0], all[1])], 9 * f.k).replace(/^M[^LQ]*/, ''),
    ...all.slice(1, -1).map((p, i) => {
      const from = mid(all[i], p),
        to = i + 3 === all.length ? all[i + 2] : mid(p, all[i + 2])
      return rounded([from, p, to], 9 * f.k)
    }),
  ]
}

/** The ball in the launch lane, ready to start. */
export function ball(f: Field) {
  const { k } = f
  const x = f.launch,
    y = f.y + f.height - 104 * k,
    r = 12 * k
  return [
    circle(x, y, r + 1.5 * k, { fill: deep }),
    circle(x, y, r, { fill: '#9DA3C4' }),
    circle(x - r * 0.16, y - r * 0.16, r * 0.74, { fill: '#C9CDE3' }),
    circle(x - r * 0.34, y - r * 0.36, r * 0.3, { fill: '#FFFFFF' }),
  ]
}

/** The two paper cards beside the flippers, each with one number. */
export function papers(c: Context, f: Field, facts: readonly { value: number; word: string }[]) {
  const { k } = f
  const wide = 170 * k
  const y = f.y + f.height - 112 * k,
    big = 44 * k,
    text = Math.max(10, 18 * k)
  return facts.map(({ value, word }, i) => {
    const x = i ? f.right - 34 * k - wide : f.x + 34 * k
    const first = c.text.width(String(value), big, 700) + 9 * k
    const x0 = x + (wide - first - c.text.width(word, text, 600)) / 2
    return [
      rect(x, y, wide, 76 * k, { rx: 5 * k, fill: cream }),
      rect(x + 5 * k, y + 5 * k, wide - 10 * k, 66 * k, {
        rx: 2 * k,
        fill: 'none',
        stroke: '#C9A66B',
        'stroke-width': 1.2 * k,
      }),
      c.label(x0, y + 53 * k, String(value), big, { 'font-weight': 700, fill: night }),
      c.label(x0 + first, y + 53 * k, word, text, { 'font-weight': 600, fill: night }),
    ]
  })
}
