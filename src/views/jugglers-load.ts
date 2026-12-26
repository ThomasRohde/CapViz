import type { Atlas } from '../model/atlas.js'
import { allLevels, lowestIn } from '../model/count.js'
import type { Item, Node } from '../model/types.js'
import { sum } from '../scene/geometry.js'
import { decimal } from './view.js'
import type { Bound, Data } from './view.js'

/*
 * All numbers come from the capabilities at the lowest level of the model, so they are the same at each level of
 * the picture. A visible capability of a higher level can have parts with different owners. Then each of these
 * owners has a ball with only the own parts.
 */

/** A visible capability in the hands of one owner, or on the floor. */
export interface Ball {
  node: Node
  /** Its capabilities at the lowest level that this owner has. */
  parts: readonly Part[]
  /** The money of the parts. Without a cost, it is their number, or a value such as the importance. */
  size: number
  /** The area of the ball: its size, but never so small beside the largest one that nobody can see it. */
  area: number
  /** Most of the parts are far below their target. It is undefined when the model does not know. */
  weak: boolean | undefined
  /** How many owners have a part of the visible capability. */
  owners: number
}

/** A capability at the lowest level of the model. */
export interface Part {
  node: Node
  /** Its full money. It is undefined when the model does not know, or when the size is not a sum. */
  money: number | undefined
  /** Far below its target. It is undefined when the model does not know. */
  weak: boolean | undefined
  /** How many owners have it. Each one has an equal part of its money. */
  owners: number
}

export interface Load {
  item: Item
  balls: Ball[]
  /** The number of capabilities at the lowest level. One with two owners counts for both of them. */
  count: number
  /** The sum of the sizes. */
  size: number
}

export interface Loads {
  /** The opened part with all its levels. */
  atlas: Atlas
  /** The capabilities at the lowest level. */
  parts: readonly Part[]
  /** All owners with a load, the largest first. */
  all: Load[]
  /** What nobody has. */
  free: Ball[]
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
  /** The words for a solid ball with many capabilities in it. */
  most: string
  /** The words when no value is known. */
  unknown: string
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
        most: 'Most parts have a large gap',
        unknown: 'Gaps not known',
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
      most: 'Most parts are low',
      unknown: now.label + ' not known',
    },
    of: (l) => {
      const a = now.of(l)
      return a === undefined ? undefined : a <= now.low + step + 1e-9
    },
  }
}

/** The number of capabilities at the lowest level in some balls of one owner. */
export const countOf = (balls: readonly Ball[]) => sum(balls.map((b) => b.parts.length))

/** The measure can be added up only when a group gets its value from a sum. */
export const adds = (m: Bound | undefined) => m?.measure.aggregate === 'sum'

/** Add up the load of each owner. The owners of one capability share its money equally. */
export function loadsOf(data: Data, measure: Bound | undefined): Loads {
  const { atlas } = data
  const { id } = data.set('units')!
  return atlas.memo(
    ['jugglers', id, measure?.id, ...data.measures('maturity').map((m) => m.id)].join('|'),
    () => {
      const whole = allLevels(atlas)
      const items = whole.sets.get(id)?.items ?? []
      const owners = new Map<Node, number>()
      for (const i of items) for (const l of i.nodes) owners.set(l, (owners.get(l) ?? 0) + 1)
      const weak = weakness(data)
      const money = adds(measure)
      const parts = whole.leaves.map((node): Part => {
        const v = money ? whole.number(measure!.id, node) : undefined
        return {
          node,
          money: v && Math.max(0, v),
          weak: weak.of(node),
          owners: owners.get(node) ?? 0,
        }
      })
      const partOf = new Map(parts.map((p) => [p.node, p]))
      const place = new Map(parts.map((p) => [p, atlas.visible(p.node.id)!]))
      /** The balls of one owner. The area comes later, because it needs the largest ball of all. */
      const ballsOf = (own: readonly Part[]): Ball[] => {
        const by = new Map<Node, Part[]>()
        for (const p of own) {
          const node = place.get(p)!
          const list = by.get(node)
          if (list) list.push(p)
          else by.set(node, [p])
        }
        return [...by].map(([node, parts]) => {
          const known = parts.filter((p) => p.weak !== undefined)
          return {
            node,
            parts,
            size: money
              ? sum(parts.map((p) => (p.money ?? 0) / Math.max(1, p.owners)))
              : measure
                ? Math.max(0, measure.of(node) ?? 0)
                : parts.length,
            area: 0,
            weak: known.length ? known.filter((p) => p.weak).length * 2 > known.length : undefined,
            owners: 0,
          }
        })
      }
      const all = items
        .filter((i) => i.nodes.length)
        .map((item): Load => {
          const balls = ballsOf(item.nodes.map((l) => partOf.get(l)!))
          return { item, balls, count: item.nodes.length, size: sum(balls.map((b) => b.size)) }
        })
        .sort((a, b) => b.count - a.count || b.size - a.size || a.item.index - b.item.index)
      const free = ballsOf(parts.filter((p) => !p.owners))
      const held = new Map<Node, number>()
      for (const l of all) for (const b of l.balls) held.set(b.node, (held.get(b.node) ?? 0) + 1)
      const balls = [...all.flatMap((l) => l.balls), ...free]
      const least = Math.max(1e-9, ...balls.map((b) => b.size)) * 0.005
      for (const b of balls) {
        b.area = Math.max(least, b.size)
        b.owners = held.get(b.node) ?? 0
      }
      return { atlas: whole, parts, all, free, rule: weak.rule }
    },
  )
}

/** The groups that these capabilities come from, the largest load first. */
export interface Share {
  group: Node
  balls: Ball[]
  /** The number of capabilities at the lowest level, or the sum of their sizes. */
  load: number
}
export function groupsOf(balls: readonly Ball[], sized = false): Share[] {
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
      load: sized ? sum(list.map((b) => b.size)) : countOf(list),
    }))
    .sort((a, b) => b.load - a.load || a.group.index - b.group.index)
}
/** Is this all that the group has at the lowest level? */
export const isWhole = (atlas: Atlas, q: Share) =>
  countOf(q.balls) === sum(q.group.leaves.map((l) => lowestIn(atlas, l)))
