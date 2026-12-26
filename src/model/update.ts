import { alike, nameGroups, nameKey } from './alike.js'
import { createAtlas } from './atlas.js'
import type { Atlas } from './atlas.js'
import { applyEdits, withIds } from './edit.js'
import type { Edit } from './edit.js'
import { empty, flat, get, group, matcher, pathOf, sameValue } from './match.js'
import type { Flat, MatchReason, Matches, PairAnswer, Spot } from './match.js'
import { guessRole, setRoles } from './roles.js'
import {
  back,
  bandsIn,
  between,
  convert,
  decimalsOf,
  near,
  unitFrom,
  waysBetween,
  bareHeading,
} from './scale.js'
import type { Unit, UnitAnswer, UnitWay } from './scale.js'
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
  /** The reader left out some rows of the file, so what is gone can be in one of them. */
  | 'unread'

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
  | ScaleQuestion

/**
 * A column has another unit or another scale than in the model, or its numbers tell that it has one. The answer goes
 * to `units`. Another way is to take `changes`: then the full column of the model gets the unit of the file.
 */
export interface ScaleQuestion {
  key: string
  kind: 'scale'
  /** The attribute of the model. */
  column: string
  label: string
  /** How many times larger the numbers are in the file: the one in the middle. */
  factor: number
  /** The unit or the scale in the model and in the file, such as `EUR m`, `1 to 5` or `%`. */
  mine?: string
  theirs?: string
  /** Nothing in the file says that it is another one. Only the numbers tell it. */
  quiet?: boolean
  /** How a value of the file gets the unit of the model. Without it, only a person knows that. */
  way?: UnitWay
  /**
   * What a person must say when there is no `way`: how much `theirs` is one `mine`, such as 7.46 DKK for one EUR.
   * That times `size` is `by` in the answer. `guess` is what the numbers tell, when almost all of them agree.
   */
  rate?: { mine?: string; theirs?: string; size: number; guess?: number }
  /** Most numbers are the same in both, so perhaps only the heading is another one. */
  same?: boolean
  /** One capability with its value in the model and in the file. */
  example?: { name: string; mine?: number; theirs: number }
  /** The number of values in the model that the file does not give. They change too when the unit of the model does. */
  left: number
  changes: string[]
}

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

/** A column of the file, and where it goes. */
export interface PlanColumn {
  kind: 'attribute' | 'set'
  /** The attribute or the set of the file. */
  file: string
  /** The attribute or the set of the model. */
  mine: string
  label: string
  /** For a set, its label in the file. */
  heading?: string
  new: boolean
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
  columns: PlanColumn[]
  ids: Matches['ids']
  /** The file with the ids of the model. After the update, `nextBase` makes the base for the next one from it. */
  file: ModelInput
  /** The ids that the file has for capabilities that have another id in the model. Give them to the next plan. */
  codes: Record<string, string>
  /** The answers about units and scales that count for this file. Give them to the next plan, and it does not ask. */
  units: Record<string, number | UnitAnswer>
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
  /** The same for the sets of the file, such as the owners. */
  sets?: Readonly<Record<string, string | null>>
  /**
   * For a column of the file in another unit or on another scale, the answer to the question about it. A number divides
   * the values of the file, and then they have the unit of the model.
   */
  units?: Readonly<Record<string, number | UnitAnswer>>
  /** The number of rows that the reader left out, for example those without a name. Then nothing goes by itself. */
  unread?: number
  /**
   * The file is a table. A group then stands where its first row stands, so a row that moved into a group does not
   * tell that the group has a new place too. And a row that has only an ID does not take the name away.
   */
  rows?: boolean
}

/** `all`, the changes that CapViz proposes, or the keys of some changes. */
export type UpdateChoice = 'all' | 'proposed' | Iterable<string>

