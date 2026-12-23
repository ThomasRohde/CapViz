import { draw as outline, range, signedArea, superellipse } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { outlines } from '../scene/contour.js'
import { circle, g, h, line, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { alive } from './alive.js'
import type { Disc, Frame } from './clockwork-gears.js'
import { decimal } from './view.js'
import type { Context } from './view.js'

/** The metals of the watch. Gold and blue are the same in all themes, and only the plate changes. */
export const metal = (night: boolean) =>
  night
    ? {
        case: '#5A7583',
        light: '#8CA5B1',
        rim: '#1B2E38',
        plate: '#152630',
        dots: '#1C323E',
        bridge: '#2C4654',
        stripe: '#334F5E',
        edge: '#6F8B99',
        line: '#0E1C24',
        deep: '#08131A',
        grain: '#10222B',
        text: '#EAF2F4',
      }
    : {
        case: '#93A5AD',
        light: '#C6D1D5',
        rim: '#F4F7F7',
        plate: '#CBD5D9',
        dots: '#BFCBD0',
        bridge: '#E9EEEF',
        stripe: '#DDE5E7',
        edge: '#FFFFFF',
        line: '#A3B2B9',
        deep: '#1D323C',
        grain: '#29424E',
        text: '#102B35',
      }
export type Metal = ReturnType<typeof metal>
export const gold = { face: '#DFB04C', dark: '#A97B22', light: '#F6DD9C' }
export const steel = { face: '#B9C7CE', dark: '#7F939D', light: '#E8EFF1' }
const blue = '#3E74B8'
export const orange = '#D9531E'

/** Soft shapes round all discs, each one some pixels larger than they are, with round corners inside. */
export function around(
  discs: readonly Disc[],
  frame: Frame,
  soft: number,
  sizes: readonly number[],
): Point[][][] {
  const cell = 7
  const x0 = frame.cx - frame.rx - 30,
    y0 = frame.cy - frame.ry - 30
  const nx = Math.ceil((2 * frame.rx + 60) / cell),
    ny = Math.ceil((2 * frame.ry + 60) / cell)
  const field = new Float64Array(nx * ny).fill(1e-30)
  for (const d of discs) {
    // A disc that is far away has no influence.
    const all = d.r + 110
    const from = Math.max(0, Math.ceil((d.x - all - x0) / cell)),
      to = Math.min(nx - 1, Math.floor((d.x + all - x0) / cell))
    const last = Math.min(ny - 1, Math.floor((d.y + all - y0) / cell))
    for (let j = Math.max(0, Math.ceil((d.y - all - y0) / cell)); j <= last; j++) {
      const dy = y0 + j * cell - d.y
      for (let i = from; i <= to; i++) {
        const dx = x0 + i * cell - d.x
        const far = dx * dx + dy * dy
        if (far < all * all) field[j * nx + i] += Math.exp((d.r - Math.sqrt(far)) / soft)
      }
    }
  }
  for (let k = 0; k < field.length; k++) field[k] = Math.log(field[k]) * soft
  return sizes.map((grow) => {
    const rings = outlines(field, nx, ny, -grow).map((r) =>
      r.map((p): Point => [x0 + p[0] * cell, y0 + p[1] * cell]),
    )
    // A ring in the other direction is an island. The picture is calmer without them.
    const sizes = rings.map((r) => signedArea(r))
    const sign = Math.sign(sizes.reduce((a, v) => (Math.abs(v) > Math.abs(a) ? v : a), 0))
    return rings.filter((_, i) => Math.sign(sizes[i]) === sign).map((r) => even(r, 11))
  })
}

/** The same closed line with points at equal distances, so that a curve through them is smooth. */
function even(ring: readonly Point[], step: number): Point[] {
  const { all, at } = follow(ring)
  const total = Math.max(8, Math.round(all / step))
  return range(total).map((i) => {
    const { x, y } = at((i * all) / total)
    return [x, y]
  })
}

/** Find the point and the direction to the middle for a distance along a closed line. */
export function follow(ring: readonly Point[]) {
  const length: number[] = [0]
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]
    length.push(length[i] + Math.hypot(q[0] - p[0], q[1] - p[1]))
  })
  const all = length[ring.length]
  let k = 0
  const at = (s: number) => {
    // Most calls go forward, so the search starts where the last one stopped.
    if (length[k] > s) k = 0
    while (k < ring.length - 1 && length[k + 1] < s) k++
    const p = ring[k],
      q = ring[(k + 1) % ring.length]
    const d = Math.hypot(q[0] - p[0], q[1] - p[1])
    const t = (s - length[k]) / d
    return {
      x: p[0] + (q[0] - p[0]) * t,
      y: p[1] + (q[1] - p[1]) * t,
      nx: -(q[1] - p[1]) / d,
      ny: (q[0] - p[0]) / d,
    }
  }
  return { all, at }
}

export const screw = (x: number, y: number, r: number, turn: number, colour: Metal) => {
  const dx = (r - 1) * Math.cos(turn),
    dy = (r - 1) * Math.sin(turn)
  return [
    circle(x, y, r + 2, { fill: colour.line }),
    circle(x, y, r, { fill: blue }),
    line(x - dx, y - dy, x + dx, y + dy, { stroke: '#142C4E', 'stroke-width': r * 0.34 }),
  ]
}

