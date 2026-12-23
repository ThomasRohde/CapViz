import { blob, random } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { mix } from '../scene/color.js'
import { circle, g, n, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'

/** How much a place on the board is in use. A snake looks for a way round the names. */
export class Ground {
  private readonly cell = 4
  private readonly nx: number
  private readonly ny: number
  private readonly price: Float32Array
  /** The last trail that used each place. */
  private readonly seen: Uint16Array
  private trails = 0

  constructor(width: number, height: number) {
    this.nx = Math.ceil(width / this.cell) + 1
    this.ny = Math.ceil(height / this.cell) + 1
    this.price = new Float32Array(this.nx * this.ny)
    this.seen = new Uint16Array(this.nx * this.ny)
  }

  box(b: Box, value: number, grow = 0) {
    const s = this.cell
    const x0 = Math.max(0, Math.floor((b.x - grow) / s)),
      x1 = Math.min(this.nx - 1, Math.ceil((b.x + b.width + grow) / s))
    const y0 = Math.max(0, Math.floor((b.y - grow) / s)),
      y1 = Math.min(this.ny - 1, Math.ceil((b.y + b.height + grow) / s))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.price[y * this.nx + x] += value
  }

  /** A line of points with a radius. Each place counts one time. */
  trail(points: readonly Point[], radius: number, value: number) {
    const s = this.cell,
      r = Math.ceil(radius / s)
    const now = ++this.trails
    for (const [px, py] of points) {
      const cx = Math.round(px / s),
        cy = Math.round(py / s)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx,
            y = cy + dy
          if (dx * dx + dy * dy > r * r || x < 0 || y < 0 || x >= this.nx || y >= this.ny) continue
          const k = y * this.nx + x
          if (this.seen[k] === now) continue
          this.seen[k] = now
          this.price[k] += value
        }
    }
  }

  /** The sum of the prices in a box, for many questions about the same ground. */
  sums(): (x: number, y: number, width: number, height: number) => number {
    const { nx, ny, price, cell } = this
    const w = nx + 1
    const total = new Float64Array(w * (ny + 1))
    for (let y = 0; y < ny; y++) {
      let row = 0
      for (let x = 0; x < nx; x++) {
        row += price[y * nx + x]
        total[(y + 1) * w + x + 1] = total[y * w + x + 1] + row
      }
    }
    const inside = (v: number, most: number) => Math.max(0, Math.min(most, v))
    return (x, y, width, height) => {
      const x0 = inside(Math.floor(x / cell), nx),
        y0 = inside(Math.floor(y / cell), ny)
      const x1 = inside(Math.ceil((x + width) / cell) + 1, nx),
        y1 = inside(Math.ceil((y + height) / cell) + 1, ny)
      return total[y1 * w + x1] - total[y0 * w + x1] - total[y1 * w + x0] + total[y0 * w + x0]
    }
  }

  /** The price of a place. Outside the board it is high. */
  at(x: number, y: number) {
    const i = Math.round(x / this.cell),
      j = Math.round(y / this.cell)
    return i < 1 || j < 1 || i >= this.nx - 2 || j >= this.ny - 2 ? 30 : this.price[j * this.nx + i]
  }
}

