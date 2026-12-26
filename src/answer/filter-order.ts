import type { Atlas } from '../model/atlas.js'
import { toMonths } from '../model/atlas.js'
import type { Node } from '../model/types.js'
import type { Column } from './filter-columns.js'
import { namesOf } from './filter-columns.js'
import { plain } from './filter-near.js'

/**
 * Words that stand on an order, from the lowest step. `low` is the highest step that is still weak, and `high` is the
 * lowest step that is strong. A model does not tell the order of its words, so CapViz knows only these.
 */
interface Scale {
  steps: readonly string[]
  low: number
  high: number
}
const scales: readonly Scale[] = [
  {
    steps: [
      'none|no|zero|not important|irrelevant',
      'very low|lowest|minimal|negligible|trivial|meget lav|sehr niedrig|sehr gering',
      'low|minor|small|limited|lav|niedrig|gering',
      'low medium|low to medium|medium low',
      'medium|moderate|middle|mid|normal|average|middel|mellem|mittel',
      'medium high|medium to high|high medium',
      'high|major|large|significant|important|høj|hoch',
      'very high|highest|severe|very important|meget høj|sehr hoch',
      'critical|extreme|vital|essential|kritisk|kritisch',
    ],
    low: 2,
    high: 6,
  },
  {
    steps: [
      'nonexistent|incomplete',
      'initial|ad hoc|chaotic',
      'repeatable|basic|developing|emerging|reactive',
      'defined|established|standardised|standardized',
      'managed|quantitatively managed|measured|advanced',
      'optimised|optimized|optimising|optimizing|leading',
    ],
    low: 2,
    high: 4,
  },
  // The names of CMMI 1.3 and 2.0, where `managed` comes before `defined`.
  {
    steps: [
      'incomplete',
      'initial|performed',
      'managed',
      'defined',
      'quantitatively managed',
      'optimizing|optimising',
    ],
    low: 2,
    high: 4,
  },
  {
    steps: [
      'very poor|very weak|very bad',
      'poor|weak|bad|insufficient|unsatisfactory',
      'fair|average|adequate|ok|acceptable|sufficient|satisfactory',
      'good|strong',
      'very good|excellent|very strong|outstanding',
    ],
    low: 1,
    high: 3,
  },
  { steps: ['red', 'amber|yellow|orange', 'green'], low: 0, high: 2 },
  {
    steps: ['wont|wont have', 'could|could have|nice to have', 'should|should have', 'must|must have'],
    low: 1,
    high: 3,
  },
  {
    steps: [
      'commodity|support|supporting|utility',
      'core|parity|necessary',
      'strategic|differentiating|differentiator',
    ],
    low: 0,
    high: 2,
  },
  { steps: ['no|false|nej|nein|n', 'yes|true|ja|y'], low: 0, high: 1 },
]
const table = scales.map((scale) => ({
  ...scale,
  rank: new Map(
    scale.steps.flatMap((step, i) => step.split('|').map((w): [string, number] => [plain(w), i])),
  ),
}))

/** The order of the words in a column. */
export interface Order {
  /** The place of a word, the lowest one first, or `undefined` for a word such as `TBD`. */
  rank: (word: string) => number | undefined
  /** The words of the data that have a place, the lowest one first. */
  words: readonly string[]
  low: number
  high: number
  /** The words have only numbers for their order, as in `1` or `1 - Start`. */
  numbers?: boolean
}

/** `High` from `1 - High`, and the number. */
const parts = (word: string): [number | undefined, string] => {
  const [, before, rest] = /^\s*(\d{1,2})\s*[-–:.)]\s*(.+)$/.exec(word) ?? []
  return rest ? [Number(before), rest] : [undefined, word]
}

/** The order of some words, such as Low, Medium and High, when CapViz knows one. */
export function orderOf(words: readonly string[]): Order | undefined {
  if (!words.length) return undefined
  const make = (rank: Order['rank'], low: number, high: number): Order | undefined => {
    const known = words.filter((w) => rank(w) !== undefined)
    // One strange word, such as `TBD`, does not take the order away. Many do.
    if (!known.length || known.length * 2 < words.length || (known.length === 1 && words.length > 1))
      return undefined
    return { rank, words: known.sort((a, b) => rank(a)! - rank(b)!), low, high }
  }
  // Two scales can know the same words. In CMMI, `Managed` comes before `Quantitatively managed`, and the other scale
  // has one place for both. The scale with more places for these words is the right one.
  // In `2 - Managed` and `3 - Defined`, the numbers tell which scale it is. They can go down too, as in `1 - High`.
  const [best] = table
    .map((t) => {
      const known = words.flatMap((w) => {
        const [n, word] = parts(w)
        const place = t.rank.get(plain(word))
        return place === undefined ? [] : [{ n, place }]
      })
      const numbered = known.filter((x) => x.n !== undefined).sort((a, b) => a.n! - b.n!)
      const steps = numbered.slice(1).map((x, i) => x.place - numbered[i].place)
      return {
        t,
        count: known.length,
        places: new Set(known.map((x) => x.place)).size,
        ordered: steps.every((d) => d > 0) || steps.every((d) => d < 0),
      }
    })
    .sort((a, b) => b.count - a.count || Number(b.ordered) - Number(a.ordered) || b.places - a.places)
  const named = make((w) => best.t.rank.get(plain(parts(w)[1])), best.t.low, best.t.high)
  if (named) return named
  // `P1` and `Tier 1` are the highest of their list, and `1 - Start` is the lowest.
  const first = (w: string) => {
    const [, n] = /^\s*(?:p|prio|priority|tier|class)\s*-?\s*(\d)\s*$/i.exec(w) ?? []
    return n === undefined ? undefined : -Number(n)
  }
  const top = make(first, -3, -1)
  if (top) return top
  // A column can have only the numbers, as text.
  const numberOf = (w: string) => parts(w)[0] ?? (/^\d{1,2}$/.test(w.trim()) ? Number(w) : undefined)
  const numbered = words.map(numberOf).filter((n) => n !== undefined)
  const [low, high] = [Math.min(...numbered), Math.max(...numbered)]
  // Below the middle is weak, as for a column with numbers.
  const order = make(numberOf, Math.ceil((low + high) / 2) - 1, Math.ceil(low + (high - low) * 0.75))
  return order && { ...order, numbers: true }
}

/** The order of a column with words, when CapViz knows one. */
export function orderIn(atlas: Atlas, column: Column): Order | undefined {
  if (column.kind !== 'words' || !column.measure) return undefined
  return atlas.memo('filter order ' + column.key, () =>
    orderOf([...new Set(namesOf(atlas, column).values())]),
  )
}

/** A value as a number, for a comparison of capabilities: an amount, a date in months, or a place on an order. */
export function sizeIn(atlas: Atlas, column: Column): (node: Node) => number | undefined {
  const order = orderIn(atlas, column)
  const known = atlas.memo('filter sizes ' + column.key, () => new Map<Node, number | undefined>())
  const make = (v: unknown) => {
    if (typeof v === 'number') return v
    if (typeof v !== 'string') return undefined
    if (column.kind === 'date') return /^\d{4}-\d\d/.test(v) ? toMonths(v) : undefined
    return order?.rank(v)
  }
  return (node) => {
    if (!known.has(node)) known.set(node, make(column.of(node)))
    return known.get(node)
  }
}
