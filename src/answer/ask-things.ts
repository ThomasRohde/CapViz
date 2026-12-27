import type { Atlas } from '../model/atlas.js'
import type { Item, ItemSet, Measure, Node } from '../model/types.js'
import { inside } from './filter-columns.js'
import { orderOf } from './filter-order.js'
import { dateText, withUnit } from './filter-read.js'
import { many, number } from './say.js'

// The rows and the columns of a pivot table: things such as the domains, the owners or the projects, and an amount of
// each one. Each question for a largest, a smallest, a total or a limit is one of these tables.

/** One thing that can have an amount: a domain, a capability, an owner, a project. */
export interface Thing {
  name: string
  /** The capabilities at the lowest level that belong to it. */
  leaves: readonly Node[]
  node?: Node
  item?: Item
  /** All items of a group, such as the applications of one vendor. */
  items?: readonly Item[]
}
/** All things of one kind. */
export interface Things {
  one: string
  more: string
  list: readonly Thing[]
  set?: ItemSet
}

/** An amount that each thing can have. */
export interface Amount {
  /** In a sentence: `mean maturity`, `run cost 2026`, `capabilities`. */
  label: string
  /** The title of its column. */
  title: string
  kind: 'sum' | 'mean' | 'count' | 'date'
  measure?: Measure
  /** What a count counts, when it is not the capabilities. */
  counts?: Things
  /** For a scale, its two ends. */
  scale?: readonly [number, number]
  /** True when a thing gets an equal part of what it shares with others of its kind. */
  parts?: boolean
  /** The amount comes from the list of the things, and not from their capabilities. */
  own?: boolean
  /** True for a priority in numbers, where 1 comes before 2. */
  first?: boolean
  /** The words of the question that a filter took, for a count of some capabilities. */
  taken?: string
  of(thing: Thing): number | undefined
  /** The amount without equal parts. */
  full?(thing: Thing): number | undefined
  says(v: number): string
}

/** What a person can call the items of a set. The first two words are for a sentence. */
const calls: Readonly<Record<string, readonly [one: string, more: string, words: string]>> = {
  units: [
    'owner',
    'owners',
    'owners?|managers?|(?:business |organi[sz]ation(?:al)? )?units?|teams?|departments?|leaders?|persons?|people',
  ],
  systems: [
    'system',
    'systems',
    'systems?|applications?|apps?|software|tools?|platforms?|technolog(?:y|ies)',
  ],
  products: ['product', 'products', 'products?|services?|offerings?'],
  journeys: ['journey', 'journeys', '(?:customer )?journeys?|process(?:es)?'],
  programmes: ['project', 'projects', '(?:change )?(?:projects?|programmes?|programs?|initiatives?)'],
  goals: ['goal', 'goals', '(?:strategic )?(?:goals?|objectives?)'],
}
const escape = (s: string) => s.replace(/[^\p{L}\p{N} ]/gu, '\\$&').toLowerCase()
const singular = (s: string) => s.replace(/([^aeiou])ies$/i, '$1y').replace(/([^su])s$/i, '$1')

/** The words for the items of a set, as a part of a regular expression. */
export function wordsOf(set: ItemSet): string {
  const own = [set.label, singular(set.label)].map(escape).filter((s) => s.length > 2)
  return [...own, ...(calls[set.role ?? ''] ? [calls[set.role!][2]] : [])].join('|')
}
/** A list of bad things. Its worst item has the highest severity, and not the weakest capabilities. */
export const isBad = (set: ItemSet) =>
  /\b(?:risks?|threats?|issues?|incidents?|problems?|findings?|pain points?|vulnerabilit\w+)\b/i.test(
    set.label,
  )

/** The role that a word asks for, also when the model has no such set. */
export const roleAsked = (word: string) =>
  Object.keys(calls).find((r) => new RegExp(`^(?:${calls[r][2]})$`, 'i').test(word))

