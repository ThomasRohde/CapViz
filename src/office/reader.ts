import { codeOf, columnKind, fromTable, slug, upper as upperCode } from '../model/table.js'
import type { KnownColumns, Row, TableNotes, TableOptions } from '../model/table.js'
import type {
  ColumnReading,
  ColumnUse,
  Reading,
  ReadingPlan,
  SheetReading,
  SheetUse,
} from '../model/reading.js'
import { ModelError } from '../model/types.js'
import type { Issue, MeasureInput, ModelInput } from '../model/types.js'
import { plain } from '../model/words.js'
import { withoutUnseen } from './unseen.js'
import { amountOf } from './amounts.js'
import { Reader, settleRoles } from './columns.js'
import type { Column, Scope, Wish } from './columns.js'
import { connect, lookupWords, rowsOfOne } from './connect.js'
import { findHeader, tableOf } from './grid.js'
import type { Table } from './grid.js'
import { Outline, repeatsTree, testOf } from './outline.js'
import type { Numbers } from './outline.js'
import { cut, listed, many, Questions } from './questions.js'
import { isMarked, matrixOf, roleOfSheet, yes } from './shape.js'
import { familyOf, listsNames, mapOf } from './sheets.js'
import { describe, finish, tellEmpty, tellIds, tellRows } from './tell.js'
import { ownColumns, treeOf } from './tree.js'
import type { Tree } from './tree.js'
import { headingOf } from '../model/units.js'
import type { Sheet } from './xlsx.js'

export interface ReadOptions extends TableOptions, TableNotes {
  /** The name of the sheet with the capabilities. */
  sheet?: string
  /** The decisions of a person, such as those of the last month. */
  plan?: ReadingPlan
  /** The names of the sheets that Excel hides. */
  hidden?: readonly string[]
}

/** The names of sheets that are about other things than the capabilities. */
const notMap =
  /applic|system|project|projekt|depend|afhæng|abhäng|link|vendor|lookup|^lists?$|read ?me|matrix|mapping/i

/** The sheet that looks most like a list of capabilities. */
export function bestSheet(sheets: readonly Sheet[]): { name: string; score: number } | undefined {
  let best: { name: string; score: number } | undefined
  for (const s of sheets) {
    const header = findHeader(s)
    if (header.row < 0) continue
    const lines = s.rows.slice(header.row + 1).filter((r) => r.some(Boolean)).length
    if (!lines) continue
    const word = /capabilit|kapabilit|fähigkeit|förmåg/i.test(s.name) ? 4 : 0
    // A list of applications also has a column with names.
    const other = notMap.test(s.name)
    const score = header.score + word - (other ? 6 : 0) + Math.min(4, Math.log2(lines + 1) / 2)
    if (!best || score > best.score) best = { name: s.name, score }
  }
  return best
}
/**
 * The best other sheet, when this one is an overview with one row for each of them, such as `Sales`, `Service` and
 * `Logistics`. That sheet then has more capabilities, and not the applications of `Sales`.
 */
function belowIndex(table: Table, sheets: readonly Sheet[]): string | undefined {
  const others = sheets.filter((s) => s !== table.sheet)
  const names = new Set(others.map((s) => plain(s.name)))
  const index = table.names.some((_, x) => {
    const { count, all } = namesOn(table, x)
    const here = [...all].filter((n) => names.has(n)).length
    return here > 1 && here >= count * 0.6 && all.size === count
  })
  const next = index ? findSheet(others) : undefined
  const list = others.find((s) => s.name === next)
  const below = list && tableOf(list)
  return below?.names.some(
    (n, x) => columnKind(n) === 'level' && ![...namesOn(below, x).all].some((own) => names.has(own)),
  )
    ? next
    : undefined
}

/**
 * The name of the sheet with the capabilities. A matrix and an overview name them too, but the list itself tells more
 * about them.
 */
