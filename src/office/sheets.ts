import type { ReadingPlan, SheetUse } from '../model/reading.js'
import {
  codeOf,
  columnKind,
  comment,
  depthOf,
  ident,
  personal,
  prose,
  roleWord,
  setRole,
  slug,
  upper,
} from '../model/table.js'
import type { TableOptions } from '../model/table.js'
import { ModelError } from '../model/types.js'
import type { CapabilityInput } from '../model/types.js'
import { plain } from '../model/words.js'
import { tableOf } from './grid.js'
import type { Table } from './grid.js'
import { cut, listed, many, Questions } from './questions.js'
import { Outline } from './outline.js'
import { bareName, hint, isItems, matrixOf, roleOfSheet } from './shape.js'
import { treeOf } from './tree.js'
import type { Tree } from './tree.js'
import type { Sheet } from './xlsx.js'

/** Two sheets with the same columns. */
const sameColumns = (a: Table, b: Table) => {
  const own = new Set(a.names.map(plain))
  const same = b.names.filter((n) => own.has(plain(n))).length
  return same >= 2 && same >= Math.max(a.names.length, b.names.length) * 0.8
}

/** Words that tell which version a sheet is: `Capabilities 2025`, `Copy of Sales`, `Sales (2)`, `v2`, `As-is`. */
const versionWords =
  /\b(?:19|20)\d\d\b|\bq[1-4]\b|\bv(?:er(?:sion)?)?[\s.-]*\d+(?:\.\d+)*\b|\(\d+\)|\b(?:copy(?: of)?|kopi(?: af)?|kopie(?: von)?|kopia(?: av)?|backup|old|new|gammel|ny|alt|neu|draft|final|current|previous|target|as[\s-]?is|to[\s-]?be)\b/giu
const languages = /\b(?:en|da|de|english|dansk|danish|deutsch|german)\b/giu
/** Words that tell nothing about the rows of a sheet: `Part 2`, `Sheet3`, `A-M`, `Capabilities`, `All`. */
const emptyWords =
  /\p{L}*(?:capabilit|kapabilit|capaci[td]|fähigkeit|förmåg)\p{L}*|(?<!\p{L})(?:part|del|teil|sheet|ark|blad|tabelle|blatt|feuil|hoja|page|side|seite|list|liste|map|kort|karte|all|alle|more|continued|\p{L}\s*[-–]\s*\p{L})(?!\p{L})|\d+/giu
const words = (name: string) => name.toLowerCase().replaceAll('_', ' ')
const without = (name: string, ...some: readonly RegExp[]) =>
  plain(some.reduce((text, r) => text.replace(r, ' '), words(name)))
const versionOf = (name: string) =>
  [versionWords, languages].map((r) => (words(name).match(r) ?? []).join(' ')).join(' ')
/** `Sales 2024` and `Sales 2025`, but not `Part 1` and `Part 2`. */
const areVersions = (a: string, b: string) =>
  without(a, versionWords, languages) === without(b, versionWords, languages) &&
  versionOf(a) !== versionOf(b)
/** True when the names of the sheets can be the names of domains. */
const canBeDomains = (names: readonly string[]) => {
  const own = names.map((n) => without(n, versionWords, emptyWords))
  return (
    names.every((n) => /\bdom[aäæe]/i.test(n)) || (own.every(Boolean) && new Set(own).size === own.length)
  )
}

/** The name of a column with the first level. An `Area` or a `Group` can also stand below a domain. */
const firstWord =
  /^(?:business|core|main|top|capability|forretnings?|geschäfts)?(?:dom[aäæe]|(?:l|level|lvl|niveau|ebene|nivå|stufe)1)/

/** What CapViz compares between the sheets: all names and all IDs, and not only the first column. */
interface Part {
  table: Table
  /** A person said that this sheet has capabilities, so it is not another version. */
  given: boolean
  names: Set<string>
  lowest: Set<string>
  ids: Set<string>
  /** The names on the first level. */
  tops: string[]
  /** The upper capabilities that the sheet names, and that it does not have. */
  missing: string[]
  /** A column tells what the first level is. */
  first: boolean
  /** All rows stand below one capability. */
  one: boolean
  /** The capabilities on each level. */
  levels: readonly number[]
  /** The names above each of the lowest capabilities. Two of them can have one name. */
  above: Map<string, Set<string>>
  tree?: Tree
}

