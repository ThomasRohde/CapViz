import { Atlas, createAtlas } from '../model/atlas.js'
import type {
  AtlasInput,
  CapabilityInput,
  ItemInput,
  Measure,
  ModelInput,
  StepInput,
} from '../model/types.js'
import { xmlEscape } from './xml.js'
import { writeZip } from './zip.js'
import type { ZipFile } from './zip.js'

/**
 * The names of the sheets and their columns. `companions.ts` reads the same names, so that a person can
 * change the workbook in Excel and read it again.
 */
export const sheetNames = {
  main: 'Capabilities',
  items: 'Items',
  steps: 'Steps',
  links: 'Links',
  columns: 'Columns',
  about: 'About',
} as const
export const heads = {
  items: ['List', 'Item', 'ID', 'Layer', 'State', 'Start', 'End', 'Colour'],
  steps: ['List', 'Item', 'Capability ID', 'Capability', 'Start', 'End'],
  links: ['From ID', 'From', 'To ID', 'To', 'Delay (hours)', 'Weight', 'Kind'],
  columns: [
    'Column',
    'Kind',
    'Key',
    'Role',
    'Unit',
    'Lowest',
    'Highest',
    'Combine',
    'Limit',
    'Names',
    'Label',
    'Meaning',
  ],
} as const
/** The label of a column, from its name in the workbook. The unit or the scale stands behind it. */
export const labelOf = (column: string) => column.replace(/\s*\([^()]*\)$/, '')
/** What an item says about itself in the columns of its own, or in no column. All else gets a column too. */
const known = ['id', 'name', 'capabilities', 'layer', 'state', 'start', 'end', 'color', 'stages', 'mood']

export const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export interface WorkbookOutput {
  /** The date in the properties of the file. The same date and model always give the same bytes. */
  date?: Date
  /** The name in the properties of the file. */
  author?: string
}

const styles = [
  'plain',
  'head',
  'quiet',
  'strong',
  'top',
  'topLevel',
  'level',
  'date',
  'month',
  'wrap',
  'title',
  'label',
] as const
type Style = (typeof styles)[number]
type Value = string | number | undefined
type Cell = Value | { value: Value; style: Style }

interface Page {
  name: string
  rows: Cell[][]
  /** The level of each row after the header, for the plus and minus signs at the side in Excel. */
  outline?: number[]
  /** The first row has the names of the columns. */
  head?: boolean
  /** The columns with a colour from low to high. */
  scales?: { column: number; low: number; high: number }[]
  widths?: number[]
}

/** The letters of a column, from 0. */
function letters(column: number) {
  let s = ''
  for (let c = column + 1; c > 0; c = Math.floor((c - 1) / 26))
    s = String.fromCharCode(65 + ((c - 1) % 26)) + s
  return s
}

/** The most characters that a cell of Excel can have. */
const longest = 32767
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/'
const packaged = 'http://schemas.openxmlformats.org/package/2006/'
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

/** A day as the number that Excel counts with. A date before March 1900 stays a text. */
function serialOf(text: string): number | undefined {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(text)
  if (!m) return undefined
  const days = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3] ?? 1)) / 86400000 + 25569
  return days > 60 ? days : undefined
}
const dateCell = (v: unknown): Cell => {
  const text = v === undefined || v === null ? '' : String(v)
  const value = serialOf(text)
  return value === undefined ? text || undefined : { value, style: text.length < 8 ? 'month' : 'date' }
}

