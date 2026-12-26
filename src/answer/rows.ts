import { withoutFormula } from '../model/words.js'
import { xmlEscape } from '../office/xml.js'
import { writeZip } from '../office/zip.js'
import { allRows } from './tell.js'
import type { Proof } from './types.js'

type Value = string | number | undefined

/** A proof as a table: the names of the columns, and then all its rows, also those that `more` counts. */
function tableOf(proof: Proof): Value[][] {
  const rows = allRows(proof).map((r) => [r.name, ...proof.columns.map((_, i) => r.values[i])])
  return [['Name', ...proof.columns], ...rows]
}

/**
 * The rows of a proof as text with tabs. Excel takes it from the clipboard, one value in each cell. `decimal` is the
 * sign before the decimals, because Excel in Danish or German needs a comma.
 */
export function rowsText(proof: Proof, decimal: '.' | ',' = '.'): string {
  const cell = (v: Value) =>
    v === undefined || v === null
      ? ''
      : typeof v === 'number'
        ? String(v).replace('.', decimal)
        : // Excel must not start a formula from the name of a capability.
          withoutFormula(v.replace(/\s+/g, ' '))
  return tableOf(proof)
    .map((row) => row.map(cell).join('\t'))
    .join('\n')
}

const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packaged = 'http://schemas.openxmlformats.org/package/2006/'
const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'

const letters = (column: number): string =>
  (column > 25 ? letters(Math.floor(column / 26) - 1) : '') + String.fromCharCode(65 + (column % 26))

function sheet(rows: readonly (readonly Value[])[], widths: readonly number[], head: boolean) {
  const cells = rows.map((row, y) => {
    const inside = row.map((v, x) => {
      const at = `r="${letters(x)}${y + 1}" s="${head ? (y ? 0 : 1) : x ? 2 : 3}"`
      if (v === undefined || v === null || v === '') return ''
      if (typeof v === 'number') return Number.isFinite(v) ? `<c ${at}><v>${v}</v></c>` : ''
      // A cell of Excel has 32,767 letters at most.
      return `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(v.slice(0, 32767))}</t></is></c>`
    })
    return `<row r="${y + 1}">${inside.join('')}</row>`
  })
  const all = `A1:${letters(widths.length - 1)}${rows.length}`
  return (
    `${declaration}<worksheet xmlns="${spreadsheet}">` +
    (head
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      : '') +
    `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
    `<sheetData>${cells.join('')}</sheetData>${head ? `<autoFilter ref="${all}"/>` : ''}</worksheet>`
  )
}

const styles =
  `${declaration}<styleSheet xmlns="${spreadsheet}">` +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf>' +
  '</cellXfs></styleSheet>'

/**
 * The rows of a proof as an Excel workbook, as bytes. The second sheet tells what the rows are: `about` has a label and
 * a text for each line, such as the headline, the filter or the source.
 */
export function rowsBytes(
  proof: Proof,
  about: readonly (readonly [string, string])[] = [],
): Promise<Uint8Array> {
  const rows = tableOf(proof)
  const widths = rows[0].map((_, x) => {
    const long = rows.reduce((a, r, y) => (y ? Math.max(a, String(r[x] ?? '').length) : a), 8)
    return Math.min(60, long + 3)
  })
  const names = ['Rows', 'About']
  const link = (id: number, type: string, target: string) =>
    `<Relationship Id="rId${id}" Type="${office}/${type}" Target="${target}"/>`
  const links = (all: string) =>
    `${declaration}<Relationships xmlns="${packaged}relationships">${all}</Relationships>`
  const part = (name: string, type: string) =>
    `<Override PartName="/xl/${name}.xml" ContentType="${types}${type}+xml"/>`
  return writeZip([
    {
      name: '[Content_Types].xml',
      data:
        `${declaration}<Types xmlns="${packaged}content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        part('workbook', 'sheet.main') +
        part('styles', 'styles') +
        names.map((_, i) => part(`worksheets/sheet${i + 1}`, 'worksheet')).join('') +
        '</Types>',
    },
    { name: '_rels/.rels', data: links(link(1, 'officeDocument', 'xl/workbook.xml')) },
    {
      name: 'xl/workbook.xml',
      data:
        `${declaration}<workbook xmlns="${spreadsheet}" xmlns:r="${office}"><sheets>` +
        names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: links(
        names.map((_, i) => link(i + 1, 'worksheet', `worksheets/sheet${i + 1}.xml`)).join('') +
          link(3, 'styles', 'styles.xml'),
      ),
    },
    { name: 'xl/styles.xml', data: styles },
    { name: 'xl/worksheets/sheet1.xml', data: sheet(rows, widths, true) },
    {
      name: 'xl/worksheets/sheet2.xml',
      data: sheet([...about, ['How', proof.how]], [16, 100], false),
    },
  ])
}
