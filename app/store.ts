import type { ModelInput, ReadingPlan } from '@trohde/capviz'

/** What Atlas knows about a model of the user, without the model itself. A list of these is fast to read. */
export interface Card {
  id: string
  name: string
  /** The times in milliseconds. */
  made: number
  changed: number
  /** Its size in the words of all texts: `87 capabilities in 8 domains and 24 groups`. */
  size: string
  /** A single capability at the top is a domain of the map. Without this, it is the company, and the map hides it. */
  root?: boolean
  /**
   * Where it comes from: the name of a file, the name of a sample, or the name of another `model`. `kind` tells how:
   * `list`, `empty`, `copy`, `version`, `backup`, or the kind of the file.
   */
  origin?: { file?: string; sample?: string; model?: string; kind?: string; at: number }
  /** How the user wants this file to be read. The next version of the file is read in the same way. */
  plan?: ReadingPlan
  /** The address with the last view, without the `?`. */
  last?: string
  /** When the user opened it the last time. */
  opened?: number
  /** Other data that belongs to the model, such as a deck. Plain JSON, one value for each key. */
  extra?: Record<string, unknown>
  /** The version that the user compares the model with. */
  against?: string
  /** The versions that the user removed. A shared file must not bring them back. */
  dropped?: string[]
  /** When the user put it in the bin. */
  gone?: number
  /** The number of writes. A tab does not write over a model that another tab wrote after its last look. */
  rev?: number
  /** The last write of the model itself: its number, and the page that did it. */
  wrote?: { rev: number; by: string }
}

/** A state of a model that Atlas keeps. */
export interface Version {
  id: string
  model: string
  at: number
  name: string
  /**
   * `import`: as the file gave it. `update`: just before and after a newer file. `named`: the user kept it.
   * `auto`: Atlas kept it before a large change. `restore`: just before the user went back to an older one.
   */
  why: 'import' | 'update' | 'named' | 'auto' | 'restore'
  count: number
  /** From when the values are: `2026-12-26`. */
  asOf?: string
  /** One sentence about what is different from the version before. */
  note?: string
  /** When the user gave it another name. */
  edited?: number
  /** What is different from the version `since`, after Atlas compared the two. */
  sum?: { since: string; text: string }
  /**
   * What stood beside the model, when two people changed it at the same time: all of it, so an empty `extra` says that
   * there was nothing. Without `extra`, the version has only the model.
   */
  extra?: Record<string, unknown>
  plan?: ReadingPlan
}

type Table = 'cards' | 'models' | 'versions' | 'bodies' | 'pictures' | 'files'
type Write = readonly [table: Table, id: string, value: unknown]
const tables: Table[] = ['cards', 'models', 'versions', 'bodies', 'pictures', 'files']

/** What one tab tells the other ones. */
export interface News {
  /** `model`: a model or its card has a new state. `versions`: its versions changed. `file`: its file changed. */
  what: 'model' | 'versions' | 'file'
  id: string
  rev?: number
}

const wait = <T>(r: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    r.onsuccess = () => done(r.result)
    r.onerror = () => fail(r.error ?? new Error('The browser did not store the data'))
  })
const finished = (change: IDBTransaction) =>
  new Promise<void>((done, fail) => {
    change.oncomplete = () => done()
    change.onabort = change.onerror = () =>
      fail(change.error ?? new Error('The browser did not store the data'))
  })

/** The words of the browser about its room are for a program. These are for the user. */
const problem = (error: unknown) =>
  isFull(error)
    ? new DOMException('This browser has no more room for data of Atlas', 'QuotaExceededError')
    : error
export const isFull = (error: unknown) =>
  error instanceof DOMException && error.name === 'QuotaExceededError'

/** A database of this browser, or only the memory of the page when the browser refuses one. */
class Store {
  private db: Promise<IDBDatabase | null> | null = null
  private readonly memory = new Map<Table, Map<string, unknown>>(tables.map((t) => [t, new Map()]))
  private readonly channel = 'BroadcastChannel' in window ? new BroadcastChannel('capviz-atlas') : null
  /** False when the data goes away with the page, for example in a private window. */
  lasting = true
  /** A newer Atlas in another tab changed the database, so this page must load again. */
  outdated = false
  /** True when the memory of this page holds a model that goes away with the page. */
  get loose() {
    return !this.lasting && this.memory.get('cards')!.size > 0
  }
  /** Why the data goes away with the page. */
  get refused() {
    return this.outdated
      ? 'A newer Atlas uses the data in this browser, so this page cannot store data. Load the page again to get the newest Atlas.'
      : 'This browser does not let Atlas store data, for example because the window is private.'
  }

