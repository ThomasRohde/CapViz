// What the editor shows and what its actions change, without the page. Node can run all of this in a test.
import type {
  Atlas,
  CapabilityNode,
  Edit,
  ItemInput,
  Measure,
  MeasureInput,
  ModelInput,
  SetInput,
} from '@trohde/capviz'
import { Links, bare } from './editor-links.js'
import type { Way } from './editor-links.js'

export type ColumnType = 'name' | 'number' | 'category' | 'date' | 'text' | 'series' | 'names'
/**
 * One column of the grid: the name, an attribute, a set such as the owners, the links to other capabilities, or a text
 * such as the description.
 */
export interface Column {
  key: string
  kind: 'name' | 'measure' | 'set' | 'link' | 'field'
  /** The id in the model. */
  id: string
  label: string
  unit: string
  type: ColumnType
  measure?: Measure
}

export const given = (v: unknown) => v !== undefined && v !== null && v !== ''
const count = (n: number) => n.toLocaleString('en-GB')
export const capabilities = (n: number) => count(n) + (n === 1 ? ' capability' : ' capabilities')
/** A name in a sentence. A very long one is cut. */
export const short = (name: string, most = 44) =>
  name.length > most ? name.slice(0, most - 1).trimEnd() + '…' : name
/** Letters without case and accents, for a filter. */
export const letters = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Two names with the same key are the same name for a person. */
export const nameKey = (s: string) =>
  letters(s)
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(' ')

export const nameColumn: Column = {
  key: 'name',
  kind: 'name',
  id: 'name',
  label: 'Capability',
  unit: '',
  type: 'name',
}

/** All columns that a model can have, in the order of the model. */
export function columnsOf(atlas: Atlas): Column[] {
  const list: Column[] = [nameColumn]
  for (const m of atlas.measures.values()) {
    // The colour of a top capability is not an attribute. The menu of the row sets it.
    if (m.id === 'color' && !m.declared) continue
    list.push({
      key: 'm:' + m.id,
      kind: 'measure',
      id: m.id,
      label: m.label,
      unit: m.unit,
      type: m.type,
      measure: m,
    })
  }
  for (const s of atlas.sets.values())
    list.push({ key: 's:' + s.id, kind: 'set', id: s.id, label: s.label, unit: '', type: 'names' })
  for (const [id, label] of [
    ['needs', 'Needs'],
    ['feeds', 'Supplies'],
  ])
    list.push({ key: 'l:' + id, kind: 'link', id, label, unit: '', type: 'names' })
  for (const [id, label] of [
    ['short', 'Short name'],
    ['description', 'Description'],
  ])
    list.push({ key: 'f:' + id, kind: 'field', id, label, unit: '', type: 'text' })
  return list
}

/** The name of the capability in a model without data. The grid shows an empty first row in its place. */
export const blankName = 'New capability'
export const blank = { id: 'new', name: blankName }
/** True for a model that only has its first, empty capability. A model needs at least one. */
export function isBlank(model: ModelInput) {
  const roots = model.roots ?? model.capabilities ?? (model.tree ? [model.tree] : [])
  return (
    !roots.length ||
    (roots.length === 1 &&
      roots[0].name === blankName &&
      !roots[0].children?.length &&
      Object.keys(roots[0]).every((k) => k === 'id' || k === 'name' || k === 'children'))
  )
}

/** The names of a set for each capability, as the model gives them. Most edits keep the same set. */
const lists = new WeakMap<object, Map<string, string[]>>()
export function namesIn(set: SetInput) {
  let map = lists.get(set)
  if (!map) {
    lists.set(set, (map = new Map<string, string[]>()))
    for (const it of Array.isArray(set.items) ? set.items : [])
      for (const c of it.capabilities ?? []) {
        const id = typeof c === 'string' ? c : c?.capability
        const name = it.name ?? it.id ?? ''
        const old = map.get(id)
        if (!old) map.set(id, [name])
        else if (!old.includes(name)) old.push(name)
      }
  }
  return map
}

/** The words of a name for the filter. The data of a capability stays the same object until it changes. */
const plains = new WeakMap<object, string>()
function plainOf(n: CapabilityNode) {
  let s = plains.get(n.data)
  if (s === undefined) plains.set(n.data, (s = letters(n.name + (n.short !== n.name ? ' ' + n.short : ''))))
  return s
}

/** What one cell shows. */
export interface Shown {
  text: string
  /** The capability has this value itself. */
  own: boolean
  /** For a calculated value: from the capabilities below, or from one above. */
  from?: 'below' | 'above'
  value?: unknown
  /** For names: those from other levels, after the own ones. */
  more?: string
}

/** One model, ready for the grid. A model with one top capability shows it too, so a user can see all that exists. */
export class Sheet {
  readonly atlas: Atlas
  /** The position of each capability in the full tree. */
  readonly order = new Map<string, number>()
  readonly blank: boolean

  constructor(whole: Atlas) {
    this.atlas = whole.root ? whole.with({ focus: undefined, level: undefined, root: true }) : whole.full
    this.atlas.nodes.forEach((n, i) => this.order.set(n.id, i))
    this.blank = isBlank(whole.input)
  }

  get nodes() {
    return this.atlas.nodes
  }
  get levels() {
    return this.atlas.levels.length
  }
  node(id: string): CapabilityNode | undefined {
    return this.order.has(id) ? this.atlas.nodes[this.order.get(id)!] : undefined
  }
  kids(parent: string | null): readonly CapabilityNode[] {
    return parent === null ? this.atlas.domains : (this.node(parent)?.children ?? [])
  }
  /** The names above a capability, from the top. */
  path(n: CapabilityNode) {
    const list: string[] = []
    for (let p = n.parent; p; p = p.parent) list.unshift(p.name)
    return list.join(' / ')
  }
  inside(n: CapabilityNode) {
    return n.children.length ? this.atlas.size(n) : 0
  }

  /** The links of the model, by the names of the capabilities. */
  get links() {
    return (this.net ??= new Links(this.atlas.nodes, this.atlas.input.links))
  }
  private net?: Links
  /** What a capability needs with those above it, and what those below it need from others. */
  private linked(way: Way, n: CapabilityNode) {
    const above = new Set<string>()
    for (let p = n.parent; p; p = p.parent) for (const e of this.links.of(way, p.id)) above.add(e.id)
    const below = new Set<string>()
    const walk = (c: CapabilityNode) => {
      for (const e of this.links.of(way, c.id)) below.add(e.id)
      c.children.forEach(walk)
    }
    n.children.forEach(walk)
    const own = new Set(this.links.of(way, n.id).map((e) => e.id))
    const other = new Set([n.id])
    return {
      list: [...above, ...below]
        .filter((id, i, all) => !own.has(id) && all.indexOf(id) === i && !within(this, id, other))
        .map((id) => this.links.name(id)),
      from: below.size ? ('below' as const) : ('above' as const),
    }
  }