function partOf(sheet: Sheet, given: boolean, options: TableOptions, plan: Wishes): Part {
  // The tree repairs its table, so it gets a table of its own.
  const [table, own] = [tableOf(sheet)!, tableOf(sheet)!]
  const part: Part = {
    table,
    given,
    names: new Set(),
    lowest: new Set(),
    ids: new Set(),
    tops: [],
    missing: [],
    first: false,
    one: false,
    levels: [],
    above: new Map(),
  }
  const ask = new Questions()
  try {
    const { tree } = treeOf({ table: own, ask, given: options, plan })
    const visit = (n: CapabilityInput, above: readonly string[]) => {
      const name = plain(n.name)
      part.names.add(name)
      if (n.children?.length) return n.children.forEach((c) => visit(c, [...above, n.name]))
      part.lowest.add(name)
      part.above.set(name, new Set([...(part.above.get(name) ?? []), ...above]))
    }
    tree.roots.forEach((r) => visit(r, []))
    part.levels = tree.levels
    part.tree = tree
    const { id, levels, outline, coded } = tree.options
    if (id) for (const { row } of tree.rows) if (row[id] !== undefined) part.ids.add(codeOf(row[id]))
    part.tops = tree.roots.map((r) => plain(r.name))
    part.one = tree.roots.length === 1 && tree.levels.length > 1
    part.missing = [
      ...(ask.list.find((q) => q.id === 'parent:missing')?.examples.map((e) => e.from) ?? []),
      ...(coded ? tree.roots.map((r) => upper(codeOf(r.id))).filter(Boolean) : []),
    ]
    const x = outline ? table.names.indexOf(outline) : -1
    part.first = levels
      ? firstWord.test(plain(levels[0]))
      : table.lines.some((l) => depthOf(l.cells[x]) === 1)
  } catch (e) {
    // The names of a sheet that is not a tree on its own are not known.
    if (!(e instanceof ModelError)) throw e
  }
  return part
}

const shared = (of: ReadonlySet<string>, all: ReadonlySet<string>) =>
  of.size ? [...of].filter((n) => all.has(n)).length / of.size : 0

/** True when two sheets have the same capabilities. */
function isAgain(a: Part, b: Part): boolean {
  if (a.given || b.given) return false
  const versions = areVersions(a.table.sheet.name, b.table.sheet.name)
  const [few, more] = a.lowest.size < b.lowest.size ? [a, b] : [b, a]
  if (shared(few.lowest, more.names) > (versions ? 0.3 : 0.5)) return true
  // Each sheet can start again with 1, so only an ID such as `CAP-12` is the same capability on two sheets.
  const codes = [...few.ids]
  return (
    shared(few.ids, more.ids) > 0.5 &&
    (versions || codes.filter((c) => /[\p{L}]/u.test(c)).length > codes.length / 2)
  )
}

/** True when the sheets are the first level: their names tell it, and nothing on the sheets does. */
function areDomains(parts: readonly Part[]): boolean {
  if (!canBeDomains(parts.map((p) => p.table.sheet.name))) return false
  // A parent on another sheet makes one list of the sheets.
  if (
    parts.some((p) =>
      p.missing.some((m) => parts.some((o) => o !== p && (o.names.has(plain(m)) || o.ids.has(m)))),
    )
  )
    return false
  if (parts.every((p) => p.one)) return false
  // `Plan`, `Run` and `Improve` on each sheet are not the first level, also when their column has that name.
  const tops = parts.flatMap((p) => [...new Set(p.tops)])
  return !parts.every((p) => p.first) || new Set(tops).size < tops.length * 0.75
}

type Wishes = NonNullable<ReadingPlan['columns']>[string] | undefined

/** Words for the sheet with the tree itself, and not with more about its capabilities. */
const mapWords =
  /\b(?:map|model|tree|hierarchy|structure|taxonomy|kort|karte|modell)\b|capabilit|kapabilit|fähigkeit|förmåg/i

