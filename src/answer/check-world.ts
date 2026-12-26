import type { Atlas } from '../model/atlas.js'
import { levelName } from '../model/count.js'
import type { Measure, Node } from '../model/types.js'
import type { Scene } from '../scene/frame.js'
import { decimal } from '../views/view.js'
import type { Thing } from './check-names.js'
import { agrees, small, unitOf } from './check-words.js'
import type { Quantity } from './check-words.js'
import { many, number } from './say.js'

/**
 * One level of the model. A large model has a picture of a higher level, where a capability stands for all that is
 * inside it. A sentence can be about the picture or about the last level.
 */
export interface Place {
  atlas: Atlas
  kind: 'picture' | 'last' | 'full' | 'other'
  /** The words before a fact, when the levels do not say the same: `For the 90 capabilities at level 2, `. */
  lead: string
}

export interface Metric {
  id: string
  /** In a sentence, after `the`: `maturity`, `gap to the target`. */
  noun: string
  role?: string
  /** An amount. The amounts of the parts add up. */
  sum: boolean
  unit: ReturnType<typeof unitOf> & { text: string }
  measure?: Measure
  /** The scale, when the model gives one. An amount has none. */
  scale?: readonly [number, number]
  /** The value of a capability or a group. */
  of: (atlas: Atlas, node: Node) => number | undefined
}

/** `the mean maturity`, `the yearly spend`: a group has a mean, and one capability has a value. */
export const nounOf = (m: Metric, mean: boolean) => (mean && !m.sum ? 'mean ' : '') + m.noun

const percent = (m: Metric) => m.unit.text === '%'
/** A value as the picture writes it. `decimals` gives more digits when a sentence has more. */
export function textOf(m: Metric, v: number, decimals = 0) {
  const n = decimals > 1 ? v.toLocaleString('en-GB', { maximumFractionDigits: decimals }) : decimal(v)
  return n + (percent(m) ? '%' : m.unit.text ? ' ' + m.unit.text : '')
}

/** What a word after a number says about its unit: points of a scale, hours, or nothing. */
export interface UnitWord {
  points?: boolean
  /** The hours in one unit, such as 24 for `days`. */
  hours?: number
}

const crown = new Set(['DKK', 'SEK', 'NOK'])
const sameMoney = (a: string, b: string) =>
  a === b || (a === 'KR' && crown.has(b)) || (b === 'KR' && crown.has(a))

/**
 * The largest rounding that a person can do. On a scale from 1 to 5, a view shows one decimal, so 2 is not a rounded
 * 1.5. And 2 million is not a rounded 2.4 million.
 */
function roomOf(m: Metric, q: Quantity) {
  const d = m.scale
  if (d) return d[1] - d[0] <= 10 ? 0.05 * q.scale : Infinity
  return Math.abs(q.value) * 0.05
}

/** Compare a number of a sentence with a value. `unit` means that the number has the wrong unit. */
export function compare(
  m: Metric,
  q: Quantity,
  v: number,
  word: UnitWord = {},
): 'yes' | 'no' | 'unit' | 'unknown' {
  const { unit } = m
  const yes = (ok: boolean) => (ok ? 'yes' : 'no')
  const fits = (x: Quantity, value: number) => agrees(x, value, false, roomOf(m, x))
  if (q.kind === 'times' || q.kind === 'fraction') return 'unknown'
  if (q.kind === 'percent')
    return percent(m) ? yes(fits({ ...q, kind: 'number', value: q.digits, scale: 1 }, v)) : 'unit'
  if (word.hours !== undefined) {
    if (!/hour/i.test(unit.text)) return 'unknown'
    return yes(fits({ ...q, value: q.digits * word.hours, scale: word.hours }, v))
  }
  if (word.points && (unit.scaled || unit.currency)) return 'unknown'
  if (q.currency && unit.currency && !sameMoney(q.currency, unit.currency)) return 'unit'
  if (q.scale > 1) {
    if (fits(q, v * unit.scale)) return 'yes'
    if (!m.scale && agrees(q, v * unit.scale)) return 'unknown'
    // The data has 52 and no unit. Then `52 million` can be correct, or not.
    if (!unit.scaled && fits({ ...q, value: q.digits, scale: 1 }, v)) return m.sum ? 'unknown' : 'no'
    return fits({ ...q, value: q.digits, scale: 1 }, v) ? 'unit' : 'no'
  }
  if (fits(q, v)) return q.currency && unit.scaled ? 'unit' : 'yes'
  // `1 million` for 1.2 is a rounded number, and it hides a lot.
  if (!m.scale && !q.currency && agrees(q, v)) return 'unknown'
  return yes(unit.scaled && q.value >= 1000 && fits(q, v * unit.scale))
}

