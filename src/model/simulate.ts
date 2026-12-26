import { Atlas, createAtlas } from './atlas.js'
import { allLevels, levelName } from './count.js'
import { compile, fold, knots, run, toHours, toMinutes } from './outage.js'
import type { Edge, Net, Run, Span, Stopped } from './outage.js'
import { ModelError } from './types.js'
import type { AtlasInput, Item, ItemSet, Measure, Node } from './types.js'

/** One fault: what stops, when, and for how long. */
export interface Failure {
  /**
   * A capability, or an item of a set, such as a system or a supplier. All that stands on it then stops.
   * A capability wins when both have the same id. Write `systems/crm` to name the item.
   */
  id: string
  /** The hour at which the fault begins. The default is 0. */
  at?: number
  /** How long the fault lasts. Without it, the fault lasts until the end of the simulation. */
  hours?: number
}

export interface SimulateOptions {
  /** What stops. An id alone is a fault from hour 0 to the end. */
  fail: string | Failure | readonly (string | Failure)[]
  /** The last hour of the simulation. The default is 168, one week. */
  until?: number
  /**
   * The hours that a capability needs to start again: an attribute, or one number for all.
   * The default is the attribute with the role `restart`. Without a value, the time is 0.
   */
  restart?: string | number
  /**
   * The hours that a capability can be down: an attribute, or one number for all.
   * The default is the attribute with the role `tolerance`. Without a value, there is no limit.
   */
  tolerance?: string | number
  /**
   * The attribute that gives the loss of one hour. The default is the importance. Without it, or with
   * `false`, each capability counts the same. A capability without a value counts as the mean of the others.
   */
  measure?: string | false
  /**
   * The delay in hours of a link that has none. The default is 24 when other links have a delay, as in
   * the shock wave, and 1 when no link has one.
   */
  delay?: number
  /**
   * The hours of a cold start. Capabilities that wait for each other in a loop cannot start again. With
   * this option, somebody starts the full loop by hand, this many hours after only the loop holds it down.
   */
  coldStart?: number
  /** Capabilities that work without their suppliers from an hour on, for example with a manual procedure. */
  manual?: readonly (string | { id: string; at?: number })[]
}

/** Why something occurs: a fault, a supplier, or help from a person. */
export interface Cause {
  kind: 'fault' | 'supplier' | 'cold start' | 'manual'
  /** The id of the fault or of the supplier. A supplier can be a group, when the link stands at the group. */
  id: string
  name: string
}

/** One time that a capability is down. */
export interface Stop {
  /** The hour at which it stops. */
  from: number
  /** The hour at which nothing holds it down any more and its restart begins. Absent if that does not occur. */
  ready?: number
  /** The hour at which it works again. Absent when it is still down at the end. */
  to?: number
  /** How long it is down, in hours, until the end of the simulation at most. */
  hours: number
  /** What stopped it first. */
  cause: Cause
  /** The hours from the stop of that supplier to this one. Absent when a fault is the cause. */
  buffer?: number
  /** The last thing that held it down. */
  release?: Cause
  /** Restarts that broke off, because something stopped it again before it worked. */
  tries?: { from: number; to: number }[]
}

/** What happens to one capability. */
export interface Outage {
  id: string
  name: string
  /** Each time that it is down, in order. */
  stops: Stop[]
  /** All hours down together. */
  hours: number
  /** The hours that it needs to start again. */
  restart: number
  /** The hours that it can be down. Absent when the model does not say it. */
  tolerance?: number
  /** Its part of the loss. */
  loss: number
}

export type OutageEventKind = 'stop' | 'restart' | 'work' | 'breach' | 'deadlock' | 'cold start'
/** One thing that happens in the simulation. */
export interface OutageEvent {
  hour: number
  /**
   * `stop`: it stops. `restart`: nothing holds it down and its restart begins. `work`: it works again.
   * `breach`: it is down longer than its tolerance. `deadlock`: from now on, only a loop holds it down.
   * `cold start`: somebody starts the loop by hand.
   */
  kind: OutageEventKind
  id: string
  name: string
  /** What causes it. For a loop, the supplier inside the loop. */
  cause?: Cause
}

/** A capability that is down longer than its tolerance. */
export interface Breach {
  id: string
  name: string
  /** The hour at which the tolerance ends. */
  hour: number
  tolerance: number
  /** How long this stop lasts, until the end of the simulation at most. */
  hours: number
}

