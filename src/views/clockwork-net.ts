import { levelOf, levelOfAll } from '../model/count.js'
import { chainOf } from '../model/chain.js'
import type { Need } from '../model/chain.js'
import type { Node } from '../model/types.js'
import { waiting, waits, without } from './clockwork-loops.js'
import type { Net, Waiting, Waits } from './clockwork-loops.js'
import type { Data } from './view.js'

/**
 * What the watch is about. The gears are capabilities at the level where the links are written, because a loop
 * through different parts of a group is no loop. When the reader sees a higher level, the names of the visible
 * capabilities stand on the rim, and each gear is a part of one of them.
 */
export interface Works {
  net: Net
  /** The capabilities, without the groups. */
  units: readonly Node[]
  /** Those of them in the part of the model that is open. The others are here because something waits for them. */
  mine: ReadonlySet<Node>
  /** The visible capability for a unit: the unit itself, or the one above it. A unit outside has none. */
  shown: (x: Node) => Node | undefined
  /** What stands on the rim: the visible capabilities. */
  jewels: readonly Node[]
  /** True when the units are below the level that the reader sees. */
  hidden: boolean
  /** The words after a count, such as ` at level 3`. */
  level: string
  /** The number of links in the net. */
  size: number
}

export const worksOf = (data: Data): Works =>
  data.atlas.memo('clockwork net', () => {
    const { atlas } = data
    const chain = chainOf(atlas)
    const home = (x: Node) => chain.home(x)
    const all = [...chain.units, ...chain.groups]
    const own = all.filter(home)
    // A part of the model also waits for loops outside it, so all that it needs is in the net.
    const needed = own.length === all.length ? undefined : chain.steps(own)
    const units = needed ? chain.units.filter((x) => needed.has(x)) : chain.units
    const groups = new Set([...chain.groups].filter((x) => !needed || needed.has(x)))
    const inside = new Set([...units, ...groups])
    const links = needed ? chain.needs.filter((l) => inside.has(l.from) && inside.has(l.to)) : chain.needs
    const mine = new Set(own)
    const shown = (x: Node) => home(x)
    const jewels = [...new Set(units.flatMap((x) => shown(x) ?? []))]
    const hidden = units.some((x) => mine.has(x) && shown(x) !== x)
    return {
      net: { nodes: [...inside], groups, links },
      units,
      mine,
      shown,
      jewels,
      hidden,
      level: hidden || levelOf(atlas) ? levelOfAll(atlas, units) : '',
      size: new Set(links.flatMap((l) => (l.part ? [] : l.written))).size,
    }
  })

/** The loops of a model and the cuts that open them, which no size and no theme can change. */
export const loopsOf = (data: Data): Waits =>
  data.atlas.memo('clockwork', () => {
    const { net, mine } = worksOf(data)
    return waits(net, (x) => mine.has(x))
  })

/** The net after some cuts. */
export const netAfter = (data: Data, cuts: readonly Need[]) => without(worksOf(data).net, cuts)

/** The capabilities that wait after some cuts. */
export const waitingAt = (data: Data, cuts: number): Waiting =>
  data.atlas.memo('clockwork ' + cuts, () =>
    waiting(netAfter(data, loopsOf(data).cuts.list.slice(0, cuts))),
  )

/** The units in the open part that wait after some cuts, in the order of the model. */
export const waitsAt = (data: Data, cuts: number): Node[] => {
  const { units, mine } = worksOf(data)
  const { inside, behind } = waitingAt(data, cuts)
  return units.filter((x) => mine.has(x) && (inside.has(x) || behind.has(x)))
}

/** What waits, for the visible capabilities. One of them is in a loop when a part of it is. */
export const onRim = (data: Data, now: Waiting): Waiting => {
  const { hidden, shown } = worksOf(data)
  if (!hidden) return now
  const lift = (nodes: Iterable<Node>) => new Set([...nodes].flatMap((x) => shown(x) ?? []))
  const inside = lift(now.inside)
  return { inside, behind: new Set([...lift(now.behind)].filter((x) => !inside.has(x))) }
}
