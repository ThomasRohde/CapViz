// Head to head: the rules without the page, so that a test can load them.
//
// A choice is [a, b, r]: r = 1 when a wins, 0 when b wins, and 0.5 when the player calls them equal.
// Each thing in the set has a hidden strength. A player chooses the stronger one, and sometimes slips or wavers.
// `fit` finds the orders that go with the choices. It gives a range of places, because a few choices never fix one order.

/** The page calls something sure when this part of the possible orders agrees. */
export const SURE = 0.8
/** A split between two people needs a little more, because the page looks for it between many people. */
export const SPLIT = 0.85
/** Players differ: for one, all things are nearly equal, and for the next one, the differences are large. Each case is as likely before the first choice. */
const SPREADS = [0.25, 0.5, 1, 2, 4]
/** The tries reach a little wider than the best guess. The weights correct this, and in a large set only by half, so that no single try counts for many. */
const WIDE = 1.1

/** Random numbers that are the same in each run. */
export function seeded(s) {
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const normal = (dice) => Math.sqrt(-2 * Math.log(1 - dice())) * Math.cos(2 * Math.PI * dice())
/** The chance that a difference d in strength wins one choice. */
export const chance = (d) => 1 / (1 + Math.exp(-d))
const soft = (x) => (x > 30 ? x : Math.log1p(Math.exp(x)))

/** The best strengths for one spread, and the triangle L of their precision (L times its mirror). */
function peak(k, plays, spread) {
  const s = new Float64Array(k),
    g = new Float64Array(k),
    h = new Float64Array(k * k),
    x = new Float64Array(k),
    prior = 1 / spread ** 2
  for (let round = 0; ; round++) {
    h.fill(0)
    for (let i = 0; i < k; i++) {
      g[i] = -s[i] * prior
      h[i * k + i] = prior
    }
    for (const [a, b, r] of plays) {
      const p = chance(s[a] - s[b]),
        w = p * (1 - p)
      g[a] += r - p
      g[b] -= r - p
      h[a * k + a] += w
      h[b * k + b] += w
      if (a > b) h[a * k + b] -= w
      else h[b * k + a] -= w
    }
    for (let i = 0; i < k; i++)
      for (let j = 0; j <= i; j++) {
        let v = h[i * k + j]
        for (let m = 0; m < j; m++) v -= h[i * k + m] * h[j * k + m]
        h[i * k + j] = i === j ? Math.sqrt(v) : v / h[j * k + j]
      }
    for (let i = 0; i < k; i++) {
      let v = g[i]
      for (let m = 0; m < i; m++) v -= h[i * k + m] * x[m]
      x[i] = v / h[i * k + i]
    }
    back(k, h, x)
    let step = 0
    for (let i = 0; i < k; i++) step = Math.max(step, Math.abs(x[i]))
    if (step < 1e-3 || round > 30) return { s, h }
    const cut = Math.min(1, 3 / step)
    for (let i = 0; i < k; i++) s[i] += x[i] * cut
  }
}
/** Solve (mirror of L) y = x, in place. */
function back(k, L, x) {
  for (let i = k - 1; i >= 0; i--) {
    let v = x[i]
    for (let m = i + 1; m < k; m++) v -= L[m * k + i] * x[m]
    x[i] = v / L[i * k + i]
  }
}

/**
 * The orders that go with the choices, for n things.
 * order: the things from first to last. place: the place of each thing, from 1. range: for each thing, the shortest
 * row of places that holds it in at least 80% of the possible orders. above[i * n + j]: the part of the orders with i before j.
 * right: the part of all pairs that is probably in the right order.
 */
export function fit(n, choices, { seed = 1, size = n > 100 ? 300 : n > 40 ? 600 : 1000 } = {}) {
  const met = [...new Set(choices.flatMap(([a, b]) => [a, b]))],
    k = met.length,
    at = new Map(met.map((c, i) => [c, i]))
  const plays = choices.map(([a, b, r]) => [at.get(a), at.get(b), r]),
    dice = seeded(seed)
  const each = size / 2,
    tries = SPREADS.length * each,
    all = new Float64Array(tries * n),
    weight = new Float64Array(tries),
    z = new Float64Array(k)
  const like = (strength) =>
    plays.reduce((sum, [a, b, r]) => {
      const v = strength(a) - strength(b)
      return sum - r * soft(-v) - (1 - r) * soft(v)
    }, 0)
  let t = 0
  for (const spread of SPREADS) {
    const { s, h } = peak(k, plays, spread)
    // How well this spread fits the choices: the height of the peak times its width.
    let fits = like((i) => s[i])
    for (let i = 0; i < k; i++) fits -= Math.log(h[i * k + i] * spread) + (s[i] / spread) ** 2 / 2
    const from = t,
      skew = new Float64Array(each)
    for (let d = 0; d < each; d++, t++) {
      const row = all.subarray(t * n, t * n + n)
      for (let c = 0; c < n; c++) row[c] = normal(dice) * spread
      let q = 0
      for (let i = 0; i < k; i++) {
        z[i] = (row[met[i]] / spread) * WIDE
        q += (z[i] / WIDE) ** 2 / 2
      }
      back(k, h, z)
      for (let i = 0; i < k; i++) {
        const v = s[i] + z[i]
        row[met[i]] = v
        q -= (v / spread) ** 2 / 2
      }
      skew[d] = q + like((i) => row[met[i]])
    }
    const soften = k > 16 ? 0.5 : 1,
      top = skew.reduce((a, b) => Math.max(a, b), -Infinity),
      w = skew.map((v) => Math.exp((v - top) * soften))
    const sum = w.reduce((a, b) => a + b, 0)
    for (let d = 0; d < each; d++) weight[from + d] = fits + Math.log(w[d] / sum)
  }
  // Take `size` of the tries, each one as often as its weight says, and put them in a random row.
  const top = weight.reduce((a, b) => Math.max(a, b), -Infinity)
  let sum = 0
  for (let i = 0; i < tries; i++) sum += weight[i] = Math.exp(weight[i] - top)
  const taken = [],
    start = dice()
  for (let i = 0, run = 0; i < tries; i++) {
    run += (weight[i] / sum) * size
    while (taken.length < size && taken.length + start < run) taken.push(i)
  }
  while (taken.length < size) taken.push(taken.at(-1) ?? 0)
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(dice() * (i + 1))
    ;[taken[i], taken[j]] = [taken[j], taken[i]]
  }
  const strength = new Float64Array(size * n),
    places = new Uint16Array(size * n),
    ids = Array.from({ length: n }, (_, i) => i)
  taken.forEach((from, d) => {
    const row = all.subarray(from * n, from * n + n)
    strength.set(row, d * n)
    ids.sort((a, b) => row[b] - row[a])
    for (let p = 0; p < n; p++) places[d * n + ids[p]] = p + 1
  })
  return { n, choices, strength, ...orderOf(n, places, size, at) }
}
/** One order and its ranges, from many possible orders. */
function orderOf(n, places, size, met) {
  const mean = new Float64Array(n),
    above = new Float32Array(n * n)
  for (let d = 0; d < size; d++) {
    const row = places.subarray(d * n, d * n + n)
    for (let i = 0; i < n; i++) {
      mean[i] += row[i] / size
      for (let j = i + 1; j < n; j++) if (row[i] < row[j]) above[i * n + j]++
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      above[i * n + j] /= size
      above[j * n + i] = 1 - above[i * n + j]
    }
  // Without a choice, a thing stands in the middle, and not where the random numbers put it.
  if (met) for (let i = 0; i < n; i++) if (!met.has(i)) mean[i] = (n + 1) / 2
  const order = [...mean.keys()].sort((a, b) => mean[a] - mean[b] || a - b),
    place = Array(n)
  order.forEach((c, p) => {
    place[c] = p + 1
  })
  const seen = new Uint32Array((n + 1) * n)
  for (let d = 0; d < size; d++) for (let c = 0; c < n; c++) seen[c * (n + 1) + places[d * n + c]]++
  const range = place.map((own, c) => {
    let best = [1, n],
      much = 0
    for (let lo = 1, hi = 0, sum = 0; lo <= n; lo++) {
      while (hi < n && sum < SURE * size) sum += seen[c * (n + 1) + ++hi]
      if (sum < SURE * size) break
      if (hi - lo < best[1] - best[0] || (hi - lo === best[1] - best[0] && sum > much)) {
        best = [lo, hi]
        much = sum
      }
      sum -= seen[c * (n + 1) + lo]
    }
    return [Math.min(best[0], own), Math.max(best[1], own)]
  })
  let right = 0
  for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) right += above[order[p] * n + order[q]]
  return { places, size, mean, above, order, place, range, right: n > 1 ? right / ((n * (n - 1)) / 2) : 1 }
}

