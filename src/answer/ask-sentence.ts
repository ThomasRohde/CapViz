import type { Atlas } from '../model/atlas.js'
import type { ItemSet } from '../model/types.js'
import { sizeOfUnit } from '../model/units.js'
import type { Match } from './ask-names.js'
import type { Amount } from './ask-things.js'
import { isQuiet, spelled } from './ask-words.js'

// The words of a question as one sentence, from which each reader takes what it knows: an amount, a limit, a time. What
// is left at the end says something that no reader knows.

export const digits = 'one two three four five six seven eight nine ten'.split(' ')
export const count = `(?:\\d+|${digits.join('|')})`
export const amountOfWord = (w: string | undefined) =>
  w === undefined ? undefined : digits.includes(w) ? digits.indexOf(w) + 1 : Number(w)

export const money =
  /\b(?:costs?|spend(?:s|ing)?|spent|budgets?|money|pays?|expens(?:es?|ive)|cheap|bills?)\b/g
export const moneyLabel = /cost|budget|spend|price|fee|expense/i
export const gapWords =
  /\b(?:gaps?(?: to (?:the |their |its |our )?targets?)?|shortfall|(?:(?:far|away) )?(?:from|below|behind|short of) (?:the |their |its |our )?targets?)\b/
export const verbs =
  /\b(?:own\w*|supports?|covers?|contains?|includes?|holds?|runs?|serves?|carr(?:y|ies)|uses?|used|using|takes?|gets?|touch(?:es)?|changes?|responsible|accountable|looks? after|charge|manages?|consumes?|burns?|brings?|belongs?|sits?|scores?|values?|levels?|kinds?|types?|numbers?|amounts?|figures?|rank(?:ed|ing)?|percentage|proportion|share|fraction|portion|compare[ds]?|comparison|versus|vs|rather|than|average|mean|overall|total|sum|together|combined|altogether|each|per|there|yearly|annual)\b/g
export const extras =
  /\b(?:in total|all together|(?:per|a|each|every) year|annually|per annum|at the moment|right now|in (?:our|the|this|your) (?:bank|company|organi[sz]ation|model|map|group|business|file|data))\b/g

export const monthNames =
  'january february march april may june july august september october november december'
    .split(' ')
    .map((m) => `${m}|${m.slice(0, 3)}`)
export const dates = new RegExp(
  `\\b(before|until|till|by|after|since|from|in|during|within)(?: the)?(?: (end|start|beginning) of)?(?: the)?` +
    `(?: (${monthNames.join('|')})| q([1-4])| (first|second|third|fourth|last) quarter(?: of)?| (first|second) half(?: of)?)?(?: (20\\d\\d)|(?: (this|next) year))\\b`,
)
/** `Before 26 December 2026`, and `after December 26, 2026`. */
const days = new RegExp(
  `\\b(before|until|till|by|after|since|from|on)(?: the)? ` +
    `(?:(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${monthNames.join('|')})|(${monthNames.join('|')}) (\\d{1,2})(?:st|nd|rd|th)?) (20\\d\\d)\\b`,
)
/** `Soon` is in the next twelve months, and the sentence says so. */
const ahead = new RegExp(
  `\\b(?:within(?: the (?:next|coming))?|(?:in|during|over) the (?:next|coming)) (?:(an?|${count}|twelve) )?(months?|years?)\\b|\\bsoon\\b`,
)
export const hasTime = (text: string) => days.test(text) || dates.test(text) || ahead.test(text)
export const limits = new RegExp(
  '\\b(below|under|less than|lower than|fewer than|smaller than|cheaper than|at most|up to|above|over|more than|' +
    'higher than|greater than|larger than|bigger than|at least|<=?|>=?)( eur| euro| dkk| usd)? ' +
    `(\\d+(?:[.,]\\d+)?|${digits.join('|')})(%| percent| million| m| mn| billion| bn| thousand| k)?( euros?| eur| dkk| usd| points?)?` +
    '|\\b(\\d+(?:[.,]\\d+)?) or (more|less|higher|lower|fewer|above|below|better|worse)\\b',
)

