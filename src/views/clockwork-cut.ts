import type { Link, Node } from '../model/types.js'
import { mesh, TIP } from './clockwork-gears.js'
import type { Disc, Gear, Part } from './clockwork-gears.js'

/** What happens to the gears of one loop when some of its links are cut. */
export interface Opened {
  gears: Gear[]
  /** The gears that can turn, and the direction. */
  turns: ReadonlyMap<Node, 'spin' | 'back'>
}

const near = (a: Disc, b: Disc) => Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r) < 0.5

/**
 * Two gears without a link must not touch, so one of them moves a little away. It rolls round the gear
 * that it still touches, and takes the gears behind it with it.
 */
export function opened(
  nodes: readonly Node[],
  part: Part,
  links: readonly Link[],
  free: (x: Node) => boolean,
  unit: number,
  /** Where the hub and the gears of other parts are. */
  others: readonly Disc[],
): Opened {
  let gears = part.gears
  const linked = new Set(links.flatMap((l) => [l.from.id + ' ' + l.to.id, l.to.id + ' ' + l.from.id]))
  const pairs = nodes.flatMap((_, i) =>
    nodes.flatMap((_, j) => (j > i && near(part.gears[i], part.gears[j]) ? [[i, j] as const] : [])),
  )
  const kept = pairs.filter(([i, j]) => linked.has(nodes[i].id + ' ' + nodes[j].id))
  const touching = (i: number) => kept.flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : []))
  let stuck = false
  for (const [i, j] of pairs) {
    if (kept.some(([a, b]) => a === i && b === j)) continue
    const moved = away(gears, i, j, touching, unit, others) ?? away(gears, j, i, touching, unit, others)
    if (moved) gears = moved
    else stuck = true
  }

  // Gears that touch turn in opposite directions. One that waits stops all the gears that it touches.
  const turns = new Map<Node, 'spin' | 'back'>()
  const done = new Set<number>()
  nodes.forEach((_, first) => {
    if (done.has(first)) return
    const way = new Map([[first, 1]])
    let ok = !stuck
    for (const i of way.keys()) {
      done.add(i)
      if (!free(nodes[i])) ok = false
      for (const j of touching(i)) {
        if (!way.has(j)) way.set(j, -way.get(i)!)
        else if (way.get(j) === way.get(i)) ok = false
      }
    }
    if (ok) for (const [i, v] of way) turns.set(nodes[i], v > 0 ? 'spin' : 'back')
  })
  return { gears, turns }
}

/** Move gear `i` away from gear `j`, or give nothing when there is no room. */
function away(
  gears: readonly Gear[],
  i: number,
  j: number,
  touching: (i: number) => number[],
  unit: number,
  others: readonly Disc[],
): Gear[] | undefined {
  const [pivot, ...more] = touching(i)
  if (pivot === undefined) return undefined
  // Only the gears that hang on this one can go with it.
  const group = new Set([i, ...more])
  for (const k of group)
    if (k !== i)
      for (const next of touching(k)) {
        if (next === pivot || next === j) return undefined
        group.add(next)
      }
  const p = gears[pivot]
  const tip = TIP * unit
  const clear = gears[i].r + gears[j].r + 2.7 * tip
  for (let turn = 0.01; turn < 0.6; turn += 0.01)
    for (const by of [turn, -turn]) {
      const cos = Math.cos(by),
        sin = Math.sin(by)
      const out = [...gears]
      for (const k of group) {
        const dx = gears[k].x - p.x,
          dy = gears[k].y - p.y
        out[k] = { ...gears[k], x: p.x + dx * cos - dy * sin, y: p.y + dx * sin + dy * cos }
      }
      const { x, y } = out[i]
      if (Math.hypot(x - gears[j].x, y - gears[j].y) < clear) continue
      const free = [...group].every(
        (k) =>
          gears.every(
            (g, m) =>
              group.has(m) ||
              (k === i && m === pivot) ||
              Math.hypot(out[k].x - g.x, out[k].y - g.y) > out[k].r + g.r + 2.2 * tip,
          ) && others.every((d) => Math.hypot(out[k].x - d.x, out[k].y - d.y) > out[k].r + d.r + tip),
      )
      if (!free) continue
      // The teeth must fit again, first with the gear that stays and then outwards.
      const fits = new Set<number>()
      const fit = (k: number, from: number) => {
        fits.add(k)
        out[k] = mesh(out[from], out[k].x, out[k].y, out[k].teeth)
        for (const next of touching(k)) if (!fits.has(next) && group.has(next)) fit(next, k)
      }
      fit(i, pivot)
      return out
    }
  return undefined
}