/** Capabilities that wait for each other. None of them can start first. */
export interface Deadlock {
  /** The loop. Each capability needs one or more of the others. They are in the order in which they stopped. */
  ids: string[]
  /**
   * One closed way through the loop. Each one holds down the next one, and the last holds down the first.
   * A group with a link of its own can be in it.
   */
  ring: string[]
  /** The hour from which only the loop holds them down. */
  from: number
  /** The hour of the cold start. Absent when nobody breaks the loop before the end. */
  broken?: number
  /** Other capabilities that are still down at the end because of the loop. */
  waiting: string[]
}

/** A capability that keeps working, because its supplier is back before the buffer is empty. */
export interface Saved {
  id: string
  name: string
  /** The supplier with the least time left. */
  supplier: Cause
  /** The hour at which that supplier stops. */
  from: number
  /** The hour at which that supplier works again. */
  to: number
  /** The hours that are left in the buffer then. */
  left: number
}

/** The state at one hour. */
export interface Moment {
  hour: number
  /** All capabilities that do not work. */
  down: string[]
  /** Those of them that nothing holds down and that start again. */
  restarting: string[]
  /** Those of them that are down longer than their tolerance. */
  breached: string[]
}

export interface SimulationFinding {
  text: string
  /** The capabilities that the sentence is about. */
  nodes: string[]
}

/** The result of `simulate`. All times are hours after the start. */
export interface Simulation {
  until: number
  /** The faults that the simulation used, with the capabilities that each one stops. */
  faults: { id: string; name: string; at: number; hours: number; capabilities: string[] }[]
  /** All that happens, in the order of time. */
  events: OutageEvent[]
  /** Each capability that stops, in the order in which they stop. */
  outages: Outage[]
  /** The number of capabilities that are down. A new entry begins when the number changes. */
  timeline: { hour: number; down: number }[]
  /** The largest number of capabilities that are down together, and the first hour with that number. */
  peak: { hour: number; down: number }
  /** The sum of the hours down, each multiplied by the value of the measure. */
  loss: { total: number; measure?: string; label: string }
  breaches: Breach[]
  deadlocks: Deadlock[]
  /** Capabilities that keep working because the supplier is back in time, the closest call first. */
  saved: Saved[]
  /** Short sentences about the result, the most important one first. */
  findings: SimulationFinding[]
  /** The state at one hour. */
  at(hour: number): Moment
  /**
   * The way from the fault to a capability: the ids from the first one that stopped to this one. A group
   * with a link of its own can be in it.
   */
  path(id: string): string[]
}

export interface RankOptions extends Omit<SimulateOptions, 'fail'> {
  /** What fails: `capabilities`, or the id or the role of a set, such as `systems`. */
  of?: string
  /** How long each fault lasts. The default is 24. */
  hours?: number
  /** What makes one failure worse than another one. The default is the loss. */
  by?: 'loss' | 'hours' | 'others' | 'breaches'
}

/** What happens when one capability or one system stops. */
export interface Ranked {
  id: string
  name: string
  /** The sum of the hours down, each multiplied by the value of the measure. */
  loss: number
  /** The hours down of all capabilities together. */
  hours: number
  /** The other capabilities that stop. For a system, those that do not stand on it. */
  others: number
  /** The number of capabilities that are down longer than their tolerance. */
  breaches: number
  /** The largest number of capabilities that are down together. */
  peak: number
  /** True when a loop cannot start again without help. */
  deadlock: boolean
}

const week = 168

const atlasOf = (model: Atlas | AtlasInput) => (model instanceof Atlas ? model : createAtlas(model))

/** A number of hours from the host. A wrong number is an error, because the result would be wrong too. */
function hoursOf(value: unknown, what: string, spare: number): number {
  if (value === undefined) return spare
  if (typeof value !== 'number' || Number.isNaN(value) || value < 0)
    throw new ModelError('invalid-time', what + ' must be a number of hours, 0 or more')
  return value
}

/** Hours in one unit of a measure. An attribute without a unit is in hours. */
function scaleOf(m: Measure) {
  const unit = m.unit.trim().toLowerCase()
  return /^(m|min|mins|minutes?)$/.test(unit)
    ? 1 / 60
    : /^(d|days?)$/.test(unit)
      ? 24
      : /^(w|weeks?)$/.test(unit)
        ? week
        : 1
}

interface Weight {
  measure?: Measure
  of: number[]
}

