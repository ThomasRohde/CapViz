import type { Atlas } from '../../model/atlas.js'
import type { ItemSet, Node } from '../../model/types.js'
import { lower } from '../../views/parts.js'
import { Data } from '../../views/view.js'
import type { Bound } from '../../views/view.js'
import { most, say } from '../tell.js'
import type { Telling } from '../tell.js'
import type { Headline, ProofRow } from '../types.js'

// Helpers for the headlines of the families overview, quality and strategy.

/** The most letters of a headline, when the names permit it. */
const room = 90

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

/** A part of a total in percent. A small part is not 0%, and a part that is not all is not 100%. */
export function share(part: number, all: number) {
  const p = (100 * part) / all
  if (p > 0 && p < 1) return 'less than 1%'
  if (p < 100 - 1e-9 && p >= 99.5) return 'more than 99%'
  return Math.round(p) + '%'
}
/** The same, but near the middle a reader wants to read "half". */
export function half(part: number, all: number) {
  const p = part / all
  return p >= 0.5 - 1e-9 && p < 0.515 ? 'half' : p >= 0.485 && p < 0.5 ? 'almost half' : share(part, all)
}
/** A number for a cell of a proof, without the noise of the computer. */
export const cell = (v: number | undefined) => (v === undefined ? undefined : Number(v.toPrecision(6)))
export const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)
export const mean = (list: readonly number[]) => sum(list) / list.length
/** "a maturity", but "an importance". */
export const a = (name: string) => (/^[aeiou]/i.test(name) ? 'an ' : 'a ') + name
export const same = (x: number, y: number) => Math.abs(x - y) < 1e-9

const filled = (v: unknown) => v !== undefined && v !== null && v !== ''

/** The capabilities at one level of the model, with their values at this level and the words for them. */
export class Stock extends Data {
  readonly leaves: readonly Node[]
  /** True when a capability here stands for all that is inside it. */
  readonly combined: boolean
  /** True when these are the capabilities of the picture. */
  readonly drawn: boolean
  /** True when the picture shows a deeper level than this one. */
  readonly above: boolean
  /** The word for one of them, and for more. */
  readonly one: string
  readonly many: string

