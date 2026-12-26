import type { Atlas } from '../model/atlas.js'
import type { Item, ItemSet, Node } from '../model/types.js'
import { count } from './view.js'
import { splitOf } from './work.js'
import type { Bound, Data } from './view.js'

/** One capability that the author of the model wrote for a goal. It is one link of a chain. */
export interface Part {
  id: string
  /** The visible capability that shows it: itself, or the one above it. */
  node: Node
  /** The capability of the full model. It has the name. */
  own: Node
  value?: number
  target?: number
  /** The value as a part of its target. Without a target, it is a part of the top of the scale. */
  strength?: number
  /** The weakest capability inside this one, when it has more than one part. */
  inner?: { node: Node; value: number; target?: number; strength: number }
  /** How many chains have this link. */
  uses: number
  importance: number
}

/** One goal with its links. */
export interface Chain {
  item: Item
  /** The weakest link is first. Links without a value are last. */
  links: Part[]
  /** The strength of the chain is that of its weakest link. */
  strength?: number
  /** The weakest links. There is more than one when their strengths are equal. */
  weak: Part[]
}

/** One step of the plan: the capability to repair, and what this changes. */
export interface Repair {
  part: Part
  /** The number of chains that become stronger. */
  better: number
  /** The strength of the weakest chain after this step. */
  floor: number
}

export const chainRoles = ['goals', 'products', 'journeys', 'programmes']
const holds = (s: ItemSet) => s.items.some((i) => i.nodes.length)
/** The sets that can hang here: things that need capabilities, and not the owners or the systems. */
export const setsOf = (data: Data) => {
  const bound = data.set('goals')
  return [...data.atlas.sets.values()].filter(
    (s) => holds(s) && (s === bound || !s.role || chainRoles.includes(s.role)),
  )
}

/** Two strengths that are the same after a division. */
export const same = (a: number, b: number) => Math.abs(a - b) < 1e-9
export const isWhole = (strength: number) => strength > 1 - 1e-9

/** The ids that the model gives for an item, without repeats. */
export function namedBy(atlas: Atlas, set: ItemSet, item: Item): string[] {
  const input = atlas.input.sets?.[set.id]?.items[item.index]
  const ids = (input?.capabilities ?? []).map((c) => (typeof c === 'string' ? c : c?.capability))
  return [...new Set(ids)]
}

/** What the view knows about each link before the chains hang. */
export interface Yard {
  set: ItemSet
  /** The links of each item that has one. */
  items: { item: Item; parts: Part[] }[]
  /** The items for which the model names no capability. */
  empty: Item[]
}

function innerOf(own: Node, maturity: Bound, target: Bound | undefined): Part['inner'] {
  if (own.leaves.length < 2) return undefined
  let least: Part['inner']
  for (const node of own.leaves) {
    const value = maturity.of(node)
    if (value === undefined) continue
    const aim = target?.of(node)
    // Without its target, one part cannot stand beside the others.
    if (target && aim === undefined) continue
    const strength = strengthOf(value, aim, maturity.high)
    if (!least || strength < least.strength - 1e-9) least = { node, value, target: aim, strength }
  }
  return least
}

function strengthOf(value: number, target: number | undefined, high: number) {
  const whole = target ?? high
  return whole > 0 ? Math.max(0, value / whole) : 1
}

/** Read the links of a set. The full model has the values, so a hidden level does not change them. */
export function yardOf(data: Data, set: ItemSet): Yard {
  return data.atlas.memo('chains yard ' + set.id + JSON.stringify(data.encoding), () => {
    const { atlas } = data
    const full = atlas.full
    const maturity = data.measure('maturity'),
      target = data.maybe('target'),
      importance = data.maybe('importance')
    const parts = new Map<string, Part>()
    const make = (own: Node, node: Node): Part => {
      const seen = parts.get(own.id)
      if (seen) return seen
      // The tooltip has the values of the visible level, so the view uses the same ones.
      const from = atlas.find(own.id) ?? own
      const value = maturity.of(from),
        aim = target?.of(from)
      const part: Part = {
        id: own.id,
        node,
        own,
        value,
        target: aim,
        strength: value === undefined ? undefined : strengthOf(value, aim, maturity.high),
        inner: innerOf(own, maturity, target),
        uses: 0,
        importance: importance?.of(from) ?? 0,
      }
      parts.set(own.id, part)
      return part
    }
    const items: Yard['items'] = [],
      empty: Item[] = []
    // Nobody repairs a capability for a project that has ended.
    const { live } = splitOf(atlas, set)
    for (const item of set.items) {
      if (live.length && item.nodes.length && !live.includes(item)) continue
      const ids = namedBy(atlas, set, item)
      const found = ids.flatMap((id) => {
        const own = full.find(id)
        const node = own && (atlas.find(id) ?? atlas.visible(id))
        return own && node ? [make(own, node)] : []
      })
      // The goal names a capability above all that is open, so its links are the parts that are open.
      const above = !found.length && (item.nodes.length > 0 || ids.includes(atlas.root?.id ?? ''))
      const list = [...new Set(above ? atlas.domains.map((d) => make(d, d)) : found)]
      for (const p of list) p.uses++
      if (list.length) items.push({ item, parts: list })
      else if (!ids.some((id) => full.find(id))) empty.push(item)
    }
    return { set, items, empty }
  })
}

