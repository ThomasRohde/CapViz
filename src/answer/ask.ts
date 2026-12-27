import type { Atlas } from '../model/atlas.js'
import type { ItemSet, Measure, Node } from '../model/types.js'
import { detailed, reach } from '../scene/detail.js'
import type { Detail } from '../scene/detail.js'
import { viewOf, views } from '../views/index.js'
import type { ViewId } from '../views/index.js'
import { Data, support } from '../views/view.js'
import type { Channel, Encoding, Family, Support, View } from '../views/view.js'
import { ideasIn, isAbout, isKnown, isNeutral, isOwn, read, scores, split, stem } from './ask-words.js'
import type { Word } from './ask-words.js'
import { isIdeaOf } from './suggest.js'
import { countIn, hoursIn, levelIn, monthIn, named, namesOf, placed, withLeft } from './ask-names.js'
import type { Match } from './ask-names.js'
import { everyday, inData, sinceToday } from './ask-everyday.js'
import { factIn, failureFact } from './ask-facts.js'
import { chooses, isJudging, leftOver, unusedText, without } from './ask-guard.js'
import { lacksIn } from './ask-lacks.js'
import { gradeFact } from './ask-grade.js'
import { heldFact, itemFact } from './ask-item.js'
import { listFact, listsNotSaid } from './ask-list.js'
import { ownerFact } from './ask-owner.js'
import { amongFact, bestFact, partFact, shareFact } from './ask-part.js'
import { tableFact } from './ask-table.js'
import { groupsOf, roleAsked, wordsOf } from './ask-things.js'
import { doubts } from './doubts.js'
import { filterOf, find, lastLevel, wordsToFilter } from './filter.js'
import { listed, many } from './say.js'
import type { Answer, Asked, Fact, Headline, Look } from './types.js'
import { words as notes } from './words.js'

export { questionIn } from './ask-order.js'
export { suggest } from './suggest.js'

export interface AskOptions {
  /** The most answers. The default is 5. */
  limit?: number
  family?: Family
}

/** The data that a question is about, by its role. A question often has two parts, such as money and quality. */
const parts: Readonly<Record<string, readonly string[]>> = {
  cost: ['money'],
  maturity: ['good', 'weak'],
  target: ['goal'],
  importance: ['matter'],
  units: ['who'],
  systems: ['system'],
  people: ['staff'],
  links: ['need'],
}
/** The other roles that a question can ask for. They choose the data of a view, but they are no part of their own. */
const more: Readonly<Record<string, readonly string[]>> = {
  advantage: ['rival'],
  risk: ['trouble'],
  products: ['product'],
  journeys: ['journey'],
  programmes: ['project'],
  goals: ['goal'],
}
const rolesOf = (ideas: ReadonlySet<string>, table: typeof parts) =>
  Object.entries(table).flatMap(([role, list]) => (list.some((i) => ideas.has(i)) ? [role] : []))

/** What a view shows only on request: the map writes the owners, and the territory map shows the maturity. */
const onRequest: readonly { view: string; role: string; channel: string }[] = [
  { view: 'map', role: 'units', channel: 'list' },
  { view: 'territory', role: 'maturity', channel: 'color' },
]
const asks = (view: View, role: string) => onRequest.some((r) => r.view === view.id && r.role === role)
/** Does the view show this part of a question? */
const covers = (view: View, role: string) =>
  view.channels.some((c) => (role === 'links' ? c.kind === 'links' : c.roles?.[0] === role)) ||
  asks(view, role)

/** The idea that an item brings to a question. */
const ideaOf: Readonly<Record<string, string>> = {
  units: 'who',
  systems: 'system',
  products: 'product',
  journeys: 'journey',
  programmes: 'project',
  goals: 'goal',
}
/** The views for a name alone, such as `Payment hub`, the best one first. */
const alone: Readonly<Record<string, readonly ViewId[]>> = {
  part: ['map', 'iris', 'territory'],
  capability: ['compass', 'shockwave', 'outage'],
  systems: ['outage', 'bedrock', 'tenants'],
  products: ['periodic', 'receipt'],
  journeys: ['transit', 'score', 'pinball'],
  programmes: ['table', 'loom'],
  units: ['patchwork', 'jugglers', 'spectrum'],
  goals: ['chains'],
}
const nameOf = ({ is }: Match) => (is.kind === 'item' ? is.item.name : is.node.name)
const kindOf = ({ is }: Match) => (is.kind === 'item' ? (is.set.role ?? '') : is.kind)

/** All that CapViz understands of a question, before it looks at one view. */
interface Understood {
  ideas: Set<string>
  /** The roles of the data that the question is about. */
  roles: string[]
  names: Match[]
  /** The columns of the data that the question names. */
  columns: (Measure | ItemSet)[]
  hours?: { hours: number; text: string }
  /** The time of day when something begins, from 0 to 23. */
  clock?: number
  month?: { name: string; year?: string }
  level?: Detail
  count?: number
  /** The thing that the question is about, when no name in the model has it. */
  missing?: string
}

/** The columns that a question names with their own label, such as `Regulatory flag`. */
function columnsIn(words: readonly Word[], atlas: Atlas): (Measure | ItemSet)[] {
  const text = ` ${words.map((w) => w.stem || '-').join(' ')} `
  const list = [...[...atlas.measures.values()].filter((m) => m.coverage > 0), ...atlas.sets.values()]
  return list.filter((c) =>
    [c.label, c.id].some((name) => {
      const own = split(name).map(stem).join(' ')
      return own.length > 2 && text.includes(` ${own} `)
    }),
  )
}

/**
 * The names of a question about a failure, first the one that stops. `Biggest risk if payroll stops` is about payroll,
 * and `risk` is no name there. `What happens to Payments if SAP stops?` has two names.
 */
