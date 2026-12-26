import { nice } from '../model/atlas.js'
import { chainOf } from '../model/chain.js'
import type { Node } from '../model/types.js'
import { isLarge, plan } from './ascent-plan.js'
import type { Plan } from './ascent-plan.js'
import { realOf } from './real.js'
import type { Data } from './view.js'

/**
 * What can stand on the mountain. The tents are capabilities at the level where the links are written, because a
 * group does not wait for a supplier of only one of its parts. When the reader sees a higher level, each tent
 * belongs to the visible capability above it.
 */
export interface Climbers {
  /** The capabilities of the open part, and then those outside it. */
  all: readonly Node[]
  /** The capabilities of the open part. */
  mine: ReadonlySet<Node>
  /** The visible capability for a tent: the tent itself, or the one above it. One outside the part has none. */
  home: (x: Node) => Node | undefined
  /** True when the tents are below the level that the reader sees. */
  hidden: boolean
  /** The words after a count, such as ` at level 3`. */
  level: string
}

export const climbersOf = (data: Data): Climbers =>
  data.atlas.memo('ascent climbers', () => {
    const { atlas } = data
    const { units, home } = chainOf(atlas)
    const real = realOf(data)
    const mine = new Set(real.parts)
    return {
      all: [...real.parts, ...units.filter((x) => !home(x))],
      mine,
      home: (x) => (mine.has(x) ? real.home(x) : undefined),
      hidden: real.hidden,
      level: real.level,
    }
  })

/** The distance to the target. A capability at its target, or without a value, has none. */
export const gapOf = (data: Data) => {
  const now = data.measure('maturity'),
    goal = data.measure('target')
  return (l: Node) => {
    const a = now.of(l),
      b = goal.of(l)
    return a === undefined || b === undefined ? 0 : Math.max(0, b - a)
  }
}

/** The capabilities of the open part for which nobody knows the gap. They are not on the mountain. */
export const unknownGaps = (data: Data): Node[] => {
  const now = data.measure('maturity'),
    goal = data.measure('target')
  return [...climbersOf(data).mine].filter((l) => now.of(l) === undefined || goal.of(l) === undefined)
}

/** Who supplies whom, between the tents. A customer of a group waits for each part of it. */
function pairsOf(data: Data, tents: ReadonlySet<Node>) {
  const { needs, unitsOf } = chainOf(data.atlas)
  const within = new Map<Node, Node[]>()
  for (const x of tents) for (const unit of unitsOf(x)) within.set(unit, [...(within.get(unit) ?? []), x])
  const inside = (x: Node) => within.get(x) ?? unitsOf(x).flatMap((unit) => within.get(unit) ?? [])
  const known = new Map<Node, Set<Node>>()
  const out: { from: Node; to: Node }[] = []
  for (const l of needs) {
    if (l.part) continue
    const customers = inside(l.to)
    if (customers.length)
      for (const from of inside(l.from)) {
        const old = known.get(from) ?? new Set()
        known.set(from, old)
        for (const to of customers) {
          if (from === to || old.has(to)) continue
          old.add(to)
          out.push({ from, to })
        }
      }
  }
  return out
}

/** The camps for all capabilities with a gap of `least` or more. */
export function planFor(data: Data, least: number): Plan {
  const { atlas } = data
  const ids = ['maturity', 'target', 'importance'].map((k) => data.maybe(k)?.id)
  return atlas.memo(['ascent', ...ids, least].join('|'), () => {
    const gap = gapOf(data)
    const importance = data.maybe('importance')
    const { all, mine } = climbersOf(data)
    const tents = all.filter((l) => gap(l) > 0 && gap(l) >= least - 1e-9)
    const pairs = pairsOf(data, new Set(tents))
    // From outside the open part, only those are here for which something in it waits.
    const needed = new Set(tents.filter((x) => mine.has(x)))
    if (needed.size < tents.length) {
      const suppliers = new Map<Node, Node[]>()
      for (const { from, to } of pairs) suppliers.set(to, [...(suppliers.get(to) ?? []), from])
      for (const x of needed) for (const y of suppliers.get(x) ?? []) needed.add(y)
    }
    return plan(
      tents.filter((x) => needed.has(x)),
      pairs,
      (l) => gap(l) * (0.25 + (importance?.part(l) ?? 0.5)),
      mine,
    )
  })
}

/** The capabilities on the mountain when the picture opens, and the top of their longest chain. */
export function startOf(data: Data) {
  const step = stepOf(data)
  const { all, mine, hidden } = climbersOf(data)
  // Small gaps make long chains. The start is the smallest gap that gives a clear picture. When the tents are not
  // the visible capabilities, there can be hundreds of them, so their number and their teams must be small too.
  const more = hidden || all.length > mine.size
  const tries = [1, 2, 3, 4].map((k) => k * step)
  const most = Math.max(...[...mine].map(gapOf(data)))
  const max = Math.max(step, Math.floor(most / step + 1e-9) * step)
  const clear = ({ camps, team }: Plan) =>
    camps.length <= 9 &&
    (!more || (team.size <= (data.view.limit ?? Infinity) && !camps.flat().some(isLarge)))
  const least = Math.min(max, tries.find((t) => clear(planFor(data, t))) ?? tries[tries.length - 1])
  return { step, max, least, top: planFor(data, least).route.at(-1) ?? data.atlas.leaves[0] }
}

/** The steps for the smallest gap: 0.5 on a scale from 1 to 5, and 5 on a scale to 100. */
const stepOf = (data: Data) => {
  const m = data.measure('maturity')
  return nice((m.high - m.low) / 10)
}
