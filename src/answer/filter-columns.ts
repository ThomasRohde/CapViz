import type { Atlas } from '../model/atlas.js'
import { measureRoles, setRoles } from '../model/roles.js'
import { ModelError } from '../model/types.js'
import type { ItemSet, Measure, Node } from '../model/types.js'
import { key, meant, plain } from './filter-near.js'
import { listed, number } from './say.js'

/** The role that a word means: `owner` and `owners` are `units`, and `spend` is `cost`. */
export function roleWord(word: string): string | undefined {
  if (
    word === 'needs' ||
    word === 'aspect' ||
    Object.hasOwn(setRoles, word) ||
    Object.hasOwn(measureRoles, word)
  )
    return word
  const p = plain(word)
  return Object.entries({ ...measureRoles, ...setRoles }).find(
    ([, names]) => names.includes(p) || names.includes(p + 's'),
  )?.[0]
}

/** The attribute with this name, label or role. */
export function measureOf(atlas: Atlas, word: string): Measure | undefined {
  const all = [...atlas.measures.values()]
  // CapViz takes the unit out of a name such as `Cost (million euro)`.
  const p = plain(word.replace(/\s*[([][^()[\]]+[)\]]$/, ''))
  return (
    atlas.measures.get(word) ??
    all.find((m) => plain(m.id) === p || plain(m.label) === p) ??
    // The column `Cost EUR` has the name `Cost` and the unit `EUR` now. Its name in the file still finds it.
    all.find((m) => m.unit && [m.id, m.label].some((n) => plain(n + m.unit) === plain(word))) ??
    all.find((m) => m.role && m.role === roleWord(word))
  )
}
export function setOf(atlas: Atlas, word: string): ItemSet | undefined {
  const all = [...atlas.sets.values()]
  const p = plain(word)
  return (
    atlas.sets.get(word) ??
    all.find((s) => plain(s.id) === p || plain(s.label) === p) ??
    all.find((s) => s.role && s.role === roleWord(word))
  )
}
export const columnsOf = (atlas: Atlas) => [
  ...[...atlas.measures.values()].map((m) => m.label),
  ...[...atlas.sets.values()].map((s) => s.label),
]

/** Something that each capability can have: a fact about the tree, an attribute, a set or the gap to the target. */
export interface Column {
  /** The name that finds this column again. */
  key: string
  /** The name for a person, with the unit. */
  title: string
  /** The name in the middle of a sentence, for one capability: `owner`, and not `Owners`. */
  one: string
  unit: string
  kind: 'number' | 'date' | 'words' | 'set' | 'place'
  measure?: Measure
  set?: ItemSet
  /** The things that the column counts, one and more of them: `application` and `applications`. */
  counts?: readonly [string, string]
  /** The value, or the list of names. It is `undefined` when there is none. */
  of: (node: Node) => unknown
  /** More names that are also correct for this capability, such as the domain when only a part is open. */
  also?: (node: Node) => readonly string[]
}

/** The name of one thing from a list: `owner` from `Owners`. */
const single = (s: string) =>
  s
    .replace(/([^aeiou])ies$/i, '$1y')
    .replace(/(ss|sh|ch|x)es$/i, '$1')
    .replace(/([^su])s$/i, '$1')
/** A name in the middle of a sentence. `IT cost` and `FTE` keep their capitals. */
export const inside = (s: string) =>
  /^\p{Lu}[\p{Ll}\s]/u.test(s) && !/^\p{Lu}\s/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s

/** Months since the year 0 as a date, for the mean of some dates. */
export const month = (v: number) =>
  `${Math.floor(v / 12)}-${String((Math.floor(v) % 12) + 1).padStart(2, '0')}`

const round = (v: number, digits: number) => Number(v.toFixed(digits))

/** What stands above a capability in the full model, from the top. */
function above(atlas: Atlas, node: Node): Node[] {
  const { full } = atlas
  const list: Node[] = []
  for (let n = full.find(node.id)?.parent; n; n = n.parent) list.unshift(n)
  return list
}

