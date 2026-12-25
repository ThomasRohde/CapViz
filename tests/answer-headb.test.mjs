import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Atlas, draw, views } from '../dist/capviz.js'
import { headlines } from '../dist/answers.js'
import { odd } from './answer-heada-models.mjs'

// The headlines of the families connection and change. Each number is computed a second time here, from the plain
// JSON and in another way than the library does it. The library only gives the picture and the sentence.

const mine = [
  ...[
    'transit',
    'contact',
    'shockwave',
    'outage',
    'bedrock',
    'compass',
    'iceberg',
    'clockwork',
    'division',
  ],
  ...[
    'pinball',
    'pulse',
    'score',
    'loom',
    'redline',
    'zipper',
    'eyes',
    'forecast',
    'arrivals',
    'table',
    'ascent',
  ],
]
const viewOf = new Map(views.map((v) => [v.id, v]))
const samples = [
  ...['retail-bank', 'city-hospital', 'electricity-grid', 'insurer', 'manufacturer', 'online-retailer'],
  ...['telecom-operator', 'university', 'small-city'],
]
const read = (name) => JSON.parse(readFileSync(new URL(`../models/${name}.json`, import.meta.url), 'utf8'))

/** The picture of a view, or undefined when the model does not have its data. */
function picture(atlas, id, options) {
  try {
    return draw(atlas, viewOf.get(id), options)
  } catch (e) {
    if (/needs more data/.test(e.message)) return undefined
    throw e
  }
}

// The plain model -------------------------------------------------------------------------------

const filled = (v) => v !== undefined && v !== null && v !== ''
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
const sum = (list) => list.reduce((a, b) => a + b, 0)
const top = (list) => Math.max(...list)

/** What this test does not compute a second time. */
class Unknown extends Error {}
/** The tree of a model with nothing but the JSON. `level` cuts the tree, and `focus` opens a part of it. */
class Plain {
  constructor(model, { level, focus } = {}) {
    this.model = model
    this.all = new Map()
    const walk = (n, up) => {
      const node = { id: n.id, name: n.name, short: n.short ?? n.name, up, raw: n, below: [] }
      node.depth = up ? up.depth + 1 : 1
      this.all.set(n.id, node)
      node.below = (n.children ?? []).map((c) => walk(c, node))
      return node
    }
    let roots = (model.roots ?? model.capabilities).map((r) => walk(r))
    this.focus = focus && this.all.get(focus)
    if (this.focus) roots = this.focus.below
    // One capability at the top is the business itself, and the picture does not show it.
    const hidden = !this.focus && roots.length === 1 && roots[0].below.length > 0
    if (hidden) roots = roots[0].below
    this.shift = this.focus ? this.focus.depth : hidden ? 1 : 0
    this.level = level ?? Infinity
    this.domains = roots
    const ends = (n) => (n.below.length && n.depth < this.level ? n.below.flatMap(ends) : [n])
    this.leaves = roots.flatMap(ends)
    this.shown = new Set(this.leaves)
  }
  way = (n) => (n ? [...this.way(n.up), n] : [])
  /** The leaves that stand for an id of the data. */
  resolve(id) {
    const n = this.all.get(id)
    if (!n) return []
    const above = this.way(n).find((x) => this.shown.has(x))
    if (above) return [above]
    return this.leaves.filter((l) => this.way(l).includes(n))
  }
  domain = (n) => this.way(n)[this.shift]
  /** A group is at the second level. Capabilities without one, side by side in a domain, count as one group. */
  group(n) {
    const g = this.way(n)[this.shift + 1]
    if (!g) return n
    if (this.isGroup(g)) return g
    const row = this.domain(n).below
    let first = row.indexOf(g)
    while (first > 0 && !this.isGroup(row[first - 1])) first--
    const key = this.domain(n).id + first
    if (!this.rows.has(key)) this.rows.set(key, { id: key, below: [], raw: {}, up: this.domain(n) })
    return this.rows.get(key)
  }
  rows = new Map()
  isGroup = (g) => g.below.length > 0 && g.depth < this.level
  groups = () => [...new Set(this.leaves.map((l) => this.group(l)))]
  /** The value of a leaf: its own one, the mean of all below it, or the one above it. */
  value(n, key) {
    if (filled(n.raw[key])) return n.raw[key]
    const found = []
    const walk = (x) => (filled(x.raw[key]) ? found.push(x.raw[key]) : x.below.forEach(walk))
    n.below.forEach(walk)
    if (found.length) return typeof found[0] === 'number' ? mean(found) : found
    for (let up = n.up; up; up = up.up) if (filled(up.raw[key])) return up.raw[key]
    return undefined
  }
  /** The value of a group: its own one, or the mean of its leaves. */
  mean(g, key) {
    if (this.isGroup(g) && filled(g.raw[key])) return g.raw[key]
    const own = this.leaves.filter((l) => this.group(l) === g).map((l) => this.value(l, key))
    const list = own.filter((v) => v !== undefined)
    return list.length ? mean(list) : undefined
  }
  measure(role) {
    const [key, m] = Object.entries(this.model.measures ?? {}).find(([, m]) => m.role === role) ?? []
    return key && { key, ...m }
  }
  items(role) {
    const set = Object.entries(this.model.sets ?? {}).find(
      ([key, s]) => s.role === role || key === role,
    )?.[1]
    return (set?.items ?? [])
      .map((i, k) => {
        const steps = (i.capabilities ?? []).flatMap((c) => {
          const s = typeof c === 'string' ? { capability: c } : c
          return this.resolve(s.capability).map((node) => ({ ...s, node }))
        })
        return { ...i, id: i.id ?? String(k + 1), steps, nodes: [...new Set(steps.map((s) => s.node))] }
      })
      .filter((i) => i.nodes.length)
  }
  /** Each pair of leaves with a link, once, with the shortest delay. */
  links() {
    const out = new Map()
    for (const l of this.model.links ?? []) {
      const [a, b] = [this.resolve(l.from), this.resolve(l.to)]
      // A link between two groups is a link between some of their capabilities, and only the library knows which.
      if (a.length > 1 || b.length > 1) throw new Unknown()
      if (!a.length || !b.length || a[0] === b[0]) continue
      const key = a[0].id + '>' + b[0].id
      const delay = Math.min(l.delay ?? Infinity, out.get(key)?.delay ?? Infinity)
      out.set(key, { from: a[0], to: b[0], delay: delay === Infinity ? undefined : delay })
    }
    return [...out.values()]
  }
}
/** Months since the year 0, for a date such as `2027-04`. */
const months = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1
const monthNames = [
  ...['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September'],
  ...['October', 'November', 'December'],
]

/** All numbers in a text, without the comma for thousands. */
const numbers = (text) =>
  [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) =>
    Number(m[0].replace(/,(?=\d{3})/g, '').replace(/,$/, '')),
  )
const size = (h) => h.proof.rows.length + (h.proof.more ?? 0)
const has = (text, part) => assert.ok(text.includes(part), `"${text}" must have "${part}"`)
const words = { 1: 'the only', 2: 'both' }
/** `5 of 9 domains`, `all 9 domains`, `both domains`, or `the only domain`. */
const share = (n, all, one, many = one + 's') =>
  n < all
    ? `${n} of ${all} ${many}`
    : all > 2
      ? `all ${all} ${many}`
      : `${words[all]} ${all > 1 ? many : one}`
/** A number as the sentences write it. */
const big = (n) => n.toLocaleString('en-GB')
const lower = (s) => s[0].toLowerCase() + s.slice(1)
/** True when a sentence has a part, also at its start. */
const says = (text, part) => has(lower(text).replace(/^(in|at) .*?, /, '') + '\n' + text, part)

// The first headline of each view -----------------------------------------------------------------

/** How long a failure needs to reach each other one: the shortest way, by looking again until nothing changes. */
function reach(p, from) {
  const links = p.links()
  const timed = links.some((l) => l.delay !== undefined)
  const time = new Map([[from, 0]])
  for (let again = true; again; ) {
    again = false
    for (const l of links) {
      const t = (time.get(l.from) ?? Infinity) + (timed ? (l.delay ?? 24) : 1)
      if (t < (time.get(l.to) ?? Infinity)) {
        time.set(l.to, t)
        again = true
      }
    }
  }
  time.delete(from)
  return { timed, within: (h) => [...time.values()].filter((t) => t <= h).length }
}

