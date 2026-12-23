// A capability model as rows: a CSV file, and an Excel file without a library. `fromTable` reads the
// same rows back, so the names of the columns are the names that CapViz knows.
import { crc32, deflateRawSync } from 'node:zlib'
import { createAtlas } from '../../dist/capviz.js'

/** What CapViz thinks that a column means, from its name alone. */
const roleOf = (name, value) => createAtlas([{ id: 'a', name: 'A', [name]: value }]).measures.get(name).role

const standard = {
  maturity: 'Maturity',
  target: 'Target',
  importance: 'Importance',
  cost: 'Cost',
  people: 'Staff',
  advantage: 'Lead over the market',
  assessed: 'Assessed',
  risk: 'Risk',
}
/** Values of these roles need more than one cell, or a declaration in the JSON file. */
const complex = ['aspect', 'load', 'partner', 'decision']
/** Columns to fill in, for a model that has names only. */
const empty = ['Maturity', 'Target', 'Importance', 'Cost', 'Assessed', 'Owner', 'Needs']

function measures(atlas) {
  return [...atlas.measures.values()]
    .filter((m) => m.type !== 'series' && m.type !== 'text' && !complex.includes(m.role))
    .map((m) => {
      const value = m.type === 'date' ? '2026-01-01' : m.type === 'number' ? 1 : 'a'
      const unit = m.unit && m.unit !== m.id ? ` (${m.unit})` : ''
      const names = [m.label + unit, (standard[m.role] ?? m.label) + unit, standard[m.role], m.label]
      const name = names.find((n) => n && roleOf(n, value) === m.role) ?? m.label
      const labels = new Map(m.categories.map((c) => [c.value, c.label]))
      const read = (leaf) => {
        const v = atlas.value(m, leaf)
        return m.type === 'category' && v !== undefined ? (labels.get(String(v)) ?? v) : v
      }
      return { name, read, type: m.type, scale: m.role === 'maturity' ? m.domain : undefined, width: 13 }
    })
}

function lists(atlas) {
  const columns = []
  const add = (name, role, width, pick = () => true, cells = ({ name }) => [name]) => {
    const set = [...atlas.sets.values()].find((s) => s.role === role)
    if (!set) return
    const items = set.items.filter((i) => pick(i, set))
    const read = (leaf) =>
      items
        .filter((i) => i.nodes.includes(leaf))
        .flatMap((i) => cells(i, leaf))
        .join('; ') || undefined
    columns.push({ name, read, width, type: 'text' })
  }
  add('Owner', 'units', 28)
  // A sheet has no place for the layer or the state of a system. So it has the first layer only.
  add(
    'Systems',
    'systems',
    28,
    (i, set) => i.state !== 'none' && (!set.layers?.length || i.layer === set.layers[0]),
  )
  add('Products', 'products', 28)
  // The journey with times is in the JSON file. In a sheet, each number is the place of a step. It
  // comes from the steps, because the rows of the sheet have the order of the tree.
  add(
    'Journeys',
    'journeys',
    32,
    (i) => !i.steps.some((s) => s.start !== undefined),
    (i, leaf) => i.steps.flatMap((s, at) => (s.node === leaf ? `${i.name} (${at + 1})` : [])),
  )
  if (atlas.links.length) {
    const hours = (h) => (h === undefined ? '' : h % 24 === 0 && h ? ` (${h / 24} d)` : ` (${h} h)`)
    const read = (leaf) =>
      atlas.links
        .filter((l) => l.to === leaf)
        .map((l) => l.from.name + hours(l.delay))
        .join('; ') || undefined
    columns.push({ name: 'Needs', read, width: 44, type: 'text' })
  }
  return columns
}

/** One row for each capability. Domain and group stand in each row, so that a filter works. */
export function table(atlas) {
  const flat = atlas.leaves.every((l) => l.group.implicit || l.group === l)
  const tree = [
    { name: 'Domain', read: (l) => l.domain.name, width: 26, type: 'text' },
    ...(flat
      ? []
      : [
          {
            name: 'Group',
            read: (l) => (l.group.implicit || l.group === l ? undefined : l.group.name),
            width: 26,
            type: 'text',
          },
        ]),
    { name: 'Capability', read: (l) => l.name, width: 32, type: 'text' },
    // CapViz reads these two only when they are written with small letters.
    { name: 'short', read: (l) => (l.short === l.name ? undefined : l.short), width: 20, type: 'text' },
    { name: 'description', read: (l) => l.description, width: 58, type: 'text' },
  ].filter((c) => atlas.leaves.some((l) => c.read(l) !== undefined))
  const values = [...measures(atlas), ...lists(atlas)]
  const columns = [
    ...tree,
    ...(values.length
      ? values
      : empty.map((name) => ({ name, read: () => undefined, width: 14, type: 'text' }))),
  ]
  return { columns, rows: atlas.leaves.map((l) => columns.map((c) => c.read(l))) }
}

