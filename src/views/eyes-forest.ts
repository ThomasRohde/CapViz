import type { Item, Node } from '../model/types.js'
import { clamp, overlap, random, range, sum } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import { count, decimal } from './view.js'
import type { Context } from './view.js'

/** A capability, its programmes, and what it needs: the gap, multiplied by the importance. */
export interface Who {
  node: Node
  fires: Item[]
  /** True when a programme for it has ended. */
  over?: boolean
  gap: number | undefined
  need: number
}

export interface Trunk {
  x: number
  w: number
}
export interface Perch {
  who: Who
  x: number
  y: number
  w: number
  box: Box
  name?: Fitted
  note?: string
  /** The tree that holds the branch. Without it, the owl sits on the ground or far away. */
  trunk?: Trunk
}
export interface Forest {
  ground: number
  moon: { x: number; y: number; r: number }
  trunks: Trunk[]
  /** The owls with a name. */
  perches: Perch[]
  /** The other gaps. They are only eyes, at the same scale, so that all of them have room. */
  pairs: Perch[]
  /** The gaps for which the forest has no room. */
  missing: Who[]
  trees: Perch[]
}

/** A forest with more eyes than this says nothing more. The others are a number at the moon. */
const mostEyes = 320
const mostTrees = 60

/** Boxes that are taken. It looks only at the boxes near a place, so that a large forest is fast. */
class Busy {
  private readonly cells = new Map<number, Box[]>()
  private static readonly size = 64
  constructor(boxes: readonly Box[] = []) {
    for (const b of boxes) this.add(b)
  }
  /** Look at each cell round a box, until one answers yes. */
  private some(b: Box, gap: number, test: (key: number) => boolean) {
    const at = (v: number) => Math.floor(v / Busy.size) + 64
    const right = at(b.x + b.width + gap),
      low = at(b.y + b.height + gap)
    for (let i = at(b.x - gap); i <= right; i++)
      for (let j = at(b.y - gap); j <= low; j++) if (test(i * 4096 + j)) return true
    return false
  }
  add(b: Box) {
    this.some(b, 0, (k) => {
      const own = this.cells.get(k)
      if (own) own.push(b)
      else this.cells.set(k, [b])
      return false
    })
  }
  hits(b: Box, gap: number) {
    return this.some(b, gap, (k) => !!this.cells.get(k)?.some((o) => overlap(b, o, gap)))
  }
}

