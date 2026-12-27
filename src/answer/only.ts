import { Atlas, createAtlas, isDate } from '../model/atlas.js'
import { dayOf } from '../model/day.js'
import type {
  CapabilityInput,
  ItemInput,
  MeasureInput,
  ModelInput,
  Node,
  SetInput,
} from '../model/types.js'
import type { DrawOptions, Scene } from '../scene/frame.js'
import { drawView } from '../scene/frame.js'
import { map } from '../views/map.js'
import { marksOfPart } from '../views/marks.js'
import { oldest, support } from '../views/view.js'
import type { View } from '../views/view.js'
import { listed, many } from './say.js'
import type { Found, Look } from './types.js'

/** With more names than this, a picture of only the found ones has no room for them. */
const most = 60

/**
 * True when the picture of a filter has only the found capabilities, in their domains, and not the complete map with
 * marks. Without a choice of a person, this is the picture of a short list, because a person can then read each name.
 */
export const isOnly = (
  { view, only, finding }: Pick<Look, 'view' | 'only' | 'finding'>,
  found: Pick<Found, 'ids'> | null | undefined,
) =>
  view === 'map' &&
  finding === undefined &&
  !!found?.ids.length &&
  (only ?? found.ids.length <= most) &&
  found.ids.length <= 4 * most

const kept = new WeakMap<Atlas, Map<string, Atlas>>()
/** The found capabilities and their domains as a small model. Each value is the one of the complete model. */
function small(part: Atlas, ids: readonly string[]): Atlas {
  const all = kept.get(part) ?? new Map<string, Atlas>()
  kept.set(part, all)
  const key = ids.join('\n')
  let made = all.get(key)
  if (made) return made
  const nodes = ids.flatMap((id) => part.find(id) ?? [])
  const inside = new Set(nodes.map((n) => n.id))
  const by = new Map<Node, Node[]>(part.domains.map((d) => [d, []]))
  for (const n of nodes) by.get(n.domain)?.push(n)
  const measures = [...part.measures.values()]
  /** The colour that the model gives to a domain. */
  const colored = (n: Node) => (n.color ? { color: n.color } : {})
  const copy = (n: Node): CapabilityInput => {
    const values = measures.flatMap((m) => {
      const v = m.type === 'series' ? n.data[m.id] : (part.value(m, n) ?? undefined)
      return v === undefined ? [] : [[m.id, v]]
    })
    return { id: n.id, name: n.name, short: n.short, ...colored(n), ...Object.fromEntries(values) }
  }
  // The found capabilities can lose the latest date of the data, and all ages count from it.
  const asOf = isDate(part.input.asOf) ? part.input.asOf : undefined
  const day = asOf ?? dayOf(part)
  const model: ModelInput = {
    name: part.name,
    ...(asOf && { asOf: day }),
    measures: Object.fromEntries(
      measures.map((m): [string, MeasureInput] => {
        const categories = Object.fromEntries(m.categories.map(({ value, ...c }) => [value, c]))
        const { label, type, role, unit, aggregate } = m
        const domain = type === 'date' ? oldest(part, m) : m.domain
        const own = { ...part.input.measures?.[m.id], label, type, role, unit, aggregate }
        return [m.id, { ...own, domain, ...(m.categories.length && { categories }) }]
      }),
    ),
    sets: Object.fromEntries(
      [...part.sets.values()].map((s): [string, SetInput] => {
        const items = s.items.map(({ id, name, state, layer, nodes: on, data }) => ({
          id,
          name,
          state,
          layer,
          // A project that has ended has no mark.
          start: (data as ItemInput).start,
          end: (data as ItemInput).end,
          capabilities: on.map((n) => n.id).filter((id) => inside.has(id)),
        }))
        return [s.id, { label: s.label, role: s.role, layers: s.layers, items }]
      }),
    ),
    // A found domain has no box of its own inside it, so it stands alone.
    roots: [...by].flatMap(([d, own]) =>
      !own.length
        ? []
        : own.length === 1 && own[0] === d
          ? [copy(d)]
          : [
              {
                id: d.id,
                name: d.name,
                short: d.short,
                ...colored(d),
                children: own.filter((n) => n !== d).map(copy),
              },
            ],
    ),
  }
  // Each domain keeps the colour that it has in the complete map.
  const tones = Object.fromEntries([...by].flatMap(([d, own]) => (own.length ? [[d.id, d.tone]] : [])))
  made = createAtlas(model, { root: true, now: day, tones })
  all.set(key, made)
  return made
}

/**
 * The found capabilities as a model for a file that other people get. The names and the values of all others are not in
 * it, and also no owner or system that works on none of the found ones.
 */
export function onlyModel(part: Atlas, ids: readonly string[]): Atlas {
  const { input, options } = small(part, ids)
  const sets = Object.entries(input.sets ?? {}).map(([id, s]): [string, SetInput] => [
    id,
    { ...s, items: s.items?.filter((i) => i.capabilities?.length) },
  ])
  return createAtlas({ ...input, sets: Object.fromEntries(sets) }, options)
}

/**
 * The map with only the capabilities that a filter finds, in their domains. The sentences are about the complete model,
 * and so are the scale of the colours and all values. `draw` makes the picture, such as the one for a slide.
 */
export function onlyScene(
  part: Atlas,
  { ids, of }: Pick<Found, 'ids' | 'of'>,
  options: DrawOptions,
  draw: (atlas: Atlas, view: View, options: DrawOptions) => Scene = drawView,
): Scene {
  const whole = part.options.level === undefined ? part : part.with({ level: undefined })
  const { encoding } = support(whole, map, options.encode)
  const shown = small(whole, ids)
  const scene = draw(shown, map, {
    ...options,
    params: { ...options.params, marks: marksOfPart(shown, whole, options.params?.marks) },
    encode: encoding,
    focus: undefined,
    detail: 'all',
    over: undefined,
  })
  const domains = shown.domains.filter((d) => d.children.length).map((d) => d.name)
  const text = `The picture shows only the ${many(ids.length, 'capability', 'capabilities')} that ${ids.length > 1 ? 'fit' : 'fits'}, of ${many(of, 'capability', 'capabilities')}${domains.length ? `: in ${domains.length < 4 ? listed(domains) : many(domains.length, part.topLevel)}` : ''}.`
  return { ...scene, atlas: whole, description: text, findings: [{ text, nodes: [...ids] }] }
}
