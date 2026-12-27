import { colorOf, readBands } from './bands.js'
import { guessRole, measureRoles, setRoles } from './roles.js'
import { ModelError } from './types.js'
import { visible } from './words.js'
import type {
  Aggregate,
  AtlasInput,
  CapabilityInput,
  Issue,
  Item,
  ItemInput,
  ItemSet,
  Link,
  Measure,
  MeasureInput,
  MeasureType,
  ModelInput,
  Node,
  Step,
} from './types.js'

const reserved = new Set(['id', 'name', 'short', 'description', 'children', 'collapsed'])
/** `2026-11`, without a day. */
export const isMonth = (v: unknown): v is string => /^\d{4}-\d{2}$/.test(String(v))
/** `2026-11` or `2026-11-30`, at the start of a text. */
export const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?/.test(v)

/** Months since year 0, with days as a fraction. */
export function toMonths(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return y * 12 + (m - 1) + ((d || 1) - 1) / 31
}

/** Months since year 0, for the day of a model or for an end. Only a month, such as `2026-11`, is its last day. */
export function dayNumber(date: string) {
  const [y, m] = date.split('-').map(Number)
  return toMonths(isMonth(date) ? date + '-' + new Date(Date.UTC(y, m, 0)).getUTCDate() : date)
}

export interface AtlasOptions {
  /** Show only what is below this capability. */
  focus?: string
  /** The deepest level to show, from 1. Deeper values are combined. */
  level?: number
  /** Show a single root as a domain. Without this, its children are the domains. */
  root?: boolean
  /** The date of today, such as `2026-12-26`. A model without `asOf` counts its ages from this date. */
  now?: string
  /**
   * The places of some domains in the list of colours, by id. A model with only a part of another one keeps the colours
   * of that one.
   */
  tones?: Readonly<Record<string, number>>
}

/** The value of today and the target of a node, from the same parts. */
export interface Pair {
  now: number
  target: number
  part: [number, number]
}

/** A capability that a search finds. It can be at a level that is not visible now. */
export interface Hit {
  id: string
  name: string
  short: string
  /** The level in the full model, from 1. */
  level: number
  /** The names of the capabilities above it, from the top. */
  path: string[]
  /** The visible capability that stands for it, when there is one. */
  node?: Node
}

function rootsOf(input: AtlasInput): { model: ModelInput; roots: readonly CapabilityInput[] } {
  if (Array.isArray(input)) return { model: {}, roots: input }
  if (!input || typeof input !== 'object')
    throw new ModelError('invalid-model', 'Expected a model, a capability or a list of capabilities')
  const model = input as ModelInput
  const roots = model.roots ?? model.capabilities ?? (model.tree ? [model.tree] : undefined)
  if (roots) {
    if (!Array.isArray(roots)) throw new ModelError('invalid-model', 'The capabilities must be a list')
    return { model, roots }
  }
  const single = input as CapabilityInput
  if (typeof single.name === 'string' && typeof single.id === 'string')
    return { model: {}, roots: [single] }
  throw new ModelError('invalid-model', 'The model has no `roots`, `capabilities` or `tree`')
}

interface Raw {
  id: string
  name: string
  input: CapabilityInput
  parent: Raw | null
  children: Raw[]
  /** The number of capabilities below it, at all levels. */
  inside: number
  /** The number of capabilities at the lowest level in it. A capability with nothing below it counts itself. */
  ends: number
}

function read(roots: readonly CapabilityInput[], issues: Issue[]) {
  const byId = new Map<string, Raw>()
  const visit = (input: CapabilityInput, parent: Raw | null, path: string): Raw => {
    if (!input || typeof input !== 'object' || Array.isArray(input))
      throw new ModelError('invalid-capability', 'Expected a capability at ' + path)
    const name = typeof input.name === 'string' ? visible(input.name).trim() : ''
    if (!name) throw new ModelError('missing-name', 'The capability at ' + path + ' has no name')
    let id = typeof input.id === 'number' ? String(input.id) : input.id
    if (typeof id !== 'string' || !id.trim()) {
      id = path
      issues.push({
        code: 'missing-id',
        severity: 'warning',
        id,
        message: name + ' has no id. CapViz uses ' + id,
      })
    }
    if (byId.has(id)) throw new ModelError('duplicate-id', 'Two capabilities have the id ' + id, id)
    const raw: Raw = { id, name, input, parent, children: [], inside: 0, ends: 1 }
    byId.set(id, raw)
    const children = input.children ?? []
    if (!Array.isArray(children))
      throw new ModelError('invalid-children', 'The children of ' + name + ' must be a list', id)
    raw.children = children.map((c, i) => visit(c, raw, path + '.' + (i + 1)))
    raw.inside = raw.children.reduce((a, c) => a + 1 + c.inside, 0)
    raw.ends = raw.children.reduce((a, c) => a + c.ends, 0) || 1
    return raw
  }
  return { roots: roots.map((r, i) => visit(r, null, String(i + 1))), byId }
}

function typeOf(values: unknown[]): MeasureType {
  if (values.every((v) => typeof v === 'number')) return 'number'
  if (values.every((v) => Array.isArray(v) && v.length > 1 && v.every((x) => typeof x === 'number')))
    return 'series'
  if (values.every(isDate)) return 'date'
  if (values.every((v) => typeof v === 'string' || typeof v === 'boolean')) {
    const distinct = new Set(values.map(String)).size
    return distinct <= 12 && distinct < Math.max(3, values.length) ? 'category' : 'text'
  }
  return 'text'
}

