import { applyEdits, createAtlas, modelCount, withIds } from '@trohde/capviz'
import type { Atlas, Edit, ModelInput, ReadingPlan } from '@trohde/capviz'
import { dateOf, today } from './dates.js'
import { isObject } from './file-format.js'
import { samples } from './samples.js'
import {
  page,
  cards,
  dayOf,
  dropVersions,
  isFull,
  late,
  idInFile,
  newId,
  pack,
  same,
  store,
  takeOld,
  tooMany,
  unpack,
  versionsOf,
  withRoom,
} from './store.js'
import type { Card, Common, Late, News, Version } from './store.js'

/** Why the model on the screen is another one than before. */
export type Reason = 'open' | 'edit' | 'undo' | 'redo' | 'update' | 'restore' | 'compare'
export interface Change {
  reason: Reason
  /** What the user did: `Rename Pricing`. */
  label: string
  /** The model before the change. It is null when another model opened. */
  before: Atlas | null
}
interface Step {
  label: string
  /** The model before the step. A model shares all that is the same with the next one, so this is small. */
  model: ModelInput
  at: number
  /** Steps with the same key within some seconds are one step, such as the letters of one name. */
  key?: string
  /** What stands beside the model, before and after the step. Only when the step changed it. */
  facts?: { before: Card['extra']; after: Card['extra'] }
}
/** How far an undo goes back. */
const most = 200
/** A change of this size keeps a version first. */
const large = { edits: 20, capabilities: 10 }

// Two states of one model -------------------------------------------------------------------------

/** One thing that both sides changed. The texts are for the user. */
export interface Conflict {
  name: string
  mine: string
  theirs: string
}
export interface Merged {
  /** Both changes together, with my value for each conflict. Null: the two cannot become one. */
  model: ModelInput | null
  conflicts: readonly Conflict[]
}
/**
 * Put the changes of two sides together. `base` is the last state that both sides had. Without it, nobody knows who
 * changed what.
 */
export type Merge = (base: ModelInput | null, mine: ModelInput, theirs: ModelInput) => Merged

/** One side changed: take that side. Both changed: the user must choose. */
export const safeMerge: Merge = (base, mine, theirs) => {
  if (same(mine, theirs) || (base && same(base, theirs))) return { model: mine, conflicts: [] }
  if (base && same(base, mine)) return { model: theirs, conflicts: [] }
  return { model: null, conflicts: [] }
}

/** The same for the other data, such as a deck. The keys in `both` are different on the two sides. */
export function mergeExtra(
  base: Card['extra'],
  mine: Card['extra'],
  theirs: Card['extra'],
): { extra: Record<string, unknown>; both: string[] } {
  const extra: Record<string, unknown> = {}
  const both: string[] = []
  const ofPicture = 'headlines'
  for (const key of new Set([...Object.keys(mine ?? {}), ...Object.keys(theirs ?? {})])) {
    const [b, m, t] = [base?.[key], mine?.[key], theirs?.[key]]
    const takes = same(m, t) || same(b, t) ? m : same(b, m) ? t : m
    if (takes !== undefined) extra[key] = takes
    // Each picture has its own headline, so two sides can both have a new one.
    if (key === ofPicture && isObject(m) && isObject(t)) {
      extra[key] = mergeExtra(isObject(b) ? b : {}, m, t).extra
      continue
    }
    if (!same(m, t) && !same(b, t) && !same(b, m)) both.push(key)
  }
  return { extra, both }
}

/** What belongs to a state of a model, and is not in the model itself. */
export type Facts = Pick<Card, 'extra' | 'plan'>
const planKey = '~plan'
/** The facts as one list, so that two sides can join them, and the same facts again. */
export const together = ({ extra, plan }: Facts): Card['extra'] => ({
  ...extra,
  ...(plan && { [planKey]: plan }),
})
export function apart(all: Card['extra']): Facts {
  const { [planKey]: plan, ...rest } = all ?? {}
  return {
    extra: Object.keys(rest).length ? rest : undefined,
    plan: isObject(plan) ? (plan as unknown as ReadingPlan) : undefined,
  }
}
/** The same facts, in any order. */
export function sameFacts(a: Facts, b: Facts): boolean {
  const [x, y] = [together(a) ?? {}, together(b) ?? {}]
  return Object.keys({ ...x, ...y }).every((k) => same(x[k], y[k]))
}
/** The facts of a version. They are complete. Null: the version has only the model. */
export const factsOf = (v: Version): Facts | null => (v.extra ? apart(together(v)) : null)

/** Both sides changed the model, and the user must say what stays. */
export interface Dispute {
  /** The other side: a file with this name, or another tab. */
  file: string | null
  mine: ModelInput
  theirs: ModelInput
  base: ModelInput | null
  merged: Merged
}
/** `both`: the merged model. `later`: the user did not choose yet. */
export type Choice = 'mine' | 'theirs' | 'both' | 'later'

/** The sizes that are known: the number of names at all levels, and the words for the user. A model never changes. */
const sizes = new WeakMap<ModelInput, { count: number; words: string }>()
export function sizeOf(m: ModelInput, root?: boolean, atlas?: Atlas) {
  let size = sizes.get(m)
  if (!size) {
    const a = atlas ?? createAtlas(m, { root })
    sizes.set(m, (size = { count: a.full.total, words: modelCount(a) }))
  }
  return size
}
const pureName = (s: string) => s.trim().replace(/\s+/g, ' ')

