import type { Atlas } from '../../model/atlas.js'
import { bandOf } from '../../model/bands.js'
import { groupCount, groupWords, isDeep, levelName, shownCount } from '../../model/count.js'
import type { ItemSet, Node } from '../../model/types.js'
import { lower } from '../../views/parts.js'
import { Data, are, limitText } from '../../views/view.js'
import type { Bound } from '../../views/view.js'
import { say } from '../tell.js'
import type { Telling } from '../tell.js'
import type { Headline, ProofRow } from '../types.js'
import { all as allOf, listed, nameOf, none as noneOf, openedOf, room, rowId, rowName } from './words.js'
import type { Noun } from './words.js'

// Helpers for the headlines of the families overview, quality and strategy.

const few = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
/** A small number as a word. It reads better as the second number of a sentence. */
export const word = (n: number) => few[n] ?? whole(n)
export const whole = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: 0 })

/** A value with the same number of decimals as in the picture, but a very small one does not become 0. */
export function figure(v: number) {
  const a = Math.abs(v)
  if (a > 0 && a < 0.1) return String(Number(v.toPrecision(2)))
  return v.toLocaleString('en-GB', { maximumFractionDigits: a >= 100 ? 0 : 1 })
}
/** A border must have all its decimals, because the count changes with each of them. */
export const exact = (v: number) =>
  Number(v.toPrecision(6)).toLocaleString('en-GB', { maximumFractionDigits: 6 })

const ones = /^(point|hour|day|week|month|year)s$/
function withUnit(text: string, unit: string) {
  if (!unit) return text
  if (unit === '%') return text + '%'
  return text + ' ' + (text === '1' && ones.test(unit) ? unit.slice(0, -1) : unit)
}
export const amount = (m: Bound, v: number) => withUnit(figure(v), m.unit)
export const limit = (m: Bound, v: number) => withUnit(exact(v), m.unit)
/** The difference of two values. On a scale without a unit, and between two percentages, it is in points. */
export const step = (m: Bound, v: number) =>
  withUnit(figure(v), m.unit && m.unit !== '%' ? m.unit : 'points')

/** The same for a border, with all its decimals. */
export const stepLimit = (m: Bound, v: number) =>
  withUnit(exact(v), m.unit && m.unit !== '%' ? m.unit : 'points')

/** A part of a total in percent, for a cell of a proof. */
export const percentOf = (part: number, all: number) => neat((100 * part) / (all || 1))
/** A part of a total in percent. A small part is not 0%, and a part that is not all is not 100%. */
export function share(part: number, all: number) {
  const p = (100 * part) / all
  if (p > 0 && p < 1) return 'less than 1%'
  if (p < 100 - 1e-9 && p >= 99.5) return 'more than 99%'
  // 39 of 200 is 19.5%, but the computer can have 19.4999. Excel says 20%.
  return Math.round(p + 1e-9) + '%'
}
/** The same, but a reader wants to read "half" for 50%. `more` is for a sentence that only says that it is near. */
export const half = (part: number, all: number, more = false) =>
  more && Math.abs(part / all - 0.5) < 0.015 ? 'half' : share(part, all).replace(/^50%$/, 'half')
/** A number for a cell of a proof, without the noise of the computer. */
export const cell = (v: number | undefined) => (v === undefined ? undefined : Number(v.toPrecision(12)))
/** A number that CapViz made, such as a mean or a percentage: two decimals are enough to make it again. */
export const neat = (v: number) => Number(Math.abs(v) < 1 ? v.toPrecision(3) : v.toFixed(2))
/** The place of a value on its scale, from 0 to 1, as a sum that a spreadsheet can do. */
export const place = (m: Bound, name = lower(m.label)) =>
  m.low ? `(${name} - ${exact(m.low)}) / ${exact(m.high - m.low)}` : `${name} / ${exact(m.high)}`
export const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)
export const mean = (list: readonly number[]) => sum(list) / list.length
/** "a maturity", but "an importance". */
export const a = (name: string) => (/^[aeiou]/i.test(name) ? 'an ' : 'a ') + name
export const same = (x: number, y: number) => Math.abs(x - y) < 1e-9

const filled = (v: unknown) => v !== undefined && v !== null && v !== ''

