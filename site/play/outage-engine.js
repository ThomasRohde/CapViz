// The rules of Outage night, without a page. Time is in steps of a quarter of an hour.
// The page, the search for a better order, the plan and the tests all use this one engine.

/** Steps in one hour. */
export const STEP = 4

const clean = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** The sets that can stand on the street, best first. */
export function streets(atlas) {
  const roles = ['products', 'journeys', 'units', 'systems', 'programmes']
  return [...atlas.sets.values()]
    .filter((s) => s.items.some((i) => i.nodes.length))
    .sort((a, b) => ((roles.indexOf(a.role) + 9) % 9) - ((roles.indexOf(b.role) + 9) % 9))
}

const maturity = (atlas) =>
  [...atlas.measures.values()].find((x) => x.role === 'maturity' && x.type === 'number')
/** What the times for manual work come from: is there a maturity, on another scale than 1 to 5, and is it on all capabilities? */
export function handSource(atlas) {
  const m = maturity(atlas)
  return {
    known: !!m,
    scaled: !!m && (m.domain[0] !== 1 || m.domain[1] !== 5),
    partly: !!m && atlas.leaves.some((c) => clean(c.data[m.id]) === undefined),
  }
}
/** The delay of a link that gives none: a day when other links give one, and an hour when no link does. */
export const usualDelay = (atlas) => (atlas.links.some((l) => clean(l.delay) !== undefined) ? 24 : 1)
/** Hours that a team needs to start manual work: half of (6 - maturity), on a scale from 1 to 5. Unknown maturity counts as 3. */
export function handHours(atlas) {
  const m = maturity(atlas)
  return atlas.leaves.map((c) => {
    const v = m && clean(c.data[m.id]),
      [lo, hi] = m?.domain ?? [1, 5]
    const five = v === undefined ? 3 : 1 + (4 * (Math.min(hi, Math.max(lo, v)) - lo)) / (hi - lo)
    return Math.ceil(((6 - five) / 2) * STEP) / STEP
  })
}

/**
 * A model with its rules, ready to play.
 * rule: { teams, repair, length, late, crew, hand, street, goods, limits } with times in hours.
 * `late` is the time until the teams can start. With `crew`, a separate team repairs the source from the start. `hand[i]` is null when manual work is not possible in that room.
 * `street` is the id of a set, `goods` holds ids of its items, and `limits` gives an item the longest stop that is accepted.
 */
export function createWorld(atlas, rule = {}) {
  const leaves = atlas.leaves,
    at = new Map(leaves.map((c, i) => [c.id, i]))
  const {
    teams = 3,
    repair = 6,
    length = 16,
    late = 0,
    crew = false,
    hand = handHours(atlas),
    limits = {},
  } = rule
  const end = Math.round(length * STEP)
  const quickest = new Map(),
    usual = usualDelay(atlas)
  for (const l of atlas.links)
    for (const from of l.from.leaves)
      for (const to of l.to.leaves) {
        const a = at.get(from.id),
          b = at.get(to.id),
          wait = Math.max(1, Math.round((clean(l.delay) ?? usual) * STEP)),
          key = a + ':' + b
        if (
          a !== undefined &&
          b !== undefined &&
          a !== b &&
          wait < end &&
          !(quickest.get(key)?.wait <= wait)
        )
          quickest.set(key, { a, b, wait })
      }
  const links = [...quickest.values()],
    street = streets(atlas).find((s) => s.id === rule.street) ?? streets(atlas)[0]
  const goods = (street ? stock(street, rule.goods) : critical(atlas, links)).map((g) => ({
    ...g,
    needs: g.needs.map((id) => at.get(id)),
    limit: clean(limits[g.id]) === undefined ? Infinity : limits[g.id] * STEP,
  }))
  return {
    caps: leaves,
    links,
    goods,
    street,
    teams,
    crew,
    repair: Math.max(1, Math.round(repair * STEP)),
    end,
    late: Math.round(late * STEP),
    hand: hand.map((h) => (clean(h) === undefined ? 0 : Math.max(1, Math.ceil(h * STEP - 1e-9)))),
  }
}
/** Up to six items of a set. Without a choice, the first five. */
function stock(street, ids) {
  const items = street.items.filter((i) => i.nodes.length),
    chosen = ids?.length ? items.filter((i) => ids.includes(i.id)) : []
  return (chosen.length ? chosen.slice(0, 6) : items.slice(0, 5)).map((i) => ({
    id: i.id,
    name: i.name,
    needs: i.nodes.map((n) => n.id),
  }))
}
/** A model without sets: the five most important capabilities that need another one stand on the street. */
function critical(atlas, links) {
  const m = [...atlas.measures.values()].find((x) => x.role === 'importance' && x.type === 'number')
  const fed = atlas.leaves
    .map((c, i) => ({ c, n: links.filter((l) => l.b === i).length, v: (m && clean(c.data[m.id])) ?? 0 }))
    .filter((x) => x.n)
  return fed
    .sort((a, b) => b.v - a.v || b.n - a.n)
    .slice(0, 5)
    .map(({ c }) => ({ id: c.id, name: c.short, needs: [c.id] }))
}

