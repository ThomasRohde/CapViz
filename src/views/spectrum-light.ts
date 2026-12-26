import type { Node } from '../model/types.js'
import { circle, g, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, draw, polar, random, range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { mix } from '../scene/color.js'
import { alive } from './alive.js'
import type { Context } from './view.js'

/** The parts of the layout that the light needs. `u` goes along the capabilities, `v` away from the lamp. */
export interface Room {
  tall: boolean
  u0: number
  u1: number
  pitch: number
  at: (l: Node) => number
  ref: readonly [number, number]
  point: (u: number, v: number) => Point
  box: (u: number, v: number, du: number, dv: number) => Box
}

const brass = { deep: '#6F5C3B', mid: '#B0935C', pale: '#E3CC98' }
const steel = { deep: '#0F2747', mid: '#17355C', pale: '#8FAED0' }
const warm = '#FFF6DF'

/** The colour of a domain as light: stronger than on paper. */
export const glow = (c: Context, node: Node, more = 0) => {
  const own = c.color(node)
  const hue = c.theme.dark || c.given(own) ? own : mix(own, '#FFFFFF', 0.22)
  return mix(hue, '#FFFFFF', more)
}

const scaleOf = (p: Room) => Math.min(p.ref[0] / 280, 1.25)
/** Half the width of the glass that the light goes through. */
const slot = 9

/** The distance from the lamp side to the last beam, at a position along the capabilities. */
export function borderOf(p: Room, u: number) {
  const s = scaleOf(p)
  const from = (p.u0 + p.u1) / 2 + slot * s
  return 122 * s + clamp((u - from) / (p.u1 - from), 0, 1) * (p.ref[0] - 122 * s)
}

/**
 * A spectroscope, seen from above. The light of a lamp goes through a narrow slit and a tube to the
 * middle of a round table. There, a glass plate with fine lines opens it into the colours of the
 * domains. The colours end on the strip with all capabilities.
 */
export function spectroscope(c: Context, p: Room, bright: (l: Node) => boolean): Child[] {
  const [end] = p.ref
  const middle = (p.u0 + p.u1) / 2
  // All sizes follow the room between the edge and the strip. In a tall space the table is small.
  const s = scaleOf(p)
  const plate = 122 * s
  const lamp = 21 * s,
    tube = 50 * s
  const radius = 80 * s
  const block = (u: number, v: number, du: number, dv: number, attrs: Mark['attrs']) => {
    const b = p.box(u, v, du, dv)
    return rect(b.x, b.y, b.width, b.height, attrs)
  }
  /** A part of the instrument that has the same form on both sides of the light. */
  const part = (v: number, half: number, long: number, fill: string, round = 0) =>
    block(middle - half, v, 2 * half, long, { fill, rx: round })
  const disc = (v: number, r: number, attrs: Mark['attrs']) => {
    const [x, y] = p.point(middle, v)
    return circle(x, y, r, attrs)
  }

  const window = slot * s
  const out = (t: number): Point => p.point(middle + window * (2 * t - 1), plate)
  const share = (u: number) => (u - p.u0) / (p.u1 - p.u0)
  const beams = c.atlas.domains.map((d, i) => {
    const from = p.at(d.leaves[0]),
      to = p.at(d.leaves[d.leaves.length - 1]) + p.pitch
    const id = 'beam' + i + '-' + c.uid
    const [x1, y1] = out(share((from + to) / 2)),
      [x2, y2] = p.point((from + to) / 2, end)
    c.defs.push({
      tag: 'linearGradient',
      attrs: { id, gradientUnits: 'userSpaceOnUse', x1, y1, x2, y2 },
      children: [
        [0, 0.35, 1],
        [0.3, 0, 0.85],
        [1, 0, 0.34],
      ].map(([offset, white, opacity]) => ({
        tag: 'stop',
        attrs: { offset, 'stop-color': glow(c, d, white), 'stop-opacity': opacity },
        children: [],
      })),
    })
    return path(draw([out(share(from)), out(share(to)), p.point(to, end), p.point(from, end)]), {
      fill: 'url(#' + id + ')',
    })
  })
  // The lines that the strips in the frame share start here, in the light.
  const wide = clamp(p.pitch * 0.42, 1.4, 16)
  const rays = c.atlas.leaves.filter(bright).map((l) => {
    const u = p.at(l) + p.pitch / 2
    return path(draw([out(share(u)), p.point(u - wide / 2, end), p.point(u + wide / 2, end)]), {
      fill: glow(c, l, 0.72),
      'fill-opacity': 0.5,
    })
  })

  const [cx, cy] = p.point(middle, plate)
  const scale = range(120)
    .map((i) => {
      const a = (i * Math.PI) / 60
      const long = i % 10 ? (i % 5 ? 4 : 6) : 9
      return draw([polar(cx, cy, radius - 3 * s, a), polar(cx, cy, radius - (3 + long) * s, a)], false)
    })
    .join('')
  const next = random('dust')
  return [
    // The round table with its scale.
    disc(plate, radius + 5 * s, { fill: brass.deep }),
    disc(plate, radius + 5 * s, { fill: 'none', stroke: brass.mid, 'stroke-width': 1.6 * s }),
    disc(plate, radius, { fill: steel.mid }),
    path(scale, { fill: 'none', stroke: steel.pale, 'stroke-width': Math.max(0.7, s), opacity: 0.8 }),
    disc(plate, radius - 15 * s, { fill: steel.deep }),
    disc(plate, 24 * s, { fill: steel.mid }),
    ...beams,
    ...rays,
    // The white light between the tube and the glass.
    part(tube + 40 * s, 4.5 * s, plate - tube - 40 * s, '#FFFFFF'),
    // The glass plate with its fine lines, and the two clips that hold it.
    part(plate - 3.5 * s, 27 * s, 7 * s, '#CFE3F2', 1.5 * s),
    range(17).map((i) =>
      block(middle + (i - 8) * 3 * s - 0.35 * s, plate - 3.5 * s, 0.7 * s, 7 * s, { fill: '#5C7FA3' }),
    ),
    [-1, 1].map((side) =>
      block(middle + side * 27 * s - 4 * s, plate - 6 * s, 8 * s, 12 * s, { fill: brass.mid, rx: 2 * s }),
    ),
    // The tube, with a ring at each end.
    part(tube, 11 * s, 44 * s, brass.mid),
    block(middle - 11 * s, tube, 6 * s, 44 * s, { fill: brass.pale, 'fill-opacity': 0.75 }),
    block(middle + 6 * s, tube, 5 * s, 44 * s, { fill: brass.deep, 'fill-opacity': 0.75 }),
    part(tube + 38 * s, 14 * s, 8 * s, brass.pale, 1.5 * s),
    // The slit: two plates that let one line of light through.
    part(tube - 4 * s, 24 * s, 7 * s, brass.pale, 1.5 * s),
    part(tube - 4 * s, 1.6 * s, 7 * s, '#FFFFFF'),
    // The lamp, half in its housing. A part of its light goes to the slit.
    disc(lamp, 32 * s, { fill: warm, 'fill-opacity': 0.1, ...alive('twinkle', { time: 7 }) }),
    disc(lamp, 22 * s, { fill: warm, 'fill-opacity': 0.16 }),
    path(
      draw([
        p.point(middle - 9 * s, lamp + 6 * s),
        p.point(middle + 9 * s, lamp + 6 * s),
        p.point(middle + 1.6 * s, tube - 4 * s),
        p.point(middle - 1.6 * s, tube - 4 * s),
      ]),
      { fill: warm, 'fill-opacity': 0.75 },
    ),
    disc(lamp, 12 * s, { fill: warm }),
    part(lamp - 20 * s, 18 * s, 18 * s, brass.mid, 3 * s),
    block(middle - 18 * s, lamp - 20 * s, 9 * s, 18 * s, {
      fill: brass.pale,
      'fill-opacity': 0.6,
      rx: 3 * s,
    }),
    part(lamp - 5 * s, 21 * s, 5 * s, brass.pale, 1.5 * s),
    // Dust in the light.
    range(p.tall ? 0 : 18).map(() => {
      const t = 0.25 + 0.5 * next()
      const u = p.u0 + (p.u1 - p.u0) * (0.12 + 0.76 * next())
      const [x, y] = p.point(middle + (u - middle) * t, plate + (end - plate) * t)
      return circle(x, y, 0.6 + 0.8 * next(), {
        fill: '#FFFFFF',
        'fill-opacity': 0.5,
        ...alive('twinkle', { time: 5 + 5 * next(), delay: 9 * next() }),
      })
    }),
  ].flat() as Child[]
}