/** A model with a change that the browser did not store. It stays in this page until there is room. */
interface Held {
  card: Card
  model: ModelInput
  past: Step[]
  future: Step[]
  common: Common
}
/** The model and the view that were on the screen last. */
const place = 'capviz-atlas-place'
function lastPlace(): { id: string; last?: string } | null {
  try {
    return JSON.parse(localStorage.getItem(place) ?? 'null') as { id: string; last?: string } | null
  } catch {
    return null
  }
}

/** There is no model with this id. `card`: it is in the bin. */
export class Missing extends Error {
  constructor(readonly card: Card | null) {
    super(card ? card.name + ' is in the bin' : 'This model is not in this browser')
  }
}

/**
 * The model on the screen, and all that happens to it. Each part of Atlas changes the model only here. So each
 * change has an undo, and Atlas stores it.
 */
export class Work {
  /** The id of a sample, or of a model of the user. */
  id = samples[0].id
  /** Null for a sample. */
  card: Card | null = null
  model!: ModelInput
  atlas!: Atlas
  /** `later`: a change waits for the store. `failed`: the browser refused the last one. */
  state: 'saved' | 'later' | 'failed' = 'saved'
  /** This number goes up with each change of the versions. */
  turn = 0
  /** Why the model on the screen has a new id: it is a copy of a sample, or another tab deleted the first one. */
  adopted: 'sample' | 'deleted' | null = null
  /** Another tab deleted this model for ever, so it is only on this page. */
  lost = false
  /** How two changed states become one. Another part can put a better way here. */
  merge: Merge = safeMerge
  /** Ask the user which state stays. */
  choose: (d: Dispute) => Promise<Choice> = async () => 'mine'
  private past: Step[] = []
  private future: Step[] = []
  private readonly listeners = new Set<(c: Change) => void>()
  private readonly watchers = new Set<() => void>()
  private timer = 0
  private writing: Promise<unknown> = Promise.resolve()
  private waiting: 'model' | 'card' | null = null
  /** The last words of a page that closed, until the store has them. */
  private words: Late | null = null
  /** The other models with a change that the browser did not store. */
  private readonly held = new Map<string, Held>()
  /** What Atlas did to get room in a full browser, for the user. */
  room: string | null = null
  private cut = 0
  /** The browser refused the last change because it has no more room. */
  full = false
  /** The number of models that the user wanted to open. Only the last one opens. */
  private opening = 0
  /** When the oldest change that waits came. */
  private since = 0
  private rescued: Promise<void> | null = null
  /** The last state that the store and this tab both had. */
  private common: Common = null
  /** The last state that is also a version. */
  private kept: ModelInput | null = null
  private keeping: Promise<unknown> = Promise.resolve()
  private earlier: { version: Version; model: ModelInput } | null = null

  constructor() {
    addEventListener('pagehide', () => this.hurry())
    document.addEventListener(
      'visibilitychange',
      () => document.visibilityState === 'hidden' && this.hurry(),
    )
    // The browser asks the user, because a change would go away with the page.
    addEventListener('beforeunload', (e) => {
      const only = this.state === 'failed' || (this.state === 'later' && !store.lasting)
      if (this.held.size || store.loose || (this.card && only)) e.preventDefault()
    })
    store.hear((news) => void this.hear(news))
  }

  /** Hear about each change of the model. */
  on(f: (c: Change) => void) {
    this.listeners.add(f)
  }
  /** Hear when the store is ready with the last change, and when the card is another one. */
  watch(f: () => void) {
    this.watchers.add(f)
  }
  private tell() {
    for (const f of this.watchers) f()
  }
  get name() {
    return this.card?.name ?? samples.find((s) => s.id === this.id)?.name ?? this.atlas?.name ?? ''
  }

  // Open and make ----------------------------------------------------------------------------------

  /** The model that the home page or an old Atlas handed over. */
  private handed: string | undefined
  /** The new id of a model that another tab deleted. A page that closed too fast still has the old one in its address. */
  private readonly renewed = new Map<string, string>()
  /** What Atlas has to do one time before it looks for a model. */
  private ready() {
    return (this.rescued ??= (async () => {
      this.handed = await takeOld((m) => sizeOf(m).words)
      // The first change of a sample can come just before the page closes. Then only its last words know the model.
      for (const { by, card, model } of late.all()) {
        if (!model || (await store.get('cards', card.id))) continue
        this.held.set(card.id, { card, model, past: [], future: [], common: null })
        late.drop(card.id, by)
      }
      await this.release()
    })().catch(() => {}))
  }
  /** The models of the user, also the ones that are only in this page. The last changed one is the first. */
  async list(): Promise<Card[]> {
    await this.ready()
    const here = new Map((await cards().catch(() => [])).map((c) => [c.id, c]))
    for (const { card } of [...this.held.values(), this])
      if (card && !card.gone) here.set(card.id, card)
      else if (card) here.delete(card.id)
    return [...here.values()].sort((a, b) => b.changed - a.changed)
  }
  /** The id when there is a model with it. The id `own` is the model that the home page hands over. */
  async find(id: string): Promise<string | null> {
    await this.ready()
    if (samples.some((s) => s.id === id) || this.held.has(id)) return id
    // The home page hands over a model with this name. In a link of another person, it is not a model of this user.
    if (id === 'own') return this.handed ?? null
    const next = this.renewed.get(id)
    if (next) return next
    const card = await store.get<Card>('cards', id)
    return card && !card.gone ? id : null
  }
  /** The model of the user that was open the last time. */
  async latest(): Promise<Card | null> {
    const seen = (c: Card) => c.opened ?? c.changed
    const list = (await this.list()).sort((a, b) => seen(b) - seen(a))
    const here = lastPlace()
    const card = list.find((c) => c.id === here?.id)
    return card ? { ...card, last: here?.last ?? card.last } : (list[0] ?? null)
  }