const tree = new Set(['id', 'name', 'children', 'collapsed'])
/** Parts of a model that an update does not compare. */
const apart = new Set([
  'id',
  // It belongs to the date, and goes with it.
  'asOfKind',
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
const target = (c: string | StepInput) => (typeof c === 'string' ? c : c?.capability)
const count = (n: number, one: string, many = one + 's') =>
  n.toLocaleString('en-GB') + ' ' + (n === 1 ? one : many)
const capabilities = (n: number) => count(n, 'capability', 'capabilities')
const listed = (names: readonly string[]) =>
  names.length < 2 ? (names[0] ?? '') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1)
const key = (...parts: string[]) => parts.join('\n')
const itemKey = (it: ItemInput) => String(it.id ?? it.name)
const itemName = (it: ItemInput) => String(it.name ?? it.id ?? '')
/** The label that an atlas gives to an attribute without one. */
const labelOf = (id: string, m?: MeasureInput) =>
  m?.label ??
  (id === 'short'
    ? 'Short name'
    : id
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .replace(/^./, (c) => c.toUpperCase()))
/** The same heading, also without the part in brackets at its end: `Maturity (to-be)`. */
const sameHeading = (file: string, own: string) =>
  [own, own.replace(/\s*\([^()]*\)$/, '')].some((x) => plain(x) === plain(file))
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

/** True when a model says something about an attribute. */
const uses = (f: Flat, k: string) =>
  !!get(f.model.measures, k) || f.all.some((s) => !empty(get(s.input, k)))

/** For each set, the names on each capability in the order of the set. */
function namesOn(set: SetInput | undefined) {
  const out = new Map<string, string[]>()
  for (const it of set?.items ?? [])
    for (const c of it.capabilities ?? []) {
      const id = target(c)
      const had = out.get(id)
      const name = itemName(it)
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
/** The same places, for all things of `order` at once. In a flat list, each one would need a look at all others. */
function placesIn(list: readonly string[], order: readonly string[]) {
  const at = new Map(list.map((id, i) => [id, i]))
  const out = new Map<string, number>()
  let last: number | undefined
  let open: string[] = []
  for (const id of order) {
    if (last === undefined) open.push(id)
    else out.set(id, last)
    const here = at.get(id)
    if (here === undefined) continue
    for (const o of open) if (o !== id) out.set(o, here)
    open = open.filter((o) => o === id)
    last = here + 1
  }
  for (const o of open) out.set(o, list.length)
  return out
}

/** On these, a number has its meaning only together with its scale. */
const marks = ['maturity', 'target', 'importance', 'partner']
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const has = (f: Flat, k: string) => f.all.some((s) => isNumber(get(s.input, k)))

/** A column with another unit or another scale than in the model. */
interface Other {
  ask: Omit<ScaleQuestion, 'changes'>
  answer?: UnitAnswer
  /** From the file to the model, when the model takes the unit of the file. */
  way?: UnitWay
  /** What the model says about the column then. */
  to: Record<string, unknown>
  /** The number of decimals in the file. */
  common: number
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
  /** Columns of the last file that the person removed from the model. */
  private readonly without = new Set<string>()
  /** The open questions about a unit, and the columns where the model takes the unit of the file. */
  private readonly others = new Map<string, Other>()
  private readonly units: UpdatePlan['units'] = {}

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
    // A row of a table with an ID and no name has the ID as its name. That is an empty cell, and not a new name.
    if (options.rows && this.match.all.ids !== 'name')
      for (const [m, t] of this.to)
        if (t.parent && t.name === t.id) t.name = this.old?.byId.get(m.id)?.name ?? m.name
    this.name()
    this.ask()
    this.scoped()
    if (this.scope.kind === 'list') this.old = undefined
    this.columned()
    this.settle()
    const { file, order } = this.translate()
    this.structure(order)
    this.values()
    this.sets(file)
    this.links(file)
    this.about()
    this.tangles()
    this.doubts()
    const codes = [...this.idOf].flatMap(([t, id]) => (t.parent && id && t.id !== id ? [[id, t.id]] : []))
    this.plan = {
      based: !!this.old,
      scope: this.scope,
      changes: this.changes,
      // A question about a full column comes before one about a capability.
      questions: this.questions.sort((a, b) => Number(b.kind === 'scale') - Number(a.kind === 'scale')),
      notes: this.notes,
      columns: this.columns,
      ids: this.match.all.ids,
      file,
      codes: this.match.all.ids === 'none' ? {} : Object.fromEntries(codes),
      units: this.units,
      order: Object.fromEntries(order),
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
      const above = note.within && this.mine.byId.get(note.within)
      const group = above && this.to.get(above)
      if (group) {
        this.asks.set(m.id, key('pair', above.id, group.id))
        continue
      }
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
          (!names.length
            ? 'This file has none of the top capabilities of the model'
            : names.length > 4
              ? 'This file has ' + names.length + ' of the ' + domains.length + ' top capabilities'
              : 'This file has only ' + listed(names)) +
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
      if (!m || m.parent === top.mine || this.options.whole) return id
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
        label: labelOf(m, get(measures, m) ?? get(given, k)),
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
    const words = (k: string, m?: MeasureInput) =>
      new Set([k, labelOf(k, m), bareHeading(m?.label ?? k)].map(plain))
    const steps: ((k: string) => string | undefined)[] = [
      (k) => (own.has(k) ? k : undefined),
      (k) => {
        const w = words(k, get(given, k))
        return [...own.keys()].find(
          (m) => !used.has(m) && [...words(m, get(measures, m))].some((x) => w.has(x)),
        )
      },
      (k) => {
        const r = role(k, get(given, k))
        if (!r) return undefined
        const same = [...own.keys()].filter((m) => role(m, get(measures, m)) === r)
        if (!same.length || used.has(same[0])) return undefined
        if ([...other.keys()].filter((o) => role(o, get(given, o)) === r).length > 1) return undefined
        // A list of a workshop has its own words. In a full file, the values must also be the same.
        if (this.scope.kind === 'list') return same[0]
        let hit = 0,
          all = 0
        const times: number[] = []
        for (const [m, t] of this.to) {
          const x = get(m.input, same[0]),
            y = get(t.input, k)
          if (empty(x) || empty(y)) continue
          all++
          if (sameValue(x, y)) hit++
          else if (isNumber(x) && isNumber(y) && x && y) times.push(y / x)
        }
        // Or all of them are the same number of times larger, in another unit.
        const middle = times.sort((x, y) => x - y)[times.length >> 1]
        const close = times.filter((x) => Math.abs(x / middle - 1) < 0.03).length
        return same.length === 1 && all > 2 && Math.max(hit, close) > all / 2 ? same[0] : undefined
      },
    ]
    let left = open
    // Two states of one model have the same names for the same things. Equal words are then another attribute.
    for (const find of options.exact ? steps.slice(0, 1) : steps)
      left = left.filter((k) => {
        const m = find(k)
        if (m === undefined || used.has(m)) return true
        add(k, m)
        return false
      })
    for (const k of left) add(k, k, true)

    const ours = mine.model.sets ?? {},
      sets = theirs.model.sets ?? {}
    const lists = Object.entries(sets).filter(([, s]) => Array.isArray(s?.items))
    const taken = new Set<string>()
    const pair = (id: string, to: string, isNew = false) => {
      taken.add(to)
      this.setKeys.set(id, to)
      const s = sets[id]
      const heading = setLabel(id, s)
      const label = setLabel(to, get(ours, to) ?? s)
      this.columns.push({ kind: 'set', file: id, mine: to, label, heading, new: isNew })
    }
    const without = new Set<string>()
    for (const [id] of lists) {
      const to = get(options.sets, id)
      if (to === null) without.add(id)
      else if (to !== undefined && !taken.has(to)) pair(id, to, !Object.hasOwn(ours, to))
    }
    const free = () => Object.entries(ours).filter(([o, q]) => !taken.has(o) && Array.isArray(q?.items))
    const ways: ((id: string, s: SetInput) => string | undefined)[] = [
      (id) => free().find(([o]) => o === id)?.[0],
      (id, s) => free().find(([o, q]) => plain(setLabel(o, q)) === plain(setLabel(id, s)))?.[0],
      (id, s) => this.sameList(id, s, free()),
    ]
    for (const find of options.exact ? ways.slice(0, 1) : ways)
      for (const [id, s] of lists) {
        const to = this.setKeys.has(id) || without.has(id) ? undefined : find(id, s)
        if (to !== undefined) pair(id, to)
      }
    for (const [id] of lists) {
      if (this.setKeys.has(id) || without.has(id)) continue
      let to = id
      for (let i = 2; Object.hasOwn(ours, to); i++) to = id + '-' + i
      pair(id, to, true)
    }

    if (options.whole) for (const k of own.keys()) if (!used.has(k)) this.keys.set(k, k)
    if (this.old && !options.whole)
      for (const k of used) if (!own.has(k) && uses(this.old, k)) this.without.add(k)
    // What the file does not have stays.
    if (this.scope.kind === 'list' || options.whole) return
    const lost = [...own].filter(([k, n]) => n > 0 && !used.has(k))
    if (lost.length)
      this.notes.push(
        'The file has no column for ' +
          listed(lost.map(([k]) => labelOf(k, get(measures, k)))) +
          '. ' +
          (lost.reduce((a, [, n]) => a + n, 0) === 1 ? 'This value stays' : 'These values stay'),
      )
    const others = Object.entries(ours).filter(([k, s]) => !taken.has(k) && s?.items?.length)
    if (others.length)
      this.notes.push(
        (without.size ? 'Nothing from the file goes to ' : 'The file says nothing about ') +
          listed(others.map(([k, s]) => setLabel(k, s))) +
          '. ' +
          (others.length === 1 ? 'This list stays as it is' : 'These lists stay as they are'),
      )
    if (mine.model.links?.length && !theirs.model.links?.length)
      this.notes.push(
        'The file has no links between capabilities. The ' +
          count(mine.model.links.length, 'link') +
          ' of the model ' +
          (mine.model.links.length === 1 ? 'stays' : 'stay'),
      )
  }

  // Units and scales ----------------------------------------------------------------------------------

  /**
   * A number says nothing without its unit. So a column in another one comes in after an answer, and before it no
   * value of it does. The answer of the last file counts for the same two units.
   */
  private settle() {
    const { exact, whole } = this.options
    for (const [k, col] of [...this.keys]) {
      const given = get(this.options.units, k)
      if (typeof given === 'number') {
        if (!(given > 0) || !Number.isFinite(given)) continue
        this.units[k] = given
        this.converted(k, col, { by: given })
      }
      if (typeof given === 'number' || ((exact || whole) && !given)) continue
      const other = this.other(k, col, given)
      if (!other) continue
      const { ask, answer, to } = other
      const { mine, theirs, quiet } = ask
      const way = answer?.do === 'take' ? other.way : (wayOf(answer) ?? ask.way)
      if (answer)
        this.units[k] = {
          do: answer.do,
          ...way,
          ...(mine && { mine }),
          ...(theirs && { theirs }),
          ...(quiet && { quiet }),
        }
      const last = get(this.old?.model.measures, col)
      // The person changed the unit of the model since the last file, and the file still has the old one.
      if (way && theirs && unitFrom(last, last?.label ?? col).text === theirs)
        for (const s of this.old!.all) {
          const v = get(s.input, col)
          if (!isNumber(v)) continue
          const m = this.mine.byId.get(s.id)
          const now = m && get(m.input, col)
          const same = isNumber(now) && near(back(now, way), v, other.common)
          s.input = { ...s.input, [col]: same ? now : convert(v, way) }
        }
      if (answer?.do === 'leave') this.keys.delete(k)
      else if (answer?.do === 'convert') this.converted(k, col, way!, ask)
      // Without a unit, a value that comes in as it is, is a value like all others.
      else if (!answer || way || Object.keys(to).length) this.others.set(col, other)
    }
  }

  /** The column of the file, with its values in the unit of the model. What the model has is not changed by rounding. */
  private converted(k: string, col: string, way: UnitWay, ask?: Other['ask']) {
    const { theirs, old } = this
    const own = get(this.mine.model.measures, col)
    const low = unitFrom(undefined, ask?.mine).scale?.[0]
    const common = decimalsOf(theirs.all.flatMap((t) => get(t.input, k)).filter(isNumber))
    for (const t of theirs.all) {
      const v = get(t.input, k)
      if (!isNumber(v)) continue
      const m = this.from.get(t)
      const known = [m, m && old?.byId.get(m.id)].map((s) => s && get(s.input, col))
      const same = known.find((x) => isNumber(x) && near(back(x, way), v, common))
      t.input = { ...t.input, [k]: same ?? convert(v, way, low) }
    }
    const declared = get(theirs.model.measures, k)
    if (!declared) return
    const { unit: _, domain: __, limit: ___, bands: ____, ...rest } = declared
    const now = {
      ...rest,
      ...(own?.unit && { unit: own.unit }),
      ...(own?.domain && { domain: own.domain }),
    }
    theirs.model = { ...theirs.model, measures: { ...theirs.model.measures, [k]: now } }
  }

  /** What is different between the numbers of a column in the model and in the file, when they have not one unit. */
  private other(k: string, col: string, given: UnitAnswer | undefined): Other | undefined {
    const { mine, theirs, columns, options } = this
    const values = theirs.all.map((t) => get(t.input, k)).filter(isNumber)
    if (columns.some((c) => c.file === k && c.kind === 'attribute' && c.new)) return undefined
    if (!values.length || !has(mine, col)) return undefined
    const own = get(mine.model.measures, col),
      declared = get(theirs.model.measures, k)
    const common = decimalsOf(values)
    // The domain of an amount is only the length of an axis.
    const axis = !!(own?.domain || declared?.domain) && this.guess(col)?.aggregate === 'sum'
    const unit = (m: MeasureInput | undefined, id: string) =>
      unitFrom(axis ? { ...m, domain: undefined } : m, m?.label ?? id)
    let a = unit(own, col),
      b = unit(declared, k)
    if (options.exact) {
      if (!b.text && given?.theirs) b = unitFrom({ unit: given.theirs }, given.theirs)
      return this.made(k, col, a, b, common, { way: wayOf(given), answer: given })
    }
    const guess = a.text ? undefined : this.guess(col)
    const guessed = !!guess && marks.includes(guess.role ?? '')
    if (guessed) a = unitFrom({ domain: guess.domain })

    // What the pairs tell.
    const pairs: { m: Spot; now: number; next: number }[] = []
    let equal = 0
    for (const [m, t] of this.to) {
      const now = get(m.input, col),
        next = get(t.input, k)
      if (!m.parent || !t.parent || !isNumber(now) || !isNumber(next) || (!now && !next)) continue
      pairs.push({ m, now, next })
      if (sameValue(now, next)) equal++
    }
    const hits = ({ by, plus = 0 }: UnitWay) =>
      pairs.filter((p) => near((p.now - plus) * by, p.next, common)).length
    const best = (ways: UnitWay[]) => ways.reduce((x, y) => (hits(y) > hits(x) ? y : x))
    const both = pairs.filter((p) => p.now > 0 && p.next > 0)
    const middle = both.map((p) => p.next / p.now).sort((x, y) => x - y)[both.length >> 1] as
      | number
      | undefined
    const close = both.filter(
      (p) => near(p.now * middle!, p.next, common) || Math.abs(p.next / p.now / middle! - 1) < 0.03,
    )
    const steady = close.length >= both.length * 0.8 && new Set(close.map((p) => p.now)).size > 1
    const sum = (f: (p: (typeof pairs)[number]) => number) => close.reduce((x, p) => x + f(p), 0)
    // The shortest number that gives all of them: 7.46, and not 7.4593.
    const rate = () => {
      const full = sum((p) => p.next) / sum((p) => p.now)
      const all = Math.max(1, hits({ by: full }))
      return [2, 3, 4, 5].map((n) => Number(full.toPrecision(n))).find((by) => hits({ by }) >= all) ?? full
    }

    let kind = between(a, b)
    let way: UnitWay | undefined
    let quiet = false
    const same = pairs.length > 2 && equal * 2 >= pairs.length
    if (kind === 'words') kind = pairs.length && equal * 2 >= pairs.length ? 'same' : 'rate'
    if (a.scale && b.scale) {
      const ways = waysBetween(b.scale, a.scale)
      way = same ? ways[0] : best(ways)
      // 0 to 5 and 1 to 5 are the same for all values that both can have.
      const low = a.scale[0]
      if (kind === 'same' && (hits(way) > equal || (!guessed && values.some((v) => v < low))))
        kind = 'scale'
      if (kind === 'scale' && guessed && equal > hits(way)) kind = 'same'
    }
    if (kind === 'size') way = { by: a.size! / b.size! }
    if (kind === 'same' || kind === 'unknown') {
      const before = given?.quiet && given.do !== 'take' ? wayOf(given) : undefined
      const many = both.length - equal > both.length * 0.8 && both.length - equal > 4
      const far = many && (middle! >= 50 || middle! <= 0.02)
      const other = many && steady && (middle! >= 1.5 || middle! <= 1 / 1.5)
      const top = b.scale ? undefined : a.scale?.[1]
      const above = top === undefined ? 0 : values.filter((v) => v > top).length
      const over = above > 1 && above >= values.length * 0.1 && (!pairs.length || equal * 2 < pairs.length)
      const again = before && hits(before) >= equal && !(equal && hits(before) === equal)
      if (!far && !other && !over && !again) return undefined
      quiet = true
      way = undefined
      const power = 10 ** Math.round(Math.log10(middle ?? 1))
      if (a.scale) {
        const high = values.reduce((x, y) => Math.max(x, y))
        const next = other ? a.scale[1] * middle! : NaN
        const near = Math.abs(Math.round(next) / next - 1) < 0.05 ? [Math.round(next)] : []
        const end = [...near, 10, 100].find((v) => v >= high && v !== a.scale![1])
        b = end ? unitFrom({ domain: [end === 100 ? 0 : a.scale[0], end] }) : {}
        if (b.scale) way = best(waysBetween(b.scale, a.scale))
      } else if (far && Math.abs(middle! / power - 1) < 0.05) {
        way = { by: power }
        // A thousand times EUR m is EUR k.
        const size = { 1: '', 1e3: ' k', 1e6: ' m', 1e9: ' bn' }[(a.size ?? 0) / power]
        if (!b.text || b.text === a.text) b = size === undefined || !a.sure ? {} : { text: a.what + size }
      } else if (b.text === a.text) b = {}
      if (before && hits(before) >= (way ? hits(way) : 0)) {
        way = before
        b = given!.theirs ? unitFrom({ unit: given!.theirs }, given!.theirs) : {}
        // Without one number that tells it, the person must say it again.
        if (!hits(before)) given = undefined
      } else if (before) given = undefined
    }
    if (kind === 'scale' && !way) return undefined
    return this.made(k, col, a, b, common, {
      way,
      answer: given,
      quiet,
      factor: middle,
      same: same && !quiet,
      guess: !way && !same && close.length > Math.max(2, both.length * 0.6) ? rate() : undefined,
      example:
        both.find((p) => !p.m.children.length && (!way || near(back(p.now, way), p.next, common))) ??
        both[0],
    })
  }

  private made(
    k: string,
    col: string,
    a: Unit,
    b: Unit,
    common: number,
    found: {
      way?: UnitWay
      answer?: UnitAnswer
      quiet?: boolean
      factor?: number
      same?: boolean
      guess?: number
      example?: { m: Spot; now: number; next: number }
    },
  ): Other {
    const { way, quiet, same, example } = found
    const own = get(this.mine.model.measures, col),
      declared = get(this.theirs.model.measures, k)
    const label = labelOf(col, own ?? declared)
    const spot = example ? undefined : this.theirs.all.find((t) => isNumber(get(t.input, k)))
    const money = a.money && b.money
    const size = money ? a.size! / b.size! : 1
    const given = found.guess && Number((found.guess / size).toPrecision(6))
    const ask: Other['ask'] = {
      key: key('scale', col),
      kind: 'scale',
      column: col,
      label,
      factor: found.factor ?? way?.by ?? 1,
      ...(a.text && { mine: a.text }),
      ...(b.text && { theirs: b.text }),
      ...(quiet && { quiet }),
      ...(way
        ? { way }
        : {
            rate: {
              ...(a.text && b.text && { mine: money ? a.what : a.text, theirs: money ? b.what : b.text }),
              size,
              ...(given && { guess: given }),
            },
          }),
      ...(same && { same }),
      ...((example || spot) && {
        example: example
          ? { name: example.m.name, mine: example.now, theirs: example.next }
          : { name: spot!.name, theirs: get(spot!.input, k) as number },
      }),
      left: this.mine.all.filter((m) => {
        const t = this.to.get(m)
        return isNumber(get(m.input, col)) && !(t && isNumber(get(t.input, k)))
      }).length,
    }
    let { answer } = found
    if (!this.options.exact && answer) {
      const known =
        answer.do === 'leave' || !!way || answer.by! > 0 || (answer.do === 'take' && (!b.text || !ask.left))
      // The same question next month is news when the numbers were right.
      const again = answer.quiet && answer.do === 'take'
      if (answer.mine !== ask.mine || answer.theirs !== ask.theirs || !known || again) answer = undefined
    }
    const take = wayOf(answer) ?? (same ? { by: 1 } : way)
    // The model says what is true for all its values when they have the unit of the file.
    const turn = (v: number) => back(v, take!)
    const facts: Record<string, unknown> = {}
    if (b.text) {
      facts.unit =
        b.scale && b.what !== '%' ? declared?.unit : quiet || !declared?.unit ? b.text : declared.unit
      // A heading with the old unit in it is not true any more.
      const name = own?.label ?? col
      if (bareHeading(name) !== name) facts.label = declared?.label ?? bareHeading(name)
      if (b.scale) facts.domain = [...b.scale]
      else if (own?.domain) facts.domain = take && own.domain.map(turn)
      if (own?.bands) facts.bands = declared?.bands ?? (take && bandsIn(own.bands, turn))
      if (isNumber(own?.limit)) facts.limit = declared?.limit ?? (take && turn(own.limit))
    }
    const to = Object.fromEntries(
      Object.entries(facts).filter(([f, v]) => !sameValue(v, get({ ...own }, f))),
    )
    return { ask, answer, way: take, to, common }
  }

  /** The list of the model with other words above it, such as `Accountable` for `Capability owner`. */
  private sameList(id: string, s: SetInput, free: [string, SetInput][]) {
    const words = (n: string) => nameKey(n).split(' ').sort().join(' ')
    const on = (set: SetInput) =>
      new Map([...namesOn(set)].map(([c, all]) => [c, all.map(words).sort().join('\n')]))
    const theirs = on(s)
    const known = new Set(s.items.map((i) => words(itemName(i))))
    const role = (id: string, s: SetInput) => s.role ?? guessRole(id, s.label, setRoles)
    let best: { to: string; part: number } | undefined
    for (const [o, q] of free) {
      const ours = on(q)
      let hit = 0,
        all = 0
      for (const [m, t] of this.to) {
        const [a, b] = [ours.get(m.id), theirs.get(t.id)]
        if (a === undefined || b === undefined) continue
        all++
        if (a === b) hit++
      }
      const part = all > 2 ? hit / all : 0
      if (part > 0.5 && part > (best?.part ?? 0)) best = { to: o, part }
    }
    if (best) return best.to
    // The names can be the same when most of them have another place now.
    const r = role(id, s)
    const [one, ...more] = r ? free.filter(([o, q]) => role(o, q) === r) : []
    if (!one || more.length) return undefined
    const common = one[1].items.filter((i) => known.has(words(itemName(i)))).length
    return common >= Math.max(1, Math.min(one[1].items.length, known.size) * 0.3) ? one[0] : undefined
  }

  /** The file, with the ids, the attributes and the sets of the model. */
  private translate() {
    const { theirs, idOf } = this
    const order = new Map<string, string[]>()
    const top = this.match.all.top
    const copy = (t: Spot): CapabilityInput => {
      const id = idOf.get(t)!
      const out: Record<string, unknown> = { id, name: t.name, ...this.valuesOf(t) }
      if (t.children.length) {
        order.set(
          id,
          t.children.map((c) => idOf.get(c)!),
        )
        out.children = t.children.map(copy)
      }
      return out as unknown as CapabilityInput
    }
    let roots = top.theirs.children.map(copy)
    if (top.mine.parent) roots = [{ ...top.mine.input, id: top.mine.id, children: roots }]
    order.set(
      top.mine.id,
      top.theirs.children.map((c) => idOf.get(c)!),
    )
    const at = (id: string) => {
      const t = theirs.byId.get(id)
      return t ? idOf.get(t)! : id
    }
    const step = (c: string | StepInput) =>
      typeof c === 'string' ? at(c) : { ...c, capability: at(c.capability) }
    const withOwn = <T>(o: Readonly<Record<string, T>> | undefined, keys: ReadonlyMap<string, string>) =>
      Object.entries(o ?? {}).flatMap(([k, v]) => (keys.has(k) ? [[keys.get(k)!, v, k] as const] : []))
    const known = (kind: 'attribute' | 'set', k: string) =>
      this.columns.some((c) => c.kind === kind && c.file === k && c.mine !== k && !c.new)
    const sets = withOwn(theirs.model.sets, this.setKeys).map(([to, s, k]): [string, SetInput] => [
      to,
      {
        // `Responsible` that goes to the list of owners is not a new name for this list.
        ...(known('set', k) ? { ...s, label: undefined } : s),
        items: s.items.map((it) =>
          Array.isArray(it.capabilities) ? { ...it, capabilities: it.capabilities.map(step) } : it,
        ),
      },
    ])
    const measures: [string, MeasureInput][] = withOwn(theirs.model.measures, this.keys).map(([to, m]) => [
      to,
      m,
    ])
    // The new heading of a column is only in the names of the file, so the file in the words of the model must say it.
    for (const [k, col] of this.keys)
      if (known('attribute', k) && !get(theirs.model.measures, k))
        measures.push([col, { label: labelOf(k) }])
    const links = Array.isArray(theirs.model.links)
      ? theirs.model.links.map((l): LinkInput => ({ ...l, from: at(l.from), to: at(l.to) }))
      : undefined
    const rest = Object.fromEntries(Object.entries(theirs.model).filter(([k]) => !apart.has(k)))
    const file: ModelInput = {
      ...rest,
      ...(measures.length ? { measures: Object.fromEntries(measures) } : {}),
      ...(sets.length ? { sets: Object.fromEntries(sets) } : {}),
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

  /**
   * The facts that are not the same, apart for each side that changed them. A new colour in the file is no reason
   * to lose the name that the person gave. The keys of the parts start with `k`.
   */
  private split(
    k: string,
    mine: Readonly<Record<string, unknown>> | undefined,
    file: Readonly<Record<string, unknown>>,
    base: Readonly<Record<string, unknown>> | undefined,
  ) {
    const parts = { file: k, both: key(k, 'both'), you: key(k, 'yours') }
    return (Object.keys(parts) as PlannedChange['by'][]).map((by) => {
      const fields = Object.keys(file).filter(
        (f) =>
          !sameValue(get(mine, f), get(file, f)) &&
          this.by(get(mine, f), get(file, f), get(base, f)) === by,
      )
      const of = (x: typeof mine) => Object.fromEntries(fields.map((f) => [f, get(x, f)]))
      return { key: parts[by], by, any: fields.length > 0, from: of(mine), to: of(file) }
    })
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

  /** The values of a capability of the file, under the attributes of the model. */
  private valuesOf(t: Spot) {
    const out = Object.entries(t.input).flatMap(([k, v]) => {
      const m = this.keys.get(k)
      return m !== undefined && !empty(v) && !this.without.has(m) ? [[m, v] as const] : []
    })
    return Object.fromEntries(out)
  }

  private structure(order: Map<string, string[]>) {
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

    const places = new Map<string, Map<string, number>>()
    const placeOf = (id: string, t: Spot, home: string) => {
      const k = key(home, t.parent!.id)
      let found = places.get(k)
      if (!found) {
        const list = (home === '' ? mine.top : mine.byId.get(home))?.children ?? []
        found = placesIn(
          list.map((c) => c.id),
          t.parent!.children.map((c) => idOf.get(c)!),
        )
        places.set(k, found)
      }
      return found.get(id)!
    }

    // New capabilities, and those that the person removed.
    const lists = [...this.setKeys].flatMap(([k, to]) => {
      const set = this.theirs.model.sets![k]
      const own = get(mine.model.sets, to)
      return own && onlyNames(to, set) && onlyNames(to, own) ? [{ to, on: namesOn(set) }] : []
    })
    for (const [id, { m, t, home }] of placed) {
      if (m) continue
      const base = old?.byId.get(id)
      const back = this.dropped.has(id)
      const values = this.valuesOf(t)
      // Something that the person removed, and that the file changed since then, is a decision.
      // In a full state, a value that is not there any more is a change too.
      const now = this.options.whole ? { ...blank(base?.input ?? {}), ...values } : values
      const says = base ? this.since(base, t.name, home, now) : []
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
              at: placeOf(id, t, home),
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
            // The file has the amounts of the groups itself.
            edits: [{ do: 'remove', id: m.id, add: [] }],
            needs: m.children.map((c) => key(to.has(c) ? 'moved' : 'removed', c.id)),
            by: old ? (base ? (says.length ? 'both' : 'file') : 'you') : 'file',
          },
          this.outside.has(m) ? 'outside' : this.options.unread ? 'unread' : undefined,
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
            at: placeOf(m.id, t, home),
          },
        ],
        needs,
        by: !old || base?.parent!.id === now ? 'file' : base?.parent!.id === home ? 'you' : 'both',
      })
      // The file moves it into a group that the person removed.
      if (change.take && this.dropped.has(home))
        Object.assign(change, { by: 'both', take: false, hold: 'conflict' })
    }

    // In a table, a row that is new in a group, or that came from another one, can take the group with it.
    const guest = (t: Spot) => from.get(t)?.parent !== (from.get(t.parent!) ?? null)
    const pulled = (t: Spot): boolean => {
      const [first] = t.children
      return !!first && (guest(first) || pulled(first))
    }
    // The order in a group. Capabilities that came or went do not change the order of the others.
    if (all)
      for (const m of [mine.top, ...mine.all]) {
        const t = m === top.mine ? top.theirs : to.get(m)
        if (!t || t.children.length < 2 || m.children.length < 2) continue
        const list = m.children.map((c) => c.id)
        if (this.options.rows)
          for (const c of t.children) {
            const id = idOf.get(c)!
            if (from.get(c)?.parent !== m || !pulled(c)) continue
            const others = order.get(m.id)!.filter((x) => x !== id)
            others.splice(placeIn(others, list, id), 0, id)
            order.set(m.id, others)
          }
        const file = order.get(m.id)!.filter((id) => mine.byId.get(id)?.parent === m)
        const known = new Set(file)
        const now = m.children.map((c) => c.id).filter((id) => known.has(id))
        if (now.length < 2 || now.every((id, i) => id === file[i])) continue
        const b = old?.byId.get(m.id) ?? (m === top.mine ? old?.top : undefined)
        const last = b?.children.map((c) => c.id).filter((id) => known.has(id))
        const was = last && last.length === now.length ? last.join('\n') : undefined
        const by =
          was === undefined || was === now.join('\n') ? 'file' : was === file.join('\n') ? 'you' : 'both'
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
      if (!tree.has(k) && !sameValue(get(base.input, k), v))
        out.push(
          labelOf(k, get(mine.model.measures, k)) + ': ' + short(get(base.input, k)) + ' to ' + short(v),
        )
    const now = own ? this.ties.mine.get(base.id) : this.ties.theirs.get(this.spotOf.get(base.id)!.id)
    // The person put something in this group.
    const guests = !own
      ? []
      : mine.byId
          .get(base.id)!
          .children.filter(
            (c) => !old!.byId.has(c.id) || (to.has(c) && old!.byId.get(c.id)!.parent!.id !== base.id),
          )
    if (guests.length) out.push('Now with ' + listed(guests.map((c) => c.name)) + ' in it')
    const before = this.ties.old.get(base.id)
    const more = [...(now ?? [])].filter(([k]) => !before?.has(k))
    if (more.length) out.push('Now with ' + listed(more.map(([, tie]) => tie.text)))
    // The values of one step, such as the cost of a system on this capability. A file does not have to tell them all.
    for (const [k, tie] of now ?? []) {
      const last = before?.get(k)?.facts
      if (!last || sameValue(last, tie.facts)) continue
      const says = tie.facts.flatMap((facts, i) => {
        const had = last[i] ?? {}
        const all = own || this.options.whole ? { ...blank(had), ...facts } : facts
        const other = Object.entries(all).filter(([f, v]) => !sameValue(get(had, f), v))
        return said(had, Object.fromEntries(other))
      })
      if (says.length) out.push(tie.text + ': ' + listed(says))
    }
    return out
  }
  /** The things of all sets and the links on each capability. */
  private get ties() {
    const read = (f: Flat, id = (s: string) => s, set = (s: string) => s) => {
      const out = new Map<string, Map<string, Tie>>()
      const add = (id: string, k: string, text: string, facts?: Record<string, unknown>) => {
        const ties = out.get(id) ?? new Map<string, Tie>()
        out.set(
          id,
          ties.set(k, { text, facts: [...(ties.get(k)?.facts ?? []), ...(facts ? [facts] : [])] }),
        )
      }
      for (const [k, s] of Object.entries(f.model.sets ?? {}))
        for (const it of s.items ?? [])
          for (const c of it.capabilities ?? [])
            add(target(c), key(set(k), itemKey(it)), itemName(it) + ' in ' + setLabel(k, s), stepFacts(c))
      for (const l of f.model.links ?? []) {
        const { from, to, ...facts } = l
        const k = key(id(from), id(to), JSON.stringify(facts))
        add(l.from, k, 'a link to ' + f.byId.get(l.to)?.name)
        add(l.to, k, 'a link from ' + f.byId.get(l.from)?.name)
      }
      return out
    }
    return (this.tied ??= {
      mine: read(this.mine),
      old: read(this.old!),
      theirs: read(
        this.theirs,
        (t) => this.idOf.get(this.theirs.byId.get(t)!) ?? t,
        (k) => this.setKeys.get(k) ?? k,
      ),
    })
  }
  private tied?: Record<'mine' | 'old' | 'theirs', Map<string, Map<string, Tie>>>

  /** What an atlas of the model says about an attribute. */
  private guess(col: string) {
    return (this.atlas ??= createAtlas(this.mine.model)).measures.get(col)
  }
  private atlas?: Atlas
  private values() {
    const { mine, old, to } = this
    const { whole, exact } = this.options
    const all = this.scope.kind === 'all'
    const measures = mine.model.measures,
      given = this.theirs.model.measures
    for (const [k, col] of this.keys) {
      const declared = get(given, k)
      const own = get(measures, col)
      const last = get(old?.model.measures, col)
      const known = this.columns.find((c) => c.kind === 'attribute' && c.mine === col)
      const label = labelOf(col, own ?? (known && !known.new ? undefined : declared))
      let needs: string[] = []
      /** The unit in the file, when it is not that of the model. It belongs to the values, so it comes with them. */
      const other = this.others.get(col)
      const open = !!other && !other.answer
      const [ours, said] = [unitFrom(own), unitFrom(declared)]
      // `EUR m` and `million euro` are one unit, and `EUR m` says more than `m`.
      const alike = between(ours, said) === 'same' && !!ours.what === !!said.what
      // A heading above empty cells says nothing about the values of the model.
      const bare = has(mine, col) && !has(this.theirs, k)
      const unit =
        !whole &&
        !other &&
        !known?.new &&
        !empty(declared?.unit) &&
        !sameValue(declared!.unit, own?.unit) &&
        !alike &&
        !bare
          ? declared!.unit
          : undefined
      const about = { kind: 'attribute' as const, id: col, name: label, path: [], column: col, label }
      // The other side removed the column. What the person did in it since then is a decision.
      if (whole && own && !uses(this.theirs, k)) {
        const other =
          !sameValue(own, last) ||
          mine.all.some((s) => !sameValue(get(s.input, col), get(old?.byId.get(s.id)?.input, col)))
        this.push({
          ...about,
          key: key('attribute', col),
          from: own,
          edits: [{ do: 'measure', id: col, values: null }],
          by: !old ? 'file' : !uses(old, col) ? 'you' : other ? 'both' : 'file',
        })
        continue
      }
      // The person removed the column. What the other side did in it since then is the same decision.
      if (whole && last && !uses(mine, col)) {
        const value = (s: Spot) => get(s.input, k)
        const other =
          (!!declared && !sameValue(declared, last)) ||
          this.theirs.all.some(
            (t) => !empty(value(t)) && !sameValue(value(t), get(old!.byId.get(t.id)?.input, col)),
          )
        const by = other ? 'both' : 'you'
        const change = this.push({
          ...about,
          key: key('attribute', col),
          to: declared,
          edits: [
            { do: 'measure', id: col, values: declared ?? {} },
            ...[...to].flatMap(([m, t]): Edit[] =>
              m.parent && !empty(value(t)) ? [{ do: 'set', id: m.id, values: { [col]: value(t) } }] : [],
            ),
          ],
          by,
        })
        // A new capability comes without its value, which needs the column.
        for (const c of this.changes.filter((x) => x.kind === 'added')) {
          const add = c.edits[0] as Edit & { do: 'add' }
          const { [col]: to, ...rest } = add.capability
          if (empty(to)) continue
          c.edits = [{ ...add, capability: rest as unknown as CapabilityInput }, ...c.edits.slice(1)]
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
            needs: [c.key, change.key],
            by,
          })
        }
        continue
      }
      // The declaration goes, and the values are cells like all others.
      if (whole && own && !declared) {
        const values = mine.all.filter((s) => !empty(get(s.input, col)))
        this.push({
          ...about,
          key: key('attribute', col),
          from: own,
          edits: [
            { do: 'measure', id: col, values: null },
            ...values.map((s): Edit => ({ do: 'set', id: s.id, values: { [col]: s.input[col] } })),
          ],
          by: this.by(own, undefined, last),
        })
      }
      // A column such as `Cost 2027` can stand for `Cost 2026` in the last file.
      const heading = labelOf(k, declared)
      const renamed = k !== col && !known?.new && plain(heading) !== plain(label)
      if (known?.new && declared) {
        const change = this.push({
          ...about,
          key: key('attribute', col),
          to: declared,
          edits: [{ do: 'measure', id: col, values: declared }],
          by: this.without.has(col) ? 'you' : this.by(undefined, declared, last),
        })
        needs = [change.key]
      } else if ((declared || renamed) && this.scope.kind !== 'list') {
        const fact = (m: MeasureInput | undefined) =>
          ({ ...m, label: labelOf(col, m) }) as Record<string, unknown>
        const facts = {
          ...(whole && own && blank(own)),
          ...declared,
          ...((renamed || (whole && own?.label)) && { label: heading }),
        } as Record<string, unknown>
        if (facts.label !== undefined && this.sameLabel(String(facts.label), label)) delete facts.label
        if (!whole && !known?.new) {
          delete facts.unit
          // The scale of the model is that of all its values.
          if (other || bare || (ours.scale && said.scale && has(mine, col))) delete facts.domain
          if (other) for (const f of ['bands', 'limit']) delete facts[f]
        }
        // An export writes out what the model leaves open, such as the type. That is not a change.
        if (!whole)
          for (const f of ['type', 'role', 'aggregate'] as const)
            if (own?.[f] === undefined && facts[f] === this.guess(col)?.[f]) delete facts[f]
        // The heading of a file with one domain is not the name of the column for all the others.
        if (!all) delete facts.label
        if ((other || get(this.units, k)) && /[€$£%]|\b[A-Z]{3}\b|\d/.test(String(facts.label ?? '')))
          delete facts.label
        for (const part of this.split(
          key('attribute', col),
          fact(own),
          facts,
          old && uses(old, col) ? fact(last) : undefined,
        ))
          if (part.any)
            this.push({
              ...about,
              key: part.key,
              from: part.from,
              to: part.to,
              edits: [
                {
                  do: 'measure',
                  id: col,
                  values: {
                    ...nulls(part.to),
                    ...('label' in part.to && !renamed && !declared?.label && { label: null }),
                  } as MeasureInput,
                },
              ],
              by: part.by,
            })
      }
      const changes: PlannedChange[] = []
      // The model gets the unit of the file, and with it all its values. The others are then compared in that unit.
      const unitKey = key('attribute', col, 'unit')
      const { way } = other ?? {}
      const can = !other || exact || !!way || !Object.keys(other.to).length || !other.ask.left
      const turned = other && (way || Object.keys(other.to).length > 0)
      if (turned) needs = [...needs, unitKey]
      const up = (v: unknown, next: unknown) => {
        if (!way || !isNumber(v)) return v
        const out = back(v, way)
        return isNumber(next) && near(out, next, other!.common) ? next : out
      }
      for (const [m, t] of to) {
        if (!t.parent || !m.parent) continue
        const next = get(t.input, k)
        const now = up(get(m.input, col), next)
        if (sameValue(now, next)) continue
        const last = up(get(old?.byId.get(m.id)?.input, col), next)
        const none = empty(next)
        const from = open ? get(m.input, col) : now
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
              from: empty(from) ? undefined : from,
              to: none ? undefined : next,
              ...(old && !sameValue(last, now) && { was: empty(last) ? undefined : last }),
              edits: none || can ? [{ do: 'set', id: m.id, values: { [col]: none ? null : next } }] : [],
              needs: none ? [] : needs,
              // Without a way between the units, nobody can tell who changed it.
              by: this.without.has(col)
                ? 'you'
                : other && !way && !none
                  ? 'file'
                  : this.by(now, next, last),
            },
            none ? 'empty' : undefined,
          ),
        )
      }
      if (other) {
        const ask = open ? { ask: other.ask.key } : {}
        const waits = changes.filter((c) => c.hold !== 'empty' && c.hold !== 'yours')
        if (open) for (const c of waits) Object.assign(c, { take: false, hold: 'question', ...ask })
        // A new capability gets its value apart, because the value waits for the unit.
        for (const c of this.changes.filter((x) => x.kind === 'added')) {
          const add = c.edits[0] as Edit & { do: 'add' }
          const { [col]: to, ...rest } = add.capability
          if (typeof to !== 'number') continue
          c.edits = [{ ...add, capability: rest as unknown as CapabilityInput }, ...c.edits.slice(1)]
          waits.push(
            this.push({
              key: key('value', c.id, col),
              kind: 'value',
              id: c.id,
              name: c.name,
              path: c.path,
              column: col,
              label,
              to,
              edits: can ? [{ do: 'set', id: c.id, values: { [col]: to } }] : [],
              needs: [c.key, ...needs],
              by: c.by,
              ...ask,
            }),
          )
        }
        if (turned) {
          const next = (m: Spot) => {
            const t = to.get(m)
            return t && get(t.input, k)
          }
          const sets = mine.all.flatMap((m): Edit[] => {
            const v = get(m.input, col)
            const x = up(v, next(m))
            return sameValue(v, x) ? [] : [{ do: 'set', id: m.id, values: { [col]: x } }]
          })
          const change = this.push({
            ...about,
            key: unitKey,
            from: Object.fromEntries(
              Object.keys(other.to).map((f) => [f, get({ ...own } as Record<string, unknown>, f)]),
            ),
            to: other.to,
            ...(sets.length && {
              says: [
                count(sets.length, 'value') +
                  ' of the model ' +
                  (sets.length === 1 ? 'changes' : 'change') +
                  ' with it',
              ],
            }),
            edits: can
              ? [{ do: 'measure', id: col, values: nulls(other.to) as MeasureInput }, ...sets]
              : [],
            // Without a way, a part of the values cannot come without the others.
            needs: way ? [] : waits.filter((c) => c.by === 'file').map((c) => c.key),
            ...ask,
          })
          waits.unshift(change)
        }
        if (open)
          this.questions.push({
            ...other.ask,
            changes: waits.filter((c) => c.by === 'file').map((c) => c.key),
          })
      }
      if (!unit) continue
      // The other parts of the model have their values in the unit of the model.
      if (all || !has(mine, col))
        this.push({
          ...about,
          key: key('attribute', col, 'unit'),
          from: { unit: own?.unit },
          to: { unit },
          edits: [{ do: 'measure', id: col, values: { unit } }],
          by: this.by(own?.unit, unit, last?.unit),
        })
      else
        this.notes.push(
          label +
            ' has the unit ' +
            unit +
            ' in the file and ' +
            (own?.unit ? 'the unit ' + own.unit : 'no unit') +
            ' in the model. This file is only a part, so the model keeps its unit',
        )
    }
  }

  // Sets ------------------------------------------------------------------------------------------------

  /** True when a capability of the model is one that the file talks about. */
  private spoken(id: string) {
    const m = this.mine.byId.get(id)
    return !!m && !!this.to.get(m)?.parent
  }

  private sets(file: ModelInput) {
    const ours = this.mine.model.sets
    const roleOf = (id: string, s: SetInput) => s.role ?? guessRole(id, s.label, setRoles)
    if (this.options.whole)
      for (const [id, own] of Object.entries(ours ?? {})) {
        if (get(file.sets, id)) continue
        const base = get(this.old?.model.sets, id)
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
          by: !this.old ? 'file' : !base ? 'you' : sameSet(own, base, roleOf(id, own)) ? 'file' : 'both',
        })
      }
    for (const [id, theirs] of Object.entries(file.sets ?? {})) {
      const own = get(ours, id)
      const base = get(this.old?.model.sets, id)
      const label = setLabel(id, own ?? theirs)
      const { items: _, ...about } = theirs
      const same = { id, name: label, path: [], column: id, label }
      if (!own) {
        this.push({
          ...same,
          key: key('set', id),
          kind: 'set',
          to: theirs.items.length,
          edits: [{ do: 'define', set: id, values: theirs }],
          by: !base
            ? 'file'
            : !this.options.whole || sameSet(theirs, base, roleOf(id, theirs))
              ? 'you'
              : 'both',
        })
        continue
      }
      // The heading of a table is not a new name for the list of the model.
      const facts = this.options.whole ? { ...blank(own), ...about, items: own.items } : { ...about }
      const heading = about.label === undefined ? label : String(about.label)
      const other = this.columns.some((c) => c.kind === 'set' && c.mine === id && c.file !== id)
      if (other || this.sameLabel(heading, label)) delete facts.label
      for (const part of this.split(key('set', id), own, facts, base))
        if (part.any)
          this.push({
            ...same,
            key: part.key,
            kind: 'set',
            from: part.from,
            to: part.to,
            edits: [{ do: 'define', set: id, values: nulls(part.to) }],
            by: part.by,
          })
      if (onlyNames(id, theirs) && onlyNames(id, own)) this.names(id, label, own, theirs, base)
      else this.items(id, label, own, theirs, base)
    }
  }

  /** In a file, `Cost` and `Cost (EUR)` are one heading. In a full state, a person wrote each letter of a label. */
  private sameLabel(a: string, b: string) {
    return this.options.whole ? a === b : sameHeading(a, b)
  }

  /**
   * Names of the last file that the person made one with another name, such as `Sales force` with `Salesforce`.
   * The file still has the old name, and that is not news. The answer has the thing of the model for each one. In two
   * full states of one model, the ids already say what went away, so nobody has to guess.
   */
  private folded(own: SetInput, base: SetInput | undefined) {
    const out = new Map<string, ItemInput>()
    if (!base || this.states) return out
    const words = new Set(own.items.map((i) => nameKey(itemName(i))))
    const ids = new Set(own.items.map(itemKey))
    for (const b of base.items) {
      const name = itemName(b)
      if (words.has(nameKey(name)) || ids.has(itemKey(b))) continue
      const on = (b.capabilities ?? []).map(target).filter((c) => this.mine.byId.has(c))
      if (!on.length) continue
      const fits = own.items.filter((o) => {
        const has = new Set((o.capabilities ?? []).map(target))
        if (!on.every((c) => has.has(c))) return false
        return plain(itemName(o)) === plain(name) || alike(itemName(o), name) >= 0.75
      })
      if (fits.length === 1) out.set(nameKey(name), fits[0])
    }
    return out
  }

  /** Two full states of one model, so each thing has the same id in both. */
  private get states() {
    return !!(this.options.exact && this.options.whole)
  }

  /** A list of names on each capability, such as the owners. */
  private names(id: string, label: string, own: SetInput, theirs: SetInput, base?: SetInput) {
    // `Berg, Anna` and `Anna Berg` are one owner, so another way to write a name is not a change.
    const all = [own, theirs, ...(base ? [base] : [])].flatMap((s) => s.items.map(itemName))
    const one = new Map<string, string>()
    const ours = new Set(own.items.map(itemName))
    for (const g of new Set(all).size > 800 ? [] : nameGroups(all, true)) {
      const first = g.find((n) => ours.has(n)) ?? g[0]
      for (const n of g) one.set(n, first)
    }
    const folded = this.folded(own, base)
    if (folded.size)
      for (const n of all) {
        const o = folded.get(nameKey(n))
        if (o) one.set(n, itemName(o))
      }
    // An item with the same id and another name has a new name. Each capability keeps its owner.
    const byId = new Map(own.items.filter((i) => i.id !== undefined).map((i) => [String(i.id), i]))
    const alias = new Map<string, string>()
    /** What the file says about a new name, such as its colour. */
    const news = new Map<string, Record<string, unknown>>()
    for (const it of theirs.items) {
      const name = itemName(it)
      const same = it.id === undefined ? undefined : byId.get(String(it.id))
      const was = same && itemName(same)
      const extra = Object.fromEntries(
        Object.entries(it).filter(([k, v]) => !['id', 'name', 'capabilities'].includes(k) && !empty(v)),
      )
      const other = !!same && (one.get(was!) ?? was) !== (one.get(name) ?? name)
      const partner =
        other && !ours.has(name) && !theirs.items.some((o) => o.name === was)
          ? same
          : own.items.find((o) => itemName(o) === (one.get(name) ?? name))
      if (!partner) {
        // A new owner of a full state keeps its id too, so that both sides stay equal.
        const values = { ...(this.options.whole && it.id !== undefined && { id: it.id }), ...extra }
        if (Object.keys(values).length) news.set(name, values)
        continue
      }
      const had = itemName(partner)
      // In a full state, `Sales Team` in place of `Sales team` is a new name too.
      const rewritten = this.options.whole && name !== had && !theirs.items.some((o) => itemName(o) === had)
      const renamed = (partner === same && other) || rewritten
      if (renamed) alias.set(name, had)
      const words = (n: string) => one.get(n) ?? n
      const old =
        base?.items.find((o) => itemKey(o) === itemKey(partner)) ??
        (rewritten ? base?.items.find((o) => words(itemName(o)) === words(had)) : undefined)
      const facts = {
        ...(this.options.whole && blank(factsOf(partner))),
        name: itemName(partner),
        ...extra,
      }
      // Two owners with one name are one owner, but not when the other state has two of them.
      const two =
        !!renamed &&
        this.states &&
        theirs.items.filter((i) => nameKey(itemName(i)) === nameKey(name)).length > 1
      this.facts(id, label, partner, { ...facts, ...(renamed && { name }) }, old, {}, two)
    }
    const word = (n: string) => alias.get(n) ?? one.get(n) ?? n
    const canon = (names: readonly string[] | undefined) => [...new Set((names ?? []).map(word))]
    const same = (a: readonly string[], b: readonly string[]) =>
      a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n')
    const now = namesOn(own),
      next = namesOn(theirs),
      last = namesOn(base)
    // One side took an owner away, and the other one gave it another colour or name: a decision.
    const edited = new Map<string, string[]>()
    if (this.options.whole)
      for (const [here, there] of [
        [own, theirs],
        [theirs, own],
      ])
        for (const it of here.items) {
          const is = (o: ItemInput) =>
            itemKey(o) === itemKey(it) || word(itemName(o)) === word(itemName(it))
          const was = base?.items.find(is)
          if (!was || there.items.some(is)) continue
          const all = { ...blank(factsOf(was)), ...factsOf(it) }
          const other = Object.entries(all).filter(([f, v]) => !sameValue(get(factsOf(was), f), v))
          if (other.length) edited.set(word(itemName(it)), said(factsOf(was), Object.fromEntries(other)))
        }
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
      const c = this.old && canon(last.get(m.id))
      const says = [...a, ...b].flatMap((n) =>
        a.includes(n) === b.includes(n) ? [] : (edited.get(n) ?? []).map((text) => n + ': ' + text),
      )
      const by = says.length ? 'both' : !c || same(a, c) ? 'file' : same(b, c) ? 'you' : 'both'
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
          ...(says.length && { says }),
          edits: [
            { do: 'list', set: id, id: m.id, names: b },
            ...b.flatMap((n): Edit[] => {
              const values = news.get(n)
              return values ? [{ do: 'item', set: id, item: n, named: true, values }] : []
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

  /**
   * One change for each side that gave a thing other facts. `steps` has its capabilities: what the file brings,
   * and what the thing has when the person takes the file as it is.
   */
  private facts(
    set: string,
    label: string,
    own: ItemInput,
    file: Record<string, unknown>,
    last: ItemInput | undefined,
    steps: { next?: Steps; clash?: boolean; back?: Steps } = {},
    apart = false,
  ) {
    const had = own.capabilities ?? [],
      now = steps.next ?? had
    for (const part of this.split(key('item', set, itemKey(own)), { ...own }, file, last && { ...last })) {
      const caps = part.by === 'you' ? steps.back : (part.by === 'both') === !!steps.clash && steps.next
      if (!part.any && !caps) continue
      const values = { ...part.to, ...(caps && { capabilities: caps }) }
      this.push({
        key: part.key,
        kind: 'item',
        id: itemKey(own),
        name: itemName(own),
        path: [],
        column: set,
        label,
        from: { ...part.from, ...(caps && { capabilities: had }) },
        to: values,
        says: [
          ...said(part.from, part.to),
          ...(caps ? this.stepsSaid(part.by === 'you' ? now : had, caps) : []),
        ],
        edits: [
          {
            ...{ do: 'item', set, item: itemKey(own), values: nulls(values) },
            ...(apart && own.id !== undefined && { apart }),
          },
        ],
        by: part.by,
      })
    }
  }

  private stepsSaid(from: Steps, to: Steps) {
    const a = new Set(from.map(target)),
      b = new Set(to.map(target))
    const more = [...b].filter((c) => !a.has(c)),
      less = [...a].filter((c) => !b.has(c))
    const nameOf = (c: string) => this.mine.byId.get(c)?.name ?? this.spotOf.get(c)?.name ?? c
    const some = (list: string[]) =>
      list.length > 3 ? capabilities(list.length) : listed(list.map(nameOf))
    return [
      ...(more.length ? ['Now also on ' + some(more)] : []),
      ...(less.length ? ['Not on ' + some(less) + ' any more'] : []),
      ...(!more.length && !less.length ? ['Other steps'] : []),
    ]
  }

  /** Things with data of their own, such as systems, projects and journeys. */
  private items(id: string, label: string, own: SetInput, file: SetInput, last?: SetInput) {
    const role = own.role ?? guessRole(id, own.label, setRoles)
    const word = (i: ItemInput) => nameKey(itemName(i))
    const folded = this.folded(own, last)
    const theirs = fold(file.items, folded),
      base = last && fold(last.items, folded)
    if (folded.size)
      this.notes.push(
        label +
          ': your model has one name for ' +
          count(folded.size, 'name') +
          ' of the file, such as ' +
          itemName([...folded.values()][0]) +
          ' for ' +
          itemName(last!.items.find((b) => folded.has(word(b)))!) +
          '. Your name stays',
      )
    const { whole } = this.options
    const fields = new Set(
      theirs
        .flatMap((i) => Object.keys(i).filter((k) => !empty(i[k])))
        .filter((f) => f !== 'id' && f !== 'capabilities'),
    )
    const left = new Set(own.items)
    const byId = new Map(own.items.filter((i) => i.id !== undefined).map((i) => [String(i.id), i]))
    const byName = group(own.items, word)
    const pairs = new Map<ItemInput, ItemInput>()
    const join = (it: ItemInput, o: ItemInput | undefined) => {
      if (!o || !left.delete(o)) return false
      pairs.set(it, o)
      return true
    }
    // Two full states of one model have the same ids, so another id is another thing, also with the same name.
    const { states } = this
    const had = new Set((base ?? []).flatMap((b) => (b.id === undefined ? [] : [String(b.id)])))
    const apart = (a: ItemInput, b: ItemInput) =>
      states &&
      a.id !== undefined &&
      b.id !== undefined &&
      a.id !== b.id &&
      (had.has(String(a.id)) || had.has(String(b.id)))
    for (const it of theirs) {
      const o = it.id === undefined ? undefined : byId.get(String(it.id))
      if (o && (states || word(o) === word(it))) join(it, o)
    }
    for (const it of theirs)
      if (!pairs.has(it))
        join(
          it,
          byName.get(word(it))?.find((o) => left.has(o) && !apart(it, o)),
        )
    for (const it of theirs) if (!pairs.has(it) && it.id !== undefined) join(it, byId.get(String(it.id)))
    const byKey = new Map((base ?? []).map((b) => [itemKey(b), b])),
      byWord = new Map((base ?? []).map((b) => [word(b), b]))
    const wasOf = (o: ItemInput) => {
      const same = byWord.get(word(o))
      return byKey.get(itemKey(o)) ?? (same && !apart(o, same) ? same : undefined)
    }
    const ids = new Set(own.items.map(itemKey))
    const about = { kind: 'item' as const, path: [], column: id, label }
    for (const it of theirs) {
      const o = pairs.get(it)
      if (!o) {
        // The person removed it. When the file changed it since then, that is a decision.
        const last = wasOf(it)
        const now = { ...last, capabilities: this.known(last?.capabilities, it) }
        const more = sameSteps(now.capabilities, it.capabilities, role)
          ? []
          : this.stepsSaid(now.capabilities, it.capabilities ?? [])
        // In a full state, a value that is not there any more is a change too.
        const spoken = whole
          ? [...new Set([...fields, ...Object.keys(last ? factsOf(last) : {})])]
          : [...fields].filter((f) => !empty(it[f]))
        const other = Object.fromEntries(
          spoken.filter((f) => !sameValue(get(now, f), it[f])).map((f) => [f, it[f]]),
        )
        const says = last ? [...said(now, other), ...more] : []
        let name = itemKey(it)
        for (let i = 2; ids.has(name); i++) name = itemKey(it) + '-' + i
        ids.add(name)
        this.push({
          ...about,
          key: last ? key('item', id, itemKey(last), 'both') : key('item', id, 'new', name),
          id: name,
          name: itemName(it),
          to: it.capabilities?.length ?? 0,
          says: says.length ? says : ['New, on ' + capabilities(it.capabilities?.length ?? 0)],
          edits: [{ do: 'define', set: id, values: { items: [...own.items, { ...it, id: name }] } }],
          by: !last ? 'file' : says.length ? 'both' : 'you',
        })
        continue
      }
      const last = wasOf(o)
      const facts = whole ? { ...blank(factsOf(o)), ...factsOf(it) } : {}
      const none: Record<string, unknown> = {}
      for (const f of fields)
        if (!empty(it[f])) facts[f] = it[f]
        else if (!whole && !empty(o[f])) none[f] = null
      this.facts(id, label, o, facts, last, this.steps(o, it, last, role), states)
      if (Object.keys(none).length) {
        const of = (x: ItemInput) => Object.fromEntries(Object.keys(none).map((f) => [f, x[f]]))
        this.push(
          {
            ...about,
            key: key('item', id, itemKey(o), 'empty'),
            id: itemKey(o),
            name: itemName(o),
            from: of(o),
            says: Object.keys(none).map((f) => labelOf(f) + ' is empty in the file'),
            edits: [{ do: 'item', set: id, item: itemKey(o), values: none }],
            by: this.by(of(o), blank(none), last ? of(last) : blank(none)),
          },
          'empty',
        )
      }
    }
    for (const o of left) {
      const last = wasOf(o)
      // Without its last capability in the file, a system can still have those that the person gave it.
      const mine = last && this.steps(o, { ...o, capabilities: [] }, last, role)
      if (!whole && mine && (mine.next ?? o.capabilities)?.length) {
        this.facts(id, label, o, {}, last, mine)
        continue
      }
      const other = last && !sameThing(o, last, role, (c) => this.mine.byId.has(c))
      this.push(
        {
          ...about,
          key: key('item', id, itemKey(o), ...(other ? ['both'] : [])),
          id: itemKey(o),
          name: itemName(o),
          from: o.capabilities?.length ?? 0,
          says: ['Not in the file any more. It is on ' + capabilities(o.capabilities?.length ?? 0)],
          edits: [{ do: 'item', set: id, item: itemKey(o), values: null }],
          by: !this.old ? 'file' : !last ? 'you' : other ? 'both' : 'file',
        },
        this.scope.kind !== 'all' ? 'outside' : this.options.unread ? 'unread' : undefined,
      )
    }
  }

  /** The steps of the last file that this file can also have. */
  private known(steps: Steps | undefined, it: ItemInput) {
    const now = new Set((it.capabilities ?? []).map(target))
    return (steps ?? []).filter((c) => now.has(target(c)) || this.spotOf.has(target(c)))
  }

  /**
   * The capabilities of one thing after the update, as `next`, or nothing when they stay the same. What the file
   * does not talk about stays, and what the person added or removed also stays. `clash` tells that both changed the
   * same step, or the order. `back` is the state of the file, when the person changed something that it did not.
   */
  private steps(own: ItemInput, it: ItemInput, last: ItemInput | undefined, role: string | undefined) {
    const mine = own.capabilities ?? [],
      file = it.capabilities ?? []
    const before = this.old && (last?.capabilities ?? [])
    const [now, next, old] = [mine, file, before ?? []].map((x) => new Map(x.map((c) => [target(c), c])))
    /** All that the file says, and what it does not talk about. */
    const all = weave(
      file,
      mine.filter((c) => !next.has(target(c)) && !this.spoken(target(c))),
      mine,
    )
    const only = (x: Steps, y: Steps) => (sameSteps(x, y, role) ? undefined : x)
    if (!before) return { next: only(all, mine) }
    // A journey can come twice to one capability. Then only the full list tells who changed it.
    if (now.size < mine.length || next.size < file.length || old.size < before.length) {
      if (sameSteps(mine, before, role)) return { next: only(all, mine) }
      const same = sameSteps(file, this.known(before, it), role)
      return same ? { back: only(all, mine) } : { next: only(all, mine), clash: true }
    }
    let clash = false
    /** One step after the changes of both, or nothing when it goes. */
    const step = (id: string): string | StepInput | undefined => {
      const m = now.get(id),
        f = next.get(id),
        o = old.get(id)
      // One side took it away. That is a decision when the other side gave it another value.
      if (m === undefined) {
        if (o === undefined) return f
        if (f === undefined || sameValue(f, o)) return undefined
        clash = true
        return f
      }
      if (f === undefined) {
        if (!this.spoken(id) || o === undefined) return m
        if (!sameValue(m, o)) clash = true
        return undefined
      }
      if (sameValue(m, f) || sameValue(f, o)) return m
      if (!sameValue(m, o)) clash = true
      return f
    }
    const order = (x: Steps) =>
      x
        .map(target)
        .filter((id) => now.has(id) && next.has(id) && old.has(id))
        .join('\n')
    const [a, b, c] = [mine, file, before].map(order)
    // The order of the side that changed it.
    const lead = b === c ? mine : file
    if (role === 'journeys' && a !== c && b !== c && a !== b) clash = true
    const keep = (x: Steps) => x.flatMap((s) => step(target(s)) ?? [])
    const [other, has] = lead === mine ? [file, now] : [mine, next]
    const rest = keep(other.filter((s) => !has.has(target(s))))
    const out = weave(keep(lead), rest, other)
    return { next: only(out, mine), clash, back: sameSteps(out, all, role) || clash ? undefined : all }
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
    const { whole } = this.options
    const same = (a: LinkInput, b: LinkInput) => {
      const [x, y] = [facts(a)!, facts(b)!]
      return Object.keys({ ...x, ...y }).every((f) => sameValue(get(x, f), get(y, f)))
    }
    for (const [k, l] of next) {
      const o = now.get(k),
        old = last?.get(k)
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
          by: !old ? 'file' : same(old, l) ? 'you' : 'both',
          ...this.askOf(l.from, l.to),
        })
        continue
      }
      const was = facts(o)!
      const fields = { ...(whole && blank(was)), ...facts(l) }
      const some = (x: Record<string, unknown>) =>
        Object.fromEntries(Object.entries(x).filter(([, v]) => !empty(v)))
      for (const part of this.split(key('link', k), was, fields, facts(old)))
        if (part.any)
          this.push({
            key: part.key,
            kind: 'link',
            ...about(l),
            from: some(part.from),
            to: some(part.to),
            edits: [{ do: 'link', from: l.from, to: l.to, values: nulls(part.to) }],
            by: part.by,
            ...this.askOf(l.from, l.to),
          })
    }
    if (list) return
    for (const [k, l] of now)
      if (!next.has(k) && this.spoken(l.from) && this.spoken(l.to)) {
        const old = last?.get(k)
        this.push({
          key: key('link', k),
          kind: 'link',
          ...about(l),
          from: facts(l),
          edits: [{ do: 'unlink', from: l.from, to: l.to }],
          by: !last ? 'file' : !old ? 'you' : same(old, l) ? 'file' : 'both',
          ...this.askOf(l.from, l.to),
        })
      }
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
      const now = get(this.mine.model, k)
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
          by: this.by(now, v, get(this.old?.model, k)),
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
    const moves = movesOf(this.changes)
    const parent = (id: string) => this.mine.byId.get(id)?.parent?.id ?? ''
    for (;;) {
      const found = circle(moves, parent, (c) => c.take)
      if (!found) return
      Object.assign(found.move, { by: 'both', take: false, hold: 'conflict' })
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

/** The way that a person gave in an answer. */
const wayOf = (a: UnitAnswer | undefined): UnitWay | undefined =>
  a?.by && a.by > 0 && Number.isFinite(a.by) ? { by: a.by, ...(a.plus && { plus: a.plus }) } : undefined

const short = (v: unknown) => (empty(v) ? 'empty' : typeof v === 'object' ? 'other values' : String(v))
/** Short sentences about new values of a thing. */
const said = (before: Record<string, unknown>, values: Record<string, unknown>) =>
  Object.keys(values).map((f) =>
    typeof values[f] === 'object'
      ? labelOf(f) + ' has other values'
      : labelOf(f) + ': ' + short(get(before, f)) + ' to ' + short(values[f]),
  )
const blank = (o: object): Record<string, unknown> =>
  Object.fromEntries(Object.keys(o).map((k) => [k, undefined]))
/** An edit has `null` for a value that goes. */
const nulls = (o: Readonly<Record<string, unknown>>) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v ?? null]))

