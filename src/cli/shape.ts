import { overview, viewOf } from '../capviz.js'
import type { Atlas, Measure, ItemSet, Scene, Support, View } from '../capviz.js'
import { isDeep, levelsOf, modelCount, shownCount } from '../model/count.js'
import type { Source } from './files.js'
import { line, listed, many, number, percent, plain, run, some } from './kit.js'

/** A description of one attribute, as data and as a sentence. */
export interface Column {
  id: string
  label: string
  kind: string
  role?: string
  /** The part of the capabilities that has a value, from 0 to 1. */
  known?: number
  text: string
}

/** The items of a set that have capabilities, and how many capabilities are in more than one of them. */
function sharing(set: ItemSet) {
  const items = set.items.filter((i) => i.nodes.length)
  const times = new Map<unknown, number>()
  for (const item of items) for (const node of item.nodes) times.set(node, (times.get(node) ?? 0) + 1)
  return { items: items.length, shared: [...times.values()].filter((n) => n > 1).length }
}

/** Each attribute, set and list of links of a model, and how CapViz reads it. */
export function contents(atlas: Atlas): Column[] {
  const out: Column[] = []
  const depth = (what: Parameters<Atlas['deepest']>[0]) => {
    const deepest = atlas.deepest(what)
    return deepest < atlas.levels.length ? `, given down to level ${deepest}` : ''
  }
  const title = (id: string, label: string) => (id === label ? label : `${label} (\`${id}\`)`)
  for (const m of atlas.measures.values()) {
    const facts = [m.type + (m.unit ? ` in ${m.unit}` : '')]
    if (m.type === 'number' || m.type === 'date') {
      const values = atlas.leaves.map((l) => atlas.number(m, l)).filter((v) => v !== undefined)
      const low = values.reduce((a, b) => Math.min(a, b), Infinity)
      const high = values.reduce((a, b) => Math.max(a, b), -Infinity)
      const of = m.type === 'date' ? ' months old' : ''
      if (values.length)
        facts.push(low === high ? `always ${number(low)}${of}` : `${number(low)} to ${number(high)}${of}`)
      if (isScore(m)) facts.push(`on a scale from ${scale(m)}`)
      if (m.aggregate === 'sum') facts.push(`${number(values.reduce((a, b) => a + b, 0))} in total`)
    }
    if (m.type === 'category')
      facts.push(
        some(
          m.categories.map((c) => c.label),
          8,
        ),
      )
    facts.push(m.role ? `read as ${m.role}` : 'no role')
    if (m.coverage < 1) facts.push(`known for ${percent(m.coverage)}`)
    out.push({
      id: m.id,
      label: m.label,
      kind: m.type,
      role: m.role || undefined,
      known: m.coverage,
      text: `${title(m.id, m.label)}: ${facts.join(', ')}${depth({ measure: m.id })}`,
    })
  }
  for (const s of atlas.sets.values()) {
    const { items, shared } = sharing(s)
    out.push({
      id: s.id,
      label: s.label,
      kind: 'set',
      role: s.role,
      text:
        `${title(s.id, s.label)}: a set with ${many(items, 'item')}, ` +
        `${s.role ? `read as ${roleName(s.role)}` : 'no role'}, ` +
        (shared
          ? `${many(shared, 'capability', 'capabilities')} in more than one`
          : 'no capability in two') +
        depth({ set: s.id }),
    })
  }
  if (atlas.written.length) {
    const timed = atlas.written.filter((l) => l.delay !== undefined).length
    out.push({
      id: 'links',
      label: 'Links',
      kind: 'links',
      text: `Links: ${number(atlas.written.length)}, ${number(timed)} with a delay${depth({ links: true })}`,
    })
  }
  if (atlas.input.baseline)
    out.push({
      id: 'baseline',
      label: 'An earlier version',
      kind: 'baseline',
      text: 'An earlier version of the model',
    })
  return out
}

/** The word for a role that a person uses. `--role` takes it too. */
const roleName = (role: string) => (role === 'units' ? 'owners' : role)

