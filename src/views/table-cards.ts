import { clamp, overlap, polar, random, range, shared } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'

/** A place at the table. Its angle is in proportion to its number of cards. */
export interface Seat {
  from: number
  to: number
  mid: number
}

/** Divide the edge of the table. All places have the same gap. */
export function seatsOf(counts: readonly number[], turn: number): Seat[] {
  const total = counts.reduce((a, b) => a + b, 0)
  const gap = Math.min(0.03, 0.8 / counts.length)
  let a = turn
  return counts.map((v) => {
    const from = a + gap / 2
    const to = from + (v / total) * (2 * Math.PI - counts.length * gap)
    a = to + gap / 2
    return { from, to, mid: (from + to) / 2 }
  })
}

export interface Label extends Box {
  anchor: 'start' | 'middle' | 'end'
}

/** The distance from a point to a box. */
const far = (b: Box, x: number, y: number) =>
  Math.hypot(Math.max(b.x - x, 0, x - b.x - b.width), Math.max(b.y - y, 0, y - b.y - b.height))

/** Where the name of each place stands: behind its chair or at one side of it, and inside the room. */
export function labelsOf(
  seats: readonly Seat[],
  sizes: readonly { width: number; height: number }[],
  o: { cx: number; cy: number; radius: number; chair: number; room: Box; taken?: Box },
): { labels: Label[]; cost: number } {
  const chairs = seats.map((s) => polar(o.cx, o.cy, o.radius + o.chair * 0.48, s.mid))
  const labels: Label[] = []
  let cost = 0
  seats.forEach((s, i) => {
    const { width, height } = sizes[i]
    const ux = Math.cos(s.mid),
      uy = Math.sin(s.mid)
    const [px, py] = polar(o.cx, o.cy, o.radius + o.chair + 9, s.mid)
    const behind: Label = {
      x: ux > 0.3 ? px : ux < -0.3 ? px - width : px - width / 2,
      y: uy > 0.6 ? py : uy < -0.6 ? py - height : py - height / 2,
      width,
      height,
      anchor: ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle',
    }
    // At one side of the chair, as far from the table as the chair is.
    const beside = [-1, 1].flatMap((way) =>
      [0.35, 0.75, 1.1].map((out): Label => {
        const [x, y] = polar(o.cx, o.cy, o.radius + o.chair * out, s.mid)
        const x0 = way < 0 ? x - o.chair * 0.62 - width : x + o.chair * 0.62
        return { x: x0, y: y - height / 2, width, height, anchor: way < 0 ? 'end' : 'start' }
      }),
    )
    const bad = (b: Label) => {
      const over =
        Math.max(0, o.room.x + 8 - b.x) +
        Math.max(0, b.x + width - o.room.x - o.room.width + 8) +
        Math.max(0, o.room.y + 8 - b.y) +
        Math.max(0, b.y + height - o.room.y - o.room.height + 8)
      return (
        over * 30 +
        (o.taken && overlap(o.taken, b, 6) ? 400 + shared(o.taken, b) : 0) +
        Math.max(0, o.radius + 6 - far(b, o.cx, o.cy)) * 20 +
        chairs.reduce((v, q) => v + Math.max(0, o.chair * 0.62 - far(b, q[0], q[1])), 0) * 25 +
        labels.reduce((v, q) => v + (overlap(q, b, 6) ? 400 + shared(q, b) : 0), 0) +
        (b === behind ? 0 : 6)
      )
    }
    const best = [behind, ...beside].reduce((a, b) => (bad(b) < bad(a) ? b : a))
    cost += bad(best)
    labels.push(best)
  })
  return { labels, cost }
}

/** The cards of one place: a block with columns and rows. */
export interface Block extends Box {
  columns: number
}

/**
 * Put the cards on the table: each block near its chair, no two on top of each other, and all of them
 * between the edge and the round mat in the middle. `cost` is almost zero when everything fits.
 */
