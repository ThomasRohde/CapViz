import type { ItemSet, Measure, Node } from '../model/types.js'
import { decimal } from './view.js'
import type { Data } from './view.js'
import { lower, month } from './parts.js'

/** What the model knows, and what it does not know. All counts are of the lowest level of the full model. */

/** One kind of fact that a capability can have, such as a maturity or an owner. */
export interface Fact {
  /** The value of the parameter `fact`. */
  id: string
  /** The name of the tray. */
  label: string
  /** The word after "no": "owner", "yearly spend". */
  noun: string
  icon: Icon
  measure?: Measure
  /** The capabilities of the lowest level that have it. */
  known: ReadonlySet<Node>
  /** A short text for one capability, or undefined. */
  text: (node: Node) => string | undefined
}
export type Icon =
  | 'owner'
  | 'maturity'
  | 'target'
  | 'importance'
  | 'cost'
  | 'assessed'
  | 'systems'
  | 'links'
  | 'words'
  | 'time'
  | 'risk'
  | 'other'

/** More kinds than this make the pieces too small. */
export const mostFacts = 8

/** The kinds of facts, the most important one first. These are the roles that most views need. */
const first = ['maturity', 'target', 'importance', 'cost', 'assessed'] as const
/** The other roles, in the order in which they take a free place. The rest follows in the order of the model. */
const later = ['risk', 'people', 'tolerance', 'restart', 'advantage', 'load', 'automation', 'visibility']

const icons: Readonly<Record<string, Icon>> = {
  maturity: 'maturity',
  target: 'target',
  importance: 'importance',
  cost: 'cost',
  assessed: 'assessed',
  people: 'owner',
  tolerance: 'time',
  restart: 'time',
  risk: 'risk',
}

const one = (s: string) =>
  lower(s)
    .replace(/ies$/, 'y')
    .replace(/([^s])s$/, '$1')

export const article = (noun: string) => (/^[aeiou]/i.test(noun) ? 'an ' : 'a ') + noun

const cache = 'jigsaw '
/** The capabilities of the lowest level inside a visible one. It is the capability itself when nothing is below. */
export const lowest = (data: Data, node: Node): readonly Node[] => {
  const own = node.implicit ? node.parent! : node
  return data.atlas.full.find(own.id)?.leaves ?? [node]
}
export const allLowest = (data: Data): readonly Node[] =>
  data.atlas.memo(cache + 'lowest', () => data.atlas.leaves.flatMap((l) => lowest(data, l)))

function ofMeasure(data: Data, measure: Measure, icon: Icon): Fact {
  const { full } = data.atlas
  const number = measure.type === 'number' || measure.type === 'date'
  const known = data.atlas.memo(cache + measure.id, () => {
    const has = (l: Node) => (number ? full.number(measure, l) : full.value(measure, l)) !== undefined
    return new Set(allLowest(data).filter(has))
  })
  const text = (node: Node) => {
    const v = data.atlas.value(measure, node)
    if (v === undefined || Array.isArray(v)) return undefined
    if (measure.type === 'date') {
      const age = data.atlas.number(measure, node)
      return age === undefined ? undefined : month(data.atlas.today() - age)
    }
    return typeof v === 'number' ? decimal(v) + (measure.unit ? ' ' + measure.unit : '') : String(v)
  }
  return { id: measure.id, label: measure.label, noun: lower(measure.label), icon, measure, known, text }
}

function ofSet(data: Data, set: ItemSet, label: string, noun: string, icon: Icon): Fact {
  const known = data.atlas.memo(cache + 'set ' + set.id, () => {
    const inside = new Set(allLowest(data))
    const all = data.atlas.full.sets.get(set.id)!.items.flatMap((i) => i.nodes)
    return new Set(all.filter((l) => inside.has(l)))
  })
  const text = (node: Node) => {
    const items = set.items.filter((i) => i.nodes.includes(node))
    return items.length > 1 ? items.length + ' ' + lower(label) : items[0]?.name
  }
  return { id: 'set-' + set.id, label, noun, icon, known, text }
}

function ofLinks(data: Data): Fact {
  const known = data.atlas.memo(cache + 'links', () => {
    const inside = new Set(allLowest(data))
    return new Set(data.atlas.full.links.flatMap((l) => [l.from, l.to]).filter((l) => inside.has(l)))
  })
  const text = (node: Node) => {
    const { in: into, out } = data.atlas.degree(node)
    return into + out ? into + out + (into + out === 1 ? ' link' : ' links') : undefined
  }
  return { id: 'links', label: 'Links', noun: 'link', icon: 'links', known, text }
}

