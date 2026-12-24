// The rules of Reorg studio, without a page, so that a test can load them.
//
//   const s = createStudio(atlas, options)     the departments, the groups that can move, and the links between the groups
//   s.today, handoffs(s, org)                  an organisation is a list: org[group] is the number of its department
//   const line = await frontier(s)             the fewest hand-offs that the search finds with 0, 1, 2 … moved groups
//   steps(s, from, to)                         an order of moves and swaps that keeps every rule at each step
//
// A hand-off is one link between two groups in different departments.

/** The game is still clear with this number of departments and groups. */
export const MOST = { departments: 14, groups: 100 }
/** Names of groups that control others. The player can change which groups are independent. */
const CONTROL = /\b(audit|compliance|supervision|oversight|risk management)\b/i

const label = (node) => node.short || node.name
const range = (n) => Array.from({ length: n }, (_, i) => i)
const sum = (list) => list.reduce((a, b) => a + b, 0)

/** What a model must have for this game. */
export function missing(atlas) {
  const n = atlas.domains.length,
    groups = atlas.domains.flatMap((d) => d.children)
  // The library shows the parts of a single domain as domains without parts.
  if (n < 2 || !groups.length)
    return 'This game moves groups between departments, and this model has only one domain.'
  if (n > MOST.departments || groups.length > MOST.groups)
    return `This game shows ${MOST.departments} domains and ${MOST.groups} groups at most. This model has ${n} and ${groups.length}. Choose a part of it.`
  if (!atlas.links.length)
    return 'This game counts the links between capabilities, and this model has no links.'
  const s = createStudio(atlas)
  if (s.links.length < 3 || handoffs(s, s.today) < 3)
    return 'This game needs three or more links between the domains. This model has fewer.'
  return ''
}

/** Two groups with one name get the name of their domain. */
function unique(nodes, extra) {
  const names = nodes.map(label)
  return names.map((n, i) =>
    names.filter((x) => x === n).length > 1 && extra(nodes[i]) ? `${n} (${extra(nodes[i])})` : n,
  )
}

/**
 * The model as an organisation.
 *   from   'domains', or 'units': the organisation units of the model
 *   size   the number of capabilities of a node, when each capability stands for many smaller ones
 *   limit  the largest number of capabilities in a department
 */
export function createStudio(atlas, { from = 'domains', size = (n) => n.leaves.length, limit = 0 } = {}) {
  const nodes = atlas.domains.flatMap((d) => (d.children.length ? d.children : [d])),
    names = unique(nodes, (n) => (n.domain && n.domain !== n ? label(n.domain) : '')),
    at = new Map()
  nodes.forEach((n, i) => (n.leaves.length ? n.leaves : [n]).forEach((l) => at.set(l.id, i)))
  const cost = [...atlas.measures.values()].find((m) => m.role === 'cost' && m.type === 'number'),
    costOf = (n) => {
      const v = cost && atlas.value(cost, n)
      return typeof v === 'number' && Number.isFinite(v) ? v : 0
    }
  const groups = nodes.map((node, i) => ({
    i,
    node,
    name: names[i],
    full: node.name,
    size: Math.max(1, size(node)),
    cost: costOf(node),
    control: CONTROL.test(node.name) || CONTROL.test(label(node)),
  }))
  const links = atlas.links
    .map((l) => [at.get(l.from.id), at.get(l.to.id)])
    .filter(([a, b]) => a !== undefined && b !== undefined && a !== b)
  const {
    departments,
    today,
    units = null,
  } = from === 'units' ? unitsOf(atlas, nodes) : domainsOf(atlas, nodes)
  const n = groups.length,
    W = range(n).map(() => new Int32Array(n))
  for (const [a, b] of links) {
    W[a][b]++
    W[b][a]++
  }
  const s = {
    atlas,
    from,
    groups,
    units, // with the organisation units as departments: { label, absent: names of units that have no group }
    departments,
    today,
    links,
    W,
    near: range(n).map((i) => range(n).filter((j) => W[i][j])),
    cost: groups.some((g) => g.cost > 0) ? { unit: cost.unit ?? '' } : null,
    locked: new Set(),
    free: new Set(groups.filter((g) => g.control).map((g) => g.i)), // the groups that stay independent
    apart: true,
  }
  s.largest = Math.max(...load(s, today))
  s.limit = limit || Math.max(s.largest + 1, Math.round(s.largest * 1.08))
  return s
}
function domainsOf(atlas, nodes) {
  const names = unique(atlas.domains, () => '')
  return {
    departments: atlas.domains.map((d, i) => ({ i, name: d.name, short: names[i] })),
    today: nodes.map((n) => atlas.domains.indexOf(n.domain ?? n)),
  }
}
/** The set with the organisation units, when it gives most groups a place. */
export function unitSet(atlas) {
  const set = [...atlas.sets.values()].find(
    (s) => s.role === 'units' && s.items.filter((i) => i.nodes.length).length > 1,
  )
  if (!set) return null
  const placed = new Set(
    set.items.flatMap((i) => i.nodes.flatMap((n) => (n.leaves?.length ? n.leaves : [n]).map((l) => l.id))),
  )
  return placed.size >= atlas.leaves.length * 0.7 && set.items.length < MOST.departments ? set : null
}
/** Each group is in the unit that has most of its capabilities. */
function unitsOf(atlas, nodes) {
  const set = unitSet(atlas),
    homes = set.items.map(
      (item) => new Set(item.nodes.flatMap((n) => (n.leaves?.length ? n.leaves : [n]).map((l) => l.id))),
    ),
    best = nodes.map((node) => {
      const leaves = node.leaves.length ? node.leaves : [node],
        counts = homes.map((h) => leaves.filter((l) => h.has(l.id)).length),
        top = Math.max(...counts)
      return top ? counts.indexOf(top) : -1
    })
  const used = [...new Set(best)].sort((a, b) => (a < 0) - (b < 0) || a - b)
  return {
    departments: used.map((u, i) => ({
      i,
      name: u < 0 ? 'No unit' : set.items[u].name,
      short: u < 0 ? 'No unit' : set.items[u].short || set.items[u].name,
    })),
    today: best.map((u) => used.indexOf(u)),
    units: {
      label: set.label,
      absent: set.items
        .filter((item, i) => item.nodes.length && !used.includes(i))
        .map((item) => item.name),
    },
  }
}