export function layCards(
  seats: readonly Seat[],
  cards: readonly { count: number; width: number }[],
  o: { radius: number; mat: number; height: number; gap: number; seed: string },
): { blocks: Block[]; cost: number } {
  const next = random(o.seed)
  const shape = (i: number, columns: number) => {
    const { count, width } = cards[i]
    return {
      width: columns * width + (columns - 1) * o.gap,
      height: Math.ceil(count / columns) * (o.height + o.gap) - o.gap,
    }
  }
  const outside = (b: Box) => {
    let out = 0
    for (const x of [b.x, b.x + b.width])
      for (const y of [b.y, b.y + b.height]) out += Math.max(0, Math.hypot(x, y) - o.radius)
    return out
  }
  const single = (b: Block, i: number) => {
    const [tx, ty] = polar(0, 0, o.radius, seats[i].mid)
    const near = far(b, 0, 0)
    // The block stands in the direction of its own place, so that a reader sees whose cards these are.
    const px = b.x + b.width / 2,
      py = b.y + b.height / 2
    let turn = Math.abs(Math.atan2(py, px) - seats[i].mid) % (2 * Math.PI)
    if (turn > Math.PI) turn = 2 * Math.PI - turn
    const aside = Math.max(0, turn - (seats[i].to - seats[i].from) * 0.3) * Math.hypot(px, py)
    return (
      outside(b) * 6 +
      Math.max(0, o.mat + 6 - near) * 9 +
      far(b, tx, ty) * 2.2 +
      aside * 1.2 +
      (b.columns - 1) * 14
    )
  }
  const pair = (a: Box, b: Box) => {
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) + 14,
      h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) + 12
    return w > 0 && h > 0 ? 20 + Math.min(w, h) * 9 : 0
  }
  let blocks = seats.map((s, i): Block => {
    const columns = cards[i].count > 14 ? 2 : 1
    const size = shape(i, columns)
    const [x, y] = polar(0, 0, o.radius * 0.62, s.mid)
    return { x: x - size.width / 2, y: y - size.height / 2, ...size, columns }
  })
  const worth = (list: readonly Block[]) =>
    list.reduce((v, b, i) => v + single(b, i) + list.slice(0, i).reduce((q, a) => q + pair(a, b), 0), 0)
  let value = worth(blocks)
  let best = blocks,
    least = value
  const turns = 2200
  for (let t = 0; t < turns; t++) {
    const heat = 1 - t / turns
    const i = Math.floor(next() * blocks.length)
    const old = blocks[i]
    let columns = old.columns
    if (next() < 0.14) columns = clamp(columns + (next() < 0.5 ? -1 : 1), 1, Math.min(4, cards[i].count))
    const size = shape(i, columns)
    const step = 3 + o.radius * 0.5 * heat * heat
    const b: Block = {
      x: old.x + (old.width - size.width) / 2 + (next() - 0.5) * 2 * step,
      y: old.y + (old.height - size.height) / 2 + (next() - 0.5) * 2 * step,
      ...size,
      columns,
    }
    let change = single(b, i) - single(old, i)
    blocks.forEach((a, j) => {
      if (j !== i) change += pair(a, b) - pair(a, old)
    })
    if (change < 0 || next() < Math.exp(-change / (0.4 + 40 * heat * heat))) {
      blocks = blocks.map((a, j) => (j === i ? b : a))
      value += change
      if (value < least) {
        least = value
        best = blocks
      }
    }
  }
  // Only the parts that make a card hard to read count as a cost.
  const cost = best.reduce(
    (v, b, i) =>
      v +
      outside(b) +
      Math.max(0, o.mat - Math.hypot(Math.max(b.x, 0, -b.x - b.width), Math.max(b.y, 0, -b.y - b.height))) +
      best.slice(0, i).reduce((q, a) => q + (overlap(a, b, 2) ? 10 + shared(a, b) : 0), 0),
    0,
  )
  return { blocks: best, cost }
}

/** The middle of each card of a block. */
export const cardsOf = (b: Block, count: number, width: number, height: number, gap: number): Box[] => {
  const rows = Math.ceil(count / b.columns)
  return range(count).map((i) => ({
    x: b.x + Math.floor(i / rows) * (width + gap),
    y: b.y + (i % rows) * (height + gap),
    width,
    height,
  }))
}