const styleXml = () => {
  const font = (more: string, color = 'FF102B35') =>
    `<font>${more}<sz val="11"/><color rgb="${color}"/><name val="Calibri"/><family val="2"/></font>`
  const fill = (color: string) =>
    `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`
  const looks: Record<Style, { font: number; fill?: number; format?: number; more?: string }> = {
    plain: { font: 0 },
    head: { font: 1, fill: 2, more: '<alignment vertical="center" wrapText="1"/>' },
    quiet: { font: 2 },
    strong: { font: 3 },
    top: { font: 3, fill: 3 },
    topLevel: { font: 3, fill: 3, more: '<alignment horizontal="center"/>' },
    level: { font: 2, more: '<alignment horizontal="center"/>' },
    date: { font: 0, format: 14 },
    month: { font: 0, format: 164, more: '<alignment horizontal="right"/>' },
    wrap: { font: 0, more: '<alignment vertical="top" wrapText="1"/>' },
    title: { font: 4 },
    label: { font: 2, more: '<alignment vertical="top"/>' },
  }
  const xf = ({ font: f, fill: k = 0, format = 0, more }: (typeof looks)[Style]) =>
    `<xf numFmtId="${format}" fontId="${f}" fillId="${k}" borderId="0" xfId="0"${format ? ' applyNumberFormat="1"' : ''}${f ? ' applyFont="1"' : ''}${k ? ' applyFill="1"' : ''}${more ? ' applyAlignment="1">' + more + '</xf>' : '/>'}`
  return (
    declaration +
    `<styleSheet xmlns="${spreadsheet}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm"/></numFmts>` +
    `<fonts count="5">${font('')}${font('<b/>', 'FFFFFFFF')}${font('', 'FF7A8A90')}${font('<b/>')}${font('<b/>').replace('"11"', '"18"')}</fonts>` +
    `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('FF102B35')}${fill('FFE3EDEE')}</fills>` +
    `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="${styles.length}">${styles.map((s) => xf(looks[s])).join('')}</cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0"/></styleSheet>`
  )
}

function sheetXml(page: Page, share: (text: string) => number, first: boolean) {
  const wide = Math.max(1, ...page.rows.map((r) => r.length))
  const longestIn = Array.from({ length: wide }, () => 0)
  const rows = page.rows.map((cells, y) => {
    const inside = cells
      .map((cell, x) => {
        const { value, style } = typeof cell === 'object' ? cell : { value: cell, style: 'plain' as Style }
        if (value === undefined || value === '')
          return style === 'top' ? `<c r="${letters(x)}${y + 1}" s="${styles.indexOf(style)}"/>` : ''
        if (page.head && y === 0) longestIn[x] = Math.max(longestIn[x], Math.min(14, String(value).length))
        else longestIn[x] = Math.max(longestIn[x], style === 'date' ? 10 : String(value).length)
        const at = `r="${letters(x)}${y + 1}"` + (style === 'plain' ? '' : ` s="${styles.indexOf(style)}"`)
        return typeof value === 'number'
          ? `<c ${at}><v>${value}</v></c>`
          : `<c ${at} t="s"><v>${share(value.slice(0, longest))}</v></c>`
      })
      .join('')
    const deep = page.outline && y > 0 ? Math.min(7, page.outline[y - 1]) : 0
    return `<row r="${y + 1}"${deep ? ` outlineLevel="${deep}"` : ''}${page.head && !y ? ' ht="32" customHeight="1"' : ''}>${inside}</row>`
  })
  const deepest = page.outline
    ? Math.min(
        7,
        page.outline.reduce((a, b) => Math.max(a, b), 0),
      )
    : 0
  const last = letters(wide - 1)
  const end = page.rows.length
  return (
    declaration +
    `<worksheet xmlns="${spreadsheet}"><sheetPr><outlinePr summaryBelow="0"/><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${last}${end}"/>` +
    `<sheetViews><sheetView${page.head ? '' : ' showGridLines="0"'}${first ? ' tabSelected="1"' : ''} workbookViewId="0">` +
    (page.head
      ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>'
      : '') +
    `</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"${deepest ? ` outlineLevelRow="${deepest}"` : ''}/><cols>` +
    longestIn
      .map((n, i) => {
        const width = page.widths?.[i] ?? Math.max(6, Math.min(46, n * 1.05 + 2.5))
        return `<col min="${i + 1}" max="${i + 1}" width="${width.toFixed(1)}" customWidth="1"/>`
      })
      .join('') +
    `</cols><sheetData>${rows.join('')}</sheetData>` +
    (page.head && end > 1 ? `<autoFilter ref="A1:${last}${end}"/>` : '') +
    (page.scales ?? [])
      .map(({ column, low, high }, i) => {
        const c = letters(column)
        return `<conditionalFormatting sqref="${c}2:${c}${end}"><cfRule type="colorScale" priority="${i + 1}"><colorScale><cfvo type="num" val="${low}"/><cfvo type="num" val="${high}"/><color rgb="FFF4F8F9"/><color rgb="FF7FB5C6"/></colorScale></cfRule></conditionalFormatting>`
      })
      .join('') +
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>'
  )
}

