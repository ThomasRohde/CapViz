import { limit, shape } from '../core/plan.js'
import type { Plan } from '../core/plan.js'
import type { Branch } from '../core/model.js'
import { LayoutError } from '../core/types.js'
import type { Settings, SearchStats } from '../core/types.js'

// Ordered line breaking with a soft target width. The maximum width is always hard.
function partition(items: Plan[], target: number, cap: number, gap: number) {
  const count = items.length
  const cost = new Float64Array(count + 1).fill(Infinity),
    prev = new Int32Array(count + 1)
  cost[0] = 0
  for (let end = 1; end <= count; end++) {
    let w = -gap,
      h = 0,
      area = 0
    for (let j = end - 1; j >= 0 && j >= end - 128; j--) {
      const p = items[j]
      w += p.width + gap
      if (w > cap) break
      h = Math.max(h, p.height)
      area += p.width * p.height
      const c =
        cost[j] +
        ((w - target) / target) ** 2 +
        (1 - area / (w * h)) * 0.42 +
        (j === end - 1 && count > 3 ? 0.45 : 0) +
        0.1
      if (c < cost[end]) {
        cost[end] = c
        prev[end] = j
      }
    }
  }
  const out: Plan[][] = []
  for (let i = count; i > 0; i = prev[i]) out.push(items.slice(prev[i], i))
  return out.reverse()
}
export function balanced(branches: Branch[], o: Settings, s: SearchStats) {
  const plans = new Map<Branch, Plan>()
  for (let i = branches.length - 1; i >= 0; i--) {
    const n = branches[i],
      top = i === 0 || (n.depth === 1 && branches[0].children.length === 1)
    const children = n.children.map((c) => plans.get(c)!)
    const cap = limit(n, o) - (n.depth ? 2 * o.padding : 0)
    let best: Plan | undefined,
      score = Infinity
    if (children.length <= 1) best = shape(n, children.length ? [children] : [], o)
    else {
      const area = children.reduce((sum, c) => sum + c.width * c.height, 0)
      const aspect = top ? o.frame.width / o.frame.height : 1.35
      const widest = children.reduce((w, c) => Math.max(w, c.width), 0)
      const ideal = Math.sqrt(area * aspect)
      const targets = new Set(
        [0.68, 0.82, 1, 1.12, 1.32, 1.6, 2].map((f) => Math.min(cap, Math.max(widest, ideal * f))),
      )
      if (Number.isFinite(cap)) targets.add(cap)
      for (const t of targets) {
        const p = shape(n, partition(children, t, cap, o.gap), o)
        const v =
          (top && o.maxWidth
            ? p.height / Math.sqrt(area)
            : Math.abs(Math.log(p.width / p.height / aspect))) +
          0.55 * (1 - area / (p.width * p.height))
        if (v < score) {
          score = v
          best = p
        }
        s.candidates++
      }
    }
    if (!best || best.width > limit(n, o))
      throw new LayoutError(
        'width-infeasible',
        'The width cannot contain a leaf and all ancestor margins',
        n.id,
      )
    plans.set(n, best)
  }
  s.maxFrontier = 1
  s.finalists = 1
  return plans
}