/** The pair whose answer tells the most about the order: the player's answer is open, but the page would learn from it. */
export function nextPair(now, dice = Math.random) {
  const { n, choices, strength, size } = now,
    pairs = (n * (n - 1)) / 2,
    key = (a, b) => Math.min(a, b) * n + Math.max(a, b)
  const asked = new Set(choices.map(([a, b]) => key(a, b))),
    again = asked.size >= pairs,
    last = choices.at(-1) ?? []
  let some = []
  if (pairs <= 300) {
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) some.push([a, b])
  } else
    while (some.length < 300) {
      const a = Math.floor(dice() * n),
        b = Math.floor(dice() * n)
      if (a !== b) some.push([a, b])
    }
  if (!again) some = some.filter(([a, b]) => !asked.has(key(a, b)))
  if (!some.length)
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (!asked.has(key(a, b))) some.push([a, b])
  let best = -1,
    pair = some[0]
  // In a large set, the first places matter most: a pair counts more when its two things can still be in the first quarter.
  const hope =
    n > MOST &&
    Float64Array.from({ length: n }, (_, i) => {
      let k = 0
      for (let d = 0; d < size; d++) k += +(now.places[d * n + i] <= n / 4)
      return k / size
    })
  const look = Math.min(size, 300),
    unsure = (p) => (p <= 0 || p >= 1 ? 0 : -p * Math.log(p) - (1 - p) * Math.log(1 - p))
  for (const [a, b] of some) {
    let mean = 0,
      noise = 0
    for (let d = 0; d < look; d++) {
      const p = chance(strength[d * n + a] - strength[d * n + b])
      mean += p
      noise += unsure(p)
    }
    let score = (unsure(mean / look) - noise / look) * (1 + dice() * 0.05)
    if (hope) score *= hope[a] + hope[b]
    if (last.includes(a) || last.includes(b)) score *= 0.6 // give a name some rest
    if (score > best) {
      best = score
      pair = [a, b]
    }
  }
  return dice() < 0.5 ? pair : [pair[1], pair[0]]
}

