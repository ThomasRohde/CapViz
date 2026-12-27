import { viewOf, views } from '@trohde/capviz'
import type { Atlas, Encoding, View } from '@trohde/capviz'
import { samples } from './samples.js'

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

export const known = (id: string | null) => !!id && views.some((v) => v.id === id)

/**
 * All that the address says. For a model of the user, it stands behind the `#`, because an id can have a name from
 * the model, such as `project-falcon`. A browser never sends that part to the website.
 */
export const inAddress = () => new URLSearchParams(location.search + '&' + location.hash.slice(1))

export function readAddress(q = inAddress()): State {
  const view = q.get('view')
  const shown = known(view) ? view! : 'map'
  // A link of version 1.0 has the levels in `level`. That is also the slider of Sea level.
  const old = shown === 'sealevel' ? null : q.get('level')
  const reserved = [
    'view',
    'model',
    'select',
    'focus',
    'levels',
    'theme',
    'with',
    'embed',
    'where',
    'finding',
    'asked',
    'only',
  ]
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
  return (samples.some((x) => x.id === s.model) ? '?' : '#') + q
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
/**
 * An address can name a column that the model does not have, for example after a new name. Find the column with almost
 * the same name, or take the name out. The answer has the names that nobody knows.
 */
export function knownColumns(s: State, atlas: Atlas): string[] {
  const lost: string[] = []
  const all = [...atlas.measures.values(), ...atlas.sets.values()]
  for (const [view, channels] of Object.entries(s.encode))
    s.encode[view] = Object.fromEntries(
      Object.entries(channels).flatMap(([channel, id]) => {
        const ids = id.split(',').map((one) => {
          if (all.some((m) => m.id === one)) return one
          const near = all.find((m) => plain(m.id) === plain(one) || plain(m.label) === plain(one))
          if (!near) lost.push(one)
          return near?.id
        })
        return ids.every((one) => one !== undefined) ? [[channel, ids.join(',')]] : []
      }),
    )
  return lost
}

export const encodingOf = (s: State, view: View): Encoding | undefined => s.encode[view.id]