function writeBook(pages: readonly Page[], title: string, options: WorkbookOutput): Promise<Uint8Array> {
  const strings = new Map<string, number>()
  const share = (text: string) => {
    let at = strings.get(text)
    if (at === undefined) strings.set(text, (at = strings.size))
    return at
  }
  const sheets = pages.map((p, i) => sheetXml(p, share, i === 0))
  const relation = (id: string, type: string, target: string) =>
    `<Relationship Id="${id}" Type="${type.startsWith('http') ? type : office + 'relationships/' + type}" Target="${target}"/>`
  const relations = (inside: string) =>
    declaration + `<Relationships xmlns="${packaged}relationships">${inside}</Relationships>`
  const type = (part: string, name: string) =>
    `<Override PartName="/${part}" ContentType="application/vnd.${name}+xml"/>`
  const excel = 'openxmlformats-officedocument.spreadsheetml.'
  const when = (options.date ?? new Date()).toISOString().replace(/\.\d+Z$/, 'Z')
  const stamp = (tag: string) => `<dcterms:${tag} xsi:type="dcterms:W3CDTF">${when}</dcterms:${tag}>`
  // The text `_x0041_` means a letter in this format, so a real one needs a mark.
  const safe = (s: string) => xmlEscape(s.replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_'))
  const n = pages.length
  const files: ZipFile[] = [
    {
      name: '[Content_Types].xml',
      data:
        declaration +
        `<Types xmlns="${packaged}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
        type('xl/workbook.xml', excel + 'sheet.main') +
        pages.map((_, i) => type(`xl/worksheets/sheet${i + 1}.xml`, excel + 'worksheet')).join('') +
        type('xl/styles.xml', excel + 'styles') +
        type('xl/sharedStrings.xml', excel + 'sharedStrings') +
        type('docProps/core.xml', 'openxmlformats-package.core-properties') +
        type('docProps/app.xml', 'openxmlformats-officedocument.extended-properties') +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      data: relations(
        relation('rId1', 'officeDocument', 'xl/workbook.xml') +
          relation('rId2', packaged + 'relationships/metadata/core-properties', 'docProps/core.xml') +
          relation('rId3', 'extended-properties', 'docProps/app.xml'),
      ),
    },
    {
      name: 'xl/workbook.xml',
      data:
        declaration +
        `<workbook xmlns="${spreadsheet}" xmlns:r="${office}relationships"><workbookPr/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="16000"/></bookViews><sheets>` +
        pages.map((p, i) => `<sheet name="${p.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets><definedNames>' +
        // Excel keeps the area of a filter as a hidden name. The names must be in the order of the sheets.
        pages
          .map((p, i) =>
            p.head && p.rows.length > 1
              ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${p.name}!$A$1:$${letters(Math.max(...p.rows.map((r) => r.length)) - 1)}$${p.rows.length}</definedName>`
              : '',
          )
          .join('') +
        pages
          .map((p, i) =>
            p.head
              ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${p.name}!$1:$1</definedName>`
              : '',
          )
          .join('') +
        '</definedNames></workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: relations(
        pages
          .map((_, i) => relation('rId' + (i + 1), 'worksheet', `worksheets/sheet${i + 1}.xml`))
          .join('') +
          relation('rId' + (n + 1), 'styles', 'styles.xml') +
          relation('rId' + (n + 2), 'sharedStrings', 'sharedStrings.xml'),
      ),
    },
    ...sheets.map((data, i): ZipFile => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data })),
    { name: 'xl/styles.xml', data: styleXml() },
    {
      name: 'xl/sharedStrings.xml',
      data:
        declaration +
        `<sst xmlns="${spreadsheet}" uniqueCount="${strings.size}">` +
        [...strings.keys()]
          .map(
            (s) => `<si><t${/^\s|\s$|\n|\s\s/.test(s) ? ' xml:space="preserve"' : ''}>${safe(s)}</t></si>`,
          )
          .join('') +
        '</sst>',
    },
    {
      name: 'docProps/core.xml',
      data:
        declaration +
        `<cp:coreProperties xmlns:cp="${packaged}metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEscape(title)}</dc:title><dc:creator>${xmlEscape(options.author ?? 'CapViz')}</dc:creator>${stamp('created')}${stamp('modified')}</cp:coreProperties>`,
    },
    {
      name: 'docProps/app.xml',
      data:
        declaration +
        `<Properties xmlns="${office}extended-properties"><Application>CapViz</Application></Properties>`,
    },
  ]
  return writeZip(files)
}

