import { mix, ramp } from '../scene/color.js'
import { circle, g, h, line, n, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { groundOf } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'
import { roundBox } from './stadium-bowl.js'
import type { Context } from './view.js'

export interface Look {
  ground: string
  /** The dark side of the building on the ground. */
  shadow: string
  wall: string
  /** Names on the wall. */
  sign: string
  stand: string
  /** The edge of each step. */
  step: string
  /** A seat without a need, and the colours up to the highest need. */
  seats: string[]
  empty: string
  track: string
  grass: [string, string]
  chalk: string
  /** The goals. */
  post: string
  /** Text on the grass. */
  ink: string
  soft: string
  /** The number of the ones in need, on the wall and in the corner. */
  plate: string
  plateInk: string
  /** The seats of the line-up. */
  shirt: string
  number: string
}
const looks: Record<string, Look> = {
  light: {
    ground: '#ECE8DE',
    shadow: '#D8D2C3',
    wall: '#22404C',
    sign: '#FFFFFF',
    stand: '#BECACD',
    step: '#AEBCC0',
    seats: ['#EEF3F2'],
    empty: '#7F939A',
    track: '#DDE3E1',
    grass: ['#2C6E4B', '#327650'],
    chalk: '#5E9A78',
    post: '#FFFFFF',
    ink: '#FFFFFF',
    soft: '#D5E8DB',
    plate: '#F2914F',
    plateInk: '#102B35',
    shirt: '#FFD23F',
    number: '#102B35',
  },
  print: {
    ground: '#FFFFFF',
    shadow: '#E6E8E8',
    wall: '#2B3B42',
    sign: '#FFFFFF',
    stand: '#C3CDD0',
    step: '#B3BFC3',
    seats: ['#EFF3F3'],
    empty: '#74858C',
    track: '#EDF0EF',
    grass: ['#DDEBD8', '#E6F1E2'],
    chalk: '#A9C7A3',
    post: '#5F7F68',
    ink: '#000000',
    soft: '#2F3E36',
    plate: '#F2914F',
    plateInk: '#000000',
    shirt: '#FFD23F',
    number: '#000000',
  },
  dark: {
    ground: '#0B1920',
    shadow: '#071218',
    wall: '#21404D',
    sign: '#EAF2F4',
    stand: '#152A34',
    step: '#1E3742',
    seats: ['#2C4652'],
    empty: '#5B7683',
    track: '#28424D',
    grass: ['#14513A', '#185A41'],
    chalk: '#3B7F63',
    post: '#CFE6DA',
    ink: '#FFFFFF',
    soft: '#BCDCCB',
    plate: '#F2914F',
    plateInk: '#0B1920',
    shirt: '#FFFFFF',
    number: '#0B1920',
  },
}
export const lookOf = (t: Theme): Look => {
  const look = t.dark ? looks.dark : t.name === 'print' ? looks.print : looks.light
  return {
    ...look,
    ground: groundOf(t, look.ground, look.ground),
    seats: [look.seats[0], ...t.heat.slice(1)],
  }
}
/** The colour of a seat. The need is a part of the highest need. */
export const toneOf = (look: Look, part: number) => ramp(look.seats, part ** 0.8)

/** A seat from above, with its front to the field. The front has round corners, and the back is flat. */
export function chair(x: number, y: number, turn: number, width: number, depth: number) {
  const t = (turn * Math.PI) / 180
  const [c, s] = [Math.cos(t), Math.sin(t)]
  // `u` goes away from the field, and `v` goes along the row.
  const p = (u: number, v: number) => n1(u * c - v * s) + ' ' + n1(u * s + v * c)
  const w = width / 2,
    d = depth / 2
  const front = Math.min(w, d) * 0.72,
    back = Math.min(w, d) * 0.28
  const from = (u: number, v: number) => n1(x + u * c - v * s) + ' ' + n1(y + u * s + v * c)
  const step = (u0: number, v0: number, u: number, v: number) => p(u - u0, v - v0)
  return (
    'M' +
    from(d - back, -w) +
    'q' +
    step(d - back, -w, d, -w) +
    ' ' +
    step(d - back, -w, d, -w + back) +
    'l' +
    p(0, 2 * (w - back)) +
    'q' +
    step(d, w - back, d, w) +
    ' ' +
    step(d, w - back, d - back, w) +
    'L' +
    from(-d + front, w) +
    'q' +
    step(-d + front, w, -d, w) +
    ' ' +
    step(-d + front, w, -d, w - front) +
    'l' +
    p(0, -2 * (w - front)) +
    'q' +
    step(-d, -w + front, -d, -w) +
    ' ' +
    step(-d, -w + front, -d + front, -w) +
    'Z'
  )
}
const n1 = (v: number) => {
  const r = Math.round(v * 10) / 10
  return String(Object.is(r, -0) ? 0 : r)
}

/** The grass with its stripes, and the lines of a football field. */
export function grass(
  c: Context,
  look: Look,
  box: Box,
  radius: number,
  stripes: readonly number[],
): Child[] {
  const { x, y, width, height } = box
  const clip = c.uid + '-grass'
  c.defs.push(h('clipPath', { id: clip }, path(roundBox(x, y, width, height, radius))))
  const wide = width >= height
  const inset = radius * 0.3 + Math.min(width, height) * 0.018
  const [L, T, W, H] = [x + inset, y + inset, width - 2 * inset, height - 2 * inset]
  const r = Math.min(W, H) * 0.17
  const chalk = { fill: 'none', stroke: look.chalk, 'stroke-width': 1.6 }
  /** A rectangle at one of the two ends, `deep` into the field and `broad` along its end. */
  const area = (end: number, deep: number, broad: number) => {
    const [D, B] = [(wide ? W : H) * deep, (wide ? H : W) * broad]
    return wide
      ? rect(end ? L + W - D : L, T + (H - B) / 2, D, B, chalk)
      : rect(L + (W - B) / 2, end ? T + H - D : T, B, D, chalk)
  }
  /** A goal with its net, outside the line. */
  const goal = (end: number) => {
    const deep = clamp(inset * 0.42, 4, 13),
      broad = (wide ? H : W) * 0.13
    const net = { stroke: look.post, 'stroke-width': 1.6, fill: 'url(#' + c.uid + '-net)' }
    return wide
      ? rect(end ? L + W : L - deep, T + (H - broad) / 2, deep, broad, net)
      : rect(L + (W - broad) / 2, end ? T + H : T - deep, broad, deep, net)
  }
  c.defs.push(
    h(
      'pattern',
      { id: c.uid + '-net', width: 3.5, height: 3.5, patternUnits: 'userSpaceOnUse' },
      path('M0 0H3.5M0 0V3.5', { stroke: look.post, 'stroke-width': 0.8, 'stroke-opacity': 0.7 }),
    ),
  )
  const q = Math.min(W, H) * 0.022
  const arc = (px: number, py: number, dx: number, dy: number) =>
    'M' +
    n(px + dx * q) +
    ' ' +
    n(py) +
    'A' +
    n(q) +
    ' ' +
    n(q) +
    ' 0 0 ' +
    (dx * dy > 0 ? 1 : 0) +
    ' ' +
    n(px) +
    ' ' +
    n(py + dy * q)
  const corners = [arc(L, T, 1, 1), arc(L + W, T, -1, 1), arc(L + W, T + H, -1, -1), arc(L, T + H, 1, -1)]
  return [
    path(roundBox(x, y, width, height, radius), { fill: look.grass[0] }),
    g(
      { 'clip-path': 'url(#' + clip + ')' },
      stripes
        .slice(0, -1)
        .map((top, i) => i % 2 === 0 && rect(x, top, width, stripes[i + 1] - top, { fill: look.grass[1] })),
    ),
    rect(L, T, W, H, chalk),
    wide
      ? line(x + width / 2, T, x + width / 2, T + H, chalk)
      : line(L, y + height / 2, L + W, y + height / 2, chalk),
    circle(x + width / 2, y + height / 2, r, chalk),
    circle(x + width / 2, y + height / 2, 2.6, { fill: look.chalk }),
    [0, 1].flatMap((end) => [area(end, 0.15, 0.62), area(end, 0.055, 0.3), goal(end)]),
    path(corners.join(''), chalk),
  ]
}

/** A seat of the line-up, with its number. */
export function shirt(
  c: Context,
  look: Look,
  x: number,
  y: number,
  turn: number,
  width: number,
  depth: number,
  number: number,
  size: number,
): Mark[] {
  return [
    path(chair(x, y, turn, width, depth), { fill: look.shirt }),
    c.label(x, y + size * 0.35, String(number), size, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: look.number,
    }),
  ]
}