/** How many choices the page asks for. More are always possible, until all pairs had their turn. */
export const goalFor = (n) => Math.min((n * (n - 1)) / 2, 2 * n, 60)

/** The shortest circle in the choices, such as A over B, B over C and C over A. No order can hold it. */
export function circle(choices) {
  const wins = new Map()
  for (const [a, b, r] of choices)
    if (r !== 0.5) {
      const [w, l] = r ? [a, b] : [b, a]
      wins.set(w, new Set(wins.get(w)).add(l))
    }
  let best = null
  for (const from of wins.keys()) {
    const trails = [[from]],
      seen = new Set()
    for (const trail of trails) {
      if (best && trail.length >= best.length) break
      for (const c of wins.get(trail.at(-1)) ?? []) {
        if (c === from) {
          best = trail
          break
        }
        if (!seen.has(c)) {
          seen.add(c)
          trails.push([...trail, c])
        }
      }
    }
  }
  return best
}

// ---- Several people ----

/** The shared order: each person counts the same. A thing is first when the mean of its places is the smallest. */
export function share(fits) {
  const { n } = fits[0],
    size = Math.min(...fits.map((f) => f.size)),
    places = new Uint16Array(size * n),
    ids = Array.from({ length: n }, (_, i) => i),
    sum = new Float64Array(n)
  for (let d = 0; d < size; d++) {
    sum.fill(0)
    for (const f of fits)
      for (let i = 0; i < n; i++)
        sum[i] += f.places[d * n + i] - Math.max(-50, Math.min(50, f.strength[d * n + i])) * 1e-4
    ids.sort((a, b) => sum[a] - sum[b])
    for (let p = 0; p < n; p++) places[d * n + ids[p]] = p + 1
  }
  return { n, ...orderOf(n, places, size) }
}
/** Two people split over a thing when their places are this far apart: a quarter of all places, and at least two. */
export const apart = (n) => Math.max(2, Math.ceil(n / 4))
/**
 * The things that split the group, the widest split first. The page must be 85% sure that person p puts the thing at least
 * `apart` places higher than person q. `ask` is the thing that p puts below it and q above it, for a first question to both.
 */
