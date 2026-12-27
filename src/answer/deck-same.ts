import type { Atlas } from '../model/atlas.js'
import { plain } from '../model/words.js'
import { listed } from './say.js'
import type { Headline } from './types.js'

/** A sentence without its names and numbers, and what was in their places. */
export interface Pattern {
  words: readonly string[]
  /** Each one has the text of the sentence. A list such as `A, B and C` is one name. */
  names: readonly string[]
  numbers: readonly string[]
  /** The names and the numbers in their order, with the small numbers that are words. */
  slots: readonly string[]
  /** The single names of each entry of `names`. */
  parts: ReadonlyMap<string, readonly string[]>
}

/** `Four are 2.5 points below` has a number too. `One` is often not a number, so it is not here. */
const spelled = /^(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)$/i

const name = '\u0001'
const amount = '\u0002'
const letter = /[\p{L}\p{N}]/u

/** All names that a sentence can have: the capabilities, and the items of the lists. The first letter finds them. */
const namesOf = (atlas: Atlas) =>
  atlas.full.memo('deck names', () => {
    const all = new Set<string>()
    const add = (a: Atlas) => {
      for (const n of a.nodes) for (const s of [n.name, n.short]) all.add(s)
      for (const set of a.sets.values()) for (const i of set.items) if (i.name) all.add(i.name)
    }
    add(atlas.full)
    if (atlas.full.baseline) add(atlas.full.baseline.full)
    const by = new Map<string, string[]>()
    // A long name goes first, because `Data quality` also has the name `Data` in it.
    for (const s of [...all].filter(Boolean).sort((a, b) => b.length - a.length))
      by.set(s[0], [...(by.get(s[0]) ?? []), s])
    return by
  })

/** Take the names and the numbers out of a sentence. A digit in a name such as `Tier 1` is not a number. */
export function patternOf(text: string, atlas: Atlas): Pattern {
  const by = namesOf(atlas)
  const found: string[] = []
  let rest = ''
  for (let i = 0; i < text.length; ) {
    const free = i === 0 || !letter.test(text[i - 1])
    const hit =
      free && by.get(text[i])?.find((s) => text.startsWith(s, i) && !letter.test(text[i + s.length] ?? ''))
    if (hit) {
      found.push(hit)
      rest += name
      i += hit.length
    } else rest += text[i++]
  }
  const names: string[] = []
  const numbers: string[] = []
  const slots: string[] = []
  const single = new Map<string, readonly string[]>()
  let k = 0
  const parts = rest.matchAll(
    new RegExp(
      `${name}(?:(?:, | and | or )${name})*(?: and \\d+ more)?|[-−]?\\d[\\d,]*(?:\\.\\d+)?(?:/\\d+)?%?|[\\p{L}']+`,
      'gu',
    ),
  )
  const words: string[] = []
  for (const [part] of parts) {
    if (part.startsWith(name)) {
      const from = k
      const s = part.replaceAll(name, () => found[k++])
      single.set(s, found.slice(from, k))
      names.push(s)
      slots.push(s)
      words.push(name)
    } else if (/\d/.test(part)) {
      const s = part.replace(/,$/, '')
      numbers.push(s)
      slots.push(s)
      words.push(amount)
    } else if (spelled.test(part)) {
      slots.push(part.toLowerCase())
      words.push(amount)
    } else words.push(part.toLowerCase())
  }
  return { words, names, numbers, slots, parts: single }
}

/** From this likeness, two sentences say the same kind of thing. */
const alike = 0.5

/** How much two sentences have the same words in the same order, from 0 to 1. */
export function likeness(a: Pattern, b: Pattern): number {
  const pairs = (p: Pattern) => p.words.map((w, i) => (p.words[i - 1] ?? '') + ' ' + w)
  const left = pairs(a)
  const right = pairs(b)
  if (!left.length || !right.length) return 0
  const rest = [...right]
  let same = 0
  for (const w of left) {
    const i = rest.indexOf(w)
    if (i < 0) continue
    same++
    rest.splice(i, 1)
  }
  return (2 * same) / (left.length + right.length)
}

