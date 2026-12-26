import { alike, nameKey } from './alike.js'
import { withIds } from './edit.js'
import type { CapabilityInput, ModelInput } from './types.js'
import { plain } from './words.js'

/** How CapViz found that a capability in two models is the same one. `you` is an answer of the person. */
export type MatchReason = 'id' | 'place' | 'name' | 'children' | 'alike' | 'you'

/** A capability of the model, and the same one in the file. */
export interface Pair {
  mine: string
  theirs: string
  how: MatchReason
  /** From 0 to 1. */
  sure: number
  /** CapViz is not sure, so this is a question to the person. */
  ask?: boolean
  /** What speaks for the pair, in short sentences. Only a question has it. */
  reasons?: string[]
  /** Other capabilities of the model that it can also be, the most probable one first. */
  others?: string[]
  /** The group of the model that has the question. The answer about the group also decides this pair. */
  within?: string
}

/** The answer of a person: these two are the same, or they are not. */
export interface PairAnswer {
  mine: string
  theirs: string
  same: boolean
}

export interface MatchOptions {
  /** The file as it was at the last import, with the ids of `mine`. */
  base?: ModelInput
  /** The ids that the last file had for capabilities that have another id in `mine`. */
  codes?: Readonly<Record<string, string>>
  /** The answers of the person. An answer always wins. */
  pairs?: readonly PairAnswer[]
  /** The ids are the same in both, for example in two versions from Atlas. Then only the ids count. */
  exact?: boolean
}

export interface Matches {
  pairs: Pair[]
  /** The ids that only the file has. */
  added: string[]
  /** The ids that only `mine` has. */
  gone: string[]
  /** Capabilities that the last file had too, and that are not in `mine` any more: the person removed them. */
  dropped: { base: string; theirs: string }[]
  /**
   * What the ids of the file are worth. `code`: an identity. `place`: a number that tells the place, such as
   * `1.2.3`, so it can change when a row comes in between. `name`: made from the name. `none`: there are no ids,
   * or they do not fit.
   */
  ids: 'code' | 'place' | 'name' | 'none'
}

/** One capability with its place, for a fast comparison. */
export interface Spot {
  id: string
  /** The id that a file uses for it. */
  code: string
  name: string
  key: string
  input: CapabilityInput
  /** The top of the model is a spot too, with an empty id. */
  parent: Spot | null
  children: Spot[]
  depth: number
  /** The number of capabilities below it. */
  inside: number
}
export interface Flat {
  model: ModelInput
  top: Spot
  /** Parents before children. */
  all: Spot[]
  byId: Map<string, Spot>
  byCode: Map<string, Spot>
  depth: number
  /** True when most capabilities have an id of their own in the data. */
  coded: boolean
}

const rootsOf = (m: ModelInput) => m.roots ?? m.capabilities ?? (m.tree ? [m.tree] : [])

export function flat(given: ModelInput, codes: Readonly<Record<string, string>> = {}): Flat {
  let own = 0
  const count = (n: CapabilityInput) => {
    if (n.id !== undefined && String(n.id).trim()) own++
    n.children?.forEach(count)
  }
  rootsOf(given).forEach(count)
  const model = withIds(given)
  const top: Spot = {
    id: '',
    code: '',
    name: '',
    key: '',
    input: { name: '' },
    parent: null,
    children: [],
    depth: 0,
    inside: 0,
  }
  const all: Spot[] = []
  let depth = 0
  const visit = (input: CapabilityInput, parent: Spot): Spot => {
    const id = String(input.id)
    const s: Spot = {
      id,
      code: get(codes, id) ?? id,
      name: input.name.trim().replace(/\s+/g, ' '),
      key: nameKey(input.name) || input.name.trim(),
      input,
      parent,
      children: [],
      depth: parent.depth + 1,
      inside: 0,
    }
    all.push(s)
    depth = Math.max(depth, s.depth)
    s.children = (input.children ?? []).map((c) => visit(c, s))
    s.inside = s.children.reduce((a, c) => a + 1 + c.inside, 0)
    return s
  }
  top.children = (model.roots ?? []).map((r) => visit(r, top))
  top.inside = all.length
  return {
    model,
    top,
    all,
    byId: new Map(all.map((s) => [s.id, s])),
    byCode: new Map(all.map((s) => [s.code, s])),
    depth,
    coded: own > all.length / 2,
  }
}

export const pathOf = (s: Spot) => {
  const path: string[] = []
  for (let p = s.parent; p?.parent; p = p.parent) path.unshift(p.name)
  return path
}

/** A key comes from a file, and `constructor` is a name as good as another one. */
export const get = <T>(o: Readonly<Record<string, T>> | undefined, k: string): T | undefined =>
  o && Object.hasOwn(o, k) ? o[k] : undefined