/** Round up to 1, 2, 2.5 or 5 times a power of ten. */
export function nice(v: number) {
  if (!(v > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= v * 0.999)!
}

function scaleOf(values: number[], role: string | undefined): [number, number] {
  const lo = Math.min(...values),
    hi = Math.max(...values)
  if (role === 'maturity' || role === 'target' || role === 'importance' || role === 'partner') {
    if (lo >= 1 && hi <= 5) return [1, 5]
    if (lo >= 0 && hi <= 5) return [0, 5]
    if (lo >= 0 && hi <= 10) return [0, 10]
    if (lo >= 0 && hi <= 100) return [0, 100]
  }
  if (lo >= 0) return [0, hi > 50 && hi <= 100 ? 100 : nice(hi)]
  const m = nice(Math.max(-lo, hi))
  return [-m, m]
}

/** How a group gets its value, when it is not the mean. A group works again with its slowest part. */
const together: Readonly<Record<string, Aggregate>> = {
  cost: 'sum',
  people: 'sum',
  restart: 'max',
  tolerance: 'min',
}

const types: readonly string[] = ['number', 'category', 'date', 'series', 'text']

/** Remove a declaration that CapViz cannot use, and tell which one it is. */
function checked(id: string, d: MeasureInput, issues: Issue[]) {
  const { type, aggregate, domain, bands: _, high, ...rest } = d
  const drop = (key: string, value: unknown) => {
    issues.push({
      code: 'invalid-measure',
      severity: 'warning',
      id,
      message: 'The measure ' + id + ' has an unknown ' + key + ': ' + JSON.stringify(value),
    })
  }
  if (high !== undefined && high !== 'good' && high !== 'bad') drop('high', high)
  const scale = domain?.length === 2 && domain.every(Number.isFinite) && domain[0] < domain[1]
  if (type !== undefined && !types.includes(type)) drop('type', type)
  if (aggregate !== undefined && !Object.hasOwn(combine, aggregate)) drop('aggregate', aggregate)
  if (domain && !scale) drop('domain', domain)
  return {
    ...rest,
    type: types.includes(type ?? '') ? (type as MeasureType) : undefined,
    aggregate: Object.hasOwn(combine, aggregate ?? '') ? (aggregate as Aggregate) : undefined,
    domain: scale ? ([domain[0], domain[1]] as const) : undefined,
  }
}

/** The bands of a measure. A form that CapViz cannot use gives an issue, and the measure keeps its scale. */
function bandsOf(
  id: string,
  d: MeasureInput,
  type: MeasureType,
  role: string | undefined,
  issues: Issue[],
) {
  if (d.bands === undefined || d.bands === null) return undefined
  const tell = (text: string) =>
    issues.push({
      code: 'invalid-bands',
      severity: 'warning',
      id,
      message: 'The list `bands` of the measure ' + id + ' ' + text,
    })
  if (type !== 'number' && type !== 'date') {
    tell('has no effect, because the measure is not a number')
    return undefined
  }
  const high = d.high === 'good' || d.high === 'bad' ? d.high : undefined
  const read = readBands(d.bands, role, high)
  if (typeof read === 'string') {
    tell(read)
    return undefined
  }
  read.notes.forEach(tell)
  return read.bands
}

const given = (v: unknown) => v !== undefined && v !== null && v !== ''

/** A capability that stands at the top level: a root, or a child of the only root. */
const highest = (raw: Raw, single: boolean) => !raw.parent || (single && !raw.parent.parent)

interface Attribute {
  measure: Measure
  /** True when the model gives the scale. */
  scaled: boolean
  own: ReadonlySet<Raw>
  /** The capabilities with a value of their own or below them. */
  above: ReadonlySet<Raw>
}

/** The attributes of the full model. They are the same for each focus and level. */
function readAttributes(
  all: Iterable<Raw>,
  declared: Readonly<Record<string, MeasureInput>>,
  issues: Issue[],
  single: boolean,
) {
  const values = new Map<string, unknown[]>()
  const owners = new Map<string, Set<Raw>>()
  for (const key of Object.keys(declared)) {
    values.set(key, [])
    owners.set(key, new Set())
  }
  for (const raw of all)
    for (const [key, v] of Object.entries(raw.input)) {
      // The colour of a domain is not a fact about it.
      if (reserved.has(key) || !given(v) || (key === 'color' && highest(raw, single))) continue
      if (!values.has(key)) {
        values.set(key, [])
        owners.set(key, new Set())
      }
      values.get(key)!.push(v)
      owners.get(key)!.add(raw)
    }
  const result = new Map<string, Attribute>()
  for (const [id, list] of values) {
    const d = checked(id, declared[id] ?? {}, issues)
    const type = d.type ?? (list.length ? typeOf(list) : 'number')
    const role = d.role ?? (type === 'text' ? undefined : guessRole(id, d.label))
    const numbers = (type === 'series' ? (list as number[][]).flat() : list).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    )
    const named = Object.entries(d.categories ?? {}).map(([value, c]) =>
      typeof c === 'string' ? { value, label: c } : { value, label: c.label ?? value, color: c.color },
    )
    const seen = type === 'category' ? [...new Set(list.map(String))] : []
    const own = owners.get(id)!
    const above = new Set<Raw>()
    for (const raw of own) for (let r: Raw | null = raw; r && !above.has(r); r = r.parent) above.add(r)
    const measure: Measure = {
      ...d,
      id,
      label:
        d.label ??
        id
          .replace(/([a-z])([A-Z])/g, '$1 $2')
          .replace(/[_-]+/g, ' ')
          .replace(/^./, (c) => c.toUpperCase()),
      type,
      role,
      unit: d.unit ?? '',
      domain: d.domain ?? (numbers.length ? scaleOf(numbers, role) : [0, 1]),
      aggregate: d.aggregate ?? (role && Object.hasOwn(together, role) ? together[role] : 'mean'),
      categories: [
        ...named,
        ...seen.filter((v) => !named.some((n) => n.value === v)).map((v) => ({ value: v, label: v })),
      ],
      coverage: 0,
      declared: id in declared,
    }
    const bands = bandsOf(id, declared[id] ?? {}, type, role, issues)
    if (bands) measure.bands = bands
    result.set(id, { measure, scaled: !!d.domain, own, above })
  }
  return result
}

