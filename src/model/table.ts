import { guessRole, setRoles } from './roles.js'
import { ModelError } from './types.js'
import type { CapabilityInput, LinkInput, ModelInput, SetInput } from './types.js'

export type Row = Record<string, unknown>

/** Read comma, semicolon or tab separated text. The first row holds the names of the columns. */
export function parseTable(text: string): Row[] {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const head = src.slice(0, src.indexOf('\n') < 0 ? undefined : src.indexOf('\n'))
  const sep = ['\t', ';', ',']
    .map((s) => [head.split(s).length, s] as const)
    .sort((a, b) => b[0] - a[0])[0][1]
  const rows: string[][] = []
  let row: string[] = [],
    cell = '',
    quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (src[i + 1] === '"') cell += src[++i]
      else quoted = false
    } else if (c === '"' && !cell) quoted = true
    else if (c === sep || c === '\n') {
      row.push(cell.trim())
      cell = ''
      if (c === '\n') {
        rows.push(row)
        row = []
      }
    } else cell += c
  }
  row.push(cell.trim())
  rows.push(row)
  const full = rows.filter((r) => r.some(Boolean))
  const names = (full.shift() ?? []).map((n, i) => n || 'Column ' + (i + 1))
  const decimalComma = sep !== ','
  return full.map((r) => Object.fromEntries(names.map((n, i) => [n, convert(r[i] ?? '', decimalComma)])))
}

function convert(v: string, decimalComma: boolean): unknown {
  if (v === '') return undefined
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v)
  if (decimalComma && /^-?\d+,\d+$/.test(v)) return Number(v.replace(',', '.'))
  if (/^-?\d+(\.\d+)?%$/.test(v)) return Number(v.slice(0, -1))
  return v
}

