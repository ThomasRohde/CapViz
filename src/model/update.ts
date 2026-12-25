import { nameGroups, nameKey } from './alike.js'
import { applyEdits } from './edit.js'
import type { Edit } from './edit.js'
import { flat, matcher, pathOf, sameValue } from './match.js'
import type { Flat, MatchReason, Matches, PairAnswer, Spot } from './match.js'
import { guessRole, setRoles } from './roles.js'
import type {
  CapabilityInput,
  ItemInput,
  LinkInput,
  MeasureInput,
  ModelInput,
  SetInput,
  StepInput,
} from './types.js'
import { plain } from './words.js'

export type ChangeKind =
  /** Capabilities. */
  | 'added'
  | 'removed'
  | 'renamed'
  | 'moved'
  /** The order of the capabilities in one group. */
  | 'order'
  /** One value of one capability. `short` and `description` are values too. */
  | 'value'
  /** The names of one list on one capability, such as its owners. */
  | 'list'
  /** One thing in a set, such as a system, a project or a journey. */
  | 'item'
  | 'link'
  /** What the model says about an attribute, such as its unit. */
  | 'attribute'
  /** A set that is new, or that has another label or role. */
  | 'set'
  /** The name, the date and the source of the model. */
  | 'about'

/** Why CapViz does not propose to take a change. */
export type HoldReason =
  /** Only the person changed it, so the file has the old value. */
  | 'yours'
  /** The person and the file changed it in a different way. This needs a decision. */
  | 'conflict'
  /** It depends on a question. */
  | 'question'
  /** The file has an empty cell where the model has a value. */
  | 'empty'
  /** The file does not talk about this part of the model. */
  | 'outside'
  /** Without the last file, CapViz cannot tell who changed it. */
  | 'unknown'

/** One change that brings a file into a model. It is plain data. */
export interface PlannedChange {
  /** The same change has the same key in each plan. */
  key: string
  kind: ChangeKind
  /** The id in the model, or the id that a new capability gets. For a set or an attribute, its own id. */
  id: string
  /** The name of the capability or the thing, as it is in the model now. */
  name: string
  /** The names above the capability, from the top. */
  path: string[]
  /** The attribute or the set. */
  column?: string
  label?: string
  /** The value in the model now, and the value in the file. A move has the paths, a list has its names. */
  from?: unknown
  to?: unknown
  /** The value in the last file, when it is not the same as `from`. */
  was?: unknown
  /** What is different in a thing of a set, as short sentences. */
  says?: string[]
  /** What does the change, when it is the only one. */
  edits: Edit[]
  /** The keys of the changes that must come with it. */
  needs: string[]
  /** Who changed it since the last file. Without the last file, it is always `file`. */
  by: 'file' | 'you' | 'both'
  /** True when CapViz proposes to take it. */
  take: boolean
  hold?: HoldReason
  /** The key of the question that it depends on. */
  ask?: string
}

/** A capability, as a person reads it. */
export interface PlaceName {
  id: string
  name: string
  path: string[]
}

/** A question to the person. Without an answer, CapViz does not take the changes that depend on it. */
export type PlanQuestion =
  /** Are these two the same capability? The answer goes to `pairs`. */
  | {
      key: string
      kind: 'pair'
      mine: PlaceName
      theirs: PlaceName
      how: MatchReason
      sure: number
      reasons: string[]
      others: PlaceName[]
    }
  /** A large part of the model is not in the file. Did it go? The answer is to take `changes`, or not. */
  | { key: string; kind: 'gone'; mine: PlaceName; count: number; changes: string[] }
  /** All numbers of a column are much larger or smaller than before. The answer is to take `changes`, or not. */
  | { key: string; kind: 'scale'; column: string; label: string; factor: number; changes: string[] }

/** What part of the model the file talks about. */
export interface PlanScope {
  /**
   * `all`: the full model. `part`: only some capabilities, so the others stay. `list`: a list of names with
   * values, without a tree. It changes only the values.
   */
  kind: 'all' | 'part' | 'list'
  /** The capabilities in the file, and how many of them are in the model. */
  count: number
  matched: number
  /** The capabilities of the model that the file does not talk about. */
  outside: number
  /** Sentences for the person: what the file has, and what stays as it is. */
  says: string[]
  /** Capabilities of a list that are not in the model. */
  unknown: PlaceName[]
}

export interface UpdatePlan {
  /** True when CapViz knows the last file, so it can tell the changes of the person from those of the file. */
  based: boolean
  scope: PlanScope
  changes: PlannedChange[]
  questions: PlanQuestion[]
  /** What a person must know, such as a column that is not in the file. */
  notes: string[]
  /** Each column of the file, and the attribute or the set of the model that it goes to. */
  columns: { kind: 'attribute' | 'set'; file: string; mine: string; label: string; new: boolean }[]
  ids: Matches['ids']
  /** The file with the ids of the model. After the update, `nextBase` makes the base for the next one from it. */
  file: ModelInput
  /** The ids that the file has for capabilities that have another id in the model. Give them to the next plan. */
  codes: Record<string, string>
  /** The order of the children in the file, for each parent. */
  order: Record<string, string[]>
}

export interface UpdateOptions {
  /** The file as it was at the last import, with the ids of the model. With it, this is a merge in three ways. */
  base?: ModelInput
  /** The `codes` of the last plan. */
  codes?: Readonly<Record<string, string>>
  /** The answers of the person to questions about pairs. */
  pairs?: readonly PairAnswer[]
  /** The ids are the same in both, for example in two versions from Atlas. Then only the ids count. */
  exact?: boolean
  /**
   * The file is a full state of the model, such as a version from Atlas or the copy of a colleague. What it does
   * not have is gone. Without this, a column, a set or an empty cell that the file does not have stays.
   */
  whole?: boolean
  /** For a column of the file, the attribute of the model that it goes to. `null` leaves the column out. */
  columns?: Readonly<Record<string, string | null>>
}

/** `all`, the changes that CapViz proposes, or the keys of some changes. */
export type UpdateChoice = 'all' | 'proposed' | Iterable<string>

const tree = new Set(['id', 'name', 'children', 'collapsed'])
/** Parts of a model that an update does not compare. */
const apart = new Set([
  'id',
  '$schema',
  'roots',
  'capabilities',
  'tree',
  'measures',
  'links',
  'sets',
  'baseline',
  'issues',
  'lastFile',
])
const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
const target = (c: string | StepInput) => (typeof c === 'string' ? c : c?.capability)
const count = (n: number, one: string, many = one + 's') =>
  n.toLocaleString('en-GB') + ' ' + (n === 1 ? one : many)
const capabilities = (n: number) => count(n, 'capability', 'capabilities')
const listed = (names: readonly string[]) =>
  names.length < 2 ? (names[0] ?? '') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1)
const key = (...parts: string[]) => parts.join('\n')
const itemKey = (it: ItemInput) => String(it.id ?? it.name)
/** The label that an atlas gives to an attribute without one. */
const labelOf = (id: string, m?: MeasureInput) =>
  m?.label ??
  (id === 'short'
    ? 'Short name'
    : id
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .replace(/^./, (c) => c.toUpperCase()))
const setLabel = (id: string, s?: SetInput) => s?.label ?? id.replace(/^./, (c) => c.toUpperCase())

/** The attributes that at least one capability has, with the number of values. */
function columnsOf(f: Flat) {
  const out = new Map<string, number>()
  for (const s of f.all)
    for (const [k, v] of Object.entries(s.input))
      if (!tree.has(k) && !empty(v)) out.set(k, (out.get(k) ?? 0) + 1)
  for (const k of Object.keys(f.model.measures ?? {})) if (!out.has(k) && !tree.has(k)) out.set(k, 0)
  return out
}

/** For each set, the names on each capability in the order of the set. */
function namesOn(set: SetInput | undefined) {
  const out = new Map<string, string[]>()
  for (const it of set?.items ?? [])
    for (const c of it.capabilities ?? []) {
      const id = target(c)
      const had = out.get(id)
      const name = String(it.name ?? it.id ?? '')
      if (!had) out.set(id, [name])
      else if (!had.includes(name)) had.push(name)
    }
  return out
}

/** Owners and other lists that are only names on a capability. Other sets have things with data of their own. */
const onlyNames = (id: string, s: SetInput) =>
  (s.role ?? guessRole(id, s.label, setRoles)) === 'units' &&
  s.items.every((it) => (it.capabilities ?? []).every((c) => typeof c === 'string'))

/** The place of a new thing in a list: after the last one before it that is there too, or before the next one. */
function placeIn(list: readonly string[], order: readonly string[], id: string) {
  const at = order.indexOf(id)
  if (at < 0) return list.length
  for (let i = at - 1; i >= 0; i--) {
    const found = list.indexOf(order[i])
    if (found >= 0) return found + 1
  }
  for (let i = at + 1; i < order.length; i++) {
    const found = list.indexOf(order[i])
    if (found >= 0) return found
  }
  return list.length
}