const leavesOf = (nodes: readonly Node[]) => [...new Set(nodes.flatMap((n) => n.leaves))]

/** More than 12 different names make a column a text. It has names when it is not for remarks and has no sentences. */
const hasNames = (m: Measure, atlas: Atlas) =>
  !/comment|remark|\bnotes?\b|descri|reason|mail|phone|kommentar|bemærkning|beskrivelse/i.test(m.label) &&
  atlas.leaves.every((n) => {
    const v = atlas.value(m, n)
    return typeof v !== 'string' || (v.length <= 60 && !/[.!?;\n] +\S+ \S+ \S/.test(v))
  })

/** Some data has no list of owners, but a column with an own name, such as `Accountable person`. */
export const peopleIn = (atlas: Atlas): ItemSet | undefined =>
  atlas.memo('owners in a column', () => {
    if ([...atlas.sets.values()].some((s) => s.role === 'units' && s.items.length)) return undefined
    const columns = [...atlas.measures.values()].filter((m) =>
      /\b(?:owners?|accountable|responsible|managers?|ejer|ansvarlig)\b/i.test(m.label),
    )
    const column =
      columns.find((m) => m.type === 'category') ??
      columns.find((m) => m.type === 'text' && hasNames(m, atlas))
    if (!column) return undefined
    // The file can have `ann`, and the model says that a person reads `Ann Hill`.
    const labels = new Map(column.categories.map((c) => [c.value, c.label]))
    const by = new Map<string, Node[]>()
    for (const n of atlas.leaves) {
      const v = atlas.value(column, n)
      const name = typeof v === 'string' && (labels.get(v) ?? v).trim()
      if (name) by.set(name, [...(by.get(name) ?? []), n])
    }
    const items = [...by].map(
      ([name, nodes], index): Item => ({ id: name, name, index, steps: [], nodes, data: {} }),
    )
    if (!items.length) return undefined
    return {
      id: column.id,
      label: column.label,
      role: 'units',
      items,
      layers: [],
      periods: [],
      dated: false,
    }
  })

export function itemsOf(set: ItemSet, atlas: Atlas): Things {
  // `22 our systems` is no English.
  const label = set.label.replace(/^(?:our|the|all|my) (?=.)/i, '')
  const [one, more] = /s$/.test(label)
    ? [singular(label), label].map(inside)
    : (calls[set.role ?? ''] ?? [label, label + 's'].map(inside))
  return atlas.memo('things ' + set.id, () => ({
    one,
    more,
    set,
    list: set.items.map((item) => ({ name: item.name, leaves: leavesOf(item.nodes), item })),
  }))
}
/** The items of a set by one of its columns with words: the vendors of the applications. */
export function groupsOf(set: ItemSet, atlas: Atlas): { label: string; things: Things }[] {
  return atlas.memo('groups of ' + set.id, () => {
    const keys = new Set(set.items.flatMap((i) => Object.keys(i.data)))
    return [...keys].flatMap((key) => {
      if (/^(?:id|name|short|color|description|start|end|url|link|capabilities)$/i.test(key)) return []
      const by = new Map<string, Item[]>()
      for (const i of set.items) {
        const v = i.data[key]
        if (typeof v === 'string' && v.trim()) by.set(v.trim(), [...(by.get(v.trim()) ?? []), i])
      }
      // A column where each item has its own words is a note, and not a kind.
      // The states of four projects, and P1 to P3, are kinds in a short list too.
      const few = by.size > set.items.length * 0.7
      const kinds = by.size < set.items.length && (key === 'state' || !!orderOf([...by.keys()]))
      if (by.size < 2 || (few && !kinds)) return []
      const list = [...by].map(([name, items]) => ({
        name,
        items,
        leaves: leavesOf(items.flatMap((i) => i.nodes)),
      }))
      const one = inside(singular(key))
      return [{ label: key, things: { one, more: one.replace(/([^aeiou])y$/, '$1ie') + 's', set, list } }]
    })
  })
}

