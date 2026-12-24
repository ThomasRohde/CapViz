// The rules of Fifty million, without a page, so that a test can load them.
//
//   const land = createLand(atlas)                       the capabilities, their gaps, weights, prices and suppliers
//   const state = solve(land, rule, plan)                the maturity after a plan
//   const found = await best(land, rule, budget)         the best plan that the search finds
//   const many = await hundred(land, rule, budget, …)    the best plan for each of 100 rules
//
// A plan is a list with one amount of money for each capability. The order of the payments has no effect.
// All maturities here are on a scale from 1 to 5. `land.own(v)` gives the scale of the model again.

/** The rule at the start. Each number is an assumption, and the player can change it. */
export const RULE = {
  half: 3, // this much money closes half of the gap to the target
  loss: 0.3, // the part of the effect that is lost for each point that a supplier is below `strong`
  strong: 4, // a supplier at this maturity holds nothing back
  weight: 1, // 0: each capability counts the same. 1: importance counts. 2: importance counts two times
  size: 0, // 0: the same price for each capability. 1: the price follows the yearly cost
  mean: 0, // 0: the weakest supplier decides. 1: the mean of all suppliers decides
}
/** One hundred rules come from these limits. `half` is a factor on the price of the player. */
export const LIMITS = {
  half: [0.5, 2],
  loss: [0.1, 0.5],
  strong: [3.5, 4.5],
  weight: [0, 2],
  size: [0, 1],
  mean: [0, 1],
}
/** In this number of rules or more, a choice is good in nearly every rule. */
export const SURE = 90
/** In fewer rules than this, a choice is good in few rules. */
export const FEW = 10
/** The search gives money in this number of equal parts. */
export const PARTS = 50
/** The target of a capability when the model has no targets at all. */
export const GOAL = 4

/** What a model must have for this game. */
export function missing(atlas) {
  const n = atlas.leaves.filter((c) => five(atlas, 'maturity', c) !== undefined).length
  if (!n) return 'This game raises maturity, and this model has no maturity.'
  const land = createLand(atlas),
    open = land.caps.filter((c) => c.gap > 0).length
  if (open < 3)
    return `This game needs three or more capabilities below their target. This model has ${open || 'none'}.`
  return ''
}

/** The capabilities of a model, ready to calculate. */
export function createLand(atlas, { goal = GOAL } = {}) {
  const targets = !!measure(atlas, 'target'),
    ranks = atlas.leaves.some((c) => five(atlas, 'importance', c) !== undefined),
    costs = atlas.leaves.map((c) => value(atlas, 'cost', c)),
    paid = costs.filter((v) => v > 0),
    middle = paid.reduce((a, b) => a + b, 0) / (paid.length || 1),
    links = new Map(atlas.leaves.map((c) => [c.id, []]))
  const index = new Map(atlas.leaves.map((c, i) => [c.id, i]))
  for (const l of atlas.links) {
    const a = index.get(l.from.id),
      b = index.get(l.to.id)
    if (a !== undefined && b !== undefined && a !== b && !links.get(l.to.id).includes(a))
      links.get(l.to.id).push(a)
  }
  const caps = atlas.leaves.map((node, i) => {
    const start = five(atlas, 'maturity', node),
      target = targets ? five(atlas, 'target', node) : goal
    return {
      i,
      node,
      id: node.id,
      label: node.short || node.name,
      domain: node.domain,
      known: start !== undefined,
      start: start ?? 1,
      target: target ?? start ?? 1,
      aim: target !== undefined,
      gap: start === undefined || target === undefined ? 0 : Math.max(0, target - start),
      importance: five(atlas, 'importance', node) ?? (ranks ? 1 : 3),
      cost: costs[i] > 0 ? costs[i] / middle : 1,
      from: links.get(node.id),
      to: [],
    }
  })
  // A supplier without a maturity in the model holds nothing back, because nobody knows it.
  for (const c of caps) c.from = c.from.filter((s) => caps[s].known)
  for (const c of caps) for (const s of c.from) caps[s].to.push(c.i)
  // Two capabilities in two domains can have one name.
  const seen = new Map()
  for (const c of caps) seen.set(c.label, (seen.get(c.label) ?? 0) + 1)
  for (const c of caps)
    c.name = seen.get(c.label) > 1 && c.domain !== c.node ? `${c.label} (${c.domain.name})` : c.label
  const scale = measure(atlas, 'maturity'),
    [lo, hi] = scale?.domain ?? [1, 5]
  return {
    atlas,
    caps,
    targets,
    ranks,
    goal,
    priced: paid.length > 1,
    linked: caps.some((c) => c.gap > 0 && c.from.length),
    double: caps.some((c) => c.gap > 0 && c.from.length > 1),
    unit: measure(atlas, 'cost')?.unit ?? '',
    total: paid.reduce((a, b) => a + b, 0),
    scale: { lo, hi, unit: scale?.unit ?? '' },
    // The words of the model: one model says ‘maturity’ and ‘target’, another one says ‘performance’ and ‘ambition’.
    what: noun(scale, 'maturity'),
    aim: noun(measure(atlas, 'target'), 'target'),
    own: (v) => lo + ((v - 1) / 4) * (hi - lo),
  }
}

