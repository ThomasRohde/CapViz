import { applyEdits, createAtlas, withIds } from '@trohde/capviz'
import type { Atlas, Edit, ModelInput } from '@trohde/capviz'
import { samples } from './samples.js'
import {
  page,
  cards,
  dayOf,
  dropVersions,
  makeRoom,
  newId,
  pack,
  same,
  store,
  takeOld,
  tooMany,
  unpack,
  versionsOf,
} from './store.js'
import type { Card, News, Version } from './store.js'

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
  for (const key of new Set([...Object.keys(mine ?? {}), ...Object.keys(theirs ?? {})])) {
    const [b, m, t] = [base?.[key], mine?.[key], theirs?.[key]]
    const takes = same(m, t) || same(b, t) ? m : same(b, m) ? t : m
    if (takes !== undefined) extra[key] = takes
    if (!same(m, t) && !same(b, t) && !same(b, m)) both.push(key)
  }
  return { extra, both }
}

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

/** The numbers that are known. A model never changes, so its number stays. */
const counts = new WeakMap<ModelInput, number>()
function total(m: ModelInput, root?: boolean) {
  const n = counts.get(m) ?? createAtlas(m, { root }).full.total
  counts.set(m, n)
  return n
}
const pureName = (s: string) => s.trim().replace(/\s+/g, ' ')

/** What a page keeps in a hurry when it closes. */
interface Late {
  by: string
  card: Card
  /** Only when the model has a change that the store does not have. */
  model?: ModelInput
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
const lateId = (id: string) => 'late-' + id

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
  /** The change on the screen made this copy of a sample. */
  adopted = false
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
  /** The model with last words of this page in the store. */
  private hasty: string | null = null
  /** The last state that the store and this tab both had. */
  private common: { model: ModelInput; extra: Card['extra'] } | null = null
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
      if (this.card && (this.state === 'failed' || (!store.lasting && this.undoes))) e.preventDefault()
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

  /** True when there is a model with this id. The id `own` is the last model of the user. */
  async find(id: string): Promise<string | null> {
    const handed = await takeOld((m) => total(m))
    if (samples.some((s) => s.id === id)) return id
    // The home page hands over a model with this name. In a link of another person, it is not a model of this user.
    if (id === 'own') return handed ?? null
    const card = await store.get<Card>('cards', id)
    return card && !card.gone ? id : null
  }
  /** The model of the user that was open the last time. */
  async latest(): Promise<Card | null> {
    await takeOld((m) => total(m))
    const seen = (c: Card) => c.opened ?? c.changed
    const list = (await cards()).sort((a, b) => seen(b) - seen(a))
    const here = lastPlace()
    const card = list.find((c) => c.id === here?.id)
    return card ? { ...card, last: here?.last ?? card.last } : (list[0] ?? null)
  }

  async open(id: string) {
    await this.flush()
    const [card, stored] = await this.last(id)
    const model = card ? stored : await loadSample(id)
    if (!model) throw new Error('Atlas cannot find this model in this browser')
    const earlier = card?.against ? await this.version(card.against) : null
    // A change of the old model during this time must not go away.
    while (this.waiting) await this.flush()
    this.earlier = earlier
    this.show(id, card, model)
    if (card) this.memo({ opened: Date.now() })
  }

  private show(id: string, card: Card | null, model: ModelInput) {
    const ready = withIds(model)
    const atlas = this.build(ready, card)
    this.common = { model: ready, extra: card?.extra }
    Object.assign(this, { id, card, model: ready, atlas, past: [], future: [], state: 'saved' })
    Object.assign(this, { waiting: null, adopted: false, kept: null })
    this.say({ reason: 'open', label: '', before: null })
  }

  /** The atlas of the model, with the version that the user compares it with. */
  private build(model: ModelInput, card = this.card) {
    return this.atlasOf(this.earlier ? { ...model, baseline: this.earlier.model } : model, card)
  }
  /** The atlas of another state of this model, such as a version. */
  atlasOf(model: ModelInput, card = this.card) {
    return createAtlas(model, card?.root ? { root: true } : {})
  }

