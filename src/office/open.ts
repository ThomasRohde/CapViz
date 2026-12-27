import type { Reading, ReadingPlan } from '../model/reading.js'
import { splitText } from '../model/table.js'
import type { TableNotes, TableOptions } from '../model/table.js'
import { ModelError } from '../model/types.js'
import type { ModelInput } from '../model/types.js'
import { fromCell, visible } from '../model/words.js'
import { fromArchimate } from './archimate.js'
import { readSheets } from './reader.js'
import { unseenIn } from './unseen.js'
import { openWorkbook } from './xlsx.js'
import type { Sheet } from './xlsx.js'
import { xmlText } from './xml.js'
import { isOldOffice, isZip, readZip } from './zip.js'
import type { ZipOptions } from './zip.js'

export interface OpenOptions extends TableOptions, TableNotes, ZipOptions {
  /** The name of the sheet in a workbook. Without it, CapViz finds the list of capabilities. */
  sheet?: string
  /** What a person decided about an earlier version of the file. `planOf` makes it from a reading. */
  plan?: ReadingPlan
}

/** A model from a file, and what kind of file it was. */
export interface Opened {
  model: ModelInput
  kind: 'workbook' | 'archimate' | 'json' | 'table'
  /** The sheet that CapViz read. */
  sheet?: string
  /**
   * All visible sheets, or the rows of a text as one sheet without a name. Give them to `fromWorkbook` with a plan
   * to read them in another way, without the file.
   */
  sheets?: Sheet[]
  /** What CapViz read in a workbook or in rows of text, and what it did not understand. */
  reading?: Reading
}

/** Read text as a model: JSON, ArchiMate, or rows with the names of the columns in the first row. */
async function openText(text: string, options: OpenOptions): Promise<Opened> {
  const { sheet: _, limit, plan, ...table } = options
  const t = text.replace(/^\uFEFF/, '').trim()
  if (!t) throw new ModelError('empty-file', 'The file is empty')
  if (t.startsWith('<'))
    return { model: await fromArchimate(t, { name: options.name, limit }), kind: 'archimate' }
  if (/^[[{]/.test(t)) {
    let data: ModelInput | ModelInput[]
    const cleaned: string[] = []
    const seen = (key: string, value: unknown) => {
      if (typeof value !== 'string' || visible(value) === value) return value
      if (key === 'name') cleaned.push(visible(value))
      return visible(value)
    }
    try {
      data = JSON.parse(t, seen) as ModelInput | ModelInput[]
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error)
      throw new ModelError('invalid-json', 'This starts as JSON, but it is not complete: ' + why)
    }
    const { name } = options
    const list: unknown = Array.isArray(data) ? data : (data.roots ?? data.capabilities)
    const isObject = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
    if (Array.isArray(list) && list.length && !list.some(isObject))
      throw new ModelError(
        'invalid-model',
        'This JSON has a list, but no capability is in it. A capability has a name, such as {"name": "Booking"}',
      )
    const model = Array.isArray(data)
      ? { roots: data as unknown as NonNullable<ModelInput['roots']> }
      : data
    const issues = [...(Array.isArray(model.issues) ? model.issues : []), ...unseenIn(cleaned)]
    return {
      model: { ...(name ? { name } : {}), ...model, ...(issues.length && { issues }) },
      kind: 'json',
    }
  }
  const sheets = [sheetOf(text.replace(/^\uFEFF?(\s*\n)*/, '').trimEnd())]
  const { model, reading } = readSheets(sheets, { ...table, plan })
  return { model, reading, sheets, kind: 'table' }
}

/** Rows of text as one sheet without a name. The spaces before a name can show its level. */
function sheetOf(text: string): Sheet {
  const indents: Record<number, number> = {}
  const rows = splitText(text).cells.map((cells, y) => {
    const first = cells.find((c) => c.trim())
    const indent = first ? first.length - first.trimStart().length : 0
    if (indent) indents[y] = indent
    return cells.map((c) => fromCell(c.trim()))
  })
  return { name: '', rows, indents, text: true }
}

/** The first bytes of a picture, a film, a PDF or a program. Text has no zero in it, except in UTF-16. */
const isBinary = (b: Uint8Array) =>
  !(b[0] === 0xff && b[1] === 0xfe) &&
  !(b[0] === 0xfe && b[1] === 0xff) &&
  (b.subarray(0, 1000).includes(0) || new TextDecoder().decode(b.subarray(0, 5)) === '%PDF-')

/**
 * Read a file as a model. The content tells what it is, and not the name of the file: an Excel workbook, an
 * ArchiMate model, the JSON of CapViz, or text with rows.
 */
export async function openFile(
  file: Blob | ArrayBuffer | Uint8Array | string,
  options: OpenOptions = {},
): Promise<Opened> {
  if (typeof file === 'string') return openText(file, options)
  const bytes =
    file instanceof Uint8Array
      ? file
      : new Uint8Array(file instanceof ArrayBuffer ? file : await file.arrayBuffer())
  const zip = isZip(bytes) ? readZip(bytes, options) : undefined
  // Archi makes a ZIP file when a model has pictures.
  if (zip?.has('model.xml'))
    return {
      model: await fromArchimate(bytes, { name: options.name, limit: options.limit }),
      kind: 'archimate',
    }
  if (zip || isOldOffice(bytes)) return { ...(await openWorkbook(bytes, options)), kind: 'workbook' }
  if (isBinary(bytes))
    throw new ModelError(
      'unknown-file',
      'CapViz cannot read this kind of file. Give an Excel workbook, an ArchiMate file, JSON, or a text with rows such as CSV',
    )
  return openText(xmlText(bytes), options)
}