export const empty = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
/** Two values that say the same. Spaces at the ends and rounding of a computer do not count. */
export const sameValue = (a: unknown, b: unknown): boolean => {
  if (empty(a) || empty(b)) return empty(a) && empty(b)
  if (typeof a === 'number' && typeof b === 'number')
    return a === b || Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b))
  if (typeof a === 'string' && typeof b === 'string')
    return a === b || a.trim().replace(/\s+/g, ' ') === b.trim().replace(/\s+/g, ' ')
  return JSON.stringify(a) === JSON.stringify(b)
}

const notValues = new Set(['id', 'name', 'short', 'description', 'children', 'collapsed'])
export const group = <T, K>(list: readonly T[], key: (x: T) => K) => {
  const out = new Map<K, T[]>()
  for (const x of list) {
    const k = key(x)
    const had = out.get(k)
    if (had) had.push(x)
    else out.set(k, [x])
  }
  return out
}
const letters = (s: string) => plain(s.normalize('NFKD').replace(/\p{M}/gu, ''))

/** What the ids of a model tell: an identity, a place, or only the name again. */
function kindOf(f: Flat): Matches['ids'] {
  if (!f.coded) return 'none'
  let named = 0,
    placed = 0
  for (const s of f.all) {
    const id = letters(s.code.replace(/-\d+$/, ''))
    const name = letters(s.name)
    if (id && name && (id === name || id.endsWith(name) || letters(s.code) === name)) named++
    const above = s.parent?.code
    if (
      above
        ? s.code.startsWith(above) && s.code !== above
        : /^[a-z]{0,3}[-. ]?\d{1,3}(?:\.0)?$/i.test(s.code)
    )
      placed++
  }
  if (named > f.all.length * 0.6) return 'name'
  return placed > f.all.length * 0.6 ? 'place' : 'code'
}

/** The names of a list on each capability, such as its owners. The order of the words does not count. */
function membersOf(model: ModelInput) {
  const out = new Map<string, Map<string, string>>()
  for (const [id, set] of Object.entries(model.sets ?? {})) {
    if (!Array.isArray(set?.items)) continue
    const own = new Map<string, string[]>()
    for (const it of set.items) {
      const name = nameKey(String(it.name ?? it.id ?? ''))
        .split(' ')
        .sort()
        .join(' ')
      for (const c of it.capabilities ?? []) {
        const at = typeof c === 'string' ? c : c?.capability
        const had = own.get(at)
        if (had) had.push(name)
        else own.set(at, [name])
      }
    }
    out.set(plain(set.label ?? id), new Map([...own].map(([k, v]) => [k, v.sort().join('\n')])))
  }
  return out
}

const wordOf = (v: unknown) => (typeof v === 'string' ? v.trim() : JSON.stringify(v))
/** How much two capabilities have the same values, from -0.3 to 0.45. A rare value tells more than a usual one. */
class Evidence {
  private readonly columns: [mine: string, theirs: string, count: Map<string, number>, all: number][]
  private readonly lists: [
    mine: Map<string, string>,
    theirs: Map<string, string>,
    count: Map<string, number>,
  ][]

  constructor(
    private readonly mine: Flat,
    theirs: Flat,
  ) {
    const own = new Map<string, Map<string, number>>()
    for (const s of mine.all)
      for (const [k, v] of Object.entries(s.input)) {
        if (notValues.has(k) || empty(v)) continue
        const count = own.get(k) ?? new Map<string, number>()
        own.set(k, count)
        const word = wordOf(v)
        count.set(word, (count.get(word) ?? 0) + 1)
      }
    const byWord = new Map([...own.keys()].map((k) => [plain(k), k]))
    const other = new Set(theirs.all.flatMap((s) => Object.keys(s.input)))
    this.columns = [...other].flatMap((k) => {
      const m = own.has(k) ? k : byWord.get(plain(k))
      if (m === undefined || notValues.has(k)) return []
      const count = own.get(m)!
      // A column in another unit has no value in common, and that says nothing about one capability.
      const given = theirs.all.flatMap((s) => (empty(get(s.input, k)) ? [] : [wordOf(s.input[k])]))
      if (given.filter((v) => count.has(v)).length < given.length * 0.1) return []
      return [[m, k, count, [...count.values()].reduce((a, b) => a + b, 0)]]
    })
    const a = membersOf(mine.model),
      b = membersOf(theirs.model)
    this.lists = [...a].flatMap(([k, list]) => {
      const same = b.get(k)
      if (!same) return []
      const count = new Map<string, number>()
      for (const v of list.values()) count.set(v, (count.get(v) ?? 0) + 1)
      return [[list, same, count]]
    })
  }