  names(set: string, id: string): readonly string[] {
    const s = this.atlas.input.sets?.[set]
    return (s && namesIn(s).get(id)) ?? []
  }
  /** Names from the levels above, which hold for all below, and from the levels below. */
  private others(set: string, n: CapabilityNode) {
    const own = new Set(this.names(set, n.id))
    const above = new Map<string, number>()
    for (let p = n.parent; p; p = p.parent) for (const x of this.names(set, p.id)) above.set(x, 1)
    const below = new Map<string, number>()
    const walk = (c: CapabilityNode) => {
      for (const x of this.names(set, c.id)) below.set(x, (below.get(x) ?? 0) + 1)
      c.children.forEach(walk)
    }
    n.children.forEach(walk)
    const all = [...above.keys(), ...[...below].sort((a, b) => b[1] - a[1]).map(([x]) => x)]
    return {
      list: [...new Set(all)].filter((x) => !own.has(x)),
      from: below.size ? ('below' as const) : ('above' as const),
    }
  }
  private holds(id: string, n: CapabilityNode): boolean {
    return n.children.some((c) => given(c.data[id]) || this.holds(id, c))
  }

  /** True when the column has only numbers without decimals. */
  private round(c: Column) {
    let is = this.rounds.get(c.id)
    if (is === undefined)
      this.rounds.set(
        c.id,
        (is = this.nodes.every((n) => n.data[c.id] === undefined || Number.isInteger(n.data[c.id]))),
      )
    return is
  }
  private readonly rounds = new Map<string, boolean>()

  /** A usual value of a column with numbers: the one in the middle, or the middle of its scale. */
  usual(c: Column): number | undefined {
    const all = this.nodes
      .map((n) => Math.abs(Number(n.data[c.id])))
      .filter((v) => v > 0)
      .sort((a, b) => a - b)
    const limits = limitsOf(c, this.atlas.input)
    return all.length
      ? all[all.length >> 1]
      : limits && Number.isFinite(limits[1])
        ? (limits[0] + limits[1]) / 2 || undefined
        : undefined
  }

  /** The own value of a capability, or nothing. */
  own(c: Column, n: CapabilityNode): unknown {
    if (c.kind === 'name') return n.name
    if (c.kind === 'set') {
      const list = this.names(c.id, n.id)
      return list.length ? list : undefined
    }
    if (c.kind === 'link') {
      const list = this.links.texts(c.id as Way, n.id)
      return list.length ? list : undefined
    }
    const v = n.data[c.id]
    return given(v) ? v : undefined
  }

  shown(c: Column, n: CapabilityNode): Shown {
    const own = this.own(c, n)
    if (c.kind === 'set' || c.kind === 'link') {
      const { list, from } = c.kind === 'set' ? this.others(c.id, n) : this.linked(c.id as Way, n)
      const mine = own as string[] | undefined
      return {
        text: mine ? mine.join('; ') : list.join('; '),
        own: !!mine,
        from,
        value: mine ?? (list.length ? list : undefined),
        more: mine && list.length ? list.join('; ') : undefined,
      }
    }
    if (own !== undefined) return { text: written(c, own), own: true, value: own }
    if (c.kind !== 'measure') return { text: '', own: false }
    const value = this.atlas.value(c.measure!, n)
    if (value === undefined) return { text: '', own: false }
    const from = this.holds(c.id, n) ? 'below' : 'above'
    return { text: written(c, value, true, this.round(c)), own: false, from, value }
  }

  /** A sentence about a calculated value. */
  why(c: Column, n: CapabilityNode, s: Shown): string {
    if (!s.text) return ''
    if (s.own) {
      // A value of a group hides what the capabilities below it say together.
      if (c.kind !== 'measure' || !n.children.length || !this.holds(c.id, n)) return s.text
      const below = this.below(c, n)
      return below === undefined || below === s.text
        ? s.text
        : s.text + '. This is its own value. Those below give ' + below
    }
    if (c.kind === 'link')
      return (
        s.text +
        (s.from === 'below' ? '. The capabilities below it ' : '. A capability above it ') +
        (c.id === 'needs' ? 'need' : s.from === 'below' ? 'supply' : 'supplie') +
        (s.from === 'below' ? '' : 's') +
        ' these'
      )
    if (s.from === 'below') {
      const how =
        c.type === 'number'
          ? { mean: 'The average', sum: 'The sum', max: 'The highest value', min: 'The lowest value' }[
              c.measure!.aggregate
            ]
          : c.type === 'names'
            ? 'The names'
            : c.type === 'category'
              ? 'The most frequent value'
              : 'The average'
      return s.text + '. ' + how + ' of the capabilities below it'
    }
    return (
      s.text +
      (c.type === 'number' && c.measure!.aggregate === 'sum'
        ? '. Its part of the value of a capability above it'
        : '. From a capability above it')
    )
  }
  /** What the capabilities below say together, also when the capability has its own value. */
  below(c: Column, n: CapabilityNode): string | undefined {
    if (c.type !== 'number') return undefined
    const list = n.children
      .map((k) => this.atlas.number(c.measure!, k))
      .filter((v): v is number => v !== undefined)
    if (!list.length || (c.measure!.aggregate !== 'sum' && n.children.some((k) => k.children.length)))
      return undefined
    const v =
      c.measure!.aggregate === 'sum' || c.measure!.aggregate === 'mean'
        ? list.reduce((a, b) => a + b, 0) / (c.measure!.aggregate === 'mean' ? list.length : 1)
        : Math[c.measure!.aggregate](...list)
    return written(c, v, true, this.round(c))
  }

  /** The value as plain text, for a cell editor and for the clipboard. */
  plain(c: Column, n: CapabilityNode, ownOnly = false): string {
    const s = this.shown(c, n)
    if (ownOnly && !s.own) return ''
    if (c.type === 'number' && typeof s.value === 'number')
      return String(s.own ? s.value : Math.round(s.value * 100) / 100)
    if (c.type === 'series' && Array.isArray(s.value)) return s.value.join(' ')
    return s.text
  }

  /** The names or the values that a column has now, the most frequent first. */
  known(c: Column): string[] {
    if (c.type === 'category') return c.measure!.categories.map((x) => x.label)
    if (c.type !== 'names') return []
    if (c.kind === 'link') {
      const { leaves } = this.atlas
      return [...leaves, ...this.nodes.filter((n) => n.children.length)].map((n) => this.links.name(n.id))
    }
    const items = this.atlas.input.sets?.[c.id]?.items ?? []
    return [...items]
      .sort((a, b) => (b.capabilities?.length ?? 0) - (a.capabilities?.length ?? 0))
      .map((x) => x.name ?? x.id ?? '')
  }
}

/**
 * A small model with the same attributes, sets and links. A view asks only if they are there, so the answer is the
 * same as for the full model, but it comes at once.
 */
