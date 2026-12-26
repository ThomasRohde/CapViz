import { dateAbove } from '../model/dates.js'
import { columnKind, isHeading, looksLikeData } from '../model/table.js'
import { guessRole } from '../model/roles.js'
import { ModelError } from '../model/types.js'
import { headingOf } from '../model/units.js'
import type { Heading } from '../model/units.js'
import type { Cell } from './amounts.js'
import type { Sheet } from './xlsx.js'

/** The most rows and columns that CapViz reads. A cell far away from the list is an accident. */
export const most = { rows: 100000, columns: 1000, cells: 2e7 }
export const tooLarge = (name: string) =>
  new ModelError(
    'too-large',
    'The sheet ' + name + ' has too many cells. Remove the columns that are not needed',
  )

export const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
const weights = { level: 4, parent: 3, id: 1, needs: 2, measure: 2, set: 2 }

/** The most rows with a title and notes above the names of the columns. */
const notes = 4

/** The row that has the names of the columns. There can be a title and notes above it. */
export function findHeader({ rows, indents }: Sheet): { row: number; score: number } {
  let best = { row: -1, score: -1 }
  const limit = Math.min(rows.length, 60)
  const sizes: number[] = []
  // A word that stands two times in its column is a name of the list, and not a title or a heading.
  const seen = new Set<string>()
  const twice = new Set<string>()
  const key = (c: string, x: number) => (/\p{L}/u.test(c) ? x + '\n' + oneLine(c) : '')
  for (const r of rows.slice(0, limit))
    r.forEach((c, x) => void (seen.has(key(c, x)) ? twice : seen).add(key(c, x)))
  twice.delete('')
  let data = false
  for (let y = 0; y < limit; y++) {
    const cells = rows[y].map(oneLine).filter(Boolean)
    if (!cells.length) continue
    // The names stand above the data. A row with as many cells above it is probably a part of the data.
    const full = sizes.filter((n) => n > 1 && n >= cells.length * 0.8).length
    sizes.push(cells.length)
    // `L2` alone can be the level of a row. `L1 | L2` are the names of two levels.
    const steps = cells.filter((c) => /^\p{L}+\d$/u.test(c) && columnKind(c) === 'level')
    const levels = new Set(steps).size > 1 ? steps : []
    const kinds = cells.map((c) => (/;|^\S*\d/.test(c) && !levels.includes(c) ? undefined : columnKind(c)))
    // `Risk` alone, below other names, is a capability. The same is true for `Finance | Risk` below `Sales | Prices`.
    const above = sizes.length - 1
    const alone = cells.length === 1
    const inside = data
    data ||= cells.length > 1 && rows[y].some((c, x) => twice.has(key(c, x)))
    if (above && !kinds.includes('level') && (alone || full || inside)) continue
    if (above && alone && (above > notes || sizes.some((n) => n > 1) || indents?.[y])) continue
    // A wide sheet can have many words that are usual for a column, so each kind counts only some times.
    const known = (Object.keys(weights) as (keyof typeof weights)[]).reduce(
      (a, k) => a + weights[k] * Math.min(5, kinds.filter((own) => own === k).length),
      0,
    )
    // A title is one cell. A row of data has numbers, and its words are not names of columns.
    const names = cells.filter((c) => !/^[\d.,%-]+$/.test(c) && c.length <= 60).length
    const wide = Math.min(6, cells.length) / 6
    const below = rows.slice(y + 1, y + 6).some((r) => r.some(Boolean)) ? 1 : 0
    const score =
      below * ((kinds.includes('level') ? 10 : 0) + known + (names / cells.length) * wide) -
      Math.min(6, full * 2)
    if (score > best.score + 1e-9) best = { row: y, score }
  }
  return best
}

/** A row of a table. */
export interface Line {
  sheet: Sheet
  /** The row in the sheet, from 0. */
  row: number
  /** The column in the sheet for each value, from 0. */
  at: readonly number[]
  /** The values, one for each name of the table. */
  cells: string[]
}

