import type { Branch } from '../core/model.js'
import type { Plan } from '../core/plan.js'
import { adaptive, attempt, chunk, compareKeys, frameArea, limit, repairing, shape } from '../core/plan.js'
import type { Frame, PlacedNode, SearchStats, Settings } from '../core/types.js'
import { labelFor } from '../core/text.js'
import { ordered, sample } from './ordered.js'

/** One potential horizontal band. Shapes contain shared child references, not copied geometry. */
interface Row extends Frame {
  items: Plan[]
  low: number
  ink: number
  nested: number
  invalid: number
  score: number
}
interface Body extends Frame {
  rows: Plan[][]
  ink: number
  single: number
  worst: number
  mismatch: number
  nested: number
  invalid: number
  score: number
}
interface Alternative extends Frame {
  plan: Plan
  score: number
  invalid: number
  worst: number
  mismatch: number
  single: number
  ragged: number
  nested: number
  areaLoss: number
  prior: boolean
  splits: number
  voidArea: number
}
interface Search {
  o: Settings
  s: SearchStats
  old: Map<string, PlacedNode>
  top: Branch
  lookup: WeakMap<Plan, Alternative>
  text: Map<Branch, Map<number, boolean>>
}
const area = (p: Frame) => p.width * p.height
const emptyRow: Row = {
  items: [],
  width: 0,
  height: 0,
  ink: 0,
  nested: 0,
  low: Infinity,
  invalid: 0,
  score: 0,
}
const emptyBody: Body = {
  width: 0,
  height: 0,
  rows: [],
  ink: 0,
  single: 0,
  worst: 0,
  mismatch: 0,
  nested: 0,
  invalid: 0,
  score: 0,
}
const sizeKey = (a: Frame) => a.width + ',' + a.height

// Two distinct steps. Deduplicate equivalent geometry with the internal
// rhythm comparison, then reserve space for diverse exterior shapes and
// neighbour requests. Dominance on dimensions is deliberately insufficient.
function retain<T extends Frame & { score: number; invalid: number }>(
  xs: T[],
  count: number,
  ctx: Search,
  heights: number[] = [],
  fixed: T[] = [],
  top = false,
) {
  const { o, s } = ctx
  const sizes = new Map<string, T>()
  for (const x of xs) {
    const key = sizeKey(x),
      prev = sizes.get(key)
    if (!prev || x.invalid < prev.invalid || (x.invalid === prev.invalid && x.score < prev.score))
      sizes.set(key, x)
  }
  const list = Array.from(sizes.values())
  const keep = new Set<T>()
  for (const f of fixed) if (keep.size < count) keep.add(f)
  if (list.length + keep.size <= count) {
    list.forEach((x) => keep.add(x))
  } else {
    const cmp = (a: T, b: T) => a.invalid - b.invalid || a.score - b.score || area(a) - area(b)
    const width = list.slice().sort((a, b) => a.width - b.width || a.height - b.height || cmp(a, b))
    const height = list.slice().sort((a, b) => a.height - b.height || a.width - b.width || cmp(a, b))
    keep.add(width[0])
    keep.add(height[0])
    const fit = (x: T) => (top ? (o.maxWidth ? x.height : frameArea(x, o)) : area(x))
    const efficient = list.slice().sort((a, b) => a.invalid - b.invalid || fit(a) - fit(b) || cmp(a, b))
    keep.add(efficient[0])
    const budget = Math.floor(count / 3)
    for (const h of heights) {
      if (keep.size >= Math.min(count, budget + 3 + fixed.length)) break
      // The closest height on either side need not be Pareto-optimal.
      let lo: T | undefined, hi: T | undefined
      for (const x of height) {
        if (x.height <= h && (!lo || x.height > lo.height)) lo = x
        if (x.height >= h) {
          hi = x
          break
        }
      }
      for (const p of [lo, hi])
        if (p && keep.size < count && !keep.has(p)) {
          keep.add(p)
          s.heightMatches++
        }
    }
    const aspects = list.slice().sort((a, b) => a.width / a.height - b.width / b.height || cmp(a, b))
    const quality = list.slice().sort(cmp)
    const diverse = sample(aspects, Math.max(3, Math.floor(count * 0.45)))
    for (let i = 0; i < list.length && keep.size < count; i++) {
      for (const x of [diverse[i], efficient[i], quality[i]]) if (x && keep.size < count) keep.add(x)
    }
  }
  const result = [...keep].slice(0, count)
  s.pruned += Math.max(0, xs.length - result.length)
  return result
}