export function plantForest(c: Context, dark: readonly Who[], calm: readonly Who[], high: number): Forest {
  const W = c.width
  const next = random('forest')
  const moonR = clamp(Math.min(high * 0.2, W * 0.07), 34, 78)
  const moon = { x: W * 0.86, y: moonR + high * 0.05, r: moonR }
  const sky: Box = { x: moon.x - moonR - 10, y: 0, width: 2 * moonR + 20, height: moon.y + moonR + 8 }
  const ground = high - 44
  const number = Math.max(4, Math.round(W / 128))
  const trunks = range(number)
    .map((i) => ({
      x: ((i + 0.5 + (next() - 0.5) * 0.62) / number) * W,
      w: clamp(W / 52, 12, 30) * (0.72 + next() * 0.6),
    }))
    .filter((t) => Math.abs(t.x - moon.x) > moonR + t.w + 6)
  const most = Math.max(...dark.map((w) => w.need), 1e-9)
  const order = [...dark].sort((a, b) => b.need - a.need || a.node.index - b.node.index)
  const eyes = order.slice(0, mostEyes)
  // With few gaps, each one has a name. With many, the names go close together.
  const easy = Math.max(6, Math.floor((W * high) / 19500))
  let crowded = dark.length > easy
  const named = crowded ? Math.max(6, Math.floor((W * high) / 11000)) : easy

  /** The best free place for an owl with a name, on a branch or on the ground. */
  const seat = (
    who: Who,
    w: number,
    scale: number,
    r: () => number,
    done: readonly Perch[],
    busy: Busy,
  ) => {
    const tall = w * 1.24
    const size = clamp(9.5 + w / 13, 11, 18)
    const text = (width: number, lines: number) => ({
      ...{ width: Math.max(w * 1.15, width), height: size * 1.15 * lines, max: size, min: 10 },
      ...{ weight: 700, lines },
    })
    // A long name gets more width before it gets a third line.
    const name =
      c.text.fit(who.node.short, text(96, 2)) ??
      c.text.fit(who.node.short, text(124, 2)) ??
      c.text.place(who.node.short, text(108, 3))
    const note = w > 44 ? noteOf(c, who) : undefined
    const wide = Math.max(w, name.width, note ? c.text.width(note, 11.5, 500) : 0) + 8
    const below = name.height + (note ? 14 : 0) + 9
    let best: Perch | undefined,
      score = -Infinity
    for (let t = 0; t < 240; t++) {
      const x = wide / 2 + r() * (W - wide)
      const low = t % 4 === 0
      const y = low ? ground + r() * 5 : tall + 8 + r() * Math.max(1, ground - tall - below - 14)
      const box = { x: x - wide / 2, y: y - tall - 3, width: wide, height: tall + below + 3 }
      if (box.y + box.height > high + 2 || busy.hits(box, crowded ? 3 : 5)) continue
      let trunk = low
        ? undefined
        : trunks.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a), trunks[0])
      const far = !!trunk && Math.abs(trunk.x - x) > w * 0.5 + 95
      if (trunk && (far || busy.hits(branchBox(trunk, x, y, w), 1))) {
        // Between many others, an owl can do without a branch.
        if (!crowded) continue
        trunk = undefined
      }
      // Far from all others is good. The large owls also want the middle.
      const free = Math.min(130, ...done.map((d) => apart(box, d.box)))
      const middle = Math.abs(x - W * 0.45) / W
      const s = free - middle * 150 * (w / scale) ** 3 - (low ? 6 : trunk ? 0 : 12)
      if (s > score) {
        score = s
        best = { who, x, y, w, box, name, note, trunk }
      }
    }
    return best
  }
  /** The first free place for a pair of eyes. */
  const peep = (who: Who, w: number, r: () => number, busy: Busy): Perch | undefined => {
    for (let t = 0; t < 90; t++) {
      const x = w / 2 + 4 + r() * (W - w - 8),
        y = 6 + w * 1.1 + r() * (ground - w * 0.6 - 10)
      const box = { x: x - w / 2, y: y - w * 1.06, width: w, height: w * 0.6 }
      if (!busy.hits(box, t < 40 ? 7 : 3)) return { who, x, y, w, box }
    }
    return undefined
  }

  type Found = Pick<Forest, 'perches' | 'pairs' | 'missing'>
  const attempt = (scale: number, shown: number): Found | undefined => {
    const r = random('perch' + order.length)
    const perches: Perch[] = [],
      rest: Who[] = []
    const busy = new Busy([sky])
    const size = (who: Who) => Math.max(7, scale * Math.sqrt(who.need / most))
    for (const [rank, who] of eyes.entries()) {
      const best = rank < shown ? seat(who, size(who), scale, r, perches, busy) : undefined
      if (best) {
        perches.push(best)
        busy.add(best.box)
        if (best.trunk) busy.add(branchBox(best.trunk, best.x, best.y, best.w))
      } else if (!crowded || rank < shown * 0.6) return undefined
      else rest.push(who)
    }
    if (perches.length < shown * 0.9 && crowded) return undefined
    const pairs = rest.flatMap((who) => {
      const found = peep(who, size(who), r, busy)
      if (found) busy.add(found.box)
      return found ?? []
    })
    return { perches, pairs, missing: [] }
  }

  const many = (f: Found) => f.perches.length + f.pairs.length
  let found: Found = { perches: [], pairs: [], missing: eyes }
  const crowd = Math.sqrt(sum(eyes.map((w) => w.need / most)) || 1)
  const largest = Math.min(high * 0.4, W * 0.15, (0.7 * Math.sqrt(W * high)) / crowd)
  let scale = largest
  for (let t = 0; t < 24; t++, scale *= 0.93) {
    const next = attempt(scale, Math.min(eyes.length, Math.round(named * 0.985 ** t)))
    if (!next) continue
    found = next
    if (many(next) === eyes.length) break
  }
  // Without room for so many names, fewer owls have one. A forest without any eyes looks as if all is well.
  if (!many(found) && eyes.length) {
    crowded = true
    const all = Math.min(eyes.length, named)
    for (let t = 1; t < 24 && many(found) < eyes.length; t++) {
      const next = attempt(largest * 0.95 ** t, Math.floor(all * 0.92 ** t))
      if (next && many(next) > many(found)) found = next
    }
  }
  const on = new Set([...found.perches, ...found.pairs].map((p) => p.who))
  found = { ...found, missing: order.filter((w) => !on.has(w)) }
  const busy = new Busy([...found.perches, ...found.pairs].map((p) => p.box))
  const trees: Perch[] = []
  /** Find a free place on the ground for a tree. */
  const plant = (who: Who, w: number, name?: Fitted) => {
    const wide = Math.max(w, name?.width ?? 0) + 6
    for (let t = 0; t < 160; t++) {
      const x = wide / 2 + next() * (W - wide),
        y = ground + 2 + next() * (name ? 6 : 34)
      const box = {
        x: x - wide / 2,
        y: y - w * 1.5,
        width: wide,
        height: w * 1.5 + (name ? name.height + 6 : 2),
      }
      if (busy.hits(box, name ? 4 : 1)) continue
      busy.add(box)
      trees.push({ who, x, y, w, box, name })
      return true
    }
    return false
  }
  const w = clamp(high * 0.085, 14, 30)
  for (const who of calm.slice(0, mostTrees)) {
    const name =
      calm.length <= 14
        ? c.text.place(who.node.short, { width: 92, height: 26, max: 11.5, min: 10, weight: 500, lines: 2 })
        : undefined
    // Without room, the tree loses its name, and then it becomes smaller.
    if (!(name && plant(who, w, name)) && !plant(who, w)) plant(who, w * 0.6)
  }
  return { ground, moon, trunks, trees, ...found }
}

const apart = (a: Box, b: Box) =>
  Math.hypot(
    Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width),
    Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height),
  )

/** The branch goes from its tree to a point behind the owl. */
export const branchEnd = (t: Trunk, x: number, w: number) => x + (x < t.x ? -1 : 1) * w * 0.62
const branchBox = (t: Trunk, x: number, y: number, w: number): Box => {
  const end = branchEnd(t, x, w)
  return { x: Math.min(t.x, end), y: y - 3, width: Math.abs(end - t.x), height: 9 }
}

/** The size of a gap. The difference between two values in per cent is a number of points. */
export function sizeText(c: Context, gap: number) {
  const { unit } = c.measure('target')
  return unit === '%' ? count(gap, 'point') : decimal(gap) + (unit && ' ' + unit)
}

function noteOf(c: Context, { node, gap }: Who) {
  const importance = c.maybe('importance')
  const parts = ['Gap ' + sizeText(c, gap!)]
  if (importance) parts.push('importance ' + importance.text(importance.of(node)))
  return parts.join(', ')
}