/** Two links without a value have no difference that is a number, so the next rule puts them in order. */
const byStrength = (a: Part, b: Part) =>
  (a.strength ?? Infinity) - (b.strength ?? Infinity) || b.uses - a.uses || b.importance - a.importance

/** Compare two chains link by link, from the weakest link. */
function firstToBreak(a: Chain, b: Chain) {
  for (let i = 0; i < Math.max(a.links.length, b.links.length); i++) {
    const d = (a.links[i]?.strength ?? Infinity) - (b.links[i]?.strength ?? Infinity)
    if (Number.isNaN(d)) break
    if (Math.abs(d) > 1e-9) return d
  }
  return a.item.index - b.item.index
}

/** Hang the chains, with the one that breaks first on the left. A repaired link has all of its strength. */
export function hang(yard: Yard, done: ReadonlySet<string> = new Set()): Chain[] {
  return yard.items
    .map(({ item, parts }): Chain => {
      const now = parts.map((p) => (done.has(p.id) ? { ...p, strength: Math.max(1, p.strength ?? 1) } : p))
      const links = now.sort(byStrength)
      const strength = links[0].strength
      return {
        item,
        links,
        strength,
        weak: strength === undefined ? [] : links.filter((l) => same(l.strength ?? Infinity, strength)),
      }
    })
    .sort(firstToBreak)
}

export const floorOf = (chains: readonly Chain[]) =>
  Math.min(...chains.map((k) => Math.min(1, k.strength ?? 1)))

/** True when each link has a value. Without it, nobody can say that a chain holds. */
export const isKnown = (chains: readonly Chain[]) =>
  chains.every((k) => k.links.every((l) => l.strength !== undefined))

/** The most steps that the list has room for. */
const mostRepairs = 5
/** The chains that the list of repairs is about, when there are many. Most drawings have room for them. */
const nearChains = 8
/** The most chains in the picture. */
export const mostChains = 12

/**
 * The best repairs, one after the other. The next one is the weakest link that makes most chains stronger.
 * When two do the same, the weaker one is first. After each step, the chains have new weakest links. In a long
 * set, only the weakest links of the chains that break first are in the list, because the picture shows those.
 */
export function repairsOf(yard: Yard): Repair[] {
  const done = new Set<string>()
  const out: Repair[] = []
  while (out.length < mostRepairs) {
    const chains = hang(yard, done)
    const near = new Set(chains.slice(0, nearChains).flatMap((k) => k.weak.map((w) => w.id)))
    const better = new Map<string, { part: Part; count: number }>()
    for (const { weak } of chains)
      for (const part of weak) {
        if (!near.has(part.id) || done.has(part.id) || isWhole(part.strength!)) continue
        const seen = better.get(part.id) ?? { part, count: 0 }
        // With two links that are equally weak, one repair does not help the chain.
        if (weak.length === 1) seen.count++
        better.set(part.id, seen)
      }
    const next = [...better.values()].sort((a, b) => b.count - a.count || byStrength(a.part, b.part))[0]
    if (!next) break
    done.add(next.part.id)
    out.push({ part: next.part, better: next.count, floor: floorOf(hang(yard, done)) })
  }
  return out
}

/** The word for one item of the set, such as "goal", from its label or its role. */
export function nounOf(set: ItemSet): string {
  const word = set.label.trim().split(/\s+/).at(-1)!.toLowerCase()
  const plural = /^[a-z-]{3,}s$/.test(word) && !/(ss|us|is)$/.test(word)
  if (plural)
    return /ies$/.test(word)
      ? word.slice(0, -3) + 'y'
      : /(ss|sh|ch|x)es$/.test(word)
        ? word.slice(0, -2)
        : word.slice(0, -1)
  const names: Record<string, string> = {
    goals: 'goal',
    products: 'product',
    journeys: 'journey',
    programmes: 'programme',
  }
  return names[set.role ?? ''] ?? 'item'
}

/** A count with that word. */
export const tally = (value: number, noun: string) =>
  count(value, noun, /(s|sh|ch|x)$/.test(noun) ? noun + 'es' : undefined)