/** The way of a snake from its head to its tail: waves on a soft bow, where they cover least. */
export function slither(ground: Ground, head: Point, tail: Point, thick: number, step: number): Point[] {
  const dx = tail[0] - head[0],
    dy = tail[1] - head[1]
  const long = Math.max(1, Math.hypot(dx, dy))
  const ux = dx / long,
    uy = dy / long
  const count = Math.max(18, Math.round(long / 13))
  const point = (t: number, size: number, waves: number, phase: number, bow: number): Point => {
    // The waves become small at both ends, without a corner.
    const near = Math.min(1, t / 0.24, (1 - t) / 0.2)
    const calm = near * near * (3 - 2 * near)
    const side = size * calm * Math.sin(2 * Math.PI * (waves * t + phase)) + bow * Math.sin(Math.PI * t)
    return [head[0] + ux * long * t - uy * side, head[1] + uy * long * t + ux * side]
  }
  let best = Infinity,
    kept = [0.3 * step, 1, 0, 0]
  const base = long / step
  // The search tries some 1000 ways, so the parts that stay the same are ready before it starts.
  const T = Array.from({ length: count + 1 }, (_, i) => i / count)
  const still = T.map((t) => {
    const near = Math.min(1, t / 0.24, (1 - t) / 0.2)
    return near * near * (3 - 2 * near)
  })
  const half = T.map((t) => Math.sin(Math.PI * t))
  const r = thick * 0.5
  for (const part of [0.52, 0.62, 0.74, 0.88, 1.05])
    for (const size of [0.24, 0.32, 0.4, 0.5]) {
      const waves = Math.max(0.75, base * part * 0.62)
      // A body cannot turn on a radius that is smaller than itself.
      if (size * step * ((2 * Math.PI * waves) / long) ** 2 * thick > 1.05) continue
      for (let phase = 0; phase < 1; phase += 0.125) {
        const wave = T.map((t, i) => size * step * still[i] * Math.sin(2 * Math.PI * (waves * t + phase)))
        for (const bow of [-1.3, -0.9, -0.5, -0.2, 0.2, 0.5, 0.9, 1.3]) {
          if (Math.abs(bow) > base * 0.34) continue
          let sum = 3.6 * Math.abs(bow) - 14 * size
          let [ax, ay] = head,
            px = 0,
            py = 0
          for (let i = 1; i <= count && sum <= best; i++) {
            const side = wave[i] + bow * step * half[i]
            const x = head[0] + dx * T[i] - uy * side,
              y = head[1] + dy * T[i] + ux * side
            sum +=
              ground.at(x, y) +
              0.5 * (ground.at(x + uy * r, y - ux * r) + ground.at(x - uy * r, y + ux * r))
            // A tight turn looks broken.
            const qx = x - ax,
              qy = y - ay
            if (i > 1) {
              const long = Math.max(1, Math.sqrt(qx * qx + qy * qy)) / (1.7 * thick)
              const over = Math.abs(px * qy - py * qx),
                on = px * qx + py * qy
              // The angle is never larger than its tangent, so most points need no arc tangent.
              if (over > long * on) sum += 7 * Math.max(0, Math.atan2(over, on) / long - 1)
            }
            ax = x
            ay = y
            px = qx
            py = qy
          }
          if (sum < best) {
            best = sum
            kept = [size * step, waves, phase, bow * step]
          }
        }
      }
    }
  // Points at equal distances along the curve.
  const fine = Array.from({ length: 401 }, (_, i) => point(i / 400, kept[0], kept[1], kept[2], kept[3]))
  const out: Point[] = [fine[0]]
  let left = 6
  for (let i = 1; i < fine.length; i++) {
    let a = fine[i - 1]
    const b = fine[i]
    let d = Math.hypot(b[0] - a[0], b[1] - a[1])
    while (d >= left) {
      a = [a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d]
      out.push(a)
      d -= left
      left = 6
    }
    left -= d
  }
  out.push(tail)
  return out
}

export interface Skin {
  body: string
  dark: string
  pale: string
  pattern: number
}

/** Different skins in one family of colours. */
export function skins(alert: string, night: boolean): Skin[] {
  const pale = night ? '#FFE9CC' : '#FFE3B8'
  return (
    [
      ['#A11D12', 0.45],
      ['#6B2A05', 0.35],
      ['#7D1740', 0.62],
      ['#C8481C', 0.75],
      ['#5C1F1F', 0.6],
      ['#A85A00', 0.7],
      ['#8E2A2A', 0.85],
      ['#7A3B00', 0.55],
      ['#98253A', 0.7],
    ] as const
  ).map(([to, part], i) => {
    const body = mix(alert, to, night ? part * 0.62 : part)
    return { body, dark: mix(body, '#1C0804', 0.5), pale, pattern: i % 7 }
  })
}

