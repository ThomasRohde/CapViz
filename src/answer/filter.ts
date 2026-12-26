import type { Atlas } from '../model/atlas.js'
import type { Node } from '../model/types.js'
import { maybeColumn } from './filter-columns.js'
import type { Column } from './filter-columns.js'
import { marksOf } from './filter-marks.js'
import { sizeIn } from './filter-order.js'
import {
  asWritten,
  choose,
  dateText,
  filterFrom,
  testsIn,
  testsOf,
  withUnit,
  ranking,
} from './filter-read.js'
import type { Test, Tie } from './filter-read.js'
import { listed, many, number } from './say.js'
import type { Mark } from '../scene/node.js'
import type { Scene } from '../scene/frame.js'
import type { Filter, Found, Look } from './types.js'

export { hidden, marksOf, ringed } from './filter-marks.js'
export { wordsToFilter } from './filter-words.js'

/** A filter always looks at the last level of the model or of the opened part. */
export const lastLevel = (atlas: Atlas) =>
  atlas.options.level === undefined ? atlas : atlas.with({ level: undefined })

/**
 * Read a filter such as `maturity<3 and importance>=4 and owners=Anna Berg`. It throws a `ModelError` with help when a
 * column does not exist, or when a sign does not work for it. A name that nobody has is no error, because next month's
 * data can lose an owner: then `find` gives no rows, and `help` names the nearest one.
 */
export const filterOf = (text: string, atlas: Atlas): Filter => filterFrom(testsOf(lastLevel(atlas), text))

interface Key {
  column: Column
  /** 1 for the lowest value first, and -1 for the highest one first. */
  way: 1 | -1
  says: string
}
/** What comes first in the list: what a filter asks for, and then the most urgent capability. */
function urgency(atlas: Atlas, tests: readonly Test[]): Key[] {
  const own = tests.flatMap(({ rank, column, condition }): Key[] =>
    rank
      ? [
          {
            column,
            way: rank.way === 'highest' ? -1 : 1,
            says: `the ${column.kind === 'date' ? (rank.way === 'highest' ? 'latest' : 'earliest') : rank.way} ${ranking(column)}`,
          },
        ]
      : // A list of strong capabilities starts with the strongest one, and not with the largest gap.
        column.measure?.role === 'maturity' && /^>/.test(condition.sign)
        ? [{ column, way: -1, says: `the highest ${column.one}` }]
        : [],
  )
  const role = (word: string, way: Key['way'], says: (one: string) => string): Key[] => {
    const column = maybeColumn(atlas, word)
    if (!column || (word !== 'gap' && column.measure?.role !== word)) return []
    const size = sizeIn(atlas, column)
    const values = atlas.leaves.map(size).filter((v) => v !== undefined)
    // An amount that all of them have puts nothing in an order.
    return values.some((v) => v !== values[0]) ? [{ column, way, says: says(column.one) }] : []
  }
  const cost = role('cost', -1, (one) => `the highest ${one}`)
  const quality = [
    ...role('gap', -1, () => 'the largest gap to the target'),
    ...role('maturity', 1, (one) => `the lowest ${one}`),
    ...role('importance', -1, (one) => `the highest ${one}`),
  ]
  const asked = new Set(tests.map((t) => t.column.key))
  // A list of expensive capabilities starts with the most expensive one.
  const money = cost.some((k) => asked.has(k.column.key)) && !quality.some((k) => asked.has(k.column.key))
  const all = [...own, ...(money ? [...cost, ...quality] : [...quality, ...cost])]
  return all.filter((k, i) => all.findIndex((o) => o.column.key === k.column.key) === i)
}
function ordered(atlas: Atlas, keys: readonly Key[]): (a: Node, b: Node) => number {
  const sizes = keys.map(({ column, way }) => ({ size: sizeIn(atlas, column), way }))
  return (a, b) => {
    for (const { size, way } of sizes) {
      const [x, y] = [size(a), size(b)]
      if (x === y) continue
      // A capability without a value comes last.
      if (x === undefined || y === undefined) return x === undefined ? 1 : -1
      return way * (x - y)
    }
    return a.index - b.index
  }
}

/** The usual order for a filter: what it asks for, and then the most urgent capability. */
export const urgent = (atlas: Atlas, tests: readonly Test[]) => ordered(atlas, urgency(atlas, tests))

/** A list of the ten highest is only honest when it tells that the next one has the same value. */
export function tieText({ test, value, out }: Tie): string {
  const { one, unit, kind } = test.column
  const text =
    typeof value === 'number'
      ? withUnit(value, unit)
      : kind === 'date'
        ? dateText(String(value))
        : String(value)
  return out === 1
    ? `One more has the same ${one} as the last one of these, ${text}, and is not in the list.`
    : `${number(out)} more have the same ${one} as the last one of these, ${text}, and are not in the list.`
}

