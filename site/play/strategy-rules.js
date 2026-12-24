// The rules of Strategy cards, without a page. The page, the count of all sets and the tests use this one file.
//
// A card is a promise: a list of capabilities and the level that each one must reach.
// A level is a number from 1 to 5. Other scales, such as percent, are converted and shown again on their own scale.
// Time is in levels until the page needs a date: one level takes `rule.months`.

/** The assumptions at the start. The player can change each one. */
export const NORMAL = {
  /** Months that one capability needs to grow by one level. */
  months: 12,
  /** Capabilities that one group can grow at the same time. */
  together: 2,
  /** Capabilities that the whole organization can grow at the same time. null: one in eight of all capabilities. */
  crew: null,
  /** A group with more planned load than this, in percent, grows one capability at a time. 0 switches this off. */
  busy: 80,
  /** How many levels a supplier can be lower than the capability that it supplies. null: suppliers do not count. */
  below: 1,
  /** Length of the plan in years. */
  years: 3,
}
/** The level that a card needs when the model has no targets. */
export const AIM = 4
/** A capability grows in steps of half a level. */
const PIECE = 0.5
const EPS = 1e-6

const role = (atlas, name) =>
  [...atlas.measures.values()].find((m) => m.role === name && m.type === 'number')
const five = (m, v) => {
  if (!m || v === undefined || !(m.domain[1] > m.domain[0])) return undefined
  const [lo, hi] = m.domain
  return 1 + (4 * (Math.min(hi, Math.max(lo, v)) - lo)) / (hi - lo)
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length

// ---- The world: levels, groups and suppliers ----

/** All that the rules read from a model. `aim` is the level that a card needs when the model has no targets. */
export function createWorld(atlas, aim = AIM) {
  const caps = atlas.leaves,
    at = new Map(caps.map((c, i) => [c.id, i]))
  const now = role(atlas, 'maturity'),
    goal = role(atlas, 'target'),
    weight = role(atlas, 'importance'),
    cost = role(atlas, 'cost')
  const load = [...atlas.measures.values()].find((m) => m.role === 'load' && m.type === 'series')
  // The library shows the capabilities of a single domain as domains without parts. Here they are one domain again.
  const groups = atlas.domains.every((d) => !d.children.length)
      ? [{ id: atlas.id, name: atlas.name, short: atlas.name, leaves: caps, implicit: true, data: {} }]
      : atlas.groups.filter((g) => g.leaves.length),
    groupAt = new Map(groups.flatMap((g, i) => g.leaves.map((c) => [c.id, i])))
  const suppliers = caps.map(() => [])
  for (const l of atlas.links)
    for (const a of l.from.leaves)
      for (const b of l.to.leaves) {
        const s = at.get(a.id),
          c = at.get(b.id)
        if (s !== undefined && c !== undefined && s !== c && !suppliers[c].includes(s)) suppliers[c].push(s)
      }
  const level = caps.map((c) => five(now, now && atlas.number(now, c)))
  return {
    atlas,
    caps,
    groups,
    now: level,
    goal: caps.map((c, i) =>
      goal
        ? five(goal, atlas.number(goal, c))
        : level[i] === undefined
          ? undefined
          : Math.max(aim, level[i]),
    ),
    weight: caps.map((c) => five(weight, weight && atlas.number(weight, c))),
    cost: caps.map((c) => (cost ? atlas.number(cost, c) : undefined)),
    unit: cost?.unit ?? '',
    group: caps.map((c) => groupAt.get(c.id)),
    suppliers,
    /** The mean planned load of each group in percent, or undefined. */
    load: groups.map((g) => {
      const v = load && g.data[load.id]
      return Array.isArray(v) && v.length ? mean(v) : undefined
    }),
    scale: now ? { lo: now.domain[0], hi: now.domain[1], unit: now.unit } : null,
    targets: !!goal,
    links: suppliers.some((s) => s.length),
  }
}
/** Why a model cannot be played, or ''. */
export function missing(atlas) {
  const w = createWorld(atlas)
  if (!w.scale || !w.now.some((v) => v !== undefined))
    return 'This model has no maturity. Give each capability its level of today in a column Maturity, and the level that it needs in a column Target.'
  if (!w.caps.some((_, c) => gapOf(w, c) > EPS))
    return 'In this model, no capability is below its target, so there is nothing to grow. Give some capabilities a higher target.'
  return ''
}
/** Levels between today and the target. 0 when one of them is not known. */
export const gapOf = (w, c) => Math.max(0, (w.goal[c] ?? 0) - (w.now[c] ?? Infinity)) || 0
/** Does this group have too much work for two changes at the same time? */
export const isBusy = (w, g, rule) => rule.busy > 0 && w.load[g] !== undefined && w.load[g] > rule.busy
export const placesOf = (w, g, rule) => (isBusy(w, g, rule) ? 1 : rule.together)
/** Capabilities that the whole organization grows at the same time. */
export const crewOf = (w, rule) => rule.crew ?? Math.max(NORMAL.together, Math.ceil(w.caps.length / 8))
/** A level on the scale of the model: '2.5' or '62%'. */
export function show(w, v) {
  const { lo, hi, unit } = w.scale,
    x = lo + ((v - 1) / 4) * (hi - lo),
    text = String(+x.toFixed(hi - lo > 20 ? 0 : 1))
  return unit === '%' ? text + '%' : text
}
/** True when the model uses levels from 1 to 5. */
export const plainScale = (w) => w.scale.lo === 1 && w.scale.hi === 5

// ---- The deck: all cards that this model gives ----

const last = (label) => label.trim().split(/\s+/).at(-1).toLowerCase()
/** One item of a set, in the word of the model: 'Change programmes' gives 'programme'. */
export function singular(set) {
  const usual = { products: 'product', journeys: 'journey', programmes: 'programme' }[set.role]
  const many = last(set.label)
  const one = many
    .replace(/ies$/, 'y')
    .replace(/(ss|sh|ch|x)es$/, '$1')
    .replace(/([^s])s$/, '$1')
  return one === many || /\s(and|or|&)\s/i.test(set.label) ? usual : one
}
/**
 * Every card of the model, in the order of the model: programmes, products and journeys, then the groups with the largest
 * gaps, and one card that saves money. `needs` holds [capability, level]. `stop` holds capabilities that must not change.
 */
export function createDeck(w) {
  const at = new Map(w.caps.map((c, i) => [c.id, i])),
    cards = []
  const add = (card) => cards.push({ stop: [], ...card, id: `${card.kind}:${card.key}` })
  const verbs = { programmes: 'Finish the', products: 'Improve the', journeys: 'Improve the' }
  for (const kind of ['programmes', 'products', 'journeys'])
    for (const set of w.atlas.sets.values())
      if (set.role === kind)
        for (const item of set.items) {
          const needs = item.nodes.map((n) => at.get(n.id)).filter((c) => w.goal[c] !== undefined)
          if (needs.length)
            add({
              kind,
              key: `${set.id}/${item.id}`,
              name: item.name,
              lead: `${verbs[kind]} ${singular(set)}`,
              needs: needs.map((c) => [c, w.goal[c]]),
            })
        }
  const wide = w.groups.length < 4 ? [] : w.groups
  for (const g of wide.length ? wide : w.groups) {
    const needs = g.leaves.map((n) => at.get(n.id)).filter((c) => gapOf(w, c) > EPS)
    // With one domain and one gap, the card for that capability says the same.
    if (needs.length > (w.groups.length > 1 ? 0 : 1))
      add({
        kind: 'gap',
        key: g.id,
        name: g.short,
        lead: 'Close the gap in',
        needs: needs.map((c) => [c, w.goal[c]]),
      })
  }
  if (!cards.some((c) => c.kind !== 'gap') && cards.length < 8)
    // A small table: also one card for each large gap of one capability.
    for (const c of w.caps
      .map((_, i) => i)
      .filter((i) => gapOf(w, i) > EPS)
      .sort((a, b) => gapOf(w, b) * (w.weight[b] ?? 3) - gapOf(w, a) * (w.weight[a] ?? 3)))
      if (!cards.some((x) => x.needs.length === 1 && x.needs[0][0] === c))
        add({
          kind: 'raise',
          key: w.caps[c].id,
          name: w.caps[c].short,
          lead: 'Raise one capability',
          needs: [[c, w.goal[c]]],
        })
  const costly = mostCostly(w)
  if (costly.length)
    add({ kind: 'cost', key: 'cost', name: 'Spend less', lead: 'Save money', needs: [], stop: costly })
  return cards
}
/** The most costly capabilities that together make a quarter of all cost. Empty when the model has no cost for most of them. */
export function mostCostly(w, part = 0.25) {
  const known = w.caps.map((_, c) => c).filter((c) => w.cost[c] > 0)
  if (known.length < w.caps.length / 2 || known.length < 4) return []
  const all = known.reduce((s, c) => s + w.cost[c], 0),
    out = []
  let sum = 0
  for (const c of known.sort((a, b) => w.cost[b] - w.cost[a])) {
    if (sum >= all * part) break
    out.push(c)
    sum += w.cost[c]
  }
  return out
}

/** Does a capability that is not in this list cost as much as the last one in it? */
export const costTie = (w, list) => w.cost.some((v, c) => v === w.cost[list.at(-1)] && !list.includes(c))

/**
 * Deal a hand: some cards of each kind, first those that can be carried alone, and then those that share little work with
 * the cards that are already in the hand. The cost card comes last.
 */
export function deal(w, deck, rule = NORMAL, size = 8) {
  const hand = [],
    cost = deck.find((c) => c.kind === 'cost')
  const grows = (card) =>
    new Set([...reachOf(w, card, rule.below)].filter(([c, l]) => w.now[c] < l - EPS).map((e) => e[0]))
  const sets = new Map(deck.map((c) => [c, grows(c)])),
    alone = new Map(deck.map((c) => [c, test(w, [c], rule).state === 'yes']))
  const like = (a, b) => {
    const x = sets.get(a),
      y = sets.get(b)
    let both = 0
    for (const c of x) if (y.has(c)) both++
    return both / Math.max(1, x.size + y.size - both)
  }
  const gap = (card) => card.needs.reduce((s, [c]) => s + gapOf(w, c) * (w.weight[c] ?? 3), 0)
  const pick = (kind) => {
    const left = deck.filter((c) => c.kind === kind && !hand.includes(c) && sets.get(c).size)
    // Of the gaps, the large ones come first.
    const big = Math.max(...left.map(gap))
    let best = null
    for (const card of left) {
      const same =
        hand.reduce((m, h) => Math.max(m, like(h, card)), 0) +
        (alone.get(card) ? 0 : 0.6) +
        (kind === 'gap' ? 1 - gap(card) / big : 0)
      if (!best || same < best.same - EPS) best = { card, same }
    }
    if (best) hand.push(best.card)
    return !!best
  }
  const room = size - (cost ? 1 : 0),
    wish = [
      'programmes',
      'products',
      'programmes',
      'journeys',
      'gap',
      'programmes',
      'products',
      'gap',
      'journeys',
      'raise',
    ]
  for (let again = true; again && hand.length < room; ) {
    again = false
    for (const kind of wish) if (hand.length < room && pick(kind)) again = true
  }
  const order = ['products', 'journeys', 'programmes', 'gap', 'raise', 'cost']
  if (cost) hand.push(cost)
  return hand.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
}

/** What one card needs: for each capability the level, with the suppliers of all that must grow. */
const known = new WeakMap()
export function reachOf(w, card, below) {
  if (!known.has(w)) known.set(w, new WeakMap())
  const cache = known.get(w)
  if (!cache.has(card)) cache.set(card, new Map())
  const mine = cache.get(card)
  if (!mine.has(below)) {
    const need = new Map(),
      todo = [...card.needs]
    while (todo.length) {
      const [c, level] = todo.pop()
      if (w.now[c] === undefined || level === undefined || (need.get(c) ?? 0) >= level - EPS) continue
      need.set(c, level)
      if (below !== null && w.now[c] < level - EPS)
        for (const s of w.suppliers[c]) todo.push([s, level - below])
    }
    mine.set(below, need)
  }
  return mine.get(below)
}

// ---- The test: can these cards be carried? ----

/** All steps of growth, with the steps that must end before each one can start. */
function stepsOf(w, need, below) {
  const steps = [],
    of = new Map()
  for (const [c, level] of need) {
    const list = []
    for (let v = w.now[c]; v < level - EPS; ) {
      const to = Math.min(level, v + PIECE)
      list.push(steps.length)
      steps.push({ cap: c, from: v, to, size: to - v, group: w.group[c], before: [] })
      v = to
    }
    if (list.length) of.set(c, list)
  }
  for (const [c, list] of of)
    list.forEach((s, i) => {
      if (i) steps[s].before.push(list[i - 1])
      if (below !== null)
        for (const supplier of w.suppliers[c]) {
          const level = steps[s].to - below
          if (!of.has(supplier) || w.now[supplier] >= level - EPS) continue
          const first = of.get(supplier).find((x) => steps[x].to >= level - EPS)
          if (first !== undefined) steps[s].before.push(first)
        }
    })
  return { steps, of }
}
/** The longest chain before and after each step, in levels. Suppliers are always lower, so there is no circle. */
function chains(steps) {
  const after = steps.map(() => [])
  steps.forEach((s, i) => s.before.forEach((b) => after[b].push(i)))
  const head = new Float64Array(steps.length).fill(-1),
    tail = new Float64Array(steps.length).fill(-1)
  const headOf = (i) => {
    if (head[i] < 0) head[i] = steps[i].before.reduce((m, b) => Math.max(m, headOf(b) + steps[b].size), 0)
    return head[i]
  }
  const tailOf = (i) => {
    if (tail[i] < 0) tail[i] = after[i].reduce((m, n) => Math.max(m, tailOf(n) + steps[n].size), 0)
    return tail[i]
  }
  steps.forEach((_, i) => (headOf(i), tailOf(i)))
  return { after, head, tail }
}
/** One plan: each free place in a group takes the ready step with the most work behind it. */
function schedule(steps, graph, places, crew, noise) {
  const left = steps.map((s) => s.before.length),
    free = Array.from(places),
    start = new Float64Array(steps.length),
    rank = steps.map((s, i) => graph.tail[i] + s.size + (noise ? noise() : 0))
  let ready = [],
    running = [],
    idle = crew,
    t = 0
  steps.forEach((_, i) => left[i] || ready.push(i))
  while (ready.length || running.length) {
    ready.sort((a, b) => rank[b] - rank[a] || a - b)
    ready = ready.filter((i) => {
      if (!idle || free[steps[i].group] < 1) return true
      idle--
      free[steps[i].group]--
      start[i] = t
      running.push(i)
      return false
    })
    t = Math.min(...running.map((i) => start[i] + steps[i].size))
    running = running.filter((i) => {
      if (start[i] + steps[i].size > t + EPS) return true
      idle++
      free[steps[i].group]++
      for (const n of graph.after[i]) if (!--left[n]) ready.push(n)
      return false
    })
  }
  return { start, span: steps.reduce((m, s, i) => Math.max(m, start[i] + s.size), 0) }
}
/** The shortest time that is possible for the work of one group, in levels: no plan can be shorter. */
function floorOf(steps, graph, list, places) {
  let best = { span: 0, wait: 0, work: 0, then: 0 }
  const heads = [...new Set(list.map((i) => graph.head[i]))].sort((a, b) => a - b),
    tails = [...new Set(list.map((i) => graph.tail[i]))].sort((a, b) => a - b)
  for (const h of heads)
    for (const q of tails) {
      const some = list.filter((i) => graph.head[i] >= h - EPS && graph.tail[i] >= q - EPS)
      if (!some.length) continue
      const work = some.reduce((s, i) => s + steps[i].size, 0),
        size = steps[some[0]].size,
        same = some.every((i) => Math.abs(steps[i].size - size) < EPS)
      const time = same ? Math.ceil(some.length / places) * size : work / places
      if (h + time + q > best.span + EPS) best = { span: h + time + q, wait: h, work, then: q }
    }
  return best
}

/** Random numbers that are the same in each run. */
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647
/** Other orders that the page tries when the first plan ends too late and nothing proves that all plans do. */
const TRIES = 60

/**
 * Can the organization carry these cards?
 * state: 'yes' (the page has a plan that ends in time), 'no' (no plan can end in time), or 'open' (no plan found, and no proof).
 */
export function test(w, cards, rule = NORMAL) {
  const need = new Map(),
    reach = cards.map((c) => reachOf(w, c, rule.below))
  for (const r of reach) for (const [c, level] of r) if (!(need.get(c) >= level)) need.set(c, level)
  const grow = [...need.keys()].filter((c) => w.now[c] < need.get(c) - EPS)
  const stops = new Map()
  cards.forEach((card, k) => card.stop.forEach((c) => stops.has(c) || stops.set(c, k)))
  const fights = grow
    .filter((c) => stops.has(c))
    .map((c) => ({ cap: c, stop: stops.get(c), grow: growers(w, reach, c) }))
  const { steps, of } = stepsOf(w, need, rule.below),
    graph = chains(steps),
    places = w.groups.map((_, g) => placesOf(w, g, rule))
  const byGroup = new Map()
  steps.forEach((s, i) => (byGroup.get(s.group) ?? byGroup.set(s.group, []).get(s.group)).push(i))
  const chain = steps.reduce((m, s, i) => Math.max(m, graph.head[i] + s.size + graph.tail[i]), 0)
  const floors = new Map()
  let floor = chain,
    slowest = null
  for (const [group, list] of byGroup) {
    const f = floorOf(steps, graph, list, places[group])
    f.all = list.reduce((s, i) => s + steps[i].size, 0)
    floors.set(group, f)
    if (!slowest || f.span > slowest.span + EPS) slowest = { group, ...f }
    floor = Math.max(floor, f.span)
  }
  const crew = crewOf(w, rule),
    whole = floorOf(
      steps,
      graph,
      steps.map((_, i) => i),
      crew,
    )
  floor = Math.max(floor, whole.span)
  const limit = (rule.years * 12) / rule.months
  let plan = schedule(steps, graph, places, crew),
    tries = 1
  if (plan.span > Math.max(limit, floor) + EPS) {
    const chance = dice(7)
    for (; tries < TRIES && plan.span > Math.max(limit, floor) + EPS; tries++) {
      const other = schedule(steps, graph, places, crew, () => (chance() - 0.5) * (tries % 2 ? 1 : 2.5))
      if (other.span < plan.span - EPS) plan = other
    }
  }
  const state = fights.length || floor > limit + EPS ? 'no' : plan.span <= limit + EPS ? 'yes' : 'open'
  const growth = grow.map((c) => {
    const list = of.get(c)
    return {
      cap: c,
      from: w.now[c],
      to: need.get(c),
      start: plan.start[list[0]],
      end: plan.start[list.at(-1)] + steps[list.at(-1)].size,
      parts: list.map((i) => ({
        to: steps[i].to,
        start: plan.start[i],
        end: plan.start[i] + steps[i].size,
      })),
    }
  })
  const growthOf = new Map(growth.map((g) => [g.cap, g]))
  /** The moment when each card has all its levels. */
  const ready = reach.map((r) => {
    let end = 0
    for (const [c, level] of r) {
      const g = growthOf.get(c)
      if (g) end = Math.max(end, (g.parts.find((p) => p.to >= level - EPS) ?? g.parts.at(-1)).end)
    }
    return end
  })
  return {
    cards,
    rule,
    state,
    need,
    reach,
    grow,
    growth,
    growthOf,
    stops,
    fights,
    steps,
    of,
    graph,
    places,
    chain,
    slowest,
    floors,
    crew,
    whole,
    floor,
    span: plan.span,
    limit,
    ready,
    tries,
    work: steps.reduce((s, x) => s + x.size, 0),
  }
}
/** The cards, by position, that need this capability to grow. */
const growers = (w, reach, c) =>
  reach.map((r, k) => (r.get(c) > w.now[c] + EPS ? k : -1)).filter((k) => k >= 0)
export const growersOf = (w, r, c) => growers(w, r.reach, c)
/** The levels of work of one card alone. */
export const workOf = (w, card, below = 1) => {
  let sum = 0
  for (const [c, level] of reachOf(w, card, below)) sum += Math.max(0, level - w.now[c])
  return sum
}

/** Capabilities that wait for this one: a step of theirs can start only after a step of it, directly or through others. */
export function waiters(r) {
  const out = new Map()
  for (const [c, list] of r.of) {
    const seen = new Set(),
      todo = [...list],
      caps = new Set()
    while (todo.length) {
      const i = todo.pop()
      for (const n of r.graph.after[i])
        if (!seen.has(n)) {
          seen.add(n)
          if (r.steps[n].cap !== c) caps.add(r.steps[n].cap)
          todo.push(n)
        }
    }
    out.set(c, caps)
  }
  return out
}
/**
 * Why the work of a group takes longer than its places need. own: the steps of one capability follow each other.
 * others: a step waits for another capability, or another capability waits for it.
 */
export function orderOf(r, group) {
  const mine = r.steps.map((_, i) => i).filter((i) => r.steps[i].group === group),
    near = mine.flatMap((i) => [...r.steps[i].before, ...r.graph.after[i]].map((n) => [i, n])),
    same = ([i, n]) => r.steps[i].cap === r.steps[n].cap
  return { own: near.some(same), others: near.some((x) => !same(x)) }
}
/** What must grow first: the capabilities for which most others wait, and then those with the longest growth. */
export function firstOf(r, count = Infinity) {
  const wait = waiters(r),
    fight = new Set(r.fights.map((f) => f.cap))
  return r.growth
    .map((g) => ({ ...g, waits: wait.get(g.cap).size, fight: fight.has(g.cap) }))
    .sort(
      (a, b) => b.fight - a.fight || b.waits - a.waits || a.end - b.end || b.to - b.from - (a.to - a.from),
    )
    .slice(0, count)
}

// ---- Choices: what to keep ----

/** All parts of a list of cards, the largest first. Each part is a list of positions. */
export function partsOf(n) {
  const out = []
  for (let m = 1; m < 2 ** n; m++) out.push([...Array(n).keys()].filter((i) => (m >> i) & 1))
  return out.sort((a, b) => b.length - a.length)
}
/** The parts of a strategy that can be carried and to which no other card of it can be added. The largest first. */
export function keepers(w, cards, rule) {
  const out = []
  for (const part of partsOf(cards.length)) {
    if (out.some((o) => part.every((k) => o.part.includes(k)))) continue
    const r = test(
      w,
      part.map((k) => cards[k]),
      rule,
    )
    if (r.state === 'yes') out.push({ part, result: r, value: worth(w, r) })
  }
  return out.sort((a, b) => b.part.length - a.part.length || b.value - a.value)
}
/** The importance of all that grows, times the levels. It decides between parts with the same number of cards. */
export const worth = (w, r) => r.growth.reduce((s, g) => s + (g.to - g.from) * (w.weight[g.cap] ?? 3), 0)

// A long count stops for a moment every 14 milliseconds, so that the page can move.
let rested = 0
export const breath = () =>
  performance.now() - rested < 14
    ? undefined
    : new Promise((r) =>
        setTimeout(() => {
          rested = performance.now()
          r()
        }, 0),
      )
/** Test every set of the hand up to `most` cards. A set with a part that cannot be carried cannot be carried either. */
export async function countSets(w, cards, rule, most = 5, wait = breath) {
  const n = cards.length,
    states = new Map(),
    sizes = []
  for (let size = 1; size <= Math.min(most, n); size++) {
    const count = { size, all: 0, yes: 0, open: 0, sets: [] }
    const go = async (from, set, mask) => {
      if (set.length === size) {
        await wait()
        let state = set.some((k) => states.get(mask & ~(1 << k)) === 'no') ? 'no' : ''
        state ||= test(
          w,
          set.map((k) => cards[k]),
          rule,
        ).state
        states.set(mask, state)
        count.all++
        if (state === 'yes') {
          count.yes++
          count.sets.push(set)
        } else if (state === 'open') count.open++
        return
      }
      for (let k = from; k < n; k++) await go(k + 1, [...set, k], mask | (1 << k))
    }
    await go(0, [], 0)
    sizes.push(count)
    if (!count.yes && !count.open) break
  }
  return sizes
}

// ---- What the answer depends on ----

/**
 * For each assumption, the values with which these cards can be carried, while the others stay as they are.
 * null when two cards fight, because then no number helps. A single value is null when it is proven that no
 * number helps, and 'open' when the page found none.
 */
export async function rangeOf(w, cards, rule, wait = breath) {
  const base = test(w, cards, rule)
  if (base.fights.length) return null
  const state = (change) => test(w, cards, { ...rule, ...change }).state,
    yes = (change) => state(change) === 'yes'
  const least = async (key, most) => {
    let lo = 1,
      hi = most
    const last = state({ [key]: most })
    if (last !== 'yes') return last === 'no' ? null : 'open'
    while (lo < hi) {
      await wait()
      const mid = (lo + hi) >> 1
      if (yes({ [key]: mid })) hi = mid
      else lo = mid + 1
    }
    return lo
  }
  const biggest = Math.max(...w.groups.map((g) => g.leaves.length))
  const below = []
  let unsure = false
  for (const b of [1, 2, null]) {
    await wait()
    const s = state({ below: b })
    if (s === 'yes') below.push(b)
    else if (s === 'open') unsure = true
  }
  return {
    /** The longest time for one level, in months, and the shortest plan, in months. */
    months: base.span ? (rule.years * 12) / base.span : Infinity,
    plan: base.span * rule.months,
    together: await least('together', Math.max(rule.together, biggest)),
    crew: await least('crew', w.caps.length),
    below,
    /** No proof for a rule about suppliers that is not in the list. */
    unsure,
    busy: rule.busy ? yes({ busy: 0 }) : true,
    /** Does a busy group work for these cards? */
    slow: [...base.floors.keys()].some((g) => isBusy(w, g, rule)),
  }
}
/** Capabilities that break the plan when their level of today is one level lower than the model says. */
export async function fragile(w, cards, rule, wait = breath) {
  const out = []
  for (const c of test(w, cards, rule).need.keys()) {
    await wait()
    const lower = Math.max(1, w.now[c] - 1)
    if (lower > w.now[c] - EPS) continue
    const now = [...w.now]
    now[c] = lower
    if (test({ ...w, now }, cards, rule).state !== 'yes') out.push(c)
  }
  return out
}