/** Can the player send a team to this room? */
export const canWork = (w, i, source) => (i === source ? !w.crew : w.hand[i] > 0)
export const work = (w, i, source) => (i === source ? w.repair : w.hand[i])

export function begin(w, source, order = []) {
  const n = {
    w,
    source,
    t: 0,
    crew: false,
    down: new Int32Array(w.caps.length).fill(-1),
    hand: new Uint8Array(w.caps.length),
    jobs: [],
    done: [],
    queue: [...order],
    order: [],
    dark: w.goods.map(() => new Uint8Array(w.end)),
    darkRooms: 0,
  }
  n.down[source] = 0
  assign(n)
  return n
}
/** A free team takes the next room of the order. */
export function assign(n) {
  if (n.t < n.w.late) return
  if (n.w.crew && !n.crew) {
    n.crew = true
    n.jobs.push({ cap: n.source, team: n.w.teams, from: n.t, to: n.t + n.w.repair, crew: true })
  }
  while (idle(n) && n.queue.length) {
    const cap = n.queue.shift()
    if (n.hand[cap] || !canWork(n.w, cap, n.source) || n.jobs.some((j) => j.cap === cap)) continue
    const busy = n.jobs.map((j) => j.team),
      team = Array.from({ length: n.w.teams }, (_, i) => i).find((i) => !busy.includes(i))
    n.jobs.push({ cap, team, from: n.t, to: n.t + work(n.w, cap, n.source) })
    n.order.push(cap)
  }
}
/** Teams that have no work. */
export const idle = (n) => n.w.teams - n.jobs.filter((j) => !j.crew).length
export const feels = (n, l) => n.down[l.a] >= 0 && n.t - n.down[l.a] >= l.wait
export const closed = (n, k) => n.w.goods[k].needs.some((c) => n.down[c] >= 0)
/** One quarter of an hour. All rooms whose suppliers are back return together. After that, new rooms stop. */
export function advance(n) {
  const { w } = n
  w.goods.forEach((_, k) => {
    if (closed(n, k)) n.dark[k][n.t] = 1
  })
  n.t++
  for (const j of n.jobs)
    if (j.to <= n.t) {
      n.hand[j.cap] = 1
      n.down[j.cap] = -1
      n.done.push(j)
    }
  n.jobs = n.jobs.filter((j) => j.to > n.t)
  const held = new Uint8Array(w.caps.length)
  for (let again = true; again; ) {
    again = false
    held.fill(0)
    held[n.source] = 1
    for (const l of w.links) if (feels(n, l)) held[l.b] = 1
    n.down.forEach((d, i) => {
      if (d >= 0 && !held[i]) {
        n.down[i] = -1
        again = true
      }
    })
  }
  for (let i = 0; i < held.length; i++)
    if (held[i] && !n.hand[i]) {
      if (n.down[i] < 0) n.down[i] = n.t
      n.darkRooms++
    }
  assign(n)
}
export const rest = (n) => {
  while (n.t < n.w.end) advance(n)
  return n
}
export const play = (w, source, order) => rest(begin(w, source, order))
export const copy = (n) => ({
  ...n,
  down: n.down.slice(),
  hand: n.hand.slice(),
  jobs: [...n.jobs],
  done: [...n.done],
  queue: [...n.queue],
  order: [...n.order],
  dark: n.dark.map((d) => d.slice()),
})

