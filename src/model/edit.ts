import { ModelError } from './types.js'
import type {
  CapabilityInput,
  ItemInput,
  LinkInput,
  MeasureInput,
  ModelInput,
  SetInput,
  StepInput,
} from './types.js'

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
  /** Remove a capability with all that is below it. Its links and its places in the sets go too. */
  | { do: 'remove'; id: string }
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
  /** Change an item of a set, such as its name or its colour. A name that exists makes one item of two. */
  | { do: 'item'; set: string; item: string; values: Readonly<Record<string, unknown>> | null }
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
const word = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')
const rootsOf = (m: ModelInput) => m.roots ?? m.capabilities ?? (m.tree ? [m.tree] : [])
const target = (c: string | StepInput) => (typeof c === 'string' ? c : c?.capability)

/** Letters and digits with a line between them, for an id that a person can read. */
const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'capability'

/** Copy an object with new values. An empty value removes the key. */
function patch<T extends object>(
  old: T,
  values: Readonly<Record<string, unknown>>,
  keep?: ReadonlySet<string>,
) {
  const next = { ...old } as Record<string, unknown>
  for (const [k, v] of Object.entries(values)) {
    if (keep?.has(k) || k === '__proto__') continue
    if (v === undefined || v === null || v === '') delete next[k]
    else next[k] = v
  }
  return next as T
}

class Editor {
  private readonly byId = new Map<string, Draft>()
  private readonly roots: Draft[]
  private links: LinkInput[]
  private linksChanged = false
  private readonly sets = new Map<string, { set: SetInput; items: ItemInput[]; changed: boolean }>()
  private setsChanged = false
  private measures: Record<string, MeasureInput>
  private readonly rest: Record<string, unknown>
  /** The first tree. A tree without a change stays the same object. */
  private treeChanged: boolean

  constructor(private readonly model: ModelInput) {
    const { roots: _, capabilities, tree, links, sets, measures, ...rest } = model
    this.rest = rest
    this.treeChanged = !!(capabilities || tree)
    // An id in the file always wins. A capability without one gets its position, as in an atlas.
    const taken = new Set<string>()
    const note = (n: CapabilityInput) => {
      if (n.id !== undefined && String(n.id).trim()) taken.add(String(n.id))
      n.children?.forEach(note)
    }
    rootsOf(model).forEach(note)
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
    this.links = Array.isArray(links) ? [...links] : []
    for (const [id, set] of Object.entries(sets ?? {}))
      this.sets.set(id, { set, items: Array.isArray(set?.items) ? [...set.items] : [], changed: false })
    this.measures = { ...measures }
  }