/** The numbers that say something. How large the model is stands in many sentences, and it is not their news. */
function news(p: Pattern, atlas: Atlas) {
  const { domains, groups, leaves, full } = atlas
  // A picture of one part can stand at a high level, and its headline counts the last level of this part.
  const part = atlas.options.focus ? full.find(atlas.options.focus) : undefined
  const lists = [domains, groups, leaves, full.domains, full.groups, full.leaves, part?.leaves ?? []]
  const sizes = lists.map((l) => l.length)
  const known = new Set([...sizes, atlas.total, full.total].map(String))
  const plain = p.numbers.map((s) => s.replaceAll(',', ''))
  const left = plain.filter((s) => !known.has(s))
  return { all: new Set(plain), own: new Set(left.length ? left : plain) }
}

/**
 * True when a second slide with this headline says what the first one says: the same sentence, the same numbers, or
 * the same number about the same capability. `28% of the spend goes to Technology` is one fact in all its forms.
 */
export function repeats(a: Headline, b: Headline, atlas: Atlas): boolean {
  if (a.text === b.text) return true
  const [p, q] = [patternOf(a.text, atlas), patternOf(b.text, atlas)]
  const [m, n] = [news(p, atlas), news(q, atlas)]
  // `The plan closes 24 of 64 gaps, and nobody works on the other 40` also says `Nobody works on 40 of the 64 gaps`.
  const [few, many] = m.all.size < n.all.size ? [m.all, n.all] : [n.all, m.all]
  if (few.size > 1 && [...few].every((x) => many.has(x))) return true
  const shared = [...m.own].filter((x) => n.own.has(x))
  if (!shared.length) return false
  if (shared.length > 1 && shared.length === Math.min(m.own.size, n.own.size)) return true
  // `76 of 87 are below the target` and `The plan closes 62 of 76 gaps` share a total only. With a name it is one fact.
  const nodes = new Set(a.nodes)
  const alone = shared.length === Math.min(m.own.size, n.own.size)
  const subject = p.names.some((s) => q.names.includes(s)) || (alone && b.nodes.some((id) => nodes.has(id)))
  // A small whole number is the same by accident. `28%` or `2.5` with the same name is not.
  return subject && shared.some((x) => x.replace(/\D/g, '').length > 1)
}

/** The new headline that says the same kind of thing as an old one, or nothing. `at` is its place in the old list. */
export function successor(
  old: string,
  list: readonly Headline[],
  atlas: Atlas,
  at?: number,
): Headline | undefined {
  const same = list.find((h) => h.text === old)
  if (same) return same
  const was = patternOf(old, atlas)
  let best: Headline | undefined
  let most = alike
  list.forEach((h, i) => {
    const score = likeness(was, patternOf(h.text, atlas)) + (i === at ? 0.1 : 0)
    if (score > most) [best, most] = [h, score]
  })
  return best
}

const isNumber = (s: string) => /^[-−]?\d/.test(s) || spelled.test(s)
/** The names behind a headline, when they are a few and the sentence does not have all of them. */
export function namesBehind({ text, nodes }: Headline, atlas: Atlas): string[] | undefined {
  if (nodes.length < 2 || nodes.length > 12) return undefined
  const all = nodes.flatMap((id) => atlas.full.find(id) ?? [])
  const told = all.every((n) => text.includes(n.name) || (!!n.short && text.includes(n.short)))
  return told ? undefined : all.map((n) => n.name)
}

/** The names that are new behind a headline and those that are gone. Nothing when they are the same. */
export function newsOfNames(was: readonly string[], now: readonly string[]): string {
  const come = now.filter((n) => !was.includes(n))
  const go = was.filter((n) => !now.includes(n))
  const verb = (l: readonly string[]) => (l.length > 1 ? 'are' : 'is')
  const out: string[] = []
  if (come.length)
    out.push(`${listed(come)} ${verb(come)} new among the ${now.length} behind this headline.`)
  if (go.length) out.push(`${listed(go)} ${verb(go)} not among them now.`)
  return out.join(' ')
}

