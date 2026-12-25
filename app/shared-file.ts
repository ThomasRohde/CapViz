import { createAtlas, withIds } from '@trohde/capviz'
import type { ModelInput, ReadingPlan } from '@trohde/capviz'
import { el, plural, save, toast } from './dom.js'
import type { Line } from './line.js'
import { cards, dropVersions, newId, pack, same, store, tooMany, unpack, versionsOf } from './store.js'
import type { Card, Version } from './store.js'
import { bytes, stamp } from './time.js'
import { changes, inWords } from './versions.js'
import type { Choice, Dispute, Work } from './work.js'

// The file ----------------------------------------------------------------------------------------

/**
 * A file of Atlas is a normal CapViz model, so each program that reads one can open it. What only Atlas needs is
 * under the key `atlas`.
 */
export interface Beside {
  format: number
  /** The id of the model, the same on each computer. */
  id?: string
  /** A random word for each write, the newest one last. It tells what a state comes from. */
  trail: string[]
  saved?: string
  made?: number
  extra?: Record<string, unknown>
  plan?: ReadingPlan
  origin?: Card['origin']
  dropped?: string[]
  root?: boolean
  versions: (Version & { body: string | ModelInput })[]
}
export interface FileModel {
  model: ModelInput
  beside: Beside
}
type Found =
  | { kind: 'model'; one: FileModel }
  | { kind: 'backup'; made: number; all: FileModel[]; bad: string[] }
  | { kind: 'other' }

const format = 1
const backupName = 'capviz-atlas-backup'

/** A reason why Atlas cannot use a file. The text is for the user. */
export class FileError extends Error {
  constructor(
    public why: 'broken' | 'newer',
    message: string,
  ) {
    super(message)
  }
}

function toText(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const toBytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)
const textOf = (v: unknown) => (typeof v === 'string' ? v.slice(0, 300) : undefined)
const numberOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const texts = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined
const whys = ['import', 'update', 'named', 'auto', 'restore']

/** A person or a program can change the file, so Atlas takes only what has the right form. */
function besideOf(v: unknown): Beside {
  const b = isObject(v) ? v : {}
  const origin = isObject(b.origin) ? b.origin : null
  const versions = (Array.isArray(b.versions) ? b.versions : []).flatMap(
    (x: unknown): Beside['versions'] => {
      if (!isObject(x) || !/^v-[a-z0-9]+$/.test(String(x.id)) || !numberOf(x.at)) return []
      if (typeof x.body !== 'string' && !isObject(x.body)) return []
      return [
        {
          id: String(x.id),
          model: '',
          at: numberOf(x.at)!,
          name: textOf(x.name) ?? 'Version',
          why: (whys.includes(String(x.why)) ? x.why : 'named') as Version['why'],
          count: numberOf(x.count) ?? 0,
          note: textOf(x.note),
          edited: numberOf(x.edited),
          ...(isObject(x.extra) && { extra: x.extra }),
          body: x.body as string | ModelInput,
        },
      ]
    },
  )
  return {
    format: numberOf(b.format) ?? format,
    id: /^m-[a-z0-9]+$/.test(String(b.id)) ? String(b.id) : undefined,
    trail: texts(b.trail) ?? [],
    saved: textOf(b.saved),
    made: numberOf(b.made),
    extra: isObject(b.extra) ? b.extra : undefined,
    plan: isObject(b.plan) ? (b.plan as unknown as ReadingPlan) : undefined,
    origin: origin
      ? {
          file: textOf(origin.file),
          sample: textOf(origin.sample),
          model: textOf(origin.model),
          kind: textOf(origin.kind),
          at: numberOf(origin.at) ?? 0,
        }
      : undefined,
    dropped: texts(b.dropped),
    root: b.root === true || undefined,
    versions,
  }
}

const newer = () =>
  new FileError(
    'newer',
    'A newer version of Atlas made this file. Load this page again to get the newest Atlas',
  )

/** One model with what stands beside it. It throws when CapViz cannot use the model. */
function modelOf(data: Record<string, unknown>): FileModel {
  const { atlas, ...rest } = data
  if (isObject(atlas) && (numberOf(atlas.format) ?? format) > format) throw newer()
  const model = withIds(rest as ModelInput)
  createAtlas(model)
  return { model, beside: besideOf(atlas) }
}

/** Read the text of a file: a model of Atlas, a backup, or something else that Atlas reads in another way. */
export function readText(text: string, name = ''): Found {
  const t = text.replace(/^\uFEFF/, '').trim()
  if (!t) throw new FileError('broken', 'The file is empty')
  if (!t.startsWith('{')) return { kind: 'other' }
  const ours = /\.capviz\.json$/i.test(name) || t.includes('"atlas"') || t.includes(backupName)
  let data: unknown
  try {
    data = JSON.parse(t)
  } catch {
    if (!ours) return { kind: 'other' }
    throw new FileError('broken', 'The file is not complete, so Atlas cannot read it')
  }
  if (!isObject(data)) return { kind: 'other' }
  if (data.format === backupName) {
    if ((numberOf(data.version) ?? 1) > format) throw newer()
    const all: FileModel[] = []
    const bad: string[] = []
    for (const m of Array.isArray(data.models) ? data.models : [])
      try {
        if (!isObject(m)) throw new Error()
        all.push(modelOf(m))
      } catch {
        bad.push((isObject(m) && textOf(m.name)) || 'A model without a name')
      }
    if (!all.length && !bad.length) throw new FileError('broken', 'There is no model in this backup')
    return { kind: 'backup', made: Date.parse(String(data.made)) || 0, all, bad }
  }
  if (!isObject(data.atlas)) return { kind: 'other' }
  try {
    return { kind: 'model', one: modelOf(data) }
  } catch (error) {
    if (error instanceof FileError) throw error
    throw new FileError('broken', 'Atlas cannot use the model in this file')
  }
}