type Steps = readonly (string | StepInput)[]
/** One thing or link on a capability: its words, and the values of each step there. */
interface Tie {
  text: string
  facts: Record<string, unknown>[]
}
const stepFacts = (c: string | StepInput): Record<string, unknown> => {
  if (typeof c === 'string') return {}
  const { capability: _, ...facts } = c
  return facts
}
/** What a thing says about itself, without its id and its capabilities. */
const factsOf = ({ id: _, capabilities: __, ...facts }: ItemInput): Record<string, unknown> => facts

/** Two states of one thing that say the same. A capability that is not `known` does not count. */
function sameThing(
  a: ItemInput,
  b: ItemInput,
  role: string | undefined,
  known: (id: string) => boolean = () => true,
) {
  const [x, y] = [factsOf(a), factsOf(b)]
  const steps = (i: ItemInput) => (i.capabilities ?? []).filter((c) => known(target(c)))
  return (
    Object.keys({ ...x, ...y }).every((k) => sameValue(get(x, k), get(y, k))) &&
    sameSteps(steps(a), steps(b), role)
  )
}
function sameSet(a: SetInput, b: SetInput, role: string | undefined) {
  const { items: x, ...own } = a,
    { items: y, ...other } = b
  const byKey = new Map(y.map((i) => [itemKey(i), i]))
  return (
    x.length === y.length &&
    Object.keys({ ...own, ...other }).every((k) => sameValue(get(own, k), get(other, k))) &&
    x.every((i) => {
      const o = byKey.get(itemKey(i))
      return !!o && sameThing(i, o, role)
    })
  )
}

