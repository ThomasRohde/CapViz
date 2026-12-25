import type { Atlas } from '../../model/atlas.js'
import type { ItemSet, Node } from '../../model/types.js'
import { count, decimal } from '../../views/view.js'
import { say as tell } from '../tell.js'
import type { Teller, Telling } from '../tell.js'
import type { ProofRow } from '../types.js'

/** Make a headline. When it is about capabilities without a group, it does not mark their full domain. */
export const say: typeof tell = (text, nodes, ...proof) =>
  tell(
    text,
    nodes.flatMap((n) => (isRest(n) ? n.leaves : [n])),
    ...proof,
  )

/** The most letters of a headline, when the names permit it. */
const long = 90

/** The first text that is short enough, or the shortest one. The best text comes first. */
export const fit = (...texts: readonly string[]) =>
  texts.find((s) => s.length <= long) ?? texts.reduce((a, b) => (b.length < a.length ? b : a))

/** The level of the model that the picture shows, or 0 when it shows the last one. */
export const levelOf = (t: Telling): number =>
  t.combined ? Math.max(...t.atlas.leaves.map((l) => t.atlas.full.find(l.id)?.depth ?? l.depth)) : 0

/** The name of the opened part. It is undefined for the full model. */
export function openedOf({ atlas }: Telling): string | undefined {
  const [part] = atlas.trail.slice(-1)
  return part && nameOf(atlas.full, atlas.full.find(part.id)!)
}

/** Where the picture looks: `In Payments, at level 3`. It is empty for the full model with all its levels. */
function placeOf(part: string | undefined, level: number) {
  return [...(part ? ['In ' + part] : []), ...(level ? [(part ? 'at' : 'At') + ' level ' + level] : [])]
}

/**
 * A sentence that is also true without the picture: it names the opened part and the level first. `words` starts
 * with a small letter, or with a name when `named` is true. Without `level`, the numbers are the same at each level.
 */
export function told(
  t: Telling,
  words: string,
  { named = false, level = true }: { named?: boolean; level?: boolean } = {},
) {
  const place = placeOf(openedOf(t), level ? levelOf(t) : 0)
  if (place.length) return place.join(', ') + ', ' + words
  return named && !small.test(words) ? words : words[0].toUpperCase() + words.slice(1)
}

/** What a reader must know about the values of a higher level. */
export const combinedNote = (t: Telling, text = 'The value of each one combines all that is inside it.') =>
  t.combined ? ` The picture shows level ${levelOf(t)}. ${text}` : ''

/** A domain can have groups, and also capabilities that are in no group. Then these are only a part of it. */
const isRest = (node: Node) => node.implicit && node.leaves.length < node.domain.leaves.length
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
/** The words of CapViz that can stand before a name. */
const small = /^(the (rest of|only)|all|both|no) /
const isRest = (node: Node) => node.implicit && node.leaves.length < node.domain.leaves.length

/** How many capabilities at the same level have a name, so that one name does not stand for two of them. */
const twice = (atlas: Atlas) =>
  atlas.memo('headline names', () => {
    const times = new Map<string, number>()
    for (const n of atlas.nodes)
      for (const s of new Set([n.short, n.name])) times.set(s, (times.get(s) ?? 0) + 1)
    return times
  })
/** The name of a capability in a sentence. When two have the same name, the name above it comes in brackets. */
export function nameOf(atlas: Atlas, node: Node): string {
  if (isRest(node)) return restName(node, (n) => nameOf(atlas, n))
  const times = twice(atlas)
  const one = [node.short, node.name].find((s) => (times.get(s) ?? 0) < 2)
  if (one) return one
  // A group that CapViz adds to a domain has the name of the domain, and that is not a second one.
  const above = node.implicit ? node.parent?.parent : node.parent
  const same = atlas.nodes.filter((n) => n !== node && (n.short === node.short || n.name === node.short))
  const family = same.every((n) => atlas.path(n).includes(node) || atlas.path(node).includes(n))
  return family || !above ? node.short : node.short + ' (' + above.short + ')'
}
/** The names in the order of the list. "The rest of X and Y" would also be the rest of Y, so a rest comes last. */
export const namesOf = (atlas: Atlas, nodes: readonly Node[]) =>
  [...nodes.filter((n) => !isRest(n)), ...nodes.filter(isRest)].map((n) => nameOf(atlas, n))