/** The words for the largest parts of the picture: domains, or what an opened capability has inside. */
export function topNoun(atlas: Atlas): Noun {
  const inside = atlas.domains.filter((d) => d.children.length || atlas.below(d)).length
  if (!inside) return leafNoun(atlas)
  if (atlas.options.focus === undefined) return ['domain', 'domains']
  return !isDeep(atlas) && inside === atlas.domains.length ? ['group', 'groups'] : ['part', 'parts']
}
/** The words for the capabilities of the picture, with their level when a reader needs it. */
export function leafNoun(atlas: Atlas): Noun {
  const level = levelName(atlas)
  const end = level && ' ' + level
  return ['capability' + end, 'capabilities' + end]
}
/** The words for the groups of the picture, with their level in a model with many of them. */
export function groupNoun(atlas: Atlas): Noun {
  const [one, many] = groupWords(atlas)
  const end = / at level \d+$/.exec(groupCount(atlas))?.[0] ?? ''
  return [one + end, many + end]
}
/** `6 of 87 capabilities`, `6 of the 90 capabilities at level 2`, `all 24 groups`, or `the only group`. */
export function partOf(n: number, all: number, noun: Noun) {
  if (n >= all) return all < 2 ? 'the only ' + noun[0] : allOf(all, noun)
  if (!n) return noneOf(all, noun)
  return `${whole(n)} of ${/ at /.test(noun[1]) ? 'the ' : ''}${whole(all)} ${noun[1]}`
}

/** The capabilities at one level of the model, with their values at this level and the words for them. */
export class Stock extends Data {
  readonly leaves: readonly Node[]
  /** True when a capability here stands for all that is inside it. */
  readonly combined: boolean
  /** True when these are the capabilities of the picture. */
  readonly drawn: boolean
  /** True when the picture shows a deeper level than this one. */
  readonly above: boolean
  /** The word for one of them, and for more: "capabilities at level 2". */
  readonly one: string
  readonly many: string
  /** The level alone, when a reader needs it: "at level 2". */
  readonly level: string

  constructor(t: Telling, atlas: Atlas) {
    super(atlas, t.view, t.encoding, t.limits)
    this.leaves = atlas.leaves
    this.drawn = atlas === t.atlas
    this.combined = atlas.leaves.some((l) => atlas.below(l) > 0)
    this.above = !this.drawn && (atlas.options.level ?? Infinity) < (t.atlas.options.level ?? Infinity)
    const [one, many] = leafNoun(atlas)
    this.one = one
    this.many = many
    this.level = levelName(atlas)
  }

  /** The level before the sentence. It is for a sentence about a name, where the count does not fit. */
  before(sentence: string) {
    return this.level ? `${this.level}, ${sentence}` : sentence
  }

