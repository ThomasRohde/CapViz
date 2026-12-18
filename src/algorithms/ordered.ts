// Ordered shelf baseline based on the September fixed-leaf reference.
// For every contiguous row try the narrowest child plans at each distinct
// height. Then minimize stacked height at sampled widths by dynamic programming.
import type { Branch } from '../core/model.js'
import { attempt, chunk, frameArea, limit, shape } from '../core/plan.js'
import type { Plan } from '../core/plan.js'
import type { Frame, SearchStats, Settings } from '../core/types.js'

interface Strip extends Frame {
  plans: Plan[]
}
export function sample<T>(xs: T[], count: number): T[] {
  if (xs.length <= count) return xs
  if (count <= 1) return xs.slice(0, count)
  return Array.from({ length: count }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (count - 1))])
}
function skyline<T extends Frame>(items: T[]) {
  let best = Infinity
  return items
    .sort((a, b) => a.width - b.width || a.height - b.height)
    .filter((p) => {
      if (p.height >= best) return false
      best = p.height
      return true
    })
}
function options(pools: Plan[][], cap: number, o: Settings, s: SearchStats) {
  const byEnd: { start: number; rows: Strip[] }[][] = [[]],
    widths = new Set<number>()
  for (let end = 1; end <= pools.length; end++) {
    const intervals: { start: number; rows: Strip[] }[] = []
    for (let start = Math.max(end - 14, 0); start < end; start++) {
      const choices = pools.slice(start, end)
      const heights = new Set(choices.flatMap((xs) => xs.map((t) => t.height)))
      const list: Strip[] = []
      for (const h of heights) {
        attempt(s, choices.length)
        let w = -o.gap,
          max = 0
        const plans: Plan[] = []
        for (const xs of choices) {
          const p = xs.find((a) => a.height <= h)
          if (!p) break
          w += p.width + o.gap
          max = Math.max(max, p.height)
          if (w > cap) break
          plans.push(p)
        }
        if (plans.length === choices.length) list.push({ width: w, height: max, plans })
      }
      const rows = skyline(list)
      s.intervals++
      for (const row of rows) widths.add(row.width)
      intervals.push({ start, rows })
    }
    byEnd.push(intervals)
  }
  const plans: Plan[][][] = []
  if (widths.size > 32) s.truncatedGroups++
  for (const width of sample(
    [...widths].sort((a, b) => a - b),
    32,
  )) {
    const heights = new Float64Array(pools.length + 1).fill(Infinity)
    heights[0] = -o.gap
    const back: { start: number; row: Strip }[] = []
    for (let end = 1; end <= pools.length; end++) {
      for (const { start, rows } of byEnd[end]) {
        attempt(s)
        if (!Number.isFinite(heights[start])) continue
        for (let i = rows.length - 1; i >= 0; i--) {
          const row = rows[i]
          if (row.width > width) continue
          const h = heights[start] + o.gap + row.height
          if (h < heights[end]) {
            heights[end] = h
            back[end] = { start, row }
          }
          break
        }
      }
    }
    if (!back[pools.length]) continue
    const result: Plan[][] = []
    for (let j = pools.length; j > 0; j = back[j].start) result.push(back[j].row.plans)
    plans.push(result.reverse())
  }
  return plans
}
export function ordered(branches: Branch[], base: Map<Branch, Plan>, o: Settings, s: SearchStats) {
  const pool = new Map<Branch, Plan[]>()
  const root = branches[0],
    top = root.children.length === 1 ? root.children[0] : root
  for (let i = branches.length - 1; i >= 0; i--) {
    const n = branches[i]
    if (!n.children.length) {
      pool.set(n, [base.get(n)!])
      continue
    }
    const children = n.children.map((c) => pool.get(c)!)
    const cap = limit(n, o) - (n.depth ? 2 * o.padding : 0)
    const candidates: Plan[] = []
    if (n.children.every((c) => !c.children.length)) {
      const flat = children.map((xs) => xs[0])
      const counts = Array.from(
        { length: Math.min(flat.length, Math.floor((cap + o.gap) / (o.leafWidth + o.gap))) },
        (_, i) => i + 1,
      )
      if (counts.length > 64) s.truncatedGroups++
      for (const k of sample(counts, 64)) {
        attempt(s, flat.length)
        candidates.push(shape(n, chunk(flat, k), o))
      }
    } else {
      if (children.length > 14) s.truncatedGroups++
      for (const rows of options(children, cap, o, s)) candidates.push(shape(n, rows, o))
      candidates.push(
        shape(
          n,
          children.map((xs) => [xs[0]]),
          o,
        ),
      )
    }
    s.candidates += candidates.length
    const sky = skyline(candidates)
    const kept = sample(sky, o.frontier)
    s.maxFrontier = Math.max(s.maxFrontier, kept.length)
    s.pruned += candidates.length - kept.length
    if (n === top) {
      const cost = (p: Plan) => (o.maxWidth ? p.height : frameArea(p, o))
      const best = sky.sort((a, b) => cost(a) - cost(b) || a.width * a.height - b.width * b.height)[0]
      s.finalists = sky.length
      s.reasons.push(
        'Minimum ' + (o.maxWidth ? 'height' : 'enclosing frame area') + ' on the ordered skyline',
      )
      return top === root ? best : shape(root, [[best]], o)
    }
    pool.set(n, kept)
  }
  return base.get(root)!
}