/** One number from many. Each value comes with the number of capabilities that it stands for. */
const combine: Record<Aggregate, (v: [value: number, stands: number][]) => number> = {
  sum: (v) => v.reduce((a, [x]) => a + x, 0),
  mean: (v) => v.reduce((a, [x, w]) => a + x * w, 0) / v.reduce((a, [, w]) => a + w, 0),
  max: (v) => v.reduce((a, [x]) => Math.max(a, x), -Infinity),
  min: (v) => v.reduce((a, [x]) => Math.min(a, x), Infinity),
}

/** What all atlases of one model have in common. */
interface Base {
  model: ModelInput
  roots: Raw[]
  byId: Map<string, Raw>
  attributes: Map<string, Attribute>
  issues: Issue[]
  made: Map<string, Atlas>
}

const keyOf = (o: AtlasOptions) =>
  JSON.stringify([
    o.focus ?? null,
    o.level ?? 0,
    !!o.root,
    o.now ?? '',
    Object.entries(o.tones ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)),
  ])

function baseOf(input: AtlasInput): Base {
  const { model, roots: list } = rootsOf(input)
  const issues: Issue[] = []
  // What a file reader could not use, such as a row of a sheet without a name.
  if (Array.isArray(model.issues))
    for (const i of model.issues as readonly Partial<Issue>[])
      if (typeof i?.message === 'string')
        issues.push({
          ...i,
          code: String(i.code ?? 'import'),
          severity: i.severity ?? 'warning',
          message: i.message,
        })
  const { roots, byId } = read(list, issues)
  if (!roots.length) throw new ModelError('empty-model', 'The model has no capabilities')
  const single = roots.length === 1
  for (const raw of byId.values())
    if (given(raw.input.color) && highest(raw, single) && !colorOf(raw.input.color))
      issues.push({
        code: 'invalid-color',
        severity: 'warning',
        id: raw.id,
        message:
          'CapViz does not know the colour ' +
          JSON.stringify(raw.input.color) +
          ' of ' +
          raw.name +
          '. Write it as #0A3D62',
      })
  return {
    model: model.roots === list ? model : { ...model, roots: list },
    roots,
    byId,
    attributes: readAttributes(byId.values(), model.measures ?? {}, issues, single),
    issues,
    made: new Map(),
  }
}

/** True when a node is this group, or is somewhere below it. */
function within(node: Node, group: Node) {
  for (let n: Node | null = node; n && n.depth >= group.depth; n = n.parent) if (n === group) return true
  return false
}

/** Letters without case and accents, so that a search for "resume" finds "Résumé". */
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * One capability model, ready for every view. An atlas does not change the
 * input. It gives each view the same tree, values, links and sets.
 */
export class Atlas {
  readonly id: string
  readonly name: string
  readonly source: string
  readonly issues: Issue[] = []
  /** The top level that a reader sees. */
  readonly domains: Node[] = []
  readonly groups: Node[] = []
  readonly leaves: Node[] = []
  /** All visible nodes, parents before children. */
  readonly nodes: Node[] = []
  readonly measures: ReadonlyMap<string, Measure>
  readonly links: Link[] = []
  /**
   * The links of a group that has too many capabilities here. `links` has the other ones. The model does not say
   * which capability of the group needs which other one, so no picture makes a line for them.
   */
  readonly broad: Link[] = []
  readonly sets = new Map<string, ItemSet>()
  readonly input: ModelInput
  readonly options: AtlasOptions
  /**
   * The number of visible capabilities at each level, below the focus. The first number is level 1.
   * A capability that ends at a higher level counts at each level below it.
   */
  readonly levels: readonly number[]
  private readonly base: Base
  private readonly top: Raw[]
  private readonly byId = new Map<string, Node>()
  private readonly raw: Map<string, Raw>
  private readonly cache = new Map<string, unknown>()

  constructor(input: AtlasInput, options: AtlasOptions = {}, base = baseOf(input)) {
    this.base = base
    this.input = base.model
    this.options = options
    this.issues.push(...base.issues)
    this.raw = base.byId
    const { model, roots } = base
    this.top = roots
    let name = model.name
    if (options.focus !== undefined) {
      const f = this.raw.get(options.focus)
      if (!f)
        throw new ModelError('unknown-focus', 'No capability has the id ' + options.focus, options.focus)
      this.top = f.children.length ? f.children : [f]
      name = f.name
    } else if (roots.length === 1 && roots[0].children.length && !options.root) {
      this.top = roots[0].children
      name ??= roots[0].name
    }
    this.id = model.id ?? 'model'
    this.name = name ?? 'Capability map'
    this.source = model.source ?? model.name ?? ''
    this.levels = this.count()
    this.build(this.top, options.level ?? Infinity)
    this.measures = this.measure()
    this.connect(model)
    if (!base.made.has(keyOf(options))) base.made.set(keyOf(options), this)
  }

  private count() {
    const levels: number[] = []
    let ended = 0
    for (let row = this.top; row.length; row = row.flatMap((r) => r.children)) {
      levels.push(ended + row.length)
      ended += row.filter((r) => !r.children.length).length
    }
    return levels
  }

  private measure(): ReadonlyMap<string, Measure> {
    const raws = this.leaves.map((l) => this.raw.get(l.id)!)
    const whole = raws.every((r) => !r.children.length)
    const out = new Map<string, Measure>()
    for (const [id, { measure, scaled, own, above }] of this.base.attributes) {
      const known = (l: Raw) => {
        if (above.has(l)) return true
        for (let r = l.parent; r; r = r.parent) if (own.has(r)) return true
        return false
      }
      const m = { ...measure, coverage: raws.length ? raws.filter(known).length / raws.length : 0 }
      out.set(id, m)
      // A sum of many capabilities is larger than each of them, so it needs a scale of its own.
      if (!whole && !scaled && m.type === 'number' && m.aggregate === 'sum') {
        const sums = this.leaves
          .map((l) => this.joined(m, [this.raw.get(l.id)!]))
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
        if (sums.length) m.domain = scaleOf(sums, m.role)
      }
    }
    return out
  }

