import type { Atlas } from '../model/atlas.js'
import type { Item, ItemSet } from '../model/types.js'
import type { Match } from './ask-names.js'
import { amountOfWord, count, extras, isClear, nameOf, plain, Sentence, verbs } from './ask-sentence.js'
import { join, lookOf } from './ask-table.js'
import {
  capabilitiesOf,
  counted,
  firstSaid,
  groupsOf,
  isBad,
  isPlace,
  itemsOf,
  wordsOf,
} from './ask-things.js'
import type { Thing, Things } from './ask-things.js'
import { split } from './ask-words.js'
import { inside } from './filter-columns.js'
import { orderOf } from './filter-order.js'
import { withUnit } from './filter-read.js'
import { listed } from './say.js'
import type { Fact } from './types.js'

// `Which risk has the highest severity?` A list gives the severity in words such as High, Medium and Low, or as a number.
// Many risks can then have the highest one, and the sentence names the word that they share.

/** Words of a question for a column that has another name. */
const asks: readonly (readonly [RegExp, RegExp])[] = [
  [/\b(?:severe|serious|grave|dangerous)\b/, /severity|impact|consequence/i],
  [/\bcritical\b/, /critical|severity/i],
  [/\b(?:likely|probable)\b/, /likel|probab/i],
  [/\burgent\b/, /urgen|priorit/i],
]
/** The columns that can tell which bad thing is the worst one, the best of them first. */
const weights = [
  /\b(?:risk|total|overall) (?:score|rating|level)\b|\bexposure\b/i,
  /severity|criticality/i,
  /\b(?:score|rating|level)\b/i,
  /impact|consequence/i,
  /priority|urgency/i,
]
/** On these orders, the lowest step is the bad one. */
const worstIsLow = /^(?:\d+\W+)?(?:red|poor|weak|bad|very (?:poor|weak|bad))$/i

const high = 'most|highest|largest|biggest|greatest|maximum|max|top|main|gravest|worst'
const low = 'least|lowest|smallest|minimum|min|best'
const wish = new RegExp(`\\b(?:(${high})|(${low}))\\b`)
/** `Our worst risk` needs no word for the column, and `the most` does. */
const alone = 'largest|biggest|greatest|top|main|gravest|worst|smallest'

interface Column {
  key: string
  label: string
  rank: (item: Item) => number | undefined
  says: (item: Item) => string
  words: boolean
  /** The lowest step is the bad one. */
  down: boolean
  /** The words have no order. */
  loose?: boolean
  /** A priority in numbers, where 1 is the highest. */
  place?: boolean
}
const valued = ' with a value'
const hidden = /^(?:id|name|short|color|description|start|end|url|link|capabilities)$/i

/** The columns of a list with an order: words that CapViz can put in an order, and numbers. */
function columnsOf(set: ItemSet): Column[] {
  const keys = [...new Set(set.items.flatMap((i) => Object.keys(i.data)))].filter((k) => !hidden.test(k))
  return keys.flatMap((key): Column[] => {
    const values = set.items.map((i) => i.data[key]).filter((v) => v !== undefined && v !== '')
    const [, name = key, unit = ''] = /^(.*\S) *\(([^()]+)\)$/.exec(key) ?? []
    const label = inside(name)
    const place = isPlace(name)
    if (values.length && values.every((v) => typeof v === 'number'))
      return [
        {
          key,
          label,
          rank: (i) => {
            const v = i.data[key]
            return typeof v === 'number' ? (place ? -v : v) : undefined
          },
          place,
          says: (i) => withUnit(i.data[key] as number, /^[\d–-]+$/.test(unit) ? '' : unit),
          words: false,
          down: false,
        },
      ]
    const words = [...new Set(values.flatMap((v) => (typeof v === 'string' && v.trim() ? [v.trim()] : [])))]
    const order = words.length > 1 ? orderOf(words) : undefined
    if (!order) return []
    const said = (i: Item) => String(i.data[key] ?? '').trim()
    // A file can have the numbers of a priority as text.
    const turned = place && !!order.numbers
    return [
      {
        key,
        label,
        rank: (i) => {
          const at = order.rank(said(i))
          return at !== undefined && turned ? -at : at
        },
        place: turned,
        says: said,
        words: true,
        down: worstIsLow.test(order.words[0]),
      },
    ]
  })
}

/** Columns with words that have no order, such as a category. The word of most items comes first. */
const plainOf = (set: ItemSet, atlas: Atlas, but: readonly Column[]): Column[] =>
  groupsOf(set, atlas).flatMap(({ label, things }) => {
    if (but.some((c) => c.key === label)) return []
    const size = new Map(things.list.map((t) => [t.name, t.items!.length]))
    const says = (i: Item) => String(i.data[label] ?? '').trim()
    const places = [...size.keys()].sort((a, b) => size.get(a)! - size.get(b)! || b.localeCompare(a))
    return [
      {
        key: label,
        label: inside(label),
        rank: (i) => (size.has(says(i)) ? places.indexOf(says(i)) : undefined),
        says,
        words: true,
        down: false,
        loose: true,
      },
    ]
  })