/** Hours without this product. */
export const hoursOf = (d) => d.reduce((a, b) => a + b, 0) / STEP
/** Hours without a product, all products together. */
export const total = (n) => n.dark.reduce((s, d) => s + hoursOf(d), 0)
/** The longest stop of one product, in steps. */
export function longest(d) {
  let most = 0,
    now = 0
  for (const x of d) {
    now = x ? now + 1 : 0
    if (now > most) most = now
  }
  return most
}
/** Hours above the limits, all products together. */
export const above = (n) =>
  n.w.goods.reduce((s, g, k) => s + Math.max(0, longest(n.dark[k]) - g.limit), 0) / STEP
/** What happens if the player adds nothing to the order. */
export function forecast(night) {
  const n = copy(night),
    room = new Map(),
    shop = new Map()
  while (n.t < n.w.end) {
    const before = n.down.slice(),
      was = n.w.goods.map((_, k) => closed(n, k))
    advance(n)
    n.down.forEach((d, i) => {
      if (d >= 0 && before[i] < 0 && !room.has(i)) room.set(i, n.t)
    })
    n.w.goods.forEach((_, k) => {
      if (closed(n, k) !== was[k] && !shop.has(k)) shop.set(k, n.t)
    })
  }
  return { room, shop, settled: !room.size && !n.down.some((d) => d >= 0) }
}
/** The source, then all rooms that go dark when nobody does anything, in the order in which they go dark. */
const asleep = (w) => (w.crew ? { ...w, crew: false } : w)
export const reachOf = (w, source) => [
  source,
  ...[...forecast(begin(asleep(w), source)).room].sort((a, b) => a[1] - b[1]).map((e) => e[0]),
]

// Long searches stop for a moment every 14 milliseconds, so that the page can move.
let rested = 0
/** A search waits here from time to time, so that the page stays alive. */
const breath = () =>
  performance.now() - rested < 14
    ? undefined
    : new Promise((r) =>
        setTimeout(() => {
          rested = performance.now()
          r()
        }, 0),
      )

/** The same, but for so many milliseconds. After that, a search ends with the best order that it has. */
export function within(ms) {
  const end = performance.now() + ms
  return () => performance.now() > end || breath()
}

const counted = new WeakMap()
/** The rooms that a product needs, directly or through other rooms. Manual work in another room saves nothing. */
function counts(w) {
  if (!counted.has(w)) {
    const rooms = new Set(w.goods.flatMap((g) => g.needs)),
      from = new Map()
    for (const l of w.links) from.set(l.b, [...(from.get(l.b) ?? []), l.a])
    for (const c of rooms) for (const a of from.get(c) ?? []) rooms.add(a)
    counted.set(w, rooms)
  }
  return counted.get(w)
}

/**
 * A good order: grow orders one room at a time and keep the best. Then try many random changes, and then each single change.
 * It is a search, not a proof. The repair is always in the order, unless it has a team of its own.
 */
