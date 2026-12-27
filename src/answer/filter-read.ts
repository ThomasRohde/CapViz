import type { Atlas } from '../model/atlas.js'
import { ModelError } from '../model/types.js'
import type { Node } from '../model/types.js'
import { columnOf, maybeColumn, namesOf, valuesOf, wordsFor } from './filter-columns.js'
import type { Column } from './filter-columns.js'
import { key, meant, near } from './filter-near.js'
import { orderIn, sizeIn } from './filter-order.js'
import { listed } from './say.js'
import type { Condition, Filter } from './types.js'

export type Sign = Condition['sign']
/** The capabilities with the most or the least, such as `spend=highest 10`. Without a count, all with the end value. */
export interface Rank {
  way: 'highest' | 'lowest'
  count?: number
  /** The count is a percentage of the capabilities. */
  percent?: boolean
}
/** One condition that can look at a capability. */
export interface Test {
  condition: Condition
  column: Column
  fits: (node: Node) => boolean
  /** True when the condition needs a value, and the capability has none. */
  unknown: (node: Node) => boolean
  rank?: Rank
  /** Help for a value that is not in the data, such as `Did you mean Anna Berg?` */
  help?: string
  /** True when the words of this column can never fit, such as `importance>=4` for Low, Medium and High. */
  never?: boolean
}

const signs = /<=|>=|!=|<>|==|=>|=<|=|<|>|~|≤|≥|≠/
/** Other ways to write a sign. `=>` is not `=` with the value `>3`. */
const usual: Readonly<Record<string, Sign>> = {
  '<>': '!=',
  '==': '=',
  '=>': '>=',
  '=<': '<=',
  '≤': '<=',
  '≥': '>=',
  '≠': '!=',
}
const joints = /\s+(and|&&|or|\|\|)\s+/gi

// From text to parts -------------------------------------------------------------------------------

interface Head {
  /** The name of the column. */
  word: string
  sign: Sign
  /** How many letters come before the value. */
  size: number
}
/** The column and the sign at the start of a text. The name of a column can have a sign in it too. */
function headOf(atlas: Atlas, text: string): Head | undefined {
  const starts = (name: string) =>
    text.toLowerCase().startsWith(name.toLowerCase()) &&
    signs.exec(text.slice(name.length).trimStart())?.index === 0
  const [own] = [...atlas.measures.values(), ...atlas.sets.values()]
    .flatMap((c) => [c.id, c.label])
    .filter((name) => signs.test(name) && starts(name))
    .sort((a, b) => b.length - a.length)
  const at =
    own === undefined
      ? text.search(signs)
      : text.indexOf(signs.exec(text.slice(own.length))![0], own.length)
  const word = text.slice(0, Math.max(0, at)).trim()
  if (!word) return undefined
  const [sign] = signs.exec(text.slice(at))!
  return { word, sign: usual[sign] ?? (sign as Sign), size: at + sign.length }
}

