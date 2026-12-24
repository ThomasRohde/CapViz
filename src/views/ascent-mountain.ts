import { circle, g, n, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, draw, random, range, rounded } from '../scene/geometry.js'
import type { Point, Polygon } from '../scene/geometry.js'
import { alive } from './alive.js'
import type { Climb, Field, Ledge } from './ascent-climb.js'
import type { Context } from './view.js'

export interface Snow {
  far: string
  mid: string
  sun: string
  cloud: string
  /** The rock on the light side and on the dark side, and a darker tone for each. */
  lit: string
  litDeep: string
  dim: string
  dimDeep: string
  dimLight: string
  snow: string
  snowDim: string
  shelf: string
  under: string
  floor: string
  route: string
  casing: string
  rope: string
}
export function snowOf(c: Context): Snow {
  if (c.theme.dark)
    return {
      far: '#152733',
      mid: '#1A303E',
      sun: '#223B4A',
      cloud: '#24404F',
      lit: '#2F4A5A',
      litDeep: '#273F4D',
      dim: '#213845',
      dimDeep: '#1A2E3A',
      dimLight: '#29424F',
      snow: '#4C6A7A',
      snowDim: '#35515F',
      shelf: '#3E5C6C',
      under: '#142530',
      floor: '#20343F',
      route: '#FF6A55',
      casing: '#142530',
      rope: '#A9C3CF',
    }
  const print = c.theme.name === 'print'
  return {
    far: print ? '#EDF1F4' : '#D6E3EA',
    mid: print ? '#E2E9ED' : '#C6D7E0',
    sun: print ? '#FBF1DC' : '#F8E9C8',
    cloud: '#FFFFFF',
    lit: '#B3C7D2',
    litDeep: '#9BB3C0',
    dim: '#8AA5B4',
    dimDeep: '#7390A1',
    dimLight: '#9CB4C1',
    snow: '#F3F8FA',
    snowDim: '#CFDEE7',
    shelf: '#FFFFFF',
    under: '#647F8F',
    floor: print ? '#F4F7F8' : '#F6F9FA',
    route: '#D2322D',
    casing: '#FFFFFF',
    rope: '#33505F',
  }
}

/** A line of mountains that are far away. Each one has a high point, a shoulder and a pass. */
function distant(c: Context, seed: string, y: number, high: number, count: number, fill: string): Mark {
  const next = random(seed)
  const pad = 90
  const w = (c.width + 2 * pad) / count
  const p: Point[] = [[-pad, y - high * 0.3]]
  for (const i of range(count)) {
    const x = -pad + i * w
    const top = high * (0.5 + 0.5 * next())
    const at = 0.4 + 0.2 * next()
    p.push(
      [x + w * at * 0.55, y - top * (0.55 + 0.1 * next())],
      [x + w * at * 0.7, y - top * (0.6 + 0.08 * next())],
      [x + w * at, y - top],
      [x + w * (at + 0.16), y - top * (0.7 + 0.1 * next())],
      [x + w * (at + 0.24), y - top * (0.68 + 0.06 * next())],
      [x + w, y - high * (0.12 + 0.25 * next())],
    )
  }
  return path(draw([...p, [c.width + pad, c.height + 220], [-pad, c.height + 220]]), { fill })
}

/** The outline of the mountain at a height: wide enough for all ledges at this height and above. */
function sides(c: Context, q: Climb, side: number) {
  const { base, top, middle } = q
  // The peak is above the last camp, between its middle and the end of the route.
  const highest = q.rows.length > 1 ? q.ledges.filter((l) => l.row === q.rows.length - 1) : []
  const last = q.tents.get(q.plan.route[q.plan.route.length - 1])
  const x =
    highest.length && last
      ? (highest[0].from + highest[highest.length - 1].to + 2 * last.x) / 4
      : middle(top)
  const peak: Point = [x, Math.max(46, top - q.rise)]
  const half = (y: number) => {
    const u = clamp((base - y) / (base - peak[1]), 0, 1)
    return (c.width - side) * (0.012 + 0.54 * (1 - u) ** 1.18)
  }
  // Above a ledge the side of the mountain comes down to it, and below it goes on.
  const need = (y: number, sign: number) =>
    q.ledges
      .filter((l) => l.row > 0)
      .reduce((far, l) => {
        const end = sign * ((sign < 0 ? l.from : l.to) - peak[0]) + 20
        // The side is steep enough to be at the peak in time.
        const steep = Math.max(1.5, (end + 8) / (l.y - peak[1]))
        return Math.max(far, end + (y < l.y ? (y - l.y) * steep : (y - l.y) * 0.5))
      }, 0)
  const edge = (sign: number) => (y: number) => peak[0] + sign * Math.max(half(y), need(y, sign))
  return { peak, left: edge(-1), right: edge(1) }
}

