import type { ModelInput, ReadingPlan } from '@trohde/capviz'

/** What Atlas knows about a model of the user, without the model itself. A list of these is fast to read. */
export interface Card {
  id: string
  name: string
  /** The times in milliseconds. */
  made: number
  changed: number
  /** The number of capabilities at all levels. */
  count: number
  /** Where it comes from: the name of a file, or the name of a sample. */
  origin?: { file?: string; sample?: string; kind?: string; at: number }
  /** How the user wants this file to be read. The next version of the file is read in the same way. */
  plan?: ReadingPlan
  /** The address with the last view, without the `?`. */
  last?: string
  /** Other data that belongs to the model, such as a deck. Plain JSON, one value for each key. */
  extra?: Record<string, unknown>
  /** When the user put it in the bin. */
  gone?: number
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
  /** One sentence about what is different from the version before. */
  note?: string
}

type Table = 'cards' | 'models' | 'versions' | 'bodies'
const tables: Table[] = ['cards', 'models', 'versions', 'bodies']

const wait = <T>(r: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    r.onsuccess = () => done(r.result)
    r.onerror = () => fail(r.error ?? new Error('The browser did not store the data'))
  })

/** A database of this browser, or only the memory of the page when the browser refuses one. */
class Store {
  private db: Promise<IDBDatabase | null> | null = null
  private readonly memory = new Map<Table, Map<string, unknown>>(tables.map((t) => [t, new Map()]))
  /** False when the data goes away with the page, for example in a private window. */
  lasting = true

  private open() {
    return (this.db ??= new Promise((done) => {
      const refuse = () => {
        this.lasting = false
        done(null)
      }
      try {
        const r = indexedDB.open('capviz-atlas', 1)
        r.onupgradeneeded = () => {
          for (const t of tables) if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t)
        }
        r.onsuccess = () => {
          // Another tab with a newer Atlas may change the database, so this one lets go.
          r.result.onversionchange = () => r.result.close()
          done(r.result)
        }
        r.onerror = refuse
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
  async all<T>(table: Table): Promise<T[]> {
    const db = await this.open()
    if (!db) return [...this.memory.get(table)!.values()] as T[]
    return wait(db.transaction(table).objectStore(table).getAll() as IDBRequest<T[]>)
  }
  /** Write some values together: all of them, or none. `undefined` removes a value. */
  async put(values: readonly (readonly [table: Table, id: string, value: unknown])[]): Promise<void> {
    if (!values.length) return
    const db = await this.open()
    if (!db) {
      for (const [t, id, v] of values)
        if (v === undefined) this.memory.get(t)!.delete(id)
        else this.memory.get(t)!.set(id, v)
      return
    }
    const names = [...new Set(values.map(([t]) => t))]
    const change = db.transaction(names, 'readwrite')
    for (const [t, id, v] of values)
      if (v === undefined) change.objectStore(t).delete(id)
      else change.objectStore(t).put(v, id)
    await new Promise<void>((done, fail) => {
      change.oncomplete = () => done()
      change.onabort = change.onerror = () =>
        fail(change.error ?? new Error('The browser did not store the data'))
    })
  }
}

export const store = new Store()

export const newId = (kind: 'm' | 'v') =>
  kind +
  '-' +
  [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(36).padStart(2, '0')).join('')

/** The models of the user, the last changed one first. */
export async function cards(gone = false): Promise<Card[]> {
  const all = await store.all<Card>('cards')
  return all.filter((c) => !!c.gone === gone).sort((a, b) => b.changed - a.changed)
}

/** Atlas before version 1.6 kept one model, in another place. Take it over one time. */
export async function takeOld(count: (m: ModelInput) => number) {
  const key = 'capviz-atlas-model'
  try {
    const text = localStorage.getItem(key)
    if (!text) return
    const model = JSON.parse(text) as ModelInput
    const now = Date.now()
    const card: Card = {
      id: newId('m'),
      name: model.name ?? 'My model',
      made: now,
      changed: now,
      count: count(model),
      origin: { at: now },
    }
    await store.put([
      ['cards', card.id, card],
      ['models', card.id, model],
    ])
    if (store.lasting) localStorage.removeItem(key)
  } catch {
    // The old text is not a model, or the browser refuses. Then there is nothing to take over.
  }
}