const nodesOf = (nodes: readonly Node[], one: string, more = one + 's'): Things => ({
  one,
  more,
  list: nodes.map((node) => ({ name: node.name, leaves: node.leaves, node })),
})
export const domainsOf = (atlas: Atlas) => nodesOf(atlas.domains, 'domain')
export const lowestOf = (atlas: Atlas, inside?: Node) =>
  nodesOf(inside?.leaves ?? atlas.leaves, 'capability', 'capabilities')
export const partsOf = (node: Node) =>
  nodesOf(node.children.length ? node.children : [node], `part of ${node.name}`, `parts of ${node.name}`)
export function levelOf(atlas: Atlas, level: number): Things | undefined {
  const nodes = atlas.nodes.filter((n) => n.depth === level && !n.implicit)
  if (!nodes.length) return undefined
  return level === 1 && atlas.domains.length === nodes.length
    ? domainsOf(atlas)
    : nodesOf(nodes, `capability at level ${level}`, `capabilities at level ${level}`)
}

const plus = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)
const tidy = (v: number) => Number(v.toFixed(2))

/** In how many things of the same kind each capability is. */
const timesIn = (set: ItemSet, atlas: Atlas): ReadonlyMap<string, number> =>
  atlas.memo('times in ' + set.id, () => {
    const out = new Map<string, number>()
    for (const { leaves } of itemsOf(set, atlas).list)
      for (const l of leaves) out.set(l.id, (out.get(l.id) ?? 0) + 1)
    return out
  })
/** The capabilities of a thing that others of its kind have too. */
export const sharedOf = ({ leaves }: Thing, set: ItemSet, atlas: Atlas) => {
  const times = timesIn(set, atlas)
  return leaves.filter((l) => times.get(l.id)! > 1)
}

/**
 * The capabilities that somebody wrote in the list by name. All others in it have the owner of a group above them.
 * Without a clear list, nobody knows, and then there is nothing.
 */
export function writtenIn(set: ItemSet, atlas: Atlas): ReadonlySet<string> | undefined {
  const refs = set.items.flatMap((i) => (Array.isArray(i.data.capabilities) ? i.data.capabilities : []))
  const ids = refs.map((r: unknown) =>
    typeof r === 'string' ? r : (r as { capability?: unknown })?.capability,
  )
  return ids.length && ids.every((id) => typeof id === 'string' && atlas.full.find(id))
    ? new Set(ids as string[])
    : undefined
}

/**
 * A sheet can give an amount to a domain, and other amounts to the capabilities in it. The amount of the domain is
 * the one that counts, so the reader must know that the capabilities do not give it.
 */
export function givenAbove(
  atlas: Atlas,
  m: Measure,
  { name, leaves, node }: { name?: string; leaves: readonly Node[]; node?: Node },
): string | undefined {
  const v = node ? atlas.number(m, node) : atlas.overall(m)
  const known = leaves.map((l) => atlas.number(m, l)).filter((x) => x !== undefined)
  if (v === undefined || !known.length) return undefined
  const sum = m.aggregate === 'sum'
  const theirs = plus(known) / (sum ? 1 : known.length)
  if (Math.abs(theirs - v) <= 1e-6 * Math.max(1, Math.abs(v))) return undefined
  const says = (x: number) => withUnit(Number(x.toFixed(2)), m.unit)
  const label = inside(m.label)
  const count = many(known.length, 'capability', 'capabilities')
  const one = known.length === 1
  const rest = sum
    ? `${one ? 'adds' : 'add'} up to ${says(theirs)}`
    : `${one ? 'has' : 'have'} a mean of ${says(theirs)}`
  return node && node.data[m.id] !== undefined
    ? `The data gives ${says(v)} to ${name} itself. Its ${count} at the lowest level ${rest}.`
    : `Some groups${name === undefined ? '' : ` in ${name}`} have ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label} of their own, and this number uses it. The ${count} at the lowest level ${rest}.`
}

