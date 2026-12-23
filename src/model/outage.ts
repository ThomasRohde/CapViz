import { ModelError } from './types.js'

// The clockwork of `simulate`. It knows numbers only. A place is a capability, or a group that supplies
// others as one. The capabilities come first, so a place below `size` is a capability. Times are whole
// minutes, because whole numbers make the order of events exact.

export const toMinutes = (hours: number) => Math.round(hours * 60)
export const toHours = (minutes: number) => minutes / 60

/** One link: all capabilities in `to` stop when the place `from` is down for `wait` minutes. */
export interface Edge {
  from: number
  to: readonly number[]
  wait: number
}
/** The same link, with a number for the pair of supplier and customer. The next customer has the next number. */
interface Way extends Edge {
  slot: number
}
/** The link as one customer sees it. */
interface Hold {
  from: number
  wait: number
  slot: number
}

/** The model as numbers. One net serves many runs. */
export interface Net {
  /** The number of capabilities. */
  size: number
  /** The number of pairs of a supplier and a customer. */
  slots: number
  /** The capabilities in each place. A capability holds only itself. */
  parts: readonly (readonly number[])[]
  /** The links to the customers of each place. */
  out: readonly Way[][]
  /** The suppliers of each capability. */
  in: readonly Hold[][]
  /** For each capability, the groups above it that supply others. */
  above: readonly number[][]
  restart: readonly number[]
  /** From this minute, a capability works without its suppliers. */
  manual: readonly number[]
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
  /** A fault or a place. */
  by: number
  /** The minute at which this supplier stopped. */
  since?: number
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
  /** One closed way through the loop, as places. */
  ring: number[]
  from: number
  broken?: number
  waiting: number[]
}

/** A capability that did not stop, because its supplier was back in time. */
export interface Spared {
  node: number
  /** The supplier with the least time left, and the minutes at which it stopped and worked again. */
  by: number
  since: number
  until: number
  /** The minutes that were left in the buffer. */
  left: number
}

export interface Run {
  /** The capabilities that stop, in the order in which they stop. */
  order: number[]
  /** For each place that stops, its times down. The cause for a group is its last capability. */
  stops: (Stopped[] | undefined)[]
  locks: Lock[]
  /** Capabilities that had a supplier down and did not stop, the closest call first. */
  saved: Spared[]
}