// The model as sheets -----------------------------------------------------------------------------

interface Line {
  id: string
  input: CapabilityInput
  path: string[]
}

/** All capabilities with their path, in the order of the tree. */
function linesOf(roots: readonly CapabilityInput[]): Line[] {
  const out: Line[] = []
  const visit = (input: CapabilityInput, position: string, above: string[]) => {
    const path = [...above, input.name.trim()]
    const own = input.id === undefined ? '' : String(input.id)
    out.push({ id: own.trim() ? own : position, input, path })
    input.children?.forEach((c, i) => visit(c, position + '.' + (i + 1), path))
  }
  roots.forEach((r, i) => visit(r, String(i + 1), []))
  return out
}

/** A name inside a list. A semicolon is the sign between two names. */
const entry = (name: string) => name.replace(/\s*;\s*/g, ', ')

/** The words of a number, such as `High` for 3. */
const wordsOf = (m: Measure) =>
  m.type === 'number'
    ? new Map(m.categories.map((c) => [c.value, entry(c.label)]))
    : new Map<string, string>()

function valueCell(m: Measure, v: unknown): Cell {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v === 'number') return Number.isFinite(v) ? (wordsOf(m).get(String(v)) ?? v) : undefined
  if (m.type === 'date') return dateCell(v)
  if (Array.isArray(v)) return v.map(String).join('; ')
  return typeof v === 'object' ? JSON.stringify(v) : String(v)
}

const stepOf = (c: string | StepInput) => (typeof c === 'string' ? { capability: c } : c)
const timed = (i: ItemInput) =>
  (i.capabilities ?? []).some(
    (c) => typeof c !== 'string' && (c.start !== undefined || c.end !== undefined),
  )