export function findSheet(sheets: readonly Sheet[]): string | undefined {
  const best = bestSheet(sheets)?.name
  const found = sheets.find((s) => s.name === best)
  const matrix = found && tableOf(found)
  const list = matrix && belowIndex(matrix, sheets)
  if (list !== undefined) return list
  if (!matrix) return best
  if (!matrixOf(matrix).length) return wholeMap(matrix, sheets) ?? best
  const lists = sheets.filter((s) => {
    const other = s === found ? undefined : tableOf(s)
    return other && !matrixOf(other).length && namesAll(other, matrix)
  })
  return bestSheet(lists)?.name ?? best
}

/** What a sheet tells about the capabilities: how deep its tree is, one path for each of them, and its other columns. */
function treeIn(table: Table) {
  const kinds = table.names.map(columnKind)
  const named = kinds.flatMap((k, x) => (k === 'level' ? [x] : []))
  // `Capability | Title`: the title tells more about the capability. Alone, it is the name.
  const levels = named.filter((x) => named.length < 2 || !/^(title|titel)$/i.test(table.headings[x].base))
  const ids = new Set(table.lines.flatMap((l) => l.cells[kinds.indexOf('id')] || []))
  // An ID such as 1.2 gives a tree only when 1 is there too.
  const coded =
    [...ids].filter((id) => upperCode(id) !== id && ids.has(codeOf(upperCode(id)))).length > ids.size / 3
  const paths = new Map<string, string>()
  let above: string[] = []
  let rows = 0
  for (const { cells } of table.lines) {
    const own = levels.map((x) => plain(cells[x]))
    const deep = own.reduce((last, name, i) => (name ? i : last), -1)
    if (deep < 0) continue
    // A sheet often leaves a cell empty when it repeats the cell above it.
    const first = own.findIndex(Boolean)
    above = [...above.slice(0, first), ...own.slice(first, deep + 1)]
    paths.set(above.join('/'), own[deep])
    rows++
  }
  return {
    depth: coded || kinds.includes('parent') ? Infinity : levels.length,
    paths,
    names: new Set(paths.values()),
    once: paths.size >= rows * 0.8,
    more: kinds.filter(
      (k, x) => !['level', 'id', 'parent'].includes(k!) && table.lines.some((l) => l.cells[x]),
    ).length,
  }
}

/**
 * The sheet with the whole map, when this one has only facts about its capabilities. It names them too, one time each,
 * and it has more levels, or more capabilities with fewer columns. The sheet with the most columns is not always the map.
 */
function wholeMap(facts: Table, sheets: readonly Sheet[]): string | undefined {
  const own = treeIn(facts)
  let best = own
  let found: string | undefined
  for (const s of sheets) {
    const table = s === facts.sheet ? undefined : tableOf(s)
    if (!table || matrixOf(table).length) continue
    const map = treeIn(table)
    const both = [...own.names].filter((n) => map.names.has(n)).length
    if (!map.once || !own.names.size || both < own.names.size * 0.8) continue
    const deeper = map.depth > best.depth
    const longer =
      map.depth === best.depth &&
      map.paths.size > best.paths.size &&
      map.more < own.more &&
      !notMap.test(s.name)
    if (!deeper && !longer) continue
    best = map
    found = s.name
  }
  return found
}

/** The different names in a column. */
const namesOn = ({ lines }: Table, x: number) => {
  const names = lines.flatMap((l) => plain(l.cells[x]) || [])
  return { count: names.length, all: new Set(names) }
}

/** True when a list has a row for each capability of a matrix, and also the names above it. */
function namesAll(list: Table, matrix: Table): boolean {
  const marks = matrixOf(matrix)
  const own = matrix.names.map((_, x) => x).filter((x) => !marks.includes(x))
  const names = own.map((x) => namesOn(matrix, x).all).sort((a, b) => b.size - a.size)
  const above = own
    .filter((x) => columnKind(matrix.names[x]) === 'level')
    .map((x) => namesOn(matrix, x).all)
  const columns = list.names.map((_, x) => namesOn(list, x))
  const has = (want: ReadonlySet<string>, once = false) =>
    columns.some(
      ({ count, all }) =>
        [...want].filter((n) => all.has(n)).length >= want.size * 0.6 && (!once || all.size >= count * 0.8),
    )
  return has(names[0], true) && above.every((n) => has(n))
}