function rowWith(r: Row, c: Alternative, ctx: Search): Row {
  const { o } = ctx
  const width = r.width + c.width + (r.items.length ? o.gap : 0)
  const height = Math.max(r.height, c.height),
    low = Math.min(r.low, c.height)
  const ink = r.ink + area(c),
    nested = r.nested + c.score
  const score =
    (height - low) / height + (1 - ink / (width * height)) + (0.3 * nested) / (r.items.length + 1)
  return {
    width,
    height,
    low,
    ink,
    nested,
    invalid: r.invalid + c.invalid,
    items: [...r.items, c.plan],
    score,
  }
}
function append(b: Body, r: Row, n: number, ctx: Search): Body {
  const { o } = ctx
  const width = Math.max(b.width, r.width),
    height = b.height + r.height + (b.rows.length ? o.gap : 0)
  const ink = b.ink + r.ink,
    single = b.single + Number(n >= 4 && r.items.length === 1)
  const worst = Math.max(b.worst, r.height - r.low),
    mismatch = b.mismatch + r.height - r.low
  const nested = b.nested + r.nested
  const score =
    1 - ink / (width * height) + 0.1 * single + (0.55 * (mismatch + worst)) / height + (0.4 * nested) / n
  return {
    rows: [...b.rows, r.items],
    width,
    height,
    ink,
    single,
    worst,
    mismatch,
    nested,
    score,
    invalid: b.invalid + r.invalid,
  }
}
function textFits(n: Branch, p: Frame, ctx: Search) {
  if (!n.depth) return true
  let map = ctx.text.get(n)
  if (!map) ctx.text.set(n, (map = new Map()))
  if (!map.has(p.width))
    map.set(p.width, labelFor(n.name, p.width, p.height, !n.children.length, ctx.o).fits)
  return map.get(p.width)!
}
function describe(plan: Plan, ctx: Search, prior = false): Alternative {
  const { node, rows, width, height } = plan
  const n = node.children.length
  let b = emptyBody
  const widths: number[] = []
  let splits = 0,
    voidArea = 0
  for (const row of rows) {
    let r = emptyRow
    for (const child of row) {
      const alt = ctx.lookup.get(child)!
      splits += alt.splits
      voidArea += alt.voidArea
      r = rowWith(r, alt, ctx)
    }
    b = append(b, r, n, ctx)
    widths.push(r.width)
  }
  const mean = widths.reduce((x, y) => x + y, 0) / Math.max(1, widths.length)
  const ragged = n ? widths.reduce((sum, w) => sum + Math.abs(w - mean), 0) / (b.width * rows.length) : 0
  const areaLoss = n ? 1 - b.ink / (b.width * b.height) : 0
  if (ctx.o.revision !== 'initial') {
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].every((p) => !p.rows.length) && rows[i - 1].every((p) => !p.rows.length)) {
        if (widths[i] + widths[i - 1] + ctx.o.gap <= b.width || widths[i] > widths[i - 1]) splits++
      }
    }
  }
  const score = b.score + ragged * 0.8 + (splits ? 0.6 : 0)
  voidArea += b.width * b.height - b.ink
  const alt = {
    plan,
    width,
    height,
    invalid: b.invalid + Number(!textFits(node, plan, ctx)),
    worst: b.worst,
    mismatch: b.mismatch,
    single: b.single,
    ragged,
    nested: b.nested,
    areaLoss,
    score,
    prior,
    splits,
    voidArea,
  }
  ctx.lookup.set(plan, alt)
  return alt
}

function chooseChildren(node: Branch, pools: Alternative[][], ctx: Search) {
  const { o, s, old } = ctx
  return pools.map((pool, i) => {
    const child = node.children[i]
    if (!child.children.length) return pool
    const targets: number[] = []
    const prior = old.get(child.id)
    if (prior) targets.push(prior.height)
    if (o.neighbourRetention) {
      const peers = [pools[i - 1], pools[i + 1]]
        .filter(Boolean)
        .map((xs) => xs.slice().sort((a, b) => area(a) - area(b) || a.score - b.score))
      for (let j = 0; j < 4; j++)
        for (const p of peers) if (p[j] && !targets.includes(p[j].height)) targets.push(p[j].height)
    }
    const result = retain(pool, o.frontier, ctx, targets, pool.filter((a) => a.prior).slice(0, 1))
    s.maxFrontier = Math.max(s.maxFrontier, result.length)
    if (s.decisions.length < 256)
      s.decisions.push({
        id: child.id,
        generated: pool.length,
        kept: result.length,
        requestedHeights: targets,
        retainedHeights: result.map((x) => x.height),
      })
    return result
  })
}