class Planner {
  readonly mine: Flat
  readonly theirs: Flat
  /** The last file. A list of values from another source has nothing to do with it. */
  private old?: Flat
  readonly changes: PlannedChange[] = []
  readonly questions: PlanQuestion[] = []
  readonly notes: string[] = []
  private readonly to: Map<Spot, Spot>
  private readonly from: Map<Spot, Spot>
  private readonly match: ReturnType<typeof matcher>
  /** The id in the model for each capability of the file. */
  private readonly idOf = new Map<Spot, string>()
  /** The capability of the file for each id in the model. */
  private readonly spotOf = new Map<string, Spot>()
  /** Capabilities of the file that the person removed. */
  private readonly dropped = new Set<string>()
  private readonly fresh = new Set<string>()
  private readonly asks = new Map<string, string>()
  private scope!: PlanScope
  /** The parts of the model that the file does not talk about. */
  private readonly outside = new Set<Spot>()
  /** The file leaves out levels, so a place in it says nothing. */
  private skips = false
  private readonly columns: UpdatePlan['columns'] = []
  private readonly keys = new Map<string, string>()
  private readonly setKeys = new Map<string, string>()

  constructor(
    mine: ModelInput,
    theirs: ModelInput,
    private readonly options: UpdateOptions,
  ) {
    this.mine = flat(mine, options.codes)
    this.theirs = flat(theirs)
    this.match = matcher(this.mine, this.theirs, options)
    this.old = this.match.old
    this.to = this.match.all.to
    this.from = this.match.all.from
    this.name()
    this.ask()
    this.scoped()
    if (this.scope.kind === 'list') this.old = undefined
    this.columned()
    const { file, order } = this.translate()
    this.structure()
    this.values()
    this.sets(file)
    this.links(file)
    this.about()
    this.tangles()
    this.doubts()
    const codes: Record<string, string> = {}
    if (this.match.all.ids !== 'none')
      for (const [t, id] of this.idOf) if (t.parent && id && t.id !== id) codes[id] = t.id
    this.plan = {
      based: !!this.old,
      scope: this.scope,
      changes: this.changes,
      questions: this.questions,
      notes: this.notes,
      columns: this.columns,
      ids: this.match.all.ids,
      file,
      codes,
      order,
    }
  }
  readonly plan: UpdatePlan

  // Who is who --------------------------------------------------------------------------------------

  /** Each capability of the file gets the id of its pair, or an id that nothing else has. */
  private name() {
    const lost = new Map(this.match.dropped.map((d) => [d.theirs, d.base]))
    const taken = new Set(this.mine.byId.keys())
    for (const id of this.old?.byId.keys() ?? []) taken.add(id)
    for (const t of this.theirs.all) {
      const m = this.from.get(t)
      const base = lost.get(t.id)
      let id = m ? m.id : base
      if (id === undefined) {
        id = t.id
        for (let i = 2; taken.has(id); i++) id = t.id + '-' + i
        this.fresh.add(id)
      } else if (!m) this.dropped.add(id)
      taken.add(id)
      this.idOf.set(t, id)
      this.spotOf.set(id, t)
    }
    this.idOf.set(this.theirs.top, this.match.all.top.mine.id)
    this.idOf.set(this.match.all.top.theirs, this.match.all.top.mine.id)
  }

  private where(s: Spot): PlaceName {
    return { id: s.id, name: s.name, path: pathOf(s) }
  }

  private ask() {
    for (const m of this.mine.all) {
      const t = this.to.get(m)
      const note = this.match.all.notes.get(m)
      if (!t?.parent || !note?.ask) continue
      const k = key('pair', m.id, t.id)
      this.asks.set(m.id, k)
      this.questions.push({
        key: k,
        kind: 'pair',
        mine: this.where(m),
        theirs: this.where(t),
        how: note.how,
        sure: note.sure,
        reasons: note.reasons ?? [],
        others: (note.others ?? []).flatMap((id) => {
          const s = this.mine.byId.get(id)
          return s ? [this.where(s)] : []
        }),
      })
    }
  }

  // What the file talks about -----------------------------------------------------------------------

  private scoped() {
    const { mine, theirs, to } = this
    const all = this.match.all
    const count = theirs.all.filter((t) => t !== all.top.theirs).length
    const matched = mine.all.filter((m) => to.get(m)?.parent).length
    const gone = mine.all.filter((m) => !to.has(m))
    const says: string[] = []
    let kind: PlanScope['kind'] = 'all'
    if (this.options.whole) {
      this.scope = { kind, count, matched, outside: 0, says, unknown: [] }
      return
    }
    if (all.list) kind = 'list'
    else {
      // The file can leave out a level, for example with only the domain beside each capability.
      let far = 0,
        near = 0
      for (const [m, t] of to) {
        if (!t.parent?.parent && t.parent !== all.top.theirs) continue
        const p = this.from.get(t.parent!)
        if (!p?.parent || p === all.top.mine) continue
        if (p === m.parent) near++
        else {
          let between = m.parent
          while (between && between !== p && !to.has(between)) between = between.parent
          if (between === p) far++
        }
      }
      this.skips = far > 0 && far >= near * 0.5
      if (this.skips) kind = 'list'
    }
    const stay = (n: number) =>
      n === 1 ? 'The other capability stays as it is' : 'The other ' + capabilities(n) + ' stay as they are'
    if (kind === 'list') {
      for (const m of gone) this.outside.add(m)
      says.push(
        all.list
          ? 'This is a list of ' + capabilities(count) + ' without levels, so only the values come in'
          : 'This file leaves out some levels, so only the values come in',
      )
      if (gone.length) says.push(stay(gone.length))
    } else {
      const total = all.top.mine === mine.top ? mine.all.length : mine.all.length - 1
      const domains = all.top.mine.children
      // Some of its capabilities can be in the file, because they moved to another place.
      const hits = (m: Spot): number => m.children.reduce((a, c) => a + (to.has(c) ? 1 : 0) + hits(c), 0)
      const away = domains.filter((d) => !to.has(d) && hits(d) <= d.inside * 0.3)
      const here = domains.filter((d) => to.has(d))
      // A file can start at a lower level, for example with one group. It says nothing about the rest.
      const starts = all.top.theirs.children.flatMap((t) => this.from.get(t) ?? [])
      const lower = starts.filter((m) => m.parent !== all.top.mine && !to.has(m.parent!))
      if (lower.length && lower.length >= all.top.theirs.children.length / 2) {
        kind = 'part'
        const under = (m: Spot) => {
          for (let p = m.parent; p; p = p.parent) if (p !== all.top.mine && to.has(p)) return true
          return false
        }
        for (const m of gone) if (!under(m)) this.outside.add(m)
        says.push(
          'This file has only ' +
            (starts.length > 4 ? starts.length + ' groups' : listed(starts.map((m) => m.name))) +
            '. ' +
            stay(this.outside.size),
        )
      }
      const deep = gone.filter((m) => m.depth - all.top.mine.depth > theirs.depth - all.top.theirs.depth)
      const cut = matched < total * 0.5
      if (!lower.length && away.length && (away.length >= domains.length / 2 || cut)) {
        kind = 'part'
        const mark = (m: Spot) => {
          if (!to.has(m)) this.outside.add(m)
          m.children.forEach(mark)
        }
        away.forEach(mark)
        const names = here.map((d) => to.get(d)!.name)
        says.push(
          (names.length > 4 ? 'This file has ' + names.length : 'This file has only ' + listed(names)) +
            (names.length > 4 ? ' of the ' + domains.length + ' top capabilities' : '') +
            '. ' +
            (away.length === 1
              ? away[0].name + ' stays as it is'
              : 'The other ' + away.length + ' domains stay as they are'),
        )
      }
      const left = deep.filter((m) => !this.outside.has(m))
      if (left.length > Math.max(5, total * 0.1)) {
        kind = 'part'
        for (const m of left) this.outside.add(m)
        const levels = theirs.depth - all.top.theirs.depth
        says.push(
          'This file has ' +
            (levels === 1 ? 'level 1 only' : 'levels 1 to ' + levels + ' only') +
            '. ' +
            (left.length === 1
              ? 'The capability below stays as it is'
              : 'The ' + capabilities(left.length) + ' below stay as they are'),
        )
      }
      const rest = gone.filter((m) => !this.outside.has(m))
      const known = matched + rest.length
      if (rest.length > known * 0.5 && rest.length > 1) {
        kind = 'part'
        for (const m of rest) this.outside.add(m)
        says.push(
          'This file has ' +
            matched.toLocaleString('en-GB') +
            ' of the ' +
            capabilities(known) +
            '. ' +
            stay(rest.length),
        )
      }
    }
    const unknown =
      kind === 'list'
        ? theirs.all.filter((t) => !this.from.has(t) && !t.children.length).map((t) => this.where(t))
        : []
    this.scope = { kind, count, matched, outside: this.outside.size, says, unknown }
  }

  /** The place of a capability in the file, as the id of its parent. Without one, the file does not say it. */
  private home(t: Spot): string | undefined {
    if (this.scope.kind === 'list') return undefined
    const m = this.from.get(t)
    const top = this.match.all.top
    const p = t.parent!
    if (p === top.theirs || !p.parent) {
      const id = this.idOf.get(top.theirs)!
      if (!m || m.parent === top.mine) return id
      // A part of a model often starts at a lower level. Only a file that has the old parent tells about a move.
      const known = m.parent && this.to.has(m.parent)
      const full = top.mine.children.filter((d) => this.to.has(d)).length >= top.mine.children.length / 2
      return known || full ? id : undefined
    }
    return this.idOf.get(p)
  }