/** The attribute that the host names, or the one with the role. */
function attribute(atlas: Atlas, wish: string | undefined, role: string): Measure | undefined {
  if (wish !== undefined) {
    const m = atlas.measures.get(wish)
    if (!m)
      throw new ModelError('unknown-measure', 'The model has no attribute with the name ' + wish, wish)
    if (m.type !== 'number')
      throw new ModelError('wrong-type', wish + ' must be a number. It is a ' + m.type, wish)
    return m
  }
  return [...atlas.measures.values()].find((m) => m.role === role && m.type === 'number' && m.coverage > 0)
}

/** Hours for each capability, from one number or from an attribute. */
function times(atlas: Atlas, wish: string | number | undefined, role: string, spare: number): number[] {
  if (typeof wish === 'number') {
    const all = hoursOf(wish, 'The ' + role, 0)
    return atlas.leaves.map(() => all)
  }
  const m = attribute(atlas, wish, role)
  if (!m) return atlas.leaves.map(() => spare)
  return atlas.memo(['hours', role, m.id].join('\n'), () =>
    atlas.leaves.map((l) => {
      const v = atlas.number(m, l)
      return v === undefined ? spare : Math.max(0, v * scaleOf(m))
    }),
  )
}

function weights(atlas: Atlas, wish: string | false | undefined): Weight {
  const measure = wish === false ? undefined : attribute(atlas, wish, 'importance')
  if (!measure) return { of: atlas.leaves.map(() => 1) }
  return atlas.memo('weights\n' + measure.id, () => {
    const values = atlas.leaves.map((l) => atlas.number(measure, l))
    const known = values.filter((v) => v !== undefined)
    const mean = known.reduce((a, b) => a + b, 0) / (known.length || 1)
    return { measure, of: values.map((v) => v ?? mean) }
  })
}

/**
 * All that can hold others down: the capabilities, and then each group with a link of its own. A link at a
 * group stays one link. The parts of a group supply its customers together, not each part on its own.
 */
interface Places {
  nodes: Node[]
  groups: Node[]
  links: { from: number; to: number[]; delay?: number }[]
}
const placed = new WeakMap<Atlas, Places>()
function placesOf(atlas: Atlas): Places {
  const known = placed.get(atlas)
  if (known) return known
  const at = new Map<Node, number>()
  const nodes = [...atlas.leaves]
  const place = (n: Node) => {
    if (!n.children.length) return n.index
    let i = at.get(n)
    if (i === undefined) at.set(n, (i = nodes.push(n) - 1))
    return i
  }
  const links = new Map<string, Places['links'][number]>()
  for (const l of atlas.input.links ?? []) {
    const from = atlas.find(l?.from),
      to = atlas.find(l?.to)
    if (!from || !to || from === to) continue
    const delay = typeof l.delay === 'number' ? Math.max(0, l.delay) : undefined
    const key = from.id + '\n' + to.id
    const old = links.get(key)
    if (old) {
      if (delay !== undefined) old.delay = Math.min(old.delay ?? Infinity, delay)
      continue
    }
    // A capability does not wait for itself, also not when it is a part of both ends.
    const own = new Set(from.leaves)
    const customers = to.leaves.filter((n) => !own.has(n)).map((n) => n.index)
    if (customers.length) links.set(key, { from: place(from), to: customers, delay })
  }
  const places = { nodes, groups: nodes.slice(atlas.leaves.length), links: [...links.values()] }
  placed.set(atlas, places)
  return places
}

/** True when some capabilities depend on each other, so that a failure can lock them. */
export const hasLoop = (atlas: Atlas): boolean =>
  atlas.memo('has a loop', () => {
    const { nodes, links } = placesOf(atlas.full)
    const next = nodes.map((): number[] => [])
    for (const l of links) next[l.from].push(...l.to)
    // The parts of a group hold the group.
    nodes.forEach((g, i) => {
      if (g.children.length) for (const part of g.leaves) next[part.index].push(i)
    })
    return knots(next).length > 0
  })

interface Setup {
  places: Places
  net: Net
  weight: Weight
  tolerance: number[]
  until: number
  coldStart?: number
}