function rowSearch(node: Branch, pools: Alternative[][], cap: number, ctx: Search) {
  const { s, o } = ctx
  const n = pools.length,
    top = node === ctx.top
  const maxBeam = Math.min(32, o.frontier + 4)
  // One DP prefix per end position. Row search extends backwards across
  // contiguous intervals. Retain at most maxBeam states between extensions.
  const prefix: Body[][] = [[emptyBody]]
  const last: Body[] = []
  for (let end = 1; end <= n; end++) {
    const candidates: Body[] = []
    let rows: Row[] = [emptyRow]
    for (let start = end - 1; start >= Math.max(0, end - 14); start--) {
      const expanded: Row[] = []
      s.intervals++
      for (const r of rows)
        for (const alt of pools[start]) {
          attempt(s)
          if (r.width + alt.width + (r.items.length ? o.gap : 0) <= cap) expanded.push(rowWith(r, alt, ctx))
        }
      if (!expanded.length) break
      rows = retain(expanded, maxBeam, ctx)
      s.maxBeam = Math.max(s.maxBeam, rows.length)
      for (const prev of prefix[start])
        for (const row of rows) {
          attempt(s)
          candidates.push(append(prev, row, n, ctx))
        }
    }
    if (end === n) {
      const final = retain(
        candidates,
        top ? Math.max(96, o.frontier * 4) : o.frontier * 3,
        ctx,
        [],
        [],
        top,
      )
      last.push(...final)
    } else {
      const next = retain(candidates, maxBeam, ctx, [], [], top)
      s.maxBeam = Math.max(s.maxBeam, next.length)
      prefix.push(next)
    }
  }
  return last.map((b) =>
    shape(
      node,
      b.rows.map((r) => r.slice().reverse()),
      o,
    ),
  )
}
function flatSearch(node: Branch, pools: Alternative[][], cap: number, ctx: Search) {
  const { o, s } = ctx
  const items = pools.map((xs) => xs[0].plan)
  const max = Math.min(items.length, Math.floor((cap + o.gap) / (o.leafWidth + o.gap)))
  const counts = sample(
    Array.from({ length: max }, (_, i) => i + 1),
    64,
  )
  if (counts.length < max) s.truncatedGroups++
  const seen = new Set<string>(),
    result: Plan[] = []
  for (const k of counts) {
    const nr = Math.ceil(items.length / k),
      avg = Math.floor(items.length / nr),
      extra = items.length % nr
    for (const even of [true, false]) {
      const key = even ? 'e' + nr : 'c' + k
      if (seen.has(key) || (!even && items.length % k === 0)) continue
      seen.add(key)
      attempt(s, items.length)
      const rows: Plan[][] = []
      for (let j = 0, start = 0; j < nr; j++) {
        const len = even ? avg + Number(j < extra) : k
        rows.push(items.slice(start, start + len))
        start += len
      }
      result.push(shape(node, rows, o))
    }
  }
  return result
}

