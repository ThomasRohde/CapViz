import type { Bounds, Input, Layout, PlacedNode, Diagnostic } from '../core/types.js'
import { frameArea } from '../core/plan.js'
import { right, bottom, siblings, validate } from './check.js'
import type { Constraints } from './check.js'
import { whitespace } from './space.js'
import { movement, mean, percentile } from './stability.js'
export { validate, whitespace, movement }
export { trajectory } from './stability.js'
export type { Constraints }

const area = (b: Pick<Bounds, 'width' | 'height'>) => b.width * b.height
const minimum = (xs: number[]) => xs.reduce((a, b) => Math.min(a, b), Infinity)
const maximum = (xs: number[]) => xs.reduce((a, b) => Math.max(a, b), 0)
export interface Guide {
  x: number
  y: number
  end: number
  cross: boolean
}
export interface Band extends Bounds {
  ids: string[]
  mismatch: number
  singleton: boolean
  orphan: boolean
}
function analyzeGroup(
  group: PlacedNode[],
  parent: PlacedNode | undefined,
  l: Layout,
  byParent: Map<string | null, PlacedNode[]>,
) {
  const { padding, gap, titleHeight } = l.options
  const box = parent
    ? {
        x: parent.x + padding,
        y: parent.y + padding + titleHeight,
        width: parent.width - 2 * padding,
        height: parent.height - 2 * padding - titleHeight,
      }
    : { x: 0, y: 0, width: l.width, height: l.height }
  const rows = new Map<number, PlacedNode[]>()
  for (const n of group) {
    if (!rows.has(n.y)) rows.set(n.y, [])
    rows.get(n.y)!.push(n)
  }
  const bands: Band[] = [],
    guides: Guide[] = []
  let previous: PlacedNode[] = []
  let crossChecks = 0,
    edgeChecks = 0
  const edges = (ns: PlacedNode[]) => new Set(ns.flatMap((n) => [n.x, right(n)]))
  for (const [y, row] of [...rows].sort(([a], [b]) => a - b)) {
    const x = minimum(row.map((n) => n.x)),
      end = maximum(row.map(right)),
      height = maximum(row.map((n) => n.height))
    const mismatch = height - minimum(row.map((n) => n.height))
    // A singleton is a warning sign, not proof another feasible row exists.
    bands.push({
      x,
      y,
      width: end - x,
      height,
      ids: row.map((n) => n.id),
      mismatch,
      singleton: row.length === 1 && group.length >= 4,
      orphan: false,
    })
    if (previous.length) {
      const check = (a: PlacedNode[], b: PlacedNode[], cross: boolean) => {
        if (!a.length || !b.length) return
        const above = edges(a),
          below = edges(b)
        if (cross) crossChecks += Math.max(above.size, below.size)
        else edgeChecks += Math.max(above.size, below.size)
        const top = minimum(a.map((n) => n.y)),
          bottomEdge = maximum(b.map(bottom))
        for (const edge of above)
          if (below.has(edge)) guides.push({ x: edge, y: top, end: bottomEdge, cross })
      }
      check(previous, row, false)
      // Actual continuation of an inner boundary into a neighbouring band.
      check(
        previous.flatMap((p) => byParent.get(p.id) ?? []),
        row,
        true,
      )
      check(
        previous,
        row.flatMap((p) => byParent.get(p.id) ?? []),
        true,
      )
    }
    previous = row
  }
  const avg = mean(bands.map((b) => b.width))
  // A single column has no stragglers. Count only narrow, isolated bands
  // beside at least one multi-item row in the same sibling group.
  for (const [i, b] of bands.entries())
    b.orphan =
      b.ids.length === 1 &&
      b.width <= 0.6 * box.width &&
      [bands[i - 1], bands[i + 1]].some((a) => a && a.ids.length > 1)
  const space = whitespace(box, group, gap)
  const widthVariation = mean(bands.map((b) => Math.abs(b.width - avg))) / box.width
  const envelope = bands.reduce((a, b) => a + b.height * b.width, 0)
  const silhouette = 1 - envelope / Math.max(1, box.width * bands.reduce((a, b) => a + b.height, 0))
  const peakMismatch = maximum(bands.map((b) => b.mismatch))
  return {
    id: parent?.id ?? null,
    name: parent?.name ?? l.name,
    box,
    bands,
    guides,
    space,
    singletons: bands.filter((b) => b.singleton).length,
    orphans: bands.filter((b) => b.orphan).length,
    peakMismatch,
    totalMismatch: bands.reduce((a, b) => a + b.mismatch, 0),
    raggedness: widthVariation,
    silhouette,
    edgeChecks,
    crossChecks,
    largestHole: area(space.largest) / area(box),
    freeRatio: space.free / area(box),
  }
}
export function geometry(l: Layout, previous?: Layout) {
  const o = l.options
  const indexed = new Map(l.nodes.map((n) => [n.id, n]))
  const byParent = siblings(l)
  const groups = [...byParent.entries()]
    .filter(([id, g]) => id !== null || g.length > 1)
    .map(([id, g]) => analyzeGroup(g, id === null ? undefined : indexed.get(id), l, byParent))
  const leaves = l.nodes.filter((n) => n.leaf)
  const bands = groups.flatMap((g) => g.bands)
  const guides = groups.flatMap((g) => g.guides)
  const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
  const max = maximum
  const enclosing = frameArea(l, o)
  const scale = Math.min(o.frame.width / l.width, o.frame.height / l.height)
  const change = previous ? movement(previous, l) : undefined
  const edgeChecks = total(groups.map((g) => g.edgeChecks)),
    crossChecks = total(groups.map((g) => g.crossChecks))
  const expanded = l.nodes.filter((n) => n.fit)
  const metrics = {
    nodes: l.nodes.length,
    leaves: leaves.length,
    groups: groups.length,
    labelFailures: l.nodes.filter((n) => !n.label.fits).length,
    minimumTextMargin: minimum(
      l.nodes.map(
        (n) =>
          Math.min(
            n.label.box.height - n.label.lineHeight * n.label.lines.length,
            n.label.box.width - max(n.label.widths),
          ) / 2,
      ),
    ),
    maxDepth: max(l.nodes.map((n) => n.depth)),
    multiline: l.nodes.filter((n) => n.label.lines.length > 1).length,
    worstMismatch: max(bands.map((b) => b.mismatch)),
    stretchedGroups: expanded.length,
    maxAddedHeight: max(expanded.map((n) => n.height - n.fit!.height)),
    maxAddedWidth: max(expanded.map((n) => n.width - n.fit!.width)),
    maxAreaRatio: Math.max(1, max(expanded.map((n) => area(n) / area(n.fit!)))),
    rootMismatch: groups[0]?.peakMismatch ?? 0,
    mismatchSum: total(bands.map((b) => b.mismatch)),
    nestedP90: percentile(
      groups.slice(1).map((g) => g.peakMismatch),
      0.9,
    ),
    raggedness: mean(groups.map((g) => g.raggedness)),
    singletons: bands.filter((b) => b.singleton).length,
    orphanRows: bands.filter((b) => b.orphan).length,
    significantGaps: groups.filter((g) => area(g.space.largest) >= o.leafWidth * o.leafHeight * 0.5).length,
    guides: edgeChecks ? guides.filter((g) => !g.cross).length / edgeChecks : null,
    crossLevel: crossChecks ? guides.filter((g) => g.cross).length / crossChecks : null,
    pockets: total(groups.map((g) => g.space.components)),
    fragmentation: mean(groups.map((g) => g.space.fragmentation)),
    empty: total(groups.map((g) => g.space.free)) / area(l),
    largestHole: max(groups.map((g) => area(g.space.largest))),
    worstHoleFraction: max(groups.map((g) => g.largestHole)),
    silhouette: groups[0]?.silhouette ?? 0,
    titleClearance:
      o.titleHeight -
      max(l.nodes.filter((n) => !n.leaf).map((n) => n.label.lines.length * n.label.lineHeight)),
    levelInset: o.padding / o.fontSize,
    scale,
    displayType: scale * o.fontSize,
    frameArea: enclosing,
    frameFill: (l.width * l.height) / enclosing,
    coverage: total(leaves.map(area)) / enclosing,
    aspectError: Math.abs(Math.log(((l.width / l.height) * o.frame.height) / o.frame.width)),
    motion: change?.absolute ?? null,
    relativeMotion: change?.relative ?? null,
    p95Movement: change?.p95 ?? null,
    neighbourRetention: change?.neighbours ?? null,
    bandChanges: change?.bandChanges ?? null,
    regionChanges: change?.regionChanges ?? null,
  }
  return { metrics, groups, change }
}
export function evaluate(input: Input, l: Layout, previous?: Layout, contract: Constraints = {}) {
  const violations = validate(input, l, contract)
  if (violations.some((d) => !['label-overflow', 'title-overflow'].includes(d.code)))
    return { violations, analysis: null }
  return { violations, analysis: geometry(l, previous) }
}
export type Analysis = ReturnType<typeof geometry>