/** A score has a scale, and its colours go from one end to the other. */
const isScore = (m: Measure) => ['maturity', 'target', 'importance'].includes(m.role ?? '')
const scale = (m: Measure) => `${number(m.domain[0])} to ${number(m.domain[1])}`

const counted = new Set(['cost', 'maturity', 'target', 'importance', 'people', 'risk'])

/**
 * What CapViz took from a sheet, in one to three lines: the meaning of the columns, the values that are missing,
 * and the cells that it had to read in one of two ways. With these in each answer, nobody has to ask for them first.
 */
export function readAs({ atlas, kind, sheet, notes, words, beside }: Source): string[] {
  if (kind !== 'workbook' && kind !== 'table') return []
  const { leaves } = atlas
  const measures = [...atlas.measures.values()].filter((m) => m.coverage > 0)
  const sets = [...atlas.sets.values()]
  // A column that has the name of its role needs no explanation.
  const named = (role: string, name: string) => (plain(name) === plain(role) ? role : `${role} = ${name}`)
  const known = [
    ...measures
      .filter((m) => m.role && m.role !== 'aspect')
      .map((m) => {
        const extra = [...(m.unit ? [m.unit] : []), ...(isScore(m) ? [`scale ${scale(m)}`] : [])]
        return named(m.role!, m.id) + (extra.length ? ` (${extra.join(', ')})` : '')
      }),
    ...sets.filter((s) => s.role).map((s) => named(roleName(s.role!), s.label)),
    ...(atlas.written.length ? [`needs = ${many(atlas.written.length, 'link')}`] : []),
  ]
  const free = [...measures, ...sets].filter((c) => !c.role).map((c) => c.label)
  const gaps = measures
    .filter((m) => counted.has(m.role ?? '') && m.coverage < 1)
    .map((m) => {
      const none = leaves.filter((l) => atlas.value(m, l) === undefined)
      return none.length < 4
        ? `${listed(none.map((n) => n.name))} (${m.role})`
        : `${number(none.length)} of ${number(leaves.length)} (${m.role})`
    })
  // A column with some words is a remark, and a remark can change the answer.
  const remarks = measures
    .filter((m) => !m.role && m.type === 'category')
    .flatMap((m) => {
      const said = leaves.flatMap((l) => {
        const v = atlas.value(m, l)
        return v === undefined ? [] : [`${l.name}: ${String(v)}`]
      })
      return said.length && said.length <= 4 ? [`${m.label}: ${said.join('; ')}.`] : []
    })
  return [
    `Read: ${modelCount(atlas)}` +
      `${sheet ? `${isDeep(atlas) ? ',' : ''} from sheet ${sheet}` : ''}. ${known.length ? `Columns: ${known.join(', ')}` : 'No column has a role'}.` +
      (free.length ? ` No role: ${some(free, 6)}.` : ''),
    ...(beside.length ? [`Text in the workbook: ${beside.join('; ')}.`] : []),
    ...remarks,
    ...(gaps.length ? [`No value, so not counted: ${gaps.join(', ')}.`] : []),
    ...(notes.length
      ? [
          `Look out: ${notes.slice(0, 3).join('; ')}.` +
            (notes.length > 3 ? ` ${number(notes.length - 3)} more: ${run('inspect', ...words)}` : ''),
        ]
      : []),
  ].map(line)
}

// A view can have all its data and still tell the wrong story, or none. These views need two items or more.
const compares = ['periodic', 'patchwork', 'spectrum', 'transit', 'loom', 'receipt']
// And these look for capabilities that are in two items.
const shares = ['periodic', 'spectrum', 'transit']
const times = ['shockwave', 'outage']

