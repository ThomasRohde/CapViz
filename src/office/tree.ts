import { alike, nameKey } from '../model/alike.js'
import type { ColumnUse, ReadingPlan } from '../model/reading.js'
import {
  blank,
  codeOf,
  columnKind,
  depthOf,
  detectColumns,
  fitBelow,
  fromTable,
  ident,
  mayBeLevel,
  sizeOf,
  slug,
  upper,
} from '../model/table.js'
import type { Row, TableOptions } from '../model/table.js'
import type { CapabilityInput } from '../model/types.js'
import { plain, put } from '../model/words.js'
import { oneLine } from './grid.js'
import type { Line, Table } from './grid.js'
import { cut, listed, many } from './questions.js'
import { lastAt, strayGroups } from './stray.js'
import type { Questions } from './questions.js'

/** The capabilities of a table, before their values. */
export interface Tree {
  options: TableOptions
  uses: Map<string, { use: ColumnUse; level?: number }>
  /** The rows with only the columns of the tree. `line` is the place in `table.lines`, or -1 for an added row. */
  rows: { line: number; row: Row; sheet?: string }[]
  /** For each line of the table, the id of its capability. */
  ids: (string | undefined)[]
  roots: readonly CapabilityInput[]
  /** The file gives the ids. */
  coded: boolean
  /** The ID in the file, when the name of the sheet is also in the id. */
  inFile?: ReadonlyMap<string, string>
  /** The number of capabilities on each level. */
  levels: number[]
}

const total =
  /^(?:grand |overall |sub[\s-]?)?(?:totals?|sum|gesamtsumme|gesamt|summe|zwischensumme|teilergebnis|i alt|samlet|hovedtotal|totalt)(?=$|[\s:.–-])[\s:.–-]*(?:for |of (?:the )?|für |af )?(.*)$/i
const totalAfter =
  /^(.*?)[\s:–-]+(?:grand )?(?:totals?|sub[\s-]?totals?|gesamt|gesamtergebnis|ergebnis|i alt)[\s:.]*$/i
const average = /^(?:average|mean|gennemsnit|durchschnitt|mittelwert|gesamtergebnis)s?:?$/i

/** What a total is about: the name after the word `Total`, or an empty text for all rows. */
export function totalOf(text: string): string | undefined {
  const t = oneLine(text)
  if (average.test(t)) return ''
  return total.exec(t)?.[1] ?? totalAfter.exec(t)?.[1]
}

/** The rows with a total. They are not capabilities, but their numbers are a good test. */
export interface Total {
  line: Line
  /** The name of the part, or an empty text. */
  about: string
  text: string
}

/** Take the rows with totals out of the table. A capability can also have such a name, as in `Total rewards`. */
function takeTotals(table: Table, names: readonly number[], id: number): Total[] {
  const out: Total[] = []
  let known: Set<string> | undefined
  const texts = () => {
    if (!known) {
      known = new Set()
      for (const { cells } of table.lines)
        for (const c of cells)
          if (c && c.length < 200 && !/^[\d.,\s%-]+$/.test(c) && totalOf(c) === undefined)
            known.add(plain(c))
      for (const h of table.headings) known.add(plain(h.base))
      for (const w of ['', 'all', 'cost', 'costs', 'amount', 'eur', 'fte', 'capabilities', 'budget'])
        known.add(w)
    }
    return known
  }
  const start =
    /tot|sum|gesamt|teilerg|ergebnis|i alt|samlet|average|mean|gennemsnit|durchschnitt|mittelwert/i
  // `Total Plan` names no part of the map. It is a total when it stands alone on the first level: no ID, and nothing
  // below it.
  const alone = (line: Line, y: number) => {
    const [top] = names
    const next = table.lines[y + 1]
    return (
      names.length > 1 &&
      (id < 0 || !line.cells[id]) &&
      (!next || !!next.cells[top]) &&
      table.lines.every((l) => l === line || l.cells[top] !== line.cells[top])
    )
  }
  table.lines = table.lines.filter((line, y) => {
    const last = names.filter((x) => line.cells[x]).pop()
    const cells = last === undefined ? line.cells.filter((c, x) => c && x !== id) : [line.cells[last]]
    for (const text of cells) {
      if (!start.test(text)) continue
      const about = totalOf(text)
      if (about === undefined) continue
      if (!texts().has(plain(about))) {
        if (last === undefined || last !== names[0] || !alone(line, y)) continue
        out.push({ line, about: '', text: oneLine(text) })
        return false
      }
      // A row with an ID of its own and a name such as `Total payments` is a capability.
      if (last !== undefined && about && id >= 0 && line.cells[id]) continue
      out.push({ line, about: oneLine(about), text: oneLine(text) })
      return false
    }
    return true
  })
  return out
}

const code = /^((?:[A-Z]{1,4}[-.]?)?\d+(?:\.\d+)*)[.):]?\s*[-–:]?\s+(?=\S*\p{L})(.+)$/u

