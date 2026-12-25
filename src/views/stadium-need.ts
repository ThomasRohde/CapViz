import type { Node } from '../model/types.js'
import { mean } from '../scene/geometry.js'
import { lower } from './parts.js'
import { decimal } from './view.js'
import type { Bound, Data } from './view.js'

/** What the seats show. */
export type Mode = 'need' | 'gap' | 'value' | 'cost' | 'assessed'

export interface Seat {
  node: Node
  /** How much it needs us, from 0 up. It is undefined when a value is missing. */
  need?: number
  /** The names of the values that are missing. */
  missing: string[]
  /** True when it passes the border of the rule. */
  bad: boolean
}

/** How one mode reads the data, and its words. */
interface Rule {
  /** What the need is, for the legend. */
  label: string
  /** The words for a sentence: "Its need is 15, the highest of all." */
  noun: string
  best: string
  /** The need as a text: with its unit, and as a number only. */
  text: (need: number) => string
  number: (need: number) => string
  unit: string
  /** The values behind the need, in short words. */
  facts: (node: Node) => string
  of: (node: Node) => number | undefined
  /** The measures that must have a value. */
  uses: (Bound | undefined)[]
  bad: (node: Node) => boolean
  /** What a bad capability has or is, after its name, after a number of them, and in a few words. */
  one: string
  many: string
  brief: string
}

export interface Queue extends Rule {
  mode: Mode
  /** All seats with a need, the highest one first, and then the empty ones. */
  seats: Seat[]
  known: Seat[]
  /** The seats that are not at zero. */
  waiting: Seat[]
  /** The largest need that the colours show. */
  top: number
  /** What puts one seat before another one with the same need. */
  decides: (a: Seat, b: Seat) => string
}

/** A high value of these says that something is wrong. A low value of all others does. */
const badWhenHigh = new Set(['risk', 'cost', 'people', 'restart', 'load', 'assessed'])
export const isHigh = (m: Bound) => badWhenHigh.has(m.measure.role ?? '')

/** One step of a scale that people use: 1 of 5, and 20 of 100. */
const stepOf = (m: Bound) => (m.high - m.low <= 5 ? 1 : (m.high - m.low) / 5)
/** To write a number is slow, and thousands of seats have a few different values. */
function once(write: (v: number) => string) {
  const known = new Map<number, string>()
  return (v: number) => {
    const old = known.get(v)
    if (old !== undefined) return old
    const text = write(v)
    known.set(v, text)
    return text
  }
}
/** The border of the highest or the lowest quarter of a scale. On a scale from 0 to 5, it is a whole number. */
function quarterOf(m: Bound, high: boolean) {
  const v = m.low + (high ? 0.75 : 0.25) * (m.high - m.low)
  return m.high - m.low < 3 ? v : high ? Math.ceil(v) : Math.floor(v)
}
const an = (word: string) => (/^[aeiou]/i.test(word) ? 'an ' : 'a ') + word
/** Numbers that are equal for a person are equal here too: 0.1 + 0.2 is 0.3. */
const tidy = (v: number) => Math.round(v * 1e6) / 1e6

export function modesOf(data: Data): { value: Mode; label: string }[] {
  const value = data.maybe('value'),
    target = data.maybe('target'),
    cost = data.maybe('cost')
  const out: { value: Mode; label: string }[] = []
  if (!value) return [{ value: 'value', label: 'Lowest value' }]
  if (data.has('importance'))
    out.push({ value: 'need', label: 'Need: importance × ' + (target ? 'gap' : 'distance to the best') })
  if (target) out.push({ value: 'gap', label: 'Largest gap to the target' })
  out.push({ value: 'value', label: (isHigh(value) ? 'Highest ' : 'Lowest ') + lower(value.label) })
  if (cost) out.push({ value: 'cost', label: 'Highest ' + lower(cost.label) })
  if (data.has('assessed')) out.push({ value: 'assessed', label: 'Oldest assessment' })
  return out
}

/** Give each capability its need, and put them in order. Equal ones have a stable order that a text explains. */
export function queue(data: Data, mode: Mode): Queue {
  const importance = data.maybe('importance'),
    cost = data.maybe('cost')
  const rule = ruleOf(data, mode)
  const seats = data.atlas.leaves.map((node): Seat => {
    const need = rule.of(node)
    const gone = need === undefined ? rule.uses.filter((m) => m && m.of(node) === undefined) : []
    return {
      node,
      need,
      missing: gone.map((m) => lower(m!.label)),
      bad: need !== undefined && rule.bad(node),
    }
  })
  // With one measure, the need can still tell equal seats apart. Then the cost does, and then the model.
  const { of: weigh } = mode === 'need' || !importance ? { of: () => 0 } : ruleOf(data, 'need')
  const price = mode === 'cost' || !cost ? () => 0 : cost.of
  const known = seats
    .filter((s) => s.need !== undefined)
    .map((s) => ({ s, need: s.need!, second: weigh(s.node) ?? -1, third: price(s.node) ?? -1 }))
    .sort(
      (a, b) =>
        b.need - a.need || b.second - a.second || b.third - a.third || a.s.node.index - b.s.node.index,
    )
    .map(({ s }) => s)
  /** What puts the one seat before the other one, when both have the same need. */
  const decides = (a: Seat, b: Seat) =>
    weigh(a.node) !== weigh(b.node)
      ? 'the need'
      : cost && price(a.node) !== price(b.node)
        ? 'the ' + lower(cost.label)
        : 'the order in the model'
  return {
    ...rule,
    text: once(rule.text),
    number: once(rule.number),
    mode,
    seats: [...known, ...seats.filter((s) => s.need === undefined)],
    known,
    waiting: known.filter((s) => s.need! > 0),
    top: known[0]?.need || 1,
    decides,
  }
}

