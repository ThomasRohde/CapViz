import { mix } from '../scene/color.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import { overlap, polar, range } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { alive } from './alive.js'
import type { Seat } from './table-cards.js'
import type { Context } from './view.js'

/** The tones of the room for each theme. */
export function tones(c: Context) {
  return c.theme.dark
    ? {
        floor: '#1C262B',
        joint: '#222E34',
        wall: '#5F7680',
        glass: '#8FB9C6',
        wood: '#6B4A30',
        wood2: '#72502F',
        edge: '#4A3220',
        mat: '#2B1D13',
        matInk: '#F6E9D3',
        card: '#F1E8D8',
        cardInk: '#1A1410',
        chair: '#3A484F',
        plain: '#8496A0',
        outside: '#C8743F',
        leaf: '#3E6B4C',
        leaf2: '#4F8560',
        pot: '#2A3339',
      }
    : {
        floor: c.theme.name === 'print' ? '#F7F7F5' : '#F8F5EE',
        joint: c.theme.name === 'print' ? '#EEEEEB' : '#EFEAE0',
        wall: '#44545C',
        glass: '#8DB4C0',
        wood: '#DDB888',
        wood2: '#D8B07D',
        edge: '#B98A54',
        mat: '#4A3220',
        matInk: '#FFF6E6',
        card: '#FFFFFF',
        cardInk: '#102B35',
        chair: '#A9B5B9',
        plain: '#6F8088',
        outside: '#B4500B',
        leaf: '#7FAE86',
        leaf2: '#9CC5A0',
        pot: '#C9C1B4',
      }
}
export type Tones = ReturnType<typeof tones>

/** A person on a chair, seen from above. The person looks along `angle`. */
export function person(
  x: number,
  y: number,
  angle: number,
  s: number,
  color: string,
  t: Tones,
  way: 'sits' | 'stands' | 'empty' = 'sits',
) {
  const deg = (angle * 180) / Math.PI
  return g(
    { transform: 'translate(' + n(x) + ' ' + n(y) + ') rotate(' + n(deg) + ')' },
    way !== 'stands' && [
      rect(-27 * s, -24 * s, 40 * s, 48 * s, { rx: 11 * s, fill: t.chair }),
      rect(-33 * s, -23 * s, 9 * s, 46 * s, { rx: 4.5 * s, fill: mix(t.chair, t.wall, 0.55) }),
    ],
    way !== 'empty' && [
      // Arms on the table, shoulders and head.
      path(
        'M' +
          n(-3 * s) +
          ' ' +
          n(-17 * s) +
          'L' +
          n(19 * s) +
          ' ' +
          n(-11 * s) +
          'M' +
          n(-3 * s) +
          ' ' +
          n(17 * s) +
          'L' +
          n(19 * s) +
          ' ' +
          n(11 * s),
        {
          fill: 'none',
          stroke: mix(color, '#000000', 0.18),
          'stroke-width': 8.5 * s,
          'stroke-linecap': 'round',
        },
      ),
      rect(-15 * s, -22 * s, 21 * s, 44 * s, { rx: 10.5 * s, fill: color }),
      circle(-3 * s, 0, 10.5 * s, { fill: mix(color, '#000000', 0.42) }),
    ],
  )
}

/** A plant in the corner, seen from above. */
export function plant(x: number, y: number, r: number, t: Tones) {
  const leaf = (i: number, k: number, far: number, fill: string) => {
    const a = (i / k) * 2 * Math.PI + far
    const [ex, ey] = polar(x, y, r * far, a),
      [p, q] = polar(x, y, r * far * 0.55, a - 0.42),
      [u, v] = polar(x, y, r * far * 0.55, a + 0.42)
    return path(
      'M' +
        [x, y].map(n).join(' ') +
        'Q' +
        [p, q, ex, ey].map(n).join(' ') +
        'Q' +
        [u, v, x, y].map(n).join(' ') +
        'Z',
      { fill },
    )
  }
  return g(
    alive('sway', { time: 9, by: 1.5 }),
    circle(x, y, r * 0.42, { fill: t.pot }),
    range(9).map((i) => leaf(i, 9, 1, t.leaf)),
    range(7).map((i) => leaf(i, 7, 0.66, t.leaf2)),
  )
}

