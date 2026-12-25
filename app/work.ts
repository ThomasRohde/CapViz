import { applyEdits, createAtlas, withIds } from '@trohde/capviz'
import type { Atlas, Edit, ModelInput } from '@trohde/capviz'
import { samples } from './samples.js'
import { cards, newId, store, takeOld } from './store.js'
import type { Card, Version } from './store.js'

/** Why the model on the screen is another one than before. */
export type Reason = 'open' | 'edit' | 'undo' | 'redo' | 'update' | 'restore'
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

const total = (m: ModelInput) => createAtlas(m).full.total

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
  private past: Step[] = []
  private future: Step[] = []
  private readonly listeners = new Set<(c: Change) => void>()
  private readonly watchers = new Set<() => void>()
  private timer = 0
  private writing: Promise<void> = Promise.resolve()

  constructor() {
    const now = () => void this.flush()
    addEventListener('pagehide', now)
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && now())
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
    await takeOld(total)
    if (samples.some((s) => s.id === id)) return id
    if (id === 'own') return (await cards())[0]?.id ?? null
    const card = await store.get<Card>('cards', id)
    return card && !card.gone ? id : null
  }

  async open(id: string) {
    await this.flush()
    const card = (await store.get<Card>('cards', id)) ?? null
    const model = card ? await store.get<ModelInput>('models', id) : await loadSample(id)
    if (!model) throw new Error('Atlas cannot find this model in this browser')
    this.show(id, card, model)
  }

  private show(id: string, card: Card | null, model: ModelInput) {
    const ready = withIds(model)
    const atlas = createAtlas(ready)
    Object.assign(this, { id, card, model: ready, atlas, past: [], future: [], state: 'saved' })
    this.say({ reason: 'open', label: '', before: null })
  }

  /** Keep a new model of the user, with its first version, and open it. */
  async create(input: ModelInput, about: Partial<Pick<Card, 'name' | 'origin' | 'plan' | 'extra'>> = {}) {
    await this.flush()
    const model = withIds(input)
    const now = Date.now()
    const card: Card = {
      id: newId('m'),
      made: now,
      changed: now,
      count: total(model),
      ...about,
      name: about.name || model.name || 'My model',
    }
    const { name: _, ...rest } = model
    const named: ModelInput = { name: card.name, ...rest }
    const first: Version = {
      id: newId('v'),
      model: card.id,
      at: now,
      name: 'First version',
      why: 'import',
      count: card.count,
    }
    await store.put([
      ['cards', card.id, card],
      ['models', card.id, named],
      ['versions', first.id, first],
      ['bodies', first.id, named],
    ])
    this.show(card.id, card, named)
    return card.id
  }

  // Change ------------------------------------------------------------------------------------------

  /**
   * Change the model. An edit that is not possible throws a `ModelError`, and then nothing happens. With a `key`,
   * the changes that follow each other in some seconds are one step for the undo.
   */
  edit(edits: readonly Edit[], label: string, key?: string) {
    if (edits.length) this.set(applyEdits(this.model, edits), label, 'edit', key)
  }

  /** Put another model in this place, for example after an update. It has an undo too. */
  set(input: ModelInput, label: string, reason: Reason = 'edit', key?: string) {
    const model = withIds(input)
    const atlas = createAtlas(model)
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
    this.put(s.model, createAtlas(s.model), reason, s.label)
  }

  private put(model: ModelInput, atlas: Atlas, reason: Reason, label: string) {
    const before = this.atlas
    this.model = model
    this.atlas = atlas
    if (!this.card) this.adopt()
    this.card!.count = atlas.full.total
    if (model.name) this.card!.name = model.name
    this.card!.changed = Date.now()
    this.later()
    this.say({ reason, label, before })
  }

  /** The first change of a sample makes a copy that belongs to the user. */
  private adopt() {
    const now = Date.now()
    const sample = samples.find((s) => s.id === this.id)
    this.id = newId('m')
    this.card = {
      id: this.id,
      name: this.model.name ?? sample?.name ?? 'My model',
      made: now,
      changed: now,
      count: 0,
      origin: { sample: sample?.name, at: now },
    }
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
    this.later()
    this.tell()
  }

  /** Data of other parts of Atlas that belongs to this model. A sample keeps it until another model opens. */
  readonly extra = {
    get: <T>(key: string): T | undefined => this.card?.extra?.[key] as T | undefined,
    set: (key: string, value: unknown) => {
      if (!this.card) this.adopt()
      this.note({ extra: { ...this.card!.extra, [key]: value } })
    },
  }

  private later() {
    this.state = 'later'
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.flush(), 500)
  }

  /** Store the last change now. */
  flush(): Promise<void> {
    clearTimeout(this.timer)
    if (this.state !== 'later' || !this.card) return this.writing
    const { card, model } = this
    this.state = 'saved'
    this.writing = this.writing
      .then(() =>
        store.put([
          ['cards', card.id, { ...card }],
          ['models', card.id, model],
        ]),
      )
      .catch(() => {
        this.state = 'failed'
      })
      .then(() => this.tell())
    return this.writing
  }

  /** Keep the model as it is now. */
  async keep(name: string, why: Version['why'] = 'named', model = this.model, note?: string) {
    if (!this.card) this.adopt()
    this.later()
    await this.flush()
    const v: Version = {
      id: newId('v'),
      model: this.id,
      at: Date.now(),
      name,
      why,
      count: total(model),
      note,
    }
    await store.put([
      ['versions', v.id, v],
      ['bodies', v.id, model],
    ])
    this.tell()
    return v
  }
  /** The versions of this model, the newest first. */
  async versions(id = this.id): Promise<Version[]> {
    const all = await store.all<Version>('versions')
    return all.filter((v) => v.model === id).sort((a, b) => b.at - a.at)
  }
  body(version: string) {
    return store.get<ModelInput>('bodies', version)
  }
}

const loaded = new Map<string, ModelInput>()
async function loadSample(id: string): Promise<ModelInput> {
  const sample = samples.find((s) => s.id === id) ?? samples[0]
  const had = loaded.get(sample.id)
  if (had) return had
  const r = await fetch(new URL(sample.file, document.baseURI))
  if (!r.ok) throw new Error('Could not read the model ' + sample.name)
  const model = (await r.json()) as ModelInput
  loaded.set(sample.id, model)
  return model
}
