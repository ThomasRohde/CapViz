import { Atlas, createAtlas, toMonths } from '../model/atlas.js'
import { compareValues } from '../model/compare.js'
import type { CapabilityInput, ItemInput, ModelInput, Node, StepInput } from '../model/types.js'
import { plain } from '../model/words.js'
import type { Scene } from '../scene/frame.js'
import { listed, many } from './say.js'

/** The data that some pictures use. A file for other people needs nothing else. */
export interface Used {
  measures: Set<string>
  sets: Set<string>
  links: boolean
  baseline: boolean
  /** True when a view draws a set on the months of a year. Then the date of the model has a meaning of its own. */
  dated: boolean
}

/** What is in a file, for the person who sends it. */
export interface Holds {
  /** The number of capability names, at all levels. */
  names: number
  /** The names of the columns with values, and of the sets such as the owners. */
  measures: readonly string[]
  sets: readonly string[]
  links: number
  /** The number of names in the earlier version, when the file has one. */
  before: number
  /** The only part of the model that is in the file, when it is not all of it. */
  part?: string
  /** True when the file has the descriptions of the capabilities. */
  descriptions: boolean
  /** The columns and sets of the model that are not in the file. */
  left: readonly string[]
  /** All of it in one sentence, such as `This file has 3,073 names, the maturity and the cost.` */
  says: string
}

/** The data of a drawing, and what a view shows although no channel asks for it. */
export function usedBy(scenes: readonly Scene[]): Used {
  const used: Used = {
    measures: new Set(),
    sets: new Set(),
    links: false,
    baseline: false,
    dated: false,
  }
  for (const { atlas, view, support, values, findings } of scenes) {
    for (const ch of view.channels) {
      const ids = [support.encoding[ch.key] ?? []].flat()
      if (ch.kind === 'links') used.links ||= ids.length > 0
      else if (ch.kind === 'baseline') used.baseline ||= ids.length > 0
      else for (const id of ids) used[ch.kind === 'set' ? 'sets' : 'measures'].add(id)
    }
    // The strips of a spectrum are a set that a reader can change.
    for (const v of Object.values(values)) if (atlas.sets.has(String(v))) used.sets.add(String(v))
    // A spectrum also names another set, when that one answers the question better.
    if (view.id === 'spectrum')
      for (const s of atlas.sets.values())
        if (findings.some((f) => f.text.includes(s.label))) used.sets.add(s.id)
    // The card in the middle of a compass has the first values with a meaning.
    if (view.id === 'compass')
      for (const m of [...atlas.measures.values()]
        .filter((m) => m.type === 'number' && m.role && m.role !== 'aspect' && m.role !== 'partner')
        .slice(0, 3))
        used.measures.add(m.id)
    // A redline writes each value that is not the same as before.
    if (view.id === 'redline' && atlas.baseline) {
      const { focus, level } = atlas.options
      const before = atlas.baseline
      const old = before.with({ focus: focus && before.full.find(focus) ? focus : undefined, level })
      for (const { column, steps } of compareValues(old, atlas))
        if (steps.length) used[atlas.sets.has(column) ? 'sets' : 'measures'].add(column)
    }
    for (const id of used.sets) used.dated ||= !!atlas.sets.get(id)?.dated
  }
  return used
}

const known = (v: unknown) => v !== undefined && v !== null && v !== ''
/** An attribute that is a part of the tree, and no value. */
const fixed = new Set(['id', 'name', 'short', 'description', 'children', 'collapsed'])

/** The tree with an id for each capability, because an id that comes from the place changes with the place. */
function tree(
  roots: readonly CapabilityInput[],
  make: (c: CapabilityInput, id: string) => CapabilityInput,
): CapabilityInput[] {
  const visit = (c: CapabilityInput, path: string): CapabilityInput => {
    const given = typeof c.id === 'number' ? String(c.id) : c.id
    const id = typeof given === 'string' && given.trim() ? given : path
    const children = c.children?.map((x, i) => visit(x, `${path}.${i + 1}`))
    return { ...make(c, id), ...(children?.length && { children }) }
  }
  return roots.map((r, i) => visit(r, String(i + 1)))
}

/**
 * The model for a file that other people get. With `used`, it has only the names and the data that the pictures
 * use. With `part`, it has only what is inside this capability. The pictures must tell the same, so what comes from
 * the rest of the model has its result here: the scale of a column, and a value that a capability above gives to all
 * below it.
 */