/** A number of the data in the style of the number that a person wrote. */
export function rewrite(m: Metric, q: Quantity, v: number, written: string): string | undefined {
  if (q.word || q.kind === 'fraction' || q.kind === 'times') return textOf(m, v)
  const { unit } = m
  if (q.kind === 'percent' && !percent(m)) return textOf(m, v)
  if (q.currency && (!unit.currency || !sameMoney(q.currency, unit.currency))) return textOf(m, v)
  if ((q.scale > 1 || q.currency) && !unit.scaled) return undefined
  const n = (v * (q.scale > 1 ? unit.scale : 1)) / q.scale
  if (q.scale === 1 && q.currency && unit.scaled) return textOf(m, v)
  // A number that becomes too small in this style needs its own unit.
  if (Math.abs(n) < 1 && Math.abs(v) >= 1) return textOf(m, v)
  const places = Math.max(Math.min(q.decimals, 3), n % 1 && Math.abs(n) < 100 ? 1 : 0)
  return written.replace(
    /\d[\d.,\u00a0\u202f]*\d|\d/,
    n.toLocaleString('en-GB', { maximumFractionDigits: places }),
  )
}

const plainNoun = (label: string) => small(label.replace(/\s*\([^)]*\)/g, '').trim() || label)

export class World {
  readonly atlas: Atlas
  readonly full: Atlas
  readonly places: Place[]
  readonly metrics: Metric[] = []
  /** The measures that the picture shows. */
  readonly shown: Metric[] = []
  readonly combined: boolean

