// A person cannot read 3,000 names in one game. So a game shows one part of a large model, at a level that a person can read.
// The part becomes a new and smaller model, in which each capability has its own values. The game does not have to know this.
//
//   parts(full)              the parts that a person can choose: { focus, level, name, count, domain }
//   whole(full)              the start: the full model, at the deepest level that a person can read
//   take(full, part, make)   the atlas of a part. `make` is createAtlas of the library.

/** A person can read this number of names in one game. */
export const MOST = 150
/** A level with fewer capabilities than this makes a dull game. */
const FEW = 40
/** The game accepts this number when the level above has too few. */
const LIMIT = 400

/** The number of capabilities at each level. A branch that ends early counts at each deeper level. */
function levels(row) {
  const all = []
  let ended = 0
  while (row.length) {
    all.push(ended + row.length)
    ended += row.filter((n) => !n.children.length).length
    row = row.flatMap((n) => n.children)
  }
  return all
}
/** The deepest level with names that a person can read. It is undefined when the game can show all levels. */
function deepest(row) {
  const n = levels(row)
  let level = Math.max(1, n.filter((x) => x <= MOST).length)
  if (n[level - 1] < FEW && n[level] <= LIMIT) level++
  return level >= n.length ? undefined : level
}
/** The start: the full model, at the deepest level that a person can read. */
export const whole = (full) => ({ focus: undefined, level: deepest(full.domains) })
/** The parts of a large model that a game can show: { focus, level, name, count, domain }. The list is empty for a model that the game can show at once. */
export function parts(full) {
  if (full.leaves.length <= MOST) return []
  const part = (n, domain) => {
    const level = deepest(n.children),
      all = levels(n.children)
    return { focus: n.id, level, name: n.name, domain, count: all[(level ?? all.length) - 1] }
  }
  const all = levels(full.domains),
    first = whole(full)
  return [
    { ...first, name: full.name, domain: '', count: all[(first.level ?? all.length) - 1] },
    ...full.domains.flatMap((d) =>
      [d, ...d.children]
        .filter((n) => n.children.length && n.leaves.length >= 8)
        .map((n) => part(n, n === d ? '' : d.name)),
    ),
  ]
}
/** An atlas of one part, in which each capability has its own values: a mean, or a sum for a cost. */
export function take(full, { focus, level } = {}, make) {
  if (focus === undefined && level === undefined) return full
  const part = { focus, level },
    model = plain(full.with(part)),
    old = full.baseline
  if (old && (focus === undefined || old.find(focus)))
    model.baseline = { ...plain(old.with(part)), name: old.name }
  return make(model, { root: model.roots.length === 1 })
}
/** The visible part of an atlas as a new and smaller model. */
function plain(atlas) {
  const month = (v) => `${Math.floor(v / 12)}-${String(Math.floor(v % 12) + 1).padStart(2, '0')}`
  const short = (m, v) => {
    if (Array.isArray(v)) return v.map((x) => short(m, x))
    if (typeof v !== 'number' || !Number.isFinite(v)) return v
    if (m.type === 'date') return month(v)
    return m.aggregate === 'sum' ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10
  }
  const node = (n) => {
    const data = { ...n.data }
    if (!n.children.length)
      for (const m of atlas.measures.values()) {
        const v = short(m, atlas.value(m, n))
        if (v !== undefined && v !== null && v !== '') data[m.id] = v
      }
    return { ...data, id: n.id, name: n.name, children: n.children.map(node) }
  }
  // Two steps in a row that are in the same capability become one step.
  const steps = (item) =>
    item.steps.reduce((all, s) => {
      const last = all.at(-1)
      if (last?.capability !== s.node.id) all.push({ ...s.data, capability: s.node.id })
      else if (s.data.end !== undefined) last.end = s.data.end
      return all
    }, [])
  return {
    ...atlas.input,
    baseline: undefined,
    name: atlas.name,
    measures: Object.fromEntries([...atlas.measures].map(([id, m]) => [id, { ...m }])),
    roots: atlas.domains.map(node),
    links: atlas.links.map((l) => ({ ...l, from: l.from.id, to: l.to.id })),
    sets: Object.fromEntries(
      [...atlas.sets].map(([id, s]) => [
        id,
        {
          ...s,
          items: s.items
            .filter((i) => i.nodes.length)
            .map((i) => ({ ...i.data, id: i.id, name: i.name, capabilities: steps(i) })),
        },
      ]),
    ),
  }
}