/**
 * What is different between two forms of one headline, in a sentence with the old and the new number. `names` is
 * `false` when another sentence tells which names come and go.
 */
export function difference(old: string, now: string, atlas: Atlas, named = true): string {
  const [a, b] = [patternOf(old, atlas), patternOf(now, atlas)]
  const near = likeness(a, b)
  if (near < alike) return 'The data does not say this now, so this slide has a new headline.'
  // The same sentence with other values: compare each place. In another sentence, compare all values.
  const same = a.words.join(' ') === b.words.join(' ')
  // `3.8 and 2.2` next to `61 and 2.7` is no comparison when the two sentences are about different things.
  if (!same && (near < 0.8 || a.numbers.length !== b.numbers.length))
    return `The data says it in another way now. Before, it was: ${old}.`
  const other = (p: Pattern, q: Pattern) =>
    p.slots.filter((s, i) => (same ? s !== q.slots[i] : !q.slots.includes(s)))
  const [was, is] = [other(a, b), other(b, a)]
  const lists = [was, is].some((l) => l.some((s) => (a.parts.get(s) ?? b.parts.get(s) ?? []).length > 1))
  // In another sentence, a name and a number that come together say nothing. The numbers go first, and then the names.
  const apart = lists || (!same && [was, is].every((l) => l.some(isNumber)))
  const values = (l: readonly string[]) => (apart ? l.filter(isNumber) : l)
  const out: string[] = []
  const [from, to] = [values(was), values(is)]
  if (from.length && to.length) out.push(`It was ${listed(from)}, and now it is ${listed(to)}.`)
  if (apart || !out.length) {
    // Of a list of names, only those that come and go are news.
    const names = (p: Pattern) => [...p.parts.values()].flat()
    const [left, right] = [names(a), names(b)]
    const verb = (l: readonly string[]) => (l.length > 1 ? 'are' : 'is')
    const come = right.filter((s) => !left.includes(s))
    const go = left.filter((s) => !right.includes(s))
    if (named && come.length) out.push(`${listed(come)} ${verb(come)} new in it.`)
    if (named && go.length) out.push(`${listed(go)} ${verb(go)} not in it now.`)
  }
  if (!named && !out.length) return ''
  return out.join(' ') || 'The values are the same, in other words or in another order.'
}

/** The numbers in the words of a person that CapViz said before for this picture, and does not say now. */
export function oldNumbers(text: string, old: string, now: string, atlas: Atlas): string[] {
  const [mine, was, is] = [text, old, now].map((t) => new Set(patternOf(t, atlas).numbers))
  return [...mine].filter((x) => was.has(x) && !is.has(x))
}

/** What a person must know whose own headline stands above a picture for which CapViz says something else now. */
export function newsFor(old: string, now: string, atlas: Atlas): string {
  const [a, b] = [patternOf(old, atlas), patternOf(now, atlas)]
  const moved = a.slots.flatMap((s, i) => (s === b.slots[i] ? [] : [[s, b.slots[i]]]))
  const [one] = moved
  return a.words.join(' ') === b.words.join(' ') && moved.length === 1 && one.every((s) => s && isNumber(s))
    ? `Look: the number of CapViz for this picture was ${one[0]} and is ${one[1]} now.`
    : `Look: CapViz said about this picture: ${old}. It says now: ${now}.`
}

/** The model that a deck was made for. The names tell later if new data is a new version or another organisation. */
export interface DeckModel {
  name: string
  /** The names at the first two levels, at most 200. */
  names: readonly string[]
}
export function modelOf({ full }: Atlas): DeckModel {
  const names = full.nodes.filter((n) => n.depth <= 2).map((n) => n.name)
  return { name: full.name, names: [...new Set(names)].slice(0, 200) }
}

/**
 * The number of names that this data does not have, when that is more than half of them. An id is no proof: two
 * organisations can both have a capability `1.2`.
 */
export function otherModel({ names }: DeckModel, { full }: Atlas): number | undefined {
  const now = new Set(full.nodes.map((n) => plain(n.name)))
  const gone = names.filter((n) => !now.has(plain(n))).length
  return gone * 2 > names.length ? gone : undefined
}