/** Let one capability stop and look at all of them in each quarter of an hour. Returns the ones that stop. */
function stopped(p, from, hours, until = 168) {
  const links = p.links()
  const timed = links.some((l) => l.delay !== undefined)
  const suppliers = new Map(p.leaves.map((l) => [l, []]))
  for (const l of links) suppliers.get(l.to).push([l.from, (l.delay ?? (timed ? 24 : 1)) * 4])
  const key = p.measure('restart')?.key
  const restart = (l) => (key ? (p.value(l, key) ?? 0) : 0) * 4
  const since = new Map(),
    ready = new Map(),
    out = new Set([from])
  since.set(from, 0)
  for (let t = 0; t < until * 4; t++) {
    const held = (l) =>
      (l === from && t < hours * 4) ||
      suppliers.get(l).some(([s, wait]) => since.has(s) && t - since.get(s) >= wait)
    for (let again = true; again; ) {
      again = false
      for (const l of [...since.keys()]) {
        if (held(l)) ready.delete(l)
        else if (!ready.has(l)) ready.set(l, t + restart(l))
        if (ready.get(l) <= t) {
          since.delete(l)
          ready.delete(l)
          again = true
        }
      }
    }
    for (let again = true; again; ) {
      again = false
      for (const l of p.leaves)
        if (!since.has(l) && held(l)) {
          since.set(l, t)
          out.add(l)
          again = true
        }
    }
    for (const l of ready.keys()) if (held(l)) ready.delete(l)
  }
  // Without a cold start, a loop that waits for itself stays down. Then this test knows less than the library.
  return { out, stuck: since.size > 0 }
}

/** All that a capability needs, directly or not, or all that need it. */
function closure(links, start, from, to) {
  const seen = new Set()
  const next = [start]
  while (next.length) {
    const x = next.pop()
    for (const l of links)
      if (l[from] === x && !seen.has(l[to])) {
        seen.add(l[to])
        next.push(l[to])
      }
  }
  return seen
}

const isEnd = (state) => /^end(\W*of.*)?$|unsupported|retire/i.test(state ?? '')
const isOld = (state) => /age|old|limited/i.test(state ?? '')
/**
 * What the capabilities of a level are called. The full model has domains and then groups. An open part has groups and
 * then subgroups. A deeper level has its number.
 */
function wordAt(p, depth) {
  const level = depth - p.shift
  if (level === 1) {
    const inside = p.domains.filter((d) => d.below.length)
    if (!inside.length) return 'capability'
    return !p.focus ? 'domain' : inside.length === p.domains.length ? 'group' : 'part'
  }
  if (level === 2) return p.focus ? 'subgroup' : 'group'
  return 'capability at level ' + depth
}
const topWord = (p) => wordAt(p, p.shift + 1)
/** The word for a leaf. One that stands for others has the word of its level. */
const leafWord = (p) =>
  p.leaves.some((l) => l.below.length) ? wordAt(p, top(p.leaves.map((l) => l.depth))) : 'capability'
/** A row that has two capabilities without a group is no group. */
const groupWord = (p) => {
  const groups = p.groups()
  if (!groups.some((g) => p.isGroup(g))) return topWord(p)
  const own = (g) => p.leaves.filter((l) => p.group(l) === g)
  const loose = ([l, ...more]) =>
    more.length && p.leaves.some((x) => p.domain(x) === p.domain(l) && p.isGroup(p.group(x)))
  return groups.some((g) => !p.isGroup(g) && loose(own(g))) ? 'part' : wordAt(p, p.shift + 2)
}
const plural = (w) => w.replace(/^(other )?\w+/, (x) => x.replace(/y$/, 'ie') + 's')
/** What a link of the picture is called. */
const linkWord = (p) => {
  const word = leafWord(p)
  if (!p.leaves.some((l) => l.below.length)) return 'dependency'
  return /at level/.test(word) ? word.replace('capability', 'dependency') : word + ' dependency'
}
const links = (word) => word.replace('dependency', 'dependencies')
const many = (n, word) => `${n} ${n === 1 ? word : plural(word)}`
const manyLinks = (n, word) => `${n} ${n === 1 ? word : links(word)}`