  // Columns -------------------------------------------------------------------------------------------

  /** Which column of the file is which attribute or set of the model. */
  private columned() {
    const { mine, theirs, options } = this
    const own = columnsOf(mine),
      other = columnsOf(theirs)
    const measures = mine.model.measures ?? {},
      given = theirs.model.measures ?? {}
    const used = new Set<string>()
    const add = (k: string, m: string, isNew = false) => {
      this.keys.set(k, m)
      used.add(m)
      this.columns.push({
        kind: 'attribute',
        file: k,
        mine: m,
        label: labelOf(m, measures[m] ?? given[k]),
        new: isNew,
      })
    }
    const wanted = options.columns ?? {}
    const open = [...other.keys()].filter((k) => {
      if (!Object.hasOwn(wanted, k)) return true
      const m = wanted[k]
      if (m !== null) add(k, m, !own.has(m))
      return false
    })
    const role = (k: string, m?: MeasureInput) => m?.role ?? guessRole(k, m?.label)
    const words = (k: string, m?: MeasureInput) => new Set([plain(k), plain(labelOf(k, m))])
    const steps: ((k: string) => string | undefined)[] = [
      (k) => (own.has(k) ? k : undefined),
      (k) => {
        const w = words(k, given[k])
        return [...own.keys()].find((m) => !used.has(m) && [...words(m, measures[m])].some((x) => w.has(x)))
      },
      (k) => {
        const r = role(k, given[k])
        if (!r) return undefined
        const same = [...own.keys()].filter((m) => role(m, measures[m]) === r)
        if (!same.length || used.has(same[0])) return undefined
        if ([...other.keys()].filter((o) => role(o, given[o]) === r).length > 1) return undefined
        // A list of a workshop has its own words. In a full file, the values must also be the same.
        if (this.scope.kind === 'list') return same[0]
        let hit = 0,
          all = 0
        for (const [m, t] of this.to) {
          const x = m.input[same[0]],
            y = t.input[k]
          if (empty(x) || empty(y)) continue
          all++
          if (sameValue(x, y)) hit++
        }
        return same.length === 1 && all > 2 && hit > all / 2 ? same[0] : undefined
      },
    ]
    let left = open
    for (const find of steps)
      left = left.filter((k) => {
        const m = find(k)
        if (m === undefined || used.has(m)) return true
        add(k, m)
        return false
      })
    for (const k of left) add(k, k, true)

    const ours = mine.model.sets ?? {},
      sets = theirs.model.sets ?? {}
    const roleOf = (id: string, s: SetInput) => s.role ?? guessRole(id, s.label, setRoles)
    const names = (s: SetInput) =>
      new Set((s.items ?? []).map((i) => nameKey(String(i.name ?? i.id ?? ''))))
    const taken = new Set<string>()
    for (const [id, s] of Object.entries(sets)) {
      if (!Array.isArray(s?.items)) continue
      const free = Object.entries(ours).filter(([o, q]) => !taken.has(o) && Array.isArray(q?.items))
      const same =
        free.find(([o]) => o === id) ??
        free.find(([o, q]) => plain(setLabel(o, q)) === plain(setLabel(id, s))) ??
        free.find(([o, q]) => {
          const r = roleOf(id, s)
          if (!r || roleOf(o, q) !== r || Object.hasOwn(sets, o)) return false
          if (free.filter(([o2, q2]) => roleOf(o2, q2) === r).length > 1) return false
          const a = names(q),
            b = names(s)
          return [...b].filter((n) => a.has(n)).length >= Math.min(a.size, b.size) * 0.3
        })
      let to = same?.[0] ?? id
      if (!same) for (let i = 2; Object.hasOwn(ours, to); i++) to = id + '-' + i
      taken.add(to)
      this.setKeys.set(id, to)
      this.columns.push({ kind: 'set', file: id, mine: to, label: setLabel(to, ours[to] ?? s), new: !same })
    }

    if (options.whole) for (const k of own.keys()) if (!used.has(k)) this.keys.set(k, k)
    // What the file does not have stays.
    if (this.scope.kind === 'list' || options.whole) return
    const lost = [...own].filter(([k, n]) => n > 0 && !used.has(k))
    if (lost.length)
      this.notes.push(
        'The file has no column for ' +
          listed(lost.map(([k]) => labelOf(k, measures[k]))) +
          '. ' +
          (lost.reduce((a, [, n]) => a + n, 0) === 1 ? 'This value stays' : 'These values stay'),
      )
    const without = Object.entries(ours).filter(([k, s]) => !taken.has(k) && s?.items?.length)
    if (without.length)
      this.notes.push(
        'The file says nothing about ' +
          listed(without.map(([k, s]) => setLabel(k, s))) +
          '. ' +
          (without.length === 1 ? 'This list stays as it is' : 'These lists stay as they are'),
      )
    if (mine.model.links?.length && !theirs.model.links?.length)
      this.notes.push(
        'The file has no links between capabilities. The ' +
          count(mine.model.links.length, 'link') +
          ' of the model ' +
          (mine.model.links.length === 1 ? 'stays' : 'stay'),
      )
  }

  /** The file, with the ids, the attributes and the sets of the model. */
  private translate() {
    const { theirs, idOf } = this
    const order: Record<string, string[]> = {}
    const top = this.match.all.top
    const copy = (t: Spot): CapabilityInput => {
      const id = idOf.get(t)!
      const out: Record<string, unknown> = { id, name: t.name }
      for (const [k, v] of Object.entries(t.input)) {
        const m = this.keys.get(k)
        if (m !== undefined && !empty(v)) out[m] = v
      }
      if (t.children.length) {
        order[id] = t.children.map((c) => idOf.get(c)!)
        out.children = t.children.map(copy)
      }
      return out as unknown as CapabilityInput
    }
    let roots = top.theirs.children.map(copy)
    if (top.mine.parent) roots = [{ ...top.mine.input, id: top.mine.id, children: roots }]
    order[top.mine.id] = top.theirs.children.map((c) => idOf.get(c)!)
    const at = (id: string) => {
      const t = theirs.byId.get(id)
      return t ? idOf.get(t)! : id
    }
    const step = (c: string | StepInput) =>
      typeof c === 'string' ? at(c) : { ...c, capability: at(c.capability) }
    const sets: Record<string, SetInput> = {}
    for (const [id, s] of Object.entries(theirs.model.sets ?? {})) {
      const to = this.setKeys.get(id)
      if (to)
        sets[to] = {
          ...s,
          items: s.items.map((it) =>
            Array.isArray(it.capabilities) ? { ...it, capabilities: it.capabilities.map(step) } : it,
          ),
        }
    }
    const measures: Record<string, MeasureInput> = {}
    for (const [k, m] of Object.entries(theirs.model.measures ?? {})) {
      const to = this.keys.get(k)
      if (to) measures[to] = m
    }
    const links = Array.isArray(theirs.model.links)
      ? theirs.model.links.map((l): LinkInput => ({ ...l, from: at(l.from), to: at(l.to) }))
      : undefined
    const rest = Object.fromEntries(Object.entries(theirs.model).filter(([k]) => !apart.has(k)))
    const file: ModelInput = {
      ...rest,
      ...(Object.keys(measures).length ? { measures } : {}),
      ...(Object.keys(sets).length ? { sets } : {}),
      roots,
      ...(links ? { links } : {}),
    }
    return { file, order }
  }

  // The changes ---------------------------------------------------------------------------------------

  private by(mine: unknown, file: unknown, base: unknown): PlannedChange['by'] {
    if (!this.old || sameValue(mine, base)) return 'file'
    return sameValue(file, base) ? 'you' : 'both'
  }

  private push(
    c: Omit<PlannedChange, 'take' | 'needs' | 'by'> & Partial<Pick<PlannedChange, 'take' | 'needs' | 'by'>>,
    hold?: HoldReason,
  ) {
    const by = c.by ?? 'file'
    const ask = c.ask ?? this.asks.get(c.id)
    const why: HoldReason | undefined =
      by === 'you'
        ? 'yours'
        : hold === 'outside' || (hold === 'empty' && !this.options.whole)
          ? hold
          : by === 'both'
            ? 'conflict'
            : ask
              ? 'question'
              : hold === 'empty'
                ? undefined
                : hold
    const change: PlannedChange = {
      ...c,
      needs: [...new Set(c.needs ?? [])],
      by,
      take: !why,
      ...(why && { hold: why }),
      ...(ask && { ask }),
    }
    this.changes.push(change)
    return change
  }