function previousPlan(n: Branch, pools: Alternative[][], cap: number, ctx: Search) {
  const { old, o } = ctx
  if (!old.size || !n.children.some((c) => old.get(c.id)?.parentId === c.parentId)) return
  const rows: Plan[][] = []
  let w = 0,
    last = -1
  for (const [i, c] of n.children.entries()) {
    const prev = old.get(c.id),
      xs = pools[i]
    const distance = (a: Alternative) =>
      prev ? Math.abs(prev.width - a.width) + Math.abs(prev.height - a.height) : a.score
    const alt = xs.reduce((a, b) =>
      distance(a) < distance(b) || (distance(a) === distance(b) && a.prior) ? a : b,
    )
    const index = prev && prev.parentId === c.parentId ? prev.row : last
    if (!rows.length || index > last || w + o.gap + alt.width > cap) {
      rows.push([])
      w = -o.gap
    }
    rows[rows.length - 1].push(alt.plan)
    w += alt.width + o.gap
    last = index
  }
  return shape(n, rows, o)
}
// Repair a single member without moving any other row boundary. A candidate
// at the old width can trade some height for a large reduction in movement.
function repairs(prior: Plan, pools: Alternative[][], ctx: Search) {
  const { o, s } = ctx
  const plans: Plan[] = []
  if (pools.length > 24) return plans
  let index = 0
  for (const [j, row] of prior.rows.entries())
    for (const [i, p] of row.entries()) {
      const xs = pools[index++]
      if (!p.rows.length) continue
      const priorWidth = p.width
      const sorted = xs
        .filter((a) => a.plan !== p)
        .sort(
          (a, b) =>
            a.invalid - b.invalid ||
            Number(a.width !== priorWidth) - Number(b.width !== priorWidth) ||
            Math.abs(a.height - p.height) - Math.abs(b.height - p.height) ||
            a.score - b.score,
        )
      const options = new Set([
        ...sorted.slice(0, 3),
        ...sample(
          sorted.slice().sort((a, b) => a.width - b.width),
          4,
        ),
      ])
      for (const a of options) {
        attempt(s, pools.length)
        const rows = prior.rows.slice()
        rows[j] = row.slice()
        rows[j][i] = a.plan
        const plan = shape(prior.node, rows, o)
        if (plan.width <= limit(prior.node, o)) plans.push(plan)
      }
    }
  return plans
}
// Ask sibling subtrees for a common width vocabulary. Complete columns can
// differ in width, but each column can repeat its own interior boundary.
function sharedColumns(n: Branch, pools: Alternative[][], ctx: Search) {
  const { o, s } = ctx
  const result: Plan[] = []
  const size = pools.length
  const byWidth = pools.map((pool) => {
    const sorted = pool
      .slice()
      .sort(
        (a, b) => a.invalid - b.invalid || a.splits - b.splits || a.height - b.height || a.score - b.score,
      )
    const options = new Map<number, Alternative>()
    for (const a of sorted) if (!options.has(a.width)) options.set(a.width, a)
    return options
  })
  for (let columns = 2; columns <= Math.min(10, size); columns++) {
    if (size % columns) continue
    const domains = Array.from({ length: columns }, (_, c) => {
      let common = [...byWidth[c].keys()]
      for (let j = c + columns; j < size; j += columns) common = common.filter((w) => byWidth[j].has(w))
      return common.sort((a, b) => a - b)
    })
    if (domains.some((d) => !d.length)) continue
    const emit = (widths: number[]) => {
      attempt(s, size)
      const ps = byWidth.map((options, i) => options.get(widths[i % columns])!.plan)
      const p = shape(n, chunk(ps, columns), o)
      if (p.width <= limit(n, o)) result.push(p)
    }
    const common = domains[0].filter((w) => domains.every((d) => d.includes(w)))
    for (const w of common) emit(domains.map(() => w))
    if (columns <= 4) {
      const sampleCount = columns === 4 ? 3 : 5
      let tuples: number[][] = [[]]
      for (const widths of domains)
        tuples = tuples.flatMap((xs) => sample(widths, sampleCount).map((w) => [...xs, w]))
      for (const widths of tuples) if (new Set(widths).size > 1) emit(widths)
    }
  }
  return result
}
function guideCost(a: Alternative, o: Settings) {
  const { rows } = a.plan
  const counts = rows.map((r) => r.length)
  let shared = 0,
    checks = 0,
    worst = 0,
    total = 0
  let prev = new Set<number>()
  const widths = new Set<number>()
  for (const row of rows) {
    const edges = new Set<number>()
    let x = 0
    const high = Math.max(...row.map((c) => c.height)),
      low = Math.min(...row.map((c) => c.height))
    worst = Math.max(worst, (high - low) / high)
    for (const p of row) {
      widths.add(p.width)
      total++
      edges.add(x)
      edges.add(x + p.width)
      x += p.width + o.gap
    }
    if (prev.size) {
      checks += Math.max(prev.size, edges.size)
      for (const edge of edges) if (prev.has(edge)) shared++
    }
    prev = edges
  }
  const discontinuity = checks ? 1 - shared / checks : 0
  const strip = rows.length === 1 && total >= 5 ? Math.min(1, worst * 2) : 0
  const bandImbalance = (Math.max(...counts) - Math.min(...counts)) / Math.max(...counts)
  return (
    0.52 * worst +
    0.56 * a.areaLoss +
    0.36 * a.ragged +
    0.22 * discontinuity +
    0.32 * bandImbalance +
    0.19 * strip +
    (0.14 * (widths.size - 1)) / total +
    (0.25 * a.nested) / total +
    0.16 * a.single
  )
}
function build(n: Branch, pools: Alternative[][], base: Plan, ctx: Search) {
  const { s, o } = ctx
  if (!pools.length) return [describe(base, ctx)]
  const cap = limit(n, o) - (n.depth ? 2 * o.padding : 0)
  const generated = [base]
  const prior = previousPlan(n, pools, cap, ctx)
  if (prior) {
    generated.push(prior)
    s.priorCandidates++
  }
  if (n.children.every((x) => !x.children.length)) generated.push(...flatSearch(n, pools, cap, ctx))
  else if (n.children.length > 36) {
    // Wide mixed levels use the independent balanced partition.
    s.truncatedGroups++
  } else {
    if (n.children.length > 14) s.truncatedGroups++
    generated.push(...rowSearch(n, pools, cap, ctx))
  }
  s.candidates += generated.length
  return generated.map((p) => describe(p, ctx, p === prior))
}