  /**
   * Open a model, or throw `Missing` when it is not here. The answer is false when the user went on to another one
   * before this one was here.
   */
  async open(id: string): Promise<boolean> {
    const turn = ++this.opening
    try {
      await this.flush()
      const held = this.held.get(id)
      const sample = samples.some((s) => s.id === id)
      const found = held || sample ? null : await this.last(id)
      const card = held?.card ?? found?.card ?? null
      const model = held?.model ?? (sample ? await loadSample(id) : found?.model)
      if (!model || card?.gone) throw new Missing(card)
      const earlier = card?.against ? await this.version(card.against) : null
      // A change of the old model during this time must not go away.
      await this.empty()
      if (turn !== this.opening) return false
      this.leave()
      this.earlier = earlier
      this.show(id, card, model, held)
      if (found?.words) {
        // Another tab changed the model after the last words of a page. They come together as in two open tabs.
        this.common = found.words.base ?? null
        this.words = found.words
      }
      if (held || found?.words) void this.retry()
      if (card) this.memo({ opened: Date.now() })
      return true
    } catch (error) {
      if (turn !== this.opening) return false
      throw error
    }
  }
  /** The user is back at the open model before another one was here. */
  stay() {
    this.opening++
  }
  /** Store all changes that wait. A change that the browser refuses stays. */
  private async empty() {
    do await this.flush()
    while (this.waiting && this.state !== 'failed')
  }
  /** Another model opens. A change that is not in the store stays in this page. */
  private leave() {
    const { id, card, model, past, future, common } = this
    if (card && this.waiting === 'model') this.held.set(id, { card, model, past, future, common })
  }
  /** The names of the models with changes that the browser did not store. */
  get unsaved(): { id: string; name: string }[] {
    const all = [...this.held.values()].map(({ card }) => ({ id: card.id, name: card.name }))
    return this.card && this.state === 'failed' ? [{ id: this.id, name: this.name }, ...all] : all
  }
  /** Store the other models that wait for room. */
  private async release() {
    for (const [id, h] of this.held) {
      const { model } = h
      const other = await this.fit(() => store.save(h.card, [['models', id, model]])).catch((error) => {
        this.full = isFull(error)
        return h.card
      })
      if (other === 'gone' && this.held.get(id) === h) {
        await this.renew(h.card)
        // This list has it next, as a new model.
        if (this.held.get(id) === h && this.held.delete(id)) this.held.set(h.card.id, h)
        continue
      }
      // After a change of another tab, the user has to look, so it waits until he opens the model.
      if (other || this.held.get(id) !== h || h.model !== model) continue
      this.held.delete(id)
      this.forget(id)
      store.tell({ what: 'model', id, rev: h.card.rev })
    }
  }

  private show(id: string, card: Card | null, model: ModelInput, held?: Held) {
    const ready = withIds(model)
    const atlas = this.build(ready, card)
    this.held.delete(id)
    const { past = [], future = [], common = { model: ready, extra: together(card ?? {}) } } = held ?? {}
    Object.assign(this, { id, card, model: ready, atlas, past, future, common, state: 'saved' })
    Object.assign(this, { waiting: null, adopted: null, lost: false, kept: null })
    this.say({ reason: 'open', label: '', before: null })
  }

  /** The atlas of the model, with the version that the user compares it with. */
  private build(model: ModelInput, card = this.card) {
    return this.atlasOf(this.earlier ? { ...model, baseline: this.earlier.model } : model, card)
  }
  /** The atlas of another state of this model, such as a version. */
  atlasOf(model: ModelInput, card = this.card) {
    // The dates in a model that a person makes here count from today. A sample has a date of its own.
    return createAtlas(model, { ...(card?.root && { root: true }), ...(card && { now: today() }) })
  }

  /** Keep a new model of the user, with its first version. It does not open. */
  async add(
    input: ModelInput,
    about: Partial<
      Pick<Card, 'id' | 'name' | 'origin' | 'plan' | 'extra' | 'made' | 'changed' | 'root' | 'dropped'>
    > = {},
    versions: readonly (readonly [version: Version, body: unknown])[] = [],
  ): Promise<{ card: Card; model: ModelInput }> {
    // A file of Atlas has its own data beside the model.
    const { atlas: _, name: __, ...rest } = withIds(input)
    const now = Date.now()
    const name = about.name || input.name || 'My model'
    const model: ModelInput = { name, ...rest }
    const { count, words } = sizeOf(model, about.root)
    const card: Card = {
      id: newId('m'),
      made: now,
      changed: now,
      ...about,
      size: words,
      name,
    }
    const first: Version = {
      id: newId('v'),
      model: card.id,
      at: now,
      name: 'First version',
      why: 'import',
      count,
      asOf: dateOf(model.asOf),
    }
    const all = versions.length ? versions : [[first, await pack(model)] as const]
    await this.fit(() =>
      store.put([
        ['cards', card.id, card],
        ['models', card.id, model],
        ...all.flatMap(([v, body]) => [['versions', v.id, v] as const, ['bodies', v.id, body] as const]),
      ]),
    )
    store.tell({ what: 'model', id: card.id, rev: card.rev })
    return { card, model }
  }

