import type {
  AutoDecision,
  AutoRevision,
  Frame,
  Input,
  Layout,
  PlacedNode,
  Settings,
} from '../core/types.js'
import { evaluate } from '../evaluation/index.js'

const area = (box: Frame) => box.width * box.height
const expansion = (n: PlacedNode) => (n.fit ? area(n) / area(n.fit) : 1)
const band = (px: number) => (px < 10 ? 0 : px < 13 ? 1 : 2)

function measure(input: Input, map: Layout) {
  if (map.stats.fallback) return
  const { analysis, violations } = evaluate(input, map)
  if (!analysis || violations.length) return
  const roots = map.nodes.filter((n) => n.parentId === null)
  const domains =
    roots.length === 1 && !roots[0].leaf ? map.nodes.filter((n) => n.parentId === roots[0].id) : roots
  const counts = new Map<number, number>()
  for (const n of domains) counts.set(n.row, (counts.get(n.row) ?? 0) + 1)
  const { empty, displayType } = analysis.metrics
  return { domains, counts, free: empty * area(map), displayType }
}

type Sample = NonNullable<ReturnType<typeof measure>>

// Frozen fresh-map rule from tools/auto-study/rule.mjs. Keep unrounded values
// and compare the same domain across drawings, skipping one enclosing group.
function compare(f: Sample, a: Sample, o: Settings): AutoDecision {
  const prior = new Map(f.domains.map((n) => [n.id, n]))
  let relief = 0,
    groupId: string | undefined
  for (const n of a.domains) {
    if (n.leaf || a.counts.get(n.row) !== 1) continue
    const before = prior.get(n.id)!
    if (f.counts.get(before.row) === 1 || n.width <= before.width) continue
    const reduction = expansion(before) - expansion(n)
    if (reduction > relief) {
      relief = reduction
      groupId = n.id
    }
  }
  const savedLeafAreas = (f.free - a.free) / (o.leafWidth * o.leafHeight)
  const comparison: AutoDecision['comparison'] = {
    rows: [f.counts.size, a.counts.size],
    displayType: [f.displayType, a.displayType],
    savedLeafAreas,
    relief,
    ...(groupId !== undefined ? { groupId } : {}),
  }
  const keep = (reason: string): AutoDecision => ({
    rule: 'auto-v1',
    selected: 'flush',
    reason,
    comparison,
  })
  if (a.counts.size <= f.counts.size) return keep('Adaptive Flush adds no domain row.')
  if (!relief) return keep('No stretched group benefits from a wider row of its own.')
  if (savedLeafAreas < 1) return keep('The space saving is smaller than one leaf.')
  if (band(a.displayType) < band(f.displayType)) return keep('Flush preserves a higher text size band.')
  return {
    rule: 'auto-v1',
    selected: 'adaptive',
    comparison,
    reason:
      'A wider row reduces group expansion and saves at least one leaf area without lowering the text size band.',
  }
}

export function autoLayout(
  input: Input,
  options: Settings,
  previous: Layout | undefined,
  solve: (revision: AutoRevision) => Layout,
): Layout {
  const record = (map: Layout, auto: AutoDecision): Layout => ({ ...map, options, auto })
  // Edits were outside the study. Use the existing continuity search once.
  if (previous !== undefined) {
    const prior = previous?.options
    const retained = prior?.revision === 'auto' ? previous?.auto?.selected : prior?.revision
    const selected = prior?.algorithm === 'capviz' && retained === 'adaptive' ? 'adaptive' : 'flush'
    return record(solve(selected), {
      rule: 'auto-v1',
      selected,
      reason:
        prior?.algorithm === 'capviz' && (retained === 'flush' || retained === 'adaptive')
          ? 'Kept the previous revision for this edit.'
          : 'Used Flush for an edit without a prior Auto candidate.',
    })
  }
  const flush = solve('flush')
  const keep = (reason: string) => record(flush, { rule: 'auto-v1', selected: 'flush', reason })
  const f = measure(input, flush)
  if (!f)
    return keep(flush.stats.fallback ? 'Flush reached its search budget.' : 'Flush failed validation.')
  const adaptive = solve('adaptive')
  const a = measure(input, adaptive)
  if (!a)
    return keep(
      adaptive.stats.fallback
        ? 'Adaptive Flush reached its search budget.'
        : 'Adaptive Flush failed validation.',
    )
  const decision = compare(f, a, options)
  return record(decision.selected === 'adaptive' ? adaptive : flush, decision)
}