const own = <T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined

type Columns = NonNullable<ReadingPlan['columns']>
const some = (columns: Columns[string], ...uses: readonly ColumnUse[]) =>
  Object.values(columns).some((w) => uses.includes(w.use))
/** The decisions about a sheet, without those about some of its columns. */
const without = (columns: Columns[string], drop: (name: string, use: ColumnUse) => boolean) =>
  Object.fromEntries(Object.entries(columns).filter(([n, w]) => !drop(n, w.use)))

/**
 * What a plan says about the columns of the map. When the sheet only named capabilities in that plan, its columns with
 * the names had another use, and CapViz finds the tree again. The decisions about the other columns stay.
 */
function asMap(columns: Columns[string] | undefined) {
  if (!columns || !some(columns, 'capability', 'from', 'to')) return columns
  const tree = (n: string) => ['level', 'id', 'parent'].includes(columnKind(n) ?? '')
  return without(columns, (n, use) => tree(n) || ['capability', 'from', 'to', 'name', 'id'].includes(use))
}

/**
 * What a plan says about the columns of another sheet. When that sheet was the map, its names are now capabilities. It
 * was not the map when most capabilities are in a column without a decision.
 */
function asFacts(
  columns: Columns[string],
  use: SheetUse | undefined,
  sheet: Sheet | undefined,
  tree: Outline,
) {
  const flat = !use && some(columns, 'name') && !some(columns, 'capability', 'from', 'to', 'mark')
  if (!flat && !some(columns, 'level', 'parent', 'outline')) return columns
  const table = sheet && tableOf(sheet)
  const known = (x: number) => [...namesOn(table!, x).all].filter((t) => tree.find(t).length).length
  const best = table?.names.map((n, x) => ({ n, count: known(x) })).sort((a, b) => b.count - a.count)[0]
  const names = best?.count && !own(columns, best.n) ? [] : ['name', 'id']
  return without(columns, (_, u) => ['level', 'parent', 'outline', ...names].includes(u))
}

/**
 * Read all sheets of a workbook, or one table of text, as a model. It also tells what CapViz understood, and it asks
 * where a guess can be wrong.
 */
