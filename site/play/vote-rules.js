// The quiet vote: the rules without the page, so that a test can load them.
//
// Each person gives a score from 1 to 5, or 0 for “I do not know”. The scores of one capability are a row.
// `read` finds the shape of a row: two camps, a few voices apart, a wide spread or agreement.
// `agenda` puts the rows with a disagreement in order, and shares the minutes of the meeting between them.

/** The most people in one vote. */
export const PEOPLE = 24

// ---- One row of votes ----

/** A camp needs this number of votes: one vote in five, and two or more. In a vote of two people, each one is a camp. */
export const camp = (n) => (n < 3 ? 1 : Math.max(2, Math.ceil(n / 5)))
/** So many votes can stand between two camps: one vote in eight, but one is always possible. */
export const between = (n) => Math.max(1, Math.floor(n / 8))
/** Agreement: this part of the votes is on two scores next to each other. */
export const NEAR = 0.8

/**
 * The shape of a row. kind is camps, lone, spread, calm or unknown. low and high are the numbers of the people on the two sides,
 * at is the place of the crack on the scale, and gap is the distance between the sides.
 */
export function read(votes) {
  const people = votes.map((s, i) => ({ s, i })).filter((v) => v.s > 0),
    n = people.length,
    count = [0, 0, 0, 0, 0, 0]
  for (const v of people) count[v.s]++
  const base = { votes, n, count, unknown: votes.length - n, low: [], high: [], at: 0, gap: 0, apart: 0 }
  if (!n || base.unknown * 2 >= votes.length || (n === 1 && votes.length > 1))
    return { ...base, kind: 'unknown', mean: undefined, middle: undefined }
  const sorted = people.map((v) => v.s).sort((a, b) => a - b),
    least = sorted[0],
    most = sorted.at(-1)
  let far = 0,
    cut = null
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) far += sorted[i] - sorted[j]
  for (let a = 1; a <= 3; a++) {
    // The scores up to a are one side, a + 1 is between, and the scores from a + 2 are the other side.
    const lo = sorted.filter((s) => s <= a),
      hi = sorted.filter((s) => s >= a + 2),
      mid = n - lo.length - hi.length,
      less = Math.min(lo.length, hi.length)
    if (!less || mid > between(n)) continue
    if (!cut || mid < cut.mid || (mid === cut.mid && less > cut.less))
      cut = { a, mid, less, top: lo.at(-1), bottom: hi[0] }
  }
  const near = Math.max(...[1, 2, 3, 4].map((s) => count[s] + count[s + 1])),
    kind = !cut
      ? near >= NEAR * n
        ? 'calm'
        : 'spread'
      : cut.less >= camp(n)
        ? 'camps'
        : // The other votes must be near each other. If not, nobody stands alone.
          !cut.mid && near >= NEAR * (n - cut.less)
          ? 'lone'
          : near >= NEAR * n
            ? 'calm'
            : 'spread',
    split = kind === 'camps' || kind === 'lone',
    side = (test) => people.filter((v) => test(v.s)).map((v) => v.i)
  return {
    ...base,
    kind,
    low: side((s) => (split ? s <= cut.a : s === least)),
    high: side((s) => (split ? s >= cut.a + 2 : s === most)),
    at: split ? (cut.top + cut.bottom) / 2 : 0,
    gap: split ? cut.bottom - cut.top : 0,
    apart: n > 1 ? far / ((n * (n - 1)) / 2) : 0,
    mean: sorted.reduce((a, b) => a + b) / n,
    middle: (sorted[Math.floor((n - 1) / 2)] + sorted[Math.ceil((n - 1) / 2)]) / 2,
  }
}
/** Nobody gave the score that the average rounds to. */
export const hollow = (row) => row.kind !== 'unknown' && row.n > 1 && !row.count[Math.round(row.mean)]

/** How often one vote slips by a point, up and down, in the question below. */
export const SLIP = 0.2
/**
 * All people have the same opinion in the middle of the scale, but each vote can slip by one point.
 * How often does the rule find a disagreement that is not there? Exact: all cases are counted.
 */