  /** Keep a new model of the user, with its first version, and open it. */
  async create(
    input: ModelInput,
    about: Partial<Pick<Card, 'name' | 'origin' | 'plan' | 'extra' | 'root'>> = {},
  ): Promise<string> {
    const { card, model } = await this.add(input, about)
    this.opening++
    await this.empty()
    this.leave()
    this.earlier = null
    this.show(card.id, card, model)
    this.kept = this.model
    this.memo({ opened: Date.now() })
    return card.id
  }

  // Change ------------------------------------------------------------------------------------------

  /**
   * Change the model. An edit that is not possible throws a `ModelError`, and then nothing happens. With a `key`,
   * the changes that follow each other in some seconds are one step for the undo.
   */
  edit(edits: readonly Edit[], label: string, key?: string) {
    if (edits.length) this.next(applyEdits(this.model, edits), label, 'edit', key, edits.length)
  }

  /** Put another model in this place, for example after an update. It has an undo too. */
  set(input: ModelInput, label: string, reason: Reason = 'edit', key?: string) {
    this.next(input, label, reason, key, 0)
  }

  private next(input: ModelInput, label: string, reason: Reason, key: string | undefined, edits: number) {
    const model = withIds(input)
    const atlas = this.build(model)
    const step = Math.abs(atlas.full.total - this.atlas.full.total)
    // The first change of a sample keeps the sample as a version, large or not.
    if (this.card && (reason === 'update' || edits >= large.edits || step >= large.capabilities))
      this.guard('Before: ' + label)
    const last = this.past.at(-1)
    const now = Date.now()
    if (key && last?.key === key && !this.future.length && now - last.at < 4000) last.at = now
    else this.past.push({ label, model: this.model, at: now, key })
    if (this.past.length > most) this.past.shift()
    this.future = []
    this.put(model, atlas, reason, label)
  }

  get undoes() {
    return this.past.at(-1)?.label ?? null
  }
  get redoes() {
    return this.future.at(-1)?.label ?? null
  }
  undo() {
    this.step(this.past, this.future, 'undo')
  }
  redo() {
    this.step(this.future, this.past, 'redo')
  }
  private step(from: Step[], to: Step[], reason: Reason) {
    const s = from.pop()
    if (!s) return
    const { card } = this
    const back: Step = { label: s.label, model: this.model, at: 0 }
    if (s.facts && card) {
      const now = together(card)
      // What the user changed after this step stays.
      Object.assign(card, apart(mergeExtra(s.facts.after, now, s.facts.before).extra))
      back.facts = { before: now, after: together(card) }
    }
    to.push(back)
    this.put(s.model, this.build(s.model), reason, s.label)
  }

  private put(model: ModelInput, atlas: Atlas, reason: Reason, label: string) {
    const { atlas: before, card } = this
    const now = Date.now()
    const first = !card
    if (first) this.adopt()
    // The first change of a day keeps the state of the last day.
    else if (dayOf(card!.changed) < dayOf(now)) this.guard('End of the day', card!.changed)
    this.model = model
    this.atlas = atlas
    Object.assign(this.card!, { size: sizeOf(model, false, atlas).words, changed: now })
    if (model.name) this.card!.name = model.name
    delete this.card!.gone
    // The first change makes a new model. The store must know it before the page can close.
    this.later('model', first ? 0 : undefined)
    this.say({ reason, label, before })
  }

  /** The first change of a sample makes a copy that belongs to the user. */
  private adopt() {
    const now = Date.now()
    const sample = samples.find((s) => s.id === this.id)
    this.id = newId('m')
    this.adopted = 'sample'
    this.common = null
    this.card = {
      id: this.id,
      name: this.model.name ?? sample?.name ?? 'My model',
      made: now,
      changed: now,
      opened: now,
      size: sizeOf(this.model, false, this.atlas).words,
      origin: { sample: sample?.name, at: now },
    }
    this.guard('The sample', now, 'import')
  }

  private say(c: Change) {
    for (const f of this.listeners) f(c)
    this.tell()
  }

  // Store -------------------------------------------------------------------------------------------

  /** Change what Atlas knows about the model, such as its name or its last view. A sample has no card. */
  note(values: Partial<Card>) {
    if (!this.card) return
    Object.assign(this.card, values)
    this.later('model')
    this.tell()
  }
  /** The same for a fact that only this browser needs, such as the last view. It does not store the model again. */
  memo(values: Partial<Card>) {
    if (!this.card) return
    Object.assign(this.card, values)
    this.later('card')
    try {
      // A page that closes has no time for the store, but this is ready at once.
      localStorage.setItem(place, JSON.stringify({ id: this.id, last: this.card.last }))
    } catch {
      // The browser refuses. The card has the same facts.
    }
  }

