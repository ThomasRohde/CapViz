import { chainOf } from '../model/chain.js'
import type { Node } from '../model/types.js'
import { realOf } from './real.js'
import type { Real } from './real.js'
import type { Bound, Data } from './view.js'

/**
 * How deep each part of the model is. The parts are the capabilities at the level where the links are written,
 * because a way through different parts of a group is no way. When the reader sees a higher level, a visible
 * capability has a piece of ice at each depth at which it has parts.
 */
export interface Depths extends Pick<Real, 'parts' | 'home' | 'hidden' | 'level' | 'nameOf' | 'seen'> {
  /** The parts that the customer sees, and the rule that decides it. */
  dry: readonly Node[]
  rule: string
  /** The parts for which the model does not say if the customer sees them. They are not below the water. */
  unknown: ReadonlySet<Node>
  /** The number of links to the nearest part above the water. */
  steps: ReadonlyMap<Node, number>
}

export const depthsOf = (data: Data): Depths =>
  data.atlas.memo(['iceberg', data.encoding.seen, data.encoding.journeys].join(' '), () => {
    const { atlas } = data
    const { home, units, stepsTo } = chainOf(atlas)
    const real = realOf(data)
    const { parts } = real
    // An open part of the model can also have its way to the customer outside it.
    const outside = units.filter((x) => !home(x))
    const { test, open, rule } = ruleOf(data, [...parts, ...outside])
    const found = [...parts, ...outside].filter(test)
    const at = stepsTo(found)
    return {
      ...{ parts, home: real.home, hidden: real.hidden, level: real.level },
      ...{ nameOf: real.nameOf, seen: real.seen },
      dry: found.filter((x) => real.order.has(x)),
      unknown: new Set(parts.filter(open)),
      rule,
      steps: new Map(parts.flatMap((x) => (at(x) === undefined ? [] : [[x, at(x)!] as const]))),
    }
  })

interface Rule {
  test: (x: Node) => boolean
  /** True when nobody knows it. The rules without a value know it for each part. */
  open: (x: Node) => boolean
  rule: string
}

/**
 * What the customer sees, by the best data that the full model has. An opened part has the rule of its model, so
 * the answer for a capability is the same in each picture.
 */
function ruleOf(data: Data, all: readonly Node[]): Rule {
  const { atlas } = data
  const { full } = atlas
  const { unitsOf, needs } = chainOf(atlas)
  const seen = seenOf(data)
  const clear = (x: Node) => (seen?.part(x) ?? 0) >= 0.5
  if (all.some(clear))
    return { test: clear, open: (x) => seen?.of(x) === undefined, rule: 'Visibility of 50% or more' }
  const never = () => false
  const { journeys } = data.encoding
  const first = new Set(
    full.sets.get(String(journeys))?.items.flatMap(({ steps: [step] }) => {
      const named = step && full.find(String(step.data.capability))
      return named ? [named.id] : []
    }),
  )
  if (first.size) {
    // The step can be a part of a unit, or a group with some units in it.
    const holds = new Set([...first].flatMap((id) => trail(full.find(id)).map((n) => n.id)))
    return {
      test: (x) => holds.has(x.id) || trail(full.find(x.id)).some((n) => first.has(n.id)),
      open: never,
      rule: 'The first step of each journey',
    }
  }
  const supplies = new Set(needs.map((l) => l.from))
  const last = (x: Node) => !unitsOf(x).some((u) => supplies.has(u))
  // When all capabilities are in loops, no one is at the end, and nobody knows what the customer sees.
  const none = !all.some(last)
  return { test: last, open: none ? () => true : never, rule: 'No other capability needs them' }
}

/** How much the customer sees. An opened part without a value still has the measure of its model. */
function seenOf(data: Data): Bound | undefined {
  const own = data.maybe('seen')
  const { measures, full } = data.atlas
  if (own || full === data.atlas) return own
  const m = [...measures.values()].find((m) => m.role === 'visibility' && !m.coverage)
  return m && full.measures.get(m.id)?.coverage ? data.bind(m) : undefined
}

/** A capability and all that are above it. */
function trail(node: Node | null | undefined): Node[] {
  const out: Node[] = []
  for (let n = node; n; n = n.parent) out.push(n)
  return out
}