/** A budget to start with: 50, or a round number near 13% of the yearly cost when 50 is far away from that. */
export function budgetOf(land) {
  if (!land.total || (land.total > 160 && land.total < 2600)) return 50
  return nice(land.total * 0.13)
}
/** The nearest number from 1, 2, 5, 10, 20, 50 … */
export function nice(v) {
  const ten = 10 ** Math.floor(Math.log10(v))
  return [1, 2, 5, 10].map((k) => k * ten).reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a))
}

// ---- Values from any model ----

const measure = (atlas, role) =>
  [...atlas.measures.values()].find((m) => m.role === role && m.type === 'number')
function value(atlas, role, node) {
  const m = measure(atlas, role),
    v = m && atlas.value(m, node)
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}
/** The value on a scale from 1 to 5, because a model can also use percent. */
function five(atlas, role, node) {
  const v = value(atlas, role, node)
  if (v === undefined) return undefined
  const [lo, hi] = measure(atlas, role).domain
  return 1 + (4 * (Math.min(hi, Math.max(lo, v)) - lo)) / (hi - lo)
}

// ---- One rule on one model ----

const kept = new WeakMap()
/** The numbers of a model under one rule. */
function field(land, rule) {
  const key = Object.keys(RULE)
    .map((k) => rule[k])
    .join()
  let all = kept.get(land)
  if (!all) kept.set(land, (all = new Map()))
  if (!all.has(key)) {
    if (all.size > 150) all.clear()
    const { caps } = land,
      weights = caps.map((c) => (c.known ? c.importance ** rule.weight : 0)),
      sum = weights.reduce((a, b) => a + b, 0)
    all.set(key, {
      n: caps.length,
      start: Float64Array.from(caps, (c) => c.start),
      gap: Float64Array.from(caps, (c) => c.gap),
      price: Float64Array.from(caps, (c) => 1 / (rule.half * c.cost ** rule.size)),
      weight: Float64Array.from(weights, (w) => w / sum),
      from: caps.map((c) => c.from),
      to: caps.map((c) => c.to.filter((t) => caps[t].gap > 0)),
      loss: rule.loss,
      strong: rule.strong,
      mean: rule.mean >= 0.5,
    })
  }
  return all.get(key)
}
/** The part of the effect that stays when these are the suppliers. */
function holdOf(f, i, now) {
  const from = f.from[i]
  if (!from.length) return 1
  let low = f.strong,
    sum = 0
  for (const s of from) {
    const v = now[s] < f.strong ? now[s] : f.strong
    sum += v
    if (v < low) low = v
  }
  return Math.max(0, 1 - f.loss * (f.strong - (f.mean ? sum / from.length : low)))
}
const pushOf = (f, i, amount) => f.gap[i] * (1 - 2 ** (-amount * f.price[i]))

/**
 * The state after a plan: `now` (maturity), `hold` (the part of the effect that stays), `score` (the mean maturity,
 * with weights) and `lost` (the money without effect).
 */