  /** The name of a measure in a sentence. A value that CapViz made from others says so. */
  label(m: Bound) {
    const made =
      this.combined &&
      m.measure.type === 'number' &&
      m.measure.aggregate === 'mean' &&
      this.leaves.some((l) => this.atlas.below(l) > 0 && !filled(l.data[m.id]))
    return (made ? 'mean ' : '') + lower(m.label)
  }
  /** The head of a column, with the unit. */
  head(m: Bound) {
    const label = this.label(m)
    return (
      (label.startsWith('mean ') ? 'Mean ' + lower(m.label) : m.label) + (m.unit ? ' (' + m.unit + ')' : '')
    )
  }
  /** The capabilities with a value. */
  known(m: Bound, nodes = this.leaves) {
    return nodes.flatMap((node) => {
      const value = m.of(node)
      return value === undefined ? [] : [{ node, value }]
    })
  }
  /** "87 capabilities", "1 capability" or "90 capabilities at level 2". */
  count(n: number) {
    return shownCount(this.atlas, n)
  }
  /** `19 of 87 capabilities`, `all 87 capabilities`, `none of the 87 capabilities`, and the verbs that fit. */
  part(n: number, all: number, extra = all < this.leaves.length ? ' with a value' : '') {
    const noun = [this.one, this.many] as const
    const text = n && n < all && extra ? whole(n) + ' of the ' + this.count(all) : partOf(n, all, noun)
    const single = n === 1 || n === 0
    return {
      text: text + extra,
      are: single ? 'is' : 'are',
      have: single ? 'has' : 'have',
      take: single ? 'takes' : 'take',
      their: single ? 'its' : 'their',
    }
  }
  /** "of 87 capabilities", "of the 90 capabilities at level 2", or "of the 60 capabilities with a value". */
  among(all: number) {
    const lost = all < this.leaves.length
    return `of ${lost || this.level ? 'the ' : ''}${this.count(all)}${lost ? ' with a value' : ''}`
  }
  /**
   * What a reader must know about the values: how many are missing, that the picture shows a higher level, and
   * that CapViz divided an amount of a parent.
   */
  notes(t: Telling, ...ms: Bound[]) {
    return (
      ms.map((m) => this.about(m)).join('') +
      (this.combines ??= this.levels(t)
        .map((s) => ' ' + s)
        .join(''))
    )
  }
  /**
   * How many capabilities have no value, at the level where the model gives the values. A group has a value when one
   * capability in it has one, so a higher level alone does not show what is missing.
   */
  lacks(m: Bound): { lost: number; atlas: Atlas } {
    let found = this.holes.get(m.id)
    if (!found) {
      const atlas = this.combined
        ? this.atlas.with({ level: this.atlas.deepest({ measure: m.id }) })
        : this.atlas
      found = { lost: atlas.leaves.filter((l) => m.of(l) === undefined).length, atlas }
      this.holes.set(m.id, found)
    }
    return found
  }
  private readonly holes = new Map<string, { lost: number; atlas: Atlas }>()
  private combines?: string
  private readonly told = new Map<string, string>()
  /** The missing values and the divided amounts of one measure. More than one headline needs them. */
  private about(m: Bound) {
    const known = this.told.get(m.id)
    if (known !== undefined) return known
    const out: string[] = []
    const lost = this.leaves.length - this.known(m).length
    if (lost)
      out.push(
        (lost === 1 ? 'One ' + this.one + ' has' : whole(lost) + ' ' + this.many + ' have') +
          ' no ' +
          lower(m.label) +
          ', and ' +
          (lost === 1 ? 'it is' : 'they are') +
          ' not in this number.',
      )
    else if (this.repeats(m))
      out.push(
        `The model has the ${lower(m.label)} only at a higher level. Each one inside has the value of that level.`,
      )
    const inside = this.lacks(m)
    if (this.combined && inside.lost && inside.atlas !== this.atlas) {
      const one = inside.lost === 1
      out.push(
        `Of the ${shownCount(inside.atlas)}, ${whole(inside.lost)} ${one ? 'has' : 'have'} no ${lower(m.label)}, and ${one ? 'it is' : 'they are'} not in this number.`,
      )
    }
    if (divided(this, m))
      out.push(
        'The model has the ' +
          lower(m.label) +
          ' of some capabilities only at a higher level, and CapViz divides it equally between those inside.',
      )
    if (this.combined && m.measure.type === 'number')
      out.push(
        `The ${lower(m.label)} of a ${this.one} is its own value, or else ${ways[m.measure.aggregate]} of the values inside it.`,
      )
    const text = out.map((s) => ' ' + s).join('')
    this.told.set(m.id, text)
    return text
  }
  /** True when no capability at this level has a value of its own, and each one repeats that of a higher level. */
  private repeats(m: Bound) {
    if (m.measure.type === 'number' && m.measure.aggregate === 'sum') return false
    const { atlas } = this
    return atlas.deepest({ measure: m.id }) < Math.min(atlas.options.level ?? Infinity, atlas.levels.length)
  }
  /** What the levels of the model and of the picture do with the numbers. */
  private levels(t: Telling) {
    const out: string[] = []
    const { level } = this.atlas.options
    if (this.combined && this.leaves.some((l) => l.depth < level! && !l.children.length))
      out.push('A branch that ends at a higher level counts with its last capability.')
    if (!this.drawn && !this.above) {
      out.push(`The picture combines them into ${shownCount(t.atlas)}.`)
    }
    return out
  }
}
const ways = { mean: 'the mean', sum: 'the sum', min: 'the lowest', max: 'the highest' } as const

/** True when some capabilities get their part of an amount from a parent. The model does not say how large it is. */
export function divided(s: Data, m: Bound) {
  if (m.measure.aggregate !== 'sum' || m.measure.type !== 'number') return false
  const has = (data: Readonly<Record<string, unknown>>): boolean =>
    filled(data[m.id]) ||
    ((data.children as Readonly<Record<string, unknown>>[] | undefined) ?? []).some(has)
  return s.atlas.leaves.some((l) => m.of(l) !== undefined && !has(l.data))
}