// The way to the file -----------------------------------------------------------------------------

/** What Chrome and Edge give for a file. TypeScript does not know all of it. */
interface Handle extends FileSystemFileHandle {
  queryPermission?(o: { mode: string }): Promise<PermissionState>
  requestPermission?(o: { mode: string }): Promise<PermissionState>
}
interface Pickers {
  showSaveFilePicker?(o: object): Promise<Handle>
  showOpenFilePicker?(o: object): Promise<Handle[]>
}
const pickers = window as unknown as Pickers
const mode = { mode: 'readwrite' }

interface Side {
  model: ModelInput
  extra: Card['extra']
}
/** A state that went into the file or came from it, as few bytes, with the word of its write. */
interface Known {
  write: string
  state: unknown
  /** Another computer has it for sure. A sync program can put its file over all later writes of this one. */
  other: boolean
}
/** Add a state as the first one. The last six stay, and the last one that another computer has. */
function remember(states: readonly Known[], known: Known) {
  const all = [known, ...states.filter((k) => k.write !== known.write)]
  const other = all.findIndex((k) => k.other)
  return all.filter((_, i) => i < 6 || i === other)
}
/** The way from a model to its file. */
interface Link {
  /** The id of the model. */
  id: string
  /** The name of the file. */
  name: string
  /** Null when the browser cannot write to a file. Then the file is a download. */
  handle: Handle | null
  /** The time and the size of the file after the last look. */
  stamp: string
  /** All writes that the file comes from, the newest one last. */
  trail: string[]
  /** Some of these states, the newest one first, and the one that Atlas writes now. */
  states: Known[]
  /** The versions in the file. */
  versions: string[]
  at: number
}

const fresh: Pick<Link, 'trail' | 'states' | 'versions' | 'at'> = {
  trail: [],
  states: [],
  versions: [],
  at: 0,
}

export type FileState =
  | 'none'
  /** The browser cannot write to the file, so the user downloads it. */
  | 'copy'
  | 'same'
  | 'waiting'
  /** The browser wants a click before it opens the file again. */
  | 'ask'
  | 'gone'
  | 'broken'
  | 'newer'
  /** Two people changed the model, and the user did not choose yet. */
  | 'two'
  | 'failed'

const stampOf = (f: File) => f.lastModified + ':' + f.size
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'model'
const nameFor = (name: string) => slug(name) + '.capviz.json'
const capabilities = (m: ModelInput) =>
  plural(createAtlas(m, { root: true }).full.total, 'capability', 'capabilities')
/** The user closed the window of the browser without a choice. */
const closed = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'
const errorName = (error: unknown) => (error instanceof DOMException ? error.name : '')

/** The plan and the origin go through the file together with the other data. */
const sideOf = (card: Pick<Card, 'extra' | 'plan'>, model: ModelInput): Side => ({
  model,
  extra: { ...card.extra, ...(card.plan && { [planKey]: card.plan }) },
})
const planKey = '~plan'
function apart(extra: Card['extra']): Pick<Card, 'extra' | 'plan'> {
  const { [planKey]: plan, ...rest } = extra ?? {}
  return {
    extra: Object.keys(rest).length ? rest : undefined,
    ...(isObject(plan) && { plan: plan as unknown as ReadingPlan }),
  }
}
const sameSide = (a: Side, b: Side) => same(a.model, b.model) && same(a.extra ?? {}, b.extra ?? {})

/** What the rest of the page does for this part. */
export interface FilePage {
  /** Another model is open. */
  arrived(): void
  /** Open a model of this browser. */
  open(id: string): Promise<void>
  /** Read a file that is not of Atlas, such as a workbook. */
  other(file: File): void
}

/** How the browser keeps the data. */
export interface Safety {
  /** True: the browser promised to keep the data. */
  promised: boolean
  used?: number
  room?: number
  /** The time of the last backup. */
  backup?: number
}

/** A model can live in a file, and all models fit in one backup. */
export class SharedFiles {
  /** True when the browser can write to a file of the user. */
  readonly live = !!pickers.showSaveFilePicker && !!pickers.showOpenFilePicker
  state: FileState = 'none'
  private name = ''
  private readonly watchers = new Set<() => void>()
  /** Handles that the browser cannot store. They work until the page closes. */
  private readonly loose = new Map<string, Link>()
  private running: Promise<unknown> = Promise.resolve()
  private timer = 0
  /** The state on the screen after the last look at the file. */
  private clean: ReturnType<SharedFiles['snap']> | null = null
  /** The state on the screen that the file gets now. */
  private at: SharedFiles['clean'] = null
  private readonly bodies = new Map<string, string | ModelInput>()
  /** How many times one after the other another program used the file. */
  private busy = 0
  private asking = false
  private passing = false