/** All that does not change from one fault to the next. */
function prepare(atlas: Atlas, o: Omit<SimulateOptions, 'fail'>): Setup {
  const until = hoursOf(o.until, 'The end of the simulation', week)
  // Ten years. A longer time has no meaning here, and it would cost much work.
  if (until > 87600) throw new ModelError('invalid-time', 'The end of the simulation is too late')
  const restart = times(atlas, o.restart, 'restart', 0)
  const places = placesOf(atlas)
  const spare = places.links.some((l) => l.delay !== undefined) ? 24 : 1
  const delay = hoursOf(o.delay, 'The delay', spare)
  const manual = (o.manual ?? []).flatMap((m) => {
    const { id, at } = typeof m === 'string' ? { id: m, at: undefined } : m
    const from = toMinutes(hoursOf(at, 'The hour of a manual procedure', 0))
    return capabilitiesOf(atlas, id).map((node) => ({ node: node.index, from }))
  })
  const links = places.links.map((l): Edge => ({ ...l, wait: toMinutes(l.delay ?? delay) }))
  const groups = places.groups.map((g) => g.leaves.map((n) => n.index))
  return {
    places,
    net: compile(groups, links, restart.map(toMinutes), manual),
    weight: weights(atlas, o.measure),
    tolerance: times(atlas, o.tolerance, 'tolerance', Infinity),
    until,
    coldStart: o.coldStart === undefined ? undefined : hoursOf(o.coldStart, 'The cold start', 0),
  }
}

function unknown(id: unknown): never {
  throw new ModelError(
    'unknown-capability',
    'The model has no capability and no item of a set with the id ' + String(id),
    String(id),
  )
}

const capabilitiesOf = (atlas: Atlas, id: string) => atlas.find(id)?.leaves ?? unknown(id)

interface Source {
  id: string
  name: string
  nodes: readonly Node[]
}

/** A capability, or an item of a set. */
function sourceOf(atlas: Atlas, id: string): Source {
  const node = typeof id === 'string' ? atlas.find(id) : undefined
  if (node) return { id, name: node.name, nodes: node.leaves }
  for (const s of atlas.sets.values())
    for (const i of s.items) if (i.id === id || s.id + '/' + i.id === id) return itemOf(s, i)
  return unknown(id)
}
const itemOf = (s: ItemSet, i: Item): Source => ({ id: s.id + '/' + i.id, name: i.name, nodes: i.nodes })

const spans = (source: Source, fault: number, from: number, to: number): Span[] =>
  source.nodes.map((n) => ({ node: n.index, from, to, fault }))

/**
 * Let one or more things stop, and follow the failure from hour to hour until it ends.
 *
 * - A capability stops when one of its suppliers is down for the full delay of the link. The delay is a
 *   buffer. When the supplier is back in time, nothing occurs, and the buffer is full again at once.
 * - A capability starts again when no fault and no supplier holds it down. It then needs its own restart
 *   time. Its customers wait until it works.
 * - When capabilities wait for each other in a loop, none of them can start first. The result reports such
 *   a deadlock. Use `coldStart` to break it.
 * - A link can stand at a group. Then the group stops its customers when all in it is down, and holds them
 *   until all in it works again. A supplier of a group stops each capability in the group.
 *
 * The simulation uses all levels of the model, also when the atlas shows only some of them.
 * The time has steps of one minute. The same input always gives the same result.
 */
export function simulate(model: Atlas | AtlasInput, options: SimulateOptions): Simulation {
  // A failure does not stop at the edge of what a reader sees.
  const atlas = atlasOf(model).full
  const given = options?.fail
  if (given === undefined || given === null)
    throw new ModelError('missing-failure', 'Tell `simulate` what stops, for example { fail: "payments" }')
  const list = (Array.isArray(given) ? given : [given]) as readonly (string | Failure)[]
  const setup = prepare(atlas, options)
  const sources: Source[] = []
  const faults = list.map((f, i) => {
    const { id, at, hours } = typeof f === 'string' ? ({ id: f } as Failure) : (f ?? {})
    const source = sourceOf(atlas, id)
    const from = hoursOf(at, 'The start of a fault', 0)
    const time = hoursOf(hours, 'The time of a fault', Infinity)
    sources.push(source)
    return {
      spans: spans(source, i, toMinutes(from), toMinutes(from + time)),
      id: source.id,
      name: source.name,
      at: from,
      hours: Math.min(time, Math.max(0, setup.until - from)),
      capabilities: source.nodes.map((n) => n.id),
    }
  })
  const result = run(
    setup.net,
    faults.flatMap((f) => f.spans),
    toMinutes(setup.until),
    setup.coldStart === undefined ? undefined : toMinutes(setup.coldStart),
  )
  return report(
    atlas,
    setup,
    result,
    faults.map(({ spans: _, ...f }) => f),
  )
}

