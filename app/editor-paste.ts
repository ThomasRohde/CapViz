// Text from the clipboard: cells of a spreadsheet, an indented list, or a sheet with headings. No page is necessary.
import { fromTable, parseTable } from '@trohde/capviz'
import type { CapabilityInput, CapabilityNode, Edit, ModelInput } from '@trohde/capviz'
import { nameKey } from './editor-data.js'
import type { Column, Sheet } from './editor-data.js'

/** The cells of a text: a tab between cells, and quotes round a cell with a line break in it. */
export function readCells(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const rows: string[][] = [[]]
  let i = 0
  while (i <= src.length) {
    let cell = ''
    if (src[i] === '"') {
      // Quotes count only when they close at the end of the cell. A name can start with a quote.
      const close = /^"((?:[^"]|"")*)"(?=[\t\n]|$)/.exec(src.slice(i))
      if (close) {
        cell = close[1].replace(/""/g, '"')
        i += close[0].length
      }
    }
    while (i < src.length && src[i] !== '\t' && src[i] !== '\n') cell += src[i++]
    rows.at(-1)!.push(cell)
    if (src[i] === '\n') rows.push([])
    i++
  }
  while (rows.length && rows.at(-1)!.every((c) => !c.trim())) rows.pop()
  return rows
}

/** Cells as text for a spreadsheet, and as a table, so that Excel in each language reads the numbers. */
export function writeCells(rows: readonly (readonly { text: string; number?: boolean }[])[]) {
  const safe = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  return {
    text: rows
      .map((r) =>
        r
          .map(({ text }) => (/["\t\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text))
          .join('\t'),
      )
      .join('\n'),
    html:
      '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><body><table>' +
      rows
        .map(
          (r) =>
            '<tr>' +
            r
              .map(({ text, number }) =>
                number && text
                  ? '<td x:num="' + text + '">' + text + '</td>'
                  : '<td>' + safe(text) + '</td>',
              )
              .join('') +
            '</tr>',
        )
        .join('') +
      '</table></body></html>',
  }
}

/** One pasted line: a name, its level from 1, and the cells after the name. */
export interface Line {
  name: string
  level: number
  cells: string[]
}
export interface Pasted {
  lines: Line[]
  /** For each cell after the name, the column of the grid, when the first row or the place tells it. */
  columns: (Column | null)[]
  /** The first row had the names of the columns. */
  header: boolean
  levels: number
}

const number = /^\s*(\d+(?:\.\d+)*)[.)]?\s+(?=\S)/
const bullet = /^\s*[-*•·–]\s+/
const names = ['name', 'capability', 'capabilities', 'business capability', 'capability name', 'title']

/**
 * Read lines with names. The level comes from the cells before the name, from the spaces before it, or from a number
 * such as `1.2.3`. Then come the other cells. `next` are the columns of the grid after the name.
 */
export function readLines(text: string, all: readonly Column[], next: readonly Column[]): Pasted {
  let rows = readCells(text).filter((r) => r.some((c) => c.trim()))
  const head = rows[0]?.map((c) => nameKey(c.replace(/\(.*\)\s*$/, ''))) ?? []
  const labels = (k: string) =>
    all.find((c) => c.kind !== 'name' && (nameKey(c.label) === k || nameKey(c.id) === k))
  const own = head.findIndex((k) => names.includes(k))
  const header = rows.length > 1 && (own >= 0 || head.slice(1).some((k) => k && labels(k)))
  let columns: (Column | null)[] | null = null
  if (header) {
    const at = own >= 0 ? own : 0
    columns = head.flatMap((k, i) => (i === at ? [] : [(k && labels(k)) || null]))
    rows = rows.slice(1).map((r) => [r[at] ?? '', ...r.filter((_, i) => i !== at)])
  }
  // A tree in steps: each line has only one name, and the cells before it are empty.
  const steps = !header && rows.every((r) => r.filter((c) => c.trim()).length === 1)
  const read = rows.map((r) => {
    const first = steps ? r.findIndex((c) => c.trim()) : 0
    const raw = r[first] ?? ''
    const code = number.exec(raw)
    return {
      depth: first * 1000 + raw.length - raw.trimStart().length,
      code: code?.[1],
      name: raw.replace(bullet, '').trim().replace(/\s+/g, ' '),
      cells: r.slice(first + 1).map((c) => c.trim()),
    }
  })
  const lines = read.filter((l) => l.name)
  const coded =
    lines.length > 1 &&
    lines.every((l) => l.code) &&
    new Set(lines.map((l) => l.code)).size === lines.length
  const flat = lines.every((l) => l.depth === lines[0].depth)
  const stack: number[] = []
  const out = lines.map((l): Line => {
    let level: number
    if (coded && flat) level = l.code!.split('.').length
    else {
      while (stack.length && stack.at(-1)! >= l.depth) stack.pop()
      stack.push(l.depth)
      level = stack.length
    }
    return { name: coded ? l.name.replace(number, '') : l.name, level, cells: steps ? [] : l.cells }
  })
  // The numbers can start at 2.1, and no line can be two levels below the one before it.
  let last = 0
  const least = Math.min(...out.map((l) => l.level))
  for (const l of out) last = l.level = Math.min(l.level - least + 1, last + 1)
  const width = Math.max(0, ...out.map((l) => l.cells.length))
  return {
    lines: out,
    columns: Array.from({ length: width }, (_, i) => (columns ? (columns[i] ?? null) : (next[i] ?? null))),
    header,
    levels: Math.max(1, ...out.map((l) => l.level)),
  }
}

/** Lines as capabilities with children. */
export function treeOf(lines: readonly Line[]): (CapabilityInput & { line: number })[] {
  type Draft = CapabilityInput & { line: number; children?: Draft[] }
  const roots: Draft[] = []
  const stack: Draft[] = []
  lines.forEach((l, line) => {
    const d: Draft = { name: l.name, line }
    stack.length = Math.min(stack.length, l.level - 1)
    const parent = stack.at(-1)
    if (parent) (parent.children ??= []).push(d)
    else roots.push(d)
    stack.push(d)
  })
  return roots
}

/**
 * A sheet for an empty model. With headings such as Domain, Capability and Maturity, or with a column for each level,
 * the reader of files makes the model. Null means that the text is only a list of names.
 */
export function readSheet(text: string): ModelInput | null {
  const rows = readCells(text).filter((r) => r.some((c) => c.trim()))
  const wide = rows.filter((r) => r.filter((c) => c.trim()).length > 1).length
  if (rows.length < 2 || wide < rows.length / 2) return null
  try {
    const first = rows[0].map((c) => c.trim())
    // Names on the left that stay the same for some rows, without headings: a column for each level.
    const levels = rows[0].filter((_, i) =>
      rows.every((r) => !/^[\d.,\s]+$/.test(r[i] ?? '') || !r[i]),
    ).length
    const known = first.some((c) => /capabilit|domain|name|level|area|parent|^l\d$/i.test(c))
    const same = rows.slice(1).some((r, i) => !r[0].trim() || r[0].trim() === rows[i][0].trim())
    if (!known && !same) return null
    const src = known
      ? text
      : rows[0].map((_, i) => (i < levels ? 'Level ' + (i + 1) : 'Column ' + (i + 1))).join('\t') +
        '\n' +
        text
    const model = fromTable(parseTable(src))
    return model.roots?.length ? model : null
  } catch {
    return null
  }
}

export interface Match {
  line: number
  name: string
  /** All capabilities with this name. One is a match, and more than one is a question. */
  nodes: CapabilityNode[]
}
/** Find the capability of each pasted line by its name. The name above it helps when a name is there two times. */
export function matchLines(sheet: Sheet, lines: readonly Line[]): Match[] {
  const index = new Map<string, CapabilityNode[]>()
  for (const n of sheet.nodes) {
    const key = nameKey(n.name)
    index.set(key, [...(index.get(key) ?? []), n])
  }
  const above: string[] = []
  return lines.map((l, line) => {
    above.length = l.level - 1
    const parent = above.at(-1)
    above.push(nameKey(l.name))
    let nodes = index.get(nameKey(l.name)) ?? []
    if (nodes.length > 1 && parent) {
      const near = nodes.filter((n) => n.parent && nameKey(n.parent.name) === parent)
      if (near.length) nodes = near
    }
    return { line, name: l.name, nodes }
  })
}

/** The edits that add a tree of names. Each new capability gets an id, so that the edits for its values can use it. */
export function addLines(
  sheet: Sheet,
  lines: readonly Line[],
  parent: string | null,
  at: number,
): { edits: Edit[]; ids: string[] } {
  const used = new Set(sheet.order.keys())
  const ids: string[] = []
  const give = (n: CapabilityInput & { line: number }): CapabilityInput => {
    const base = nameKey(n.name).replace(/ /g, '-').slice(0, 60) || 'capability'
    let id = base
    for (let i = 2; used.has(id); i++) id = base + '-' + i
    used.add(id)
    ids[n.line] = id
    const { line: _, children, ...rest } = n
    return { ...rest, id, ...(children ? { children: (children as (typeof n)[]).map(give) } : {}) }
  }
  const edits: Edit[] = treeOf(lines).map((n, i) => ({
    do: 'add',
    capability: give(n),
    parent,
    at: at + i,
  }))
  return { edits, ids }
}
