import { guessRole, measureRoles, setRoles } from './roles.js'
import { ModelError } from './types.js'
import type {
  Aggregate,
  AtlasInput,
  CapabilityInput,
  Issue,
  Item,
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
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?/.test(v)

/** Months since year 0, with days as a fraction. */
export function toMonths(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return y * 12 + (m - 1) + ((d || 1) - 1) / 31
}

export interface AtlasOptions {
  /** Show only what is below this capability. */
  focus?: string
  /** The deepest level to show, from 1. Deeper values are combined. */
  level?: number
  /** Show a single root as a domain. Without this, its children are the domains. */
  root?: boolean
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
}

function read(roots: readonly CapabilityInput[], issues: Issue[]) {
  const byId = new Map<string, Raw>()
  const visit = (input: CapabilityInput, parent: Raw | null, path: string): Raw => {
    if (!input || typeof input !== 'object' || Array.isArray(input))
      throw new ModelError('invalid-capability', 'Expected a capability at ' + path)
    const name = typeof input.name === 'string' ? input.name.trim() : ''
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
    const raw: Raw = { id, name, input, parent, children: [] }
    byId.set(id, raw)
    const children = input.children ?? []
    if (!Array.isArray(children))
      throw new ModelError('invalid-children', 'The children of ' + name + ' must be a list', id)
    raw.children = children.map((c, i) => visit(c, raw, path + '.' + (i + 1)))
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

const additive = new Set(['cost', 'people'])

const types: readonly string[] = ['number', 'category', 'date', 'series', 'text']

/** Remove a declaration that CapViz cannot use, and tell which one it is. */
function checked(id: string, d: MeasureInput, issues: Issue[]) {
  const { type, aggregate, domain, ...rest } = d
  const drop = (key: string, value: unknown) => {
    issues.push({
      code: 'invalid-measure',
      severity: 'warning',
      id,
      message: 'The measure ' + id + ' has an unknown ' + key + ': ' + JSON.stringify(value),
    })
  }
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

function readMeasures(
  all: Raw[],
  declared: Readonly<Record<string, MeasureInput>>,
  leaves: Raw[],
  issues: Issue[],
) {
  const values = new Map<string, unknown[]>()
  for (const key of Object.keys(declared)) values.set(key, [])
  for (const { input } of all)
    for (const [key, v] of Object.entries(input)) {
      if (reserved.has(key) || v === null || v === undefined || v === '') continue
      if (!values.has(key)) values.set(key, [])
      values.get(key)!.push(v)
    }
  const result = new Map<string, Measure>()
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
    const covered = leaves.filter((l) => {
      for (let n: Raw | null = l; n; n = n.parent)
        if (n.input[id] != null && n.input[id] !== '') return true
      return false
    }).length
    result.set(id, {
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
      aggregate: d.aggregate ?? (role && additive.has(role) ? 'sum' : 'mean'),
      categories: [
        ...named,
        ...seen.filter((v) => !named.some((n) => n.value === v)).map((v) => ({ value: v, label: v })),
      ],
      coverage: leaves.length ? covered / leaves.length : 0,
      declared: id in declared,
    })
  }
  return result
}

const combine: Record<Aggregate, (v: number[]) => number> = {
  sum: (v) => v.reduce((a, b) => a + b, 0),
  mean: (v) => v.reduce((a, b) => a + b, 0) / v.length,
  max: (v) => Math.max(...v),
  min: (v) => Math.min(...v),
}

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
  readonly sets = new Map<string, ItemSet>()
  readonly input: ModelInput
  readonly options: AtlasOptions
  private readonly byId = new Map<string, Node>()
  private readonly raw: Map<string, Raw>
  private readonly cache = new Map<string, unknown>()

  constructor(input: AtlasInput, options: AtlasOptions = {}) {
    const { model, roots: given } = rootsOf(input)
    this.input = model.roots === given ? model : { ...model, roots: given }
    this.options = options
    if (Array.isArray(model.issues))
      for (const i of model.issues as readonly Partial<Issue>[])
        if (typeof i?.message === 'string')
          this.issues.push({
            ...i,
            code: String(i.code ?? 'import'),
            severity: i.severity ?? 'warning',
            message: i.message,
          })
    const { roots, byId } = read(given, this.issues)
    this.raw = byId
    if (!roots.length) throw new ModelError('empty-model', 'The model has no capabilities')
    let top = roots
    let name = model.name
    if (options.focus !== undefined) {
      const f = byId.get(options.focus)
      if (!f)
        throw new ModelError('unknown-focus', 'No capability has the id ' + options.focus, options.focus)
      top = f.children.length ? f.children : [f]
      name = f.name
    } else if (roots.length === 1 && roots[0].children.length && !options.root) {
      top = roots[0].children
      name ??= roots[0].name
    }
    this.id = model.id ?? 'model'
    this.name = name ?? 'Capability map'
    this.source = model.source ?? model.name ?? ''
    this.build(top, options.level ?? Infinity)
    const visible = this.leaves.map((l) => byId.get(l.id)!)
    this.measures = readMeasures([...byId.values()], model.measures ?? {}, visible, this.issues)
    this.connect(model)
  }

  private build(top: Raw[], level: number) {
    const node = (r: Raw, parent: Node | null, depth: number): Node => {
      const short = r.input.short
      return {
        id: r.id,
        name: r.name,
        short: typeof short === 'string' && short.trim() ? short.trim() : r.name,
        description: typeof r.input.description === 'string' ? r.input.description : undefined,
        depth,
        index: 0,
        parent,
        children: [],
        leaves: [],
        domain: null!,
        group: null!,
        implicit: false,
        data: r.input,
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
    // A domain that is itself a leaf keeps its place among the domains.
    this.domains.forEach((d, i) => {
      if (d.children.length) d.index = i
    })
  }

  /** The visible leaves that stand for a capability of the full model. */
  private resolve(id: string): Node[] {
    const own = this.byId.get(id)
    if (own) return own.leaves
    for (let r = this.raw.get(id)?.parent ?? null; r; r = r.parent) {
      const n = this.byId.get(r.id)
      if (n) return n.children.length ? [] : [n]
    }
    return []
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
    for (const l of model.links ?? []) {
      if (!known(l?.from, 'A link') || !known(l?.to, 'A link')) continue
      for (const from of this.resolve(l.from))
        for (const to of this.resolve(l.to)) {
          if (from === to) continue
          const key = from.id + '\n' + to.id
          const old = merged.get(key)
          const delay = typeof l.delay === 'number' ? Math.max(0, l.delay) : undefined
          if (old) {
            old.weight += l.weight ?? 1
            if (delay !== undefined) old.delay = Math.min(old.delay ?? Infinity, delay)
          } else merged.set(key, { from, to, delay, weight: l.weight ?? 1, kind: l.kind })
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
      const items: Item[] = s.items.map((it, index) => {
        const steps: Step[] = []
        for (const c of it.capabilities ?? []) {
          const step = typeof c === 'string' ? { capability: c } : c
          if (!known(step.capability, it.name)) continue
          for (const node of this.resolve(step.capability))
            steps.push({ node, start: time(step.start), end: time(step.end), data: step })
        }
        return {
          id: it.id ?? String(index + 1),
          name: it.name ?? it.id,
          index,
          steps,
          nodes: [...new Set(steps.map((x) => x.node))].sort((a, b) => a.index - b.index),
          start: time(it.start),
          end: time(it.end),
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
        role: s.role ?? guessRole(id, s.label, setRoles),
        items,
        layers,
        periods: [...(s.periods ?? [])],
        dated,
      })
    }
  }

  find(id: string | undefined): Node | undefined {
    return id === undefined ? undefined : (this.byId.get(id) ?? this.groups.find((g) => g.id === id))
  }

  /** The value of one leaf. A value on a parent applies to all capabilities below it. */
  private leafValue(m: Measure, leaf: Node): unknown {
    const raw = this.raw.get(leaf.id)!
    const own = raw.input[m.id]
    if (own !== undefined && own !== null && own !== '') return own
    if (raw.children.length) {
      const below: unknown[] = []
      const walk = (r: Raw) => {
        const v = r.input[m.id]
        if (v !== undefined && v !== null && v !== '') below.push(v)
        else r.children.forEach(walk)
      }
      raw.children.forEach(walk)
      if (below.length) return this.merge(m, below)
    }
    for (let r = raw.parent, share = 1; r; r = r.parent) {
      const v = r.input[m.id]
      if (v === undefined || v === null || v === '') continue
      if (m.type === 'number' && m.aggregate === 'sum') {
        const n = this.byId.get(r.id)?.leaves.length ?? share
        return typeof v === 'number' ? v / Math.max(1, n) : undefined
      }
      return v
    }
    return undefined
  }

  private merge(m: Measure, values: unknown[]): unknown {
    if (m.type === 'number') return combine[m.aggregate](values as number[])
    if (m.type === 'date') return combine.mean(values.map((v) => toMonths(String(v))))
    if (m.type === 'series') {
      const lists = values as number[][]
      const n = Math.max(...lists.map((l) => l.length))
      return Array.from({ length: n }, (_, i) =>
        combine[m.aggregate](lists.map((l) => l[i]).filter((v) => typeof v === 'number')),
      )
    }
    const count = new Map<string, number>()
    for (const v of values) count.set(String(v), (count.get(String(v)) ?? 0) + 1)
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
  }

  /** The value of any node, combined from its leaves when it has no value of its own. */
  value(measure: string | Measure, node: Node): unknown {
    const m = typeof measure === 'string' ? this.measures.get(measure) : measure
    if (!m) return undefined
    return this.memo('v\n' + m.id + '\n' + node.id, () => {
      const own = node.implicit ? undefined : node.data[m.id]
      if (own !== undefined && own !== null && own !== '') return own
      if (node.leaves.length === 1 && node.leaves[0] === node) return this.leafValue(m, node)
      const values = node.leaves.map((l) => this.leafValue(m, l)).filter((v) => v !== undefined)
      return values.length ? this.merge(m, values) : undefined
    })
  }

  /** The same as `value`, but only finite numbers. A date becomes an age in months. */
  number(measure: string | Measure, node: Node): number | undefined {
    const m = typeof measure === 'string' ? this.measures.get(measure) : measure
    const v = m && this.value(m, node)
    if (m?.type === 'date' && v !== undefined)
      return Math.max(0, this.today() - (typeof v === 'number' ? v : toMonths(String(v))))
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined
  }

  /** The date of the model in months. Without `asOf`, it is the latest date in the data. */
  private today() {
    return this.memo('today', () => {
      if (isDate(this.input.asOf)) return toMonths(this.input.asOf)
      let last = 0
      for (const m of this.measures.values())
        if (m.type === 'date')
          for (const r of this.raw.values())
            if (isDate(r.input[m.id])) last = Math.max(last, toMonths(r.input[m.id] as string))
      return last
    })
  }

  /** Every ancestor and the node itself, from the top. */
  path(node: Node): Node[] {
    const list: Node[] = []
    for (let n: Node | null = node; n; n = n.parent) list.unshift(n)
    return list
  }

  /** The number of links to and from a node. For a group, links between its own capabilities do not count. */
  degree(node: Node): { in: number; out: number } {
    const own = new Set(node.leaves)
    const out = { in: 0, out: 0 }
    for (const l of this.links) {
      if (own.has(l.to) && !own.has(l.from)) out.in++
      if (own.has(l.from) && !own.has(l.to)) out.out++
    }
    return out
  }

  /** The links between two groups or two domains as one line each, the strongest first. */
  linksBetween(level: 'group' | 'domain'): { from: Node; to: Node; count: number }[] {
    return this.memo('between ' + level, () => {
      const sums = new Map<string, { from: Node; to: Node; count: number }>()
      for (const l of this.links) {
        const from = l.from[level],
          to = l.to[level]
        if (from === to) continue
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

  /** The same model with a different focus or level. */
  with(options: AtlasOptions): Atlas {
    return new Atlas(this.input, { ...this.options, ...options })
  }
}

export const createAtlas = (input: AtlasInput, options?: AtlasOptions) => new Atlas(input, options)
