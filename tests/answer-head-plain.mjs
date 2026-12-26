import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { draw, views } from '../dist/capviz.js'

// What the tests of the headlines share: the plain JSON of a model, the words of a sentence, and random models. It
// does not use the library for a number, so that each number has a second source.

export const viewOf = new Map(views.map((v) => [v.id, v]))
export const samples = [
  ...['retail-bank', 'city-hospital', 'electricity-grid', 'insurer', 'manufacturer', 'online-retailer'],
  ...['telecom-operator', 'university', 'small-city'],
]
export const read = (name) =>
  JSON.parse(readFileSync(new URL(`../models/${name}.json`, import.meta.url), 'utf8'))

/** The picture of a view, or undefined when the model does not have its data. */
export function picture(atlas, id, options) {
  try {
    return draw(atlas, viewOf.get(id), options)
  } catch (e) {
    if (e.code === 'missing-data') return undefined
    throw e
  }
}

// The plain model -------------------------------------------------------------------------------

export const filled = (v) => v !== undefined && v !== null && v !== ''
export const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
export const sum = (list) => list.reduce((a, b) => a + b, 0)
export const top = (list) => Math.max(...list)

/** What this test does not compute a second time. */
export class Unknown extends Error {}
/** The tree of a model with nothing but the JSON. `level` cuts the tree, and `focus` opens a part of it. */
export class Plain {
  constructor(model, { level, focus } = {}) {
    this.model = model
    this.all = new Map()
    // A capability without an id gets its place in the tree, such as 1.2.
    const walk = (n, up, place) => {
      const node = {
        id: n.id ?? place,
        name: n.name,
        short: n.short ?? n.name,
        up,
        raw: n,
        below: [],
      }
      node.depth = up ? up.depth + 1 : 1
      this.all.set(node.id, node)
      node.below = (n.children ?? []).map((c, i) => walk(c, node, `${place}.${i + 1}`))
      return node
    }
    let roots = (model.roots ?? model.capabilities).map((r, i) => walk(r, undefined, String(i + 1)))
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
  /** All capabilities at the lowest level of the model in this one, also when the picture hides them. */
  ends = (n) => (n.below.length ? n.below.flatMap(this.ends) : [n])
  /**
   * The value that each capability at the lowest level has: the highest one between this capability and that one, and
   * without one, the nearest above. So a group has one mean, whatever level the picture shows.
   */
  each(n, key) {
    const own = (list) => list.find((x) => filled(x.raw[key]))
    return this.ends(n).flatMap((e) => {
      const way = this.way(e)
      const at = way.indexOf(n)
      const from = own(way.slice(at)) ?? own(way.slice(0, at).reverse())
      return from ? [{ from, v: from.raw[key] }] : []
    })
  }
  /** One value for some of them: the mean of numbers and of lists, and the most frequent word. */
  one(list) {
    if (!list.length) return undefined
    if (typeof list[0] === 'number') return mean(list)
    if (Array.isArray(list[0])) return list[0].map((_, i) => mean(list.map((v) => v[i])))
    const n = (v) => list.filter((x) => x === v).length
    return [...new Set(list)].sort((a, b) => n(b) - n(a))[0]
  }
  value(n, key) {
    if (filled(n.raw[key])) return n.raw[key]
    return this.one(this.each(n, key).map((x) => x.v))
  }
  /** Money of a capability: a value above some capabilities is divided between them. */
  money = (n, key) => sum(this.each(n, key).map((x) => x.v / this.ends(x.from).length))
  /** The value of a group: its own one, or one for all that is in it. */
  mean(g, key) {
    if (this.isGroup(g)) return this.value(g, key)
    const own = this.leaves.filter((l) => this.group(l) === g)
    return own.length === 1
      ? this.value(own[0], key)
      : this.one(own.flatMap((l) => this.each(l, key).map((x) => x.v)))
  }
  measure(role) {
    const [key, m] = Object.entries(this.model.measures ?? {}).find(([, m]) => m.role === role) ?? []
    return key && { key, ...m }
  }
  /**
   * What a unit works on. The nearest owner counts: a unit of a domain is not the one of a capability in it that has a
   * unit itself. A capability of the picture has all units of its lowest parts.
   */
  owned(unit, set) {
    const ids = (i) => (i.capabilities ?? []).map((c) => c.capability ?? c)
    this.owners ??= new Map()
    if (!this.owners.has(set)) {
      const named = new Set(set.items.flatMap(ids))
      const near = (n) => this.way(n).findLast((x) => named.has(x.id))?.id
      this.owners.set(set, new Map(this.leaves.map((l) => [l, new Set(this.ends(l).map(near))])))
    }
    return this.leaves.filter((l) => ids(unit).some((id) => this.owners.get(set).get(l).has(id)))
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
        const nodes = [...new Set(steps.map((s) => s.node))]
        return {
          ...i,
          id: i.id ?? String(k + 1),
          steps,
          nodes: role === 'units' ? this.owned(i, set) : nodes,
        }
      })
      .filter((i) => i.nodes.length)
  }
  /** The deepest level that some names of the data have. Undefined when no name has others inside it. */
  depthOf(ids) {
    const found = [...ids].flatMap((id) => this.all.get(id) ?? [])
    return found.some((n) => n.below.length) ? top(found.map((n) => n.depth)) : undefined
  }
  /** The full model at the level where the links are. A chain goes through all of it, also outside an open part. */
  wired() {
    const level = this.depthOf((this.model.links ?? []).flatMap((l) => [l.from, l.to]))
    return (this.wires ??= new Plain(this.model, { level }))
  }
  /** The same capability in this tree, or the one above it that the picture shows. Undefined outside the part. */
  seen = (n) => this.way(this.all.get(n.id)).find((x) => this.shown.has(x))
  isInside = (n) => !this.focus || this.way(this.all.get(n.id)).includes(this.focus)
  /** Each two capabilities or groups that the JSON joins with a link, once, with both ends in this part. */
  written() {
    const out = new Map()
    for (const { from, to } of this.model.links ?? []) {
      const [a, b] = [this.all.get(from), this.all.get(to)]
      const here = (n) => n && this.domains.includes(this.way(n)[this.shift])
      if (here(a) && here(b) && !this.way(a).includes(b) && !this.way(b).includes(a))
        out.set(a.id + '>' + b.id, { from: a, to: b })
    }
    return [...out.values()]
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
export const months = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1
export const monthNames = [
  ...['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September'],
  ...['October', 'November', 'December'],
]

/** All numbers in a text, without the comma for thousands. */
export const numbers = (text) =>
  [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) =>
    Number(m[0].replace(/,(?=\d{3})/g, '').replace(/,$/, '')),
  )