/** Put `more` into a list, each one after the step that it follows in `order`. */
function weave(list: Steps, more: Steps, order: Steps): (string | StepInput)[] {
  const out = [...list]
  if (!more.length) return out
  const ids = order.map(target)
  for (const c of more) out.splice(placeIn(out.map(target), ids, target(c)), 0, c)
  return out
}

/** The things of a file, with the names that the person made one as one thing. */
function fold(items: readonly ItemInput[], folded: ReadonlyMap<string, ItemInput>): readonly ItemInput[] {
  if (!folded.size) return items
  const out: ItemInput[] = []
  const at = new Map<ItemInput, number>()
  const word = (i: ItemInput) => nameKey(itemName(i))
  const own = new Map([...folded.values()].map((o) => [word(o), o]))
  // The thing that already has the name of the model comes first, because its own facts count.
  for (const it of [...items].sort((a, b) => Number(folded.has(word(a))) - Number(folded.has(word(b))))) {
    const o = folded.get(word(it)) ?? own.get(word(it))
    const had = o && at.get(o)
    if (!o) out.push(it)
    else if (had === undefined) {
      at.set(o, out.length)
      out.push({ ...it, id: o.id, name: o.name })
    } else {
      const has = new Set((out[had].capabilities ?? []).map(target))
      const more = (it.capabilities ?? []).filter((c) => !has.has(target(c)))
      out[had] = { ...out[had], capabilities: [...(out[had].capabilities ?? []), ...more] }
    }
  }
  return out
}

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