function pagesOf(atlas: Atlas): Page[] {
  const model: ModelInput = atlas.input
  const lines = linesOf(model.roots ?? [])
  const nameOf = new Map(lines.map((l) => [l.id, l.path[l.path.length - 1]]))
  const depth = lines.reduce((a, l) => Math.max(a, l.path.length), 1)

  // The names of the columns. Each of them occurs one time only.
  const used = new Set<string>()
  const unique = (name: string) => {
    let s = name
    for (let i = 2; used.has(s.toLowerCase()); i++) s = name + ' ' + i
    used.add(s.toLowerCase())
    return s
  }
  const tree = ['ID', 'Level', ...Array.from({ length: depth }, (_, i) => 'L' + (i + 1))].map(unique)
  const some = (key: string) => lines.some((l) => typeof l.input[key] === 'string' && l.input[key])
  const about = [
    ...(some('short') ? [{ key: 'short', name: unique('Short name') }] : []),
    ...(some('description') ? [{ key: 'description', name: unique('Description') }] : []),
    // The colours of the domains. On other levels, `color` is an attribute like all others.
    ...(some('color') && !atlas.measures.has('color') ? [{ key: 'color', name: unique('Colour') }] : []),
  ]
  const measures = [...atlas.measures.values()]
    .filter((m) => lines.some((l) => l.input[m.id] !== undefined && l.input[m.id] !== null))
    .map((m) => {
      const d = model.measures?.[m.id]?.domain ?? (m.role === 'maturity' ? m.domain : undefined)
      const scale = !m.unit && m.type === 'number' && d && !wordsOf(m).size ? `${d[0]}-${d[1]}` : m.unit
      return { m, name: unique(m.label + (scale ? ' (' + scale + ')' : '')) }
    })
  const lists = Object.entries(model.sets ?? {})
    .filter(([, s]) => Array.isArray(s?.items))
    .map(([id, set]) => {
      const label = set.label ?? id.replace(/^./, (c) => c.toUpperCase())
      const role = atlas.sets.get(id)?.role
      const plain = set.items.map((i) => entry(i.name ?? i.id ?? ''))
      const twice = new Set(plain.filter((n, i) => plain.indexOf(n) !== i))
      /** The name of an item in a cell. Two items with the same name also show their id. */
      const nameIn = (item: ItemInput) => {
        const name = entry(item.name ?? item.id ?? '')
        return twice.has(name) && item.id ? name + ' [' + entry(item.id) + ']' : name
      }
      const members = new Map<string, string[]>()
      for (const item of set.items) {
        const name = nameIn(item)
        const order = role === 'journeys' && !timed(item)
        item.capabilities?.map(stepOf).forEach((c, i) => {
          const own = members.get(c.capability) ?? []
          const text = order ? name + ' (' + (i + 1) + ')' : name
          if (!own.includes(text)) members.set(c.capability, [...own, text])
        })
      }
      return {
        id,
        set,
        label,
        role,
        nameIn,
        members,
        name: unique(used.has(label.toLowerCase()) ? label + ' list' : label),
      }
    })

  const head = (names: readonly string[]): Cell[] => names.map((value) => ({ value, style: 'head' }))
  const main: Page = {
    name: sheetNames.main,
    head: true,
    outline: lines.map((l) => l.path.length - 1),
    scales: measures.flatMap(({ m }, i) =>
      m.type === 'number' && !['cost', 'people', 'load'].includes(m.role ?? '') && m.domain[1] > m.domain[0]
        ? [{ column: tree.length + about.length + i, low: m.domain[0], high: m.domain[1] }]
        : [],
    ),
    rows: [
      head([
        ...tree,
        ...about.map((a) => a.name),
        ...measures.map((c) => c.name),
        ...lists.map((l) => l.name),
      ]),
      ...lines.map(({ id, input, path }): Cell[] => [
        { value: id, style: path.length === 1 ? 'top' : 'plain' },
        { value: path.length, style: path.length === 1 ? 'topLevel' : 'level' },
        ...Array.from({ length: depth }, (_, i): Cell => {
          if (path.length === 1) return { value: path[i] ?? undefined, style: 'top' }
          const own = i === path.length - 1
          return { value: path[i], style: own ? (path.length === 2 ? 'strong' : 'plain') : 'quiet' }
        }),
        ...about.map((a) => (typeof input[a.key] === 'string' ? (input[a.key] as string) : undefined)),
        ...measures.map(({ m }) => valueCell(m, input[m.id])),
        ...lists.map((l) => l.members.get(id)?.join('; ')),
      ]),
    ],
  }
  const pages = [main]

  /** A sheet with a list. A column without a value is left out, and an empty list has no sheet. */
  const page = (name: string, names: readonly string[], rows: Cell[][]) => {
    const kept = names.flatMap((_, x) => (x < 3 || rows.some((r) => r[x] !== undefined) ? [x] : []))
    const pick = (r: Cell[]) => kept.map((x) => r[x])
    if (rows.length) pages.push({ name, head: true, rows: [head(names), ...rows].map(pick) })
  }
  const others = [
    ...new Set(
      lists.flatMap(({ set }) =>
        set.items.flatMap((i) =>
          Object.keys(i).filter((k) => !known.includes(k) && ['string', 'number'].includes(typeof i[k])),
        ),
      ),
    ),
  ].filter((k) => !heads.items.some((h) => h.toLowerCase() === k.toLowerCase()))
  page(
    sheetNames.items,
    [...heads.items, ...others],
    lists.flatMap(({ set, name, nameIn }) => {
      const layers = set.layers ?? []
      const at = (i: ItemInput) => layers.indexOf(i.layer ?? '')
      return [...set.items]
        .sort((a, b) => at(a) - at(b))
        .map((i): Cell[] => [
          name,
          nameIn(i),
          i.id,
          i.layer,
          i.state,
          typeof i.start === 'number' ? i.start : dateCell(i.start),
          typeof i.end === 'number' ? i.end : dateCell(i.end),
          i.color,
          ...others.map((k) => (Object.hasOwn(i, k) ? (i[k] as Value) : undefined)),
        ])
    }),
  )
  page(
    sheetNames.steps,
    heads.steps,
    lists.flatMap(({ set, name, nameIn }) =>
      set.items
        .filter(timed)
        .flatMap((i) =>
          i
            .capabilities!.map(stepOf)
            .map((c): Cell[] => [
              name,
              nameIn(i),
              c.capability,
              nameOf.get(c.capability),
              typeof c.start === 'number' ? c.start : dateCell(c.start),
              typeof c.end === 'number' ? c.end : dateCell(c.end),
            ]),
        ),
    ),
  )
  page(
    sheetNames.links,
    heads.links,
    (model.links ?? []).map((l) => [
      l.from,
      nameOf.get(l.from),
      l.to,
      nameOf.get(l.to),
      l.delay,
      l.weight,
      l.kind,
    ]),
  )
  const row = (name: string, meaning: string): Cell[] => {
    const cells: Cell[] = Array.from({ length: heads.columns.length }, () => undefined)
    cells[0] = name
    cells[1] = 'tree'
    cells[heads.columns.length - 1] = meaning
    return cells
  }
  page(sheetNames.columns, heads.columns, [
    row(tree[0], 'The identity of the capability. It stays the same when the name changes.'),
    row(tree[1], 'The number of the level, from 1 at the top.'),
    ...tree.slice(2).map((name, i) => row(name, 'The name at level ' + (i + 1) + '.')),
    ...about.map((a) =>
      row(a.name, a.key === 'short' ? 'A name for a small place.' : 'What the capability is.'),
    ),
    ...measures.map(({ m, name }): Cell[] => {
      const d = model.measures?.[m.id]
      const names =
        m.type === 'series'
          ? d?.labels?.map(entry)
          : Object.entries(d?.categories ?? {}).map(
              ([k, c]) => k + ' = ' + entry(typeof c === 'string' ? c : (c.label ?? k)),
            )
      return [
        name,
        m.type,
        m.id,
        m.role,
        m.unit || undefined,
        d?.domain?.[0],
        d?.domain?.[1],
        m.type === 'number' || m.type === 'series' ? m.aggregate : undefined,
        d?.limit,
        names?.length ? names.join('; ') : undefined,
        labelOf(name) === m.label ? undefined : m.label,
        d?.description,
      ]
    }),
    ...lists.map((l): Cell[] => [l.name, 'list', l.id, l.role]),
  ])
  const facts: [string, unknown][] = [
    ['Name', model.name ?? atlas.name],
    ['Description', model.description],
    ['Source', model.source],
    ['Date', model.asOf],
    ['ID', model.id],
  ]
  const text = (value: string): Cell => ({ value, style: 'wrap' })
  const help = [
    `The sheet ${sheetNames.main} has one row for each capability. The columns from L1 to L${depth} are its place in the tree.`,
    'Click a small number at the top left to show only the levels to that number.',
    'Change a value, a name or a place, or add a row. An empty ID gets a new one. Save the file and open it in CapViz again.',
    'The other sheets hold the links, the details of the lists, and the meaning of each column.',
  ]
  pages.push({
    name: sheetNames.about,
    widths: [16, 100],
    rows: [
      [{ value: model.name ?? atlas.name, style: 'title' }],
      [],
      ...facts
        .filter(([, v]) => typeof v === 'string' && v)
        .map(([k, v]): Cell[] => [{ value: k, style: 'label' }, text(v as string)]),
      [
        { value: 'Capabilities', style: 'label' },
        text(`${lines.length} in ${depth} ${depth === 1 ? 'level' : 'levels'}`),
      ],
      [],
      ...help.map((h, i): Cell[] => [i ? undefined : { value: 'How to use it', style: 'label' }, text(h)]),
    ],
  })
  return pages
}

/**
 * Write a model as an Excel workbook, as bytes. There is one row for each capability of the full model, with
 * its id, its level, its place in the tree, its values and its lists. `fromWorkbook` reads it again.
 */
export async function toWorkbookBytes(
  model: Atlas | AtlasInput,
  options: WorkbookOutput = {},
): Promise<Uint8Array> {
  const atlas = model instanceof Atlas ? model : createAtlas(model)
  return writeBook(pagesOf(atlas), atlas.input.name ?? atlas.name, options)
}

/** The same as `toWorkbookBytes`, but the result is a file for a browser. */
export async function toWorkbook(model: Atlas | AtlasInput, options: WorkbookOutput = {}): Promise<Blob> {
  return new Blob([(await toWorkbookBytes(model, options)) as BlobPart], { type: workbookType })
}
