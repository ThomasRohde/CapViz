import type { Atlas } from '../model/atlas.js'
import { toMonths } from '../model/atlas.js'
import type { Band, ItemSet, Measure } from '../model/types.js'
import { sizeOfUnit } from '../model/units.js'
import { columnOf, maybeColumn, month, namesOf, roleWord, setOf } from './filter-columns.js'
import type { Column } from './filter-columns.js'
import { key, plain } from './filter-near.js'
import { orderIn, orderOf, sizeIn } from './filter-order.js'
import { filterFrom, numberIn, safe, testsOf, wordsFor } from './filter-read.js'
import type { Sign } from './filter-read.js'
import type { Filter } from './types.js'

// A person writes "the weak and important ones of Anna". This file reads such words from left to right. Each word
// must have a meaning that it knows. One strange word, and the answer is `undefined`: a wrong filter is worse than none.

/** A condition before it becomes text. */
interface Part {
  column: string
  sign: Sign
  value: string
}
/** What some words mean, and how many of them there are. */
interface Reading {
  size: number
  parts: readonly Part[]
  /** One name without a word such as `in` or `owner` before it. Alone, it is a search and not a filter. */
  bare?: boolean
}
type Reader = (i: number) => Reading | undefined

// Words --------------------------------------------------------------------------------------------

