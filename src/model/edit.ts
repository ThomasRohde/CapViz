import { createAtlas } from './atlas.js'
import { LinkEdit, SetEdit, patch, slug } from './edit-index.js'
import { ModelError } from './types.js'
import type { CapabilityInput, MeasureInput, ModelInput, SetInput } from './types.js'

/**
 * One change of a model, as plain data. A program can keep it, send it, or show it to a person before it
 * happens. A capability has its id in each edit, so a new name or a new place does not change what it is.
 */
export type Edit =
  /** A new capability, with all that is below it. Without `at`, it is the last one in its parent. */
  | { do: 'add'; capability: CapabilityInput; parent?: string | null; at?: number }
  /** New values: `name`, `short`, `description` and each attribute. `null` removes a value. */
  | { do: 'set'; id: string; values: Readonly<Record<string, unknown>> }
  /**
   * A new place. Without `parent`, it becomes a top level. `at` counts without the capability itself. `add` names
   * amounts such as the cost. The own amounts of the capabilities above it change with the move, so that the total
   * of the model stays.
   */
  | { do: 'move'; id: string; parent?: string | null; at?: number; add?: readonly string[] }
  /**
   * Remove a capability with all that is below it. Its links and its places in the sets go too. `add` names the
   * amounts that also go away from the own amounts of the capabilities above it. Without `add`, these are all
   * amounts of the model that a group adds up. With an empty list, the capabilities above it keep what they have.
   * They also keep it when neither the removed one nor its parts have an amount: an equal share is not a value.
   */
  | { do: 'remove'; id: string; add?: readonly string[] }
  /**
   * Two capabilities become one. `into` stays, and it gets the children, the links and the places in the sets
   * of `id`. Its own values stay, and an empty one is filled, but not when the parts of `into` give this value.
   * The amounts in `add` become the sum of both, with their parts, and the total of the model stays.
   */
  | { do: 'merge'; id: string; into: string; add?: readonly string[] }
  /** Add a link, or give an existing one new values, such as its `delay`. */
  | { do: 'link'; from: string; to: string; values?: Readonly<Record<string, unknown>> }
  | { do: 'unlink'; from: string; to: string }
  /** The items of one capability in a set, by their names. For example, all its owners. */
  | { do: 'list'; set: string; id: string; names: readonly string[] }
  /**
   * A capability also gets the places of the capability `of` in all sets, with the values of each place, such as a
   * stage. It is for a copy: names alone do not tell which one of two items with the same name it is.
   */
  | { do: 'places'; id: string; of: string }
  /**
   * Change an item of a set, such as its name or its colour. `item` is its id, or its name. A new name that exists
   * makes one item of two. With `apart`, they stay two items with the same name. With `named`, `item` is first a
   * name, because it can also be the id of another item.
   */
  | {
      do: 'item'
      set: string
      item: string
      values: Readonly<Record<string, unknown>> | null
      apart?: boolean
      named?: boolean
    }
  /** Make or change a set. `null` removes it. */
  | { do: 'define'; set: string; values: Partial<SetInput> | null }
  /** Make or change an attribute. `null` removes it, with all its values. */
  | { do: 'measure'; id: string; values: MeasureInput | null }
  /** The name, the description, the source and the date of the model. */
  | { do: 'about'; values: Readonly<Record<string, unknown>> }

interface Draft {
  input: CapabilityInput
  id: string
  parent: Draft | null
  children: Draft[]
  /** The input is not the same as before, here or below. */
  changed: boolean
}

const own = new Set(['id', 'name', 'children'])
/** A group does not take these from its parts. */
const single = new Set(['description', 'color', 'collapsed'])
const exact = (v: number) => Math.round(v * 1e9) / 1e9
const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)
const rootsOf = (m: ModelInput) => m.roots ?? m.capabilities ?? (m.tree ? [m.tree] : [])
/** The ids that a tree has itself. A new id must not take one of them. */
function givenIds(list: readonly CapabilityInput[], out = new Set<string>()) {
  for (const n of list) {
    if (n.id !== undefined && String(n.id).trim()) out.add(String(n.id))
    givenIds(n.children ?? [], out)
  }
  return out
}