  /** What a new capability brings with it: its values and its names in the lists. */
  private values1(t: Spot) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(t.input)) {
      const m = this.keys.get(k)
      if (m !== undefined && !empty(v)) out[m] = v
    }
    return out
  }

  private structure() {
    const { mine, old, to, from, idOf } = this
    const top = this.match.all.top
    const all = this.scope.kind !== 'list'
    const placed = new Map<string, { m?: Spot; t: Spot; home: string }>()
    const names = new Map<string, string[]>()
    const pathTo = (id: string): string[] => {
      let path = names.get(id)
      if (path) return path
      const t = this.spotOf.get(id),
        m = mine.byId.get(id)
      const up = t?.parent ? this.home(t) : undefined
      path = !id
        ? []
        : up !== undefined && t
          ? [...pathTo(up), t.name]
          : m
            ? [...pathOf(m), m.name]
            : [t?.name ?? id]
      names.set(id, path)
      return path
    }
    if (all)
      for (const t of this.theirs.all) {
        if (t === top.theirs) continue
        const home = this.home(t)
        const m = from.get(t)
        if (home === undefined) continue
        placed.set(idOf.get(t)!, { m, t, home })
      }

    // New capabilities, and those that the person removed.
    const lists = [...this.setKeys].flatMap(([k, to]) => {
      const set = this.theirs.model.sets![k]
      const own = mine.model.sets?.[to]
      return own && onlyNames(to, set) && onlyNames(to, own) ? [{ to, on: namesOn(set) }] : []
    })
    for (const [id, { m, t, home }] of placed) {
      if (m) continue
      const base = old?.byId.get(id)
      const back = this.dropped.has(id)
      const values = this.values1(t)
      // Something that the person removed, and that the file changed since then, is a decision.
      const says = base ? this.since(base, t.name, home, values) : []
      const list = mine.byId.get(home)?.children ?? (home === '' ? mine.top.children : [])
      this.push(
        {
          key: key('added', id),
          kind: 'added',
          id,
          name: t.name,
          path: pathTo(home),
          to: pathTo(home),
          ...(says.length && { says }),
          edits: [
            {
              do: 'add',
              capability: { ...values, id, name: t.name } as CapabilityInput,
              parent: home || null,
              at: placeIn(
                list.map((c) => c.id),
                t.parent!.children.map((c) => idOf.get(c)!),
                id,
              ),
            },
            ...lists.flatMap(({ to, on }): Edit[] => {
              const own = on.get(t.id)
              return own ? [{ do: 'list', set: to, id, names: own }] : []
            }),
          ],
          needs: mine.byId.has(home) || home === '' ? [] : [key('added', home)],
          by: back ? (says.length ? 'both' : 'you') : this.dropped.has(home) ? 'both' : 'file',
        },
        undefined,
      )
    }

    // Capabilities that are not in the file.
    if (all) {
      const stay = new Set<Spot>()
      // A group cannot go when the file does not tell where its capabilities go.
      const canGo = (m: Spot): boolean => {
        let can = true
        for (const c of m.children) {
          const t = to.get(c)
          if (t ? !placed.has(c.id) || placed.get(c.id)!.home === m.id : !canGo(c)) can = false
        }
        if (!can) stay.add(m)
        return can
      }
      for (const m of mine.all)
        if (!to.has(m) && (!m.parent || to.has(m.parent) || !m.parent.parent)) canGo(m)
      for (const m of [...mine.all].reverse()) {
        if (to.has(m) || stay.has(m)) continue
        const base = old?.byId.get(m.id)
        const says = base
          ? this.since(base, m.name, m.parent!.id, { ...blank(base.input), ...m.input }, true)
          : []
        this.push(
          {
            key: key('removed', m.id),
            kind: 'removed',
            id: m.id,
            name: m.name,
            path: pathOf(m),
            ...(says.length && { says }),
            edits: [{ do: 'remove', id: m.id }],
            needs: m.children.map((c) => key(to.has(c) ? 'moved' : 'removed', c.id)),
            by: old ? (base ? (says.length ? 'both' : 'file') : 'you') : 'file',
          },
          this.outside.has(m) ? 'outside' : undefined,
        )
      }
    }

    // Names and places.
    for (const [m, t] of to) {
      if (!t.parent || !m.parent) continue
      const base = old?.byId.get(m.id)
      if (m.name !== t.name && all)
        this.push({
          key: key('renamed', m.id),
          kind: 'renamed',
          id: m.id,
          name: m.name,
          path: pathOf(m),
          from: m.name,
          to: t.name,
          ...(base && base.name !== m.name && { was: base.name }),
          edits: [{ do: 'set', id: m.id, values: { name: t.name } }],
          by: this.by(m.name, t.name, base?.name),
        })
      const place = placed.get(m.id)
      const now = m.parent.id
      if (!place || place.home === now) continue
      const { home } = place
      const needs: string[] = []
      if (!mine.byId.has(home) && home !== '') needs.push(key('added', home))
      // A group can only go below something that is inside it after that thing moved out.
      let inside = false
      for (let p = mine.byId.get(home) ?? null; p; p = p.parent) if (p === m) inside = true
      if (inside)
        for (let id: string | undefined = home; id; ) {
          const p = placed.get(id)
          const own = mine.byId.get(id)
          if (p && own && own.parent!.id !== p.home) needs.push(key('moved', id))
          id = p ? p.home : own?.parent?.id
        }
      const list = (home === '' ? mine.top : mine.byId.get(home))?.children ?? []
      const change = this.push({
        key: key('moved', m.id),
        kind: 'moved',
        id: m.id,
        name: m.name,
        path: pathOf(m),
        from: pathOf(m),
        to: pathTo(home),
        ...(base && base.parent!.id !== now && { was: pathOf(base) }),
        edits: [
          {
            do: 'move',
            id: m.id,
            parent: home || null,
            at: placeIn(
              list.map((c) => c.id),
              t.parent.children.map((c) => idOf.get(c)!),
              m.id,
            ),
          },
        ],
        needs,
        by: !old || base?.parent!.id === now ? 'file' : base?.parent!.id === home ? 'you' : 'both',
      })
      // The file moves it into a group that the person removed.
      if (change.take && this.dropped.has(home))
        Object.assign(change, { by: 'both', take: false, hold: 'conflict' })
    }

    // The order in a group. Capabilities that came or went do not change the order of the others.
    if (all)
      for (const m of [mine.top, ...mine.all]) {
        const t = m === top.mine ? top.theirs : to.get(m)
        if (!t || t.children.length < 2 || m.children.length < 2) continue
        const file = t.children.map((c) => idOf.get(c)!).filter((id) => mine.byId.get(id)?.parent === m)
        const known = new Set(file)
        const now = m.children.map((c) => c.id).filter((id) => known.has(id))
        if (now.length < 2 || now.every((id, i) => id === file[i])) continue
        const b = old?.byId.get(m.id) ?? (m === top.mine ? old?.top : undefined)
        const last = b?.children.map((c) => c.id).filter((id) => known.has(id))
        const by = !last || last.length < now.length || last.join('\n') === now.join('\n') ? 'file' : 'you'
        const list = m.children.map((c) => c.id)
        this.push(
          {
            key: key('order', m.id),
            kind: 'order',
            id: m.id,
            name: m.name || (mine.model.name ?? 'The top level'),
            path: m.parent ? pathOf(m) : [],
            from: now.map((id) => mine.byId.get(id)!.name),
            to: file.map((id) => mine.byId.get(id)!.name),
            edits: sorted(m.id, list, file),
            by,
          },
          old || this.options.whole ? undefined : 'unknown',
        )
      }
  }

  /** What is different from the last file on one capability, as short sentences. `own` is for the model itself. */
  private since(base: Spot, name: string, home: string, values: Record<string, unknown>, own = false) {
    const { mine, old, to } = this
    const out = base.name === name ? [] : ['Name: ' + base.name + ' to ' + name]
    if ((base.parent?.id ?? '') !== home) out.push('It has another place')
    for (const [k, v] of Object.entries(values))
      if (!tree.has(k) && !sameValue(base.input[k], v))
        out.push(labelOf(k, mine.model.measures?.[k]) + ': ' + short(base.input[k]) + ' to ' + short(v))
    if (!own) return out
    // The person put something in this group, or gave it an owner or a link.
    const guests = mine.byId
      .get(base.id)!
      .children.filter(
        (c) => !old!.byId.has(c.id) || (to.has(c) && old!.byId.get(c.id)!.parent!.id !== base.id),
      )
    if (guests.length) out.push('Now with ' + listed(guests.map((c) => c.name)) + ' in it')
    const had = this.ties[1].get(base.id)
    const more = [...(this.ties[0].get(base.id) ?? [])].filter(([k]) => !had?.has(k))
    if (more.length) out.push('Now with ' + listed(more.map(([, text]) => text)))
    return out
  }
  /** The things of all sets and the links on each capability, now and in the last file. */
  private get ties() {
    return (this.tied ??= [this.mine, this.old!].map((f) => {
      const out = new Map<string, Map<string, string>>()
      const add = (id: string, k: string, text: string) =>
        out.set(id, (out.get(id) ?? new Map()).set(k, text))
      for (const [id, s] of Object.entries(f.model.sets ?? {}))
        for (const it of s.items ?? [])
          for (const c of it.capabilities ?? [])
            add(target(c), key(id, itemKey(it)), String(it.name ?? it.id) + ' in ' + setLabel(id, s))
      for (const l of f.model.links ?? []) {
        add(l.from, key(l.from, l.to), 'a link to ' + f.byId.get(l.to)?.name)
        add(l.to, key(l.from, l.to), 'a link from ' + f.byId.get(l.from)?.name)
      }
      return out
    }))
  }
  private tied?: Map<string, Map<string, string>>[]

  private values() {
    const { mine, old, to } = this
    const measures = mine.model.measures ?? {},
      given = this.theirs.model.measures ?? {}
    for (const [k, col] of this.keys) {
      const declared = given[k]
      const own = measures[col]
      const label = labelOf(col, own ?? declared)
      const known = this.columns.find((c) => c.kind === 'attribute' && c.mine === col)
      let needs: string[] = []
      // A column such as `Cost 2027` can stand for `Cost 2026` in the last file.
      const heading = labelOf(k, declared)
      const renamed = k !== col && !known?.new && plain(heading) !== plain(label)
      if (declared || renamed) {
        const values: Record<string, unknown> = {}
        const before: Record<string, unknown> = {}
        const fact = (m: MeasureInput | undefined, f: string) =>
          f === 'label' ? labelOf(col, m) : (m as Record<string, unknown> | undefined)?.[f]
        for (const [f, v] of Object.entries({ ...declared, ...(renamed && { label: heading }) })) {
          const now = fact(own, f)
          if (!known?.new && (sameValue(v, now) || (f === 'label' && plain(String(v)) === plain(label))))
            continue
          values[f] = v
          before[f] = now
        }
        const last = old?.model.measures?.[col]
        if (Object.keys(values).length && this.scope.kind !== 'list') {
          const change = this.push({
            key: key('attribute', col),
            kind: 'attribute',
            id: col,
            name: label,
            path: [],
            column: col,
            label,
            from: known?.new ? undefined : before,
            to: values,
            edits: [{ do: 'measure', id: col, values: values as MeasureInput }],
            by: this.by(
              known?.new ? undefined : before,
              values,
              last && Object.fromEntries(Object.keys(values).map((f) => [f, fact(last, f)])),
            ),
          })
          if (known?.new) needs = [change.key]
        }
      }
      if (own && !declared && this.options.whole)
        this.push({
          key: key('attribute', col),
          kind: 'attribute',
          id: col,
          name: label,
          path: [],
          column: col,
          label,
          from: own,
          edits: [{ do: 'measure', id: col, values: null }],
          by: this.by(own, undefined, old?.model.measures?.[col]),
        })
      const changes: PlannedChange[] = []
      const factors: number[] = []
      let both = 0
      for (const [m, t] of to) {
        if (!t.parent || !m.parent) continue
        const now = m.input[col],
          next = t.input[k]
        if (typeof now === 'number' && typeof next === 'number' && now > 0 && next > 0) both++
        if (sameValue(now, next)) continue
        const last = old?.byId.get(m.id)?.input[col]
        const none = empty(next)
        changes.push(
          this.push(
            {
              key: key('value', m.id, col),
              kind: 'value',
              id: m.id,
              name: m.name,
              path: pathOf(m),
              column: col,
              label,
              from: empty(now) ? undefined : now,
              to: none ? undefined : next,
              ...(old && !sameValue(last, now) && { was: empty(last) ? undefined : last }),
              edits: [{ do: 'set', id: m.id, values: { [col]: none ? null : next } }],
              needs,
              by: this.by(now, next, last),
            },
            none ? 'empty' : undefined,
          ),
        )
        if (typeof now === 'number' && typeof next === 'number' && now > 0 && next > 0)
          factors.push(next / now)
      }
      // A file in euros after a file in millions gives a wrong total that nobody sees.
      factors.sort((a, b) => a - b)
      const middle = factors[factors.length >> 1]
      if (
        !this.options.whole &&
        factors.length >= 5 &&
        factors.length > both * 0.8 &&
        (middle >= 50 || middle <= 0.02)
      ) {
        const ask = key('scale', col)
        // Also those that the person changed: a value in another unit is no conflict of its own.
        const mine = changes.filter((c) => c.hold !== 'empty')
        for (const c of mine) Object.assign(c, { take: false, hold: 'question', ask })
        // A new capability comes without its value until the person decides.
        for (const c of this.changes.filter((x) => x.kind === 'added')) {
          const add = c.edits[0] as Edit & { do: 'add' }
          const { [col]: to, ...rest } = add.capability
          if (typeof to !== 'number') continue
          c.edits = [{ ...add, capability: rest as unknown as CapabilityInput }, ...c.edits.slice(1)]
          mine.push(
            this.push({
              key: key('value', c.id, col),
              kind: 'value',
              id: c.id,
              name: c.name,
              path: c.path,
              column: col,
              label,
              to,
              edits: [{ do: 'set', id: c.id, values: { [col]: to } }],
              needs: [c.key, ...needs],
              by: c.by,
              ask,
            }),
          )
        }
        if (mine.length)
          this.questions.push({
            key: ask,
            kind: 'scale',
            column: col,
            label,
            factor: middle,
            changes: mine.map((c) => c.key),
          })
      }
    }
  }

  // Sets ------------------------------------------------------------------------------------------------

  /** True when a capability of the model is one that the file talks about. */
  private spoken(id: string) {
    const m = this.mine.byId.get(id)
    return !!m && !!this.to.get(m)?.parent
  }

  private sets(file: ModelInput) {
    const ours = this.mine.model.sets ?? {}
    if (this.options.whole)
      for (const [id, own] of Object.entries(ours))
        if (!file.sets?.[id])
          this.push({
            key: key('set', id),
            kind: 'set',
            id,
            name: setLabel(id, own),
            path: [],
            column: id,
            label: setLabel(id, own),
            from: own.items?.length ?? 0,
            edits: [{ do: 'define', set: id, values: null }],
            by: this.old && !this.old.model.sets?.[id] ? 'you' : 'file',
          })
    for (const [id, theirs] of Object.entries(file.sets ?? {})) {
      const own = ours[id]
      const base = this.old?.model.sets?.[id]
      const label = setLabel(id, own ?? theirs)
      const { items: _, ...about } = theirs
      if (!own) {
        this.push({
          key: key('set', id),
          kind: 'set',
          id,
          name: label,
          path: [],
          column: id,
          label,
          to: theirs.items.length,
          edits: [{ do: 'define', set: id, values: theirs }],
          by: base ? 'you' : 'file',
        })
        continue
      }
      const values: Record<string, unknown> = {},
        before: Record<string, unknown> = {}
      for (const [f, v] of Object.entries(about))
        if (!sameValue(v, own[f]) && !(f === 'label' && plain(String(v)) === plain(label))) {
          values[f] = v
          before[f] = own[f]
        }
      if (Object.keys(values).length)
        this.push({
          key: key('set', id),
          kind: 'set',
          id,
          name: label,
          path: [],
          column: id,
          label,
          from: before,
          to: values,
          edits: [{ do: 'define', set: id, values }],
          by: this.by(
            before,
            values,
            base && Object.fromEntries(Object.keys(values).map((f) => [f, base[f]])),
          ),
        })
      if (onlyNames(id, theirs) && onlyNames(id, own)) this.names(id, label, own, theirs, base)
      else this.items(id, label, own, theirs, base)
    }
  }

  /** A list of names on each capability, such as the owners. */
  private names(id: string, label: string, own: SetInput, theirs: SetInput, base?: SetInput) {
    // `Berg, Anna` and `Anna Berg` are one owner, so another way to write a name is not a change.
    const all = [own, theirs, ...(base ? [base] : [])].flatMap((s) =>
      s.items.map((i) => String(i.name ?? i.id ?? '')),
    )
    const one = new Map<string, string>()
    const ours = new Set(own.items.map((i) => String(i.name ?? i.id ?? '')))
    for (const g of new Set(all).size > 800 ? [] : nameGroups(all, true)) {
      const first = g.find((n) => ours.has(n)) ?? g[0]
      for (const n of g) one.set(n, first)
    }
    // An item with the same id and another name has a new name. Each capability keeps its owner.
    const byId = new Map(own.items.filter((i) => i.id !== undefined).map((i) => [String(i.id), i]))
    const alias = new Map<string, string>()
    /** What the file says about a new name, such as its colour. */
    const news = new Map<string, Record<string, unknown>>()
    for (const it of theirs.items) {
      const name = String(it.name ?? it.id ?? '')
      const same = it.id === undefined ? undefined : byId.get(String(it.id))
      const was = same && String(same.name ?? same.id)
      const extra = Object.entries(it).filter(
        ([k, v]) => !['id', 'name', 'capabilities'].includes(k) && !empty(v),
      )
      const other = !!same && (one.get(was!) ?? was) !== (one.get(name) ?? name)
      const partner =
        other && !ours.has(name) && !theirs.items.some((o) => o.name === was)
          ? same
          : own.items.find((o) => String(o.name ?? o.id ?? '') === (one.get(name) ?? name))
      if (!partner) {
        if (extra.length) news.set(name, Object.fromEntries(extra))
        continue
      }
      const old = base?.items.find((o) => itemKey(o) === itemKey(partner))
      const values: Record<string, unknown> = {},
        before: Record<string, unknown> = {}
      if (partner === same && other) {
        alias.set(name, was!)
        values.name = name
        before.name = was
      }
      for (const [k, v] of extra)
        if (!sameValue(v, partner[k])) {
          values[k] = v
          before[k] = partner[k]
        }
      if (!Object.keys(values).length) continue
      this.push({
        key: key('item', id, itemKey(partner)),
        kind: 'item',
        id: itemKey(partner),
        name: String(partner.name ?? partner.id),
        path: [],
        column: id,
        label,
        from: before,
        to: values,
        says: said(before, values),
        edits: [{ do: 'item', set: id, item: itemKey(partner), values }],
        by: this.by(before, values, old && Object.fromEntries(Object.keys(values).map((f) => [f, old[f]]))),
      })
    }
    const word = (n: string) => alias.get(n) ?? one.get(n) ?? n
    const canon = (names: readonly string[] | undefined) => [...new Set((names ?? []).map(word))]
    const same = (a: readonly string[], b: readonly string[]) =>
      a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n')
    const now = namesOn(own),
      next = namesOn(theirs),
      last = base && namesOn(base)
    let written = 0
    let example = ''
    for (const [m, t] of this.to) {
      if (!t.parent || !m.parent) continue
      const a = canon(now.get(m.id)),
        b = canon(next.get(m.id))
      if (same(a, b)) {
        const x = now.get(m.id) ?? [],
          y = next.get(m.id) ?? []
        const other = y.find((n) => !x.includes(n) && !alias.has(n))
        if (other !== undefined) {
          written++
          example ||= other + ' for ' + (x.find((n) => word(n) === word(other)) ?? word(other))
        }
        continue
      }
      const c = last && canon(last.get(m.id))
      const by = !this.old || !c || same(a, c) ? 'file' : same(b, c) ? 'you' : 'both'
      this.push(
        {
          key: key('list', m.id, id),
          kind: 'list',
          id: m.id,
          name: m.name,
          path: pathOf(m),
          column: id,
          label,
          from: a,
          to: b,
          ...(c && !same(a, c) && { was: c }),
          edits: [
            { do: 'list', set: id, id: m.id, names: b },
            ...b.flatMap((n): Edit[] => {
              const values = news.get(n)
              return values ? [{ do: 'item', set: id, item: n, values }] : []
            }),
          ],
          by,
        },
        b.length ? undefined : 'empty',
      )
    }
    if (written)
      this.notes.push(
        label +
          ': on ' +
          capabilities(written) +
          ' the file writes a name in another way, such as ' +
          example +
          '. This is not a change',
      )
  }

  /** Things with data of their own, such as systems, projects and journeys. */
  private items(id: string, label: string, own: SetInput, theirs: SetInput, base?: SetInput) {
    const role = own.role ?? guessRole(id, own.label, setRoles)
    const fields = new Set(theirs.items.flatMap((i) => Object.keys(i).filter((k) => !empty(i[k]))))
    const left = new Set(own.items)
    const word = (i: ItemInput) => nameKey(String(i.name ?? i.id ?? ''))
    const byId = new Map(own.items.filter((i) => i.id !== undefined).map((i) => [String(i.id), i]))
    const byName = group(own.items, word)
    const pairs = new Map<ItemInput, ItemInput>()
    const join = (it: ItemInput, o: ItemInput | undefined) => {
      if (!o || !left.delete(o)) return false
      pairs.set(it, o)
      return true
    }
    for (const it of theirs.items) {
      const o = it.id === undefined ? undefined : byId.get(String(it.id))
      if (o && word(o) === word(it)) join(it, o)
    }
    for (const it of theirs.items)
      if (!pairs.has(it))
        join(
          it,
          byName.get(word(it))?.find((o) => left.has(o)),
        )
    for (const it of theirs.items)
      if (!pairs.has(it) && it.id !== undefined) join(it, byId.get(String(it.id)))
    const wasOf = (o: ItemInput) =>
      base?.items.find((b) => itemKey(b) === itemKey(o)) ?? base?.items.find((b) => word(b) === word(o))
    const nameOf = (c: string) => this.mine.byId.get(c)?.name ?? this.spotOf.get(c)?.name ?? c
    const ids = new Set(own.items.map(itemKey))
    for (const it of theirs.items) {
      const o = pairs.get(it)
      if (!o) {
        const last = base?.items.find((b) => word(b) === word(it))
        let name = itemKey(it)
        for (let i = 2; ids.has(name); i++) name = itemKey(it) + '-' + i
        ids.add(name)
        this.push({
          key: key('item', id, 'new', name),
          kind: 'item',
          id: name,
          name: String(it.name ?? it.id),
          path: [],
          column: id,
          label,
          to: it.capabilities?.length ?? 0,
          says: ['New, on ' + capabilities(it.capabilities?.length ?? 0)],
          edits: [{ do: 'define', set: id, values: { items: [...own.items, { ...it, id: name }] } }],
          by: last ? 'you' : 'file',
        })
        continue
      }
      const last = wasOf(o)
      const values: Record<string, unknown> = {},
        before: Record<string, unknown> = {},
        blank: Record<string, unknown> = {}
      for (const f of fields) {
        if (f === 'id' || f === 'capabilities' || sameValue(it[f], o[f])) continue
        if (empty(it[f])) blank[f] = null
        else {
          values[f] = it[f]
          before[f] = o[f]
        }
      }
      const merged = this.steps(o, it, last, role)
      const says = said(before, values)
      if (merged) {
        const a = new Set((o.capabilities ?? []).map(target)),
          b = new Set(merged.map(target))
        const more = [...b].filter((c) => !a.has(c)),
          less = [...a].filter((c) => !b.has(c))
        const some = (list: string[]) =>
          list.length > 3 ? capabilities(list.length) : listed(list.map(nameOf))
        if (more.length) says.push('Now also on ' + some(more))
        if (less.length) says.push('Not on ' + some(less) + ' any more')
        if (!more.length && !less.length) says.push('Other steps')
      }
      const k = key('item', id, itemKey(o))
      const about = { id: itemKey(o), name: String(o.name ?? o.id), path: [], column: id, label }
      if (merged || Object.keys(values).length) {
        const fieldsBy = Object.keys(values).length
          ? this.by(
              before,
              values,
              last && Object.fromEntries(Object.keys(values).map((f) => [f, last[f]])),
            )
          : 'file'
        // With the last file, the steps have the changes of both. So they are never a conflict.
        const stepsBy =
          !merged || !last || !sameSteps(it.capabilities, this.known(last.capabilities, it), role)
            ? 'file'
            : 'you'
        this.push({
          ...about,
          key: k,
          kind: 'item',
          from: { ...before, ...(merged && { capabilities: o.capabilities ?? [] }) },
          to: { ...values, ...(merged && { capabilities: merged }) },
          says,
          edits: [
            {
              do: 'item',
              set: id,
              item: itemKey(o),
              values: { ...values, ...(merged && { capabilities: merged }) },
            },
          ],
          by:
            fieldsBy === 'both'
              ? 'both'
              : !Object.keys(values).length
                ? stepsBy
                : !merged || stepsBy === fieldsBy
                  ? fieldsBy
                  : 'file',
        })
      }
      if (Object.keys(blank).length)
        this.push(
          {
            ...about,
            key: key(k, 'empty'),
            kind: 'item',
            from: Object.fromEntries(Object.keys(blank).map((f) => [f, o[f]])),
            says: Object.keys(blank).map((f) => labelOf(f) + ' is empty in the file'),
            edits: [{ do: 'item', set: id, item: itemKey(o), values: blank }],
            by: this.by(
              Object.fromEntries(Object.keys(blank).map((f) => [f, o[f]])),
              {},
              last && Object.fromEntries(Object.keys(blank).map((f) => [f, last[f]])),
            ),
          },
          'empty',
        )
    }
    for (const o of left) {
      const last = wasOf(o)
      this.push(
        {
          key: key('item', id, itemKey(o)),
          kind: 'item',
          id: itemKey(o),
          name: String(o.name ?? o.id),
          path: [],
          column: id,
          label,
          from: o.capabilities?.length ?? 0,
          says: ['Not in the file any more. It is on ' + capabilities(o.capabilities?.length ?? 0)],
          edits: [{ do: 'item', set: id, item: itemKey(o), values: null }],
          by: this.old && !last ? 'you' : 'file',
        },
        this.scope.kind === 'all' ? undefined : 'outside',
      )
    }
  }

  /** The steps of the last file that this file can also have. */
  private known(steps: ItemInput['capabilities'], it: ItemInput) {
    const now = new Set((it.capabilities ?? []).map(target))
    return (steps ?? []).filter((c) => now.has(target(c)) || this.spotOf.has(target(c)))
  }

  /**
   * The capabilities of one thing after the update, or nothing when they stay the same. What the file does not
   * talk about stays, and what the person added or removed also stays.
   */
  private steps(own: ItemInput, it: ItemInput, last: ItemInput | undefined, role: string | undefined) {
    const mine = own.capabilities ?? [],
      file = it.capabilities ?? []
    const now = new Map(mine.map((c) => [target(c), c]))
    const old = last && new Map((last.capabilities ?? []).map((c) => [target(c), c]))
    const next = new Set(file.map(target))
    const out = file.flatMap((c): (string | StepInput)[] => {
      const id = target(c)
      if (old?.has(id) && !now.has(id)) return []
      const m = now.get(id)
      return [m !== undefined && old && sameValue(old.get(id), c) ? m : c]
    })
    mine.forEach((c, i) => {
      const id = target(c)
      if (next.has(id)) return
      if (this.spoken(id) && !(old && !old.has(id))) return
      let at = -1
      for (let j = i - 1; j >= 0 && at < 0; j--) at = out.findIndex((x) => target(x) === target(mine[j]))
      out.splice(at + 1, 0, c)
    })
    return sameSteps(mine, out, role) ? undefined : out
  }

  // Links and the rest ------------------------------------------------------------------------------------

  private links(file: ModelInput) {
    const theirs = file.links ?? []
    if (!theirs.length && !this.options.whole) return
    const own = this.mine.model.links ?? []
    const at = (l: LinkInput) => key(l.from, l.to)
    const now = new Map(own.map((l) => [at(l), l])),
      next = new Map(theirs.map((l) => [at(l), l])),
      last = this.old && new Map((this.old.model.links ?? []).map((l) => [at(l), l]))
    const name = (id: string) => this.mine.byId.get(id)?.name ?? this.spotOf.get(id)?.name
    const about = (l: LinkInput) => ({ id: at(l), name: name(l.from) + ' to ' + name(l.to), path: [] })
    const facts = (l: LinkInput | undefined) =>
      l && Object.fromEntries(Object.entries(l).filter(([k, v]) => k !== 'from' && k !== 'to' && !empty(v)))
    const list = this.scope.kind === 'list'
    for (const [k, l] of next) {
      const o = now.get(k)
      if (l.from === l.to || !name(l.from) || !name(l.to)) continue
      if (!o) {
        if (list && (this.fresh.has(l.from) || this.fresh.has(l.to))) continue
        const ends = [l.from, l.to].filter((id) => !this.mine.byId.has(id))
        this.push({
          key: key('link', k),
          kind: 'link',
          ...about(l),
          to: facts(l),
          edits: [{ do: 'link', from: l.from, to: l.to, values: facts(l) }],
          needs: ends.map((id) => key('added', id)),
          by: last?.has(k) ? 'you' : 'file',
          ...this.askOf(l.from, l.to),
        })
        continue
      }
      const a = facts(o)!,
        b = facts(l)!
      const other = Object.keys(b).filter((f) => !sameValue(a[f], b[f]))
      if (!other.length) continue
      const c = facts(last?.get(k))
      const part = (x: Record<string, unknown> | undefined) =>
        x && Object.fromEntries(other.flatMap((f) => (empty(x[f]) ? [] : [[f, x[f]]])))
      this.push({
        key: key('link', k),
        kind: 'link',
        ...about(l),
        from: part(a),
        to: part(b),
        edits: [{ do: 'link', from: l.from, to: l.to, values: part(b) }],
        by: this.by(part(a), part(b), part(c)),
        ...this.askOf(l.from, l.to),
      })
    }
    if (list) return
    for (const [k, l] of now)
      if (!next.has(k) && this.spoken(l.from) && this.spoken(l.to))
        this.push({
          key: key('link', k),
          kind: 'link',
          ...about(l),
          from: facts(l),
          edits: [{ do: 'unlink', from: l.from, to: l.to }],
          by: last && !last.has(k) ? 'you' : 'file',
          ...this.askOf(l.from, l.to),
        })
  }

  private askOf(...ids: string[]) {
    const ask = ids.map((id) => this.asks.get(id)).find(Boolean)
    return ask ? { ask } : {}
  }

  private about() {
    if (this.scope.kind === 'list') return
    const model = this.options.whole
      ? { ...Object.fromEntries(Object.keys(this.mine.model).map((k) => [k, null])), ...this.theirs.model }
      : this.theirs.model
    for (const [k, v] of Object.entries(model)) {
      if (apart.has(k) || (empty(v) && !this.options.whole)) continue
      const now = this.mine.model[k]
      if (sameValue(now, v)) continue
      this.push(
        {
          key: key('about', k),
          kind: 'about',
          id: k,
          name: k === 'asOf' ? 'Date' : labelOf(k),
          path: [],
          from: now,
          to: v,
          edits: [{ do: 'about', values: { [k]: v } }],
          by: this.by(now, v, this.old?.model[k]),
        },
        this.options.whole
          ? undefined
          : !this.old && !empty(now)
            ? 'unknown'
            : this.scope.kind === 'part'
              ? 'outside'
              : undefined,
      )
    }
  }

  // What needs a decision ---------------------------------------------------------------------------------

  /** A move of the file and a move of the person can put two groups inside each other. That is a conflict. */
  private tangles() {
    if (!this.old) return
    const moves = new Map(this.changes.filter((c) => c.kind === 'moved').map((c) => [c.id, c] as const))
    const homes = new Map<string, string>()
    for (const [id, c] of moves) homes.set(id, (c.edits[0] as { parent: string | null }).parent ?? '')
    for (;;) {
      let found: PlannedChange | undefined
      for (const [id, c] of moves) {
        if (!c.take) continue
        const seen = new Set([id])
        for (let p = homes.get(id); p; ) {
          if (seen.has(p)) {
            found = c
            break
          }
          seen.add(p)
          const m = moves.get(p)
          p = m?.take ? homes.get(p) : (this.mine.byId.get(p)?.parent?.id ?? '')
        }
        if (found) break
      }
      if (!found) return
      Object.assign(found, { by: 'both', take: false, hold: 'conflict' })
    }
  }

  private doubts() {
    const byKey = new Map(this.changes.map((c) => [c.key, c]))
    // A large part of the model that is not in the file is probably not gone.
    const total = this.mine.all.length
    const go = new Map<string, PlannedChange>()
    for (const c of this.changes) if (c.kind === 'removed' && c.take) go.set(c.id, c)
    for (const m of this.mine.all) {
      if (!go.has(m.id) || (m.parent && go.has(m.parent.id))) continue
      const inside: string[] = []
      const visit = (s: Spot) => {
        if (go.has(s.id)) inside.push(go.get(s.id)!.key)
        s.children.forEach(visit)
      }
      visit(m)
      if (this.options.whole) break
      const large = m.parent === this.match.all.top.mine ? 10 : Math.max(10, total * 0.05)
      if (inside.length < large || inside.length < m.inside * 0.7) continue
      const ask = key('gone', m.id)
      for (const k of inside) Object.assign(byKey.get(k)!, { take: false, hold: 'question', ask })
      this.questions.push({
        key: ask,
        kind: 'gone',
        mine: this.where(m),
        count: inside.length,
        changes: inside,
      })
    }
    // What needs a change that waits also waits.
    for (let again = true; again; ) {
      again = false
      for (const c of this.changes) {
        if (!c.take) continue
        const wait = c.needs.map((k) => byKey.get(k)).find((n) => n && !n.take)
        if (!wait) continue
        Object.assign(c, { take: false, hold: wait.hold, ...(wait.ask && { ask: wait.ask }) })
        again = true
      }
    }
  }
}

