import { columnKind, fromTable, toRows } from '../model/table.js'
import type { TableNotes, TableOptions } from '../model/table.js'
import { guessRole } from '../model/roles.js'
import { ModelError } from '../model/types.js'
import type { Issue, ModelInput } from '../model/types.js'
import { readMeaning, withCompanions } from './companions.js'
import { childOf, childrenOf, parseXml, prefixed, scanXml, xmlText } from './xml.js'
import type { XmlNode } from './xml.js'
import { isOldOffice, isZip, readZip } from './zip.js'
import type { ZipEntry, ZipOptions } from './zip.js'

/** One sheet of a workbook, with each cell as text. An empty cell is an empty text. */
export interface Sheet {
  name: string
  /** The rows from the top. A date is `YYYY-MM-DD`, a part of 100 has a `%`, and a decimal has a point. */
  rows: string[][]
  /** The merged areas. All numbers start at 0, and the last row and column are included. */
  merges?: { top: number; left: number; bottom: number; right: number }[]
  /** The number of formulas without a result. Excel writes the results when a person saves the file. */
  empty?: number
  /** The columns of a row where a person wrote a number as text, such as `280,000` or `1.10`. */
  texts?: Record<number, number[]>
  /** How far a text in a row stands to the right, from the spaces before it or from its format. */
  indents?: Record<number, number>
  /** The level of a row in the outline at the left side of Excel, from 1. */
  outline?: Record<number, number>
  /** The rows that a filter or a person hides in Excel. */
  hidden?: number[]
  /** The cells with an error of Excel, such as `#REF!`. They are empty in `rows`. */
  errors?: { row: number; column: number; text: string }[]
}

/** The most rows and columns that CapViz reads. A cell far away from the list is an accident. */
const most = { rows: 100000, columns: 1000, cells: 2e7 }
const tooLarge = (name: string) =>
  new ModelError(
    'too-large',
    'The sheet ' + name + ' has too many cells. Remove the columns that are not needed',
  )

/** `C12` as a row and a column, from 0. */
function place(ref: string) {
  const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/i.exec(ref)
  if (!m) return undefined
  let column = 0
  for (const c of m[1].toUpperCase()) column = column * 26 + c.charCodeAt(0) - 64
  return { row: Number(m[2]) - 1, column: column - 1 }
}

/** A character that XML does not permit is in the file as `_x000D_`. */
const plainText = (s: string) =>
  s.replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))

/** The text of a shared string: one piece, or many pieces with different fonts. */
const richText = (si: XmlNode) =>
  plainText(
    si.children
      .map((c) => (c.name === 't' ? c.text : c.name === 'r' ? (childOf(c, 't')?.text ?? '') : ''))
      .join(''),
  )

type Format = 'date' | 'month' | 'time' | 'percent' | undefined

/** What the number format of a cell means. Only the format tells that a number is a date. */
function formatOf(id: number, code: string | undefined): Format {
  if (code === undefined) {
    if (id === 17) return 'month'
    if ((id >= 14 && id <= 16) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58))
      return 'date'
    if ((id >= 18 && id <= 21) || (id >= 45 && id <= 47)) return 'time'
    return id === 9 || id === 10 ? 'percent' : undefined
  }
  // Only the first part is for positive numbers. Text in quotes, colours and conditions are not a format.
  const c = code
    .replace(/"[^"]*"|\\.|[_*]./g, '')
    .replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '')
    .split(';')[0]
    .toLowerCase()
  if (/general/.test(c)) return undefined
  if (/y/.test(c) && /m/.test(c) && !/d/.test(c)) return 'month'
  if (/[yd]/.test(c) || (/m/.test(c) && !/[hs0#?]/.test(c))) return 'date'
  if (/[hs]/.test(c)) return 'time'
  return c.includes('%') ? 'percent' : undefined
}

function dateText(serial: number, from1904: boolean) {
  // In the 1900 system, Excel has a 29 February 1900, which did not exist.
  const days = Math.floor(serial) + (from1904 ? 1462 : serial < 60 ? 1 : 0)
  const date = new Date(Date.UTC(1899, 11, 30) + days * 86400000)
  return Number.isNaN(date.getTime()) || serial < 0 ? '' : date.toISOString().slice(0, 10)
}
function timeText(serial: number) {
  const minutes = Math.round(serial * 1440)
  return Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
}
/** A number as text without the noise of the last digits, such as 0.30000000000000004. */
function numberText(v: number) {
  const s = String(Number(v.toPrecision(15)))
  return s.includes('e') ? v.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 }) : s
}