export interface Limit {
  test(v: number): boolean
  says: string
}

/** The words of the question, and what CapViz took from them. */
export class Sentence {
  constructor(public text: string) {}
  take(re: RegExp): RegExpExecArray | undefined {
    const m = re.exec(this.text)
    re.lastIndex = 0
    if (!m) return undefined
    this.text = this.text.slice(0, m.index) + ' ' + this.text.slice(m.index + m[0].length)
    this.tidy()
    return m
  }
  drop(re: RegExp) {
    this.text = this.text.replace(re, ' ')
    this.tidy()
  }
  has(re: RegExp) {
    return re.test(this.text)
  }
  private tidy() {
    this.text = this.text.replace(/\s+/g, ' ').trim()
  }
  /** The words that still say something. */
  get left(): string[] {
    return this.text.split(' ').filter((w) => w && !isQuiet(w) && !/^(?:§\d|\^)$/.test(w))
  }
}

export const nameOf = ({ is, place }: Match) =>
  is.kind === 'item' ? is.item.name : is.node.name + (place ? ` in ${place.name}` : '')
/** A name that only one thing in the model can have. */
export const isClear = (m: Match) => m.full || m.text === nameOf(m)

/** The question with a sign in the place of each name, such as `what does §0 cost`. */
export function plain(
  question: string,
  names: readonly Match[],
  raw: readonly (readonly string[])[],
  full: string[],
) {
  let words = spelled(question, full)
  const low = (s: string) => spelled(s, full).join(' ')
  names.forEach((_, k) => {
    const own = raw[k].map(low)
    for (let from = 0; from < words.length; from++) {
      let [i, to] = [0, from]
      // Small words can stand between the words of a name.
      for (; to < words.length && i < own.length; to++)
        if (words[to] === own[i]) i++
        else if (!i || !isQuiet(words[to])) break
      if (i < own.length) continue
      words = [...words.slice(0, from), `§${k}`, ...words.slice(to)]
      break
    }
  })
  return words.join(' ')
}

const bigger: Readonly<Record<string, number>> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mn: 1e6,
  million: 1e6,
  bn: 1e9,
  billion: 1e9,
}
export function limitIn(s: Sentence, a: Amount, unit: string): Limit | undefined {
  const m = s.take(limits)
  if (!m) return undefined
  const [, word, , value, size, , before, after] = m
  let v =
    value === undefined
      ? Number(before.replace(',', '.'))
      : (amountOfWord(digits.includes(value) ? value : undefined) ?? Number(value.replace(',', '.')))
  const factor = bigger[(size ?? '').trim()]
  if (factor) v = (v * factor) / sizeOfUnit(unit)
  if (!Number.isFinite(v)) return undefined
  const kind =
    word === undefined
      ? /more|higher|above|better/.test(after)
        ? '>='
        : '<='
      : /at most|up to|<=/.test(word)
        ? '<='
        : /at least|>=/.test(word)
          ? '>='
          : /below|under|less|lower|fewer|smaller|cheaper|</.test(word)
            ? '<'
            : '>'
  const said = a.says(v)
  const tiny = 1e-9
  return {
    '<': {
      test: (x: number) => x < v - tiny,
      says: a.kind === 'count' ? `less than ${said}` : `below ${said}`,
    },
    '<=': {
      test: (x: number) => x <= v + tiny,
      says: a.kind === 'count' ? `at most ${said}` : `of ${said} or less`,
    },
    '>': {
      test: (x: number) => x > v + tiny,
      says: a.kind === 'count' ? `more than ${said}` : `above ${said}`,
    },
    '>=': {
      test: (x: number) => x >= v - tiny,
      says: a.kind === 'count' ? `at least ${said}` : `of ${said} or more`,
    },
  }[kind]
}

