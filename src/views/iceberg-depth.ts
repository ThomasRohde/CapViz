import { chainOf } from '../model/chain.js'
import type { Node } from '../model/types.js'
import { atLevel, levelOfAll } from './level.js'
import type { Data } from './view.js'

/**
 * How deep each part of the model is. The parts are the capabilities at the level where the links are written,
 * because a way through different parts of a group is no way. When the reader sees a higher level, a visible
 * capability has a piece of ice at each depth at which it has parts.
 */
export interface Depths {
  parts: readonly Node[]
  /** The visible capability for a part: the part itself, or the one above it. */
  home: (x: Node) => Node
  /** True when the parts are below the level that the reader sees. */
  hidden: boolean
  /** The words after a count of parts, such as ` at level 3`. */
  level: string
  /** The parts that the customer sees, and the rule that decides it. */
  seen: readonly Node[]
  rule: string
  /** The number of links to the nearest part that the customer sees. */
  steps: ReadonlyMap<Node, number>
}

export const depthsOf = (data: Data): Depths =>
  data.atlas.memo(['iceberg', data.encoding.seen, data.encoding.journeys].join(' '), () => {
    const { atlas } = data
    const { piecesOf, home, units, stepsTo } = chainOf(atlas)
    const parts = atlas.leaves.flatMap(piecesOf)
    const mine = new Set(parts)
    const hidden = parts.some((x) => !atlas.find(x.id))
    // An open part of the model can also have its way to the customer outside it.
    const outside = units.filter((x) => !home(x))
    const { test, rule } = ruleOf(data, parts)
    const found = [...parts, ...outside].filter(test)
    const seen = found.filter((x) => mine.has(x))
    // There is always some ice above the water.
    if (!seen.length) {
      seen.push(parts[0])
      found.push(parts[0])
    }
    const at = stepsTo(found)
    return {
      parts,
      home: (x) => (hidden ? (home(x) ?? x) : x),
      hidden,
      level: hidden ? levelOfAll(atlas, parts) : atLevel(atlas),
      seen,
      rule,
      steps: new Map(parts.flatMap((x) => (at(x) === undefined ? [] : [[x, at(x)!] as const]))),
    }
  })

/** What the customer sees, by the best data that the model has. */
function ruleOf(data: Data, parts: readonly Node[]): { test: (x: Node) => boolean; rule: string } {
  const { atlas } = data
  const { unitsOf, piecesOf, needs } = chainOf(atlas)
  const seen = data.maybe('seen')
  const clear = (x: Node) => (seen?.part(x) ?? 0) >= 0.5
  if (parts.some(clear)) return { test: clear, rule: 'Visibility of 50% or more' }
  const first = new Set(
    data.set('journeys')?.items.flatMap(({ steps: [step] }) => {
      if (!step) return []
      const named = atlas.full.find(String(step.data.capability))
      const own = piecesOf(step.node)
      // The journey can name a part of a visible capability.
      const units = own.length > 1 && named ? new Set(unitsOf(named)) : undefined
      return units ? own.filter((x) => units.has(x)) : own
    }),
  )
  if (first.size) return { test: (x) => first.has(x), rule: 'The first step of each journey' }
  const rule = 'No other capability needs them'
  const supplies = new Set(needs.map((l) => l.from))
  const last = (x: Node) => !unitsOf(x).some((u) => supplies.has(u))
  return { test: last, rule }
}

/**
 * The person who looks at the ice, in the words of the model. A measure with the label "Seen by the
 * patient" gives "the patient".
 */
export function viewer(data: Data) {
  const word = /\bby (?:the |an? |our )?(\w+)$/i.exec(data.maybe('seen')?.label ?? '')?.[1]
  return 'the ' + (word?.toLowerCase() ?? 'customer')
}

/** The parts below the water that some parts above the water need, over any number of links. */
export function supportFor(data: Data, tops: readonly Node[]): Set<Node> {
  const { parts, seen } = depthsOf(data)
  const above = new Set(seen)
  const at = chainOf(data.atlas).stepsTo(tops)
  return new Set(parts.filter((x) => !above.has(x) && at(x) !== undefined))
}

/** Who carries whom, over any number of links. */
export interface Support {
  /** For each part below the water, the number of parts above the water that need it. */
  above: ReadonlyMap<Node, number>
  /** For each part above the water, the number of parts below the water that it needs. */
  below: ReadonlyMap<Node, number>
}
export const carryOf = (data: Data): Support =>
  data.atlas.memo(['iceberg carry', data.encoding.seen, data.encoding.journeys].join(' '), () => {
    const { seen } = depthsOf(data)
    const above = new Map<Node, number>(),
      below = new Map<Node, number>()
    for (const top of seen) {
      const all = supportFor(data, [top])
      below.set(top, all.size)
      for (const x of all) above.set(x, (above.get(x) ?? 0) + 1)
    }
    return { above, below }
  })