/** The skin of a snake, its head and its tongue. */
export function snake(
  points: readonly Point[],
  thick: number,
  skin: Skin,
  edge: string,
  seed: string,
): Mark[] {
  const next = random(seed)
  const last = points.length - 1
  const dir = points.map((_, i): Point => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(last, i + 1)]
    const d = Math.max(1e-6, Math.hypot(b[0] - a[0], b[1] - a[1]))
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]
  })
  /** Half of the thickness: a thin neck, a full body and a tail that ends in a point. */
  const half = (i: number) => {
    const t = i / last
    const neck = 0.7 + 0.3 * Math.min(1, t / 0.16)
    const end = t < 0.5 ? 1 : Math.max(0, 1 - ((t - 0.5) / 0.5) ** 1.7)
    return Math.max(0.7, (thick / 2) * neck * end)
  }
  const at = (i: number, side: number): Point => [
    points[i][0] - dir[i][1] * side,
    points[i][1] + dir[i][0] * side,
  ]
  const ribbon = (from: number, to: number, a: (i: number) => number, b: (i: number) => number) => {
    const left: Point[] = [],
      right: Point[] = []
    for (let i = from; i <= to; i++) {
      left.push(at(i, a(i)))
      right.push(at(i, b(i)))
    }
    return blob([...left, ...right.reverse()])
  }
  const all = ribbon(
    0,
    last,
    (i) => half(i),
    (i) => -half(i),
  )
  // The light comes from the top left, so the shade is on the side that looks away from it.
  const shade = ribbon(
    0,
    last,
    (i) => half(i) * (dir[i][0] * 0.8 - dir[i][1] * 0.6 > 0 ? 1 : -1) * 1,
    (i) => half(i) * 0.42 * (dir[i][0] * 0.8 - dir[i][1] * 0.6),
  )
  const spot = (i: number, shape: readonly Point[]) =>
    'M' +
    shape
      .map(([u, v]) => {
        const h = half(i)
        const p = points[i],
          d = dir[i]
        return n(p[0] + d[0] * u - d[1] * v * h) + ' ' + n(p[1] + d[1] * u + d[0] * v * h)
      })
      .join('L') +
    'Z'
  const gap = Math.max(2, Math.round((thick * (0.95 + 0.25 * next())) / 6))
  const places: number[] = []
  for (let i = gap + 1; i < last * 0.93; i += gap) places.push(i)
  const u = thick * 0.34
  const pale: string[] = [],
    dark: string[] = []
  places.forEach((i, k) => {
    const s = Math.min(1, (half(i) * 2) / thick + 0.15) * u
    if (skin.pattern === 0) {
      dark.push(
        spot(i, [
          [-s * 1.25, 0],
          [0, -0.86],
          [s * 1.25, 0],
          [0, 0.86],
        ]),
      )
      pale.push(
        spot(i, [
          [-s * 0.6, 0],
          [0, -0.42],
          [s * 0.6, 0],
          [0, 0.42],
        ]),
      )
    } else if (skin.pattern === 1)
      (k % 2 ? dark : pale).push(
        spot(i, [
          [-s * 0.42, -1],
          [s * 0.42, -1],
          [s * 0.42, 1],
          [-s * 0.42, 1],
        ]),
      )
    else if (skin.pattern === 2)
      pale.push(
        spot(i, [
          [-s * 0.8, -0.95],
          [s * 0.05, 0],
          [-s * 0.8, 0.95],
          [-s * 0.15, 0.95],
          [s * 0.7, 0],
          [-s * 0.15, -0.95],
        ]),
      )
    else if (skin.pattern === 3)
      dark.push(
        spot(i, [
          [-s * 1.1, -1],
          [s * 1.1, -1],
          [s * 0.35, 0],
          [s * 1.1, 1],
          [-s * 1.1, 1],
          [-s * 0.35, 0],
        ]),
      )
    else if (skin.pattern === 5) {
      const v = k % 2 ? 0.42 : -0.42
      pale.push(
        spot(i, [
          [-s * 0.62, v],
          [-s * 0.3, v - 0.34],
          [s * 0.3, v - 0.34],
          [s * 0.62, v],
          [s * 0.3, v + 0.34],
          [-s * 0.3, v + 0.34],
        ]),
      )
    } else if (skin.pattern === 6) {
      dark.push(
        spot(i, [
          [-s * 0.75, -1],
          [s * 0.75, -1],
          [s * 0.75, 1],
          [-s * 0.75, 1],
        ]),
      )
      pale.push(
        spot(i, [
          [-s * 0.22, -1],
          [s * 0.22, -1],
          [s * 0.22, 1],
          [-s * 0.22, 1],
        ]),
      )
    }
  })
  const marks: Mark[] = [
    path(all, { fill: '#04141B', 'fill-opacity': 0.16, transform: 'translate(3 4.5)' }),
    path(all, { fill: edge, stroke: edge, 'stroke-width': 3.6, 'stroke-linejoin': 'round' }),
    path(all, { fill: skin.body }),
  ]
  if (dark.length) marks.push(path(dark.join(''), { fill: skin.dark }))
  if (pale.length) marks.push(path(pale.join(''), { fill: skin.pale }))
  if (skin.pattern === 4) {
    // The zigzag of an adder.
    const turn = Math.max(2, Math.round(thick / 9))
    const zig = points
      .map((_, i) => i)
      .filter((i) => i > 2 && i < last * 0.95 && i % turn === 0)
      .map((i, k) => at(i, half(i) * (k % 2 ? 0.5 : -0.5)))
    marks.push(
      path('M' + zig.map((p) => n(p[0]) + ' ' + n(p[1])).join('L'), {
        fill: 'none',
        stroke: skin.pale,
        'stroke-width': thick * 0.2,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      }),
    )
  }
  marks.push(path(shade, { fill: '#1C0804', 'fill-opacity': 0.2 }))
  return [...marks, ...headOf(points[0], [-dir[1][0], -dir[1][1]], thick, skin, edge)]
}