/** Tell the result of a run in hours, ids and names. */
function report(atlas: Atlas, setup: Setup, result: Run, faults: Simulation['faults']): Simulation {
  const { until, weight } = setup
  const { nodes } = setup.places
  const causeOf = (c: Stopped['cause']): Cause =>
    c.kind === 'fault'
      ? { kind: 'fault', id: faults[c.by].id, name: faults[c.by].name }
      : { kind: c.kind, id: nodes[c.by].id, name: nodes[c.by].name }

  const outages: Outage[] = result.order.map((i) => {
    const stops = result.stops[i]!.map((s): Stop => {
      const to = s.to === undefined ? undefined : toHours(s.to)
      return {
        from: toHours(s.from),
        ...(s.ready === undefined ? {} : { ready: toHours(s.ready) }),
        ...(to === undefined ? {} : { to }),
        hours: (to ?? until) - toHours(s.from),
        cause: causeOf(s.cause),
        ...(s.cause.since === undefined ? {} : { buffer: toHours(s.from - s.cause.since) }),
        ...(s.release ? { release: causeOf(s.release) } : {}),
        ...(s.tries ? { tries: s.tries.map(([a, b]) => ({ from: toHours(a), to: toHours(b) })) } : {}),
      }
    })
    const hours = stops.reduce((a, s) => a + s.hours, 0)
    const tolerance = setup.tolerance[i]
    return {
      id: nodes[i].id,
      name: nodes[i].name,
      stops,
      hours,
      restart: toHours(setup.net.restart[i]),
      ...(Number.isFinite(tolerance) ? { tolerance } : {}),
      loss: hours * weight.of[i],
    }
  })
  /** The first cause of each place, for the way back to the fault. */
  const causes = new Map<string, { from: number; cause: Cause }[]>(outages.map((o) => [o.id, o.stops]))
  result.stops.forEach((stops, i) => {
    if (i >= atlas.leaves.length)
      causes.set(
        nodes[i].id,
        stops!.map((s) => ({ from: toHours(s.from), cause: causeOf(s.cause) })),
      )
  })

  const breaches = outages
    .flatMap(({ id, name, tolerance = Infinity, stops }) =>
      stops
        .filter((s) => s.hours > tolerance + 1e-9)
        .map((s): Breach => ({ id, name, hour: s.from + tolerance, tolerance, hours: s.hours })),
    )
    .sort((a, b) => a.hour - b.hour)

  const deadlocks = result.locks.map(
    (l): Deadlock => ({
      ids: l.nodes.map((i) => nodes[i].id),
      ring: l.ring.map((i) => nodes[i].id),
      from: toHours(l.from),
      ...(l.broken === undefined ? {} : { broken: toHours(l.broken) }),
      waiting: l.waiting.map((i) => nodes[i].id),
    }),
  )

  const timeline = timelineOf(outages)
  const peak = timeline.reduce((a, b) => (b.down > a.down ? b : a))
  const total = outages.reduce((a, o) => a + o.loss, 0)
  const loss = {
    total,
    ...(weight.measure ? { measure: weight.measure.id } : {}),
    label: weight.measure ? 'Hours down x ' + weight.measure.label.toLowerCase() : 'Hours down',
  }
  const simulation: Simulation = {
    until,
    faults,
    events: eventsOf(outages, breaches, deadlocks, atlas),
    outages,
    timeline,
    peak: { hour: peak.hour, down: peak.down },
    loss,
    breaches,
    deadlocks,
    saved: result.saved.map(
      (s): Saved => ({
        id: nodes[s.node].id,
        name: nodes[s.node].name,
        supplier: causeOf({ kind: 'supplier', by: s.by }),
        from: toHours(s.since),
        to: toHours(s.until),
        left: toHours(s.left),
      }),
    ),
    findings: [],
    at(hour) {
      const h = Math.max(0, Math.min(until, Number(hour) || 0))
      const out: Moment = { hour: h, down: [], restarting: [], breached: [] }
      for (const { id, stops, tolerance = Infinity } of outages) {
        const s = stops.find((s) => s.from <= h && h < (s.to ?? Infinity))
        if (!s) continue
        out.down.push(id)
        const tries = s.tries?.some((x) => x.from <= h && h < x.to)
        if (tries || (s.ready !== undefined && s.ready <= h)) out.restarting.push(id)
        if (h - s.from > tolerance + 1e-9) out.breached.push(id)
      }
      return out
    },
    path(id) {
      const way: string[] = []
      let stop = causes.get(id)?.[0]
      for (let now = id; stop && !way.includes(now); ) {
        way.unshift(now)
        const { cause, from } = stop
        if (cause.kind !== 'supplier') break
        // The stop of the supplier that was already there. It began at the same time or before.
        stop = causes
          .get(cause.id)
          ?.filter((s) => s.from <= from)
          .at(-1)
        // A fault that takes a full group begins at the group, not at its last capability.
        if (stop?.cause.kind === 'fault' && stop.cause.id === now) break
        now = cause.id
      }
      return way
    },
  }
  simulation.findings = findingsOf(simulation, atlas)
  return simulation
}