/** The places that are between quotation marks. Only a value can start with one. */
function quoted(text: string): (at: number) => boolean {
  const own = [...text.matchAll(/(?<=(?:[<>=~,]|\bor)\s*)(["'])(.*?)\1(?=\s*(?:$|,|or\b|and\b|&&|\|\|))/gi)]
  return (at) => own.some((m) => at >= m.index && at < m.index + m[0].length)
}

interface Piece {
  word: string
  sign: Sign
  value: string
}
/** `gap>=1 and importance>=4` is two conditions. A name can have the word too, such as `units=Risk and control`. */
function pieces(atlas: Atlas, text: string): Piece[] {
  const own = quoted(text)
  const list: Piece[] = []
  let from = 0
  let either = false
  for (;;) {
    const head = headOf(atlas, text.slice(from))
    if (!head) {
      const rest = text.slice(from).trim()
      throw new ModelError(
        'wrong-value',
        `A filter needs a column, a sign and a value, such as "maturity<3". The signs are = != < <= > >= ~.` +
          (rest && ` It is ${rest}`),
      )
    }
    const start = from + head.size
    const cuts = [...text.matchAll(joints)]
      .filter((m) => m.index >= start && !own(m.index))
      .map((m) => ({ m, next: headOf(atlas, text.slice(m.index + m[0].length)) }))
    // A sign after a name that is no column is a fault in that name. It is not a part of the value before it.
    const cut =
      cuts.find(({ next }) => next && maybeColumn(atlas, next.word)) ??
      cuts.find(({ next }) => next && !/\s(?:and|&&|or|\|\|)\s/i.test(next.word))
    const piece = { ...head, value: text.slice(start, cut?.m.index).trim() }
    const last = list.at(-1)
    if (either && last) {
      const same = columnOf(atlas, last.word).key === columnOf(atlas, piece.word).key
      if (!same || piece.sign !== last.sign || !['=', '~'].includes(piece.sign))
        throw new ModelError(
          'wrong-value',
          `The word "or" works for the values of one column, such as "domain=Payments or Risk". "${text.trim()}" needs two filters`,
        )
      last.value += ' or ' + piece.value
    } else list.push(piece)
    if (!cut) return list
    either = /^(or|\|\|)$/i.test(cut.m[1])
    from = cut.m.index + cut.m[0].length
  }
}

const unquoted = (s: string) => s.replace(/^(["'])(.*)\1$/, '$2')
/** The values of `Anna Berg or Chen Wei` and of `Payments, Risk`. A name can have a comma or the word `or` too. */
function valuesIn(text: string, isName: (s: string) => boolean): string[] {
  if (isName(unquoted(text))) return [unquoted(text)]
  const own = quoted('=' + text)
  const cuts = [...text.matchAll(/\s*,\s*(?:or\s+)?|\s+(?:or|\|\|)\s+/gi)].filter((m) => !own(m.index + 1))
  const starts = [0, ...cuts.map((m) => m.index + m[0].length)]
  const ends = [...cuts.map((m) => m.index), text.length]
  const out: string[] = []
  for (let i = 0; i < starts.length; i++) {
    let j = ends.length - 1
    while (j > i && !isName(text.slice(starts[i], ends[j]))) j--
    out.push(unquoted(text.slice(starts[i], ends[j]).trim()))
    i = j
  }
  return out.filter(Boolean)
}
/** A value that reads back as one value. */
export const safe = (s: string) =>
  /,|(^|\s)(and|or|&&|\|\|)(\s|$)|^["']|^\s|\s$/i.test(s) ? (s.includes('"') ? `'${s}'` : `"${s}"`) : s

/** A number as a person writes it: `2.5`, `2,5`, `1,000`, `80%`, or with the unit of the column. */
export function numberIn(text: string, unit = ''): number | undefined {
  let s = text.trim()
  if (unit && s.toLowerCase().endsWith(unit.toLowerCase())) s = s.slice(0, -unit.length).trim()
  s = s.replace(/\s*%$/, '')
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replaceAll(',', '')
  else if (/^[+-]?\d+,\d+$/.test(s)) s = s.replace(',', '.')
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : undefined
}

// In the words of a person -------------------------------------------------------------------------

const amount = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 4 })
/** `3 million euro`, `80%`, and `3 (as-is, 1-5)` for a note that is not a unit. */
export const withUnit = (v: number, unit: string) =>
  amount(v) + (unit === '%' ? '%' : /[\d,]/.test(unit) ? ` (${unit})` : unit && ' ' + unit)
const months =
  'January February March April May June July August September October November December'.split(' ')
/** `2025-06` as `June 2025`. */
export function dateText(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return [d, months[m - 1], y].filter(Boolean).join(' ')
}
const some = (names: readonly string[]) =>
  names.length > 5 ? `${names.slice(0, 4).join(', ')} or ${names.length - 4} more` : listed(names, 'or')

/** Words around a value for each sign: before it, and after it. */
const around: Readonly<Record<string, readonly [string, string, string, string]>> = {
  '<': ['below ', '', 'before ', ''],
  '<=': ['', ' or less', '', ' or earlier'],
  '>': ['above ', '', 'after ', ''],
  '>=': ['', ' or more', '', ' or later'],
}

// From parts to conditions -------------------------------------------------------------------------

const isDay = (s: string) => /^\d{4}(-\d\d){0,2}$/.test(s)
const near9 = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))

export { wordsFor } from './filter-columns.js'
const stepOf = (column: Column, v: number) => wordsFor(column).find((c) => near9(c.at, v))?.word
/** The value of a capability as the file writes it. */
export const asWritten = (column: Column, v: unknown): unknown =>
  typeof v === 'number' ? (stepOf(column, v) ?? v) : v

/** `importance>=High` is `importance>=3`, when the file has `High` for 3. */
function inNumbers(column: Column, value: string): string {
  const steps = wordsFor(column)
  if (!steps.length) return value
  const one = (s: string) => {
    const found = steps.find((c) => key(c.word) === key(unquoted(s.trim())))
    return found ? String(found.at) : s
  }
  return one(value) === value
    ? value
        .split(/\s+or\s+/i)
        .map(one)
        .join(' or ')
    : one(value)
}

/** `2 or more applications` is better than `number of applications 2 or more`. */
function countText({ counts }: Column, sign: Sign, v: string | number): string | undefined {
  if (!counts || typeof v !== 'number') return undefined
  const things = v === 1 && !/[<=]=$/.test(sign) ? counts[0] : counts[1]
  return {
    '=': `${v} ${things}`,
    '!=': `not ${v} ${things}`,
    '>': `more than ${v} ${things}`,
    '>=': `${v} or more ${things}`,
    '<': `fewer than ${v} ${things}`,
    '<=': `${v} or fewer ${things}`,
    '~': undefined,
  }[sign]
}

function testOf(atlas: Atlas, { word, sign, value: written }: Piece): Test {
  const column = columnOf(atlas, word)
  const value = sign === '~' ? written : inNumbers(column, written)
  const { one, unit, kind } = column
  const names = kind === 'number' || kind === 'date' ? undefined : namesOf(atlas, column)
  const wish = unquoted(value).trim() === '(none)' ? '' : value
  const make = (
    value: string | number,
    says: string,
    fits: Test['fits'],
    more: Partial<Test> = {},
  ): Test => ({
    condition: { column: column.key, sign, value, says: countText(column, sign, value) ?? says },
    column,
    fits,
    unknown: (n) =>
      column.of(n) === undefined && !column.also?.(n).length && !(kind === 'set' && !owners(column)),
    ...more,
  })
  const place = kind === 'place'

  if (sign === '=' || sign === '!=' || sign === '~') {
    const not = sign === '!='
    if (!unquoted(wish).trim()) {
      const none = (n: Node) => column.of(n) === undefined
      const says = not ? `with ${/^[aeiou]/i.test(one) ? 'an' : 'a'} ${one}` : `no ${one}`
      return make('', says, (n) => none(n) !== not, { unknown: () => false })
    }
    const rank = sign === '=' && !names?.has(key(unquoted(wish))) ? rankIn(unquoted(wish)) : undefined
    if (rank) return ranked(atlas, column, rank, make)

    const contains = (s: string) => [...(names?.values() ?? [])].some((n) => key(n).includes(key(s)))
    const isName = (s: string) =>
      names
        ? sign === '~'
          ? contains(s)
          : names.has(key(unquoted(s)))
        : /^[+-]?\d{1,3}(,\d{3})+$/.test(s) ||
          (/^[+-]?\d+,\d+$/.test(s) && atlas.leaves.some((n) => column.of(n) === numberIn(s)))
    const wishes = [
      ...new Set(valuesIn(wish, isName).map((s) => (sign === '~' ? s : (names?.get(key(s)) ?? s)))),
    ]
    const keys = wishes.map((s) => key(s))
    const numbers = wishes.map((s) => (kind === 'number' ? numberIn(s, unit) : undefined))
    // A name can be gone next month, but `maturity=High` can never fit a number.
    const odd = names
      ? undefined
      : wishes.find(
          (s, i) =>
            numbers[i] === undefined &&
            !(kind === 'date' && isDay(s)) &&
            !atlas.leaves.some(
              (n) => typeof column.of(n) === 'string' && key(String(column.of(n))) === key(s),
            ),
        )
    // A word such as `Medium` can be gone next month too.
    if (odd !== undefined && sign !== '~' && !wordsFor(column).length)
      throw new ModelError(
        'wrong-value',
        `${column.title} has ${kind === 'date' ? 'dates' : 'numbers'}, and "${odd}" is not one. ` +
          `It has: ${valuesOf(atlas, column)}`,
        column.key,
      )
    const same = (v: unknown) =>
      typeof v === 'number' && numbers.some((x) => x !== undefined)
        ? numbers.some((x) => x !== undefined && near9(x, v))
        : sign === '~'
          ? keys.some((k) => key(String(asWritten(column, v))).includes(k))
          : // `2025-06` is each day of that month.
            keys.includes(key(String(v))) ||
            (kind === 'date' && wishes.some((w) => isDay(w) && String(v).startsWith(w + '-')))
    const has = (n: Node) =>
      [column.of(n)].flat().some((v) => v !== undefined && same(v)) || !!column.also?.(n).some(same)
    const shown = some(
      wishes.map((s, i) =>
        numbers[i] !== undefined
          ? (stepOf(column, numbers[i]) ?? withUnit(numbers[i], unit))
          : kind === 'date' && isDay(s)
            ? (s.length < 10 && !i ? 'in ' : '') + dateText(s)
            : s,
      ),
    )
    const known = names ? [...names.values()] : wordsFor(column).map((c) => c.word)
    const lost =
      sign === '~'
        ? []
        : wishes.filter((_, i) => (names ? !names.has(keys[i]) : known.length && numbers[i] === undefined))
    return make(
      wishes.length === 1 && numbers[0] !== undefined ? numbers[0] : wishes.map(safe).join(' or '),
      place
        ? sign === '~'
          ? `${one} contains ${shown}`
          : `${not ? 'not ' : ''}in ${shown}`
        : `${one} ${not ? 'not ' : sign === '~' ? 'contains ' : ''}${shown}`,
      (n) => has(n) !== not,
      lost.length ? { help: absent(atlas, column, lost[0], known) } : {},
    )
  }

  const size = sizeIn(atlas, column)
  const order = orderIn(atlas, column)
  const text = unquoted(wish).trim()
  const [before, after, dayBefore, dayAfter] = around[sign]
  const compare = (a: number, b: number) =>
    near9(a, b) ? sign === '<=' || sign === '>=' : sign === '<' || sign === '<=' ? a < b : a > b
  const has = (type: string) => atlas.leaves.some((n) => typeof column.of(n) === type)
  const no = (what: string) =>
    new ModelError(
      'wrong-column',
      `${column.title} has no ${what}, so ${sign} does not work. It has: ${valuesOf(atlas, column)}. ` +
        (order
          ? `Use a word, such as ${column.key}>=${order.words.find((w) => order.rank(w)! >= order.high) ?? order.words.at(-1)}`
          : 'Use = or ~'),
      column.key,
    )

  if (/^(the )?(average|mean)$/i.test(text) && kind === 'number') {
    const all = atlas.leaves.map(size).filter((v) => v !== undefined)
    if (!all.length) throw no('numbers')
    const mean = all.reduce((a, b) => a + b, 0) / all.length
    const short = Number(mean.toPrecision(3))
    return make('average', `${one} ${before}the average of ${withUnit(short, unit)}${after}`, (n) => {
      const v = size(n)
      return v !== undefined && compare(v, mean)
    })
  }
  // A word on an order, such as High. A number in the same column is not on it.
  const step = order?.rank(text)
  if (order && step !== undefined) {
    const own = order.words.find((w) => order.rank(w) === step) ?? text
    const top = sign === '>=' && order.rank(order.words.at(-1)!) === step
    const low = sign === '<=' && order.rank(order.words[0]) === step
    const says = top || low ? own : before + own + (after && (sign === '>=' ? ' or higher' : ' or lower'))
    return make(
      safe(own),
      `${one} ${says}`,
      (n) => {
        const v = size(n)
        return v !== undefined && compare(v, step)
      },
      // `TBD` is not on the order, so it is no value here.
      { unknown: (n) => size(n) === undefined },
    )
  }
  const wished = numberIn(text, unit)
  const date = kind === 'date' ? isDay(text) : kind !== 'number' && text.includes('-') && isDay(text)
  if (!date && (wished === undefined || kind === 'date')) {
    if (order)
      throw new ModelError(
        'wrong-value',
        `${column.title} has no value ${text}. Its order is ${order.words.join(', ')}.` +
          near(text, order.words, 1)
            .map((w) => ` Did you mean ${w}?`)
            .join(''),
        column.key,
      )
    throw new ModelError(
      'wrong-value',
      `The sign ${sign} needs a number or a date${text ? `, and not "${text}"` : ' after it'}`,
    )
  }
  // A column with words such as High and Low would give no capability, and that is not the answer.
  if (!has(date ? 'string' : 'number') || (date && kind === 'set')) throw no(date ? 'dates' : 'numbers')
  // All words of the file that fit: `High or Very high` says more than `3 or more`.
  const steps = wordsFor(column)
  const fitting = steps.filter((c) => compare(c.at, wished!))
  const never = steps.length > 0 && !fitting.length
  const known = listed(steps.map((c) => `${c.word} is ${c.at}`))
  if (!date)
    return make(
      wished!,
      fitting.length
        ? `${one} ${some(fitting.map((c) => c.word))}`
        : `${one} ${before}${withUnit(wished!, unit)}${after}`,
      (n) => {
        const v = column.of(n)
        return typeof v === 'number' && compare(v, wished!)
      },
      {
        unknown: (n) => typeof column.of(n) !== 'number',
        ...(never && {
          never,
          help: `${column.title} has words, and CapViz reads them as numbers: ${known}. No word is ${sign} ${text}.`,
        }),
      },
    )
  const day = (v: unknown) =>
    typeof v === 'string' && isDay(v.slice(0, 10)) ? v.slice(0, text.length) : undefined
  return make(
    text,
    `${one} ${dayBefore}${dateText(text)}${dayAfter}`,
    (n) => {
      // The first of June is not after 2026-06, so only the same number of letters counts.
      const v = day(column.of(n))
      if (v === undefined) return false
      return v === text
        ? sign === '<=' || sign === '>='
        : sign === '<' || sign === '<='
          ? v < text
          : v > text
    },
    { unknown: (n) => day(column.of(n)) === undefined },
  )
}

/** A capability without an owner has one that nobody wrote down. One without a system has none. */
const owners = (column: Column) => column.set?.role === 'units'

function absent(atlas: Atlas, column: Column, value: string, names: readonly string[]): string {
  const { kind, one } = column
  if (column.key === 'domain') {
    const group = namesOf(atlas, columnOf(atlas, 'in')).get(key(value))
    if (group !== undefined) return `There is no ${one} ${value}. It is a group, so use in=${safe(group)}.`
  }
  return `${kind === 'place' ? `There is no ${one} ${value}` : `No capability has the ${one} ${value}`}.${meant(value, names)}`
}

function rankIn(text: string): Rank | undefined {
  const [, word, count, percent] =
    /^(highest|top|largest|lowest|bottom|smallest)(?:\s+(\d+)\s*(%|percent)?)?$/i.exec(text) ?? []
  if (!word || Number(count) === 0) return undefined
  const way = /^(highest|top|largest)$/i.test(word) ? 'highest' : 'lowest'
  return { way, ...(count && { count: Number(count) }), ...(percent && { percent: true }) }
}
/** The name of a column after a word such as `latest`, so not `the latest last assessment`. */
export const ranking = ({ kind, one }: Column) => (kind === 'date' ? one.replace(/^last /, '') : one)
function ranked(
  atlas: Atlas,
  column: Column,
  rank: Rank,
  make: (value: string, says: string, fits: Test['fits'], more: Partial<Test>) => Test,
): Test {
  const size = sizeIn(atlas, column)
  if (!atlas.leaves.some((n) => size(n) !== undefined))
    throw new ModelError(
      'wrong-column',
      `${column.title} has no numbers and no order, so "${rank.way}" does not work. It has: ${valuesOf(atlas, column)}`,
      column.key,
    )
  const { way, count, percent } = rank
  const date = column.kind === 'date'
  const word = date
    ? way === 'highest'
      ? 'latest'
      : 'earliest'
    : column.key === 'gap'
      ? way === 'highest'
        ? 'largest'
        : 'smallest'
      : way
  return make(
    way + (count === undefined ? '' : ` ${count}${percent ? '%' : ''}`),
    count === undefined
      ? `the ${word} ${ranking(column)}`
      : `the ${percent ? `${count}%` : amount(count)} with the ${word} ${ranking(column)}`,
    (n) => size(n) !== undefined,
    { rank, unknown: (n) => size(n) === undefined },
  )
}

// Filters ------------------------------------------------------------------------------------------

/** The conditions of a text. A rank looks at what the other conditions find, so it comes last. */
export function testsOf(atlas: Atlas, text: string): Test[] {
  const all = pieces(atlas, text).map((p) => testOf(atlas, p))
  return [...all.filter((t) => !t.rank), ...all.filter((t) => t.rank)]
}
export const testsIn = (atlas: Atlas, conditions: readonly Condition[]): Test[] =>
  conditions.map((c) => testOf(atlas, { word: c.column, sign: c.sign, value: String(c.value) }))

export function filterFrom(tests: readonly Test[]): Filter {
  const conditions = tests.map((t) => t.condition)
  const plain = tests.filter((t) => !t.rank).map((t) => t.condition.says)
  const ranks = tests.filter((t) => t.rank).map((t) => t.condition.says)
  return {
    text: conditions.map((c) => c.column + c.sign + c.value).join(' and '),
    says: [...plain, ...ranks.map((r, i) => (plain.length && !i ? 'and of these ' + r : r))].join(', '),
    conditions,
  }
}

/** What a rank left out, because other capabilities have the same value as the last one. */
export interface Tie {
  test: Test
  /** The value that is on both sides of the cut. */
  value: unknown
  out: number
}
/** The capabilities that fit all conditions, in the order of the model. `order` decides between two equal values. */
export function choose(
  atlas: Atlas,
  tests: readonly Test[],
  order: (a: Node, b: Node) => number = () => 0,
): { nodes: Node[]; ties: Tie[] } {
  const base = atlas.leaves.filter((n) => tests.every((t) => t.fits(n)))
  const ties: Tie[] = []
  let nodes = base
  for (const test of tests) {
    if (!test.rank) continue
    const { way, count, percent } = test.rank
    const size = sizeIn(atlas, test.column)
    const down = way === 'highest' ? -1 : 1
    const sorted = [...base].sort((a, b) => down * (size(a)! - size(b)!) || order(a, b))
    const last =
      count === undefined
        ? sorted.filter((n) => size(n) === size(sorted[0])).length
        : percent
          ? Math.ceil((base.length * Math.min(100, count)) / 100)
          : count
    const kept = new Set(sorted.slice(0, last))
    const edge = sorted[last - 1]
    const out = edge ? sorted.slice(last).filter((n) => size(n) === size(edge)).length : 0
    if (out) ties.push({ test, value: test.column.of(edge), out })
    nodes = nodes.filter((n) => kept.has(n))
  }
  return { nodes, ties }
}
