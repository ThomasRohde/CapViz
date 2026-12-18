import type { Layout, PlacedNode } from '../core/types.js'
import { siblings } from './check.js'

export const center = (p: PlacedNode) => ({ x: p.x + p.width / 2, y: p.y + p.height / 2 })
function peers(l: Layout) {
  const links = new Map<string, Set<string>>()
  for (const children of siblings(l).values()) {
    const rows = new Map<number, PlacedNode[]>()
    for (const n of children) {
      if (!rows.has(n.row)) rows.set(n.row, [])
      rows.get(n.row)!.push(n)
      links.set(n.id, new Set())
    }
    for (const [r, row] of rows) {
      row.sort((a, b) => a.x - b.x)
      for (const [i, n] of row.entries()) {
        const near = links.get(n.id)!
        if (i > 0) near.add(row[i - 1].id)
        if (i < row.length - 1) near.add(row[i + 1].id)
        for (const rr of [r - 1, r + 1]) {
          const other = rows.get(rr)
          if (!other) continue
          const x = center(n).x
          const closest = other.reduce((a, b) =>
            Math.abs(x - center(a).x) <= Math.abs(x - center(b).x) ? a : b,
          )
          near.add(closest.id)
        }
      }
    }
  }
  return links
}
function region(n: PlacedNode, l: Layout) {
  const { x, y } = center(n)
  return Math.floor((3 * x) / l.width) + 3 * Math.floor((3 * y) / l.height)
}
export function percentile(xs: number[], p: number) {
  return xs.slice().sort((a, b) => a - b)[Math.ceil(xs.length * p) - 1] ?? 0
}
export function mean(values: number[]) {
  return values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)
}
export function movement(previous: Layout, current: Layout) {
  const before = new Map(previous.nodes.map((n) => [n.id, n]))
  const after = new Set(current.nodes.map((n) => n.id))
  const oldPeers = peers(previous),
    newPeers = peers(current)
  let retained = 0,
    links = 0
  const changes = current.nodes.flatMap((n) => {
    const p = before.get(n.id)
    if (!p) return []
    const from = center(p),
      to = center(n)
    for (const id of oldPeers.get(n.id) ?? [])
      if (after.has(id)) {
        links++
        if (newPeers.get(n.id)?.has(id)) retained++
      }
    const absolute = Math.hypot(to.x - from.x, to.y - from.y)
    const local = Math.hypot(
      n.localX - p.localX + (n.width - p.width) / 2,
      n.localY - p.localY + (n.height - p.height) / 2,
    )
    return [
      {
        id: n.id,
        from,
        to,
        absolute,
        local,
        changed: n.name !== p.name || n.parentId !== p.parentId,
        band: n.row !== p.row || n.parentId !== p.parentId,
        region: region(n, current) !== region(p, previous),
      },
    ]
  })
  const unaffected = changes.filter((c) => !c.changed)
  return {
    common: changes.length,
    absolute: mean(changes.map((c) => c.absolute)),
    relative: mean(changes.map((c) => c.local)),
    p95: percentile(
      unaffected.map((c) => c.absolute),
      0.95,
    ),
    neighbours: links ? retained / links : 1,
    bandChanges: changes.filter((c) => c.band).length,
    regionChanges: changes.filter((c) => c.region).length,
    changes,
  }
}
export function trajectory(layouts: Layout[]) {
  if (!layouts.length) throw new Error('Empty sequence')
  const paths = new Map<string, number>()
  return layouts.map((l, i) => {
    const step = movement(layouts[Math.max(0, i - 1)], l)
    for (const c of step.changes) paths.set(c.id, (paths.get(c.id) ?? 0) + c.absolute)
    const drift = movement(layouts[0], l)
    return {
      step: i,
      stepMovement: step.absolute,
      drift: drift.absolute,
      path: mean(drift.changes.map((c) => paths.get(c.id) ?? 0)),
      p95: step.p95,
      neighbours: step.neighbours,
      bandChanges: step.bandChanges,
      regionChanges: step.regionChanges,
    }
  })
}