  private build(top: Raw[], level: number) {
    const node = (r: Raw, parent: Node | null, depth: number): Node => {
      const short = r.input.short
      return {
        id: r.id,
        name: r.name,
        short: typeof short === 'string' && short.trim() ? visible(short).trim() : r.name,
        description: typeof r.input.description === 'string' ? r.input.description : undefined,
        depth,
        index: 0,
        tone: 0,
        parent,
        children: [],
        leaves: [],
        domain: null!,
        group: null!,
        implicit: false,
        data: r.input,
        ...(highest(r, this.base.roots.length === 1) ? { color: colorOf(r.input.color) } : {}),
      }
    }
    const visit = (r: Raw, parent: Node | null, depth: number, domain: Node | null, group: Node | null) => {
      const n = node(r, parent, depth)
      n.domain = domain ?? n
      n.group = group ?? n
      this.nodes.push(n)
      this.byId.set(n.id, n)
      parent?.children.push(n)
      if (depth === 1) {
        n.index = this.domains.length
        this.domains.push(n)
      }
      if (r.children.length && depth < level) {
        if (depth === 2) {
          n.index = this.groups.length
          this.groups.push(n)
        }
        // Capabilities that sit directly in a domain get a group with the name of the domain.
        let run: Node | null = null
        for (const c of r.children) {
          const direct = depth === 1 && !(c.children.length && depth + 1 < level)
          if (direct && !run) {
            run = {
              ...n,
              id: n.id + '~' + this.groups.length,
              children: [],
              leaves: [],
              implicit: true,
              parent: n,
            }
            run.domain = n
            run.group = run
            run.index = this.groups.length
            this.groups.push(run)
          }
          if (!direct) run = null
          visit(c, n, depth + 1, n.domain, depth === 1 ? run : n.group)
        }
      } else {
        if (depth === 1) {
          const own: Node = {
            ...n,
            id: n.id + '~' + this.groups.length,
            children: [],
            leaves: [],
            implicit: true,
            parent: n,
          }
          own.group = own
          own.domain = n
          own.index = this.groups.length
          this.groups.push(own)
          n.group = own
        }
        n.index = this.leaves.length
        this.leaves.push(n)
        if (n.group.implicit) n.group.leaves.push(n)
        for (let p: Node | null = n; p; p = p.parent) p.leaves.push(n)
      }
    }
    for (const r of top) visit(r, null, 1, null, null)
    // A domain that is itself a leaf has its index among the leaves, but its colour is that of a domain.
    this.domains.forEach((d, i) => {
      if (d.children.length) d.index = i
      d.tone = this.options.tones?.[d.id] ?? i
    })
    for (const n of [...this.nodes, ...this.groups]) n.tone = n.domain.tone
  }

  /** The visible leaves that stand for a capability of the full model. */
  private resolve(id: string): Node[] {
    const own = this.byId.get(id)
    if (own) return own.leaves
    const n = this.visible(id)
    if (n) return n.children.length ? [] : [n]
    return this.around(id) ? this.leaves : []
  }

  /** True when the focus is this capability, or is somewhere below it. */
  private around(id: string) {
    for (let r = this.raw.get(this.options.focus ?? ''); r; r = r.parent ?? undefined)
      if (r.id === id) return true
    return false
  }

  private connect(model: ModelInput) {
    const known = (id: unknown, where: string) => {
      if (typeof id === 'string' && this.raw.has(id)) return true
      this.issues.push({
        code: 'unknown-capability',
        severity: 'warning',
        id: String(id),
        message: where + ' points to ' + id + ', which is not in the model',
      })
      return false
    }
    const merged = new Map<string, Link>()
    if (model.links && !Array.isArray(model.links))
      this.issues.push({
        code: 'invalid-links',
        severity: 'warning',
        message: 'The links must be a list, so the model has no links',
      })
    for (const l of Array.isArray(model.links) ? model.links : []) {
      if (!known(l?.from, 'A link') || !known(l?.to, 'A link')) continue
      if (this.around(l.from) || this.around(l.to)) continue
      const suppliers = this.resolve(l.from),
        receivers = this.resolve(l.to)
      const delay = typeof l.delay === 'number' ? Math.max(0, l.delay) : undefined
      const [weight, kind] = [l.weight ?? 1, l.kind]
      // A link of a group stands for all its capabilities. Between two large groups, that says nothing about a pair.
      if (suppliers.length * receivers.length > 16) {
        const [from, to] = [this.visible(l.from)!, this.visible(l.to)!]
        if (from !== to) this.broad.push({ from, to, delay, weight, kind })
        continue
      }
      for (const from of suppliers)
        for (const to of receivers) {
          if (from === to) continue
          const key = from.id + '\n' + to.id
          const old = merged.get(key)
          if (old) {
            old.weight += weight
            if (delay !== undefined) old.delay = Math.min(old.delay ?? Infinity, delay)
          } else merged.set(key, { from, to, delay, weight, kind })
        }
    }
    this.links.push(...merged.values())

    for (const [id, s] of Object.entries(model.sets ?? {})) {
      if (!Array.isArray(s?.items)) {
        this.issues.push({
          code: 'invalid-set',
          severity: 'warning',
          id,
          message: 'The set ' + id + ' has no items',
        })
        continue
      }
      let dated = false
      const time = (v: unknown) => {
        if (typeof v === 'number') return v
        if (isDate(v)) {
          dated = true
          return toMonths(v)
        }
        return undefined
      }
      /** The start and the end of an item or of a step. When the end comes first, nobody knows which one is wrong. */
      const span = (x: { start?: unknown; end?: unknown }, name: string, id?: string) => {
        const [start, end] = [time(x.start), time(x.end)]
        if (start === undefined || end === undefined || end >= start) return { start, end }
        // A month without a day lasts to its end, so a start in the same month is correct.
        if (/^\d{4}-\d{2}$/.test(String(x.end)) && Math.floor(start) === end) return { start, end: start }
        this.issues.push({
          code: 'invalid-dates',
          severity: 'warning',
          id,
          message: `${name} ends at ${x.end}, before its start at ${x.start}. CapViz does not use these two values`,
        })
        return {}
      }
      const role = s.role ?? guessRole(id, s.label, setRoles)
      const mine = role === 'units' ? this.nearest(s.items) : undefined
      const items: Item[] = s.items.map((it, index) => {
        const steps: Step[] = []
        for (const c of it.capabilities ?? []) {
          const step = typeof c === 'string' ? { capability: c } : c
          if (!known(step.capability, it.name)) continue
          const { name } = this.raw.get(step.capability)!
          const { start, end } = span(step, `${name} in ${it.name ?? it.id}`, step.capability)
          for (const node of this.resolve(step.capability))
            if (!mine || mine(step.capability, node)) steps.push({ node, start, end, data: step })
        }
        const { start, end } = span(it, it.name ?? it.id, it.id)
        return {
          id: it.id ?? String(index + 1),
          name: it.name ?? it.id,
          index,
          steps,
          nodes: [...new Set(steps.map((x) => x.node))].sort((a, b) => a.index - b.index),
          start,
          end,
          layer: it.layer,
          state: it.state,
          color: it.color,
          data: it,
        }
      })
      const layers = [...(s.layers ?? [])]
      for (const it of items) if (it.layer && !layers.includes(it.layer)) layers.push(it.layer)
      this.sets.set(id, {
        id,
        label: s.label ?? id.replace(/^./, (c) => c.toUpperCase()),
        role,
        items,
        layers,
        periods: [...(s.periods ?? [])],
        dated,
      })
    }
  }