export function chance(n) {
  const fact = [1]
  for (let i = 1; i <= n; i++) fact[i] = fact[i - 1] * i
  const out = { camps: 0, lone: 0, spread: 0, calm: 0, unknown: 0 }
  for (let a = 0; a <= n; a++)
    for (let c = 0; a + c <= n; c++) {
      const b = n - a - c,
        p = (fact[n] / (fact[a] * fact[b] * fact[c])) * SLIP ** (a + c) * (1 - 2 * SLIP) ** b
      out[read([...Array(a).fill(2), ...Array(b).fill(3), ...Array(c).fill(4)]).kind] += p
    }
  return out
}

// ---- The agenda ----

/** Rows with a disagreement, the most urgent one first: the mean distance between two votes, times a weight. */
export function rank(rows, weights = rows.map(() => 1)) {
  const known = weights.filter((w) => w !== undefined),
    usual = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1,
    heat = rows.map((r, i) => r.apart * (weights[i] ?? usual))
  const talk = (r) => r.kind !== 'calm' && r.kind !== 'unknown'
  const order = rows
    .map((_, i) => i)
    .sort(
      (a, b) =>
        talk(rows[b]) - talk(rows[a]) ||
        (Math.abs(heat[b] - heat[a]) > 1e-9 ? heat[b] - heat[a] : 0) ||
        rows[b].apart - rows[a].apart ||
        a - b,
    )
  return { order, heat, talks: order.filter((i) => talk(rows[i])) }
}
/** Share the minutes in parts of 5. The most urgent talk never gets less than the next one. */
export function minutes(heat, total) {
  const k = heat.length
  if (!k) return []
  const parts = Math.floor(total / 5),
    least = Math.min(2, Math.floor(parts / k)),
    sum = heat.reduce((a, b) => a + b, 0),
    out = heat.map(() => least)
  if (!least) return heat.map((_, i) => (i < parts ? 5 : 0))
  // One part after the other goes to the talk that is farthest below its share.
  for (let left = parts - least * k; left > 0; left--) {
    let best = 0
    for (let i = 1; i < k; i++)
      if ((parts * heat[i]) / sum - out[i] > (parts * heat[best]) / sum - out[best] + 1e-9) best = i
    out[best]++
  }
  return out.sort((a, b) => b - a).map((x) => x * 5)
}
/**
 * Is the list of the first k talks sure? The page moves each vote by one point, one vote at a time.
 * sure: rows that always stay in the list. can: rows that can come in.
 */
export function steady(rows, weights, k) {
  const top = (list) => rank(list, weights).talks.slice(0, k),
    first = top(rows),
    out = new Set(),
    can = new Set()
  rows.forEach((row, i) =>
    row.votes.forEach((s, p) => {
      for (const d of [-1, 1]) {
        if (!s || s + d < 1 || s + d > 5) continue
        const next = rows.with(i, read(row.votes.with(p, s + d))),
          now = top(next)
        for (const x of first) if (!now.includes(x)) out.add(x)
        for (const x of now) if (!first.includes(x)) can.add(x)
      }
    }),
  )
  return { first, sure: first.filter((x) => !out.has(x)), can: [...can] }
}
/** Two people: the mean distance between their votes, for the rows where both have a score. The nearest two come last. */
export function pairs(votes) {
  const out = []
  for (let q = 1; q < votes.length; q++)
    for (let p = 0; p < q; p++) {
      const both = votes[p].map((s, i) => [s, votes[q][i]]).filter(([a, b]) => a && b)
      if (both.length >= votes[p].length / 2)
        out.push({
          p,
          q,
          rows: both.length,
          far: both.reduce((t, [a, b]) => t + Math.abs(a - b), 0) / both.length,
        })
    }
  return out.sort((a, b) => b.far - a.far)
}

// ---- Votes in a code: 3 bits for each score ----

export const pack = (votes, w) => {
  for (const s of votes) w.put(s ?? 0, 3)
}
export const unpack = (n, r) => Array.from({ length: n }, () => r.get(3))

// ---- Invented people, to try the page alone ----