  /** Keep a new model of the user, with its first version. It does not open. */
  async add(
    input: ModelInput,
    about: Partial<Pick<Card, 'id' | 'name' | 'origin' | 'plan' | 'extra' | 'made' | 'root'>> = {},
    versions: readonly (readonly [version: Version, body: unknown])[] = [],
  ): Promise<{ card: Card; model: ModelInput }> {
    // A file of Atlas has its own data beside the model.
    const { atlas: _, name: __, ...rest } = withIds(input)
    const now = Date.now()
    const name = about.name || input.name || 'My model'
    const model: ModelInput = { name, ...rest }
    const atlas = createAtlas(model, { root: about.root })
    const card: Card = {
      id: newId('m'),
      made: now,
      changed: now,
      ...about,
      count: atlas.full.total,
      levels: atlas.full.levels.length,
      name,
    }
    const first: Version = {
      id: newId('v'),
      model: card.id,
      at: now,
      name: 'First version',
      why: 'import',
      count: card.count,
    }
    const all = versions.length ? versions : [[first, await pack(model)] as const]
    await store.put([
      ['cards', card.id, card],
      ['models', card.id, model],
      ...all.flatMap(([v, body]) => [['versions', v.id, v] as const, ['bodies', v.id, body] as const]),
    ])
    store.tell({ what: 'model', id: card.id, rev: card.rev })
    return { card, model }
  }

  /** Keep a new model of the user, with its first version, and open it. */
  async create(
    input: ModelInput,
    about: Partial<Pick<Card, 'name' | 'origin' | 'plan' | 'extra' | 'root'>> = {},
  ): Promise<string> {
    const { card, model } = await this.add(input, about)
    while (this.waiting) await this.flush()
    await this.flush()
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
    if (reason === 'update' || edits >= large.edits || step >= large.capabilities)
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
    to.push({ label: s.label, model: this.model, at: 0 })
    this.put(s.model, this.build(s.model), reason, s.label)
  }

  private put(model: ModelInput, atlas: Atlas, reason: Reason, label: string) {
    const { atlas: before, card } = this
    const now = Date.now()
    if (!card) this.adopt()
    // The first change of a day keeps the state of the last day.
    else if (dayOf(card.changed) < dayOf(now)) this.guard('End of the day', card.changed)
    counts.set(model, atlas.full.total)
    this.model = model
    this.atlas = atlas
    Object.assign(this.card!, { count: atlas.full.total, levels: atlas.full.levels.length, changed: now })
    if (model.name) this.card!.name = model.name
    delete this.card!.gone
    this.later('model')
    this.say({ reason, label, before })
  }

  /** The first change of a sample makes a copy that belongs to the user. */
  private adopt() {
    const now = Date.now()
    const sample = samples.find((s) => s.id === this.id)
    this.id = newId('m')
    this.adopted = true
    this.common = null
    this.card = {
      id: this.id,
      name: this.model.name ?? sample?.name ?? 'My model',
      made: now,
      changed: now,
      opened: now,
      count: this.atlas.full.total,
      levels: this.atlas.full.levels.length,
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

  private later(what: 'model' | 'card') {
    if (what === 'model') this.state = 'later'
    // After a failure, each next change is a new try for the model too.
    this.waiting = what === 'model' || this.state === 'failed' ? 'model' : (this.waiting ?? what)
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.flush(), 500)
  }

  /** Store the last change now. */
  flush(): Promise<void> {
    clearTimeout(this.timer)
    if (this.waiting && this.card) {
      const job = { card: this.card, model: this.waiting === 'model' ? this.model : null }
      this.waiting = null
      this.writing = this.writing.then(() => this.write(job.card, job.model))
    }
    return this.writing.then(() => {})
  }
  /** Try again to store the model, for example after the user made room. */
  retry() {
    this.later('model')
    return this.flush()
  }

  private async write(card: Card, model: ModelInput | null, again = true): Promise<void> {
    const { extra } = card
    try {
      const other = await store.save(card, [
        ...(model ? [['models', card.id, model] as const] : []),
        // Only this page may remove its last words. Another page could still wait for its own ones.
        ...(this.hasty === card.id ? [['models', lateId(card.id), undefined] as const] : []),
      ])
      if (other) return await this.meet(card, model, other)
      if (this.hasty === card.id) this.hasty = null
      if (model && this.card === card) this.common = { model, extra }
      if (model) store.tell({ what: 'model', id: card.id, rev: card.rev })
      if (model && this.waiting !== 'model' && this.card === card) this.state = 'saved'
    } catch {
      if (again) {
        // A full browser can have room without the pictures and the oldest automatic versions.
        await makeRoom().catch(() => {})
        return this.write(card, model, false)
      }
      if (model && this.card === card) this.state = 'failed'
    }
    if (model) this.tell()
  }

  /** The page can close now, and then there is no time to look what another tab did. */
  private hurry() {
    if ((this.waiting || this.state === 'later') && this.card) {
      const late: Late = {
        by: page,
        card: { ...this.card },
        ...(this.state !== 'saved' && { model: this.model }),
      }
      this.hasty = this.id
      store.put([['models', lateId(this.id), late]]).catch(() => {})
    }
    void this.flush()
  }
  /** The last state of a model of the user, with what a page left when it closed too fast. */
  private async last(id: string): Promise<[Card | null, ModelInput?]> {
    for (let turn = 0; ; turn++) {
      const found = await store.together([
        ['cards', id],
        ['models', id],
        ['models', lateId(id)],
      ])
      const [card, model, late] = found as [Card?, ModelInput?, Late?]
      if (!card || !model || !late || turn > 3) return [card ?? null, model]
      // The last write of the same page can end after its last words. They are the newer ones. A write of another tab
      // that has only a new card, such as its last view, does not make them old.
      const { rev, wrote } = card
      const own = late.card.wrote?.rev === wrote?.rev || late.by === wrote?.by
      const next = own ? { ...late.card, rev, wrote } : card
      const body = (own && late.model) || model
      const other = await store
        .save(next, [
          ['models', id, body],
          ['models', lateId(id), undefined],
        ])
        .catch(() => null)
      // The page that closes can still write. Then look again.
      if (other) continue
      if (!own && late.model && !same(late.model, model))
        await this.record(id, 'Changes from a page that closed', 'update', late.model)
      store.tell({ what: 'model', id, rev: next.rev })
      return [next, body]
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
      if (card && model && !card.gone && this.id === card.id && !this.waiting)
        this.take(model, card, 'Change from another tab', false)
    })
  }
  private async stored(id: string) {
    return Promise.all([store.get<Card>('cards', id), store.get<ModelInput>('models', id)])
  }