export function readSheets(given: readonly Sheet[], options: ReadOptions = {}) {
  const { sheet: wish, plan = {}, note, columns: hear, placed: _, ...rest } = options
  const { sheets: clean, issues: unseen } = withoutUnseen(given)
  let [sheets, hidden] = [clean, options.hidden ?? []]
  const { name, ...tableOptions } = rest
  const ask = new Questions(plan.answers)
  const useOf = (s: string): SheetUse | undefined => own(plan.sheets, s)
  // Without the hidden list, the map is made of applications or projects. So this question comes first.
  const veiled = sheets.find((s) => s.concealed && s.name !== wish && useOf(s.name) === undefined)
  if (veiled) {
    const others = sheets.filter((s) => s !== veiled)
    const next = findSheet(others)
    const list = cut(veiled.name)
    const chosen = ask.add(
      {
        id: 'sheets:hidden',
        sheet: veiled.name,
        weight: 'ask',
        text:
          `Excel hides the sheet ${list}, and it looks like the list of capabilities` +
          (next === undefined ? '' : `. The best visible sheet is ${cut(next)}`),
        examples: [{ from: veiled.name }],
        count: 1,
        choices: [
          { id: 'hidden', label: 'Read the hidden sheet ' + list },
          ...(next === undefined
            ? []
            : [{ id: 'visible', label: `Read ${cut(next)}, and leave out the hidden sheet` }]),
        ],
      },
      'hidden',
    )
    if (chosen === 'visible') {
      sheets = others
      hidden = [veiled.name, ...hidden]
    }
  }
  if (wish !== undefined && !sheets.some((s) => s.name === wish))
    throw new ModelError('unknown-sheet', 'The workbook has no visible sheet with the name ' + wish)
  const open = sheets.filter((s) => useOf(s.name) === undefined || useOf(s.name) === 'capabilities')
  const decided = wish ?? sheets.find((t) => useOf(t.name) === 'capabilities')?.name
  // A sheet with a list of items can have more columns than the map.
  let able = open.length ? open : sheets
  let main = sheets.find((s) => s.name === (decided ?? findSheet(able)))
  while (main && decided === undefined && able.length > 1 && listsNames(main, able, tableOptions)) {
    able = able.filter((s) => s !== main)
    main = able.find((s) => s.name === findSheet(able))
  }
  if (main && decided === undefined)
    main = mapOf(main, {
      sheets: able,
      ask,
      useOf,
      options: tableOptions,
      columns: (n) => asMap(own(plan.columns, n)),
    })
  let table = main && tableOf(main)
  if (!main || !table || !table.lines.length)
    throw new ModelError(
      'empty-table',
      sheets[0]?.text ? 'The table has no rows' : 'The workbook has no sheet with rows',
    )

  if (table.unsure) {
    const words = table.names.map((n) => cut(n, 30))
    const alone = table.names.length === 1
    const chosen = ask.add(
      {
        id: 'rows:heading',
        sheet: main.name || undefined,
        weight: 'ask',
        text: `The first row can have the names of the columns, or a capability: ${listed(words)}`,
        examples: words.slice(0, 5).map((from) => ({ from })),
        count: 1,
        choices: [
          { id: 'names', label: 'It has the names of the columns' },
          { id: 'data', label: 'It is a row of the list' },
        ],
      },
      alone ? 'data' : 'names',
    )
    if (chosen === 'data') table = tableOf(main, true)!
  }

  const family = familyOf(main, table, {
    sheets,
    ask,
    wish,
    useOf,
    options: tableOptions,
    columns: (n) => asMap(own(plan.columns, n)),
  })
  const { parts, above, left } = family
  main = family.main
  table = family.table

  const issues: Issue[] = [...unseen]
  const say =
    note ?? ((message: string) => void issues.push({ code: 'sheet-value', severity: 'warning', message }))
  if (main.empty)
    issues.push({
      code: 'no-result',
      severity: 'warning',
      message:
        main.empty +
        (main.empty === 1 ? ' formula has' : ' formulas have') +
        ' no result in the file. Open the workbook in Excel and save it again',
    })
  if (!table.named && !ask.list.some((q) => q.id === 'rows:heading'))
    say(
      table.names.length === 1
        ? 'The list has no heading, so CapViz reads the first row as a capability'
        : 'The first row looks like data, so the columns have the names Column 1, Column 2 and so on',
    )

  // Only now it is clear which sheet is the map.
  const map = main.name
  const wishes = asMap(own(plan.columns, map))
  const rowCount = table.lines.length
  const { tree, totals } = treeOf({ table, ask, given: tableOptions, plan: wishes, above })
  const outline = new Outline(tree)
  const facts = Object.entries(plan.columns ?? {}).filter(([n, c]) => n !== map && c)
  const columnPlan: Columns = Object.fromEntries(
    facts.map(([n, c]) => {
      const sheet = sheets.find((s) => s.name === n)
      return [n, asFacts(c, useOf(n), sheet, outline)] as const
    }),
  )
  const sum = (values: Numbers) => outline.sum(values)()
  const test = testOf(totals, table, outline)
  let words: Map<string, number> | undefined
  const others = sheets.filter((s) => s !== main && !parts.some((p) => p.sheet === s) && !left.has(s.name))
  const lookups = lookupWords(others)
  const readTotal = (text: string) => amountOf({ text, typed: !/^-?\d+(\.\d+)?$/.test(text) })?.value
  const scope: Scope = {
    table,
    ask,
    note: say,
    prefix: '',
    who: (y) => outline.at(y)?.name,
    total: sum,
    agree: (x, values) => test(x, values, readTotal),
    upper: (values) => outline.upper(values),
    words: () => (words ??= gradeWords(table!, lookups)),
    choices: () => lookups,
    empty: [],
  }
  const reader = new Reader(scope)
  for (const n of [...tree.uses.keys(), ...ownColumns]) reader.keep(n)
  const columns: Column[] = []
  const readings: ColumnReading[] = []
  const about = (x: number) => describe(table!, x, main!.name)
  const crossed = matrixOf(table).filter(
    (x) => !tree.uses.has(table!.names[x]) && (own(wishes, table!.names[x])?.use ?? 'mark') === 'mark',
  )
  const marks = crossed.length > 2 ? itemsOfMarks(scope, crossed) : undefined
  if (marks) reader.keep(marks.key)
  table.names.forEach((n, x) => {
    if (marks && crossed.includes(x)) {
      readings.push({ ...about(x), use: 'mark', says: 'one item' })
      return
    }
    const place = tree.uses.get(n)
    if (place) {
      readings.push({ ...about(x), ...place, says: treeSays(place.use, place.level, tree) })
      return
    }
    const wanted = own(wishes, n) as Wish | undefined
    if (!wanted && repeatsTree(table!, x, outline)) {
      readings.push({ ...about(x), use: 'skip', says: 'says again what the tree says' })
      return
    }
    const column = reader.read(x, wanted)
    columns.push(column)
    readings.push(about(x) as ColumnReading)
  })
  if (marks) columns.push(marks)
  rowsOfOne({ ask, outline }, '', table, tree.ids, columns, sum)
  settleRoles(columns, scope, wishes as Record<string, Wish> | undefined)

  // The model.
  const measures: Record<string, MeasureInput> = {}
  const lists = new Map<string, NonNullable<Column['list']>>()
  const links = new Map<string, 'needs' | 'feeds'>()
  const used = columns.filter((c) => c.use !== 'skip')
  for (const c of used) {
    if (c.measure) measures[c.key] = c.measure
    if (c.list) lists.set(c.key, c.list)
    if (c.use === 'needs' || c.use === 'feeds') links.set(c.key, c.use)
  }
  const rows = tree.rows.map(({ line, row }): Row => {
    const out: Row = { ...row }
    for (const c of used) out[c.key] = line < 0 ? undefined : c.values[line]
    return out
  })
  const known: KnownColumns = { measures, lists, links }
  let model = fromTable(
    rows,
    { ...tree.options, name: name ?? table.title, note: say, ...(hear ? { columns: hear } : {}) },
    known,
  )
  if (table.asOf && model.asOf === undefined) model = { ...model, asOf: table.asOf }
  tellRows({ ask, table, totals, outline, columns, test, readTotal, rowCount, say })
  tellIds(ask, model.issues ?? [], outline, main.name)
  tellEmpty(ask, scope.empty, main.name)

  const rowsOn = (n: string) => sheets.find((s) => s.name === n)!.rows.filter((r) => r.some(Boolean)).length
  const readingsOfSheets = new Map<string, SheetReading>()
  const depth = tree.levels.length
  const all = tree.levels.reduce((a, n) => a + n, 0)
  readingsOfSheets.set(main.name, {
    name: main.name,
    use: 'capabilities',
    rows: rowCount,
    says: `${many(all, 'capability', 'capabilities')} on ${many(depth, 'level')}`,
  })
  for (const p of parts)
    readingsOfSheets.set(p.sheet.name, {
      name: p.sheet.name,
      use: 'capabilities',
      rows: p.lines.length,
      says: tree.uses.has(above ?? '')
        ? `each row stands below ${p.sheet.name} in the map`
        : `more rows of the list on ${main.name}`,
    })
  for (const [name, says] of left)
    readingsOfSheets.set(name, { name, use: 'skip', rows: rowsOn(name), says })
  const joined = connect({
    model,
    sheets: others,
    plan: { ...plan, columns: columnPlan },
    ask,
    say,
    outline,
    columns,
    main: main.name,
    table,
    words: scope.words,
    choices: scope.choices,
  })
  finish(readings, columns)
  model = joined.model
  for (const s of joined.sheets) readingsOfSheets.set(s.name, s)
  readings.push(...joined.columns)

  // A sheet can have any name, also `constructor`, so an object is not safe before all names are known.
  const places = joined.rows
  table.lines.forEach((l, i) => {
    const id = tree.ids[i]
    if (id === undefined) return
    const own = places.get(l.sheet.name) ?? new Map<string, number>()
    places.set(l.sheet.name, own)
    if (!own.has(id)) own.set(id, l.row + 1)
  })
  const reading: Reading = {
    sheets: [
      ...sheets.flatMap((s) => readingsOfSheets.get(s.name) ?? []),
      ...hidden.map(
        (n): SheetReading => ({
          name: n,
          use: 'skip',
          rows: 0,
          hidden: true,
          says: 'hidden in Excel, so CapViz does not read it',
        }),
      ),
    ],
    columns: readings,
    questions: ask.sorted(),
    rows: Object.fromEntries([...places].map(([name, own]) => [name, Object.fromEntries(own)])),
  }
  // A program that does not ask the person still tells what CapViz chose.
  for (const q of reading.questions)
    if (q.weight === 'ask' && !q.answered)
      issues.push({
        code: /names:twice$/.test(q.id) ? 'ambiguous-name' : 'reading',
        severity: 'warning',
        message: q.text + '. CapViz chose: ' + q.choices.find((c) => c.id === q.chosen)!.label,
      })
  const told = [...issues, ...(model.issues ?? [])]
  return {
    model: { ...model, ...(told.length ? { issues: told } : {}) } as ModelInput,
    reading,
    sheet: main.name,
  }
}