function ofWords(data: Data): Fact | undefined {
  const known = data.atlas.memo(
    cache + 'words',
    () => new Set(allLowest(data).filter((l) => l.description?.trim())),
  )
  if (!known.size) return undefined
  const text = (node: Node) => (node.description?.trim() ? 'Yes' : undefined)
  return { id: 'description', label: 'Description', noun: 'description', icon: 'words', known, text }
}

/** A model with names only has no kinds of its own. These are the ones that other views need most. */
const wish: [Icon, string][] = [
  ['owner', 'Owner'],
  ['maturity', 'Maturity'],
  ['importance', 'Importance'],
  ['cost', 'Cost'],
  ['systems', 'Systems'],
  ['links', 'Links'],
]

export interface Kinds {
  facts: Fact[]
  /** The number of kinds that have no place in the puzzle. */
  others: number
  /** True when the model has names and nothing else. */
  bare: boolean
  /** The kinds that most views need, and that no capability has. */
  absent: string[]
}
/** A part as a percentage. It is 0 or 100 only when that is exactly true. */
export const percent = (part: number) =>
  (part <= 0 ? 0 : part >= 1 ? 100 : Math.min(99, Math.max(1, Math.round(part * 100)))) + '%'
/** A capability can be right without a link or a system, so nobody can tell if such a hole is a fault. */
export const canBeRight = (f: Fact) => f.icon === 'links' || f.icon === 'systems'

/**
 * The kinds of facts that the puzzle shows, always in the same order: who, how good, how much, which systems and
 * which links. A free place goes to a measure with another role.
 */
export function kindsOf(data: Data): Kinds {
  const { measures } = data.atlas
  const used = new Set<string>()
  const list: Fact[] = []
  const units = data.set('units')
  if (units) list.push(ofSet(data, units, 'Owner', 'owner', 'owner'))
  for (const key of first) {
    const m = data.maybe(key)?.measure
    if (!m) continue
    used.add(m.id)
    list.push(ofMeasure(data, m, icons[key]))
  }
  const systems = data.set('systems')
  if (systems) list.push(ofSet(data, systems, systems.label, one(systems.label), 'systems'))
  if (data.has('links')) list.push(ofLinks(data))
  const words = ofWords(data)
  if (words) list.push(words)
  const rank = (m: Measure) => {
    const i = later.indexOf(m.role ?? '')
    return i < 0 ? later.length : i
  }
  const rest = [...measures.values()]
    .filter((m) => !used.has(m.id) && (m.declared || m.coverage > 0))
    .sort((a, b) => rank(a) - rank(b))
  const free = Math.max(0, mostFacts - list.length)
  for (const m of rest.slice(0, free)) list.push(ofMeasure(data, m, icons[m.role ?? ''] ?? 'other'))
  const labels = [...measures.values()].map((m) => m.label.toLowerCase())
  const absent = wish
    .map(([icon, label]) => ({ icon, noun: one(label) }))
    .filter((w) => !list.some((f) => f.icon === w.icon) && !labels.some((l) => l.includes(w.noun)))
    .map((w) => w.noun)
  const others = Math.max(0, list.length - mostFacts) + Math.max(0, rest.length - free)
  if (list.length) return { facts: list.slice(0, mostFacts), others, bare: false, absent }
  const nothing = { known: new Set<Node>(), text: () => undefined }
  const facts = wish.map(([icon, label]) => ({ id: icon, label, noun: one(label), icon, ...nothing }))
  return { facts, others: 0, bare: true, absent: [] }
}

/** The capabilities of the lowest level that miss a fact. */
export const missing = (data: Data, fact: Fact): readonly Node[] =>
  data.atlas.memo(cache + 'lost ' + fact.id, () => allLowest(data).filter((l) => !fact.known.has(l)))

/** The capabilities of the lowest level that have all these facts. */
export const complete = (data: Data, facts: readonly Fact[]): ReadonlySet<Node> =>
  new Set(allLowest(data).filter((l) => facts.every((f) => f.known.has(l))))

/** The number of capabilities at the lowest level. */
export const totalOf = (data: Data) => allLowest(data).length

/** True when the picture has all capabilities of the lowest level. */
export const isWhole = (data: Data) => data.atlas.leaves.every((l) => !data.atlas.below(l))