export function small(sheet: Sheet): ModelInput {
  const { atlas } = sheet
  const { sets, links, baseline, ...rest } = atlas.input
  const keep = new Set<string>()
  for (const m of atlas.measures.values()) {
    const list = atlas.nodes.filter((n) => given(n.data[m.id]))
    if (m.type === 'number') list.sort((a, b) => Number(a.data[m.id]) - Number(b.data[m.id]))
    for (const n of [list[0], list.at(-1)]) if (n) keep.add(n.id)
  }
  const few = (links ?? []).filter((l) => sheet.node(l.from) && sheet.node(l.to)).slice(0, 5)
  for (const l of few) keep.add(l.from).add(l.to)
  type Items = NonNullable<SetInput['items']>
  const steps = (x: Items[number]) =>
    (x.capabilities ?? []).filter((c) => sheet.node(typeof c === 'string' ? c : c.capability))
  // Some views need the times of the steps, so the items that have them come first.
  const timed = (x: Items[number]) => steps(x).filter((c) => typeof c !== 'string' && c.end !== undefined)
  const some = Object.entries(sets ?? {}).map(([id, s]) => {
    const items = (Array.isArray(s.items) ? s.items : [])
      .filter((x) => steps(x).length)
      .sort((a, b) => timed(b).length - timed(a).length)
      .slice(0, 3)
      .map((x) => ({ ...x, capabilities: (timed(x).length ? timed(x) : steps(x)).slice(0, 3) }))
    for (const c of items.flatMap((x) => x.capabilities)) keep.add(typeof c === 'string' ? c : c.capability)
    return [id, { ...s, items }]
  })
  if (!keep.size) keep.add(atlas.leaves[0].id)
  const types = [...atlas.measures.values()].map((m) => [
    m.id,
    { ...rest.measures?.[m.id], type: m.type, domain: m.domain, unit: m.unit, aggregate: m.aggregate },
  ])
  return {
    ...rest,
    capabilities: undefined,
    tree: undefined,
    roots: [...keep].map((id) => ({ ...sheet.node(id)!.data, id, name: id, children: undefined })),
    measures: Object.fromEntries(types) as ModelInput['measures'],
    sets: Object.fromEntries(some) as ModelInput['sets'],
    links: few,
    ...(baseline ? { baseline: { name: 'Before', roots: [{ id: 'one', name: 'One' }] } } : {}),
  }
}

const day = (v: number) => {
  const months = Math.round(v)
  return Math.floor(months / 12) + '-' + String((months % 12) + 1).padStart(2, '0')
}

/** A new format for each number takes most of the time of a drawing. */
const formats = new Map<string, Intl.NumberFormat>()
function numbers(least: number, most: number) {
  const key = least + ' ' + most
  let f = formats.get(key)
  if (!f)
    formats.set(
      key,
      (f = new Intl.NumberFormat('en-GB', { minimumFractionDigits: least, maximumFractionDigits: most })),
    )
  return f
}
/** A value for a reader. An own number has all its digits, and a calculated one is short. */
export function written(c: Column, v: unknown, calculated = false, round = false): string {
  if (typeof v === 'number') {
    if (c.type === 'date') return day(v)
    if (!calculated) return numbers(0, 6).format(v)
    const a = Math.abs(v)
    // The same number of decimals in a column makes its numbers easy to compare.
    const sum = c.measure?.aggregate === 'sum'
    const digits = a >= 1000 ? 0 : a >= 100 || !sum ? 1 : 2
    return numbers(sum && round && Number.isInteger(v) ? 0 : digits, digits).format(v)
  }
  if (Array.isArray(v)) return c.type === 'series' ? v.length + ' values' : v.join('; ')
  if (c.type === 'category')
    return c.measure!.categories.find((x) => x.value === String(v))?.label ?? String(v)
  return String(v)
}

// Read what a person typed ---------------------------------------------------------------------------