  /** Data of other parts of Atlas that belongs to this model. A sample keeps it until another model opens. */
  readonly extra = {
    get: <T>(key: string): T | undefined => this.card?.extra?.[key] as T | undefined,
    set: (key: string, value: unknown) => {
      if (!this.card) this.adopt()
      this.note({ extra: { ...this.card!.extra, [key]: value }, changed: Date.now() })
    },
  }

  /** Versions that the user removed, here or on another computer. An older file must not bring them back. */
  async keepDropped(id: string, versions: readonly string[]) {
    const more = (card: Card) => [...new Set([...(card.dropped ?? []), ...versions])]
    if (id === this.id && this.card) this.memo({ dropped: more(this.card) })
    else
      await this.other(id, (card) => {
        card.dropped = more(card)
        return null
      })
  }

  /** Store soon: half a second after the last change, but at least each two seconds during work. */
  private later(what: 'model' | 'card', ms = 500) {
    if (what === 'model') this.state = 'later'
    // After a failure, each next change is a new try for the model too.
    this.waiting = what === 'model' || this.state === 'failed' ? 'model' : (this.waiting ?? what)
    this.since ||= performance.now()
    clearTimeout(this.timer)
    const left = Math.max(0, Math.min(ms, this.since + 2000 - performance.now()))
    this.timer = window.setTimeout(() => void this.flush(), left)
  }

  /** Store the last change now. */
  flush(): Promise<void> {
    clearTimeout(this.timer)
    this.since = 0
    if (this.waiting && this.card) {
      const job = { card: this.card, model: this.waiting === 'model' ? this.model : null }
      this.waiting = null
      this.writing = this.writing.then(() => this.write(job.card, job.model))
    }
    return this.writing.then(() => {})
  }
  /** Try again to store the models, for example after the user made room. */
  async retry() {
    if (this.card) this.later('model')
    await this.flush()
    if (this.held.size) {
      await this.release()
      this.tell()
    }
  }
  /** The user read what Atlas did to get room. */
  read() {
    this.cut = 0
    this.room = null
    this.tell()
  }
  /** Write, also when the browser is full. The user hears what went away for it. */
  private fit<T>(write: () => Promise<T>): Promise<T> {
    return withRoom(write, (n) => {
      this.cut += n
      this.room =
        'This browser has no more room. To store your work, Atlas removed ' +
        (this.cut === 1 ? 'one version' : this.cut.toLocaleString('en-GB') + ' versions') +
        ' that it kept by itself, the oldest first.'
      this.turn++
    })
  }

  private async write(card: Card, model: ModelInput | null): Promise<void> {
    const extra = together(card)
    try {
      const other = await this.fit(() => store.save(card, model ? [['models', card.id, model]] : []))
      if (other === 'gone') {
        // Without a change of the model, nothing comes back. The user reads what happened.
        if (!model) {
          if (this.card === card) this.lost = true
          return this.tell()
        }
        await this.renew(card)
        return await this.write(card, model)
      }
      if (other) return await this.meet(card, model, other)
      if (!this.waiting || this.card !== card) this.forget(card.id)
      if (model && this.card === card) this.common = { model, extra }
      if (model) store.tell({ what: 'model', id: card.id, rev: card.rev })
      if (model && this.waiting !== 'model' && this.card === card) this.state = 'saved'
      if (model && this.held.size) await this.release()
    } catch (error) {
      this.full = isFull(error)
      // The change waits for the next try, and it stays in this page when another model opens.
      if (model && this.card === card) Object.assign(this, { state: 'failed', waiting: 'model' })
    }
    if (model) this.tell()
  }

  /**
   * Another tab deleted this model for ever, and then the user changed it here. The change must not go away, and the
   * deleted model must not come back without a word. So it is a new model from now on.
   */
  private async renew(card: Card) {
    const { id } = card
    const now = this.card === card
    this.forget(id)
    const next = newId('m')
    this.renewed.set(id, next)
    Object.assign(card, { id: next, made: Date.now(), dropped: undefined, against: undefined })
    Object.assign(card, { rev: undefined, wrote: undefined })
    if (now) Object.assign(this, { id: card.id, common: null, lost: false, adopted: 'deleted' })
    // The versions from the time after the deletion belong to the new model.
    await this.keeping
    const own = await versionsOf(id)
    if (own.length) await store.put(own.map((v) => ['versions', v.id, { ...v, model: card.id }] as const))
    if (now && this.card === card && this.earlier) await this.compareWith(null)
    this.news(card.id)
  }

