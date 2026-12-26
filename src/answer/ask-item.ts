import type { Atlas } from '../model/atlas.js'
import type { Item, ItemSet } from '../model/types.js'
import type { Match } from './ask-names.js'
import { plain, Sentence, verbs } from './ask-sentence.js'
import { lookOf } from './ask-table.js'
import { capabilitiesOf, counted, itemsOf, wordsOf } from './ask-things.js'
import { split } from './ask-words.js'
import { inside } from './filter-columns.js'
import { dateText, withUnit } from './filter-read.js'
import { listed } from './say.js'
import type { Fact } from './types.js'

// `Who sponsors the baggage hall?` and `Which vendor makes SAP?` The list has the answer in one of its own columns. A
// picture of the capabilities behind it is true, and it is not what the person asked.

/** The words of a question for a column that has another name in the list. */
const calls: readonly (readonly [RegExp, RegExp])[] = [
  [/\b(?:sponsor\w*|fund(?:s|ed|ing)?|pays? for)\b/g, /sponsor/i],
  [
    /\b(?:makes?|made|sells?|sold|suppl(?:y|ies|ied|iers?)|provid(?:es?|ed|ers?)|vendors?|delivers?|behind|come from|from)\b/g,
    /vendor|supplier|provider|manufacturer|leverandør/i,
  ],
  [
    /\b(?:own(?:s|ed|ers?)?|responsible|accountable|in charge|looks? after|leads?|manage(?:s|d|rs?)?|runs?|answers? for)\b/g,
    /\b(?:owner|responsible|accountable|lead|leader|manager|ejer|ansvarlig)\b/i,
  ],
  [/\b(?:measured?|metrics?|kpis?)\b/g, /\b(?:measure|metric|kpi)\b/i],
]
const ends = /\b(?:ends?|ended|ending|finish(?:es|ed)?|done|over|ready|complete[ds]?|delivered|closed?)\b/g
const starts = /\b(?:starts?|started|starting|begins?|began|kicks? off)\b/g
const support =
  /\b(?:(?:out|end) of support|(?:lose|loses|lost) support|support|expires?|runs? out|stops?)\b/g
const hidden = /^(?:id|name|short|color|description|start|end|url|link|capabilities)$/i

interface Cell {
  /** `sponsor`, as in a sentence. */
  label: string
  /** `The sponsor of New hall is Ida`, and after another one `its sponsor is Ida`. */
  says: (of: string | undefined) => string
  numeric?: boolean
}

/** The item whose complete name is in the question, or the one item that the question names in other words. */
function itemIn(
  question: string,
  names: readonly Match[],
  raw: readonly (readonly string[])[],
  atlas: Atlas,
) {
  const text = ` ${split(question).join(' ')} `
  const found = [...atlas.sets.values()]
    .filter((set) => set.role !== 'units')
    .flatMap((set) => set.items.map((item) => ({ set, item, words: split(item.name) })))
    .filter(({ words }) => words.length && text.includes(` ${words.join(' ')} `))
    .sort((a, b) => b.words.length - a.words.length)
  const top = found.filter((f) => f.words.length === found[0].words.length)
  // One name in two lists: the word for the list tells which one.
  const own =
    top.length > 1 ? top.filter((f) => new RegExp(`\\b(?:${wordsOf(f.set)})\\b`, 'iu').test(text)) : top
  if (own.length) return own.length === 1 ? own[0] : undefined
  const [k, ...more] = names.flatMap((n, i) => (n.is.kind === 'item' && !n.not ? [i] : []))
  if (k === undefined || more.length || names.length > 1) return undefined
  const { is } = names[k]
  return is.kind === 'item' && is.set.role !== 'units'
    ? { set: is.set, item: is.item, words: raw[k].map((w) => w.toLowerCase()) }
    : undefined
}

/** `The sponsor of New baggage hall is Oskar Lind, and it ends on 31 May 2028`. */
export function itemFact(
  question: string,
  names: readonly Match[],
  raw: readonly (readonly string[])[],
  atlas: Atlas,
  full: readonly string[],
): Fact | undefined {
  if (!/^\W*(?:and )?(?:who|whose|which|what|when|(?:tell|show|give) (?:me|us))\b/i.test(question))
    return undefined
  const found = itemIn(question, names, raw, atlas)
  if (!found) return undefined
  const { set, item, words } = found
  const s = new Sentence(plain(question, [], [], [...full]))
  s.text = ` ${s.text} `.replace(` ${words.join(' ')} `, ' ').trim()
  const cells = cellsOf(s, set, item, atlas.today())
  if (!cells.length || cells.every((c) => c.numeric)) return undefined
  s.drop(new RegExp(`\\b(?:${wordsOf(set)})\\b`, 'gu'))
  s.drop(verbs)
  s.drop(/\b(?:whose|when|and|tell|person|name|date|day)\b/g)
  if (s.left.length) return undefined
  const [first, ...rest] = cells
  const things = itemsOf(set, atlas)
  const thing = things.list.find((t) => t.item === item)!
  const columns = Object.entries(item.data).filter(
    ([k, v]) =>
      (!hidden.test(k) || /^(?:start|end)$/.test(k)) && ['string', 'number'].includes(typeof v) && v !== '',
  )
  return {
    text: listed([first.says(item.name), ...rest.map((c) => c.says(undefined))]).replace(
      / and (?=it |its )/,
      ', and ',
    ),
    nodes: item.nodes.map((n) => n.id),
    proof: {
      how: `This comes from the row of ${item.name} in the list ${set.label}.`,
      columns: columns.map(([k]) => titleOf(set, k)),
      rows: [
        {
          name: item.name,
          values: columns.map(([k, v]) =>
            /^(?:start|end)$/.test(k) ? dateText(String(v)) : (v as string | number),
          ),
        },
      ],
    },
    look: lookOf(question, { atlas, things, amount: capabilitiesOf() }, item.nodes.length ? [thing] : []),
  }
}

