import { withIds } from '@trohde/capviz'
import type { ModelInput } from '@trohde/capviz'
import { el, plural, save } from './dom.js'
import {
  backupName,
  FileError,
  format,
  isObject,
  modelOf,
  readModel,
  readText,
  toBytes,
  toText,
} from './file-format.js'
import type { Beside, FileModel, Found } from './file-format.js'
import type { Line, Told } from './line.js'
import {
  cards,
  dropVersions,
  idInFile,
  isFull,
  newId,
  ownVersionId,
  pack,
  same,
  store,
  tooMany,
  unpack,
  versionsOf,
} from './store.js'
import type { Card, Version } from './store.js'
import { stamp } from './time.js'
import { changes, inWords } from './versions.js'
import { apart, sameFacts, sizeOf, together } from './work.js'
import type { Choice, Dispute, Facts, Work } from './work.js'

// The way to the file -----------------------------------------------------------------------------

/** What Chrome and Edge give for a file. TypeScript does not know all of it. */
export interface Handle extends FileSystemFileHandle {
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
/** The user closed the window of the browser without a choice. */
const closed = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'
const errorName = (error: unknown) => (error instanceof DOMException ? error.name : '')

/** The plan and the origin go through the file together with the other data. */
const sideOf = (card: Facts, model: ModelInput): Side => ({ model, extra: together(card) })
const sameSide = (a: Side, b: Side) => same(a.model, b.model) && same(a.extra ?? {}, b.extra ?? {})

/** What the rest of the page does for this part. */
export interface FilePage {
  /** Open a model of this browser. */
  open(id: string): Promise<void>
  /** Open a file of any kind. The page asks `take` first. */
  take(file: File, handle: Handle | null): Promise<void>
  /** Say one sentence at a place that the user sees now. */
  say(text: string): void
}

/** How the browser keeps the data. */
export interface Safety {
  /** True: the browser promised to keep the data. */
  promised: boolean
  used?: number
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
  /** The disk with the file has no room. */
  private full = false
  private asking = false
  /** The time of the last backup of this page. A full browser cannot store it. */
  private backed = 0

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
    this.full = name === 'QuotaExceededError'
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
      if (((await handle.queryPermission?.(mode)) ?? 'granted') !== 'granted') return 'ask'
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
      if (seen !== link.stamp) theirs = readModel(await file.text(), file.name)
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
    const [card, model] = await work.stored(id)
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
    // A program that does not know Atlas can write only the model. The facts beside it did not change then.
    const only = !beside.trail.length && !beside.extra && !beside.plan
    const other: Side = only
      ? { model: theirs.model, extra: (base ?? mine.side).extra }
      : sideOf(beside, theirs.model)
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
        this.page.say(
          'Another person or computer changed this model: ' + words + '. Atlas took it from ' + file,
        )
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
      if (words !== 'No changes')
        this.page.say('Atlas put the changes from ' + file + ' into your model: ' + words)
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
    const choice = await work.settle(dispute, apart(extra), apart(other.extra))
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
          (v.why !== 'auto' && v.why !== 'restore' && !link.versions.includes(idInFile(v.id))),
      ) || !!card?.dropped?.some((d) => link.versions.includes(d))
    )
  }

  /** Take the versions of the file that are not here. */
  private async intake(id: string, beside: Beside) {
    const all = await store.all<Version>('versions')
    const here = new Map(all.flatMap((v) => (v.model === id ? [[idInFile(v.id), v] as const] : [])))
    const others = new Set(all.flatMap((v) => (v.model === id ? [] : [v.id])))
    const card = id === this.work.id ? this.work.card : await store.get<Card>('cards', id)
    const known = new Set(card?.dropped)
    const gone = new Set([...known, ...(beside.dropped ?? [])])
    let news = false
    for (const { body, ...v } of beside.versions) {
      const had = here.get(v.id)
      if (gone.has(v.id)) continue
      if (had) {
        if ((v.edited ?? 0) <= (had.edited ?? 0)) continue
        await store.put([['versions', had.id, { ...had, name: v.name, why: v.why, edited: v.edited }]])
      } else {
        const kept = typeof body === 'string' ? await this.checked(body) : body
        if (!kept) continue
        const own = others.has(v.id) ? ownVersionId(v.id, id) : v.id
        await store.put([
          ['versions', own, { ...v, id: own, model: id }],
          ['bodies', own, kept],
        ])
      }
      news = true
    }
    const old = (beside.dropped ?? []).flatMap((d) => here.get(d)?.id ?? [])
    if (old.length) await dropVersions(old)
    if (gone.size > known.size) await this.work.keepDropped(id, [...gone])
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
      versions.push({ ...v, id: idInFile(v.id), body })
    }
    const beside: Beside = {
      format,
      id,
      trail: next.trail,
      saved: new Date().toISOString(),
      made: card.made,
      changed: card.changed,
      // The facts that the link remembers. The user can change them while Atlas reads the versions.
      ...apart(side.extra),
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
      if (!closed(error)) this.page.say(error instanceof Error ? error.message : String(error))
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
      if (await this.take(file, handle, id)) return
      return this.page.say(
        'There is something else in ' + file.name + ', so Atlas did not write to it. Choose a new file',
      )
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
    this.page.say('This model now lives in ' + handle.name + '. Atlas writes each change to it')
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
    this.page.say(
      'The file ' + name + ' has the model and its versions. Open it with Atlas on another computer',
    )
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
        return this.page.say('The browser did not get your permission. Your changes stay in this browser')
      await this.sync()
      if (this.state === 'same') this.page.say('The model and ' + link.name + ' are the same again')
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
        await this.page.take(await handle.getFile(), handle)
      })
    return new Promise<void>((done) => {
      const input = el('input', {
        type: 'file',
        accept: '.json,.xlsx,.xlsm,.xml,.archimate,.csv,.tsv,.txt',
        onchange: () => {
          const file = input.files?.[0]
          done(file && this.run(() => this.page.take(file, null)))
        },
        oncancel: () => done(),
      })
      input.click()
    })
  }

  /** The way to a dropped file, so that Atlas can write to it. The browser gives it only before the event ends. */
  async wayTo(item: DataTransferItem | undefined, name: string): Promise<Handle | null> {
    if (!this.live || !/\.json$/i.test(name)) return null
    const from = item as
      | (DataTransferItem & { getAsFileSystemHandle?(): Promise<Handle | null> })
      | undefined
    return (await from?.getAsFileSystemHandle?.().catch(() => null)) ?? null
  }

  /**
   * Open a file of Atlas or a backup. The answer is false for all other files, and then nothing happened. `into` is the
   * model that must live in the file.
   */
  async take(file: File, handle: Handle | null, into?: string): Promise<boolean> {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
    const zip = head[0] === 0x50 && head[1] === 0x4b
    if (zip || !/\.json$/i.test(file.name)) return false
    const found = readText(await file.text(), file.name)
    if (found.kind === 'other') return false
    if (found.kind === 'backup') await this.restore(found)
    else await this.takeModel(found.one, file, handle, into)
    return true
  }

  /** A file of Atlas that came in another way, for example through the dialog for all files. */
  given(data: ModelInput): boolean {
    if (!isObject(data.atlas)) return false
    void this.run(() => this.takeModel(modelOf(data as Record<string, unknown>), null, null))
    return true
  }

  /** Keep a model from a file with its versions. A version that another model has here gets an id of its own. */
  private async add({ model, beside }: FileModel, id: string, about: Partial<Card>) {
    const here = new Set((await store.all<Version>('versions')).map((v) => v.id))
    const versions: [Version, unknown][] = []
    for (const { body, ...v } of beside.versions) {
      const kept = typeof body === 'string' ? await this.checked(body) : body
      if (kept)
        versions.push([{ ...v, id: here.has(v.id) ? ownVersionId(v.id, id) : v.id, model: id }, kept])
    }
    const now = Date.now()
    const { extra, plan, root, dropped, made = now, origin = about.origin } = beside
    const changed = Math.min(beside.changed ?? now, now)
    await this.work.add(
      model,
      { extra, plan, root, dropped, made, changed, ...about, origin, id },
      versions,
    )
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
      id = two ? undefined : (await work.stored(beside.id))[0] && beside.id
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
      const taken = beside.id && (await work.stored(beside.id))[0]
      id = !beside.id || taken ? newId('m') : beside.id
      const origin = { file: link.name, kind: 'atlas', at: Date.now() }
      await this.add(one, id, { origin, ...(model.name && { name: model.name }) })
      link.id = id
      await this.learn(link, one, handle && file ? stampOf(file) : '')
      this.loose.delete(id)
      await this.keepLink(link)
      await this.page.open(id)
      this.page.say(
        handle
          ? 'This model lives in ' + link.name + '. Atlas writes each change to it'
          : 'Atlas opened the model with its ' + plural(beside.versions.length, 'version'),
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
    if (answer === 'same' && same(before, work.model))
      this.page.say('This file and your model are the same')
    this.put('copy')
  }

  // The backup --------------------------------------------------------------------------------------

  /** One file with all models and all their versions. */
  backup() {
    return this.run(async () => {
      await this.work.flush()
      await this.work.settled()
      const list = await this.work.list()
      const models: string[] = []
      for (const c of list) models.push((await this.text(c.id)).text)
      const made = new Date()
      const day = [made.getFullYear(), made.getMonth() + 1, made.getDate()]
        .map((n) => String(n).padStart(2, '0'))
        .join('-')
      const head = { format: backupName, version: format, made: made.toISOString() }
      const text = JSON.stringify(head).slice(0, -1) + ',"models":[' + models.join(',') + ']}'
      save(backupName + '-' + day + '.json', new Blob([text], { type: 'application/json' }))
      this.backed = Date.now()
      await store.put([['files', 'backup', { at: this.backed }]]).catch(() => {})
      const bin = (await cards(true).catch(() => [])).length
      this.page.say(
        'The backup has ' +
          plural(list.length, 'model') +
          ' with all versions. ' +
          (bin
            ? (bin === 1 ? 'The model' : 'The ' + plural(bin, 'model')) + ' in the bin did not go into it. '
            : '') +
          'It is in your downloads, and Open a file reads it back',
      )
      return true
    })
  }

  /** Bring back the models of a backup. A model that is here never goes away. */
  private async restore({ all, made, bad }: Extract<Found, { kind: 'backup' }>) {
    await this.work.flush()
    let came = 0,
      equal = 0,
      other = 0
    const copies: string[] = []
    const noRoom: string[] = []
    for (const { model, beside } of all) {
      const [had, stored] = beside.id ? await this.work.stored(beside.id) : []
      if (had && stored && same(withIds(stored), model)) {
        await this.intake(had.id, beside)
        // The model is the same, but not what stands beside it, such as the dismissed checks. Both states stay.
        if (!sameFacts(had, beside)) {
          await this.work.once('Backup of ' + stamp(made || Date.now()), model, beside, had.id)
          other++
        }
        if (had.gone) {
          await this.work.bin(had.id, false)
          came++
        } else equal++
        continue
      }
      const id = beside.id && !had ? beside.id : newId('m')
      const name = (model.name ?? 'My model') + (had ? ', backup of ' + stamp(made || Date.now()) : '')
      try {
        await this.add({ model: { ...model, name }, beside }, id, { name })
      } catch (error) {
        if (!isFull(error)) throw error
        noRoom.push(name)
        continue
      }
      if (had) copies.push(name)
      else came++
    }
    const says = [
      came && plural(came, 'model') + ' came back',
      equal && plural(equal, 'model') + (equal === 1 ? ' is' : ' are') + ' the same as here',
      other && 'Where the backup has other settings, they are in the versions of the model',
      copies.length &&
        plural(copies.length, 'model') +
          (copies.length === 1 ? ' is' : ' are') +
          ' different from here, so Atlas added ' +
          (copies.length === 1 ? 'it' : 'them') +
          ' beside yours',
      noRoom.length && 'This browser has no more room for ' + noRoom.join(', '),
      bad.length && 'Atlas cannot read ' + bad.slice(0, 3).join(', '),
    ].filter(Boolean)
    for (const f of this.watchers) f()
    this.page.say(says.join('. '))
  }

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
    return { promised: !!promised, used: size?.usage, backup: last?.at ?? (this.backed || undefined) }
  }

  // What the user must know -------------------------------------------------------------------------

  private tellLine() {
    const { work, line, name: file } = this
    const [lost] = work.unsaved
    const id = lost?.id ?? work.id
    const copy = ['Save it as a file', () => void this.run(() => this.download(id))] as const
    const again = ['Try again', () => void work.retry()] as const
    const backup = ['Download a backup of all models', () => void this.backup()] as const
    let told: Told | null = null
    const mine = lost || work.card
    if (!store.lasting && store.outdated && !store.loose)
      // The models are safe in the store. Only the last change is not there.
      told = {
        text: store.refused + (lost ? ' Save your last changes as a file first.' : ''),
        does: [...(lost ? [copy] : []), ['Load again', () => location.reload()]],
        alarm: true,
      }
    else if (!store.lasting && (mine || store.loose))
      told = {
        text: store.refused + (mine ? ' Your model goes' : ' Your models go') + ' away with this page.',
        does: [mine ? copy : backup],
        alarm: true,
      }
    else if (lost)
      told = {
        text:
          id === work.id
            ? 'The browser did not store your last change.' +
              (work.full ? ' It has no room for more data.' : '')
            : 'The browser did not store your last changes of ' +
              lost.name +
              (work.full
                ? '. It has no room for more data, so they are only in this page.'
                : '. They are only in this page.'),
        does: [copy, again],
        alarm: true,
      }
    else if (work.lost)
      told = {
        text: 'Another tab deleted this model. It is only on this page now. A change makes a new model of it.',
        does: [['Keep it as a new model', () => void work.retry()], copy],
        alarm: true,
      }
    else if (work.room)
      told = {
        text: work.room,
        does: [backup, ['Close', () => work.read()]],
      }
    line.tell('store', told)
    const look = (label: string) => [label, () => void this.sync()] as const
    const stop = ['Stop using the file', () => void this.letGo(work.id)] as const
    const safe = ' Your model is safe in this browser.'
    const texts: Partial<Record<FileState, readonly [text: string, ...does: Told['does']]>> = {
      ask: [
        `This model lives in ${file}. The browser needs your permission to use the file again. Your changes are safe in this browser.`,
        ['Connect the file', () => void this.connect()],
      ],
      gone: [
        `Atlas does not find ${file}. It has a new place or a new name.` + safe,
        ['Find the file', () => void this.find()],
        stop,
      ],
      broken: [
        `Atlas cannot read ${file}. A sync program can still write it. Atlas does not write to it.` + safe,
        look('Look again'),
        ['Write my model to the file', () => void this.force()],
        stop,
      ],
      newer: [
        `A newer version of Atlas wrote ${file}. Load this page again to get the newest Atlas. Until then, your changes stay in this browser.`,
        ['Load again', () => location.reload()],
      ],
      two: [
        `This model changed here and in ${file}. Atlas does not write to the file before you choose.`,
        ['Choose', () => void this.sync(work.id, true)],
      ],
      failed: [
        (this.full
          ? `Atlas could not write to ${file}. The disk has no more room.`
          : `Atlas cannot use ${file} now. Another program can have it open.`) + safe,
        look('Try again'),
        stop,
      ],
    }
    const [text, ...does] = (work.card && texts[this.state]) || ['']
    line.tell('file', text ? { text, does, alarm: this.state !== 'ask' } : null)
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
      if (!base && m === mine) return [el('p', {}, sizeOf(m, this.work.card?.root).words)]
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
              ? 'This model changed here and in the file'
              : 'Your model and the file are different',
        ),
        el('p', {}, 'Atlas keeps both states as versions. Which one do you want to use now?'),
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
