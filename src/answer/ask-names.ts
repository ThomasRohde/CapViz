import type { Atlas } from '../model/atlas.js'
import type { Item, ItemSet, Node } from '../model/types.js'
import { ideasOf, isKnown, isNeutral, isPhrase, split, stemsOf } from './ask-words.js'
import type { Word } from './ask-words.js'
import { many, number } from './say.js'

// What a question names: a part of the model, a capability, a system or another item, and a time.

/** A thing of the model that a question can name. */
export type Named =
  | { kind: 'part' | 'capability'; node: Node }
  | { kind: 'item'; item: Item; set: ItemSet; node?: undefined }
interface Entry {
  is: Named
  name: string
  stems: string[]
}
interface Index {
  /** The names that have a word. */
  by: Map<string, Entry[]>
  /** All words of the names, the columns and their values, in full. */
  words: string[]
}

/** All names of the model, at all levels, by their words. */
export function namesOf(atlas: Atlas): Index {
  // A picture can show a higher level, but a person knows all names.
  const all = atlas.with({ level: undefined })
  return all.memo('names in questions', () => {
    const by = new Map<string, Entry[]>()
    const words = new Set<string>()
    const add = (is: Named, name: string) => {
      const stems = [...new Set(stemsOf(name))]
      for (const s of stems) {
        const list = by.get(s)
        if (list) list.push({ is, name, stems })
        else by.set(s, [{ is, name, stems }])
      }
      for (const w of split(name)) if (w.length > 4) words.add(w)
    }
    for (const node of all.nodes) {
      const is: Named = { kind: node.children.length ? 'part' : 'capability', node }
      add(is, node.name)
      if (node.short !== node.name) add(is, node.short)
    }
    for (const set of all.sets.values())
      for (const item of set.items) if (item.nodes.length) add({ kind: 'item', item, set }, item.name)
    // `Severity` is a column, and no wrong spelling of the value `Security`.
    const told = [...all.sets.values()].flatMap((set) =>
      set.items.flatMap((i) =>
        Object.entries(i.data).flatMap(([k, v]) => (typeof v === 'string' && v.length < 40 ? [k, v] : [k])),
      ),
    )
    for (const text of new Set([...told, ...[...all.measures.values()].map((m) => m.label)]))
      for (const w of split(text)) if (w.length > 4) words.add(w)
    return { by, words: [...words] }
  })
}

/** One name in a question. */
export interface Match {
  is: Named
  /** The places of its words in the question. */
  at: number[]
  /** The question has all words of the name, side by side. */
  full: boolean
  /** The other names of the same list with the same words, such as `Berg, Anna`. */
  spellings: string[]
  /** What a person reads about it. */
  text: string
  /** The part that the question names with it: `Cleaning in Schools`. */
  place?: Node
  /** All parts that have a capability with this name at the same level, when the question does not say which one. */
  twins?: readonly Node[]
  /** The question leaves it out, as in `not in Payments` and `outside Payments`. */
  not?: boolean
}

const small = '(?: (?:the|our|all|of|in|inside|within|domain|area|part|group|for|by|from|those|ones))*$'
/** `Not in`, `not owned by`, `outside`, `except in` before a name. */
const leaves = new RegExp(
  '\\b(?:not (?:(?:in|inside|within|under|of|by|from|part of|(?:owned|run|led|managed|used|supported) by|belong(?:ing)? to)\\b)|' +
    'outside|without|except|excluding|excludes?|besides|other than|apart from|aside from|but not|leaving out|leave out|' +
    `ignoring|ignore|not counting|not including|all but|everything but|minus)${small}`,
)
/**
 * Words that choose. `Outside Payments` leaves Payments out, also when a goal has the name `Grow outside Europe`. So such
 * a word is a part of a name only between other words of it, or when the question has the complete name.
 */