export interface TableOptions {
  name?: string
  /** The columns that hold the levels, from the top down. */
  levels?: readonly string[]
  id?: string
  parent?: string
  /** The column with the name, for a table with a parent column. */
  label?: string
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'item'

/** Find the columns that describe the tree. */
export function detectColumns(rows: readonly Row[]): TableOptions {
  const columns = Object.keys(rows[0] ?? {})
  const match = (...words: string[]) => columns.find((c) => words.includes(plain(c)))
  const parent = match('parent', 'parentid', 'parentcapability', 'parentname')
  const label = match('name', 'capability', 'capabilityname', 'title')
  const id = match('id', 'key', 'code', 'capabilityid')
  if (parent && label) return { id, parent, label }
  const numbered = columns.filter((c) => /^(l|level|lvl|tier|niveau)\d$/.test(plain(c)))
  if (numbered.length) return { id, levels: numbered }
  const words = [
    'domain',
    'area',
    'capabilityarea',
    'group',
    'capabilitygroup',
    'subdomain',
    'capability',
    'subcapability',
    'name',
  ]
  const levels = columns.filter((c) => words.includes(plain(c)))
  return {
    id,
    levels: levels.length ? levels : columns.filter((c) => typeof rows[0][c] === 'string').slice(0, 3),
  }
}

/** Make a model from rows, such as a sheet that a person pasted. All other columns become attributes. */
type Draft = Omit<CapabilityInput, 'children'> & { id: string; name: string; children?: Draft[] }

export function fromTable(rows: readonly Row[], options: TableOptions = {}): ModelInput {
  if (!rows.length) throw new ModelError('empty-table', 'The table has no rows')
  const cols = options.levels || options.parent ? options : { ...detectColumns(rows), ...options }
  const roots: Draft[] = []
  const used = new Set<string>()
  const unique = (base: string) => {
    let id = base
    for (let i = 2; used.has(id); i++) id = base + '-' + i
    used.add(id)
    return id
  }
  if (cols.parent) {
    const label = cols.label ?? 'name'
    const nodes = new Map<string, Draft>()
    const names = new Map<string, Draft>()
    const made = rows.map((r) => {
      const { [label]: name, ...rest } = r
      const id = unique(String((cols.id && r[cols.id]) ?? slug(String(name ?? ''))))
      if (cols.id) delete rest[cols.id]
      delete rest[cols.parent!]
      const n: Draft = { ...clean(rest), id, name: String(name ?? id) }
      nodes.set(id, n)
      names.set(n.name, n)
      return n
    })
    rows.forEach((r, i) => {
      const p = r[cols.parent!]
      const parent = p === undefined ? undefined : (nodes.get(String(p)) ?? names.get(String(p)))
      if (p !== undefined && !parent)
        throw new ModelError(
          'unknown-parent',
          made[i].name + ' has the parent ' + p + ', which is not in the table',
          made[i].id,
        )
      if (parent) (parent.children ??= []).push(made[i])
      else roots.push(made[i])
    })
    let count = 0
    const walk = (n: Draft) => {
      count++
      n.children?.forEach(walk)
    }
    roots.forEach(walk)
    if (count !== made.length)
      throw new ModelError('parent-loop', 'Some capabilities are their own ancestor')
    return withLists({ ...(options.name ? { name: options.name } : {}), roots })
  }
  const levels = cols.levels ?? []
  if (!levels.length) throw new ModelError('no-levels', 'The table has no column with capability names')
  let last: string[] = []
  for (const r of rows) {
    const cells = levels.map((c) => (r[c] === undefined ? '' : String(r[c])))
    // A sheet often leaves a cell empty when it repeats the cell above it.
    const deepest = cells.reduce((d, v, i) => (v ? i : d), -1)
    if (deepest < 0) continue
    const first = cells.findIndex(Boolean)
    for (let i = 0; i < first; i++) cells[i] = last[i] ?? ''
    last = cells.slice(0, deepest + 1)
    let list = roots
    let node: Draft | undefined
    for (const name of last.filter(Boolean)) {
      node = list.find((n) => n.name === name)
      if (!node) {
        node = { id: '', name }
        list.push(node)
      }
      list = node.children ??= []
    }
    const rest = { ...r }
    for (const c of levels) delete rest[c]
    if (cols.id) {
      if (rest[cols.id] !== undefined) node!.id = unique(String(rest[cols.id]))
      delete rest[cols.id]
    }
    Object.assign(node!, clean(rest))
  }
  const finish = (n: Draft, prefix: string) => {
    if (!n.id) n.id = unique(used.has(slug(n.name)) && prefix ? prefix + '-' + slug(n.name) : slug(n.name))
    if (!n.children?.length) delete n.children
    n.children?.forEach((c) => finish(c, n.id))
  }
  roots.forEach((r) => finish(r, ''))
  return withLists({ ...(options.name ? { name: options.name } : {}), roots })
}

function clean(row: Row) {
  return Object.fromEntries(
    Object.entries(row).filter(([k, v]) => v !== undefined && !['id', 'name', 'children'].includes(k)),
  )
}

const needs = [
  'needs',
  'dependson',
  'dependencies',
  'dependency',
  'requires',
  'uses',
  'suppliedby',
  'inputfrom',
]
/** One entry of a cell, such as `Core banking` or `Payment initiation (4 h)`. */
function entries(cell: unknown) {
  return String(cell)
    .split(/[;|\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = /^(.*?)\s*\((\d+(?:[.,]\d+)?)\s*([a-z]*)\)$/i.exec(s)
      if (!m) return { name: s }
      const unit = m[3].toLowerCase()
      const hours = unit.startsWith('d')
        ? 24
        : unit.startsWith('w')
          ? 168
          : unit.startsWith('m')
            ? 1 / 60
            : 1
      return { name: m[1], number: Number(m[2].replace(',', '.')), hours }
    })
}

/**
 * Change columns with lists into sets and links. A column such as `Owner`, `Systems` or `Journeys` holds
 * names with a semicolon between them. A column such as `Needs` holds other capabilities. A number in
 * brackets is the position in a journey, or the delay of a link.
 */
function withLists(model: ModelInput & { roots: Draft[] }): ModelInput {
  const all: Draft[] = []
  const walk = (n: Draft) => {
    all.push(n)
    n.children?.forEach(walk)
  }
  model.roots.forEach(walk)
  const byName = new Map(all.flatMap((n) => [[plain(n.id), n.id] as const, [plain(n.name), n.id] as const]))
  const sets: Record<string, SetInput> = {}
  const links: LinkInput[] = []
  for (const key of new Set(all.flatMap((n) => Object.keys(n)))) {
    if (['id', 'name', 'short', 'description', 'children'].includes(key)) continue
    const own = all.filter((n) => n[key] !== undefined)
    if (own.some((n) => typeof n[key] !== 'string')) continue
    if (needs.includes(plain(key))) {
      for (const n of own)
        for (const e of entries(n[key])) {
          const from = byName.get(plain(e.name)) ?? e.name
          links.push({ from, to: n.id, ...(e.number === undefined ? {} : { delay: e.number * e.hours }) })
        }
    } else {
      const role = [key, key + 's', key + 'es'].map((w) => guessRole(w, undefined, setRoles)).find(Boolean)
      if (!role || guessRole(key, undefined)) continue
      const items = new Map<string, { id: string; number: number }[]>()
      own.forEach((n, i) => {
        for (const e of entries(n[key]))
          items.set(e.name, [...(items.get(e.name) ?? []), { id: n.id, number: e.number ?? i }])
      })
      sets[slug(key)] = {
        label: /s$/i.test(key) ? key : key + 's',
        role,
        items: [...items].map(([name, steps]) => ({
          id: slug(name),
          name,
          capabilities: steps.sort((a, b) => a.number - b.number).map((s) => s.id),
        })),
      }
    }
    for (const n of own) delete (n as Record<string, unknown>)[key]
  }
  return {
    ...model,
    ...(Object.keys(sets).length ? { sets } : {}),
    ...(links.length ? { links } : {}),
  }
}

/** Add columns from another table to a model. The model does not change. */
export function withValues(model: ModelInput, values: Readonly<Record<string, Row>>): ModelInput {
  // A capability without an id has its position as its id, as in an atlas.
  const visit = (n: CapabilityInput, path: string): CapabilityInput => {
    const id = n.id ?? path
    return {
      ...n,
      ...values[id],
      id,
      name: n.name,
      ...(n.children ? { children: n.children.map((c, i) => visit(c, path + '.' + (i + 1))) } : {}),
    }
  }
  const roots = model.roots ?? model.capabilities ?? (model.tree ? [model.tree] : [])
  const { capabilities: _, tree: __, ...rest } = model
  return { ...rest, roots: roots.map((r, i) => visit(r, String(i + 1))) }
}