export const drawn = (t: Telling) => new Stock(t, t.atlas)
/** The level where the values of each of these channels end. */
function ends(t: Telling, keys: readonly string[]) {
  const { atlas } = t
  return keys.flatMap((key) => {
    const id = t.encoding[key]
    if (id === 'links') return atlas.deepest({ links: true })
    if (typeof id !== 'string') return []
    return atlas.sets.has(id) && !atlas.measures.has(id)
      ? atlas.deepest({ set: id })
      : atlas.deepest({ measure: id })
  })
}
/** The last level that has a value for one of these channels, as in the views. It is never above the picture. */
export const last = (t: Telling, ...keys: string[]) =>
  at(t, Math.min(Math.max(1, ...ends(t, keys)), t.atlas.levels.length))
/** The last level that has own values for all these channels. Below it, a capability only repeats one of them. */
export const lastOwn = (t: Telling, ...keys: string[]) =>
  at(t, Math.min(...ends(t, keys), t.atlas.levels.length))
/**
 * The level where the model gives an amount, when the picture goes deeper. There, CapViz only divides the amount
 * of a parent, so a sentence about the largest ones would be about numbers that nobody gave.
 */
export function given(t: Telling, key: string): Stock | undefined {
  const m = t.measure(key)
  const level = t.atlas.deepest({ measure: m.id })
  return divided(t, m) && level < Math.min(t.atlas.options.level ?? Infinity, t.atlas.levels.length)
    ? new Stock(t, t.atlas.with({ level }))
    : undefined
}
/** The same part of the model at one level, which can be above the picture. */
export const exactly = (t: Telling, level: number) => new Stock(t, t.atlas.with({ level }))
/** The same part of the model at a level, but not above the picture. */
export function at(t: Telling, level: number) {
  const now = t.atlas.options.level ?? Infinity
  return level <= now
    ? drawn(t)
    : new Stock(t, t.atlas.with({ level: level < t.atlas.levels.length ? level : undefined }))
}

/** All of them with the largest value. An equal value counts too, so a superlative is never false. */
export function top<T>(list: readonly T[], of: (x: T) => number): { value: number; all: T[] } {
  const value = Math.max(...list.map(of))
  return { value, all: list.filter((x) => same(of(x), value)) }
}

/**
 * The number with the fewest decimals that is above `low` and not above `high`. A border between two values can be any
 * number between them, and a reader must be able to count again with the number in the sentence.
 */
export function clean(low: number, high: number) {
  for (let d = 0; d < 7; d++) {
    const v = Math.floor(high * 10 ** d + 1e-9) / 10 ** d
    if (v > low + 1e-9) return v
  }
  return high
}

export const every = (n: number, things: string) => allOf(n, [things, things])
export const none = (n: number, things: string) => noneOf(n, [things, things])
/** The word for the parts of the top level, such as "domain". A model with one level has only capabilities. */
export const tops = (t: Data) => topNoun(t.atlas)
/** True when each part of the top level is one capability, so that the parts say nothing new. */
export const flat = (t: Data) => t.atlas.domains.every((d) => !d.children.length)