export function splits(fits) {
  const { n } = fits[0],
    size = Math.min(...fits.map((f) => f.size)),
    far = apart(n),
    out = []
  for (let i = 0; i < n; i++) {
    let best = null
    const row = fits.map((_, p) => p).sort((p, q) => fits[p].place[i] - fits[q].place[i]) // in a large group, the ends are enough
    for (const p of row.slice(0, 5))
      for (const q of row.slice(-5)) {
        if (fits[q].place[i] - fits[p].place[i] < far) continue
        let hit = 0
        for (let d = 0; d < size; d++)
          hit += +(fits[q].places[d * n + i] - fits[p].places[d * n + i] >= far)
        const gap = fits[q].place[i] - fits[p].place[i],
          sure = hit / size
        if (sure >= SPLIT && (!best || gap * sure > best.gap * best.sure)) best = { i, p, q, gap, sure }
      }
    if (!best) continue
    let much = 0
    best.ask = null
    for (let j = 0; j < n; j++) {
      const { p, q } = best,
        u = fits[p],
        v = fits[q]
      if (j === i || u.place[j] < u.place[i] || v.place[j] > v.place[i]) continue
      const chances = u.above[i * n + j] * v.above[j * n + i]
      if (chances > much) {
        much = chances
        best.ask = j
      }
    }
    out.push(best)
  }
  return out.sort((a, b) => b.gap * b.sure - a.gap * a.sure || a.i - b.i)
}
/**
 * For each two people: in how many pairs do their two orders agree? `alike` is the number that two people with one and the same
 * opinion would get here, because few choices leave both orders partly wrong.
 */
export function between(fits) {
  const { n } = fits[0],
    pairs = (n * (n - 1)) / 2,
    out = []
  for (let p = 0; p < fits.length; p++)
    for (let q = p + 1; q < fits.length; q++) {
      const [u, v] = [fits[p], fits[q]]
      let same = 0
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) same += +(u.place[i] < u.place[j] === v.place[i] < v.place[j])
      out.push({
        p,
        q,
        same,
        pairs,
        alike: Math.round((u.right * v.right + (1 - u.right) * (1 - v.right)) * pairs),
      })
    }
  return out.sort((a, b) => a.same - b.same)
}

// ---- What the players compare ----

