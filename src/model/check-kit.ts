import type { Atlas } from './atlas.js'
import type { CheckCase, CheckCode, CheckFix, CheckLevel, CheckPlace, CheckStep } from './check.js'
import type { Edit } from './edit.js'
import type { Measure, ModelInput, Node } from './types.js'

/** One kind of fault, with all its cases. The words come later, because a person can take cases out. */
export interface Draft {
  code: CheckCode
  /** The attribute or the set that it is about. */
  of?: string
  level: CheckLevel
  /** What a person must see first in its level. */
  weight: number
  cases: CheckCase[]
  title(cases: readonly CheckCase[], count: number): string
  why: string | ((cases: readonly CheckCase[]) => string)
  fixes?(cases: readonly CheckCase[]): (CheckFix | null)[]
  where?: CheckPlace[]
}

export const filled = (v: unknown) =>
  v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)
export const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

const usual = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })
const tiny = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 3 })
/** A number as a person writes it. A small one keeps the digits that tell something. */
export const number = (v: number) => (Math.abs(v) >= 1 || v === 0 ? usual : tiny).format(v)
export const many = (n: number, one: string, more = one + 's') => number(n) + ' ' + (n === 1 ? one : more)
export const caps = (n: number) => many(n, 'capability', 'capabilities')
/** The verb that goes with a count. */
export const verb = (n: number, one: string, more: string) => (n === 1 ? one : more)

/** A name with a comma needs quotes in a list. */
const quoted = (s: string) => (s.includes(',') || s !== s.trim() ? '"' + s + '"' : s)
export function listed(names: readonly string[], most = 4) {
  const shown = names.length > most + 1 ? names.slice(0, most).map(quoted) : names.map(quoted)
  const left = names.length - shown.length
  if (left) return shown.join(', ') + ' and ' + number(left) + ' more'
  return shown.length < 2 ? (shown[0] ?? '') : shown.slice(0, -1).join(', ') + ' and ' + shown.at(-1)
}

/** Put the fixes of the cases together, one after the other. */
export function together(
  label: string,
  cases: readonly CheckCase[],
  pick = (c: CheckCase) => c.fixes[0] as CheckFix | undefined,
): CheckFix | null {
  const own = cases.map(pick).filter((f) => f !== undefined)
  if (!own.length) return null
  const steps = own.flatMap((f) => f.steps ?? [])
  return {
    label,
    edits: own.flatMap((f) => f.edits),
    cases: own.length,
    ...(steps.length && { steps }),
  }
}

/** One new value for one capability, with what it was. */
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

/** The model with the facts that many checks need. */
export class Look {
  readonly atlas: Atlas
  readonly input: ModelInput
  readonly nodes: readonly Node[]
  readonly leaves: readonly Node[]
  readonly numbers: Measure[]
  readonly sums: Measure[]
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
  /** The last capabilities with a value: nothing below them has one. */
  ends(key: string) {
    return this.nodes.filter((n) => this.own(n, key) && !this.below(n, key))
  }
  /** Keep a slow text of a capability. */
  keyOf(n: Node, make: (n: Node) => string) {
    let k = this.keys.get(n)
    if (k === undefined) this.keys.set(n, (k = make(n)))
    return k
  }
  /** `in Payments`, or `at the top level`. */
  place(n: Node) {
    return n.parent ? 'in ' + n.parent.name : 'at the top level'
  }
  inside(n: Node, above: Node) {
    for (let p = n.parent; p; p = p.parent) if (p === above) return true
    return false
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
  short(leaves: readonly Node[]): { node: Node; leaves: Node[] }[] {
    const all = new Set(leaves)
    const full = new Map<Node, boolean>()
    const whole = (n: Node): boolean => {
      let v = full.get(n)
      if (v === undefined) full.set(n, (v = n.children.length ? n.children.every(whole) : all.has(n)))
      return v
    }
    const out: { node: Node; leaves: Node[] }[] = []
    const seen = new Set<Node>()
    for (const l of leaves) {
      let top = l
      while (top.parent && whole(top.parent)) top = top.parent
      if (seen.has(top)) continue
      seen.add(top)
      out.push({ node: top, leaves: top.children.length ? top.leaves : [top] })
    }
    return out
  }
  /** How many of these leaves each domain has, the most first. */
  places(leaves: readonly Node[]): CheckPlace[] {
    const count = new Map<Node, number>()
    for (const l of leaves) count.set(l.domain, (count.get(l.domain) ?? 0) + 1)
    return [...count]
      .map(([d, n]) => ({ id: d.id, name: d.name, count: n, of: d.leaves.length }))
      .sort((a, b) => b.count / b.of - a.count / a.of || b.count - a.count)
  }
}

export const median = (list: readonly number[]) => {
  const s = [...list].sort((a, b) => a - b)
  return s.length ? s[s.length >> 1] : 0
}
