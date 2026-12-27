import type { Atlas } from '../model/atlas.js'
import type { Item, ItemSet, Node } from '../model/types.js'
import { clamp, mean, range, sum } from '../scene/geometry.js'
import { month } from './parts.js'
import { decimal } from './view.js'
import type { Data } from './view.js'
import { idleText, lift, piecesOf, splitOf } from './work.js'
import type { Piece } from './work.js'

/*
 * What the picture says, without the picture: where each capability is, where it was, and where the projects
 * bring it. All of it comes from the lowest level of the full model, because a project that changes two of
 * 25 parts of a capability closes only the gap of these two.
 */

const short = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const eps = 1e-9

/** One project on the way of one part. It sails the part evenly from one time to the other. */
export interface Leg {
  item: Item
  from: number
  to: number
}
/** A capability at the lowest level of the full model, with its projects that are not over in the order of their ends. */
export interface Part extends Piece {
  before?: number
  legs: Leg[]
}
/** A project on the course of a boat: when it ends, and what the boat reaches then. */
export interface Stop {
  item: Item
  time: number
  place: number
}
/** Some parts that sail together, with their mean values. */
export interface Crew {
  parts: Part[]
  /** The parts that a project moves, and the number of parts with a maturity. */
  moved: Part[]
  known: number
  now?: number
  goal?: number
  /** The value in the earlier version. */
  before?: number
}
/** A visible capability with all parts below it. */
export interface Boat extends Crew {
  node: Node
  importance?: number
  stops: Stop[]
}
/** A position of the parameter for the time. */
export interface Moment {
  label: string
  time: number
}
export interface Season {
  /** All parts together. */
  fleet: Crew
  /** The digits that the mean needs, so that its way looks as long as it is. */
  digits: 1 | 2
  boats: Boat[]
  parts: Part[]
  /** True when the model has projects, also when all of them are over. */
  planned: boolean
  /** The projects that are not over and change something here, in the order in which they end. */
  items: Item[]
  /** All projects of the picture that are not over, also those that close no gap. */
  live: Item[]
  /** The number of projects that are over. */
  over: number
  /** Why no project works in the picture, or an empty text. */
  idle: string
  moments: Moment[]
  /** The end of the last project, or undefined when no project is known. */
  last?: number
  /** True when some values of the earlier version are known. */
  history: boolean
  /** The name of a time: short on a buoy, long in a sentence. */
  name: (time: number, long?: boolean) => string
  /** The date of the model, or the start of the first project. */
  today: number
}

/** When a project ends. One without an end comes after all others. */
export const never = 1e9
export const endOf = (item: Item) => item.end ?? never

/** The part of a leg that is done at a time, from 0 to 1. */
const done = ({ from, to }: Leg, time: number) =>
  time >= to ? 1 : time <= from ? 0 : clamp((time - from) / (to - from), 0, 1)

/** How far the projects brought a part at a time. They share its gap equally. */
export const gained = (p: Part, time: number) =>
  p.legs.length ? (p.gap * sum(p.legs.map((l) => done(l, time)))) / p.legs.length : 0

/** The same without the work of projects that are still not ready: only a project that has ended brings a part on. */
const finished = (p: Part, time: number) =>
  p.legs.length ? (p.gap * p.legs.filter((l) => l.to <= time).length) / p.legs.length : 0

/** Parts that sail together, with their mean values. */
const crewOf = (parts: Part[], now: number | undefined, goal: number | undefined): Crew => ({
  parts,
  moved: parts.filter((p) => p.legs.length),
  known: parts.filter((p) => p.now !== undefined).length,
  now,
  goal,
  before: beforeOf(now, parts),
})

/**
 * The maturity of a boat at a time. It is a mean over its parts, as the model combines maturity. No project
 * brings a part past its own target. But the mean can pass the mean target, when other parts are above theirs.
 */
export function placeAt(boat: Crew, time: number, way = gained): number | undefined {
  const { now, moved, known } = boat
  if (now === undefined) return undefined
  return (
    now +
    lift(
      moved.map((p) => way(p, time)),
      known,
    )
  )
}
/** The same when only the projects that have ended count. */
export const readyAt = (boat: Crew, time: number) => placeAt(boat, time, finished)