const monthName = (at: number) => {
  const [name] = monthNames[at].split('|')
  return name[0].toUpperCase() + name.slice(1)
}
export interface Time {
  from: number
  to: number
  says: string
  /** The question names a day, and not only a month. */
  day?: boolean
}
/** `Before the end of 2027`, as months since the year 0. */
export function timeIn(s: Sentence, atlas: Atlas): Time | undefined {
  const now = atlas.today()
  const next = s.take(ahead)
  if (next) {
    const [, size, unit = 'year'] = next
    const n = size === 'twelve' ? 12 : (amountOfWord(/^an?$/.test(size ?? 'a') ? 'one' : size) ?? 1)
    const all = unit.startsWith('y') ? 12 * n : n
    return now
      ? { from: now, to: now + all, says: `in the next ${all === 1 ? 'month' : `${all} months`}` }
      : undefined
  }
  const on = s.take(days)
  if (on) {
    const [, word, day, month, first, second, year] = on
    const at = monthNames.findIndex((n) => n.split('|').includes(month ?? first))
    const from = Number(year) * 12 + at + (Number(day ?? second) - 1) / 31
    // The next day, without the small error of a sum of parts.
    const next = from + 1 / 31 - 1e-9
    const says = `${word} ${Number(day ?? second)} ${monthName(at)} ${year}`
    if (word === 'before') return { from: -Infinity, to: from - 1e-9, says, day: true }
    if (/until|till|by/.test(word)) return { from: -Infinity, to: next, says, day: true }
    if (word === 'after') return { from: next, to: Infinity, says, day: true }
    return { from: from - 1e-9, to: word === 'on' ? next : Infinity, says, day: true }
  }
  const m = s.take(dates)
  if (!m) return undefined
  const [, word, edge, monthOf, q, ordinal, half, digitsOfYear, relative] = m
  const year = digitsOfYear
    ? Number(digitsOfYear)
    : now === undefined
      ? NaN
      : Math.floor(now / 12) + (relative === 'next' ? 1 : 0)
  if (!Number.isFinite(year)) return undefined
  const quarter = q
    ? Number(q)
    : ordinal
      ? { first: 1, second: 2, third: 3, fourth: 4, last: 4 }[ordinal]!
      : undefined
  const at = monthOf
    ? monthNames.findIndex((n) => n.split('|').includes(monthOf) || n.startsWith(monthOf))
    : quarter
      ? (quarter - 1) * 3
      : half === 'second'
        ? 6
        : 0
  const size = monthOf ? 1 : quarter ? 3 : half ? 6 : 12
  let [from, to] = [year * 12 + at, year * 12 + at + size]
  if (edge === 'end') from = to
  else if (edge) to = from
  const [start, end] = [-Infinity, Infinity]
  const says = m[0]
    .trim()
    .replace(/\bq(?=\d)/, 'Q')
    .replace(new RegExp(`\\b(${monthNames.join('|')})\\b`), (x) => x[0].toUpperCase() + x.slice(1))
  if (word === 'before') return { from: start, to: edge === 'end' ? to : from, says }
  if (/until|till|by/.test(word)) return { from: start, to, says }
  if (word === 'after') return { from: to, to: end, says }
  if (/since|from/.test(word)) return { from, to: end, says }
  return edge ? undefined : { from, to, says }
}

const stops =
  /\b(?:runs?|ran|running|go|goes|get|gets) out of(?: \p{L}+)? support\b|\b(?:end|ends) of(?: \p{L}+)? support\b|\bsupport (?:ends?|stops?|expires?|runs out)\b|\b(?:lose|loses|losing|out of|without|no longer have)(?: \p{L}+)? support\b|\bno longer supported\b|\bunsupported\b|\bexpir(?:e|es|ing)\b/u
const ends =
  /\b(?:ends?|ending|finish(?:es|ed)?|completed?|completes|done|deliver(?:s|ed)?|clos(?:e|es|ing))\b/
const starts = /\b(?:starts?|starting|begins?|beginning|launch(?:es)?|kick off)\b/
const runs = /\b(?:runs?|running|active|ongoing|under way|underway|planned|open)\b/

/** Which date of an item a question is about. */
export function dateKind(s: Sentence, set: ItemSet): 'start' | 'end' | 'run' | undefined {
  if (set.role === 'systems') return s.take(stops) ? 'end' : undefined
  return s.take(starts) ? 'start' : s.take(ends) ? 'end' : s.take(runs) ? 'run' : undefined
}