export async function betterOrder(w, source, { only = null, keep: width = 8, wait = breath } = {}) {
  const choice = reachOf(w, source).filter(
    (c) => canWork(w, c, source) && (c === source || (counts(w).has(c) && (!only || only.has(c)))),
  )
  let keep = [{ order: [], s: score(w, source, []) }],
    best = keep[0],
    good = [...keep],
    over = false
  for (let depth = 0; !over && depth < Math.min(choice.length, 12); depth++) {
    const grown = []
    for (const k of keep) {
      if ((over = await wait())) break
      for (const c of choice)
        if (!k.order.includes(c)) {
          const order = [...k.order, c]
          grown.push({ order, s: score(w, source, order) })
        }
    }
    const seen = new Set()
    keep = grown
      .sort((a, b) => a.s - b.s)
      .filter((g) => !seen.has(g.s) && seen.add(g.s))
      .slice(0, width)
    if (!keep.length) break
    good.push(...keep)
    if (keep[0].s < best.s - 1e-9) best = keep[0]
    else if (depth > best.order.length + 2) break
  }
  const cost = (order) => value(w, source, order)
  let top = null
  const starts = good
    .sort((a, b) => a.s - b.s)
    .slice(0, only ? 1 : 2)
    .map((g) => g.order)
  if (!only && choice.length > 4)
    for (const seed of choice.length > 8 ? [11, 12, 13, 14, 15] : [11, 12])
      starts.push(await shake(cost, seed % 2 ? starts[0] : [], choice, seed, wait))
  for (const order of starts) {
    const better = await polish(cost, order, choice, wait),
      v = cost(better)
    if (!top || v < top.v - 1e-9) top = { order: better, v }
  }
  return complete(w, source, top.order)
}
/** The order that loses least over several nights together, for example a normal night and nights with bad luck. */
export async function safeOrder(worlds, source, starts, wait = breath) {
  const cost = (order) => worlds.reduce((sum, w) => sum + value(w, source, order), 0)
  const choice = reachOf(worlds[0], source).filter(
    (c) => canWork(worlds[0], c, source) && (c === source || counts(worlds[0]).has(c)),
  )
  const first = starts.map((order) => ({ order, v: cost(order) })).sort((a, b) => a.v - b.v)[0].order,
    tries = [first]
  if (choice.length > 4) tries.push(await shake(cost, first, choice, 21, wait, 3000))
  let top = null
  for (const order of tries) {
    const better = await polish(cost, order, choice, wait),
      v = cost(better)
    if (!top || v < top.v - 1e-9) top = { order: better, v }
  }
  return complete(worlds[0], source, top.order)
}
/** Random changes that first also accept worse orders, and later only better ones. The same seed gives the same order. */
async function shake(cost, order, choice, seed, wait, turns = 6000) {
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
    any = (n) => Math.floor(chance() * n)
  for (let i = 0; i < 9; i++) chance()
  let v = cost(order),
    best = { order, v }
  for (let i = 0; i < turns; i++) {
    if (i % 40 === 0 && (await wait())) break
    const tried = [...order],
      kind = chance()
    if (kind < 0.4 || !tried.length) {
      const c = choice[any(choice.length)],
        at = tried.indexOf(c)
      if (at >= 0) tried.splice(at, 1)
      tried.splice(any(Math.min(tried.length, 9) + 1), 0, c)
    } else if (kind < 0.6) tried.splice(any(tried.length), 1)
    else {
      const a = any(tried.length),
        b = any(tried.length)
      ;[tried[a], tried[b]] = [tried[b], tried[a]]
    }
    const next = cost(tried)
    if (next <= v || chance() < Math.exp((v - next) / (3 * (1 - i / turns) + 0.02))) {
      order = tried
      v = next
      if (v < best.v) best = { order, v }
    }
  }
  return best.order
}
const complete = (w, source, order) => (w.crew || order.includes(source) ? order : [...order, source])
/** Repeat the best single change (move, add, remove or exchange) until none helps. Then drop each step that helps nothing. */
export async function polish(cost, order, choice, wait = breath) {
  let now = cost(order),
    over = false
  for (let again = true; again && !over; ) {
    again = false
    let top = null
    const test = (tried) => {
      const v = cost(tried)
      if (v < (top?.v ?? now) - 1e-9) top = { order: tried, v }
    }
    for (const c of choice) {
      if ((over = await wait())) break
      const others = order.filter((x) => x !== c)
      if (others.length < order.length) test(others)
      for (let i = 0; i <= others.length; i++) test([...others.slice(0, i), c, ...others.slice(i)])
    }
    for (let i = 0; i < order.length; i++)
      for (let j = i + 1; j < order.length; j++) {
        const tried = [...order]
        ;[tried[i], tried[j]] = [tried[j], tried[i]]
        test(tried)
      }
    if (top) {
      order = top.order
      now = top.v
      again = true
    }
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const less = order.filter((_, j) => j !== i),
      v = cost(less)
    if (v <= now + 1e-9) {
      order = less
      now = v
    }
  }
  return order
}

