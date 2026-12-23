import { ModelError } from './types.js'
import type { Link } from './types.js'

// The clockwork of `simulate`. It knows numbers only: capabilities are positions in the list of
// leaves, and times are whole minutes. Whole minutes make the order of events exact.

export const toMinutes = (hours: number) => Math.round(hours * 60)
export const toHours = (minutes: number) => minutes / 60

/** One link: `to` stops when `from` is down for `wait` minutes. */
interface Edge {
  from: number
  to: number
  wait: number
}

/** The model as numbers. One net serves many runs. */
export interface Net {
  size: number
  /** The links to the customers of each capability. */
  out: Edge[][]
  /** The links from the suppliers of each capability. */
  in: Edge[][]
  restart: readonly number[]
  /** From this minute, a capability works without its suppliers. */
  manual: number[]
}

export interface Span {
  node: number
  from: number
  to: number
  /** The position of the fault in the list of the host. */
  fault: number
}

export interface Why {
  kind: 'fault' | 'supplier' | 'cold start' | 'manual'
  by: number
}
export interface Stopped {
  from: number
  ready?: number
  to?: number
  cause: Why
  release?: Why
  /** Restarts that broke off, because something else stopped the capability again. */
  tries?: [number, number][]
}

/** Capabilities that hold each other down. */
export interface Lock {
  nodes: number[]
  ring: number[]
  from: number
  broken?: number
  waiting: number[]
}

export interface Run {
  /** The capabilities that stop, in the order in which they stop. */
  order: number[]
  /** For each capability, its times down. */
  stops: Stopped[][]
  locks: Lock[]
  /** Capabilities that had a supplier down and did not stop. */
  saved: number[]
}

export function compile(
  size: number,
  links: readonly Link[],
  delay: number,
  restart: readonly number[],
  manual: readonly { node: number; from: number }[],
): Net {
  const net: Net = {
    size,
    out: Array.from({ length: size }, () => []),
    in: Array.from({ length: size }, () => []),
    restart,
    manual: new Array(size).fill(Infinity),
  }
  for (const l of links) {
    const e = { from: l.from.index, to: l.to.index, wait: toMinutes(l.delay ?? delay) }
    net.out[e.from].push(e)
    net.in[e.to].push(e)
  }
  for (const m of manual) net.manual[m.node] = Math.min(net.manual[m.node], m.from)
  return net
}

/** Times in order. Each time comes out once. */
class Clock {
  private readonly heap: number[] = []
  private readonly known = new Set<number>()

  add(time: number) {
    if (this.known.has(time)) return
    this.known.add(time)
    const { heap } = this
    let i = heap.push(time) - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (heap[up] <= time) break
      heap[i] = heap[up]
      i = up
    }
    heap[i] = time
  }

  next(): number | undefined {
    const { heap } = this
    const first = heap[0]
    const last = heap.pop()
    if (last === undefined || !heap.length) return first
    let i = 0
    for (;;) {
      let down = 2 * i + 1
      if (down >= heap.length) break
      if (down + 1 < heap.length && heap[down + 1] < heap[down]) down++
      if (heap[down] >= last) break
      heap[i] = heap[down]
      i = down
    }
    heap[i] = last
    return first
  }
}

/** More work than any real model needs. A model with this many events goes round a loop all the time. */
const most = 400_000

/**
 * Follow the faults until `end`. In each minute, first all that can start again does so, and then the
 * others stop. So a supplier that is back in the last minute of a buffer is in time.
 */
