import { columnKind, fromTable, slug } from '../model/table.js'
import type { KnownColumns, Row, TableNotes, TableOptions } from '../model/table.js'
import type { ColumnReading, Reading, ReadingPlan, SheetReading, SheetUse } from '../model/reading.js'
import { ModelError } from '../model/types.js'
import type { Issue, MeasureInput, ModelInput } from '../model/types.js'
import { plain } from '../model/words.js'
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
import { describe, finish, tellEmpty, tellIds, tellRows } from './tell.js'
import { treeOf } from './tree.js'
import type { Tree } from './tree.js'
import { headingOf } from './units.js'
import type { Sheet } from './xlsx.js'

export interface ReadOptions extends TableOptions, TableNotes {
  /** The name of the sheet with the capabilities. */
  sheet?: string
  /** The decisions of a person, such as those of the last month. */
  plan?: ReadingPlan
  /** The names of the sheets that Excel hides. */
  hidden?: readonly string[]
}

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
    const other =
      /applic|system|project|projekt|depend|afhæng|abhäng|link|vendor|lookup|^lists?$|read ?me|matrix|mapping/i.test(
        s.name,
      )
    const score = header.score + word - (other ? 6 : 0) + Math.min(4, Math.log2(lines + 1) / 2)
    if (!best || score > best.score) best = { name: s.name, score }
  }
  return best
}
/** The name of the sheet with the capabilities. A matrix names them too, but the list itself tells more about them. */
export function findSheet(sheets: readonly Sheet[]): string | undefined {
  const best = bestSheet(sheets)?.name
  const found = sheets.find((s) => s.name === best)
  const matrix = found && tableOf(found)
  if (!matrix || !matrixOf(matrix).length) return best
  const lists = sheets.filter((s) => {
    const other = s === found ? undefined : tableOf(s)
    return other && !matrixOf(other).length && namesAll(other, matrix)
  })
  return bestSheet(lists)?.name ?? best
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

/** Two sheets with the same columns. */
const sameColumns = (a: Table, b: Table) => {
  const own = new Set(a.names.map(plain))
  const same = b.names.filter((n) => own.has(plain(n))).length
  return same >= 2 && same >= Math.max(a.names.length, b.names.length) * 0.8
}

const own = <T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined

/**
 * Read all sheets of a workbook, or one table of text, as a model. It also tells what CapViz understood, and it asks
 * where a guess can be wrong.
 */
export function readSheets(given: readonly Sheet[], options: ReadOptions = {}) {
  const { sheet: wish, plan = {}, note, columns: hear, placed: _, ...rest } = options
  let [sheets, hidden] = [given, options.hidden ?? []]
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
  let main =
    sheets.find((s) => s.name === (wish ?? sheets.find((t) => useOf(t.name) === 'capabilities')?.name)) ??
    sheets.find((s) => s.name === findSheet(open.length ? open : sheets))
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

  // Sheets with the same columns are parts of one list, or versions of it.
  const parts: Table[] = []
  const versions: string[] = []
  const unread: string[] = []
  const firstOf = (t: Table) => {
    const x = Math.max(
      0,
      t.names.findIndex((n) => /^(id|ref|code|key|reference|capability ?id)$/i.test(n)),
    )
    return new Set(
      t.lines.map((l) => (x || l.cells[0] ? l.cells[x] : l.cells.filter(Boolean).slice(0, 3).join('\n'))),
    )
  }
  for (const s of sheets) {
    if (s === main || (useOf(s.name) !== undefined && useOf(s.name) !== 'capabilities')) continue
    const other = tableOf(s)
    if (!other?.lines.length || (!sameColumns(table, other) && useOf(s.name) !== 'capabilities')) continue
    const [mine, theirs] = [firstOf(table), firstOf(other)]
    const both = [...theirs].filter((k) => mine.has(k)).length
    if (both > Math.min(mine.size, theirs.size) * 0.5 && useOf(s.name) !== 'capabilities')
      versions.push(s.name)
    else parts.push(other)
  }
  if (versions.length && !wish) {
    const all = [main.name, ...versions]
    const chosen = ask.add(
      {
        id: 'sheets:versions',
        weight: 'ask',
        text: `${many(all.length, 'sheet')} have the same columns and the same capabilities: ${listed(all)}. CapViz reads one of them`,
        examples: all.map((n) => ({ from: n })),
        count: all.length,
        choices: all.map((n) => ({ id: slug(n), label: 'Read ' + n })),
      },
      slug(main.name),
    )
    const next = sheets.find((s) => slug(s.name) === chosen && all.includes(s.name))
    if (next && next !== main) {
      versions.splice(versions.indexOf(next.name), 1, main.name)
      main = next
      table = tableOf(next)!
    }
  }
  if (parts.length) {
    const all = [main.name, ...parts.map((p) => p.sheet.name)]
    const rows = parts.reduce((a, p) => a + p.lines.length, 0)
    const chosen = ask.add(
      {
        id: 'sheets:parts',
        weight: 'ask',
        text: `${many(all.length, 'sheet')} have the same columns, and different capabilities: ${listed(all)}`,
        examples: all.map((n) => ({ from: n })),
        count: all.length,
        choices: [
          { id: 'all', label: 'Read them as one list', gives: many(table.lines.length + rows, 'row') },
          { id: 'one', label: 'Read only ' + main.name, gives: many(table.lines.length, 'row') },
        ],
      },
      'all',
    )
    if (chosen === 'all') join(table, parts)
    else unread.push(...parts.splice(0).map((p) => p.sheet.name))
  }

  const issues: Issue[] = []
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

  const wishes = own(plan.columns, main.name)
  const rowCount = table.lines.length
  const { tree, totals } = treeOf({ table, ask, given: tableOptions, plan: wishes })
  const outline = new Outline(tree)
  const sum = (values: Numbers) => outline.sum(values)()
  const test = testOf(totals, table, outline)
  let words: Map<string, number> | undefined
  const others = sheets.filter(
    (s) => s !== main && !parts.some((p) => p.sheet === s) && ![...versions, ...unread].includes(s.name),
  )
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
  for (const n of [...tree.uses.keys(), 'Indent', 'Number in the name']) reader.keep(n)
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
      says: `more rows of the list on ${main.name}`,
    })
  for (const v of versions)
    readingsOfSheets.set(v, {
      name: v,
      use: 'skip',
      rows: rowsOn(v),
      says: `the same capabilities as on ${main.name}, so CapViz reads only one of the two`,
    })
  for (const u of unread)
    readingsOfSheets.set(u, {
      name: u,
      use: 'skip',
      rows: rowsOn(u),
      says: `not read. ${main.name} has the same columns`,
    })
  const joined = connect({
    model,
    sheets: others,
    plan,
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

/** Add the rows of other sheets to a table. Their columns can have another order. */
function join(table: Table, parts: readonly Table[]) {
  for (const p of parts)
    for (const n of p.names)
      if (!table.names.some((m) => plain(m) === plain(n))) {
        table.names.push(n)
        table.headings.push(p.headings[p.names.indexOf(n)])
        for (const l of table.lines) l.cells.push('')
      }
  // The sheet is the first level when its columns start at the second one: `Level 2`, `Level 3`.
  const upper = /^(?:l|level|lvl|niveau|ebene)\s*(\d)/i
  const first = table.names.flatMap((n) => upper.exec(n)?.[1] ?? []).sort()[0]
  const above =
    first !== undefined && Number(first) > 1 ? table.names[0].replace(/^.*$/, 'Level 1') : undefined
  const lines = [table, ...parts].flatMap((p) => {
    const order = table.names.map((n) => p.names.findIndex((m) => plain(m) === plain(n)))
    return p.lines.map((l) => ({
      ...l,
      at: order.map((x) => (x < 0 ? -1 : (l.at[x] ?? -1))),
      cells: order.map((x) => (x < 0 ? '' : (l.cells[x] ?? ''))),
    }))
  })
  if (above) {
    table.names.unshift(above)
    table.headings.unshift({ text: above, base: above, about: {} })
    for (const l of lines) {
      l.cells.unshift(l.sheet.name)
      l.at.unshift(-1)
    }
  }
  table.lines = lines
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