const leavesOf = (node) => (node.leaves?.length ? node.leaves : [node])
/** The number of a capability in the model that says most about its weight: cost, then importance, then the capabilities that need it. */
function weights(atlas, values) {
  const need = needs(atlas)
  const key = [values.cost, values.importance].find(
    (f) => atlas.leaves.filter((c) => f(c) !== undefined).length > atlas.leaves.length / 2,
  )
  return key ?? ((c) => need.get(c)?.size ?? 0)
}
/** For each capability, the others that need it directly. */
export function needs(atlas) {
  return atlas.memo('duel-needs', () => {
    const map = new Map(atlas.leaves.map((c) => [c, new Set()]))
    for (const l of atlas.links)
      for (const a of leavesOf(l.from)) for (const b of leavesOf(l.to)) if (a !== b) map.get(a)?.add(b)
    return map
  })
}
const most = (nodes, f, size) =>
  [...nodes].sort((a, b) => (f(b) ?? -Infinity) - (f(a) ?? -Infinity) || a.index - b.index).slice(0, size)

export const LEAST = 3,
  MOST = 24,
  SIZE = 12,
  ALL = 100
/**
 * The sets that a model offers. `values` reads a number of a capability: { cost, importance, gap }, each a function that can give undefined.
 * rule and at go in a code. nodes are the things to compare.
 */
export function sets(atlas, values) {
  const all = atlas.leaves,
    out = [],
    heavy = weights(atlas, values),
    full = (f) => all.filter((c) => f(c) !== undefined).length >= SIZE
  const add = (rule, label, nodes, more = {}) =>
    nodes.length >= LEAST && out.push({ rule, at: 0, label, nodes, ...more })
  if (all.length > 16) {
    const rows = atlas.domains.map((d) => most(d.leaves, heavy, d.leaves.length)),
      size = Math.max(SIZE, Math.min(16, rows.length)),
      mix = []
    for (let k = 0; mix.length < size; k++)
      mix.push(...most(rows.map((r) => r[k]).filter(Boolean), heavy, size - mix.length))
    add(
      1,
      `${mix.length} from all domains`,
      all.filter((c) => mix.includes(c)),
    )
    for (const [rule, f, words] of [
      [2, values.cost, 'that cost most'],
      [3, values.importance, 'most important in the model'],
      [8, values.gap, 'farthest below their target'],
    ]) {
      if (!full(f)) continue
      const [last, next] = most(all, f, SIZE + 1).slice(-2)
      // With equal numbers at the end, the row of the model decides who is in.
      add(
        rule,
        f(last) === f(next)
          ? `${SIZE} of the ${words.replace('that cost most', 'most expensive')}`
          : `The ${SIZE} ${words}`,
        inRow(most(all, f, SIZE)),
      )
    }
  }
  if (all.length <= ALL) add(7, `All ${all.length} capabilities`, all)
  const groups = atlas.groups.filter((g) => !g.implicit && g.name !== g.domain?.name)
  if (atlas.domains.length <= 40) add(5, `The ${atlas.domains.length} domains`, atlas.domains)
  if (groups.length <= 40) add(6, `The ${groups.length} groups`, groups)
  if (all.length > MOST || atlas.domains.length > 1)
    atlas.domains.forEach((d, at) => {
      if (at < 256)
        add(4, d.name, d.leaves.length > MOST ? inRow(most(d.leaves, heavy, MOST)) : d.leaves, {
          at,
          domain: true,
        })
    })
  return out
}
const inRow = (nodes) => nodes.sort((a, b) => a.index - b.index)

// ---- What the model says ----

/**
 * The places that the model gives with one number for each thing. Equal numbers share a row of places, and a thing without
 * a number can be at each place. So the places of a thing go from 1 + those above it to n - those below it.
 */