const group = <T>(list: readonly T[], of: (x: T) => string) => {
  const out = new Map<string, T[]>()
  for (const x of list) out.set(of(x), [...(out.get(of(x)) ?? []), x])
  return out
}

const short = (v: unknown) => (empty(v) ? 'empty' : typeof v === 'object' ? 'other values' : String(v))
/** Short sentences about new values of a thing. */
const said = (before: Record<string, unknown>, values: Record<string, unknown>) =>
  Object.keys(values).map((f) =>
    typeof values[f] === 'object'
      ? labelOf(f) + ' has other values'
      : labelOf(f) + ': ' + short(before[f]) + ' to ' + short(values[f]),
  )
const blank = (o: object) => Object.fromEntries(Object.keys(o).map((k) => [k, undefined]))

/** The order of the steps counts only when they have an order. */
function sameSteps(a: ItemInput['capabilities'], b: ItemInput['capabilities'], role: string | undefined) {
  const x = a ?? [],
    y = b ?? []
  if (x.length !== y.length) return false
  if (role === 'journeys' || [...x, ...y].some((c) => typeof c !== 'string'))
    return x.every((c, i) => sameValue(c, y[i]))
  const own = new Set(x.map(target))
  return y.every((c) => own.has(target(c)))
}

/** The moves that put the children of a parent in the order of the file. The others keep their neighbours. */
function sorted(parent: string, list: readonly string[], order: readonly string[]): Edit[] {
  const rank = new Map(order.map((id, i) => [id, i]))
  const known = list.filter((id) => rank.has(id)).sort((a, b) => rank.get(a)! - rank.get(b)!)
  // One that the file does not have stays behind the one that it follows now.
  const after = new Map<string, string[]>()
  let last = ''
  for (const id of list)
    if (rank.has(id)) last = id
    else after.set(last, [...(after.get(last) ?? []), id])
  const wanted = [...(after.get('') ?? []), ...known.flatMap((id) => [id, ...(after.get(id) ?? [])])]
  const now = [...list]
  const edits: Edit[] = []
  wanted.forEach((id, i) => {
    if (now[i] === id) return
    now.splice(now.indexOf(id), 1)
    now.splice(i, 0, id)
    edits.push({ do: 'move', id, parent: parent || null, at: i })
  })
  return edits
}

