import type { Atlas } from '../model/atlas.js'
import { supportOf } from '../model/support.js'
import type { Item, ItemSet, Node } from '../model/types.js'

/** One system as a tenant. It has a floor in each house where it does work. */
export interface Tenant {
  item: Item
  name: string
  /** True at the end of support, or when the decision is to stop it. */
  leaves: boolean
  /** The number of houses in the picture where it lives. */
  homes: number
  /** A system in so many houses is a shared platform. It lives on the ground floor. */
  platform: boolean
  /** True when the reader can choose it. A very long list is no help, so the smallest ones are not in it. */
  listed: boolean
  /** The layer from the ground up. It is 0 for all systems when the set has no layers. */
  layer: number
}

/** A part of the model at the level where the systems are named, with the systems that do its work. */
export interface Part {
  node: Node
  tenants: Tenant[]
  /** The largest number of systems on one layer. Two of these do the same work. */
  same: Tenant[]
}

/** Floors one above the other. The tenants of a flat with two or more names do the same part. */
export interface Flat {
  tenants: Tenant[]
  /** The number of systems that support this part. It is 1 for a tenant that does all of its work alone. */
  same: number
}

export interface House {
  node: Node
  /** From the ground up. */
  flats: Flat[]
  /** The number of tenants: the height of the house. */
  floors: number
  parts: Part[]
  /** Parts of this capability with no known system. */
  vacant: Part[]
}

export interface Street {
  /** Without a domain, each house is a domain itself. */
  domain?: Node
  houses: House[]
}

export interface Homes {
  streets: Street[]
  houses: House[]
  /** The systems that do work here, the one with the most houses first. */
  tenants: Tenant[]
  parts: Part[]
  /** The level of the parts in the full model, and whether nothing is below them. */
  level: number
  lowest: boolean
  layered: boolean
  /** The largest number of systems that support one part. */
  most: number
}

const mostListed = 160
const byHomes = (a: Tenant, b: Tenant) => b.homes - a.homes || a.item.index - b.item.index

/** The systems that stand on one layer, for each layer, the largest group first. */
function layersOf(tenants: readonly Tenant[]): Tenant[][] {
  const groups = new Map<number, Tenant[]>()
  for (const t of tenants) groups.set(t.layer, [...(groups.get(t.layer) ?? []), t])
  return [...groups.values()].sort((a, b) => b.length - a.length)
}

/**
 * The floors of one house. The lowest layer is on the ground, and inside a layer the shared platforms come
 * first, so the same name is at the same height in all houses. Tenants that do the same part live next to
 * each other in one flat. A tenant with two such parts lives in the larger flat.
 */
function flatsOf(tenants: readonly Tenant[], parts: readonly Part[]): Flat[] {
  const out: Flat[] = []
  for (const layer of layersOf(tenants).sort((a, b) => a[0].layer - b[0].layer)) {
    const free = new Set(layer)
    const crowds = parts
      .map((p) => p.tenants.filter((t) => free.has(t)))
      .filter((q) => q.length > 1)
      .sort((a, b) => b.length - a.length)
    const flats: Flat[] = []
    const same = (own: readonly Tenant[]) =>
      Math.max(1, ...crowds.filter((q) => own.every((t) => q.includes(t))).map((q) => q.length))
    // Each turn takes the largest flat that is left, and its tenants are then no longer free.
    for (;;) {
      const next = crowds
        .map((q) => q.filter((t) => free.has(t)))
        .reduce<Tenant[]>((a, b) => (b.length > a.length ? b : a), [])
      if (next.length < 2) break
      next.forEach((t) => free.delete(t))
      flats.push({ tenants: next.sort(byHomes), same: same(next) })
    }
    // The other flats have one tenant. It can still share a part with a tenant of a larger flat.
    for (const t of free) flats.push({ tenants: [t], same: same([t]) })
    const ground = (f: Flat) => (f.tenants[0].platform ? f.tenants[0].homes : 0)
    out.push(
      ...flats.sort(
        (a, b) =>
          ground(b) - ground(a) ||
          b.tenants.length - a.tenants.length ||
          b.same - a.same ||
          byHomes(a.tenants[0], b.tenants[0]),
      ),
    )
  }
  return out
}