  /** The store has all of this model, so the last words about it can go. */
  private forget(id: string) {
    late.drop(id, page)
    if (this.words?.card.id !== id) return
    late.drop(id, this.words.by)
    this.words = null
  }
  /** The page can close now, and then there is no time to look what another tab did. */
  private hurry() {
    const { card, model, common: base } = this
    if ((this.waiting || this.state === 'later') && card)
      late.put({ by: page, card, ...(this.state !== 'saved' && { model, base }) })
    for (const h of this.held.values()) late.put({ by: page, card: h.card, model: h.model, base: h.common })
    void this.flush()
  }
  /**
   * The last state of a model of the user, with what a page left when it closed too fast. `words`: the store does not
   * have them, because another tab wrote the model after that page read it, or because the browser is full.
   */
  private async last(id: string): Promise<{ card: Card | null; model?: ModelInput; words?: Late }> {
    for (let turn = 0; ; turn++) {
      const found = await store.together([
        ['cards', id],
        ['models', id],
      ])
      const [card, model] = found as [Card?, ModelInput?]
      const [words] = late.all(id)
      if (!card || !model || !words || turn > 5) return { card: card ?? null, model }
      // The last write of the same page can end after its last words. They are the newer ones. A write of another tab
      // that has only a new card, such as its last view, does not make them old.
      const { rev, wrote } = card
      const own = words.card.wrote?.rev === wrote?.rev || words.by === wrote?.by
      if (!own && words.model && !same(words.model, model))
        return { card: words.card, model: words.model, words }
      const next = own ? { ...words.card, rev, wrote } : card
      const body = (own && words.model) || model
      try {
        // The page that closes can still write. Then look again.
        if (await store.save(next, [['models', id, body]])) continue
      } catch {
        return { card: next, model: body, words: { ...words, base: { model, extra: together(card) } } }
      }
      late.drop(id, words.by)
      store.tell({ what: 'model', id, rev: next.rev })
    }
  }

  // Other tabs --------------------------------------------------------------------------------------

  private async hear(news: News) {
    if (news.id !== this.id || !this.card) return
    if (news.what !== 'model') return this.tell()
    if (news.rev === this.card.rev || this.waiting === 'model') return
    // Without a change here, the state of the other tab is the right one.
    this.writing = this.writing.then(async () => {
      const [card, model] = await this.stored(news.id)
      if (!card && this.id === news.id && this.card?.rev && !this.lost) {
        this.lost = true
        this.tell()
      }
      if (card && model && !card.gone && this.id === card.id && !this.waiting)
        this.take(model, card, 'Change from another tab', false)
    })
  }
  /** The card and the model, also when the browser did not store them. */
  async stored(id: string): Promise<[Card | undefined, ModelInput | undefined]> {
    const held = this.held.get(id)
    if (held) return [held.card, held.model]
    return Promise.all([store.get<Card>('cards', id), store.get<ModelInput>('models', id)])
  }

  /** Another tab wrote this model after the last look of this tab. */
  private async meet(card: Card, model: ModelInput | null, other: Card): Promise<void> {
    const theirs = await store.get<ModelInput>('models', card.id)
    // A version that one of the tabs removed stays away.
    const dropped = [...new Set([...(card.dropped ?? []), ...(other.dropped ?? [])])]
    Object.assign(card, { rev: other.rev, wrote: other.wrote, dropped })
    // A change that came during this look, such as a new slide, goes the long way: both sides come together.
    if (!model && same(theirs, this.model) && !(this.card === card && this.waiting === 'model')) {
      // Only the cards are different. The view is a fact of this tab, and all other facts are the newer ones.
      const { last, opened, against } = card
      Object.assign(card, other, { last, opened, against, dropped })
      if (this.card === card) {
        this.common = { model: this.model, extra: together(other) }
        // The other facts, such as the deck, are on the screen too.
        this.tell()
      }
      return this.write(card, null)
    }
    if (this.card !== card || !theirs) {
      // The user already went to another model, so nobody can choose. The other state stays as a version.
      if (model && theirs && !same(model, theirs))
        await this.record(card.id, 'Changes from another tab', 'update', theirs)
      return this.write(card, model)
    }
    const mine = this.model
    const { merged, extra, both } = this.join(
      this.common,
      { model: mine, extra: together(card) },
      { model: theirs, extra: together(other) },
    )
    this.common = { model: theirs, extra: together(other) }
    if (merged.model && !merged.conflicts.length && !both.length) {
      if (same(merged.model, mine)) return this.note(apart(extra))
      const changed = !same(merged.model, theirs)
      this.take(merged.model, { ...other, ...apart(extra), dropped }, 'Change from another tab', changed)
      return
    }
    await this.settle({ file: null, mine, theirs, base: null, merged }, apart(extra), other)
  }
  /** Both sides together, without a question. */
  join(
    base: { model: ModelInput; extra: Card['extra'] } | null,
    mine: { model: ModelInput; extra: Card['extra'] },
    theirs: { model: ModelInput; extra: Card['extra'] },
  ) {
    const merged = this.merge(base?.model ?? null, mine.model, theirs.model)
    return { merged, ...mergeExtra(base?.extra, mine.extra, theirs.extra) }
  }