/** What a text can be as a number. A text such as `1,250` can be 1250 and 1.25. */
function numberIn(text: string): { sign?: string; decimal?: number; thousands?: number } | null {
  let t = text
    .trim()
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[−–]/g, '-')
    .replace(/^([-+]?)\s*[€$£]\s*/, '$1')
    .replace(/\s*[€$£%]$/, '')
  // A space or an apostrophe stands only between groups of three digits.
  if (/[ '’]/.test(t) && /^[-+]?\d{1,3}([ '’]\d{3})+([.,]\d*)?$/.test(t)) {
    t = t.replace(/[ '’]/g, '')
    return { decimal: Number(t.replace(',', '.')) }
  }
  if (/^[-+]?(\d+[.,]?\d*|[.,]\d+)e[-+]?\d+$/i.test(t)) return { decimal: Number(t.replace(',', '.')) }
  const m = /^([-+]?)([\d.,]*\d[\d.,]*)$/.exec(t)
  if (!m) return null
  const minus = m[1] === '-' ? -1 : 1
  const last = m[2].search(/[.,]\d*$/)
  if (last < 0) return { decimal: minus * Number(m[2]) }
  const sign = m[2][last]
  const [whole, part] = [m[2].slice(0, last), m[2].slice(last + 1)]
  const groups = (s: string) => /^[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.test(s)
  if (/[.,]/.test(whole)) {
    // Two times the same sign: only thousands. Two signs: the last one is before the decimals.
    if (whole.includes(sign))
      return groups(m[2]) ? { thousands: minus * Number(m[2].replace(/\D/g, '')) } : null
    return groups(whole) ? { sign, decimal: minus * Number(whole.replace(/\D/g, '') + '.' + part) } : null
  }
  // A zero before the sign, more than three digits before it, or not three after it: these are decimals.
  return {
    sign,
    decimal: minus * Number((whole || '0') + '.' + part),
    ...(groups(m[2]) && { thousands: minus * Number(whole + part) }),
  }
}
/** The same text as another number, when it can be two. */
export function otherNumber(text: string, value: unknown): number | undefined {
  const n = numberIn(text)
  if (n?.decimal === undefined || n.thousands === undefined) return undefined
  return value === n.decimal ? n.thousands : n.decimal
}
/** One sentence about a number that a person could read in two ways. */
export function twoWays(text: string, value: unknown): string {
  const other = otherNumber(text, value)
  if (other === undefined) return ''
  // Four digits after the point cannot be thousands.
  const way = String(other) + (/\.\d{3}$/.test(String(other)) ? '0' : '')
  return (
    'Atlas reads “' +
    text.trim() +
    '” as ' +
    String(value) +
    '. If it is ' +
    String(other) +
    ', write ' +
    way
  )
}

/**
 * A number as people write it: `1,234.5`, `3,5`, `€ 12` or `45%`. `comma` says that the comma is before the decimals.
 * Without it, a comma between a digit and three digits is a sign for thousands. Null means that this is not a number.
 */
export function readNumber(text: string, comma?: boolean): number | null {
  const n = numberIn(text)
  if (!n) return null
  if (n.decimal === undefined || n.thousands === undefined) return n.decimal ?? n.thousands ?? null
  return (n.sign === ',') === (comma ?? false) ? n.decimal : n.thousands
}
/**
 * True when some numbers have a comma before their decimals. One clear number tells it for the others. Without one,
 * `near`, a usual value of the column, tells it: `1,250` between costs of 2 and 3 is 1.25.
 */
export function usesComma(cells: readonly string[], near?: number): boolean | undefined {
  const all = cells.flatMap((c) => numberIn(c) ?? [])
  const clear = new Set(all.flatMap((n) => (n.sign && n.thousands === undefined ? [n.sign === ','] : [])))
  if (clear.size) return clear.size === 1 ? [...clear][0] : undefined
  if (!near) return undefined
  const far = (v: number) => Math.abs(Math.log10(Math.abs(v) / near))
  let lead = 0
  for (const n of all)
    if (n.decimal && n.thousands) {
      // The editor itself writes a point before the decimals, so a point needs a better reason to be another sign.
      const by = far(n.thousands) - far(n.decimal)
      lead += n.sign === ',' ? by : -(by + 1)
    }
  return lead ? lead > 0 : undefined
}
/** How to read the numbers for a column: from all that comes with them, and then from the values that it has. */
export const commaIn = (sheet: Sheet, c: Column, own: readonly string[], all: readonly string[] = own) =>
  c.type === 'number' ? (usesComma(all) ?? usesComma(own, sheet.usual(c))) : undefined

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const two = (v: string | number) => String(v).padStart(2, '0')
/** A date as text that sorts: `2026-12` or `2026-12-25`. The day comes first in `25/12/2026`. */
function readDate(text: string): string | null {
  const t = text.trim()
  let y = '',
    m = 0,
    d = 0
  let q = /^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?(?:[T ].*)?$/.exec(t)
  if (q) [y, m, d] = [q[1], Number(q[2]), Number(q[3] ?? 0)]
  else if ((q = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t)))
    [y, m, d] = [q[3], Number(q[2]), Number(q[1])]
  else if ((q = /^(?:(\d{1,2})\.?\s+)?([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/i.exec(t)))
    [y, m, d] = [q[3], months.indexOf(q[2].toLowerCase()) + 1, Number(q[1] ?? 0)]
  const last = m && new Date(Date.UTC(Number(y), m, 0)).getUTCDate()
  if (!y || m < 1 || m > 12 || d > last || (q?.[3] !== undefined && !d && q[0].startsWith(q[1] + '-')))
    return null
  return y + '-' + two(m) + (d ? '-' + two(d) : '')
}

/** Names with a semicolon between them. A comma separates them only when each part is a known name. */
function readNames(text: string, known: readonly string[] = []): string[] {
  let parts = text.split(/[;\n]/)
  if (parts.length === 1 && text.includes(',')) {
    const have = new Set(known.map((k) => k.toLowerCase()))
    const list = text.split(',').map((p) => p.trim())
    if (!have.has(text.trim().toLowerCase()) && list.every((p) => have.has(p.toLowerCase()))) parts = list
  }
  const seen = new Set<string>()
  return parts
    .map((p) => p.trim())
    .filter((p) => p && !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()))
}

export type Parsed = { ok: true; value: unknown } | { ok: false; why: string }

/** The limits of a column with numbers: those that the model gives, or a scale such as 1 to 5. */
export function limitsOf(c: Column, model: ModelInput): [number, number] | null {
  const m = c.measure
  if (!m || m.type !== 'number') return null
  if (model.measures?.[m.id]?.domain && m.aggregate !== 'sum') return [m.domain[0], m.domain[1]]
  if (m.aggregate === 'sum') return [0, Infinity]
  if (['maturity', 'target', 'importance', 'partner'].includes(m.role ?? '') && m.coverage > 0)
    return [m.domain[0], m.domain[1]]
  return null
}

/** Read a text for one cell. An empty text removes the value. `row` is the capability, when there is only one. */
export function read(sheet: Sheet, c: Column, text: string, comma?: boolean, row?: string): Parsed {
  const t = text.trim()
  if (c.type === 'series')
    return { ok: false, why: c.label + ' is a row of values. The grid cannot change it' }
  if (!t)
    return c.kind === 'name' ? { ok: false, why: 'A capability needs a name' } : { ok: true, value: null }
  if (c.kind === 'link') return sheet.links.read(t, c.id as Way, row)
  if (c.type === 'names') return { ok: true, value: readNames(t, sheet.known(c)) }
  if (mixed(sheet, c)) {
    // One text such as `TBD` makes a text of all numbers. A new number stays a number, and with the last text gone,
    // the column has numbers again.
    const v = readNumber(t, comma ?? usesComma([t], sheet.usual(c)))
    if (v !== null) return { ok: true, value: v }
  }
  if (c.type === 'number') {
    const v = readNumber(t, comma ?? commaIn(sheet, c, [t]))
    if (v === null) return { ok: false, why: '“' + short(t, 24) + '” is not a number' }
    const limits = limitsOf(c, sheet.atlas.input)
    if (limits && (v < limits[0] || v > limits[1]))
      return {
        ok: false,
        why:
          limits[1] === Infinity
            ? c.label + ' cannot be below 0'
            : c.label + ' goes from ' + limits[0] + ' to ' + limits[1],
      }
    return { ok: true, value: v }
  }
  if (c.type === 'date') {
    const v = readDate(t)
    return v ? { ok: true, value: v } : { ok: false, why: 'Write a date as 2026-12 or 2026-12-25' }
  }
  if (c.type === 'category') {
    const l = t.toLowerCase()
    const hit = c.measure!.categories.find(
      (x) => x.label.toLowerCase() === l || x.value.toLowerCase() === l,
    )
    return { ok: true, value: hit?.value ?? t }
  }
  return { ok: true, value: c.kind === 'name' ? t.replace(/\s+/g, ' ') : t }
}

/**
 * True when a cell shows this value already. A calculated value that comes back from a spreadsheet must not become an
 * own value of the group, because then it stays when a value below it changes.
 */
export function shows(sheet: Sheet, c: Column, n: CapabilityNode, text: string, value: unknown) {
  if (sheet.plain(c, n).trim() === text.trim()) return true
  const now = sheet.shown(c, n)
  const cents = (v: unknown) => Math.round(Number(v) * 100)
  return c.type === 'number' && !now.own && now.value !== undefined && cents(now.value) === cents(value)
}
/** The edits that give one cell a new value. */
export function put(sheet: Sheet, c: Column, id: string, value: unknown): Edit[] {
  const names = (value as string[] | null) ?? []
  if (c.kind === 'link') return sheet.links.edits(c.id as Way, id, names)
  return [
    c.kind === 'set' ? { do: 'list', set: c.id, id, names } : { do: 'set', id, values: { [c.id]: value } },
  ]
}
/** The names of a cell with some more, or with some less. */
export function namesWith(sheet: Sheet, c: Column, own: readonly string[], names: string[], more: boolean) {
  if (c.kind === 'link') return sheet.links.change(own, names, more)
  const has = (list: readonly string[], x: string) => list.some((y) => y.toLowerCase() === x.toLowerCase())
  return more ? [...own, ...names.filter((x) => !has(own, x))] : own.filter((x) => !has(names, x))
}
/** A column without a declared type that has numbers and also some other text. */
export const mixed = (sheet: Sheet, c: Column) =>
  c.kind === 'measure' &&
  c.type === 'text' &&
  !sheet.atlas.input.measures?.[c.id]?.type &&
  sheet.nodes.some((n) => typeof n.data[c.id] === 'number')

/** The types that a user can choose for a column with one value for each capability. */
export const typeNames = { number: 'Number', category: 'Category', date: 'Date', text: 'Text' } as const
/**
 * The edits that give a column another type, with its values in the new form. When some values do not fit, it is the
 * number of these.
 */
export function retype(sheet: Sheet, c: Column, type: keyof typeof typeNames): Edit[] | number {
  const all = sheet.nodes.filter((n) => given(n.data[c.id]))
  const texts = all.map((n) => String(n.data[c.id]))
  const comma = usesComma(
    texts.filter((_, i) => typeof all[i].data[c.id] !== 'number'),
    sheet.usual(c),
  )
  const edits: Edit[] = []
  let wrong = 0
  all.forEach((n, i) => {
    const old = n.data[c.id]
    const next =
      type === 'number'
        ? typeof old === 'number'
          ? old
          : readNumber(texts[i], comma)
        : type === 'date'
          ? readDate(texts[i])
          : texts[i]
    if (next === null) wrong++
    else if (next !== old) edits.push({ do: 'set', id: n.id, values: { [c.id]: next } })
  })
  if (wrong) return wrong
  const values = { type, ...(c.type === 'number' && { domain: null, bands: null, high: null, unit: null }) }
  return [{ do: 'measure', id: c.id, values: values as MeasureInput }, ...edits]
}

/**
 * A column that nobody declared gets its type from its values. The edit keeps the type, so that one new value
 * cannot make a text of all numbers.
 */
export function keepType(sheet: Sheet, columns: Iterable<Column>): Edit[] {
  return [...new Set(columns)].flatMap((c): Edit[] =>
    c.kind !== 'measure' ||
    sheet.atlas.input.measures?.[c.id]?.type ||
    c.type === 'number' ||
    mixed(sheet, c)
      ? []
      : [{ do: 'measure', id: c.id, values: { type: c.type } }],
  )
}

// Which rows --------------------------------------------------------------------------------------------

export type Test = 'empty' | 'filled' | 'below' | 'most' | 'is' | 'least' | 'above' | 'not' | 'has'
export const tests: Readonly<Record<Test, string>> = {
  empty: 'has no value',
  filled: 'has a value',
  below: 'is below',
  most: 'is at most',
  is: 'is',
  least: 'is at least',
  above: 'is above',
  not: 'is not',
  has: 'contains',
}
export const testsOf = (c: Column): Test[] =>
  c.type === 'number' || c.type === 'date'
    ? ['below', 'most', 'is', 'least', 'above', 'empty', 'filled']
    : c.type === 'category'
      ? ['is', 'not', 'empty', 'filled']
      : c.type === 'series'
        ? ['empty', 'filled']
        : ['has', 'is', 'empty', 'filled']

export interface Condition {
  column: string
  test: Test
  value?: string
}
export interface Filter {
  text: string
  conditions: readonly Condition[]
  /** Only these capabilities, for example those that changed. */
  only: { ids: ReadonlySet<string>; label: string } | null
}
export const noFilter: Filter = { text: '', conditions: [], only: null }
export const filters = (f: Filter) => !!(f.text.trim() || f.conditions.length || f.only)

/** A word at a time: each word is in the name or in the path, and at least one is in the name. */
function finds(words: readonly string[], n: CapabilityNode) {
  const own = plainOf(n)
  if (!words.some((w) => own.includes(w))) return false
  return words.every((w) => {
    for (let p: CapabilityNode | null = n; p; p = p.parent) if (plainOf(p).includes(w)) return true
    return false
  })
}
export const wordsOf = (text: string) => letters(text).split(/\s+/).filter(Boolean)

function passes(sheet: Sheet, c: Column, { test, value = '' }: Condition, n: CapabilityNode) {
  const own = sheet.own(c, n)
  // The value of a group is a result. Only a value that somebody gave can need work.
  if (n.children.length && own === undefined) return false
  const s = own === undefined ? sheet.shown(c, n) : undefined
  const v = own ?? s?.value
  if (test === 'empty') return v === undefined
  if (v === undefined) return test === 'not'
  if (test === 'filled') return true
  if (c.type === 'number' || c.type === 'date') {
    const wish = c.type === 'date' ? readDate(value) : readNumber(value)
    if (wish === null) return false
    const have = c.type === 'date' ? (typeof v === 'number' ? day(v) : String(v)) : Number(v)
    // A month is before each day in it, but `is 2026-12` finds all of them.
    if (test === 'is') return typeof wish === 'string' ? String(have).startsWith(wish) : have === wish
    return test === 'below'
      ? have < wish
      : test === 'most'
        ? have <= wish
        : test === 'least'
          ? have >= wish
          : have > wish
  }
  const list = c.type === 'names' ? [...(v as string[]), ...(s?.more ? [s.more] : [])] : [written(c, v)]
  if (c.kind === 'link') list.push(...list.map(bare))
  const wish = letters(value.trim())
  if (test === 'has') return list.some((x) => letters(x).includes(wish))
  const is = list.some((x) => letters(x) === wish)
  return test === 'not' ? !is : is
}

/** The capabilities that a filter finds. */
export function hitsOf(sheet: Sheet, f: Filter, columns: readonly Column[]): Set<string> {
  const words = wordsOf(f.text)
  const conditions = f.conditions.flatMap((q) => {
    const c = columns.find((x) => x.key === q.column)
    return c ? [[c, q] as const] : []
  })
  const hits = new Set<string>()
  for (const n of sheet.nodes) {
    if (f.only && !f.only.ids.has(n.id)) continue
    if (words.length && !finds(words, n)) continue
    if (conditions.every(([c, q]) => passes(sheet, c, q, n))) hits.add(n.id)
  }
  return hits
}

export interface Order {
  column: string
  down: boolean
}
/** The capabilities at the lowest level, in the order of a column. Those without a value come last. */
export function sorted(sheet: Sheet, c: Column, down: boolean, hits: ReadonlySet<string> | null): string[] {
  const leaves = sheet.atlas.leaves.filter((l) => !hits || hits.has(l.id))
  const rows = leaves.map((l) => {
    const s = c.kind === 'name' ? { value: l.name, text: l.name } : sheet.shown(c, l)
    const v = s.value === undefined ? null : c.type === 'number' ? Number(s.value) : s.text
    return { id: l.id, v }
  })
  const words = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
  const turn = down ? -1 : 1
  return rows
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === b.v ? 0 : a.v === null ? 1 : -1
      return (
        turn *
        (typeof a.v === 'number' && typeof b.v === 'number'
          ? a.v - b.v
          : words.compare(String(a.v), String(b.v)))
      )
    })
    .map((r) => r.id)
}