export function run(
  net: Net,
  faults: readonly Span[],
  end: number,
  coldStart?: number,
  /** `false` finds the loops but not all of their members. That is enough for a ranking. */
  full = true,
): Run {
  const { size } = net
  /** The stop that a capability is in now. */
  const now: (Stopped | undefined)[] = new Array(size)
  const stops: Stopped[][] = Array.from({ length: size }, () => [])
  const order: number[] = []
  /** The number of faults that hold a capability down. */
  const held = new Int32Array(size)
  const met = new Uint8Array(size)
  const locks: Lock[] = []
  const lockOf: (Lock | undefined)[] = new Array(size)
  /** The search for loops marks what waits for a known loop. A new age makes all these marks old. */
  const lost = new Int32Array(size)
  let age = 1
  let time = 0
  /** True when this supplier holds the customer down now. */
  const holds = (e: Edge) => {
    const s = now[e.from]
    return !!s && time - s.from >= e.wait && time < net.manual[e.to] && !mute.has(e)
  }
  const free = (i: number) => !held[i] && !net.in[i].some(holds)
  /** Links that do not count, because of a cold start. */
  const mute = new Set<Edge>()

  const clock = new Clock()
  const begins = new Map<number, Span[]>()
  const ends = new Map<number, Span[]>()
  /** Buffers that become empty, restarts that end, and cold starts. */
  const empty = new Map<number, Edge[]>()
  const done = new Map<number, number[]>()
  const cold = new Map<number, Lock[]>()
  const helped = new Map<number, number[]>()
  /** What stops at the end itself does not count, but what starts again there does. */
  const plan = <T>(list: Map<number, T[]>, time: number, what: T, last = end) => {
    if (time > last) return
    const there = list.get(time)
    if (there) there.push(what)
    else list.set(time, [what])
    clock.add(time)
  }
  for (const f of faults)
    if (f.to > f.from) {
      plan(begins, f.from, f, end - 1)
      plan(ends, f.to, f)
    }
  net.manual.forEach((from, node) => from > 0 && plan(helped, from, node))

  /** A new hold during a restart. The restart begins again later. */
  const breakOff = (s: Stopped) => {
    if (s.ready !== undefined && s.ready < time) (s.tries ??= []).push([s.ready, time])
    s.ready = s.release = undefined
  }

  let events = 0
  for (let t = clock.next(); t !== undefined; t = clock.next()) {
    time = t
    // Faults begin and end.
    const fresh: number[] = []
    const wake: [number, Why][] = []
    for (const f of begins.get(time) ?? []) {
      held[f.node]++
      age++
      if (!now[f.node]) {
        now[f.node] = { from: time, cause: { kind: 'fault', by: f.fault } }
        fresh.push(f.node)
      }
    }
    for (const f of ends.get(time) ?? []) {
      held[f.node]--
      wake.push([f.node, { kind: 'fault', by: f.fault }])
    }
    for (const i of helped.get(time) ?? []) wake.push([i, { kind: 'manual', by: i }])
    for (const lock of cold.get(time) ?? []) {
      if (!lock.nodes.every((i) => lockOf[i] === lock)) continue
      complete(lock)
      lock.broken = time
      // The members do not wait for each other any more, until each one works.
      const team = new Set(lock.nodes)
      for (const i of lock.nodes) {
        for (const e of net.in[i]) if (team.has(e.from)) mute.add(e)
        wake.push([i, { kind: 'cold start', by: i }])
      }
    }
    for (const i of done.get(time) ?? []) wake.push([i, now[i]?.release ?? { kind: 'supplier', by: i }])

    // Start again all that can. One that works can set its customers free in the same minute.
    const stuck: number[] = []
    for (let k = 0; k < wake.length; k++) {
      const [i, why] = wake[k]
      const s = now[i]
      if (!s) continue
      if (!free(i)) {
        stuck.push(i)
        continue
      }
      if (s.ready === undefined) {
        s.ready = time
        s.release = why
        const lock = lockOf[i]
        if (lock) for (const j of lock.nodes) lockOf[j] = undefined
        if (lock || lost[i] === age) age++
      }
      // By hand, a capability works at once.
      if (time - s.ready < net.restart[i] && why.kind !== 'manual') {
        plan(done, s.ready + net.restart[i], i)
        continue
      }
      s.to = time
      now[i] = undefined
      for (const e of net.out[i]) {
        mute.delete(e)
        if (now[e.to]) wake.push([e.to, { kind: 'supplier', by: i }])
      }
    }

    // Stop all that has an empty buffer now.
    const check = (empty.get(time) ?? []).filter(holds)
    const spread = (i: number) => {
      const s = now[i]!
      for (const e of net.out[i]) {
        met[e.to] = 1
        if (time - s.from >= e.wait) check.push(e)
        else if (s.from === time) plan(empty, time + e.wait, e, end - 1)
      }
    }
    fresh.forEach(spread)
    for (let k = 0; k < check.length; k++) {
      const e = check[k]
      if (!holds(e)) continue
      const s = now[e.to]
      if (s) {
        breakOff(s)
        stuck.push(e.to)
        continue
      }
      const last = stops[e.to].at(-1)
      if (last?.to === time) {
        // It did not start again after all, because another supplier stopped in the same minute.
        last.to = last.ready = last.release = undefined
        now[e.to] = last
      } else {
        now[e.to] = { from: time, cause: { kind: 'supplier', by: e.from } }
        fresh.push(e.to)
      }
      spread(e.to)
    }
    for (const i of fresh) {
      if (!stops[i].length) order.push(i)
      stops[i].push(now[i]!)
    }
    // A fault that begins during a restart also stops the restart.
    for (const f of begins.get(time) ?? []) {
      const s = now[f.node]
      if (s) breakOff(s)
    }

    for (const i of stuck) if (now[i]) seek(i)
    events += wake.length + check.length
    if (events > most)
      throw new ModelError(
        'too-many-events',
        'The failure goes round a loop too many times. Give an earlier end with `until`.',
      )
  }

  /** Find new loops that only hold themselves down. Stop at the first fault or restart behind `start`. */
  function seek(start: number) {
    const known = (i: number) => lockOf[i] !== undefined || lost[i] === age
    if (known(start)) return
    const behind = new Map<number, number[]>([[start, []]])
    const open = [start]
    // The last one first: this way goes straight to the fault, and most searches stop there.
    for (let i = open.pop(); i !== undefined; i = open.pop()) {
      if (known(i)) continue
      if (held[i]) return
      const by = net.in[i].filter(holds).map((e) => e.from)
      if (!by.length) return
      behind.set(i, by)
      for (const j of by)
        if (!behind.has(j)) {
          behind.set(j, [])
          open.push(j)
        }
    }
    for (const i of behind.keys()) lost[i] = age
    for (const nodes of loops(behind)) {
      const lock: Lock = { nodes, ring: [], from: time, waiting: [] }
      for (const i of nodes) lockOf[i] = lock
      locks.push(lock)
      // Not in this minute, because its work is done.
      if (coldStart !== undefined) plan(cold, time + Math.max(1, coldStart), lock)
    }
  }

  /** After a lock begins, more capabilities can become a part of its loop. Find them all. */
  function complete(lock: Lock) {
    const behind = new Map<number, number[]>()
    const open = [lock.nodes[0]]
    for (let i = open.pop(); i !== undefined; i = open.pop()) {
      if (behind.has(i)) continue
      behind.set(i, now[i] ? net.in[i].filter(holds).map((e) => e.from) : [])
      open.push(...behind.get(i)!)
    }
    const all = loops(behind).find((nodes) => nodes.includes(lock.nodes[0]))
    if (!all) return
    lock.nodes = all.sort((a, b) => now[a]!.from - now[b]!.from || a - b)
    lock.ring = ring(lock.nodes, behind)
    for (const i of all) lockOf[i] = lock
  }

  time = end
  // A loop that a person set free, or that became a part of another one, is not a deadlock any more.
  const real: Lock[] = []
  for (const lock of locks) {
    if (lock.broken === undefined) {
      if (lockOf[lock.nodes[0]] !== lock) continue
      if (full) complete(lock)
    }
    real.push(lock)
  }
  // Who else is still down at the end because of a loop?
  for (const lock of full ? real : []) {
    if (lock.broken !== undefined) continue
    const seen = new Set(lock.nodes)
    for (const i of seen) for (const e of net.out[i]) if (now[e.to] && holds(e)) seen.add(e.to)
    lock.waiting = [...seen].slice(lock.nodes.length).filter((i) => !held[i])
  }
  const saved: number[] = []
  for (let i = 0; i < size; i++)
    if (met[i] && !stops[i].length && net.manual[i] === Infinity && !net.in[i].some((e) => now[e.from]))
      saved.push(i)
  return { order, stops, saved, locks: real }
}