function timelineOf(outages: readonly Outage[]) {
  const change = new Map<number, number>([[0, 0]])
  const add = (hour: number, by: number) => change.set(hour, (change.get(hour) ?? 0) + by)
  for (const o of outages)
    for (const s of o.stops) {
      add(s.from, 1)
      if (s.to !== undefined) add(s.to, -1)
    }
  let down = 0
  const out: { hour: number; down: number }[] = []
  for (const [hour, by] of [...change].sort((a, b) => a[0] - b[0])) {
    if (!by && out.length) continue
    down += by
    out.push({ hour, down })
  }
  return out
}

/** At the same hour, a capability first works again, and then others stop. */
const turn: Record<OutageEventKind, number> = {
  'cold start': 0,
  restart: 1,
  work: 2,
  stop: 3,
  deadlock: 4,
  breach: 5,
}

function eventsOf(
  outages: readonly Outage[],
  breaches: readonly Breach[],
  deadlocks: readonly Deadlock[],
  atlas: Atlas,
): OutageEvent[] {
  const events: OutageEvent[] = []
  for (const { id, name, stops, restart } of outages)
    for (const s of stops) {
      events.push({ hour: s.from, kind: 'stop', id, name, cause: s.cause })
      for (const { from } of s.tries ?? []) events.push({ hour: from, kind: 'restart', id, name })
      if (s.ready !== undefined && restart > 0)
        events.push({ hour: s.ready, kind: 'restart', id, name, cause: s.release })
      if (s.to !== undefined) events.push({ hour: s.to, kind: 'work', id, name, cause: s.release })
    }
  for (const { id, name, hour } of breaches) events.push({ hour, kind: 'breach', id, name })
  for (const { ring, from, broken } of deadlocks)
    ring.forEach((id, i) => {
      const name = atlas.find(id)!.name
      const by = atlas.find(ring[(i + ring.length - 1) % ring.length])!
      const cause: Cause = { kind: 'supplier', id: by.id, name: by.name }
      events.push({ hour: from, kind: 'deadlock', id, name, cause })
      if (broken !== undefined) events.push({ hour: broken, kind: 'cold start', id, name })
    })
  return events.sort((a, b) => a.hour - b.hour || turn[a.kind] - turn[b.kind])
}

/** A number with a comma between its thousands. This is much faster than `toLocaleString`. */
const written = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const plural = (n: number, one: string, many: string) => written(n) + ' ' + (n === 1 ? one : many)
const others = (n: number) => plural(n, 'other capability', 'other capabilities')

/** A length of time in words. */
export function duration(hours: number): string {
  const round = (v: number) => Math.round(v * 10) / 10
  if (hours < 1) return plural(Math.round(hours * 60), 'minute', 'minutes')
  if (hours < 48) return plural(round(hours), 'hour', 'hours')
  if (hours % week === 0) return plural(hours / week, 'week', 'weeks')
  return plural(round(hours / 24), 'day', 'days')
}

function names(atlas: Atlas, ids: readonly string[], most = 3) {
  const list = ids.map((id) => atlas.find(id)?.short ?? id)
  if (list.length > most)
    return list.slice(0, most).join(', ') + ' and ' + written(list.length - most) + ' more'
  return list.length < 2 ? (list[0] ?? '') : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]
}

/** The names of all that come first together. One of them alone is not "the first one". */
const tied = (atlas: Atlas, ids: readonly string[]) => names(atlas, ids, ids.length > 3 ? 2 : 3)