/** The value of a column when most of its cells are numbers, and the text in the other case. */
function quick(table: Table): Row[] {
  const numbers = table.names.map((_, x) => {
    let [n, all] = [0, 0]
    for (const { cells } of table.lines)
      if (cells[x]) {
        // Beside `1.10.2`, `1.10` is a code too, and not the number 1.1.
        if (/^\d+(\.\d+){2,}$/.test(cells[x])) return false
        all++
        if (!Number.isNaN(Number(cells[x]))) n++
      }
    return n > all / 2
  })
  return table.lines.map(({ cells }) =>
    Object.fromEntries(
      table.names.map((n, x) => [n, cells[x] ? (numbers[x] ? Number(cells[x]) : cells[x]) : undefined]),
    ),
  )
}

/** The columns of the tree that a person chose. */
function planned(
  table: Table,
  plan: NonNullable<ReadingPlan['columns']>[string] | undefined,
  above: string | undefined,
) {
  if (!plan) return undefined
  const own = table.names.filter((n) => n !== above && Object.hasOwn(plan, n))
  const of = (use: ColumnUse) => own.find((n) => plan[n].use === use)
  const levels = own
    .filter((n) => plan[n].use === 'level')
    .sort((a, b) => (plan[a].level ?? 0) - (plan[b].level ?? 0))
  const [id, name] = [of('id'), of('name')]
  if (levels.length) return { id, levels }
  if (!name) return undefined
  const [parent, outline] = [of('parent'), of('outline')]
  if (parent) return { id, parent, label: name }
  if (id && isCoded(table, table.names.indexOf(id))) return { id, label: name, coded: true }
  return outline ? { id, label: name, outline } : { id, levels: [name] }
}

/** True when most codes with an upper part, such as `1.2`, have that part in the list. */
function isCoded(table: Table, x: number) {
  const codes = new Set(table.lines.map((l) => codeOf(l.cells[x])).filter(Boolean))
  const deep = [...codes].filter(upper)
  return deep.length > 0 && deep.filter((c) => codes.has(upper(c))).length > deep.length / 2
}

const levelWord =
  /^(level|lvl|depth|tier|capabilitylevel|hierarchylevel|levelnumber|levelno|outlinelevel|niveau|ebene|nivå)$/

/**
 * A column `Level` can be the place in the tree, or a rating from 1 to 5. In a tree, no row jumps over a level. When
 * only some rows do it, a person must tell which one it is.
 */
function levelColumn(
  table: Table,
  options: TableOptions,
  ask: Questions,
  sheet: string | undefined,
  plan: NonNullable<ReadingPlan['columns']>[string] | undefined,
): TableOptions {
  const label = options.label ?? options.levels?.[0]
  if (options.parent || options.outline || options.coded || !label || (options.levels?.length ?? 1) > 1)
    return options
  const x = table.headings.findIndex((h) => levelWord.test(plain(h.base)))
  if (x < 0 || (plan && Object.hasOwn(plan, table.names[x]))) return options
  const depths = table.lines.map((l) => depthOf(l.cells[x])).filter((d) => !Number.isNaN(d))
  const wrong = depths.filter((d, i) => d < depths[0] || (i > 0 && d > depths[i - 1] + 1)).length
  const deep = new Set(depths).size
  if (depths.length < table.lines.length * 0.9 || deep < 2 || wrong > depths.length * 0.25) return options
  const chosen = ask.add(
    {
      id: 'level:use',
      sheet,
      column: table.names[x],
      weight: 'ask',
      text: `${cut(table.names[x])} can be the level in the map, or a value such as a maturity. ${many(wrong, 'row jumps', 'rows jump')} over a level`,
      examples: table.lines
        .slice(0, 4)
        .map((l) => ({ from: cut(l.cells[table.names.indexOf(label)]), to: 'Level ' + l.cells[x] })),
      count: depths.length,
      choices: [
        { id: 'tree', label: 'It is the level in the map', gives: many(deep, 'level') },
        { id: 'value', label: 'It is a value of each capability', gives: '1 level' },
      ],
    },
    wrong <= Math.max(1, depths.length * 0.1) ? 'tree' : 'value',
  )
  return chosen === 'tree' ? { id: options.id, label, outline: table.names[x] } : options
}