/** The column that the question names, the sentence without its words, and a word that only the question has. */
function columnIn(
  s: Sentence,
  set: ItemSet,
  bare: boolean,
  steps: boolean,
  atlas: Atlas,
): [column?: Column, taken?: string] {
  const ordered = columnsOf(set)
  const all = steps ? [...ordered.filter((c) => c.words), ...plainOf(set, atlas, ordered)] : ordered
  for (const c of all) {
    // The heading `Status` has the key `state` in a model.
    const label = c.key === 'state' ? 'stat(?:e|us)' : split(c.label).join(' ')
    const found =
      label.length > 2 && s.take(new RegExp(`(?<![\\p{L}\\p{N}])${label}s?(?![\\p{L}\\p{N}])`, 'u'))
    if (found) return [c.key === 'state' ? { ...c, label: found[0].replace(/(?<=state)s$/, '') } : c]
  }
  for (const [words, label] of asks) {
    const c = s.has(words) && all.find((x) => label.test(x.label))
    if (c) return [c, s.take(words)![0]]
  }
  return bare && isBad(set) ? [weights.flatMap((w) => all.find((c) => w.test(c.label)) ?? [])[0]] : []
}

/** `4 of the 9 risks have the highest severity, High: Power cut, Ransomware attack and 2 others`. */
export function gradeFact(
  question: string,
  names: readonly Match[],
  raw: readonly (readonly string[])[],
  atlas: Atlas,
  full: readonly string[],
): (Fact & { taken?: string; lacks?: string }) | undefined {
  if (names.length > 1 || !names.every(isClear) || names[0]?.not) return undefined
  const [name] = names
  if (name && (name.is.kind === 'item' || name.twins)) return undefined
  const node = name && name.is.kind !== 'item' ? atlas.find(name.is.node.id) : undefined
  const text = plain(question, names, raw, [...full])
  if (name && !/\b(?:in|inside|within|of|for|on|at) (?:the )?§0/.test(text)) return undefined
  for (const set of atlas.sets.values()) {
    if (set.role === 'units' || !set.items.length) continue
    const s = new Sentence(text)
    const own = `(?:${wordsOf(set)})`
    if (!s.has(new RegExp(`\\b${own}\\b`, 'u')) || s.has(/\bcapabilit(?:y|ies)\b/)) continue
    const bare = s.has(
      new RegExp(
        `\\b(?:${alone}) (?:${count} )?${own}\\b|\\b${own} (?:is|are) (?:the |our )*(?:${alone})$`,
        'u',
      ),
    )
    // `Our top 3 risks`. Three have the highest severity, or more of them.
    const wanted = s.take(
      new RegExp(`(?<=\\b(?:${alone}) )${count}\\b|\\b${count}(?= (?:${high}|${low})\\b)`),
    )?.[0]
    const way = s.take(wish)
    // `Show the risks by severity` wants all steps.
    const steps =
      !way &&
      s.take(
        /\b(?:by|per|for each|of each) (?=\p{L})|^(?:which|what) (?:(?:is|are) )?(?=[\p{L} -]+ (?:do|does|have|has|are|is|of) )/u,
      )
    if (!way && !steps) continue
    const [verb] = s.take(/^(?:show|list|sort|order|rank|count|split|group)(?: me)?\b/) ?? []
    const [column, taken] = columnIn(s, set, bare, !!steps, atlas)
    if (!column || (steps && !column.words)) continue
    // `The worst status` is red, and nobody asks for the highest one.
    const [, up] = way ?? []
    const bad = /^(?:worst|best)$/.test(way?.[0] ?? '')
    if (way && column.down && !bad) continue
    if (way?.[0] === 'best' && !column.down) continue
    s.drop(new RegExp(`\\b${own}\\b`, 'gu'))
    s.drop(/\b(?:in|inside|within|of|for|on|at) (?:the )?§0/)
    s.drop(extras)
    s.drop(verbs)
    s.drop(/\bhow many\b|\b(?:give|tell|me|us|rated|graded)\b/g)
    if (s.left.length) continue
    const things = itemsOf(set, atlas)
    const pool = node && new Set(node.leaves.map((l) => l.id))
    const list = pool ? things.list.filter((t) => t.leaves.some((l) => pool.has(l.id))) : things.list
    const order = way && (up !== undefined) === column.down ? -1 : 1
    const rows = list
      .filter((t) => column.rank(t.item!) !== undefined)
      .sort(
        (a, b) => order * (column.rank(b.item!)! - column.rank(a.item!)!) || a.name.localeCompare(b.name),
      )
    if (!rows.length) continue
    const without = list.length - rows.length
    const where = (without ? valued : '') + (name ? ` in ${nameOf(name)}` : '')
    const last = rows[Math.min(amountOfWord(wanted) ?? 1, rows.length) - 1]
    const step = (t: Thing) => order * column.rank(t.item!)!
    const top = rows.filter((t) => step(t) >= step(last))
    const more = wanted !== undefined && top.length > Number(amountOfWord(wanted))
    // `The top 10` of nine risks are all of them.
    const all = !!steps || (column.words && top.length === rows.length && step(rows[0]) !== step(last))
    return {
      text: all ? allSteps(rows, things, column, where) : first(rows, top, things, column, where, way![0]),
      nodes: [...new Set((all ? rows : top).flatMap((t) => t.item!.nodes.map((n) => n.id)))],
      proof: {
        how:
          `This comes from the column ${column.key} of the list ${set.label}.` +
          (column.words && !column.loose ? ` The order is ${listed(orderSaid(set, column))}.` : '') +
          (without ? ` ${counted(without, things)} ${without === 1 ? 'has' : 'have'} no value.` : '') +
          ` The rows have all ${counted(rows.length, things)}.`,
        columns: [column.key[0].toUpperCase() + column.key.slice(1), 'Capabilities'],
        rows: rows.map((t) => ({
          name: t.name,
          values: [
            column.words ? column.says(t.item!) : (t.item!.data[column.key] as number),
            t.leaves.length,
          ],
        })),
      },
      look: lookOf(
        question,
        { atlas, things, amount: capabilitiesOf(), ...(node && { place: { name: nameOf(name), node } }) },
        all ? [] : top,
      ),
      ...(!more &&
        column.place && {
          lacks: firstSaid(column.label),
        }),
      ...(more && {
        lacks: `${top.filter((t) => step(t) === step(last)).length} ${things.more} have the same ${column.label}, so your data does not give a top ${amountOfWord(wanted)}.`,
      }),
      taken: [verb, taken, wanted, all && way?.[0]].filter(Boolean).join('§0'),
    }
  }
  return undefined
}