  constructor(t: Telling, atlas: Atlas) {
    super(atlas, t.view, t.encoding)
    this.leaves = atlas.leaves
    this.drawn = atlas === t.atlas
    this.combined = atlas.leaves.some((l) => atlas.below(l) > 0)
    this.above = !this.drawn && (atlas.options.level ?? Infinity) < (t.atlas.options.level ?? Infinity)
    const [one, many] = this.combined ? kind(depthOf(atlas)) : ['capability', 'capabilities']
    this.one = one
    this.many = many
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
  /** "87 capabilities", or "1 capability". */
  count(n: number) {
    return whole(n) + ' ' + (n === 1 ? this.one : this.many)
  }
  /** "19 of 87 capabilities", "all 87 capabilities", "none of the 87 capabilities", and the verbs that fit. */
  part(n: number, all: number, extra = all < this.leaves.length ? ' with a value' : '') {
    const text =
      n === all
        ? all === 1
          ? 'the only ' + this.one
          : all === 2
            ? 'both ' + this.many
            : 'all ' + this.count(all)
        : n === 0
          ? 'none of the ' + this.count(all)
          : whole(n) + ' of ' + (extra ? 'the ' : '') + this.count(all)
    const single = n === 1 || n === 0
    return {
      text: text + extra,
      are: single ? 'is' : 'are',
      have: single ? 'has' : 'have',
      take: single ? 'takes' : 'take',
      their: single ? 'its' : 'their',
    }
  }
  /** "of 87 capabilities", or "of the 60 capabilities with a value". */
  among(all: number) {
    return all < this.leaves.length ? `of the ${this.count(all)} with a value` : `of ${this.count(all)}`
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
    if (divided(this, m))
      out.push(
        'The model has the ' +
          lower(m.label) +
          ' of some capabilities only at a higher level, and CapViz divides it equally between those inside.',
      )
    const text = out.map((s) => ' ' + s).join('')
    this.told.set(m.id, text)
    return text
  }
  /** What the levels of the model and of the picture do with the numbers. */
  private levels(t: Telling) {
    const out: string[] = []
    const level = depthOf(this.atlas) - this.atlas.trail.length
    if (this.combined && this.leaves.some((l) => l.depth < level && !l.children.length))
      out.push('A branch that ends at a higher level counts with its last capability.')
    if (!this.drawn && !this.above) {
      const { one, many, leaves } = new Stock(t, t.atlas)
      out.push(
        'The picture combines them into ' +
          whole(leaves.length) +
          ' ' +
          (leaves.length === 1 ? one : many) +
          '.',
      )
    }
    return out
  }
}

/** The level of the last capabilities of an atlas in the full model, from 1. */
const depthOf = (atlas: Atlas) =>
  atlas.trail.length + Math.min(atlas.options.level ?? Infinity, atlas.levels.length)
/** The word for a capability that has others inside. */
function kind(level: number): [string, string] {
  if (level === 1) return ['domain', 'domains']
  if (level === 2) return ['group', 'groups']
  return ['capability at level ' + level, 'capabilities at level ' + level]
}
/** The word for the parts of the top level, such as "domain". A model with one level has only capabilities. */
export function tops(t: Data): [string, string] {
  const { atlas } = t
  return atlas.domains.every((d) => !d.children.length && !atlas.below(d))
    ? ['capability', 'capabilities']
    : kind(atlas.trail.length + 1)
}
/** True when each part of the top level is one capability, so that the parts say nothing new. */
export const flat = (t: Data) => t.atlas.domains.every((d) => !d.children.length)

/** True when some capabilities get their part of an amount from a parent. The model does not say how large it is. */
export function divided(s: Data, m: Bound) {
  if (m.measure.aggregate !== 'sum' || m.measure.type !== 'number') return false
  const has = (data: Readonly<Record<string, unknown>>): boolean =>
    filled(data[m.id]) ||
    ((data.children as Readonly<Record<string, unknown>>[] | undefined) ?? []).some(has)
  return s.atlas.leaves.some((l) => m.of(l) !== undefined && !has(l.data))
}

export const drawn = (t: Telling) => new Stock(t, t.atlas)
/**
 * The deepest level that has its own values for all these channels. A reader counts capabilities there. Below it, a
 * capability only repeats the value of its parent. It is never above the picture.
 */
export function last(t: Telling, ...keys: string[]) {
  const { atlas } = t
  const { levels } = atlas
  const deep = keys.flatMap((key) => {
    const id = t.encoding[key]
    if (id === 'links') return atlas.deepest({ links: true })
    if (typeof id !== 'string') return []
    return atlas.sets.has(id) && !atlas.measures.has(id)
      ? atlas.deepest({ set: id })
      : atlas.deepest({ measure: id })
  })
  return at(t, Math.min(...deep, levels.length))
}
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

/** "all 8 domains", but "both domains". */
export const every = (n: number, things: string) => (n === 2 ? 'both ' : 'all ' + whole(n) + ' ') + things
/** "none of the 8 domains", but "neither of the 2 domains". */
export const none = (n: number, things: string) =>
  (n === 2 ? 'neither' : 'none') + ' of the ' + whole(n) + ' ' + things

/** Names in a sentence. A comma comes before the last "and" when a name has an "and" itself. */
export function join(names: readonly string[]) {
  if (names.length < 2) return names[0] ?? ''
  const own = names.some((n) => / and /.test(n))
  return names.slice(0, -1).join(', ') + (own ? ', and ' : ' and ') + names[names.length - 1]
}

/** How a sentence calls a capability. */
export interface Names {
  (node: Node): string
  /** Some names, and how many others there are. */
  list: (nodes: readonly Node[], most?: number) => string
}
/** A name that a reader can take for other words of the sentence. */
const hard = /[,;“”]|^(all|any|both|each|no|none|one|only|others?|some|the)\b|^[\d.%]+$|^\d+%/i
/**
 * The name of a capability, so that it means one thing only. Two capabilities can have one name, and then the
 * name of the parent makes it clear. A name that is hard to read in a sentence gets quotes.
 */
function naming(t: Telling, short: boolean): Names {
  const { full } = t.atlas
  const used = full.memo('headline names', () => {
    const count = new Map<string, number>()
    for (const n of full.nodes)
      for (const s of new Set([n.name, n.short])) count.set(s, (count.get(s) ?? 0) + 1)
    return count
  })
  const plain = (s: string) => {
    const one = s.replace(/\s+/g, ' ').trim()
    return hard.test(one) ? '“' + one + '”' : one
  }
  const name = (n: Node): string => {
    const real = n.implicit ? n.parent! : n
    if (short && used.get(real.short) === 1) return plain(real.short)
    if ((used.get(real.name) ?? 1) < 2) return plain(real.name)
    const { parent } = full.find(real.id) ?? real
    const twins = full.nodes.filter((x) => x.name === real.name && x.id !== real.id)
    if (!parent && !twins.some((x) => !x.parent)) return 'the domain ' + plain(real.name)
    const mark =
      !parent || twins.some((x) => x.parent?.name === parent.name)
        ? real.id
        : parent.name === real.name
          ? 'part of ' + parent.name
          : parent.name
    return plain(real.name) + ' (' + mark + ')'
  }
  const list = (nodes: readonly Node[], most = 3) =>
    nodes.length <= most
      ? join(nodes.map(name))
      : nodes
          .slice(0, most - 1)
          .map(name)
          .join(', ') +
        ' and ' +
        (nodes.length - most + 1) +
        ' others'
  return Object.assign(name, { list })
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
  /^(a|across|at|all|both|each|every|four|five|half|in|level|no|none|of|on|one|only|start|the|three|two) /

/**
 * Make a headline. In an opened capability it says so, because a reader who sees only the sentence thinks of the
 * full model.
 */
export function tell(t: Telling, d: Draft): Headline {
  const wordings = typeof d.text === 'function' ? [d.text] : d.text
  const [long, short] = [naming(t, false), naming(t, true)]
  const place = !d.whole && t.atlas.options.focus !== undefined && !t.atlas.find(t.atlas.options.focus)
  const before = place ? 'In ' + long(focusOf(t)!) + ', ' : ''
  const words = (w: Wording, name: Names) => {
    const s = w(name)
    return before ? before + s : starts.test(s) ? s[0].toUpperCase() + s.slice(1) : s
  }
  // Shorter words are better than a short name, when they are about the same names.
  const texts = wordings.flatMap((w, i) => [
    ...wordings
      .slice(i)
      .filter((x) => mentions(x) === mentions(w))
      .map((x) => words(x, long)),
    words(w, short),
  ])
  if (d.brief) texts.push(words(d.brief, long), words(d.brief, short))
  const least = [...texts].sort((x, y) => x.length - y.length)[0]
  const text =
    texts.find((s) => s.length <= room) ??
    (d.plain && least.length > 1.3 * room ? words(d.plain, long) : least)
  const nodes = (d.nodes ?? []).flatMap((n) => {
    const real = n.implicit ? (n.parent ?? n) : n
    return t.atlas.find(real.id) ?? t.atlas.visible(real.id) ?? []
  })
  const rows = (d.rows ?? []).map(({ node, name, values }, i): ProofRow => {
    // The proof only counts these.
    if (i >= most) return { name: '', values: [] }
    const real = node?.implicit ? node.parent! : node
    return real ? { id: real.id, name: long(real), values } : { name: name ?? '', values }
  })
  const how = d.how + (before ? ' Only what is inside ' + long(focusOf(t)!) + ' counts.' : '')
  return say(text, nodes, how, d.columns, rows)
}
/** How many names some words have. */
function mentions(w: Wording) {
  let n = 0
  w(Object.assign(() => (n++, ''), { list: (nodes: readonly Node[]) => ((n += nodes.length), '') }))
  return n
}
/** The opened capability. */
export function focusOf({ atlas: { full, options } }: Telling) {
  // A model with one capability at the top hides it, but it can be the open one.
  return full.find(options.focus) ?? full.with({ root: true }).find(options.focus)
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
export const amountName = (s: Stock, m: Bound) =>
  (s.known(m).length < s.leaves.length ? 'known ' : '') + lower(m.label)
/** The verb for an amount: a domain takes money, and has people. */
export const takes = (m: Bound, one: boolean) =>
  m.measure.role === 'cost' ? (one ? 'takes' : 'take') : one ? 'has' : 'have'

/** The headlines that a view has something to say for, the first ones only. */
export const drafts = (t: Telling, list: readonly (Draft | false | undefined)[]): Headline[] =>
  list
    .flatMap((d) => (d ? [tell(t, d)] : []))
    // The first one is the answer. Another one with very long names helps nobody.
    .filter((h, i) => !i || h.text.length <= 1.2 * room)
    .slice(0, 4)