export function compile(
  /** The capabilities in each group that supplies others. */
  groups: readonly (readonly number[])[],
  links: readonly Edge[],
  restart: readonly number[],
  manual: readonly { node: number; from: number }[],
): Net {
  const size = restart.length
  const lists = <T>(count: number) => Array.from({ length: count }, (): T[] => [])
  const parts = [...restart.map((_, i) => [i]), ...groups]
  const out = lists<Way>(parts.length)
  const into = lists<Hold>(size)
  const above = lists<number>(size)
  let slots = 0
  for (const { from, to, wait } of links) {
    out[from].push({ from, to, wait, slot: slots })
    for (const i of to) into[i].push({ from, wait, slot: slots++ })
  }
  groups.forEach((g, k) => g.forEach((i) => above[i].push(size + k)))
  const byHand = new Array<number>(size).fill(Infinity)
  for (const m of manual) byHand[m.node] = Math.min(byHand[m.node], m.from)
  return { size, slots, parts, out, in: into, above, restart, manual: byHand }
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
const most = 2_000_000

/**
 * Follow the faults until `end`. In each minute, first all that can start again does so, and then the
 * others stop. So a supplier that is back in the last minute of a buffer is in time.
 *
 * A group is down from the minute when all in it is down, until all in it works again.
 */
export function run(
  net: Net,
  faults: readonly Span[],
  end: number,
  coldStart?: number,
  /** `false` finds the loops but not all of their members. That is enough for a ranking. */
  full = true,
): Run {
  const { size, parts } = net
  /** The stop that a place is in now. */
  const now: (Stopped | undefined)[] = new Array(parts.length)
  const stops: (Stopped[] | undefined)[] = new Array(parts.length)
  const order: number[] = []
  /** The number of faults that hold a capability down. */
  const held = new Int32Array(size)
  /** The number of capabilities that are down in each group. */
  const dark = new Int32Array(parts.length)
  /** Pairs that do not count, because of a cold start. */
  let mute: Uint8Array | undefined
  let time = 0

  /** True when this supplier holds the capability down now. */
  const holds = (from: number, wait: number, slot: number, i: number) => {
    const s = now[from]
    return !!s && time - s.from >= wait && time < net.manual[i] && !mute?.[slot]
  }
  const free = (i: number) => {
    if (held[i]) return false
    for (const h of net.in[i]) if (holds(h.from, h.wait, h.slot, i)) return false
    return true
  }

  const clock = new Clock()
  const begins = new Map<number, Span[]>()
  const ends = new Map<number, Span[]>()
  /** Buffers that become empty, restarts that end, cold starts and manual procedures. */
  const empty = new Map<number, Way[]>()
  const done = new Map<number, number[]>()
  const cold = new Map<number, Lock[]>()
  const helped = new Map<number, number[]>()
  /** What stops at the end itself does not count, but what starts again there does. */
  const plan = <T>(list: Map<number, T[]>, at: number, what: T, last = end) => {
    if (at > last) return
    const there = list.get(at)
    if (there) there.push(what)
    else list.set(at, [what])
    clock.add(at)
  }
  for (const f of faults)
    if (f.to > f.from) {
      plan(begins, f.from, f, end - 1)
      plan(ends, f.to, f)
    }
  net.manual.forEach((from, node) => from > 0 && plan(helped, from, node))
  const loops = finder()

  let events = 0
  for (let t = clock.next(); t !== undefined; t = clock.next()) {
    time = t
    const wake: [number, Why][] = []
    /** Places that stop in this minute, and the links whose buffer is empty. */
    const fresh: number[] = []
    const check: Way[] = []
    /** Places that something else holds down now. */
    const stuck: number[] = []

    const stop = (i: number, cause: Why) => {
      const last = stops[i]?.at(-1)
      // It started again in this minute, but another supplier stopped too. So it did not start after all.
      const undo = last?.to === time
      const enter = (p: number, back: Stopped | undefined, cause: Why) => {
        if (back) back.to = back.ready = back.release = undefined
        const s = back ?? { from: time, cause }
        now[p] = s
        fresh.push(p)
        if (back) return
        const list = stops[p]
        if (list) list.push(s)
        else {
          stops[p] = [s]
          if (p < size) order.push(p)
        }
      }
      enter(i, undo ? last : undefined, cause)
      const part: Why = { kind: 'supplier', by: i }
      for (const g of net.above[i]) {
        dark[g]++
        if (now[g]) continue
        const old = stops[g]?.at(-1)
        if (undo && old?.to === time) enter(g, old, part)
        else if (dark[g] === parts[g].length) enter(g, undefined, part)
      }
    }
    /** A new hold during a restart. The restart begins again later. */
    const breakOff = (i: number) => {
      const s = now[i]!
      if (s.ready !== undefined && s.ready < time) (s.tries ??= []).push([s.ready, time])
      s.ready = s.release = undefined
    }
    /** A place works again, and its customers look if they can start too. */
    const work = (p: number) => {
      now[p]!.to = time
      now[p] = undefined
      for (const e of net.out[p])
        e.to.forEach((i, k) => {
          if (mute) mute[e.slot + k] = 0
          if (now[i]) wake.push([i, { kind: 'supplier', by: p }])
        })
    }

    // Faults begin and end.
    for (const f of begins.get(time) ?? []) {
      held[f.node]++
      loops.changed()
    }
    for (const f of ends.get(time) ?? []) {
      held[f.node]--
      wake.push([f.node, { kind: 'fault', by: f.fault }])
    }
    for (const i of helped.get(time) ?? []) wake.push([i, { kind: 'manual', by: i }])
    for (const lock of cold.get(time) ?? []) {
      if (!loops.complete(lock)) continue
      lock.broken = time
      // The members do not wait for each other any more, until each one works.
      mute ??= new Uint8Array(net.slots)
      for (const i of lock.nodes) {
        for (const h of net.in[i]) if (loops.lockOf[h.from] === lock) mute[h.slot] = 1
        wake.push([i, { kind: 'cold start', by: i }])
      }
    }
    for (const i of done.get(time) ?? []) wake.push([i, now[i]?.release ?? { kind: 'supplier', by: i }])

    // Start again all that can. One that works can set its customers free in the same minute.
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
        loops.release(i)
      }
      // By hand, a capability works at once.
      if (time - s.ready < net.restart[i] && why.kind !== 'manual') {
        plan(done, s.ready + net.restart[i], i)
        continue
      }
      work(i)
      for (const g of net.above[i]) {
        dark[g]--
        if (!now[g]) continue
        if (dark[g]) stuck.push(g)
        else work(g)
      }
    }

    // Stop all that has a fault or an empty buffer now. A fault during a restart also stops the restart.
    for (const f of begins.get(time) ?? [])
      if (now[f.node]) breakOff(f.node)
      else stop(f.node, { kind: 'fault', by: f.fault })
    let spreads = 0
    const spread = () => {
      while (spreads < fresh.length) {
        const p = fresh[spreads++]
        const { from } = now[p]!
        for (const e of net.out[p])
          if (time - from >= e.wait) check.push(e)
          else if (from === time) plan(empty, time + e.wait, e, end - 1)
      }
    }
    for (const e of empty.get(time) ?? []) check.push(e)
    spread()
    for (let k = 0; k < check.length; k++) {
      const { from, to, wait, slot } = check[k]
      const since = now[from]?.from
      if (since === undefined || time - since < wait) continue
      to.forEach((i, n) => {
        if (!holds(from, wait, slot + n, i)) return
        if (now[i]) {
          breakOff(i)
          stuck.push(i)
        } else stop(i, { kind: 'supplier', by: from, since })
      })
      events += to.length
      spread()
    }

    loops.seek(stuck)
    events += wake.length
    if (events > most)
      throw new ModelError(
        'too-many-events',
        'The failure goes round a loop too many times. Give an earlier end with `until`.',
      )
  }

  time = end
  const locks = loops.finish()
  const saved = new Map<number, Spared>()
  // `stops` has holes, and `forEach` steps over them.
  if (full)
    stops.forEach((list, p) => {
      for (const e of net.out[p])
        for (const { from, to } of list!) {
          if (to === undefined) continue
          const left = Math.max(0, from + e.wait - to)
          for (const i of e.to)
            if (!stops[i] && left < (saved.get(i)?.left ?? Infinity))
              saved.set(i, { node: i, by: p, since: from, until: to, left })
        }
    })
  return {
    order,
    stops,
    // One with a supplier that is still down is not safe yet.
    saved: [...saved.values()]
      .filter(({ node }) => net.manual[node] === Infinity && !net.in[node].some((h) => now[h.from]))
      .sort((a, b) => a.left - b.left || a.node - b.node),
    locks,
  }

  /** The search for capabilities that hold only each other down. */
  function finder() {
    const locks: Lock[] = []
    const lockOf: (Lock | undefined)[] = new Array(parts.length)
    /** Marks for what waits for a known loop, and for what has a fault or a restart behind it. */
    const lost = new Int32Array(parts.length),
      hope = new Int32Array(parts.length)
    /** A new number makes the old marks invalid. */
    let age = 1,
      hopes = 0

    /** The places that hold a place down now. For a group, those are its capabilities that are down. */
    const holders = (p: number) => {
      const by: number[] = []
      if (p >= size) {
        for (const i of parts[p]) if (now[i]) by.push(i)
      } else for (const h of net.in[p]) if (holds(h.from, h.wait, h.slot, p)) by.push(h.from)
      return by
    }
    const known = (p: number) => lockOf[p] !== undefined || lost[p] === age
    /** A fault holds it down, or nothing does, and it starts again now. */
    const outside = (p: number, by: readonly number[]) => (p < size && held[p] > 0) || !by.length

    /** Go to the supplier that stopped first, and on. This way almost always ends at the fault. */
    const quick = (start: number) => {
      const way = new Set<number>()
      for (let p = start; !known(p) && !way.has(p); ) {
        way.add(p)
        const by = hope[p] === hopes ? [] : holders(p)
        if (outside(p, by)) {
          for (const x of way) hope[x] = hopes
          return true
        }
        p = by.reduce((a, b) => (now[b]!.from < now[a]!.from ? b : a))
      }
      return false
    }

    /** All that is behind some places, and what holds what, as positions in `nodes`. */
    const behind = (starts: readonly number[], end: (p: number) => boolean) => {
      const at = new Map<number, number>()
      const nodes: number[] = [],
        by: number[][] = []
      const open = [...starts].reverse()
      for (let p = open.pop(); p !== undefined; p = open.pop()) {
        if (at.has(p)) continue
        at.set(p, nodes.length)
        nodes.push(p)
        const list = end(p) ? [] : holders(p)
        by.push(list)
        for (const x of list) if (!at.has(x)) open.push(x)
      }
      return { nodes, by: by.map((list) => list.map((x) => at.get(x)!)) }
    }

    const seek = (stuck: readonly number[]) => {
      if (!stuck.length) return
      hopes++
      const rest = stuck.filter((i) => now[i] && !known(i) && !quick(i))
      if (!rest.length) return
      const { nodes, by } = behind(rest, (p) => known(p) || hope[p] === hopes)
      // What has a fault or a restart behind it can start again. Go from there to all that waits for it.
      const customers = nodes.map((): number[] => [])
      by.forEach((list, k) => list.forEach((x) => customers[x].push(k)))
      const open = nodes.flatMap((p, k) =>
        !known(p) && (hope[p] === hopes || outside(p, by[k])) ? [k] : [],
      )
      const saved = new Uint8Array(nodes.length)
      for (let k = open.pop(); k !== undefined; k = open.pop()) {
        if (saved[k]) continue
        saved[k] = 1
        hope[nodes[k]] = hopes
        for (const x of customers[k]) open.push(x)
      }
      nodes.forEach((p, k) => {
        if (!saved[k]) lost[p] = age
      })
      for (const group of knots(by.map((list, k) => (saved[k] ? [] : list)))) {
        const members = group.map((k) => nodes[k])
        const lock: Lock = { nodes: members.filter((p) => p < size), ring: [], from: time, waiting: [] }
        for (const p of members) lockOf[p] = lock
        locks.push(lock)
        // Not in this minute, because its work is done.
        if (coldStart !== undefined) plan(cold, time + Math.max(1, coldStart), lock)
      }
    }

    /** After a lock begins, more capabilities can become a part of its loop. Find them all. */
    const complete = (lock: Lock) => {
      const [first] = lock.nodes
      if (lockOf[first] !== lock) return false
      const { nodes, by } = behind([first], (p) => !now[p])
      const group = knots(by).find((g) => g.includes(0))
      if (!group) return false
      for (const k of group) lockOf[nodes[k]] = lock
      lock.nodes = group
        .map((k) => nodes[k])
        .filter((p) => p < size)
        .sort((a, b) => now[a]!.from - now[b]!.from || a - b)
      if (full) {
        const way = ring(nodes.indexOf(lock.nodes[0]), group, by).map((k) => nodes[k])
        // A group stands for its capabilities.
        lock.ring = way.filter((p, k) => p >= size || way[(k + 1) % way.length] < size)
      }
      return true
    }

    /** The loops that hold at the end, and those that somebody broke. */
    const finish = () => {
      const real = locks.filter(
        (l) => l.broken !== undefined || (full ? complete(l) : lockOf[l.nodes[0]] === l),
      )
      // Who else is still down at the end because of a loop?
      for (const lock of full ? real : []) {
        if (lock.broken !== undefined) continue
        const own = new Set(lock.nodes)
        const seen = new Set<number>()
        lockOf.forEach((l, p) => l === lock && seen.add(p))
        for (const p of seen) {
          if (p < size) for (const g of net.above[p]) if (now[g]) seen.add(g)
          for (const e of net.out[p])
            e.to.forEach((i, k) => now[i] && holds(p, e.wait, e.slot + k, i) && seen.add(i))
        }
        lock.waiting = [...seen].filter((p) => p < size && !own.has(p) && !held[p])
      }
      return real
    }

    return {
      lockOf,
      seek,
      complete,
      finish,
      /** A fault began. */
      changed() {
        age++
      },
      /** Nothing holds this capability any more. */
      release(i: number) {
        const lock = lockOf[i]
        if (lock) lockOf.forEach((l, p) => l === lock && (lockOf[p] = undefined))
        if (lock || lost[i] === age) age++
      },
    }
  }
}

