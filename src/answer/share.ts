import { Atlas, createAtlas, isDate } from '../model/atlas.js'
import { compareValues } from '../model/compare.js'
import { levelsAbove } from '../model/count.js'
import { dayOf } from '../model/day.js'
import type { CapabilityInput, ItemInput, ModelInput, Node, StepInput } from '../model/types.js'
import { comment, personal } from '../model/table.js'
import { plain } from '../model/words.js'
import type { Scene } from '../scene/frame.js'
import { setsBehind } from '../views/marks.js'
import { targetFor } from '../views/work.js'
import { listed, many, number } from './say.js'

/** The data that some pictures use. A file for other people needs nothing else. */
export interface Used {
  measures: Set<string>
  sets: Set<string>
  links: boolean
  baseline: boolean
  /** True when a view draws a set on the months of a year. Then the date of the model has a meaning of its own. */
  dated: boolean
  /** The columns whose words are all in the legend of a picture, also the words that no box of this part has. */
  legends?: ReadonlySet<string>
  /** What no picture shows of the sets and links that it uses, such as `systems.state`. See `details`. */
  hidden?: ReadonlySet<string>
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
  /** True when the file has ids of the sender, such as `CC-4711`, and not only names and places as ids. */
  ids: boolean
  /** The columns and sets of the file that can have names of people: the owners, a contact, the comments. */
  people: readonly string[]
  /** The columns that only the lists of marked capabilities have. */
  marked: readonly string[]
  /** The columns and sets of the model that are not in the file. */
  left: readonly string[]
  /** All of it in one sentence, such as `This file has 3,073 names, the maturity and the cost.` */
  says: string
}