/**
 * The person who looks at the ice, in the words of the model. A measure with the label "Seen by the
 * patient" gives "the patient".
 */
function viewer(data: Data) {
  const word = /\bby (?:the |an? |our )?(\w+)$/i.exec(seenOf(data)?.label ?? '')?.[1]
  return 'the ' + (word?.toLowerCase() ?? 'customer')
}

/** The words for the ice above and below the water. */
export interface Sight {
  /** False when the model does not say what the customer sees. */
  seen: boolean
  title: string
  /** Under the title, when the title does not say it. */
  rule?: string
  /** After a number of capabilities above the water: "54 capabilities that the customer sees". */
  top: string
  /** After an amount below the water: "87% of the cost is in work that the customer does not see". */
  inWork: string
  /** After a number of capabilities below the water. */
  behind: string
  /** A sentence about some capabilities above the water. */
  above: (names: string, size: number) => string
  /** A sentence about some capabilities below the water. */
  under: (names: string, size: number) => string
  /** The end of a path through the links. */
  goal: string
  /** The label in a tooltip. */
  note: string
  unsure: (size: number) => string
}

/** Only a model with the visibility, or with journeys, can say something about the customer. */
export function sightOf(data: Data): Sight {
  const { rule } = depthsOf(data)
  const are = (size: number) => (size === 1 ? 'is' : 'are')
  const it = (size: number) => (size === 1 ? 'it' : 'them')
  if (/^Visib/.test(rule)) {
    const who = viewer(data)
    return {
      seen: true,
      title: `What ${who} sees`,
      rule,
      top: `that ${who} sees`,
      inWork: `in work that ${who} does not see`,
      behind: `that ${who} does not see`,
      above: (names) => `${who} sees ${names}`,
      under: (names) => `${who} does not see ${names}`,
      goal: who,
      note: 'Seen by ' + who,
      unsure: (size) => `it is not known if ${who} sees ${it(size)}`,
    }
  }
  if (/^The first step/.test(rule))
    return {
      seen: false,
      title: rule,
      top: 'at the start of a journey',
      inWork: 'in work that is not at the start of a journey',
      behind: 'not at the start of a journey',
      above: (names, size) => `${names} ${are(size)} at the start of a journey`,
      under: (names, size) => `${names} ${are(size)} not at the start of a journey`,
      goal: 'the start of a journey',
      note: 'At the start of a journey',
      unsure: (size) => `it is not known if a journey starts with ${it(size)}`,
    }
  return {
    seen: false,
    title: 'The top of the ice',
    rule,
    top: 'that no other one needs',
    inWork: 'in capabilities that other capabilities need',
    behind: 'that others need',
    above: (names) => `no other capability needs ${names}`,
    under: (names) => `other capabilities need ${names}`,
    goal: 'the top of the ice',
    note: 'At the top of the ice',
    unsure: (size) => `it is not known if ${size === 1 ? 'it is' : 'they are'} at the top of the ice`,
  }
}

/** The parts below the water that some parts above the water need, over any number of links. */
export function supportFor(data: Data, tops: readonly Node[]): Set<Node> {
  const { parts, dry } = depthsOf(data)
  const above = new Set(dry)
  const at = chainOf(data.atlas).stepsTo(tops)
  return new Set(parts.filter((x) => !above.has(x) && at(x) !== undefined))
}

/** Who carries whom, over any number of links. */
export interface Support {
  /** For each part below the water, the number of parts above the water that need it. */
  above: ReadonlyMap<Node, number>
  /** For each part above the water, the number of parts below the water that it needs. */
  below: ReadonlyMap<Node, number>
  /** The same for the parts of which nobody knows if the customer sees them. */
  open: ReadonlyMap<Node, number>
}
export const carryOf = (data: Data): Support =>
  data.atlas.memo(['iceberg carry', data.encoding.seen, data.encoding.journeys].join(' '), () => {
    const { dry, unknown } = depthsOf(data)
    const above = new Map<Node, number>(),
      below = new Map<Node, number>(),
      open = new Map<Node, number>()
    for (const top of dry) {
      const all = supportFor(data, [top])
      const dark = [...all].filter((x) => unknown.has(x)).length
      below.set(top, all.size - dark)
      open.set(top, dark)
      for (const x of all) above.set(x, (above.get(x) ?? 0) + 1)
    }
    return { above, below, open }
  })