export function solve(land, rule, plan) {
  const f = field(land, rule),
    { now, hold } = settle(f, plan)
  let score = 0,
    lost = 0
  for (let i = 0; i < f.n; i++) {
    score += now[i] * f.weight[i]
    lost += plan[i] * (f.gap[i] > 0 ? 1 - hold[i] : 1)
  }
  return { now, hold, score, lost }
}
/** Suppliers can stand in a ring. So start low, and repeat until nothing rises. */
function settle(f, plan) {
  const now = Float64Array.from(f.start),
    hold = new Float64Array(f.n),
    push = Float64Array.from(plan, (v, i) => pushOf(f, i, v))
  for (let turn = 0, moved = 1; turn < 200 && moved > 1e-9; turn++) {
    moved = 0
    for (let i = 0; i < f.n; i++) {
      hold[i] = holdOf(f, i, now)
      const next = f.start[i] + push[i] * hold[i]
      if (next - now[i] > moved) moved = next - now[i]
      now[i] = next
    }
  }
  return { now, hold, push }
}
/** The suppliers that hold a capability back now: the weakest ones, or all weak ones when the mean decides. */
export function weakest(land, rule, now, i) {
  const from = land.caps[i].from.filter((s) => now[s] < rule.strong - 0.005)
  if (rule.mean >= 0.5) return from.sort((a, b) => now[a] - now[b])
  const low = Math.min(...from.map((s) => now[s]))
  return from.filter((s) => now[s] < low + 0.005)
}

// ---- The search ----

/** Let the page draw. A long search calls this often, and it rests only when 20 ms are gone. */
let rested = 0
export const breath = () =>
  performance.now() - rested < 20
    ? undefined
    : new Promise((r) =>
        setTimeout(() => {
          rested = performance.now()
          r()
        }, 0),
      )

/** A plan in equal parts, with a fast way to see what one change does. */
class Trial {
  constructor(f, part, units) {
    this.f = f
    this.part = part
    this.units = units
    this.update()
  }
  update() {
    const plan = Float64Array.from(this.units, (u) => u * this.part)
    Object.assign(this, settle(this.f, plan))
    this.score = 0
    for (let i = 0; i < this.f.n; i++) this.score += this.now[i] * this.f.weight[i]
  }
  /** The gain from some changes at once: [i, units, i, units …]. Nothing stays changed. */
  gain(...moves) {
    const { f, now, push } = this,
      old = [],
      pushed = [],
      queue = []
    for (let m = 0; m < moves.length; m += 2) {
      const i = moves[m]
      pushed.push(i, push[i])
      push[i] = pushOf(f, i, (this.units[i] + moves[m + 1]) * this.part)
      queue.push(i)
    }
    let gain = 0
    for (let q = 0; q < queue.length && q < 4000; q++) {
      const i = queue[q],
        next = f.start[i] + push[i] * holdOf(f, i, now),
        rise = next - now[i]
      if (rise < 1e-10 && rise > -1e-10) continue
      gain += rise * f.weight[i]
      old.push(i, now[i])
      now[i] = next
      for (const t of f.to[i]) if (push[t] > 0) queue.push(t)
    }
    for (let k = old.length - 2; k >= 0; k -= 2) now[old[k]] = old[k + 1]
    for (let k = pushed.length - 2; k >= 0; k -= 2) push[pushed[k]] = pushed[k + 1]
    return gain
  }
  add(...moves) {
    for (let m = 0; m < moves.length; m += 2) this.units[moves[m]] += moves[m + 1]
    this.update()
  }
}