  /** True when a value of a column is another one. This is faster than `read`. */
  differ(m: Spot, t: Spot) {
    return this.columns.some(([a, b]) => {
      const x = get(m.input, a),
        y = get(t.input, b)
      return !empty(x) && !empty(y) && !sameValue(x, y)
    })
  }

  /** The values that both have, and how many of them are the same. */
  read(m: Spot, t: Spot) {
    let bits = 0,
      same = 0,
      all = 0
    const note = (equal: boolean, count: number, of: number) => {
      all++
      if (equal) {
        same++
        bits += Math.min(6, Math.log2(of / Math.max(1, count)))
      } else bits -= 2.5
    }
    for (const [a, b, count, of] of this.columns) {
      const x = get(m.input, a),
        y = get(t.input, b)
      if (empty(x) || empty(y)) continue
      note(sameValue(x, y), count.get(wordOf(x)) ?? 1, of)
    }
    for (const [a, b, count] of this.lists) {
      const x = a.get(m.id),
        y = b.get(t.id)
      if (x !== undefined && y !== undefined) note(x === y, count.get(x) ?? 1, a.size)
    }
    return { same, all, weight: Math.max(-0.3, Math.min(0.45, bits / 22)) }
  }
}

/** The names below a capability, at all levels. */
class Inside {
  private readonly cache = new Map<Spot, Set<string>>()
  names(s: Spot): Set<string> {
    let set = this.cache.get(s)
    if (!set) {
      set = new Set()
      for (const c of s.children) {
        set.add(c.key)
        for (const k of this.names(c)) set.add(k)
      }
      this.cache.set(s, set)
    }
    return set
  }
  /** The part of the names that two groups have in common, from 0 to 1. */
  common(a: Spot, b: Spot) {
    if (!a.children.length || !b.children.length) return 0
    const x = this.names(a),
      y = this.names(b)
    const [few, many] = x.size < y.size ? [x, y] : [y, x]
    let hit = 0
    for (const k of few) if (many.has(k)) hit++
    return (2 * hit) / (x.size + y.size)
  }
}

/** The words of a name without the name of its group: `planning` for `Demurrage planning` in `Demurrage`. */
const inGroup = (s: Spot, group: Spot) => {
  if (!group.key || s.key === group.key || !(' ' + s.key + ' ').includes(' ' + group.key + ' ')) return ''
  return (' ' + s.key + ' ').replace(' ' + group.key + ' ', ' ').trim()
}

/** The rounds compare many names again. */
const remember = (score: (a: string, b: string) => number) => {
  const known = new Map<string, number>()
  return (a: string, b: string) => {
    const k = a + '\n' + b
    const had = known.get(k)
    if (had !== undefined) return had
    const now = score(a, b)
    known.set(k, now)
    return now
  }
}

/** How many parts of two groups have the same name or the same values, and the number of parts of the larger one. */
interface Parts {
  names: number
  values: number
  of: number
}

/** A pair below this is a question. */
const clear = 0.8

export class Matcher {
  readonly to = new Map<Spot, Spot>()
  readonly from = new Map<Spot, Spot>()
  readonly notes = new Map<Spot, Omit<Pair, 'mine' | 'theirs'>>()
  /** The top of `mine`, and the capability of the file that stands for it, or the other way round. */
  readonly top: { mine: Spot; theirs: Spot }
  readonly ids: Matches['ids']
  /** The file is a list of names without a tree, such as the result of a workshop. */
  readonly list: boolean
  private readonly not = new Set<string>()
  private readonly mineNames: Map<string, Spot[]>
  private readonly theirNames: Map<string, Spot[]>
  private readonly evidence: Evidence
  private readonly inside = new Inside()
  private readonly parts = new Map<Spot, Map<Spot, Parts>>()
  private readonly paths: { mine: Map<string, Spot[]>; theirs: Map<string, Spot[]>; of: Map<Spot, string> }
  private queue: Spot[] = []

  constructor(
    readonly mine: Flat,
    readonly theirs: Flat,
    answers: readonly PairAnswer[] = [],
    seeds: readonly Pair[] = [],
    /** Capabilities of the file that must stay alone. */
    private readonly closed: ReadonlySet<Spot> = new Set(),
    readonly like = remember(alike),
    /** Both are full states of one model, so each capability at the top is what it says. */
    whole = false,
  ) {
    this.mineNames = group(mine.all, (s) => s.key)
    this.theirNames = group(theirs.all, (s) => s.key)
    this.evidence = new Evidence(mine, theirs)
    this.list = !whole && theirs.depth === 1 && mine.depth > 1
    this.top = whole ? { mine: mine.top, theirs: theirs.top } : this.tops()
    this.paths = this.allPaths()
    this.ids = this.worth()
    this.join(this.top.mine, this.top.theirs, { how: 'place', sure: 1 })
    for (const a of answers)
      if (!a.same) this.not.add(a.mine + '\n' + a.theirs)
      else {
        const m = mine.byId.get(a.mine),
          t = theirs.byId.get(a.theirs)
        if (m && t) this.join(m, t, { how: 'you', sure: 1 })
      }
    for (const { mine: a, theirs: b, ...note } of seeds) {
      const m = mine.byId.get(a),
        t = theirs.byId.get(b)
      if (m && t) this.join(m, t, note)
    }
  }