export const size = (h) => h.proof.rows.length + (h.proof.more ?? 0)
export const has = (text, part) => assert.ok(text.includes(part), `"${text}" must have "${part}"`)
export const words = { 1: 'the only', 2: 'both' }
/** `5 of 9 domains`, `36 of the 90 groups at level 2`, `all 9 domains`, `both domains`, or `the only domain`. */
export const share = (n, all, one, many = plural(one)) =>
  n < all
    ? `${big(n)} of ${/ at /.test(many) ? 'the ' : ''}${big(all)} ${many}`
    : all > 2
      ? `all ${big(all)} ${many}`
      : `${words[all]} ${all > 1 ? many : one}`
/** A number as the sentences write it. */
export const big = (n) => n.toLocaleString('en-GB')
export const lower = (s) => s[0].toLowerCase() + s.slice(1)
/** True when a sentence has a part, also at its start. */
export const says = (text, part) => has(lower(bare(text)) + '\n' + text, part)
/** The sentence without the name of the open part before it. A name in quotes can have a comma. */
export const bare = (text) => text.replace(/^(In|At) (“.*?”|.*?), /, '')

export const isEnd = (state) => /^end(ed|\W*of.*)?$|unsupported|retire/i.test(state ?? '')
export const isOld = (state) => /age|old|limited|^ending|deprecated|expir|extended/i.test(state ?? '')
/** The number of a level: the top of the model is level 1, also when one capability above it is hidden. */
export const levelOf = (p, depth) => depth - (p.focus ? 0 : p.shift)
const deepest = (p) => top(p.domains.flatMap(p.ends).map((e) => levelOf(p, e.depth)))
/** With more than three levels, a name on each level is a capability, and a count says at which level. */
export const isDeep = (p) => deepest(p) > 3
/** What the parts at the top of the picture are called. A list has only capabilities. */
export const topWord = (p) => {
  if (!p.domains.some((d) => d.below.length)) return 'capability'
  return p.focus ? 'part' : 'domain'
}
/** The word for a leaf. One that stands for others has its level, and in a deep model, each count has one. */
export const leafWord = (p) => {
  if (p.leaves.some((l) => l.below.length))
    return 'capability at level ' + levelOf(p, top(p.leaves.map((l) => l.depth)))
  const flat = p.domains.every((d) => !d.below.length)
  return isDeep(p) && !flat ? 'capability at the lowest level' : 'capability'
}
/** In a picture with groups, a domain without a group stands beside them. */
export const groupWord = (p) => {
  const groups = p.groups()
  if (p.focus && !isDeep(p) && p.domains.some((d) => d.below.length)) return 'group'
  if (!groups.some((g) => p.isGroup(g))) return topWord(p)
  const all = groups.every((g) => p.isGroup(g))
  if (p.focus && isDeep(p) && !all) return topWord(p)
  const word = all || p.focus ? 'group' : 'domain or group'
  const depths = new Set(groups.map((g) => (p.isGroup(g) ? g.depth : 0)))
  return isDeep(p) && all && depths.size === 1 ? `group at level ${levelOf(p, [...depths][0])}` : word
}
export const plural = (w) =>
  w === 'domain or group'
    ? 'domains and groups'
    : w.replace(/^(other )?\w+/, (x) => x.replace(/y$/, 'ie') + 's')
