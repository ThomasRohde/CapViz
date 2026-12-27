import type { ColumnReading } from '../model/reading.js'
import type { Issue } from '../model/types.js'
import { isEmpty } from './amounts.js'
import type { Column, Scope } from './columns.js'
import type { Table } from './grid.js'
import type { Numbers, Outline, testOf } from './outline.js'
import { cut, listed, many, number } from './questions.js'
import type { Questions } from './questions.js'
import type { Total } from './tree.js'

/** The facts about a column that do not depend on its use. */
export function describe(table: Table, x: number, sheet: string): Omit<ColumnReading, 'use' | 'says'> {
  const examples = new Set<string>()
  let filled = 0
  for (const { cells } of table.lines) {
    if (!cells[x] || isEmpty(cells[x])) continue
    filled++
    if (examples.size < 4) examples.add(cut(cells[x]))
  }
  return {
    sheet,
    name: table.names[x],
    filled: table.lines.length ? Math.round((filled / table.lines.length) * 1000) / 1000 : 0,
    examples: [...examples],
  }
}

/** Put the result of each column in its reading. */
export function finish(readings: ColumnReading[], columns: readonly Column[]) {
  const by = new Map(columns.map((c) => [c.name, c]))
  readings.forEach((r, i) => {
    const c = by.get(r.name)
    if (!c || r.use) return
    const role = c.list ? c.list.role : c.role
    readings[i] = {
      ...r,
      use: c.use,
      ...(role ? { role } : {}),
      ...(c.key ? { key: c.list?.id ?? c.key } : {}),
      ...(c.measure?.unit ? { unit: c.measure.unit } : {}),
      says: c.says,
    }
  })
}

/** What happened with rows that are not capabilities. */
export function tellRows({
  ask,
  table,
  totals,
  outline,
  columns,
  test,
  readTotal,
  rowCount,
  say,
}: {
  ask: Questions
  table: Table
  totals: readonly Total[]
  outline: Outline
  columns: readonly Column[]
  test: ReturnType<typeof testOf>
  readTotal: (text: string) => number | undefined
  rowCount: number
  say: (message: string) => void
}) {
  const sheet = table.sheet.name || undefined
  const sums = columns.filter((c) => c.use === 'number' && /^amount/.test(c.says))
  if (totals.length) {
    const wrong = sums.flatMap((c) =>
      test(c.x, c.values as Numbers, readTotal).wrong.map((w) => ({ ...w, column: c.key })),
    )
    const tested = sums.reduce((a, c) => a + test(c.x, c.values as Numbers, readTotal).all, 0)
    ask.add(
      {
        id: 'rows:total',
        sheet,
        weight: wrong.length ? 'ask' : 'tell',
        text:
          `${many(totals.length, 'row has a total', 'rows have totals')}, and ${totals.length === 1 ? 'is' : 'are'} not in the map` +
          (wrong.length
            ? `. ${many(wrong.length, 'total')} ${wrong.length === 1 ? 'does' : 'do'} not agree with the rows`
            : tested
              ? '. CapViz gets the same totals from the rows'
              : ''),
        examples: wrong.length
          ? wrong.slice(0, 5).map((w) => ({
              from: `${w.text}: ${number(w.says)}`,
              to: `${number(w.is)} from the rows`,
              where: 'Row ' + (w.row + 1),
            }))
          : totals.slice(0, 5).map((t) => ({ from: t.text, where: 'Row ' + (t.line.row + 1) })),
        count: totals.length,
        choices: [{ id: 'skip', label: 'Leave the totals out' }],
      },
      'skip',
    )
  }
  const nameless = table.lines.flatMap((l, i) =>
    outline.at(i) === undefined && l.cells.some(Boolean) ? [{ l, i }] : [],
  )
  if (nameless.length) {
    const lost = sums
      .map((c) => ({
        c,
        v: nameless.reduce((a, { i }) => a + ((c.values[i] as number | undefined) ?? 0), 0),
      }))
      .filter(({ v }) => v)
    ask.add(
      {
        id: 'rows:nameless',
        sheet,
        weight: lost.length ? 'ask' : 'tell',
        text:
          `${many(nameless.length, 'row has', 'rows have')} no name, and ${nameless.length === 1 ? 'is' : 'are'} not in the map` +
          (lost.length ? `. ${lost.map(({ c, v }) => `${cut(c.key)} loses ${number(v)}`).join(', ')}` : ''),
        examples: nameless.slice(0, 5).map(({ l }) => ({
          from: l.cells
            .filter(Boolean)
            .slice(0, 4)
            .map((c) => cut(c, 30))
            .join(' | '),
          where: 'Row ' + (l.row + 1),
        })),
        count: nameless.length,
        choices: [{ id: 'skip', label: 'Leave these rows out' }],
      },
      'skip',
    )
    if (lost.length)
      say(
        `${many(nameless.length, 'row has', 'rows have')} no name. CapViz leaves ${nameless.length === 1 ? 'it' : 'them'} out: row ${listed(nameless.map(({ l }) => String(l.row + 1)))}`,
      )
  }
  const errors = table.sheet.errors ?? []
  if (errors.length)
    ask.add(
      {
        id: 'cells:error',
        sheet,
        weight: 'tell',
        text: `${many(errors.length, 'cell has', 'cells have')} an error of Excel, and CapViz leaves ${errors.length === 1 ? 'it' : 'them'} empty`,
        examples: errors.slice(0, 5).map((e) => ({ from: e.text, where: 'Row ' + (e.row + 1) })),
        count: errors.length,
        choices: [{ id: 'empty', label: 'Leave them empty. To correct them, open the file in Excel' }],
      },
      'empty',
    )
  const hidden = new Set(table.sheet.hidden)
  const own = table.lines.filter((l) => l.sheet === table.sheet && hidden.has(l.row))
  if (own.length)
    ask.add(
      {
        id: 'rows:hidden',
        sheet,
        weight: 'tell',
        text: `Excel hides ${many(own.length, 'row')} of ${number(rowCount)}, for example with a filter. They are in the map`,
        examples: own.slice(0, 5).map((l) => ({
          from: cut(l.cells.filter(Boolean).slice(0, 3).join(' | ')),
          where: 'Row ' + (l.row + 1),
        })),
        count: own.length,
        choices: [{ id: 'read', label: 'Read the hidden rows too' }],
      },
      'read',
    )
  if (table.left.length)
    ask.add(
      {
        id: 'rows:notes',
        sheet,
        weight: 'tell',
        text: `${many(table.left.length, 'row is', 'rows are')} above or below the list, or ${table.left.length === 1 ? 'has' : 'have'} the headings again. CapViz does not read ${table.left.length === 1 ? 'it' : 'them'} as capabilities`,
        examples: table.left.slice(0, 5).map((r) => ({ from: cut(r.text), where: 'Row ' + (r.row + 1) })),
        count: table.left.length,
        choices: [{ id: 'skip', label: 'Leave them out' }],
      },
      'skip',
    )
}

