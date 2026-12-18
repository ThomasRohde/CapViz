import { hierarchy, settings } from './model.js'
import { labelFor } from './text.js'
import { flush, repairing, stats } from './plan.js'
import type { Plan } from './plan.js'
import { LayoutError } from './types.js'
import type { Input, Options, Layout, Settings, SearchStats, PlacedNode, Diagnostic } from './types.js'
import { balanced } from '../algorithms/balanced.js'
import { ordered } from '../algorithms/ordered.js'
import { matched } from '../algorithms/matched.js'
import { search } from '../algorithms/frontier.js'
import { BudgetExceeded } from './plan.js'

interface Cursor {
  p: Plan
  x: number
  y: number
  localX: number
  localY: number
  row: number
}
function walk(root: Plan, o: Settings, visit: (pos: Cursor) => void) {
  const stack = [{ p: root, x: 0, y: 0, localX: 0, localY: 0, row: 0 }]
  while (stack.length) {
    const pos = stack.pop()!
    const { p, x, y } = pos
    const { node: n, rows } = p
    if (n.depth) visit(pos)
    const pad = n.depth ? o.padding : 0
    let top = n.depth ? pad + o.titleHeight : 0
    const start = stack.length
    for (const [index, r] of rows.entries()) {
      let left = pad + (p.offsets?.[index] ?? 0),
        h = 0
      for (const child of r) {
        stack.push({ p: child, x: x + left, y: y + top, localX: left, localY: top, row: index })
        left += child.width + o.gap
        h = Math.max(h, child.height)
      }
      top += h + o.gap
    }
    for (let i = start, j = stack.length - 1; i < j; i++, j--) [stack[i], stack[j]] = [stack[j], stack[i]]
  }
}
/** Stretch containers, never leaves, so that the groups of a row share one
 * height and every row that holds a group spans its parent. The search result
 * keeps its rows and order. Extra height stays below the content of a box.
 * Leaf-only rows keep their centred position inside the wider parent. */