/** What a person must know before they trust a view that is ready. */
export function doubts(atlas: Atlas, view: View, { encoding }: Pick<Support, 'encoding'>): string[] {
  const out: string[] = []
  for (const c of view.channels) {
    const used = encoding[c.key]
    if (used === undefined || (c.optional && view.channels.length > 1)) continue
    const best = c.roles?.[0]
    if (c.kind === 'measure') {
      const m = atlas.measures.get(String(used))!
      if (best && m.role !== best) out.push(`it shows ${m.label}, and its question is about ${best}`)
      if (m.coverage < 0.8) out.push(`${m.label} is known for ${percent(m.coverage)} only`)
      if (m.type === 'number' || m.type === 'date') {
        const values = new Set(atlas.leaves.map((l) => atlas.number(m, l)).filter((v) => v !== undefined))
        if (values.size === 1) out.push(`${m.label} is the same for all`)
      }
    }
    if (c.kind === 'measures') {
      const all = [used].flat().map((k) => atlas.measures.get(k)!)
      if (all.some((m) => m.role !== best))
        out.push(`it compares ${listed(all.map((m) => m.label))}, which are not parts of one quality`)
    }
    if (c.kind === 'set') {
      const set = atlas.sets.get(String(used))!
      const { items, shared } = sharing(set)
      if (best && set.role !== best) out.push(`it shows ${set.label}, and its question is about ${best}`)
      if (items < 2 && compares.includes(view.id)) out.push(`${set.label} has one item only`)
      else if (!shared && shares.includes(view.id)) out.push(`no capability is in two of ${set.label}`)
    }
    if (c.kind === 'links' && times.includes(view.id)) {
      const untimed = atlas.written.filter((l) => l.delay === undefined).length
      if (untimed)
        out.push(
          `${number(untimed)} of ${many(atlas.written.length, 'link')} have no delay, so the hours are a guess`,
        )
    }
  }
  return out
}

/** The attributes that a view uses, as pairs of a channel and a label. */
export const uses = (atlas: Atlas, encoding: Support['encoding']): [string, string][] =>
  // The earlier version is a file, and not a column.
  Object.entries(encoding)
    .filter(([channel]) => channel !== 'baseline')
    .map(([channel, ids]) => [
      channel,
      listed([ids].flat().map((id) => (atlas.measures.get(id) ?? atlas.sets.get(id))?.label ?? id)),
    ])

/** The data that a view waits for, by its role. */
function needs(atlas: Atlas, view: View, missing: Support['missing']): string[] {
  return missing.map(({ channel, elsewhere, hint }) => {
    if (elsewhere) return hint.replace(/\.$/, '')
    const c = view.channels.find((x) => x.key === channel)!
    if (c.kind === 'baseline') return 'an earlier version'
    if (c.kind === 'links') return 'links'
    const role = c.roles?.[0]
    // The set is there, but the view needs more from it, such as times.
    const there = c.kind === 'set' && [...atlas.sets.values()].some((s) => s.role === role)
    return there ? `more in ${role} (${c.hint.replace(/\.$/, '')})` : (role ?? c.key)
  })
}

/** What more data opens: each group of views that waits for the same data, the easiest one first. */
export function waiting(atlas: Atlas, all: readonly Support[] = overview(atlas)) {
  const groups = new Map<string, Support[]>()
  for (const s of all.filter((s) => !s.ready)) {
    const key = listed(needs(atlas, viewOf(s.view as 'map'), s.missing))
    groups.set(key, [...(groups.get(key) ?? []), s])
  }
  return [...groups]
    .sort(([, a], [, b]) => a[0].missing.length - b[0].missing.length || b.length - a.length)
    .map(([data, list]) => ({ data, views: list.map((s) => s.view) }))
}

/** How much of a large model a drawing shows, in words. Without it, the drawing shows all. */
export function levelOf({ atlas }: Scene): string | undefined {
  const level = Math.min(atlas.options.level ?? Infinity, atlas.levels.length)
  if (level >= atlas.levels.length) return undefined
  return `${shownCount(atlas)} of ${levelsOf(atlas).last}${levelOption(atlas)}, with the values below them combined`
}

/** The parts of a focus are level 1 for `--level`, and the texts have the level in the model. So tell both. */
export function levelOption({ options }: Atlas): string {
  const { focus, level } = options
  return focus === undefined || level === undefined ? '' : ` (--level ${level})`
}