const movesOf = (changes: readonly PlannedChange[]) =>
  new Map(changes.filter((c) => c.kind === 'moved').map((c) => [c.id, c]))
/** The parent that a move or a new capability goes to. */
const homeOf = (c: PlannedChange) => (c.edits[0] as { parent?: string | null }).parent ?? ''

/** A move that puts a capability inside itself when all the moves in `on` happen together. */
function circle(
  moves: ReadonlyMap<string, PlannedChange>,
  parent: (id: string) => string,
  on: (c: PlannedChange) => boolean,
) {
  for (const move of moves.values()) {
    if (!on(move)) continue
    const inside = new Set<string>()
    for (let p = move.id; p; ) {
      if (inside.has(p)) return { move, inside }
      inside.add(p)
      const m = moves.get(p)
      p = m && on(m) ? homeOf(m) : parent(p)
    }
  }
  return undefined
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
  const moves = movesOf(plan.changes)
  if (![...moves.values()].some((c) => out.has(c.key))) return out
  const parents = new Map<string, string>()
  const note = (n: CapabilityInput, parent: string) => {
    parents.set(String(n.id), parent)
    n.children?.forEach((c) => note(c, String(n.id)))
  }
  withIds(mine).roots?.forEach((r) => note(r, ''))
  for (;;) {
    const found = circle(
      moves,
      (id) => parents.get(id) ?? '',
      (c) => out.has(c.key),
    )
    if (!found) return out
    const more = [...found.inside].map((id) => moves.get(id)).find((m) => m && !out.has(m.key))
    if (more) add(more.key)
    else out.delete(found.move.key)
  }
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
    const to = homeOf(c)
    homes.set(c.id, to)
    coming.set(to, [...(coming.get(to) ?? []), c])
  }
  const down = (id: string) => {
    const here = kids.get(id) ?? []
    kids.set(id, here)
    const order = get(plan.order, id) ?? []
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

  for (const kind of ['renamed', 'value'] as const) for (const c of of(kind)) edits.push(...c.edits)

  // A thing can be on a capability that is new in the file and that the person did not take.
  const missing = new Set(
    plan.changes.filter((c) => c.kind === 'added' && !take.has(c.key)).map((c) => c.id),
  )
  const clean = <T extends { capabilities?: ItemInput['capabilities'] }>(x: T): T =>
    x.capabilities?.some((c) => missing.has(target(c)))
      ? { ...x, capabilities: x.capabilities.filter((c) => !missing.has(target(c))) }
      : x
  const sets = new Map<string, ItemInput[]>()
  const items: (Edit & { do: 'item' })[] = []
  for (const c of [...of('set'), ...of('item')])
    for (const e of c.edits) {
      if (e.do === 'item') items.push(e.values ? { ...e, values: clean(e.values) } : e)
      else if (e.do !== 'define' || !e.values?.items) edits.push(e)
      else if (c.kind === 'set')
        edits.push({ ...e, values: { ...e.values, items: e.values.items.map(clean) } })
      else {
        // Some new things for one set come together, because each edit gives the full list.
        const more = sets.get(e.set) ?? []
        sets.set(e.set, [...more, clean(e.values.items.at(-1)!)])
      }
    }
  // A thing without an id has only its name, so the new names come last. The lists then use the new names.
  const last = (e: (typeof items)[number]) => (!e.values ? 0 : 'name' in e.values ? 2 : 1)
  items.sort((a, b) => last(a) - last(b))
  // Two things can swap their names. An existing name makes one thing of two, so the name must be free first.
  const renamed = new Map(items.flatMap((e) => (last(e) === 2 ? [[key(e.set, e.item), e]] : [])))
  for (const e of [...renamed.values()]) {
    const all = get(mine.sets, e.set)?.items ?? []
    const wanted = nameKey(String(e.values!.name))
    if (e.apart) continue
    const holder = all.find((i) => nameKey(itemName(i)) === wanted && itemKey(i) !== e.item)
    if (holder?.id === undefined || !renamed.has(key(e.set, String(holder.id)))) continue
    const free = { name: itemName(holder) + ' ' + String(holder.id) }
    const at = items.findIndex((i) => last(i) === 2)
    items.splice(at, 0, { do: 'item', set: e.set, item: String(holder.id), values: free })
  }
  edits.push(...items)
  const named = new Map(
    of('item').flatMap((c) => {
      const name = (c.to as { name?: string } | undefined)?.name
      return name ? [[key(c.column!, c.name), name]] : []
    }),
  )
  for (const e of of('list').flatMap((c) => c.edits))
    edits.push(e.do === 'list' ? { ...e, names: e.names.map((n) => named.get(key(e.set, n)) ?? n) } : e)
  for (const c of of('link')) edits.push(...c.edits)
  // The deepest first, also when a program sorted the changes in another way.
  const deep = (c: PlannedChange) => f.byId.get(c.id)?.depth ?? 0
  for (const c of of('removed').sort((a, b) => deep(b) - deep(a))) edits.push(...c.edits)
  if (sets.size) {
    // The other items must be as they are after all edits until now.
    const now = applyEdits(mine, edits)
    for (const [set, more] of sets) {
      const had = get(now.sets, set)?.items ?? []
      edits.push({ do: 'define', set, values: { items: [...had, ...more] } })
    }
  }
  for (const c of of('about')) edits.push(...c.edits)

  const gone = new Set(of('removed').map((c) => c.id))
  for (const c of of('order')) {
    const now = (kids.get(c.id) ?? []).filter((id) => !gone.has(id))
    edits.push(...sorted(c.id, now, get(plan.order, c.id) ?? []))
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
  // When only one side changed, the result is that side, with each detail that the plan has no words for.
  const [from, a, b] = [base, mine, theirs].map((m) => JSON.stringify(m))
  const model = a === b || b === from ? mine : a === from ? theirs : applyPlan(mine, plan)
  return { model, conflicts: plan.changes.filter((c) => c.by === 'both'), plan }
}

/**
 * The base for the next update: what the files say until now, with the ids of the model. `choices` is what the
 * person decided: the key of a change, and true to take it. A conflict or a question without a decision changes
 * nothing, so the next plan asks it again. A part of the model that this file does not talk about stays as it was
 * in the last one, and so does a value with an empty cell in the file. With `'all'`, nothing is open: the result is
 * the file as it came, and it has each capability of the file.
 */
export function nextBase(
  base: ModelInput,
  plan: UpdatePlan,
  choices: ReadonlyMap<string, boolean> | 'all' = new Map(),
): ModelInput {
  if (plan.scope.kind === 'list') return base
  const open = new Set<string>()
  if (choices !== 'all') {
    for (const q of plan.questions) if (q.kind === 'pair') open.add(q.mine.id)
    for (const c of plan.changes)
      if (['conflict', 'question', 'unread'].includes(c.hold!) && !choices.has(c.key))
        open.add(c.kind === 'added' || c.kind === 'removed' ? c.id : c.key)
  }
  const waits = (c: PlannedChange) => open.has(c.id) || open.has(c.key) || open.has(key(c.key, 'both'))
  // The base has the same unit as the model, or its values are not those that the person had.
  const units: Record<string, UnitAnswer> = {}
  const no = (col: string) => choices !== 'all' && choices.get(key('attribute', col, 'unit')) === false
  for (const { kind, file, mine } of plan.columns) {
    const a = kind === 'attribute' ? get(plan.units, file) : undefined
    if (typeof a !== 'object') continue
    const m = get(base.measures, mine)
    if (a.do === 'take') units[mine] = no(mine) ? { ...a, do: 'leave' } : a
    else if (a.do === 'convert' && a.theirs && unitFrom(m, m?.label ?? mine).text === a.theirs)
      units[mine] = { do: 'take', by: 1 / a.by!, ...(a.plus && { plus: -a.plus * a.by! }), theirs: a.mine }
  }
  for (const q of plan.questions)
    if (q.kind === 'scale') {
      const takes = choices === 'all' || q.changes.some((k) => choices.get(k))
      const { mine, theirs, way, same } = q
      units[q.column] = {
        do: takes && !no(q.column) ? 'take' : 'leave',
        ...(same ? { by: 1 } : way),
        ...(mine && { mine }),
        ...(theirs && { theirs }),
      }
    }
  const next = planUpdate(base, plan.file, { exact: true, units })
  const said = next.changes.filter(
    (c) =>
      c.hold !== 'outside' &&
      !waits(c) &&
      (c.hold !== 'empty' || (choices !== 'all' && choices.get(c.key))),
  )
  return applyPlan(
    base,
    next,
    said.map((c) => c.key),
  )
}