/** A list of applications or projects, with one row for each of them. It can name a domain and a capability too. */
const hasItems = (table: Table) =>
  isItems(table) ||
  table.headings.some(({ base }, x) => {
    const names = new Set(table.lines.flatMap((l) => l.cells[x] || []))
    return !!setRole(base) && names.size > 2 && names.size >= table.lines.length * 0.9
  })

/** True for a table that can have the map: it has the names of capabilities, and it is no list of applications. */
const canBeMap = (table: Table) =>
  !table.unsure &&
  !roleOfSheet(table.sheet.name) &&
  table.names.some((n) => columnKind(n) === 'level') &&
  !matrixOf(table).length

/** What stands between two names in one cell. A comma can also be a part of one name. */
const between = /[;\n|•,]/

/**
 * True when a sheet with more than one capability in a cell of column `x` has a row for each item: `System | Capability`.
 * In `Domain | Capability`, such a cell can also be the name of one capability, so that sheet can be the map.
 */
function rowsAreItems({ headings, names, lines }: Table, x: number, known: ReadonlySet<string>): boolean {
  const levels = names.flatMap((n, i) =>
    columnKind(n) === 'level' && !bareName.test(headings[i].base) ? [i] : [],
  )
  const sure = lines.filter((l) => /[;\n|•]/.test(l.cells[x])).length > 1
  return headings.some(({ base }, i) => {
    const cells = lines.flatMap((l) => plain(l.cells[i]) || [])
    const all = new Set(cells)
    if (i === x || cells.length < lines.length * 0.8 || all.size < cells.length * 0.8) return false
    // `Function | Capability`: a level, or a list of functions that the map does not have.
    if (levels.includes(i))
      return sure && !/dom[aäæe]/i.test(base) && ![...all].some((name) => known.has(name))
    if (personal.test(base) || comment.test(base) || ident.test(base)) return false
    if ((levels.length > 1 || !sure) && i > Math.min(...levels)) return false
    if (bareName.test(base) || setRole(base.replace(/[\s_-]*(?:name|navn)$/i, ''))) return true
    // `Vendor | Capability` is a list too. Below a domain, or with a text about each capability, it can be the map.
    if (levels.length > 1 || i > x || columnKind(base) === 'id' || prose.test(plain(base))) return false
    const texts = lines.filter((l) => l.cells[i].split(/\s+/).length > 5).length
    return texts <= all.size / 2 && cells.every((t) => /\p{L}/u.test(t))
  })
}

/**
 * True for a list of items such as `System | Capability | Cost`, when a cell has more than one capability of another
 * sheet: `Payments; Claims`. A map has one capability in each row.
 */
export function listsNames(main: Sheet, sheets: readonly Sheet[], options: TableOptions): boolean {
  const table = tableOf(main)
  if (!table) return false
  const columns = table.names
    .flatMap((n, x) => (columnKind(n) === 'level' ? [x] : []))
    .map((x) => ({ x, cells: [...new Set(table.lines.map((l) => l.cells[x]).filter(Boolean))] }))
    .filter(({ cells }) => cells.filter((t) => between.test(t)).length > 1)
  if (!columns.length) return false
  // A maturity or an importance tells about capabilities, so this can be the map. Systems have a criticality too.
  const rated = ({ base }: Table['headings'][number]) =>
    /^(?:maturity|target|importance)$/.test(roleWord(base) ?? '') && !/[ck]riti[ck]/i.test(base)
  if (table.headings.some(rated)) return false
  const depth = table.names.filter(
    (n, x) => columnKind(n) === 'level' && !bareName.test(table.headings[x].base),
  ).length
  return sheets.some((s) => {
    const other = s === main || s.concealed ? undefined : tableOf(s)
    if (!other?.lines.length || !canBeMap(other)) return false
    // Many names have a comma of their own, so a quick look comes first.
    const names = new Set(
      other.names.flatMap((n, x) =>
        ['level', 'id'].includes(columnKind(n) ?? '') ? other.lines.map((l) => plain(l.cells[x])) : [],
      ),
    )
    const lists = (t: string) => t.split(between).filter((part) => names.has(plain(part))).length > 1
    const able = columns.filter(({ x, cells }) => cells.some(lists) && rowsAreItems(table, x, names))
    const tree = able.length ? partOf(s, false, options, undefined).tree : undefined
    // `Area | Capabilities` can be a small map, with a row for each area. Then a flat list has only facts.
    if (!tree || tree.levels.length < depth) return false
    const outline = new Outline(tree)
    return able.some(({ cells }) => {
      const known = cells
        .map((t) => outline.tokens(t))
        .filter((all) => all.length && all.every((n) => n.places.length))
      return known.length >= cells.length / 2 && known.filter((all) => all.length > 1).length > 1
    })
  })
}