/** The head is a wedge that is wider than the neck, with a tongue that divides. */
function headOf(p: Point, d: Point, thick: number, skin: Skin, edge: string): Mark[] {
  const w = thick * 0.74,
    l = thick * 1.75
  const P = (u: number, v: number) => n(p[0] + d[0] * u - d[1] * v) + ' ' + n(p[1] + d[1] * u + d[0] * v)
  const shape =
    'M' +
    P(-l * 0.42, 0) +
    'C' +
    P(-l * 0.4, -w * 0.62) +
    ' ' +
    P(-l * 0.18, -w * 1.02) +
    ' ' +
    P(l * 0.06, -w * 0.98) +
    'C' +
    P(l * 0.34, -w * 0.94) +
    ' ' +
    P(l * 0.6, -w * 0.62) +
    ' ' +
    P(l * 0.6, 0) +
    'C' +
    P(l * 0.6, w * 0.62) +
    ' ' +
    P(l * 0.34, w * 0.94) +
    ' ' +
    P(l * 0.06, w * 0.98) +
    'C' +
    P(-l * 0.18, w * 1.02) +
    ' ' +
    P(-l * 0.4, w * 0.62) +
    ' ' +
    P(-l * 0.42, 0) +
    'Z'
  const fork =
    'M' +
    P(l * 0.55, 0) +
    'L' +
    P(l * 0.92, 0) +
    'L' +
    P(l * 1.12, -w * 0.3) +
    'M' +
    P(l * 0.92, 0) +
    'L' +
    P(l * 1.12, w * 0.3)
  const line = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const
  const eye = (v: number) => {
    const [x, y] = P(l * 0.2, v * w * 0.56)
      .split(' ')
      .map(Number)
    return circle(x, y, thick * 0.11, { fill: skin.pale })
  }
  return [
    path(fork, { ...line, stroke: edge, 'stroke-width': 4.4 }),
    path(fork, { ...line, stroke: skin.dark, 'stroke-width': 1.7 }),
    path(shape, { fill: skin.body, stroke: edge, 'stroke-width': 1.8 }),
    path(
      'M' +
        P(-l * 0.3, -w * 0.2) +
        'L' +
        P(l * 0.05, -w * 0.16) +
        'L' +
        P(l * 0.05, w * 0.16) +
        'L' +
        P(-l * 0.3, w * 0.2) +
        'Z',
      { fill: skin.dark },
    ),
    g({}, eye(-1), eye(1)),
  ]
}