/** The columns with only marks, when each of them is an item, such as an application, and not a value. */
function itemsOfMarks({ table, ask }: Scope, marks: readonly number[]): Column | undefined {
  const { name } = table.sheet
  const names = marks.map((x) => table.headings[x].text)
  const cells = table.lines.map((l) => marks.flatMap((x, k) => (isMarked(l.cells[x]) ? names[k] : [])))
  // In `R` and `A`, the mark says more than a list of names can keep.
  if (table.lines.some((l) => marks.some((x) => isMarked(l.cells[x]) && !yes.test(l.cells[x]))))
    return undefined
  const role = roleOfSheet(name)
  const links = cells.reduce((a, c) => a + c.length, 0)
  const chosen = ask.add(
    {
      id: 'marks:use',
      sheet: name || undefined,
      weight: 'ask',
      text: `${many(marks.length, 'column has', 'columns have')} only marks, such as ${listed(names, 2)}`,
      examples: marks.map((x) => ({ from: table.names[x] })),
      count: marks.length,
      choices: [
        {
          id: 'items',
          label: 'Each column is an item, such as an application',
          gives: `${many(marks.length, 'item')}, on ${many(links, 'capability', 'capabilities')}`,
        },
        { id: 'values', label: 'Each column is a value of the capabilities, such as yes or no' },
      ],
    },
    role || /matri|mapping|cross/i.test(name) || marks.length > 5 ? 'items' : 'values',
  )
  if (chosen !== 'items') return undefined
  let key = name || 'Items'
  for (let k = 2; table.names.includes(key); k++) key = (name || 'Items') + ' ' + k
  return {
    name: key,
    heading: headingOf(key),
    x: -1,
    key,
    use: 'items',
    ...(role ? { role } : {}),
    list: { id: slug(key), label: key, ...(role ? { role } : {}) },
    values: cells.map((c) => c.join('; ') || undefined),
    says: many(marks.length, 'item'),
  }
}

/** `3 - Defined` in one cell explains `Defined` in another one. */
function gradeWords(table: Table, lookups: ReadonlySet<string>): Map<string, number> {
  const out = new Map<string, number>()
  const seen = new Set(lookups)
  for (const { cells } of table.lines) for (const c of cells) if (c && c.length < 40) seen.add(c)
  for (const text of seen) {
    const m = /^(\d)\s*[-–:=.]\s*(\p{L}.*)$/u.exec(text)
    if (m && !out.has(plain(m[2]))) out.set(plain(m[2]), Number(m[1]))
  }
  return out
}

const treeSays = (use: string, level: number | undefined, tree: Tree) =>
  use === 'level'
    ? `level ${level} of the map`
    : use === 'id'
      ? 'the ID of each capability'
      : use === 'parent'
        ? 'the capability above it'
        : use === 'outline'
          ? 'the number of the level'
          : tree.levels.length > 1
            ? 'the name of each capability'
            : 'the name of each capability, without levels'