class Editor {
  private readonly byId = new Map<string, Draft>()
  private readonly roots: Draft[]
  /** The links and the sets open when an edit needs them. */
  private links?: LinkEdit
  private readonly sets: Map<string, SetInput | SetEdit>
  private setsChanged = false
  private measures: Record<string, MeasureInput>
  private readonly rest: Record<string, unknown>
  private atlas?: ReturnType<typeof createAtlas>
  /** The first tree. A tree without a change stays the same object. */
  private treeChanged: boolean

  constructor(private readonly model: ModelInput) {
    const { roots: _, capabilities, tree, links: __, sets, measures, ...rest } = model
    this.rest = rest
    this.treeChanged = !!(capabilities || tree)
    // An id in the file always wins. A capability without one gets its position, as in an atlas.
    const taken = givenIds(rootsOf(model))
    const visit = (input: CapabilityInput, parent: Draft | null, path: string): Draft => {
      const has = input.id !== undefined && String(input.id).trim()
      let id = has ? String(input.id) : path
      if (!has) for (let i = 2; taken.has(id) && i < 1e6; i++) id = path + '-' + i
      if (this.byId.has(id)) throw new ModelError('duplicate-id', 'Two capabilities have the id ' + id, id)
      taken.add(id)
      const d: Draft = { input, id, parent, children: [], changed: false }
      if (input.id !== id) {
        d.input = { ...input, id }
        this.touch(d)
      }
      this.byId.set(id, d)
      d.children = (input.children ?? []).map((c, i) => visit(c, d, path + '.' + (i + 1)))
      return d
    }
    this.roots = rootsOf(model).map((r, i) => visit(r, null, String(i + 1)))
    this.sets = new Map(Object.entries(sets ?? {}))
    this.measures = { ...measures }
  }

  private touch(d: Draft | null) {
    this.treeChanged = true
    for (let p = d; p && !p.changed; p = p.parent) p.changed = true
  }
  private get net() {
    const { links } = this.model
    return (this.links ??= new LinkEdit(Array.isArray(links) ? links : []))
  }
  private open(id: string) {
    let s = this.sets.get(id)
    if (s && !(s instanceof SetEdit))
      this.sets.set(id, (s = new SetEdit(s, Array.isArray(s.items) ? s.items : [])))
    return s
  }
  private find(id: string): Draft {
    const d = this.byId.get(id)
    if (!d) throw new ModelError('unknown-capability', 'No capability has the id ' + id, id)
    return d
  }
  private place(d: Draft, parent: string | null | undefined, at?: number) {
    const p = parent === undefined || parent === null ? null : this.find(parent)
    for (let a = p; a; a = a.parent)
      if (a === d)
        throw new ModelError('parent-loop', d.input.name + ' cannot move to a place inside itself', d.id)
    const list = p ? p.children : this.roots
    list.splice(at === undefined ? list.length : Math.max(0, Math.min(list.length, at)), 0, d)
    d.parent = p
    this.touch(p)
  }
  private lift(d: Draft) {
    const list = d.parent ? d.parent.children : this.roots
    list.splice(list.indexOf(d), 1)
    this.touch(d.parent)
  }

  /** The amount of a capability: its own one, or the sum of its parts. */
  private amount(d: Draft, key: string): number | undefined {
    const v = d.input[key]
    return empty(v) ? this.parts(d, key) : typeof v === 'number' ? v : undefined
  }
  private parts(d: Draft, key: string): number | undefined {
    const all = d.children.map((c) => this.amount(c, key)).filter((v) => v !== undefined)
    return all.length ? exact(all.reduce((a, b) => a + b)) : undefined
  }
  /** The amounts in the capabilities above this one that a group adds up, such as the cost. */
  private sums(d: Draft): string[] {
    const keys = new Set<string>()
    for (let p = d.parent; p; p = p.parent)
      for (const [k, v] of Object.entries(p.input)) if (typeof v === 'number' && !own.has(k)) keys.add(k)
    return [...keys].filter((k) => {
      const { aggregate } = this.measures[k] ?? {}
      if (aggregate) return aggregate === 'sum'
      // Only the full model tells what an attribute without a declaration is.
      this.atlas ??= createAtlas(this.model)
      return this.atlas.full.measures.get(k)?.aggregate === 'sum'
    })
  }
  /**
   * The amount of a capability goes from one place to another, or out of the model. A capability above only one of
   * the places can have an amount of its own, which hides its parts. It becomes smaller or larger, so that the total
   * stays.
   */
  private carry(d: Draft, to: Draft | null, keys: readonly string[]) {
    const above = (p: Draft | null) => {
      const list: Draft[] = []
      for (; p; p = p.parent) list.push(p)
      return list
    }
    const from = above(d.parent),
      into = above(to)
    for (const key of keys) {
      const v = this.amount(d, key)
      if (!v) continue
      const change = (p: Draft, by: number) => {
        const now = p.input[key]
        if (typeof now !== 'number') return true
        // An amount that is smaller than its part was not the sum of its parts. Nobody can say what is left of it.
        if (now >= 0 && now + by < 0) return false
        p.input = { ...p.input, [key]: exact(now + by) }
        this.touch(p)
        return true
      }
      from.filter((p) => !into.includes(p)).every((p) => change(p, -v))
      into.filter((p) => !from.includes(p)).forEach((p) => change(p, v))
    }
  }
  /** A new id from a name. `later` are the ids that the same tree still brings. */
  private unique(name: string, later: ReadonlySet<string>) {
    const base = slug(name)
    let id = base
    for (let i = 2; this.byId.has(id) || later.has(id); i++) id = base + '-' + i
    return id
  }