/** `idle` is a boat of a model without projects: nobody knows if it has wind. */
export type State = 'wind' | 'calm' | 'idle' | 'arrived' | 'unknown'
/** The wind of a boat at a time: the part of the gap that is left and has a project, from 0 to 1. */
export function windAt(
  { planned: known }: Pick<Season, 'planned'>,
  boat: Crew,
  time: number,
): { state: State; wind: number } {
  const place = placeAt(boat, time)
  if (place === undefined || boat.goal === undefined) return { state: 'unknown', wind: 0 }
  const work = sum(boat.moved.map((p) => p.gap - gained(p, time)))
  if (boat.goal - place <= eps && work <= eps) return { state: 'arrived', wind: 0 }
  if (!known) return { state: 'idle', wind: 0 }
  if (work <= eps) return { state: 'calm', wind: 0 }
  const rest = sum(boat.parts.map((p) => (p.legs.length ? 0 : p.gap)))
  return { state: 'wind', wind: work / (work + rest) }
}

/** How much of the gap has a project, from 0 to 1. */
export function covered(parts: readonly Part[]) {
  const gap = sum(parts.map((p) => p.gap))
  return gap > eps ? sum(parts.map((p) => (p.legs.length ? p.gap : 0))) / gap : 1
}

/** The part of the gap without a project, in percent. It is 0 or 100 only when that is exactly true. */
export function openPart(parts: readonly Part[]) {
  const open = 1 - covered(parts)
  return open <= eps ? 0 : open >= 1 - eps ? 100 : clamp(Math.round(open * 100), 1, 99)
}

/** The value in the earlier version. Only the parts that both versions have say something about progress. */
function beforeOf(now: number | undefined, parts: readonly Part[]) {
  const both = parts.filter((p) => p.now !== undefined && p.before !== undefined)
  return now === undefined || !both.length ? undefined : now - mean(both.map((p) => p.now! - p.before!))
}

/** All parts with a maturity and a target. */
function fleetOf(parts: readonly Part[]): Crew {
  const both = parts.filter((p) => p.now !== undefined && p.goal !== undefined)
  if (!both.length) return crewOf([], undefined, undefined)
  return crewOf(both, mean(both.map((p) => p.now!)), mean(both.map((p) => p.goal!)))
}

/**
 * The number of digits for some values that a reader compares. A step from 2.95 to 3.06 looks two times as
 * large with one digit.
 */
export function digitsFor(a: number, b: number): 1 | 2 {
  const off = Math.abs(Math.round(b * 10) / 10 - Math.round(a * 10) / 10) - Math.abs(b - a)
  return Math.abs(b - a) > 0.005 && Math.abs(off) > Math.abs(b - a) * 0.25 ? 2 : 1
}
export const write = (v: number, digits: number) =>
  digits === 1
    ? decimal(v)
    : v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** The values of the earlier version. Many models have only its tree, and then there is no history. */
function memory(atlas: Atlas, id: string): (part: Node) => number | undefined {
  const old = atlas.baseline
  const measure =
    old && (old.measures.get(id) ?? [...old.measures.values()].find((m) => m.role === 'maturity'))
  return (part) => {
    const node = measure && old.find(part.id)
    return node && old.number(measure, node)
  }
}

/** The names of the times: months, periods of the set, or numbers. */
function calendar(set: ItemSet | undefined): Season['name'] {
  return (time, long) => {
    if (time === never) return 'no date'
    if (set?.dated) {
      const at = Math.floor(time)
      return long ? month(at) : short[((at % 12) + 12) % 12] + ' ' + Math.floor(at / 12)
    }
    return set?.periods[Math.min(set.periods.length, Math.ceil(time)) - 1] ?? decimal(time)
  }
}