  /** Another tab wrote this model after the last look of this tab. */
  private async meet(card: Card, model: ModelInput | null, other: Card): Promise<void> {
    const theirs = await store.get<ModelInput>('models', card.id)
    Object.assign(card, { rev: other.rev, wrote: other.wrote })
    if (!model && same(theirs, this.model)) {
      // Only the cards are different. The view is a fact of this tab, and all other facts are the newer ones.
      const { last, opened, against } = card
      Object.assign(card, other, { last, opened, against })
      return this.write(card, null, false)
    }
    if (this.card !== card || !theirs) {
      // The user already went to another model, so nobody can choose. The other state stays as a version.
      if (model && theirs && !same(model, theirs))
        await this.record(card.id, 'Changes from another tab', 'update', theirs)
      return this.write(card, model, false)
    }
    const mine = this.model
    const { merged, extra, both } = this.join(
      this.common,
      { model: mine, extra: card.extra },
      {
        model: theirs,
        extra: other.extra,
      },
    )
    this.common = { model: theirs, extra: other.extra }
    if (merged.model && !merged.conflicts.length && !both.length) {
      if (same(merged.model, mine)) return this.note({ extra })
      const changed = !same(merged.model, theirs)
      this.take(merged.model, { ...other, extra }, 'Change from another tab', changed)
      return
    }
    await this.settle({ file: null, mine, theirs, base: null, merged }, extra, other.extra)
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

  /** Keep both states as versions, and ask the user which one stays. */
  async settle(d: Dispute, extra: Record<string, unknown>, theirExtra: Card['extra']): Promise<Choice> {
    const from = d.file ? 'the file' : 'the other tab'
    const id = this.id
    await this.once('My state, before ' + from, d.mine, this.card?.extra)
    await this.once('The state in ' + from, d.theirs, theirExtra)
    const choice = await this.choose(d)
    if (this.id !== id) return 'later'
    // A change from the moment before the question is not in the version yet.
    if (this.model !== d.mine && choice !== 'mine' && choice !== 'later') this.guard('Before: ' + from)
    if (choice === 'theirs') this.take(d.theirs, { extra: theirExtra }, 'Take the state in ' + from, true)
    if (choice === 'both' && d.merged.model)
      this.take(d.merged.model, { extra }, 'Put both states together', true)
    // The user can change more while the question is open. All of that is his own state.
    if (choice === 'mine' || (choice === 'later' && !d.file)) this.note({})
    return choice
  }
  /** Keep a version, but not two times the same one. */
  private async once(name: string, model: ModelInput, extra: Card['extra']) {
    for (const v of (await this.versions()).slice(0, 4))
      if (v.why === 'update' && same(await this.body(v.id), model)) return v
    return this.record(this.id, name, 'update', model, undefined, Date.now(), extra)
  }

  /**
   * Show what another tab or another person did to the open model. It has an undo. `save` is false when the store
   * has it already.
   */
  take(input: ModelInput, card: Partial<Card>, label: string, save: boolean) {
    if (!this.card) return
    const model = withIds(input)
    const { extra, plan, origin, dropped, rev, wrote } = card
    const about = { extra, ...(plan && { plan }), ...(origin && { origin }), ...(dropped && { dropped }) }
    Object.assign(this.card, about, rev !== undefined && { rev, wrote })
    if (!same(model, this.model)) {
      const atlas = this.build(model)
      if (Math.abs(atlas.full.total - this.atlas.full.total) >= large.capabilities)
        this.guard('Before: ' + label)
      this.past.push({ label, model: this.model, at: Date.now() })
      this.future = []
      this.put(model, atlas, 'update', label)
    } else this.tell()
    if (save) return this.later('model')
    clearTimeout(this.timer)
    this.waiting = null
    this.state = 'saved'
    this.common = { model, extra }
    this.card.changed = card.changed ?? this.card.changed
    this.tell()
  }

  // Versions ----------------------------------------------------------------------------------------

  /** Keep the model as it is now. */
  async keep(name: string, why: Version['why'] = 'named', model = this.model, note?: string) {
    if (!this.card) this.adopt()
    this.later('model')
    await this.flush()
    const v = await this.record(this.id, name, why, model, note)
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
    extra?: Card['extra'],
  ) {
    const v: Version = {
      id: newId('v'),
      model: id,
      at,
      name,
      why,
      count: total(model, this.card?.root),
      note,
    }
    if (extra && Object.keys(extra).length) v.extra = extra
    const body = await pack(model)
    const go = () =>
      store.put([
        ['versions', v.id, v],
        ['bodies', v.id, body],
      ])
    await go().catch(async () => {
      await makeRoom()
      await go()
    })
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
      // The browser is full. The model itself has the same problem, and Atlas tells it there.
      .catch(() => {})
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
    if (this.kept !== this.model) await this.keep('Before I went back to ' + v.name, 'restore')
    if (v.extra) this.note({ extra: { ...this.card?.extra, ...v.extra } })
    this.set(body, 'Go back to ' + v.name, 'restore')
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
  /** Remove a version. The answer brings it back. */
  async dropVersion(v: Version): Promise<() => Promise<void>> {
    const body = await store.get('bodies', v.id)
    if (this.against?.id === v.id) await this.compareWith(null)
    await dropVersions([v.id])
    this.news(v.model)
    if (this.id === v.model) this.note({ dropped: [...(this.card?.dropped ?? []), v.id] })
    return async () => {
      await store.put([
        ['versions', v.id, v],
        ['bodies', v.id, body],
      ])
      this.news(v.model)
      if (this.id === v.model) this.note({ dropped: this.card?.dropped?.filter((x) => x !== v.id) })
      this.tell()
    }
  }

  // The other models --------------------------------------------------------------------------------

  /** Change the card of a model that is not open. When another tab was faster, look again. */
  private async other(id: string, change: (card: Card, model: ModelInput) => ModelInput | null) {
    for (let turn = 0; turn < 3; turn++) {
      const [card, model] = await this.stored(id)
      if (!card || !model) return
      const next = change(card, model)
      if (await store.save(card, next ? [['models', id, next]] : [])) continue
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
    const [card, stored] = await this.stored(id)
    const model = stored ?? (await loadSample(id))
    const from = card?.name ?? samples.find((s) => s.id === id)?.name ?? model.name ?? 'My model'
    const names = new Set((await cards()).map((c) => c.name))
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
    if (id === this.id && this.card) {
      this.memo({ gone: on ? Date.now() : undefined })
      await this.flush()
      return store.tell({ what: 'model', id, rev: this.card.rev })
    }
    await this.other(id, (card) => {
      if (on) card.gone = Date.now()
      else delete card.gone
      return null
    })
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