/** The groups of positions that all lead to each other (strongly connected parts). */
export function knots(next: readonly (readonly number[])[]): number[][] {
  const size = next.length
  // The search starts at 1, so that 0 means that it was not here yet.
  const index = new Int32Array(size),
    low = new Int32Array(size),
    step = new Int32Array(size),
    inside = new Uint8Array(size)
  const open: number[] = [],
    way: number[] = []
  const out: number[][] = []
  let count = 0
  const enter = (i: number) => {
    index[i] = low[i] = ++count
    inside[i] = 1
    open.push(i)
    way.push(i)
  }
  for (let start = 0; start < size; start++) {
    if (index[start]) continue
    enter(start)
    while (way.length) {
      const i = way[way.length - 1]
      if (step[i] < next[i].length) {
        const j = next[i][step[i]++]
        if (!index[j]) enter(j)
        else if (inside[j]) low[i] = Math.min(low[i], index[j])
        continue
      }
      way.pop()
      if (way.length) low[way[way.length - 1]] = Math.min(low[way[way.length - 1]], low[i])
      if (low[i] !== index[i]) continue
      const group: number[] = []
      for (let j = -1; j !== i; ) {
        j = open.pop()!
        inside[j] = 0
        group.push(j)
      }
      if (group.length > 1) out.push(group)
    }
  }
  return out
}

/** A shortest closed way through a loop, from `start`. Each one holds down the next one. */
function ring(start: number, group: readonly number[], by: readonly (readonly number[])[]): number[] {
  const team = new Set(group)
  const next = new Map<number, number>()
  const open = [start]
  for (let k = 0; k < open.length; k++)
    for (const j of by[open[k]]) {
      if (!team.has(j)) continue
      if (j === start) {
        const way = [start]
        for (let i = open[k]; i !== start; i = next.get(i)!) way.push(i)
        return way
      }
      if (next.has(j)) continue
      next.set(j, open[k])
      open.push(j)
    }
  return [...group]
}