const choosing = new Set(
  (
    'outside without except excluding excluded exclude excludes minus besides not no none never nobody nothing only ' +
    'more less most least fewer fewest than before after since until till between during within above below over under ' +
    'both either neither each every all other others rest remaining apart aside ignoring ignore leave leaving left ' +
    'per share percent average mean total sum together worst best highest lowest biggest largest smallest cheapest ' +
    'first second third last next previous this versus compare compared how many much which what when who why where'
  ).split(' '),
)
/** Mark the names that a question leaves out. A picture must not open them. */
export const withLeft = (names: readonly Match[], words: readonly Word[]): Match[] => {
  const text = (from: number, to: number) =>
    words
      .slice(from, to)
      .map((w) => w.text)
      .join(' ')
  let last = -1
  let out = false
  return names.map((n) => {
    const between = text(last + 1, n.at[0])
    // `Outside Payments and Lending` leaves both out.
    out = leaves.test(between) || (out && /^(?:and|or|nor|and in|or in|and the|,)?$/.test(between.trim()))
    const after = text(n.at.at(-1)! + 1, n.at.at(-1)! + 5)
    last = n.at.at(-1)!
    return out || /^(?:do|does|did) not (?:own|run|manage|lead|use|support)\b/.test(after)
      ? { ...n, not: true }
      : n
  })
}

/** The role of a set that a word in the question asks for: `the Claims unit` is a unit. */
const kinds: Readonly<Record<string, string>> = {
  who: 'units',
  system: 'systems',
  product: 'products',
  journey: 'journeys',
  project: 'programmes',
  goal: 'goals',
}
// A word for one of these ideas can also be a name: `What happens if finance stops?`
const light = new Set(['customer', 'staff', 'trouble', 'money', 'rival'])
/** Does this word belong to the question itself, and not to a name? */
const structural = (s: string) => ideasOf(s).some((i) => !light.has(i))

/**
 * The things that the question names, in its order. `subject` is true for a question that needs one, such as `What
 * happens if finance stops?` There, a usual word can be a name too.
 */
