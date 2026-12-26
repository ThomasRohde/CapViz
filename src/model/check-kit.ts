import { nameKey } from './alike.js'
import type { Atlas } from './atlas.js'
import { Forms } from './check-names.js'
import type { CheckCase, CheckCode, CheckFix, CheckLevel, CheckPlace, CheckStep } from './check.js'
import type { Edit } from './edit.js'
import type { Measure, ModelInput, Node, StepInput } from './types.js'

/** One kind of fault, with all its cases. The words come later, because a person can take cases out. */
export interface Draft {
  code: CheckCode
  /** The attribute or the set that it is about. */
  of?: string
  level: CheckLevel
  /** What a person must see first in its level. */
  weight: number
  cases: CheckCase[]
  title(count: number, cases: readonly CheckCase[]): string
  why: string | ((cases: readonly CheckCase[]) => string)
  /** For all cases together. A finding with one case has the fixes of this case. */
  fixes?(cases: readonly CheckCase[]): (CheckFix | null)[]
  /** The part of each domain, for a finding about holes. */
  where?(cases: readonly CheckCase[]): CheckPlace[]
}

export const filled = (v: unknown) =>
  v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)
export const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** The capability that an item of a set names. */
export const target = (c: string | StepInput) => (typeof c === 'string' ? c : c?.capability)

const usual = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })
const tiny = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 3 })
/** A number as a person writes it. A small one keeps the digits that tell something. */
export const number = (v: number) => (Math.abs(v) >= 1 || v === 0 ? usual : tiny).format(v)
/** `1 name has` or `3 names have`. */
export const many = (n: number, one: string, more = one + 's') => number(n) + ' ' + (n === 1 ? one : more)
export const caps = (n: number) => many(n, 'capability', 'capabilities')
export const verb = (n: number, one: string, more: string) => (n === 1 ? one : more)
/** `all 14`, or `9 of them`. */
export const share = (n: number, all: number) => (n === all ? 'all ' + number(n) : number(n) + ' of them')

/** A name with a comma needs quotes in a list. */
const quoted = (s: string) => (s.includes(',') || s !== s.trim() ? '"' + s + '"' : s)
export function listed(names: readonly string[], most = 4) {
  const shown = names.length > most + 1 ? names.slice(0, most).map(quoted) : names.map(quoted)
  const left = names.length - shown.length
  if (left) return shown.join(', ') + ' and ' + number(left) + ' more'
  return shown.length < 2 ? (shown[0] ?? '') : shown.slice(0, -1).join(', ') + ' and ' + shown.at(-1)
}

export const step = (n: Node, from: unknown, to?: unknown) => ({ id: n.id, name: n.name, from, to })

/** One new value for one or more capabilities, with what it was. */
export const change = (
  label: string,
  steps: readonly (CheckStep & { id: string })[],
  key: string,
): CheckFix => ({
  label,
  cases: 1,
  edits: steps.map((s) => ({ do: 'set', id: s.id, values: { [key]: s.to ?? null } }) satisfies Edit),
  steps: [...steps],
})

/**
 * Two cases can have a capability in common. Then the first one makes it a part of another one, and the edits after
 * it are about this other one.
 */
function followed(edits: readonly Edit[]): Edit[] {
  const into = new Map<string, string>()
  const gone = new Set<string>()
  const now = (id: string) => {
    for (let next = into.get(id); next !== undefined; next = into.get(id)) id = next
    return id
  }
  return edits.flatMap((e): Edit[] => {
    if (e.do === 'merge') {
      const [a, b] = [now(e.id), now(e.into)]
      if (a === b || gone.has(a) || gone.has(b)) return []
      into.set(a, b)
      return [{ ...e, id: a, into: b }]
    }
    if (e.do === 'remove' || e.do === 'set' || e.do === 'list' || e.do === 'move') {
      if (into.has(e.id) || gone.has(e.id)) return []
      if (e.do === 'remove') gone.add(e.id)
      if (e.do === 'move' && e.parent) return [{ ...e, parent: now(e.parent) }]
    }
    return [e]
  })
}

/** One fix for two or more cases: the fixes of the cases, one after the other. */
export function together(
  label: string,
  cases: readonly CheckCase[],
  pick = (c: CheckCase) => c.fixes[0] as CheckFix | undefined,
): CheckFix | null {
  const own = cases.map(pick).filter((f) => f !== undefined)
  if (own.length < 2) return null
  const steps = own.flatMap((f) => f.steps ?? [])
  return {
    label,
    edits: followed(own.flatMap((f) => f.edits)),
    cases: own.length,
    ...(steps.length && { steps }),
  }
}
/** The fix that only writes values, and does not make one capability of two. */
export const writes = (c: CheckCase) => c.fixes.find((f) => f.edits.every((e) => e.do === 'set'))