/** The positions of the time: today, and then each month to the end of the last project. */
function momentsOf(
  set: ItemSet | undefined,
  items: readonly Item[],
  today: number,
  known: boolean,
): Moment[] {
  const ends = items.map(endOf)
  const dated = ends.filter((e) => e < never)
  const first = Math.floor(today),
    last = Math.floor(Math.max(today, ...dated))
  const name = calendar(set)
  const start = known ? 'Today' : 'Start'
  const out: Moment[] = [{ label: set?.dated ? start + ', ' + name(today, true) : start, time: today }]
  if (dated.length && first > -Infinity)
    for (const i of range(Math.min(600, Math.max(1, last - first)))) {
      const at = first + i + 1
      // A month in the parameter is the end of that month. A period with the number 1 ends at 1.
      out.push({ label: name(at, true), time: set?.dated ? at + 1 - 1e-6 : at })
    }
  if (dated.length < ends.length) out.push({ label: 'After all projects', time: never })
  return out
}

/** Everything that the drawing needs, for one model, one level and one choice of data. */
export const readSeason = (data: Data): Season =>
  data.atlas.memo('regatta ' + JSON.stringify(data.encoding), () => {
    const { atlas } = data
    const { full } = atlas
    const maturity = data.measure('maturity'),
      target = data.measure('target'),
      importance = data.maybe('importance')
    const id = data.encoding.programmes
    const set = typeof id === 'string' ? full.sets.get(id) : undefined
    const old = data.has('baseline') ? memory(atlas, maturity.id) : () => undefined
    // A model without a date starts with its first project.
    const starts = (set?.items ?? [])
      .map((i) => (i.end !== undefined && !((i.start ?? i.end) < i.end) ? i.end - 1 : i.start))
      .filter((t) => t !== undefined)
    const today = (set?.dated && atlas.today()) || Math.min(...(starts.length ? starts : [0]))
    // A project with only a month as its end works until the last day of it. Its buoy is at the end of that month.
    const near = new Map(
      (set?.items ?? [])
        .filter((i) => endOf(i) <= today)
        .map((i): [Item, Item] => [i, { ...i, end: Math.floor(today) + 1 - 1e-6 }]),
    )

    const whole = new Map((set?.items ?? []).map((i) => [i.id, i]))
    const pieces = piecesOf(atlas, maturity.measure, target.measure, set)
    const partOf = (piece: Piece): Part => {
      const live = piece.gap > eps ? piece.live.map((i) => near.get(i) ?? i) : []
      live.sort((a, b) => endOf(a) - endOf(b) || a.index - b.index)
      let from = today
      const legs = live.map((item): Leg => {
        const to = endOf(item)
        const leg = { item, from: Math.min(to, Math.max(from, item.start ?? from)), to }
        from = to
        return leg
      })
      return { ...piece, legs, before: old(piece.node) }
    }

    const boats = atlas.leaves.map((node): Boat => {
      const parts = pieces(node).map(partOf)
      const boat: Boat = {
        ...crewOf(parts, maturity.of(node), target.of(node)),
        node,
        importance: importance?.part(node),
        stops: [],
      }
      const items = new Set(parts.flatMap((p) => p.legs.map((l) => l.item)))
      boat.stops = [...items]
        .sort((a, b) => endOf(a) - endOf(b) || a.index - b.index)
        .map((item) => ({ item, time: endOf(item), place: placeAt(boat, endOf(item)) ?? 0 }))
      return boat
    })
    const parts = boats.flatMap((b) => b.parts)
    const { live, over } = splitOf(atlas, data.set('programmes'))
    const items = [...new Set(parts.flatMap((p) => p.legs.map((l) => l.item)))]
    items.sort((a, b) => endOf(a) - endOf(b) || a.index - b.index)
    const fleet = fleetOf(parts)
    return {
      boats,
      parts,
      fleet,
      digits: digitsFor(fleet.now ?? 0, placeAt(fleet, never) ?? 0),
      planned: set !== undefined,
      items,
      live: live.map((i) => near.get(whole.get(i.id) ?? i) ?? i),
      over: over.length,
      idle: idleText(atlas, data.set('programmes'), 'project'),
      moments: items.length ? momentsOf(set, items, today, !!set?.dated && atlas.today() > 0) : [],
      last: items.length ? Math.max(...items.map(endOf)) : undefined,
      history: parts.some((p) => p.before !== undefined && p.now !== undefined),
      name: calendar(set),
      today,
    }
  })
