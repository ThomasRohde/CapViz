import { clamp, random, range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'

/** The board of the game. The first square is at the bottom left, and each row turns back. */
export interface Board {
  columns: number
  rows: number
  /** The size of one square. */
  w: number
  h: number
}

export const squareAt = (b: Board, i: number): Box => {
  const row = Math.floor(i / b.columns),
    k = i % b.columns
  const column = row % 2 ? b.columns - 1 - k : k
  return { x: column * b.w, y: (b.rows - 1 - row) * b.h, width: b.w, height: b.h }
}
export const middleOf = (b: Board, i: number): Point => {
  const s = squareAt(b, i)
  return [s.x + b.w / 2, s.y + b.h / 2]
}

/** Boards with room for a name in each square and few empty squares, the best one first. */
export function boardsFor(width: number, height: number, need: number): Board[] {
  const least = need <= 24 ? 4 : 8
  const wish = Math.ceil(Math.sqrt((need * width) / height))
  const most = need > 130 ? wish : clamp(wish, 12, 16)
  const tries = range(most - least + 1).map((i) => {
    const columns = least + i
    const rows = Math.max(3, Math.ceil(need / columns))
    const w = width / columns,
      h = height / rows
    return { columns, rows, w, h, score: Math.abs(Math.log(w / h / 1.38)) + (columns * rows - need) / need }
  })
  tries.sort((a, b) => a.score - b.score)
  // Another number of columns turns the rows in another way, and then other snakes cross.
  return tries.filter((t, i) => i < 3 && t.score < tries[0].score + 0.16).map(({ score: _, ...b }) => b)
}

const cross = (a: Point, b: Point, c: Point) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
/** Do two straight lines cross? */
export const meet = (a: Point, b: Point, c: Point, d: Point) =>
  cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0
/** A thing that needs a square: a capability at an end of a snake or a ladder, or the top of a ladder. */
export interface Pin {
  /** The squares that are true for it. */
  squares: number[]
  /** The top of a ladder can stand in a square with a name. Two capabilities cannot share a square. */
  shares: boolean
}
export interface Span {
  from: number
  to: number
  ladder: boolean
}

/** How hard the snakes and the ladders are to follow, from their crossings. Two ladders are the worst. */
export function tangle(board: Board, at: readonly number[], spans: readonly Span[]) {
  const ends = spans.map((s) => [middleOf(board, at[s.from]), middleOf(board, at[s.to])] as const)
  let sum = 0
  spans.forEach((s, i) => {
    for (let j = 0; j < i; j++)
      if (meet(...ends[i], ...ends[j]))
        sum += s.ladder && spans[j].ladder ? 2 : s.ladder !== spans[j].ladder ? 0.7 : 1
  })
  return sum
}

/**
 * Capabilities with the same value have no order of their own. So put them where the snakes and the
 * ladders cross least, and where a ladder stands upright. `signs` are squares with a sign, which
 * should stay clear. It is a search that starts from a seed.
 */
export function arrange(
  board: Board,
  pins: readonly Pin[],
  spans: readonly Span[],
  signs: ReadonlySet<number>,
  seed: string,
  /** The part of the search to do. A short search is enough to compare boards. */
  effort = 1,
): number[] {
  const next = random(seed)
  const at: number[] = []
  pins.forEach((p, i) => {
    const free = p.shares
      ? p.squares
      : p.squares.filter((s) => !pins.some((q, k) => k < i && !q.shares && at[k] === s))
    at.push(free[Math.floor(next() * free.length)] ?? p.squares[0])
  })
  const unit = board.h,
    wide = board.w / board.h
  // The search asks for these many times, so the places are plain lists of numbers.
  const spots = range(board.columns * board.rows).map((i) => middleOf(board, i))
  const X = spots.map((p) => p[0]),
    Y = spots.map((p) => p[1])
  /** One snake or ladder alone. A ladder must not lie down, and a snake needs room to turn. */
  const alone = (s: Span) => {
    const dx = Math.abs(X[at[s.from]] - X[at[s.to]]) / unit,
      dy = Math.abs(Y[at[s.from]] - Y[at[s.to]]) / unit
    return s.ladder
      ? // A ladder that stays between two columns leaves the names free on both sides.
        1.8 * Math.max(0, dx / Math.max(dy, 0.4) - 0.5) ** 2 +
          0.7 * Math.max(0, dx / wide - 1) +
          0.12 * Math.max(0, 1 - dx / wide)
      : 0.25 * Math.max(0, 1.4 - dx) + 0.12 * dx
  }
  /** Two of them: a cross costs, and it costs much more when they run close together. */
  const near = 1.25 * unit
  const both = (s: Span, o: Span) => {
    const ax = X[at[s.from]],
      ay = Y[at[s.from]],
      bx = X[at[s.to]],
      by = Y[at[s.to]],
      cx = X[at[o.from]],
      cy = Y[at[o.from]],
      dx = X[at[o.to]],
      dy = Y[at[o.to]]
    if (
      Math.max(ax, bx) + near < Math.min(cx, dx) ||
      Math.max(cx, dx) + near < Math.min(ax, bx) ||
      Math.max(ay, by) + near < Math.min(cy, dy) ||
      Math.max(cy, dy) + near < Math.min(ay, by)
    )
      return 0
    const ux = bx - ax,
      uy = by - ay,
      vx = dx - cx,
      vy = dy - cy
    const cross =
      (ux * (cy - ay) - uy * (cx - ax)) * (ux * (dy - ay) - uy * (dx - ax)) < 0 &&
      (vx * (ay - cy) - vy * (ax - cx)) * (vx * (by - cy) - vy * (bx - cx)) < 0
    let sum = cross ? (s.ladder && o.ladder ? 4 : s.ladder || o.ladder ? 0.9 : 1.8) : 0
    const long = Math.max(1e-9, vx * vx + vy * vy)
    const count = Math.max(2, Math.round(Math.sqrt(ux * ux + uy * uy) / unit))
    for (let i = 0; i <= count; i++) {
      const px = ax + (ux * i) / count - cx,
        py = ay + (uy * i) / count - cy
      const t = Math.max(0, Math.min(1, (px * vx + py * vy) / long))
      const gx = px - t * vx,
        gy = py - t * vy
      const gap = gx * gx + gy * gy
      if (gap < near * near) sum += 0.85 * (1 - Math.sqrt(gap) / near)
    }
    return sum
  }
  const crowd = (i: number) => {
    let sum = signs.has(at[i]) ? 1.2 : 0
    const x = X[at[i]],
      y = Y[at[i]]
    for (let j = 0; j < pins.length; j++) {
      if (j === i) continue
      if (at[i] === at[j]) sum += pins[i].shares && pins[j].shares ? 6 : 3
      else {
        const gx = x - X[at[j]],
          gy = y - Y[at[j]]
        const gap = (gx * gx + gy * gy) / (unit * unit)
        if (gap < 4) sum += 0.35 * (2 - Math.sqrt(gap))
      }
    }
    return sum
  }
  /** The cost of everything that changes when these pins move. */
  const cost = (moved: readonly number[]) => {
    let sum = 0
    for (const i of moved) sum += crowd(i)
    for (let i = 0; i < spans.length; i++) {
      const s = spans[i]
      if (!moved.includes(s.from) && !moved.includes(s.to)) continue
      sum += alone(s)
      for (let j = 0; j < spans.length; j++) if (j !== i) sum += both(s, spans[j])
    }
    return sum
  }
  let now = 0,
    best = 0,
    kept = [...at]
  const loose = pins.flatMap((p, i) => (p.squares.length > 1 ? [i] : []))
  const turns = Math.round(effort * Math.min(7000, loose.length * 450))
  for (let t = 0; t < turns; t++) {
    const heat = 2.4 * (1 - t / turns) ** 2 + 0.01
    const i = loose[Math.floor(next() * loose.length)]
    const to = pins[i].squares[Math.floor(next() * pins[i].squares.length)]
    if (to === at[i]) continue
    const other = pins[i].shares ? -1 : pins.findIndex((q, k) => k !== i && !q.shares && at[k] === to)
    const moved = other < 0 ? [i] : [i, other]
    const old = at[i]
    const before = cost(moved)
    at[i] = to
    if (other >= 0) at[other] = old
    const change = cost(moved) - before
    if (change < 0 || next() < Math.exp(-change / heat)) {
      now += change
      if (now < best - 1e-9) {
        best = now
        kept = [...at]
      }
    } else {
      at[i] = old
      if (other >= 0) at[other] = to
    }
  }
  return kept
}