  private open() {
    return (this.db ??= new Promise((done) => {
      const refuse = () => {
        this.lasting = false
        done(null)
      }
      try {
        const r = indexedDB.open('capviz-atlas', 2)
        r.onupgradeneeded = () => {
          for (const t of tables) if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t)
        }
        r.onsuccess = () => {
          const db = r.result
          // Another tab with a newer Atlas may change the database, so this one lets go.
          db.onversionchange = () => {
            db.close()
            this.outdated = true
            this.lasting = false
          }
          // The browser closes it when the user deletes the data of the site. The next call opens a new one.
          db.onclose = () => (this.db = null)
          done(db)
        }
        r.onerror = () => {
          this.outdated = r.error?.name === 'VersionError'
          refuse()
        }
        r.onblocked = refuse
      } catch {
        refuse()
      }
    }))
  }

  async get<T>(table: Table, id: string): Promise<T | undefined> {
    const db = await this.open()
    if (!db) return this.memory.get(table)!.get(id) as T | undefined
    return wait(db.transaction(table).objectStore(table).get(id) as IDBRequest<T | undefined>)
  }
  /** Some values of one moment: no write of another page comes between them. */
  async together(places: readonly (readonly [table: Table, id: string])[]): Promise<unknown[]> {
    const db = await this.open()
    if (!db) return places.map(([t, id]) => this.memory.get(t)!.get(id))
    const look = db.transaction([...new Set(places.map(([t]) => t))])
    return Promise.all(places.map(([t, id]) => wait(look.objectStore(t).get(id))))
  }
  async all<T>(table: Table): Promise<T[]> {
    const db = await this.open()
    if (!db) return [...this.memory.get(table)!.values()] as T[]
    return wait(db.transaction(table).objectStore(table).getAll() as IDBRequest<T[]>)
  }
  async keys(table: Table): Promise<string[]> {
    const db = await this.open()
    if (!db) return [...this.memory.get(table)!.keys()]
    return wait(db.transaction(table).objectStore(table).getAllKeys() as IDBRequest<string[]>)
  }
  /** Write some values together: all of them, or none. `undefined` removes a value. */
  async put(values: readonly Write[]): Promise<void> {
    await this.write(values)
  }
  /**
   * The same as `put` for a model that has the card `card.rev`. When another tab wrote the model after that,
   * nothing happens, and the answer is the card of the other tab. The answer is `gone` when another tab deleted it.
   */
  async save(card: Card, values: readonly Write[] = []): Promise<Card | 'gone' | null> {
    const rev = (card.rev ?? 0) + 1
    const model = values.some(([t, id, v]) => t === 'models' && id === card.id && v !== undefined)
    const wrote = model ? { rev, by: page } : card.wrote
    const had = await this.write([['cards', card.id, { ...card, rev, wrote }], ...values], card)
    if (!had) Object.assign(card, { rev, wrote })
    return had
  }

  private async write(values: readonly Write[], guard?: Card): Promise<Card | 'gone' | null> {
    if (!values.length) return null
    const db = await this.open()
    /** What stands in the way of this write. A card without a number was never in the store. */
    const other = (had: Card | undefined) =>
      !guard ? null : !had ? (guard.rev ? 'gone' : null) : (had.rev ?? 0) !== (guard.rev ?? 0) ? had : null
    if (!db) {
      const stop = other(guard && (this.memory.get('cards')!.get(guard.id) as Card | undefined))
      if (stop) return stop
      for (const [t, id, v] of values)
        if (v === undefined) this.memory.get(t)!.delete(id)
        else this.memory.get(t)!.set(id, v)
      return null
    }
    const change = db.transaction([...new Set(values.map(([t]) => t))], 'readwrite')
    const end = finished(change)
    try {
      if (guard) {
        const stop = other(
          await wait(change.objectStore('cards').get(guard.id) as IDBRequest<Card | undefined>),
        )
        if (stop) {
          await end
          return stop
        }
      }
      for (const [t, id, v] of values)
        if (v === undefined) change.objectStore(t).delete(id)
        else change.objectStore(t).put(v, id)
      // A page that closes has no time to wait for the end.
      change.commit?.()
    } catch (error) {
      end.catch(() => {})
      try {
        change.abort()
      } catch {
        // It ended by itself.
      }
      throw problem(error)
    }
    await end.catch((error) => {
      throw problem(error)
    })
    return null
  }

  /** Tell the other tabs of this browser. */
  tell(news: News) {
    this.channel?.postMessage(news)
  }
  hear(f: (news: News) => void) {
    this.channel?.addEventListener('message', (e: MessageEvent<News>) => f(e.data))
  }
}