/**
 * What is down for too long. A capability without a tolerance is not in time: the model does not know it, and the
 * sentence says so.
 */
function late({ outages, breaches }: Simulation, atlas: Atlas): string {
  const unknown = outages.filter((o) => o.tolerance === undefined).length
  const rest = unknown
    ? ` ${written(unknown)} of the ${written(outages.length)} that stop ${unknown === 1 ? 'has' : 'have'} no tolerance.`
    : ''
  const ids = new Set(breaches.map((b) => b.id))
  if (!ids.size)
    return unknown
      ? 'No capability with a tolerance is down longer than it.' + rest
      : 'No capability is down longer than its tolerance.'
  const [{ hour }] = breaches
  const first = [...new Set(breaches.filter((b) => b.hour - hour < 1e-9).map((b) => b.id))]
  const [is, it] =
    ids.size === 1
      ? [' is down longer than its tolerance. ', 'It is ']
      : [
          ' are down longer than their tolerance. ',
          first.length === 1 ? 'The first one is ' : 'The first ones are ',
        ]
  return (
    plural(ids.size, 'capability', 'capabilities') +
    is +
    it +
    `${tied(atlas, first)}, after ${duration(hour)}.` +
    rest
  )
}

/** The capabilities that a buffer saves, with all that had the least time left. */
function savedText({ saved }: Simulation, atlas: Atlas): string {
  const [{ id, left }] = saved
  if (saved.length === 1) return `The buffer saves ${names(atlas, [id])}. Its supplier is back in time.`
  const closest = saved.filter((x) => x.left - left < 1e-9).map((x) => x.id)
  return (
    `Buffers save ${written(saved.length)} capabilities. ` +
    (closest.length === 1 ? 'The closest call is ' : 'The closest calls are ') +
    tied(atlas, closest) +
    (left ? `, with ${duration(left)} left.` : ', with no time left.')
  )
}

function findingsOf(s: Simulation, atlas: Atlas): SimulationFinding[] {
  const out: SimulationFinding[] = []
  const find = (text: string, nodes: string[]) => out.push({ text, nodes })
  const { outages, deadlocks, breaches, saved, peak, until } = s
  if (!outages.length) {
    find('Nothing stops in ' + duration(until) + '.', [])
    return out
  }
  const own = new Set(s.faults.flatMap((f) => f.capabilities))
  const hit = outages.filter((o) => !own.has(o.id))
  // The simulation uses the lowest level. In a deep model, the first sentence says so.
  const level = levelName(allLevels(atlas)).replace(/^(?=.)/, ' ')
  const [first] = s.faults
  const what =
    s.faults.length === 1
      ? 'If ' +
        (atlas.find(first.id)?.short ?? first.name) +
        ' stops' +
        (first.at + first.hours < until ? ' for ' + duration(first.hours) : '')
      : 'If these ' + s.faults.length + ' things stop'
  // The links can stand above the one that stops. Then nobody knows what a part of a supplier does alone.
  const alone = s.faults.length === 1 ? atlas.find(first.id) : undefined
  const above = alone && atlas.supplier(alone)
  find(
    hit.length
      ? what + ', ' + others(hit.length) + level + (hit.length === 1 ? ' stops too.' : ' stop too.')
      : above && above !== alone
        ? what +
          `, the model does not tell what else stops. It has the links of ${above.short}, and not those of each part.`
        : what + ', no other capability stops.',
    outages.map((o) => o.id),
  )
  const open = deadlocks.filter((d) => d.broken === undefined)
  const worst = [...(open.length ? open : deadlocks)].sort((a, b) => b.ids.length - a.ids.length)[0]
  if (worst) {
    // When a group is a part of the loop, its name says more than the names of all in it.
    const groups = worst.ring.some((id) => atlas.find(id)!.children.length)
    const loop = names(atlas, groups ? worst.ring : worst.ids)
    find(
      worst.broken === undefined
        ? loop + ' wait for each other. They cannot start again without help.'
        : loop +
            ' wait for each other. A cold start brings them back after ' +
            duration(worst.broken) +
            '.',
      worst.ids,
    )
  }
  if (breaches.length || outages.some((o) => o.tolerance !== undefined))
    find(late(s, atlas), [...new Set(breaches.map((b) => b.id))])
  // The repair is not the end. How long does the rest need?
  const repaired = Math.max(...s.faults.map((f) => f.at + f.hours))
  const back = outages.map((o) => o.stops.at(-1)!.to ?? Infinity)
  const last = Math.max(...back)
  if (last < Infinity && last - repaired >= 0.1 * repaired)
    find(
      'The repair is ready after ' +
        duration(repaired) +
        '. All capabilities work again after ' +
        duration(last) +
        '.',
      outages.filter((_, i) => back[i] === last).map((o) => o.id),
    )
  if (hit.length)
    find(
      (peak.hour ? 'The worst time begins after ' + duration(peak.hour) : 'The start is the worst time') +
        ': ' +
        plural(peak.down, 'capability is', 'capabilities are') +
        ' down together.',
      s.at(peak.hour).down,
    )
  if (saved.length && out.length < 5)
    find(
      savedText(s, atlas),
      saved.map((x) => x.id),
    )
  if (out.length < 2) {
    const [o] = outages
    find(names(atlas, [o.id]) + ' is down for ' + duration(o.hours) + '.', [o.id])
  }
  return out
}