/** The capabilities in the worst band, when the model or the person gave limits for red, amber and green. */
export function worstBand(s: Stock, m: Bound) {
  const { bands } = m
  const known = bands ? s.known(m) : []
  const band = bands?.find((b) => b.worst)
  if (!bands || !band || !known.length) return undefined
  // The bad end can be the high one, such as for a risk.
  const high = band.from !== undefined
  const bad = known
    .filter((x) => bandOf(bands, x.value) === band)
    .sort((x, y) => (high ? y.value - x.value : x.value - y.value) || x.node.index - y.node.index)
  /** "maturity below 2", or "mean maturity below 2" for capabilities that stand for others. */
  const rule = s.label(m) + (high ? ' of ' : ' ') + limitText(band, m)
  return { bands, band, known, bad, rule, high }
}
/** How many are red, with the limits and the names of the person: "57 of 87 capabilities are red: maturity below 2". */
export function inBand(t: Telling, s: Stock, m: Bound): Draft | undefined {
  const found = worstBand(s, m)
  if (!found) return undefined
  const { bands, bad, known, rule } = found
  const p = s.part(bad.length, known.length)
  const one = bad.length < 2 && (bad.length === 0 || known.length > 1)
  const be = are(one || known.length === 1 ? 1 : 2, bands)
  return {
    text:
      bad.length === 1 && known.length > 1
        ? [
            (name) => `${name(bad[0].node)} is the only one ${s.among(known.length)} that ${be}: ${rule}`,
            () => `${p.text} ${be}: ${rule}`,
          ]
        : [() => `${p.text} ${be}: ${rule}`, () => `${p.text} ${be}`],
    nodes: bad.map((x) => x.node),
    how:
      `The limits of the ${lower(m.label)}: ` +
      bands
        .map(
          (b) =>
            `${b.label} is ${limitText(b, m)} (${whole(known.filter((x) => bandOf(bands, x.value) === b).length)})`,
        )
        .join('; ') +
      '.' +
      s.notes(t, m),
    columns: [s.head(m)],
    rows: (bad.length ? bad : known).map((x) => ({ node: x.node, values: [cell(x.value)] })),
  }
}
/** The part of an amount in the worst band: "39% of the yearly spend is in capabilities that are red". */
export function moneyInBand(t: Telling, s: Stock, m: Bound, tone: Bound): Draft | undefined {
  const found = worstBand(s, tone)
  if (!found?.bad.length || found.bad.length === s.leaves.length) return undefined
  const { bands, bad, rule } = found
  const list = bad.map((x) => ({ ...x, own: m.of(x.node) ?? 0 })).sort((x, y) => y.own - x.own)
  const all = amounts(s, m)
  if (!all) return undefined
  const part = share(sum(list.map((x) => x.own)), all.total)
  const what = amountName(s, m)
  const be = are(bad.length, bands)
  const some = s.count(bad.length)
  return {
    text: [
      () => `${part} of the ${what} is in the ${some} that ${be}: ${rule}`,
      () => `${part} of the ${what} is in ${s.many} that ${be}: ${rule}`,
      () => `${part} of the ${what} is in the ${some} with ${a(rule)}`,
      () => `${part} of the ${what} is in ${s.many} with ${a(rule)}`,
      () => `${part} of the ${what} is in ${s.many} that ${be}`,
    ],
    nodes: bad.map((x) => x.node),
    how:
      `${some} ${be}: ${rule}. They have ${amount(m, sum(list.map((x) => x.own)))} of ${amount(m, all.total)}.` +
      s.notes(t, m, tone),
    columns: [s.head(m), s.head(tone)],
    rows: list.map((x) => ({ node: x.node, values: [cell(x.own), cell(x.value)] })),
  }
}
/** The same for the last level that has values, and then for the picture when it shows a higher one. */
export function inBands(t: Telling, key: string): (Draft | undefined)[] {
  const m = t.maybe(key)
  if (!m?.bands) return []
  const deep = last(t, key)
  const now = drawn(t)
  return [inBand(t, deep, deep.measure(key)), deep.drawn ? undefined : inBand(t, now, now.measure(key))]
}

/** How a sentence calls a capability. */
export interface Names {
  (node: Node): string
  /** Some names, and how many others there are. */
  list: (nodes: readonly Node[], most?: number) => string
}
function naming(t: Telling, short: boolean): Names {
  const name = (n: Node) => nameOf(t.atlas, n, short)
  return Object.assign(name, {
    list: (nodes: readonly Node[], most = 3) => listed(nodes.map(name), most),
  })
}

/** The words of a headline, for the names that fit. */
export type Wording = (name: Names) => string
export interface Draft {
  /** The best words first. The first ones that are short enough win. */
  text: Wording | readonly Wording[]
  /** Fewer words with the same names. They come after the short names, because they are harder to read. */
  brief?: Wording
  /** Words without a name. They are for names that are much too long for a title. */
  plain?: Wording
  /** The capabilities that it is about, at any level. */
  nodes?: readonly Node[]
  how: string
  columns?: readonly string[]
  rows?: readonly { node?: Node; name?: string; values: ProofRow['values'] }[]
  /** True when the sentence already has the name of the opened capability. */
  whole?: boolean
}