/** A side of the mountain as a line with small steps, from the top down. */
function jagged(at: (y: number) => number, from: Point, to: number, seed: string, size: number): Point[] {
  const next = random(seed)
  const out: Point[] = [from]
  let y = from[1]
  while (y < to) {
    y = Math.min(to, y + size * (0.6 + 0.9 * next()))
    const p: Point = [at(y) + (next() - 0.5) * size * 0.45, y]
    // A flat part gets some small tops, so that it does not look like a straight cut.
    const [x0, y0] = out[out.length - 1]
    const parts = Math.min(5, Math.floor(Math.abs(p[0] - x0) / (size * 1.7)))
    for (let i = 1; i <= parts; i++) {
      const t = i / (parts + 1)
      out.push([x0 + (p[0] - x0) * t, y0 + (y - y0) * t + (i % 2 ? -1 : 0.6) * size * 0.2 * (0.6 + next())])
    }
    out.push(p)
  }
  return out
}

/** A plane of rock or snow that starts in a point, becomes wide and ends in a point. */
function plane(from: Point, turn: number, long: number, wide: number, next: () => number): Polygon {
  const a: Point[] = [],
    b: Point[] = []
  const [ux, uy] = [Math.cos(turn), Math.sin(turn)]
  const steps = 5
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const w = wide * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.02)) ** 0.8
    const off = (next() - 0.5) * wide * 0.28
    a.push([from[0] + ux * long * t - uy * off, from[1] + uy * long * t + ux * off])
    b.push([
      from[0] + ux * long * t - uy * (off + w * (0.75 + next() * 0.4)),
      from[1] + uy * long * t + ux * (off + w),
    ])
  }
  return [...a, ...b.reverse()]
}

export interface Peak {
  peak: Point
  marks: Mark[]
  left: (y: number) => number
  right: (y: number) => number
}

