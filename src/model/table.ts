import { guessRole, setRoles } from './roles.js'
import { ModelError } from './types.js'
import type { CapabilityInput, LinkInput, ModelInput, SetInput } from './types.js'

export type Row = Record<string, unknown>

/** What the reader tells about a sheet: a value that it left out, or a choice that it made. */
export interface TableNotes {
  note?: (message: string) => void
}

const plain = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

/** Read comma, semicolon or tab separated text. The first row holds the names of the columns. */
export function parseTable(text: string, { note }: TableNotes = {}): Row[] {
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
  const first = full[0] ?? []
  let names = first.map((n, i) => n || 'Column ' + (i + 1))
  if (full.length > 1 && !first.some(known)) {
    const data = first.some(
      (v, i) =>
        v && ((amount(v, '.') && !/^(19|20)\d\d$/.test(v)) || full.slice(1).some((r) => r[i] === v)),
    )
    if (data) {
      names = first.map((_, i) => 'Column ' + (i + 1))
      note?.('The first row looks like data, so the columns have the names Column 1, Column 2 and so on')
    } else
      note?.(
        'The first row gives the names of the columns: ' +
          names.join(', ') +
          '. If these are capabilities, add a row with names above them',
      )
  }
  const body = names === first || names[0] !== 'Column 1' || first[0] === '' ? full.slice(1) : full
  const columns = names.map((n, i) =>
    convert(
      n,
      body.map((r) => r[i] ?? ''),
      markOf(full, sep),
      note,
    ),
  )
  return body.map((_, r) => Object.fromEntries(names.map((n, i) => [n, columns[i][r]])))
}

/** The sign before the decimals. A sheet with `3,5` uses a point in `1.200` for the thousands. */
function markOf(rows: readonly string[][], sep: string): '.' | ',' | 'both' {
  const cells = rows.flat().map(bare)
  const point = cells.some((v) => /^-?(\d+\.(\d{1,2}|\d{4,})|0\.\d+|\d{1,3}(,\d{3})+\.\d+)$/.test(v))
  const comma = cells.some((v) => /^-?(\d+,(\d{1,2}|\d{4,})|0,\d+|\d{1,3}(\.\d{3})+,\d+)$/.test(v))
  return point && comma ? 'both' : comma ? ',' : point ? '.' : sep === ';' ? ',' : '.'
}