const facts: Readonly<Record<string, (atlas: Atlas) => Omit<Column, 'key' | 'unit'>>> = {
  id: () => ({ title: 'Id', one: 'id', kind: 'words', of: (n) => n.id }),
  name: () => ({ title: 'Name', one: 'name', kind: 'words', of: (n) => n.name }),
  level: () => ({ title: 'Level', one: 'level', kind: 'number', of: (n) => n.depth }),
  domain: (atlas) => ({
    title: atlas.topLevel === 'part' ? 'Part' : 'Domain',
    one: 'domain',
    kind: 'place',
    of: (n) => n.domain.name,
    // Inside an opened part, the domain of the full model is still the domain of a capability.
    also: (n) => {
      if (atlas.options.focus === undefined) return []
      const [top] = above(atlas, n)
      return top ? [top.name] : []
    },
  }),
  // The groups between a domain and a capability, on any level. Only a domain has a column of its own.
  in: (atlas) => ({
    title: 'Group',
    one: 'group',
    kind: 'place',
    of: (n) => above(atlas, n).at(-1)?.name,
    also: (n) => above(atlas, n).flatMap((p) => [p.name, p.short, p.id]),
  }),
  parent: () => ({ title: 'Parent', one: 'parent', kind: 'words', of: (n) => n.parent?.name }),
  needs: (atlas) => ({
    title: 'Needs',
    one: 'number of suppliers',
    kind: 'number',
    of: (n) => atlas.degree(n).in,
  }),
  supplies: (atlas) => ({
    title: 'Supplies',
    one: 'number of receivers',
    kind: 'number',
    of: (n) => atlas.degree(n).out,
  }),
}
export const factNames = Object.keys(facts)

/** Keep what a column gives for a capability. A filter asks for the same values many times. */
function kept(atlas: Atlas, name: string, of: Column['of']): Column['of'] {
  const known = atlas.memo('filter values ' + name, () => new Map<Node, unknown>())
  return (node) => {
    if (!known.has(node)) known.set(node, of(node))
    return known.get(node)
  }
}

function measured(atlas: Atlas, m: Measure): Column {
  const labels = new Map(m.categories.map((c) => [c.value, c.label]))
  // Below a level that a person chose, a value is a mean. It has two decimals, as a person sees it.
  const digits = atlas.options.level === undefined ? 9 : 2
  const unit = m.type === 'date' ? '' : m.unit
  // A row of numbers, such as the load of each week, is too much when one of them is.
  const series = m.type === 'series'
  const label = series ? 'Highest ' + inside(m.label) : m.label
  return {
    key: m.id,
    title: label + (unit && ` (${unit})`),
    one: inside(label),
    unit,
    kind: m.type === 'number' || series ? 'number' : m.type === 'date' ? 'date' : 'words',
    measure: m,
    of: kept(atlas, m.id, (n) => {
      const v = atlas.value(m, n)
      if (v === undefined || v === null || v === '') return undefined
      if (m.type === 'date') return typeof v === 'number' ? month(v) : String(v)
      if (Array.isArray(v)) return series ? v.reduce((a, b) => Math.max(a, b)) : v.join('; ')
      if (typeof v === 'number') return Number.isFinite(v) ? round(v, digits) : undefined
      return m.type === 'category' ? (labels.get(String(v)) ?? String(v)) : v
    }),
  }
}

function listing(atlas: Atlas, s: ItemSet): Column {
  const names = () =>
    atlas.memo('filter items ' + s.id, () => {
      const map = new Map<Node, string[]>()
      for (const item of s.items)
        for (const node of item.nodes) {
          const own = map.get(node)
          if (!own) map.set(node, [item.name])
          else if (!own.includes(item.name)) own.push(item.name)
        }
      return map
    })
  return {
    key: s.id,
    title: s.label,
    one: inside(single(s.label)),
    unit: '',
    kind: 'set',
    set: s,
    of: (n) => names().get(n),
  }
}

/** The column that a word names, or an error that names the nearest one. */
export function columnOf(atlas: Atlas, word: string): Column {
  const found = maybeColumn(atlas, word)
  if (found) return found
  if (/^(gap|target\s*-\s*maturity)$/i.test(word)) {
    const [now, target] = [measureOf(atlas, 'maturity'), measureOf(atlas, 'target')]
    const text = 'gap is the target minus the maturity, and '
    if (now && target)
      throw new ModelError(
        'wrong-column',
        `${text}${(now.type === 'number' ? target : now).label} has no numbers`,
        'gap',
      )
    const absent = now ? 'target' : 'maturity'
    throw new ModelError('no-gap', `${text}the model has no ${absent}`, absent)
  }
  throw new ModelError(
    'unknown-column',
    `There is no column ${word}.${meant(word, [...factNames, 'gap', ...columnsOf(atlas)], 40)}`,
    word,
  )
}