/** The model with the facts that many checks need. */
export class Look {
  readonly atlas: Atlas
  readonly input: ModelInput
  readonly nodes: readonly Node[]
  readonly leaves: readonly Node[]
  readonly numbers: Measure[]
  readonly sums: Measure[]
  readonly forms = new Forms()
  private readonly deeper = new Map<string, Set<Node>>()
  private readonly keys = new Map<Node, string>()

  constructor(atlas: Atlas) {
    this.atlas = atlas.full
    this.input = this.atlas.input
    this.nodes = this.atlas.nodes
    this.leaves = this.atlas.leaves
    this.numbers = [...this.atlas.measures.values()].filter((m) => m.type === 'number')
    this.sums = this.numbers.filter((m) => m.aggregate === 'sum')
  }

  has(id: unknown): id is string {
    return typeof id === 'string' && (!!this.atlas.find(id) || this.atlas.root?.id === id)
  }
  node(id: string) {
    return this.atlas.find(id)
  }
  /** The key of the name of a capability. */
  key(n: Node) {
    let k = this.keys.get(n)
    if (k === undefined) this.keys.set(n, (k = nameKey(n.name)))
    return k
  }
  /** The capability of a case that is about one. */
  first(c: CheckCase) {
    return this.atlas.find(c.ids[0])!
  }
  /** The capability has a value of its own. */
  own(n: Node, key: string) {
    return filled(n.data[key])
  }
  /** Something below the capability has a value. */
  below(n: Node, key: string) {
    let set = this.deeper.get(key)
    if (!set) {
      set = new Set()
      for (const x of this.nodes)
        if (this.own(x, key)) for (let p = x.parent; p && !set.has(p); p = p.parent) set.add(p)
      this.deeper.set(key, set)
    }
    return set.has(n)
  }
  /** The last capabilities with a number: nothing below them has one. */
  ends(key: string) {
    return this.nodes.filter((n) => isNumber(n.data[key]) && !this.below(n, key))
  }
  /** The words for a count of leaves. */
  get lowest() {
    return this.atlas.levels.length > 1 ? ' at the lowest level' : ''
  }
  /** `in Payments`, or `at the top level`. */
  place(n: Node) {
    return n.parent ? 'in ' + n.parent.name : 'at the top level'
  }
  /** Leave out what is inside another capability of the list. */
  apart(list: readonly Node[]) {
    const all = new Set(list)
    return list.filter((n) => {
      for (let p = n.parent; p; p = p.parent) if (all.has(p)) return false
      return true
    })
  }
  /**
   * The same leaves with as few names as possible: a capability stands for its leaves when all of them are in the
   * list.
   */
  short(leaves: readonly Node[]): { node: Node; leaves: readonly Node[] }[] {
    const all = new Set(leaves)
    const full = new Map<Node, boolean>()
    const whole = (n: Node): boolean => {
      let v = full.get(n)
      if (v === undefined) full.set(n, (v = n.children.length ? n.children.every(whole) : all.has(n)))
      return v
    }
    const tops = new Set<Node>()
    for (const l of leaves) {
      let top = l
      while (top.parent && whole(top.parent)) top = top.parent
      tops.add(top)
    }
    return [...tops].map((node) => ({ node, leaves: node.children.length ? node.leaves : [node] }))
  }
  /** How many leaves of these cases each domain has. The domain with the largest part of its leaves is first. */
  readonly places = (cases: readonly CheckCase[]): CheckPlace[] => {
    const count = new Map<Node, number>()
    for (const id of cases.flatMap((c) => c.ids)) {
      const n = this.node(id)!
      const own = n.children.length ? n.leaves : [n]
      for (const l of own) count.set(l.domain, (count.get(l.domain) ?? 0) + 1)
    }
    return [...count]
      .map(([d, n]) => ({ id: d.id, name: d.name, count: n, of: d.leaves.length }))
      .sort((a, b) => b.count / b.of - a.count / a.of || b.count - a.count)
  }
}

export const median = (list: readonly number[]) => {
  const s = [...list].sort((a, b) => a - b)
  return s.length ? s[s.length >> 1] : 0
}