/** The data of a drawing, and what a view shows although no channel asks for it. */
export function usedBy(scenes: readonly Scene[]): Used {
  const legends = new Set<string>()
  const used: Used = {
    measures: new Set(),
    sets: new Set(),
    links: false,
    baseline: false,
    dated: false,
    legends,
  }
  for (const { atlas, view, support, values, findings, params } of scenes) {
    for (const ch of view.channels) {
      const ids = [support.encoding[ch.key] ?? []].flat()
      if (ch.kind === 'links') used.links ||= ids.length > 0
      else if (ch.kind === 'baseline') used.baseline ||= ids.length > 0
      else for (const id of ids) used[ch.kind === 'set' ? 'sets' : 'measures'].add(id)
    }
    const color = support.encoding.color
    if (/^(?:map|deep)$/.test(view.id) && typeof color === 'string') legends.add(color)
    // The strips of a spectrum are a set that a reader can change.
    for (const v of Object.values(values)) if (atlas.sets.has(String(v))) used.sets.add(String(v))
    if (view.id === 'map') {
      // The marks of a map can be those of all sets with a sign.
      for (const s of setsBehind(atlas, values.marks)) used.sets.add(s.id)
      // The colour of the gap comes from two columns, and the channel names only the first one.
      const target = values.shows === 'gap' && targetFor(atlas, atlas.measures.get(String(color)))
      if (target) used.measures.add(target.id)
    }
    // A free place of the puzzle goes to a column that no channel names, such as the staff.
    if (view.id === 'jigsaw')
      for (const p of params)
        if (p.type === 'choice')
          for (const { value } of p.options) if (atlas.measures.has(value)) used.measures.add(value)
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

/** What an item of a set can tell about itself, and a link about its two ends. */
const itemKeys = ['start', 'end', 'layer', 'state', 'color', 'stages', 'mood', 'unit'] as const
const linkKeys = ['delay', 'weight', 'kind'] as const
/**
 * The names for `Used.hidden` that this model has a value for: `systems.state`, `journeys.steps`, `links.kind`, `id`
 * for the id of the model, and `before` for all of them in an earlier version. A picture of the systems does not
 * always show which system stops next year, and then the file must not tell it.
 */
export function details({ id, sets, links, baseline }: ModelInput): string[] {
  const has = (list: readonly object[] | undefined, key: string) =>
    list?.some((x) => known((x as Record<string, unknown>)[key]))
  return [
    ...(id ? ['id'] : []),
    ...Object.entries(sets ?? {}).flatMap(([id, { items }]) => [
      ...itemKeys.filter((k) => has(items, k)).map((k) => `${id}.${k}`),
      ...(items?.some((i) => i.capabilities?.some((c) => typeof c === 'object')) ? [`${id}.steps`] : []),
    ]),
    ...linkKeys.filter((k) => has(links, k)).map((k) => 'links.' + k),
    ...(baseline && details(baseline as ModelInput).length ? ['before'] : []),
  ]
}

const known = (v: unknown) => v !== undefined && v !== null && v !== ''
/** An attribute that is a part of the tree, and no value. */
const fixed = new Set(['id', 'name', 'short', 'color', 'description', 'children', 'collapsed'])

/**
 * A value from above the part, for each capability that has none in it, as high as possible. Each one gets the same as
 * in the complete model: a sum gives each capability at the lowest level an equal part.
 */
function give(c: CapabilityInput, key: string, value: (ends: number) => unknown): CapabilityInput {
  const holds = (x: CapabilityInput): boolean => known(x[key]) || !!x.children?.some(holds)
  const ends = (x: CapabilityInput): number => x.children?.reduce((sum, y) => sum + ends(y), 0) || 1
  if (known(c[key])) return c
  return holds(c)
    ? { ...c, children: c.children!.map((x) => give(x, key, value)) }
    : { ...c, [key]: value(ends(c)) }
}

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
  const full = createAtlas(model, { root: true, now: atlas.options.now })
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
  /** The parts of an item or of a link that the file can have. */
  const only = (from: string, keys: readonly string[], x: object) =>
    Object.fromEntries(
      Object.entries(x).filter(
        ([k, v]) => keys.includes(k) && known(v) && !used?.hidden?.has(`${from}.${k}`),
      ),
    )
  const measures = [...full.measures.values()].filter((m) => has(m.id))
  const roots = tree(model.roots ?? [], (c, id) => {
    if (!used) return { ...c, id, children: undefined }
    const { name, short, color } = c
    const values = Object.entries(c).filter(([key, v]) => !fixed.has(key) && has(key) && known(v))
    return {
      id,
      name,
      ...(known(short) && { short }),
      ...(known(color) && { color }),
      ...Object.fromEntries(values),
    }
  })
  const down = (list: readonly CapabilityInput[]): CapabilityInput | undefined => {
    for (const c of list) {
      const found = c.id === part ? c : down(c.children ?? [])
      if (found) return found
    }
    return undefined
  }
  let root = top && down(roots)
  if (root)
    for (const m of measures) {
      const node = full
        .path(top!)
        .reverse()
        .find((n) => known(n.data[m.id]))
      if (!node || node === top) continue
      const value = node.data[m.id]
      if (m.type !== 'number' || m.aggregate !== 'sum') root = give(root, m.id, () => value)
      else if (typeof value === 'number')
        root = give(root, m.id, (ends) => (value * ends) / node.leaves.length)
    }

  // A column without a declaration gets its type and its scale from all values, and a part does not have them all.
  const columns = measures.flatMap((m) => {
    const given = model.measures?.[m.id]
    if (!used && !top) return given ? [[m.id, given]] : []
    const { label, type, role, unit, aggregate } = m
    const { limit, labels, bands, high } = given ?? {}
    // The place of a word in this list is its colour, and the legend has all of them.
    const words = type === 'category' && used?.legends?.has(m.id) ? m.categories : []
    const categories = words.length
      ? Object.fromEntries(words.map(({ value, ...c }) => [value, c]))
      : given?.categories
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
          ...(bands && { bands }),
          ...(high && { high }),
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
        if (typeof c === 'string' || used?.hidden?.has(id + '.steps')) return [to]
        return [{ ...(used ? only('', ['start', 'end'], step) : step), capability: to }]
      })
      // An item of another part is not a thing that the reader of this part must know.
      if (top && !steps.length) return []
      const { id: own = String(i + 1), name } = it
      if (!used) return [{ ...it, id: own, capabilities: steps }]
      return [{ id: own, name, ...only(id, itemKeys, it), capabilities: steps }]
    })
    if (top && !items.length) return []
    if (!used) return [[id, { ...s, items }]]
    const { label, role, periods } = s
    const layers = used.hidden?.has(id + '.layer') ? [] : full.sets.get(id)!.layers
    return [
      [
        id,
        {
          ...(label && { label }),
          ...(role && { role }),
          ...(layers.length && { layers }),
          ...(periods && !used.hidden?.has(id + '.start') && { periods }),
          items,
        },
      ],
    ]
  })
  const links = (used && !used.links ? [] : Array.isArray(model.links) ? model.links : []).flatMap((l) => {
    if (top && !(inside.has(l.from) && inside.has(l.to))) return []
    if (!used) return [l]
    return [{ from: l.from, to: l.to, ...only('links', linkKeys, l) }]
  })
  let baseline: ModelInput | undefined
  if (model.baseline && (!used || used.baseline)) {
    const old = createAtlas(model.baseline)
    const before = createAtlas(old.input, { root: true })
    // The earlier version can have a column or a set that is gone, with a different name for the same thing.
    const same = used && { ...used, measures: names(before.measures, full.measures, used.measures) }
    const all = same && {
      ...same,
      sets: names(before.sets, full.sets, used.sets),
      baseline: false,
      hidden: used.hidden?.has('before') ? new Set(details(old.input)) : undefined,
    }
    if (part === undefined || before.find(part)) baseline = share(old, all, part)
  }
  const { id, name, source, asOf, asOfKind } = model
  const day = asOf ?? (used && today(full, used))
  // A part keeps the numbers of its levels, so `at level 3` stays true.
  const lost = model.levelsAbove
  // The part itself is the top of the file, so only the levels above it are lost.
  const over = top ? levelsAbove(atlas.full.with({ focus: part })) - 1 : 0
  return {
    // The notes of an import name cells of the file of the sender, so no page has them.
    ...(used
      ? {
          ...(id && !used.hidden?.has('id') && { id }),
          ...(name && { name }),
          ...(source && { source }),
          ...(day && { asOf: day }),
          ...(asOf && asOfKind && { asOfKind }),
          ...(typeof lost === 'number' && { levelsAbove: lost }),
        }
      : Object.fromEntries(Object.entries(model).filter(([key]) => !parts.has(key)))),
    ...(columns.length && { measures: Object.fromEntries(columns) }),
    ...(top && { levelsAbove: over }),
    roots: root ? [root] : roots,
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

/** The date for a file with an age. The column with this date is perhaps not in the file. */
const today = (atlas: Atlas, used: Used) =>
  // The day of the sender goes beside the model, because it is not the date of the data.
  isDate(atlas.options.now) ||
  used.dated ||
  ![...used.measures].some((id) => atlas.measures.get(id)?.type === 'date')
    ? undefined
    : dayOf(atlas)

const itemWords = { dates: ['start', 'end'], layers: ['layer'], states: ['state'], moods: ['mood'] }
/** `Yearly spend` in a sentence is `yearly spend`, and `FTE` stays. */
const low = (s: string) => (/^\p{Lu}(?=\p{Ll}|\s\p{Ll})/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s)

const count = (list: readonly CapabilityInput[] | undefined): number =>
  (list ?? []).reduce((a, c) => a + 1 + count(c.children), 0)
/** An id can tell more than the name and the place, such as a cost centre. `payment-processing` tells the name again. */
const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
const named = (list: readonly CapabilityInput[] | undefined, path = ''): boolean =>
  (list ?? []).some((c, i) => {
    const place = path + (i + 1)
    const name = words(`${c.name} ${c.short ?? ''}`)
    return (
      (c.id !== undefined &&
        String(c.id) !== place &&
        [...words(String(c.id))].some((w) => !name.has(w))) ||
      named(c.children, place + '.')
    )
  })
const described = (list: readonly CapabilityInput[] | undefined): boolean =>
  (list ?? []).some((c) => !!c.description || described(c.children))

/** Units have no names of people, and a column with their names often has the role `owner` too. */
const unit =
  /\b(units?|departments?|teams?|divisions?|organi[sz]ations?|afdelinge?r?|enhed(?:er)?|abteilung(?:en)?)$/i

/** What is in the model of a file. `atlas` is the complete model. */
export function holdsOf(
  model: ModelInput,
  atlas: Atlas,
  part?: string,
  /** The titles of the columns of the lists with marked capabilities. */
  lists: readonly string[] = [],
  /** The number of capabilities, and the word for the groups round them, when the file has only those of a list. */
  only?: { count: number; group: string },
): Holds {
  const full = atlas.full
  const file = createAtlas(model, { root: true })
  // A column that the model declares, but that has no value, is not data.
  const measures = [...file.measures.values()].filter((m) => m.coverage > 0)
  const sets = [...file.sets.values()].filter((s) => s.items.some((i) => i.nodes.length))
  const old = model.baseline ? createAtlas(model.baseline).input.roots : undefined
  const names = count(model.roots)
  const before = count(old)
  const links = model.links?.length ?? 0
  const name = part === undefined ? undefined : createAtlas(atlas.input, { root: true }).find(part)?.name
  /** `the change programmes with dates`, because a date or a state is more than the names of the programmes. */
  const withMore = (id: string, label: string) => {
    const has = details({ roots: [], sets: { [id]: model.sets![id] } }).map((x) => x.slice(id.length + 1))
    const more = Object.entries(itemWords).filter(([, keys]) => keys.some((k) => has.includes(k)))
    return 'the ' + low(label) + (more.length ? ' with ' + listed(more.map(([word]) => word)) : '')
  }
  const columns = [
    ...measures.map((m) => 'the ' + low(m.label)),
    ...sets.map((x) => withMore(x.id, x.label)),
  ]
  // A long list says less than its first names. All of them are in `measures` and `sets`.
  const some = columns.length > 9 ? 6 : columns.length
  // In a file with only a list, each capability has the id of its place in the complete model, or its own id.
  const own = named(only ? atlas.full.input.roots : model.roots)
  const all = [
    (only === undefined
      ? many(names, 'name') + (name ? ` in ${name}` : '')
      : `only the ${many(only.count, 'capability', 'capabilities')} of the list`) +
      (own ? ` with their ids` : ''),
    ...(only && names > only.count
      ? [
          `the ${names - only.count > 1 ? `names of their ${number(names - only.count)} ${only.group}s` : `name of their ${only.group}`}`,
        ]
      : []),
    ...columns.slice(0, some),
    ...(columns.length > some ? [many(columns.length - some, 'more column')] : []),
    ...(links ? [many(links, 'link')] : []),
    ...(before ? [`an earlier version with ${many(before, 'name')}`] : []),
    ...(described(model.roots) ? ['the descriptions'] : []),
  ]
  // The rows can repeat a column of the file, a fact about the tree, or the gap between two columns of the file.
  const labels = new Set([...measures, ...sets].map((x) => x.label))
  const marked = [...new Set(lists)].filter((title) => {
    const gap = /^Gap \((.+) - (.+)\)$/.exec(title)?.slice(1)
    return (
      ![title, title.replace(/ \([^()]*\)$/, '')].some((x) => labels.has(x)) &&
      !gap?.every((x) => labels.has(x)) &&
      !/^(Domain|Part|Group|Parent|Level|Id|Name)$/.test(title)
    )
  })
  const people = [
    ...measures.filter(
      (m) => /^(text|category)$/.test(m.type) && (personal.test(m.label) || comment.test(m.label)),
    ),
    ...sets.filter((s) => personal.test(s.label) || (s.role === 'owner' && !unit.test(s.label))),
  ]
    .map((x) => x.label)
    .concat(marked.filter((m) => personal.test(m) || comment.test(m)))
  const inList = (label: string) => marked.some((m) => m === label || m.startsWith(label + ' ('))
  return {
    names,
    measures: measures.map((m) => m.label),
    sets: sets.map((s) => s.label),
    links,
    before,
    ...(name && { part: name }),
    descriptions: described(model.roots),
    ids: own,
    people,
    marked,
    left: [
      ...[...full.measures.values()].filter((m) => m.coverage > 0 && !measures.some((x) => x.id === m.id)),
      ...[...full.sets.values()].filter((s) => s.items.length && !sets.some((x) => x.id === s.id)),
    ]
      .map((x) => x.label)
      .filter((label) => !inList(label)),
    says:
      `This file has ${listed(all)}.` +
      (marked.length
        ? ` The list of the marked capabilities also has ${listed(marked.map((m) => 'the ' + low(m)))}.`
        : '') +
      (people.length ? ` Names of people can be in ${listed(people.map((p) => 'the ' + low(p)))}.` : ''),
  }
}