export function search(
  branches: Branch[],
  base: Map<Branch, Plan>,
  o: Settings,
  s: SearchStats,
  old: Map<string, PlacedNode>,
) {
  const root = branches[0],
    top = root.children.length === 1 ? root.children[0] : root
  // The best compact ordered composition remains a complete incumbent, even
  // if distributed local scoring discarded its child combinations.
  const seed = ordered(branches, base, o, s)
  const seedByNode = new Map<Branch, Plan>()
  const stack = [seed]
  while (stack.length) {
    const plan = stack.pop()!
    seedByNode.set(plan.node, plan)
    for (const row of plan.rows) for (const child of row) stack.push(child)
  }
  const ctx: Search = { o, s, old, top, lookup: new WeakMap(), text: new Map() }
  const raw = new Map<Branch, Alternative[]>()
  for (let i = branches.length - 1; i >= 0; i--) {
    const n = branches[i]
    const pools = chooseChildren(
      n,
      n.children.map((child) => raw.get(child)!),
      ctx,
    )
    const candidates = build(n, pools, base.get(n)!, ctx)
    const incumbent = seedByNode.get(n)!
    if (incumbent !== base.get(n)) {
      candidates.push(describe(incumbent, ctx))
      s.candidates++
    }
    if (n === top) {
      const useGuides =
        !['initial', 'cohesion'].includes(o.revision) &&
        pools.length >= 4 &&
        pools.length <= 24 &&
        n.children.every((c) => c.children.length)
      const incumbentCount = candidates.length
      if (useGuides) {
        const aligned = sharedColumns(n, pools, ctx)
        s.candidates += aligned.length
        for (const plan of aligned) candidates.push(describe(plan, ctx))
      }
      const cost = (a: Frame) => (o.maxWidth ? a.height : frameArea(a, o))
      const errors = Math.min(...candidates.map((x) => x.invalid))
      const valid = candidates.filter((x) => x.invalid === errors)
      const min = Math.min(...valid.map(cost))
      const cutoff = o.maxWidth ? min + o.leafHeight + o.gap : min * (useGuides ? 1.2 : 1.1)
      let finals = valid.filter((x) => cost(x) <= cutoff)
      const originalKey = (a: Alternative) => [
        a.prior ? 0 : 1,
        a.splits,
        a.single,
        a.worst,
        a.mismatch,
        a.ragged,
        a.nested,
        a.areaLoss,
        cost(a),
        area(a),
      ]
      if (useGuides && o.revision !== 'guidesTrial') {
        const incumbents = candidates.slice(0, incumbentCount).filter((a) => a.invalid === errors)
        const baseline = Math.min(...incumbents.map(cost))
        const acceptable = incumbents.filter(
          (a) => cost(a) <= (o.maxWidth ? baseline + o.leafHeight + o.gap : baseline * 1.1),
        )
        acceptable.sort((a, b) => compareKeys(originalKey(a), originalKey(b)))
        const ref = acceptable[0]
        // Keep a strongly aligned silhouette. A shared column is little help
        // if it opens a much larger hole below a shorter domain.
        if (ref) {
          const safe = finals.filter(
            (a) =>
              a.worst <= ref.worst + (o.leafHeight + o.gap) * 0.5 && a.areaLoss <= ref.areaLoss + 0.045,
          )
          if (safe.length) {
            s.reasons.push(
              'Excluded ' +
                (finals.length - safe.length) +
                ' plans with worse row steps or larger gaps than the compact incumbent',
            )
            finals = safe
          }
        }
      }
      s.retainedSizes = new Set(candidates.map(sizeKey)).size
      s.finalists = finals.length
      s.reasons.push(
        'Retained ' +
          finals.length +
          ' candidates within ' +
          (o.maxWidth
            ? 'one leaf pitch of minimum height'
            : (useGuides ? '20%' : '10%') + ' of minimum frame area'),
      )
      const key = (a: Alternative) => [
        a.prior ? 0 : 1,
        a.splits,
        useGuides ? Math.round((guideCost(a, o) + 0.55 * (cost(a) / min - 1)) * 100) : 0,
        ...originalKey(a).slice(2),
      ]
      if (useGuides)
        s.reasons.push('Compared repeated boundaries across root rows and changes of domain width')
      finals.sort((a, b) => compareKeys(key(a), key(b)))
      // Try fitting a different domain shape into each retained band of
      // the leading plan before adding empty space. The original contender
      // stays first and the existing frame and label limits still apply.
      if (adaptive(o) && !old.size && pools.some((xs) => xs.length > 1)) {
        const head = finals[0]
        const extra = repairs(head.plan, pools, ctx)
        s.candidates += extra.length
        s.retainedSizes = new Set([...candidates, ...extra].map(sizeKey)).size
        for (const plan of extra) {
          if (cost(plan) > cost(head)) continue
          const a = describe(plan, ctx)
          if (
            a.invalid === errors &&
            a.splits <= head.splits &&
            a.voidArea <= head.voidArea + 0.045 * area(head) &&
            a.worst <= head.worst + (o.leafHeight + o.gap) * 0.5
          )
            finals.push(a)
        }
        s.reasons.push(
          'Admitted ' + (finals.length - s.finalists) + ' local shape substitutions under the frame limit',
        )
        s.finalists = finals.length
      }
      const prior = candidates.find((a) => a.prior)
      if (prior && repairing(o)) {
        const repaired = repairs(prior.plan, pools, ctx)
        // Appending a new group to the final band can displace an entire
        // map. Also try wrapping the tail while retaining the other rows.
        if (adaptive(o) && pools.length <= 24) {
          const rows = prior.plan.rows,
            last = rows.at(-1)!
          if (last.some((c) => !old.has(c.node.id) && c.rows.length)) {
            for (let i = last.length - 1; i > 0; i--) {
              attempt(s, pools.length)
              repaired.push(shape(n, [...rows.slice(0, -1), last.slice(0, i), last.slice(i)], o))
            }
          }
        }
        const compact = finals[0]
        const pitch = o.leafHeight + o.gap
        const allowance = o.maxWidth ? min + pitch : min * 1.28
        const alternatives = [prior, ...repaired.map((plan) => describe(plan, ctx))]
        s.candidates += repaired.length
        const near = alternatives.filter(
          (a) =>
            !finals.includes(a) &&
            a.invalid === errors &&
            cost(a) <= allowance &&
            a.worst <= compact.worst + 1.5 * pitch &&
            a.areaLoss <= compact.areaLoss + 0.09 &&
            a.splits <= compact.splits + 1 &&
            a.voidArea <= compact.voidArea + 0.06 * area(compact),
        )
        near.sort((a, b) => compareKeys(key(a), key(b)))
        finals.push(...near)
        s.finalists = finals.length
        s.retainedSizes = new Set([...candidates, ...alternatives].map(sizeKey)).size
        s.reasons.push(
          'Retained ' +
            near.length +
            ' extra previous-row plans under a ' +
            (o.maxWidth ? 'one-pitch height' : '28% frame area') +
            ' limit',
        )
      }
      // Reserve all projection visits before centring shared subplans.
      // A late budget failure must still return the untouched balanced plan.
      if (adaptive(o)) attempt(s, branches.length * finals.length)
      if (o.revision !== 'initial') {
        s.reasons.push('Avoided unnecessary leaf row breaks and centred incomplete leaf bands')
        for (const { plan } of finals) centerBands(plan, o)
      }
      return finals.map((alt) => ({
        plan: top === root ? alt.plan : shape(root, [[alt.plan]], o),
        prior: alt.prior,
        splits: alt.splits,
      }))
    }
    raw.set(n, candidates)
  }
  throw new Error('Empty forest')
}
function centerBands(root: Plan, o: Settings) {
  const queue = [root]
  while (queue.length) {
    const p = queue.pop()!
    const available = p.width - (p.node.depth ? 2 * o.padding : 0)
    p.offsets = p.rows.map((row) => {
      for (const c of row) if (c.rows.length) queue.push(c)
      return row.every((c) => !c.rows.length)
        ? (available - row.length * (o.leafWidth + o.gap) + o.gap) / 2
        : 0
    })
  }
}