/**
 * The changes that bring a file into a model, as plain data. With `base`, the file as it was at the last import,
 * the changes of the person stay, and what both changed is a conflict. What the file does not talk about stays
 * too: other parts of the model, columns that are not in the file, and empty cells.
 */
export function planUpdate(mine: ModelInput, theirs: ModelInput, options: UpdateOptions = {}): UpdatePlan {
  return new Planner(mine, theirs, options).plan
}

const chosen = (plan: UpdatePlan, choice: UpdateChoice) =>
  choice === 'all'
    ? plan.changes.map((c) => c.key)
    : choice === 'proposed'
      ? plan.changes.filter((c) => c.take).map((c) => c.key)
      : choice

/** The keys of a choice, and of all changes that must come with them. */
export function withNeeds(mine: ModelInput, plan: UpdatePlan, choice: UpdateChoice): Set<string> {
  const byKey = new Map(plan.changes.map((c) => [c.key, c]))
  const out = new Set<string>()
  const add = (k: string) => {
    const c = byKey.get(k)
    if (!c || out.has(k)) return
    out.add(k)
    c.needs.forEach(add)
  }
  for (const k of chosen(plan, choice)) add(k)
  // Two moves can each be possible alone, and put two groups inside each other together. A third one solves it.
  const parents = new Map<string, string>()
  const note = (n: CapabilityInput, parent: string, path: string) => {
    const id = n.id !== undefined && String(n.id).trim() ? String(n.id) : path
    parents.set(id, parent)
    n.children?.forEach((c, i) => note(c, id, path + '.' + (i + 1)))
  }
  const moves = plan.changes.filter((c) => c.kind === 'moved')
  if (![...out].some((k) => byKey.get(k)!.kind === 'moved')) return out
  const roots = mine.roots ?? mine.capabilities ?? (mine.tree ? [mine.tree] : [])
  roots.forEach((r, i) => note(r, '', String(i + 1)))
  const home = (c: PlannedChange) => (c.edits[0] as { parent?: string | null }).parent ?? ''
  const homeOf = new Map(moves.map((c) => [c.id, c]))
  for (let again = true; again; ) {
    again = false
    const up = (id: string) => {
      const c = homeOf.get(id)
      return c && out.has(c.key) ? home(c) : (parents.get(id) ?? '')
    }
    for (const c of moves) {
      if (!out.has(c.key)) continue
      const seen = new Set<string>()
      for (let p = c.id; p; p = up(p)) {
        if (!seen.has(p)) {
          seen.add(p)
          continue
        }
        const more = [...seen].map((id) => homeOf.get(id)).find((m) => m && !out.has(m.key))
        if (more) add(more.key)
        else out.delete(c.key)
        again = true
        break
      }
      if (again) break
    }
  }
  return out
}