export function named(
  words: readonly Word[],
  atlas: Atlas,
  ideas: ReadonlySet<string>,
  subject: boolean,
): Match[] {
  const { by } = namesOf(atlas)
  const free = words.map((w) => w.stem)
  const wish = new Set(Object.entries(kinds).flatMap(([idea, role]) => (ideas.has(idea) ? [role] : [])))
  // A capital letter inside a sentence makes a usual word a name, but not when each word has one.
  const capitals = words.filter((w) => /^\p{Lu}/u.test(w.raw)).length
  const marked = (i: number) =>
    i > 0 && /^\p{Lu}\p{Ll}/u.test(words[i].raw) && capitals < Math.max(4, words.length * 0.6)
  /** A word that is in names only. `Processing` says less than `payment`. */
  const special = (i: number) =>
    (!isKnown(words[i].stem) && !isNeutral(words[i].stem)) || marked(i) || words[i].text === 'cyber'
  const usual = (at: readonly number[]) => !at.some(special)
  /** A word beside the match that changes the meaning: `data centre` is not a `Contact centre`. */
  const other = (i: number) => {
    const s = words[i]?.stem
    return !!s && !isNeutral(s) && !ideasOf(s).length
  }
  /** `The capital of France` is not `Capital management`, because no name in the model has `France`. */
  const elsewhere = (last: number) => {
    if (!/^(?:of|in|for|from)$/.test(words[last + 1]?.text ?? '')) return false
    const next = words.findIndex((w, i) => i > last + 1 && w.stem !== '')
    return next > 0 && /^\p{Lu}/u.test(words[next].raw) && other(next) && !by.has(words[next].stem)
  }
  /** `The Risk team` and `what does Risk own` are about an owner, also when a domain has this name. */
  const owner = (at: readonly number[]) =>
    /^(?:teams?|units?|departments?|owns?)$/.test(words[at[at.length - 1] + 1]?.text ?? '') ||
    /^(?:owned|run) by( the)?$/.test(
      words
        .slice(Math.max(0, at[0] - 3), at[0])
        .map((w) => w.text)
        .join(' ')
        .replace(/^.*(?=\b(?:owned|run) by)/, ''),
    )
  const allowed = (at: readonly number[], full: boolean, entry: Entry) => {
    const [first, last] = [at[0], at[at.length - 1]]
    if (entry.is.kind === 'item' && entry.is.set.role === 'units' && owner(at)) return true
    if (full) {
      if (/^\p{Ll}/u.test(words[first].raw) && words[last + 1]?.text === 'of' && elsewhere(last))
        return false
      if (!usual(at)) return true
      // `Capacity planning` can be a capability, and it is also a usual expression.
      if (at.length > 1) return subject || !isPhrase(entry.name)
      return subject && !structural(words[first].stem) && !other(first - 1) && !other(last + 1)
    }
    if (other(first - 1) || elsewhere(last)) return false
    // `A cyber attack` stops something, and it is not the capability `Cyber security`.
    if (/^(?:attacks?|incidents?|breach|breaches|threats?)$/.test(words[last + 1]?.text ?? '')) return false
    if (!usual(at)) return true
    const free = (s: string) => !structural(s) && !isNeutral(s)
    return subject && at.every((i) => free(words[i].stem)) && !other(last + 1)
  }
  const found: Match[] = []
  while (found.length < 4) {
    let best: { entry: Entry; at: number[]; full: boolean; rank: number[] } | undefined
    let equal: Entry[] = []
    for (const s of new Set(free))
      for (const entry of (s && by.get(s)) || []) {
        const at = placeOf(entry, free, words)
        if (at.length < entry.stems.length) {
          while (at.length && choosing.has(words[at[0]].text)) at.shift()
          while (at.length && choosing.has(words[at.at(-1)!].text)) at.pop()
          if (!at.length) continue
        }
        // `Price` and `Pricing` have one stem, but they are not one name.
        const alike = entry.stems.length > 1 || plural(split(entry.name)[0], words[at[0]].text)
        const full = at.length === entry.stems.length && alike
        if (!allowed(at, full, entry)) continue
        // After the first two numbers, the same words have more than one meaning, and the highest level wins.
        const wished = entry.is.kind === 'item' && wish.has(entry.is.set.role ?? '')
        const owns = wished && entry.is.kind === 'item' && entry.is.set.role === 'units' && owner(at)
        const rank = [
          at.reduce((a, i) => a + (special(i) ? 1 : 0.4), (full ? 0.5 : 0) + (owns ? 1 : 0)),
          wished ? 1 : 0,
          -(entry.is.node?.depth ?? 9),
          at.length / entry.stems.length,
        ]
        const [clear, order] = best ? [compare(rank, best.rank, 2), compare(rank, best.rank)] : [1, 1]
        if (clear > 0) equal = []
        if (clear >= 0) equal.push(entry)
        if (order > 0) best = { entry, at, full, rank }
      }
    if (!best) break
    const { entry, at, full } = best
    const things = new Set([thing(entry.is)])
    const others = equal.filter(({ is }) => !things.has(thing(is)) && things.add(thing(is)))
    found.push({
      is: entry.is,
      at,
      full,
      spellings: others.filter((o) => again(o, entry)).map((o) => o.name),
      text: tell(
        entry,
        others,
        at.map((i) => words[i].raw),
      ),
    })
    for (const i of at) free[i] = ''
  }
  return found.sort((a, b) => a.at[0] - b.at[0])
}

const above = (node: Node) => {
  const list: Node[] = []
  for (let n = node.parent; n; n = n.parent) list.push(n)
  return list
}
/**
 * Two domains can each have a capability `Cleaning`. `Cleaning in Schools` is the one below `Schools`, and `Cleaning`
 * alone can be each of them.
 */