/** Give the money part by part, each time to the change that adds the most for one part. */
async function grow(t, parts, pairs, wait) {
  const { f } = t
  while (parts > 0) {
    let top = 0,
      move = null
    for (let i = 0; i < f.n; i++) {
      if (!f.gap[i]) continue
      const one = t.gain(i, 1)
      if (one > top) [top, move] = [one, [i, 1]]
      // A supplier often pays back only together with the capability that needs it.
      if (pairs && parts > 1)
        for (const s of f.from[i])
          if (f.gap[s] && t.now[s] < f.strong)
            for (const [a, b] of [
              [1, 1],
              [2, 1],
              [1, 2],
              [2, 2],
              [3, 2],
              [2, 3],
              [4, 3],
            ]) {
              if (a + b > parts) continue
              const both = t.gain(s, a, i, b) / (a + b)
              if (both > top) [top, move] = [both, [s, a, i, b]]
            }
    }
    if (!move) break
    t.add(...move)
    for (let m = 1; m < move.length; m += 2) parts -= move[m]
    await wait()
  }
}
/** Move money from one capability to another as long as this helps. */
async function polish(t, wait) {
  const { f } = t
  for (let round = 0; round < 60; round++) {
    let top = 1e-9,
      move = null
    const paid = []
    for (let i = 0; i < f.n; i++) if (t.units[i] > 0) paid.push(i)
    for (const a of paid) {
      for (const k of new Set([1, 2, 4, t.units[a]])) {
        if (k > t.units[a]) continue
        for (let b = 0; b < f.n; b++) {
          if (b === a || !f.gap[b]) continue
          const v = t.gain(a, -k, b, k)
          if (v > top) [top, move] = [v, [a, -k, b, k]]
          if (k > 1)
            for (const s of f.from[b])
              if (s !== a && f.gap[s] && t.now[s] < f.strong)
                for (let x = 1; x < k; x++) {
                  const w = t.gain(a, -k, b, k - x, s, x)
                  if (w > top) [top, move] = [w, [a, -k, b, k - x, s, x]]
                }
        }
      }
      await wait()
    }
    if (!move) return
    const before = t.score
    t.add(...move)
    if (t.score > before + 1e-10) continue
    for (let m = 1; m < move.length; m += 2) move[m] = -move[m]
    t.add(...move)
    return
  }
}
/**
 * The same, but faster: see what each capability loses and wins alone, and then try only the pairs that look best.
 * `trials` can be more than one rule. Then the mean of all rules must rise. `scale` has the size of one gain in each.
 */
async function swap(trials, wait, scale = [1]) {
  const [{ f, units }] = trials,
    open = []
  for (let i = 0; i < f.n; i++) if (f.gap[i]) open.push(i)
  const gain = (...m) => {
    let sum = 0
    for (let j = 0; j < trials.length; j++) sum += trials[j].gain(...m) * scale[j]
    return sum
  }
  for (let round = 0; round < 80; round++) {
    const pairs = []
    for (const k of [1, 2, 3]) {
      const plus = []
      for (const b of open) {
        plus.push(gain(b, k))
        if (trials.length > 9) await wait()
      }
      for (const a of open) {
        if (units[a] < k) continue
        const minus = gain(a, -k)
        open.forEach((b, j) => a !== b && pairs.push([minus + plus[j], a, -k, b, k]))
      }
      await wait()
    }
    pairs.sort((x, y) => y[0] - x[0])
    let top = 1e-9 * trials.length,
      move = null
    for (const [, ...m] of pairs.slice(0, 24)) {
      const v = gain(...m)
      if (v > top) [top, move] = [v, m]
    }
    if (!move) return
    for (const t of trials) t.add(...move)
    await wait()
  }
}
/** The best plan that the search finds: { plan, score }. It is a search, not a proof. `deep` tries more, and takes longer. */
export async function best(land, rule, budget, { parts = PARTS, wait = breath, deep = true } = {}) {
  const f = field(land, rule),
    part = budget / parts
  let top = null
  for (const pairs of deep && land.linked ? [false, true] : [false]) {
    const t = new Trial(f, part, new Int32Array(f.n))
    await grow(t, parts, pairs, wait)
    await (deep ? polish(t, wait) : swap([t], wait))
    if (!top || t.score > top.score + 1e-12) top = t
  }
  return { plan: Array.from(top.units, (u) => u * part), score: top.score }
}

// ---- One hundred rules ----