function failingIn(names: readonly Match[], words: readonly Word[]): Match[] {
  const from = words.findIndex((w) =>
    /^(?:if|when|whenever|once|should|without|lose|loses|losing|lost|unless)$/.test(w.text),
  )
  const stops = names.filter((n) => n.at[0] > from)
  if (from < 0 || !names.length) return [...names]
  const place = (n: Match) =>
    /^(?:to|for|in|on|of|does|do|will|can|the)$/.test(words[n.at[0] - 1]?.text ?? '')
  const others = names.filter(
    (n) => !stops.includes(n) && n.full && (n.at.length > 1 || (place(n) && !isUsual(n, words))),
  )
  return stops.length ? [...stops, ...others] : others
}
/** A word of the question in small letters, such as `risk`, is no name when the question has another one. */
const isUsual = (n: Match, words: readonly Word[]) =>
  n.at.every((i) => isKnown(words[i].stem) && !/^\p{Lu}/u.test(words[i].raw))

function understand(question: string, atlas: Atlas | undefined) {
  const index = atlas && namesOf(atlas)
  const words = read(question, index?.by, index?.words)
  const ideas = ideasIn(words)
  // A question about a failure, a sale or a need is about one thing, so a usual word can be its name.
  const subject = ['fail', 'need', 'part', 'meet'].some((i) => ideas.has(i))
  // `How many employees` counts, so it does not name the capability `Employee services`.
  const counts = ({ at, full }: Match) => !full && at.length === 1 && words[at[0] - 1]?.text === 'many'
  // `Which policies` names the list, and not the item `Privacy policy`. The word `cost` is not the pain point
  // `High cost`.
  const isList = ({ at, full, is }: Match) =>
    !full &&
    at.length === 1 &&
    is.kind === 'item' &&
    (!ideaOf[is.set.role ?? ''] || new RegExp(`^(?:${wordsOf(is.set)})$`, 'i').test(words[at[0]].text))
  const found = atlas
    ? placed(
        named(words, atlas, ideas, subject).filter((n) => !counts(n) && !isList(n)),
        words,
        atlas,
      )
    : []
  // `Outage response` and `Emergency care` are names, and no question about a failure.
  const within = new Set(found.flatMap((n) => (n.full ? n.at : [])))
  const fails = ideasIn(words.filter((_, i) => !within.has(i))).has('fail')
  const names = fails ? failingIn(found, words) : withLeft(found, words)
  // `Risk` in the name of a domain says nothing about the view.
  const taken = new Set(names.flatMap((n) => n.at))
  const topic = words.filter((_, i) => !taken.has(i))
  const own = ideasIn(topic)
  for (const n of names) if (n.is.kind === 'item') own.add(ideaOf[n.is.set.role ?? ''] ?? 'item')
  if (names.some((n) => n.is.kind !== 'item')) own.add('one')
  // A named product or journey is a way through the organisation.
  if (own.has('item') || names.some((n) => ['products', 'journeys'].includes(kindOf(n)))) own.add('thing')
  const hours = hoursIn(question)
  const month = monthIn(question)
  if (hours) own.add('hours')
  if (month) own.add('time')
  const [, hour, , half] = /\bat (\d{1,2})(:00| ?o'?clock| ?(am|pm))\b/i.exec(question) ?? []
  const clock =
    hour === undefined ? undefined : (Number(hour) % (half ? 12 : 24)) + (/pm/i.test(half ?? '') ? 12 : 0)
  const u: Understood = {
    ideas: own,
    // Skills and systems as a reason are the parts of one quality, and not two kinds of data.
    roles: own.has('aspects') ? [] : rolesOf(own, parts),
    names,
    columns: atlas ? columnsIn(topic, atlas) : [],
    hours,
    clock,
    month,
    level: levelIn(question),
    count: countIn(question),
  }
  return { words, topic, u }
}

/** The ideas in a question, such as `fail` or `money`, and the roles of the data that it is about. */
export function topicsOf(question: string, atlas?: Atlas): { ideas: ReadonlySet<string>; roles: string[] } {
  const { ideas, roles } = understand(question, atlas).u
  return { ideas, roles }
}

/** The data that the question chooses for a view, when it is not the data that the view takes itself. */
function encodingOf(view: View, u: Understood, atlas: Atlas): Record<string, string> {
  const base = support(atlas, view).encoding
  const out: Record<string, string> = {}
  const wish = new Set([...u.roles, ...rolesOf(u.ideas, more)])
  const measures = [...atlas.measures.values()].filter((m) => m.coverage > 0)
  // The column that the person names comes before a column that only has the role.
  const asked = new Set([
    ...u.columns,
    ...[...measures, ...atlas.sets.values()].filter((c) => c.role !== undefined && wish.has(c.role)),
  ])
  const bound = new Set(Object.values(base).flat())
  const fits = (c: Channel) =>
    [...asked].filter((x) => {
      if (bound.has(x.id)) return false
      const set = atlas.sets.get(x.id) === x
      if (set !== (c.kind === 'set')) return false
      if (set && c.accept && !c.accept(x as ItemSet)) return false
      if (!set && !(c.types ?? ['number']).includes((x as Measure).type)) return false
      return c.roles ? c.roles.includes(x.role ?? '') || c.any === true : u.columns.includes(x)
    })
  for (const c of view.channels) {
    if (c.kind !== 'measure' && c.kind !== 'set') continue
    const now = base[c.key]
    const used = [...asked].some((x) => x.id === now)
    // `Better than the market` is about the lead, and not about the maturity.
    if (used || (c.roles && wish.has(c.roles[0]))) continue
    const [best] = fits(c)
    if (best) {
      out[c.key] = best.id
      bound.add(best.id)
    }
  }
  for (const r of onRequest) {
    if (r.view !== view.id || !u.roles.includes(r.role) || out[r.channel]) continue
    const id = [...measures, ...atlas.sets.values()].find((x) => x.role === r.role)?.id
    if (id !== undefined) out[r.channel] = id
  }
  // An item of another set, such as a product in the view of a journey.
  for (const { is } of u.names)
    if (is.kind === 'item')
      for (const c of view.channels)
        if (c.kind === 'set' && c.roles?.includes(is.set.role ?? '') && base[c.key] !== is.set.id)
          if (!u.names.some((n) => n.is.kind === 'item' && n.is.set.id === base[c.key]))
            if (c.accept?.(is.set) ?? true) out[c.key] = is.set.id
  return out
}

/** The settings of one view for a question, and what a person must know about them. */
interface Setting {
  encode?: Encoding
  params?: Record<string, string | number>
  focus?: string
  detail?: Detail
  support: Support
  notes: string[]
}

function settingOf(view: View, all: Understood, atlas: Atlas): Setting {
  // A picture opens what the question is about, and not what it leaves out.
  const u = { ...all, names: all.names.filter((n) => !n.not) }
  const encode = encodingOf(view, u, atlas)
  let ready = support(atlas, view, encode)
  if (!ready.ready && Object.keys(encode).length) {
    // The choice of the person closes the view, so the view keeps its own data.
    for (const k of Object.keys(encode)) delete encode[k]
    ready = support(atlas, view)
  }
  const out: Setting = { support: ready, notes: [] }
  if (Object.keys(encode).length) out.encode = encode
  if (!ready.ready) return out
  if (u.level !== undefined) out.detail = u.level
  const params: Record<string, string | number> = {}
  const node = u.names.find((n) => n.is.kind !== 'item')?.is.node
  const range = (key: string, value: number, low: number, high: number) => {
    params[key] = Math.max(low, Math.min(high, value))
    if (value < low)
      out.notes.push(`it shows ${many(low, 'hour')} at least, and the question is about less`)
    if (value > high)
      out.notes.push(
        `it shows ${many(high, 'hour')} at most, and the question is about ${many(value, 'hour')}`,
      )
  }
  if (view.id === 'outage' || view.id === 'shockwave') {
    // These two look for the worst failure to find their own settings, and that is slow. So this does not ask them.
    const set = atlas.sets.get(String(ready.encoding.systems))
    const item = u.names.flatMap(({ is }) =>
      is.kind === 'item' && is.set.id === set?.id ? [is.item] : [],
    )[0]
    if (view.id === 'outage' && item) params.system = `${set!.id}/${item.id}`
    const timed = atlas.written.some((l) => l.delay !== undefined)
    if (u.hours && view.id === 'outage') range('hours', u.hours.hours, 1, 48)
    else if (u.hours && timed) range('hours', u.hours.hours, 0, 168)
    if (view.id === 'outage' && u.clock !== undefined && u.ideas.has('fail')) params.start = String(u.clock)
  }
  if (node && view.follows && !params.system) {
    params[view.follows] = node.id
    if (out.detail === undefined) out.detail = depthFor(view, node, atlas, out)
  }
  const [first] = u.names
  if (view.follows && !node && !params.system) {
    // Without this, the person sees what happens when another thing stops, and does not know it.
    if (first) out.notes.push(`it starts from one capability, and ${nameOf(first)} is not a capability`)
    else if (u.missing)
      out.notes.push(`no name in the model has "${u.missing}", so it starts from another capability`)
  }
  const wide = u.ideas.has('fail') || (u.ideas.has('need') && view.channels.some((c) => c.kind === 'links'))
  const given = u.names.length || u.month || u.count || u.hours || u.roles.length
  if (view.params && !view.follows && given) {
    const drawn = detailed(atlas, view, size.width, size.height, out.detail, out.encode)
    const s = support(drawn, view, out.encode)
    if (s.ready) choose(view, u, new Data(drawn, view, s.encoding), params)
  }
  if (Object.keys(params).length) out.params = params
  const inQuestion = u.names.filter((n) => n.is.kind === 'part')
  if (view.id === 'division') {
    // Only a complete domain can leave, so a smaller part shows its domain.
    if (node && node.depth > 1) {
      params.part = node.domain.id
      out.params = params
      out.notes.push(`it shows all of ${node.domain.name}, and ${node.name} is a part of it`)
    }
  } else if (inQuestion.length === 1 && !wide && !Object.values(params).includes(node!.id)) {
    const { id } = inQuestion[0].is.node!
    const inside = support(atlas.with({ focus: id }), view, out.encode)
    if (inside.ready) {
      out.focus = id
      out.support = inside
    }
  }
  return out
}

const size = { width: 1200, height: 800 }

/**
 * The level of a picture about one capability. A picture at a higher level is about the group round it, and at a
 * deeper level some views show only the first capability of a group. Both would be another answer.
 */
function depthFor(view: View, node: Node, atlas: Atlas, out: Setting): Detail | undefined {
  const drawn = detailed(atlas, view, size.width, size.height, undefined, out.encode)
  const there = drawn.find(node.id)
  // The outage stops a full group, but it cannot stop a part of one box.
  if (there && (!there.children.length || view.id === 'outage')) return undefined
  const last = reach(atlas, view)
  if (node.depth > last) out.notes.push(`it shows ${node.name} together with the group round it`)
  return Math.min(node.depth, last)
}

/** Find the options that the question names. */
function choose(view: View, u: Understood, data: Data, params: Record<string, string | number>) {
  for (const p of view.params!(data)) {
    if (p.type === 'choice') {
      const values = new Set(p.options.map((o) => o.value))
      for (const { is } of u.names) {
        const ids =
          is.kind !== 'item'
            ? [is.node.id]
            : Object.entries(data.encoding).flatMap(([key, id]) =>
                id === is.set.id ? [is.item.id, `${key}:${is.item.id}`, `${id}/${is.item.id}`] : [],
              )
        const found = ids.find((id) => values.has(id))
        if (found !== undefined) {
          params[p.key] = found
          break
        }
      }
      if (view.id === 'pinball' && p.key === 'by' && u.roles.includes('units')) params.by = 'units'
      if (view.id === 'arrivals' && p.key === 'order' && u.roles.includes('importance'))
        params.order = 'weight'
    } else if (p.type === 'range') {
      if (u.month && p.labels) {
        const wish = u.month.name + (u.month.year ? ' ' + u.month.year : '')
        const at = p.labels.findIndex((l) => l.startsWith(wish))
        if (at >= 0) params[p.key] = p.min + at * p.step
      }
      if (view.id === 'balance' && p.key === 'left' && u.count) params.left = Math.min(p.max, u.count)
    }
  }
}

interface Ranked {
  view: View
  score: number
  /** The score without the other parts of the question. */
  alone: number
}

/** The views that fit the words, the best one first. */
function ranked(
  question: string,
  topic: readonly Word[],
  u: Understood,
  listed: boolean,
  family?: Family,
): Ranked[] {
  const fit = scores(topic, u.ideas)
  const found = new Map(fit.map((x) => [x.view, x.score]))
  // A list has its place on the map, also when its words are about no view.
  if (listed) found.set('map', (found.get('map') ?? 0) + 2)
  const best = Math.max(0, ...found.values())
  const unknown = topic.filter((w) => w.stem && !w.known && !isNeutral(w.stem)).length
  const known = topic.filter((w) => w.stem && isKnown(w.stem)).length
  // One usual word between words that CapViz does not know is not enough, as in `What is the share price?` Then there
  // are few answers, or none.
  const clear = listed || fit.some((x) => x.clear)
  let most = Infinity
  const short = split(question).length <= 3
  if (!clear && u.names.length && !short && !u.names.some((n) => n.full)) return []
  if (!u.names.length && (!clear || (unknown && unknown >= known && best < 3))) {
    if (best < (clear ? 1.5 : 2.5) || unknown > known) return []
    most = 2
  }
  // `Payment hub` alone is also a question. `Payment hub sandwich` is not one.
  for (const n of u.names)
    if (best || n.full || short)
      (alone[kindOf(n)] ?? []).forEach((id, i) =>
        found.set(id, (found.get(id) ?? 0) + (best ? 1 : 6) - i * 0.5),
      )
  const { roles } = u
  return views
    .filter((v) => found.has(v.id) && (!family || v.family === family))
    .map((view) => {
      const own = found.get(view.id)!
      // A view that shows one half of the question comes after a view that shows both.
      // A part that needs an option counts a little less.
      const shown = roles.reduce((a, r) => a + (asks(view, r) ? 0.7 : covers(view, r) ? 1 : 0), 0)
      const score = roles.length > 1 ? (own + 2 * shown) * (0.3 + 0.7 * (shown / roles.length)) : own
      return { view, score, alone: own }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
}

/** One view for each part of the question, when no view shows all parts. */
function togetherFor(every: readonly Ranked[], roles: readonly string[], limit: number): Ranked[] {
  if (roles.length < 2 || every.slice(0, limit).some(({ view }) => roles.every((r) => covers(view, r))))
    return []
  const out: Ranked[] = []
  let open = [...roles]
  while (open.length) {
    const best = every
      .filter((x) => !out.includes(x))
      .map((x) => ({ x, new: open.filter((r) => covers(x.view, r)).length }))
      .sort((a, b) => b.new - a.new || b.x.alone - a.x.alone)[0]
    if (!best?.new) break
    out.push(best.x)
    open = open.filter((r) => !covers(best.x.view, r))
  }
  return out.length > 1 ? out : []
}

/** What the question asks for and the data does not have. A name of the model asks for nothing. */
function lackOf(question: string, words: readonly Word[], u: Understood, atlas: Atlas, unknown: string[]) {
  const names = new Set(u.names.flatMap((n) => n.at))
  const text = (of: 'text' | 'raw') => words.map((w, i) => (names.has(i) ? '-' : w[of])).join(' ')
  return lacksIn(text('text'), text('raw'), question, u.ideas, atlas, unknown)
}

/** What CapViz found for a question that wants a number, a name or a ranking. */
interface Told {
  fact?: Fact
  /** Each word of the question is in the fact, and a reader of the complete question made it. */
  sure?: boolean
  /** What a person must know before the fact, such as that the data has no cost of a system. */
  lacks?: string
  /** The words that are in no fact. There is a number then, but it is about something else. */
  left?: string[]
}

/** The number, the name or the ranking that a question asks for. Each fact goes past the same guard. */
function factFor(
  question: string,
  said: string,
  words: readonly Word[],
  u: Understood,
  given: Atlas,
): Told {
  const atlas = lastLevel(given)
  const plain = inData(said, atlas)
  const full = namesOf(atlas).words
  const raw = u.names.map((n) => n.at.map((i) => words[i].raw))
  // Only a filter can leave a name out.
  const out = u.names.some((n) => n.not)
  const readers: (() => (Fact & { taken?: string; lacks?: string; asked?: string }) | undefined)[] = [
    () => failureFact(plain, u.names, atlas),
    () => amongFact(plain, atlas),
    () => shareFact(plain, atlas),
    () => (out ? undefined : gradeFact(plain, u.names, raw, atlas, full)),
    () => (out ? undefined : itemFact(plain, u.names, raw, atlas, full)),
    () => (out ? undefined : ownerFact(plain, u.names, raw, atlas, full)),
    () => (out ? undefined : tableFact(plain, u.names, raw, atlas, full)),
    () => (out ? undefined : heldFact(plain, atlas, full)),
    () => partFact(plain, atlas),
    () => bestFact(plain, atlas),
  ]
  // This one knows a few usual sentences only.
  if (!out && !wordsToFilter(plain, atlas) && !strange(words, u, atlas).length)
    readers.push(() => factIn(plain, u.ideas, u.names, u.columns, given))
  if (!out) readers.push(() => listFact(plain, u.names, atlas, full))
  let left: string[] | undefined
  for (const [i, read] of readers.entries()) {
    const found = read()
    if (!found) continue
    // Some readers put the question in other words, such as `have at least 1` for `touch`.
    const { taken = '', lacks, asked = plain, text, nodes, proof, look } = found
    const rest = leftOver(without(asked, taken), u.names, found, atlas, full)
    if (!rest.length)
      return { fact: { text, nodes, proof, look: { ...look, asked: question } }, lacks, sure: i < 8 }
    left ??= rest
  }
  return { left }
}

/** What the data has for a question, and what a person must hear first. */
function toldFor(question: string, plain: string, words: readonly Word[], u: Understood, atlas: Atlas) {
  const unknown = strange(words, u, atlas)
  const told = factFor(question, plain, words, u, atlas)
  const twin = told.fact && u.names.find((n) => n.twins)
  if (twin?.twins) {
    const name = nameOf(twin)
    const places = [...new Set(twin.twins.map((n) => n.parent?.name ?? n.name))]
    const more = places.length - 4
    const all = more > 1 ? [...places.slice(0, 4), `${more} more parts`] : places
    return {
      lacks: `${many(twin.twins.length, 'capability', 'capabilities')} have the name ${name}: in ${listed(all)}. Write the one that you want, such as “${name} in ${places[0]}”.`,
      unknown: [],
    }
  }
  if (told.sure) return { ...told, unknown: [] }
  const lacks = lackOf(plain, words, u, atlas, unknown)
  if (lacks) return { lacks, unknown }
  // A fact has each word of the question.
  return { ...told, unknown: told.fact ? [] : unknown }
}

/**
 * The fact that a question asks for, without its views. A slide keeps the question, so that it has the number of the
 * new data later. The same question and model give the same fact again.
 */
export function factOf(question: string, atlas: Atlas): Fact | undefined {
  const { full } = atlas
  return full.memo('fact ' + question, () => {
    const plain = everyday(question, full)
    const { words, u } = understand(plain, full)
    return toldFor(question, plain, words, u, full).fact
  })
}

/** Find the views that answer a question in the words of a person. Without a model, it looks at the words only. */
export function ask(question: string, atlas?: Atlas, options: AskOptions = {}): Asked {
  const whole = askOne(question, atlas, options)
  const [, first, rest] = twoQuestions.exec(question) ?? []
  if (!rest || whole.fact || whole.where || !atlas) return whole
  // `Which project has the largest budget, and which capabilities does it change?`
  const part = askOne(first + '?', atlas, options)
  return part.fact || part.where ? { ...part, question, rest } : whole
}
/** `And which the board discussed` chooses capabilities, and it is no second question. */
const verb = '(?:is|are|do|does|did|can|should|will|must|has|have)\\b'
const twoQuestions = new RegExp(
  '^\\s*((?:which|what|who|whose|how|where|when|is|are|do|does|has|have)\\b.{8,}?)' +
    '(?:[,;]? and(?: then)?|[?.!;]+(?: and)?) ' +
    `((?:how|what|why|who|whose|(?:where|when) ${verb}|which (?!the |our |we |it |they |no |nobody |not |cost|need|${verb}))\\b.{5,})$`,
  'i',
)

function askOne(question: string, atlas: Atlas | undefined, options: AskOptions): Asked {
  const limit = options.limit ?? 5
  const plain = everyday(question, atlas)
  const { words, topic, u } = understand(plain, atlas)
  const told = atlas ? toldFor(question, plain, words, u, atlas) : undefined
  const { fact, sure, unknown = [] } = told ?? {}
  if (!u.names.length) u.missing = unknown.find((x) => about(plain, x))
  // The question of a view, word for word, is about this view.
  const its = views.some((v) => same(question) === same(v.question))
  // The filter tells which capabilities a question like `only the weak ones of Anna` wants.
  const filter =
    atlas && !u.ideas.has('fail') && !sure && !its ? wordsToFilter(inData(plain, atlas), atlas) : undefined
  const lacks =
    told?.lacks ?? (atlas && !fact && !filter && !its ? openIn(question, plain, u, told, atlas) : undefined)
  const every = ranked(plain, topic, u, !!filter, options.family)
  const isReady = (view: View) => !atlas || support(atlas, view).ready
  const together = togetherFor(
    every.filter((x) => isReady(x.view)),
    u.roles,
    limit,
  )
  const best = every[0]?.score ?? 0
  // Views that fit much less than the best one are noise.
  const rest = every.filter((x) => !together.includes(x) && x.score >= best * 0.2)
  const mark = atlas && !filter ? markOf(u, atlas) : undefined
  const used = new Set<string>()
  const answers = [...together, ...rest].slice(0, limit + 4).map((x): Answer => {
    const { view } = x
    const base = { view: view.id, question: view.question, family: view.family }
    const not = notes[view.id]?.not
    const first = together.indexOf(x)
    // The question of a view, word for word, is about this view.
    const its = same(question) === same(view.question)
    const score = its ? best * 4 + limit : first < 0 ? x.score : best * 2 + together.length - first
    if (!atlas) return { ...base, score, ready: true, missing: [], doubts: [], ...(not && { not }) }
    const { support: s, notes: own, ...look } = settingOf(view, u, atlas)
    for (const id of Object.values(s.encoding).flat()) used.add(id)
    const where = filter?.text ?? (look.focus || look.params || u.ideas.has('fail') ? undefined : mark)
    const reasons = s.ready ? [...doubtsOf(view, s, look.encode, look.focus, atlas), ...own] : []
    return {
      ...base,
      ...look,
      ...(s.ready && where && { where }),
      // A view with a doubt comes behind a view that fits as well. A view without its data comes last.
      score: score * (s.ready ? (reasons.length ? 0.5 : 1) : 0.001),
      ready: s.ready,
      missing: s.missing,
      doubts: reasons,
      ...(not && { not }),
    }
  })
  answers.sort((a, b) => b.score - a.score)
  // `What is up with Lucas?` The best picture marks what Lucas has, so this list is the answer, as for a filter.
  const alone =
    !fact &&
    mark &&
    u.names[0].full &&
    ['units', 'systems'].includes(kindOf(u.names[0])) &&
    answers.find((a) => a.ready)?.where === mark &&
    find(filterOf(mark, atlas!), atlas!).ids.length > 1
  // The list has all that Lucas has, so it is no answer when the question chooses some of it.
  const unread = alone
    ? leftOver(
        plain,
        u.names,
        { text: `${nameOf(u.names[0])} has capabilities`, proof: { how: '', columns: [], rows: [] } },
        atlas!,
        namesOf(atlas!).words,
      )
    : []
  const ignored = unread.filter(chooses)
  const missed = !fact && !filter && !lacks && !its && atlas ? missedIn(plain, u, answers[0]) : []
  const open =
    lacks ?? (unread.length || missed.length ? unused(question, plain, [...unread, ...missed]) : undefined)
  const where = filter?.text ?? (alone && !ignored.length ? mark : undefined)
  return {
    question,
    ...(where && { where }),
    about: aboutOf(
      answers.length ? u : { ...u, names: u.names.filter((n) => n.full) },
      answers,
      used,
      atlas,
    ),
    // A fact that has all words of the question knows them all.
    // `lacks` tells it already.
    // A filter that has all words of the question knows them too.
    ...(unknown.length && !sure && !open && !filter && { unknown }),
    ...(open && { lacks: open }),
    ...(fact && { fact }),
    answers: answers.slice(0, Math.max(limit, together.length)),
    ...(together.length && { together: together.map((x) => x.view.id) }),
  }
}

/**
 * A question for a number that has none, or with a limit that no answer uses. The pictures are then only near to it,
 * and the number in their headline is an answer to another question.
 */
function openIn(
  question: string,
  plain: string,
  u: Understood,
  told: (Told & { unknown: readonly string[] }) | undefined,
  atlas: Atlas,
): string | undefined {
  // CapViz tells already that it does not know a word.
  if (told?.unknown.length || u.ideas.has('fail') || u.hours) return undefined
  // `Soon` begins at the date of the data.
  const [soon] = atlas.today()
    ? []
    : (/\b(?:soon|(?:next|this|last|coming) (?:year|quarter|month)|(?:next|coming) \S+ (?:months|years))\b/i.exec(
        plain,
      ) ?? [])
  if (soon && [...atlas.sets.values()].some((s) => s.dated))
    return `Your data does not say from which date it is, so CapViz cannot read “${soon}”. Write a year, such as 2027.`
  const past = sinceToday(plain, atlas)
  const projects = [...atlas.sets.values()].find((s) => s.role === 'programmes')
  if (past && projects && !projects.items.some((i) => i.end !== undefined))
    return `The list ${projects.label} has no date for the end, so CapViz cannot read “${past.trim()}”.`
  if (past && !atlas.today())
    return `Your data does not say from which date it is, so CapViz cannot read “${past.trim()}”. Write a date, such as “before 1 June 2027”.`
  if (told?.left)
    return `CapViz has no number for this question. It cannot use these words with the number: “${unusedText(question, plain, told.left)}”.`
  const count = new RegExp(
    `\\bhow many (?:[\\p{L}-]+ ){0,3}?(?:capabilities|domains|${[...atlas.sets.values()].map(wordsOf).join('|')})\\b`,
    'iu',
  )
  const amount =
    /\b(?:how much|total|average|mean|sum)\b|\bwhat (?:do|does|did|will)\b(?! it\b)(?!.*\bmoney\b).*\b(?:costs?|spend|pay)\b/i.test(
      plain,
    ) && u.ideas.has('money')
  // `How mature is the most expensive domain?`
  const nested =
    /\bhow (?:mature|weak|strong|good|bad|expensive|costly|important|big|large)\b.*\b(?:most|least|highest|lowest|weakest|strongest|cheapest|largest|smallest)\b/i
  if ((amount || nested.test(plain) || count.test(plain)) && !/\b(?:each|every|per)\b/i.test(plain))
    return 'CapViz has no number of its own for this question.'
  const open = leftOver(
    plain,
    u.names,
    { text: '', proof: { how: '', columns: [], rows: [] } },
    atlas,
  ).filter((w) => /^\d/.test(w))
  const used = [u.count, u.level, u.month?.year, u.clock].map(String)
  const lost = open.filter((w) => !used.includes(w))
  if (lost.length) return unused(question, plain, lost)
  // `Is A more expensive than B and C together?` wants a comparison, and no picture gives it.
  if (
    u.names.length &&
    /\b(?:more|less|fewer|higher|lower|bigger|larger|greater|smaller|better|worse)\b.*\bthan\b|\bas [\p{L}-]+ as\b/iu.test(
      plain,
    )
  )
    return 'CapViz has no number of its own for this question.'
  if (u.names.length > 1 && /\b(?:than|together|combined|difference)\b/i.test(plain))
    return 'CapViz has no number of its own for this question.'
  // `Which owner has the most expensive weak capabilities?` The picture of the owners is about all capabilities.
  if (!/\b(?:most|least|fewest|highest|lowest|largest|smallest|biggest)\b/i.test(plain)) return undefined
  const some = [
    ...plain.matchAll(
      /(?<!\b(?:most|least|more|less) )\b(weak|strong|mature|immature|important|unimportant|expensive|cheap|critical|strategic)(?:,? (?:and|or|but))?(?= (?:[\p{L}-]+ ){0,4}capabilit)/giu,
    ),
  ].map((m) => m[1].toLowerCase())
  return some.length ? unused(question, plain, some) : undefined
}

/** What a word that chooses capabilities is about. */
const roleOfWord: Readonly<Record<string, string>> = {
  weak: 'maturity',
  strong: 'maturity',
  mature: 'maturity',
  immature: 'maturity',
  important: 'importance',
  unimportant: 'importance',
  critical: 'importance',
  strategic: 'importance',
  expensive: 'cost',
  costly: 'cost',
  cheap: 'cost',
}
/** A question for the name of a person, a team or a company. */
const duty =
  /\b(?:who|whose) (?:(?:is|are|does|do|should|must|can|the|our) )*(?:own\w*|looks? after|responsible|accountable|in charge|sponsor\w*|manage\w*|leads?|runs?|answers? for|decides?|pays?|makes?|supplies|sells|boss|contact|ha(?:s|ve) the (?:most|least|highest|lowest))\b/i
/** All names of people, teams and companies in the data. */
const peopleOf = (atlas: Atlas): readonly string[] =>
  atlas.memo('people', () => {
    const label =
      /owner|accountable|responsible|sponsor|manager|leader|person|vendor|supplier|ejer|ansvarlig/i
    const text = (v: unknown) => (typeof v === 'string' && v.trim().length > 1 ? [v.trim()] : [])
    const sets = [...atlas.sets.values()].flatMap((s) => [
      ...(s.role === 'units' ? s.items.map((i) => i.name) : []),
      ...s.items.flatMap((i) => Object.entries(i.data).flatMap(([k, v]) => (label.test(k) ? text(v) : []))),
    ])
    const columns = [...atlas.measures.values()].filter((m) => m.type === 'category' && label.test(m.label))
    return [
      ...new Set([
        ...sets,
        ...columns.flatMap((m) => atlas.leaves.flatMap((n) => text(atlas.value(m, n)))),
      ]),
    ]
  })
/** `Which team has the most?` and `cost by vendor`: the word is the name of a column that the picture does not draw. */
const isUndrawn = (word: string, drawn: readonly string[], atlas: Atlas) =>
  [...atlas.measures.values()].some((m) => {
    if ((m.type !== 'category' && m.type !== 'text') || drawn.includes(m.id)) return false
    const own = split(m.label).map(stem)
    // `Owner notes` is not a name for `team`, but it is all that the data has about an owner.
    return own.includes(stem(word)) && (own.length === 1 || roleAsked(word) === 'units')
  })
/**
 * The words of a question that the headline of a picture is not about. A picture answers the question of its view, and
 * that is often only near to the question of the person. Nothing means that the headline is about all of it.
 */
export function notUsed(
  question: string,
  said: Pick<Headline, 'text' | 'proof'>,
  look: Look,
  given: Atlas,
): string | undefined {
  const view = viewOf(look.view)
  if (same(question) === same(view.question) || isIdeaOf(question, view.id)) return undefined
  const atlas = lastLevel(given.full)
  const plain = everyday(question, atlas)
  const { u } = understand(plain, atlas)
  const opened = [look.focus, ...Object.values(look.params ?? {})].map(String)
  // The picture is about the part that it opens, also when its headline does not have the name.
  const names = u.names.filter(
    ({ is, not }) =>
      !not &&
      (is.kind === 'item' ? opened.some((o) => o.endsWith(is.item.id)) : opened.includes(is.node.id)),
  )
  // `Who looks after the runway?` wants a name, and a picture of its work has none.
  const wanted = duty.exec(plain)?.[0]
  const nameless =
    wanted && !peopleOf(atlas).some((p) => said.text.includes(p)) && !/\b(?:no|nobody)\b/i.test(said.text)
      ? split(duty.exec(question)?.[0] ?? wanted)
      : []
  const text = [said.text, view.question, ...names.map(nameOf)].join('. ')
  const left = leftOver(plain, u.names, { ...said, text }, atlas, namesOf(atlas).words)
  const ends = (w: string) => new RegExp(`\\b${w}\\s*(?:[^\\p{L}\\s]|$|and\\b|or\\b)`, 'iu').test(plain)
  const shown = Object.values(support(atlas, view, look.encode).encoding).flat()
  const open = left.filter((w) => {
    if (isUndrawn(w, shown, atlas)) return true
    if (/^(?:why|ways?|makes?|become|becoming|get|getting|better)$/.test(w) && !/\bthan\b/i.test(plain))
      return false
    if (!isAbout(view.id, w)) return true
    // `Where are we weak?` asks what the view tells, and `weak capabilities` chooses some of them.
    return chooses(w) && !(isJudging(w) && ends(w))
  })
  // A picture that draws a list is about it, also when its headline has another word for it.
  const drawn = ['map', 'deep', 'wordmap'].includes(view.id) ? [] : shown
  const lists = listsNotSaid(plain, `${text} ${said.proof.columns.join(' ')}`, new Set(drawn), atlas)
  if (nameless.length || open.length || lists.length)
    return unusedText(question, plain, [...nameless, ...open, ...lists])
  // The headline of a picture does not count what a question wants to count.
  return /^\W*how many\b/i.test(plain) ? 'how many' : undefined
}

/** The words that choose capabilities, such as `weak`, when the best picture does not show what they are about. */
function missedIn(plain: string, u: Understood, first: Answer | undefined): string[] {
  const view = views.find((v) => v.id === first?.view)
  if (!view) return []
  const words = [
    ...plain.matchAll(
      /(?<!\b(?:more|less|how|too) )\b(weak|strong|mature|immature|important|unimportant|expensive|costly|cheap|critical|strategic)(?=(?:,? (?:and|or|but))? (?:[\p{L}-]+ ){0,4}(?:capabilit|ones?\b))/giu,
    ),
  ].map((m) => m[1].toLowerCase())
  const missed = words.filter((w) => !covers(view, roleOfWord[w]))
  // `Which systems support Payments and Lending?` The picture starts from none of them.
  const several =
    u.names.length > 1 && /^(?:which|who|how many)\b/i.test(plain) && !first!.focus && !first!.params
  return several ? [...missed, ...u.names.flatMap((n) => split(nameOf(n)))] : missed
}

const unused = (question: string, plain: string, words: readonly string[]) =>
  `No answer uses “${unusedText(question, plain, words)}” of your question.`

const same = (question: string) =>
  question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** The doubts of a view, without those about data that the person asked for. */
function doubtsOf(view: View, s: Support, encode: Encoding = {}, focus: string | undefined, atlas: Atlas) {
  const part = focus === undefined ? atlas : atlas.with({ focus })
  const all = part.memo(`doubts ${view.id} ${JSON.stringify(s.encoding)}`, () => doubts(part, view, s))
  const chosen = Object.values(encode).map(
    (id) => (atlas.measures.get(String(id)) ?? atlas.sets.get(String(id)))?.label,
  )
  return all.filter((d) => !chosen.some((label) => d.startsWith(`it shows ${label}, and its question`)))
}

/** A filter that marks the one thing that the question names, for a view that cannot start from it. */
function markOf(u: Understood, atlas: Atlas): string | undefined {
  const [one, ...others] = u.names
  if (!one || one.not || others.length) return undefined
  const { is } = one
  // A list can have two spellings of one person, and a filter then needs both.
  const quoted = (name: string) => (/,|\b(?:and|or)\b/i.test(name) ? `"${name}"` : name)
  const names = [...new Set([nameOf(one), ...one.spellings].map(quoted))]
  const text = is.kind === 'item' ? `${is.set.id}=${names.join(' or ')}` : `id=${is.node.id}`
  try {
    return find(filterOf(text, atlas), atlas).ids.length ? text : undefined
  } catch {
    // Some names have signs that a filter cannot read. Then there is no mark.
    return undefined
  }
}

/** Is the question about this expression, as in `if SAP stops` or `without the data centre`? */
const about = (question: string, expression: string) =>
  new RegExp(
    `\\b(?:if|when|without|lose|losing|loses|does|around) (?:\\p{L}+ ){0,2}${expression.replace(/[^\p{L}\p{N} ]/gu, '.')}`,
    'iu',
  ).test(question)

/** The words in the columns of the lists, such as the vendor `Litware`. CapViz knows them, and they are no names. */
const valuesOf = (atlas: Atlas) =>
  atlas.memo(
    'words in the lists',
    () =>
      new Set(
        [...atlas.sets.values()]
          .flatMap((set) => groupsOf(set, atlas))
          .flatMap((g) => [g.label, ...g.things.list.map((t) => t.name)])
          .flatMap(split),
      ),
  )

/** The words that say nothing to CapViz, and are in no name. Words side by side are one expression. */
function strange(words: readonly Word[], u: Understood, atlas: Atlas): string[] {
  const values = valuesOf(atlas)
  const named = new Set(u.names.flatMap((n) => n.at))
  const out: string[] = []
  words.forEach((w, i) => {
    const plain =
      !w.stem ||
      w.known ||
      isNeutral(w.stem) ||
      isOwn(w.stem) ||
      named.has(i) ||
      values.has(w.text) ||
      /^\d|^.{1,2}$/.test(w.text)
    if (plain || w.text === u.month?.name.toLowerCase()) return
    // The word before it belongs to it, as in `data centre`.
    const before = words[i - 1]
    const joined = before && before.stem && !named.has(i - 1) && !isNeutral(before.stem) && !u.month
    const own = joined ? `${before.raw} ${w.raw}` : w.raw
    if (joined && out.at(-1)?.endsWith(before.raw)) out[out.length - 1] += ' ' + w.raw
    else out.push(own)
  })
  return out
}

/** What CapViz found in the question, for a person who wants to check it. */
function aboutOf(
  u: Understood,
  answers: readonly Answer[],
  used: ReadonlySet<string>,
  atlas: Atlas | undefined,
): Asked['about'] {
  const columns = new Map(u.columns.filter((c) => used.has(c.id)).map((c) => [c.id, c.label]))
  for (const { encode } of answers)
    for (const id of Object.values(encode ?? {}).flat()) {
      const c = atlas?.measures.get(String(id)) ?? atlas?.sets.get(String(id))
      if (c) columns.set(c.id, c.label)
    }
  // The name of an item tells its list already.
  for (const { is } of u.names) if (is.kind === 'item') columns.delete(is.set.id)
  const time = u.month && [u.month.name, u.month.year].filter(Boolean).join(' ')
  const level = u.level === 'all' ? 'All levels' : u.level && `Down to level ${u.level}`
  return [
    ...u.names.map(({ is, text, not }) => ({
      kind: is.kind,
      text: not ? `not ${text}` : text,
      id: is.kind === 'item' ? `${is.set.id}/${is.item.id}` : is.node.id,
    })),
    ...(u.hours && u.ideas.has('fail') ? [{ kind: 'hours' as const, text: u.hours.text }] : []),
    ...(time ? [{ kind: 'hours' as const, text: time }] : []),
    ...(level ? [{ kind: 'data' as const, text: level }] : []),
    ...[...columns].map(([id, text]) => ({ kind: 'data' as const, text, id })),
  ]
}