// ---- One organisation ----

export const load = (s, org) => {
  const all = s.departments.map(() => 0)
  org.forEach((d, i) => (all[d] += s.groups[i].size))
  return all
}
export const handoffs = (s, org) => s.links.reduce((n, [a, b]) => n + (org[a] !== org[b] ? 1 : 0), 0)
/** The links of a group with a department. */
export const pull = (s, org, i, d) => s.near[i].reduce((n, j) => n + (org[j] === d ? s.W[i][j] : 0), 0)
export const moved = (s, org) => s.groups.filter((g) => org[g.i] !== s.today[g.i]).map((g) => g.i)
export const costOf = (s, org) => sum(moved(s, org).map((i) => s.groups[i].cost))

/** An independent group shares a department only with the groups that are with it today. This gives the first group that breaks that. */
export function clash(s, org, i, d) {
  if (!s.apart) return undefined
  for (let j = 0; j < org.length; j++)
    if (j !== i && org[j] === d && s.today[i] !== s.today[j] && (s.free.has(i) || s.free.has(j))) return j
  return undefined
}
export const legal = (s, org) =>
  load(s, org).every((n) => n <= s.limit) &&
  [...s.locked].every((i) => org[i] === s.today[i]) &&
  !(s.apart && [...s.free].some((i) => clash(s, org, i, org[i]) !== undefined))

// ---- The search ----

let rested = 0
export const breath = () =>
  performance.now() - rested < 16
    ? undefined
    : new Promise((r) =>
        setTimeout(() => {
          rested = performance.now()
          r()
        }, 0),
      )

/**
 * The fewest hand-offs with 0, 1, 2 … moved groups, as far as the search finds them: [{ moves, handoffs, org }].
 * Each entry has fewer hand-offs than the one before. The search first grows sets of moves, then tries random changes,
 * and at the end tries each exchange of one move for another. `known` are organisations from an earlier search.
 */