  /**
   * The rule for owners, when the model names them at more than one level. For a capability at the lowest level, the
   * nearest owner wins: its own one, or the one of the nearest group above it. A visible group has all owners that
   * its lowest parts have.
   */
  private nearest(items: readonly ItemInput[]) {
    const named = new Set<Raw>()
    for (const it of items)
      for (const c of it.capabilities ?? []) {
        const raw = this.raw.get(typeof c === 'string' ? c : c?.capability)
        if (raw) named.add(raw)
      }
    /** True when a lowest part takes the owner that stands here, or the next one above. */
    const open = (r: Raw): boolean => !r.children.length || r.children.some((p) => !named.has(p) && open(p))
    return (id: string, node: Node) => {
      const owned = this.raw.get(id)!,
        leaf = this.raw.get(node.id)!
      for (let r: Raw | null = owned; r; r = r.parent) if (r === leaf) return open(owned)
      // The owner stands above. No other one can stand between them.
      for (let r: Raw | null = leaf; r && r !== owned; r = r.parent) if (named.has(r)) return false
      return open(leaf)
    }
  }

  /** The visible capability that stands for a capability of the full model: itself, or the one above it. */
  visible(id: string): Node | undefined {
    for (let r = this.raw.get(id); r; r = r.parent ?? undefined) {
      const n = this.byId.get(r.id)
      if (n) return n
    }
    return undefined
  }

  /** How many capabilities are below a visible one, but are not visible. */
  below(node: Node): number {
    const raw = this.raw.get(node.id)
    return raw && !node.children.length && !node.implicit ? raw.inside : 0
  }

  /** How many capabilities are inside a visible one, at all levels. */
  size(node: Node): number {
    return this.raw.get(node.id)?.inside ?? node.leaves.length
  }

  /** The number of capabilities at all levels, below the focus when there is one. */
  get total(): number {
    return this.top.reduce((a, r) => a + 1 + r.inside, 0)
  }

  /** The opened capability and those above it, from the top. It is empty when there is no focus. */
  get trail(): { id: string; name: string }[] {
    const list: { id: string; name: string }[] = []
    const root = this.root?.id
    for (let r = this.raw.get(this.options.focus ?? ''); r; r = r.parent ?? undefined)
      if (r.id !== root) list.unshift({ id: r.id, name: r.name })
    return list
  }

  /**
   * The one capability above all others, when the model has a single root. It is not a node: the level below
   * it is the top level. The option `root` shows it as a domain, and then this is `undefined`.
   */
  get root(): { id: string; name: string } | undefined {
    const [root, ...others] = this.base.roots
    if (others.length || !root.children.length || this.options.root) return undefined
    return { id: root.id, name: root.name }
  }

  /**
   * What the top level is: domains, or only parts. It has parts inside an opened capability, and also when
   * nothing in the model is below them. Such a model is a list, or has one domain with its capabilities.
   */
  get topLevel(): 'domain' | 'part' {
    const flat = this.top.every((r) => !r.children.length)
    return flat || this.options.focus !== undefined ? 'part' : 'domain'
  }

  /** The full model at the level of the picture. Without a focus, it is this atlas. */
  get wide(): Atlas {
    const { focus, level } = this.options
    if (focus === undefined) return this
    const above = this.full.find(focus)?.depth ?? 0
    return this.with({ focus: undefined, level: level === undefined ? undefined : above + level })
  }

  /**
   * The links between the opened part and the rest of the model, at the level of the picture. `links` does not
   * have them, because one end is not in this atlas. Without a focus, there are none.
   */
  get crossing(): readonly Link[] {
    if (this.options.focus === undefined) return []
    return this.memo('crossing', () =>
      this.wide.links.filter((l) => this.byId.has(l.from.id) !== this.byId.has(l.to.id)),
    )
  }

  /** The model with all its levels and without a focus. */
  get full(): Atlas {
    return this.with({ focus: undefined, level: undefined })
  }

