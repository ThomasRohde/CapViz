import { createAtlas, withIds } from '@trohde/capviz'
import type { ModelInput, ReadingPlan } from '@trohde/capviz'
import { isoDay } from './dates.js'
import type { Card, Version } from './store.js'

// What is in a file of Atlas. All here is pure: it takes a text and gives a model, or a reason why not.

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
  /** When a person changed the model the last time. */
  changed?: number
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
export type Found =
  | { kind: 'model'; one: FileModel }
  | { kind: 'backup'; made: number; all: FileModel[]; bad: string[] }
  | { kind: 'other' }

export const format = 1
export const backupName = 'capviz-atlas-backup'

/** A reason why Atlas cannot use a file. The text is for the user. */
export class FileError extends Error {
  constructor(
    public why: 'broken' | 'newer',
    message: string,
  ) {
    super(message)
  }
}

export function toText(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
export const toBytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

export const isObject = (v: unknown): v is Record<string, unknown> =>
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
          asOf: isoDay(x.asOf),
          note: textOf(x.note),
          edited: numberOf(x.edited),
          ...(isObject(x.extra) && { extra: x.extra }),
          ...(isObject(x.plan) && { plan: x.plan as unknown as ReadingPlan }),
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
    changed: numberOf(b.changed),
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
export function modelOf(data: Record<string, unknown>): FileModel {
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

/** The model in the file where a model lives. Another program can write it too, without the data of Atlas. */
export function readModel(text: string, name: string): FileModel {
  const found = readText(text, name)
  if (found.kind === 'model') return found.one
  if (found.kind === 'other')
    try {
      return modelOf(JSON.parse(text) as Record<string, unknown>)
    } catch (error) {
      if (error instanceof FileError) throw error
    }
  throw new FileError('broken', 'There is no capability model in this file')
}