const money = '(?:[€$£¥]|kr\\.?|eur|usd|gbp|dkk|sek|nok|chf)'
const around = new RegExp('^(-?)\\s*' + money + '\\s*|\\s*' + money + '$', 'gi')
const sizes: Record<string, number> = { k: 1e3, m: 1e6, mn: 1e6, mio: 1e6, million: 1e6, bn: 1e9, mia: 1e9 }
/** A number without its currency and without the spaces between thousands. */
const bare = (v: string) =>
  v
    .replace(around, '$1')
    .replace(/(\d)[\s\u00a0\u202f'’](?=\d{3}(?!\d))/g, '$1')
    .replace(/\s*%$/, '')
    .replace(/(\d)\s*(k|mn|mio|million|m|bn|mia)\.?$/i, '$1')

function amount(v: string, mark: '.' | ',' | 'both'): { value: number; size: number } | undefined {
  const text = v.replace(around, '$1')
  const size = sizes[/\d\s*(k|mn|mio|million|m|bn|mia)\.?$/i.exec(text)?.[1].toLowerCase() ?? ''] ?? 1
  const s = bare(v)
  const read = (group: string, point: string) =>
    new RegExp('^-?(\\d+|\\d{1,3}(\\' + group + '\\d{3})+)(\\' + point + '\\d+)?$').test(s)
      ? Number(s.replaceAll(group, '').replace(point, '.'))
      : undefined
  const value =
    mark === ',' ? read('.', ',') : (read(',', '.') ?? (mark === 'both' ? read('.', ',') : undefined))
  return value === undefined ? undefined : { value, size }
}

const empty = /^(n\/?a|nil|null|tbd|tbc|unknown|\?+|[-–—.]+|#(n\/a|value!|ref!|div\/0!|name\?))$/i

/** The values of one column. Most of them must be numbers before the column holds numbers. */
function convert(name: string, cells: string[], mark: '.' | ',' | 'both', note?: (m: string) => void) {
  const keep = cells.map((v) => (v === '' ? undefined : v))
  const id = ['id', 'key', 'code', 'capabilityid', 'parent', 'parentid', 'parentcapability', 'parentname']
  if (id.includes(plain(name)) || rank(name)) return keep
  const read = cells.map((v) => (v === '' ? undefined : amount(v, mark)))
  const numbers = read.filter((n) => n !== undefined)
  const other = cells.filter((v, i) => v !== '' && !read[i])
  const words = other.filter((v) => !empty.test(v))
  if (!numbers.length || numbers.length < 1.5 * words.length) return keep
  if (other.length)
    note?.(
      name +
        ': ' +
        (other.length === 1 ? 'one value is not a number' : other.length + ' values are not numbers') +
        ', and CapViz leaves ' +
        (other.length === 1 ? 'it' : 'them') +
        ' empty: ' +
        [...new Set(other)].slice(0, 4).join(', '),
    )
  const doubt = cells.findIndex((v) => /^-?[1-9]\d{0,2}[.,]\d{3}$/.test(v))
  if (doubt >= 0) note?.(name + ': ' + cells[doubt] + ' is read as ' + read[doubt]!.value)
  // Amounts such as 5m and 500k get one size.
  const least = Math.min(...numbers.map((n) => n.size))
  if (least > 1)
    note?.(name + ': the numbers are in ' + { 1e3: 'thousands', 1e6: 'millions', 1e9: 'billions' }[least])
  return read.map((n) => n && Number(((n.value * n.size) / least).toPrecision(12)))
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

const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'item'

const above =
  /^(business|core|main|top|capability|forretnings?|geschäfts)?(domain|area|category|function|domæne|område|kategori|funktion|domäne|bereich|kategorie)(name|navn)?$/
const middle =
  /^(sub|business|capability|under)?(group|subdomain|subarea|subfunction|domain|domæne|område|gruppe)(name|navn)?$/
const itself =
  /^(business|core|forretnings?|geschäfts)?(capability|capabilities|kapabilitet|kapabiliteter|kapacitet|fähigkeit|förmåga|kompetence)(name|navn)?$/
const below = /^(sub|under)(capability|kapabilitet|fähigkeit)(name|navn)?$/
/** How deep a column stands in the tree, by its name. 0 is a column with something else. */
function rank(column: string): number {
  const p = plain(column)
  if (['name', 'navn'].includes(p)) return 5
  return below.test(p) ? 4 : itself.test(p) ? 3 : above.test(p) ? 1 : middle.test(p) ? 2 : 0
}
/** The number in a name such as `L2`, `Level 2 capability` or `Capability (L2)`. */
function numbered(column: string): number {
  const m = /(?:^|[^\p{L}])(?:l|level|lvl|tier|niveau)[\s_-]*(\d)(?!\d)/iu.exec(column)
  if (!m) return NaN
  const rest = column.replace(m[0], ' ')
  return !plain(rest) || rank(rest) ? Number(m[1]) : NaN
}
const setOf = (key: string) =>
  [key, key + 's', key + 'es'].map((w) => guessRole(w, undefined, setRoles)).find(Boolean)
const about = ['id', 'key', 'code', 'capabilityid', 'parent', 'parentid', 'parentcapability', 'parentname']
const prose = /^(short|description|beskrivelse|beschreibung|definition|comments?|notes?|remarks?|title)$/
/** A column that holds something about a capability, and not a name in the tree. */
const other = (c: string) =>
  about.includes(plain(c)) ||
  prose.test(plain(c)) ||
  needs.includes(plain(c)) ||
  !!guessRole(c, undefined) ||
  !!setOf(c)
const known = (c: string) => !!c && (rank(c) > 0 || !Number.isNaN(numbered(c)) || other(c))

/** The names of the tree for each row. A sheet often leaves a cell empty when it repeats the cell above it. */
function pathsOf(rows: readonly Row[], levels: readonly string[]): (string[] | undefined)[] {
  let last: string[] = []
  return rows.map((r) => {
    const cells = levels.map((c) => (r[c] === undefined ? '' : String(r[c])))
    const deepest = cells.reduce((d, v, i) => (v ? i : d), -1)
    if (deepest < 0) return undefined
    const first = cells.findIndex(Boolean)
    for (let i = 0; i < first; i++) cells[i] = last[i] ?? ''
    last = cells.slice(0, deepest + 1)
    return last.filter(Boolean)
  })
}
const repeats = (rows: readonly Row[], levels: readonly string[]) => {
  const paths = pathsOf(rows, levels).filter((p) => p !== undefined)
  return paths.length - new Set(paths.map((p) => p.join('\n'))).size
}

/** Find the columns that describe the tree. */
export function detectColumns(rows: readonly Row[]): TableOptions {
  const columns = Object.keys(rows[0] ?? {})
  const match = (...words: string[]) => columns.find((c) => words.includes(plain(c)))
  const parent = match('parent', 'parentid', 'parentcapability', 'parentname')
  const label =
    match('name', 'capability', 'capabilityname', 'title') ??
    columns.find((c) => c !== parent && rank(c) === 3)
  const id = match('id', 'key', 'code', 'capabilityid')
  if (parent && label) return { id, parent, label }
  let levels = columns.filter((c) => !Number.isNaN(numbered(c))).sort((a, b) => numbered(a) - numbered(b))
  if (!levels.length) {
    levels = columns.filter((c) => rank(c))
    // A group after the capability is only a level when no level stands before the capability.
    const own = levels.findIndex((c) => rank(c) >= 3)
    if (own > 0 && levels.slice(0, own).some((c) => rank(c) < 3))
      levels = levels.filter((c, i) => i <= own || rank(c) >= 3)
    if (own >= 0) levels.sort((a, b) => Math.max(2, rank(a)) - Math.max(2, rank(b)))
  }
  const words = columns.filter(
    (c) =>
      !levels.includes(c) &&
      !other(c) &&
      rows.filter((r) => typeof r[c] === 'string').length > rows.length / 2,
  )
  if (!levels.length) levels = words.splice(0, 3)
  if (!levels.length) levels = columns.filter((c) => typeof rows[0][c] === 'string').slice(0, 3)
  // Many rows with the same names show that the column with the capability has a name that is not known.
  const same = repeats(rows, levels)
  if (same) {
    const [best] = words
      .filter((c) => !levels.includes(c))
      .map((c) => ({ c, left: repeats(rows, [...levels, c]) }))
      .sort((a, b) => a.left - b.left)
    if (best && best.left <= same * 0.2) levels = [...levels, best.c]
  }
  return { id, levels }
}

/** Make a model from rows, such as a sheet that a person pasted. All other columns become attributes. */
type Draft = Omit<CapabilityInput, 'children'> & { id: string; name: string; children?: Draft[] }

export function fromTable(
  rows: readonly Row[],
  { note, ...options }: TableOptions & TableNotes = {},
): ModelInput {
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
  const paths = pathsOf(rows, levels)
  const filled = new Set<Draft>()
  const twice = new Map<Draft, string>()
  for (const [i, r] of rows.entries()) {
    const path = paths[i]
    if (!path) continue
    let list = roots
    let node: Draft | undefined
    for (const name of path) {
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
    const before = node as unknown as Row
    for (const [k, v] of Object.entries(clean(rest))) {
      const old = before[k]
      // A sheet can have one row for each system of a capability. Then the names come together.
      if (
        old !== undefined &&
        old !== v &&
        typeof old === 'string' &&
        (needs.includes(plain(k)) || setOf(k))
      )
        before[k] = old.split('; ').includes(String(v)) ? old : old + '; ' + String(v)
      else {
        if (old !== undefined && old !== v) twice.set(node!, path.join(' / '))
        before[k] = v
      }
    }
    if (filled.has(node!) && !twice.has(node!) && !Object.keys(clean(rest)).length)
      twice.set(node!, path.join(' / '))
    filled.add(node!)
  }
  if (twice.size)
    note?.(
      [...twice.values()].slice(0, 3).join(', ') +
        (twice.size > 3 ? ' and ' + (twice.size - 3) + ' more' : '') +
        (twice.size === 1 ? ' is' : ' are') +
        ' in more than one row with different values. The last value stays',
    )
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
      const role = setOf(key)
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