/** Rules between the limits. For each number, the range has as many equal steps as there are rules, and each step comes one time. */
export function draw(rule, count = 100, seed = 1897) {
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const steps = (k) => {
    const all = Array.from({ length: count }, (_, i) => (i + 0.5) / count)
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(chance() * (i + 1))
      ;[all[i], all[j]] = [all[j], all[i]]
    }
    const [lo, hi] = LIMITS[k]
    if (k === 'half') return all.map((v) => rule.half * lo * (hi / lo) ** v)
    if (k === 'mean') return all.map((v) => (v < 0.5 ? 0 : 1))
    return all.map((v) => lo + (hi - lo) * v)
  }
  const lists = Object.keys(LIMITS).map((k) => [k, steps(k)])
  return Array.from({ length: count }, (_, i) => Object.fromEntries(lists.map(([k, all]) => [k, all[i]])))
}

/** The best plan for each rule. `each(i, plan)` gets every plan when it is ready. */
export async function hundred(
  land,
  rule,
  budget,
  { each = () => {}, wait = breath, stop = () => false, count = 100 } = {},
) {
  const rules = draw(rule, count),
    none = land.caps.map(() => 0),
    all = []
  for (const [i, r] of rules.entries()) {
    const found = await best(land, r, budget, { deep: false, wait })
    if (stop()) return null
    all.push({ rule: r, ...found, start: solve(land, r, none).score })
    await each(i, found.plan)
  }
  return { rule, budget, all, facts: land.caps.map((c) => factOf(land, all, rule, budget, c.i)) }
}
/** The numbers of the rule that have an effect in this model. */
export const keysOf = (land) =>
  Object.keys(LIMITS).filter(
    (k) =>
      k === 'half' ||
      (k === 'weight'
        ? land.ranks
        : k === 'size'
          ? land.priced
          : land.linked && (k !== 'mean' || land.double)),
  )
/** Where a value is between its limits: 0 to 1. */
function place(rule, base, k) {
  const [lo, hi] = LIMITS[k]
  return k === 'half'
    ? Math.log(rule.half / base.half / lo) / Math.log(hi / lo)
    : (rule[k] - lo) / (hi - lo)
}
/** What the rules say about one capability: in how many rules it gets money, how much, and what this depends on. */
function factOf(land, all, base, budget, i) {
  const least = budget / PARTS / 2,
    paid = all.filter((a) => a.plan[i] > least),
    rest = all.filter((a) => a.plan[i] <= least),
    sums = paid.map((a) => a.plan[i]).sort((a, b) => a - b),
    at = (q) => sums[Math.min(sums.length - 1, Math.floor(q * sums.length))] ?? 0,
    fact = { i, times: paid.length, low: at(0.1), middle: at(0.5), high: at(0.9), why: null }
  if (paid.length < FEW || paid.length >= SURE) return fact
  // The number in the rule that separates the rules with money best from the rules without money.
  const mean = (list, k) => list.reduce((s, a) => s + place(a.rule, base, k), 0) / list.length
  for (const key of keysOf(land)) {
    const gap = mean(paid, key) - mean(rest, key),
      // How many times larger than chance: the values are equally spread between 0 and 1, and `mean` is 0 or 1.
      sure = Math.abs(gap) / ((key === 'mean' ? 0.5 : 0.289) * Math.sqrt(1 / paid.length + 1 / rest.length))
    if (sure > 3.5 && (!fact.why || sure > fact.why.sure)) fact.why = { key, gap, sure }
  }
  return fact
}
/** The part of the best gain that a plan reaches in each rule. */
export const shares = (land, many, plan) =>
  many.all.map((a) =>
    a.score - a.start < 1e-9 ? 1 : (solve(land, a.rule, plan).score - a.start) / (a.score - a.start),
  )
export const average = (list) => list.reduce((a, b) => a + b, 0) / list.length
/**
 * The steady plan: the plan with the highest mean share of the best gain over all rules that the search finds.
 * It starts from the best of the 100 plans, and then moves money as long as the mean rises.
 */