/** A sheet as a table: names of columns, and rows below them. */
export interface Table {
  sheet: Sheet
  /** The names of the columns, as they are in the file. Each name occurs one time. */
  names: string[]
  headings: Heading[]
  lines: Line[]
  title?: string
  /** The date of the values, when a line above the list tells it. */
  asOf?: string
  /** False when the sheet has no row with names. */
  named: boolean
  /** True when no word in the row with the names is usual for a column, so it can also be data. */
  unsure: boolean
  /** Rows that are not data: rows above the list, notes below it, and the names of the columns again. */
  left: { row: number; text: string }[]
}

const canonical = (text: string) => String(Number(text)) === text
/** A cell with what the file says about it. */
export function cellOf(line: Line, x: number): Cell {
  const text = line.cells[x]
  if (!text) return { text: '', typed: false }
  const typed =
    !!line.sheet.text ||
    !!line.sheet.texts?.[line.row]?.includes(line.at[x]) ||
    !canonical(text.replace(/%$/, ''))
  return { text, typed }
}

const generic =
  /^(as[\s-]?is|to[\s-]?be|now|today|current|target|future|goal|ist|soll|nu|mål|(?:fy ?)?(?:19|20)\d\d|q[1-4]|h[12]|plan|actual|budget|forecast)$/i
const footer = /^(notes?\b|source\b|legend\b|\*|©|last (?:updated|change)|kilde\b|quelle\b|anm|bemærk)/i

/** The names of the columns, when they stand in one row or in more. */
function namesOf(sheet: Sheet, found: number) {
  const { rows } = sheet
  const merges = sheet.merges ?? []
  // Cells that are merged down belong to the names. The lowest text is the name.
  const down = merges.filter(
    (m) => m.top <= found && m.bottom >= found && m.bottom > m.top && m.bottom < found + 5,
  )
  let first = Math.min(found, ...down.map((m) => m.top))
  let last = Math.max(found, ...down.map((m) => m.bottom))
  const width = rows.slice(first).reduce((a, r) => Math.max(a, r.length), 0)
  const text = (y: number, x: number) => oneLine(rows[y]?.[x] ?? '')
  /** A merged cell over two or more columns, but not over all of them, as a title is. */
  const over = (y: number) =>
    merges.filter(
      (m) => m.top === y && m.bottom === y && m.right > m.left && m.right - m.left < width * 0.8,
    )
  const texts = (y: number) => Array.from({ length: width }, (_, x) => text(y, x))
  if (first === last) {
    const [own, above, below] = [texts(found), texts(found - 1), texts(found + 1)]
    const sub = (cells: string[], y: number) =>
      cells.filter(Boolean).length > 1 &&
      cells.every((c, x) => {
        if (!c) return true
        if (columnKind(own[x]) === 'level' || (/^[\d.,%-]+$/.test(c) && !generic.test(c))) return false
        const group = over(y).find((m) => m.left <= x && m.right >= x)
        return !own[x] || !!group || (!own[x + 1] && x + 1 < width && !!cells[x + 1])
      }) &&
      cells.some((c, x) => c && !own[x])
    if (sub(below, found)) last = found + 1
    else if (found > 0) {
      const groups = above.filter(Boolean).length
      const twice = own.filter((c, x) => c && (own.indexOf(c) !== x || generic.test(c))).length
      if (
        groups &&
        (over(found - 1).length > 1 || (over(found - 1).length && twice) || (groups > 1 && twice > 1))
      )
        first = found - 1
    }
  }
  const heads = Array.from({ length: last - first + 1 }, (_, i) => texts(first + i))
  /** The text of a cell over two or more columns goes to all of them. */
  const groups = heads.slice(0, -1).map((cells, i) => {
    const wide = over(first + i)
    let own = ''
    return cells.map((c, x) => {
      const merge = wide.find((m) => m.left <= x && m.right >= x)
      if (merge) return cells[merge.left]
      if (c) own = wide.length ? '' : c
      return c || (heads[i + 1][x] ? own : '')
    })
  })
  const low = Array.from(
    { length: width },
    (_, x) =>
      heads
        .map((h) => h[x])
        .filter(Boolean)
        .at(-1) ?? '',
  )
  const names = low.map((name, x) => {
    const group = groups
      .map((g) => g[x])
      .filter((g) => g && g !== name)
      .at(-1)
    if (!group || !name || (low.indexOf(name) === low.lastIndexOf(name) && columnKind(group) !== 'measure'))
      return name
    if (!generic.test(name) && low.indexOf(name) === low.lastIndexOf(name)) return name
    return /\d/.test(name) || !generic.test(name) ? group + ' ' + name : group + ' (' + name + ')'
  })
  return { first, last, width, names }
}