export async function frontier(s, { wait = breath, turns = 120000, width = 100, known = [] } = {}) {
  const n = s.groups.length,
    nD = s.departments.length,
    size = s.groups.map((g) => g.size),
    can = range(n).filter((i) => !s.locked.has(i)),
    best = [{ moves: 0, handoffs: handoffs(s, s.today), org: s.today.slice() }]
  const keep = (org, moves, count) => {
    if (count < (best[moves]?.handoffs ?? Infinity))
      best[moves] = { moves, handoffs: count, org: org.slice() }
  }
  for (const org of known) if (legal(s, org)) keep(org, moved(s, org).length, handoffs(s, org))
  const over = (v) => Math.max(0, v - s.limit),
    clashes = (org) =>
      s.apart ? [...s.free].reduce((k, i) => k + (clash(s, org, i, org[i]) !== undefined ? 1 : 0), 0) : 0
  let seed = 7
  const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  // One: from the best sets of moves, add one more. A set on the way can break the rules: `bad` says how much.
  // The sum of the marks of its moves tells if a set is new.
  const marks = range(n).map(() => range(nD).map(() => Math.floor(chance() * 2 ** 48)))
  let line = [{ org: s.today.slice(), count: best[0].handoffs, mark: 0 }]
  for (let moves = 1; moves <= Math.min(can.length, 16); moves++) {
    const next = new Map()
    for (const a of line) {
      const weight = load(s, a.org),
        heavy = sum(weight.map(over)),
        broken = clashes(a.org),
        homes = new Set(s.apart ? [...s.free].map((f) => a.org[f]) : [])
      for (const i of can) {
        const from = a.org[i]
        if (from !== s.today[i]) continue
        const out = pull(s, a.org, i, from)
        for (let d = 0; d < nD; d++) {
          if (d === from) continue
          const count = a.count + out - pull(s, a.org, i, d),
            mark = a.mark + marks[i][d]
          if (count > best[0].handoffs + 4 || next.has(mark)) continue
          let apart = broken
          if (homes.has(from) || homes.has(d)) {
            a.org[i] = d
            apart = clashes(a.org)
            a.org[i] = from
          }
          const bad =
            heavy -
            over(weight[from]) -
            over(weight[d]) +
            over(weight[from] - size[i]) +
            over(weight[d] + size[i]) +
            apart * 4
          next.set(mark, { a, i, d, count, bad, mark })
          if (!bad && count < (best[moves]?.handoffs ?? Infinity)) {
            const org = a.org.slice()
            org[i] = d
            keep(org, moves, count)
          }
        }
      }
      await wait()
    }
    line = [...next.values()]
      .sort((a, b) => a.count + a.bad * 0.7 - (b.count + b.bad * 0.7))
      .slice(0, width)
      .map(({ a, i, d, count, mark }) => {
        const org = a.org.slice()
        org[i] = d
        return { org, count, mark }
      })
    if (!line.length) break
  }
  // Two: random changes that first also accept worse organisations. The price of a move makes them stay near today.
  for (const price of [0, 0.4, 0.8, 1.2, 1.7, 2.4]) {
    const org = s.today.slice(),
      weight = load(s, org)
    let count = best[0].handoffs,
      moves = 0
    for (let k = 0; k < turns; k++) {
      if (k % 500 === 0) await wait()
      const heat = 2.4 * (1 - k / turns) ** 1.5 + 0.06,
        i = can[Math.floor(chance() * can.length)],
        a = org[i]
      let j = -1,
        b
      if (chance() < 0.45) {
        j = can[Math.floor(chance() * can.length)]
        b = org[j]
      } else if (chance() < 0.3) b = s.today[i]
      else
        b =
          chance() < 0.7 && s.near[i].length
            ? org[s.near[i][Math.floor(chance() * s.near[i].length)]]
            : Math.floor(chance() * nD)
      if (b === a) continue
      const heavy = size[i] - (j < 0 ? 0 : size[j])
      if (weight[b] + heavy > s.limit || weight[a] - heavy > s.limit) continue
      let change = pull(s, org, i, a) - pull(s, org, i, b),
        more = (b !== s.today[i]) - (a !== s.today[i])
      if (j >= 0) {
        change += pull(s, org, j, b) - pull(s, org, j, a) + 2 * s.W[i][j]
        more += (a !== s.today[j]) - (b !== s.today[j])
      }
      const worse = change + price * more
      if (worse > 0 && chance() > Math.exp(-worse / heat)) continue
      org[i] = b
      if (j >= 0) org[j] = a
      if (clash(s, org, i, b) !== undefined || (j >= 0 && clash(s, org, j, a) !== undefined)) {
        org[i] = a
        if (j >= 0) org[j] = b
        continue
      }
      weight[b] += heavy
      weight[a] -= heavy
      count += change
      moves += more
      keep(org, moves, count)
    }
  }
  // Three: from each good organisation, one more change, or one group back and one change.
  const open = best.filter(Boolean)
  while (open.length) {
    const e = open.pop()
    if (best[e.moves] !== e) continue
    for (const back of [-1, ...moved(s, e.org)]) {
      const org = e.org.slice()
      if (back >= 0) org[back] = s.today[back]
      const count = back < 0 ? e.handoffs : handoffs(s, org),
        moves = e.moves - (back < 0 ? 0 : 1),
        weight = load(s, org)
      for (const i of can) {
        const a = org[i],
          out = pull(s, org, i, a)
        for (let d = 0; d < nD; d++) {
          if (d === a) continue
          const m = moves + (d !== s.today[i]) - (a !== s.today[i]),
            next = count + out - pull(s, org, i, d)
          if (next >= (best[m]?.handoffs ?? Infinity) || weight[d] + size[i] > s.limit) continue
          org[i] = d
          if (legal(s, org)) {
            keep(org, m, next)
            open.push(best[m])
          }
          org[i] = a
        }
      }
      await wait()
    }
  }
  const out = [best[0]]
  for (const b of best.slice(1)) if (b && b.handoffs < out.at(-1).handoffs) out.push(b)
  return out
}

