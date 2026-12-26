import type { Atlas } from '../../model/atlas.js'
import { allLevels, groupCount, isDeep, levelName } from '../../model/count.js'
import type { ItemSet, Node } from '../../model/types.js'
import { decimal } from '../../views/view.js'

// The words that all headlines share: what a capability is called at each level, and the names in a sentence. A
// thing has the same words in each headline, also when two views tell about it.

/** The most letters of a headline, when the names permit it. */
export const room = 90

/** The word for one capability, and for more. */
export type Noun = readonly [one: string, many: string]
const last: Noun = ['capability', 'capabilities']
/** Capabilities with their level behind them: `capabilities at level 2`. All words for a level are from `count.ts`. */
export const capabilitiesAt = (level: string): Noun => {
  const end = level.trim() && ' ' + level.trim()
  return [last[0] + end, last[1] + end]
}

/** The part that is open: the picture has only what is inside it. It is undefined for the full model. */
export function openedOf(atlas: Atlas): Node | undefined {
  const { focus } = atlas.options
  if (focus === undefined || atlas.find(focus)) return undefined
  // A model with one capability at the top hides it, but it can be the open one.
  return atlas.full.find(focus) ?? atlas.full.with({ root: true }).find(focus)
}

/** True when some capabilities of the picture stand for others inside them. */
export const isCombined = (atlas: Atlas) => atlas.leaves.some((l) => atlas.below(l) > 0)
/** What the capabilities of the picture are called: `capabilities`, or `capabilities at level 2`. */
export const leafNoun = (atlas: Atlas): Noun => capabilitiesAt(levelName(atlas))
/** What the capabilities below all others are called. A level that the picture hides makes no difference. */
export const lowestNoun = (atlas: Atlas): Noun => leafNoun(allLevels(atlas))
/** What the largest parts of the picture are called, such as domains. A list has only capabilities. */
export function topNoun(atlas: Atlas): Noun {
  const inside = atlas.domains.filter((d) => d.children.length || atlas.below(d))
  if (!inside.length) return last
  if (atlas.options.focus === undefined) return ['domain', 'domains']
  return inside.length === atlas.domains.length && !isDeep(atlas) ? ['group', 'groups'] : ['part', 'parts']
}
/** What the groups of the picture are called: `groups`, or `groups at level 2` in a model with many levels. */
export function groupNoun(atlas: Atlas): Noun {
  const { groups } = atlas
  if (!groups.length || groups.every((g) => g.implicit)) return topNoun(atlas)
  return [groupCount(atlas, 1).slice(2), groupCount(atlas, 2).slice(2)]
}
/** True when each part of the top level is one capability, so that the parts say nothing new. */
export const flat = (atlas: Atlas) => atlas.domains.every((d) => !d.children.length)

/** `1 group`, `90 groups`. */
export const things = (n: number, [one, many]: Noun) => decimal(n) + ' ' + (n === 1 ? one : many)
/** `1 other group`, `5 other groups`. */
export const others = (n: number, [one, many]: Noun) => things(n, ['other ' + one, 'other ' + many])
/** `both groups` or `all 3 groups`. */
export const all = (n: number, noun: Noun) => (n === 2 ? 'both ' + noun[1] : 'all ' + things(n, noun))
/** `24 groups`, but `the 90 groups at level 2`, for the end of a part. */
export const whole = (n: number, noun: Noun) => (/ at /.test(noun[1]) ? 'the ' : '') + things(n, noun)
/** `none of the 8 groups`, but `neither of the 2 groups`. */
export const none = (n: number, noun: Noun) => (n === 2 ? 'neither' : 'none') + ' of the ' + things(n, noun)
/** `6 of 24 groups`, `6 of the 90 groups at level 2`, `all 24 groups`, `no group`, or `the only group`. */
export const part = (n: number, of: number, noun: Noun) =>
  !n
    ? 'no ' + noun[0]
    : n < of
      ? decimal(n) + ' of ' + whole(of, noun)
      : of < 2
        ? 'the only ' + noun[0]
        : all(n, noun)
/** `6 of the 24 groups`, for a sentence that goes on with the rule for these ones: `with a gap of 1 or more`. */
export const partOf = (n: number, of: number, noun: Noun) =>
  n && n < of ? decimal(n) + ' of the ' + things(of, noun) : part(n, of, noun)
/** `is` or `are`, and other pairs of words, for a number. */
export const one = (n: number, single: string, more: string) => (n === 1 ? single : more)
export const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase())

/** A name that a reader can take for other words of the sentence. */
const hard = /[,;:“”]|^(all|any|both|each|no|none|one|only|others?|some|the)\b|^[\d.%]+$|^\d+%/i
/** A name in a sentence. One that is hard to read gets quotes. */
export function plain(name: string) {
  const s = name.replace(/\s+/g, ' ').trim()
  return hard.test(s) ? '“' + s.replace(/[“”]/g, '"') + '”' : s
}