/**
 * Names in a sentence. A name can have a comma or an "and" of its own, and then the sentence needs a stronger sign
 * between two names.
 */
export function listed(names: readonly string[], max = 3): string {
  const shown = names.slice(0, max),
    rest = names.length - shown.length
  const comma = shown.some((s) => s.includes(',')),
    and = shown.some((s) => / and /i.test(s))
  const between = comma ? '; ' : ', '
  if (rest > 0) return shown.join(between) + (comma ? '; and ' : ' and ') + decimal(rest) + ' more'
  if (shown.length < 2) return shown[0] ?? ''
  const last = comma ? '; and ' : and ? ', and ' : ' and '
  return shown.slice(0, -1).join(between) + last + shown[shown.length - 1]
}

/** The capabilities of the picture that stand for these ones, which can come from a lower level. */
export const seenAs = ({ atlas }: Telling, nodes: readonly Node[]): Node[] => [
  ...new Set(nodes.flatMap((n) => atlas.visible(n.implicit ? (n.parent?.id ?? n.id) : n.id) ?? [])),
]

/** A row of a proof for a capability. */
export const rowOf = (node: Node, ...values: ProofRow['values']): ProofRow => ({
  id: node.implicit ? (isRest(node) && node.leaves.length < 2 ? node.leaves[0] : node.domain).id : node.id,
  name: isRest(node) ? restName(node, (n) => n.name).replace(/^the /, 'The ') : node.name,
  values,
})

/** `both groups` or `all 3 groups`. `counted` is the number with its noun, such as `3 groups`. */
export const every = (n: number, counted: string) =>
  n === 2 ? counted.replace(/^2 /, 'both ') : 'all ' + counted

/** `6 of 24 groups`, `all 24 groups`, `no group`, or `the only group`. */
export const part = (n: number, all: number, noun: string) =>
  !n
    ? `no ${noun}`
    : n < all
      ? `${decimal(n)} of ${count(all, noun)}`
      : all < 2
        ? `the only ${noun}`
        : every(n, count(all, noun))

/** `is` or `are`, and other pairs of words, for a number. */
export const one = (n: number, single: string, more: string) => (n === 1 ? single : more)

/** All elements with the largest value. */
export function tops<T>(list: readonly T[], value: (x: T) => number): { most: number; all: T[] } {
  let most = -Infinity
  for (const x of list) most = Math.max(most, value(x))
  return { most, all: list.filter((x) => Math.abs(value(x) - most) <= 1e-9 * Math.max(1, Math.abs(most))) }
}

const nouns: Readonly<Record<string, string>> = {
  products: 'product',
  journeys: 'journey',
  programmes: 'programme',
  systems: 'system',
  units: 'unit',
}
/** What one item of a set is called: its role, because a view can use products in place of journeys. */
export const itemNoun = (set: ItemSet | undefined, usual: string) => nouns[set?.role ?? ''] ?? usual

/**
 * What a group of the picture is called. CapViz adds a group to each domain without one, and then the group is the
 * domain, or the capability in a model without levels.
 */
export function groupNoun({ atlas }: Telling, groups: readonly Node[] = atlas.groups): string {
  if (!groups.length || !groups.every((g) => g.implicit)) return 'group'
  return groups.every((g) => !g.domain.children.length) ? 'capability' : atlas.topLevel
}
/** What the capabilities at the last level are called. In a deep model, there are more of them above it. */
export const lastLevel = (atlas: Atlas) => (atlas.full.levels.length > 3 ? ' at the last level' : '')

/**
 * The headlines that a slide has place for. The first one answers the question of the view, so it stays when its names
 * are long. Another one that is too long only takes the place of a better one.
 */
export const ready = (tellers: Readonly<Record<string, Teller>>): Readonly<Record<string, Teller>> =>
  Object.fromEntries(
    Object.entries(tellers).map(([id, tell]) => [
      id,
      (t: Telling) =>
        tell(t)
          .filter((h, i) => !i || h.text.length <= long)
          .slice(0, 4),
    ]),
  )