// A sentence can start with a name, and a name keeps its first letter.
const starts =
  /^(a|across|almost|an|at|all|both|by|each|every|four|five|half|improve|in|less|level|more|neither|no|nobody|none|of|on|one|only|start|the|three|two|weighted) /

/**
 * Make a headline. In an opened capability it says so, because a reader who sees only the sentence thinks of the
 * full model.
 */
export function tell(t: Telling, d: Draft): Headline {
  const wordings = typeof d.text === 'function' ? [d.text] : d.text
  const [long, short] = [naming(t, false), naming(t, true)]
  const open = d.whole ? undefined : openedOf(t.atlas)
  const place = open && nameOf(t.atlas.full, open)
  let before = place ? 'In ' + place + ', ' : ''
  const words = (w: Wording, name: Names) => {
    const s = w(name)
    return before ? before + s : starts.test(s) ? s[0].toUpperCase() + s.slice(1) : s
  }
  // Shorter words are better than a short name, when they are about the same names.
  const make = () => [
    ...wordings.flatMap((w, i) => [
      ...wordings
        .slice(i)
        .filter((x) => mentions(x) === mentions(w))
        .map((x) => words(x, long)),
      words(w, short),
    ]),
    ...(d.brief ? [words(d.brief, long), words(d.brief, short)] : []),
  ]
  const texts = make()
  if (open && !texts.some((s) => s.length <= room)) {
    before = 'In ' + nameOf(t.atlas.full, open, true) + ', '
    texts.push(...make())
  }
  const least = [...texts].sort((x, y) => x.length - y.length)[0]
  const text =
    texts.find((s) => s.length <= room) ??
    (d.plain && least.length > 1.3 * room ? words(d.plain, long) : least)
  // The nodes can be from a deeper level than the picture.
  const nodes = (d.nodes ?? []).flatMap((n) =>
    n.implicit ? (t.atlas.groups.find((g) => g.id === n.id) ?? n) : (t.atlas.visible(n.id) ?? []),
  )
  const rows = (d.rows ?? []).map(({ node, name, values }, i): ProofRow => {
    // The proof only counts these.
    if (i >= t.rows) return { name: '', values: [] }
    return node ? { id: rowId(node), name: rowName(t.atlas, node), values } : { name: name ?? '', values }
  })
  const how = d.how + (before ? ' Only what is inside ' + place + ' counts.' : '')
  return say(text, nodes, how, d.columns, rows)
}
/** How many names some words have. */
function mentions(w: Wording) {
  let n = 0
  w(Object.assign(() => (n++, ''), { list: (nodes: readonly Node[]) => ((n += nodes.length), '') }))
  return n
}
/** The head of a column, with the unit. */
export const head = (m: Bound) => m.label + (m.unit ? ' (' + m.unit + ')' : '')

/** The items of a set in a sentence, such as "products". A label such as "Technology" is not a word for items. */
export const itemsOf = (set: ItemSet) => (/s$/.test(set.label) ? lower(set.label) : 'items')

/** An amount for each part, when parts of the total make sense: no value is negative, and there is a total. */
export function amounts(s: Stock, m: Bound, nodes = s.leaves) {
  const list = s.known(m, nodes).sort((x, y) => y.value - x.value || x.node.index - y.node.index)
  const total = sum(list.map((x) => x.value))
  return total > 0 && list.every((x) => x.value >= 0) ? { list, total } : undefined
}
/** What an amount is called in a sentence. When some of it is missing, a part is a part of what is known. */
export const amountName = (s: Stock, m: Bound) => (s.lacks(m).lost ? 'known ' : '') + lower(m.label)
/** The total of an amount, at the end of a sentence that has its name. */
export const totalOf = (s: Stock, m: Bound) => (s.lacks(m).lost ? 'the known total' : 'it')
/** The verb for an amount: a domain takes money, and has people. */
export const takes = (m: Bound, one: boolean) =>
  m.measure.role === 'cost' ? (one ? 'takes' : 'take') : one ? 'has' : 'have'

/** The headlines that a view has something to say for, the first ones only. */
export const drafts = (t: Telling, list: readonly (Draft | false | undefined)[]): Headline[] =>
  list
    .flatMap((d) => (d ? [tell(t, d)] : []))
    // The first one is the answer. Another one that is too long helps nobody.
    .filter((h, i) => !i || h.text.length <= room)
    .slice(0, 4)