export async function steady(land, many, { wait = breath } = {}) {
  const part = many.budget / PARTS
  let top = null
  for (const a of many.all) {
    const mean = average(shares(land, many, a.plan))
    if (!top || mean > top.mean) top = { plan: a.plan, mean }
    await wait()
  }
  const units = Int32Array.from(top.plan, (v) => Math.round(v / part)),
    real = many.all.filter((a) => a.score - a.start > 1e-9),
    trials = real.map((a) => new Trial(field(land, a.rule), part, units.slice()))
  if (trials.length)
    await swap(
      trials,
      wait,
      real.map((a) => 1 / (a.score - a.start)),
    )
  const plan = trials.length ? Array.from(trials[0].units, (u) => u * part) : top.plan
  return { plan, shares: shares(land, many, plan) }
}

// ---- Another budget ----

/** The rules as trials with one plan, and the size of one gain in each. */
function trialsOf(land, many, plan) {
  const part = many.budget / PARTS,
    real = many.all.filter((a) => a.score - a.start > 1e-9)
  return {
    trials: real.map(
      (a) =>
        new Trial(
          field(land, a.rule),
          part,
          Float64Array.from(plan, (v) => v / part),
        ),
    ),
    scale: real.map((a) => 1 / (a.score - a.start) / real.length),
  }
}
/**
 * What to take from a plan (`amount` below 0) or to add to it, so that the mean of the 100 rules stays as high as possible.
 * Returns { moves: [{ i, amount }], before, after }, with the mean share of the best gain before and after.
 */
export function change(land, many, plan, amount) {
  const { trials, scale } = trialsOf(land, many, plan),
    part = many.budget / PARTS,
    sign = Math.sign(amount),
    sums = new Map()
  let left = Math.abs(amount) / part,
    moved = 0
  while (left > 1e-6) {
    let top = -Infinity,
      move = null
    for (let i = 0; i < land.caps.length; i++) {
      const has = trials[0].units[i],
        k = Math.min(left, 1, sign < 0 ? has : 1)
      if (k < 1e-6 || (sign > 0 && !land.caps[i].gap)) continue
      const v = trials.reduce((s, t, j) => s + t.gain(i, sign * k) * scale[j], 0) / k
      if (v > top + 1e-12) [top, move] = [v, [i, sign * k]]
    }
    if (!move) break
    for (const t of trials) t.add(...move)
    moved += top * Math.abs(move[1])
    left -= Math.abs(move[1])
    sums.set(move[0], (sums.get(move[0]) ?? 0) + move[1] * part)
  }
  return {
    moves: [...sums]
      .map(([i, v]) => ({ i, amount: v }))
      .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount) || a.i - b.i),
    gain: moved,
  }
}
/** The capabilities that a weak supplier holds back: how many of them does this one hold back today, before any money? */
export function heldBy(land, rule, now, i) {
  return land.caps[i].to.filter((t) => land.caps[t].gap > 0 && weakest(land, rule, now, t).includes(i))
}

// ---- Words ----