/**
 * Another sheet with a tree of its own, when it has other capabilities, or the same ones below other names. CapViz can
 * take only one tree. Without a word, a part of a file is then gone, or stands below the wrong domain.
 */
export function mapOf(
  main: Sheet,
  {
    sheets,
    ask,
    useOf,
    options,
    columns,
  }: {
    sheets: readonly Sheet[]
    ask: Questions
    useOf: (sheet: string) => SheetUse | undefined
    options: TableOptions
    columns: (sheet: string) => Wishes
  },
): Sheet {
  const table = tableOf(main)
  if (!table || table.unsure || matrixOf(table).length) return main
  const trees = sheets.flatMap((s) => {
    const other = s === main || s.concealed || useOf(s.name) !== undefined ? undefined : tableOf(s)
    return other?.lines.length ? [other] : []
  })
  // Such sheets are versions or parts of one list, and they have their own question.
  if (trees.some((t) => sameColumns(table, t))) return main
  const read = (t: Table) => partOf(t.sheet, false, options, columns(t.sheet.name))
  let own: Part | undefined
  // `Name | Capability | Cost` has more names than the map, but it is a list of items.
  const named = table.headings.some(({ base }) => bareName.test(base))
  const column = table.headings.findIndex(({ text }) => hint.test(text) && columnKind(text) === 'level')
  const called = new Set(table.lines.flatMap((l) => plain(l.cells[column] ?? '') || []))
  const rivals = trees.flatMap((t) => {
    if (!canBeMap(t) || hasItems(t)) return []
    const [mine, its] = [(own ??= read(table)), read(t)]
    if (its.levels.length < 2) return []
    // How much of the lowest level of one sheet is somewhere on the other one.
    const [here, there] = [shared(its.lowest, mine.names), shared(mine.lowest, its.names)]
    const both = [...its.lowest].filter((n) => mine.lowest.has(n))
    if (Math.max(here, there) < 0.3 || Math.max(here * its.lowest.size, there * mine.lowest.size) < 3)
      return []
    // The names above a capability that the other sheet does not have. A deeper tree has more names, so both sides count.
    const apart = both
      .map((n) => [
        [...mine.above.get(n)!].filter((above) => !its.names.has(plain(above))),
        [...its.above.get(n)!].filter((above) => !mine.names.has(plain(above))),
      ])
      .filter((sides) => sides.every((names) => names.length))
    const moved = both.length > 2 && apart.length > both.length * 0.3
    // `Capability | Name`: the names stand below the capabilities, and the domains of the other sheet are gone.
    const below =
      there < 0.3 && shared(its.lowest, called) >= 0.8 && !its.tops.some((n) => mine.names.has(n))
    const items = isItems(table) || (below && named)
    return here < 0.8 || moved || items || below
      ? [{ its, here, there, items, apart: moved ? apart : [] }]
      : []
  })
  const [rival] = rivals.sort((a, b) => Math.max(b.here, b.there) - Math.max(a.here, a.there))
  if (!own || !rival) return main
  const { its, here, there, items, apart } = rival
  const deeper = its.levels.length - own.levels.length
  // The deeper tree is the map, and the other sheet has the facts. With the same depth, the names of the sheets tell it.
  const other =
    items ||
    (there >= 0.5 &&
      (deeper > 0 || (!deeper && mapWords.test(its.table.sheet.name) && !mapWords.test(main.name))))
  const parts = other ? [its, own] : [own, its]
  // The sides of `apart` are the main sheet and the other one.
  const above = (p: Part) =>
    `${listed(
      [...new Set(apart.map((sides) => sides[p === own ? 0 : 1][0]))].map((n) => cut(n, 30)),
      3,
    )} on ${cut(nameOf(p))}`
  const same = Math.round(Math.max(here * its.lowest.size, there * own.lowest.size))
  // `Map` and `Map!` have one slug.
  const ids = parts.map(
    (p, i) => slug(nameOf(p)) + (i && slug(nameOf(p)) === slug(nameOf(parts[0])) ? '-2' : ''),
  )
  const chosen = ask.add(
    {
      id: 'sheets:map',
      weight: 'ask',
      text: apart.length
        ? `${listed(parts.map((p) => cut(nameOf(p))))} have the same capabilities below other names: ${parts.map(above).join(', and ')}`
        : `${listed(parts.map((p) => cut(nameOf(p))))} can both be the map, but only ${many(same, 'capability is', 'capabilities are')} on both sheets`,
      examples: parts.map((p) => ({ from: nameOf(p) })),
      count: 2,
      choices: parts.map((p, i) => ({
        id: ids[i],
        label: `${cut(nameOf(p))} is the map`,
        gives: `${many(
          p.levels.reduce((x, n) => x + n, 0),
          'capability',
          'capabilities',
        )} on ${many(p.levels.length, 'level')}`,
      })),
    },
    ids[0],
  )
  return parts[ids.indexOf(chosen)].table.sheet
}

