import { polar, range } from '../scene/geometry.js'
import type { Polygon } from '../scene/geometry.js'
import type { Icon } from './jigsaw-facts.js'

/**
 * A small sign for each kind of fact, made of polygons with sizes from -1 to 1. A polygon in another one is a
 * hole: use the rule `evenodd`.
 */

const box = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]
const disc = (cx: number, cy: number, r: number, sides = 14): Polygon =>
  range(sides).map((i) => polar(cx, cy, r, (i / sides) * 2 * Math.PI))
const star = (r: number, inner: number): Polygon =>
  range(10).map((i) => polar(0, 0.06, i % 2 ? inner : r, -Math.PI / 2 + (i * Math.PI) / 5))
const shoulders: Polygon = range(11).map((i) => {
  const t = Math.PI + (i / 10) * Math.PI
  return [Math.cos(t) * 0.82, 0.92 + Math.sin(t) * 0.92]
})

export const icons: Readonly<Record<Icon, readonly Polygon[]>> = {
  owner: [disc(0, -0.5, 0.44), shoulders],
  maturity: [box(-0.88, 0.25, -0.4, 0.9), box(-0.24, -0.3, 0.24, 0.9), box(0.4, -0.88, 0.88, 0.9)],
  target: [disc(0, 0, 0.95, 18), disc(0, 0, 0.62), disc(0, 0, 0.3, 10)],
  importance: [star(1.02, 0.44)],
  cost: [box(-1, -0.62, 1, 0.62), disc(0, 0, 0.34, 10)],
  assessed: [box(-0.88, -0.8, 0.88, -0.34), box(-0.88, -0.14, 0.88, 0.88), box(-0.1, 0.16, 0.56, 0.6)],
  systems: [box(-0.98, -0.78, 0.98, 0.5), box(-0.74, -0.54, 0.74, 0.26), box(-0.5, 0.68, 0.5, 0.9)],
  links: [disc(-0.42, 0, 0.58), disc(-0.42, 0, 0.3, 10), disc(0.42, 0, 0.58), disc(0.42, 0, 0.3, 10)],
  words: [box(-0.88, -0.76, 0.88, -0.42), box(-0.88, -0.17, 0.88, 0.17), box(-0.88, 0.42, 0.24, 0.76)],
  time: [
    disc(0, 0, 0.95, 18),
    [
      [-0.12, -0.62],
      [0.12, -0.62],
      [0.12, -0.02],
      [0.52, 0.3],
      [0.36, 0.5],
      [-0.12, 0.12],
    ],
  ],
  risk: [
    [
      [0, -0.88],
      [1, 0.84],
      [-1, 0.84],
    ],
    box(-0.11, -0.26, 0.11, 0.3),
    box(-0.11, 0.44, 0.11, 0.64),
  ],
  other: [
    [
      [0, -0.9],
      [0.9, 0],
      [0, 0.9],
      [-0.9, 0],
    ],
  ],
}

const short = (v: number) => String(Math.round(v * 10) / 10)

/** The path of a sign with its middle at `x`, `y`. */
export const iconPath = (icon: Icon, x: number, y: number, r: number) =>
  icons[icon]
    .map((p) => 'M' + p.map(([a, b]) => short(x + a * r) + ' ' + short(y + b * r)).join('L') + 'Z')
    .join('')