/** A link of the model has one word, at each level of the picture. */
export const linkWord = () => 'link'
export const links = (word) => word + 's'
export const many = (n, word) => `${big(n)} ${n === 1 ? word : plural(word)}`
export const manyLinks = (n, word) => `${n} ${n === 1 ? word : links(word)}`

export const few = 90
/** What must be true for each headline, whatever the model is. */
export function sound(atlas, scene, list, where) {
  const known = (id) => atlas.full.find(id) ?? atlas.full.baseline?.full.find(id)
  assert.ok(list.length <= 4, where + ' has ' + list.length + ' headlines')
  assert.equal(new Set(list.map((h) => h.text)).size, list.length, where + ' says one thing two times')
  for (const [i, h] of list.entries()) {
    const at = `${where} ${i + 1}: "${h.text}"`
    const all = [h.text, h.proof.how, ...h.proof.columns].join('\n')
    assert.ok(!/NaN|undefined|null|Infinity|\[object|  | ,|,,/.test(all), at + '\n' + all)
    // One of something has no plural, and more than one has one.
    assert.ok(
      !/(^|[^\w.,-])1 (other )?(capabilities|groups|domains|parts|subgroups|dependencies|links|goals|projects|repairs|pairs|others|units|systems|programmes|steps|gaps|days|hours|weeks|copies|cuts|storms|loops|changes|journeys|rows)\b/.test(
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
      const each = /are each| each,/.test(h.text)
        ? Math.max(named, Number(/^\d+(?= )/.exec(bare(h.text))?.[0] ?? h.nodes.length))
        : 1
      const [a, b] = [h.proof.rows[0], h.proof.rows[each]].map((r) => r?.values[k])
      if (each < 4 && k >= 0 && b !== undefined)
        assert.ok(a > b, at + ' is not true for ' + a + ' and ' + b)
    }
  }
}

export const cap = (id, name, data = {}) => ({ id, name, ...data })
export const measures = {
  maturity: { role: 'maturity', domain: [1, 5] },
  target: { role: 'target', domain: [1, 5] },
  importance: { role: 'importance', domain: [1, 5] },
  cost: { role: 'cost', aggregate: 'sum', unit: 'million euro' },
  load: { role: 'load', limit: 4 },
  partner: { role: 'partner', domain: [1, 5] },
  decision: { role: 'decision', type: 'category' },
}
/** Random numbers that are the same in each run. */
export function dice(seed) {
  let s = (seed * 7919) % 2147483647
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647
  for (let i = 0; i < 5; i++) next()
  return { any: (n) => Math.floor(next() * n), chance: (q) => next() < q }
}
export function randomModel(seed) {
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

/** The same model without a part of its values, as in a sheet that people have not completed. */
export function withHoles(model, part, seed = 7) {
  let r = seed
  const next = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648
  const walk = (n) => {
    for (const key of Object.keys(model.measures ?? {})) if (filled(n[key]) && next() < part) delete n[key]
    n.children?.forEach(walk)
  }
  model.roots.forEach(walk)
  return model
}