export function placed(names: readonly Match[], words: readonly Word[], atlas: Atlas): Match[] {
  const { by } = namesOf(atlas)
  const same = (node: Node): Node[] => {
    const stems = [...new Set(stemsOf(node.name))]
    const like = (by.get(stems[0]) ?? []).filter(
      (e) => e.is.node && e.stems.length === stems.length && stems.every((s) => e.stems.includes(s)),
    )
    return [...new Set([node, ...like.map((e) => e.is.node!)])]
  }
  const out: Match[] = []
  for (let i = 0; i < names.length; i++) {
    const [one, next] = [names[i], names[i + 1]]
    if (one.is.kind === 'item' || !one.full) {
      out.push(one)
      continue
    }
    const all = same(one.is.node)
    const between = next && words.slice(one.at.at(-1)! + 1, next.at[0]).map((w) => w.text)
    if (
      next?.is.node &&
      next.full &&
      between?.some((w) => /^(?:in|within|inside|under|of|from)$/.test(w)) &&
      between.every((w) => /^(?:in|within|inside|under|of|from|the|our|domain|area|group|part)$/.test(w))
    ) {
      const places = same(next.is.node)
      const [node, ...more] = all.filter((n) => above(n).some((p) => places.includes(p)))
      if (node && !more.length) {
        const place = above(node).find((p) => places.includes(p))!
        out.push({
          ...one,
          is: { kind: node.children.length ? 'part' : 'capability', node },
          at: [...one.at, ...next.at],
          spellings: [],
          text: `${node.name} in ${place.name}`,
          place,
        })
        i++
        continue
      }
    }
    const twins = all.filter((n) => n.depth === (one.is.node as Node).depth)
    out.push(twins.length > 1 ? { ...one, twins } : one)
  }
  return out
}