export function justify(root: Plan, o: Settings): Plan {
  const box = (p: Plan, width: number, height: number): Plan => ({
    node: p.node,
    rows: p.rows,
    offsets: p.offsets,
    width,
    height,
    fit: { width: p.width, height: p.height },
  })
  const top = box(root, root.width, root.height)
  const stack = [top]
  while (stack.length) {
    const p = stack.pop()!
    const pad = p.node.depth ? o.padding : 0
    const inner = p.width - 2 * pad
    const shift = Math.floor((p.width - p.fit!.width) / 2)
    const offsets: number[] = []
    p.rows = p.rows.map((row, index) => {
      let used = -o.gap,
        height = 0,
        groups = 0,
        total = 0
      for (const c of row) {
        used += c.width + o.gap
        height = Math.max(height, c.height)
        if (c.rows.length) {
          groups++
          total += c.width
        }
      }
      if (!groups) {
        offsets.push((p.offsets?.[index] ?? 0) + shift)
        return row
      }
      offsets.push(0)
      const slack = inner - used
      let left = slack
      return row.map((c) => {
        if (!c.rows.length) return c
        const share = --groups ? Math.min(left, Math.round((slack * c.width) / total)) : left
        left -= share
        const child = box(c, c.width + share, height)
        stack.push(child)
        return child
      })
    })
    p.offsets = offsets
  }
  return top
}
export function place(root: Plan, o: Settings, s: SearchStats): Layout {
  const nodes: PlacedNode[] = [],
    diagnostics: Diagnostic[] = []
  walk(root, o, ({ p, x, y, localX, localY, row }) => {
    const { node: n, width, height } = p
    const leaf = !p.rows.length
    const label = labelFor(n.name, width, height, leaf, o)
    if (!label.fits)
      diagnostics.push({
        id: n.id,
        code: leaf ? 'label-overflow' : 'title-overflow',
        severity: 'error',
        message:
          n.name +
          ' needs ' +
          (label.lines.length * label.lineHeight + 4) +
          ' px height and ' +
          (label.widths.reduce((x, v) => Math.max(x, v), 0) + 12) +
          ' px width for this wrap',
      })
    nodes.push({
      id: n.id,
      name: n.name,
      parentId: n.parentId,
      leaf,
      collapsed: n.collapsed,
      depth: n.depth,
      x,
      y,
      width,
      height,
      localX,
      localY,
      row,
      label,
      ...(p.fit && (p.fit.width !== width || p.fit.height !== height) ? { fit: p.fit } : {}),
    })
  })
  return {
    version: 1,
    name: root.node.name,
    width: root.width,
    height: root.height,
    nodes,
    options: o,
    diagnostics,
    stats: s,
  }
}
export function layout(input: Input, options: Options = {}): Layout {
  const o = settings(options)
  const { root, branches } = hierarchy(input, o)
  const s = stats()
  s.searchLimit = o.budget
  const base = balanced(branches, o, s)
  let p = base.get(root)!
  try {
    switch (o.algorithm) {
      case 'balanced':
        s.reasons.push('Balanced ordered rows')
        break
      case 'matched':
        p = matched(branches, base, o, s)
        break
      case 'ordered':
        p = ordered(branches, base, o, s)
        break
      case 'capviz': {
        const old = new Map<string, PlacedNode>(),
          sized = new Map<string, PlacedNode>()
        if (options.previous !== undefined) {
          if (!Array.isArray(options.previous?.nodes))
            throw new LayoutError('invalid-previous', 'Expected previous layout nodes')
          for (const q of options.previous.nodes) {
            if (
              !q ||
              typeof q.id !== 'string' ||
              !q.id.trim() ||
              old.has(q.id) ||
              ![q.x, q.y, q.width, q.height, q.localX, q.localY].every(
                (value) => Number.isFinite(value) && value >= 0,
              ) ||
              q.width <= 0 ||
              q.height <= 0 ||
              !Number.isSafeInteger(q.row) ||
              q.row < 0
            )
              throw new LayoutError('invalid-previous', 'Malformed prior bounds')
            old.set(q.id, q)
            const fit = q.fit
            sized.set(
              q.id,
              fit && [fit.width, fit.height].every((v) => Number.isFinite(v) && v > 0)
                ? { ...q, width: fit.width, height: fit.height }
                : q,
            )
          }
        }
        const finals = search(branches, base, o, s, sized)
        if (old.size) {
          const continuity = finals.map(({ plan, prior }) => {
            const motion: number[] = []
            let changed = 0,
              sum = 0
            walk(flush(o) ? justify(plan, o) : plan, o, ({ x, y, row, p: q }) => {
              const prev = old.get(q.node.id)
              if (!prev || prev.parentId !== q.node.parentId || prev.name !== q.node.name) return
              if (q.node.depth <= 2 && row !== prev.row) changed++
              const d = Math.hypot(
                x - prev.x + (q.width - prev.width) / 2,
                y - prev.y + (q.height - prev.height) / 2,
              )
              motion.push(d)
              sum += d
            })
            motion.sort((a, b) => a - b)
            const p95 = motion[Math.ceil(motion.length * 0.95) - 1] ?? 0
            const distance = motion.length ? (sum + changed * o.leafWidth) / motion.length : 0
            return { plan, changed, prior, p95, disruption: distance * 0.65 + p95 * 0.35 }
          })
          if (repairing(o)) {
            const best = Math.min(...continuity.map((c) => c.disruption))
            p = continuity.find((c) => c.disruption <= best + o.leafHeight * 0.1)!.plan
            s.reasons.push(
              'Minimized mean and p95 movement of unchanged capabilities with a row change penalty and 0.1 leaf hysteresis',
            )
          } else {
            const min = Math.min(...continuity.map((c) => c.changed))
            const retained = continuity.filter((c) => c.changed === min)
            const bound = Math.min(...retained.map((c) => c.p95)) + o.leafHeight * 0.25
            p = retained.find((c) => c.p95 <= bound)!.plan
            s.reasons.push(
              'Update retained root bands, then allowed a quarter leaf of motion above best p95',
            )
          }
        } else p = finals[0].plan
        s.reasons.push('Compared isolated rows, height mismatch, row ends and nested arrangement')
        break
      }
      default:
        throw new LayoutError('algorithm-unavailable', 'Search not built')
    }
  } catch (e) {
    if (!(e instanceof BudgetExceeded)) throw e
    s.fallback = true
    s.reasons.push(e.message + '. Returned the independent balanced layout.')
  }
  const result = place(flush(o) && !s.fallback ? justify(p, o) : p, o, s)
  if (s.fallback)
    result.diagnostics.unshift({ severity: 'warning', code: 'fallback', message: s.reasons.at(-1)! })
  if (s.truncatedGroups)
    result.diagnostics.push({
      severity: 'info',
      code: 'search-restricted',
      message: 'Search applied ' + s.truncatedGroups + ' row or width sampling limits',
    })
  if (options.previous && o.algorithm !== 'capviz')
    result.diagnostics.push({
      severity: 'info',
      code: 'fresh-only',
      message: 'Historical algorithms always repack',
    })
  return result
}