/** One line of the grid. */
export interface Row {
  id: string
  node: CapabilityNode
  level: number
  kids: boolean
  open: boolean
  /** The filter did not find it. It is there because of a capability below it. */
  dim: boolean
  /** The place between those with the same parent, from 1. */
  pos: number
  of: number
}
export interface Shape {
  /** The open capabilities. */
  open: ReadonlySet<string>
  hits?: ReadonlySet<string> | null
  /** In a filter: what the user closed, and what the user opened to see all that is inside. */
  shut?: ReadonlySet<string>
  wide?: ReadonlySet<string>
  /** A list without a tree, in this order. */
  flat?: readonly string[] | null
}
export function rowsOf(sheet: Sheet, { open, hits, shut, wide, flat }: Shape): Row[] {
  const rows: Row[] = []
  if (sheet.blank) return rows
  if (flat) {
    for (const id of flat) {
      const node = sheet.node(id)
      if (node)
        rows.push({ id, node, level: 1, kids: false, open: false, dim: false, pos: rows.length + 1, of: 0 })
    }
    for (const r of rows) r.of = rows.length
    return rows
  }
  const above = new Set<string>()
  if (hits)
    for (const id of hits)
      for (let p = sheet.node(id)?.parent; p && !above.has(p.id); p = p.parent) above.add(p.id)
  const walk = (list: readonly CapabilityNode[], level: number, all: boolean) => {
    list.forEach((node, i) => {
      const { id } = node
      const hit = !hits || hits.has(id)
      if (!hit && !all && !above.has(id)) return
      const kids = node.children.length > 0
      const full = !hits || (wide?.has(id) ?? false)
      const isOpen = kids && (hits ? full || (above.has(id) && !shut?.has(id)) : open.has(id))
      rows.push({ id, node, level, kids, open: isOpen, dim: !hit, pos: i + 1, of: list.length })
      if (isOpen) walk(node.children, level + 1, !hits || full)
    })
  }
  walk(sheet.kids(null), 1, !hits)
  return rows
}