/** Ask about the levels that CapViz found from the values, because their headings do not tell it. */
function askLevels(
  table: Table,
  options: TableOptions,
  ask: Questions,
  sheet: string | undefined,
  above: readonly string[],
): TableOptions {
  const { levels } = options
  if (!levels?.length || options.parent || options.outline || options.coded) return options
  const rows = quick(table)
  const gives = (list: readonly string[]) => {
    const all = [...above, ...list]
    return `${many(sizeOf(rows, all), 'capability', 'capabilities')} on ${many(all.length, 'level')}`
  }
  const heads = (list: readonly string[]) =>
    listed(
      list.map((n) => cut(n, 30)),
      6,
    )
  const named = levels.filter((n) => columnKind(n) === 'level')
  const next = table.names[table.names.indexOf(levels.at(-1)!) + 1]
  const words = (n: string) =>
    [...new Set(table.lines.flatMap((l) => l.cells[table.names.indexOf(n)] || []))].slice(0, 3)
  if (named.length === levels.length) {
    // Names that come back in different places can be a level, but also persons or places.
    if (!next || columnKind(next) || fitBelow(rows, levels, next) !== 'maybe') return options
    const chosen = ask.add(
      {
        id: 'level:next',
        sheet,
        column: next,
        weight: 'ask',
        text: `${cut(next)} can be one more level, or a value. The same words stand below different capabilities, such as "${cut(words(next)[0])}"`,
        examples: words(next).map((from) => ({ from: cut(from) })),
        count: table.lines.filter((l) => l.cells[table.names.indexOf(next)]).length,
        choices: [
          { id: 'value', label: 'It is a value of each capability', gives: gives(levels) },
          {
            id: 'level',
            label: `It is level ${above.length + levels.length + 1}`,
            gives: gives([...levels, next]),
          },
        ],
      },
      'value',
    )
    return chosen === 'level' ? { ...options, levels: [...levels, next] } : options
  }
  const unknown = levels.filter((n) => !named.includes(n))
  // Below a level with a known heading, names that each stand in one place are a level too.
  const sure =
    named.length > 0 &&
    unknown.length === 1 &&
    levels.at(-1) === unknown[0] &&
    fitBelow(rows, named, unknown[0]) === 'sure'
  // Other ways to read the same columns: without the last one, without the first one, and with one more.
  const free = table.names.slice(table.names.indexOf(levels.at(-1)!) + 1).find((n) => mayBeLevel(rows, n))
  const ways = [levels, levels.slice(0, -1)]
  if (!sure) ways.push(levels.slice(1), ...(free ? [[...levels, free]] : []))
  for (let i = ways.length - 1; i >= 0; i--)
    if (!ways[i].length || ways.findIndex((w) => w.join('\n') === ways[i].join('\n')) < i) ways.splice(i, 1)
  if (ways.length < 2) return options
  const way = (w: readonly string[]) => slug(w.join(' '))
  const chosen = ask.add(
    {
      id: 'level:which',
      sheet,
      column: unknown[0],
      weight: sure || (!table.named && !free) ? 'tell' : 'ask',
      text:
        (table.named
          ? `CapViz does not know the ${unknown.length === 1 ? 'heading' : 'headings'} ${heads(unknown)}`
          : 'The columns have no headings') +
        '. CapViz reads ' +
        (levels.length === 1
          ? heads(levels) + ' as the names of the capabilities'
          : sure
            ? `it as level ${above.length + levels.length}`
            : heads(levels) + ' as the levels of the map'),
      examples: levels.map((n) => ({ from: cut(n, 30), to: listed(words(n).map((w) => cut(w, 30))) })),
      count: levels.length,
      choices: ways.map((w) => ({
        id: way(w),
        label:
          'The levels are ' +
          listed(
            w.map((n) => cut(n, 30)),
            6,
          ),
        gives: gives(w),
      })),
    },
    way(levels),
  )
  return { ...options, levels: ways.find((w) => way(w) === chosen) ?? levels }
}

/** The paths in the cells with the names, when most of them have the same sign between two names. */
function pathsIn(
  table: Table,
  x: number,
  ask: Questions,
  sheet: string | undefined,
): string[][] | undefined {
  const cells = table.lines.map((l) => l.cells[x])
  const sign = [/\s+\/\s+/, /\s*[>›»→\\|]\s*/].find(
    (s) => cells.filter((c) => s.test(c)).length > cells.length * 0.6,
  )
  if (!sign) return undefined
  const paths = cells.map((c) => c.split(sign).filter(Boolean))
  // The first names of a path come back in other rows.
  if (new Set(paths.map((p) => p[0])).size > paths.length * 0.7 || paths.some((p) => p.length > 12))
    return undefined
  const chosen = ask.add(
    {
      id: 'name:path',
      sheet,
      column: table.names[x],
      weight: 'tell',
      text: `The names have the levels above them, such as "${cut(cells.find((c) => sign.test(c))!)}"`,
      examples: cells.slice(0, 3).map((c, i) => ({ from: cut(c), to: paths[i].at(-1) })),
      count: cells.length,
      choices: [
        { id: 'levels', label: 'Use each part as a level' },
        { id: 'name', label: 'Read all of it as one name' },
      ],
    },
    'levels',
  )
  return chosen === 'levels' ? paths : undefined
}

