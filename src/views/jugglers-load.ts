import type { Item, Node } from '../model/types.js'
import { sum } from '../scene/geometry.js'
import { decimal } from './view.js'
import type { Bound, Data } from './view.js'

/** One capability in the hands of one owner, or on the floor. */
export interface Ball {
  node: Node
  /** Its money, or 1 when the model has no size. */
  size: number
  /** The area of the ball: its size, but never so small beside the largest one that nobody can see it. */
  area: number
  /** Far below its target. It is undefined when the model does not know. */
  weak: boolean | undefined
  /** How many owners have it. */
  owners: number
}

export interface Load {
  item: Item
  balls: Ball[]
  /** The sum of the sizes. */
  size: number
}

export interface Loads {
  /** All owners with a load, the largest first. */
  all: Load[]
  /** What nobody has. */
  free: Ball[]
  /** Owners in the set without a capability in this part of the model. */
  idle: Item[]
  /** How the view decides that a capability is weak. */
  rule: Rule | undefined
}

/**
 * The words for what a solid ball is. They stand below the name of a person, so they are about the
 * capabilities: "large gap", and never "weak".
 */
export interface Rule {
  /** One of them and many of them. */
  one: string
  many: string
  /** What the words mean. */
  text: string
  /** The words for a ball that is a ring. */
  not: string
}

/**
 * Weak is one step of five below the target, on any scale. Without a target, it is one of the two lowest
 * steps of five.
 */
export function weakness(data: Data): { rule: Loads['rule']; of: (l: Node) => boolean | undefined } {
  const both = data.measures('maturity')
  const now = both.find((m) => m.measure.role === 'maturity') ?? both[0]
  const goal = both.find((m) => m !== now && m.measure.role === 'target') ?? both.find((m) => m !== now)
  if (!now) return { rule: undefined, of: () => undefined }
  const step = (now.high - now.low) / 4
  if (goal)
    return {
      rule: {
        one: 'large gap',
        many: 'large gaps',
        text: decimal(step) + now.unit + ' or more below its target',
        not: 'Small or no gap',
      },
      of: (l) => {
        const a = now.of(l),
          b = goal.of(l)
        return a === undefined || b === undefined ? undefined : b - a >= step - 1e-9
      },
    }
  return {
    rule: {
      one: 'low',
      many: 'low',
      text: now.label.toLowerCase() + ' of ' + decimal(now.low + step) + now.unit + ' or less',
      not: 'Not low',
    },
    of: (l) => {
      const a = now.of(l)
      return a === undefined ? undefined : a <= now.low + step + 1e-9
    },
  }
}

/** Add up the load of each owner. A capability with two owners counts for both of them. */
export function loadsOf(data: Data, measure: Bound | undefined): Loads {
  const set = data.set('units')!
  return data.atlas.memo(
    ['jugglers', set.id, measure?.id, ...data.measures('maturity').map((m) => m.id)].join('|'),
    () => {
      const owners = new Map<Node, number>()
      for (const i of set.items) for (const l of i.nodes) owners.set(l, (owners.get(l) ?? 0) + 1)
      const weak = weakness(data)
      const sizeOf = (l: Node) => (measure ? Math.max(0, measure.of(l) ?? 0) : 1)
      const least = Math.max(1e-9, ...data.atlas.leaves.map(sizeOf)) * 0.005
      const balls = new Map(
        data.atlas.leaves.map((node): [Node, Ball] => [
          node,
          {
            node,
            size: sizeOf(node),
            area: Math.max(least, sizeOf(node)),
            weak: weak.of(node),
            owners: owners.get(node) ?? 0,
          },
        ]),
      )
      const all = set.items
        .filter((i) => i.nodes.length)
        .map((item): Load => {
          const own = item.nodes.map((l) => balls.get(l)!)
          return { item, balls: own, size: sum(own.map((b) => b.size)) }
        })
        .sort((a, b) => b.balls.length - a.balls.length || b.size - a.size || a.item.index - b.item.index)
      return {
        all,
        free: [...balls.values()].filter((b) => !b.owners),
        idle: set.items.filter((i) => !i.nodes.length),
        rule: weak.rule,
      }
    },
  )
}

/** The groups that these capabilities come from, the largest load first. */
export interface Part {
  group: Node
  balls: Ball[]
  /** The number of capabilities, or the sum of their sizes. */
  load: number
}
export function groupsOf(balls: readonly Ball[], sized = false): Part[] {
  const by = new Map<Node, Ball[]>()
  for (const b of balls) {
    const list = by.get(b.node.group)
    if (list) list.push(b)
    else by.set(b.node.group, [b])
  }
  return [...by]
    .map(([group, list]) => ({
      group,
      balls: list,
      load: sized ? sum(list.map((b) => b.size)) : list.length,
    }))
    .sort((a, b) => b.load - a.load || a.group.index - b.group.index)
}