/** What is open when the grid shows this many levels. */
export const openTo = (sheet: Sheet, level: number) =>
  new Set(sheet.nodes.filter((n) => n.children.length && n.depth < level).map((n) => n.id))
/** The most levels that give a list that a person can still look through. */
export function firstLevels(sheet: Sheet, most = 150) {
  const { levels } = sheet.atlas
  let sum = 0,
    deep = 1
  for (let l = 1; l <= levels.length; l++) {
    sum = sheet.nodes.reduce((a, n) => a + (n.depth <= l ? 1 : 0), 0)
    if (sum <= most) deep = l
  }
  return deep
}

// Move, merge and remove --------------------------------------------------------------------------------

/** The capabilities without those that go along with one above them, in the order of the tree. */
export function tops(sheet: Sheet, ids: Iterable<string>): CapabilityNode[] {
  const all = new Set(ids)
  return [...all]
    .flatMap((id) => sheet.node(id) ?? [])
    .filter((n) => {
      for (let p = n.parent; p; p = p.parent) if (all.has(p.id)) return false
      return true
    })
    .sort((a, b) => sheet.order.get(a.id)! - sheet.order.get(b.id)!)
}
/** What to call some capabilities in a sentence. */
export const called = (nodes: readonly { name: string }[]) =>
  nodes.length === 1 ? short(nodes[0].name) : capabilities(nodes.length)

/** Is `id` one of these, or inside one of them? */
export function within(sheet: Sheet, id: string | null, ids: ReadonlySet<string>) {
  for (let n = id === null ? undefined : sheet.node(id); n; n = n.parent ?? undefined)
    if (ids.has(n.id)) return true
  return false
}

/** The amounts of the model, such as the cost. A group shows the sum of its parts. */
const amountsOf = (sheet: Sheet) =>
  [...sheet.atlas.measures.values()].filter(
    (m) => m.type === 'number' && m.aggregate === 'sum' && m.coverage,
  )
/** The edit that moves one capability. The own amounts of the groups change with it, so that the total stays. */
const place = (sheet: Sheet, id: string, parent: string | null, at: number): Edit => {
  const add = amountsOf(sheet).map((m) => m.id)
  return { do: 'move', id, parent, at, ...(add.length && { add }) }
}
/**
 * Capabilities without an amount of their own, that these edits take out of a group with one. Nobody gave their part of
 * it, so the group keeps all, and the others in it show more than before. The user must read that.
 */
function shares(before: Sheet, now: Sheet, m: Measure, edits: readonly Edit[], say: (v: number) => string) {
  const own = (n: CapabilityNode) => typeof n.data[m.id] === 'number'
  const has = (n: CapabilityNode): boolean => own(n) || n.children.some(has)
  const empty = (n: CapabilityNode): boolean => !own(n) && (!n.children.length || n.children.some(empty))
  const ids = new Set(
    edits.flatMap((e) => (e.do === 'remove' || e.do === 'move' || e.do === 'merge' ? e.id : [])),
  )
  const gone: CapabilityNode[] = []
  const groups = new Set<CapabilityNode>()
  let sum = 0
  for (const e of edits) {
    if (e.do !== 'remove' && e.do !== 'move' && e.do !== 'merge') continue
    const n = before.node(e.id)
    if (!n || has(n) || within(before, n.parent?.id ?? null, ids)) continue
    let group = n.parent
    while (group && !own(group)) group = group.parent
    const to = e.do === 'move' ? (e.parent ?? null) : e.do === 'merge' ? e.into : null
    const share = before.atlas.number(m, n)
    if (!group || !share || within(before, to, new Set([group.id]))) continue
    gone.push(n)
    groups.add(group)
    sum += share
  }
  if (!gone.length) return []
  const one = gone.length === 1
  const others = [...groups].some((g) => now.node(g.id)?.children.some(empty))
  return [
    called(gone) +
      ' had no value of ' +
      (one ? 'its' : 'their') +
      ' own for ' +
      m.label +
      '. ' +
      (one ? 'Its' : 'Their') +
      ' share of ' +
      say(Number(Math.abs(sum) < 1 ? sum.toPrecision(2) : sum.toFixed(2))) +
      (m.unit ? ' ' + m.unit : '') +
      ' stays in ' +
      (groups.size === 1 ? short([...groups][0].name) : 'the groups above') +
      (others ? ', and goes to the other parts there' : ''),
  ]
}
/**
 * What a move, a merge or a removal did to the amounts of the capabilities that stay, with the total. It is empty when no value
 * is another one.
 */