  /**
   * Keep both states as versions, and ask the user which one stays. `both` and `theirs` have what belongs to a state
   * and is not in its model.
   */
  async settle(d: Dispute, both: Facts, theirs: Facts): Promise<Choice> {
    const from = d.file ? 'the file' : 'the other tab'
    const id = this.id
    await this.once('My state, before ' + from, d.mine, this.card ?? {})
    await this.once('The state in ' + from, d.theirs, theirs)
    const choice = await this.choose(d)
    if (this.id !== id) return 'later'
    // A change from the moment before the question is not in the version yet.
    if (this.model !== d.mine && choice !== 'mine' && choice !== 'later') this.guard('Before: ' + from)
    const { extra, plan } = choice === 'theirs' ? theirs : both
    if (choice === 'theirs') this.take(d.theirs, { extra, plan }, 'Take the state in ' + from, true)
    if (choice === 'both' && d.merged.model)
      this.take(d.merged.model, { extra, plan }, 'Put both states together', true)
    // The user can change more while the question is open. All of that is his own state.
    if (choice === 'mine' || (choice === 'later' && !d.file)) this.note({})
    return choice
  }
  /** Keep a state with its facts as a version, but not two times the same one. */
  async once(name: string, model: ModelInput, facts: Facts, id = this.id) {
    for (const v of (await this.versions(id)).slice(0, 4))
      if (v.why === 'update' && v.extra && sameFacts(v, facts))
        if (same(await this.body(v.id), model)) return v
    return this.record(id, name, 'update', model, undefined, Date.now(), facts)
  }

  /**
   * Show what another tab or another person did to the open model. It has an undo. `save` is false when the store
   * has it already.
   */
  take(input: ModelInput, card: Facts & Partial<Card>, label: string, save: boolean) {
    if (!this.card) return
    const model = withIds(input)
    const { extra, plan, origin, dropped, rev, wrote } = card
    const facts = together(this.card)
    // The facts of a state are complete, so what is not in them is gone.
    const about = { extra, plan, ...(origin && { origin }), ...(dropped && { dropped }) }
    Object.assign(this.card, about, rev !== undefined && { rev, wrote })
    if (!same(model, this.model)) {
      const atlas = this.build(model)
      if (Math.abs(atlas.full.total - this.atlas.full.total) >= large.capabilities)
        this.guard('Before: ' + label)
      this.past.push({ label, model: this.model, at: Date.now() })
      this.beside(facts)
      this.future = []
      this.put(model, atlas, 'update', label)
    } else this.tell()
    if (save) return this.later('model')
    clearTimeout(this.timer)
    this.since = 0
    this.waiting = null
    this.state = 'saved'
    this.common = { model, extra: together(this.card) }
    this.card.changed = card.changed ?? this.card.changed
    this.tell()
  }

  /** The last step also changed what stands beside the model. `before` is how that was. */
  private beside(before: Card['extra']) {
    const after = together(this.card ?? {})
    if (!sameFacts(apart(before), apart(after))) this.past.at(-1)!.facts = { before, after }
  }

  // Versions ----------------------------------------------------------------------------------------

  /** Keep the model as it is now. With `facts`, the version also has what stands beside the model. */
  async keep(
    name: string,
    why: Version['why'] = 'named',
    model = this.model,
    note?: string,
    facts?: Facts,
  ) {
    if (!this.card) this.adopt()
    this.later('model')
    await this.flush()
    const v = await this.record(this.id, name, why, model, note, Date.now(), facts)
    if (model === this.model) this.kept = model
    this.tell()
    return v
  }

  private async record(
    id: string,
    name: string,
    why: Version['why'],
    model: ModelInput,
    note?: string,
    at = Date.now(),
    facts?: Facts,
  ) {
    const v: Version = {
      id: newId('v'),
      model: id,
      at,
      name,
      why,
      count: sizeOf(model, this.card?.root).count,
      asOf: dateOf(model.asOf),
      note,
    }
    if (facts) Object.assign(v, { extra: facts.extra ?? {} }, facts.plan && { plan: facts.plan })
    const body = await pack(model)
    await this.fit(() =>
      store.put([
        ['versions', v.id, v],
        ['bodies', v.id, body],
      ]),
    )
    this.news(id)
    return v
  }

  /** The versions changed. */
  private news(id: string) {
    this.turn++
    store.tell({ what: 'versions', id })
  }

  /** Keep a version by itself, before the model changes. It does not wait, because a model never changes in place. */
  private guard(name: string, at = Date.now(), why: Version['why'] = 'auto') {
    const { model, id } = this
    if (this.kept === model) return
    this.kept = model
    this.keeping = this.keeping
      .then(async () => {
        const list = await versionsOf(id)
        // Nothing changed after the last version.
        if (list[0] && same(await this.body(list[0].id), model)) return
        await this.record(id, name, why, model, undefined, at)
        await dropVersions(tooMany(await versionsOf(id), Date.now()))
        this.tell()
      })
      .catch((error) => {
        if (isFull(error))
          this.room = 'This browser has no more room, so Atlas did not keep the version “' + name + '”.'
        this.tell()
      })
  }
  /** Ready when all automatic versions are in the store. */
  settled() {
    return this.keeping.then(() => {})
  }

  /** The versions of this model, the newest first. */
  versions(id = this.id): Promise<Version[]> {
    return versionsOf(id)
  }
  async body(version: string) {
    return unpack<ModelInput>(await store.get('bodies', version))
  }
  private async version(id: string) {
    try {
      const [version, body] = await Promise.all([store.get<Version>('versions', id), this.body(id)])
      if (!version || !body) return null
      const { baseline: _, ...model } = body
      return { version, model }
    } catch {
      return null
    }
  }