export interface Family {
  main: Sheet
  table: Table
  /** The other sheets with rows of the same list. */
  parts: readonly Table[]
  /** The column with the names of the sheets, when they are the first level of the map. */
  above?: string
  /** The sheets that CapViz does not read, and why. */
  left: ReadonlyMap<string, string>
}

const nameOf = (p: Part) => p.table.sheet.name
const rowsOf = (parts: readonly Part[]) => parts.reduce((a, p) => a + p.table.lines.length, 0)
const asDomains = (parts: readonly Part[]) => ({
  label: 'Each sheet is a domain',
  gives: `${many(parts.length, 'domain')}, ${many(rowsOf(parts), 'row')}`,
})

/**
 * Sheets with the same columns are versions of one list, or parts of it. In a list in parts, each sheet can also be
 * a domain.
 */
export function familyOf(
  main: Sheet,
  table: Table,
  {
    sheets,
    ask,
    wish,
    useOf,
    options,
    columns,
  }: {
    sheets: readonly Sheet[]
    ask: Questions
    /** The sheet that a program wants. */
    wish: string | undefined
    useOf: (sheet: string) => SheetUse | undefined
    options: TableOptions
    columns: (sheet: string) => Wishes
  },
): Family {
  const left = new Map<string, string>()
  const others = sheets.filter((s) => {
    const use = useOf(s.name)
    if (s === main || (use !== undefined && use !== 'capabilities')) return false
    const other = tableOf(s)
    return !!other?.lines.length && (use === 'capabilities' || sameColumns(table, other))
  })
  if (!others.length) return { main, table, parts: [], left }
  const read = (s: Sheet) =>
    partOf(s, s !== main && useOf(s.name) === 'capabilities', options, columns(main.name))
  const groups: Part[][] = []
  for (const part of [{ ...read(main), table }, ...others.map(read)]) {
    const same = groups.find((g) => g.some((p) => isAgain(p, part)))
    if (same) same.push(part)
    else groups.push([part])
  }
  let each = false
  const chosen = groups.flatMap((group, i) => {
    const [first] = group
    const guess = (i && group.find((p) => versionOf(nameOf(p)) === versionOf(main.name))) || first
    if (group.length === 1) return group
    const names = group.map(nameOf)
    const sizes = group.map((p) => p.lowest.size)
    const domains = canBeDomains(names) && Math.min(...sizes) > Math.max(...sizes) / 2
    const answer =
      wish && !i
        ? undefined
        : ask.add(
            {
              id: 'sheets:versions',
              weight: 'ask',
              text: `${many(names.length, 'sheet')} have the same columns and the same capabilities: ${listed(names)}. CapViz reads one of them`,
              examples: names.map((from) => ({ from })),
              count: names.length,
              choices: [
                ...names.map((n) => ({ id: slug(n), label: 'Read ' + n })),
                ...(domains ? [{ ...asDomains(group), id: 'each-sheet' }] : []),
              ],
            },
            slug(nameOf(guess)),
          )
    if (answer === 'each-sheet') {
      each = true
      return group
    }
    const one = group.find((p) => slug(nameOf(p)) === answer) ?? guess
    for (const p of group)
      if (p !== one)
        left.set(
          nameOf(p),
          `the same capabilities as on ${nameOf(one)}, so CapViz reads only one of ${names.length === 2 ? 'the two' : 'them'}`,
        )
    return [one]
  })
  const [{ table: list }, ...rest] = chosen
  const own = list.sheet
  if (!rest.length) return { main: own, table: list, parts: [], left }

  const names = chosen.map(nameOf)
  const rows = many(rowsOf(chosen), 'row')
  // The columns start at the second level: `Level 2`, `Level 3`. Then only the sheet can be the first one.
  const start = list.names
    .flatMap((n) => /^(?:l|level|lvl|niveau|ebene)\s*(\d)/i.exec(n)?.[1] ?? [])
    .sort()[0]
  const given = !!(options.levels || options.parent || options.outline || options.coded)
  const second = !given && start !== undefined && Number(start) > 1
  let way = 'each'
  if (!each || groups.length > 1)
    way = ask.add(
      {
        id: 'sheets:parts',
        weight: 'ask',
        text: `${many(names.length, 'sheet')} have the same columns, and different capabilities: ${listed(names)}`,
        examples: names.map((from) => ({ from })),
        count: names.length,
        choices: [
          ...(second
            ? [
                {
                  id: 'all',
                  label: 'Read them as one list, and each sheet is level 1',
                  gives: rows,
                },
              ]
            : [
                { ...asDomains(chosen), id: 'each' },
                { id: 'all', label: 'Read them as one list', gives: rows },
              ]),
          { id: 'one', label: 'Read only ' + own.name, gives: many(list.lines.length, 'row') },
        ],
      },
      !second && (each || (!given && areDomains(chosen))) ? 'each' : 'all',
    )
  if (way === 'one') {
    for (const p of rest) left.set(nameOf(p), `not read. ${own.name} has the same columns`)
    return { main: own, table: list, parts: [], left }
  }
  const parts = rest.map((p) => p.table)
  const above = second ? 'Level 1' : way === 'each' ? 'Domain' : undefined
  return { main: own, table: list, parts, left, above: join(list, parts, sheets, above) }
}