/** The mountain: a light side, a dark side, snow above, and planes that give it a form. */
export function mountain(c: Context, q: Climb, t: Snow, side: number): Peak {
  const { base } = q
  const { peak, left, right } = sides(c, q, side)
  const foot = base + 30
  const size = clamp((foot - peak[1]) / 13, 16, 46)
  const ridge = (y: number) => {
    const u = clamp((y - peak[1]) / (foot - peak[1]), 0, 1)
    return peak[0] + (q.middle(y) - peak[0]) * Math.min(1, u * 3) + size * 0.5 * Math.sin(y / size / 0.9)
  }
  const l = jagged(left, peak, foot, 'left', size),
    r = jagged(right, peak, foot, 'right', size),
    m = jagged(ridge, peak, foot, 'ridge', size * 0.8)
  const outline: Polygon = [...l, ...[...r].reverse()]
  const dark: Polygon = [...m, ...[...r].reverse()]
  const id = c.uid + '-berg',
    idDark = c.uid + '-dark'
  c.defs.push(
    { tag: 'clipPath', attrs: { id }, children: [path(draw(outline))] },
    { tag: 'clipPath', attrs: { id: idDark }, children: [path(draw(dark))] },
  )
  const next = random('planes')
  const high = foot - peak[1]
  // Planes on the light side go down to the left, and those on the dark side down to the right.
  const litPlanes: Polygon[] = [],
    dimPlanes: Polygon[] = [],
    deepPlanes: Polygon[] = []
  const count = 13
  for (const i of range(count)) {
    const u = (i + 0.4) / count
    const y = peak[1] + high * u * 0.86 + 10
    const long = high * (0.16 + 0.2 * next()) * (0.7 + u * 0.7)
    const spread = 0.28 + 0.38 * u
    const xl = left(y),
      xm = ridge(y),
      xr = right(y)
    const a = i % 3 ? 0.25 + 0.5 * next() : 0.02
    litPlanes.push(
      plane([xm + (xl - xm) * a, y], Math.PI / 2 + spread + 0.25 * next(), long, long * 0.26, next),
    )
    const b = i % 3 === 1 ? 0.02 : 0.2 + 0.55 * next()
    const to = Math.PI / 2 - spread - 0.2 * next()
    ;(i % 2 ? dimPlanes : deepPlanes).push(plane([xm + (xr - xm) * b, y], to, long, -long * 0.3, next))
  }
  // The border of the snow has long teeth, because snow stays in the gullies.
  const line = peak[1] + high * 0.4
  const teeth = (seed: string) => {
    const z = random(seed)
    const p: Point[] = []
    const x0 = left(line + high * 0.2) - 30,
      x1 = right(line + high * 0.2) + 30
    const steps = Math.max(8, Math.round((x1 - x0) / (size * 1.15)))
    for (let i = 0; i <= steps; i++) {
      const x = x0 + ((x1 - x0) * i) / steps
      const mid = 1 - Math.abs((2 * i) / steps - 1)
      p.push([
        x + (z() - 0.5) * size * 0.5,
        line + (i % 2 ? size * (0.9 + 1.9 * z()) : -size * (0.3 + 0.8 * z())) - size * 0.8 * (1 - mid),
      ])
    }
    return draw([[x0, peak[1] - 60], ...p, [x1, peak[1] - 60]])
  }
  const tooth = teeth('snow')
  const all = (list: readonly Polygon[]) => list.map((p) => draw(p)).join('')
  const horizon = base - (base - q.top) * 0.06
  const cloud = (x: number, y: number, s: number) =>
    path(
      'M' +
        n(x - 62 * s) +
        ' ' +
        n(y) +
        'a' +
        n(15 * s) +
        ' ' +
        n(15 * s) +
        ' 0 0 1 ' +
        n(18 * s) +
        ' ' +
        n(-22 * s) +
        'a' +
        n(26 * s) +
        ' ' +
        n(26 * s) +
        ' 0 0 1 ' +
        n(48 * s) +
        ' ' +
        n(-8 * s) +
        'a' +
        n(20 * s) +
        ' ' +
        n(20 * s) +
        ' 0 0 1 ' +
        n(36 * s) +
        ' ' +
        n(12 * s) +
        'a' +
        n(11 * s) +
        ' ' +
        n(11 * s) +
        ' 0 0 1 ' +
        n(14 * s) +
        ' ' +
        n(18 * s) +
        'Z',
      { fill: t.cloud, 'fill-opacity': 0.75 },
    )
  const s = clamp(c.width / 1440, 0.55, 1.2)
  const sun = 58 * s
  return {
    peak,
    left,
    right,
    marks: [
      circle(Math.max(sun * 2.6, c.width * 0.2), peak[1] + sun * 0.7, sun, { fill: t.sun }),
      distant(c, 'far', horizon, high * 0.5, 7, t.far),
      distant(c, 'mid', horizon, high * 0.3, 11, t.mid),
      g(
        { 'clip-path': 'url(#' + id + ')' },
        path(draw(outline), { fill: t.lit }),
        path(all(litPlanes), { fill: t.litDeep }),
        path(tooth, { fill: t.snow }),
        // The planes stay visible through the snow, in its shadow tone.
        path(all(litPlanes.slice(0, 6)), { fill: t.snowDim }),
        g(
          { 'clip-path': 'url(#' + idDark + ')' },
          path(draw(dark), { fill: t.dim }),
          path(all(deepPlanes), { fill: t.dimDeep }),
          path(all(dimPlanes), { fill: t.dimLight }),
          path(tooth, { fill: t.snowDim }),
          path(all(deepPlanes.slice(0, 3)), { fill: t.dimLight }),
        ),
      ),
      g(alive('drift', { time: 38, by: 22 }), cloud(c.width * 0.13, peak[1] + high * 0.3, 0.95 * s)),
      g(
        alive('drift', { time: 52, by: 26, delay: 20 }),
        cloud(c.width * 0.9, peak[1] + high * 0.52, 0.8 * s),
      ),
    ],
  }
}