function ruleOf(data: Data, mode: Mode): Rule {
  const value = data.measure('value')
  if (mode === 'cost') return amount(data, data.measure('cost'))
  if (mode === 'assessed') return ages(data, data.measure('assessed'))
  if (mode === 'value') return single(data, value)
  const target = data.maybe('target')
  const importance = mode === 'need' ? data.maybe('importance') : undefined
  const high = isHigh(value)
  /** How far a value is from its target, or from the best value. A value past the target has no gap. */
  const gap = (node: Node) => {
    const a = value.of(node),
      b = target ? target.of(node) : high ? value.low : value.high
    return a === undefined || b === undefined ? undefined : tidy(Math.max(0, high ? a - b : b - a))
  }
  const step = stepOf(value),
    much = importance ? quarterOf(importance, true) : 0
  const goal = target ? 'the target' : 'the best value'
  const space = target ? 'Gap to the target' : 'Distance to the best value'
  const far =
    'more than ' +
    decimal(step) +
    (step === 1 ? ' point ' : ' points ') +
    (high ? 'above ' : 'below ') +
    goal
  const weight = importance && 'an importance of ' + decimal(much) + ' or more and '
  return {
    label: importance ? 'Need: importance × ' + lower(space) : space,
    noun: importance ? 'need' : lower(space),
    best: importance ? 'highest' : 'largest',
    text: decimal,
    number: decimal,
    unit: '',
    facts: (node) =>
      (target
        ? decimal(value.of(node) ?? 0) + ' to ' + target.text(target.of(node))
        : lower(value.label) + ' ' + value.text(value.of(node))) +
      (importance ? ', importance ' + decimal(importance.of(node) ?? 0) : ''),
    of: (node) => {
      const a = gap(node),
        b = importance ? importance.of(node) : 1
      return a === undefined || b === undefined ? undefined : tidy(a * Math.max(0, b))
    },
    uses: [value, target, importance],
    bad: (node) => (importance?.of(node) ?? 0) >= much && (gap(node) ?? 0) > step + 1e-9,
    one: weight ? 'has ' + weight + 'is ' + far : 'is ' + far,
    many: weight ? 'have ' + weight + 'are ' + far : 'are ' + far,
    // The number stays with its word at the end of a line.
    brief: (weight ? 'important and ' : '') + far.replace(/ the /, ' ').replace(/ point/, '\u00A0point'),
  }
}

/** One measure of quality: the worst value comes first. */
function single(data: Data, value: Bound): Rule {
  const high = isHigh(value)
  const target = data.maybe('target'),
    importance = data.maybe('importance')
  const edge = quarterOf(value, high)
  const words = an(lower(value.label)) + ' of ' + value.text(edge) + (high ? ' or more' : ' or less')
  const back = (v: number) => (high ? value.low + v : value.high - v)
  return {
    label: value.label,
    noun: lower(value.label),
    best: high ? 'highest' : 'lowest',
    text: (v) => value.text(back(v)),
    number: (v) => decimal(back(v)),
    unit: value.unit,
    facts: (node) =>
      [target, importance]
        .flatMap((m) => (m?.of(node) === undefined ? [] : [lower(m.label) + ' ' + m.text(m.of(node))]))
        .join(', '),
    of: (node) => {
      const v = value.of(node)
      return v === undefined ? undefined : tidy(Math.max(0, high ? v - value.low : value.high - v))
    },
    uses: [value],
    bad: (node) => {
      const v = value.of(node)
      return v !== undefined && (high ? v >= edge : v <= edge)
    },
    one: 'has ' + words,
    many: 'have ' + words,
    brief: 'with ' + words,
  }
}

/** One amount, such as a cost: the largest one comes first. */
function amount(data: Data, m: Bound): Rule {
  const value = data.measure('value')
  const usual = mean(data.atlas.leaves.map(m.of).filter((v) => v !== undefined))
  const words = an(lower(m.label)) + ' above two times the mean'
  return {
    label: m.label,
    noun: lower(m.label),
    best: 'highest',
    text: m.text,
    number: decimal,
    unit: m.unit,
    facts: (node) =>
      value.of(node) === undefined ? '' : lower(value.label) + ' ' + value.text(value.of(node)),
    of: (node) => {
      const v = m.of(node)
      return v === undefined ? undefined : tidy(Math.max(0, v))
    },
    uses: [m],
    bad: (node) => (m.of(node) ?? 0) > 2 * usual,
    one: 'has ' + words,
    many: 'have ' + words,
    brief: 'with ' + words,
  }
}

/** The age of the last assessment: the oldest one comes first. */
function ages(data: Data, m: Bound): Rule {
  const plain = amount(data, m)
  if (m.unit !== 'months') return { ...plain, best: 'highest' }
  const text = (v: number) => decimal(Math.round(v)) + (Math.round(v) === 1 ? ' month' : ' months')
  return {
    ...plain,
    label: 'Age of the last assessment',
    noun: 'last assessment',
    best: 'oldest',
    text: (v) => text(v) + ' old',
    number: (v) => decimal(Math.round(v)),
    of: (node) => {
      const v = m.of(node)
      return v === undefined ? undefined : Math.round(v)
    },
    bad: (node) => Math.round(m.of(node) ?? 0) > 12,
    one: 'has an assessment older than 12 months',
    many: 'have an assessment older than 12 months',
    brief: 'with an assessment older than 12\u00A0months',
  }
}