/** The level of each row from how far its name stands to the right. */
function stepsOf(widths: readonly number[]): number[] {
  const open: number[] = []
  return widths.map((w) => {
    while (open.length && open.at(-1)! >= w) open.pop()
    open.push(w)
    return open.length
  })
}

export interface TreeSource {
  table: Table
  ask: Questions
  /** The columns that a program gives. */
  given: TableOptions
  plan?: NonNullable<ReadingPlan['columns']>[string]
  /** The column with the names of the sheets, when each sheet is a level above its rows. */
  above?: string
}

/** Find the tree of a table, and repair what Excel or a person broke in it. */
export function treeOf({ table, ask, given, plan, above: wish }: TreeSource): {
  tree: Tree
  totals: Total[]
} {
  const sheet = table.sheet.name || undefined
  // A person can also use the names of the sheets as a value.
  const other = wish !== undefined && !!plan && Object.hasOwn(plan, wish) && plan[wish].use !== 'level'
  const above = other ? undefined : wish
  const own = given.levels || given.parent || given.outline || given.coded
  const find = (): TableOptions => {
    if (own) return given
    const wish = planned(table, plan, above)
    if (wish) return { ...wish, ...given }
    // A column that the person gave another use is not a part of the tree.
    const hidden = new Set(
      table.names.filter(
        (n) =>
          n === above ||
          (plan &&
            Object.hasOwn(plan, n) &&
            !['id', 'parent', 'outline', 'level', 'name'].includes(plan[n].use)),
      ),
    )
    const rows = quick(table)
    const seen = hidden.size
      ? rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !hidden.has(k))))
      : rows
    let found = { ...detectColumns(seen), ...given }
    // The codes of each sheet can start again with 1, so only the rows of one sheet show that they are the tree.
    if (above) {
      const alone = detectColumns(seen.filter((_, y) => table.lines[y].sheet === table.sheet))
      if (alone.coded) found = alone
    }
    const wanted = plan && table.names.find((n) => Object.hasOwn(plan, n) && plan[n].use === 'id')
    if (wanted) return { ...found, id: wanted }
    // `Nr.` is an ID when it has the place in the tree, such as 1.2. The number of a row changes each month.
    const number = table.headings.findIndex(
      (h, x) => ident.test(h.base) && !hidden.has(table.names[x]) && isCoded(table, x),
    )
    return found.id || number < 0 ? found : { ...found, id: table.names[number] }
  }
  let options = find()
  const at = (name: string | undefined) => (name === undefined ? -1 : table.names.indexOf(name))
  const nameColumns = () =>
    (options.levels ?? (options.label ? [options.label] : [])).map(at).filter((x) => x >= 0)
  const before = table.lines.length
  const totals = takeTotals(table, nameColumns(), at(options.id))
  if (totals.length && before !== table.lines.length && !own && table.lines.length) options = find()
  options = levelColumn(table, options, ask, sheet, plan)
  // The name of a sheet stands in its first row, as the name of a group does.
  const top = at(above)
  if (above)
    table.lines.forEach((l, y, all) => (l.cells[top] = all[y - 1]?.sheet === l.sheet ? '' : l.sheet.name))
  if (!own && !planned(table, plan, above))
    options = askLevels(table, options, ask, sheet, above ? [above] : [])

  const uses: Tree['uses'] = new Map()
  const columns = nameColumns()
  const id = at(options.id)
  const parent = at(options.parent)
  const flat = !options.parent && !options.outline && !options.coded && columns.length === 1
  if (options.levels && columns.length > 1)
    options.levels.forEach((n, i) => uses.set(n, { use: 'level', level: i + (above ? 2 : 1) }))
  else for (const x of columns) uses.set(table.names[x], { use: 'name' })
  if (id >= 0) uses.set(options.id!, { use: 'id' })
  if (parent >= 0) uses.set(options.parent!, { use: 'parent' })
  if (options.outline) uses.set(options.outline, { use: 'outline' })
  if (above) uses.set(above, { use: 'level', level: 1 })

  for (const { cells } of table.lines)
    for (const x of columns) {
      const text = oneLine(cells[x])
      // `n/a` and `-` stand for a level that a branch does not have.
      cells[x] = columns.length > 1 && blank.test(text) ? '' : text
    }
  for (const x of [id, parent])
    if (x >= 0) for (const { cells } of table.lines) cells[x] = oneLine(cells[x])

  /** The IDs, when they are not in a column of their own. */
  let codes: (string | undefined)[] | undefined
  if (id < 0 && parent < 0 && !options.outline) {
    const all = new Map<string, string>()
    let [good, bad] = [0, 0]
    for (const { cells } of table.lines)
      for (const x of columns) {
        const text = cells[x]
        if (!text) continue
        const m = code.exec(text)
        if (m && (all.get(m[1]) ?? m[2]) === m[2]) good++
        else bad++
        if (m) all.set(m[1], m[2])
      }
    const deep = [...all.keys()].filter((c) => upper(c))
    if (all.size > 2 && good >= 9 * bad && deep.length) {
      const [first] = [...all]
      const chosen = ask.add(
        {
          id: 'name:code',
          sheet,
          weight: 'tell',
          text: `The names start with a number, such as "${cut(first[0] + ' ' + first[1])}". CapViz uses it as the ID`,
          examples: [...all].slice(0, 3).map(([c, n]) => ({ from: c + ' ' + n, to: n })),
          count: all.size,
          choices: [
            { id: 'id', label: 'Use the number as the ID, and take it out of the name' },
            { id: 'name', label: 'Keep the number in the name' },
          ],
        },
        'id',
      )
      if (chosen === 'id') {
        codes = table.lines.map(({ cells }) => {
          let own: string | undefined
          for (const x of columns) {
            const m = code.exec(cells[x])
            if (!m) continue
            cells[x] = m[2]
            own = m[1]
          }
          return own
        })
        if (flat) options = { label: options.levels?.[0] ?? options.label, coded: true }
      }
    }
  }
  if (id >= 0) repairIds(table, id, ask, sheet)

  /** The level of each row, when no column has it. */
  let steps: number[] | undefined
  if (flat && !codes) {
    const at = (list: Record<number, number> | undefined, l: Line) => list?.[l.row] ?? 0
    for (const [key, words] of [
      ['indents', 'The spaces before the names'],
      ['outline', 'The groups at the left side of Excel'],
    ] as const) {
      const widths = table.lines.map((l) => at(l.sheet[key], l))
      const least = widths.reduce((a, b) => Math.min(a, b), Infinity)
      if (widths.filter((w) => w > least).length < Math.max(2, widths.length * 0.1)) continue
      const own = stepsOf(widths)
      const deep = own.reduce((a, b) => Math.max(a, b), 0)
      const chosen = ask.add(
        {
          id: 'tree:' + key,
          sheet,
          weight: 'tell',
          text: `${words} give the levels. CapViz finds ${many(deep, 'level')}`,
          examples: table.lines
            .slice(0, 4)
            .map((l, i) => ({ from: cut(l.cells[columns[0]]), to: 'Level ' + own[i] })),
          count: table.lines.length,
          choices: [
            { id: 'levels', label: 'Use them as levels', gives: many(deep, 'level') },
            { id: 'flat', label: 'Read a list without levels', gives: '1 level' },
          ],
        },
        'levels',
      )
      if (chosen === 'levels') {
        steps = own
        options = { id: options.id, label: options.levels?.[0] ?? options.label, outline: 'Indent' }
      }
      break
    }
  }
  /** The names of a path in one cell: `Payments / Cards`. */
  let path: string[][] | undefined
  if (flat && !codes && !steps) {
    path = pathsIn(table, columns[0], ask, sheet)
    if (path) {
      const deep = path.reduce((a, p) => Math.max(a, p.length), 0)
      options = { id: options.id, levels: Array.from({ length: deep }, (_, i) => 'Path ' + (i + 1)) }
    }
  }
  if (options.levels && columns.length > 1) {
    const all = above ? [top, ...columns] : columns
    if (id >= 0) strayGroups(table, columns, id, ask, sheet)
    sameNames(table, all, id, ask, sheet)
  }

  // The rows for the tree.
  const label = columns[0]
  if (codes) options = { ...options, id: 'Number in the name' }
  const rows: Tree['rows'] = []
  const seen = new Set<string>()
  table.lines.forEach(({ cells }, line) => {
    const row: Row = {}
    for (const x of columns) row[table.names[x]] = cells[x] || undefined
    if (path) options.levels!.forEach((n, i) => (row[n] = path[line][i]))
    if (id >= 0) row[options.id!] = cells[id] || undefined
    if (codes) row[options.id!] = codes[line]
    if (parent >= 0) row[options.parent!] = cells[parent] || undefined
    if (steps) row.Indent = steps[line]
    else if (options.outline) row[options.outline] = cells[at(options.outline)] || undefined
    rows.push({ line, row })
  })
  if (codes && options.levels)
    rows.splice(0, rows.length, ...withUpperRows(rows, table, columns, options, seen))
  if (parent >= 0) knownParents(rows, table, label, options, ask, sheet)
  if (options.outline && !steps) unevenLevels(rows, options, ask, sheet)
  const coded = !!options.id
  let inFile: Tree['inFile']
  if (above) {
    ;({ options, inFile } = underSheets(rows, table, options, above))
    for (const l of table.lines) l.cells[top] = l.sheet.name
  }

  const ids: Tree['ids'] = table.lines.map(() => undefined)
  const placed = (found: readonly (string | undefined)[]) =>
    found.forEach((own, i) => {
      if (rows[i].line >= 0) ids[rows[i].line] = own
    })
  const model = fromTable(
    rows.map((r) => r.row),
    { ...options, note: () => undefined, placed },
  )
  const levels: number[] = []
  for (let row = model.roots ?? []; row.length; row = row.flatMap((r) => r.children ?? []))
    levels.push(row.length)
  const all = levels.reduce((a, n) => a + n, 0)
  if (levels.length === 1 && all > 5)
    ask.add(
      {
        id: 'tree:flat',
        sheet,
        weight: 'tell',
        text: `CapViz found no levels, so ${many(all, 'capability is', 'capabilities are')} on 1 level`,
        examples: (model.roots ?? []).slice(0, 3).map((r) => ({ from: r.name })),
        count: all,
        choices: [{ id: 'flat', label: 'Read a list without levels' }],
      },
      'flat',
    )
  return {
    tree: {
      options,
      uses,
      rows,
      ids,
      roots: model.roots ?? [],
      coded,
      inFile,
      levels,
    },
    totals,
  }
}