/** The groups of capabilities that all hold each other down (strongly connected parts). */
function loops(behind: ReadonlyMap<number, readonly number[]>): number[][] {
  const index = new Map<number, number>()
  const low = new Map<number, number>()
  const open: number[] = []
  const inside = new Set<number>()
  const out: number[][] = []
  for (const start of behind.keys()) {
    if (index.has(start)) continue
    const way: { node: number; next: number }[] = [{ node: start, next: 0 }]
    while (way.length) {
      const step = way[way.length - 1]
      const { node } = step
      if (!step.next && !index.has(node)) {
        index.set(node, index.size)
        low.set(node, index.get(node)!)
        open.push(node)
        inside.add(node)
      }
      const to = behind.get(node)![step.next++]
      if (to !== undefined) {
        if (!index.has(to)) way.push({ node: to, next: 0 })
        else if (inside.has(to)) low.set(node, Math.min(low.get(node)!, index.get(to)!))
        continue
      }
      way.pop()
      const parent = way[way.length - 1]
      if (parent) low.set(parent.node, Math.min(low.get(parent.node)!, low.get(node)!))
      if (low.get(node) !== index.get(node)) continue
      const group = open.splice(open.indexOf(node))
      for (const i of group) inside.delete(i)
      if (group.length > 1) out.push(group)
    }
  }
  return out
}

/** A shortest closed way through a loop, from the first member. Each one holds down the next one. */
function ring(nodes: readonly number[], behind: ReadonlyMap<number, readonly number[]>): number[] {
  const team = new Set(nodes)
  const [start] = nodes
  const next = new Map<number, number>()
  const open = [start]
  for (let k = 0; k < open.length; k++)
    for (const by of behind.get(open[k])!) {
      if (!team.has(by)) continue
      if (by === start) {
        const way = [start]
        for (let i = open[k]; i !== start; i = next.get(i)!) way.push(i)
        return way
      }
      if (next.has(by)) continue
      next.set(by, open[k])
      open.push(by)
    }
  return [...nodes]
}