/** The words in small letters and without accents. `owns` is true for `Anna's`. */
const tokens = (text: string): { word: string; owns: boolean }[] =>
  [
    ...text
      .replace(/&/g, ' and ')
      .replace(/\b(eur|usd|dkk|sek|nok|gbp|chf|kr)(?=\d)/gi, '$1 ')
      .replace(/(\d)(m|mn|mio|bn|k)\b/gi, '$1 $2')
      .matchAll(
        /\d{4}-\d\d(?:-\d\d)?(?![\d-])|\d+(?:[.,]\d+)*(?![\p{L}])|(?:\p{L}|\p{M}|\p{N})+(?:['’]\p{L}+)?|<=|>=|[%<>=≥≤,;]/gu,
      ),
  ].map(([word]) => ({
    word: /^[^\p{L}]+$/u.test(word) ? word : key(word.replace(/['’]s$/i, '')),
    owns: /['’]s$/i.test(word),
  }))
const wordsOf = (text: string) => tokens(text).map((t) => t.word)

const set = (text: string) => new Set(text.split(/\s+/))
/** Words between the conditions. They say nothing about the choice. */
const quiet = set(
  'the a an all every each any only just ones one those these them they that which who are is was were be been being have has ' +
    'having had with of my our and but also yet already still although though capability capabilities everything things ' +
    'something anything show list lists give find get tell highlight mark select filter display see want need please us ' +
    'me i you mine currently really , ;',
)
/** A thing that a filter chooses from. */
const nouns = set('capability capabilities ones everything things something anything those all')
/** A question for a picture, or for one fact. It does not ask for a choice of capabilities. */
const asks = set(
  'where how why when what who whose whom is are am was were do does did can could should shall will would must may ' +
    'has have if',
)
/** Orders to the program, and not a part of the choice. */
const orders: readonly RegExp[] = [
  /^\s*(can|could|would|will) you\b/i,
  // `What capabilities have a low maturity?` asks for a choice, and `What do we spend?` does not.
  /^\s*what (?=(capabilities|ones)\b)/i,
  /^\s*(how many|what are (?=(the|our|my|all)\b))/i,
  /\b(on|in|onto) (the|my|our|this) (map|picture|view|model|slide|drawing|chart|list)\b/gi,
  /\b(mark|show|highlight|colour|color|list) (them|those|these|it)\b(?! (that|which|of|in|with))/gi,
  /\b(give|show|send|get|make) (me |us )?(the|a) list\b( of)?/gi,
  /\b(the|a) list of\b/gi,
  /\bi('d| would) like( to (see|have|get))?\b/gi,
]
/** `Which capabilities does Anna own` asks for the same list as `capabilities that Anna own`. */
const turned =
  /^\s*(?:which|what|how many)(?: of (?:the|our|my))?(?:((?: [\p{L}-]+){0,4}?) (?:capabilit(?:y|ies)|ones|things?))? (?:does|do|did) (?!we |you |i )/iu
/** `Which weak ones do we have?` asks for the weak ones. */
const present = / (?:do we (?:have|own)|have we(?: got)?|are there)\b/i
/** `What does Home loan need?` asks for a picture of its way, and not for a list. */
const needed = /^\s*what (?:does|do|did) .*\b(?:need|use|require|depend on|rely on)s?\W*$/i
const counts: Readonly<Record<string, number>> = Object.fromEntries(
  'one two three four five six seven eight nine ten eleven twelve fifteen twenty thirty forty fifty hundred'
    .split(' ')
    .map((w, i) => [w, i < 12 ? i + 1 : [15, 20, 30, 40, 50, 100][i - 12]]),
)

const signsBefore: readonly [string, Sign][] = [
  ['at least|no less than|not less than|not below|minimum|>=|≥', '>='],
  ['at most|no more than|not more than|not above|up to|maximum|<=|≤', '<='],
  ['below|under|less than|lower than|smaller than|fewer than|weaker than|<', '<'],
  ['above|over|more than|higher than|greater than|larger than|bigger than|exceeding|exceeds|exceed|>', '>'],
  ['equal to|equals|exactly|of|at|=', '='],
]
const signsAfter: readonly [string, Sign][] = [
  [
    'or more|or higher|or above|or over|or greater|or larger|or better|and more|and above|and higher|and over|plus',
    '>=',
  ],
  ['or less|or lower|or below|or under|or fewer|or worse|and less|and below|and lower|and under', '<='],
]
/** `Below maturity 3` is `maturity below 3`. */
const limited =
  /(?:\b(?:is|are|stand|sits?) )?\b(below|under|above|over|less than|more than|lower than|higher than|at least|at most) (?:an? )?([\p{L}-]+)(?: of)? (\d+(?:[.,]\d+)?)(?![\d%])/giu
const other: Readonly<Record<Sign, Sign | undefined>> = {
  '=': '!=',
  '!=': '=',
  '<': '>=',
  '>=': '<',
  '>': '<=',
  '<=': '>',
  '~': undefined,
}

/** What a person says about a capability, with the role of the attribute that tells it. */
const adjectives: readonly [string, string, 'low' | 'high'][] = [
  ['weak|immature|poor|bad|underdeveloped', 'maturity', 'low'],
  ['strong|mature|good|excellent', 'maturity', 'high'],
  [
    'important|critical|business critical|mission critical|strategic|vital|key|crucial|essential|matter|matter most',
    'importance',
    'high',
  ],
  ['unimportant|marginal', 'importance', 'low'],
  ['expensive|costly|pricey', 'cost', 'high'],
  ['cheap|inexpensive', 'cost', 'low'],
  ['risky', 'risk', 'high'],
  ['automatable', 'automation', 'high'],
  [
    'customer facing|visible to the customer|visible to customers|seen by the customer|seen by customers',
    'visibility',
    'high',
  ],
  ['invisible to the customer|invisible to customers', 'visibility', 'low'],
]
const superlatives: readonly [string, string, 'highest' | 'lowest'][] = [
  ['weakest|poorest|worst|least mature|most immature', 'maturity', 'lowest'],
  ['strongest|best|most mature', 'maturity', 'highest'],
  ['most important|most critical|most strategic', 'importance', 'highest'],
  ['least important|least critical|least strategic', 'importance', 'lowest'],
  ['most expensive|costliest|most costly|priciest', 'cost', 'highest'],
  ['cheapest|least expensive|least costly', 'cost', 'lowest'],
  ['riskiest|most risky', 'risk', 'highest'],
  [
    'furthest from target|furthest from the target|farthest from target|farthest from the target',
    'gap',
    'highest',
  ],
]

/** How each list of a model works on a capability: `SAP supports it`, `it is supported by SAP`. */
const verbs: Readonly<Record<string, { does: string; done: string; more?: string }>> = {
  units: {
    does: 'own|owns|manages|manage|leads|lead|runs|run|has|is responsible for|are responsible for|is accountable for',
    done: 'owned|managed|led|run',
    more: 'accountable|responsible|owner assigned|assigned',
  },
  systems: {
    does: 'support|supports|automates|automate|serves|serve|covers|cover|runs|run|enables',
    done: 'supported|automated|served|covered|run|enabled',
  },
  programmes: {
    does:
      'improve|improves|is improving|are improving|change|changes|is changing|are changing|touch|touches|renew|renews|' +
      'transform|transforms|works on|work on|is working on|fixes|fix|covers|cover|invests in|invest in',
    done: 'improved|changed|touched|renewed|transformed|covered|worked on',
  },
  products: { does: 'need|needs|use|uses|requires|depends on', done: 'used|needed|required' },
  journeys: {
    does: 'need|needs|use|uses|requires|depends on|goes through|passes',
    done: 'used|needed|required|passed',
  },
}
/** Words for a list of a model that are not a name of its role. */
const things: Readonly<Record<string, string>> = {
  person: 'units',
  someone: 'units',
  anyone: 'units',
  anybody: 'units',
  plan: 'programmes',
  changeprogramme: 'programmes',
  changeproject: 'programmes',
  improvementprogramme: 'programmes',
  changeinitiative: 'programmes',
  itsystem: 'systems',
}
/** These words have a role in a file, but in a sentence they mean other things. */
const vague = set(
  'now nu ist current level future other theirs lead age seen volume ai choice demand updated goal',
)

const months =
  'january february march april may june july august september october november december'.split(' ')
const assessed = 'assessed|reviewed|rated|updated|scored|checked'
const ratings = 'ratings|rating|assessments|assessment|scores|score|reviews|review|values'

const place = (names: string) => names.split(' ')
/** Where to look for a name after a word such as `in`. `?` also takes a part of the name, such as `Anna`. */
const looks = {
  in: place('domain in domain? programmes journeys products units systems in? programmes?'),
  of: place(
    'domain units in programmes journeys products systems units? domain? in? products? journeys? programmes?',
  ),
  on: place('systems programmes systems? programmes?'),
  bare: place('domain in units systems programmes products journeys'),
}

// Limits -------------------------------------------------------------------------------------------

/** Two figures are enough for a limit that a person can change. */
const short = (v: number) => Number(v.toPrecision(2))
const isScale = (m: Measure, given: boolean) =>
  m.aggregate !== 'sum' &&
  (given || ['maturity', 'target', 'importance', 'partner', 'aspect'].includes(m.role ?? ''))

/**
 * The condition for a low or a high value. On a scale, low is below its middle, and high is its last quarter: with 1
 * to 5, below 3, and 4 or more. An amount has no scale, so low and high are the quarters of the capabilities with the
 * least and the most. `very` takes the last tenth of the scale or of the capabilities.
 */
export function limit(
  atlas: Atlas,
  column: Column,
  way: 'low' | 'high',
  very = false,
  bands: readonly Band[] | undefined = column.measure?.bands,
): Part | undefined {
  const part = (sign: Sign, value: string | number): Part => ({
    column: column.key,
    sign,
    value: String(value),
  })
  if (column.key === 'gap') {
    const [low, high] = columnOf(atlas, 'maturity').measure!.domain
    // More than one step of five is far from the target.
    const step = short(((high - low) / 4) * (very ? 1.5 : 1))
    return way === 'high' ? part('>', step) : part('<=', step)
  }
  const m = column.measure
  if (!m) return undefined
  // `The customer does not see it` is 0%, and not a small part.
  if (m.role === 'visibility' && way === 'low' && atlas.leaves.some((n) => atlas.number(m, n) === 0))
    return part('=', 0)
  // The person has own limits. Then `weak` is what they made red, and `strong` is what they made green.
  if (bands && bands.length > 1) {
    const bad = (way === 'low' ? bands[0] : bands[bands.length - 1]).worst
    const own = bands.filter((b) => (bad ? b.grade <= 1 : b.grade === 5))
    const edge = way === 'low' ? own.at(-1)?.below : own[0]?.from
    if (edge !== undefined) return part(way === 'low' ? '<' : '>=', edge)
  }
  const order = orderIn(atlas, column)
  if (order) {
    const step = way === 'high' ? order.high : order.low
    const words = [...order.words]
    const fits = words.filter((w) => (way === 'high' ? order.rank(w)! >= step : order.rank(w)! <= step))
    if (!fits.length) return undefined
    const edge = very === (way === 'high') ? fits.at(-1)! : fits[0]
    return part(way === 'high' ? '>=' : '<=', safe(very || way === 'high' ? edge : fits.at(-1)!))
  }
  // The file has the words, and the model has 1 to 4 for them. Then `low` is Low, and not the half below 2.5.
  const steps = wordsFor(column)
  const own = orderOf(steps.map((s) => s.word))
  if (own) {
    const fits = steps.filter(({ word }) => {
      const rank = own.rank(word)
      return rank !== undefined && (way === 'high' ? rank >= own.high : rank <= own.low)
    })
    if (fits.length)
      return way === 'high'
        ? part('>=', fits.at(very ? -1 : 0)!.at)
        : part('<=', fits.at(very ? 0 : -1)!.at)
  }
  if (m.type !== 'number' && m.type !== 'series') return undefined
  if (m.type === 'series') {
    const most = m.limit ?? (m.unit === '%' ? 100 : undefined)
    return most === undefined || way === 'low' ? undefined : part('>', most)
  }
  const declared = atlas.input.measures?.[m.id]?.domain !== undefined
  if (isScale(m, declared)) {
    const [low, high] = m.domain
    const at = (t: number) => low + (high - low) * t
    const up = (v: number) => (high - low >= 2 ? Math.ceil(v - 1e-9) : short(v))
    // Low, Medium, High and Very high are 1 to 4. High is high there, and not only Very high.
    const top = high - low < 4 ? 0.6 : 0.75
    return way === 'high' ? part('>=', up(at(very ? 0.9 : top))) : part('<', short(at(very ? 0.25 : 0.5)))
  }
  const size = sizeIn(atlas, column)
  const all = atlas.leaves
    .map(size)
    .filter((v) => v !== undefined)
    .sort((a, b) => a - b)
  if (all.length < 4 || all[0] === all.at(-1)) return undefined
  const at = (t: number) => all[Math.min(all.length - 1, Math.floor(all.length * t))]
  const value = short(at(way === 'high' ? (very ? 0.9 : 0.75) : very ? 0.1 : 0.25))
  // Many capabilities can have the same amount, and then the limit takes all of them.
  if (way === 'high' ? value <= all[0] : value >= all.at(-1)!) return undefined
  return part(way === 'high' ? '>=' : '<=', value)
}

/** A band with this word as its name: the person called the values from 2 to 3.5 `Weak`. */
export function bandNamed(
  column: Column,
  word: string,
  bands: readonly Band[] | undefined = column.measure?.bands,
): Part[] | undefined {
  const band = bands?.find((b) => b.named && key(b.label) === key(word))
  if (!band) return undefined
  const { from, below } = band
  return [
    ...(from === undefined ? [] : [{ column: column.key, sign: '>=' as const, value: String(from) }]),
    ...(below === undefined ? [] : [{ column: column.key, sign: '<' as const, value: String(below) }]),
  ]
}

/** How many of its units one million, one day and so on are. */
const scales: Readonly<Record<string, number>> = {
  ...Object.fromEntries(place('million millions mio mn m mill').map((w) => [w, 1e6])),
  ...Object.fromEntries(place('thousand thousands k t').map((w) => [w, 1e3])),
  ...Object.fromEntries(place('billion billions bn').map((w) => [w, 1e9])),
}
const money = set('euro euros eur dollar dollars usd dkk sek nok gbp chf kr pound pounds kroner')
const hours: Readonly<Record<string, number>> = {
  ...Object.fromEntries(place('minute minutes min').map((w) => [w, 1 / 60])),
  ...Object.fromEntries(place('hour hours h').map((w) => [w, 1])),
  ...Object.fromEntries(place('day days d').map((w) => [w, 24])),
  ...Object.fromEntries(place('week weeks').map((w) => [w, 168])),
}

// Names --------------------------------------------------------------------------------------------

interface Name {
  name: string
  words: readonly string[]
}
/** The names of one column, by their first word and by each word. */
interface Names {
  column: Column
  all: readonly Name[]
  first: ReadonlyMap<string, readonly Name[]>
  any: ReadonlyMap<string, readonly Name[]>
}
const byRole = (atlas: Atlas, role: string): Column | undefined => {
  const own: ItemSet | undefined = [...atlas.sets.values()].find((s) => s.role === role)
  if (own) return columnOf(atlas, own.id)
  const text = role === 'units' ? maybeColumn(atlas, 'owner') : undefined
  return text?.kind === 'words' ? text : undefined
}
function namesIn(atlas: Atlas, word: string): Names | undefined {
  return atlas.memo('filter words ' + word, () => {
    const column =
      word === 'domain' || word === 'in' || atlas.sets.has(word)
        ? columnOf(atlas, word)
        : byRole(atlas, word)
    if (!column) return undefined
    const groups = atlas.full.nodes.filter((n) => n.children.length)
    const own =
      word === 'domain'
        ? [...new Set(atlas.leaves.flatMap((n) => [n.domain.name, ...(column.also?.(n) ?? [])]))]
        : word === 'in'
          ? [...new Set(groups.filter((n) => n.depth > 1).map((n) => n.name))]
          : column.set
            ? column.set.items.filter((i) => i.nodes.length).map((i) => i.name)
            : [...namesOf(atlas, column).values()]
    // The picture shows `Lending`, so a person writes that and not `Lending operations`.
    const shorts =
      word === 'domain' || word === 'in'
        ? groups.filter((n) => n.short !== n.name && own.includes(n.name) && !own.includes(n.short))
        : []
    const all = [
      ...own.map((name): Name => ({ name, words: wordsOf(name) })),
      ...shorts.map((n): Name => ({ name: n.name, words: wordsOf(n.short) })),
    ].filter((n) => n.words.length)
    const first = new Map<string, Name[]>()
    const any = new Map<string, Name[]>()
    const add = (map: Map<string, Name[]>, w: string, n: Name) => {
      const list = map.get(w)
      if (!list) map.set(w, [n])
      else if (!list.includes(n)) list.push(n)
    }
    for (const n of all) {
      add(first, n.words[0], n)
      n.words.forEach((w) => add(any, w, n))
    }
    return { column, all, first, any }
  })
}

// Reading ------------------------------------------------------------------------------------------

class Phrase {
  constructor(
    private readonly atlas: Atlas,
    private readonly words: readonly string[],
  ) {}

  /** The number of words of the longest phrase that is here, from a list such as `at most|up to`. */
  private is(i: number, phrases: string): number {
    let best = 0
    for (const phrase of phrases.split('|')) {
      const w = phrase.split(' ')
      if (w.length > best && w.every((x, k) => this.words[i + k] === x)) best = w.length
    }
    return best
  }
  /** Go over some words, when they are here. */
  private skip(i: number, phrases: string): number {
    for (let size = this.is(i, phrases); size; size = this.is(i, phrases)) i += size
    return i
  }
  private count(i: number): number | undefined {
    const w = this.words[i]
    if (w === undefined || /^\d{4}-/.test(w)) return undefined
    return Object.hasOwn(counts, w) ? counts[w] : /^\d/.test(w) ? numberIn(w) : undefined
  }

  // Names of the model

  /** The longest name of a column that starts here. `part` also takes a piece of a name. */
  private nameIn(
    i: number,
    word: string,
    part: boolean,
  ): { size: number; column: Column; values: string[] } | undefined {
    const list = namesIn(this.atlas, word)
    if (!list) return undefined
    const { column } = list
    const here = (n: Name) => n.words.every((w, k) => this.words[i + k] === w)
    const [full] = (list.first.get(this.words[i]) ?? [])
      .filter(here)
      .sort((a, b) => b.words.length - a.words.length)
    if (full) {
      // `Anna Berg` and `Berg, Anna` are one person.
      const letters = (n: Name) =>
        n.words
          .filter((w) => w !== ',')
          .sort()
          .join(' ')
      const same = word === 'units' ? list.all.filter((n) => letters(n) === letters(full)) : [full]
      return { size: full.words.length, column, values: same.map((n) => n.name) }
    }
    if (!part || !list.any.has(this.words[i]) || this.words[i].length < 3 || quiet.has(this.words[i]))
      return undefined
    let [size, found]: [number, readonly Name[]] = [1, list.any.get(this.words[i])!]
    for (;;) {
      if (this.words[i + size] === undefined) break
      const next = found.filter((n) =>
        n.words.some((_, k) =>
          Array.from({ length: size + 1 }, (_, x) => x).every((x) => n.words[k + x] === this.words[i + x]),
        ),
      )
      if (!next.length) break
      found = next
      size++
    }
    // `Group` in four names says nothing. `SAP` in nine systems means all of them.
    return found.length > (word === 'systems' ? Infinity : 3)
      ? undefined
      : { size, column, values: found.map((n) => n.name) }
  }
  /** One name or more of them, such as `Anna Berg and Chen Wei`. */
  private names(i: number, places: readonly string[]): Reading | undefined {
    const at = this.skip(i, 'the|our|a')
    // `in the domain Payments` and `in the Payments domain`. A full name is stronger than a part of one, and the
    // longest name wins: `Technology and data`, `Group risk`, and `the product Card payment`.
    const own = this.thing(at)
    const reach = ({ p, start }: { p: string; start: number }) => {
      const found = this.nameIn(start, p, false)
      return found ? start + found.size : 0
    }
    const full = [
      ...places.filter((p) => !p.endsWith('?')).map((p) => ({ p, start: at })),
      ...(own ? [{ p: own.role, start: at + own.size }] : []),
    ]
    const tries = [
      ...full.sort((a, b) => reach(b) - reach(a)),
      ...(own ? [{ p: own.role + '?', start: at + own.size }] : []),
      ...places.filter((p) => p.endsWith('?')).map((p) => ({ p, start: at })),
    ]
    for (const { p, start } of tries) {
      const [word, part] = [p.replace('?', ''), p.endsWith('?')]
      const first = this.nameIn(start, word, part)
      if (!first) continue
      const values = [...first.values]
      let end = start + first.size
      let many = false
      let column = first.column
      const place = /^(?:in|domain)$/.test(word)
      for (;;) {
        const joint = this.is(end, 'and|or|,|, and|, or|and in|or in|and of|or of|as well as')
        // `Of Trade and in Data and technology` is an owner and a domain.
        const other = word === 'units' && /\bin$/.test(this.words[end + joint - 1] ?? '')
        if (!joint || other) break
        const start = this.skip(end + joint, 'the')
        let next = this.nameIn(start, word, word === 'units')
        // `Not in Payments and Market services` can be a domain and a group of another one.
        const second = place ? this.nameIn(start, word === 'in' ? 'domain' : 'in', false) : undefined
        const mixed = !!second && second.size > (next?.size ?? 0)
        if (mixed) next = second
        // `Not in Payments and of Customers and market`: the full name of an owner is not the domain `Customers`.
        const rival = this.nameIn(start, place ? 'units' : 'in', false)
        if (!next || (rival && rival.size > next.size)) break
        if (mixed) column = columnOf(this.atlas, 'in')
        values.push(...next.values)
        many = true
        end = start + next.size
      }
      const after = this.thing(end)
      if (after && (after.role === word || (word === 'in' && after.role === 'domain'))) end += after.size
      const bare = start === at && !many
      return { size: end - i, parts: [this.either(column, values)], bare }
    }
    return undefined
  }
  private either(column: Column, names: readonly string[]): Part {
    return { column: column.key, sign: '=', value: [...new Set(names)].map(safe).join(' or ') }
  }
  /** A word for one of the lists: `owner`, `systems`, `the change programme`. The role can be one without data. */
  private thing(i: number): { size: number; role: string; column?: Column } | undefined {
    for (let size = 3; size > 0; size--) {
      const w = this.words.slice(i, i + size)
      if (w.length < size) continue
      const p = plain(w.join(''))
      if (/^(domain|area|division)s?$/.test(p)) return { size, role: 'domain' }
      if (/^(group)s?$/.test(p)) return { size, role: 'in' }
      const own = setOf(this.atlas, w.join(' '))
      const guess = Object.hasOwn(things, p) ? things[p] : roleWord(w.join(' '))
      const role = own?.role ?? (guess && Object.hasOwn(verbs, guess) ? guess : undefined)
      if (role && Object.hasOwn(verbs, role)) return { size, role, column: byRole(this.atlas, role) }
    }
    return undefined
  }

  /** The list that has its name here, also one of another kind, such as the pain points or the risks. */
  private list(i: number): { size: number; role: string; column?: Column } | undefined {
    const known = this.thing(i)
    if (known) return known
    const singular = (s: string) => plain(s).replace(/ies$/, 'y').replace(/s$/, '')
    for (let size = 3; size > 0; size--) {
      const w = this.words.slice(i, i + size)
      const own =
        w.length === size && !quiet.has(w[0])
          ? (setOf(this.atlas, w.join(' ')) ??
            [...this.atlas.sets.values()].find((s) => singular(s.label) === singular(w.join(' '))))
          : undefined
      if (own) return { size, role: own.id, column: columnOf(this.atlas, own.id) }
    }
    return undefined
  }

  // Attributes

  /** The attribute that has its name here, such as `strategic importance` or `spend`. */
  private measure(i: number): { size: number; column: Column } | undefined {
    const gap = this.is(i, 'gap to the target|gaps to the target|gap to target|gaps to target|gap|gaps')
    if (gap) {
      const column = maybeColumn(this.atlas, 'gap')
      return column && { size: gap, column }
    }
    for (let size = 5; size > 0; size--) {
      const w = this.words.slice(i, i + size)
      if (w.length < size || quiet.has(w[0]) || quiet.has(w[size - 1])) continue
      // `plain` takes a sign away, and then `maturity >` is the name of a column.
      if (w.some((x) => /^[<>=≤≥,;]/.test(x))) continue
      const text = w.join(' ')
      for (const word of [text, text.replace(/s$/, '')]) {
        const p = plain(word)
        const all = [...this.atlas.measures.values()].filter((m) => m.type !== 'text')
        const own = all.find((m) => plain(m.id) === p || plain(m.label) === p)
        const role = vague.has(p) || w.some((x) => vague.has(x) && size > 1) ? undefined : roleWord(word)
        const m = own ?? (role ? all.find((x) => x.role === role) : undefined)
        if (m) {
          const end = this.skip(i + size, 'level|score|rating|value')
          return { size: end - i, column: columnOf(this.atlas, m.id) }
        }
      }
    }
    return undefined
  }

  /** An amount in the unit of the column. `5 million` is 5 for a column in million euro. */
  private amount(i: number, column: Column): { size: number; value: string } | undefined {
    const mean = this.is(i, 'average|the average|mean|the mean')
    // `The average of Payments` is not the average of the model.
    if (mean)
      return column.kind === 'number' && !this.is(i + mean, 'of')
        ? { size: mean, value: 'average' }
        : undefined
    // `EUR 10 million`
    const coin = money.has(this.words[i]) ? 1 : 0
    const n = this.count(i + coin)
    if (n === undefined) return undefined
    const unit = wordsOf(column.unit)
    let [size, factor, timed] = [coin + 1, 1, 0]
    for (; this.words[i + size] !== undefined; size++) {
      const w = this.words[i + size]
      if (Object.hasOwn(scales, w)) factor *= scales[w]
      else if (Object.hasOwn(hours, w)) timed = hours[w]
      else if (w === '%' || w === 'percent') {
        if (!unit.includes('%')) return undefined
      } else if (!money.has(w) && !unit.includes(w) && !/^(points?|levels?|steps?|ftes?)$/.test(w)) break
    }
    const own = sizeOfUnit(column.unit)
    let value = n
    if (factor > 1) value = (n * factor) / own
    // A column in million euro has no 500,000. A person who says it means half a million. A column in thousands can
    // have 5,000, and then it means that.
    else if (own > 1 && this.isTooLarge(n, own, column)) value = n / own
    if (timed) {
      const per = unit.map((w) => hours[w]).find((x) => x !== undefined)
      if (per === undefined) return undefined
      value = (value * timed) / per
    }
    return { size, value: String(Number(value.toPrecision(12))) }
  }

  /** Is this amount above all values of the column, and is it one of them in the smaller unit? */
  private isTooLarge(n: number, own: number, column: Column): boolean {
    const values = this.atlas.leaves.flatMap((l) => {
      const v = column.of(l)
      return typeof v === 'number' && v > 0 ? [v] : []
    })
    return values.length > 0 && n > Math.max(...values) && n / own >= Math.min(...values) / 10
  }

  /** `below 3`, `of 2 or more`, `between 2 and 3`, `is low`: what comes after the name of an attribute. */
  private compared(i: number, column: Column): Reading | undefined {
    const from = this.skip(i, 'is|are|was|that is|,')
    const part = (sign: Sign, value: string): Part => ({ column: column.key, sign, value })
    const done = (end: number, ...parts: Part[]): Reading => ({ size: end - i, parts })
    const lack = this.is(from, 'missing|unknown|empty|not known')
    if (lack && column.key !== 'gap') return done(from + lack, part('=', ''))
    if (column.kind === 'date') return this.dated(from, i, column)
    const goal =
      column.measure?.role === 'maturity' ? this.is(from, 'below target|below the target|under target') : 0
    if (goal && maybeColumn(this.atlas, 'gap'))
      return { size: from + goal - i, parts: [{ column: 'gap', sign: '>', value: '0' }] }
    const between = this.is(from, 'between|from')
    if (between) {
      const a = this.amount(from + between, column)
      const joint = a ? this.is(from + between + a.size, 'and|to') : 0
      const b = joint ? this.amount(from + between + a!.size + joint, column) : undefined
      return b && done(from + between + a!.size + joint + b.size, part('>=', a!.value), part('<=', b.value))
    }
    for (const [phrases, sign] of signsBefore) {
      // `a target of at least 4`
      const of = this.is(from, 'of')
      const size =
        this.is(from, phrases) || (of && this.is(from + of, phrases) && of + this.is(from + of, phrases))
      const found = size ? this.amount(from + size, column) : undefined
      if (!found) continue
      const end = from + size + found.size
      if (sign !== '=') return done(end, part(sign, found.value))
      return this.after(end, i, column, found.value)
    }
    const bare = this.amount(from, column)
    if (bare && bare.value !== 'average') return this.after(from + bare.size, i, column, bare.value)
    // `maturity is low` and `importance High or higher`
    const word = this.nameOf(this.skip(from, 'of|at|='), column)
    const ordered = orderIn(this.atlas, column) !== undefined || wordsFor(column).length > 0
    if (word) {
      const end = this.skip(from, 'of|at|=') + word.size
      for (const [phrases, sign] of signsAfter) {
        const size = this.is(end, phrases)
        if (size && ordered) return done(end + size, part(sign, safe(word.value)))
      }
      const values = [word.value]
      let last = end
      for (;;) {
        const next = this.is(last, 'or') ? this.nameOf(last + 1, column) : undefined
        if (!next) break
        values.push(next.value)
        last += 1 + next.size
      }
      if (values.length > 1 || !ordered || !this.is(from, 'low|high'))
        return done(last, part('=', values.map(safe).join(' or ')))
    }
    const very = this.is(from, 'very|extremely|too')
    const [low, high] = [
      this.is(from + very, 'low|poor|weak|small|bad'),
      this.is(from + very, 'high|strong|good|large'),
    ]
    const found = low || high ? limit(this.atlas, column, low ? 'low' : 'high', very > 0) : undefined
    return found && done(from + very + (low || high), found)
  }
  private after(end: number, i: number, column: Column, value: string): Reading {
    for (const [phrases, sign] of signsAfter) {
      const size = this.is(end, phrases)
      if (size) return { size: end + size - i, parts: [{ column: column.key, sign, value }] }
    }
    // `maturity 1 or 2`, but not `maturity 1 or 2 or more`
    const values = [value]
    for (;;) {
      const joint = this.is(end, 'or|,')
      const next = joint ? this.amount(end + joint, column) : undefined
      if (!next || next.value === 'average') break
      if (signsAfter.some(([w]) => this.is(end + joint + next.size, w))) break
      values.push(next.value)
      end += joint + next.size
    }
    return { size: end - i, parts: [{ column: column.key, sign: '=', value: values.join(' or ') }] }
  }
  /** A value of a category that is here, such as `Use theirs`. */
  private nameOf(i: number, column: Column): { size: number; value: string } | undefined {
    const steps = wordsFor(column).map((s) => s.word)
    if (!steps.length && (column.kind !== 'words' || column.measure?.type !== 'category')) return undefined
    const all = (steps.length ? steps : [...namesOf(this.atlas, column).values()])
      .map((value) => ({ value, words: wordsOf(value) }))
      .filter(({ words }) => words.length && words.every((w, k) => this.words[i + k] === w))
      .sort((a, b) => b.words.length - a.words.length)
    return all.length ? { size: all[0].words.length, value: all[0].value } : undefined
  }

  // Dates

  private duration(i: number): { size: number; months: number } | undefined {
    const at = this.skip(i, 'the last|the past|last|past')
    const n = this.is(at, 'a|an') ? 1 : this.count(at)
    const [unit] =
      /^(day|week|month|quarter|year)(?=s?$)/.exec(this.words[at + (n === undefined ? 0 : 1)] ?? '') ?? []
    if (!unit || (n === undefined && at === i)) return undefined
    const one = { day: 1 / 30.4, week: 1 / 4.35, month: 1, quarter: 3, year: 12 }[unit]!
    return { size: at - i + (n === undefined ? 1 : 2), months: (n ?? 1) * one }
  }
  private date(i: number): { size: number; value: string } | undefined {
    const w = this.words[i] ?? ''
    if (/^((19|20)\d\d)(-\d\d){0,2}$/.test(w)) return { size: 1, value: w }
    const at = months.findIndex((m) => m === w || (w.length === 3 && m.startsWith(w)))
    const year = this.words[i + 1] ?? ''
    return at >= 0 && /^(19|20)\d\d$/.test(year)
      ? { size: 2, value: `${year}-${String(at + 1).padStart(2, '0')}` }
      : undefined
  }
  private back(count: number): string | undefined {
    const today = this.atlas.today()
    return today > count ? month(today - count) : undefined
  }
  /** `before 2025`, `more than a year ago`, `in the last six months`: what comes after a date column or its verb. */
  private dated(from: number, i: number, column: Column): Reading | undefined {
    const done = (end: number, sign: Sign, value: string | undefined): Reading | undefined =>
      value === undefined ? undefined : { size: end - i, parts: [{ column: column.key, sign, value }] }
    const words: [string, Sign][] = [
      ['before|earlier than|older than|from before', '<'],
      ['after|later than', '>'],
      ['since|from', '>='],
      ['until|up to', '<='],
      ['in|during|=', '='],
    ]
    for (const [phrases, sign] of words) {
      const size = this.is(from, phrases)
      const found = size ? this.date(from + size) : undefined
      if (found) return done(from + size + found.size, sign, found.value)
    }
    const than = this.is(from, 'more than|over|older than|longer than|at least')
    const less = than ? 0 : this.is(from, 'less than|within|in|during|under')
    const long = this.duration(from + (than || less))
    if (!long) return undefined
    const end = from + (than || less) + long.size
    const ago = this.is(end, 'ago|old')
    if (than && (ago || this.is(from, 'older than'))) return done(end + ago, '<', this.back(long.months))
    if (less && (ago || this.is(from + less, 'the last|the past|last|past')))
      return done(end + ago, '>=', this.back(long.months))
    return undefined
  }

  // The readers. Each one looks at one kind of words. The first one that knows them wins.

  /** `without an owner`, `that nobody improves`, `not in a programme`, `unrated` */
  private none: Reader = (i) => {
    const nothing = (column: Column | undefined, end: number): Reading | undefined =>
      column && { size: end - i, parts: [{ column: column.key, sign: '=', value: '' }] }
    const role = (r: string) => byRole(this.atlas, r)
    const rated = () => {
      const date = this.dateColumn()
      return date && this.atlas.leaves.some((n) => date.of(n) === undefined)
        ? date
        : maybeColumn(this.atlas, 'maturity')
    }
    const word = this.is(i, 'unowned|ownerless|orphaned|orphan')
    if (word) return nothing(role('units'), i + word)
    if (this.is(i, 'unsupported')) return nothing(role('systems'), i + 1)
    if (this.is(i, 'unrated|unscored')) return nothing(maybeColumn(this.atlas, 'maturity'), i + 1)
    if (this.is(i, 'unassessed')) return nothing(rated(), i + 1)

    const nobody = this.is(i, 'nobody|no one|noone|nothing')
    if (nobody) {
      const at = this.skip(i + nobody, 'currently|really')
      // `Nobody runs it` is about a person, and not about a system.
      for (const r of nobody && this.words[i] === 'nothing'
        ? ['systems', 'programmes']
        : ['units', 'programmes', 'systems']) {
        const verb = this.is(at, verbs[r].does)
        if (verb && role(r)) return nothing(role(r), at + verb)
      }
      return undefined
    }

    const no = this.is(i, 'without|no|lacking|lack|lacks|missing')
    if (no) {
      const at = this.skip(i + no, 'a|an|any|the|its|their|known|clear')
      const thing = this.list(at)
      // `Without Technology and data` leaves out a domain, and `without technology` is about the list of systems.
      const part = this.words[i] === 'without' && this.nameIn(at, 'in', false)
      if (part && part.size > Math.max(1, thing?.size ?? 0)) return undefined
      if (thing && thing.role !== 'domain' && thing.role !== 'in') {
        // The model has no such list, so CapViz does not know who has none.
        if (!thing.column) return undefined
        const end = this.skip(at + thing.size, 'at all|yet|assigned')
        const own = Object.hasOwn(verbs, thing.role)
        const verb = own ? this.is(end, verbs[thing.role].does) : 0
        const other = own && this.names(at + thing.size, [thing.role])
        if (other) return undefined
        return nothing(thing.column, end + (verb && this.words[i] === 'no' ? verb : 0))
      }
      const m = this.measure(at)
      if (m?.column.key === 'gap')
        return { size: at + m.size - i, parts: [{ column: 'gap', sign: '<=', value: '0' }] }
      return m && nothing(m.column, at + m.size)
    }

    const not = this.is(i, 'not|never')
    if (not) {
      const at = this.skip(i + not, 'yet|currently|be|being|been')
      const verb = this.is(at, assessed)
      if (verb) {
        const date = this.dateColumn()
        const since = date ? this.is(at + verb, 'since') : 0
        if (since) {
          const found = this.date(at + verb + since)
          return (
            found && {
              size: at + verb + since + found.size - i,
              parts: [{ column: date!.key, sign: '<=', value: found.value }],
            }
          )
        }
        const for_ = date
          ? this.is(at + verb, 'for|in|within|during|for more than|for over|for at least')
          : 0
        if (for_) {
          const long = this.duration(at + verb + for_)
          const value = long && this.back(long.months)
          return value
            ? { size: at + verb + for_ + long.size - i, parts: [{ column: date!.key, sign: '<', value }] }
            : undefined
        }
        return this.ends(at + verb) ? nothing(rated(), at + verb) : undefined
      }
      for (const [r, { done, more }] of Object.entries(verbs)) {
        const size = this.is(at, done) || (more ? this.is(at, more) : 0)
        if (!size || !role(r)) continue
        const by = this.is(at + size, 'by|in|on|to')
        const thing = by ? this.thing(this.skip(at + size + by, 'any|a|an|the')) : undefined
        if (thing?.role === r) {
          const end = this.skip(at + size + by, 'any|a|an|the') + thing.size
          return this.ends(end) ? nothing(role(r), end) : undefined
        }
        if (!by && this.ends(at + size)) return nothing(role(r), at + size)
      }
      const inside = this.is(
        at,
        'in any|in a|part of any|part of a|on any|on a|under any|under a|using any|using a',
      )
      const thing = inside ? this.thing(at + inside) : undefined
      if (thing?.column) return nothing(thing.column, at + inside + thing.size)
      return undefined
    }
    const empty = this.is(i, 'in no|part of no|on no|under no')
    const thing = empty ? this.thing(i + empty) : undefined
    return thing?.column && nothing(thing.column, i + empty + thing.size)
  }
  /** The phrase stops here, or something new starts. */
  private ends = (i: number) =>
    this.words[i] === undefined || this.is(i, 'and|but|,|;|capabilities|ones|capability') > 0

  /** `with at least two applications`, `that use more than one system`, `with 3 or more owners` */
  private several: Reader = (i) => {
    const done = (end: number, sign: Sign, value: number): Reading | undefined => {
      const at = this.skip(end, 'different|distinct|separate|of the|of our')
      const thing = this.list(at)
      return thing?.column?.set && Number.isInteger(value)
        ? {
            size: at + thing.size - i,
            parts: [{ column: `number of ${thing.column.set.id}`, sign, value: String(value) }],
          }
        : undefined
    }
    // `Use three applications` and `supported by two systems`
    const passive = this.done(i)
    const verb = passive
      ? passive.size + this.is(i + passive.size, 'by|in')
      : this.is(i, 'use|uses|using|run on|runs on|rely on|relies on|depend on|depends on|need|needs')
    const from = i + verb
    const more = this.is(from, 'several|multiple|various')
    if (more) return done(from + more, '>', 1)
    for (const [phrases, sign] of [...signsBefore.slice(0, 4), ['exactly', '='] as [string, Sign]]) {
      const size = this.is(from, phrases)
      const value = size ? this.count(from + size) : undefined
      if (value !== undefined) return done(from + size + 1, sign, value)
    }
    const n = this.count(from)
    if (n === undefined) return undefined
    for (const [phrases, sign] of signsAfter) {
      const size = this.is(from + 1, phrases)
      if (size) return done(from + 1 + size, sign, n)
    }
    // `With two applications` is this number, and `the two applications` is no choice.
    return verb || /^(?:with|have|has|having|only|just)$/.test(this.words[i - 1] ?? '')
      ? done(from + 1, '=', n)
      : undefined
  }

  /** `with an owner`, `in a programme` */
  private some: Reader = (i) => {
    const size = this.is(
      i,
      'with a|with an|with any|with at least one|have a|have an|has a|has an|in a|in any|in some|on a|on any|by a|by an|by any|under a',
    )
    const done = this.done(i)
    const at = size
      ? i + size
      : done
        ? i + done.size + this.is(i + done.size, 'by a|by an|by any|in a|on a')
        : i
    const thing = at > i ? this.list(at) : undefined
    return thing?.column && (!done || done.role === thing.role) && this.ends(at + thing.size)
      ? { size: at + thing.size - i, parts: [{ column: thing.column.key, sign: '!=', value: '' }] }
      : undefined
  }
  private done(i: number): { size: number; role: string } | undefined {
    for (const [role, { done }] of Object.entries(verbs)) {
      const size = this.is(i, done)
      if (size && byRole(this.atlas, role)) return { size, role }
    }
    return undefined
  }

  /** `below the target`, `2 or more below target`, `on target` */
  private target: Reader = (i) => {
    const gap = maybeColumn(this.atlas, 'gap')
    if (!gap) return undefined
    const done = (size: number, sign: Sign, value: string | number): Reading => ({
      size,
      parts: [{ column: 'gap', sign, value: String(value) }],
    })
    const goal = (at: number, before: string) =>
      this.is(
        at,
        before
          .split('|')
          .flatMap((w) => [w + ' target', w + ' the target', w + ' their target', w + ' its target'])
          .join('|'),
      )
    const far = goal(i, 'far from|far below|far behind|far under')
    if (far) {
      const part = limit(this.atlas, gap, 'high')
      return part && { size: far, parts: [part] }
    }
    const below = goal(i, 'below|behind|under|short of|not at|not on')
    if (below) return done(below, '>', 0)
    const above = goal(i, 'above|ahead of')
    if (above) return done(above, '<', 0)
    const on = goal(i, 'on|at|at or above')
    if (on) return done(on, '<=', 0)
    // `more than 1 below the target` and `2 or more below target`
    for (const [phrases, sign] of [...signsBefore.slice(0, 4), ['', '='] as [string, Sign]]) {
      const size = phrases ? this.is(i, phrases) : 0
      if (phrases && !size) continue
      const n = this.amount(i + size, gap)
      if (!n || n.value === 'average') continue
      const more = phrases ? undefined : signsAfter.find(([w]) => this.is(i + n.size, w))
      const end = i + size + n.size + (more ? this.is(i + n.size, more[0]) : 0)
      const last = goal(end, 'below|behind|under|short of|from')
      if (last) return done(end + last - i, more?.[1] ?? sign, n.value)
    }
    return undefined
  }

  private dateColumn(): Column | undefined {
    const m = [...this.atlas.measures.values()].find((x) => x.type === 'date' && x.role === 'assessed')
    return m && columnOf(this.atlas, m.id)
  }
  /** `old ratings`, `assessed before 2025`, `ratings older than two years` */
  private age: Reader = (i) => {
    const column = this.dateColumn()
    if (!column) return undefined
    const very = this.is(i, 'very')
    const old = this.is(i + very, 'old|outdated|stale|out of date')
    if (old) {
      const value = this.back(very ? 24 : 12)
      const end = i + very + old + this.is(i + very + old, ratings)
      return value ? { size: end - i, parts: [{ column: column.key, sign: '<', value }] } : undefined
    }
    const verb = this.is(
      i,
      `${assessed}|${assessed
        .split('|')
        .map((w) => 'last ' + w)
        .join('|')}`,
    )
    if (verb) return this.dated(i + verb, i, column)
    const noun = this.is(i, ratings)
    const from = this.skip(i + noun, 'that are|is|are')
    return noun || this.is(i, 'older than') ? this.dated(from, i, column) : undefined
  }

  /** `the ten most expensive`, `top 10 by cost`, `the highest maturity` */
  private rank: Reader = (i) => {
    const top = this.is(i, 'top|bottom')
    let at = i + top
    let count = this.count(at)
    if (count !== undefined) at++
    const share = count === undefined ? 0 : this.is(at, '%|percent|percent of|% of')
    at += share
    if (count !== undefined)
      at = this.skip(at, 'capabilities|ones|with the|with|that have the|having the|of the')
    if (top && count === undefined) return undefined
    const result = (
      column: Column | undefined,
      way: 'highest' | 'lowest',
      end: number,
    ): Reading | undefined => {
      if (!column || (column.kind === 'words' && !orderIn(this.atlas, column))) return undefined
      const after = this.count(end)
      if (count === undefined && after !== undefined && this.ends(end + 1)) {
        count = after
        end++
      }
      if (count !== undefined && !(Number.isInteger(count) && count > 0)) return undefined
      // Many capabilities can share the end of a scale, so `the weakest` are all of these. Of an amount, a person
      // wants to see some.
      const m = column.measure
      const scale =
        m && (orderIn(this.atlas, column) || isScale(m, !!this.atlas.input.measures?.[m.id]?.domain))
      const single = this.is(end, 'capability|one') > 0
      const many = count !== undefined ? ` ${count}${share ? '%' : ''}` : scale || single ? '' : ' 10'
      return { size: end - i, parts: [{ column: column.key, sign: '=', value: way + many }] }
    }
    for (const [phrases, role, way] of superlatives) {
      const size = this.is(at, phrases)
      if (size)
        return result(role === 'gap' ? maybeColumn(this.atlas, 'gap') : this.column(role), way, at + size)
    }
    if (this.is(at, 'oldest') && this.dateColumn())
      return result(this.dateColumn(), 'lowest', at + 1 + this.is(at + 1, ratings))
    const [high, low] = [
      this.is(at, 'highest|largest|biggest|greatest|widest|most'),
      this.is(at, 'lowest|smallest|least|fewest'),
    ]
    if (high || low || top) {
      const start = this.skip(at + (high || low), 'by|on|in|for|capabilities|ones|the')
      const m = this.measure(start)
      // `The most people` counts them. An attribute for the quality of the people does not.
      if (m && !(m.column.measure?.role === 'aspect' && this.is(at, 'most|least|fewest')))
        return result(
          m.column,
          low || (top && this.words[i] === 'bottom') ? 'lowest' : 'highest',
          start + m.size,
        )
    }
    if (!top) return undefined
    for (const [phrases, role, way] of adjectives) {
      const size = this.is(at, phrases)
      if (size) return result(this.column(role), way === 'low' ? 'lowest' : 'highest', at + size)
    }
    return undefined
  }
  /** The attribute with a role. `gap` is the target minus the maturity. */
  private column(role: string): Column | undefined {
    const m = [...this.atlas.measures.values()].find((x) => x.role === role && x.type !== 'text')
    return m && columnOf(this.atlas, m.id)
  }

  /** `low maturity`, `very high cost`, `above average cost`, `more than 50 people`, and `maturity below 3` */
  private value: Reader = (i) => {
    const very = this.is(i, 'very|extremely')
    const [low, high] = [
      this.is(i + very, 'low|poor|weak|small|little|bad'),
      this.is(i + very, 'high|large|big|strong|good|major|significant|serious|wide'),
    ]
    if (low || high) {
      const m = this.measure(i + very + (low || high))
      const part = m && limit(this.atlas, m.column, low ? 'low' : 'high', very > 0)
      if (!part) return undefined
      const size = very + (low || high) + m.size
      // A small gap is still a gap.
      return {
        size,
        parts: low && part.column === 'gap' ? [{ ...part, sign: '>', value: '0' }, part] : [part],
      }
    }
    const middle = this.is(i, 'medium|middle|moderate')
    if (middle) {
      const m = this.measure(i + middle)
      const order = m && orderIn(this.atlas, m.column)
      const word =
        order?.words.find((w) => order.rank(w)! > order.low && order.rank(w)! < order.high) ??
        (m && wordsFor(m.column).find((s) => /^(medium|middle|moderate)$/i.test(s.word))?.word)
      return word
        ? { size: middle + m!.size, parts: [{ column: m!.column.key, sign: '=', value: safe(word) }] }
        : undefined
    }
    const average = this.is(i, 'above average|below average')
    if (average) {
      const m = this.measure(i + average)
      return m?.column.kind === 'number'
        ? {
            size: average + m.size,
            parts: [
              { column: m.column.key, sign: this.words[i] === 'above' ? '>' : '<', value: 'average' },
            ],
          }
        : undefined
    }
    for (const [phrases, sign] of signsBefore.slice(0, 4)) {
      const size = this.is(i, phrases)
      const coin = size && money.has(this.words[i + size]) ? 1 : 0
      if (!size || this.count(i + size + coin) === undefined) continue
      for (let k = 1; k < 5; k++) {
        const m = this.measure(this.skip(i + size + k, 'of|in'))
        const n = m && this.amount(i + size, m.column)
        if (!m || n?.size !== k || m.column.measure?.role === 'aspect') continue
        return {
          size: this.skip(i + size + k, 'of|in') + m.size - i,
          parts: [{ column: m.column.key, sign, value: n.value }],
        }
      }
      // `More than 10 million euro` can only be the cost.
      const cost = this.column('cost')
      const n = cost && this.amount(i + size, cost)
      if (n && this.words.slice(i + size, i + size + n.size).some((w) => money.has(w)))
        return { size: size + n.size, parts: [{ column: cost.key, sign, value: n.value }] }
    }
    const m = this.measure(i)
    if (!m) return undefined
    const found = this.compared(i + m.size, m.column)
    if (found) return { ...found, size: m.size + found.size }
    return m.column.key === 'gap'
      ? { size: m.size, parts: [{ column: 'gap', sign: '>', value: '0' }] }
      : undefined
  }

  /** `weak`, `very important`, `less critical`, `more expensive than 5 million` */
  private adjective: Reader = (i) => {
    const more = this.is(i, 'more|less')
    const very = more ? 0 : this.is(i, 'very|extremely|really|highly')
    const at = i + more + very
    const over = this.is(i, 'overloaded|overstretched')
    if (over) {
      const load = this.column('load')
      const m = load?.measure
      const most = m?.limit ?? (m?.unit === '%' ? 100 : undefined)
      return load && most !== undefined
        ? { size: over, parts: [{ column: load.key, sign: '>', value: String(most) }] }
        : undefined
    }
    for (const [phrases, role, usual] of adjectives) {
      const size = this.is(at, phrases)
      if (!size) continue
      const column = this.column(role)
      if (!column) return undefined
      const than = more ? this.is(at + size, 'than') : 0
      const way = (this.words[i] === 'less') === (usual === 'high') ? 'low' : 'high'
      if (than) {
        const n = this.amount(at + size + than, column)
        return (
          n && {
            size: at + size + than + n.size - i,
            parts: [{ column: column.key, sign: way === 'low' ? '<' : '>', value: n.value }],
          }
        )
      }
      // The model can have the word itself, such as an importance with Low, High and Critical.
      const own = !more && !very ? this.nameOf(at, column) : undefined
      const band = more || very ? undefined : bandNamed(column, this.words.slice(at, at + size).join(' '))
      if (band) return { size, parts: band }
      const part: Part | undefined = own
        ? { column: column.key, sign: '=', value: safe(own.value) }
        : limit(this.atlas, column, way, very > 0)
      return part && { size: more + very + size, parts: [part] }
    }
    return undefined
  }

  /** `of Anna`, `in Payments`, `supported by SAP`, `that SAP supports`, `with fraud in the name` */
  private name: Reader = (i) => {
    const grown = (size: number, found: Reading | undefined): Reading | undefined =>
      found && { size: size + found.size, parts: found.parts }
    const title = this.is(i, 'with|has|have|called|named')
    if (title) {
      const called = this.is(i, 'called|named') > 0
      let end = i + title
      while (
        this.words[end] !== undefined &&
        !this.is(end, 'in the name|in their name|in its name|in the title')
      )
        end++
      const last = this.is(end, 'in the name|in their name|in its name|in the title')
      const text = this.words.slice(i + title, end).join(' ')
      if ((last || called) && text && end - i - title < 5)
        return { size: end + last - i, parts: [{ column: 'name', sign: '~', value: safe(text) }] }
    }
    // The name comes first: `SAP supports`. `Customer support` can be the name of a part.
    const part = Math.max(...['domain', 'in'].map((p) => this.nameIn(i, p, false)?.size ?? 0))
    for (const [role, { does }] of part > 1 ? [] : Object.entries(verbs)) {
      const found = this.names(i, [role, role + '?'])
      const verb = found ? this.is(i + found.size, does) : 0
      if (verb) return { size: found!.size + verb, parts: found!.parts }
    }
    const passive = this.done(i)
    if (passive) {
      const by = this.is(i + passive.size, 'by|on|in|with')
      // One word can fit two lists: a system can run a capability, and a unit too.
      for (const [role, { done }] of by ? Object.entries(verbs) : []) {
        const size = this.is(i, done)
        const found = size ? this.names(i + size + by, [role, role + '?']) : undefined
        if (found) return grown(size + by, found)
      }
    }
    const uses = this.is(
      i,
      'use|uses|using|run on|runs on|running on|built on|rely on|relies on|depend on|depends on|based on',
    )
    if (uses) return grown(uses, this.names(i + uses, ['systems', 'systems?']))
    const in_ = this.is(i, 'in|within|inside|from')
    if (in_) return grown(in_, this.names(i + in_, looks.in))
    // `Belongs to Technology` is about an owner, also when a domain has this name.
    const owned = this.is(i, 'belong to|belongs to|belonging to|in the hands of|with owner|owned by')
    const owner = owned && this.nameIn(this.skip(i + owned, 'the|our|a'), 'units', false)
    if (owner) return grown(owned, this.names(i + owned, ['units']))
    const of = this.is(
      i,
      'of|for|by|under|belong to|belongs to|belonging to|part of|used by|used in|used for|needed for|needed by|needed in|in the hands of|with owner|owned by',
    )
    if (of) return grown(of, this.names(i + of, looks.of))
    const on = this.is(i, 'on')
    if (on) return grown(on, this.names(i + on, looks.on))
    return undefined
  }
  /** `with the risk Ransomware attack`: a name behind the word for its list, also for a list of an own kind. */
  private named: Reader = (i) => {
    const lead = this.is(
      i,
      'with|has|have|having|face|faces|facing|share|shares|in|on|under|for|behind|support|supports|serve|serves|help|helps|' +
        'touched by|affected by|hit by|exposed to|part of',
    )
    const at = this.skip(i + lead, 'the|our|a|an')
    const list = this.list(at)
    if (!list || /^(?:domain|in|units)$/.test(list.role) || !this.nameIn(at + list.size, list.role, false))
      return undefined
    const found = this.names(at + list.size, [list.role])
    return found && { size: at + list.size - i + found.size, parts: found.parts }
  }
  /** `the Payments capabilities`, `the ones to eliminate` */
  private bare: Reader = (i) => {
    const found = this.names(i, looks.bare)
    if (found) return found
    // `Anna and Jonas`. A part of one name, such as `Anna` alone, can be anything.
    const people = namesIn(this.atlas, 'units')?.first.has(this.words[i]) && this.names(i, ['units?'])
    if (people && !people.bare) return people
    const to = this.is(i, 'to')
    const values = [...this.atlas.measures.values()]
      .filter((m) => m.type === 'category')
      .flatMap((m) => {
        const column = columnOf(this.atlas, m.id)
        const own = orderIn(this.atlas, column) ? undefined : this.nameOf(i + to, column)
        return own && !quiet.has(this.words[i + to]) ? [{ column, ...own }] : []
      })
    if (values.length !== 1) return undefined
    const [{ column, size, value }] = values
    return { size: to + size, parts: [{ column: column.key, sign: '=', value: safe(value) }] }
  }

  private read: Reader = (i) => {
    for (const reader of [
      this.none,
      this.target,
      this.age,
      this.rank,
      this.value,
      this.several,
      this.named,
      this.name,
      this.some,
      this.adjective,
      this.bare,
    ]) {
      const found = reader(i)
      if (found) return found
    }
    return undefined
  }

  /** All conditions of the phrase, or `undefined` when one word has no meaning here. */
  parts(owns: ReadonlySet<number>): Part[] | undefined {
    const parts: Part[] = []
    let [named, noun] = [0, false]
    for (let i = 0; i < this.words.length; ) {
      // `Anna's weak capabilities`
      const mine = [1, 2, 3].find((size) => owns.has(i + size - 1))
      const person = mine ? this.names(i, looks.of) : undefined
      if (person && person.size === mine) {
        parts.push(...person.parts)
        i += person.size
        continue
      }
      let found = this.read(i)
      if (!found) {
        const not = this.is(
          i,
          'not|except|except for|excluding|besides|other than|outside|outside of|apart from|all but|everything but|without|but not',
        )
        const from = this.skip(i + not, 'in|of|by|the ones of|the ones in|the')
        const next =
          not && !this.is(i + not, 'very')
            ? (this.read(i + not) ?? this.read(from) ?? this.names(from, looks.of))
            : undefined
        if (next?.parts.length === 1) {
          const [part] = next.parts
          const sign = other[part.sign]
          if (sign && !/^(highest|lowest)\b/.test(part.value))
            found = {
              size: (this.read(i + not) ? i + not : from) + next.size - i,
              parts: [{ ...part, sign }],
            }
        }
      }
      if (found) {
        parts.push(...found.parts)
        if (found.bare) named++
        i += found.size
        continue
      }
      const word = this.words[i]
      if (nouns.has(word)) noun = true
      // `capabilities where maturity is below 3`
      else if (!quiet.has(word) && !(this.is(i, 'where|whose') && nouns.has(this.words[i - 1])))
        return undefined
      i++
    }
    return parts.length > named || (parts.length && noun) ? parts : undefined
  }
}

/** Put `in Payments and in Risk` into one condition, and find a choice that nothing can fit. */
function joined(atlas: Atlas, parts: readonly Part[]): Part[] | undefined {
  const out: Part[] = []
  for (const part of parts) {
    const same = out.find((p) => p.column === part.column && p.sign === part.sign)
    if (!same) out.push({ ...part })
    else if (same.value === part.value) continue
    else if (part.sign === '=' && [part, same].some((p) => /^(?:highest|lowest)\b/.test(p.value)))
      // `The weakest of those with maturity 2`: a condition, and the rank after it.
      out.push({ ...part })
    else if (part.sign === '=' && part.value && same.value) same.value += ' or ' + part.value
    else return undefined
  }
  if (out.filter((p) => /^(highest|lowest)( \d+%?)?$/.test(p.value)).length > 1) return undefined
  for (const a of out)
    for (const b of out) {
      if (a.column !== b.column || !a.sign.startsWith('<') || !b.sign.startsWith('>')) continue
      const column = columnOf(atlas, a.column)
      const at = (s: string) =>
        column.kind === 'date' ? toMonths(s) : (numberIn(s) ?? orderIn(atlas, column)?.rank(s))
      const [high, low] = [at(a.value), at(b.value)]
      if (
        high !== undefined &&
        low !== undefined &&
        (high < low || (high === low && a.sign + b.sign !== '<=>='))
      )
        return undefined
    }
  return out
}

/**
 * `How many of the 10 most expensive capabilities are weak?` The ten come first, and then the weak ones of them. A
 * filter always takes its ten as the last thing, so it cannot say this.
 */
export function amongIn(question: string): { asks: string; first: string; then: string; taken: string }[] {
  const m =
    /^\W*(how many|which|what|are any|is any|do any|(?:what|how much|which) (?:share|part|percentage|percent|proportion)) of (?:the |our |my |all )*(.+?)\W*$/i.exec(
      // `Of the ten weakest ones, how many are in Payments?` asks the same.
      question
        .replace(
          /^(\W*(?:of|among|from|out of) .+?,? how many) (?=(?:of(?! (?:them|these|those)\b)|in) )/i,
          '$1 are ',
        )
        .replace(
          /^\W*(?:of|among|from|out of) ((?:the |our |my |all )*.+?),? (how many|which|what (?:share|part|percentage|percent|proportion)) (?:of (?:them|these|those) )?(?=(?:are|is|have|has|lie|sit|belong|use|need|run|cost|miss|lack)\b)/i,
          '$2 of $1 ',
        ),
    )
  if (!m || !/\b(?:\p{L}+est|most|least|top|bottom)\b/iu.test(m[2])) return []
  return [
    ...m[2].matchAll(
      / (?:that |which |who )?(?=(?:are|is|have|has|lie|sit|belong|use|need|run|cost|miss|lack)\b)/gi,
    ),
  ]
    .map((x) => ({
      asks: m[1].toLowerCase(),
      taken: m[2],
      first: m[2].slice(0, x.index),
      then: m[2].slice(x.index + x[0].length),
    }))
    .filter(({ first }) => /\b(?:\p{L}+est|most|least|top|bottom)\b/iu.test(first))
}

/** The filter in the words of a person, such as `the weak and important ones of Anna`. */
export function wordsToFilter(words: string, given: Atlas): Filter | undefined {
  const atlas = given.options.level === undefined ? given : given.with({ level: undefined })
  // The name of a capability is a search, also when it is `Weak signals` or `High value payments`.
  const titles = atlas.memo(
    'filter titles',
    () => new Set(atlas.full.nodes.flatMap((n) => [key(n.name), key(n.short)])),
  )
  if (titles.has(key(words))) return undefined
  // The reader does not know a minus. `The weak ones and the important ones` are two choices, and not one.
  if (/(^|[\s<>=])[-−–]\s*\d/.test(words)) return undefined
  if (/\b(ones|capabilities)\s*,?\s+and\s+(the\s+)?\S+\s+(ones|capabilities)\b/i.test(words))
    return undefined
  if (needed.test(words) || amongIn(words).length) return undefined
  let text = words.normalize('NFC').replace(/[.!?](\s|$)/g, ' , ')
  text = text.replace(turned, (_, kind?: string) => `${kind?.trim() ?? ''} capabilities that `)
  text = text.replace(present, ' ')
  // `That Anna does not own` is `not owned by Anna`.
  text = text.replace(
    /\b(?:that|which) ((?:(?!that |which |capabilities )[\p{L}'’.&-]+ ){1,5}?)(?:does not|doesn['’]?t|do not|don['’]?t|not) (own|run|manage|lead)\b/giu,
    (_, who: string, verb: string) =>
      ` not ${{ own: 'owned', run: 'run', manage: 'managed', lead: 'led' }[verb.toLowerCase()]} by ${who}`,
  )
  for (const order of orders) text = text.replace(order, ' ')
  text = text.replace(limited, (all, sign: string, word: string, value: string) =>
    maybeColumn(atlas, word)?.kind === 'number' ? ` with ${word} ${sign} ${value}` : all,
  )
  const all = tokens(text)
  while (all.length && /^[,;]$|^please$|^and$/.test(all[0].word)) all.shift()
  if (!all.length || all.length > 60 || asks.has(all[0].word)) return undefined
  const owns = new Set(all.flatMap((t, i) => (t.owns ? [i] : [])))
  const read = new Phrase(
    atlas,
    all.map((t) => t.word),
  ).parts(owns)
  const parts = read && joined(atlas, read)
  if (!parts?.length) return undefined
  return filterFrom(testsOf(atlas, parts.map((p) => p.column + p.sign + p.value).join(' and ')))
}
