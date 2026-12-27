// Text from the clipboard: cells of a spreadsheet, an indented list, or a sheet with headings. No page is necessary.
import { createAtlas, fromTable, parseTable } from '@trohde/capviz'
import type { CapabilityInput, CapabilityNode, Edit, ModelInput } from '@trohde/capviz'
import { nameKey, namesIn } from './editor-data.js'
import type { Column, Sheet } from './editor-data.js'
import { Links, wayOf } from './editor-links.js'
import type { Place } from './editor-links.js'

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
  /** The place of the line in the clipboard. */
  at?: number
  /** What the cell with the links means: other lines, or names that are not in the clipboard. */
  needs?: { at?: number; text: string; delay?: number }[]
}
export interface Pasted {
  lines: Line[]
  /** For each cell after the name, the column of the grid, when the first row or the place tells it. */
  columns: (Column | null)[]
  /** The first row had the names of the columns. */
  header: boolean
  levels: number
  /** The headings of the cells after the name, for a person who chooses a place for them. */
  titles?: string[]
  /** The reader of the library made the numbers, so they have a point before the decimals. */
  point?: boolean
  /** The cell with the links of `needs`. */
  links?: number
  /** Rows with values and without a name. */
  lost: number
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
    all.find((c) => c.kind !== 'name' && (nameKey(c.label) === k || nameKey(c.id) === k)) ??
    all.find((c) => c.kind === 'link' && c.id === wayOf(k))
  const own = head.findIndex((k) => names.includes(k))
  const header = rows.length > 1 && (own >= 0 || head.slice(1).some((k) => k && labels(k)))
  let columns: (Column | null)[] | null = null
  let titles: string[] = []
  if (header) {
    const at = own >= 0 ? own : 0
    titles = rows[0].flatMap((c, i) => (i === at ? [] : [c.trim()]))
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
    ...(header && { titles }),
    lost: read.length - lines.length,
  }
}

/** The first cells of the rows are levels: a column for each level, or a staircase. How many, without headings? */
function levelColumns(rows: readonly (readonly string[])[]): number {
  const firsts = rows.map((r) => r.findIndex((c) => c.trim()))
  const deep = Math.max(...firsts)
  // In a staircase, a row has one name, and then the values behind the last level.
  if (deep > 0 && rows.every((r, i) => r.slice(firsts[i] + 1, deep + 1).every((c) => !c.trim())))
    return deep + 1
  const again = rows.slice(1).some((r, i) => !r[0]?.trim() || r[0].trim() === rows[i][0]?.trim())
  if (!again) return 0
  const numbers = rows[0].findIndex((_, i) =>
    rows.some((r) => /^[-+\d.,\s€$£%]*\d[\d.,\s€$£%]*$/.test(r[i] ?? '')),
  )
  return numbers < 0 ? rows[0].length : numbers
}

/**
 * A part of a sheet with a column for each level, with a staircase or with parents: one line for each name, with its
 * level and its values. The reader of the library finds the tree. Null means that the names are only in one column.
 */