const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
/** The name of a measure inside a sentence. A long or strange name does not fit there. */
function noun(measure, other) {
  const label = measure?.label ?? ''
  return /^[\p{L} -]{3,18}$/u.test(label)
    ? label.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase())
    : other
}
/** Money and maturity in the words of the model. */
export function words(land, budget) {
  const digits = budget >= 1000 ? 0 : budget >= 20 ? 1 : budget >= 2 ? 2 : 3,
    { lo, hi, unit } = land.scale,
    wide = hi - lo > 10,
    percent = unit === '%' ? '%' : ''
  /** 6 or 6.5 */
  const num = (v) => (+v.toFixed(digits)).toLocaleString('en-GB', { maximumFractionDigits: digits })
  const w = {
    digits,
    num,
    what: land.what,
    aim: land.aim,
    /** ‘maturity 4’, but ‘64%’ */
    at: (v, d) => `${percent ? '' : `${land.what} `}${w.level(v, d)}`,
    /** 6.5 million euro */
    cash: (v) =>
      land.unit
        ? `${num(v)} ${land.unit}`
        : count(num(v), 'unit of money', 'units of money').replace(/^1 units/, '1 unit'),
    /** A maturity in the scale of the model: 2.8, or 64% */
    level: (v, d = wide ? 0 : 1) => `${+land.own(v).toFixed(d)}${percent}`,
    /** The mean maturity needs one more digit, because it moves slowly. */
    mean: (v) => `${land.own(v).toFixed(wide ? 1 : 2)}${percent}`,
    /** Some mean maturities next to each other, with enough digits to see a real difference. */
    means(...all) {
      const own = all.map(land.own),
        write = (d) => own.map((v) => v.toFixed(d) + percent),
        clear = (texts) =>
          own.every((v, i) =>
            own.every((u, j) => Math.abs(u - v) < 1e-4 * (hi - lo) || texts[i] !== texts[j]),
          )
      return [wide ? 1 : 2, wide ? 2 : 3].map(write).find(clear) ?? write(wide ? 2 : 3)
    },
    /** One of the four steps between 1 and 5. */
    step: wide
      ? `${+((hi - lo) / 4).toFixed(1)} points`
      : hi - lo === 4
        ? 'point'
        : `${+((hi - lo) / 4).toFixed(2)} points`,
  }
  return w
}
/** The rule in full sentences. Each one is an assumption. */
export function ruleText(land, rule, budget) {
  const w = words(land, budget),
    all = [
      `${w.cash(rule.half)} ${/^1( |$)/.test(w.num(rule.half)) ? 'closes' : 'close'} half of the gap to the ${w.aim}, and the same amount again closes half of the rest.`,
    ]
  if (land.priced && rule.size)
    all.push(
      'This is the price for a capability with a mean yearly cost. The price of the others follows their cost.',
    )
  if (land.linked)
    all.push(
      rule.loss
        ? `For each ${w.step} that ${rule.mean ? 'the suppliers of a capability are, as a mean,' : 'the weakest supplier of a capability is'} below ${w.at(rule.strong)}, its money loses ${Math.round(rule.loss * 100)}% of the effect.`
        : 'A weak supplier wastes no money.',
    )
  all.push(
    !land.ranks || !rule.weight
      ? `In the mean ${w.what}, each capability counts the same.`
      : rule.weight === 1
        ? `In the mean ${w.what}, a capability counts by its importance.`
        : `In the mean ${w.what}, a capability counts by the square of its importance.`,
  )
  if (!land.targets)
    all.push(`The model has no targets, so the page uses ${w.level(land.goal)} for each capability.`)
  return all
}
/** The ranges of the 100 rules in one sentence. */
export function rangeText(land, rule, budget) {
  const w = words(land, budget),
    keys = keysOf(land),
    pick = {
      half: `the price of half a gap (${w.num(rule.half * LIMITS.half[0])} to ${w.cash(rule.half * LIMITS.half[1])})`,
      loss: `the loss for each ${w.step} (${LIMITS.loss.map((v) => v * 100).join('% to ')}%)`,
      strong: `the ${w.what} of a strong supplier (${LIMITS.strong.map((v) => w.level(v)).join(' to ')})`,
      weight: 'how much importance counts (not at all, to its square)',
      size: 'the price of a large capability (the same as others, to as much more as its yearly cost)',
      mean: 'the suppliers that count (the weakest, or all)',
    }
  return `The 100 rules change ${keys.length > 1 ? `${keys.length} numbers at the same time` : 'one number'}: ${list(keys.map((k) => pick[k]))}.`
}
/** When a capability gets money more often. */
export function whenText(why) {
  if (!why) return ''
  const [high, low] = {
    half: ['when improvement is expensive', 'when improvement is cheap'],
    loss: ['when weak suppliers waste more', 'when weak suppliers waste less'],
    strong: ['when suppliers must be stronger', 'when suppliers can be weaker'],
    weight: ['when importance counts more', 'when importance counts less'],
    size: ['when the price follows the cost', 'when all have the same price'],
    mean: ['when all suppliers count', 'when only the weakest supplier counts'],
  }[why.key]
  return why.gap > 0 ? high : low
}
/** Why a capability gets money, or why it does not. `now` is the maturity before any money. */
export function reasonText(land, rule, budget, now, i, times) {
  const c = land.caps[i],
    w = words(land, budget)
  if (!c.known) return `The model has no ${w.what} for it.`
  if (!c.aim) return `The model has no ${w.aim} for it.`
  if (!c.gap) return `It is ${c.start > c.target ? 'above' : 'at'} its ${w.aim}.`
  const held = heldBy(land, rule, now, i).length,
    weak = weakest(land, rule, now, i),
    gap = c.gap >= 1.5 ? 'Its gap is large' : c.gap < 1 ? 'Its gap is small' : `It is below its ${w.aim}`
  if (times >= FEW)
    return held
      ? `It holds back ${count(held, 'other')}.`
      : `${gap}${land.ranks && c.importance >= 4 ? `, ${c.gap < 1 ? 'but' : 'and'} it is important` : ''}.`
  if (weak.length && land.linked)
    return `Its supplier ${land.caps[weak[0]].name} is weak (${w.level(now[weak[0]])}).`
  if (land.ranks && c.importance < 3) return 'Its importance is low.'
  return c.gap < 1 ? 'Its gap is small.' : 'Other capabilities give more for the same money.'
}
/** Up to three subjects for the meeting: where the plan and the rules do not agree. */
export function talks(land, many, plan, calm) {
  const { budget, facts } = many,
    part = budget / PARTS,
    w = words(land, budget),
    name = (i) => land.caps[i].name,
    has = (i) => plan[i] >= part / 2,
    out = []
  const absent = facts
      .filter((f) => f.times >= SURE && !has(f.i))
      .sort((a, b) => b.times - a.times || b.middle - a.middle),
    alone = facts.filter((f) => f.times < FEW && has(f.i)).sort((a, b) => plan[b.i] - plan[a.i]),
    much = facts
      .filter((f) => f.times >= FEW && plan[f.i] > f.high + 2 * part - 1e-9)
      .sort((a, b) => plan[b.i] - b.high - (plan[a.i] - a.high)),
    open = facts
      .filter((f) => f.why && f.times >= 30 && f.times <= 80 && (has(f.i) || calm[f.i] >= part / 2))
      .sort(
        (a, b) =>
          Math.max(plan[b.i], calm[b.i]) - Math.max(plan[a.i], calm[a.i]) ||
          Math.abs(a.times - 50) - Math.abs(b.times - 50),
      )
  if (absent.length) {
    const f = absent[0],
      more = absent.length - 1
    out.push(
      `Why does ${name(f.i)} get no money? ${f.times} of 100 rules give it money${more ? `. The same question is true for ${more > 3 ? `${more} others` : list(absent.slice(1).map((x) => name(x.i)))}` : ''}.`,
    )
  }
  if (alone.length) {
    const f = alone[0]
    out.push(
      `Why does ${name(f.i)} get ${w.cash(plan[f.i])}? ${f.times ? (f.times === 1 ? 'Only one of 100 rules gives' : `Only ${f.times} of 100 rules give`) : 'No rule gives'} it money.`,
    )
  }
  if (much.length) {
    const f = much[0]
    out.push(
      `Does ${name(f.i)} need ${w.cash(plan[f.i])}? Nine of ten rules that give it money give ${w.num(f.high)} or less.`,
    )
  }
  if (open.length && out.length < 3) {
    const f = open[0]
    out.push(
      `${name(f.i)} depends on the rule: ${f.times} of 100 rules give it money, more often ${whenText(f.why)}. Agree on this number of the rule first.`,
    )
  }
  return out.slice(0, 3)
}
/** Some moves of money as a sentence part: "2 million euro from A, and 1 million euro each from B and C". */
export function moveText(land, budget, moves) {
  const w = words(land, budget),
    same = new Map()
  for (const m of moves) {
    const k = w.num(Math.abs(m.amount))
    if (k !== '0') same.set(k, [...(same.get(k) ?? []), m])
  }
  const verb = moves[0]?.amount < 0 ? 'from' : 'to'
  return [...same.values()]
    .map(
      (g) =>
        `${w.cash(Math.abs(g[0].amount))} ${g.length > 1 ? 'each ' : ''}${verb} ${list(g.map((m) => land.caps[m.i].name))}`,
    )
    .join('; ')
}