interface Book {
  strings: string[]
  formats: Format[]
  /** The indent of each format. */
  indents: number[]
  from1904: boolean
}

/** Text that a person can mean as a number. In a cell of Excel, it is not one. */
const numeral = /^[-−(]?\s*(?:\p{Sc}\s*)?\d[\d.,'’\s\u00a0\u202f]*\)?$/u

function readSheet(name: string, xml: string, book: Book): Sheet {
  const rows: string[][] = []
  const merges: NonNullable<Sheet['merges']> = []
  const texts: NonNullable<Sheet['texts']> = {}
  const indents: NonNullable<Sheet['indents']> = {}
  const outline: NonNullable<Sheet['outline']> = {}
  const hidden: number[] = []
  const errors: NonNullable<Sheet['errors']> = []
  let row = -1,
    column = -1,
    cells = 0,
    empty = 0
  let type = '',
    style = 0,
    value = '',
    formula = false
  let into: 'value' | 'inline' | null = null
  let phonetic = false
  const value2text = () => {
    if (type === 's') return book.strings[Number(value)] ?? ''
    if (type === 'inlineStr' || type === 'str') return plainText(value)
    if (type === 'b') return value === '1' || value === 'true' ? 'TRUE' : 'FALSE'
    if (type === 'e') return ''
    // A strict file writes a date as text.
    if (type === 'd') return /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0] ?? value
    if (value.trim() === '') return ''
    const v = Number(value)
    if (!Number.isFinite(v)) return value
    const format = book.formats[style]
    if (format === 'date') return dateText(v, book.from1904)
    if (format === 'month') return dateText(v, book.from1904).slice(0, 7)
    if (format === 'time') return timeText(v)
    return format === 'percent' ? numberText(v * 100) + '%' : numberText(v)
  }
  scanXml(xml, {
    open(tag, attrs) {
      if (tag === 'row') {
        const r = Number(attrs.r)
        row = r > 0 ? r - 1 : row + 1
        column = -1
        if (row < most.rows) {
          if (Number(attrs.outlineLevel) > 0) outline[row] = Number(attrs.outlineLevel)
          if (attrs.hidden === '1' || attrs.hidden === 'true') hidden.push(row)
        }
      } else if (tag === 'c') {
        const at = attrs.r ? place(attrs.r) : undefined
        column = at ? at.column : column + 1
        if (at) row = at.row
        type = attrs.t ?? 'n'
        style = Number(attrs.s ?? 0)
        value = ''
        formula = false
      } else if (tag === 'v') into = 'value'
      else if (tag === 'f') formula = true
      else if (tag === 't' && !phonetic) into = 'inline'
      else if (tag === 'rPh') phonetic = true
      else if (tag === 'mergeCell') {
        const [a, b] = (attrs.ref ?? '').split(':').map(place)
        if (a && b) merges.push({ top: a.row, left: a.column, bottom: b.row, right: b.column })
      }
    },
    text(t) {
      if (into) value += t
    },
    close(tag) {
      if (tag === 'v' || tag === 't') into = null
      else if (tag === 'rPh') phonetic = false
      else if (tag === 'c' && row < most.rows && column < most.columns) {
        const raw = value ? value2text() : ''
        const text = raw.trim()
        if (!text) {
          if (formula && !value && type !== 'str') empty++
          if (type === 'e' && value && errors.length < 1000) errors.push({ row, column, text: value })
          return
        }
        while (rows.length <= row) rows.push([])
        const line = rows[row]
        if (type === 's' || type === 'str' || type === 'inlineStr') {
          if (numeral.test(text)) (texts[row] ??= []).push(column)
          const indent = (book.indents[style] || 0) * 2 + raw.length - raw.trimStart().length
          if (indent) indents[row] ??= indent
        }
        cells += Math.max(1, column - line.length)
        if (cells > most.cells) throw tooLarge(name)
        while (line.length < column) line.push('')
        line[column] = text
      }
    },
  })
  const some = (o: object) => Object.keys(o).length > 0
  return {
    name,
    rows,
    ...(merges.length ? { merges } : {}),
    ...(empty ? { empty } : {}),
    ...(some(texts) ? { texts } : {}),
    ...(some(indents) ? { indents } : {}),
    ...(some(outline) ? { outline } : {}),
    ...(hidden.length ? { hidden } : {}),
    ...(errors.length ? { errors } : {}),
  }
}

const folder = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
function resolve(from: string, target: string) {
  const parts: string[] = []
  for (const p of (target.startsWith('/') ? target : folder(from) + target).split('/'))
    if (p === '..') parts.pop()
    else if (p && p !== '.') parts.push(p)
  return parts.join('/')
}

/** Read the visible sheets of an Excel workbook (`.xlsx` or `.xlsm`). Macros do not run. */
export const readWorkbook = async (bytes: Uint8Array, options: ZipOptions = {}): Promise<Sheet[]> =>
  (await readBook(bytes, options)).sheets

/** The same as `readWorkbook`, with the names of the hidden sheets. `wanted` has the hidden ones to read too. */
export async function readBook(
  bytes: Uint8Array,
  options: ZipOptions = {},
  wanted: (name: string) => boolean = () => false,
): Promise<{ sheets: Sheet[]; hidden: string[] }> {
  if (isOldOffice(bytes))
    throw new ModelError(
      'old-workbook',
      'This file is an old Excel file (.xls), or it has a password. Save it as an Excel workbook (.xlsx) without a password',
    )
  if (!isZip(bytes)) throw new ModelError('not-a-workbook', 'This is not an Excel workbook')
  const zip = readZip(bytes, options)
  // Some programs write a different case in a name than in the reference to it.
  const names = new Map([...zip.values()].map((e): [string, ZipEntry] => [e.name.toLowerCase(), e]))
  const part = async (path: string) => {
    const entry = names.get(path.toLowerCase())
    return entry && xmlText(await entry.read())
  }
  const relations = async (path: string) => {
    const text = await part(folder(path) + '_rels/' + path.slice(folder(path).length) + '.rels')
    return childrenOf(text ? parseXml(text) : undefined, 'Relationship').map(({ attrs }) => ({
      id: attrs.Id,
      type: (attrs.Type ?? '').split('/').pop(),
      path: resolve(path, attrs.Target ?? ''),
    }))
  }
  const main = (await relations('')).find((r) => r.type === 'officeDocument')?.path ?? 'xl/workbook.xml'
  if (main.endsWith('.bin'))
    throw new ModelError(
      'binary-workbook',
      'CapViz does not read a binary workbook (.xlsb). Save it as .xlsx',
    )
  const text = await part(main)
  const workbook = text ? parseXml(text) : undefined
  if (workbook?.name !== 'workbook')
    throw new ModelError('not-a-workbook', 'This file is not an Excel workbook. It has no sheets')
  const related = await relations(main)
  const other = async (type: string) => {
    const path = related.find((r) => r.type === type)?.path
    const xml = path && (await part(path))
    return xml ? parseXml(xml) : undefined
  }
  const strings = childrenOf(await other('sharedStrings'), 'si').map(richText)
  const styles = await other('styles')
  const codes = new Map(
    childrenOf(childOf(styles, 'numFmts'), 'numFmt').map((f) => [
      Number(f.attrs.numFmtId),
      f.attrs.formatCode,
    ]),
  )
  const cells = childrenOf(childOf(styles, 'cellXfs'), 'xf')
  const formats = cells.map((x) => {
    const id = Number(x.attrs.numFmtId ?? 0)
    return formatOf(id, codes.get(id))
  })
  const indents = cells.map((x) => Number(childOf(x, 'alignment')?.attrs.indent ?? 0) || 0)
  const old = childOf(workbook, 'workbookPr')?.attrs.date1904
  const book: Book = { strings, formats, indents, from1904: old === '1' || old === 'true' }
  const sheets: Sheet[] = []
  const hidden: string[] = []
  for (const s of childrenOf(childOf(workbook, 'sheets'), 'sheet')) {
    const name = s.attrs.name ?? 'Sheet ' + (sheets.length + 1)
    if (s.attrs.state && s.attrs.state !== 'visible' && !wanted(name)) {
      hidden.push(name)
      continue
    }
    const target = related.find((r) => r.id === prefixed(s.attrs, 'id'))
    // A sheet can also be a chart or a dialog.
    if (target?.type !== 'worksheet') continue
    const xml = await part(target.path)
    if (xml) sheets.push(readSheet(name, xml, book))
  }
  return { sheets, hidden }
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
const weights = { level: 4, parent: 3, id: 1, needs: 2, measure: 2, set: 2 }

/** The row that has the names of the columns. There can be a title and notes above it. */
function findHeader({ rows }: Sheet): { row: number; score: number } {
  let best = { row: -1, score: -1 }
  const limit = Math.min(rows.length, 60)
  for (let y = 0; y < limit; y++) {
    const cells = rows[y].map(oneLine).filter(Boolean)
    if (!cells.length) continue
    const kinds = cells.map(columnKind)
    const known = kinds.reduce((a, k) => a + (k ? weights[k] : 0), 0)
    // A title is one cell. A row of data has numbers, and its words are not names of columns.
    const names = cells.filter((c) => !/^[\d.,%-]+$/.test(c) && c.length <= 60).length
    const wide = Math.min(6, cells.length) / 6
    const below = rows.slice(y + 1, y + 6).some((r) => r.some(Boolean)) ? 1 : 0
    const score = below * ((kinds.includes('level') ? 10 : 0) + known + (names / cells.length) * wide)
    if (score > best.score + 1e-9) best = { row: y, score }
  }
  return best
}

/** The name of the sheet that looks most like a list of capabilities. */
export function findSheet(sheets: readonly Sheet[]): string | undefined {
  let best: { name: string; score: number } | undefined
  for (const s of sheets) {
    const header = findHeader(s)
    if (header.row < 0) continue
    const lines = s.rows.slice(header.row + 1).filter((r) => r.some(Boolean)).length
    if (!lines) continue
    const word = /capabilit|kapabilit/i.test(s.name) ? 4 : 0
    const score = header.score + word + Math.min(4, Math.log2(lines + 1) / 2)
    if (!best || score > best.score) best = { name: s.name, score }
  }
  return best?.name
}

export interface WorkbookOptions extends TableOptions, TableNotes, ZipOptions {
  /** The name of the sheet. Without it, CapViz takes the sheet that looks most like a list of capabilities. */
  sheet?: string
}

/**
 * Make a model from an Excel workbook, or from sheets that `readWorkbook` gives. A title above the list, a
 * merged cell and a row with a total are not a problem. The names of the columns are the same as in a
 * pasted sheet.
 */
export async function fromWorkbook(
  input: Uint8Array | readonly Sheet[],
  options: WorkbookOptions = {},
): Promise<ModelInput> {
  const { sheet: wish, limit, ...table } = options
  const sheets = input instanceof Uint8Array ? await readWorkbook(input, { limit }) : input
  const name = wish ?? findSheet(sheets)
  const sheet = sheets.find((s) => s.name === name)
  if (wish !== undefined && !sheet)
    throw new ModelError('unknown-sheet', 'The workbook has no visible sheet with the name ' + wish)
  const found = sheet ? findHeader(sheet).row : -1
  if (!sheet || found < 0) throw new ModelError('empty-table', 'The workbook has no sheet with rows')
  // The names can have two rows, with cells that are merged down. The lowest text is the name.
  const down = (sheet.merges ?? []).filter((m) => m.top <= found && m.bottom >= found && m.bottom > m.top)
  const first = Math.min(found, ...down.map((m) => m.top))
  const header = Math.max(found, ...down.map((m) => m.bottom))
  const issues: Issue[] = []
  const note = (code: string, message: string) => issues.push({ code, severity: 'warning', message })
  const width = sheet.rows.slice(first).reduce((a, r) => Math.max(a, r.length), 0)
  const heads = sheet.rows.slice(first, header + 1)
  const names = Array.from({ length: width }, (_, x) => {
    const texts = heads.map((r) => oneLine(r[x] ?? '')).filter(Boolean)
    return texts[texts.length - 1] ?? ''
  })
  const kinds = names.map((n) => (n ? columnKind(n) : undefined))
  const lines = sheet.rows.map((r) => [...r])
  // A merged cell has its value only in the first row. An amount is a total, so it is not repeated.
  const filled = lines.map((r) => r.some(Boolean))
  let steps = 0
  for (const m of sheet.merges ?? []) {
    // An empty cell of a level already means the same as the cell above it.
    if (m.top <= header || m.bottom === m.top || m.left >= width || kinds[m.left] === 'level') continue
    const text = lines[m.top]?.[m.left]
    if (!text) continue
    const amount = ['cost', 'people'].includes(guessRole(names[m.left], undefined) ?? '')
    if (amount || (!kinds[m.left] && !Number.isNaN(Number(text)))) continue
    const bottom = Math.min(m.bottom, lines.length - 1)
    steps += Math.max(0, bottom - m.top)
    if (steps > most.cells) throw tooLarge(sheet.name)
    for (let y = m.top + 1; y <= bottom; y++) if (filled[y]) lines[y][m.left] ||= text
  }
  const tree = kinds.flatMap((k, x) => (k === 'level' ? [x] : []))
  const total = /^(grand )?(total|sum|average|subtotal)s?:?$/i
  const body = lines.slice(header + 1).filter((r) => {
    if (!r.some(Boolean)) return false
    const last = tree.filter((x) => r[x]).pop()
    return last === undefined || !total.test(oneLine(r[last]))
  })
  // A column without a name and without a value is only space.
  const used = names.flatMap((n, x) => (n || body.some((r) => r[x]) ? [x] : []))
  if (used.length * body.length > most.cells) throw tooLarge(sheet.name)
  const part = (x: number) => {
    const texts = body.map((r) => r[x]).filter(Boolean)
    return !/[)\]]$/.test(names[x]) && texts.length > 0 && texts.every((v) => /^-?[\d.]+%$/.test(v))
  }
  // A workbook from CapViz tells what each column is. In another one, the names of the columns tell it.
  const meaning = readMeaning(sheets)
  const key = (x: number) => meaning?.keys.get(names[x])
  const heading = names.map((n, x) => key(x) ?? (n && part(x) ? n + ' (%)' : n))
  const cells = [heading, ...body].map((r) =>
    used.map((x) => (kinds[x] === 'level' ? oneLine(r[x] ?? '') : (r[x] ?? ''))),
  )
  if (sheet.empty)
    note(
      'no-result',
      sheet.empty +
        (sheet.empty === 1 ? ' formula has' : ' formulas have') +
        ' no result in the file. Open the workbook in Excel and save it again',
    )
  const title = sheet.rows
    .slice(0, first)
    .map((r) => r.filter(Boolean))
    .find((r) => r.length === 1 && r[0].length <= 80)?.[0]
  const typeOf = (name: string) =>
    meaning && Object.hasOwn(meaning.measures, name) ? meaning.measures[name].type : undefined
  const say = table.note ?? ((message: string) => note('sheet-value', message))
  const rows = toRows(cells, { typeOf, note: say })
  let coded = false
  const columns: TableNotes['columns'] = (names, tree) => {
    coded = !!tree.id
    table.columns?.(names, tree)
  }
  const model = withCompanions(
    fromTable(rows, { ...table, note: say, columns, name: table.name ?? title }, meaning),
    sheets,
    sheet.name,
    meaning,
    coded,
  )
  const all = [...issues, ...(model.issues ?? [])]
  return { ...model, ...(all.length ? { issues: all } : {}) }
}