/** The words of a label as a pattern, with or without an s at the end of each one. */
const pattern = (words: readonly string[]) =>
  new RegExp(`\\b${words.map((w) => w.replace(/s$/, '') + 's?').join(' ')}\\b`)
const isYear = (word: string) => /^20\d\d$/.test(word)

/**
 * The measure that a sentence names, and the words for it. The longest label comes first, because `Maturity` is also a
 * part of `Maturity (to-be)`. `Run cost` is the label `Run cost 2026` too. But `maturity` alone is never the target
 * `Maturity 2028`, when the data has the maturity of today.
 */
export function labelIn(
  atlas: Atlas,
  has: (words: RegExp) => boolean,
): { measure: Measure; words: RegExp } | undefined {
  const numbers = [...atlas.measures.values()]
    .filter((m) => m.coverage > 0 && m.type === 'number')
    .sort((a, b) => b.label.length - a.label.length)
    .map((measure) => ({
      measure,
      words: measure.label
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean),
    }))
  const full = numbers.find(({ words }) => words.length && has(pattern(words)))
  if (full) return { ...full, words: pattern(full.words) }
  const now = numbers.some(({ measure }) => measure.role === 'maturity')
  const short = numbers
    .filter(({ measure, words }) => words.some(isYear) && !(now && measure.role === 'target'))
    .map((n) => ({ ...n, words: n.words.filter((w) => !isYear(w)) }))
    // Of `Run cost 2025` and `Run cost 2026`, the one with the role is the cost of this model.
    .sort((a, b) => b.words.length - a.words.length || Number(!!b.measure.role) - Number(!!a.measure.role))
    .find(({ words }) => words.length && has(pattern(words)))
  return short && { ...short, words: pattern(short.words) }
}

/** An attribute of the capabilities, added up or as a mean. A pool keeps only the capabilities of one part. */
export function measured(atlas: Atlas, m: Measure, things: Things, pool?: ReadonlySet<string>): Amount {
  const sum = m.aggregate === 'sum'
  const name = inside(m.label)
  const { set } = things
  const single = things.list.every((t) => t.node && !t.node.children.length)
  const values = (t: Thing, part: boolean) => {
    const times = part && set ? timesIn(set, atlas) : undefined
    return t.leaves.flatMap((l) => {
      const v = !pool || pool.has(l.id) ? atlas.number(m, l) : undefined
      return v === undefined ? [] : [v / (times?.get(l.id) ?? 1)]
    })
  }
  const of = (t: Thing, part: boolean) => {
    if (t.node && !pool) return atlas.number(m, t.node)
    const list = values(t, part)
    return list.length ? plus(list) / (sum ? 1 : list.length) : undefined
  }
  const parts = sum && !!set && things.list.some((t) => sharedOf(t, set, atlas).length)
  return {
    label: sum || single ? name : `mean ${name.replace(/^mean /, '')}`,
    title: (sum || single ? m.label : `Mean ${name}`) + (m.unit && ` (${m.unit})`),
    kind: sum ? 'sum' : 'mean',
    measure: m,
    ...(!sum && { scale: m.domain }),
    parts,
    of: (t) => of(t, sum),
    ...(parts && { full: (t: Thing) => of(t, false) }),
    says: (v) => withUnit(tidy(v), m.unit),
  }
}

/** How far the things are from their target. */
export function gapOf(atlas: Atlas, things: Things, pool?: ReadonlySet<string>): Amount | undefined {
  const role = (r: string) => [...atlas.measures.values()].find((m) => m.role === r && m.type === 'number')
  const [now, target] = [role('maturity'), role('target')]
  if (!now || !target) return undefined
  const single = things.list.every((t) => t.node && !t.node.children.length)
  return {
    label: `${single ? '' : 'mean '}gap to the target`,
    title: `${single ? 'Gap' : 'Mean gap'} to the target`,
    kind: 'mean',
    measure: now,
    of(t) {
      if (t.node && !pool) return atlas.gap(now, target, t.node)
      const list = t.leaves.flatMap((l) =>
        !pool || pool.has(l.id) ? (atlas.gap(now, target, l) ?? []) : [],
      )
      return list.length ? plus(list) / list.length : undefined
    },
    says: (v) => number2(v),
  }
}
const number2 = (v: number) => withUnit(tidy(v), '')

