// The sets of capabilities for “Head to head” and “The quiet vote”: what the players compare, or what they vote on.

const leavesOf = (node) => (node.leaves?.length ? node.leaves : [node])
/** The number of a capability in the model that says most about its weight: cost, then importance, then the capabilities that need it. */
function weights(atlas, values) {
  const need = needs(atlas)
  const key = [values.cost, values.importance].find(
    (f) => atlas.leaves.filter((c) => f(c) !== undefined).length > atlas.leaves.length / 2,
  )
  return key ?? ((c) => need.get(c)?.size ?? 0)
}
/** For each capability, the others that need it directly. */
export function needs(atlas) {
  return atlas.memo('play-needs', () => {
    const map = new Map(atlas.leaves.map((c) => [c, new Set()]))
    for (const l of atlas.links)
      for (const a of leavesOf(l.from)) for (const b of leavesOf(l.to)) if (a !== b) map.get(a)?.add(b)
    return map
  })
}
const most = (nodes, f, size) =>
  [...nodes].sort((a, b) => (f(b) ?? -Infinity) - (f(a) ?? -Infinity) || a.index - b.index).slice(0, size)

export const LEAST = 3,
  MOST = 24,
  SIZE = 12,
  ALL = 100
/**
 * The sets that a model offers. `values` reads a number of a capability: { cost, importance, gap }, each a function that can give undefined.
 * rule and at go in a code. nodes are the things to compare.
 */
export function sets(atlas, values) {
  const all = atlas.leaves,
    out = [],
    heavy = weights(atlas, values),
    full = (f) => all.filter((c) => f(c) !== undefined).length >= SIZE
  const add = (rule, label, nodes, more = {}) =>
    nodes.length >= LEAST && out.push({ rule, at: 0, label, nodes, ...more })
  // The library shows the parts of a single domain as domains without parts.
  const flat = atlas.domains.every((d) => !d.children.length)
  if (all.length > 16) {
    const rows = atlas.domains.map((d) => most(d.leaves, heavy, d.leaves.length)),
      size = Math.max(SIZE, Math.min(16, rows.length)),
      mix = []
    for (let k = 0; mix.length < size; k++)
      mix.push(...most(rows.map((r) => r[k]).filter(Boolean), heavy, size - mix.length))
    add(
      1,
      flat || mix.length < rows.length
        ? `${mix.length} of the ${rows.length} ${flat ? 'capabilities' : 'domains'}`
        : `${mix.length} from all domains`,
      all.filter((c) => mix.includes(c)),
      { flat },
    )
    for (const [rule, f, words] of [
      [2, values.cost, 'that cost most'],
      [3, values.importance, 'most important in the model'],
      [8, values.gap, 'farthest below their target'],
    ]) {
      if (!full(f)) continue
      const [last, next] = most(all, f, SIZE + 1).slice(-2)
      // With equal numbers at the end, the row of the model decides who is in.
      add(
        rule,
        f(last) === f(next)
          ? `${SIZE} of ${rule === 8 ? 'those' : 'the'} ${words.replace('that cost most', 'most expensive')}`
          : `The ${SIZE} ${words}`,
        inRow(most(all, f, SIZE)),
      )
    }
  }
  if (all.length <= ALL) add(7, `All ${all.length} capabilities`, all)
  const groups = atlas.groups.filter((g) => !g.implicit && g.name !== g.domain?.name)
  if (!flat && atlas.domains.length <= 40) add(5, `The ${atlas.domains.length} domains`, atlas.domains)
  if (groups.length <= 40) add(6, `The ${groups.length} groups`, groups)
  if (all.length > MOST || atlas.domains.length > 1)
    atlas.domains.forEach((d, at) => {
      if (at < 256)
        add(4, d.name, d.leaves.length > MOST ? inRow(most(d.leaves, heavy, MOST)) : d.leaves, {
          at,
          domain: true,
        })
    })
  return out
}
const inRow = (nodes) => nodes.sort((a, b) => a.index - b.index)