  /** A file can have one capability above all others, or it can leave it out. */
  private tops() {
    const { mine, theirs } = this
    const fits = (one: Spot, others: Spot) => {
      const [root, ...more] = one.children
      if (!root?.children.length || more.length || !others.children.length) return false
      const own = new Set([root.key, root.code])
      if (others.children.some((c) => own.has(c.key))) return false
      const below = new Set(root.children.map((c) => c.key))
      const most = Math.min(root.children.length, others.children.length)
      return others.children.filter((c) => below.has(c.key)).length >= most / 2
    }
    if (!this.list && fits(mine.top, theirs.top)) return { mine: mine.top.children[0], theirs: theirs.top }
    if (fits(theirs.top, mine.top)) return { mine: mine.top, theirs: theirs.top.children[0] }
    return { mine: mine.top, theirs: theirs.top }
  }

  private allPaths() {
    const of = new Map<Spot, string>()
    const read = (top: Spot) => {
      const out = new Map<string, Spot[]>()
      const visit = (s: Spot, above: string) => {
        const path = above + '\n' + s.key
        of.set(s, path)
        const had = out.get(path)
        if (had) had.push(s)
        else out.set(path, [s])
        s.children.forEach((c) => visit(c, path))
      }
      top.children.forEach((c) => visit(c, ''))
      return out
    }
    return { mine: read(this.top.mine), theirs: read(this.top.theirs), of }
  }

  /** Ids that name other things in the file are worth nothing, for example when each list starts at 1. */
  private worth(): Matches['ids'] {
    const kind = kindOf(this.theirs)
    if (kind === 'none') return kind
    let common = 0,
      good = 0
    for (const t of this.theirs.all) {
      const m = this.mine.byCode.get(t.code)
      if (!m) continue
      common++
      if (m.key === t.key || this.like(m.name, t.name) > 0.6) good++
    }
    return common && good >= common * 0.4 ? kind : 'none'
  }

  private free(m: Spot, t: Spot) {
    return !this.to.has(m) && !this.from.has(t) && !this.closed.has(t) && !this.not.has(m.id + '\n' + t.id)
  }
  private join(m: Spot, t: Spot, note: Omit<Pair, 'mine' | 'theirs'>) {
    if (!this.free(m, t)) return false
    this.to.set(m, t)
    this.from.set(t, m)
    this.notes.set(m, note)
    if (m.children.length && t.children.length) this.queue.push(m)
    return true
  }
  /** Join two capabilities with a score. A low score makes a question of it. */
  private weigh(m: Spot, t: Spot, how: MatchReason, score: number, others: readonly Spot[] = []) {
    const sure = Math.max(0, Math.min(1, score))
    const more = others.filter((o) => o !== m && !this.not.has(o.id + '\n' + t.id)).slice(0, 5)
    const ask = sure < clear || more.length > 0
    return this.join(m, t, {
      how,
      sure: Math.round(sure * 100) / 100,
      ...(ask && { ask, reasons: this.reasons(m, t), ...this.above(m, t) }),
      ...(more.length && { others: more.map((o) => o.id) }),
    })
  }
  /** The question about the group comes first. */
  private above(m: Spot, t: Spot) {
    const p = m.parent && this.to.get(m.parent) === t.parent ? this.notes.get(m.parent) : undefined
    return p?.ask ? { within: p.within ?? m.parent!.id } : {}
  }

  private reasons(m: Spot, t: Spot) {
    const out: string[] = []
    const names = m.key === t.key ? 1 : this.like(m.name, t.name)
    if (names > 0.6) out.push(names === 1 ? 'The names are the same' : 'The names are almost the same')
    if (this.ids !== 'none' && this.ids !== 'name' && m.code === t.code)
      out.push('Both have the ID ' + t.id)
    if (t.parent && this.from.get(t.parent) === m.parent && !this.list) out.push('Both have the same place')
    const { same, all } = this.evidence.read(m, t)
    if (all) out.push(same + ' of ' + all + (all === 1 ? ' value is' : ' values are') + ' the same')
    if (m.children.length && t.children.length) {
      const common = this.inside.common(m, t)
      const { names, values, of } = this.below(m, t)
      const most = Math.max(names, values)
      if (common || most < 2 || most < of * 0.6)
        out.push(Math.round(common * 100) + '% of the names inside are the same')
      else if (names >= values)
        out.push('The parts have the same names, apart from the name of the group: ' + names + ' of ' + of)
      else out.push(values + ' of ' + of + ' parts have the same values')
    }
    return out
  }

