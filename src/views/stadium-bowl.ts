import { clamp, range, sum } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'

/** A place on a row: the point, and the direction away from the field in degrees. */
export interface Spot {
  x: number
  y: number
  turn: number
}

const quarter = Math.PI / 2

/**
 * The front row and all lines at an equal distance behind it. The front row is a rectangle with round
 * corners, so each row behind it is one too. A place on it is a number from 0 to 8: the four sides and the
 * four corners in turn, clockwise, from the left end of the top side.
 */
export class Oval {
  /** The lengths of the straight sides. They are the same for each row. */
  private readonly a: number
  private readonly b: number

  constructor(
    readonly cx: number,
    readonly cy: number,
    readonly width: number,
    readonly height: number,
    readonly radius: number,
  ) {
    this.a = width - 2 * radius
    this.b = height - 2 * radius
  }

  /** The length of one side or one corner, for the line that is `out` behind the front row. */
  private part(i: number, out: number) {
    return i % 2 ? quarter * (this.radius + out) : i % 4 ? this.b : this.a
  }
  /** The length of the line from the start to a place. */
  length(out: number, place: number) {
    const i = Math.floor(place)
    return sum(range(i).map((k) => this.part(k, out))) + (i < 8 ? (place - i) * this.part(i, out) : 0)
  }
  /** The area between the front row and the line, from the start to a place. */
  area(out: number, place: number) {
    // The mean length of all lines between them is the length of the middle one.
    return out * this.length(out / 2, place)
  }
  /** The place where this much of the length of a line is behind. */
  at(out: number, length: number) {
    const total = this.length(out, 8)
    let rest = ((length % total) + total) % total
    for (let i = 0; i < 8; i++) {
      const own = this.part(i, out)
      if (rest <= own && own > 0) return i + rest / own
      rest -= own
    }
    return 8
  }
  /** The place that is nearest to a spot. */
  near({ x, y, turn }: Spot) {
    const { a, b, cx, cy } = this
    const part = (v: number) => clamp(v, 0, 1)
    if (turn === -90) return part((x - cx + a / 2) / a)
    if (turn === 0) return 2 + part((y - cy + b / 2) / b)
    if (turn === 90) return 4 + part((cx + a / 2 - x) / a)
    if (turn === 180) return 6 + part((cy + b / 2 - y) / b)
    return turn < 0 ? 2 + turn / 90 : turn < 90 ? 3 + turn / 90 : turn < 180 ? 4 + turn / 90 : 5 + turn / 90
  }
  spot(out: number, place: number): Spot {
    const i = Math.min(7, Math.floor(place)),
      f = place - i
    const { a, b, cx, cy } = this
    const X = this.width / 2 + out,
      Y = this.height / 2 + out
    if (i === 0) return { x: cx - a / 2 + a * f, y: cy - Y, turn: -90 }
    if (i === 2) return { x: cx + X, y: cy - b / 2 + b * f, turn: 0 }
    if (i === 4) return { x: cx + a / 2 - a * f, y: cy + Y, turn: 90 }
    if (i === 6) return { x: cx - X, y: cy + b / 2 - b * f, turn: 180 }
    const angle = (i - 3) * 45 + 90 * f
    const right = i < 4 ? 1 : -1,
      down = i === 3 || i === 5 ? 1 : -1
    const r = this.radius + out
    const t = (angle * Math.PI) / 180
    return {
      x: cx + (right * a) / 2 + r * Math.cos(t),
      y: cy + (down * b) / 2 + r * Math.sin(t),
      turn: angle,
    }
  }
  /** The closed line that is `out` behind the front row. */
  path(out: number, right = 0, down = 0) {
    const x = this.cx - this.width / 2 - out + right,
      y = this.cy - this.height / 2 - out + down
    return roundBox(x, y, this.width + 2 * out, this.height + 2 * out, this.radius + out)
  }
  /** A part of the line, from one length to another one. */
  points(out: number, from: number, to: number, step = 6): Point[] {
    const n = Math.max(1, Math.ceil(Math.abs(to - from) / step))
    return range(n + 1).map((i) => {
      const { x, y } = this.spot(out, this.at(out, from + ((to - from) * i) / n))
      return [x, y]
    })
  }
}

const f = (v: number) => String(Math.round(v * 10) / 10)
export function roundBox(x: number, y: number, w: number, h: number, r: number) {
  const q = clamp(r, 0, Math.min(w, h) / 2)
  const arc = (dx: number, dy: number) => 'a' + f(q) + ' ' + f(q) + ' 0 0 1 ' + f(dx) + ' ' + f(dy)
  return (
    'M' +
    f(x + q) +
    ' ' +
    f(y) +
    'h' +
    f(w - 2 * q) +
    arc(q, q) +
    'v' +
    f(h - 2 * q) +
    arc(-q, q) +
    'h' +
    f(2 * q - w) +
    arc(-q, -q) +
    'v' +
    f(2 * q - h) +
    arc(q, -q) +
    'Z'
  )
}

/** The place of a seat. */
export interface Place extends Spot {
  /** The largest width of a seat here. */
  most: number
}

/** A block of seats, from one length to another one on each row. The seats are in order, the front row first. */
export interface Block {
  /** The place of the two borders, on the line in the middle of the stand. */
  from: number
  to: number
  seats: Place[]
  /** The number of seats in each row. */
  rows: number[]
}