/** The names that CapViz gives to columns of its own. */
export const ownColumns = ['Indent', 'Number in the name', 'Place below the sheet']

/**
 * Put the rows of each sheet below the name of the sheet. The numbers of each sheet can start again with 1. Then the
 * name of the sheet is a part of each ID, and `inFile` has the ID of the file.
 */
function underSheets(
  rows: Tree['rows'],
  table: Table,
  options: TableOptions,
  above: string,
): { options: TableOptions; inFile: Map<string, string> } {
  const sheets = new Map<string, Tree['rows']>()
  // A row that CapViz added belongs to the sheet of the next row.
  let next = ''
  for (let i = rows.length - 1; i >= 0; i--)
    next = rows[i].sheet = rows[i].sheet ?? table.lines[rows[i].line]?.sheet.name ?? next
  for (const r of rows) put(sheets, r.sheet!, r)
  const { id, parent, outline, coded } = options
  const text = (v: Row[string]) => (v === undefined ? undefined : String(v))
  const idsOf = (own: Tree['rows']) => new Set(id ? own.flatMap(({ row }) => text(row[id]) ?? []) : [])
  const all = [...sheets.values()].map(idsOf)
  const ids = new Set(all.flatMap((own) => [...own]))
  const again = ids.size < all.reduce((a, own) => a + own.size, 0)
  const inFile = new Map<string, string>()
  const flat = !parent && !outline && !coded
  const label = options.label ?? options.levels![0]
  const levels = options.levels ?? [label]
  const [key, up] = [id ?? ownColumns[1], parent ?? ownColumns[2]]
  const taken = new Set([...ids, ...rows.map(({ row }) => slug(String(row[label] ?? '')))])
  rows.length = 0
  for (const [sheet, own] of sheets) {
    const known = new Map<string, string>()
    if (id)
      for (const { row } of own) {
        const code = text(row[id])
        if (code === undefined) continue
        const mine = again ? slug(sheet) + '-' + code : code
        if (again) inFile.set(mine, code)
        known.set(coded ? codeOf(code) : code, mine)
        row[id] = mine
        // The parent in the codes: `1` for `1.2`.
        if (coded) row[up] = codeOf(code)
      }
    if (flat) {
      // The next rows get the name from the row above them, as with the name of a group.
      const first = own.find(({ row }) => levels.some((n) => row[n] !== undefined))
      if (first) first.row[above] = sheet
    } else if (outline) {
      for (const { row } of own) row[outline] = (depthOf(row[outline]) || 1) + 1
      own.unshift({ line: -1, row: { [label]: sheet, [outline]: 1 } })
    } else {
      let mine = slug(sheet)
      while (taken.has(mine)) mine += '-sheet'
      taken.add(mine)
      for (const { row } of own) {
        let p = text(row[up])
        if (coded)
          do p = upper(p ?? '')
          while (p && !known.has(p))
        row[up] = p ? (known.get(p) ?? p) : mine
      }
      own.unshift({ line: -1, row: { [label]: sheet, [key]: mine } })
    }
    rows.push(...own)
  }
  if (flat) return { options: { ...options, levels: [above, ...levels] }, inFile }
  return { options: outline ? options : { id: key, label, parent: up }, inFile }
}