/** The edits of a choice, in an order that works. Use it with `applyEdits`, or with an undo of your own. */
export function planEdits(mine: ModelInput, plan: UpdatePlan, choice: UpdateChoice = 'proposed'): Edit[] {
  const take = withNeeds(mine, plan, choice)
  const list = plan.changes.filter((c) => take.has(c.key))
  if (!list.length) return []
  const edits: Edit[] = []
  const of = (kind: ChangeKind) => list.filter((c) => c.kind === kind)
  // Attributes first, so that a new value has its attribute.
  for (const c of of('attribute')) edits.push(...c.edits)

  // The tree, from the top down. Each parent is at its new place before something goes into it.
  const f = flat(mine)
  const kids = new Map<string, string[]>([f.top, ...f.all].map((s) => [s.id, s.children.map((c) => c.id)]))
  const parent = new Map(f.all.map((s) => [s.id, s.parent!.id]))
  const coming = new Map<string, PlannedChange[]>()
  const homes = new Map<string, string>()
  for (const c of [...of('added'), ...of('moved')]) {
    const to = (c.edits[0] as { parent?: string | null }).parent ?? ''
    homes.set(c.id, to)
    coming.set(to, [...(coming.get(to) ?? []), c])
  }
  const down = (id: string) => {
    const here = kids.get(id) ?? []
    kids.set(id, here)
    const order = plan.order[id] ?? []
    const rank = new Map(order.map((x, i) => [x, i]))
    const mineNow = coming.get(id) ?? []
    mineNow.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
    for (const c of mineNow) {
      const at = placeIn(here, order, c.id)
      if (c.kind === 'added') {
        const [first, ...rest] = c.edits
        edits.push({ ...(first as Edit & { do: 'add' }), at }, ...rest)
        kids.set(c.id, [])
      } else {
        const from = kids.get(parent.get(c.id)!)!
        from.splice(from.indexOf(c.id), 1)
        edits.push({ do: 'move', id: c.id, parent: id || null, at })
      }
      here.splice(at, 0, c.id)
      parent.set(c.id, id)
    }
    for (const c of [...here]) if ((homes.get(c) ?? id) === id) down(c)
  }
  if (homes.size) down('')

  for (const kind of ['renamed', 'value', 'list'] as const) for (const c of of(kind)) edits.push(...c.edits)

  // A thing can be on a capability that is new in the file and that the person did not take.
  const missing = new Set(
    plan.changes.filter((c) => c.kind === 'added' && !take.has(c.key)).map((c) => c.id),
  )
  const clean = <T extends { capabilities?: ItemInput['capabilities'] }>(x: T): T =>
    x.capabilities?.some((c) => missing.has(target(c)))
      ? { ...x, capabilities: x.capabilities.filter((c) => !missing.has(target(c))) }
      : x
  const sets = new Map<string, ItemInput[]>()
  for (const c of [...of('set'), ...of('item')])
    for (const e of c.edits) {
      if (e.do === 'item') edits.push(e.values ? { ...e, values: clean(e.values) } : e)
      else if (e.do !== 'define' || !e.values?.items) edits.push(e)
      else if (c.kind === 'set')
        edits.push({ ...e, values: { ...e.values, items: e.values.items.map(clean) } })
      else {
        // Some new things for one set come together, because each edit gives the full list.
        const more = sets.get(e.set) ?? []
        sets.set(e.set, [...more, clean(e.values.items.at(-1)!)])
      }
    }
  for (const c of of('link')) edits.push(...c.edits)
  for (const c of of('removed')) edits.push(...c.edits)
  if (sets.size) {
    // The other items must be as they are after all edits until now.
    const now = applyEdits(mine, edits)
    for (const [set, more] of sets) {
      const had = now.sets?.[set]?.items ?? []
      edits.push({ do: 'define', set, values: { items: [...had, ...more] } })
    }
  }
  for (const c of of('about')) edits.push(...c.edits)

  const gone = new Set(of('removed').map((c) => c.id))
  for (const c of of('order')) {
    const now = (kids.get(c.id) ?? []).filter((id) => !gone.has(id))
    edits.push(...sorted(c.id, now, plan.order[c.id] ?? []))
  }
  return edits
}