/** Two rows with one ID and two names. A sheet that names this ID means only one of them. */
export function tellIds(ask: Questions, issues: readonly Issue[], outline: Outline, sheet: string) {
  const again = issues.filter((i) => i.code === 'duplicate-id' && i.id)
  if (!again.length) return
  const names = again.map((i) => cut(outline.places.get(i.id!)?.name ?? i.id!, 40))
  ask.add(
    {
      id: 'id:twice',
      sheet: sheet || undefined,
      weight: 'ask',
      text: `${many(again.length, 'row has', 'rows have')} an ID that an earlier row has: ${listed(names, 3)}. CapViz gives ${again.length === 1 ? 'it' : 'them'} a new ID`,
      examples: again.slice(0, 5).map((i, k) => ({ from: names[k], to: i.id! })),
      count: again.length,
      choices: [{ id: 'new', label: 'Use the new IDs. To correct them, open the file in Excel' }],
    },
    'new',
  )
}

/** One question about all cells that have a word where a number or a date stands. */
export function tellEmpty(ask: Questions, empty: Scope['empty'], sheet: string, prefix = '') {
  if (!empty.length) return
  const words = new Map<string, number>()
  for (const e of empty) words.set(e.text, (words.get(e.text) ?? 0) + e.count)
  const count = empty.reduce((a, e) => a + e.count, 0)
  const strange = empty.filter((e) => !isEmpty(e.text))
  const columns = [...new Set(empty.map((e) => e.column))]
  const first = strange.length ? strange : empty
  ask.add(
    {
      id: prefix + 'cells:empty',
      sheet: sheet || undefined,
      ...(columns.length === 1 ? { column: columns[0] } : {}),
      weight: strange.length ? 'ask' : 'tell',
      text: `${many(count, 'cell has', 'cells have')} a word where a value stands, such as ${listed([...new Set(first.map((e) => cut(e.text, 30)))], 3)}`,
      examples: [...first]
        .sort((a, b) => b.count - a.count)
        .slice(0, 6)
        .map((e) => ({ from: cut(e.text), to: 'empty', where: e.column })),
      count,
      choices: [{ id: 'empty', label: 'Leave these cells empty' }],
    },
    'empty',
  )
}
