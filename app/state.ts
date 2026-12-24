import { viewOf, views } from '@trohde/capviz'
import type { Encoding, ModelInput, View } from '@trohde/capviz'

export interface Sample {
  id: string
  name: string
  file: string
}
export const samples: Sample[] = [
  { id: 'retail-bank', name: 'Retail bank', file: '../models/retail-bank.json' },
  { id: 'insurer', name: 'Insurer', file: '../models/insurer.json' },
  { id: 'online-retailer', name: 'Online retailer', file: '../models/online-retailer.json' },
  { id: 'manufacturer', name: 'Manufacturer', file: '../models/manufacturer.json' },
  { id: 'telecom-operator', name: 'Telecom operator', file: '../models/telecom-operator.json' },
  { id: 'electricity-grid', name: 'Electricity grid', file: '../models/electricity-grid.json' },
  { id: 'city-hospital', name: 'City hospital', file: '../models/city-hospital.json' },
  { id: 'university', name: 'University', file: '../models/university.json' },
  {
    id: 'universal-bank',
    name: 'Universal bank, 3,000 capabilities',
    file: '../models/universal-bank.json',
  },
  { id: 'small-city', name: 'Small city, names only', file: '../models/small-city.json' },
]

/** What the user looks at. All of it is in the address, so a link shows the same thing. */
export interface State {
  model: string
  view: string
  second: string | null
  select: string | null
  /** The opened capability. */
  focus: string | null
  /** The number of levels, or null for the best number for the view and its size. */
  level: number | null
  dark: boolean
  params: Record<string, string | number>
  /** The measure of each channel, for each view. */
  encode: Record<string, Record<string, string>>
}

const storage = 'capviz-atlas-model'
const own = 'own'

export const known = (id: string | null) => !!id && views.some((v) => v.id === id)

export function readAddress(search = location.search): State {
  const q = new URLSearchParams(search)
  const view = q.get('view')
  const shown = known(view) ? view! : 'map'
  // A link of version 1.0 has the levels in `level`. That is also the slider of Sea level.
  const old = shown === 'sealevel' ? null : q.get('level')
  const reserved = ['view', 'model', 'select', 'focus', 'levels', 'theme', 'with', 'embed']
  if (old) reserved.push('level')
  const state: State = {
    model: q.get('model') ?? samples[0].id,
    view: shown,
    second: known(q.get('with')) ? q.get('with') : null,
    select: q.get('select'),
    focus: q.get('focus'),
    level: Number(q.get('levels') ?? old) || null,
    dark: q.has('theme') ? q.get('theme') === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches,
    params: {},
    encode: {},
  }
  const channels = viewOf(state.view).channels.map((c) => c.key)
  for (const [k, v] of q) {
    if (reserved.includes(k)) continue
    if (k.startsWith('by-') && channels.includes(k.slice(3)))
      (state.encode[state.view] ??= {})[k.slice(3)] = v
    else state.params[k] = v !== '' && Number.isFinite(Number(v)) ? Number(v) : v
  }
  return state
}

export function writeAddress(s: State, params: Readonly<Record<string, string | number>>) {
  const q = new URLSearchParams()
  q.set('view', s.view)
  if (s.model !== samples[0].id) q.set('model', s.model)
  if (s.second) q.set('with', s.second)
  if (s.select) q.set('select', s.select)
  if (s.focus) q.set('focus', s.focus)
  if (s.level) q.set('levels', String(s.level))
  for (const [k, v] of Object.entries(s.encode[s.view] ?? {})) q.set('by-' + k, v)
  const follows = viewOf(s.view).follows
  for (const [k, v] of Object.entries(params)) if (k !== follows || v !== s.select) q.set(k, String(v))
  q.set('theme', s.dark ? 'dark' : 'light')
  return '?' + q
}

/** The model that the user gave. It stays in this browser. */
export const mine = {
  read(): ModelInput | null {
    try {
      const text = localStorage.getItem(storage)
      return text ? (JSON.parse(text) as ModelInput) : null
    } catch {
      return null
    }
  },
  write(model: ModelInput) {
    try {
      localStorage.setItem(storage, JSON.stringify(model))
    } catch {
      // A private window can refuse. The model still works until the page closes.
    }
  },
  id: own,
}

const loaded = new Map<string, ModelInput>()
export async function loadModel(id: string): Promise<ModelInput> {
  if (id === own) {
    const model = loaded.get(own) ?? mine.read()
    if (model) return model
  }
  const sample = samples.find((s) => s.id === id) ?? samples[0]
  const had = loaded.get(sample.id)
  if (had) return had
  const r = await fetch(new URL(sample.file, document.baseURI))
  if (!r.ok) throw new Error('Could not read the model ' + sample.name)
  const model = (await r.json()) as ModelInput
  loaded.set(sample.id, model)
  return model
}
export const keepModel = (id: string, model: ModelInput) => loaded.set(id, model)

export const encodingOf = (s: State, view: View): Encoding | undefined => s.encode[view.id]