/** Names in a sentence. A comma comes before the last "and" when a name has an "and" itself. */
export function join(names: readonly string[]) {
  if (names.length < 2) return names[0] ?? ''
  const own = names.some((n) => / and /i.test(n))
  return names.slice(0, -1).join(', ') + (own ? ', and ' : ' and ') + names[names.length - 1]
}
/** The first names, and how many others there are. */
export const listed = (names: readonly string[], most = 3) =>
  names.length <= most
    ? join(names)
    : names.slice(0, most - 1).join(', ') + ' and ' + decimal(names.length - most + 1) + ' others'
/** The names of items, such as systems. */
export const itemNames = (items: readonly { name: string }[], most = 3) =>
  listed(
    items.map((i) => plain(i.name)),
    most,
  )

const roles: Readonly<Record<string, Noun>> = {
  products: ['product', 'products'],
  journeys: ['journey', 'journeys'],
  programmes: ['programme', 'programmes'],
  systems: ['system', 'systems'],
  units: ['unit', 'units'],
}
/** What the items of a set are called: the role of the set, because a view can use products in place of journeys. */
export const itemNoun = (set: ItemSet | undefined, usual: keyof typeof roles): Noun =>
  roles[set?.role ?? ''] ?? roles[usual]

/** A domain can have groups, and also capabilities that are in no group. Then these are only a part of it. */
export const isRest = (node: Node) => node.implicit && node.leaves.length < node.domain.leaves.length
/** The capability that a node stands for. CapViz adds a group to each domain without one. */
export const realOf = (node: Node) => (node.implicit ? node.domain : node)

/** The names of the full model, or of the open part, because its name comes first in the sentence. */
const scope = (atlas: Atlas) =>
  atlas.memo('names around a headline', () =>
    openedOf(atlas) ? atlas.with({ level: undefined }) : atlas.full,
  )
const usedIn = (atlas: Atlas) =>
  atlas.memo('names in a headline', () => {
    const used = new Map<string, Node[]>()
    for (const node of atlas.nodes)
      for (const s of new Set([node.name, node.short])) {
        const list = used.get(s)
        if (list) list.push(node)
        else used.set(s, [node])
      }
    return used
  })

let short = false
/** Run something with the short names of the capabilities. They are for a sentence that is too long. */
export function withShort<T>(make: () => T): T {
  const old = short
  short = true
  try {
    return make()
  } finally {
    short = old
  }
}

/** The name, and what makes it clear when two capabilities have the same one. */
function clear(atlas: Atlas, node: Node, brief: boolean): [name: string, mark: string] {
  const all = scope(atlas)
  const used = usedIn(all)
  const alone = (s: string) => (used.get(s)?.length ?? 1) < 2
  if (brief && alone(node.short)) return [node.short, '']
  if (alone(node.name)) return [node.name, '']
  const { parent } = all.find(node.id) ?? node
  const twins = used.get(node.name)!.filter((x) => x.name === node.name && x.id !== node.id)
  if (!twins.length) return [node.name, '']
  if (!parent && twins.every((x) => x.parent)) return [node.name, ` (the ${topNoun(all)[0]})`]
  if (!parent || twins.some((x) => x.parent?.name === parent.name)) return [node.name, ` (${node.id})`]
  return [node.name, parent.name === node.name ? ` (part of ${parent.name})` : ` (${parent.name})`]
}
/** The name of these capabilities. A domain can have more than one row of them, with a group between two rows. */
function restName(node: Node, name: (n: Node) => string) {
  const [first, ...more] = node.leaves
  if (!more.length) return name(first)
  const rows = new Set(
    node.domain.leaves.map((l) => l.group).filter((g) => g.implicit && g.leaves.length > 1),
  )
  return rows.size > 1
    ? `${name(first)} and ${more.length} more of ${name(node.domain)}`
    : 'the rest of ' + name(node.domain)
}
/** The name of a capability in a sentence. It means one thing only. */
export function nameOf(atlas: Atlas, node: Node, brief = short): string {
  if (isRest(node)) return restName(node, (n) => nameOf(atlas, n, brief))
  const [name, mark] = clear(atlas, realOf(node), brief)
  return plain(name) + mark
}
/** The same name for a row of a table, where it needs no quotes. */
export function rowName(atlas: Atlas, node: Node): string {
  if (isRest(node)) return capital(restName(node, (n) => rowName(atlas, n)))
  const real = realOf(node)
  const [name, mark] = clear(atlas, real, false)
  return (name === real.name ? name : capital(name)) + mark
}
/** The names in the order of the list. "The rest of X and Y" would also be the rest of Y, so a rest comes last. */
export const namesOf = (atlas: Atlas, nodes: readonly Node[]) =>
  [...nodes.filter((n) => !isRest(n)), ...nodes.filter(isRest)].map((n) => nameOf(atlas, n))
/** The capability of the model for a row. A few capabilities without a group have only the id of their domain. */
export const rowId = (node: Node) =>
  isRest(node) && node.leaves.length < 2 ? node.leaves[0].id : realOf(node).id