export function maybeColumn(atlas: Atlas, word: string): Column | undefined {
  // An attribute of the model can have the name `In`. Then it is stronger than a fact that few people know.
  const own = word !== 'in' || !(atlas.measures.has('in') || atlas.sets.has('in'))
  if (own && Object.hasOwn(facts, word)) return { key: word, unit: '', ...facts[word](atlas) }
  const m = measureOf(atlas, word)
  if (m) return measured(atlas, m)
  const s = setOf(atlas, word)
  if (s) return listing(atlas, s)
  // `With at least two applications` counts the names of a list.
  const counted = setOf(atlas, /^number of (.+)$/i.exec(word)?.[1] ?? '')
  if (counted) {
    const { of } = listing(atlas, counted)
    const label = inside(counted.label)
    return {
      key: `number of ${counted.id}`,
      title: `Number of ${label}`,
      one: `number of ${label}`,
      counts: [single(label), label],
      unit: '',
      kind: 'number',
      of: kept(atlas, 'number of ' + counted.id, (n) => (of(n) as string[] | undefined)?.length ?? 0),
    }
  }
  if (/^(gap|target\s*-\s*maturity)$/i.test(word)) {
    const [now, target] = [measureOf(atlas, 'maturity'), measureOf(atlas, 'target')]
    if (now?.type !== 'number' || target?.type !== 'number') return undefined
    return {
      key: 'gap',
      title: `Gap (${target.label} - ${now.label})`,
      one: 'gap',
      unit: '',
      kind: 'number',
      of: kept(atlas, 'gap', (n) => {
        const [a, b] = [atlas.number(now, n), atlas.number(target, n)]
        return a === undefined || b === undefined
          ? undefined
          : round(b - a, atlas.options.level === undefined ? 9 : 2)
      }),
    }
  }
  // One owner for each capability is often a plain text of the capability, and not a set.
  const role = roleWord(word)
  if (role && Object.hasOwn(setRoles, role)) {
    const text = [...atlas.measures.values()].find(
      (x) =>
        (x.type === 'category' || x.type === 'text') && [x.id, x.label].some((w) => roleWord(w) === role),
    )
    if (text) return measured(atlas, text)
  }
  return undefined
}

/** The names that a column can have, by their letters. With them, `Berg, Anna` is one owner and not two. */
export function namesOf(atlas: Atlas, column: Column): ReadonlyMap<string, string> {
  return atlas.memo('filter names ' + column.key, () => {
    const names = new Map<string, string>()
    const add = (v: unknown, as = v) => {
      if (v === undefined || typeof v === 'number') return
      const p = key(String(v))
      const old = names.get(p)
      // `anna berg` and `Anna Berg` are one name, and a person wants to read the second one.
      if (old === undefined || (old === old.toLowerCase() && String(v) !== old)) names.set(p, String(as))
    }
    column.set?.items.forEach((i) => add(i.name))
    column.measure?.categories.forEach((c) => add(c.label))
    // The file has `theirs`, and a person sees `Use theirs`. Both are correct.
    column.measure?.categories.forEach((c) => add(c.value, c.label))
    if (column.kind !== 'set')
      for (const n of atlas.leaves) {
        add(column.of(n))
        column.also?.(n).forEach((name) => add(name))
      }
    return names
  })
}

const text = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 })
const line = (v: unknown) => {
  const s = String(v).replace(/\s+/g, ' ').trim()
  return s.length > 100 ? s.slice(0, 99) + '…' : s
}

/** A number that the file writes as a word: 3 is `High`. A person knows the words, and not the numbers. */
export const wordsFor = ({
  kind,
  measure,
}: Partial<Pick<Column, 'kind' | 'measure'>>): { at: number; word: string }[] =>
  kind === 'number' && measure
    ? measure.categories
        .map((c) => ({ at: Number(c.value), word: c.label }))
        .filter((c) => Number.isFinite(c.at) && c.word)
        .sort((a, b) => a.at - b.at)
    : []

/** The values of a column in some words, for a person who asked for a value that is not there. */
export function valuesOf(
  atlas: Atlas,
  column: Pick<Column, 'of'> & Partial<Pick<Column, 'kind' | 'measure'>>,
  nodes: readonly Node[] = atlas.leaves,
): string {
  const all = nodes.flatMap((n) => [column.of(n)].flat()).filter((v) => v !== undefined)
  const steps = wordsFor(column).filter((c) => all.includes(c.at))
  if (steps.length) return listed(steps.map((c) => c.word))
  const numbers = all.filter((v) => typeof v === 'number')
  if (!all.length) return 'no values'
  if (numbers.length === all.length) {
    const [low, high] = [numbers.reduce((a, b) => Math.min(a, b)), numbers.reduce((a, b) => Math.max(a, b))]
    return `${text(low)} to ${text(high)}`
  }
  const names = [...new Set(all.map(line))].sort()
  return names.length > 10
    ? `${names.slice(0, 10).join(', ')} and ${number(names.length - 10)} more`
    : listed(names)
}