/** Separate review gates. No sum of aesthetic metrics can cancel bad
 * geometry, hidden labels or unacceptably small projected type. */
export function assess(l: Layout, analysis: Analysis | null, violations: Diagnostic[]) {
  const m = analysis?.metrics
  const issues = violations.map((v) => v.code)
  const levels = [
    { id: 'correctness', issues },
    {
      id: 'reading',
      issues: m
        ? [
            ...(m.displayType < 10 ? ['zoom-required'] : m.displayType < 13 ? ['small-type'] : []),
            ...(m.minimumTextMargin < 1 ? ['tight-type'] : []),
          ]
        : [],
    },
    {
      id: 'composition',
      issues: m
        ? [
            ...(m.rootMismatch > l.options.leafHeight + l.options.gap ? ['uneven-outer-row'] : []),
            ...(m.largestHole / (l.width * l.height) > 0.1 ? ['large-gap'] : []),
            ...(m.orphanRows ? ['orphan'] : []),
          ]
        : [],
    },
    {
      id: 'continuity',
      issues: m && m.p95Movement !== null && m.p95Movement > l.options.leafWidth ? ['large-movement'] : [],
    },
    {
      id: 'detail',
      issues: m
        ? [
            ...(m.raggedness > 0.15 ? ['irregular-rows'] : []),
            ...(m.fragmentation > 0.4 ? ['scattered-gaps'] : []),
            ...(m.frameFill < 0.7 ? ['low-frame-fill'] : []),
          ]
        : [],
    },
  ]
  return {
    levels,
    first: levels.find((x) => x.issues.length)?.id ?? null,
    comparable: !issues.length && !l.stats?.fallback,
  }
}