  /**
   * How many parts of two groups are the same when all names changed with the name of the group: `Demurrage planning`
   * became `Late return fees planning`. The values tell it too.
   */
  private below(m: Spot, t: Spot) {
    const seen = this.parts.get(m) ?? new Map<Spot, Parts>()
    this.parts.set(m, seen)
    let known = seen.get(t)
    if (!known) seen.set(t, (known = this.compare(m, t)))
    return known
  }
  private compare(m: Spot, t: Spot): Parts {
    const of = Math.max(m.children.length, t.children.length)
    const own = group(m.children, (c) => inGroup(c, m))
    let names = 0
    for (const c of t.children) {
      const key = inGroup(c, t)
      if (key && own.get(key)?.pop()) names++
    }
    let values = 0
    if (of <= 60) {
      const rest = new Set(m.children)
      for (const c of t.children)
        for (const o of rest) {
          if (this.evidence.differ(o, c)) continue
          const { same, all, weight } = this.evidence.read(o, c)
          if (all < 2 || same < all || weight < 0.2) continue
          rest.delete(o)
          values++
          break
        }
    }
    return { names, values, of }
  }

  /** How much two names look the same. The words of the parent say nothing about a difference between siblings. */
  private names(m: Spot, t: Spot) {
    const whole = this.like(m.name, t.name)
    const above = new Set([...(m.parent?.key ?? '').split(' '), ...(t.parent?.key ?? '').split(' ')])
    const rest = (s: Spot) =>
      s.key
        .split(' ')
        .filter((w) => !above.has(w))
        .join(' ')
    const a = rest(m),
      b = rest(t)
    if (!a || !b || (a === m.key && b === t.key)) return whole
    return (whole + this.like(a, b)) / 2
  }

  run() {
    this.byId()
    for (let round = 0; round < 4; round++) {
      const before = this.to.size
      this.drain(round > 0)
      this.elsewhere()
      this.byName()
      this.drain(true)
      this.byChildren()
      this.siblings()
      this.drain(true)
      this.looseEnds()
      this.drain(true)
      if (this.to.size === before && round > 0) break
    }
    return this
  }

  /** The same id and the same name. When both also have a double at the same place, a number can be a new one. */
  private byId() {
    if (this.ids === 'none') return
    for (const t of this.theirs.all) {
      const m = this.mine.byCode.get(t.code)
      if (!m || m.key !== t.key) continue
      const mp = this.paths.of.get(m),
        tp = this.paths.of.get(t)
      const usual =
        mp === tp ||
        this.ids === 'code' ||
        (this.ids === 'name'
          ? this.mineNames.get(m.key)!.length === 1 && this.theirNames.get(t.key)!.length === 1
          : !this.paths.theirs.has(mp ?? '') && !this.paths.mine.has(tp ?? ''))
      if (usual) this.join(m, t, { how: 'id', sure: 1 })
    }
  }

  /** Go down from each pair, and join the children. */
  private drain(all: boolean) {
    if (all)
      this.queue = [this.top.mine, ...this.mine.all.filter((m) => this.to.has(m) && m.children.length)]
    while (this.queue.length) {
      const next = this.queue
      this.queue = []
      next.sort((a, b) => a.depth - b.depth)
      for (const m of next) this.children(m, this.to.get(m)!, all)
    }
  }

  private open(m: Spot, t: Spot): [Spot[], Spot[]] {
    const a = m.children.filter((c) => !this.to.has(c))
    return [a, a.length ? t.children.filter((c) => !this.from.has(c) && !this.closed.has(c)) : []]
  }