/** A cup of coffee at the right hand of a person, if there is room for it. */
export function cup(
  seat: Seat,
  blocks: readonly Box[],
  o: { cx: number; cy: number; r: number; s: number; t: Tones },
) {
  const { s, t } = o
  const spots = [-1, 1].map((way) => polar(o.cx, o.cy, o.r - 6 * s, seat.mid + (way * 34 * s) / o.r))
  const free = spots.find(([x, y]) =>
    blocks.every((b) => !overlap(b, { x: x - 15 * s, y: y - 15 * s, width: 30 * s, height: 30 * s })),
  )
  if (!free || (seat.to - seat.from) * o.r < 70 * s) return undefined
  const [x, y] = free
  return [
    circle(x, y, 11 * s, { fill: mix(t.card, t.edge, 0.18) }),
    circle(x, y, 7.6 * s, { fill: t.card }),
    circle(x, y, 5.6 * s, { fill: '#6B4326' }),
  ]
}

/** The floor, the walls with their glass, and the open door. */
export function room(b: Box, t: Tones, s: number, tall: boolean) {
  const step = 58 * s
  const joints: string[] = []
  for (let x = b.x + step; x < b.x + b.width; x += step)
    joints.push('M' + n(x) + ' ' + n(b.y) + 'v' + n(b.height))
  for (let y = b.y + step; y < b.y + b.height; y += step)
    joints.push('M' + n(b.x) + ' ' + n(y) + 'h' + n(b.width))
  const wall = 7 * s
  const right = b.x + b.width,
    low = b.y + b.height
  const door = 74 * s,
    dx = b.x + 34 * s
  // The people outside look in through the glass: at the sides, or below in a tall space.
  const glass = (x0: number, y0: number, x1: number, y1: number) => [
    line(x0, y0, x1, y1, { stroke: t.glass, 'stroke-width': 6 * s, 'stroke-opacity': 0.45 }),
    line(x0, y0, x1, y1, { stroke: t.glass, 'stroke-width': 1.4 }),
    range(6).map((i) =>
      rect(x0 + ((x1 - x0) * i) / 5 - 4.5 * s, y0 + ((y1 - y0) * i) / 5 - 4.5 * s, 9 * s, 9 * s, {
        fill: t.wall,
      }),
    ),
  ]
  const edge = tall ? b.y : low,
    way = tall ? 1 : -1
  return [
    rect(b.x, b.y, b.width, b.height, { fill: t.floor }),
    path(joints.join(''), { stroke: t.joint, 'stroke-width': 1.2, fill: 'none' }),
    glass(b.x, b.y, b.x, low),
    glass(right, b.y, right, low),
    tall
      ? glass(b.x, low, right, low)
      : rect(b.x - 4 * s, b.y - wall / 2, b.width + 8 * s, wall, { fill: t.wall }),
    // The wall with the open door.
    rect(b.x - 4 * s, edge - wall / 2, dx - b.x + 4 * s, wall, { fill: t.wall }),
    rect(dx + door, edge - wall / 2, right + 4 * s - dx - door, wall, { fill: t.wall }),
    path(
      'M' +
        [dx, edge + way * door].map(n).join(' ') +
        'A' +
        [door, door, 0, 0, tall ? 0 : 1, dx + door, edge].map(n).join(' '),
      { fill: 'none', stroke: t.wall, 'stroke-width': 1.3, 'stroke-opacity': 0.6 },
    ),
    line(dx, edge, dx, edge + way * door, { stroke: t.wall, 'stroke-width': 4 * s }),
  ]
}