// The searches play thousands of nights. This does the same as play(), with only the rooms that this source can reach.
const near = new WeakMap()
function townOf(w, source) {
  if (!near.has(w)) near.set(w, new Map())
  const known = near.get(w)
  if (!known.has(source)) {
    const ids = reachOf(w, source),
      to = new Map(ids.map((c, i) => [c, i])),
      links = w.links.filter((l) => to.has(l.a) && to.has(l.b))
    known.set(source, {
      to,
      size: ids.length,
      time: Int32Array.from(ids, (c) => (c === source ? (w.crew ? 0 : w.repair) : w.hand[c])),
      a: Int32Array.from(links, (l) => to.get(l.a)),
      b: Int32Array.from(links, (l) => to.get(l.b)),
      wait: Int32Array.from(links, (l) => l.wait),
      goods: w.goods.map((g) =>
        Int32Array.from(
          g.needs.filter((c) => to.has(c)),
          (c) => to.get(c),
        ),
      ),
      limits: w.goods.map((g) => g.limit),
    })
  }
  return known.get(source)
}
/** The loss of an order: { hours, above, rooms }. Rooms is the sum of dark rooms over all steps. */
export function lossOf(w, source, order) {
  const { to, size, time, a, b, wait, goods, limits } = townOf(w, source),
    K = goods.length
  const down = new Int32Array(size).fill(-1),
    hand = new Uint8Array(size),
    hit = new Uint8Array(size),
    ready = new Int32Array(size),
    run = new Int32Array(K),
    most = new Int32Array(K),
    away = new Map()
  let next = 0,
    working = 0,
    hours = 0,
    rooms = 0,
    crewed = false
  const send = (t) => {
    if (t < w.late) return
    if (w.crew && !crewed) {
      crewed = true
      ready[0] = t + w.repair
    }
    while (working < w.teams && next < order.length) {
      const room = order[next++],
        c = to.get(room)
      // A room that the source cannot reach saves nothing, but a team goes there and loses the time.
      if (c === undefined) {
        if (w.hand[room] > 0 && !away.has(room)) {
          away.set(room, t + w.hand[room])
          working++
        }
        continue
      }
      if (hand[c] || !time[c] || ready[c]) continue
      ready[c] = t + time[c]
      working++
    }
  }
  down[0] = 0
  send(0)
  for (let t = 0; t < w.end; ) {
    for (let k = 0; k < K; k++) {
      const needs = goods[k]
      let dark = 0
      for (let i = 0; i < needs.length; i++)
        if (down[needs[i]] >= 0) {
          dark = 1
          break
        }
      if (dark) {
        hours++
        if (++run[k] > most[k]) most[k] = run[k]
      } else run[k] = 0
    }
    t++
    for (let i = 0; i < size; i++)
      if (ready[i] && ready[i] <= t) {
        ready[i] = 0
        hand[i] = 1
        down[i] = -1
        if (i || !w.crew) working--
      }
    for (const ends of away.values()) if (ends === t) working--
    for (let again = true; again; ) {
      again = false
      hit.fill(0)
      hit[0] = 1
      for (let l = 0; l < a.length; l++) if (down[a[l]] >= 0 && t - down[a[l]] >= wait[l]) hit[b[l]] = 1
      for (let i = 0; i < size; i++)
        if (down[i] >= 0 && !hit[i]) {
          down[i] = -1
          again = true
        }
    }
    let any = 0
    for (let i = 0; i < size; i++)
      if (hit[i] && !hand[i]) {
        if (down[i] < 0) down[i] = t
        any++
      }
    rooms += any
    if (!any) break
    send(t)
  }
  let over = 0
  for (let k = 0; k < K; k++) over += Math.max(0, most[k] - limits[k])
  return { hours: hours / STEP, above: over / STEP, rooms }
}
/** One number for an order: hours above the limits count most, then lost hours. */
export const value = (w, source, order) => {
  const l = lossOf(w, source, order)
  return l.above * 1e4 + l.hours
}
/** The same, and then the dark rooms decide between equal orders. */
const score = (w, source, order) => {
  const l = lossOf(w, source, order)
  return l.above * 1e8 + l.hours * 1e4 + l.rooms / w.end
}
const lost = (w, source, order) => lossOf(w, source, order).hours
/** The single move or addition that helps this order most. */
export function oneChange(
  w,
  source,
  order,
  choice = reachOf(w, source).filter((c) => canWork(w, c, source)),
) {
  const now = value(w, source, order),
    was = lost(w, source, order)
  let best = { gain: 0, saves: 0 }
  for (const cap of choice) {
    const others = order.filter((c) => c !== cap)
    for (let i = 0; i <= others.length; i++) {
      const tried = [...others.slice(0, i), cap, ...others.slice(i)],
        gain = now - value(w, source, tried)
      if (gain > best.gain + 1e-9) best = { gain, cap, order: tried, before: others[i], first: i < w.teams }
    }
  }
  if (best.order) best.saves = was - lost(w, source, best.order)
  return best
}