export function amounts(before: Sheet, now: Sheet, edits: readonly Edit[]): string {
  return amountsOf(before)
    .flatMap((m) => {
      const say = (v: unknown) => (typeof v === 'number' ? numbers(0, 6).format(v) : 'no value')
      const unit = m.unit ? ' ' + m.unit : ''
      const other = now.nodes.filter((n) => {
        const o = before.node(n.id)
        return o && o.data[m.id] !== n.data[m.id]
      })
      const [was, is] = [before.atlas.overall(m), now.atlas.overall(m)]
      const kept = shares(before, now, m, edits, say)
      const [n] = other
      const own =
        other.length === 1
          ? m.label +
            ' of ' +
            short(n.name) +
            ' goes from ' +
            say(before.atlas.value(m, before.node(n.id)!)) +
            ' to ' +
            say(now.atlas.value(m, n)) +
            unit
          : other.length
            ? m.label + ' of ' + capabilities(other.length) + ' changes'
            : ''
      if (say(was) !== say(is))
        return [
          (own && own + '. ') +
            'The total of ' +
            m.label +
            ' goes from ' +
            say(was) +
            ' to ' +
            say(is) +
            unit,
          ...kept,
        ]
      return [
        ...(own ? [own + ', and the total stays ' + say(is) + (other.length === 1 ? '' : unit)] : []),
        ...kept,
      ]
    })
    .join('. ')
}

/** Move some capabilities into a parent, before one of its children or at the end. Those already there do not move. */
export function moveTo(
  sheet: Sheet,
  ids: Iterable<string>,
  parent: string | null,
  before: string | null = null,
): Edit[] {
  const moved = tops(sheet, ids)
  const set = new Set(moved.map((n) => n.id))
  if (within(sheet, parent, set)) return []
  const now = sheet.kids(parent).map((n) => n.id)
  const list = [...now]
  // The place in front of a capability that moves too is the place in front of the next one that stays.
  let stay = before
  while (stay && set.has(stay)) stay = now[now.indexOf(stay) + 1] ?? null
  const edits: Edit[] = []
  for (const { id } of moved) {
    const old = list.indexOf(id)
    if (old >= 0) list.splice(old, 1)
    const at = stay ? list.indexOf(stay) : list.length
    list.splice(at, 0, id)
    edits.push(place(sheet, id, parent, at))
  }
  return list.length === now.length && list.every((id, i) => id === now[i]) ? [] : edits
}

/** One level down: into the capability before it. */
export function indent(
  sheet: Sheet,
  ids: Iterable<string>,
): { edits: Edit[]; into: CapabilityNode | null } {
  const list = tops(sheet, ids)
  const set = new Set(list.map((n) => n.id))
  const edits: Edit[] = []
  let into: CapabilityNode | null = null
  // Each run of neighbours goes into the one before the run.
  const ends = new Map<string, number>()
  for (const n of list) {
    const all = sheet.kids(n.parent?.id ?? null)
    let at = all.indexOf(n) - 1
    while (at >= 0 && set.has(all[at].id)) at--
    if (at < 0) continue
    into = all[at]
    const next = ends.get(into.id) ?? into.children.length
    ends.set(into.id, next + 1)
    edits.push(place(sheet, n.id, into.id, next))
  }
  return { edits, into }
}
/** One level up: after the capability that it is in. */
export function outdent(sheet: Sheet, ids: Iterable<string>): Edit[] {
  const groups = new Map<CapabilityNode, string[]>()
  for (const n of tops(sheet, ids))
    if (n.parent) groups.set(n.parent, [...(groups.get(n.parent) ?? []), n.id])
  const edits: Edit[] = []
  // From the end, so that the places in front do not change.
  for (const [p, list] of [...groups].reverse()) {
    const at = sheet.kids(p.parent?.id ?? null).indexOf(p)
    list.forEach((id, i) => edits.push(place(sheet, id, p.parent?.id ?? null, at + 1 + i)))
  }
  return edits
}
/** One place up or down. At the end of its parent, it goes into the next one of the same level. */
export function shift(sheet: Sheet, ids: Iterable<string>, step: 1 | -1): Edit[] {
  const list = tops(sheet, ids)
  if (!list.length) return []
  const parent = list[0].parent
  if (list.some((n) => n.parent !== parent)) return []
  const set = new Set(list.map((n) => n.id))
  const all = sheet.kids(parent?.id ?? null)
  if (step < 0) {
    const before = all[all.indexOf(list[0]) - 1]
    if (before) return moveTo(sheet, set, parent?.id ?? null, before.id)
  } else {
    const at = all.indexOf(list.at(-1)!)
    if (at < all.length - 1) return moveTo(sheet, set, parent?.id ?? null, all[at + 2]?.id ?? null)
  }
  if (!parent) return []
  const around = sheet.kids(parent.parent?.id ?? null)
  const next = around[around.indexOf(parent) + step]
  return next ? moveTo(sheet, set, next.id, step > 0 ? (next.children[0]?.id ?? null) : null) : []
}

/** Make one capability of some. The amounts become the sum. */
export function mergeInto(sheet: Sheet, ids: Iterable<string>, into: string): Edit[] {
  const add = amountsOf(sheet).map((m) => m.id)
  return [...new Set(ids)]
    .filter((id) => id !== into && sheet.node(id))
    .sort((a, b) => sheet.order.get(b)! - sheet.order.get(a)!)
    .map((id) => ({ do: 'merge', id, into, add }))
}

/** Remove capabilities with all inside them. A model needs one, so the last one gives way to an empty row. */
export function removeAll(
  sheet: Sheet,
  ids: Iterable<string>,
): { edits: Edit[]; gone: number; list: CapabilityNode[] } {
  const list = tops(sheet, ids)
  const gone = list.reduce((a, n) => a + 1 + sheet.inside(n), 0)
  const add = amountsOf(sheet).map((m) => m.id)
  const edits: Edit[] = list.map((n) => ({ do: 'remove', id: n.id, add }))
  if (gone === sheet.nodes.length) edits.push({ do: 'add', capability: { name: blankName } })
  return { edits, gone, list }
}

/** Those that have another one of these inside. */
export function groupsOf(sheet: Sheet, ids: Iterable<string>): Set<string> {
  const groups = new Set<string>()
  for (const id of ids)
    for (let p = sheet.node(id)?.parent; p && !groups.has(p.id); p = p.parent) groups.add(p.id)
  return groups
}
/**
 * Which of the selected capabilities get a value. A capability above others gets one only when it has its own value,
 * or when nothing inside it is selected. Its combined value comes from those below. This is also so for names: an
 * owner of a group is the owner of all inside it, so the old name must not stay there.
 */