/** With `1 Payments | 1.1 Cards` in one row, the upper names have an ID too. Each of them gets a row of its own. */
function withUpperRows(
  rows: Tree['rows'],
  table: Table,
  columns: readonly number[],
  options: TableOptions,
  seen: Set<string>,
): Tree['rows'] {
  const out: Tree['rows'] = []
  const names = columns.map((x) => table.names[x])
  for (const r of rows) {
    const own = r.row[options.id!]
    const deepest = lastAt(names, (n) => !!r.row[n])
    const parts = typeof own === 'string' ? own : ''
    for (let i = 0; i < deepest; i++) {
      // The code of an upper name is the first part of the code of the row.
      let above = parts
      for (let k = i; k < deepest; k++) above = upper(above)
      if (!above || !r.row[names[i]]) continue
      const key = above + '\n' + String(r.row[names[i]])
      if (seen.has(key)) continue
      seen.add(key)
      out.push({
        line: -1,
        row: {
          ...Object.fromEntries(names.map((n, k) => [n, k <= i ? r.row[n] : undefined])),
          [options.id!]: above,
        },
      })
    }
    if (parts && deepest >= 0) seen.add(parts + '\n' + String(r.row[names[deepest]]))
    out.push(r)
  }
  return out
}

/** Excel makes `1.1` of `1.10`, and a date of `1.2`. The IDs around it tell what it was. */
function repairIds(table: Table, x: number, ask: Questions, sheet: string | undefined) {
  const { lines } = table
  const like = lines.filter((l) => /^\d+(\.\d+)*$/.test(l.cells[x])).length
  if (like < lines.length / 2) return
  const seen = new Set<string>()
  const last = new Map<string, number>()
  const fixes: { line: Line; to: string }[] = []
  let dates = 0
  for (const line of lines) {
    let own = line.cells[x]
    if (!own) continue
    const date = /^\d{4}-(\d\d)-(\d\d)$/.exec(own)
    let to: string | undefined
    if (date) {
      const [a, b] = [Number(date[2]), Number(date[1])]
      to =
        last.get(String(b)) !== undefined && last.get(String(a)) === undefined ? b + '.' + a : a + '.' + b
      dates++
    } else {
      const m = /^(\d+)\.(\d+)$/.exec(own)
      // The row after 1.9 has 1.1 for the second time, so it was 1.10.
      if (m && seen.has(own) && last.get(m[1]) === Number(m[2]) * 10 - 1) to = own + '0'
    }
    if (to && !seen.has(to)) {
      fixes.push({ line, to })
      own = to
    }
    seen.add(own)
    const cut = own.lastIndexOf('.')
    if (cut > 0) last.set(own.slice(0, cut), Number(own.slice(cut + 1)))
    else last.set('', Number(own))
  }
  if (!fixes.length) return
  const chosen = ask.add(
    {
      id: 'id:zero',
      sheet,
      column: table.names[x],
      weight: 'ask',
      text:
        `Excel changed ${many(fixes.length, 'ID')}: ` +
        (dates
          ? 'it made a date of a number such as 1.2'
          : 'it removed the 0 at the end of a number such as 1.10'),
      examples: fixes
        .slice(0, 5)
        .map(({ line, to }) => ({ from: line.cells[x], to, where: 'Row ' + (line.row + 1) })),
      count: fixes.length,
      choices: [
        { id: 'repair', label: `Repair them: ${fixes[0].line.cells[x]} is ${fixes[0].to}` },
        { id: 'as-is', label: 'Keep them as they are in the file' },
      ],
    },
    'repair',
  )
  if (chosen === 'repair') for (const { line, to } of fixes) line.cells[x] = to
}