/** How many capabilities a thing has. */
export const capabilitiesOf = (pool?: ReadonlySet<string>): Amount => ({
  label: 'capabilities',
  title: 'Capabilities',
  kind: 'count',
  of: ({ leaves }) => (pool ? leaves.filter((l) => pool.has(l.id)).length : leaves.length),
  says: number,
})
/** How many items of a set a thing has, such as the systems of a domain. */
export function countOf(counts: Things, pool?: ReadonlySet<string>): Amount {
  return {
    label: counts.more,
    title: counts.more[0].toUpperCase() + counts.more.slice(1),
    kind: 'count',
    counts,
    of({ leaves, items }) {
      // The applications of a vendor are its own ones, and not all that share a capability with them.
      if (items && !pool && items.every((i) => counts.set?.items.includes(i))) return items.length
      const own = new Set(leaves.filter((l) => !pool || pool.has(l.id)))
      return counts.list.filter((c) => c.leaves.some((l) => own.has(l))).length
    },
    says: number,
  }
}

/** A column of the list itself, such as the budget of each project. The unit stands after its name. */
export interface OwnColumn {
  key: string
  label: string
  unit: string
}
export function columnsOfItems(set: ItemSet, atlas: Atlas): OwnColumn[] {
  return atlas.memo('columns of ' + set.id, () => {
    const keys = new Set(
      set.items.flatMap((i) =>
        Object.entries(i.data).flatMap(([k, v]) => (typeof v === 'number' ? [k] : [])),
      ),
    )
    return [...keys].map((key) => {
      const [, label = key, unit = ''] = /^(.*\S) *\(([^()]+)\)$/.exec(key) ?? []
      return { key, label, unit }
    })
  })
}
/** A priority in numbers begins with 1. */
export const isPlace = (label: string) =>
  /^(?:prio(?:rity|ritet|rität)?|rank(?:ing)?|order)$/i.test(label.trim())
export const firstSaid = (label: string) =>
  `CapViz takes the lowest number as the highest ${label}, so 1 comes before 2.`

/** A number of the items themselves. */
export const ownAmount = ({ key, label, unit }: OwnColumn): Amount => ({
  label: inside(label),
  ...(isPlace(label) && { first: true }),
  title: key,
  kind: 'sum',
  own: true,
  of({ item, items = item ? [item] : [] }) {
    const list = items.flatMap((i) => {
      const v = i.data[key]
      return typeof v === 'number' && Number.isFinite(v) ? [v] : []
    })
    return list.length ? plus(list) : undefined
  },
  says: (v) => withUnit(tidy(v), unit),
})

/** The start or the end of an item, as months since the year 0. A system has the end of its support there. */
export function dateOf(set: ItemSet, which: 'start' | 'end'): Amount | undefined {
  if (!set.dated || !set.items.some((i) => i[which] !== undefined)) return undefined
  const label = which === 'end' && set.role === 'systems' ? 'end of support' : which
  return {
    label,
    title: label[0].toUpperCase() + label.slice(1),
    kind: 'date',
    own: true,
    of: ({ item }) => item?.[which],
    says: () => '',
  }
}
/** The date as the file has it. */
export const dateIn = ({ item }: Thing, which: 'start' | 'end') => String(item?.data[which] ?? '')
export const dateSaid = (thing: Thing, which: 'start' | 'end') => dateText(dateIn(thing, which))

/** `12 domains`, or `1 domain`. */
export const counted = (n: number, { one, more }: Pick<Things, 'one' | 'more'>) => many(n, one, more)