export function targets(sheet: Sheet, ids: ReadonlySet<string>, c: Column): CapabilityNode[] {
  const groups = groupsOf(sheet, ids)
  return [...ids]
    .flatMap((id) => sheet.node(id) ?? [])
    .filter((n) => !groups.has(n.id) || sheet.own(c, n) !== undefined)
    .sort((a, b) => sheet.order.get(a.id)! - sheet.order.get(b.id)!)
}
export const keepCalculated = (n: number, c?: Column) =>
  capabilities(n) +
  (c?.type === 'names'
    ? (n === 1 ? ' has' : ' have') + ' no names of ' + (n === 1 ? 'its' : 'their') + ' own, and no change'
    : (n === 1 ? ' keeps its' : ' keep their') + ' calculated value')

/**
 * The copies of some capabilities, with all inside them, and the edits that put their names in the sets again. A copy
 * has the links of its row too. A link between two capabilities of the copy is a link between their copies.
 *
 * `then` is the model at the moment when the person copied the rows. The copy has the state from that moment, as the
 * clipboard has, also when a row changed or went away after it.
 */
export function copies(
  sheet: Sheet,
  ids: Iterable<string>,
  parent: string | null,
  at: number,
  then = sheet,
): { edits: Edit[]; ids: string[] } {
  const edits: Edit[] = []
  const used = new Set(sheet.order.keys())
  const made: string[] = []
  const twin = new Map<string, string>()
  const data = then === sheet ? (n: CapabilityNode) => n.data : dataThen(then, sheet)
  // The sets are the same as at the copy, or the copies get the places from that moment.
  const placed = then === sheet || then.atlas.input.sets === sheet.atlas.input.sets
  const visit = (n: CapabilityNode): { id: string; name: string } => {
    let id = n.id + '-copy'
    for (let i = 2; used.has(id); i++) id = n.id + '-copy-' + i
    used.add(id)
    twin.set(n.id, id)
    if (placed && sheet.order.has(n.id)) edits.push({ do: 'places', id, of: n.id })
    const { children: _, ...own } = data(n) as { children?: unknown }
    return { ...own, name: n.name, id, ...(n.children.length ? { children: n.children.map(visit) } : {}) }
  }
  const adds: Edit[] = tops(then, ids).map((n, i) => {
    const capability = visit(n)
    made.push(capability.id)
    return { do: 'add', capability, parent, at: at + i }
  })
  if (!placed) edits.push(...placesThen(then, sheet, twin))
  // A link to a capability that the model does not have, or to itself, says nothing. It stays only at the original.
  const real = (id: string) => then.order.has(id) && (twin.has(id) || sheet.order.has(id))
  for (const { from, to, ...values } of then.atlas.input.links ?? [])
    if ((twin.has(from) || twin.has(to)) && real(from) && real(to) && from !== to)
      edits.push({ do: 'link', from: twin.get(from) ?? from, to: twin.get(to) ?? to, values })
  return { edits: [...adds, ...edits], ids: made }
}
/**
 * The values of a row at an earlier moment. When a column has another type or unit now, or when it went away, an old
 * value can be wrong there. Then the copy gets the value that the row has now.
 */
function dataThen(then: Sheet, now: Sheet) {
  const other = new Set<string>()
  for (const m of then.atlas.measures.values()) {
    const next = now.atlas.measures.get(m.id)
    if (next ? next.type !== m.type || next.unit !== m.unit : m.declared) other.add(m.id)
  }
  return (n: CapabilityNode) => {
    const old = Object.entries(n.data).filter(([k]) => !other.has(k))
    const values = Object.entries(now.node(n.id)?.data ?? {}).filter(([k]) => other.has(k))
    return Object.fromEntries([...old, ...values])
  }
}
/** The items of each set with the copies in them: where the rows were at an earlier moment, and with the values of then. */
function placesThen(then: Sheet, now: Sheet, twin: ReadonlyMap<string, string>): Edit[] {
  return Object.entries(now.atlas.input.sets ?? {}).flatMap(([set, { items }]): Edit[] => {
    const next = [...(items ?? [])]
    const before = then.atlas.input.sets?.[set]?.items ?? []
    // An item can have a new name now. It is still the same item. Two items can also have one name.
    const same = (a: ItemInput | undefined, b: ItemInput) =>
      !!a && a.id === b.id && (!!b.id || a.name === b.name)
    let any = false
    before.forEach((it, i) => {
      const more = (it.capabilities ?? []).flatMap((c) => {
        const id = twin.get(typeof c === 'string' ? c : c.capability)
        return id === undefined ? [] : [typeof c === 'string' ? id : { ...c, capability: id }]
      })
      if (!more.length) return
      any = true
      const at = same(next[i], it) ? i : next.findIndex((x) => same(x, it))
      // When it went away, a new one with its name can stand in its place, but not one that was another item before.
      const by = at < 0 ? next.findIndex((x) => x.name === it.name && !before.some((o) => same(o, x))) : at
      if (by < 0) next.push({ ...it, capabilities: more })
      else next[by] = { ...next[by], capabilities: [...(next[by].capabilities ?? []), ...more] }
    })
    return any ? [{ do: 'define', set, values: { items: next } }] : []
  })
}

/** The capabilities that are new, moved or not the same as before, for example after an undo. */
export function changed(before: Sheet, now: Sheet): string[] {
  const sets = Object.keys(now.atlas.input.sets ?? {}).filter(
    (s) => before.atlas.input.sets?.[s] !== now.atlas.input.sets?.[s],
  )
  // A new link changes two capabilities. The side with fewer of them is where the user worked.
  const linked = (() => {
    if (before.atlas.input.links === now.atlas.input.links) return new Set<string>()
    const sides = (['needs', 'feeds'] as const).map((way) =>
      now.nodes
        .filter((n) => String(before.links.texts(way, n.id)) !== String(now.links.texts(way, n.id)))
        .map((n) => n.id),
    )
    return new Set(sides[1].length < sides[0].length ? sides[1] : sides[0])
  })()
  const parent = (n: CapabilityNode) => n.parent?.id ?? null
  const same = (a: CapabilityNode, b: CapabilityNode) =>
    a.data === b.data ||
    Object.keys({ ...a.data, ...b.data }).every((k) => k === 'children' || a.data[k] === b.data[k])
  const other = now.nodes.filter((n) => {
    const o = before.node(n.id)
    return (
      !o ||
      parent(o) !== parent(n) ||
      !same(o, n) ||
      linked.has(n.id) ||
      sets.some((s) => before.names(s, n.id).join('\n') !== now.names(s, n.id).join('\n'))
    )
  })
  // Only the order of some neighbours is another one.
  const list = other.length
    ? other
    : now.nodes.filter((n) => before.kids(parent(n))[now.kids(parent(n)).indexOf(n)]?.id !== n.id)
  return list.map((n) => n.id)
}