/** The systems that do the same work as this one in a house: the same part, on the same layer. */
export const matesOf = (house: House, tenant: Tenant) =>
  new Set(
    house.parts
      .filter((p) => p.tenants.includes(tenant))
      .flatMap((p) => p.tenants.filter((t) => t.layer === tenant.layer)),
  )

/** The level in the full model of the capabilities in the picture. */
export const levelOf = (atlas: Atlas) =>
  Math.max(1, ...atlas.leaves.map((l) => atlas.full.find(l.id)?.depth ?? 1))

/** All that the picture needs to know. The atlas keeps it, so a new drawing does not count again. */
export function homesOf(atlas: Atlas, set: ItemSet): Homes {
  return atlas.memo('homes of tenants ' + set.id, () => {
    const layers = new Set(set.items.map((i) => i.layer ?? ''))
    const layered = layers.size > 1
    const below = set.layers.length
    // A state such as "none" or "manual" says that there is no system, so nobody lives there.
    const items = set.items.filter((i) => supportOf(atlas, set, i) !== 3)
    const byIndex = new Map(
      items.map((item): [number, Tenant] => [
        item.index,
        {
          item,
          name: item.name,
          leaves: supportOf(atlas, set, item) === 2,
          homes: item.nodes.length,
          platform: false,
          listed: false,
          layer: layered && item.layer ? below - set.layers.indexOf(item.layer) : 0,
        },
      ]),
    )
    // The parts: the level where the model names the systems, but not above the houses.
    const full = atlas.full
    const level = Math.max(levelOf(atlas), full.deepest({ set: set.id }))
    const deep = full.with({ level })
    const inside = new Map<Node, Tenant[]>()
    for (const i of deep.sets.get(set.id)?.items ?? []) {
      const tenant = byIndex.get(i.index)
      if (tenant) for (const l of i.nodes) inside.set(l, [...(inside.get(l) ?? []), tenant])
    }
    // Only the largest three. With more, the fixed floors would have no names for the reader to remember.
    const ranks = [...byIndex.values()].filter((t) => t.homes).sort(byHomes)
    ranks.forEach((t, i) => {
      t.platform = i < 3 && t.homes >= Math.max(3, atlas.leaves.length / 6)
      t.listed = i < mostListed
    })
    const own = new Map<Node, Tenant[]>()
    for (const t of byIndex.values()) for (const l of t.item.nodes) own.set(l, [...(own.get(l) ?? []), t])

    const houses = atlas.leaves.map((node): House => {
      const parts = (deep.find(node.id)?.leaves ?? []).map((q): Part => {
        const tenants = [...(inside.get(q) ?? [])].sort(byHomes)
        return { node: q, tenants, same: layersOf(tenants)[0] ?? [] }
      })
      const tenants = own.get(node) ?? []
      return {
        node,
        flats: flatsOf(tenants, parts),
        floors: tenants.length,
        parts,
        vacant: parts.filter((p) => !p.tenants.length),
      }
    })
    const streets: Street[] = []
    for (const h of houses) {
      const domain = h.node.domain === h.node ? undefined : h.node.domain
      const last = streets[streets.length - 1]
      if (last && last.domain === domain) last.houses.push(h)
      else streets.push({ domain, houses: [h] })
    }
    const parts = houses.flatMap((h) => h.parts)
    return {
      streets,
      houses,
      tenants: ranks,
      parts,
      most: Math.max(0, ...parts.map((p) => p.same.length)),
      level,
      lowest: deep.leaves.every((l) => !deep.below(l)),
      layered,
    }
  })
}