  private touch(d: Draft | null) {
    this.treeChanged = true
    for (let p = d; p && !p.changed; p = p.parent) p.changed = true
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
  /**
   * The amount of a capability goes from one place to another. A capability above only one of the places can have an
   * amount of its own, which hides its parts. It becomes smaller or larger, so that the total stays.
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
  private unique(name: string) {
    const base = slug(name)
    let id = base
    for (let i = 2; this.byId.has(id); i++) id = base + '-' + i
    return id
  }

  private add(input: CapabilityInput, parent: string | null | undefined, at?: number) {
    const visit = (n: CapabilityInput, above: Draft | null): Draft => {
      const name = typeof n.name === 'string' ? n.name.trim() : ''
      if (!name) throw new ModelError('missing-name', 'A new capability needs a name')
      const id = n.id !== undefined && String(n.id).trim() ? String(n.id) : this.unique(name)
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
    const gone = new Set<string>()
    const visit = (n: Draft) => {
      gone.add(n.id)
      this.byId.delete(n.id)
      n.children.forEach(visit)
    }
    visit(d)
    const kept = this.links.filter((l) => !gone.has(l.from) && !gone.has(l.to))
    if (kept.length < this.links.length) this.relink(kept)
    this.restep((c) => (gone.has(target(c)) ? null : c))
  }

  private relink(links: LinkInput[]) {
    this.links = links
    this.linksChanged = true
  }

  /** Change each step of each item. An item that loses its last capability goes, when it is only a name. */
  private restep(change: (c: string | StepInput) => string | StepInput | null) {
    for (const [id, s] of this.sets) {
      const items = s.items.flatMap((it) => {
        const before = it.capabilities ?? []
        let same = true
        const after = before.flatMap((c) => {
          const next = change(c)
          if (next !== c) same = false
          return next === null ? [] : [next]
        })
        if (same) return [it]
        const bare = Object.keys(it).every((k) => ['id', 'name', 'capabilities', 'color'].includes(k))
        return !after.length && bare ? [] : [{ ...it, capabilities: after }]
      })
      if (items.length === s.items.length && items.every((it, i) => it === s.items[i])) continue
      this.reset(id, s.set, items)
    }
  }
  private reset(id: string, set: SetInput, items: ItemInput[]) {
    this.sets.set(id, { set, items, changed: true })
    this.setsChanged = true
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
    const seen = new Set<string>()
    const at = (id: string) => (id === d.id ? into.id : id)
    if (this.links.some((l) => l.from === d.id || l.to === d.id))
      this.relink(
        this.links.flatMap((l) => {
          const from = at(l.from),
            to = at(l.to)
          const key = from + '\n' + to
          if (from === to || seen.has(key)) return []
          seen.add(key)
          return [from === l.from && to === l.to ? l : { ...l, from, to }]
        }),
      )
    for (const [id, s] of this.sets) {
      if (!s.items.some((it) => it.capabilities?.some((c) => target(c) === d.id))) continue
      const items = s.items.map((it) => {
        const list = it.capabilities ?? []
        if (!list.some((c) => target(c) === d.id)) return it
        const has = list.some((c) => target(c) === into.id)
        return {
          ...it,
          capabilities: list.flatMap((c) =>
            target(c) !== d.id
              ? [c]
              : has
                ? []
                : [typeof c === 'string' ? into.id : { ...c, capability: into.id }],
          ),
        }
      })
      this.reset(id, s.set, items)
    }
    this.remove(d)
  }

  private list(setId: string, id: string, names: readonly string[]) {
    this.find(id)
    const s = this.sets.get(setId) ?? { set: { items: [] }, items: [], changed: true }
    const wanted = new Map(names.map((n) => [word(n), n.trim()]).filter(([k]) => k) as [string, string][])
    const items: ItemInput[] = []
    for (const it of s.items) {
      const key = word(it.name ?? it.id ?? '')
      const has = !!it.capabilities?.some((c) => target(c) === id)
      const want = wanted.delete(key)
      if (want === has) {
        items.push(it)
        continue
      }
      const capabilities = want
        ? [...(it.capabilities ?? []), id]
        : it.capabilities!.filter((c) => target(c) !== id)
      const bare = Object.keys(it).every((k) => ['id', 'name', 'capabilities', 'color'].includes(k))
      if (capabilities.length || !bare) items.push({ ...it, capabilities })
    }
    const ids = new Set(items.map((it) => it.id))
    for (const name of wanted.values()) {
      let key = slug(name)
      for (let i = 2; ids.has(key); i++) key = slug(name) + '-' + i
      ids.add(key)
      items.push({ id: key, name, capabilities: [id] })
    }
    this.reset(setId, s.set, items)
  }

  private item(setId: string, which: string, values: Readonly<Record<string, unknown>> | null) {
    const s = this.sets.get(setId)
    const at = s?.items.findIndex((it) => (it.id ?? it.name) === which || it.name === which) ?? -1
    if (!s || at < 0)
      throw new ModelError('unknown-item', 'The set ' + setId + ' has no item ' + which, which)
    const items = [...s.items]
    if (!values) items.splice(at, 1)
    else {
      const next = patch(items[at], values)
      if (!next.name) next.name = items[at].name
      const twin = items.findIndex((it, i) => i !== at && word(it.name ?? '') === word(next.name))
      if (twin < 0) items[at] = next
      else {
        const has = new Set(items[twin].capabilities?.map(target))
        items[twin] = {
          ...next,
          ...items[twin],
          name: next.name,
          capabilities: [
            ...(items[twin].capabilities ?? []),
            ...(next.capabilities ?? []).filter((c) => !has.has(target(c))),
          ],
        }
        items.splice(at, 1)
      }
    }
    this.reset(setId, s.set, items)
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
      case 'remove':
        return this.remove(this.find(e.id))
      case 'merge':
        return this.merge(this.find(e.id), this.find(e.into), e.add ?? [])
      case 'link': {
        this.find(e.from)
        this.find(e.to)
        if (e.from === e.to) throw new ModelError('self-link', 'A capability cannot need itself', e.from)
        const at = this.links.findIndex((l) => l.from === e.from && l.to === e.to)
        const next = [...this.links]
        const link = patch(next[at] ?? { from: e.from, to: e.to }, e.values ?? {}, new Set(['from', 'to']))
        if (at < 0) next.push(link)
        else next[at] = link
        return this.relink(next)
      }
      case 'unlink':
        return this.relink(this.links.filter((l) => l.from !== e.from || l.to !== e.to))
      case 'list':
        return this.list(e.set, e.id, e.names)
      case 'item':
        return this.item(e.set, e.item, e.values)
      case 'define': {
        if (!e.values) this.sets.delete(e.set)
        else {
          const { items, ...values } = e.values
          const s = this.sets.get(e.set)
          this.reset(e.set, patch(s?.set ?? { items: [] }, values), [...(items ?? s?.items ?? [])])
        }
        this.setsChanged = true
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
    return {
      ...this.rest,
      ...(Object.keys(this.measures).length ? { measures: this.measures } : {}),
      ...(this.setsChanged
        ? {
            sets: Object.fromEntries(
              [...this.sets].map(([id, s]) => [id, s.changed ? { ...s.set, items: s.items } : s.set]),
            ),
          }
        : model.sets && { sets: model.sets }),
      roots: this.treeChanged ? this.roots.map(out) : rootsOf(model),
      ...(this.linksChanged ? { links: this.links } : model.links && { links: model.links }),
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