  private children(mp: Spot, tp: Spot, late: boolean) {
    let [a, b] = this.open(mp, tp)
    if (!a.length || !b.length) return
    // The same name at the same place.
    const names = group(b, (t) => t.key)
    for (const [key, own] of group(a, (m) => m.key)) {
      const list = names.get(key)
      if (!list) continue
      if (own.length === 1 && list.length === 1) {
        this.join(own[0], list[0], { how: 'place', sure: 1 })
        continue
      }
      // Twins: the id tells them apart, then the values, then their order.
      const pairs = own.flatMap((m, i) =>
        list.map((t, j) => ({
          m,
          t,
          score:
            (m.code === t.code ? 1 : 0) +
            this.evidence.read(m, t).weight +
            this.inside.common(m, t) -
            Math.abs(i - j) * 0.001,
        })),
      )
      for (const { m, t } of pairs.sort((x, y) => y.score - x.score))
        this.join(m, t, { how: 'place', sure: 0.9 })
    }
    // The names of the parts can change with the name of their group.
    if (mp.key !== tp.key && mp.key) {
      const fresh = group(b, (t) => inGroup(t, tp))
      for (const [key, own] of group(a, (m) => inGroup(m, mp))) {
        const list = fresh.get(key)
        if (!key || own.length > 1 || list?.length !== 1) continue
        const above = this.above(own[0], list[0])
        const ask = above.within ? { ask: true, reasons: this.reasons(own[0], list[0]), ...above } : {}
        this.join(own[0], list[0], { how: 'place', sure: above.within ? 0.7 : 0.95, ...ask })
      }
    }
    // The same id at the same place, with a new name.
    if (this.ids !== 'none')
      for (const t of b) {
        const m = this.mine.byCode.get(t.code)
        if (!m || m.parent !== mp || !this.free(m, t)) continue
        // A name that is somewhere else now shows that the numbers changed. That comes first.
        const away = (list: readonly Spot[] | undefined, seen: ReadonlyMap<Spot, Spot>) =>
          !!list?.some((s) => !seen.has(s))
        if (
          this.ids !== 'code' &&
          !late &&
          (away(this.theirNames.get(m.key), this.from) || away(this.mineNames.get(t.key), this.to))
        )
          continue
        if (this.ids === 'code' || this.ids === 'name') {
          this.join(m, t, { how: 'id', sure: 0.97 })
          continue
        }
        // A row at the end of a group can get the number of a row that is gone.
        const score =
          0.55 + 0.5 * this.names(m, t) + this.evidence.read(m, t).weight + 0.4 * this.inside.common(m, t)
        if (score >= 0.5) this.weigh(m, t, 'id', score)
      }
    // Another name, with the same capabilities inside.
    ;[a, b] = this.open(mp, tp).map((list) => list.filter((s) => s.children.length)) as [Spot[], Spot[]]
    if (!a.length || !b.length) return
    const rank = new Map(b.map((t, i) => [t, i]))
    const having = group(
      b.flatMap((t) => [...this.inside.names(t)].map((name) => ({ name, t }))),
      (h) => h.name,
    )
    const groups = a.flatMap((m) => {
      // Only groups with a name in common.
      const near = new Set([...this.inside.names(m)].flatMap((k) => (having.get(k) ?? []).map((h) => h.t)))
      return [...near]
        .sort((x, y) => rank.get(x)! - rank.get(y)!)
        .map((t) => ({ m, t, common: this.inside.common(m, t) }))
        .filter((q) => q.common >= 0.5)
        .map((q) => ({ ...q, score: q.common + 0.3 * this.like(m.name, q.t.name) }))
    })
    groups.sort((x, y) => y.score - x.score)
    const [ofMine, ofTheirs] = [group(groups, (q) => q.m), group(groups, (q) => q.t)]
    for (const q of groups) {
      if (!this.free(q.m, q.t)) continue
      const rival = [...ofMine.get(q.m)!, ...ofTheirs.get(q.t)!].some(
        (r) => r !== q && this.free(r.m, r.t) && r.score > q.score - 0.1,
      )
      this.weigh(q.m, q.t, 'children', rival ? 0.7 : 0.6 + 0.5 * q.common)
    }
    if (late) this.renamed(mp, tp)
  }

  /** A group with another name, where the names of all its parts changed too. This is always a question. */
  private renamed(mp: Spot, tp: Spot) {
    if (this.list) return
    const [a, b] = this.open(mp, tp).map((list) => list.filter((s) => s.children.length > 1))
    if (!a.length || !b.length || a.length * b.length > 900) return
    // Almost the same name says more. That comes later.
    const near = new Set(a.flatMap((m) => b.flatMap((t) => (this.names(m, t) > 0.6 ? [m, t] : []))))
    const found = a.flatMap((m) =>
      b.flatMap((t) => {
        if (near.has(m) || near.has(t)) return []
        const [few, many] = [m.children.length, t.children.length].sort((x, y) => x - y)
        if (few < many * 0.6) return []
        const { names, values, of } = this.below(m, t)
        const most = Math.max(names, values)
        if (most < 2 || most < of * 0.6) return []
        const score = (0.5 * names + 0.7 * values) / of + 0.3 * this.like(m.name, t.name)
        return [{ m, t, score: score + this.evidence.read(m, t).weight / 2 }]
      }),
    )
    found.sort((x, y) => y.score - x.score)
    for (const { m, t, score } of found)
      if (this.free(m, t)) this.weigh(m, t, 'children', Math.min(0.75, 0.35 + 0.35 * score))
  }