/** A capability can have a short name too, and both names are the same thing. */
const thing = (n: Named): object => (n.kind === 'item' ? n.item : n.node)
const plural = (a: string, b: string) => a === b || a + 's' === b || a === b + 's'
const compare = (a: readonly number[], b: readonly number[], first = a.length) => {
  for (let i = 0; i < first; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}
/** The longest row of words in the question that are in the name. Small words can stand between them. */
function placeOf({ stems }: Entry, free: readonly string[], words: readonly Word[]) {
  let best: number[] = []
  for (let from = 0; from < free.length; from++) {
    const used = new Set<string>()
    const at: number[] = []
    for (let i = from; i < free.length; i++) {
      if (!words[i].stem) continue
      if (!stems.includes(free[i]) || used.has(free[i])) break
      used.add(free[i])
      at.push(i)
    }
    if (at.length > best.length) best = at
  }
  return best
}

/** What a person reads about a name. When some things fit the words, it tells which one CapViz took. */
function tell({ is, name, stems }: Entry, others: readonly Entry[], words: readonly string[]) {
  const own = is.kind === 'item' ? is.item.name : is.node.name
  if (!others.length) return own
  const place = is.kind === 'item' ? `in ${is.set.label}` : `at level ${is.node.depth}`
  const equal = others.filter((o) => again(o, { is, name, stems }))
  return (
    `${own}, ${place}. ` +
    (equal.length === others.length
      ? is.kind === 'item'
        ? `The list has ${many(others.length + 1, 'spelling')} of this name`
        : `${many(others.length + 1, 'thing')} have this name`
      : `${number(others.length)} other ${others.length === 1 ? 'name has' : 'names have'} the ` +
        `${words.length === 1 ? 'word' : 'words'} ${words.join(' ')}`)
  )
}
/** Do two entries have the same words, in the same list? */
const again = (a: Entry, b: Entry) =>
  a.stems.length === b.stems.length &&
  a.stems.every((s) => b.stems.includes(s)) &&
  (a.is.kind === 'item' ? b.is.kind === 'item' && a.is.set === b.is.set : b.is.kind !== 'item')

const digits: Readonly<Record<string, number>> = Object.fromEntries(
  'one two three four five six seven eight nine ten eleven twelve'.split(' ').map((w, i) => [w, i + 1]),
)
const amounts: Readonly<Record<string, number>> = {
  ...digits,
  a: 1,
  an: 1,
  half: 0.5,
  'half a': 0.5,
  'half an': 0.5,
  'a half': 0.5,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
}
const amount = String.raw`(\d+(?:[.,]\d+)?|half an?|a half|half|${Object.keys(amounts)
  .filter((w) => !w.includes(' ') && w !== 'half')
  .sort((a, b) => b.length - a.length)
  .join('|')})`
const valueOf = (text: string) => amounts[text.toLowerCase()] ?? Number(text.replace(',', '.'))

/** The hours in a question, such as `for 4 hours` or `half a day`. */
export function hoursIn(question: string): { hours: number; text: string } | undefined {
  const units: Record<string, number> = { mi: 1 / 60, h: 1, d: 24, w: 168, mo: 730 }
  const m = new RegExp(
    String.raw`\b${amount}[\s-]*(and a half[\s-]*)?(minutes?|mins?|hours?|hrs?|h|days?|weeks?|months?)\b(\s+and a half)?`,
    'i',
  ).exec(question)
  if (!m) return undefined
  // `One day` can also mean `at some time`, but a person who says it after `for` means a time.
  const n = valueOf(m[1]) + (m[2] || m[4] ? 0.5 : 0)
  const unit = m[3].toLowerCase()
  const hours = Math.round(n * (units[unit[0]] ?? units[unit.slice(0, 2)]) * 100) / 100
  if (!(hours > 0)) return undefined
  const said = m[0].trim().replace(/\s+/g, ' ')
  const same = /^h/i.test(m[3]) && /^\d/.test(m[1])
  return { hours, text: same ? said : `${said}, which is ${many(hours, 'hour')}` }
}

const months =
  'january february march april may june july august september october november december'.split(' ')
/** A month in a question, such as `in October 2027`. */
export function monthIn(question: string): { name: string; year?: string } | undefined {
  // `May` and `march` are also other words, so they need `in` before them or a year after them.
  const m = new RegExp(
    String.raw`\b(?:(in|during|until|by|from|before|since|of) )?(${months.join('|')})\b(?: (20\d\d))?`,
    'i',
  ).exec(question)
  if (!m || (/^(may|march)$/i.test(m[2]) && !m[1] && !m[3])) return undefined
  const name = m[2][0].toUpperCase() + m[2].slice(1).toLowerCase()
  return { name, ...(m[3] && { year: m[3] }) }
}

/** `L1 to L3` or `down to level 4`: the deepest level that a person wants. */
export function levelIn(question: string): number | 'all' | undefined {
  if (/\b(?:all|every|each) (?:the )?levels?\b|\b(?:last|lowest|deepest) level\b/i.test(question))
    return 'all'
  const found = [
    ...question.matchAll(
      /\bL ?([1-9])\b|(?<!(?:maturity|importance|risk|target) )\blevels? ([1-9])(?: ?(?:to|and|-) ?([1-9])\b)?/gi,
    ),
  ]
  const levels = found.flatMap((m) => m.slice(1).filter(Boolean).map(Number))
  return levels.length ? Math.max(...levels) : undefined
}

/** `the top ten` or `the 5 largest`. */
export function countIn(question: string): number | undefined {
  const m = new RegExp(
    String.raw`\b(?:top|first|largest|biggest) (\d+|${Object.keys(digits).join('|')})\b|\b(\d+|${Object.keys(digits).join('|')}) (?:largest|biggest|most|highest|top)\b`,
    'i',
  ).exec(question)
  const n = m && valueOf(m[1] ?? m[2])
  return n && n > 0 ? n : undefined
}