/** Text with commas, decimal points and the mark at the start that tells Excel that it is UTF-8. */
export function csv({ columns, rows }) {
  const cell = (v) => {
    const s = v === undefined ? '' : String(v)
    return /[",;\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s
  }
  return (
    '\uFEFF' + [columns.map((c) => c.name), ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
  )
}

// Excel -------------------------------------------------------------------------------------------

const xml = (s) =>
  String(s)
    // XML does not permit these characters, not even as an entity.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const parts = 'http://schemas.openxmlformats.org/package/2006'

const letter = (i) => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
const day = (date) => {
  const [y, m, d] = date.split('-').map(Number)
  return (Date.UTC(y, m - 1, d || 1) - Date.UTC(1899, 11, 30)) / 864e5
}
const styles = { plain: 0, header: 1, wrap: 2, date: 3, title: 4 }
const words = (ref, text, style) =>
  `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`

function cell(ref, value, { type, name }) {
  if (value === undefined) return ''
  // A real number and a real date. So Excel shows them in the way of the reader's own country.
  if (type === 'date') return `<c r="${ref}" s="${styles.date}"><v>${day(value)}</v></c>`
  if (typeof value === 'number') return `<c r="${ref}"><v>${value}</v></c>`
  return words(ref, value, name === 'description' || name === 'Needs' ? styles.wrap : styles.plain)
}

function sheet({ columns, rows }) {
  const last = letter(columns.length - 1) + (rows.length + 1)
  const at = columns.findIndex((c) => c.name === 'Capability') + 1
  const scale = columns
    .map((c, i) => {
      if (!c.scale) return ''
      const [lo, hi] = c.scale
      const area = `${letter(i)}2:${letter(i)}${rows.length + 1}`
      return `<conditionalFormatting sqref="${area}"><cfRule type="colorScale" priority="${i + 1}"><colorScale><cfvo type="num" val="${lo}"/><cfvo type="num" val="${hi}"/><color rgb="FFFFFFFF"/><color rgb="FF4F9BB8"/></colorScale></cfRule></conditionalFormatting>`
    })
    .join('')
  return `${head}<worksheet xmlns="${main}"><dimension ref="A1:${last}"/><sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane xSplit="${at}" ySplit="1" topLeftCell="${letter(at)}2" activePane="bottomRight" state="frozen"/><selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight" activeCell="${letter(at)}2" sqref="${letter(at)}2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${columns
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`)
    .join('')}</cols><sheetData>${[columns.map((c) => c.name), ...rows]
    .map(
      (r, y) =>
        `<row r="${y + 1}">${r
          .map((v, x) =>
            y ? cell(letter(x) + (y + 1), v, columns[x]) : words(letter(x) + 1, v, styles.header),
          )
          .join('')}</row>`,
    )
    .join('')}</sheetData><autoFilter ref="A1:${last}"/>${scale}</worksheet>`
}

function guide(lines) {
  return `${head}<worksheet xmlns="${main}"><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="96" customWidth="1"/></cols><sheetData>${lines
    .map(
      (t, i) => `<row r="${i + 1}">${t && words('A' + (i + 1), t, i ? styles.wrap : styles.title)}</row>`,
    )
    .join('')}</sheetData></worksheet>`
}

const look = `${head}<styleSheet xmlns="${main}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="16"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF102B35"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

/** Files in a ZIP archive. The date is always the same, so the same model gives the same file. */
function zip(files) {
  const bodies = [],
    list = []
  let at = 0
  for (const [name, text] of files) {
    const raw = Buffer.from(text, 'utf8')
    const small = deflateRawSync(raw, { level: 9 })
    const path = Buffer.from(name, 'utf8')
    const facts = Buffer.alloc(26)
    facts.writeUInt16LE(20, 0) // version
    facts.writeUInt16LE(0, 2) // flags
    facts.writeUInt16LE(8, 4) // deflate
    facts.writeUInt16LE(0, 6) // time
    facts.writeUInt16LE(((2026 - 1980) << 9) | (12 << 5) | 1, 8) // date
    facts.writeUInt32LE(crc32(raw), 10)
    facts.writeUInt32LE(small.length, 14)
    facts.writeUInt32LE(raw.length, 18)
    facts.writeUInt16LE(path.length, 22)
    facts.writeUInt16LE(0, 24)
    bodies.push(Buffer.from('PK\x03\x04', 'latin1'), facts, path, small)
    const tail = Buffer.alloc(14)
    tail.writeUInt32LE(at, 10)
    list.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), facts, tail, path)
    at += 30 + path.length + small.length
  }
  const index = Buffer.concat(list)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 0, 'latin1')
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(index.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...bodies, index, end])
}

/** An Excel file with the rows on the first sheet and some lines of text on the second. */
export function xlsx(rows, lines, title) {
  const last = letter(rows.columns.length - 1) + '$' + (rows.rows.length + 1)
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
  return zip([
    [
      '[Content_Types].xml',
      `${head}<Types xmlns="${parts}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${type}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    ],
    [
      '_rels/.rels',
      `${head}<Relationships xmlns="${parts}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${parts}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    ],
    [
      'docProps/core.xml',
      `${head}<cp:coreProperties xmlns:cp="${parts}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(title)}</dc:title><dc:creator>CapViz</dc:creator></cp:coreProperties>`,
    ],
    [
      'xl/workbook.xml',
      `${head}<workbook xmlns="${main}" xmlns:r="${office}"><sheets><sheet name="Capabilities" sheetId="1" r:id="rId1"/><sheet name="Read me" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Capabilities!$A$1:$${last}</definedName></definedNames></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `${head}<Relationships xmlns="${parts}/relationships"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${office}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ['xl/styles.xml', look],
    ['xl/worksheets/sheet1.xml', sheet(rows)],
    ['xl/worksheets/sheet2.xml', guide(lines)],
  ])
}
