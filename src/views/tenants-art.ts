import { mix } from '../scene/color.js'
import { n, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, range } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import type { Context } from './view.js'

/** The colours that are not from the data. */
export interface Tones {
  /** A window with one tenant, and the lights of a window that two, some or many tenants share. */
  pane: string
  lit: [few: string, some: string, many: string]
  paneInk: string
  litInk: string
  /** The closed shutter of a tenant who must leave. */
  shutter: string
  slat: string
  /** The window of the system that the reader chose. */
  chosen: string
  chosenInk: string
  /** An open window at the base: a part with no known system. */
  cellar: string
}
export function tones(c: Context): Tones {
  const night = c.theme.dark
  const shutter = c.plate(night ? '#C4572A' : mix(c.theme.alert, '#7A2A05', 0.25))
  return {
    pane: night ? '#152A35' : '#FFFFFF',
    lit: night ? ['#A98D46', '#E3BB5C', '#FFE48A'] : ['#FFF3CB', '#FFDF87', '#FFC02E'],
    paneInk: night ? '#DCE8EC' : '#102B35',
    litInk: night ? '#1E1605' : '#102B35',
    shutter,
    slat: mix(shutter, night ? '#000000' : '#FFFFFF', 0.24),
    chosen: night ? '#FFFFFF' : '#102B35',
    chosenInk: night ? '#0C1C24' : '#FFFFFF',
    cellar: night ? '#04090C' : '#13242B',
  }
}

/** The yellow of a window: the deeper, the more systems do the same part. `most` is the largest number. */
export function glow(t: Tones, same: number, most: number) {
  const at = most > 2 ? (same - 2) / (most - 2) : 0.5
  return at < 0.5 ? mix(t.lit[0], t.lit[1], at * 2) : mix(t.lit[1], t.lit[2], at * 2 - 1)
}

/**
 * The outline of a house. Each street has its own roof, from the forms of old town houses. All of them have
 * their full width at the lower edge and room for a number in the middle.
 */
export function outline(kind: number, x: number, ground: number, w: number, eaves: number, r: number) {
  const X = (t: number) => n(x + w * t)
  const Y = (t: number) => n(eaves - r * t)
  const up = 'M' + X(0) + ' ' + n(ground) + 'V' + Y(0)
  const down = 'V' + n(ground) + 'Z'
  const roofs = [
    // Steps.
    'V' +
      Y(0.34) +
      'H' +
      X(0.14) +
      'V' +
      Y(0.68) +
      'H' +
      X(0.28) +
      'V' +
      Y(1) +
      'H' +
      X(0.72) +
      'V' +
      Y(0.68) +
      'H' +
      X(0.86) +
      'V' +
      Y(0.34) +
      'H' +
      X(1),
    // A bell.
    'C' +
      [X(0.2), Y(0.02), X(0.16), Y(0.92), X(0.34), Y(0.96)].join(' ') +
      'Q' +
      [X(0.5), Y(1.08), X(0.66), Y(0.96)].join(' ') +
      'C' +
      [X(0.84), Y(0.92), X(0.8), Y(0.02), X(1), Y(0)].join(' '),
    // A mansard.
    'L' + X(0.13) + ' ' + Y(1) + 'H' + X(0.87) + 'L' + X(1) + ' ' + Y(0),
    // A neck.
    'V' +
      Y(0.24) +
      'Q' +
      [X(0.2), Y(0.26), X(0.22), Y(0.78)].join(' ') +
      'L' +
      X(0.5) +
      ' ' +
      Y(1.06) +
      'L' +
      X(0.78) +
      ' ' +
      Y(0.78) +
      'Q' +
      [X(0.8), Y(0.26), X(1), Y(0.24)].join(' '),
    // A flat roof with an edge.
    'V' + Y(0.8) + 'H' + X(-0.012) + 'V' + Y(1) + 'H' + X(1.012) + 'V' + Y(0.8) + 'H' + X(1),
    // A round top.
    'V' +
      Y(0.2) +
      'H' +
      X(0.1) +
      'C' +
      [X(0.12), Y(0.85), X(0.32), Y(1.02), X(0.5), Y(1.02)].join(' ') +
      'C' +
      [X(0.68), Y(1.02), X(0.88), Y(0.85), X(0.9), Y(0.2)].join(' ') +
      'H' +
      X(1),
  ]
  const roof = roofs[kind % roofs.length]
  return { house: up + roof + down, trim: 'M' + X(0) + ' ' + Y(0) + roof }
}

/**
 * A roller shutter in front of a window. The lines make it different without its colour. They stop at the
 * name, so that it stays easy to read.
 */
export function shutter(
  t: Tones,
  box: Box,
  name: { width: number; height: number; middle: number },
  at: number,
): Child[] {
  const { x, y, width, height } = box
  const slats = Math.max(3, Math.round(height / 3.4))
  // The part to the left of the name and the part to the right. The name can stand in front of another house.
  const left = clamp(name.middle - name.width / 2 - 2.5 - x, 0, width)
  const right = clamp(x + width - name.middle - name.width / 2 - 2.5, 0, width)
  const lines = range(slats - 1).map((i) => {
    const line = y + ((i + 1) * height) / slats
    const free = Math.abs(line - at) > name.height * 0.6
    const from = 'M' + n(x) + ' ' + n(line)
    if (free) return from + 'h' + n(width)
    return (
      (left ? from + 'h' + n(left) : '') +
      (right ? 'M' + n(x + width) + ' ' + n(line) + 'h' + n(-right) : '')
    )
  })
  return [
    rect(x, y, width, height, { fill: t.shutter }),
    path(lines.join(''), { stroke: t.slat, 'stroke-width': 1, fill: 'none' }),
  ]
}

/** The bars of large windows. They stand above the name of each tenant. */
export function bars(x: number, y: number, w: number, floors: number, floor: number, color: string) {
  const parts = Math.max(3, Math.round(w / 34))
  const d = range(floors).map((i) => {
    const top = y + i * floor
    const low = top + floor * 0.36
    const posts = range(parts - 1).map(
      (k) => 'M' + n(x + ((k + 1) * w) / parts) + ' ' + n(top) + 'V' + n(low),
    )
    return posts.join('') + 'M' + n(x) + ' ' + n(low) + 'h' + n(w)
  })
  return path(d.join(''), { fill: 'none', stroke: color, 'stroke-width': 1.6 })
}

/** One small open window at the base for each of `count` parts that have no known system. */
export function cellar(
  count: number,
  x: number,
  width: number,
  ground: number,
  base: number,
  fill: string,
) {
  const pitch = Math.min(base * 1.25, width / count)
  const size = Math.min(base * 0.72, pitch * 0.66)
  const from = x + (width - (count - 1) * pitch - size) / 2
  const d = range(count).map(
    (i) =>
      'M' +
      n(from + i * pitch) +
      ' ' +
      n(ground - base * 0.16) +
      'v' +
      n(-base * 0.62) +
      'h' +
      n(size) +
      'v' +
      n(base * 0.62) +
      'z',
  )
  return path(d.join(''), { fill })
}
