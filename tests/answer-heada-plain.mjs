import assert from 'node:assert/strict'
import { Plain, big, filled, mean, sum, top } from './answer-head-plain.mjs'

// The second source for the numbers of tests/answer-heada.test.mjs. It has the plain JSON and three rules:
// 1. A capability at the lowest level has the value that is the nearest one above it. The highest value inside a
//    group stands for all that is in it.
// 2. The mean of a group counts each capability at the lowest level one time, and it leaves out the unknown ones.
// 3. One name is one thing. A count has its level when the picture hides one, or when the model has more than three.

export class Own extends Plain {
  constructor(model, options) {
    super(model, options)
    const deepest = (n) => top([n.depth, ...n.below.map(deepest)])
    const tops = [...this.all.values()].filter((n) => !n.up)
    /** One capability above all others is the business itself, and it has no level. */
    this.root = tops.length === 1 && tops[0].below.length ? 1 : 0
    this.last = top(this.domains.map(deepest))
    this.deep = this.last - this.root > 3
    this.hides = this.leaves.some((l) => l.below.length)
    this.end = this.hides
      ? ' at level ' + (top(this.leaves.map((l) => l.depth)) - this.root)
      : this.deep && this.last > this.shift + 1
        ? ' at the lowest level'
        : ''
    this.one = 'capability' + this.end
    this.more = 'capabilities' + this.end
  }
  kept = new Map()
  keep(key, make) {
    if (!this.kept.has(key)) this.kept.set(key, make())
    return this.kept.get(key)
  }
  lowest = (n) => (n.below.length ? n.below.flatMap(this.lowest) : [n])
  /** The capability that gives a value to one at the lowest level, when we look at some of them from above. */
  giver(l, from, key) {
    const way = this.way(l)
    const start = way.indexOf(from)
    const inside = way.slice(start).find((x) => filled(x.raw[key]))
    return inside ?? way.slice(0, start).findLast((x) => filled(x.raw[key]))
  }
  /**
   * The items of a set. A capability at the lowest level has the owners that stand nearest to it: its own ones, or
   * those of the first group above it that has some. A higher one has all owners of its lowest parts.
   */
  items(role) {
    const [key, set] =
      Object.entries(this.model.sets ?? {}).find(([key, s]) => s.role === role || key === role) ?? []
    const found = super.items(role)
    if (!set || (set.role ?? key) !== 'units') return found
    const names = (i) => new Set((i.capabilities ?? []).map((c) => c.capability ?? c))
    const named = new Set(found.flatMap((i) => [...names(i)]))
    const near = (low) => this.way(low).findLast((n) => named.has(n.id))?.id
    return found
      .map((i) => {
        const own = names(i)
        return { ...i, nodes: this.leaves.filter((l) => this.lowest(l).some((x) => own.has(near(x)))) }
      })
      .filter((i) => i.nodes.length)
  }
  /** One value for some capabilities together. */
  of(nodes, key) {
    const found = nodes.flatMap((n) =>
      this.lowest(n).flatMap((l) => {
        const from = this.giver(l, n, key)
        return from ? [from.raw[key]] : []
      }),
    )
    if (!found.length) return undefined
    if (typeof found[0] === 'number') return mean(found)
    return new Set(found.map(String)).size === 1 ? found[0] : found
  }
  value = (n, key) => this.keep(n.id + ' ' + key, () => this.of([n], key))
  /** The leaves of the picture in a group. */
  inside = (g) => this.leaves.filter((l) => this.group(l) === g)
  mean = (g, key) => (this.isGroup(g) ? this.value(g, key) : this.of(this.inside(g), key))
  /** An amount adds up. A higher one goes to all below it in equal parts. */
  amount(n, key) {
    return this.keep(n.id + ' sum ' + key, () => {
      const whole = new Set()
      let parts = 0,
        known = false
      for (const l of this.lowest(n)) {
        const from = this.giver(l, n, key)
        if (!from) continue
        known = true
        if (from.depth >= n.depth) whole.add(from)
        else parts += from.raw[key] / this.lowest(from).length
      }
      return known ? sum([...whole].map((x) => x.raw[key])) + parts : undefined
    })
  }
  /** What the largest parts of the picture are called. */
  get tops() {
    const inside = this.domains.filter((d) => d.below.length).length
    if (!inside) return [this.one, this.more]
    if (!this.focus) return ['domain', 'domains']
    return !this.deep && inside === this.domains.length ? ['group', 'groups'] : ['part', 'parts']
  }
  /** What the groups are called. A domain without groups stands for itself, and its row is no group. */
  get groupNames() {
    const all = this.groups()
    const real = all.filter((g) => this.isGroup(g))
    const small = this.focus && !this.deep && this.last > this.shift + 1
    if (real.length === all.length || small) {
      const levels = new Set(all.map((g) => g.depth))
      const end = this.deep && levels.size === 1 ? ' at level ' + (real[0].depth - this.root) : ''
      return ['group' + end, 'groups' + end]
    }
    if (this.focus || !this.domains.some((d) => d.below.length)) return ['part', 'parts']
    return real.length ? ['domain or group', 'domains and groups'] : ['domain', 'domains']
  }
  many = (n) => `${big(n)} ${n === 1 ? this.one : this.more}`
  /** "5 of 87 capabilities", "5 of the 90 capabilities at level 2", "both groups", or "the only domain". */
  part(n, all, [one, more] = [this.one, this.more]) {
    if (n === all)
      return all === 1 ? 'the only ' + one : all === 2 ? 'both ' + more : `all ${big(all)} ${more}`
    return `${big(n)} of ${/ at /.test(more) ? 'the ' : ''}${big(all)} ${more}`
  }
}

const small = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
export const word = (n) => small[n] ?? big(n)
/** The number of a word, such as "seven", or of "none", "both" and "all". */
export const count = (said, all) =>
  said === 'none'
    ? 0
    : said === 'all' || said === 'both' || said === 'it'
      ? all
      : small.includes(said)
        ? small.indexOf(said)
        : Number(said.replace(/,/g, ''))

/** A part in percent, as a sentence writes it. */
export function percent(part, all = 1) {
  const v = (100 * part) / all
  if (v > 0 && v < 1) return 'less than 1%'
  if (v < 100 - 1e-9 && v >= 99.5) return 'more than 99%'
  return Math.round(v + 1e-9) + '%'
}
/** A value with one decimal, as a sentence writes it. */
export const figure = (v) =>
  Math.abs(v) > 0 && Math.abs(v) < 0.1
    ? String(Number(v.toPrecision(2)))
    : v.toLocaleString('en-GB', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1 })
export const near = (a, b, more = 0.051) =>
  assert.ok(Math.abs(a - b) <= Math.max(more, Math.abs(b) * 0.006), `${a} is not ${b}`)
export const same = (a, b) => Math.abs(a - b) < 1e-9
/** The place on the scale of a measure, from 0 to 1. */
export const placed = (m, v) => (v - m.domain[0]) / (m.domain[1] - m.domain[0])
export const least = (list) => list.reduce((a, b) => Math.min(a, b), Infinity)
/** The capabilities with a value now and a target. */
export const gaps = (p, now, target) =>
  p.leaves
    .map((l) => ({ l, a: p.value(l, now.key), b: p.value(l, target.key) }))
    .filter((x) => x.a !== undefined && x.b !== undefined)
    .map((x) => ({ ...x, gap: Math.round((x.b - x.a) * 1e9) / 1e9 }))