/** Short names for a row of beads: a first or last word that two names have goes away, when the rest still tells who it is. */
export function shorts(names) {
  const words = names.map((n) => n.split(' ')),
    cut = words.map((w, i) => {
      const twin = (at) =>
        w.length > 1 && words.some((x, j) => j !== i && x.length > 1 && x.at(at) === w.at(at))
      const rest = twin(0) ? w.slice(1) : twin(-1) ? w.slice(0, -1) : w
      return rest.join(' ')
    })
  return cut.map((c, i) =>
    /\p{L}/u.test(c) && cut.filter((x) => x === c).length < 2
      ? c.charAt(0).toUpperCase() + c.slice(1)
      : names[i],
  )
}
/** The letters on the beads: the first letter, and a second sign when two people have the same one. */
export function letters(names) {
  const first = names.map((n) => [...n].find((s) => /[\p{L}\p{N}]/u.test(s))?.toUpperCase() ?? '?'),
    used = new Set(first.filter((x, i) => first.indexOf(x) === first.lastIndexOf(x)))
  return names.map((n, i) => {
    if (used.has(first[i]) && first.indexOf(first[i]) === first.lastIndexOf(first[i])) return first[i]
    const number = n.match(/\d+$/)?.[0],
      words = n.split(' ').filter(Boolean),
      tries = [
        number,
        words.length > 1 && first[i] + [...words.at(-1)][0].toUpperCase(),
        ...[...n].slice(1).flatMap((s) => (/[\p{L}\p{N}]/u.test(s) ? [first[i] + s.toLowerCase()] : [])),
        ...names.map((_, k) => first[i] + (k + 1)),
      ],
      found = tries.find((t) => t && !used.has(t)) ?? first[i]
    used.add(found)
    return found
  })
}
const leavesOf = (node) => (node.leaves?.length ? node.leaves : [node])
/**
 * The invented people: one for each unit that runs something in the set. A model without units gives one for each domain or group.
 * runs has the capabilities that this person runs.
 */
export function cast(atlas, nodes, units, most = 7) {
  const here = new Set(nodes.flatMap(leavesOf)),
    of = (items) =>
      items
        .map((x) => ({
          id: x.id,
          name: x.name,
          color: x.color,
          runs: new Set((x.nodes ?? [x]).flatMap(leavesOf)),
        }))
        .map((x) => ({ ...x, here: [...x.runs].filter((c) => here.has(c)).length })),
    // The people who run most of the set, in the row of the model.
    best = (all) => {
      const kept = [...all].sort((a, b) => b.here - a.here).slice(0, most)
      return all.filter((x) => kept.includes(x))
    },
    different = (all) =>
      all.length >= 3 && new Set(all.map((x) => [...x.runs].map((c) => c.id).join())).size > 1
  for (const [kind, items] of [
    ['unit', units?.items ?? []],
    ['domain', atlas.domains],
    ['group', atlas.groups.filter((g) => !g.implicit)],
  ]) {
    const all = best(of(items))
    if (different(all) && all.some((x) => x.here)) return { kind, people: all }
  }
  return {
    kind: '',
    people: ['Ada', 'Ben', 'Carla', 'David', 'Eva'].map((name) => ({
      id: name,
      name,
      runs: new Set(),
      here: 0,
    })),
  }
}
/**
 * How an invented person votes. base is the value of the model from 1 to 5.
 * `own` questions, such as “How good are we?”: one point more when the person runs it, one point less when it only depends on it.
 * Other questions, such as “How important is it?”: one point more when the person runs it or depends on it, one point less when not.
 */
export function invented(person, node, base, need, own, turn = 0) {
  const all = leavesOf(node),
    runs = all.some((c) => person.runs.has(c)),
    uses = !runs && all.some((c) => [...(need.get(c) ?? [])].some((x) => person.runs.has(x))),
    // Without a role, the five invented people have a fixed pattern.
    step = person.runs.size
      ? runs
        ? 1
        : own
          ? uses
            ? -1
            : 0
          : uses
            ? 1
            : -1
      : [1, -1, 0, 2, -1][turn % 5],
    v = base + step
  return Math.max(1, Math.min(5, step < 0 ? Math.floor(v) : Math.ceil(v)))
}
/** After the talk, each invented person goes one point nearer to the middle vote. Real people do not always do this. */
export const nearer = (votes) => {
  const middle = Math.round(read(votes).middle ?? 3)
  return votes.map((s) => (s ? s + Math.sign(middle - s) : 0))
}

// ---- The vote after a talk ----

/** What the second vote did to a row. */
export function moved(before, after) {
  const open = (r) => r.kind === 'camps' || r.kind === 'lone'
  return {
    closed: open(before) && !open(after) && after.kind !== 'unknown',
    agreed: after.kind === 'calm',
    nearer: after.apart < before.apart - 1e-9,
    people: before.votes.filter((s, i) => s !== after.votes[i]).length,
  }
}