  /**
   * The deepest level, below the focus, that has a value of a measure, or that a link or a set names.
   * Below it, the data says nothing new.
   */
  deepest(what: { measure?: string; set?: string; links?: boolean }): number {
    return this.memo('deepest ' + JSON.stringify(what), () => {
      const depth = new Map<Raw, number>()
      this.top.forEach(function walk(r) {
        depth.set(r, (depth.get(r.parent!) ?? 0) + 1)
        r.children.forEach(walk)
      })
      let most = 0
      const note = (r: Raw | undefined) => (most = Math.max(most, (r && depth.get(r)) ?? 0))
      const id = (v: unknown) => note(this.raw.get(typeof v === 'string' ? v : ''))
      if (what.measure) this.base.attributes.get(what.measure)?.own.forEach(note)
      if (what.links)
        for (const l of Array.isArray(this.input.links) ? this.input.links : [])
          if (this.visible(l?.from) && this.visible(l?.to)) {
            id(l.from)
            id(l.to)
          }
      if (what.set)
        for (const it of this.input.sets?.[what.set]?.items ?? [])
          for (const c of it.capabilities ?? []) id(typeof c === 'string' ? c : c?.capability)
      return Math.max(1, most)
    })
  }

  /**
   * The last level, below the focus, where a picture of the links is true. Below it, more than one link in ten
   * stands at a group, and the model does not say which parts of that group it is about.
   */
  get lastLinked(): number {
    return this.memo('last linked', () => {
      const depth = new Map<Raw, number>()
      this.top.forEach(function walk(r) {
        depth.set(r, (depth.get(r.parent!) ?? 0) + 1)
        r.children.forEach(walk)
      })
      const levels: number[] = []
      for (const l of Array.isArray(this.input.links) ? this.input.links : []) {
        const ends = [l?.from, l?.to]
          .map((id) => this.raw.get(id))
          .filter((r) => r && depth.has(r)) as Raw[]
        if (ends.length)
          levels.push(Math.min(...ends.map((r) => (r.children.length ? depth.get(r)! : Infinity))))
      }
      levels.sort((a, b) => a - b)
      return Math.min(this.levels.length, levels[Math.floor(levels.length / 10)] ?? Infinity)
    })
  }

  /** The same part of the model at the deepest level with no more than `limit` capabilities. */
  fit(limit: number): Atlas {
    // The numbers grow with the level, so the levels that fit are the first ones.
    const deep = this.levels.filter((n) => n <= limit).length
    return this.with({ level: Math.max(1, deep) })
  }

  /** Find capabilities by the words in their names. It looks at all levels, also those that are not visible. */
  search(text: string, max = 20): Hit[] {
    const words = plain(text).split(/\s+/).filter(Boolean)
    if (!words.length) return []
    const index = this.shared('search', () =>
      [...this.raw.values()].map((r) => {
        const short = typeof r.input.short === 'string' ? r.input.short.trim() : ''
        const path: string[] = []
        for (let p = r.parent; p; p = p.parent) path.unshift(p.name)
        const own = plain(r.name + (short && short !== r.name ? ' ' + short : ''))
        return { r, path, short: short || r.name, own, up: plain(path.join(' ')) }
      }),
    )
    const starts = (s: string, w: string) => s.startsWith(w) || s.includes(' ' + w)
    const whole = words.join(' ')
    const found: { q: (typeof index)[number]; cost: number }[] = []
    for (const q of index) {
      const inName = words.filter((w) => q.own.includes(w))
      if (!inName.length && q.r.id.toLowerCase() !== whole) continue
      if (!words.every((w) => q.own.includes(w) || q.up.includes(w) || q.r.id.toLowerCase() === whole))
        continue
      found.push({
        q,
        cost:
          (q.own === whole ? 0 : q.own.startsWith(whole) ? 1 : starts(q.own, whole) ? 2 : 3) * 10 +
          (words.length - inName.length) * 20 +
          (words.every((w) => starts(q.own + ' ' + q.up, w)) ? 0 : 8) +
          q.path.length,
      })
    }
    // The sort is stable, so capabilities with the same rank keep the order of the model.
    return found
      .sort((a, b) => a.cost - b.cost)
      .slice(0, max)
      .map(({ q: { r, path, short } }) => ({
        id: r.id,
        name: r.name,
        short,
        level: path.length + 1,
        path,
        node: this.visible(r.id),
      }))
  }

  find(id: string | undefined): Node | undefined {
    return id === undefined ? undefined : (this.byId.get(id) ?? this.groups.find((g) => g.id === id))
  }

  /**
   * The values in some capabilities, each with the number of capabilities at the lowest level that it stands for.
   * They come from all levels of the model, so a group has one value, also when the picture hides its parts.
   */
  private behind(m: Measure, raws: readonly Raw[]): [value: unknown, stands: number][] {
    const found: [unknown, number][] = []
    let without = 0
    const walk = (r: Raw) => {
      if (given(r.input[m.id])) found.push([r.input[m.id], r.ends])
      else if (r.children.length) r.children.forEach(walk)
      else without++
    }
    raws.forEach(walk)
    // A value of a capability above them applies to all that have no value of their own.
    for (let r = without ? raws[0].parent : null; r; r = r.parent) {
      const v = r.input[m.id]
      if (!given(v)) continue
      const shared = m.type === 'number' && m.aggregate === 'sum'
      if (!shared) found.push([v, without])
      else if (typeof v === 'number') found.push([(v * without) / r.ends, without])
      break
    }
    return found
  }

  private merge(m: Measure, values: [value: unknown, stands: number][]): unknown {
    const { type, aggregate } = m
    const numbers = values.filter((v): v is [number, number] => typeof v[0] === 'number')
    if (type === 'number') return numbers.length ? combine[aggregate](numbers) : undefined
    if (type === 'date') return combine.mean(values.map(([v, w]) => [this.moment(String(v)), w]))
    if (type === 'series') {
      const lists = values as [number[], number][]
      const n = Math.max(...lists.map(([l]) => l.length))
      return Array.from({ length: n }, (_, i) =>
        combine[aggregate](
          lists.flatMap(([l, w]): [number, number][] => (typeof l[i] === 'number' ? [[l[i], w]] : [])),
        ),
      )
    }
    const count = new Map<string, number>()
    for (const [v, w] of values) count.set(String(v), (count.get(String(v)) ?? 0) + w)
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
  }

