import { mix } from '../scene/color.js'
import { n, path } from '../scene/node.js'
import type { Attrs } from '../scene/node.js'
import { groundOf } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'

/** The colours of the yard. */
export interface Look {
  ground: string
  /** The area with the tracks of one domain. */
  bed: string
  sleeper: string
  rail: string
  engine: string
  glass: string
  /** Wheels, the frame below a wagon and its couplings. */
  iron: string
  /** A wagon has the colour of a domain with this much of the paper in it. */
  paper: string
  pale: number
  /** A wagon from another part of the model. */
  outside: string
}
const looks: Record<string, Look> = {
  light: {
    ground: '#E6E3DC',
    bed: '#F6F5F1',
    sleeper: '#DDD8CD',
    rail: '#98A2A6',
    engine: '#1E2E37',
    glass: '#BFDCE6',
    iron: '#3B484F',
    paper: '#FFFFFF',
    pale: 0.66,
    outside: '#D9DEE0',
  },
  print: {
    ground: '#FFFFFF',
    bed: '#F4F4F2',
    sleeper: '#DEDBD4',
    rail: '#98A2A6',
    engine: '#16232A',
    glass: '#CFE3EA',
    iron: '#3B484F',
    paper: '#FFFFFF',
    pale: 0.66,
    outside: '#DDE1E2',
  },
  dark: {
    ground: '#0D171D',
    bed: '#17252D',
    sleeper: '#22343D',
    rail: '#4B6572',
    engine: '#E6ECEE',
    glass: '#3F6E82',
    iron: '#8CA0A9',
    paper: '#17252D',
    pale: 0.56,
    outside: '#3A4C55',
  },
}
/** The colours for a theme. A ground that the host sets comes first. */
export const lookOf = (t: Theme): Look => {
  const look = t.dark ? looks.dark : t.name === 'print' ? looks.print : looks.light
  return { ...look, ground: groundOf(t, look.ground, look.ground) }
}
export const paleOf = (look: Look, color: string) => mix(color, look.paper, look.pale)

/** Join commands and numbers to a path. */
const join = (...parts: (string | number)[]) =>
  parts.map((p) => (typeof p === 'number' ? n(p) : p)).join(' ')
/** Lines without an area. */
export const stroke = (d: string, color: string, width: number, attrs: Attrs = {}) =>
  path(d, { fill: 'none', stroke: color, 'stroke-width': width, ...attrs })

/** The body of a locomotive from the side, with its slope in front. */
export function engine(x: number, y: number, w: number, h: number) {
  const X = (v: number) => x + v
  const r = h * 0.12
  return join(
    ...['M', X(h * 0.62), y, 'L', X(w - r), y, 'Q', X(w), y, X(w), y + r, 'L', X(w), y + h],
    ...['L', X(h * 0.12), y + h, 'Q', X(0), y + h, X(0), y + h * 0.86, 'L', X(h * 0.05), y + h * 0.64],
    ...['L', X(h * 0.45), y + h * 0.1, 'Q', X(h * 0.52), y, X(h * 0.62), y, 'Z'],
  )
}
/** The window behind the slope. */
export function glass(x: number, y: number, h: number) {
  const X = (v: number) => x + v
  const a = y + h * 0.19,
    b = y + h * 0.54
  return join('M', X(h * 0.55), a, 'L', X(h * 0.9), a, 'L', X(h * 0.9), b, 'L', X(h * 0.29), b, 'Z')
}

/** Two pairs of wheels on the rail at `y`. With a round line end, each point of the path is one wheel. */
export const wheels = (x: number, y: number, w: number, r: number) =>
  (w > 14 * r ? [1.8, 4.4, w / r - 4.4, w / r - 1.8] : [2, w / r - 2])
    .map((k) => join('M', x + k * r, y - r, 'h0'))
    .join('')

/** Two arrows in opposite directions, in a square with the side `s`. */
export function arrow(x: number, y: number, s: number) {
  const a = s * 0.38,
    b = s * 0.2
  const one = (y1: number, k: number) =>
    join('M', x - a * k, y1, 'H', x + a * k, 'M', x + (a - b) * k, y1 - b * k, 'L', x + a * k, y1)
  return one(y - s * 0.15, 1) + one(y + s * 0.15, -1)
}

/** A buffer stop at the end of a rail: a post with its foot, and the beam that a wagon touches. */
export const stop = (x: number, y: number, h: number) =>
  join('M', x, y, 'V', y - h, 'M', x, y - h * 0.72, 'H', x - h * 0.34) +
  join('M', x, y - h * 0.62, 'L', x + h * 0.42, y)

/** The rail from the end of a sign to the beginning of a track. */
export const curve = (x0: number, y0: number, x1: number, y1: number) =>
  join('M', x0, y0, 'C', x0 + (x1 - x0) * 0.62, y0, x0 + (x1 - x0) * 0.38, y1, x1, y1)

/** The line from a locomotive down to its wagons on a second track. */
export const link = (x: number, y0: number, y1: number, x1: number, r: number) =>
  join('M', x, y0, 'V', y1 - r, 'Q', x, y1, x + r, y1, 'H', x1)
