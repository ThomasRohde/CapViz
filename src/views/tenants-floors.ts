import { range } from '../scene/geometry.js'
import { matesOf } from './tenants-homes.js'
import type { Flat, Tenant } from './tenants-homes.js'
import { roomOf, weightOf } from './tenants-plan.js'
import type { Plan, Plot } from './tenants-plan.js'
import type { Context } from './view.js'

/** One window: a flat, or a part of it. */
export interface Window extends Flat {
  /** Yellow: another system does the same work, or the same work as the system that the reader chose. */
  lit: boolean
}

/** A floor that goes through two or more houses, because the same system lives next door. */
export interface Long {
  left: boolean
  right: boolean
  /** The names of a very long floor repeat, so that no reader looks far. Each one stands in some houses. */
  middle: number
  room: number
  /** True in the house that draws the name: the last one of them, above the other walls. */
  last: boolean
}

/** What is on the floors of one house, from the ground up. */
export interface Rooms {
  full: Window[]
  /** The thin floors, for tenants without room for their names. */
  thin: Window[]
  /** The system that the reader chose does not live here. */
  quiet: boolean
  /** The long floors, by their number from the ground. */
  long: Map<number, Long>
}

/** The windows of a house. The system that the reader chose always has a name. */
function roomsOf({ house, named }: Plot, chosen: Tenant | undefined): Rooms {
  const all = house.flats.flatMap((f) => f.tenants)
  const here = !!chosen && all.includes(chosen)
  const kept = new Set(all.slice(0, named))
  if (here && !kept.has(chosen)) {
    kept.delete(all[named - 1])
    kept.add(chosen)
  }
  const mates = here ? matesOf(house, chosen) : undefined
  const lit = (f: Flat, t: Tenant) => (chosen ? !!mates && mates.size > 1 && mates.has(t) : f.same > 1)
  const part = (test: (t: Tenant) => boolean) =>
    house.flats.flatMap((f) => {
      const out: Window[] = []
      for (const t of f.tenants.filter(test)) {
        const last = out[out.length - 1]
        if (last && last.lit === lit(f, t)) last.tenants.push(t)
        else out.push({ ...f, tenants: [t], lit: lit(f, t) })
      }
      return out
    })
  return {
    full: part((t) => kept.has(t)),
    thin: part((t) => !kept.has(t)),
    quiet: !!chosen && !here,
    long: new Map(),
  }
}

/** The room that a name of a long floor needs, so that all long floors of a street have them in one line. */
const ideal = 132

/** The rooms of each house of one block, with the floors that go through two or more houses. */
export function blockOf(
  c: Context,
  plan: Plan,
  plots: readonly Plot[],
  chosen: Tenant | undefined,
): Rooms[] {
  const rooms = plots.map((q) => roomsOf(q, chosen))
  const alone = rooms.map((q) =>
    q.full.flatMap((f) =>
      f.tenants.map((t) =>
        f.tenants.length > 1 ? undefined : { t, key: [t.item.id, f.same, f.lit, q.quiet].join('|') },
      ),
    ),
  )
  for (const k of range(Math.max(0, ...alone.map((a) => a.length)))) {
    for (let from = 0; from < plots.length; ) {
      const own = alone[from][k]
      let to = from + 1
      while (own && to < plots.length && alone[to][k]?.key === own.key) to++
      if (own && to - from > 1) name(own.t, k, from, to)
      from = to
    }
  }
  return rooms

  function name(t: Tenant, k: number, from: number, to: number) {
    const count = to - from
    const { width } = plots[from]
    const need = c.text.width(t.name, plan.text, weightOf(t)) + width - roomOf(width) + 4
    let names = Math.max(1, Math.min(count, Math.floor((count * width) / Math.max(need, ideal))))
    while (names > 1 && Math.floor(count / names) * width < need) names--
    for (const i of range(names)) {
      const a = from + Math.round((i * count) / names)
      const b = from + Math.round(((i + 1) * count) / names)
      const x = plots[a].x
      const end = plots[b - 1].x + width - 1
      for (let j = a; j < b; j++)
        rooms[j].long.set(k, {
          left: j > from,
          right: j < to - 1,
          middle: (x + end) / 2,
          room: roomOf(end - x + 1),
          last: j === b - 1,
        })
    }
  }
}