const first = {
  transit(p, s, h) {
    // Without a set of journeys, the picture draws the products as lines.
    const all = p.items(s.support.encoding.journeys).filter((i) => i.nodes.length > 1)
    const plain = all.filter((i) => i.steps.every((x) => x.start === undefined))
    const items = plain.length ? plain : all
    if (items.length === 1) return has(h.text, many(items[0].nodes.length, leafWord(p)))
    const uses = p.leaves.map((l) => [l, items.filter((i) => i.nodes.includes(l)).length])
    const most = top(uses.map((u) => u[1]))
    const best = uses.filter((u) => u[1] === most).map((u) => u[0])
    const picked = items.find((i) => String(i.id) === String(s.values.journey))
    if (picked) {
      const places = new Set(picked.nodes.map((l) => p.domain(l)))
      if (picked.nodes.length > 1) has(h.text, many(picked.nodes.length, leafWord(p)))
      if (/ in \d+ \w+$/.test(h.text)) has(h.text, many(places.size, topWord(p)))
      return assert.equal(size(h), picked.nodes.length)
    }
    if (most < 2) return says(h.text, `no ${leafWord(p)} is on more than one`)
    says(
      h.text,
      most === items.length
        ? most === 2
          ? 'on both '
          : `on all ${most} `
        : `on ${most} of the ${items.length} `,
    )
    if (best.length > 3) says(h.text, `${many(best.length, leafWord(p))} are each`)
    assert.deepEqual([...h.nodes].sort(), best.map((l) => l.id).sort())
    assert.equal(h.proof.rows[0].values[0], most)
  },
  contact(p, s, h) {
    const word = linkWord(p)
    if (/ have the most | no pair has more/.test(h.text)) {
      const [a, b] = h.nodes.map((id) => p.all.get(id))
      // A domain without groups stands for one itself.
      const of = (l, x) => p.way(l).includes(x) || p.group(l) === x
      const n = p
        .links()
        .filter((l) => (of(l.from, a) && of(l.to, b)) || (of(l.from, b) && of(l.to, a))).length
      return assert.match(h.text, RegExp(`border: ${n}$| have ${n} `))
    }
    if (!/split| joins? /.test(h.text)) {
      const across = p.links().filter((l) => p.domain(l.from) !== p.domain(l.to)).length
      const total = p.links().length
      const text = h.text.replace(' of the ', ' of ')
      if (total > 1) says(text, across ? share(across, total, word, links(word)) : `no ${word}`)
      return
    }
    const [a, b] = h.nodes.map((id) => p.all.get(id))
    const between = p
      .links()
      .map((l) => [p.domain(l.from), p.domain(l.to)])
      .filter(([x, y]) => (x === a && y === b) || (x === b && y === a)).length
    says(h.text, between ? manyLinks(between, word) : `no ${word}`)
    assert.equal(size(h), between)
    // It never says that the split is easy when another border has fewer links.
    const order = p.domains
    const next = order.slice(1).map(
      (d, i) =>
        p.links().filter((l) => {
          const pair = [p.domain(l.from), p.domain(l.to)]
          return pair.includes(d) && pair.includes(order[i]) && d !== order[i]
        }).length,
    )
    if (h.text.includes('easy to split')) assert.equal(between, Math.min(...next))
  },
  shockwave(p, s, h) {
    const from = p.all.get(h.nodes[0])
    const { timed, within } = reach(p, from)
    const [one, day] = timed ? [within(1), within(24)] : [within(1), within(4)]
    // A name can have a number, so only the words after it count.
    const end = h.text.replace(/^.* stays down, /, '')
    const said = numbers(end)
    const time = Number(s.values.hours ?? (timed ? 168 : 6))
    if (!within(timed ? 168 : 6)) return has(end, within(Infinity) ? 'within ' : 'no other')
    if (time < (timed ? 168 : 6)) {
      if (within(time) && within(time) < p.leaves.length - 1) assert.equal(said[0], within(time))
      return assert.equal(size(h), within(time))
    }
    if (/ hour and .* day$|directly and/.test(end)) assert.deepEqual([said[0], said.at(-2)], [one, day])
    else if (/ (1 day|4 steps)$/.test(end)) assert.equal(said[0], day)
    else if (/ (1 week|6 steps)\b/.test(end)) assert.deepEqual([day, said[0]], [0, within(timed ? 168 : 6)])
    else assert.deepEqual([said[0], day], [one, one])
  },
  outage(p, s, h) {
    // The hour before the end and a system have other sentences.
    if (s.values.system || !/ stops? .*other capabilit|^If /.test(h.text)) return
    const from = p.all.get(s.values.capability)
    // This test lets one capability stop, and not all that are inside a group.
    if (from.below.length) return 'skipped'
    const { out, stuck } = stopped(p, from, Number(s.values.hours))
    const others = out.size - 1
    if (stuck) return 'skipped'
    if (!others) return says(h.text, 'no other capability stops')
    assert.equal(size(h), others)
    if (/^8 hours|without/.test(h.text)) has(h.text, `stops ${many(others, 'other capability')}`)
    else if (others < p.leaves.length - 1)
      says(h.text, `${others} of ${p.leaves.length - 1} other capabilities`)
  },
  bedrock(p, s, h) {
    const items = p.items('systems')
    const ends = items.filter((i) => isEnd(i.state))
    const many = p.groups().length > 44
    const place = (l) => (many ? p.domain(l) : p.group(l))
    const all = many ? p.domains : p.groups()
    const word = many ? topWord(p) : groupWord(p)
    const above = new Set(ends.flatMap((i) => i.nodes.map(place)))
    if (!ends.length) {
      if (items.some((i) => isOld(i.state))) return
      // A word that CapViz does not know, such as "ended", is no reason to say that the support goes on.
      if (items.some((i) => i.state && i.state !== 'supported'))
        return assert.ok(
          !/none of the|no system/i.test(h.text) && /does not know the state/.test(h.proof.how),
        )
      return (
        items.some((i) => i.state) &&
        assert.match(h.text, /none of the|neither of the|the only system is not/i)
      )
    }
    if (ends.length > 1) says(h.text, share(ends.length, items.length, 'system'))
    says(h.text, share(above.size, all.length, word, plural(word)))
    assert.equal(size(h), above.size)
  },
  compass(p, s, h) {
    const me = p.all.get(s.values.capability)
    const out = p.links().filter((l) => l.from === me).length,
      into = p.links().filter((l) => l.to === me).length
    const text = h.text
      .replace(/^In .*?, (?=\d|no |the )/i, '')
      // The name can have its place after it, such as "Twin (Group 0.1)".
      .replaceAll(me.name, '')
      .replaceAll(me.short, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/ at level \d/g, '')
    if (out && into) assert.deepEqual(numbers(text), / it needs /.test(text) ? [out, into] : [out])
    else if (out || into) assert.equal(numbers(text).at(-1), out || into)
    assert.equal(size(h), out + into)
  },
  iceberg(p, s, h) {
    const seen = p.measure('visibility')
    if (!seen || s.values.top) return
    const cost = p.measure('cost')
    const [low, high] = seen.domain ?? [0, 100]
    const dark = p.leaves.filter((l) => (p.value(l, seen.key) ?? -Infinity) < (low + high) / 2)
    // When no capability is half in sight, the picture uses the journeys, and this test does not know that.
    if (dark.length === p.leaves.length) return
    const money = (l) => Math.max(0, p.value(l, cost.key) ?? 0)
    // A higher level needs the sum of the money, and that is not the mean that this test knows.
    if (p.leaves.some((l) => l.below.length)) return
    const part = Math.round((100 * sum(dark.map(money))) / sum(p.leaves.map(money)))
    says(h.text, `${part}% of the ${lower(cost.label ?? 'cost')}`)
    if (/capabilities$/.test(h.text)) has(h.text, `${dark.length} of ${p.leaves.length} capabilities`)
    assert.equal(size(h), dark.length)
  },
  clockwork(p, s, h) {
    if (Number(s.values.cuts)) return
    const links = p.links()
    const after = new Map(p.leaves.map((l) => [l, closure(links, l, 'from', 'to')]))
    const inside = p.leaves.filter((l) => after.get(l).has(l))
    const loops = new Set(inside.map((l) => inside.find((x) => after.get(l).has(x) && after.get(x).has(l))))
    const behind = p.leaves.filter((l) => !inside.includes(l) && inside.some((x) => after.get(x).has(l)))
    if (!inside.length) return says(h.text, `no ${leafWord(p)} waits for itself`)
    says(h.text, inside.length === p.leaves.length ? '' : String(inside.length))
    says(h.text, loops.size === 1 ? 'in one loop' : `in ${loops.size} loops`)
    if (behind.length) says(h.text, `${behind.length} more wait`)
    assert.equal(size(h), inside.length + behind.length)
  },
  division(p, s, h) {
    const [kind, id] = String(s.values.part).includes(':') ? s.values.part.split(':') : ['', s.values.part]
    const items = kind
      ? p.items(kind)
      : p.domains.map((d) => ({ id: d.id, nodes: p.leaves.filter((l) => p.domain(l) === d) }))
    const me = items.find((i) => String(i.id) === id)
    const shared = new Set(kind ? items.filter((i) => i !== me).flatMap((i) => i.nodes) : [])
    const own = me.nodes.filter((l) => !shared.has(l))
    // A link must be cut when the part needs one that it does not have, or when the rest needs one that leaves.
    const cuts = p
      .links()
      .filter(
        (l) =>
          (me.nodes.includes(l.to) && !me.nodes.includes(l.from)) ||
          (own.includes(l.from) && !own.includes(l.to)),
      )
    const copies = new Set([...cuts.map((l) => l.from), ...me.nodes.filter((l) => shared.has(l))])
    if (!copies.size) return says(h.text, 'without a copy')
    has(h.text, `${copies.size} `)
    if (cuts.length) has(h.text, manyLinks(cuts.length, linkWord(p)))
    else has(h.text, `no ${linkWord(p)}`)
    assert.equal(size(h), copies.size)
  },
  pinball(p, s, h) {
    if (s.values.by === 'units') return
    const item = [...p.items('journeys'), ...p.items('products')].find(
      (i) => String(i.id) === s.values.journey && h.text.includes(i.name),
    )
    if (!item) return
    const steps = [...item.steps].sort((a, b) => (a.start ?? 0) - (b.start ?? 0))
    if (steps.some((x) => x.start !== undefined)) return
    const way = steps.map((x) => p.domain(x.node))
    const changes = way.filter((d, i) => i && d !== way[i - 1]).length
    const text = h.text.replace(item.name, '')
    if (!changes) return has(text, 'stays in one')
    has(
      text,
      `changes hands ${changes === 1 ? 'once' : changes === 2 ? 'twice' : changes + ' times'} in ${steps.length} steps`,
    )
    assert.equal(h.proof.rows.filter((r) => r.values[2]).length <= changes, true)
    if (!h.proof.more) assert.equal(h.proof.rows.filter((r) => r.values[2]).length, changes)
  },
  pulse(p, s, h) {
    const m = p.measure('load')
    const load = p
      .groups()
      .map((g) => loadOf(p, g, m.key))
      .filter(Boolean)
    if (m.limit === undefined || load.length < 2) return
    const over = load[0].map((_, i) => load.filter((v) => v[i] > m.limit).length)
    const most = top(over)
    const word = groupWord(p)
    if (!most) return says(h.text, `no ${word} has more work than its limit`)
    says(h.text, share(most, load.length, word, plural(word)))
    const at = over.flatMap((n, i) => (n === most ? [i] : []))
    if (at.length === 1)
      says(h.text, load[0].length === 12 && m.labels ? monthNames[at[0]] : ` ${at[0] + 1}`)
    else assert.ok(!/busiest time is/.test(h.text))
    assert.equal(size(h), most)
  },
  score(p, s, h) {
    const item = p.items('journeys').find((i) => String(i.id) === String(s.values.journey))
    if (!item || !/at the same time/.test(h.text) || /never/.test(h.text)) return
    const notes = item.steps.filter((x) => x.start !== undefined && x.end !== undefined)
    // Look at many moments. One of them must have as many domains as the headline says.
    const [a, b] = [Math.min(...notes.map((x) => x.start)), top(notes.map((x) => x.end))]
    const counts = Array.from({ length: 4000 }, (_, i) => a + ((i + 0.5) / 4000) * (b - a)).map(
      (t) => new Set(notes.filter((x) => x.start <= t && t < x.end).map((x) => p.domain(x.node))).size,
    )
    const word = topWord(p)
    has(h.text, share(top(counts), p.domains.length, word, plural(word)))
    // The rows are steps that are all at work at one moment.
    const from = top(h.proof.rows.map((r) => r.values[1])),
      to = Math.min(...h.proof.rows.map((r) => r.values[2]))
    assert.ok(from < to, 'the steps of the proof are at work at the same time')
    if (!h.proof.more) assert.equal(new Set(h.proof.rows.map((r) => r.values[0])).size, top(counts))
  },
  loom(p, s, h) {
    const items = p.items('programmes')
    if (!items.every((i) => typeof i.start === 'string') || items.length < 2) return
    const time = items.map((i) => [months(i.start), months(i.end)])
    const long = top(time.map((t) => t[1])) - Math.min(...time.map((t) => t[0]))
    if (long <= 8 || long > 48) return
    const many = p.groups().length > 44
    const all = many ? p.domains : p.groups()
    const quarter = (m) => Math.floor(m / 3)
    const load = all.map((g) => {
      const own = items.flatMap((i, k) =>
        i.nodes.some((l) => (many ? p.domain(l) : p.group(l)) === g) ? [time[k]] : [],
      )
      const at = own.map(
        ([a]) => own.filter(([x, y]) => quarter(x) <= quarter(a) && quarter(a) <= quarter(y)).length,
      )
      return own.length ? top(at) : 0
    })
    const most = top(load)
    if (most === 1) return says(h.text, 'no two programmes change the same')
    if (!most) return
    says(h.text, `${most} programmes`)
    assert.equal(h.nodes.length, load.filter((n) => n === most).length)
    if (h.nodes.length === 1) assert.equal(size(h), most)
  },
  redline(p, s, h) {
    // One domain is hidden, and it is a change when the other version shows it.
    if (((p.model.baseline?.roots ?? p.model.roots).length === 1) !== (p.model.roots.length === 1)) return
    const old = new Plain(p.model.baseline, { focus: p.focus && p.model.baseline ? p.focus.id : undefined })
    const inside = (q) =>
      new Map(
        [...q.all.values()].filter((n) => !p.focus || q.way(n).includes(q.focus)).map((n) => [n.id, n]),
      )
    const [now, was] = [inside(p), inside(old)]
    if (p.focus) for (const m of [now, was]) m.delete(p.focus.id)
    const up = (n) => (p.focus && n.up?.id === p.focus.id ? undefined : n.up?.id)
    const both = [...now.values()].filter((n) => was.has(n.id))
    const parts = {
      new: now.size - both.length,
      gone: was.size - both.length,
      renamed: both.filter((n) => n.name !== was.get(n.id).name).length,
      moved: both.filter((n) => up(n) !== up(was.get(n.id))).length,
    }
    const all = sum(Object.values(parts))
    if (all === 1) return says(h.text, 'one change since')
    if (!all) return assert.match(h.text, /same as in the earlier|no capability is new/i)
    has(h.text, `${all} changes`)
    for (const [word, n] of Object.entries(parts))
      if (n) has(h.text, `${n} ${word}`)
      else assert.ok(!h.text.includes(' ' + word))
    assert.equal(size(h), all)
  },
  zipper(p, s, h) {
    const [ours, theirs, choice] = ['maturity', 'partner', 'decision'].map((r) => p.measure(r)?.key)
    const rows = p
      .groups()
      .filter((g) => p.mean(g, ours) !== undefined && p.mean(g, theirs) !== undefined)
      .map((g) => ({ g, v: choice && voteOf(p, g, choice) }))
    if (!choice) return
    for (const [word, start] of [
      ['ours', /keep ours in (all |both |the only )?(\d*)/],
      ['theirs', /use .*? in (all |both |the only )?(\d*)/],
      ['new', /build (?:new in )?(all |both |the only )?(\d*)/],
    ]) {
      const n = rows.filter((r) => r.v === word).length
      if (h.text.includes(' have a decision') || h.text.includes(' has a decision')) {
        if (n) has(h.text, `${n} ${word}`)
        continue
      }
      const found = start.exec(h.text)
      assert.equal(Boolean(found), n > 0, word)
      if (found && !found[1]) assert.equal(Number(found[2]), n, word)
      if (found?.[1]) assert.equal(n, rows.length, word)
    }
    const open = rows.filter((r) => !r.v).length
    if (open && open < rows.length && !/ ha(ve|s) a decision/.test(h.text))
      has(h.text, `${open} ${open === 1 ? 'is' : 'are'} open`)
    assert.equal(size(h), rows.length)
  },
  eyes(p, s, h) {
    const items = p.items('programmes')
    const gaps = gapsOf(p)
    const dark = gaps.filter((g) => !items.some((i) => i.nodes.includes(g.l)))
    if (Number(s.values.month)) {
      const at = Math.min(...items.map((i) => months(i.start))) + Number(s.values.month) - 1
      const runs = (i) => months(i.start) <= at && months(i.end) >= at
      const work = gaps.filter((g) => items.some((i) => i.nodes.includes(g.l) && runs(i)))
      const wait = gaps.filter(
        (g) => !work.includes(g) && items.some((i) => i.nodes.includes(g.l) && months(i.start) > at),
      )
      has(h.text, `${monthNames[at % 12]} ${Math.floor(at / 12)}`)
      const some = gaps.length > 1 ? `${work.length || 'any'} of the ${gaps.length} ` : 'the only '
      has(h.text, `${work.length ? 'a' : 'no'} programme works on ${some}${leafWord(p).slice(0, 5)}`)
      return assert.equal(size(h), work.length + wait.length)
    }
    const word = leafWord(p)
    if (!gaps.length) return assert.match(h.text, /is below its target$/)
    const start = `${dark.length ? 'no' : 'a'} programme works on `
    if (gaps.length === 1) return says(h.text, `${start}the only ${word} below its target`)
    const mean = p.leaves.some((l) => l.below.length) ? 'that are on average ' : ''
    const end = `${plural(word)} ${mean}below their target`
    if (!dark.length)
      says(h.text, `${start}${gaps.length === 2 ? 'both' : `each of the ${big(gaps.length)}`} ${end}`)
    else if (dark.length < gaps.length)
      says(h.text, `${start}${big(dark.length)} of the ${big(gaps.length)} ${end}`)
    else says(h.text, `${start}${gaps.length === 2 ? 'the two' : `any of the ${big(gaps.length)}`} ${end}`)
    assert.equal(size(h), dark.length || gaps.length)
  },
  forecast(p, s, h) {
    const load = p.measure('load')
    if (!p.items('programmes').every((i) => typeof i.start === 'string') || !p.model.asOf || !load.labels)
      return
    if (load.labels.length !== 12 || load.limit === undefined) return
    const inGroups = p.groups().some((g) => p.isGroup(g))
    const places = (inGroups || p.leaves.length > 140 ? p.groups() : p.leaves).filter((g) =>
      inGroups ? loadOf(p, g, load.key) : p.value(g, load.key),
    )
    const grade = p.measure('maturity')
    const items = p.items('programmes')
    const start = months(p.model.asOf) + 1
    // The storms of each month, where the first one is the month after the date of the model.
    const storms = Array.from({ length: 12 }, (_, k) => {
      const month = start + k
      return places.filter((g) => {
        const v = inGroups ? loadOf(p, g, load.key) : p.value(g, load.key)
        if (!v) return false
        const own = v.filter((_, i) => Math.floor((i * 12) / v.length + 1e-9) === month % 12)
        const work = items.filter(
          (i) =>
            i.nodes.some((l) => l === g || p.group(l) === g) &&
            months(i.start) <= month &&
            months(i.end) >= month,
        )
        const level = inGroups ? p.mean(g, grade.key) : p.value(g, grade.key)
        const [low, high] = grade.domain
        const weak =
          level === undefined ? 0 : 10 * (1 - Math.min(1, Math.max(0, (level - low) / (high - low))))
        return (100 * mean(own)) / load.limit + 5 * work.length + weak > 100 + 1e-9
      }).length
    })
    const picked = Number(s.values.month)
    const usual = s.params.find((x) => x.key === 'month').default
    const name = (k) => monthNames[(start + k) % 12]
    if (picked !== Number(usual)) {
      has(h.text, name(picked - 1))
      if (!storms[picked - 1]) return says(h.text, 'no ')
      return says(h.text, share(storms[picked - 1], places.length, '', '').trim())
    }
    const most = top(storms)
    if (!most) return says(h.text, 'no ')
    const worst = storms.flatMap((n, k) => (n === most ? [name(k)] : []))
    if (worst.length < 4) for (const m of worst) has(h.text, m)
    says(h.text, share(most, places.length, '', '').trim())
    assert.equal(size(h), most)
  },
  arrivals(p, s, h) {
    const items = p.items('programmes')
    const gate = s.values.gate && p.all.get(s.values.gate)
    const gaps = gapsOf(p, 1e-9).filter((g) => !gate || p.domain(g.l) === gate)
    const ends = gaps
      .map((g) => items.filter((i) => i.nodes.includes(g.l)).map((i) => i.end))
      .filter((e) => e.length)
    const none = gaps.length - ends.length
    if (!gaps.length) return assert.match(h.text, /at (its|their) target/)
    const text = gate ? h.text.replace(gate.short, '').replace(gate.name, '') : h.text
    const late = /(\d+) (is|are) late/.exec(text)
    const closes = ends.length - Number(late?.[1] ?? 0)
    const count = p.leaves.some((l) => l.below.length)
      ? `${big(gaps.length)} ${plural(leafWord(p))} that are on average below their target`
      : `${big(gaps.length)} gaps to the target`
    if (!ends.length)
      return assert.ok(
        gaps.length < 2 || (/no programme works on any of the /i.test(text) && text.includes(count)),
      )
    // The date of the model can make an end late, and this test does not know it.
    if (/none of|still open/.test(text)) return
    if (closes < gaps.length) has(text, `${big(closes)} of the ${count}`)
    else if (gaps.length > 1)
      has(text.toLowerCase(), gaps.length > 2 ? `all ${count}` : count.replace('2 ', 'both '))
    const said = /nobody works on (?:the other )?(\d+)/.exec(text)
    if (said) assert.equal(Number(said[1]), none)
    if (!late && ends.every((e) => e.every((x) => typeof x === 'string'))) {
      const last = top(ends.flat().map(months))
      has(text, `${monthNames[last % 12]} ${Math.floor(last / 12)}`)
    }
    assert.equal(
      sum(h.proof.rows.map((r) => r.values[0])),
      h.proof.more ? sum(h.proof.rows.map((r) => r.values[0])) : gaps.length,
    )
  },
  table(p, s, h) {
    const item = p.items('programmes').find((i) => String(i.id) === String(s.values.programme))
    const units = p.items('units')
    const seats = units.length
      ? units.filter((u) => u.nodes.some((l) => item.nodes.includes(l))).length
      : new Set(item.nodes.map((l) => p.domain(l))).size
    const feel = new Set(
      p
        .links()
        .filter((l) => item.nodes.includes(l.from) && !item.nodes.includes(l.to))
        .map((l) => l.to),
    ).size
    const text = h.text.replace(item.name, '')
    if (!seats) return
    const kind = units.length ? 'unit' : topWord(p)
    if (/changes the work of/.test(text)) {
      const all = units.length || p.domains.length
      if (all > 1) says(text, `the work of ${share(seats, all, kind, plural(kind))}`)
      const said = /(\d+) other .* feels? it/.exec(text)
      if (said) assert.equal(Number(said[1]), feel)
      assert.equal(size(h), seats + feel)
    }
  },
  ascent(p, s, h) {
    const least = Number(s.values.gap)
    const usual = s.params.find((x) => x.key === 'capability').default
    const gaps = gapsOf(p, 0, least - 1e-9).map((g) => g.l)
    if (gaps.length < 2 || !gaps.length) return
    const links = p.links().filter((l) => gaps.includes(l.from) && gaps.includes(l.to))
    const after = new Map(gaps.map((l) => [l, closure(links, l, 'from', 'to')]))
    const before = new Map(gaps.map((l) => [l, closure(links, l, 'to', 'from')]))
    for (const m of [after, before]) for (const [l, set] of m) set.delete(l)
    if (s.values.capability !== usual && gaps.includes(p.all.get(s.values.capability))) {
      const me = p.all.get(s.values.capability)
      const [b, a] = [before.get(me).size, after.get(me).size]
      if (b) assert.match(h.text, RegExp(`waits? for ${b} other`))
      else has(h.text, 'can start now')
      if (/ for it$/.test(h.text)) has(h.text, a ? `${a} ` : 'no ')
      return assert.equal(size(h), a + b)
    }
    // A capability can start when it needs no other one, or only those that also need it.
    const free = gaps.filter((l) => [...before.get(l)].every((x) => after.get(l).has(x)))
    if (/^(In .*, )?improve/i.test(h.text)) {
      const most = top(free.map((l) => after.get(l).size))
      const best = free.filter((l) => after.get(l).size === most)
      assert.deepEqual([...h.nodes].sort(), best.map((l) => l.id).sort())
      if (!/together/.test(h.text)) says(h.text, `: ${most} other`)
      assert.equal(size(h), free.length)
    } else if (/can start now/.test(h.text)) {
      const word = leafWord(p)
      if (/^(In .*, )?only 1 of the/i.test(h.text)) assert.equal(free.length, 1)
      else if (free.length < gaps.length)
        assert.match(h.text, RegExp(`\\b${free.length} of (the )?${many(gaps.length, word)}`))
      else has(lower(h.text), share(gaps.length, gaps.length, word, plural(word)))
    }
  },
}
/** The gaps to the target that are larger than `more` and at least `least`. */
const gapsOf = (p, more = 0, least = 0) => {
  const [now, goal] = [p.measure('maturity').key, p.measure('target').key]
  return p.leaves
    .map((l) => ({ l, gap: (p.value(l, goal) ?? NaN) - (p.value(l, now) ?? NaN) }))
    .filter((g) => g.gap > more && g.gap >= least)
}
/** The load of a group: its own list, the list above it, or the mean of its capabilities. */
function loadOf(p, g, key) {
  if (p.isGroup(g) && filled(g.raw[key])) return g.raw[key]
  const lists = p.leaves
    .filter((l) => p.group(l) === g)
    .map((l) => p.value(l, key))
    .filter(Array.isArray)
  return lists.length ? lists[0].map((_, i) => mean(lists.map((v) => v[i]))) : undefined
}
/** The decision that most capabilities of a group have. When two are equal, the first one in the list. */
function voteOf(p, g, key) {
  if (p.isGroup(g) && filled(g.raw[key])) return g.raw[key]
  const votes = p.leaves.filter((l) => p.group(l) === g).flatMap((l) => p.value(l, key) ?? [])
  const n = (v) => votes.filter((x) => x === v).length
  return [...new Set(votes)].sort((a, b) => n(b) - n(a))[0]
}