  /** The same id at another place: the capability moved. */
  private elsewhere() {
    if (this.ids === 'none') return
    for (const t of this.theirs.all) {
      const m = this.mine.byCode.get(t.code)
      if (!m || !this.free(m, t)) continue
      if (this.ids === 'code') this.join(m, t, { how: 'id', sure: 0.95 })
      else if (this.ids === 'place') {
        const names = m.key === t.key ? 1 : this.names(m, t)
        const score = 0.4 + 0.5 * names + this.evidence.read(m, t).weight + 0.4 * this.inside.common(m, t)
        // The number alone says little: a new row can have the number of an old one.
        const other =
          m.key !== t.key &&
          (this.theirNames.get(m.key)?.some((s) => !this.from.has(s)) ||
            this.mineNames.get(t.key)?.some((s) => !this.to.has(s)))
        if (!other && score >= 0.65) this.weigh(m, t, 'id', score)
      }
    }
  }

  /** The same name at another place. */
  private byName() {
    for (const t of this.theirs.all) {
      if (this.from.has(t) || this.closed.has(t)) continue
      const all = this.mineNames.get(t.key)
      const own = all?.filter((m) => this.free(m, t))
      if (!all || !own?.length) continue
      if (all.length === 1 && this.theirNames.get(t.key)!.length === 1) {
        this.join(own[0], t, { how: 'name', sure: 0.95 })
        continue
      }
      // A name that many groups use, such as Reporting, needs more than the name.
      const near = t.parent ? this.from.get(t.parent) : undefined
      const list = own
        .map((m) => {
          let under = false
          for (let p = m.parent; p && near && near !== this.top.mine; p = p.parent)
            if (p === near) under = true
          const score =
            0.58 + this.evidence.read(m, t).weight + 0.4 * this.inside.common(m, t) + (under ? 0.35 : 0)
          return { m, score }
        })
        .sort((a, b) => b.score - a.score)
      const [best, second] = list
      const rivals = list.filter((q) => q.score > best.score - 0.12).map((q) => q.m)
      if (this.list) this.weigh(best.m, t, 'name', best.score, rivals.length > 1 ? rivals : [])
      else if (best.score >= 0.5)
        this.weigh(best.m, t, 'name', second && rivals.length > 1 ? Math.min(0.7, best.score) : best.score)
    }
  }

  /** A group is the same one when most of its capabilities are now together in one new group. */
  private byChildren() {
    for (const m of [...this.mine.all].reverse()) {
      if (this.to.has(m) || !m.children.length) continue
      const count = new Map<Spot, number>()
      for (const c of m.children) {
        const p = this.to.get(c)?.parent
        if (p?.parent && !this.from.has(p) && !this.closed.has(p)) count.set(p, (count.get(p) ?? 0) + 1)
      }
      const [best] = [...count].sort((a, b) => b[1] - a[1])
      if (!best || !this.free(m, best[0])) continue
      const part = (2 * best[1]) / (m.children.length + best[0].children.length)
      if (part >= 0.5) this.weigh(m, best[0], 'children', 0.45 + 0.5 * part)
    }
  }

  /** Almost the same name in the same group. */
  private siblings() {
    for (const m of [this.top.mine, ...this.mine.all]) {
      const t = this.to.get(m)
      if (!t?.children.length) continue
      const [a, b] = this.open(m, t)
      if (!a.length || !b.length || this.list) continue
      this.fuzzy(
        a,
        b,
        (x, y) => {
          const names = this.names(x, y)
          const common = this.inside.common(x, y)
          const values = this.evidence.read(x, y).weight
          if (names < 0.2 && values < 0.4 && common < 0.4) return 0
          return names * 0.9 + values + common * 0.4
        },
        0.55,
      )
    }
  }

  /** Almost the same name at another place, or in a list without places. This is always a question. */
  private looseEnds() {
    const a = this.mine.all.filter((m) => !this.to.has(m))
    const b = this.theirs.all.filter((t) => !this.from.has(t) && !this.closed.has(t))
    if (!a.length || !b.length) return
    this.fuzzy(
      a,
      b,
      (x, y) => {
        const names = this.like(x.name, y.name)
        if (names < (this.list ? 0.6 : 0.8)) return 0
        return Math.min(this.list ? 0.79 : 1, names * 0.75 + this.evidence.read(x, y).weight)
      },
      this.list ? 0.42 : 0.6,
    )
  }