export const store = new Store()

/** A model, a version, or one write of a file. */
export const newId = (kind: 'm' | 'v' | 'w') =>
  kind +
  '-' +
  [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(36).padStart(2, '0')).join('')

/**
 * Two models can come from copies of one file, and then their versions have the same ids. The second model keeps such
 * a version under an id of its own, with a dot in it. The file always has the first id, which `idInFile` gives.
 */
export const ownVersionId = (version: string, model: string) => version + '.' + model
export const idInFile = (version: string) => version.split('.')[0]

/** This page, until it closes. */
export const page = newId('w')

/** The models of the user, the last changed one first. */
export async function cards(gone = false): Promise<Card[]> {
  const all = await store.all<Card>('cards')
  return all.filter((c) => !!c.gone === gone).sort((a, b) => b.changed - a.changed)
}

// The last words of a page -------------------------------------------------------------------------

/** A state of a model that the store and one page both had. */
export type Common = { model: ModelInput; extra: Card['extra'] } | null
/** What a page keeps in a hurry when it closes. The database needs more time than the page has. */
export interface Late {
  by: string
  card: Card
  /** Only when the model has a change that the store does not have. */
  model?: ModelInput
  /** The last state that the store and this page both had. */
  base?: Common
}
const lateKey = (id: string, by: string) => 'capviz-atlas-late ' + id + ' ' + by
export const late = {
  /** The last words about one model, or about all of them. */
  all(id?: string): Late[] {
    const start = id ? lateKey(id, '') : 'capviz-atlas-late '
    try {
      return Object.keys(localStorage)
        .filter((key) => key.startsWith(start))
        .map((key) => JSON.parse(localStorage.getItem(key)!) as Late)
    } catch {
      return []
    }
  },
  put(words: Late) {
    // Without the common state, Atlas asks more questions, but the change is there.
    for (const w of [words, { ...words, base: null }])
      try {
        return localStorage.setItem(lateKey(w.card.id, w.by), JSON.stringify(w))
      } catch {
        // This place has less room than the database.
      }
  },
  drop(id: string, by: string) {
    try {
      localStorage.removeItem(lateKey(id, by))
    } catch {
      // The browser refuses. Then there is nothing in it.
    }
  },
}

// Small bodies -------------------------------------------------------------------------------------

const through = async (data: BlobPart, stream: CompressionStream | DecompressionStream) =>
  new Response(new Blob([data]).stream().pipeThrough(stream))

/** A value as few bytes. An old browser cannot do this, and then the value stays as it is. */
export async function pack(value: unknown): Promise<unknown> {
  if (!('CompressionStream' in window)) return value
  const answer = await through(JSON.stringify(value), new CompressionStream('gzip'))
  return new Uint8Array(await answer.arrayBuffer())
}
export async function unpack<T>(value: unknown): Promise<T | undefined> {
  if (!(value instanceof Uint8Array)) return value as T | undefined
  const answer = await through(value as Uint8Array<ArrayBuffer>, new DecompressionStream('gzip'))
  return (await answer.json()) as T
}

/** The same content. Two models that share all their parts are the same without a look at the content. */
export const same = (a: unknown, b: unknown) =>
  a === b || (JSON.stringify(a) ?? '') === (JSON.stringify(b) ?? '')

// What stays and what goes -------------------------------------------------------------------------

const hour = 3600e3
/** How long a model stays in the bin. */
export const binDays = 30

const monthOf = (t: number) => new Date(t).getFullYear() * 12 + new Date(t).getMonth()
/** The number of a day, in the time of this computer. */
export const dayOf = (t: number) => {
  const d = new Date(t)
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / (24 * hour))
}

/**
 * The automatic versions that are not necessary any more. The last 12 of one day stay, then one for each day of two
 * weeks, one for each week of two months, and one for each month. All that a person named or imported stays.
 */