/** The model after an update. `mine` does not change. Without a choice, it takes what CapViz proposes. */
export function applyPlan(
  mine: ModelInput,
  plan: UpdatePlan,
  choice: UpdateChoice = 'proposed',
): ModelInput {
  return applyEdits(mine, planEdits(mine, plan, choice))
}

/** Two states of one model that became one. */
export interface Merged {
  /** All changes of both sides. Where both changed the same thing, it has the state of `mine`. */
  model: ModelInput
  /** What both sides changed in a different way. An empty list means that nobody must decide. */
  conflicts: PlannedChange[]
  /** The full plan, for a review of the conflicts. */
  plan: UpdatePlan
}

/**
 * Merge two states of one model that both come from `base`, for example those of two people. All three have the
 * same ids, and each one is the full model. So what a side does not have any more is gone.
 */
export function mergeModels(base: ModelInput, mine: ModelInput, theirs: ModelInput): Merged {
  const plan = planUpdate(mine, theirs, { base, exact: true, whole: true })
  return { model: applyPlan(mine, plan), conflicts: plan.changes.filter((c) => c.by === 'both'), plan }
}

/**
 * The base for the next update: what the files say until now, with the ids of the model. `choices` is what the
 * person decided: the key of a change, and true to take it. A conflict or a question without a decision changes
 * nothing, so the next plan asks it again. A part of the model that this file does not talk about stays as it was
 * in the last one, and so does a value with an empty cell in the file.
 */
export function nextBase(
  base: ModelInput,
  plan: UpdatePlan,
  choices: ReadonlyMap<string, boolean> = new Map(),
): ModelInput {
  if (plan.scope.kind === 'list') return base
  const open = new Set<string>()
  for (const q of plan.questions) if (q.kind === 'pair') open.add(q.mine.id)
  for (const c of plan.changes)
    if ((c.hold === 'conflict' || c.hold === 'question') && !choices.has(c.key))
      open.add(c.kind === 'added' || c.kind === 'removed' ? c.id : c.key)
  const next = planUpdate(base, plan.file, { exact: true })
  const said = next.changes.filter(
    (c) =>
      c.hold !== 'outside' &&
      !open.has(c.id) &&
      !open.has(c.key) &&
      (c.hold !== 'empty' || choices.get(c.key)),
  )
  return applyPlan(
    base,
    next,
    said.map((c) => c.key),
  )
}