  private joined(m: Measure, raws: readonly Raw[]): unknown {
    const values = this.behind(m, raws)
    return values.length === 1 && raws.length === 1
      ? values[0][0]
      : values.length
        ? this.merge(m, values)
        : undefined
  }

  /**
   * The value of any node. Without a value of its own, it is the value of all that is in it: a mean of the
   * capabilities at the lowest level, or their sum. The levels that the picture hides count too.
   */
  value(measure: string | Measure, node: Node): unknown {
    const m = typeof measure === 'string' ? this.measures.get(measure) : measure
    if (!m) return undefined
    return this.memo('v\n' + m.id + '\n' + node.id, () =>
      this.joined(
        m,
        (node.implicit ? node.leaves : [node]).map((n) => this.raw.get(n.id)!),
      ),
    )
  }

  /** The value of the full model, or of its opened part: one mean or one sum, the same at each level. */
  overall(measure: string | Measure): number | undefined {
    const m = typeof measure === 'string' ? this.measures.get(measure) : measure
    return m && this.memo('overall\n' + m.id, () => this.numeric(m, this.joined(m, this.top)))
  }

  /**
   * How far a node is from its target. For a group, it is the mean of the gaps of its lowest parts that have both
   * values. The mean of all values and the mean of all targets can come from different parts, so they do not tell it.
   */
  gap(now: Measure, target: Measure, node: Node): number | undefined {
    const both = this.pair(now, target, node)
    return both && both.target - both.now
  }

  /**
   * The value of today and the target of a node. For a group, they are the means of its lowest parts that have both.
   * `part` tells how many capabilities at the lowest level these are, of all that the group has.
   */
  pair(now: Measure, target: Measure, node: Node): Pair | undefined {
    return this.memo(['pair', now.id, target.id, node.id].join('\n'), () => {
      const nodes = node.implicit ? node.leaves : [node]
      const all = nodes.reduce((a, n) => a + this.raw.get(n.id)!.ends, 0)
      if (now.aggregate !== 'mean' || target.aggregate !== 'mean') {
        const [a, b] = [this.number(now, node), this.number(target, node)]
        return a === undefined || b === undefined ? undefined : { now: a, target: b, part: [all, all] }
      }
      const found: [number, number, number][] = []
      for (const n of nodes) {
        const raw = this.raw.get(n.id)!
        /** The value of the nearest capability above this one. It applies to each part without an own value. */
        const [upper, higher] = [now, target].map((m) => {
          for (let r = raw.parent; r; r = r.parent) if (given(r.input[m.id])) return r.input[m.id]
          return undefined
        })
        const walk = (r: Raw, a: unknown, b: unknown) => {
          if (!given(a)) a = r.input[now.id]
          if (!given(b)) b = r.input[target.id]
          if (!r.children.length) {
            if (!given(a)) a = upper
            if (!given(b)) b = higher
          }
          if (typeof a === 'number' && typeof b === 'number') found.push([a, b, r.ends])
          else r.children.forEach((p) => walk(p, a, b))
        }
        walk(raw, undefined, undefined)
      }
      const mean = (k: 0 | 1) => combine.mean(found.map((f) => [f[k], f[2]]))
      const known = found.reduce((a, f) => a + f[2], 0)
      return found.length ? { now: mean(0), target: mean(1), part: [known, all] } : undefined
    })
  }

  /** The same as `value`, but only finite numbers. A date becomes an age in months. */
  number(measure: string | Measure, node: Node): number | undefined {
    const m = typeof measure === 'string' ? this.measures.get(measure) : measure
    return m && this.numeric(m, this.value(m, node))
  }

  private numeric(m: Measure, v: unknown): number | undefined {
    if (m.type === 'date' && v !== undefined)
      // Rounded, because 11.999999 months are not yet a year for a limit of 12.
      return Math.max(0, +(this.today() - (typeof v === 'number' ? v : this.moment(String(v)))).toFixed(6))
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined
  }

  /** The date that the model has, or else the option `now`. */
  private get given() {
    return [this.input.asOf, this.options.now].find(isDate)
  }

  /** A date of a capability in months. From one month to another, both without a day, the age has only full months. */
  private moment(date: string) {
    const late = isMonth(date) && isMonth(this.given ?? '') ? this.today() % 1 : 0
    return toMonths(date) + late
  }

  /**
   * The day of the model in months since year 0. When `asOf` has only a month, it is the last day of that month: a
   * project that ended on 23 November has ended in a model of November. Without `asOf`, it is the option `now`, and
   * without that the latest date in the data.
   */
  today() {
    return this.memo('today', () => {
      if (this.given) return dayNumber(this.given)
      const day = this.latest()
      return day ? toMonths(day) : 0
    })
  }

  /** The latest date in the data. A root that is not in the picture has one too. */
  latest(): string | undefined {
    return this.memo('latest date', () => {
      let [last, day]: [number, string | undefined] = [0, undefined]
      for (const m of this.measures.values())
        if (m.type === 'date')
          for (const { input } of this.raw.values()) {
            const v = input[m.id]
            if (isDate(v) && toMonths(v) > last) [last, day] = [toMonths(v), v]
          }
      return day
    })
  }

  /** Every ancestor and the node itself, from the top. */
  path(node: Node): Node[] {
    const list: Node[] = []
    for (let n: Node | null = node; n; n = n.parent) list.unshift(n)
    return list
  }

  /**
   * The links as the model has them, between two visible nodes. An end can be a group. `links` has only the visible
   * capabilities at the end of each branch, for a picture that shows no groups.
   */
  get written(): readonly Link[] {
    return this.memo('written', () => {
      const all = new Map<string, Link>()
      for (const l of Array.isArray(this.input.links) ? this.input.links : []) {
        const [from, to] = [this.visible(l?.from), this.visible(l?.to)]
        if (!from || !to || within(from, to) || within(to, from)) continue
        const key = from.id + '\n' + to.id
        const delay = typeof l.delay === 'number' ? Math.max(0, l.delay) : undefined
        const old = all.get(key)
        if (!old) all.set(key, { from, to, delay, weight: l.weight ?? 1, kind: l.kind })
        else {
          old.weight += l.weight ?? 1
          if (delay !== undefined) old.delay = Math.min(old.delay ?? Infinity, delay)
        }
      }
      return [...all.values()]
    })
  }