const shown = (v: unknown) =>
  Array.isArray(v)
    ? v.join(v.some((s) => String(s).includes(',')) ? '; ' : ', ')
    : typeof v === 'number' || v === undefined
      ? v
      : String(v)

/** What a person must know about the capabilities that have no value for a condition. */
function gaps(leaves: readonly Node[], tests: readonly Test[], found: ReadonlySet<Node>): string[] {
  const without = leaves.filter((n) => tests.some((t) => t.unknown(n)))
  if (!without.length) return []
  const lost = tests.filter((t) => without.some(t.unknown))
  const names = [...new Set(lost.map((t) => t.column.one))]
  // `Q2 2025` is a value for a person, but CapViz cannot put it before or after another one.
  const strange = lost.some((t) => without.some((n) => t.unknown(n) && t.column.of(n) !== undefined))
  const own = without.filter((n) => found.has(n)).length
  const open = without.filter(
    (n) => !found.has(n) && tests.every((t) => t.unknown(n) || (!t.rank && t.fits(n))),
  ).length
  const part = (count: number, one: string, more: string) =>
    without.length === 1
      ? 'It ' + one
      : count === without.length
        ? 'All of them ' + more
        : `${number(count)} of them ${count === 1 ? one : more}`
  return [
    `${many(without.length, 'capability has', 'capabilities have')} no value for ${listed(names, 'or')}${strange ? ' that CapViz can compare' : ''}.`,
    ...(own ? [part(own, 'is in the list.', 'are in the list.')] : []),
    ...(open
      ? [
          part(
            open,
            'fits the other conditions, so it can belong to the list too.',
            'fit the other conditions, so they can belong to the list too.',
          ),
        ]
      : []),
  ]
}

/** The capabilities that a filter finds, at the last level. */
export function find(filter: Filter, given: Atlas): Found {
  const atlas = lastLevel(given)
  const { leaves } = atlas
  const tests = testsIn(atlas, filter.conditions)
  const keys = urgency(atlas, tests)
  const order = ordered(atlas, keys)
  const { nodes, ties } = choose(atlas, tests, order)
  const found = new Set(nodes)
  const rows = [...nodes].sort(order)

  const columns = new Map(tests.map((t) => [t.column.key, t.column]))
  const more = (word: string, useful: (c: Column) => boolean = () => true) => {
    const column = maybeColumn(atlas, word)
    if (column && useful(column) && !columns.has(column.key)) columns.set(column.key, column)
  }
  // The reason for the order must be in the list, so that a person can see that it is correct.
  const lead = keys.find(({ column }) => {
    const size = sizeIn(atlas, column)
    return nodes.some((n) => size(n) !== size(nodes[0]))
  })
  if (lead) more(lead.column.key)
  if (atlas.domains.length > 1) more('domain')
  const units = [...atlas.sets.values()].find(
    (s) => s.role === 'units' && s.items.some((i) => i.nodes.length),
  )
  if (units) more(units.id)
  else more('owner', (c) => c.kind === 'words')
  // `name` and `id` are the row itself.
  const list = [...columns.values()].filter((c) => c.key !== 'name' && c.key !== 'id')

  const help = nodes.length ? undefined : tests.find((t) => t.help)?.help

  // With new data, the average in the words of the filter is a new one.
  const { says } = filterFrom(tests)
  const of = many(leaves.length, 'capability', 'capabilities')
  const how = [
    says
      ? `${nodes.length ? number(nodes.length) : 'None'} of ${of} ${nodes.length === 1 ? 'fits' : 'fit'} this filter: ${says}.`
      : `All ${of}.`,
    ...(lead ? [`The list starts with ${lead.says}.`] : []),
    ...ties.map(tieText),
    ...gaps(leaves, tests, found),
    ...(help ? [help] : []),
  ].join(' ')
  return {
    filter,
    proof: {
      how,
      columns: list.map((c) => c.title),
      rows: rows.map((n) => ({
        id: n.id,
        name: n.name,
        values: list.map((c) => shown(asWritten(c, c.of(n)))),
      })),
    },
    ids: rows.map((n) => n.id),
    of: leaves.length,
    unknown: leaves.filter((n) => tests.some((t) => t.unknown(n))).length,
    ...(help && { help }),
  }
}

/** The marks on top of the picture of a look: the capabilities of a sentence, or else the ones that a filter finds. */
export function marksFor(
  { where, finding }: Pick<Look, 'where' | 'finding'>,
  atlas: Atlas,
): ((scene: Scene) => Mark[]) | undefined {
  if (finding !== undefined)
    return (scene) => marksOf(scene.findings[finding - 1]?.nodes ?? [], atlas)(scene)
  return where === undefined ? undefined : marksOf(find(filterOf(where, atlas), atlas).ids, atlas)
}