export function share(atlas: Atlas, used?: Used, part?: string): ModelInput {
  const model = atlas.input
  const full = createAtlas(model, { root: true })
  const top = part === undefined ? undefined : full.find(part)
  const inside = new Set<string>()
  const walk = (n: Node) => {
    inside.add(n.id)
    n.children.forEach(walk)
  }
  if (top) walk(top)
  const above = top ? new Set(full.path(top).map((n) => n.id)) : undefined
  /** The capability that stands for this one in the part. */
  const place = (id: string) => (!top || inside.has(id) ? id : above!.has(id) ? top.id : undefined)

  const has = (id: string) => !used || used.measures.has(id)
  const measures = [...full.measures.values()].filter((m) => has(m.id))
  const roots = tree(model.roots ?? [], (c, id) => {
    if (!used) return { ...c, id, children: undefined }
    const { name, short } = c
    const values = Object.entries(c).filter(([key, v]) => !fixed.has(key) && has(key) && known(v))
    return { id, name, ...(known(short) && { short }), ...Object.fromEntries(values) }
  })
  const down = (list: readonly CapabilityInput[]): CapabilityInput | undefined => {
    for (const c of list) {
      const found = c.id === part ? c : down(c.children ?? [])
      if (found) return found
    }
    return undefined
  }
  const root = top && down(roots)
  const inherited = !top
    ? {}
    : Object.fromEntries(
        measures.flatMap((m) => {
          const from = full.path(top).reverse()
          const node = from.find((n) => known(n.data[m.id]))
          return node && node !== top ? [[m.id, node.data[m.id]]] : []
        }),
      )

  // A column without a declaration gets its type and its scale from all values, and a part does not have them all.
  const columns = measures.flatMap((m) => {
    const given = model.measures?.[m.id]
    if (!used && !top) return given ? [[m.id, given]] : []
    const { label, type, role, unit, aggregate } = m
    const { limit, labels, categories } = given ?? {}
    // The scale of a sum depends on the level of a picture, so CapViz must find it there.
    const scaled = !!given?.domain || (type === 'number' && aggregate !== 'sum')
    return [
      [
        m.id,
        {
          ...(!used && given),
          ...{ label, type, aggregate },
          ...(role && { role }),
          ...(unit && { unit }),
          ...(scaled && { domain: m.domain }),
          ...(limit !== undefined && { limit }),
          ...(labels && { labels }),
          ...(categories && { categories }),
        },
      ],
    ]
  })
  const sets = Object.entries(model.sets ?? {}).flatMap(([id, s]) => {
    if (used && !used.sets.has(id)) return []
    const items = (s.items ?? []).flatMap((it, i): ItemInput[] => {
      const steps = (it.capabilities ?? []).flatMap((c): (string | StepInput)[] => {
        const step = typeof c === 'string' ? { capability: c } : c
        const to = place(step?.capability)
        if (to === undefined) return []
        const { start, end } = step
        const more = used ? { ...(known(start) && { start }), ...(known(end) && { end }) } : step
        return typeof c === 'string' ? [to] : [{ ...more, capability: to }]
      })
      // An item of another part is not a thing that the reader of this part must know.
      if (top && !steps.length) return []
      const { id = String(i + 1) } = it
      if (!used) return [{ ...it, id, capabilities: steps }]
      const { name, start, end, layer, state, color, stages, mood, unit } = it
      const all = { start, end, layer, state, color, stages, mood, unit }
      return [
        {
          ...{ id, name },
          ...Object.fromEntries(Object.entries(all).filter(([, v]) => known(v))),
          capabilities: steps,
        },
      ]
    })
    if (top && !items.length) return []
    if (!used) return [[id, { ...s, items }]]
    const { label, role, periods } = s
    const { layers } = full.sets.get(id)!
    return [
      [
        id,
        {
          ...(label && { label }),
          ...(role && { role }),
          ...(layers.length && { layers }),
          ...(periods && { periods }),
          items,
        },
      ],
    ]
  })
  const links = (used && !used.links ? [] : Array.isArray(model.links) ? model.links : []).flatMap((l) => {
    if (top && !(inside.has(l.from) && inside.has(l.to))) return []
    if (!used) return [l]
    const { from, to, delay, weight, kind } = l
    return [
      { from, to, ...(known(delay) && { delay }), ...(known(weight) && { weight }), ...(kind && { kind }) },
    ]
  })
  let baseline: ModelInput | undefined
  if (model.baseline && (!used || used.baseline)) {
    const old = createAtlas(model.baseline)
    const before = createAtlas(old.input, { root: true })
    // The earlier version can have a column or a set that is gone, with a different name for the same thing.
    const same = used && { ...used, measures: names(before.measures, full.measures, used.measures) }
    const all = same && { ...same, sets: names(before.sets, full.sets, used.sets), baseline: false }
    if (part === undefined || before.find(part)) baseline = share(old, all, part)
  }
  const { id, name, source, asOf } = model
  const day = asOf ?? (used && today(full, used))
  return {
    // The notes of an import name cells of the file of the sender, so no page has them.
    ...(used
      ? { ...(id && { id }), ...(name && { name }), ...(source && { source }), ...(day && { asOf: day }) }
      : Object.fromEntries(Object.entries(model).filter(([key]) => !parts.has(key)))),
    ...(columns.length && { measures: Object.fromEntries(columns) }),
    roots: root ? [{ ...inherited, ...root }] : roots,
    ...(links.length && { links }),
    ...(sets.length && { sets: Object.fromEntries(sets) }),
    ...(baseline && { baseline }),
  }
}
const parts = new Set(['roots', 'capabilities', 'tree', 'measures', 'links', 'sets', 'baseline', 'issues'])