  /**
   * The links of a node: `into` has one for each capability that it needs, and `out` has one for each that needs it.
   * The other end stands where the model has the link, so it can be a group. The end of the node is the node itself,
   * a part of it, or a group above it. A link between two parts of the node is not one of its links.
   */
  linksOf(node: Node): { into: Link[]; out: Link[] } {
    const mine = (n: Node) =>
      node.implicit ? node.leaves.includes(n) || within(node, n) : within(n, node) || within(node, n)
    const [into, out] = [new Map<Node, Link>(), new Map<Node, Link>()]
    const add = (to: Map<Node, Link>, n: Node, l: Link) => {
      const old = to.get(n)
      if (!old) to.set(n, { ...l })
      else {
        old.weight += l.weight
        if (l.delay !== undefined) old.delay = Math.min(old.delay ?? Infinity, l.delay)
      }
    }
    for (const l of this.written) {
      const [a, b] = [mine(l.from), mine(l.to)]
      if (b && !a) add(into, l.from, l)
      if (a && !b) add(out, l.to, l)
    }
    return { into: [...into.values()], out: [...out.values()] }
  }

  /** The capabilities that a node needs, and those that need it, each with the shortest delay: see `linksOf`. */
  partners(node: Node): { needs: Map<Node, number | undefined>; neededBy: Map<Node, number | undefined> } {
    const { into, out } = this.linksOf(node)
    return {
      needs: new Map(into.map((l) => [l.from, l.delay])),
      neededBy: new Map(out.map((l) => [l.to, l.delay])),
    }
  }

  /**
   * The capability whose links tell what needs this one: itself, when the model has such a link for it or for a part
   * of it, or the nearest one above it that has. It is empty when no capability needs it. It can stand above the
   * opened part.
   */
  supplier(node: Node): Node | undefined {
    const { full } = this
    const { linked, around } = full.memo('suppliers', () => {
      const linked = new Set(full.written.map((l) => l.from))
      return { linked, around: new Set([...linked].flatMap((n) => full.path(n))) }
    })
    const own = full.find(node.id)
    if (!own || around.has(own)) return own && node
    for (let n = own.parent; n; n = n.parent) if (linked.has(n)) return this.find(n.id) ?? n
    return undefined
  }

  /** The number of links to and from a node, counted in the same way. */
  degree(node: Node): { in: number; out: number } {
    const known = this.memo('degree', () => {
      const all = new Map<Node, { in: number; out: number }>()
      const add = (n: Node, side: 'in' | 'out') => {
        if (!all.has(n)) all.set(n, { in: 0, out: 0 })
        all.get(n)![side]++
      }
      const around = (n: Node) => {
        const set = new Set(this.path(n))
        n.children.forEach(function walk(c) {
          set.add(c)
          c.children.forEach(walk)
        })
        return set
      }
      for (const l of this.written) {
        const [from, to] = [around(l.from), around(l.to)]
        for (const n of from) if (!to.has(n)) add(n, 'out')
        for (const n of to) if (!from.has(n)) add(n, 'in')
      }
      return all
    })
    if (!node.implicit) return known.get(node) ?? { in: 0, out: 0 }
    const { needs, neededBy } = this.partners(node)
    return { in: needs.size, out: neededBy.size }
  }

  /** The links between two groups or two domains as one line each, the strongest first. */
  linksBetween(level: 'group' | 'domain'): { from: Node; to: Node; count: number }[] {
    return this.memo('between ' + level, () => {
      const sums = new Map<string, { from: Node; to: Node; count: number }>()
      for (const l of [...this.links, ...this.broad]) {
        const from = l.from[level],
          to = l.to[level]
        // A link of a domain is not one of its groups.
        const domain = (n: Node) => n.depth === 1 && n.children.length > 0
        if (from === to || (level === 'group' && (domain(l.from) || domain(l.to)))) continue
        const key = from.id + '\n' + to.id
        const sum = sums.get(key) ?? { from, to, count: 0 }
        sum.count++
        sums.set(key, sum)
      }
      return [...sums.values()].sort((a, b) => b.count - a.count)
    })
  }

  /** The earlier version, when the model has one. */
  get baseline(): Atlas | undefined {
    const b = this.input.baseline
    if (!b) return undefined
    return this.memo('baseline', () => {
      const model = Array.isArray(b) ? { roots: b } : (b as ModelInput)
      const { roots } = rootsOf(model)
      // One root stays a domain when it is a domain in the newer version.
      const root = roots.length === 1 && this.domains.some((d) => d.id === roots[0].id)
      return new Atlas(model, { root })
    })
  }

  /** Keep a slow result, such as a layout, for as long as the atlas lives. */
  memo<T>(key: string, make: () => T): T {
    if (!this.cache.has(key)) this.cache.set(key, make())
    return this.cache.get(key) as T
  }

  private shared<T>(key: string, make: () => T): T {
    return this.full.memo('shared ' + key, make)
  }

  /** The same model with a different focus or level. The same options give the same atlas again. */
  with(options: AtlasOptions): Atlas {
    const next = { ...this.options, ...options }
    if (next.focus === undefined) delete next.focus
    if (next.level === undefined) delete next.level
    const key = keyOf(next)
    let atlas = this.base.made.get(key)
    if (!atlas) {
      atlas = new Atlas(this.input, next, this.base)
      // A level below the last one shows the same as no level.
      if (next.level !== undefined && next.level >= atlas.levels.length)
        atlas = this.with({ ...next, level: undefined })
      this.base.made.set(key, atlas)
    }
    return atlas
  }
}

export const createAtlas = (input: AtlasInput, options?: AtlasOptions) => new Atlas(input, options)