/** The radius of the round plate with the number, on the balance wheel. A large loop needs more words. */
export const plateOf = (d: Disc, words: number) => d.r * 0.92 * (words > 1 ? 0.52 : 0.44)

/**
 * The wheel and the spring that give a watch its beat. The number of capabilities that wait stands in
 * the middle, and the wheel stands still until that number is 0.
 */
export function balance(c: Context, d: Disc, colour: Metal, waiting: number, note?: string): Mark[] {
  const { x, y } = d
  const r = d.r * 0.92
  const hub = plateOf(d, note ? 2 : 1)
  const spring = range(240).map((i): Point => {
    const t = i / 239
    const a = t * (note ? 3.5 : 4.5) * 2 * Math.PI
    const s = hub + r * (0.03 + (0.72 - hub / r) * t)
    return [x + s * Math.cos(a), y + s * Math.sin(a)]
  })
  const beat = alive('sway', { time: 1.4, by: 42, origin: '50% 50%' })
  const word = hub > 23
  const size = Math.min(
    hub * (note ? 0.8 : word ? 0.95 : 1.15),
    (1.6 * hub) / c.text.width(decimal(waiting), 1, 700),
  )
  const base = y + size * (note ? 0.08 : word ? 0.2 : 0.36)
  const second = Math.max(9.5, hub * (note ? 0.3 : 0.4))
  // The last line stands low on the round plate, so it has less width than the others.
  const last = note ? Math.min(hub * 0.24, (hub * 1.5) / c.text.width(note, 1, 600)) : 0
  const middle = { 'text-anchor': 'middle', fill: '#102B35' }
  return [
    g(
      waiting ? {} : beat,
      circle(x, y, r * 1.06, { fill: 'none' }),
      range(3).map((i) => {
        const a = (i * 2 * Math.PI) / 3 - Math.PI / 2
        return line(x, y, x + r * 0.86 * Math.cos(a), y + r * 0.86 * Math.sin(a), {
          stroke: steel.face,
          'stroke-width': r * 0.075,
        })
      }),
      circle(x, y, r * 0.88, { fill: 'none', stroke: steel.face, 'stroke-width': r * 0.14 }),
      circle(x, y, r * 0.88, { fill: 'none', stroke: steel.dark, 'stroke-width': 1.1 }),
      range(12).map((i) => {
        const a = ((i + 0.5) * Math.PI) / 6
        return circle(x + r * 0.98 * Math.cos(a), y + r * 0.98 * Math.sin(a), r * 0.05, {
          fill: gold.light,
        })
      }),
      path(outline(spring, false), {
        fill: 'none',
        stroke: '#86AEE2',
        'stroke-width': Math.max(1, r * 0.02),
      }),
    ),
    circle(x, y, hub + Math.max(1.5, r * 0.03), { fill: waiting ? gold.face : steel.dark }),
    circle(x, y, hub, { fill: colour.light }),
    c.label(x, base, decimal(waiting), size, { 'font-weight': 700, ...middle }),
    word &&
      c.label(x, base + hub * (note ? 0.3 : 0.44), waiting === 1 ? 'waits' : 'wait', second, {
        'font-weight': 600,
        ...middle,
      }),
    last >= 9 && c.label(x, base + hub * 0.3 + last * 1.25, note!, last, { 'font-weight': 600, ...middle }),
  ].filter((m) => m !== false)
}

export const shape = (f: Frame, by = 0) =>
  outline(superellipse(f.cx, f.cy, f.rx - by, f.ry - by, f.power, 240))

/** The case with its crown. */
export function shell(colour: Metal, f: Frame, wide: boolean, bezel: number): Mark[] {
  const ribs = range(10).map((i) => i * 7 - 31.5)
  const side = wide ? f.cx + f.rx : f.cy - f.ry
  const knob = wide
    ? [
        rect(side - 6, f.cy - 15, 12, 30, { fill: colour.light }),
        rect(side + 4, f.cy - 38, 22, 76, { rx: 5, fill: colour.case }),
        ribs.map((y) =>
          line(side + 7, f.cy + y, side + 23, f.cy + y, { stroke: colour.light, 'stroke-width': 2.4 }),
        ),
      ]
    : [
        rect(f.cx - 15, side - 6, 30, 12, { fill: colour.light }),
        rect(f.cx - 38, side - 26, 76, 22, { rx: 5, fill: colour.case }),
        ribs.map((x) =>
          line(f.cx + x, side - 23, f.cx + x, side - 7, { stroke: colour.light, 'stroke-width': 2.4 }),
        ),
      ]
  return [
    g({}, knob),
    path(shape(f), { fill: colour.case }),
    path(shape(f, bezel * 0.42), { fill: colour.light }),
    path(shape(f, bezel * 0.66), { fill: colour.case }),
  ]
}

/** The pattern of small circles that a watchmaker presses into a plate. */
export const grain = (id: string, colour: string) =>
  h(
    'pattern',
    { id, width: 16, height: 16, patternUnits: 'userSpaceOnUse' },
    [
      [0, 0],
      [16, 0],
      [0, 16],
      [16, 16],
      [8, 8],
    ].flatMap(([x, y]) =>
      [7.4, 3.6].map((r) => circle(x, y, r, { fill: 'none', stroke: colour, 'stroke-width': 1.2 })),
    ),
  )