// All headlines ---------------------------------------------------------------------------------

const few = 90
/** What must be true for each headline, whatever the model is. */
function sound(atlas, scene, list, where) {
  const known = (id) => atlas.full.find(id) ?? atlas.full.baseline?.full.find(id)
  assert.ok(list.length <= 4, where + ' has ' + list.length + ' headlines')
  assert.equal(new Set(list.map((h) => h.text)).size, list.length, where + ' says one thing two times')
  for (const [i, h] of list.entries()) {
    const at = `${where} ${i + 1}: "${h.text}"`
    const all = [h.text, h.proof.how, ...h.proof.columns].join('\n')
    assert.ok(!/NaN|undefined|null|Infinity|\[object|  | ,|,,/.test(all), at + '\n' + all)
    // One of something has no plural, and more than one has one.
    assert.ok(
      !/(^|[^\w.,-])1 (other )?(capabilities|groups|domains|parts|subgroups|dependencies|links|units|systems|programmes|steps|gaps|days|hours|weeks|copies|cuts|storms|loops|changes|journeys|rows)\b/.test(
        all,
      ),
      at + '\n' + all,
    )
    assert.ok(!/(^|\D)0 (of|capabilities|others?|groups|gaps|dependencies)\b/.test(h.text), at)
    assert.ok(!/\ball [12] |\b(\d+) of (the )?\1 /.test(h.text), at)
    assert.ok(!/\.$/.test(h.text), at + ' has a full stop')
    assert.ok(/^[^a-z]/.test(h.text) || atlas.full.nodes.some((n) => h.text.startsWith(n.short)), at)
    // Only a first headline can be longer, when the names are long.
    if (i) assert.ok(h.text.length <= few, at + ' is too long')
    assert.ok(/\.$/.test(h.proof.how), at + ' has a rule without a full stop')
    for (const id of h.nodes)
      assert.ok(atlas.find(id) ?? scene.atlas.find(id), at + ' has the unknown id ' + id)
    assert.equal(new Set(h.nodes).size, h.nodes.length, at)
    assert.ok(h.proof.rows.length <= 12)
    for (const r of h.proof.rows) {
      assert.ok(r.id === undefined || known(r.id), at + ' has a row with the unknown id ' + r.id)
      assert.equal(
        r.values.length,
        h.proof.columns.length,
        at + ' has a row with other columns: ' + JSON.stringify(r),
      )
      for (const v of r.values)
        assert.ok(v === undefined || typeof v === 'string' || Number.isFinite(v), at)
    }
    // A largest one is larger than the next one, also in the proof.
    if (/more than any other/.test(h.text)) {
      const k = h.proof.rows[0].values.findIndex((v) => typeof v === 'number')
      const named = h.proof.rows.filter((r) => h.text.includes(r.name)).length
      const each = /are each| each,/.test(h.text) ? named || h.nodes.length : 1
      const [a, b] = [h.proof.rows[0], h.proof.rows[each]].map((r) => r?.values[k])
      if (each < 4 && k >= 0 && b !== undefined)
        assert.ok(a > b, at + ' is not true for ' + a + ' and ' + b)
    }
  }
}

/** All pictures of a model that have their data, and their headlines. Returns the number of first headlines tested. */
function check(model, name, options = {}, atlas = new Atlas(model), ids = mine) {
  let tested = 0
  for (const id of ids) {
    const scene = picture(atlas, id, options)
    if (!scene) continue
    const list = headlines(scene)
    const where = `${name} ${id} ${JSON.stringify(options)}`
    sound(atlas, scene, list, where)
    if (!list.length) continue
    // The headline says what it counts: the capabilities of the last level, or the ones of the picture.
    const deep =
      ['eyes', 'arrivals'].includes(id) &&
      !/ on average | groups? | subgroups? | at level \d/.test(list[0].text)
    const plain = new Plain(model, {
      focus: id === 'outage' ? undefined : options.focus,
      level: deep ? undefined : shownAt(id, atlas, scene),
    })
    try {
      first[id](plain, scene, list[0])
      tested++
    } catch (e) {
      if (e instanceof Unknown) continue
      e.message = `${where}: "${list[0].text}"\n${e.message}`
      throw e
    }
  }
  return tested
}
/** The level of the picture, for a view whose sentence is the same at each level. */
const shownAt = (id, atlas, scene) =>
  atlas.full.levels.length > 3 && !['outage', 'redline', 'pulse', 'zipper'].includes(id)
    ? Math.max(...scene.atlas.leaves.map((l) => atlas.full.find(l.id).depth))
    : undefined

for (const name of samples)
  test(`${name}: the numbers are true, and the sentences are correct`, () => {
    const model = read(name)
    const tested = check(model, name)
    if (name !== 'small-city') assert.ok(tested >= 18, 'only ' + tested + ' views')
  })

test('an opened domain has its own numbers and says so', () => {
  for (const name of ['retail-bank', 'city-hospital', 'telecom-operator']) {
    const model = read(name)
    const atlas = new Atlas(model)
    for (const d of model.roots) {
      check(model, name, { focus: d.id }, atlas)
      for (const id of mine.filter((x) => x !== 'outage')) {
        const scene = picture(atlas, id, { focus: d.id })
        for (const h of scene ? headlines(scene) : []) {
          assert.ok(
            h.text.startsWith(`In ${d.short ?? d.name},`) || h.text.startsWith(`In ${d.name},`),
            h.text,
          )
        }
      }
    }
  }
})

test('other settings give other sentences, and they are true too', () => {
  let changed = 0
  for (const name of ['retail-bank', 'university']) {
    const model = read(name)
    const atlas = new Atlas(model)
    for (const id of mine) {
      const usual = picture(atlas, id)
      if (!usual) continue
      const before = headlines(usual)[0]?.text
      for (const p of usual.params) {
        const all =
          p.type === 'capability'
            ? atlas.leaves.map((l) => l.id)
            : p.type === 'range'
              ? [p.min, (p.min + p.max) / 2, p.max].map(
                  (v) => p.min + Math.round((v - p.min) / p.step) * p.step,
                )
              : p.options.map((o) => o.value)
        const some = all.filter((_, i) => i % Math.ceil(all.length / 9) === 0)
        for (const value of some) {
          check(model, name, { params: { [p.key]: value } }, atlas, [id])
          const now = headlines(draw(atlas, viewOf.get(id), { params: { [p.key]: value } }))[0]?.text
          if (now !== before) changed++
        }
      }
    }
  }
  assert.ok(changed > 80, 'only ' + changed + ' settings change the headline')
})

test('a large model: each sentence names its level, or counts the last one', () => {
  const model = read('universal-bank')
  const atlas = new Atlas(model)
  assert.ok(check(model, 'universal-bank', {}, atlas) >= 18)
  for (const id of ['2', '5', '11']) check(model, 'universal-bank', { focus: id }, atlas)
  // A reader who does not see the picture takes "capabilities" for the ones of the last level. A sentence about a
  // higher level has another word, and one about the last level says in its proof that the picture combines them.
  for (const id of mine) {
    const scene = picture(atlas, id)
    for (const h of scene ? headlines(scene) : []) {
      assert.ok(!/^At level/.test(h.text), h.text)
      if (/\bcapabilit(y|ies)\b(?! at level)/.test(h.text) && !['outage', 'redline'].includes(id))
        assert.match(h.proof.how, /at the last level|the picture combines them/, id + ': ' + h.text)
    }
  }
  // The outage view follows each capability at the last level.
  const scene = picture(atlas, 'outage')
  const [h] = headlines(scene)
  assert.ok(size(h) > 1000)
  assert.equal(numbers(h.text.replace(/^.*?hours/, ''))[0], size(h))
})

test('a headline takes less than a moment, also for a large model', () => {
  const atlas = new Atlas(read('universal-bank'))
  for (const id of mine) {
    const scene = picture(atlas, id)
    if (!scene) continue
    const start = performance.now()
    headlines(scene)
    // It is below 50 ms on a quiet computer. The test permits more, because other tests run beside it.
    assert.ok(performance.now() - start < 400, id)
  }
})

test('all rows are there for a person who wants to count again', () => {
  for (const name of ['retail-bank', 'universal-bank']) {
    const atlas = new Atlas(read(name))
    for (const { id } of views) {
      const scene = picture(atlas, id)
      if (!scene) continue
      const [short, long] = [headlines(scene), headlines(scene, { rows: Infinity })]
      assert.deepEqual(
        long.map((h) => h.text),
        short.map((h) => h.text),
      )
      for (const [i, h] of long.entries()) {
        const at = `${name} ${id}: ${h.text}`
        assert.equal(h.proof.more, undefined, at)
        assert.equal(h.proof.rows.length, size(short[i]), at)
        assert.deepEqual(h.proof.rows.slice(0, 12), short[i].proof.rows, at)
        assert.ok(
          h.proof.rows.every((r) => r.name && r.values.length === h.proof.columns.length),
          at,
        )
        // The text says how many there are, but only when some are missing.
        const all = `The complete list has ${big(h.proof.rows.length)} rows.`
        assert.equal(short[i].proof.how, short[i].proof.more ? `${h.proof.how} ${all}` : h.proof.how, at)
      }
    }
  }
  const [none] = headlines(picture(new Atlas(read('retail-bank')), 'eyes'), { rows: 0 })
  assert.deepEqual([none.proof.rows.length, none.proof.more], [0, 14])
})

test('a stop and a failure that stays do not disagree', () => {
  // The outage ends after some hours, and the wave does not. So each one that an outage stops is also in the wave,
  // and not later there.
  const model = read('retail-bank')
  const atlas = new Atlas(model)
  let seen = 0
  for (const l of atlas.leaves) {
    const all = (id, params) => headlines(draw(atlas, viewOf.get(id), { params }), { rows: Infinity })
    const [stop] = all('outage', { capability: l.id, hours: 8 })
    const day = all('shockwave', { capability: l.id, hours: 24 })[0]
    const soon = new Map(day.proof.rows.map((r) => [r.id, r.values[0]]))
    for (const r of stop.proof.rows) {
      if (typeof r.values[0] !== 'number' || r.values[0] > 24) continue
      assert.ok(soon.get(r.id) <= r.values[0], `${l.name} and ${r.name}: ${soon.get(r.id)}, ${r.values[0]}`)
      seen++
    }
    assert.match(day.text, / stays down, /)
    assert.match(day.proof.how, /In the view Outage it starts again/)
  }
  assert.ok(seen > 150, 'only ' + seen + ' pairs')
})

// Unusual models ----------------------------------------------------------------------------------

const cap = (id, name, data = {}) => ({ id, name, ...data })
const measures = {
  maturity: { role: 'maturity', domain: [1, 5] },
  target: { role: 'target', domain: [1, 5] },
  importance: { role: 'importance', domain: [1, 5] },
  cost: { role: 'cost', aggregate: 'sum', unit: 'million euro' },
  load: { role: 'load', limit: 4 },
  partner: { role: 'partner', domain: [1, 5] },
  decision: { role: 'decision', type: 'category' },
}
const all = [1, 2, 3, 4, 5, 6]
const plainData = {
  maturity: 3,
  target: 4,
  importance: 3,
  cost: 1,
  load: [5, 5, 5, 5],
  partner: 3,
  decision: 'ours',
}
const equal = () => ({
  name: 'Equal',
  asOf: '2027-01-01',
  roots: all.map((d) => ({
    id: 'd' + d,
    name: 'Domain ' + d,
    children: [1, 2].map((k) => cap(`c${d}${k}`, `Cap ${d}${k}`, { ...plainData })),
  })),
  measures,
  links: all.flatMap((d) => [
    { from: `c${d}1`, to: `c${d}2`, delay: 1 },
    { from: `c${d}2`, to: `c${(d % 6) + 1}1`, delay: 1 },
  ]),
  sets: {
    journeys: {
      role: 'journeys',
      items: all.map((d) => ({ id: 'j' + d, name: 'J' + d, capabilities: [`c${d}1`, `c${(d % 6) + 1}1`] })),
    },
    systems: {
      role: 'systems',
      items: all.map((d) => ({
        id: 's' + d,
        name: 'S' + d,
        state: 'end-of-support',
        capabilities: [`c${d}1`],
      })),
    },
    units: {
      role: 'units',
      items: all.map((d) => ({ id: 'u' + d, name: 'U' + d, capabilities: [`c${d}1`, `c${d}2`] })),
    },
    products: {
      role: 'products',
      items: all.map((d) => ({ id: 'p' + d, name: 'P' + d, capabilities: [`c${d}1`] })),
    },
    programmes: {
      role: 'programmes',
      items: all.map((d) => ({
        id: 'g' + d,
        name: 'G' + d,
        start: '2027-01',
        end: '2027-12',
        capabilities: [`c${d}1`, `c${d}2`],
      })),
    },
  },
})
const texts = (model, id, options) => {
  const scene = picture(new Atlas(model), id, options)
  return scene ? headlines(scene).map((h) => h.text) : undefined
}

test('when all values are equal, no capability is the largest one', () => {
  check(equal(), 'equal')
  for (const id of mine)
    for (const text of texts(equal(), id) ?? [])
      assert.ok(
        !/more than any other|the strongest|the busiest|the best time|the easiest|the largest/.test(text),
        text,
      )
  assert.equal(
    texts(equal(), 'transit')[0],
    '6 capabilities are each on 2 of the 6 journeys, and no other one is on more',
  )
  assert.equal(
    texts(equal(), 'eyes')[0],
    'A programme works on each of the 12 capabilities below their target',
  )
  assert.equal(texts(equal(), 'clockwork')[0], 'All 12 capabilities wait for each other in one loop')
})

test('two equal maxima are both in the sentence', () => {
  const model = equal()
  model.sets.journeys.items.push({ id: 'x', name: 'X', capabilities: ['c11', 'c31'] })
  const [text] = texts(model, 'transit')
  assert.match(text, /^Cap 11 and Cap 31 are each on 3 of the 7 journeys/)
  model.roots[1].children[0].load = [5, 9, 5, 5]
  model.measures = { ...measures, load: { role: 'load' } }
  model.roots[2].children[1].load = [5, 5, 9, 5]
  // The mean of the domain is the same for both.
  assert.equal(texts(model, 'pulse')[0], 'The highest load is 7, in 2 domains')
})

test('a model with one domain, and a model with one capability', () => {
  const small = equal()
  const ids = new Set(['c11', 'c12'])
  const only = (list) => list.map((i) => ({ ...i, capabilities: i.capabilities.filter((c) => ids.has(c)) }))
  const one = {
    ...small,
    roots: small.roots.slice(0, 1),
    links: small.links.slice(0, 1),
    sets: Object.fromEntries(
      Object.entries(small.sets).map(([k, s]) => [k, { ...s, items: only(s.items.slice(0, 2)) }]),
    ),
  }
  check(one, 'one domain')
  assert.equal(texts(one, 'outage')[0], 'If Cap 11 stops for 8 hours, the only other capability stops too')
  const single = {
    name: 'Single',
    roots: [cap('c11', 'Everything', { ...plainData })],
    measures,
    links: [],
    sets: { journeys: one.sets.journeys, programmes: one.sets.programmes, systems: one.sets.systems },
  }
  check(single, 'one capability')
  assert.equal(
    texts(single, 'eyes')[0],
    'A programme works on the only capability below its target: Everything',
  )
})

test('no measures, no sets, empty sets and values that are absent', () => {
  const bare = {
    name: 'Bare',
    roots: [{ id: 'a', name: 'A', children: [cap('a1', 'One'), cap('a2', 'Two')] }, cap('b', 'B')],
  }
  check(bare, 'bare')
  check({ ...bare, links: [{ from: 'a1', to: 'b' }] }, 'only a link')
  const sparse = {
    ...bare,
    roots: [
      {
        id: 'a',
        name: 'Alpha',
        children: [
          {
            id: 'g',
            name: 'Group one',
            children: [
              cap('a1', 'One', { maturity: 2 }),
              cap('a2', 'Two', { target: 4 }),
              cap('a3', 'Three'),
            ],
          },
          cap('h', 'Loose'),
        ],
      },
      {
        id: 'b',
        name: 'Beta',
        children: [
          cap('b1', 'Four', { maturity: 120, target: 150, cost: -5 }),
          cap('b2', 'Five', { maturity: -20, target: 150 }),
        ],
      },
      { id: 'e', name: 'Empty' },
    ],
    measures: {
      maturity: { role: 'maturity', unit: '%' },
      target: { role: 'target', unit: '%' },
      cost: { role: 'cost' },
    },
    links: [
      { from: 'a1', to: 'b1' },
      { from: 'a1', to: 'b2' },
      { from: 'h', to: 'a1' },
    ],
    sets: {
      journeys: {
        role: 'journeys',
        items: [
          { id: '1', name: 'Short', capabilities: ['a1'] },
          { id: '2', name: 'None', capabilities: [] },
        ],
      },
      systems: { role: 'systems', items: [{ id: '1', name: 'S', capabilities: ['a1'] }] },
      units: { role: 'units', items: [{ id: '1', name: 'U', capabilities: ['a2'] }] },
      programmes: {
        role: 'programmes',
        items: [
          { id: '1', name: 'P', capabilities: ['a3', 'b1'] },
          { id: '2', name: 'Q', capabilities: [] },
        ],
      },
    },
  }
  check(sparse, 'sparse')
  // A value that is absent is not a gap of zero, and the proof tells how many there are.
  const [h] = headlines(picture(new Atlas(sparse), 'eyes'))
  assert.equal(h.text, 'No programme works on 1 of the 2 capabilities below their target')
  assert.match(h.proof.how, /5 capabilities without one of these values do not count/)
  // A programme changes one group in Alpha, so it is not true that no programme changes Alpha.
  assert.equal(texts(sparse, 'loom')[0], 'No programme changes Empty and Loose')
  // The sum of the money is below zero, so there is no share.
  assert.ok(!texts(sparse, 'iceberg').some((t) => t.includes('%')))
})

test('long names, names with a comma or an "and", and two capabilities with one name', () => {
  const long =
    'The coordination of all international relations with the other public institutions of the continent'
  const model = {
    name: 'Names',
    asOf: '2027-01-01',
    roots: [
      {
        id: 'x',
        name: 'Research, development and design',
        children: [
          cap('x1', 'Search and rescue, coast', { maturity: 1, target: 5, cost: 3, load: [9, 1, 9, 1] }),
          cap('x2', 'Level 3 support', { maturity: 1, target: 5, cost: 3, load: [9, 9, 1, 1] }),
          cap('x3', 'Support', { maturity: 2, target: 5, cost: 9, load: [9, 9, 1, 1] }),
        ],
      },
      {
        id: 'y',
        name: 'Help',
        children: [
          cap('y1', 'Support', { maturity: 1, target: 5, cost: 300, load: [1, 1, 1, 9] }),
          cap('y2', long, { maturity: 4, target: 5, cost: 3 }),
        ],
      },
      {
        id: 'z',
        name: 'Mobile, fixed and TV',
        children: [
          cap('z1', 'R&D', { maturity: 4, target: 3, cost: -3 }),
          cap('z2', 'Cash, cards and cheques', { cost: 0 }),
        ],
      },
    ],
    measures,
    links: [
      { from: 'x1', to: 'y1', delay: 1 },
      { from: 'x1', to: 'y2', delay: 1 },
      { from: 'x2', to: 'x1', delay: 3 },
      { from: 'y2', to: 'z2', delay: 2 },
      { from: 'z2', to: 'x3' },
      { from: 'x3', to: 'z2', delay: 2 },
      { from: 'y2', to: 'y1', delay: 2 },
    ],
    sets: {
      journeys: {
        role: 'journeys',
        items: [
          { id: '1', name: 'From order, to cash and back', capabilities: ['x1', 'y1', 'x2', 'y2'] },
          { id: '2', name: 'B and C', capabilities: ['x1', 'y1'] },
        ],
      },
      systems: {
        role: 'systems',
        items: [
          { id: '1', name: 'Old, and new', state: 'end-of-support', capabilities: ['x1', 'y1'] },
          { id: '2', name: long, state: 'end-of-support', capabilities: ['x2', 'y2'] },
        ],
      },
      units: {
        role: 'units',
        items: [
          { id: '1', name: 'Sales, marketing and service', capabilities: ['x1', 'y1', 'x2'] },
          { id: '2', name: 'Second', capabilities: ['y2', 'x1'] },
        ],
      },
      programmes: {
        role: 'programmes',
        items: [
          {
            id: '1',
            name: 'Plan A, B and C',
            start: '2027-01',
            end: '2027-04',
            capabilities: ['x1', 'y1'],
          },
          { id: '2', name: 'Z', start: '2027-05', end: '2028-04', capabilities: ['x2', 'x1', 'z1'] },
        ],
      },
    },
  }
  check(model, 'names')
  assert.equal(
    texts(model, 'transit')[0],
    '“Search and rescue, coast”, and Support (Help) are each on both journeys, the most of all',
  )
  // The names stand in the sentence only in one way, so a reader knows which Support it is.
  for (const id of mine)
    for (const text of texts(model, id) ?? [])
      assert.ok(!/(?<!Level 3 )\bSupport\b(?! \()/.test(text), text)
  // Two programmes in one quarter, but the first one ends before the second one starts.
  assert.match(texts(model, 'loom')[0], /in one quarter: Q2 2027$/)
})

test('an earlier version with the same tree, with one change, and with other values only', () => {
  const same = { ...equal(), baseline: equal() }
  assert.equal(texts(same, 'redline')[0], 'The capabilities are the same as in the earlier version')
  const values = { ...equal(), baseline: equal() }
  values.roots[0].children[0].cost = 7.25
  assert.deepEqual(texts(values, 'redline'), [
    'No capability is new, gone, renamed or moved, but 1 has a new value',
    'The cost goes up from 12 to 18.25 million euro',
  ])
  const one = { ...equal(), baseline: equal() }
  one.roots[0].children.push(cap('n', 'Extra', { cost: 4 }))
  assert.equal(texts(one, 'redline')[0], 'One change since the earlier version: Extra is new')
  for (const [name, m] of Object.entries({ same, values, one })) check(m, name)
})

test('the odd models of the other half', () => {
  let tested = 0
  for (const [name, make] of Object.entries(odd)) {
    const model = make()
    tested += check(model, name)
    for (const d of model.roots.slice(0, 2)) if (d.children) check(model, name, { focus: d.id })
  }
  assert.ok(tested > 100, 'only ' + tested)
})

/** Random numbers that are the same in each run. */
function dice(seed) {
  let s = (seed * 7919) % 2147483647
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  for (let i = 0; i < 5; i++) next()
  return { any: (n) => Math.floor(next() * n), chance: (q) => next() < q }
}
function randomModel(seed) {
  const { any, chance } = dice(seed)
  const ids = []
  const maybe = (v) => (chance(0.9) ? v : undefined)
  const leaf = (id) => {
    ids.push(id)
    return cap(id, chance(0.1) ? 'Twin' : 'Cap ' + id, {
      maturity: maybe(1 + any(9) / 2),
      target: maybe(1 + any(9) / 2),
      importance: maybe(1 + any(5)),
      cost: maybe(any(40) / 4),
      partner: maybe(1 + any(9) / 2),
      load: maybe(Array.from({ length: 12 }, () => any(9))),
      decision: maybe(['ours', 'theirs', 'new'][any(3)]),
    })
  }
  const roots = Array.from({ length: 1 + any(5) }, (_, d) => ({
    id: 'd' + d,
    name: 'Domain ' + d,
    children: chance(0.5)
      ? Array.from({ length: 1 + any(3) }, (_, g) => ({
          id: `d${d}g${g}`,
          name: `Group ${d}.${g}`,
          children: Array.from({ length: 1 + any(4) }, (_, k) => leaf(`d${d}g${g}k${k}`)),
        }))
      : Array.from({ length: 1 + any(5) }, (_, k) => leaf(`d${d}k${k}`)),
  }))
  const some = (q) => ids.filter(() => chance(q))
  const pick = () => ids[any(ids.length)]
  const timed = chance(0.7)
  const links = Array.from({ length: any(ids.length * 2 + 2) }, () => ({
    from: pick(),
    to: pick(),
    ...(timed && chance(0.9) && { delay: (1 + any(40)) / 4 }),
  }))
  const date = (m) => `${2027 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`
  const items = (n, make) =>
    Array.from({ length: any(n) }, (_, i) => ({ id: 'i' + i, name: 'Item ' + 'ABCDEFGH'[i], ...make() }))
  const state = () => ['supported', 'ageing', 'end-of-support'][any(3)]
  return {
    name: 'Random ' + seed,
    asOf: '2026-12-01',
    roots,
    links,
    measures: {
      ...measures,
      load: { ...measures.load, limit: 6, labels: monthNames.map((m) => m.slice(0, 3)) },
    },
    sets: {
      journeys: {
        role: 'journeys',
        items: items(6, () =>
          chance(0.7)
            ? { capabilities: Array.from({ length: 1 + any(7) }, pick) }
            : {
                capabilities: Array.from({ length: 2 + any(7) }, () => {
                  const start = any(20)
                  return { capability: pick(), start, end: start + 1 + any(8) }
                }),
              },
        ),
      },
      systems: { role: 'systems', items: items(8, () => ({ state: state(), capabilities: some(0.25) })) },
      units: { role: 'units', items: items(6, () => ({ capabilities: some(0.4) })) },
      products: { role: 'products', items: items(6, () => ({ capabilities: some(0.4) })) },
      programmes: {
        role: 'programmes',
        items: items(7, () => {
          const start = any(24)
          return { start: date(start), end: date(start + any(20)), capabilities: some(0.3) }
        }),
      },
    },
  }
}

// For more models: FIRST=1000 MODELS=5000 node --test tests/answer-headb.test.mjs
test('random models: the numbers are true, and the sentences are correct', () => {
  const start = Number(process.env.FIRST ?? 1)
  let tested = 0
  for (let seed = start; seed < start + Number(process.env.MODELS ?? 150); seed++) {
    const model = randomModel(seed)
    if (seed % 3 === 0)
      model.baseline = {
        ...randomModel(seed),
        roots: randomModel(seed + 1).roots,
        sets: undefined,
        links: undefined,
      }
    tested += check(model, 'random ' + seed)
    if (seed % 5 === 0) for (const d of model.roots) check(model, 'random ' + seed, { focus: d.id })
  }
  assert.ok(tested > 1000 || process.env.MODELS, 'only ' + tested + ' headlines')
})