export function bands(numbers) {
  const n = numbers.length,
    known = numbers.filter((v) => v !== undefined)
  return numbers.map((v) =>
    v === undefined
      ? [1, n]
      : [1 + known.filter((x) => x > v).length, n - known.filter((x) => x < v).length],
  )
}
/** The things that the player puts outside the places of the model. sure: the part of the possible orders that agrees. */
export function against(now, band, numbers) {
  const { n, place, places, size, range, choices = [] } = now,
    out = []
  for (let i = 0; i < n; i++) {
    const [lo, hi] = band[i],
      higher = place[i] < lo,
      gap = higher ? lo - place[i] : place[i] - hi
    if (gap <= 0) continue
    let hit = 0
    for (let d = 0; d < size; d++) {
      const p = places[d * n + i]
      hit += +(higher ? p < lo : p > hi)
    }
    const proof = choices
      .flatMap(([a, b, r]) => (r === 0.5 || (a !== i && b !== i) ? [] : [[r ? a : b, r ? b : a]]))
      .filter(([w, l]) => numbers[w] < numbers[l] && (higher ? w === i : l === i))
      .map(([w, l]) => (higher ? l : w))
    out.push({
      i,
      higher,
      gap,
      sure: hit / size,
      times: proof.length,
      place: place[i],
      range: range[i],
      band: band[i],
      proof: [...new Set(proof)].sort(
        (x, y) => Math.abs(numbers[y] - numbers[i]) - Math.abs(numbers[x] - numbers[i]),
      ),
    })
  }
  return out.sort((a, b) => b.gap * b.sure - a.gap * a.sure || a.i - b.i)
}
/** How many choices go against the numbers of the model. */
export const contrary = (choices, numbers) =>
  choices.filter(([a, b, r]) => r !== 0.5 && (r ? numbers[a] < numbers[b] : numbers[b] < numbers[a])).length

// ---- An invented example ----

/** The choices of five invented people. Two of them lean to the first half of the things, two to the second half, and one follows the model. */
export function example(halves, numbers, count) {
  const n = halves.length,
    known = numbers.filter((v) => v !== undefined),
    mean = known.reduce((a, b) => a + b, 0) / (known.length || 1),
    width = Math.sqrt(known.reduce((a, v) => a + (v - mean) ** 2, 0) / (known.length || 1)) || 1
  return ['Ada', 'Ben', 'Carla', 'David', 'Eva'].map((name, p) => {
    const dice = seeded(101 + p * 7),
      lean = [1.6, 1.2, -1.2, -1.6, 0][p]
    const taste = numbers.map(
      (v, i) => 1.1 * (((v ?? mean) - mean) / width) + lean * (halves[i] ? 1 : -1) + 0.8 * normal(dice),
    )
    const pairs = []
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j, dice()])
    // Each thing gets nearly the same number of turns.
    const turns = Array(n).fill(0),
      choices = []
    while (choices.length < count && pairs.length) {
      let k = 0
      for (let x = 1; x < pairs.length; x++)
        if (
          turns[pairs[x][0]] + turns[pairs[x][1]] + pairs[x][2] <
          turns[pairs[k][0]] + turns[pairs[k][1]] + pairs[k][2]
        )
          k = x
      const [[a, b]] = pairs.splice(k, 1)
      turns[a]++
      turns[b]++
      choices.push([a, b, dice() < chance(1.6 * (taste[a] - taste[b])) ? 1 : 0])
    }
    return { name, choices }
  })
}

// ---- The choices in a code ----

/** One number for a choice: the pair, and 0, 1 or 2 for the answer. Give the number, or a choice. */
export const widthOf = (n) => Math.ceil(Math.log2(((n * (n - 1)) / 2) * 3))
export function pack(n, choices, w) {
  w.put(choices.length, 9)
  for (const [x, y, r] of choices) {
    const a = Math.min(x, y),
      b = Math.max(x, y),
      won = r === 0.5 ? 2 : (r === 1) === x < y ? 1 : 0
    w.put(((a * (2 * n - a - 1)) / 2 + b - a - 1) * 3 + won, widthOf(n))
  }
}
export function unpack(n, r) {
  return Array.from({ length: r.get(9) }, () => {
    const v = r.get(widthOf(n)),
      won = v % 3
    let k = (v - won) / 3,
      a = 0
    while (a < n - 1 && k >= n - a - 1) {
      k -= n - a - 1
      a++
    }
    if (a > n - 2) throw new Error('range')
    return [a, a + 1 + k, won === 2 ? 0.5 : won]
  })
}