  private add(input: CapabilityInput, parent: string | null | undefined, at?: number) {
    const given = givenIds([input])
    const visit = (n: CapabilityInput, above: Draft | null): Draft => {
      const name = typeof n.name === 'string' ? n.name.trim() : ''
      if (!name) throw new ModelError('missing-name', 'A new capability needs a name')
      const id = n.id !== undefined && String(n.id).trim() ? String(n.id) : this.unique(name, given)
      if (this.byId.has(id)) throw new ModelError('duplicate-id', 'Two capabilities have the id ' + id, id)
      const d: Draft = { input: { ...n, id, name }, id, parent: above, children: [], changed: true }
      this.byId.set(id, d)
      d.children = (n.children ?? []).map((c) => visit(c, d))
      return d
    }
    this.place(visit(input, null), parent, at)
  }

  private remove(d: Draft) {
    this.lift(d)
    const sets = [...this.sets.keys()].map((id) => this.open(id))
    const visit = (n: Draft) => {
      this.byId.delete(n.id)
      this.net.remove(n.id)
      for (const s of sets) s?.remove(n.id)
      n.children.forEach(visit)
    }
    visit(d)
  }

  private merge(d: Draft, into: Draft, add: readonly string[]) {
    if (d === into) return
    for (let p = into.parent; p; p = p.parent)
      if (p === d)
        throw new ModelError(
          'parent-loop',
          d.input.name + ' cannot merge into a capability inside it',
          d.id,
        )
    let inside = false
    for (let p = d.parent; p && !inside; p = p.parent) inside = p === into
    const holds = (n: Draft, k: string): boolean =>
      n.children.some((c) => c !== d && (!empty(c.input[k]) || holds(c, k)))
    const values: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(d.input)) {
      if (own.has(k) || k === 'short' || empty(v) || !empty(into.input[k])) continue
      if (add.includes(k) && typeof v === 'number') continue
      // An own value of a group hides those of its parts.
      if (single.has(k) || this.measures[k]?.type === 'text' || !holds(into, k)) values[k] = v
    }
    const sums = add.map((k) => {
      const [a, b] = [this.amount(d, k), this.amount(into, k)]
      return [k, inside ? b : a === undefined || b === undefined ? (a ?? b) : exact(a + b)] as const
    })
    this.carry(d, into, add)
    into.input = patch(into.input, values, own)
    this.touch(into)
    for (const c of [...d.children]) {
      this.lift(c)
      this.place(c, into.id)
    }
    // Without `d`, the parts can have less than both had. Then the difference is only in an own amount.
    const left = into.children
    into.children = left.filter((c) => c !== d)
    for (const [k, sum] of sums)
      if (empty(into.input[k]) && sum !== undefined && this.parts(into, k) !== sum)
        into.input = { ...into.input, [k]: sum }
    into.children = left
    this.net.merge(d.id, into.id)
    for (const id of this.sets.keys()) this.open(id)?.merge(d.id, into.id)
    this.remove(d)
  }

  private measure(id: string, values: MeasureInput | null) {
    if (values) {
      this.measures = { ...this.measures, [id]: patch(this.measures[id] ?? {}, { ...values }) }
      return
    }
    const { [id]: _, ...rest } = this.measures
    this.measures = rest
    if (own.has(id)) return
    for (const d of this.byId.values())
      if (id in d.input) {
        d.input = patch(d.input, { [id]: null })
        this.touch(d)
      }
  }

  run(e: Edit) {
    switch (e.do) {
      case 'add':
        return this.add(e.capability, e.parent, e.at)
      case 'set': {
        const d = this.find(e.id)
        const { name, ...values } = e.values
        d.input = patch(d.input, values, own)
        if (typeof name === 'string' && name.trim()) d.input = { ...d.input, name: name.trim() }
        return this.touch(d)
      }
      case 'move': {
        const d = this.find(e.id)
        for (let p = e.parent ? this.find(e.parent) : null; p; p = p.parent)
          if (p === d)
            throw new ModelError(
              'parent-loop',
              d.input.name + ' cannot move to a place inside itself',
              d.id,
            )
        if (e.add) this.carry(d, e.parent ? this.find(e.parent) : null, e.add)
        this.lift(d)
        return this.place(d, e.parent, e.at)
      }
      case 'remove': {
        const d = this.find(e.id)
        this.carry(d, null, e.add ?? this.sums(d))
        return this.remove(d)
      }
      case 'merge':
        return this.merge(this.find(e.id), this.find(e.into), e.add ?? [])
      case 'link': {
        this.find(e.from)
        this.find(e.to)
        if (e.from === e.to) throw new ModelError('self-link', 'A capability cannot need itself', e.from)
        return this.net.set(e.from, e.to, e.values)
      }
      case 'unlink':
        return this.net.cut(e.from, e.to)
      case 'list': {
        this.find(e.id)
        let s = this.open(e.set)
        if (!s) this.sets.set(e.set, (s = new SetEdit({ items: [] }, [], true)))
        return s.list(e.id, e.names)
      }
      case 'places':
        this.find(e.id)
        this.find(e.of)
        for (const set of this.sets.keys()) this.open(set)?.copy(e.of, e.id)
        return
      case 'item':
        if (!this.open(e.set)?.item(e.item, e.values, e))
          throw new ModelError('unknown-item', 'The set ' + e.set + ' has no item ' + e.item, e.item)
        return
      case 'define': {
        this.setsChanged = true
        if (!e.values) this.sets.delete(e.set)
        else this.sets.set(e.set, (this.open(e.set) ?? new SetEdit({ items: [] }, [])).with(e.values))
        return
      }
      case 'measure':
        return this.measure(e.id, e.values)
      case 'about':
        for (const [k, v] of Object.entries(e.values)) {
          if (['roots', 'capabilities', 'tree', 'links', 'sets', 'measures', '__proto__'].includes(k))
            continue
          if (empty(v)) delete this.rest[k]
          else this.rest[k] = v
        }
        // Somebody told the date now.
        if ('asOf' in e.values && !('asOfKind' in e.values)) delete this.rest.asOfKind
        return
      default:
        throw new ModelError('unknown-edit', 'CapViz does not know the edit ' + String((e as Edit).do))
    }
  }

  done(): ModelInput {
    const out = (d: Draft): CapabilityInput => {
      if (!d.changed) return d.input
      const { children: _, ...rest } = d.input
      return d.children.length ? { ...rest, children: d.children.map(out) } : (rest as CapabilityInput)
    }
    const { model } = this
    const sets = [...this.sets.values()]
    return {
      ...this.rest,
      ...(Object.keys(this.measures).length ? { measures: this.measures } : {}),
      ...(this.setsChanged || sets.some((s) => s instanceof SetEdit && s.changed)
        ? {
            sets: Object.fromEntries(
              [...this.sets].map(([id, s]) => [id, s instanceof SetEdit ? s.done() : s]),
            ),
          }
        : model.sets && { sets: model.sets }),
      roots: this.treeChanged ? this.roots.map(out) : rootsOf(model),
      ...(this.links?.changed ? { links: this.links.done() } : model.links && { links: model.links }),
    }
  }
}

/**
 * Make a new model from a model and a list of edits, in this order. The model itself does not change, and all
 * that is the same stays the same object. So a program can keep each earlier model for an undo, without much
 * memory. An edit that is not possible gives a `ModelError`, and then none of the edits happens.
 */
export function applyEdits(model: ModelInput, edits: readonly Edit[]): ModelInput {
  const editor = new Editor(model)
  for (const e of edits) editor.run(e)
  return editor.done()
}

/** The same model, with its tree in `roots` and an id for each capability. An id does not change after this. */
export const withIds = (model: ModelInput): ModelInput => applyEdits(model, [])