/** The words of a column, the highest one first. */
function orderSaid(set: ItemSet, column: Column) {
  const by = new Map(
    set.items
      .filter((i) => column.rank(i) !== undefined)
      .map((i): [string, number] => [column.says(i), column.rank(i)!]),
  )
  return [...by].sort((a, b) => b[1] - a[1]).map(([w]) => w)
}

function first(
  rows: readonly Thing[],
  top: readonly Thing[],
  things: Things,
  column: Column,
  where: string,
  way: string,
) {
  const value = column.says(top[0].item!)
  const all = counted(rows.length, things)
  const step =
    /^(?:worst|best)$/.test(way) && column.down ? way : new RegExp(low).test(way) ? 'lowest' : 'highest'
  const has = (t: Thing) => column.says(t.item!)
  if (rows.length === 1) {
    const place = where.replace(valued, '')
    const only = `it is the only ${things.one}${place && ' there'}${where === place ? '' : valued}`
    return `${top[0].name} has the ${step} ${column.label}${place}, ${value}: ${only}`
  }
  if (top.every((t) => has(t) === has(rows[0])) && top.length === rows.length)
    return `${top.length === 2 ? `Both ${things.more}` : `All ${all}`}${where} have the same ${column.label}: ${value}`
  if (has(top.at(-1)!) !== value) {
    const few = top.length < 6
    if (!column.words)
      return few
        ? `${join(top.map((t) => t.name))} have the ${step} ${column.label} of the ${all}${where}: ${listed(top.map(has))}`
        : `The ${top.length} ${things.more} with the ${step} ${column.label}${where} go from ${top[0].name} with ${value} to ${top.at(-1)!.name} with ${has(top.at(-1)!)}`
    const steps = [...new Set(top.map(has))].map((w) => `${top.filter((t) => has(t) === w).length} ${w}`)
    return `${top.length} of the ${all}${where} have the ${step} ${column.label}, ${listed(steps)}${few ? `: ${join(top.map((t) => t.name))}` : ''}`
  }
  if (top.length === 1)
    return `${top[0].name} has the ${step} ${column.label} of the ${all}${where}: ${value}`
  const names = top.length < 6 ? `: ${join(top.map((t) => t.name))}` : ''
  return `${top.length} of the ${all}${where} have the ${step} ${column.label}, ${value}${names}`
}

function allSteps(rows: readonly Thing[], things: Things, column: Column, where: string) {
  const by = new Map<string, number>()
  for (const t of rows) by.set(column.says(t.item!), (by.get(column.says(t.item!)) ?? 0) + 1)
  const [[word, n], ...rest] = by
  if (by.size > 6)
    return `The ${counted(rows.length, things)}${where} have ${by.size} different words in ${column.label}, and ${n} ${n === 1 ? 'has' : 'have'} ${word}`
  const start = `${n} of the ${counted(rows.length, things)}${where} ${n === 1 ? 'has' : 'have'} ${column.label} ${word}`
  return rest.length ? `${start}, ${listed(rest.map(([w, k]) => `${k} ${w}`))}` : start
}