/** Snow on a ledge, with a rough lower edge. The names stand on it. */
export function shelf({ from, to, y, row }: Ledge, deep: number, t: Snow): Mark[] {
  const next = random(row + ' ' + Math.round(from))
  const steps = Math.max(3, Math.round((to - from) / 26))
  const low = range(steps + 1).map(
    (i): Point => [
      to - ((to - from) * i) / steps + (next() - 0.5) * 8,
      y + deep + (i === 0 || i === steps ? -4 : 0) + (i % 2 ? 4 : -1) * next(),
    ],
  )
  const [a, b] = [9 + next() * 8, 9 + next() * 8]
  const p: Point[] = [
    [from - a, y + 5 + next() * 4],
    [from - a * 0.6, y - 1],
    [to + b * 0.6, y - 1],
    [to + b, y + 5 + next() * 4],
    [to + b * 0.4, y + deep * (0.5 + 0.2 * next())],
    ...low,
    [from - a * 0.5, y + deep * (0.5 + 0.2 * next())],
  ]
  const down = p.map(([px, py], i): Point => [px + 2, py + (i > 3 ? 6 : 1)])
  return [path(draw(down), { fill: t.under, 'fill-opacity': 0.5 }), path(draw(p), { fill: t.shelf })]
}

/** The snow of a large team, with a rope round all its tents. */
export function snowField(f: Field, q: Climb, t: Snow, rope: string): Mark[] {
  const next = random('field ' + f.low)
  const last = f.ends.length - 1
  const ys = f.ends.map((_, r) => q.rows[f.low + r][0]?.y ?? f.bottom)
  /** One side, from the lowest row up. Between two rows, the snow is a little narrower. */
  const side = (k: 0 | 1, out: number) =>
    f.ends.flatMap((e, r): Point[] => {
      const x = e[k] + (k ? 1 : -1) * out
      const low: Point = [x + (next() - 0.5) * 7, ys[r] + q.deep[f.low + r] * 0.55]
      const high: Point = [x + (next() - 0.5) * 7 - (k ? 1 : -1) * 5, ys[r] - 6]
      return [low, high]
    })
  const edge = (out: number): Point[] => {
    const [a, b] = [f.ends[0], f.ends[last]]
    const flat = (from: number, to: number, y: number, by: number) =>
      range(Math.max(2, Math.round(Math.abs(to - from) / 34))).map(
        (i, _, all): Point => [
          from + ((to - from) * (i + 0.5)) / all.length + (next() - 0.5) * 9,
          y + by * (i % 2 ? 4 : -1) * next(),
        ],
      )
    return [
      ...side(0, out),
      ...flat(b[0], b[1], f.top - out, -0.5),
      ...side(1, out).reverse(),
      ...flat(a[1], a[0], f.bottom + out * 0.6, 1),
    ]
  }
  const snow = edge(9)
  const down = snow.map(([x, y]): Point => [x + 2, y + (y > ys[0] ? 7 : 2)])
  return [
    path(draw(down), { fill: t.under, 'fill-opacity': 0.5 }),
    path(draw(snow), { fill: t.shelf }),
    path(rounded(ring(f, ys), 16), {
      fill: 'none',
      stroke: rope,
      'stroke-width': 2.4,
      'stroke-dasharray': '6 3',
    }),
  ]
}

/** The way of the rope, a little inside the snow. */
function ring(f: Field, ys: readonly number[]): Point[] {
  const last = f.ends.length - 1
  const up = (k: 0 | 1) => {
    const by = k ? -1 : 1
    return f.ends.map((e, r): Point => [e[k] + by * 2, r === 0 ? f.bottom - 2 : r === last ? f.top : ys[r]])
  }
  const l = up(0),
    r = up(1).reverse()
  return [...l, ...r, l[0]]
}

/** Small fir trees at the foot of the mountain, to give it a size. */
export function firs(c: Context, y: number, side: number, t: Snow): Mark {
  const next = random('firs')
  const s = clamp(c.height / 800, 0.6, 1.2)
  let d = ''
  for (let x = -80; x < c.width + 80; x += (9 + next() * 15) * s) {
    // Fewer trees in the middle, where the way up starts, and none behind the name of the camp.
    if ((x > -12 && x < side) || next() < 0.25 + 0.75 * (1 - Math.abs((2 * x) / c.width - 1)) ** 0.5)
      continue
    const high = (12 + 20 * next()) * s
    const foot = y - 5 + 3 * next()
    for (const [k, w] of [
      [0, 0.26],
      [0.28, 0.22],
      [0.55, 0.15],
    ])
      d += draw([
        [x - high * w, foot - high * k],
        [x, foot - high * Math.min(1, k + 0.5)],
        [x + high * w, foot - high * k],
      ])
  }
  return path(d, { fill: t.dimDeep })
}