/** Put the rows of the other sheets in the table. `above` is the name of a new column with the names of the sheets. */
function join(table: Table, parts: readonly Table[], sheets: readonly Sheet[], above?: string) {
  for (const p of parts)
    for (const n of p.names)
      if (!table.names.some((m) => plain(m) === plain(n))) {
        table.names.push(n)
        table.headings.push(p.headings[p.names.indexOf(n)])
        for (const l of table.lines) l.cells.push('')
      }
  const place = (t: Table) => sheets.indexOf(t.sheet)
  const lines = [table, ...parts]
    .sort((a, b) => place(a) - place(b))
    .flatMap((p) => {
      const order = table.names.map((n) => p.names.findIndex((m) => plain(m) === plain(n)))
      return p.lines.map((l) => ({
        ...l,
        at: order.map((x) => (x < 0 ? -1 : (l.at[x] ?? -1))),
        cells: order.map((x) => (x < 0 ? '' : (l.cells[x] ?? ''))),
      }))
    })
  // A title of one sheet is not the name of all of them.
  if (parts.some((p) => p.title !== table.title)) delete table.title
  let name = above
  if (name) {
    for (let k = 1; table.names.includes(name); k++) name = 'Sheet' + (k > 1 ? ' ' + k : '')
    table.names.unshift(name)
    table.headings.unshift({ text: name, base: name, about: {} })
    for (const l of lines) {
      l.cells.unshift(l.sheet.name)
      l.at.unshift(-1)
    }
  }
  table.lines = lines
  return name
}