// ---- All failures: which manual procedures are worth writing? ----

/** The failures that stop at least one product, the worst first. `alone` is the loss when a team only repairs the source. */
export function failures(w) {
  return w.caps
    .map((_, source) => ({
      source,
      reach: reachOf(w, source),
      none: lost(asleep(w), source, []),
      alone: lost(w, source, [source]),
    }))
    .filter((f) => f.none > 0)
    .sort((a, b) => b.alone - a.alone || b.none - a.none || b.reach.length - a.reach.length)
}
/** The hours lost in each failure when manual work is possible only in the rooms of `ready`. Same set, same answer. */
export function createYear(w, fails = failures(w), pause = breath) {
  const seen = fails.map(() => new Map()),
    reaches = fails.map((f) => new Set(f.reach)),
    // The rooms where manual work can help in a failure, and the hours that no manual work can save
    helpful = fails.map(({ source, reach }) =>
      reach.filter((c) => c !== source && counts(w).has(c) && canWork(w, c, source)).sort((a, b) => a - b),
    ),
    least = fails.map(
      ({ source }) =>
        (w.goods.filter((g) => g.needs.includes(source)).length * Math.min(w.repair, w.end)) / STEP,
    )
  async function loss(k, ready) {
    const { source } = fails[k],
      usable = helpful[k].filter((c) => ready.has(c))
    if (usable.length < 4) return exactly(k, usable)
    const key = usable.join()
    if (!seen[k].has(key)) {
      const order = await betterOrder(w, source, { only: new Set(usable), keep: 4, wait: pause })
      seen[k].set(key, lost(w, source, order))
    }
    return seen[k].get(key)
  }
  /** The smallest loss with up to three rooms: the best of each smaller set, and of every order with all of these rooms. */
  function exactly(k, rooms) {
    const key = rooms.join(),
      { source } = fails[k]
    if (!seen[k].has(key)) {
      let v = Infinity
      for (const c of rooms) {
        v = Math.min(
          v,
          exactly(
            k,
            rooms.filter((x) => x !== c),
          ),
        )
        if (v <= least[k]) break
      }
      if (v > least[k]) v = Math.min(v, everyOrder(w, source, rooms))
      if (v > least[k] && canWork(w, source, source))
        v = Math.min(v, everyOrder(w, source, [source, ...rooms]))
      seen[k].set(key, v)
    }
    return seen[k].get(key)
  }
  /** All losses for a set. With `known`, only the failures that reach the new room `cap` are played again. */
  async function lossesOf(ready, known, cap) {
    const out = []
    for (let k = 0; k < fails.length; k++)
      if (known && !(reaches[k].has(cap) && fails[k].source !== cap)) out.push(known[k])
      else {
        out.push(await loss(k, ready))
        await pause()
      }
    return out
  }
  const sum = (a) => a.reduce((x, y) => x + y, 0)
  /** Rooms that another failure can reach. In a very large model, the 60 rooms that the most damage can reach. */
  function candidates() {
    const risk = new Map()
    fails.forEach((f) =>
      f.reach.slice(1).forEach((c) => {
        if (w.hand[c] && counts(w).has(c)) risk.set(c, (risk.get(c) ?? 0) + f.alone)
      }),
    )
    return [...risk]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60)
      .map((e) => e[0])
  }
  /**
   * Add the best procedure again and again. With `swap`, then exchange single ones while that helps.
   * With `within`, then try every set of three for that many milliseconds. `sure` is true when no set is left.
   */
  async function best(count, { swap = false, within = 0 } = {}) {
    const useful = candidates(),
      steps = [],
      started = performance.now()
    let ready = new Set(),
      now = await lossesOf(ready)
    const tryAll = async (from, before) => {
      const base = await lossesOf(from)
      let top = null
      for (const c of useful)
        if (!from.has(c)) {
          const next = new Set([...from, c]),
            l = await lossesOf(next, base, c)
          if (!top || sum(l) < sum(top.losses) - 1e-9)
            top = { cap: c, ready: next, losses: l, helps: l.filter((v, k) => v < before[k] - 1e-9).length }
        }
      return top
    }
    for (let i = 0; i < count; i++) {
      const top = await tryAll(ready, now)
      if (!top || sum(now) - sum(top.losses) < 1e-9) break
      steps.push({ ...top, saves: sum(now) - sum(top.losses) })
      ready = top.ready
      now = top.losses
    }
    for (let better = swap; better; ) {
      better = false
      for (const out of [...ready]) {
        const top = await tryAll(new Set([...ready].filter((c) => c !== out)), now)
        if (top && sum(top.losses) < sum(now) - 1e-9) {
          ready = top.ready
          now = top.losses
          better = true
          break
        }
      }
    }
    let sure = false
    if (within && count === 3 && useful.length < 60) {
      const begun = performance.now()
      // Stop early when the search is much too large for the time.
      const over = (share) => {
        const t = performance.now()
        return t - started > within || (t - begun > 1500 && (t - begun) / share > within * 3)
      }
      const top = await everyThree(useful, over)
      sure = !!top
      if (top && top.sum < sum(now) - 1e-9) {
        ready = new Set(top.set)
        now = await lossesOf(ready)
      }
    }
    for (const c of ready) {
      const less = new Set([...ready].filter((x) => x !== c)),
        l = await lossesOf(less)
      if (sum(l) < sum(now) + 1e-9) {
        ready = less
        now = l
      }
    }
    return { ready, losses: now, steps, sure }
  }
  /** The best of all sets of three, or null when the time is over. A failure is played once for each part of a set that it can reach. */
  async function everyThree(rooms, over) {
    const n = rooms.length,
      sums = new Map()
    for (let k = 0; k < fails.length; k++) {
      const on = rooms.map((c) => helpful[k].includes(c)),
        known = new Map()
      for (let a = 0; a < n; a++)
        for (let b = a; b < n; b++)
          for (let c = b; c < n; c++) {
            // the same room two times is a smaller set
            if ((a === b) !== (b === c) && a === b) continue
            const part = [...new Set([a, b, c])].filter((i) => on[i]),
              key = part.reduce((x, i) => x * 64 + i + 1, 0)
            let v = known.get(key)
            if (v === undefined) {
              await pause()
              if (over((k + a / n) / fails.length)) return null
              known.set(key, (v = await loss(k, new Set(part.map((i) => rooms[i])))))
            }
            const at = (a * n + b) * n + c
            sums.set(at, (sums.get(at) ?? 0) + v)
          }
    }
    let top = null
    for (const [at, v] of sums)
      if (!top || v < top.sum - 1e-9)
        top = {
          sum: v,
          set: [...new Set([Math.floor(at / n / n), Math.floor(at / n) % n, at % n])].map((i) => rooms[i]),
        }
    return top ?? { sum: Infinity, set: [] }
  }
  /** Steps to a longer list: first the rooms of `first`, the one that saves most first, and then the best others. In a large model, it looks only at the 20 rooms with the most damage. */
  async function ranked(first, count) {
    const steps = []
    let ready = new Set(),
      now = await lossesOf(ready)
    while (steps.length < count) {
      const left = [...first].filter((c) => !ready.has(c)),
        base = now
      let top = null
      for (const c of left.length ? left : candidates().slice(0, 20))
        if (!ready.has(c)) {
          const next = new Set([...ready, c]),
            l = await lossesOf(next, base, c)
          if (!top || sum(l) < sum(top.losses) - 1e-9)
            top = { cap: c, ready: next, losses: l, helps: l.filter((v, k) => v < base[k] - 1e-9).length }
        }
      if (!top || (!left.length && sum(now) - sum(top.losses) < 1e-9)) break
      steps.push({ ...top, saves: sum(now) - sum(top.losses) })
      ready = top.ready
      now = top.losses
    }
    return steps
  }
  return { fails, lossesOf, candidates, best, ranked, sum }
}
/** The smallest loss of all orders that have all these rooms. The first teams start together, so their order does not count. */
function everyOrder(w, source, rooms) {
  let least = Infinity
  const go = (order, from) => {
    if (order.length === rooms.length) least = Math.min(least, lost(w, source, order))
    rooms.forEach((c, i) => {
      if (!order.includes(c) && (order.length >= w.teams || i >= from)) go([...order, c], i + 1)
    })
  }
  go([], 0)
  return least
}