export function tooMany(list: readonly Version[], now: number): string[] {
  const seen = new Map<string, number>()
  return [...list]
    .filter((v) => v.why === 'auto' || v.why === 'restore')
    .sort((a, b) => b.at - a.at)
    .filter((v) => {
      const age = now - v.at
      const [slot, most] =
        age < 24 * hour
          ? ['now', 12]
          : age < 14 * 24 * hour
            ? ['day ' + dayOf(v.at), 1]
            : age < 60 * 24 * hour
              ? ['week ' + Math.floor((dayOf(v.at) + 3) / 7), 1]
              : ['month ' + monthOf(v.at), 1]
      const n = (seen.get(slot) ?? 0) + 1
      seen.set(slot, n)
      return n > most
    })
    .map((v) => v.id)
}

const remove = (table: Table, ids: readonly string[]): Write[] => ids.map((id) => [table, id, undefined])

export async function versionsOf(model: string): Promise<Version[]> {
  const all = await store.all<Version>('versions')
  return all.filter((v) => v.model === model).sort((a, b) => b.at - a.at)
}
export const dropVersions = (ids: readonly string[]) =>
  store.put([...remove('versions', ids), ...remove('bodies', ids)])

/** Remove a model and all that belongs to it. This has no undo. */
export async function erase(id: string) {
  const ids = (await versionsOf(id)).map((v) => v.id)
  await store.put([
    ...remove('versions', ids),
    ...remove('bodies', ids),
    ...remove('cards', [id]),
    ...remove('models', [id]),
    ...remove('files', [id]),
    ...remove('pictures', [id]),
  ])
  for (const { by } of late.all(id)) late.drop(id, by)
  store.tell({ what: 'model', id })
}

/** The models that are in the bin for a long time go. */
export async function emptyBin(now = Date.now()) {
  for (const c of await cards(true)) if (now - c.gone! > binDays * 24 * hour) await erase(c.id)
}

/** So many versions did not help the last time. */
let useless = 0
/** Versions that went for nothing, and that the browser did not take back. They wait for the next write. */
let owed: Write[] = []

/**
 * Write, also when the browser is full: first without the pictures, and then without the oldest versions that Atlas
 * kept by itself, only as many as necessary. When that does not help, they come back. `cut` hears how many went.
 */
export async function withRoom<T>(write: () => Promise<T>, cut: (n: number) => void): Promise<T> {
  const done = (answer: T) => {
    useless = 0
    if (owed.length)
      void store.put(owed).then(
        () => (owed = []),
        () => {},
      )
    return answer
  }
  let full: unknown
  /** The answer in a list, or null when the browser is still full. */
  const go = async () => {
    try {
      return [done(await write())] as const
    } catch (error) {
      if (!isFull(error)) throw error
      full = error
      return null
    }
  }
  let answer = await go()
  if (answer) return answer[0]
  const pictures = await store.keys('pictures')
  if (pictures.length) {
    await store.put(remove('pictures', pictures))
    if ((answer = await go())) return answer[0]
  }
  // A state from before the user went back to an older one has no other copy, so it stays.
  const auto = (await store.all<Version>('versions'))
    .filter((v) => v.why === 'auto')
    .sort((a, b) => a.at - b.at)
  if (auto.length <= useless) throw full
  const gone: Write[] = []
  for (const [i, v] of auto.entries()) {
    gone.push(['versions', v.id, v], ['bodies', v.id, await store.get('bodies', v.id)])
    await dropVersions([v.id])
    if ((answer = await go())) {
      cut(i + 1)
      return answer[0]
    }
    // Does the browser take the first one back? If not, no other one may go.
    if (!i)
      try {
        await store.put(gone)
        await dropVersions([v.id])
      } catch {
        break
      }
  }
  useless = auto.length
  await store.put(gone).catch(() => owed.push(...gone))
  throw full
}

/** Atlas before version 1.6 kept one model, in another place. Take it over one time. */
let old: Promise<string | undefined> | null = null
/** The answer is the id of the model that came from there. */
export const takeOld = (size: (m: ModelInput) => string) => (old ??= moveOld(size))
async function moveOld(size: (m: ModelInput) => string): Promise<string | undefined> {
  const key = 'capviz-atlas-model'
  try {
    const text = localStorage.getItem(key)
    if (!text) return undefined
    const model = JSON.parse(text) as ModelInput
    const now = Date.now()
    const card: Card = {
      id: newId('m'),
      name: model.name ?? 'My model',
      made: now,
      changed: now,
      size: size(model),
      origin: { at: now },
    }
    await store.put([
      ['cards', card.id, card],
      ['models', card.id, model],
    ])
    if (store.lasting) localStorage.removeItem(key)
    return card.id
  } catch {
    // The old text is not a model, or the browser refuses. Then there is nothing to take over.
    return undefined
  }
}