  /** The version that the views compare the model with. */
  get against() {
    return this.earlier?.version ?? null
  }
  /** Compare the model with a version, or stop it. The views get it as the baseline. The model stays as it is. */
  async compareWith(id: string | null) {
    const found = id ? await this.version(id) : null
    if (id && !found) throw new Error('Atlas cannot read this version')
    this.earlier = found
    this.memo({ against: found?.version.id })
    void this.flush()
    const before = this.atlas
    this.atlas = this.build(this.model)
    this.say({ reason: 'compare', label: '', before })
  }

  /** Go back to a version. The present state stays as a version, and the step has an undo. */
  async restore(v: Version) {
    const body = await this.body(v.id)
    if (!body) throw new Error('Atlas cannot read this version')
    const facts = factsOf(v)
    const now = apart(together(this.card ?? {}))
    const other = facts && !sameFacts(now, facts) ? now : undefined
    if (this.kept !== this.model || other)
      await this.keep('Before I went back to ' + v.name, 'restore', this.model, undefined, other)
    const before = together(this.card ?? {})
    if (facts) this.note(facts)
    this.set(body, 'Go back to ' + v.name, 'restore')
    this.beside(before)
    this.kept = this.model
  }

  /** Change the name of a version. A version with a name of the user stays. */
  async renameVersion(v: Version, name: string) {
    const auto = v.why === 'auto' || v.why === 'restore'
    const about = { name: pureName(name) || v.name, why: auto ? 'named' : v.why, edited: Date.now() }
    await store.put([['versions', v.id, { ...v, ...about }]])
    this.news(v.model)
    this.tell()
  }
  /**
   * Remove a version. The answer brings it back with a new id, because another computer can know already that the
   * old one is gone.
   */
  async dropVersion(v: Version): Promise<() => Promise<void>> {
    const body = await store.get('bodies', v.id)
    if (this.against?.id === v.id) await this.compareWith(null)
    await dropVersions([v.id])
    this.news(v.model)
    const gone = idInFile(v.id)
    if (this.id === v.model) this.note({ dropped: [...(this.card?.dropped ?? []), gone] })
    const id = newId('v')
    return async () => {
      await store.put([
        ['versions', id, { ...v, id }],
        ['bodies', id, body],
      ])
      this.news(v.model)
      if (this.id === v.model) this.note({})
      this.tell()
    }
  }

  // The other models --------------------------------------------------------------------------------

  /** Change the card of a model that is not open. When another tab was faster, look again. */
  private async other(id: string, change: (card: Card, model: ModelInput) => ModelInput | null) {
    const held = this.held.get(id)
    if (held) {
      held.model = change(held.card, held.model) ?? held.model
      return this.release()
    }
    for (let turn = 0; turn < 3; turn++) {
      const [card, model] = await this.stored(id)
      if (!card || !model) return
      const next = change(card, model)
      if (await this.fit(() => store.save(card, next ? [['models', id, next]] : []))) continue
      store.tell({ what: 'model', id, rev: card.rev })
      return
    }
  }
  async rename(id: string, name: string) {
    const next = pureName(name)
    if (!next) return
    if (id === this.id) {
      if (next === this.name) return
      this.edit([{ do: 'about', values: { name: next } }], 'Rename the model')
      return this.flush()
    }
    await this.other(id, (card, model) => {
      card.name = next
      card.changed = Date.now()
      return { ...model, name: next }
    })
  }
  async copy(id: string): Promise<Card> {
    await this.flush()
    const [card, stored] = id === this.id ? [this.card, this.model] : await this.stored(id)
    const model = stored ?? (await loadSample(id))
    const from = card?.name ?? samples.find((s) => s.id === id)?.name ?? model.name ?? 'My model'
    const names = new Set((await this.list()).map((c) => c.name))
    let name = from + ', copy'
    for (let i = 2; names.has(name); i++) name = from + ', copy ' + i
    const made = await this.add(model, {
      name,
      plan: card?.plan,
      extra: card?.extra,
      root: card?.root,
      origin: { model: from, kind: 'copy', at: Date.now() },
    })
    return made.card
  }
  /** Put a model in the bin, or take it back. A change of an open model takes it back too. */
  async bin(id: string, on: boolean) {
    const mark = (card: Card) => {
      if (on) card.gone = Date.now()
      else delete card.gone
      return null
    }
    const { card } = this
    if (id === this.id) await this.empty()
    // The bin is a place in the store. A model with a change that is only in this page cannot go to it.
    if (on && this.unsaved.some((m) => m.id === id))
      throw new Error('The last changes of this model are only in this page, so it cannot go in the bin')
    if (id !== this.id || !card) return this.other(id, mark)
    mark(card)
    this.later('card')
    await this.flush()
    const there = await store.get<Card>('cards', id)
    // Another tab deleted it already.
    if (on && !there) return
    if (!!there?.gone !== on) {
      card.gone = there?.gone
      throw new Error('The browser did not store this, so nothing changed')
    }
    store.tell({ what: 'model', id, rev: card.rev })
  }
}

const loaded = new Map<string, ModelInput>()
export async function loadSample(id: string): Promise<ModelInput> {
  const sample = samples.find((s) => s.id === id) ?? samples[0]
  const had = loaded.get(sample.id)
  if (had) return had
  const r = await fetch(new URL(sample.file, document.baseURI))
  if (!r.ok) throw new Error('Could not read the model ' + sample.name)
  const model = (await r.json()) as ModelInput
  loaded.set(sample.id, model)
  return model
}