  /** Join the best pairs first. A capability with two almost equal candidates is a question. */
  private fuzzy(
    a: readonly Spot[],
    b: readonly Spot[],
    score: (m: Spot, t: Spot) => number,
    least: number,
  ) {
    const found: { m: Spot; t: Spot; score: number }[] = []
    const test = (m: Spot, t: Spot) => {
      if (!this.free(m, t)) return
      const s = score(m, t)
      if (s >= least) found.push({ m, t, score: s })
    }
    if (a.length * b.length <= 900) for (const m of a) for (const t of b) test(m, t)
    else {
      // Only names with a rare word in common can be almost the same.
      const words = new Map<string, Spot[]>()
      const cut = (s: Spot) => new Set(s.key.split(' ').map((w) => w.slice(0, 5)))
      for (const m of a)
        for (const w of cut(m)) {
          const had = words.get(w)
          if (had) had.push(m)
          else words.set(w, [m])
        }
      const usual = Math.max(40, a.length * 0.04)
      for (const t of b) {
        const seen = new Map<Spot, number>()
        for (const w of cut(t)) {
          const list = words.get(w)
          if (list && list.length <= usual) for (const m of list) seen.set(m, (seen.get(m) ?? 0) + 1)
        }
        for (const [m] of [...seen].sort((x, y) => y[1] - x[1]).slice(0, 12)) test(m, t)
      }
    }
    found.sort((x, y) => y.score - x.score)
    const same = group(found, (q) => q.t)
    for (const q of found) {
      if (!this.free(q.m, q.t)) continue
      const rivals = same.get(q.t)!.filter((r) => r !== q && this.free(r.m, r.t))
      const close = rivals.some((r) => r.score > q.score - 0.08)
      this.weigh(
        q.m,
        q.t,
        'alike',
        close ? Math.min(0.7, q.score) : q.score,
        this.list ? rivals.map((r) => r.m) : [],
      )
    }
  }
}

/** The matcher of a model and a file. With the last file, what the person changed does not make it harder. */
export function matcher(mine: Flat, theirs: Flat, options: MatchOptions & { whole?: boolean }) {
  const { base, codes, pairs, exact, whole } = options
  if (exact) {
    const old = base && flat(base)
    // Two people can each make a new capability with the same id, such as `new-capability`.
    const other = (m: Spot, t: Spot) => !!old && !old.byId.has(m.id) && alike(m.name, t.name) < 0.5
    const same = mine.all.flatMap((m) => {
      const t = theirs.byId.get(m.id)
      return t && !other(m, t) ? [{ mine: m.id, theirs: m.id, same: true }] : []
    })
    return {
      all: new Matcher(mine, theirs, same, [], undefined, undefined, whole),
      dropped: theirs.all.flatMap((t) =>
        old?.byId.has(t.id) && !mine.byId.has(t.id) ? [{ base: t.id, theirs: t.id }] : [],
      ),
      old,
    }
  }
  if (!base) return { all: new Matcher(mine, theirs, pairs).run(), dropped: [] }
  const old = flat(base, codes)
  const answers = (pairs ?? []).filter((a) => old.byId.has(a.mine))
  const first = new Matcher(old, theirs, answers).run()
  const seeds: Pair[] = []
  const dropped: { base: string; theirs: string }[] = []
  const closed = new Set<Spot>()
  for (const [b, t] of first.to) {
    if (!t.parent || !b.parent) continue
    const note = first.notes.get(b)!
    if (note.ask) continue
    if (mine.byId.has(b.id)) seeds.push({ mine: b.id, theirs: t.id, ...note })
    else {
      dropped.push({ base: b.id, theirs: t.id })
      closed.add(t)
    }
  }
  return { all: new Matcher(mine, theirs, pairs, seeds, closed, first.like).run(), dropped, old }
}

/**
 * Find which capability in a file is which capability in a model: by the id when it is worth something, by the
 * place and the name, by the name, by what is inside a group, and by almost the same name. The values and the
 * owners count too. A pair that is not sure has `ask`, so that a person can decide.
 */
export function matchModels(mine: ModelInput, theirs: ModelInput, options: MatchOptions = {}): Matches {
  const a = flat(mine, options.codes),
    b = flat(theirs)
  const { all, dropped } = matcher(a, b, options)
  const lost = new Set(dropped.map((d) => d.theirs))
  return {
    pairs: a.all.flatMap((m) => {
      const t = all.to.get(m)
      return t?.parent ? [{ mine: m.id, theirs: t.id, ...all.notes.get(m)! }] : []
    }),
    added: b.all.filter((t) => !all.from.has(t) && !lost.has(t.id)).map((t) => t.id),
    gone: a.all.filter((m) => !all.to.has(m)).map((m) => m.id),
    dropped,
    ids: all.ids,
  }
}

/** How many capabilities of a file have a name that is also in the model. It is fast, for a first guess. */
export function sameNames(mine: ModelInput, theirs: ModelInput): { same: number; of: number } {
  const own = new Set<string>()
  const note = (n: CapabilityInput) => {
    own.add(nameKey(n.name))
    n.children?.forEach(note)
  }
  rootsOf(mine).forEach(note)
  let same = 0,
    of = 0
  const look = (n: CapabilityInput) => {
    of++
    if (own.has(nameKey(n.name))) same++
    n.children?.forEach(look)
  }
  rootsOf(theirs).forEach(look)
  return { same, of }
}
