import type { Atlas } from '../model/atlas.js'
import type { Headline } from './types.js'

/** A sentence without its names and numbers, and what was in their places. */
export interface Pattern {
  words: readonly string[]
  /** Each one has the text of the sentence. A list such as `A, B and C` is one name. */
  names: readonly string[]
  numbers: readonly string[]
  /** The names and the numbers in their order. */
  slots: readonly string[]
}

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
      const s = part.replaceAll(name, () => found[k++])
      names.push(s)
      slots.push(s)
      words.push(name)
    } else if (/\d/.test(part)) {
      const s = part.replace(/,$/, '')
      numbers.push(s)
      slots.push(s)
      words.push(amount)
    } else words.push(part.toLowerCase())
  }
  return { words, names, numbers, slots }
}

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
  const sizes = [domains, groups, leaves, full.domains, full.groups, full.leaves].map((l) => l.length)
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
  // Two sentences with one set of numbers are one fact, also when the sentences tell the size of the model only.
  if (m.all.size > 1 && m.all.size === n.all.size && [...m.all].every((x) => n.all.has(x))) return true
  const shared = [...m.own].filter((x) => n.own.has(x))
  if (!shared.length) return false
  if (shared.length > 1 && shared.length === Math.min(m.own.size, n.own.size)) return true
  const nodes = new Set(a.nodes)
  const subject = b.nodes.some((id) => nodes.has(id)) || p.names.some((s) => q.names.includes(s))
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
  let most = 0.5
  list.forEach((h, i) => {
    const score = likeness(was, patternOf(h.text, atlas)) + (i === at ? 0.1 : 0)
    if (score > most) [best, most] = [h, score]
  })
  return best
}

/** Values side by side. A value can be a list of names, and then a comma or `and` does not show where it ends. */
const beside = (list: readonly string[]) =>
  list.some((s) => / and |, /.test(s)) ? list.join('; ') : list.join(', ').replace(/, ([^,]*)$/, ' and $1')

/** What is different between two forms of one headline, in one sentence with the old and the new number. */
export function difference(old: string, now: string, atlas: Atlas): string {
  const [a, b] = [patternOf(old, atlas), patternOf(now, atlas)]
  if (likeness(a, b) < 0.5) return 'The data does not say this now, so this slide has a new headline.'
  let [was, is] = [a.slots, b.slots]
  // The same sentence with other values: compare each place. In another sentence, compare all values.
  if (a.words.join(' ') === b.words.join(' ')) {
    const other = was.map((s, i) => s !== is[i])
    ;[was, is] = [was.filter((_, i) => other[i]), is.filter((_, i) => other[i])]
  } else [was, is] = [was.filter((s) => !is.includes(s)), is.filter((s) => !was.includes(s))]
  if (was.length && is.length) return `It was ${beside(was)}, and now it is ${beside(is)}.`
  if (is.length) return `${beside(is)} ${is.length > 1 ? 'are' : 'is'} new in it.`
  if (was.length) return `${beside(was)} ${was.length > 1 ? 'are' : 'is'} not in it now.`
  return 'The words are new, and the values are the same.'
}