/** Read a sheet as a table. `data` is true when a person tells that the first row has no names of columns. */
export function tableOf(sheet: Sheet, data = false): Table | undefined {
  let found = findHeader(sheet).row
  if (found < 0) {
    // One row can be all that there is.
    found = sheet.rows.findIndex((r) => r.some(Boolean))
    if (found < 0) return undefined
  }
  const full = sheet.rows.findIndex((r) => r.some(Boolean))
  const cellsBelow = (y: number) => sheet.rows.slice(y + 1, y + 2000).filter((r) => r.some(Boolean))
  // Rows without names: the first row looks like the ones below it.
  const heading = sheet.rows[found].map(oneLine).filter(Boolean)
  const alone = heading.length === 1
  const own = sheet.rows[found].map((c) => columnKind(oneLine(c)))
  // `Assets | Networks` can be headings, or two capabilities. When `Assets` comes again below, it is a capability.
  const sure = own.some((k) => k === 'level' || k === 'id' || k === 'parent')
  const below = (x: number) => cellsBelow(found).flatMap((r) => r[x] || [])
  const again =
    !sure &&
    !alone &&
    found === full &&
    cellsBelow(found).some(
      (r) =>
        r.some((c, x) => c && c === sheet.rows[found][x]) && r.join('\n') !== sheet.rows[found].join('\n'),
    )
  const known = alone
    ? own.includes('level')
    : heading.some(isHeading) &&
      (sure ||
        own.some((k, x) => k === 'measure' && below(x).some((c) => /\d/.test(c))) ||
        !own.some((k) => k === 'measure' || k === 'set'))
  // One word above steps to the right, or above lines with spaces before them, is the first name of the tree.
  const deeper = (y: number) => (sheet.indents?.[y] ?? 0) > (sheet.indents?.[found] ?? 0)
  const under = sheet.rows.flatMap((r, y) => (y > found && r.some(Boolean) ? [y] : []))
  const first = sheet.rows[found].findIndex(Boolean)
  const top =
    alone &&
    !known &&
    (under.some((y) => !sheet.rows[y][first]) || (deeper(under[0]) && under.some((y) => !deeper(y))))
  const named = !data && !top && !again && (known || !looksLikeData(sheet.rows[full], cellsBelow(full)))
  if (!named) found = full
  const heads = named ? namesOf(sheet, found) : undefined
  const start = heads?.first ?? found
  const last = heads?.last ?? found - 1
  const width = heads?.width ?? sheet.rows.reduce((a, r) => Math.max(a, r.length), 0)
  const raw = heads?.names ?? Array.from({ length: width }, () => '')
  const kinds = raw.map((n) => (n ? columnKind(n) : undefined))
  // A word above a column of numbers is its name, also in a language that CapViz does not know.
  const over = raw.some((n, x) => {
    const cells = sheet.rows.slice(last + 1, last + 200).flatMap((r) => r[x] || [])
    return /\p{L}/u.test(n) && cells.length > 1 && cells.every((c) => /\d/.test(c) && !/\p{L}/u.test(c))
  })
  const lines = sheet.rows.map((r) => [...r])
  // A merged cell has its value only in the first row. An amount is a total, so it is not repeated.
  const filled = lines.map((r) => r.some(Boolean))
  let steps = 0
  for (const m of sheet.merges ?? []) {
    // An empty cell of a level already means the same as the cell above it.
    if (m.top <= last || m.bottom === m.top || m.left >= width || kinds[m.left] === 'level') continue
    const value = lines[m.top]?.[m.left]
    if (!value) continue
    const amount = ['cost', 'people'].includes(guessRole(raw[m.left], undefined) ?? '')
    if (amount || (!kinds[m.left] && !Number.isNaN(Number(value)))) continue
    const bottom = Math.min(m.bottom, lines.length - 1)
    steps += Math.max(0, bottom - m.top)
    if (steps > most.cells) throw tooLarge(sheet.name)
    for (let y = m.top + 1; y <= bottom; y++) if (filled[y]) lines[y][m.left] ||= value
  }
  const left: Table['left'] = []
  // A title is one cell, and some notes can stand below it. All other rows above the names can be a part of the list.
  const above = sheet.rows.flatMap((r, row) => {
    const cells = r.filter(Boolean)
    return row < start && cells.length ? [{ row, cells }] : []
  })
  if (above.length > notes || above.some((r) => r.cells.length > Math.max(2, heading.length / 2)))
    left.push(...above.map(({ row, cells }) => ({ row, text: cells.slice(0, 3).join(', ') })))
  const rows: { row: number; cells: string[] }[] = []
  for (let row = last + 1; row < lines.length; row++) {
    const cells = lines[row]
    if (!filled[row]) continue
    const own = cells.filter(Boolean)
    // A list for print has the names of the columns again on each page.
    if (own.length > 1 && cells.every((c, x) => !c || oneLine(c) === raw[x])) {
      left.push({ row, text: own.slice(0, 3).join(', ') })
      continue
    }
    rows.push({ row, cells })
  }
  // Notes stand below the list: after an empty row, or with words that only a note has.
  let end = rows.length
  while (end > 3) {
    const own = rows[end - 1].cells.filter(Boolean)
    if (own.length > 1 || !(own[0].length > 80 || footer.test(own[0]))) break
    end--
  }
  const note = rows[end]
  if (
    note &&
    (note.row - rows[end - 1].row > 1 ||
      /[:*©]/.test(note.cells.join('')) ||
      note.cells.join('').length > 80)
  )
    for (const { row, cells } of rows.splice(end)) left.push({ row, text: cells.find(Boolean)! })
  const at = raw.flatMap((n, x) => (n || rows.some((r) => r.cells[x]) ? [x] : []))
  if (at.length * rows.length > most.cells) throw tooLarge(sheet.name)
  const names: string[] = []
  const seen = new Set<string>()
  for (const x of at) {
    const base = raw[x] || 'Column ' + (named ? x + 1 : at.indexOf(x) + 1)
    let name = base
    for (let k = 2; seen.has(name); k++) name = base + ' ' + k
    seen.add(name)
    names.push(name)
  }
  const title = above.find((r) => r.cells.length === 1 && r.cells[0].length <= 80)?.cells[0]
  // `Version` and its date can stand in two cells.
  const asOf = dateAbove(above.map((r) => r.cells.join(' ')))
  return {
    sheet,
    names,
    headings: at.map((x, i) => headingOf(raw[x] || names[i])),
    lines: rows.map(({ row, cells }) => ({ sheet, row, at, cells: at.map((x) => cells[x] ?? '') })),
    ...(title ? { title } : {}),
    ...(asOf ? { asOf } : {}),
    named,
    unsure: named && !known && !over,
    left,
  }
}