/** `Payments` and `payments ` in the same place are one capability. The most usual form stays. */
function sameNames(
  table: Table,
  columns: readonly number[],
  id: number,
  ask: Questions,
  sheet: string | undefined,
) {
  const memory = new Map<string, string>()
  const key = (name: string) => {
    let k = memory.get(name)
    if (k === undefined) memory.set(name, (k = nameKey(name) || name))
    return k
  }
  const forms = new Map<string, Map<string, { count: number; ids: Set<string> }>>()
  const each = (visit: (line: Line, x: number, place: string, name: string, own: boolean) => void) => {
    let last: string[] = []
    for (const line of table.lines) {
      const deepest = lastAt(columns, (x) => !!line.cells[x])
      if (deepest < 0) continue
      const first = columns.findIndex((x) => line.cells[x])
      const path = last.slice(0, first)
      for (let i = first; i <= deepest; i++) {
        const name = line.cells[columns[i]]
        path[i] = name ? key(name) : ''
        if (name) visit(line, columns[i], path.slice(0, i + 1).join('\n'), name, i === deepest)
      }
      last = path
    }
  }
  let twice = false
  each((line, _, place, name, own) => {
    const all = forms.get(place) ?? new Map<string, { count: number; ids: Set<string> }>()
    forms.set(place, all)
    const form = all.get(name) ?? { count: 0, ids: new Set<string>() }
    form.count++
    if (own && id >= 0 && line.cells[id]) form.ids.add(line.cells[id])
    all.set(name, form)
    twice ||= all.size > 1
  })
  if (!twice) return
  const best = new Map<string, string>()
  const found: { from: string; to: string; count: number }[] = []
  for (const [place, all] of forms) {
    if (all.size < 2) continue
    // Two rows with their own IDs are two capabilities.
    if (new Set([...all.values()].flatMap((f) => [...f.ids])).size > 1) continue
    const [[to], ...rest] = [...all].sort((a, b) => b[1].count - a[1].count)
    best.set(place, to)
    for (const [from, { count }] of rest) found.push({ from, to, count })
  }
  if (!found.length) return
  const count = found.reduce((a, f) => a + f.count, 0)
  const chosen = ask.add(
    {
      id: 'name:same',
      sheet,
      weight: 'tell',
      text: `${many(found.length, 'name has', 'names have')} more than one form, such as ${listed(
        found.slice(0, 1).flatMap((f) => [f.to, f.from]),
      )}. CapViz reads them as one`,
      examples: found.slice(0, 5).map(({ from, to }) => ({ from, to })),
      count,
      choices: [
        { id: 'one', label: 'Read them as one capability' },
        { id: 'keep', label: 'Keep each form as its own capability' },
      ],
    },
    'one',
  )
  if (chosen === 'one')
    each((line, x, place) => {
      const to = best.get(place)
      if (to !== undefined) line.cells[x] = to
    })
}