  constructor(
    private readonly work: Work,
    private readonly line: Line,
    private readonly page: FilePage,
  ) {
    work.choose = (d) => this.choose(d)
    let last = work.id
    work.on(({ reason }) => {
      if (reason !== 'open') return
      // The change just before the user left the other model goes into its file too.
      if (last !== work.id && last.startsWith('m-')) void this.sync(last)
      last = work.id
      this.clean = null
      this.bodies.clear()
      this.state = 'none'
      this.name = ''
      this.tellLine()
      void this.sync()
    })
    work.watch(() => {
      this.tellLine()
      if (work.state === 'saved') this.soon(700)
    })
    const look = () => document.visibilityState === 'visible' && !this.asking && void this.sync()
    addEventListener('focus', look)
    document.addEventListener('visibilitychange', look)
    setInterval(look, 4000)
    addEventListener('drop', (e) => this.drop(e), { capture: true })
  }

  watch(f: () => void) {
    this.watchers.add(f)
  }
  /** What the bar says beside the name of the model. */
  get says(): string | null {
    const texts: Partial<Record<FileState, string>> = {
      same: 'Saved in the file',
      waiting: 'Saving in the file',
      ask: 'Not in the file yet',
      gone: 'Not in the file',
      broken: 'Not in the file yet',
      newer: 'Not in the file',
      two: 'Two states',
      failed: 'Not in the file yet',
    }
    return texts[this.state] ?? null
  }
  get file() {
    return this.name
  }