  constructor(readonly scene: Scene) {
    const { atlas } = scene
    this.atlas = atlas
    this.full = atlas.full
    const last = atlas.with({ level: undefined })
    this.combined = last.leaves.length !== atlas.leaves.length
    const focus = atlas.options.focus !== undefined
    const inside = focus ? ' inside ' + atlas.name : ''
    const all = (a: Atlas) => many(a.leaves.length, 'capability', 'capabilities')
    this.places = [
      {
        atlas,
        kind: 'picture',
        lead: this.combined
          ? 'For the ' + all(atlas) + ' ' + levelName(atlas) + ', '
          : focus
            ? 'Inside ' + atlas.name + ', '
            : '',
      },
    ]
    if (this.combined)
      this.places.push({
        atlas: last,
        kind: 'last',
        lead: 'For the ' + all(last) + ' at the lowest level' + inside + ', ',
      })
    if (focus)
      this.places.push({
        atlas: this.full,
        kind: 'full',
        lead: 'For the ' + all(this.full) + ' of the full model, ',
      })

    const used = new Set(Object.values(scene.support.encoding).flat())
    for (const m of atlas.measures.values()) {
      if (m.type !== 'number') continue
      const metric: Metric = {
        id: m.id,
        noun: plainNoun(m.label),
        role: m.role,
        sum: m.aggregate === 'sum',
        unit: { ...unitOf(m.unit || (/\(([^)]*)\)/.exec(m.label)?.[1] ?? '')), text: m.unit },
        measure: m,
        ...(m.aggregate !== 'sum' && { scale: m.domain }),
        // Each atlas has its own measure, because a scale depends on the level.
        of: kept((a, node) => a.number(m.id, node)),
      }
      this.metrics.push(metric)
      if (used.has(m.id)) this.shown.push(metric)
    }
    // `Maturity (as-is)` and `Maturity (to-be)` are one word without their brackets.
    for (const m of this.metrics) {
      const same = this.metrics.find((o) => o !== m && o.noun === m.noun)
      if (same && m.role === 'target') m.noun = 'target'
      else if (same && same.role !== 'target') m.noun = small(m.measure!.label)
    }
    const now = this.role('maturity'),
      target = this.role('target')
    if (now && target) {
      const gap: Metric = {
        id: '~gap',
        noun: 'gap to the target',
        role: 'gap',
        sum: false,
        unit: now.unit,
        ...(now.scale && { scale: now.scale }),
        of: kept((a, node) => this.mean(a, node.leaves, (l) => minus(target.of(a, l), now.of(a, l)))),
      }
      this.metrics.push(gap)
    }
  }

  /** The measure with a role. The one in the picture comes first. */
  role(role: string): Metric | undefined {
    return this.shown.find((m) => m.role === role) ?? this.metrics.find((m) => m.role === role)
  }
  get gap() {
    return this.metrics.find((m) => m.id === '~gap')
  }
  /** What a sentence means when it has a number and no measure: `Data quality is at 1.5`. */
  get implied(): Metric[] {
    const shown = this.shown.filter((m) => !m.sum && m.role !== 'target' && m.role !== 'importance')
    const main = this.role('maturity')
    const list = [...(main ? [main] : []), ...shown.filter((m) => m !== main)]
    return list.length ? list : this.shown.slice(0, 1)
  }
  /** What `the money` and `the total` mean. */
  get money(): Metric | undefined {
    return this.role('cost') ?? this.shown.find((m) => m.sum)
  }

  mean(_atlas: Atlas, nodes: readonly Node[], of: (n: Node) => number | undefined) {
    let sum = 0,
      n = 0
    for (const node of nodes) {
      const v = of(node)
      if (v === undefined) continue
      sum += v
      n++
    }
    return n ? sum / n : undefined
  }

  /** The value of the complete level: a sum for an amount, and a mean for all else. */
  total(p: Place, m: Metric): number | undefined {
    return p.atlas.memo('answer total ' + m.id, () => {
      // The model has one mean. It is the same at each level, because it counts each capability at the lowest level.
      const mean =
        m.measure && !m.sum
          ? p.atlas.overall(m.measure.id)
          : this.mean(p.atlas, p.atlas.leaves, (l) => m.of(p.atlas, l))
      if (mean === undefined || !m.sum) return { v: mean }
      return { v: this.sum(p, m, p.atlas.leaves) }
    }).v
  }
  sum(p: Place, m: Metric, nodes: readonly Node[]) {
    let sum = 0
    for (const n of nodes) sum += m.of(p.atlas, n) ?? 0
    return sum
  }
  /** The part of the complete level that some capabilities have. */
  share(p: Place, m: Metric, nodes: readonly Node[], of: readonly Node[] = p.atlas.leaves) {
    const all = this.sum(p, m, of)
    return all > 0 ? this.sum(p, m, nodes) / all : undefined
  }

  /** The nodes that stand for a thing at a level. An item of a set has the capabilities that it names. */
  node(p: Place, t: Thing): Node | undefined {
    return t.node && p.atlas.find(t.id)
  }
  leaves(p: Place, t: Thing): readonly Node[] | undefined {
    if (t.item) return p.atlas.sets.get(t.set!.id)?.items.find((i) => i.id === t.item!.id)?.nodes
    return this.node(p, t)?.leaves
  }
  value(p: Place, m: Metric, t: Thing): number | undefined {
    const node = this.node(p, t)
    if (node) return m.of(p.atlas, node)
    const list = t.item && this.leaves(p, t)
    if (!list?.length) return undefined
    return m.sum ? this.sum(p, m, list) : this.mean(p.atlas, list, (l) => m.of(p.atlas, l))
  }

  /** Other levels of a large model. A sentence that is true there is not false, but it is not about this picture. */
  get others(): Place[] {
    return (this.far ??= this.levels())
  }
  private far?: Place[]
  /** Make the levels and their totals at the first sentence. Then the next ones are fast, while a person types. */
  prepare() {
    for (const p of [...this.places, ...this.others]) for (const m of this.metrics) this.total(p, m)
  }
  private levels(): Place[] {
    // A model of this size always has a picture with all its levels.
    if (this.full.total <= 200) return []
    const { levels, options } = this.atlas
    const here = new Set(this.places.map((p) => p.atlas))
    return levels.flatMap((n, i) => {
      if (i === levels.length - 1) return []
      const atlas = this.atlas.with({ level: i + 1 })
      if (here.has(atlas) || atlas.options.level === options.level) return []
      return [
        {
          atlas,
          kind: 'other' as const,
          lead: 'At level ' + (i + 1) + ', with ' + number(n) + ' capabilities, ',
        },
      ]
    })
  }
}
/** A count asks for the same thousands of values again while a person types, so each one stays here. */
function kept(of: Metric['of']): Metric['of'] {
  const all = new WeakMap<Atlas, Map<Node, number | undefined>>()
  return (atlas, node) => {
    let map = all.get(atlas)
    if (!map) all.set(atlas, (map = new Map()))
    if (map.has(node)) return map.get(node)
    const v = of(atlas, node)
    map.set(node, v)
    return v
  }
}
export const minus = (a: number | undefined, b: number | undefined) =>
  a === undefined || b === undefined ? undefined : a - b

/** One world for each picture. The numbers of an atlas stay in the memory of the atlas. */
const worlds = new WeakMap<Scene, World>()
export function worldOf(scene: Scene): World {
  let w = worlds.get(scene)
  if (!w) worlds.set(scene, (w = new World(scene)))
  return w
}