/**
 * How far to go: the number of moves after which one more moved group saves less than `price` hand-offs.
 * This is the entry of the line with the lowest sum of hand-offs and the price of its moves.
 */
export const advice = (line, price) =>
  line.reduce((a, b) => (b.handoffs + price * b.moves < a.handoffs + price * a.moves - 1e-9 ? b : a))

/**
 * The way from one organisation to another, as moves and swaps: [{ moves: [[group, department]…], saved }].
 * Each step keeps the rules. When only a change of many groups at once can do that, it is one step.
 */
export function steps(s, from, to) {
  const out = []
  let org = from.slice()
  for (;;) {
    const open = org.map((d, i) => i).filter((i) => org[i] !== to[i])
    if (!open.length) return out
    const now = handoffs(s, org),
      all = []
    const add = (moves) => {
      const next = org.slice()
      for (const [i, d] of moves) next[i] = d
      if (legal(s, next)) all.push({ moves, next, saved: now - handoffs(s, next) })
    }
    for (const i of open) add([[i, to[i]]])
    for (const i of open)
      for (const j of open)
        if (i < j && to[i] === org[j] && to[j] === org[i])
          add([
            [i, to[i]],
            [j, to[j]],
          ])
    if (!all.length) add(open.map((i) => [i, to[i]]))
    if (!all.length) return out
    all.sort(
      (a, b) => b.saved / b.moves.length - a.saved / a.moves.length || a.moves.length - b.moves.length,
    )
    const { moves, next, saved } = all[0]
    out.push({ moves, saved })
    org = next
  }
}

// ---- What the page says ----