  private soon(ms: number) {
    if (this.state === 'none' || this.state === 'copy') return
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.sync(), ms)
  }

  // Look and write ----------------------------------------------------------------------------------

  /** The files that belong to the models: the id of the model, and the name of the file. */
  async links(): Promise<Map<string, { name: string; live: boolean; at: number }>> {
    const all = await store.all<Link>('files').catch(() => [])
    return new Map(
      [...all.filter((l) => l.name), ...this.loose.values()].map((l) => [
        l.id,
        { name: l.name, live: !!l.handle, at: l.at },
      ]),
    )
  }
  private async link(id: string) {
    return this.loose.get(id) ?? (await store.get<Link>('files', id))
  }
  private async keepLink(link: Link) {
    if (this.loose.has(link.id)) return void this.loose.set(link.id, link)
    try {
      await store.put([['files', link.id, link]])
    } catch {
      this.loose.set(link.id, link)
    }
  }

  /**
   * Make the model and its file the same again. Only one tab does this at a time. After two changes of one model,
   * nothing happens until the user wants to choose, and then `ask` is true.
   */
  sync(id = this.work.id, ask = false): Promise<void> {
    const next = this.running.then(async () => {
      const go = () => this.round(id, ask)
      try {
        const state =
          'locks' in navigator ? await navigator.locks.request('capviz-file-' + id, go) : await go()
        this.busy = 0
        if (id === this.work.id) this.put(state)
      } catch (error) {
        const state = this.reason(error)
        if (id === this.work.id) this.put(state)
        if (state === 'waiting') this.soon(700)
      }
    })
    this.running = next
    return next
  }
  private reason(error: unknown): FileState {
    if (error instanceof FileError) return error.why
    const name = errorName(error)
    if (name === 'NotFoundError') return 'gone'
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'ask'
    // Another program, such as a sync program, uses the file at this moment.
    const busy = name === 'NoModificationAllowedError' || name === 'NotReadableError'
    return busy && ++this.busy < 6 ? 'waiting' : 'failed'
  }
  private put(state: FileState) {
    const news = state !== this.state
    this.state = state
    if (news) {
      this.tellLine()
      for (const f of this.watchers) f()
    }
  }

  private async round(id: string, ask: boolean): Promise<FileState> {
    const { work } = this
    for (let turn = 0; turn < 4; turn++) {
      const link = await this.link(id)
      if (!link) return 'none'
      if (id === work.id) this.name = link.name
      const { handle } = link
      if (!handle) return 'copy'
      if ((await handle.queryPermission?.(mode)) === 'prompt') return 'ask'
      if ((await handle.queryPermission?.(mode)) === 'denied') return 'ask'
      const file = await handle.getFile()
      const seen = stampOf(file)
      const open = id === work.id
      if (open && this.state === 'two' && !ask) return 'two'
      if (open && seen === link.stamp && this.isClean() && work.state === 'saved') return 'same'
      if (open) await work.flush()
      this.at = this.snap()
      const mine = await this.mine(id)
      if (!mine) return 'none'
      let theirs: FileModel | null = null
      if (seen !== link.stamp) {
        const found = readText(await file.text(), file.name)
        if (found.kind === 'backup') throw new FileError('broken', 'The file is a backup of all models')
        theirs = found.kind === 'model' ? found.one : this.plain(await file.text())
      }
      const done = await this.bring(link, mine, theirs, seen)
      if (done === 'again') continue
      if (done === 'write') {
        const wrote = await this.write(link, handle, seen)
        if (!wrote) continue
      } else if (done !== 'same') return done
      if (id === work.id) this.clean = this.at
      return 'same'
    }
    return 'waiting'
  }

  /** A model without the data of Atlas, for example from another program. */
  private plain(text: string): FileModel {
    try {
      return modelOf(JSON.parse(text) as Record<string, unknown>)
    } catch (error) {
      if (error instanceof FileError) throw error
      throw new FileError('broken', 'There is no capability model in this file')
    }
  }

  private isClean() {
    const { clean, work } = this
    return (
      !!clean &&
      clean.model === work.model &&
      clean.extra === work.card?.extra &&
      clean.plan === work.card?.plan &&
      clean.versions === work.turn
    )
  }
  /** What is on the screen now. A change after this needs another look at the file. */
  private snap() {
    const { model, card, turn } = this.work
    return { model, extra: card?.extra, plan: card?.plan, versions: turn }
  }

  private async mine(id: string): Promise<{ card: Card; side: Side } | null> {
    const { work } = this
    if (id === work.id) return work.card && { card: work.card, side: sideOf(work.card, work.model) }
    const [card, model] = await Promise.all([
      store.get<Card>('cards', id),
      store.get<ModelInput>('models', id),
    ])
    return card && model ? { card, side: sideOf(card, model) } : null
  }

  /**
   * Take what is new in the file, and say what is left to do. `theirs` is null when the file did not change after
   * the last look.
   */
  private async bring(
    link: Link,
    mine: { card: Card; side: Side },
    theirs: FileModel | null,
    seen: string,
  ): Promise<'same' | 'write' | 'two' | 'waiting' | 'again'> {
    const { work } = this
    const id = link.id
    const base = await this.common(link, theirs)
    const mineNew = !base || !sameSide(mine.side, base)
    if (!theirs) return mineNew || (await this.owes(id, link)) ? 'write' : 'same'

    const { beside } = theirs
    const other = sideOf(beside, theirs.model)
    const learn = async () => {
      await this.learn(link, theirs, seen)
      await this.keepLink(link)
    }
    const theirsNew = !base || !sameSide(other, base)
    if (theirsNew && id !== work.id && !sameSide(mine.side, other)) {
      // The user is at another model now. Atlas looks again when this one opens.
      return 'waiting'
    }
    await this.intake(id, beside)
    if (!theirsNew || sameSide(mine.side, other)) {
      await learn()
      const left = !sameSide(mine.side, other) || (await this.owes(id, link))
      return left ? 'write' : 'same'
    }
    const file = link.name
    // The user can change the model, or go to another one, while Atlas reads.
    if (id !== work.id || work.model !== mine.side.model) return 'again'
    if (!mineNew) {
      const words = inWords(mine.side.model, theirs.model)
      work.take(
        theirs.model,
        { ...apart(other.extra), dropped: work.card?.dropped },
        'Change from ' + file,
        true,
      )
      this.at = this.snap()
      await work.flush()
      await learn()
      if (words !== 'No changes')
        toast('Another person or computer changed this model: ' + words + '. Atlas took it from ' + file)
      return (await this.owes(id, link)) ? 'write' : 'same'
    }
    // Both sides changed.
    const { merged, extra, both } = work.join(base, mine.side, other)
    if (merged.model && !merged.conflicts.length && !both.length) {
      const words = inWords(mine.side.model, merged.model)
      work.take(
        merged.model,
        { ...apart(extra), dropped: work.card?.dropped },
        'Changes from ' + file,
        true,
      )
      this.at = this.snap()
      await work.flush()
      await learn()
      if (words !== 'No changes') toast('Atlas put the changes from ' + file + ' into your model: ' + words)
      return 'write'
    }
    const dispute: Dispute = {
      file,
      mine: mine.side.model,
      theirs: theirs.model,
      base: base?.model ?? null,
      merged,
    }
    this.put('waiting')
    const choice = await work.settle(dispute, apart(extra).extra ?? {}, apart(other.extra).extra)
    // The next look must read the file again, so the link stays as it was.
    if (choice === 'later') return 'two'
    await work.flush()
    // Now both sides know the state of the file. What stays is a change after it.
    await learn()
    return choice === 'theirs' && !(await this.owes(id, link)) ? 'same' : 'write'
  }
  /** The last state that this model and the file both come from. Null: nobody knows it. */
  private async common(link: Link, theirs: FileModel | null): Promise<Side | null> {
    // A program that does not write the trail had the last state.
    const trail = theirs?.beside.trail.length ? theirs.beside.trail : link.trail.slice(-1)
    const known = link.states.find((k) => trail.includes(k.write))
    return (known && (await unpack<Side>(known.state).catch(() => undefined))) ?? null
  }
  /** Remember the state in the file. */
  private async learn(link: Link, { model, beside }: FileModel, stamp: string) {
    const write = beside.trail.at(-1) ?? newId('w')
    const other = !link.states.some((k) => k.write === write)
    const state = await pack(sideOf(beside, model))
    link.states = remember(link.states, { write, state, other })
    link.trail = beside.trail.length ? beside.trail : [...link.trail, write]
    link.versions = beside.versions.map((v) => v.id)
    Object.assign(link, { stamp, at: Date.now() })
  }
  /** True when the file needs a version that is only here, or has one that the user removed. */
  private async owes(id: string, link: Link) {
    const card = id === this.work.id ? this.work.card : await store.get<Card>('cards', id)
    const list = await versionsOf(id)
    return (
      list.some(
        (v) =>
          (v.edited ?? 0) > link.at ||
          (v.why !== 'auto' && v.why !== 'restore' && !link.versions.includes(v.id)),
      ) || !!card?.dropped?.some((d) => link.versions.includes(d))
    )
  }

  /** Take the versions of the file that are not here. */
  private async intake(id: string, beside: Beside) {
    const here = new Map((await versionsOf(id)).map((v) => [v.id, v]))
    const { card } = this.work
    const gone = new Set([...(card?.id === id ? (card.dropped ?? []) : []), ...(beside.dropped ?? [])])
    let news = false
    for (const { body, ...v } of beside.versions) {
      const had = here.get(v.id)
      if (gone.has(v.id)) continue
      if (had) {
        if ((v.edited ?? 0) <= (had.edited ?? 0)) continue
        await store.put([['versions', v.id, { ...had, name: v.name, why: v.why, edited: v.edited }]])
      } else {
        const kept = typeof body === 'string' ? await this.checked(body) : body
        if (!kept) continue
        await store.put([
          ['versions', v.id, { ...v, model: id }],
          ['bodies', v.id, kept],
        ])
      }
      news = true
    }
    const old = [...(beside.dropped ?? [])].filter((d) => here.has(d))
    if (old.length) await dropVersions(old)
    if (beside.dropped?.length && card?.id === id)
      card.dropped = [...new Set([...(card.dropped ?? []), ...beside.dropped])]
    if (!news && !old.length) return
    await dropVersions(tooMany(await versionsOf(id), Date.now()))
    store.tell({ what: 'versions', id })
    for (const f of this.watchers) f()
  }
  /** The bytes of a version, when they are a model. */
  private async checked(body: string) {
    try {
      const data = toBytes(body)
      return isObject(await unpack(data)) ? data : null
    } catch {
      return null
    }
  }

  /** The text of the file for a model, and what the link must know after the write. */
  private async text(id: string, { trail, states }: Pick<Link, 'trail' | 'states'> = fresh) {
    const mine = await this.mine(id)
    if (!mine) throw new Error('Atlas cannot find this model in this browser')
    const { card, side } = mine
    const write = newId('w')
    const next = {
      trail: [...trail, write].slice(-500),
      states: remember(states, { write, state: await pack(side), other: !states.length }),
    }
    const versions: Beside['versions'] = []
    for (const { sum: _, ...v } of await versionsOf(id)) {
      let body = this.bodies.get(v.id)
      if (!body) {
        const raw = await store.get<Uint8Array | ModelInput>('bodies', v.id)
        if (!raw) continue
        body = raw instanceof Uint8Array ? toText(raw) : raw
        if (id === this.work.id) this.bodies.set(v.id, body)
      }
      versions.push({ ...v, body })
    }
    const beside: Beside = {
      format,
      id,
      trail: next.trail,
      saved: new Date().toISOString(),
      made: card.made,
      extra: card.extra,
      plan: card.plan,
      origin: card.origin,
      dropped: card.dropped,
      root: card.root,
      versions,
    }
    const text = JSON.stringify({ ...side.model, atlas: beside })
    return { text, next: { ...next, versions: versions.map((v) => v.id), at: Date.now() } }
  }

  /** Write the file. False: another person wrote it since the last look, so nothing happened. */
  private async write(link: Link, handle: Handle, seen: string): Promise<boolean> {
    if (link.id === this.work.id && this.state !== 'waiting') this.put('waiting')
    this.at = this.snap()
    const { text, next } = await this.text(link.id, link)
    if (stampOf(await handle.getFile()) !== seen) return false
    // The page can close before Atlas knows that the file has this state.
    await this.keepLink({ ...link, states: next.states })
    let out: FileSystemWritableFileStream
    try {
      out = await handle.createWritable({ keepExistingData: false, mode: 'exclusive' } as object)
    } catch (error) {
      if (!(error instanceof TypeError)) throw error
      out = await handle.createWritable()
    }
    try {
      await out.write(text)
      // The browser writes to another place first. The real file changes at `close`, so look one more time now.
      if (stampOf(await handle.getFile()) !== seen) {
        await out.abort()
        return false
      }
      await out.close()
    } catch (error) {
      await out.abort().catch(() => {})
      throw error
    }
    const after = await handle.getFile()
    // A sync program can put another file here at the same moment. Then the next look reads it.
    const ours = (await after.text()) === text
    Object.assign(link, next, { stamp: ours ? stampOf(after) : '' })
    await this.keepLink(link)
    return ours
  }

  // What the user does ------------------------------------------------------------------------------

  /** Say what went wrong. A closed window of the browser is not an error. */
  private async run<T>(does: () => Promise<T>): Promise<T | undefined> {
    try {
      return await does()
    } catch (error) {
      if (!closed(error)) toast(error instanceof Error ? error.message : String(error))
      return undefined
    }
  }

  /** Keep a model in a file from now on. Where the browser cannot do this, the user gets the file as a download. */
  keepIn(id: string): Promise<boolean | undefined> {
    return this.run(async () => {
      const card = id === this.work.id ? this.work.card : await store.get<Card>('cards', id)
      if (!card) return false
      const suggestedName = nameFor(card.name)
      if (!this.live) return this.download(id)
      const handle = await pickers.showSaveFilePicker!({
        id: 'atlas',
        suggestedName,
        types: [{ description: 'CapViz model', accept: { 'application/json': ['.json'] } }],
      })
      await this.use(id, handle)
      return true
    })
  }
  /** Connect a model with an empty file that the user chose. */
  private async use(id: string, handle: Handle) {
    await this.work.flush()
    const file = await handle.getFile()
    if (file.size) {
      // The browser makes the file empty. When it does not, there is something in it that is not ours.
      return this.take(file, handle, id)
    }
    const link: Link = {
      id,
      name: handle.name,
      handle,
      stamp: stampOf(file),
      ...fresh,
    }
    this.loose.delete(id)
    await this.keepLink(link)
    if (id === this.work.id) this.clean = null
    await this.sync(id)
    toast('This model now lives in ' + handle.name + '. Atlas writes each change to it')
  }

  /** The file as a download. The same file opens again on another computer. */
  async download(id: string) {
    await this.work.flush()
    const old = await this.link(id)
    const { text, next } = await this.text(id, old)
    const card = (await this.mine(id))!.card
    const name = old && !old.handle ? old.name : nameFor(card.name)
    save(name, new Blob([text], { type: 'application/json' }))
    if (!old?.handle) {
      await this.keepLink({
        id,
        name,
        handle: null,
        stamp: '',
        ...next,
      })
      if (id === this.work.id) {
        this.name = name
        this.put('copy')
      }
    }
    toast('The file ' + name + ' has the model and its versions. Open it with Atlas on another computer')
    return true
  }

  /** The file stays, and Atlas does not look at it any more. */
  async letGo(id: string) {
    this.loose.delete(id)
    await store.put([['files', id, undefined]])
    if (id === this.work.id) {
      this.name = ''
      this.put('none')
    }
  }

  /** Ask the browser for the file again, after a restart. This needs a click of the user. */
  connect() {
    return this.run(async () => {
      const link = await this.link(this.work.id)
      if (!link?.handle) return
      const answer = (await link.handle.requestPermission?.(mode)) ?? 'granted'
      if (answer !== 'granted')
        return toast('The browser did not get your permission. Your changes stay in this browser')
      await this.sync()
      if (this.state === 'same') toast('The model and ' + link.name + ' are the same again')
    })
  }

  /** The file has a new place or a new name. The user shows it again. */
  private find() {
    return this.run(async () => {
      const link = await this.link(this.work.id)
      if (!link || !pickers.showOpenFilePicker) return
      const [handle] = await pickers.showOpenFilePicker({ id: 'atlas' })
      await handle.requestPermission?.(mode)
      this.loose.delete(link.id)
      await this.keepLink({ ...link, handle, name: handle.name, stamp: '' })
      this.clean = null
      await this.sync()
    })
  }

  /** Open any file: a model of Atlas, a backup, a workbook, or something else that CapViz reads. */
  open() {
    if (this.live)
      return this.run(async () => {
        const [handle] = await pickers.showOpenFilePicker!({ id: 'atlas' })
        await this.take(await handle.getFile(), handle)
      })
    return new Promise<void>((done) => {
      const input = el('input', {
        type: 'file',
        accept: '.json,.xlsx,.xlsm,.xml,.archimate,.csv,.tsv,.txt',
        onchange: () => {
          const file = input.files?.[0]
          done(file && this.run(() => this.take(file, null)))
        },
        oncancel: () => done(),
      })
      input.click()
    })
  }

  private drop(e: DragEvent) {
    const file = e.dataTransfer?.files[0]
    if (this.passing || !file || !/\.json$/i.test(file.name)) return
    e.preventDefault()
    e.stopImmediatePropagation()
    // The browser gives the way to the file only now, before the event ends.
    const item = e.dataTransfer?.items[0] as
      | (DataTransferItem & { getAsFileSystemHandle?(): Promise<Handle | null> })
      | undefined
    const way = this.live ? item?.getAsFileSystemHandle?.() : undefined
    void this.run(async () => this.take(file, ((await way?.catch(() => null)) as Handle | null) ?? null))
  }

  /** Give the file to the dialog that reads all other files. */
  private other(file: File) {
    this.passing = true
    try {
      this.page.other(file)
    } finally {
      this.passing = false
    }
  }

  /** A file from the user. `into` is the model that must live in it. */
  async take(file: File, handle: Handle | null, into?: string): Promise<void> {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
    const zip = head[0] === 0x50 && head[1] === 0x4b
    if (zip || !/\.json$/i.test(file.name)) return this.other(file)
    const found = readText(await file.text(), file.name)
    if (found.kind === 'other') return this.other(file)
    if (found.kind === 'backup') return this.restore(found)
    await this.takeModel(found.one, file, handle, into)
  }

  /** A file of Atlas that came in another way, for example through the dialog for all files. */
  given(data: ModelInput): boolean {
    if (!isObject(data.atlas)) return false
    void this.run(() => this.takeModel(modelOf(data as Record<string, unknown>), null, null))
    return true
  }

  private async isGone(handle: Handle) {
    return handle.getFile().then(
      () => false,
      (error) => this.reason(error) === 'gone',
    )
  }
  private async takeModel(one: FileModel, file: File | null, handle: Handle | null, into?: string) {
    const { model, beside } = one
    const { work } = this
    await work.flush()
    let id = into
    let had = into ? await this.link(into) : undefined
    const known = [...(await store.all<Link>('files').catch(() => [])), ...this.loose.values()]
    if (!id && handle)
      for (const l of known)
        if (l.handle && (await handle.isSameEntry(l.handle).catch(() => false))) [id, had] = [l.id, l]
    if (!id && beside.id) {
      had = await this.link(beside.id)
      // The same model in another file is a copy, and the two files must not mix. But a file can also move.
      const two = had?.handle && handle && !(await this.isGone(had.handle))
      id = two ? undefined : (await store.get<Card>('cards', beside.id)) && beside.id
      if (!id) had = undefined
    }
    const link: Link = {
      id: '',
      ...(had ?? fresh),
      name: file?.name ?? had?.name ?? nameFor(model.name ?? 'model'),
      handle: handle ?? had?.handle ?? null,
      stamp: '',
    }
    if (handle) await handle.requestPermission?.(mode).catch(() => {})
    if (!id) {
      const taken = beside.id && (await store.get<Card>('cards', beside.id))
      id = !beside.id || taken ? newId('m') : beside.id
      const here = new Set((await store.all<Version>('versions')).map((v) => v.id))
      const versions: [Version, unknown][] = []
      for (const { body, ...v } of beside.versions) {
        const kept = typeof body === 'string' ? await this.checked(body) : body
        if (kept) versions.push([{ ...v, id: here.has(v.id) ? newId('v') : v.id, model: id }, kept])
      }
      await work.add(
        model,
        {
          id,
          extra: beside.extra,
          plan: beside.plan,
          root: beside.root,
          made: beside.made ?? Date.now(),
          origin: beside.origin ?? { file: link.name, kind: 'atlas', at: Date.now() },
        },
        versions,
      )
      link.id = id
      await this.learn(link, one, handle && file ? stampOf(file) : '')
      this.loose.delete(id)
      await this.keepLink(link)
      await this.page.open(id)
      toast(
        handle
          ? 'This model lives in ' + link.name + '. Atlas writes each change to it'
          : 'Atlas opened the model with its ' + plural(versions.length, 'version'),
      )
      return
    }
    // The model is here already. Now both sides can have changes.
    link.id = id
    this.loose.delete(id)
    await this.keepLink(link)
    const card = await store.get<Card>('cards', id)
    if (card?.gone) await work.bin(id, false)
    if (work.id !== id) await this.page.open(id)
    if (link.handle && handle) {
      this.clean = null
      this.state = 'waiting'
      await this.sync(id)
      return
    }
    const mine = await this.mine(id)
    if (!mine) return
    const before = mine.side.model
    const answer = await this.bring(link, mine, one, '')
    if (answer === 'same' && same(before, work.model)) toast('This file and your model are the same')
    this.put('copy')
  }

  // The backup --------------------------------------------------------------------------------------

  /** One file with all models and all their versions. */
  backup() {
    return this.run(async () => {
      await this.work.flush()
      await this.work.settled()
      const list = await cards()
      const models: string[] = []
      for (const c of list) models.push((await this.text(c.id)).text)
      const made = new Date()
      const day = [made.getFullYear(), made.getMonth() + 1, made.getDate()]
        .map((n) => String(n).padStart(2, '0'))
        .join('-')
      const head = { format: backupName, version: format, made: made.toISOString() }
      const text = JSON.stringify(head).slice(0, -1) + ',"models":[' + models.join(',') + ']}'
      save(backupName + '-' + day + '.json', new Blob([text], { type: 'application/json' }))
      await store.put([['files', 'backup', { at: Date.now() }]])
      toast('The backup has ' + plural(list.length, 'model') + ' with all versions, ' + bytes(text.length))
      return true
    })
  }

  /** Bring back the models of a backup. A model that is here never goes away. */
  private async restore({ all, made, bad }: Extract<Found, { kind: 'backup' }>) {
    await this.work.flush()
    let came = 0,
      equal = 0
    const copies: string[] = []
    let last = ''
    for (const { model, beside } of all) {
      const had = beside.id ? await store.get<Card>('cards', beside.id) : undefined
      const stored = had && (await store.get<ModelInput>('models', had.id))
      if (had && stored && same(withIds(stored), model)) {
        await this.intake(had.id, beside)
        if (had.gone) {
          await this.work.bin(had.id, false)
          came++
          last = had.id
        } else equal++
        continue
      }
      const id = beside.id && !had ? beside.id : newId('m')
      const versions: [Version, unknown][] = []
      for (const { body, ...v } of beside.versions) {
        const kept = typeof body === 'string' ? await this.checked(body) : body
        const there = !!had || !!(await store.get('versions', v.id))
        if (kept) versions.push([{ ...v, id: there ? newId('v') : v.id, model: id }, kept])
      }
      const name = (model.name ?? 'My model') + (had ? ', backup of ' + stamp(made || Date.now()) : '')
      await this.work.add(
        { ...model, name },
        {
          id,
          name,
          extra: beside.extra,
          plan: beside.plan,
          made: beside.made,
          root: beside.root,
          origin: beside.origin,
        },
        versions,
      )
      if (had) copies.push(name)
      else came++
      last = id
    }
    const says = [
      came && plural(came, 'model') + ' came back',
      equal && plural(equal, 'model') + (equal === 1 ? ' is' : ' are') + ' the same as here',
      copies.length &&
        plural(copies.length, 'model') +
          (copies.length === 1 ? ' is' : ' are') +
          ' different from here, so Atlas added ' +
          (copies.length === 1 ? 'it' : 'them') +
          ' beside yours',
      bad.length && 'Atlas cannot read ' + bad.slice(0, 3).join(', '),
    ].filter(Boolean)
    this.said = says.join('. ') + '.'
    for (const f of this.watchers) f()
    toast(says.join('. '))
    return void last
  }
  /** What the last backup brought. */
  said = ''

  /** Ask the browser to keep the data. Some browsers ask the user, so this comes after a step of the user. */
  async ask(): Promise<boolean> {
    try {
      const s = navigator.storage
      return !!s?.persist && ((await s.persisted()) || (await s.persist()))
    } catch {
      return false
    }
  }
  async safety(): Promise<Safety> {
    const promised = await navigator.storage?.persisted?.().catch(() => false)
    const size = await navigator.storage?.estimate?.().catch(() => undefined)
    const last = await store.get<{ at: number }>('files', 'backup').catch(() => undefined)
    return { promised: !!promised, used: size?.usage, room: size?.quota, backup: last?.at }
  }

  // What the user must know -------------------------------------------------------------------------

  private tellLine() {
    const { work, line } = this
    const mine = !!work.card
    const failed = mine && (work.state === 'failed' || (!store.lasting && !!work.undoes))
    const copy = ['Save it as a file', () => void this.run(() => this.download(work.id))] as const
    line.tell(
      'store',
      !failed
        ? null
        : store.outdated
          ? {
              text: 'A newer Atlas is open in another tab, so this tab cannot store your changes any more. Save the model as a file, and load the page again.',
              does: [copy],
              alarm: true,
            }
          : !store.lasting
            ? {
                text: 'This browser does not let Atlas store data, for example because the window is private. Your changes go away with this page.',
                does: [copy],
                alarm: true,
              }
            : {
                text: 'The browser did not store your last change. It has no room for more data.',
                does: [copy, ['Try again', () => void work.retry()]],
                alarm: true,
              },
    )
    const file = this.name
    const stop = ['Stop using the file', () => void this.letGo(work.id)] as const
    const texts: Partial<Record<FileState, Parameters<Line['tell']>[1]>> = {
      ask: {
        text:
          'This model lives in ' +
          file +
          '. The browser needs your permission to use the file again. Your changes are safe in this browser.',
        does: [['Connect the file', () => void this.connect()]],
      },
      gone: {
        text:
          'Atlas does not find ' +
          file +
          '. It has a new place or a new name. Your model is safe in this browser.',
        does: [['Find the file', () => void this.find()], stop],
        alarm: true,
      },
      broken: {
        text:
          'Atlas cannot read ' +
          file +
          '. A sync program can still write it. Atlas does not write to it, and your model is safe in this browser.',
        does: [
          ['Look again', () => void this.sync()],
          ['Write my model to the file', () => void this.force()],
          stop,
        ],
        alarm: true,
      },
      newer: {
        text:
          'A newer version of Atlas wrote ' +
          file +
          '. Load this page again to get the newest Atlas. Until then, your changes stay in this browser.',
        does: [['Load again', () => location.reload()]],
        alarm: true,
      },
      two: {
        text:
          'You and another person changed this model. Atlas does not write to ' +
          file +
          ' before you choose.',
        does: [['Choose', () => void this.sync(work.id, true)]],
        alarm: true,
      },
      failed: {
        text:
          'Atlas cannot use ' +
          file +
          ' now. Another program can have it open. Your model is safe in this browser.',
        does: [['Try again', () => void this.sync()], stop],
        alarm: true,
      },
    }
    line.tell('file', (mine && texts[this.state]) || null)
  }

  /** Write over a file that Atlas cannot read. The user said so. */
  private force() {
    return this.run(async () => {
      const link = await this.link(this.work.id)
      if (!link?.handle) return
      await this.keepLink({ ...link, stamp: stampOf(await link.handle.getFile()), states: [] })
      this.clean = null
      await this.sync()
    })
  }

  /** Ask which of two states stays. */
  private choose({ file, mine, theirs, base, merged }: Dispute): Promise<Choice> {
    this.asking = true
    const lines = (m: ModelInput) => {
      if (!base && m === mine) return [el('p', {}, capabilities(m))]
      const from = base ?? mine
      const d = changes(from, m)
      const more = d.lines.length - 4
      return [
        el('p', {}, (base ? 'Changes: ' : 'The difference: ') + inWords(from, m, d)),
        el(
          'ul',
          {},
          ...d.lines.slice(0, 4).map((l) => el('li', {}, l.text)),
          more > 0 && el('li', {}, 'And ' + more.toLocaleString('en-GB') + ' more'),
        ),
      ]
    }
    return new Promise<Choice>((done) => {
      let choice: Choice = 'later'
      const pick = (c: Choice) => () => {
        choice = c
        dialog.close()
      }
      const other = file ? 'The state in ' + file : 'The state in the other tab'
      const side = (title: string, m: ModelInput, c: Choice, label: string) =>
        el(
          'section',
          {},
          el('h3', {}, title),
          lines(m),
          el('button', { type: 'button', onclick: pick(c) }, label),
        )
      const dialog = el(
        'dialog',
        { class: 'two', 'aria-labelledby': 'two-title' },
        el(
          'h2',
          { id: 'two-title' },
          !file
            ? 'Two tabs changed this model'
            : base
              ? 'You and another person changed this model'
              : 'Your model and the file are different',
        ),
        el(
          'p',
          {},
          'Atlas keeps both states as versions, so nothing is lost. Which one do you want to use now?',
        ),
        merged.model &&
          el(
            'section',
            { class: 'two-both' },
            el('h3', {}, 'Both together'),
            merged.conflicts.length > 0 && [
              el(
                'p',
                {},
                'Both sides changed ' +
                  plural(merged.conflicts.length, 'thing') +
                  '. There, your state stays:',
              ),
              el(
                'ul',
                {},
                ...merged.conflicts
                  .slice(0, 8)
                  .map((c) => el('li', {}, c.name + ': ' + c.mine + ', and not ' + c.theirs)),
              ),
            ],
            el('button', { type: 'button', class: 'solid', onclick: pick('both') }, 'Use both together'),
          ),
        el(
          'div',
          { class: 'two-sides' },
          side('Your state', mine, 'mine', 'Use mine'),
          side(other, theirs, 'theirs', file ? 'Use the one in the file' : 'Use the one of the other tab'),
        ),
        !!file && el('button', { type: 'button', class: 'link', onclick: pick('later') }, 'Decide later'),
      )
      dialog.addEventListener('close', () => {
        dialog.remove()
        this.asking = false
        done(choice)
      })
      document.body.append(dialog)
      dialog.showModal()
    })
  }
}