export function readTree(
  text: string,
  { atlas }: Sheet,
  all: readonly Column[],
  next: readonly Column[],
): Pasted | null {
  const roleOf = (c: Column) => (c.kind === 'set' ? atlas.sets.get(c.id)?.role : c.measure?.role)
  const model = readSheet(text)
  if (!model?.roots?.some((r) => r.children?.length)) return null
  const lines: Line[] = []
  const sets = Object.entries(model.sets ?? {})
  const keys = [...Object.keys(model.measures ?? {})]
  const walk = (list: readonly CapabilityInput[], level: number, parent?: Place) => {
    for (const { id, name, children, ...values } of list) {
      const cells: string[] = []
      for (const [k, v] of Object.entries(values)) {
        if (v === undefined || v === null || v === '') continue
        if (!keys.includes(k)) keys.push(k)
        cells[keys.indexOf(k)] = Array.isArray(v) ? v.join(' ') : String(v)
      }
      const place: Place = { id: id ?? '', name: name ?? '', parent }
      lines.push({ name: place.name, level, cells, at: lines.length })
      own.push(id)
      if (id !== undefined) places.set(id, { ...place, at: lines.length - 1 })
      walk(children ?? [], level + 1, place)
    }
  }
  const own: (string | undefined)[] = []
  const places = new Map<string, Place & { at: number }>()
  walk(model.roots, 1)
  sets.forEach(([, set], i) => {
    const names = namesIn(set)
    own.forEach((id, k) => {
      const list = id === undefined ? undefined : names.get(id)
      if (list) lines[k].cells[keys.length + i] = list.join('; ')
    })
  })
  // The reader makes links of a column such as `Needs`. Here, they are names in a cell again. Two lines can have one
  // name, and each gets a new id in the model. So each link also keeps the line that it goes to.
  const linked = keys.length + sets.length
  if (model.links?.length) {
    const net = new Links(places.values(), model.links)
    for (const id of places.keys()) {
      const needs = net.of('needs', id).map((e) => {
        const at = places.get(e.id)?.at
        return {
          ...(at !== undefined && { at }),
          text: net.text(e),
          ...(e.delay !== undefined && { delay: e.delay }),
        }
      })
      if (!needs.length) continue
      const line = lines[places.get(id)!.at]
      line.needs = needs
      line.cells[linked] = needs.map((n) => n.text).join('; ')
    }
  }
  const heads = [
    ...keys.map((k) => [k, model.measures?.[k]?.label ?? k]),
    ...sets.map(([k, set]) => [k, set.label ?? k]),
    ...(model.links?.length ? [['needs', 'Needs']] : []),
  ]
  for (const l of lines) l.cells = heads.map((_, i) => l.cells[i] ?? '')
  const levels = levelColumns(readCells(text).filter((r) => r.some((c) => c.trim())))
  const place = (k: string) => {
    // Without headings, the place in the row tells the column.
    const n = /^Column (\d+)$/.exec(k)
    return n ? next[Number(n[1]) - levels - 1] : undefined
  }
  // `Cost` and `Yearly spend` have other names, but the same meaning for a view.
  const { measures, sets: lists } = createAtlas(model)
  const roles = heads.map(([k], i) =>
    i < keys.length
      ? measures.get(k)?.role
      : i < keys.length + sets.length
        ? lists.get(k)?.role
        : undefined,
  )
  return {
    lines,
    columns: heads.map(([k, label], i) => {
      const names = [nameKey(k), nameKey(label)]
      const one = all.filter(
        (c) => c.kind === (i < keys.length ? 'measure' : 'set') && roleOf(c) === roles[i],
      )
      return (
        all.find(
          (c) => c.kind !== 'name' && names.some((x) => x === nameKey(c.label) || x === nameKey(c.id)),
        ) ??
        place(k) ??
        (roles[i] && one.length === 1 ? one[0] : null)
      )
    }),
    header: true,
    titles: heads.map(([, label]) => label),
    levels: Math.max(...lines.map((l) => l.level)),
    point: true,
    ...(model.links?.length && { links: linked }),
    lost: 0,
  }
}

/**
 * The cell with the links of a line, for the capabilities that the lines became. `ids` has them by the place of the
 * line. The text of another cell stays as it is.
 */
export function linkText(p: Pasted, line: Line, k: number, links: Links, ids: ReadonlyMap<number, string>) {
  if (k !== p.links || !line.needs) return line.cells[k]
  return line.needs
    .map(({ at, text, delay }) => {
      const id = at === undefined ? undefined : ids.get(at)
      return id === undefined ? text : links.text({ id, ...(delay !== undefined && { delay }) })
    })
    .join('; ')
}

/** Lines as capabilities with children. */
function treeOf(lines: readonly Line[]): (CapabilityInput & { line: number })[] {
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
    const known =
      !rows[0].some((c) => /^[\d.,\s]+$/.test(c) && c.trim()) &&
      rows[0].some((c) => /capabilit|domain|name|level|area|parent|^l\d$/i.test(c.trim()))
    // Without headings, the names on the left that stay the same for some rows are a column for each level.
    const levels = known ? 0 : levelColumns(rows)
    if (!known && levels < 2) return null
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

/**
 * The lines that the model does not have, each below its own parent: a new one, one of the model, or `null` when the
 * clipboard does not tell it.
 */
export function newLines(lines: readonly Line[], matches: readonly Match[]) {
  interface Group {
    parent: CapabilityNode | null
    lines: Line[]
  }
  const groups = new Map<string, Group>()
  const stack: { level: number; node: CapabilityNode | null; group: Group | null; deep: number }[] = []
  lines.forEach((l, i) => {
    while (stack.length && stack.at(-1)!.level >= l.level) stack.pop()
    const up = stack.at(-1)
    const { nodes } = matches[i]
    let group: Group | null = null
    if (!nodes.length) {
      const parent = up?.node ?? null
      group = up?.group ?? groups.get(parent?.id ?? '') ?? { parent, lines: [] }
      if (!up?.group) groups.set(parent?.id ?? '', group)
      group.lines.push({ ...l, level: up?.group ? up.deep + 1 : 1 })
    }
    const node = nodes.length === 1 ? nodes[0] : null
    stack.push({ level: l.level, node, group, deep: group ? group.lines.at(-1)!.level : 0 })
  })
  return [...groups.values()]
}

/** The edits that add a tree of names. Each new capability gets an id, so that the edits for its values can use it. */
export function addLines(
  sheet: Sheet,
  lines: readonly Line[],
  parent: string | null,
  at: number,
  used = new Set(sheet.order.keys()),
): { edits: Edit[]; ids: string[] } {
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