/** The items of a set, by its id or its role. */
function items(atlas: Atlas, of: string): Source[] {
  const sets = [...atlas.sets.values()]
  const set = atlas.sets.get(of) ?? sets.find((s) => s.role === of)
  if (!set) throw new ModelError('unknown-set', 'The model has no set with the name ' + of, of)
  return set.items.map((i) => itemOf(set, i))
}

/**
 * Let each capability fail in turn, and give the worst failure first. Use it to find the single points of
 * failure. With `of: 'systems'`, each system fails in turn.
 *
 * A group that supplies others with a link of its own also fails as one. When the atlas shows only some
 * levels, each capability that it shows fails in turn, with all that is below it.
 */
export function rank(model: Atlas | AtlasInput, options: RankOptions = {}): Ranked[] {
  const shown = atlasOf(model)
  const atlas = shown.full
  const { of = 'capabilities', by = 'loss' } = options
  const setup = prepare(atlas, options)
  const time = toMinutes(hoursOf(options.hours, 'The time of a fault', 24))
  const cold = setup.coldStart === undefined ? undefined : toMinutes(setup.coldStart)
  const sources: Source[] =
    of === 'capabilities'
      ? (shown.options.level === undefined
          ? setup.places.nodes.filter((n) => shown === atlas || shown.find(n.id))
          : shown.leaves
        ).map((n) => sourceOf(atlas, n.id))
      : items(atlas, of)
  const end = toMinutes(setup.until)
  // A fault of more than one capability can cut a team, so its number is a mark on each of them.
  const marks = atlas.leaves.map((): number[] => [])
  sources.forEach(({ nodes }, k) => {
    if (nodes.length > 1) for (const n of nodes) marks[n.index].push(k)
  })
  const small = fold(
    setup.net,
    marks.map((m) => m.join()),
  )
  const { net, teams } = small
  const rows = sources.map((source): Ranked => {
    const hit = [...new Set(source.nodes.map((n) => small.of[n.index]))]
    // One capability of a larger team stops alone: it has no customers of its own, and the groups above it
    // stop only with the full team.
    const alone = source.nodes.length === 1 && teams[hit[0]].length > 1
    const only = alone && compile([], [], [net.restart[hit[0]]], [{ node: 0, from: net.manual[hit[0]] }])
    const faults = (alone ? [0] : hit).map((node) => ({ node, from: 0, to: time, fault: 0 }))
    const { stops, order, locks, peak } = run(only || net, faults, end, cold, false)
    let count = 0,
      minutes = 0,
      loss = 0,
      breaches = 0
    for (const t of order) {
      const members = alone ? [source.nodes[0].index] : teams[t]
      let sum = 0,
        longest = 0
      for (const { from, to } of stops[t]!) {
        const length = (to ?? end) - from
        sum += length
        longest = Math.max(longest, length)
      }
      count += members.length
      minutes += sum * members.length
      for (const i of members) {
        loss += sum * setup.weight.of[i]
        if (toHours(longest) > setup.tolerance[i] + 1e-9) breaches++
      }
    }
    return {
      id: source.id,
      name: source.name,
      loss: toHours(loss),
      hours: toHours(minutes),
      breaches,
      others: count && count - source.nodes.length,
      peak,
      deadlock: locks.some((l) => l.broken === undefined),
    }
  })
  // The order of the model decides between equal rows, because the sort is stable.
  return rows.sort((a, b) => b[by] - a[by] || b.loss - a.loss || b.others - a.others)
}
