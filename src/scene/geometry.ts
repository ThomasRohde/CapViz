import { n } from './node.js'

export type Point = [number, number]
export type Polygon = Point[]

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const sum = (v: readonly number[]) => v.reduce((a, b) => a + b, 0)
export const mean = (v: readonly number[]) => (v.length ? sum(v) / v.length : 0)
export const range = (count: number) => Array.from({ length: Math.max(0, count) }, (_, i) => i)

/** Random numbers that are the same for the same seed. */
export function random(seed: string) {
  let s = 2166136261
  for (let i = 0; i < seed.length; i++) s = Math.imul(s ^ seed.charCodeAt(i), 16777619)
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function signedArea(p: Polygon) {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length]
    a += p[i][0] * q[1] - q[0] * p[i][1]
  }
  return a / 2
}
export const area = (p: Polygon) => Math.abs(signedArea(p))

export function centroid(p: Polygon): Point {
  let x = 0,
    y = 0,
    a = 0
  for (let i = 0; i < p.length; i++) {
    const s = p[i],
      e = p[(i + 1) % p.length],
      c = s[0] * e[1] - e[0] * s[1]
    a += c
    x += (s[0] + e[0]) * c
    y += (s[1] + e[1]) * c
  }
  return Math.abs(a) < 1e-9 ? [mean(p.map((q) => q[0])), mean(p.map((q) => q[1]))] : [x / 3 / a, y / 3 / a]
}

/** The part of the horizontal line at `y` that is inside the polygon, as one span. */
export function spanAt(p: Polygon, y: number): Point {
  let lo = Infinity,
    hi = -Infinity
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length]
    if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue
    const x = a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])
    lo = Math.min(lo, x)
    hi = Math.max(hi, x)
  }
  return [lo, hi]
}

/** Keep the side of the polygon where a·x + b·y ≤ c. */
export function clipHalf(p: Polygon, a: number, b: number, c: number): Polygon {
  const out: Polygon = []
  for (let i = 0; i < p.length; i++) {
    const s = p[i],
      e = p[(i + 1) % p.length]
    const ds = a * s[0] + b * s[1] - c,
      de = a * e[0] + b * e[1] - c
    if (ds <= 0) out.push(s)
    if (ds < 0 !== de < 0 && ds !== de) {
      const t = ds / (ds - de)
      if (t > 0 && t < 1) out.push([s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t])
    }
  }
  return out
}

export function superellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  power = 2.6,
  count = 72,
): Polygon {
  return range(count).map((i) => {
    const t = (i / count) * 2 * Math.PI,
      c = Math.cos(t),
      s = Math.sin(t)
    return [
      cx + rx * Math.sign(c) * Math.abs(c) ** (2 / power),
      cy + ry * Math.sign(s) * Math.abs(s) ** (2 / power),
    ]
  })
}

/** A soft flow that moves points but keeps areas. It turns straight borders into natural ones. */
export function flow(seed: string, amount: number, scale = 1) {
  const r = random(seed)
  const waves: [number, number, number, number][] = []
  for (const [f, a] of [
    [0.008, 1],
    [0.019, 0.55],
    [0.043, 0.3],
    [0.09, 0.14],
  ])
    for (let i = 0; i < 4; i++) {
      const th = r() * 2 * Math.PI
      waves.push([
        (Math.cos(th) * f) / scale,
        (Math.sin(th) * f) / scale,
        r() * 2 * Math.PI,
        (a / f) * 0.5 * scale,
      ])
    }
  return ([x, y]: Point): Point => {
    let px = 0,
      py = 0
    for (const [a, b, p, m] of waves) {
      const c = Math.cos(a * x + b * y + p) * m
      px += b * c
      py -= a * c
    }
    return [x + px * amount, y + py * amount]
  }
}

/** Add points along each side. Shared sides get the same points from both polygons. */
export function dense(p: Polygon, step = 6): Polygon {
  return p.flatMap((a, i) => {
    const b = p[(i + 1) % p.length]
    const count = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
    return range(count).map((k): Point => {
      const t = k / count
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    })
  })
}

export const draw = (p: readonly Point[], close = true) =>
  p.length ? 'M' + p.map((q) => n(q[0]) + ' ' + n(q[1])).join('L') + (close ? 'Z' : '') : ''

/** A closed curve that goes through the middle of each side. */
export function blob(p: Polygon) {
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const start = mid(p[p.length - 1], p[0])
  return (
    'M' +
    start.map(n).join(' ') +
    p
      .map(
        (q, i) =>
          'Q' +
          q.map(n).join(' ') +
          ' ' +
          mid(q, p[(i + 1) % p.length])
            .map(n)
            .join(' '),
      )
      .join('') +
    'Z'
  )
}

export const polar = (cx: number, cy: number, r: number, angle: number): Point => [
  cx + r * Math.cos(angle),
  cy + r * Math.sin(angle),
]

/** A part of a ring between two radii and two angles. */
export function ring(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  const f = a1 - a0 > Math.PI ? 1 : 0
  const p = (r: number, a: number) => polar(cx, cy, r, a).map(n).join(' ')
  return (
    'M' +
    p(r1, a0) +
    'A' +
    n(r1) +
    ' ' +
    n(r1) +
    ' 0 ' +
    f +
    ' 1 ' +
    p(r1, a1) +
    'L' +
    p(r0, a1) +
    (r0 > 0 ? 'A' + n(r0) + ' ' + n(r0) + ' 0 ' + f + ' 0 ' + p(r0, a0) : '') +
    'Z'
  )
}

/** A line with round corners. */
export function rounded(p: readonly Point[], radius: number) {
  let d = 'M' + p[0].map(n).join(' ')
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]]
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]),
      lc = Math.hypot(c[0] - b[0], c[1] - b[1])
    const r = Math.min(radius, la / 2, lc / 2)
    if (r < 0.5) {
      d += 'L' + b.map(n).join(' ')
      continue
    }
    const s = [b[0] + ((a[0] - b[0]) / la) * r, b[1] + ((a[1] - b[1]) / la) * r]
    const e = [b[0] + ((c[0] - b[0]) / lc) * r, b[1] + ((c[1] - b[1]) / lc) * r]
    d += 'L' + s.map(n).join(' ') + 'Q' + b.map(n).join(' ') + ' ' + e.map(n).join(' ')
  }
  return d + 'L' + p[p.length - 1].map(n).join(' ')
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}
/** The area that two boxes share. */
export const shared = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
export const overlap = (a: Box, b: Box, gap = 0) =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap

/**
 * Put items of different height into columns and keep the order.
 * It finds the smallest height that needs no more than `count` columns.
 */
export function columns(heights: readonly number[], count: number, gap = 0): number[][] {
  const pack = (limit: number) => {
    const out: number[][] = [[]]
    let used = 0
    heights.forEach((v, i) => {
      if (used && used + gap + v > limit) {
        out.push([])
        used = 0
      }
      used += (used ? gap : 0) + v
      out[out.length - 1].push(i)
    })
    return out
  }
  let lo = Math.max(...heights),
    hi = sum(heights) + gap * heights.length
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2
    if (pack(m).length <= count) hi = m
    else lo = m
  }
  return pack(hi)
}
