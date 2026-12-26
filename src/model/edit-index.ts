import type { ItemInput, LinkInput, SetInput, StepInput } from './types.js'

// The links and the sets of a model while it changes. Both know where each capability is, so that a change of one
// capability does not read all the others. A model with 20,000 capabilities can get an edit for each of them.

export const word = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')
const target = (c: string | StepInput | null) => (c === null || typeof c === 'string' ? c : c?.capability)

/** Letters and digits with a line between them, for an id that a person can read. */
export const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'capability'

/** Copy an object with new values. An empty value removes the key. */
export function patch<T extends object>(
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

function put<K, V>(map: Map<K, Set<V>>, key: K, value: V) {
  const set = map.get(key)
  if (set) set.add(value)
  else map.set(key, new Set([value]))
}

const ends = new Set(['from', 'to'])
const pair = (l: LinkInput) => l.from + '\n' + l.to

export class LinkEdit {
  /** A link that went away leaves an empty place, so the others keep their number. */
  private readonly all: (LinkInput | null)[]
  private readonly pairs = new Map<string, Set<number>>()
  private readonly at = new Map<string, Set<number>>()
  changed = false

  constructor(links: readonly LinkInput[]) {
    this.all = [...links]
    links.forEach((l, i) => l && this.enter(i, l))
  }
  private enter(i: number, l: LinkInput) {
    this.all[i] = l
    put(this.pairs, pair(l), i)
    put(this.at, l.from, i)
    put(this.at, l.to, i)
  }
  private leave(i: number) {
    const l = this.all[i]!
    this.all[i] = null
    this.changed = true
    this.pairs.get(pair(l))?.delete(i)
    this.at.get(l.from)?.delete(i)
    this.at.get(l.to)?.delete(i)
  }
  /** The first link between two capabilities. */
  private first(l: LinkInput) {
    const all = this.pairs.get(pair(l))
    return all?.size ? Math.min(...all) : -1
  }

  set(from: string, to: string, values: Readonly<Record<string, unknown>> = {}) {
    const i = this.first({ from, to })
    if (i < 0) this.enter(this.all.length, patch({ from, to }, values, ends))
    else this.all[i] = patch(this.all[i]!, values, ends)
    this.changed = true
  }
  cut(from: string, to: string) {
    for (const i of [...(this.pairs.get(pair({ from, to })) ?? [])]) this.leave(i)
  }
  remove(id: string) {
    for (const i of [...(this.at.get(id) ?? [])]) this.leave(i)
  }
  /** The links of `id` go to `into`. Of two equal ones, the first one stays. */
  merge(id: string, into: string) {
    for (const i of [...(this.at.get(id) ?? [])].sort((a, b) => a - b)) {
      const old = this.all[i]!
      const l = { ...old, from: old.from === id ? into : old.from, to: old.to === id ? into : old.to }
      this.leave(i)
      if (l.from === l.to) continue
      const twin = this.first(l)
      if (twin >= 0 && twin < i) continue
      if (twin >= 0) this.leave(twin)
      this.enter(i, l)
    }
  }
  done() {
    return this.all.filter((l) => l !== null)
  }
}

/** An item with its capabilities. One that went away leaves an empty place. */
class Slot {
  readonly places: (string | StepInput | null)[]
  /** How many capabilities it has. */
  left: number
  changed = false
  constructor(
    readonly item: ItemInput,
    readonly order: number,
  ) {
    this.places = [...(item.capabilities ?? [])]
    this.left = this.places.length
  }
  get word() {
    return word(this.item.name ?? this.item.id ?? '')
  }
  /** It is only a name. Without a capability, it says nothing. */
  get bare() {
    return Object.keys(this.item).every((k) => ['id', 'name', 'capabilities', 'color'].includes(k))
  }
  done(): ItemInput {
    return this.changed ? { ...this.item, capabilities: this.places.filter((p) => p !== null) } : this.item
  }
}

export class SetEdit {
  private readonly slots: (Slot | null)[] = []
  /** Where each capability is: its items, and its places in them. */
  private readonly at = new Map<string, Map<Slot, number[]>>()
  private readonly words = new Map<string, Set<Slot>>()
  private readonly ids = new Map<string | undefined, Set<Slot>>()
  private readonly names = new Map<string | undefined, Set<Slot>>()
  /**
   * Items that are only a name and lost their last capability. They go at the end, because a later edit can give them
   * another one, and then they keep their id and their colour.
   */
  private readonly empty = new Set<Slot>()
  changed: boolean

  constructor(
    private readonly set: SetInput,
    items: readonly ItemInput[],
    changed = false,
  ) {
    this.changed = changed
    items.forEach((it, i) => this.enter(it, i))
  }
  private enter(it: ItemInput, order: number) {
    const s = new Slot(it, order)
    this.slots[order] = s
    put(this.words, s.word, s)
    put(this.ids, it.id, s)
    put(this.names, it.name, s)
    s.places.forEach((c, i) => this.note(target(c), s, i))
    return s
  }
  private leave(s: Slot) {
    this.slots[s.order] = null
    this.empty.delete(s)
    this.changed = true
    this.words.get(s.word)?.delete(s)
    this.ids.get(s.item.id)?.delete(s)
    this.names.get(s.item.name)?.delete(s)
    for (const c of s.places) if (c !== null) this.at.get(target(c)!)?.delete(s)
  }
  private note(id: string | null | undefined, s: Slot, i: number) {
    if (typeof id !== 'string') return
    let all = this.at.get(id)
    if (!all) this.at.set(id, (all = new Map()))
    const list = all.get(s)
    if (list) list.push(i)
    else all.set(s, [i])
  }
  /** The first item of some. */
  private first(set: Iterable<Slot> = []) {
    let best: Slot | undefined
    for (const s of set) if (!best || s.order < best.order) best = s
    return best
  }
  /** An item loses a capability. When it was the last one, an item that is only a name goes. */
  private drop(id: string, s: Slot) {
    for (const i of this.at.get(id)!.get(s)!) {
      s.places[i] = null
      s.left--
    }
    this.at.get(id)!.delete(s)
    s.changed = this.changed = true
    if (!s.left && s.bare) this.empty.add(s)
  }

  remove(id: string) {
    for (const s of [...(this.at.get(id)?.keys() ?? [])]) this.drop(id, s)
  }
  /** `into` takes the places of `id`, but not in an item that has both. */
  merge(id: string, into: string) {
    for (const [s, places] of [...(this.at.get(id) ?? [])]) {
      if (!this.at.get(into)?.has(s))
        for (const i of places) {
          const c = s.places[i]
          s.places[i] = typeof c === 'string' ? into : { ...(c as StepInput), capability: into }
          this.note(into, s, i)
        }
      else for (const i of places) ((s.places[i] = null), s.left--)
      this.at.get(id)!.delete(s)
      s.changed = this.changed = true
    }
  }
  /** `to` gets the places of `id` too, with the values of each one, but not in an item that it has already. */
  copy(id: string, to: string) {
    for (const [s, places] of [...(this.at.get(id) ?? [])]) {
      if (this.at.get(to)?.has(s)) continue
      for (const i of [...places]) {
        const c = s.places[i]
        this.note(
          to,
          s,
          s.places.push(typeof c === 'string' ? to : { ...(c as StepInput), capability: to }) - 1,
        )
        s.left++
      }
      s.changed = this.changed = true
    }
  }
  /** Give a capability these items, and no others. */
  list(id: string, names: readonly string[]) {
    this.changed = true
    const wanted = new Map(names.map((n) => [word(n), n.trim()] as const).filter(([k]) => k))
    const keep = new Set<Slot>()
    const has = this.at.get(id)
    for (const key of [...wanted.keys()]) {
      // Of two items with the same name, the one that the capability has already stays.
      const all = [...(this.words.get(key) ?? [])]
      const own = all.filter((s) => has?.has(s))
      const other = own.length ? undefined : this.first(all)
      for (const s of other ? [other] : own) keep.add(s)
      if (all.length) wanted.delete(key)
    }
    for (const s of [...(this.at.get(id)?.keys() ?? [])]) if (!keep.has(s)) this.drop(id, s)
    for (const s of keep)
      if (!this.at.get(id)?.has(s)) {
        this.note(id, s, s.places.push(id) - 1)
        s.left++
        s.changed = true
        this.empty.delete(s)
      }
    for (const name of wanted.values()) {
      let key = slug(name)
      for (let i = 2; this.ids.get(key)?.size; i++) key = slug(name) + '-' + i
      this.enter({ id: key, name, capabilities: [id] }, this.slots.length)
    }
  }
  /** Change an item, or remove it. A new name that another item has makes one item of two, but not with `apart`. */
  item(
    which: string,
    values: Readonly<Record<string, unknown>> | null,
    { apart, named }: { apart?: boolean; named?: boolean } = {},
  ) {
    // An id is exact. The name of one item can be the id of another one.
    const by = named ? [this.names, this.ids] : [this.ids, this.names]
    const s = this.first(by[0].get(which)) ?? this.first(by[1].get(which))
    if (!s) return false
    const old = s.done()
    const gone = this.empty.has(s)
    this.leave(s)
    if (!values) return true
    const next = patch(old, values)
    if (!next.name) next.name = old.name
    const twin = !apart && values.name ? this.first(this.words.get(word(next.name))) : undefined
    if (!twin || this.empty.has(twin)) {
      if (twin) this.leave(twin)
      const slot = this.enter(next, s.order)
      if (gone && slot.bare) this.empty.add(slot)
      return true
    }
    const other = twin.done()
    const has = new Set(other.capabilities?.map(target))
    this.leave(twin)
    const more = (next.capabilities ?? []).filter((c) => !has.has(target(c)))
    this.enter(
      { ...next, ...other, name: next.name, capabilities: [...(other.capabilities ?? []), ...more] },
      twin.order,
    )
    return true
  }
  /** The same set with other settings, such as its label. */
  with(values: Partial<SetInput>) {
    const { items, ...rest } = values
    return new SetEdit(patch(this.set, rest), items ?? this.items(), true)
  }
  private items() {
    return this.slots.flatMap((s) => (s && !this.empty.has(s) ? [s.done()] : []))
  }
  done(): SetInput {
    return this.changed ? { ...this.set, items: this.items() } : this.set
  }
}
