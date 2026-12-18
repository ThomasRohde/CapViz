import type { Settings, SearchStats } from '../core/types.js'
import { adaptive, frameArea, type Plan } from '../core/plan.js'
import { withinStretch } from '../core/fit.js'

/** Project an immutable candidate into its visible boxes. Flush always fills
 * the row. Adaptive can decline the width or use several bottom edges. */
export function justify(root: Plan, o: Settings): Plan {
  const selective = adaptive(o)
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
      const boxes = row.map((c) => {
        if (!c.rows.length) return c
        const share = --groups ? Math.min(left, Math.round((slack * c.width) / total)) : left
        left -= share
        const child = box(c, c.width + share, selective ? c.height : height)
        stack.push(child)
        return child
      })
      if (selective) {
        const peers = boxes.filter((c) => c.fit)
        // A partial width fill buys no right edge. Reject the entire spread if
        // even one descendant would inherit too much slack at this level.
        if (peers.some((c) => !withinStretch(c.fit!, c, o))) for (const c of peers) c.width = c.fit!.width
        // From tallest to shortest, join the nearest existing baseline or
        // start a new one. Never pad to an edge that itself moves away.
        let edge = height
        for (const c of peers.sort((a, b) => b.height - a.height)) {
          if (withinStretch(c.fit!, { width: c.width, height: edge }, o)) c.height = edge
          else edge = c.height
        }
      }
      return boxes
    })
    p.offsets = offsets
  }
  return top
}

/** Compare the projected maps. Use linear row scans rather than a full
 * whitespace decomposition per candidate. An expanded box still pays for
 * any blank strip below its children, even when it closes a parent's gap. */
function composition(root: Plan, o: Settings) {
  let blank = 0,
    largest = 0,
    stretch = 0,
    steps = 0,
    broken = 0,
    variation = 0,
    open = false
  const gap = (w: number, h: number) => {
    const a = w * h
    largest = Math.max(largest, a)
    blank += a
  }
  const stack = [root]
  while (stack.length) {
    const p = stack.pop()!
    const width = p.width - (p.node.depth ? 2 * o.padding : 0)
    const bottom = p.height - (p.fit?.height ?? p.height)
    gap(width, bottom)
    let previous: Set<number> | undefined
    for (const [i, row] of p.rows.entries()) {
      const height = row.reduce((h, c) => Math.max(h, c.height), 0)
      const edges = new Set<number>()
      let x = p.offsets?.[i] ?? 0
      gap(x, height)
      let low = height
      for (const c of row) {
        edges.add(x)
        edges.add(x + c.width)
        x += c.width + o.gap
        gap(c.width, height - c.height)
        low = Math.min(low, c.height)
        if (c.fit) {
          const extra = c.width * c.height - c.fit.width * c.fit.height
          stretch += extra * (1 + extra / (c.fit.width * c.fit.height))
          stack.push(c)
        }
      }
      const end = width - x + o.gap
      open ||= row.some((c) => c.fit && (c.height < height || end > 0))
      // In a repeated strip, an isolated double-width group can disrupt
      // column rhythm even if the resulting outline is more compact.
      if (row.length >= 4 && row.every((c) => c.fit)) {
        const mean = (width - end - o.gap * (row.length - 1)) / row.length
        for (const c of row) variation += Math.abs(c.width - mean) * height
      }
      gap(end, height)
      steps += width * (height - low)
      if (previous) {
        let shared = 0
        for (const x of edges) if (previous.has(x)) shared++
        broken += width * height * (1 - shared / Math.max(previous.size, edges.size))
      }
      previous = edges
    }
  }
  return {
    open,
    penalty:
      (blank + 2 * largest + 0.32 * stretch + 0.32 * steps + 0.2 * broken + 0.3 * variation) /
      (root.width * root.height),
  }
}

export function rankAdaptive(
  finals: { plan: Plan; prior: boolean; splits: number }[],
  o: Settings,
  s: SearchStats,
) {
  const cost = (p: Plan) => (o.maxWidth ? p.height : frameArea(p, o))
  const min = Math.min(...finals.map((a) => cost(a.plan)))
  const ranked = finals.map(({ plan, prior, splits }, index) => {
    const visible = justify(plan, o)
    const { open, penalty } = composition(visible, o)
    const score = penalty + 0.8 * (cost(plan) / min - 1)
    return { plan: visible, prior, splits, index, score, open }
  })
  // When the incumbent already closes every group edge (including flat
  // lists), there is no justification problem to solve. Require a material
  // reduction in loss before changing an otherwise serviceable plan.
  const incumbent = ranked[0]
  if (incumbent.open) {
    incumbent.score -= 0.05
    ranked.sort(
      (a, b) =>
        Number(a.splits > incumbent.splits) - Number(b.splits > incumbent.splits) ||
        a.score - b.score ||
        a.index - b.index,
    )
  }
  s.reasons.push(
    'Compared ' +
      ranked.length +
      ' Adaptive Flush compositions for gaps, steps, shared edges, stretch and frame cost',
  )
  if (!s.priorCandidates)
    s.reasons.push(
      !incumbent.open
        ? 'Closed group edges within the stretch limits'
        : ranked[0] === incumbent
          ? 'Retained the incumbent with selective alignment'
          : 'Found a lower-loss arrangement before stretching',
    )
  return ranked
}
