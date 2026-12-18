// TypeScript rendition of the October Matched rows reference. Multi-leaf
// runs in a mixed group get a band to themselves. Only exact sizes merge.
import type { Branch } from '../core/model.js'
import { attempt, chunk, compareKeys, frameArea, limit, shape, BudgetExceeded } from '../core/plan.js'
import type { Plan } from '../core/plan.js'
import type { SearchStats, Settings } from '../core/types.js'

interface Profile {
  width: number
  height: number
  rows: Plan[][]
  spread: number
  total: number
  bands: number
  nested: number
  count: number
  pocket: number
}
interface Item extends Profile {
  solo: boolean
}
const local = (p: Profile) => [p.spread, p.total, p.bands, p.nested, p.count, p.pocket]
function distinct<T extends Profile>(plans: T[], s: SearchStats) {
  const sizes = new Map<string, T>()
  for (const p of plans) {
    const k = p.width + 'x' + p.height,
      old = sizes.get(k)
    if (!old || compareKeys(local(p), local(old)) < 0) sizes.set(k, p)
  }
  s.pruned += plans.length - sizes.size
  return [...sizes.values()].sort((a, b) => a.width - b.width || a.height - b.height)
}
const blank = { spread: 0, total: 0, bands: 0, nested: 0, count: 0, pocket: 0 }
function bands(plans: Plan[], cap: number, mixed: boolean, o: Settings, s: SearchStats) {
  const out: Item[] = []
  const max = Math.min(plans.length, Math.floor((cap + o.gap) / (o.leafWidth + o.gap)))
  for (let i = mixed ? max : 1; i <= max && i > 0; i++) {
    attempt(s, plans.length)
    const rows = chunk(plans, i)
    out.push({
      ...blank,
      rows,
      solo: mixed && plans.length > 1,
      width: i * (o.leafWidth + o.gap) - o.gap,
      height: rows.length * (o.leafHeight + o.gap) - o.gap,
      count: rows.length,
      bands: mixed ? rows.length - 1 : 0,
    })
  }
  return out
}

function compose(pools: Item[][], cap: number, o: Settings, s: SearchStats) {
  const tails: Profile[][] = []
  if (pools.length > 32) {
    s.exhausted = true
    throw new BudgetExceeded('Matched rows exceeded 32 sibling items')
  }
  for (let i = pools.length - 1; i >= 0; i--) {
    const all: Profile[] = []
    for (let end = i + 1; end <= pools.length; end++) {
      s.intervals++
      const rows: Profile[] = []
      const chosen: Item[] = []
      function visit(j: number, w: number, h: number, min: number) {
        if (j === end) {
          let nested = 0,
            bands = 0,
            pocket = 0
          for (const p of chosen) {
            nested += p.nested + p.total
            bands += p.bands
            pocket = Math.max(pocket, p.pocket, (h - p.height) * p.width)
          }
          rows.push({
            width: w,
            height: h,
            rows: chosen.length === 1 ? chosen[0].rows : [chosen.flatMap((t) => t.rows[0])],
            spread: h - min,
            total: h - min,
            nested,
            bands,
            pocket,
            count: 1,
          })
          return
        }
        for (const p of pools[j]) {
          attempt(s)
          const width = w + (j === i ? 0 : o.gap) + p.width
          if (width > cap || (p.solo && end > i + 1)) continue
          chosen.push(p)
          visit(j + 1, width, Math.max(h, p.height), Math.min(min, p.height))
          chosen.pop()
        }
      }
      visit(i, 0, 0, Infinity)
      for (const row of distinct(rows, s)) {
        if (end === pools.length) all.push(row)
        else
          for (const rest of tails[end]) {
            attempt(s)
            all.push({
              width: Math.max(row.width, rest.width),
              height: row.height + o.gap + rest.height,
              rows: [...row.rows, ...rest.rows],
              spread: Math.max(row.spread, rest.spread),
              total: row.total + rest.total,
              bands: row.bands + rest.bands,
              nested: row.nested + rest.nested,
              count: row.count + rest.count,
              pocket: Math.max(row.pocket, rest.pocket),
            })
          }
      }
    }
    tails[i] = distinct(all, s)
  }
  return tails[0]
}
export function matched(branches: Branch[], base: Map<Branch, Plan>, o: Settings, s: SearchStats): Plan {
  const root = branches[0],
    top = root.children.length === 1 ? root.children[0] : root
  if (!top.children.length) return base.get(root)!
  const groups = new Map<Branch, Item[]>()
  for (let index = branches.length - 1; index >= 0; index--) {
    const n = branches[index]
    if (!n.children.length) continue
    const pad = n.depth ? o.padding : 0,
      cap = limit(n, o) - 2 * pad
    let bodies: Profile[]
    if (n.children.every((c) => !c.children.length))
      bodies = bands(
        n.children.map((c) => base.get(c)!),
        cap,
        false,
        o,
        s,
      )
    else {
      const pools: Item[][] = []
      for (let j = 0; j < n.children.length; ) {
        const c = n.children[j]
        if (c.children.length) {
          pools.push(groups.get(c)!)
          j++
          continue
        }
        const run: Plan[] = []
        while (j < n.children.length && !n.children[j].children.length) run.push(base.get(n.children[j++])!)
        pools.push(bands(run, cap, true, o, s))
      }
      bodies = compose(pools, cap, o, s)
    }
    const profiles = distinct(
      bodies.map((b) => {
        const plan = shape(n, b.rows, o)
        plan.offsets = b.rows.map((r) =>
          r.every((p) => !p.rows.length) ? (b.width - r.length * (o.leafWidth + o.gap) + o.gap) / 2 : 0,
        )
        return { ...b, width: plan.width, height: plan.height, rows: [[plan]], solo: false }
      }),
      s,
    )
    s.candidates += profiles.length
    s.maxFrontier = Math.max(s.maxFrontier, profiles.length)
    if (n !== top) {
      groups.set(n, profiles)
      continue
    }
    const objective = (p: Profile) => (o.maxWidth ? p.height : frameArea(p, o))
    const min = profiles.reduce((m, p) => Math.min(m, objective(p)), Infinity)
    const cutoff = o.maxWidth ? min + o.leafHeight + o.gap : min * 1.1
    const finals = profiles.filter((p) => objective(p) <= cutoff)
    const key = (p: Profile) => [
      p.spread,
      p.total,
      p.bands,
      o.maxWidth ? p.height : objective(p),
      p.width * p.height,
      p.nested,
      p.pocket,
    ]
    finals.sort((a, b) => compareKeys(key(a), key(b)))
    s.retainedSizes = profiles.length
    s.finalists = finals.length
    s.reasons.push(
      o.maxWidth
        ? 'Matched rows within one leaf pitch of shortest'
        : 'Frame adaptation of Matched rows within 10% of best enclosing area',
    )
    const winner = finals[0].rows[0][0]
    return n === root ? winner : shape(root, [[winner]], o)
  }
  return base.get(root)!
}