/**
 * `Which projects does Ida sponsor?`: the items with this value in one column of their list. `The sponsor` or `makes` in
 * the question tells which column.
 */
export function heldFact(question: string, atlas: Atlas, full: readonly string[]): Fact | undefined {
  if (!/^\W*(?:which|what|how many)\b/i.test(question)) return undefined
  const text = ` ${split(question).join(' ')} `
  for (const set of atlas.sets.values()) {
    if (set.role === 'units') continue
    for (const [words, label] of calls) {
      const keys = [...new Set(set.items.flatMap((i) => Object.keys(i.data)))].filter((k) => label.test(k))
      if (keys.length !== 1 || text.search(words) < 0) continue
      const [key] = keys
      const by = new Map<string, Item[]>()
      for (const i of set.items) {
        const v = i.data[key]
        if (typeof v === 'string' && v.trim()) by.set(v.trim(), [...(by.get(v.trim()) ?? []), i])
      }
      const [name] = [...by.keys()]
        .filter((n) => text.includes(` ${split(n).join(' ')} `))
        .sort((a, b) => b.length - a.length)
      if (!name) continue
      const s = new Sentence(plain(question, [], [], [...full]))
      s.text = ` ${s.text} `.replace(` ${split(name).join(' ')} `, ' ').trim()
      s.drop(words)
      s.drop(new RegExp(`\\b(?:${wordsOf(set)})\\b`, 'gu'))
      s.drop(verbs)
      s.drop(/\bhow many\b/g)
      if (s.left.length) continue
      const things = itemsOf(set, atlas)
      const own = new Set(by.get(name))
      const on = things.list.filter((t) => own.has(t.item!))
      const names = on.length < 6 ? `: ${listed(on.map((t) => t.name))}` : ''
      const column = inside(key.replace(/ *\([^()]*\)$/, ''))
      return {
        text: `${name} is the ${column} of ${on.length} of the ${counted(set.items.length, things)}${names}`,
        nodes: [...new Set(on.flatMap((t) => t.item!.nodes.map((n) => n.id)))],
        proof: {
          how: `This comes from the column ${key} of the list ${set.label}.`,
          columns: [titleOf(set, key), 'Capabilities'],
          rows: on.map((t) => ({ name: t.name, values: [name, t.leaves.length] })),
        },
        look: lookOf(question, { atlas, things, amount: capabilitiesOf() }, on),
      }
    }
  }
  return undefined
}

const titleOf = (set: ItemSet, key: string) =>
  key === 'end' && set.role === 'systems' ? 'End of support' : key[0].toUpperCase() + key.slice(1)

/** The columns that the question asks for, in its order, and the sentence without their words. */
function cellsOf(s: Sentence, set: ItemSet, item: Item, today: number): Cell[] {
  const keys = [...new Set(set.items.flatMap((i) => Object.keys(i.data)))].filter((k) => !hidden.test(k))
  const out: { at: number; cell: Cell }[] = []
  const cell = (key: string): Cell => {
    const [, label = key, unit = ''] = /^(.*\S) *\(([^()]+)\)$/.exec(key) ?? []
    const v = item.data[key]
    const name = inside(label)
    const known = (typeof v === 'string' && v.trim()) || typeof v === 'number'
    const said = String(v ?? '').trim()
    const value =
      typeof v === 'number' ? withUnit(v, unit) : /^\d{4}-\d{2}-\d{2}$/.test(said) ? dateText(said) : said
    return {
      label: name,
      numeric: typeof v === 'number',
      says: (of) =>
        known
          ? `${of ? `The ${name} of ${of}` : `its ${name}`} is ${value}`
          : `${of ?? 'it'} has no ${name} in the data`,
    }
  }
  const take = (key: string, re: RegExp) => {
    const at = s.text.search(re)
    if (at < 0) return false
    out.push({ at, cell: cell(key) })
    s.drop(re)
    return true
  }
  for (const key of keys) {
    const label = split(key.replace(/\([^()]*\)$/, '')).join(' ')
    if (label.length > 2) take(key, new RegExp(`(?<![\\p{L}\\p{N}])${label}s?(?![\\p{L}\\p{N}])`, 'gu'))
  }
  for (const [words, label] of calls) {
    const own = keys.filter((k) => label.test(k))
    if (own.length === 1 && !out.some((o) => o.cell.label === cell(own[0]).label))
      take(own[0], new RegExp(words.source, 'g'))
    // `Which vendor makes it?` says it two times.
    if (own.length === 1 && out.length) s.drop(words)
  }
  for (const [which, words] of [
    ['start', starts],
    ['end', set.role === 'systems' ? support : ends],
  ] as const) {
    const at = s.text.search(words)
    if (at < 0 || !/\b(?:when|date|day)\b/.test(s.text)) continue
    const date = item.data[which]
    if (typeof date !== 'string' || !date) continue
    const past = !!today && item[which] !== undefined && item[which]! < today
    const verb =
      set.role === 'systems' && which === 'end' ? 'has its end of support' : which + (past ? 'ed' : 's')
    out.push({
      at,
      cell: {
        label: which,
        says: (of) =>
          `${of ?? 'it'} ${verb} ${/^\d{4}-\d{2}-\d{2}$/.test(date) ? 'on' : 'in'} ${dateText(date)}`,
      },
    })
    s.drop(words)
    if (set.role === 'systems') s.drop(ends)
  }
  return out.sort((a, b) => a.at - b.at).map((o) => o.cell)
}