/** Names in a sentence. When a name has the word ‘and’ in it, all names get quotation marks. */
export function names(list) {
  const a = list.length > 1 && list.some((n) => / and /.test(n)) ? list.map((n) => `‘${n}’`) : list
  return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`
}
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`
/** The hand-offs between each two departments: [{ a, b, count, top: [group, group, links], clear }], the most first. */
export function borders(s, org) {
  const all = new Map()
  for (const [x, y] of s.links) {
    if (org[x] === org[y]) continue
    const [a, b] = org[x] < org[y] ? [x, y] : [y, x],
      key = org[a] * 1000 + org[b]
    if (!all.has(key)) all.set(key, { a: org[a], b: org[b], count: 0, pairs: new Map() })
    const e = all.get(key),
      pair = a * 1000 + b
    e.count++
    e.pairs.set(pair, (e.pairs.get(pair) ?? 0) + 1)
  }
  return [...all.values()]
    .map(({ a, b, count, pairs }) => {
      const [[key, n], next] = [...pairs].sort((p, q) => q[1] - p[1])
      return {
        a,
        b,
        count,
        pairs: pairs.size,
        top: [Math.floor(key / 1000), key % 1000, n],
        clear: !next || next[1] < n, // no other pair of groups has the same number
      }
    })
    .sort((p, q) => q.count - p.count)
}
/** For each moved group: what it saves in this organisation, when all other groups stay where they are now. */
export function worth(s, org) {
  const now = handoffs(s, org)
  return moved(s, org)
    .map((i) => {
      const back = org.slice()
      back[i] = s.today[i]
      const mates = s.near[i].filter((j) => org[j] === org[i]).sort((a, b) => s.W[i][b] - s.W[i][a])
      return {
        i,
        from: s.today[i],
        to: org[i],
        saves: handoffs(s, back) - now,
        inside: sum(mates.map((j) => s.W[i][j])),
        mates,
        // Its old department has no room for it now. So the move of another group needs this one.
        makesRoom: load(s, back)[s.today[i]] > s.limit,
      }
    })
    .sort((a, b) => b.saves - a.saves || a.i - b.i)
}
/** Two groups that have hand-offs in each of these organisations: [{ a, b, count }], the most first. */
export function always(s, orgs) {
  const all = []
  s.near.forEach((near, a) => {
    for (const b of near)
      if (a < b && orgs.every((org) => org[a] !== org[b])) all.push({ a, b, count: s.W[a][b] })
  })
  return all.sort((p, q) => q.count - p.count)
}
/** Each department before and after: capabilities, links inside and hand-offs. */
export function table(s, org) {
  const row = (o) => {
    const size = load(s, o)
    return s.departments.map((d) => ({
      size: size[d.i],
      inside: s.links.filter(([a, b]) => o[a] === d.i && o[b] === d.i).length,
      out: s.links.filter(([a, b]) => (o[a] === d.i) !== (o[b] === d.i)).length,
    }))
  }
  const before = row(s.today),
    after = row(org)
  return s.departments.map((d) => ({ d, before: before[d.i], after: after[d.i] }))
}
/** The rules in full sentences. Each one is an assumption. */
export function ruleText(s) {
  const all = [
    'A hand-off is one link between two groups in different departments.',
    `A department holds ${plural(s.limit, 'capability', 'capabilities')} at most (today the largest has ${s.largest.toLocaleString('en-GB')}).`,
  ]
  if (s.units) {
    const { label: set, absent } = s.units
    all.push(
      `The departments come from ‘${set}’. Each group is in the one that has most of its capabilities.${absent.length ? ` No group has its largest part in ${names(absent)}, so ${absent.length > 1 ? 'they are' : 'it is'} not here.` : ''}`,
    )
  }
  const few = (ids, most) =>
    names(ids.length > most ? ids.slice(0, most - 1).map(full) : ids.map(full)) +
    (ids.length > most ? ` and ${ids.length - most + 1} other groups` : '')
  const full = (i) => s.groups[i].full
  if (s.apart && s.free.size)
    all.push(
      s.free.size > 1
        ? `${few([...s.free], 4)} stay independent: no new neighbour shares their department.`
        : `${few([...s.free], 4)} stays independent: no new neighbour shares its department.`,
    )
  if (s.locked.size) all.push(`${few([...s.locked], 6)} ${s.locked.size > 1 ? 'do' : 'does'} not move.`)
  return all
}
/** Up to three questions for the meeting. */
export function talks(s, org, line) {
  const out = [],
    gain = worth(s, org),
    now = handoffs(s, org),
    n = gain.length,
    same = line.filter((e) => e.moves <= n).at(-1),
    empty = gain.filter((g) => g.saves <= 0 && !g.makesRoom),
    full = table(s, org).filter((r) => r.after.size >= s.limit * 0.95 && r.after.size > r.before.size),
    gone = table(s, org).filter((r) => r.before.size && !r.after.size)
  if (empty.length) {
    const g = empty[0]
    out.push(
      `Why does ${s.groups[g.i].full} move? When only this group goes back, the number of hand-offs ${g.saves < 0 ? `falls by ${-g.saves}` : 'stays the same'}.`,
    )
  }
  if (same && same.handoffs < now) {
    const others = moved(s, same.org)
    out.push(
      `With ${others.length === 1 ? 'one moved group' : plural(others.length, 'moved group')}, the page found ${plural(same.handoffs, 'hand-off')}, not ${now.toLocaleString('en-GB')}. What speaks against ${names(others.slice(0, 5).map((i) => `${s.groups[i].name} in ${s.departments[same.org[i]].short}`))}${others.length > 5 ? ` and ${others.length - 5} more` : ''}?`,
    )
  }
  if (gone.length)
    out.push(
      `${names(gone.map((r) => r.d.name))} ${gone.length > 1 ? 'have' : 'has'} no group after this. Who does the rest of ${gone.length > 1 ? 'their' : 'its'} work?`,
    )
  if (full.length && out.length < 3)
    out.push(
      `Can one person lead ${full[0].d.name}? It grows from ${full[0].before.size.toLocaleString('en-GB')} to ${plural(full[0].after.size, 'capability', 'capabilities')}.`,
    )
  const top = borders(s, org)[0]
  if (top && out.length < 3)
    out.push(
      `How do ${names([s.departments[top.a].name, s.departments[top.b].name])} work together? ${top.count > 1 ? `They still have ${plural(top.count, 'hand-off')}. No two departments have more.` : 'They still have a hand-off.'}`,
    )
  return out.slice(0, 3)
}