/** The columns of an earlier version that these columns came from: the same id, or the same label. */
function names<T extends { id: string; label: string }>(
  old: ReadonlyMap<string, T>,
  now: ReadonlyMap<string, T>,
  ids: ReadonlySet<string>,
) {
  const labels = new Set([...ids].map((id) => plain(now.get(id)?.label ?? id)))
  return new Set(
    [...old.values()].filter((x) => ids.has(x.id) || labels.has(plain(x.label))).map((x) => x.id),
  )
}

/** An age counts from the latest date of the model. The column with this date is perhaps not in the file. */
function today(atlas: Atlas, used: Used): string | undefined {
  const dates = [...atlas.measures.values()].filter((m) => m.type === 'date')
  if (used.dated || !dates.some((m) => used.measures.has(m.id))) return undefined
  const all = dates.flatMap((m) =>
    atlas.nodes.map((n) => n.data[m.id]).filter((v): v is string => typeof v === 'string'),
  )
  return all.reduce((a, b) => (toMonths(b) > toMonths(a) ? b : a))
}

/** `Yearly spend` in a sentence is `yearly spend`, and `FTE` stays. */
const low = (s: string) => (/^\p{Lu}(?=\p{Ll}|\s\p{Ll})/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s)

const count = (list: readonly CapabilityInput[] | undefined): number =>
  (list ?? []).reduce((a, c) => a + 1 + count(c.children), 0)
const described = (list: readonly CapabilityInput[] | undefined): boolean =>
  (list ?? []).some((c) => !!c.description || described(c.children))

/** What is in the model of a file. `atlas` is the complete model. */
export function holdsOf(model: ModelInput, atlas: Atlas, part?: string): Holds {
  const full = atlas.full
  const file = createAtlas(model, { root: true })
  // A column that the model declares, but that has no value, is not data.
  const measures = [...file.measures.values()].filter((m) => m.coverage > 0)
  const sets = [...file.sets.values()].filter((s) => s.items.some((i) => i.nodes.length))
  const there = new Set([...measures, ...sets].map((x) => x.id))
  const old = model.baseline ? createAtlas(model.baseline).input.roots : undefined
  const names = count(model.roots)
  const before = count(old)
  const links = model.links?.length ?? 0
  const name = part === undefined ? undefined : createAtlas(atlas.input, { root: true }).find(part)?.name
  const columns = [...measures, ...sets].map((x) => 'the ' + low(x.label))
  // A long list says less than its first names. All of them are in `measures` and `sets`.
  const some = columns.length > 9 ? 6 : columns.length
  const all = [
    many(names, 'name') + (name ? ` in ${name}` : ''),
    ...columns.slice(0, some),
    ...(columns.length > some ? [many(columns.length - some, 'more column')] : []),
    ...(links ? [many(links, 'link')] : []),
    ...(before ? [`an earlier version with ${many(before, 'name')}`] : []),
    ...(described(model.roots) ? ['the descriptions'] : []),
  ]
  return {
    names,
    measures: measures.map((m) => m.label),
    sets: sets.map((s) => s.label),
    links,
    before,
    ...(name && { part: name }),
    descriptions: described(model.roots),
    left: [
      ...[...full.measures.values()].filter((m) => m.coverage > 0),
      ...[...full.sets.values()].filter((s) => s.items.length),
    ]
      .filter((x) => !there.has(x.id))
      .map((x) => x.label),
    says: `This file has ${listed(all)}.`,
  }
}