/** Rows with a parent that is not in the table. */
function knownParents(
  rows: Tree['rows'],
  table: Table,
  label: number,
  options: TableOptions,
  ask: Questions,
  sheet: string | undefined,
) {
  const [name, up] = [table.names[label], options.parent!]
  const ids = new Set(options.id ? rows.map((r) => String(r.row[options.id!] ?? '')) : [])
  const names = new Set(rows.map((r) => String(r.row[name] ?? '')))
  const keys = new Map([...names].map((n) => [nameKey(n), n]))
  const lost = new Map<string, Tree['rows']>()
  for (const r of rows) {
    const p = r.row[up]
    if (p === undefined) continue
    const text = String(p)
    if (ids.has(text) || names.has(text)) continue
    if (blank.test(text)) {
      r.row[up] = undefined
      continue
    }
    const same = keys.get(nameKey(text))
    if (same) r.row[up] = same
    else put(lost, text, r)
  }
  if (!lost.size) return
  const near = new Map(
    [...lost.keys()].slice(0, 50).flatMap((p) => {
      const [best] = [...names].map((n) => ({ n, s: alike(n, p) })).sort((a, b) => b.s - a.s)
      return best && best.s >= 0.85 ? [[p, best.n] as const] : []
    }),
  )
  const count = [...lost.values()].reduce((a, r) => a + r.length, 0)
  const all = near.size === lost.size
  const chosen = ask.add(
    {
      id: 'parent:missing',
      sheet,
      column: up,
      weight: 'ask',
      text: `${many(count, 'row has', 'rows have')} a parent that is not in the list: ${listed(
        [...lost.keys()].map((p) => cut(p, 40)),
        3,
      )}`,
      examples: [...lost]
        .slice(0, 5)
        .map(([p, r]) => ({ from: p, to: near.get(p), where: String(r[0].row[name] ?? '') })),
      count,
      choices: [
        ...(near.size ? [{ id: 'near', label: 'Use the parent with nearly the same name' }] : []),
        { id: 'add', label: 'Add the parent as a capability at the top level' },
        { id: 'top', label: 'Put these rows at the top level' },
      ],
    },
    all ? 'near' : 'add',
  )
  for (const [p, found] of lost) {
    const to = chosen === 'near' ? near.get(p) : undefined
    if (to || chosen === 'top') for (const r of found) r.row[up] = to
    else
      rows.unshift({
        line: -1,
        row: { [name]: p, ...(options.id ? { [options.id]: p } : {}) },
        sheet: table.lines[found[0].line]?.sheet.name,
      })
  }
}

/** A level that is empty, or that jumps over another one. */
function unevenLevels(
  rows: Tree['rows'],
  options: TableOptions,
  ask: Questions,
  sheet: string | undefined,
) {
  const outline = options.outline!
  const found: { row: Row; from: string; to: number }[] = []
  // A part of a list can start at level 2.
  const depths = rows.map(({ row }) => depthOf(row[outline])).filter((d) => !Number.isNaN(d))
  let before = depths.reduce((a, d) => Math.min(a, d), depths[0] ?? 1) - 1
  for (const { row } of rows) {
    const depth = depthOf(row[outline])
    const to = Number.isNaN(depth) ? Math.max(1, before) : Math.min(depth, before + 1)
    if (depth !== to) found.push({ row, from: String(row[outline] ?? '(empty)'), to })
    before = to
  }
  if (!found.length) return
  ask.add(
    {
      id: 'level:step',
      sheet,
      column: outline,
      weight: 'ask',
      text: `${many(found.length, 'row has', 'rows have')} a level that does not follow the row above`,
      examples: found.slice(0, 5).map((f) => ({
        from: 'Level ' + f.from,
        to: 'Level ' + f.to,
        where: String(f.row[options.label!] ?? ''),
      })),
      count: found.length,
      choices: [{ id: 'above', label: 'Put the row below the nearest row with a higher level' }],
    },
    'above',
  )
  for (const f of found) f.row[outline] = f.to
}