export interface Stand {
  oval: Oval
  blocks: Block[]
  rows: number
  /** From one row to the next one. */
  deep: number
  /** From one seat to the next one, when a row is full. */
  pitch: number
  /** The width and the depth of a seat. */
  seat: { width: number; depth: number }
  depth: number
  aisle: number
}

interface Wish {
  cx: number
  cy: number
  /** The outer size of the stand. */
  width: number
  height: number
  /** The depth of the stand that looks best. The rows make it a little more or less. */
  depth: number
  /** The largest seat. */
  most: number
}

/** Room for a very small block: one seat in each row. */
const room = (seats: number, rows: number) => Math.max(seats, rows)

/**
 * Put blocks of seats round a field. All seats have the same size, and the area of a block follows its number
 * of seats, so each row is full. The rows and the size of the seats come from the number of seats.
 */
export function stand(counts: readonly number[], wish: Wish): Stand {
  const { cx, cy, width, height, most } = wish
  const many = counts.length > 1 ? counts.length : 0
  const oval = (depth: number) => {
    const w = width - 2 * depth,
      h = height - 2 * depth
    return new Oval(cx, cy, w, h, Math.min(w, h) * 0.2)
  }
  const aisle = (pitch: number, around: number) =>
    many ? Math.min(clamp(pitch * 0.95, 5, 20), (0.3 * around) / many) : 0
  /** The seats that fit in `rows` rows, minus the seats that need a place. */
  const free = (rows: number, pitch: number) => {
    const depth = rows * pitch
    const line = oval(depth)
    const around = line.length(depth / 2, 8)
    return (
      (around - many * aisle(pitch, around)) * depth - sum(counts.map((n) => room(n, rows))) * pitch ** 2
    )
  }
  /** The largest seats for a number of rows. */
  const largest = (rows: number) => {
    let lo = 0.5,
      hi = (Math.min(width, height) * 0.4) / rows
    if (free(rows, hi) > 0) return hi
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2
      if (free(rows, m) > 0) lo = m
      else hi = m
    }
    return lo
  }
  // More rows make a deeper stand, so the first number of rows that is deep enough is near the best one.
  let rows = 1
  while (rows < 80 && rows * largest(rows) < wish.depth) rows++
  if (rows > 1 && wish.depth - (rows - 1) * largest(rows - 1) < rows * largest(rows) - wish.depth) rows--
  const pitch = largest(rows)
  const deep = Math.min(pitch, most)
  const depth = rows * deep
  const line = oval(depth)
  const middle = depth / 2
  const around = line.length(middle, 8)
  const gap = aisle(pitch, around)
  const all = sum(counts.map((n) => room(n, rows)))
  // The first block starts at the corner at the top left. One block alone has its middle at the top.
  let at = line.length(middle, counts.length > 1 ? 7.5 : 4.5)
  let tight = Infinity
  const blocks = counts.map((n): Block => {
    const own = ((around - many * gap) * room(n, rows)) / all + (many ? gap : 0)
    const from = line.at(middle, at),
      to = line.at(middle, at + own)
    at += own
    const lines = range(rows).map((row) => {
      const out = (row + 0.5) * deep
      const start = line.length(out, from),
        end = line.length(out, to)
      const long =
        counts.length === 1
          ? line.length(out, 8)
          : end - start + (end < start - 1e-6 ? line.length(out, 8) : 0)
      return { out, start: start + gap / 2, long: Math.max(1e-6, long - gap) }
    })
    const share = fill(
      n,
      lines.map((l) => l.long),
    )
    const seats = lines.flatMap(({ out, start, long }, row) => {
      const step = long / share[row]
      const places = range(share[row]).map((i) => line.at(out, start + (i + 0.5) * step))
      // In a corner, the front of two seats is nearer together than their middle, so they are not so wide.
      const fronts = row < 2 ? places.map((p) => line.spot(out - deep * 0.34, p)) : []
      const near = (a?: Spot, b?: Spot) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity)
      if (share[row] > 1) tight = Math.min(tight, step)
      return outward(share[row]).map(
        (i): Place => ({
          ...line.spot(out, places[i]),
          most: 0.95 * Math.min(near(fronts[i - 1], fronts[i]), near(fronts[i], fronts[i + 1])),
        }),
      )
    })
    return { from, to, seats, rows: share }
  })
  const wide = Math.min(pitch * 0.84, most * 1.25, tight * 0.92)
  return {
    oval: line,
    blocks,
    rows,
    deep,
    pitch,
    seat: { width: wide, depth: deep * 0.76 },
    depth,
    aisle: gap,
  }
}

/** Divide seats over rows by the length of the rows. Each row gets a seat, when there are enough. */
function fill(seats: number, long: readonly number[]): number[] {
  if (seats <= long.length) return long.map((_, i) => (i < seats ? 1 : 0))
  const all = sum(long)
  const wish = long.map((l) => (seats * l) / all)
  const out = wish.map((v) => Math.max(1, Math.floor(v)))
  let rest = seats - sum(out)
  const order = range(long.length).sort((a, b) => wish[b] - out[b] - (wish[a] - out[a]) || b - a)
  for (let i = 0; rest !== 0; i = (i + 1) % order.length) {
    const row = rest > 0 ? order[i] : order[order.length - 1 - i]
    if (rest < 0 && out[row] < 2) continue
    out[row] += Math.sign(rest)
    rest -= Math.sign(rest)
  }
  return out
}

/** The numbers from 0, with the middle one first and then in turn on both sides of it. */
const outward = (count: number) => {
  const middle = (count - 1) / 2
  return range(count).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b)
}
