import type { Atlas } from '../model/atlas.js'
import { lastDay } from '../model/support.js'
import type { ItemSet, Measure, Node } from '../model/types.js'
import { namesOf } from './ask-names.js'
import type { Match } from './ask-names.js'
import { placeText } from './ask-everyday.js'
import { phraseOf } from './ask-part.js'
import {
  amountOfWord,
  count,
  dateKind,
  hasTime,
  digits,
  extras,
  gapWords,
  isClear,
  limitIn,
  limits,
  money,
  moneyLabel,
  nameOf,
  plain,
  Sentence,
  timeIn,
  verbs,
} from './ask-sentence.js'
import type { Limit, Time } from './ask-sentence.js'
import {
  capabilitiesOf,
  columnsOfItems,
  counted,
  countOf,
  dateIn,
  dateOf,
  dateSaid,
  domainsOf,
  firstSaid,
  gapOf,
  groupsOf,
  isBad,
  itemsOf,
  labelIn,
  levelOf,
  lowestOf,
  measured,
  givenAbove,
  ownAmount,
  partsOf,
  peopleIn,
  sharedOf,
  wordsOf,
  writtenIn,
} from './ask-things.js'
import type { Amount, Thing, Things } from './ask-things.js'
import { isKnown, isQuiet, spelled, stem } from './ask-words.js'
import { inside } from './filter-columns.js'
import { filterOf, find, wordsToFilter } from './filter.js'
import { listed, many, number, partText } from './say.js'
import type { Fact, Look, ProofRow } from './types.js'

// Many questions are one pivot table: an amount for each thing of a kind, such as the mean maturity of each domain.
// Then the question wants the largest or the smallest one, those under a limit, the total, or the one that it names. So
// CapViz reads the kind of things, the amount and the wish, and all other words must say nothing. When one word is left
// over, the question wants something else, and there is no fact.

/** Words that already have the amount in them, with the end of the scale that they ask for. */
const fused: Readonly<Record<string, readonly [amount: string, way: 1 | -1]>> = {
  weakest: ['maturity', -1],
  worst: ['maturity', -1],
  strongest: ['maturity', 1],
  best: ['maturity', 1],
  cheapest: ['cost', -1],
  costliest: ['cost', 1],
  dearest: ['cost', 1],
  priciest: ['cost', 1],
  mature: ['maturity', 1],
  immature: ['maturity', -1],
  expensive: ['cost', 1],
  costly: ['cost', 1],
  important: ['importance', 1],
  strategic: ['importance', 1],
}
const most = 'most|highest|largest|biggest|greatest|maximum|max|top|furthest|farthest'
const least = 'least|lowest|smallest|fewest|minimum|min|nearest|closest'
const superlative = new RegExp(
  // `At least two` is a limit.
  `\\b(?<!\\bat )(?:(${count}) )?(?:(most|least) (mature|immature|expensive|costly|important|strategic)|` +
    `(weakest|worst|strongest|best|cheapest|costliest|dearest|priciest)|(${most}|${least}))(?: (${count})\\b)?`,
)

interface Kind {
  things: Things
  words: string
}
/** What the question can compare: the domains, the capabilities of a level, the lists. */
function kindsOf(atlas: Atlas, node: Node | undefined): Kind[] {
  const people = peopleIn(atlas)
  return [
    ...[...atlas.sets.values(), ...(people ? [people] : [])]
      .filter((s) => s.items.length)
      .flatMap((s) => [
        { things: itemsOf(s, atlas), words: wordsOf(s) },
        ...groupsOf(s, atlas).map((g) => ({ things: g.things, words: `${g.things.one}|${g.things.more}` })),
      ]),
    ...(node ? [{ things: partsOf(node), words: 'parts?|sub ?domains?|areas?|groups?' }] : []),
    { things: domainsOf(atlas), words: '(?:business )?domains?|(?:business )?areas?' },
    { things: lowestOf(atlas, node), words: '(?:business )?capabilit(?:y|ies)' },
  ]
}
const level =
  /\blevel (\d)(?: (?:capabilit(?:y|ies)|domains?|groups?|areas?))?\b|\b(?:capabilit(?:y|ies)|domains?|groups?|areas?) (?:at|on|of) level (\d)\b/

/** The things that the question compares, and the sentence without their name. */
function thingsIn(s: Sentence, kinds: readonly Kind[], atlas: Atlas): Things | undefined {
  const found = s.take(level)
  if (found) {
    s.text = s.text.replace(/\b(which|what)\b/, ' ')
    return levelOf(atlas, Number(found[1] ?? found[2]))
  }
  const forms: ((w: string) => RegExp)[] = [
    (w) =>
      new RegExp(
        `\\b(?:by|per|for each|for every|of each|of every|in each|in every|across)(?: the| our| all)? (?:${w})\\b`,
      ),
    (w) =>
      new RegExp(
        `\\b(?:which|what|whose|how many)(?: of| our| the| these| is| are| was| were| one| single| \\^| ${count}| s){0,4} (?:${w})\\b`,
      ),
    (w) => new RegExp(`\\^(?: \\p{L}+)?(?<!\\b(?:capabilit(?:y|ies))) (?:${w})\\b`, 'u'),
    (w) => new RegExp(`^(?:rank|compare|sort|order|list|show)(?: me)?(?: the| our| all)* (?:${w})\\b`),
  ]
  const who = kinds.find((k) => k.things.set?.role === 'units')
  for (const [i, form] of forms.entries()) {
    if (i === 1 && who && s.take(/\bwho(?: s)?\b/)) return who.things
    let best: { kind: Kind; at: number } | undefined
    for (const kind of kinds) {
      const m = form(kind.words).exec(s.text)
      if (m && (!best || m.index < best.at)) best = { kind, at: m.index }
    }
    if (best) {
      const re = form(best.kind.words)
      const [text] = re.exec(s.text)!
      // `Who has the lowest maturity, by owner?` says the same thing two times.
      if (best.kind === who) s.drop(/\bwho(?: s| is)?\b/)
      s.text = s.text.replace(
        text,
        i === 2
          ? '^ ' + text.replace(/^\^ ?/, '').split(' ').slice(0, -1).join(' ')
          : /\^/.test(text)
            ? ' ^ '
            : ' ',
      )
      return best.kind.things
    }
  }
  return undefined
}

const only = (list: readonly Thing[], ids: ReadonlySet<string>) =>
  list.filter((t) => t.leaves.some((l) => ids.has(l.id)))

/** The numeric measure that has a role. */
const roleOf = (atlas: Atlas, role: string) =>
  [...atlas.measures.values()].find((m) => m.role === role && m.type === 'number' && m.coverage > 0)

/** A name in a question, with the small words beside it. */
const besideName =
  /\b(?:(?:than|or|and|versus|vs|in|of|for|inside|within|the|does|do|has|have) )*(§\d)(?: (?:has|have|does|do|together|combined|altogether|in total))*/g

/** The amount that the question is about, and the sentence without its words. */
function amountIn(
  s: Sentence,
  things: Things,
  kinds: readonly Kind[],
  atlas: Atlas,
  wish: string | undefined,
  pool: ReadonlySet<string> | undefined,
): Amount | undefined {
  const { set } = things
  s.text = s.text.replace(/\^ of (?:our |the |all )*(?=capabilities\b)/, '^ ')
  // What a capability depends on is what supports it.
  if (set?.role === 'systems') s.drop(/\b(?:depends?|relies|rely|needs?)(?: on)?\b/g)
  // `The most capabilities below target` counts, and the words after it choose which ones.
  const counting = /(?:\^|\bhow many) ((?:\p{L}+ ){0,6}?)(capabilit(?:ies|y))\b(.*)$/u.exec(s.text)
  if (counting && !wish) {
    // `The weak capabilities without Core banking` are not in Core banking.
    if (/\b(?:not|no|without|except|outside|besides)\b[^§]*§/.test(counting[3])) return undefined
    const taken = `${counting[1]}${counting[2]}${counting[3].replace(besideName, ' $1 ')}`.trim()
    const rest = new Sentence(taken.replace(/§\d/g, ' '))
    rest.drop(verbs)
    s.text = s.text.slice(0, counting.index)
    if (!rest.left.length) return capabilitiesOf(pool)
    const filter = wordsToFilter(taken.replace(/§\d/g, ' '), atlas) ?? wordsToFilter(rest.text, atlas)
    if (!filter) return undefined
    const ids = new Set(find(filter, atlas).ids.filter((id) => !pool || pool.has(id)))
    return { ...capabilitiesOf(ids), label: `capabilities ${phraseOf(filter, atlas)}`, taken }
  }
  const labelled = (label: string) => {
    const words = label
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean)
    const re = new RegExp(`\\b${words.map((w) => w.replace(/s$/, '') + 's?').join(' ')}\\b`)
    // `Run cost` is the label `Run cost 2026` too.
    const short = words.filter((w) => !/^20\d\d$/.test(w))
    const second =
      short.length && new RegExp(`\\b${short.map((w) => w.replace(/s$/, '') + 's?').join(' ')}\\b`)
    return s.take(re) ?? (second ? s.take(second) : undefined)
  }
  if (set) {
    const own = columnsOfItems(set, atlas)
    const named = own.find((c) => labelled(c.label))
    if (named) return ownAmount(named)
    const paid = own.find((c) => moneyLabel.test(c.label))
    if (paid && (wish === 'cost' || s.has(new RegExp(money.source)))) {
      s.drop(money)
      return ownAmount(paid)
    }
    // The cost of the work that a project changes is not the cost of the project.
    if (set.role === 'programmes' && (wish === 'cost' || s.has(new RegExp(money.source)))) return undefined
  }
  if (!wish && s.take(gapWords)) return gapOf(atlas, things, pool)
  let m: Measure | undefined = wish ? roleOf(atlas, wish) : undefined
  if (wish && !m) return undefined
  m ??= labelIn(atlas, (words) => !!s.take(words))?.measure
  if (!m && s.has(new RegExp(money.source))) m = roleOf(atlas, 'cost')
  if (!m && s.take(/\bto be\b|\b(?:target maturity|maturity targets?|targets?)\b/))
    m = roleOf(atlas, 'target')
  if (!m && s.take(/\b(?:im)?matur(?:e|ity|ities)\b|\bstrong\b|\bweak\b|\bgood\b|\b(?:scores?|ratings?)\b/))
    m = roleOf(atlas, 'maturity')
  if (!m && s.take(/\bimportan(?:t|ce)\b/)) m = roleOf(atlas, 'importance')
  if (m) {
    if (m.role === 'cost') s.drop(money)
    if (m.aggregate !== 'sum' && m.aggregate !== 'mean') return undefined
    return measured(atlas, m, things, pool)
  }
  // `The most systems` counts what the thing has. The words of the things themselves are not there any more.
  for (const k of kinds) {
    if (k.things === things || k.things.list === things.list) continue
    if (s.take(new RegExp(`(?:\\^|\\bhow many|\\bnumber of) (?:${k.words})\\b`))) {
      // A risk has one severity, so there is nothing to count.
      if (set && k.things.set === set && k.things.list[0]?.items) return undefined
      return k.words.includes('capabilit') ? capabilitiesOf(pool) : countOf(k.things, pool)
    }
  }
  return undefined
}

/** `5.98, 5.7 and 5.2 EUR m`: the unit stands at the end only. */
function series(values: readonly string[]) {
  const units = new Set(values.map((v) => v.replace(/^[-\d.,]+/, '')))
  const [unit] = units
  return units.size === 1 && unit !== '%'
    ? listed(values.map((v) => v.slice(0, v.length - unit.length))) + unit
    : listed(values)
}
/** Names of which one can have an `and` in it. */
export const join = (names: readonly string[]) =>
  names.length > 1 && names.some((n) => / and /.test(n))
    ? `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`
    : listed(names)

/** `Risk management plus Finance and treasury` is clear, and one more `and` is not. */
const plus = (names: readonly string[]) =>
  names.length === 2 && names.some((n) => / and /.test(n)) ? names.join(' plus ') : join(names)

export const article = (label: string) => (/^[aeiou]/i.test(label) ? 'an ' : 'a ') + label
/** `188.07 EUR m of run cost 2026`, `a mean maturity of 3.04`, or `345 capabilities`. */
function phrase(a: Amount, v: number): string {
  if (a.kind === 'count') return `${a.says(v)} ${v === 1 ? singular(a.label) : a.label}`
  return a.kind === 'sum' && !a.own ? `${a.says(v)} of ${a.label}` : `${article(a.label)} of ${a.says(v)}`
}
const singular = (s: string) =>
  s
    .replace(/capabilities/, 'capability')
    .replace(/([^aeiou])ies$/, '$1y')
    .replace(/([^su])s$/, '$1')

interface Row {
  thing: Thing
  v: number
}
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
const round = (v: number) => Number(v.toFixed(2))

/** A fact, and what a person must hear before it. */
/** `asked` is the question in other words, when a reader changed them. */
type Told = Fact & { lacks?: string; taken?: string; asked?: string }

/** All that a sentence about a table needs. */
interface Table {
  atlas: Atlas
  things: Things
  amount: Amount
  rows: readonly Row[]
  /** The part of the model that the question names, when the table is about this part only. */
  place?: { name: string; node?: Node }
}

/** The rows of the proof, and the sentence that tells how the numbers were made. */
function proofOf({ atlas, things, amount: a, rows, place }: Table, all = things.list.length) {
  const total = a.kind === 'sum' && !a.own && !place && a.measure ? atlas.overall(a.measure) : undefined
  const part = total !== undefined && total > 0 && rows.every((r) => r.v >= 0)
  const single = things.list.every((t) => t.node && !t.node.children.length)
  const counts = a.kind !== 'count' && !single
  const columns = [
    a.title,
    ...(part ? ['Part (%)'] : []),
    ...(a.full ? ['In full'] : []),
    ...(counts ? ['Capabilities'] : []),
  ]
  const list = rows.map(({ thing, v }): ProofRow => {
    const full = a.full?.(thing)
    return {
      ...(thing.node && { id: thing.node.id }),
      name: thing.name,
      values: [
        a.kind === 'date' ? '' : round(v),
        ...(part ? [Number(((100 * v) / total).toFixed(1))] : []),
        ...(a.full ? [full === undefined ? undefined : round(full)] : []),
        ...(counts ? [thing.leaves.length] : []),
      ],
    }
  })
  const how: string[] = []
  if (a.own && things.set)
    how.push(`The numbers are the column ${a.title} of the list ${things.set.label}.`)
  else if (a.kind === 'count')
    how.push(
      a.counts
        ? `Each number is how many ${a.label} have a capability of the ${things.one}.`
        : `Each number counts the capabilities at the lowest level.`,
    )
  else if (single) how.push(`Each number is the ${a.label} of one capability.`)
  else
    how.push(
      `Each number is the ${a.kind === 'sum' ? 'sum of the ' + a.label : a.label} of the capabilities at the lowest level.` +
        (a.scale ? ` The scale goes from ${number(a.scale[0])} to ${number(a.scale[1])}.` : '') +
        (a.measure &&
        rows.some(
          ({ thing: t, v }) =>
            t.node && near(v, atlas.number(a.measure!, t.node) ?? NaN) && givenAbove(atlas, a.measure!, t),
        )
          ? ` A group with ${article(inside(a.measure.label))} of its own keeps it.`
          : ''),
    )
  if (things.set?.role === 'systems' && a.kind === 'sum' && !a.own)
    how.push(`The data has no cost of the ${things.more} themselves.`)
  if (a.parts)
    how.push(
      `A capability with two or more ${things.more} counts with an equal part for each one, so together they are never more than the total.`,
    )
  if (place) how.push(`It is about ${place.name} alone.`)
  const without = all - rows.length
  if (without > 0)
    how.push(
      `${counted(without, things)} ${without === 1 ? 'has' : 'have'} no value, and ${without === 1 ? 'is' : 'are'} not in it.`,
    )
  return { how: how.join(' '), columns, rows: list }
}

/** The picture of a fact: the named part, or the best thing of the ranking, in the colours of its amount. */
export function lookOf(
  question: string,
  table: Pick<Table, 'atlas' | 'things' | 'amount' | 'place'>,
  on: readonly Thing[],
): Look {
  const { atlas, things, amount: a, place } = table
  const land = a.kind === 'sum' && a.measure && !a.own && !things.set
  const quoted = (name: string) => (/,|\b(?:and|or)\b/i.test(name) ? `"${name}"` : name)
  let where: string | undefined
  if (things.set && on.length && on.length <= 40 && !on[0].items) {
    const text = `${things.set.id}=${on.map((t) => quoted(t.name)).join(' or ')}`
    try {
      if (find(filterOf(text, atlas), atlas).ids.length) where = text
    } catch {
      // Some names have signs that a filter cannot read. Then there is no mark.
    }
  }
  const gap = a.label.includes('gap to the target')
  // At level 1, an owner or a system has a capability in almost each box. One level deeper tells where its work is.
  const deep = where && atlas.levels.length > 2 && atlas.nodes.filter((n) => n.depth === 2).length <= 100
  return {
    view: land ? 'territory' : 'map',
    ...(a.measure && { encode: { [land ? 'size' : 'color']: a.measure.id } }),
    ...(gap && { params: { shows: 'gap' } }),
    ...(deep && { detail: 2 }),
    ...(place?.node && { focus: place.node.id }),
    ...(where && { where }),
    asked: question,
  }
}
export const nodesOfThings = (on: readonly Thing[]) =>
  on.flatMap((t) => (t.node ? [t.node.id] : t.leaves.map((l) => l.id)))

/** These things do no work themselves. Their numbers are those of the capabilities that use them. */
const byWork = ({ set }: Things, a: Amount) =>
  a.kind !== 'count' && !a.own && ['systems', 'products', 'journeys', 'goals'].includes(set?.role ?? '')
/** `The capabilities that use the 50 systems`. */
const useOf = ({ set }: Things) => (set?.role === 'systems' ? 'use' : 'belong to')
/** A capability with two systems counts with an equal part for each one, so a system has a share of its cost. */
const byShare = (things: Things, a: Amount) => byWork(things, a) && !!a.parts
/** What a person must hear first about the cost of a system, when only its capabilities have a cost. */
const lackOfCost = (things: Things, a: Amount) =>
  byWork(things, a) && a.measure?.role === 'cost'
    ? `Your data has no cost of the ${things.more} themselves. The number is ${byShare(things, a) ? 'their share of ' : ''}the ${a.label} of the capabilities that ${things.set?.role === 'systems' ? 'use them' : 'they need'}.`
    : undefined

/** The largest or the smallest of a table, with all others behind it. */
function ranked(question: string, table: Table, way: 1 | -1, wanted: number): Told | undefined {
  const { things, amount: a, place } = table
  const order = a.first ? -way : way
  const rows = [...table.rows].sort(
    (x, y) => order * (y.v - x.v) || x.thing.name.localeCompare(y.thing.name),
  )
  if (!rows.length) return undefined
  const first = rows.filter((r) => near(r.v, rows[0].v))
  const n = Math.min(wanted, rows.length)
  const top = n > first.length ? rows.slice(0, n) : first
  const where = place ? ` ${place.node ? 'in' : 'of'} ${place.name}` : ''
  const of = rows.length > 1 ? ` of the ${counted(rows.length, things)}${where}` : where
  const names = top.map((r) => r.thing.name)
  const adjective = a.kind === 'count' ? (way > 0 ? 'most' : 'fewest') : way > 0 ? 'highest' : 'lowest'
  const what = byShare(things, a)
    ? `the ${adjective} share of the ${a.label} of the capabilities`
    : `the ${adjective} ${a.label}`
  const values = top.map((r) => a.says(round(r.v)))
  const each = top.length === first.length
  const work = byWork(things, a) && !byShare(things, a) ? 'The capabilities of ' : ''
  let text: string
  if (first.length === rows.length && rows.length > 1)
    text = `All ${counted(rows.length, things)}${where} have the same ${a.kind === 'count' ? 'number of ' : ''}${a.label}: ${values[0]}`
  else if (byShare(things, a) && top.length <= 5)
    text = `Of the ${counted(rows.length, things)}${where}, ${join(names)} ${top.length === 1 ? 'has' : 'have'} ${what}: ${top.length === 1 ? values[0] : each ? `${values[0]} each` : series(values)}`
  else if (top.length === 1) text = `${work}${names[0]} ${work ? 'have' : 'has'} ${what}${of}: ${values[0]}`
  else if (top.length <= 5)
    text = `${work}${join(names)} have ${what}${of}: ${each ? `${values[0]} each` : series(values)}`
  else if (each) text = `${number(top.length)}${of} have ${what}: ${values[0]} each`
  else
    text = `The ${top.length} ${things.more} with ${what}${where} go from ${names[0]} with ${values[0]} to ${names.at(-1)} with ${values.at(-1)}`
  // `How much do we spend on the ten most expensive capabilities?` is one number for all ten.
  if (n > 1 && top.length === n && n < rows.length && a.kind === 'sum' && !byShare(things, a))
    if (/\b(?:how much|total|sum|together|altogether|combined)\b/i.test(question)) {
      const total = top.reduce((sum, r) => sum + r.v, 0)
      const every = rows.reduce((sum, r) => sum + r.v, 0)
      const which = n > 5 ? '' : ` (${join(names)})`
      text = `The ${n} ${things.more} with ${what}${where} have ${a.says(round(total))} together, ${partText(total / every)} of the total of the ${counted(rows.length, things)}${which}`
    }
  const on = top.map((r) => r.thing)
  const proof = proofOf({ ...table, rows })
  return {
    text,
    nodes: nodesOfThings(on),
    proof: { ...proof, how: `${proof.how} The rows have all ${counted(rows.length, things)}.` },
    look: lookOf(question, table, on),
    lacks: a.first ? firstSaid(a.label) : lackOfCost(things, a),
    ...(a.taken && { taken: a.taken }),
  }
}

/** `The third most expensive domain`, with the ones before it. */
function atPlace(question: string, table: Table, way: 1 | -1, nth: number): Told | undefined {
  const { things, amount: a, place } = table
  const order = a.first ? -way : way
  const rows = [...table.rows].sort(
    (x, y) => order * (y.v - x.v) || x.thing.name.localeCompare(y.thing.name),
  )
  const at = rows[nth - 1]
  if (!at || byShare(things, a)) return undefined
  const same = rows.filter((r) => near(r.v, at.v))
  const before = rows.filter((r) => order * (r.v - at.v) > 0 && !near(r.v, at.v))
  if (!before.length || same.length > 5) return undefined
  const where = place ? ` ${place.node ? 'in' : 'of'} ${place.name}` : ''
  const adjective = a.kind === 'count' ? (way > 0 ? 'most' : 'fewest') : way > 0 ? 'highest' : 'lowest'
  const says = (r: (typeof rows)[number]) => a.says(round(r.v))
  const on = same.map((r) => r.thing)
  const work = byWork(things, a) ? 'The capabilities of ' : ''
  const behind = before.slice(-3)
  const more = before.length - behind.length
  const others =
    more > 0
      ? `behind ${number(before.length)} others`
      : `behind ${join(behind.map((r) => `${r.thing.name} with ${says(r)}`))}`
  const proof = proofOf({ ...table, rows })
  return {
    text:
      `${work}${join(on.map((t) => t.name))} ${on.length === 1 && !work ? 'has' : 'have'} the ${placeText(before.length + 1)} ${adjective} ${a.label}` +
      ` of the ${counted(rows.length, things)}${where}: ${says(at)}${on.length > 1 ? ' each' : ''}, ${others}`,
    nodes: nodesOfThings(on),
    proof: { ...proof, how: `${proof.how} The rows have all ${counted(rows.length, things)}.` },
    look: lookOf(question, table, on),
    lacks: a.first ? firstSaid(a.label) : lackOfCost(things, a),
    ...(a.taken && { taken: a.taken }),
  }
}

/** The things of a table on one side of a limit. */
function within(question: string, table: Table, limit: Limit): Told {
  const { things, amount: a, place } = table
  const low = /below|less|before/.test(limit.says)
  const rows = table.rows.filter((r) => limit.test(r.v)).sort((x, y) => (low ? x.v - y.v : y.v - x.v))
  const all = table.rows.length
  const on = rows.map((r) => r.thing)
  const has = (n: number) => (n === 1 ? 'has' : 'have')
  const what =
    a.kind === 'count'
      ? `${limit.says} ${/ 1$/.test(limit.says) ? singular(a.label) : a.label}`
      : `${byShare(things, a) ? `a share of the ${a.label}` : (byWork(things, a) ? 'capabilities with ' : '') + article(a.label)} ${limit.says}`
  const names = on.length > 0 && on.length <= 5 && on.length < all ? `: ${join(on.map((t) => t.name))}` : ''
  const where = place ? ` in ${place.name}` : ''
  const without = things.list.length - all
  const proof = proofOf({ ...table, rows }, rows.length + without)
  return {
    text:
      on.length === all && all > 1
        ? `All ${counted(all, things)}${where} have ${what}`
        : `${on.length || 'None'} of the ${counted(all, things)}${where} ${has(on.length || 1)} ${what}${names}`,
    nodes: nodesOfThings(on),
    proof: { ...proof, ...(on.length ? {} : { rows: [] }) },
    look: lookOf(question, table, on),
    lacks: lackOfCost(things, a),
    ...(a.taken && { taken: a.taken }),
  }
}

/** Is the date of a thing in this time? For a project that runs, some day of it is enough. */
function isIn(t: Thing, set: ItemSet, time: Time, kind: 'start' | 'end' | 'run'): boolean {
  const [start, end] = [dateOf(set, 'start')?.of(t), dateOf(set, 'end')?.of(t)]
  if (kind === 'start') return start !== undefined && start >= time.from && start < time.to
  if (end === undefined) return false
  // An end in a month without a day is the last day of this month.
  const last = time.day ? lastDay(t.item!) : end
  if (kind === 'end') return last >= time.from && last < time.to
  // The last month of a project is a month in which it runs, and on the day of its end it is over.
  return (start ?? -Infinity) < time.to && (time.day ? last >= time.from + 1 / 32 : last >= time.from)
}

/** The things with their start or their end in a time, such as the projects that end in 2027. */
function timed(s: Sentence, things: Things, atlas: Atlas): Things | undefined {
  const { set } = things
  if (!set?.dated || !hasTime(s.text)) return things
  const time = timeIn(s, atlas)
  const kind = time && dateKind(s, set)
  const [start, end] = [dateOf(set, 'start'), dateOf(set, 'end')]
  const by = kind === 'start' ? start : end
  if (!time || !kind || !by || (kind === 'run' && !start)) return undefined
  const list = things.list.filter((t) => isIn(t, set, time, kind))
  const does =
    set.role === 'systems' ? ['has its end of support', 'have their end of support'] : [`${kind}s`, kind]
  return {
    ...things,
    one: `${things.one} that ${does[0]} ${time.says}`,
    more: `${things.more} that ${does[1]} ${time.says}`,
    list,
  }
}

/** `33 of the 140 applications have their end of support before the end of 2027`. */
function dated(
  question: string,
  s: Sentence,
  things: Things,
  atlas: Atlas,
  pool?: ReadonlySet<string>,
  /** ` in Payments`, when the question is about a part. */
  where = '',
): Fact | undefined {
  const { set } = things
  if (!set?.dated) return undefined
  const words = s.text
  const ends = /\b(?:(first|earliest|soonest)|last|latest)\b(?! (?:year|month|quarter|week))/.exec(s.text)
  if (ends) {
    s.drop(new RegExp(`\\b${ends[0]}\\b`))
    const kind = dateKind(s, set)
    const by = (kind === 'start' || kind === 'end') && dateOf(set, kind)
    s.drop(verbs)
    const list = by
      ? (pool ? only(things.list, pool) : things.list).filter((t) => by.of(t) !== undefined)
      : []
    if (by && list.length && !s.left.length) {
      const way = ends[1] ? 1 : -1
      const rows = [...list].sort((x, y) => way * (by.of(x)! - by.of(y)!))
      const top = rows.filter((t) => dateIn(t, kind) === dateIn(rows[0], kind))
      const does = `${kind === 'start' ? 'start' : 'end'}${top.length === 1 ? 's' : ''}`
      const says =
        set.role === 'systems' ? `${top.length === 1 ? 'has its' : 'have their'} end of support` : does
      return {
        text: `${join(top.map((t) => t.name))} ${says} ${ends[1] ? 'first' : 'last'} of the ${counted(rows.length, things)}${where}: ${dateSaid(rows[0], kind)}`,
        nodes: nodesOfThings(top),
        proof: {
          how: `This is the order of the dates in the list ${set.label}. The rows have all ${counted(rows.length, things)} with a date.`,
          columns: [by.title, 'Capabilities'],
          rows: rows.map((t) => ({ name: t.name, values: [dateSaid(t, kind), t.leaves.length] })),
        },
        look: lookOf(question, { atlas, things, amount: capabilitiesOf(pool) }, top),
      }
    }
    s.text = words
  }
  const time = timeIn(s, atlas)
  const kind = time && dateKind(s, set)
  s.drop(verbs)
  if (!time || !kind || s.left.length) {
    s.text = words
    return undefined
  }
  const [start, end] = [dateOf(set, 'start'), dateOf(set, 'end')]
  const by = kind === 'start' ? start : end
  if (!by || (kind === 'run' && !start)) return undefined
  const list = pool ? only(things.list, pool) : things.list
  const known = list.filter((t) => by.of(t) !== undefined)
  const rows = known.filter((t) => isIn(t, set, time, kind)).sort((x, y) => by.of(x)! - by.of(y)!)
  const n = rows.length
  const one = (n || 1) === 1
  // What is over by the day of the data is no plan any more.
  const past = time.to <= atlas.today() + 1 / 31
  const does = {
    start: past ? 'started' : one ? 'starts' : 'start',
    end: past ? 'ended' : one ? 'ends' : 'end',
    run: one ? 'runs' : 'run',
  }[kind]
  const verb = by.label === 'end of support' ? `${one ? 'has its' : 'have their'} end of support` : does
  const which = kind === 'end' ? (['end'] as const) : (['start', 'end'] as const)
  const shown = which.filter((w) => dateOf(set, w))
  const without = list.length - known.length
  const amount = capabilitiesOf(pool)
  return {
    text: `${n || 'None'} of the ${counted(known.length, things)}${without ? ' with a date' : ''}${where} ${verb} ${time.says}${n > 0 && n < 5 ? `: ${join(rows.map((t) => t.name))}` : ''}`,
    nodes: nodesOfThings(rows),
    proof: {
      how:
        `This comes from the dates of the list ${set.label}.` +
        (without
          ? ` ${counted(without, things)} ${without === 1 ? 'has' : 'have'} no date, and ${without === 1 ? 'is' : 'are'} not in it.`
          : ''),
      columns: [...shown.map((w) => dateOf(set, w)!.title), 'Capabilities'],
      rows: rows.map((t) => ({
        name: t.name,
        values: [...shown.map((w) => dateSaid(t, w)), amount.of(t)],
      })),
    },
    look: lookOf(question, { atlas, things, amount }, rows),
  }
}

/** The capabilities behind the number of one thing: all of them, the largest first. */
export function leafRows(
  atlas: Atlas,
  m: Measure,
  thing: Thing,
  set?: ItemSet,
): Pick<Fact['proof'], 'columns' | 'rows'> {
  const things = set ? itemsOf(set, atlas) : undefined
  const sum = m.aggregate === 'sum'
  const shared = new Set(sum && set ? sharedOf(thing, set, atlas) : [])
  const parts = (l: Node) => (shared.has(l) ? things!.list.filter((t) => t.leaves.includes(l)).length : 1)
  const rows = thing.leaves
    .map((l) => ({ l, v: atlas.number(m, l), n: parts(l) }))
    .sort((a, b) =>
      b.v === undefined ? -1 : a.v === undefined ? 1 : sum ? b.v / b.n - a.v / a.n : a.v - b.v,
    )
  return {
    columns: [m.label + (m.unit && ` (${m.unit})`), ...(shared.size ? [`Number of ${things!.more}`] : [])],
    rows: rows.map(({ l, v, n }) => ({
      id: l.id,
      name: l.name,
      values: [v === undefined ? undefined : Number((v / n).toFixed(3)), ...(shared.size ? [n] : [])],
    })),
  }
}

/** A list can have one name two times. Then the answer is about both, and it says so. */
function sameName(list: readonly Thing[], { more }: Things): Thing | undefined {
  if (list.length < 2) return list[0]
  return {
    name: `${list[0].name} (${list.length} ${more})`,
    leaves: [...new Set(list.flatMap((t) => t.leaves))],
    items: list.flatMap((t) => t.item ?? []),
  }
}

/** The amount of one thing that the question names. */
function single(
  question: string,
  s: Sentence,
  m: Match,
  atlas: Atlas,
  kinds: readonly Kind[],
): Told | undefined {
  const { is } = m
  const set = is.kind === 'item' ? is.set : undefined
  const things = set ? itemsOf(set, atlas) : ({ one: 'part', more: 'parts', list: [] } as Things)
  const thing = set
    ? sameName(
        things.list.filter((t) => t.name === nameOf(m)),
        things,
      )
    : ((node) => node && { name: nameOf(m), leaves: node.leaves, node })(atlas.find(is.node!.id))
  if (!thing || !thing.leaves.length) return undefined
  const { name } = thing
  // `When does Core banking exit end?`
  if (set && s.has(/\bwhen\b/)) {
    const ends =
      set.role === 'systems' &&
      s.take(/\bsupport\b/) &&
      s.take(/\b(?:ends?|stops?|expires?|runs? out|over)\b/)
    const kind = ends ? 'end' : dateKind(s, set)
    s.drop(verbs)
    if (!kind || kind === 'run' || s.left.length || !dateOf(set, kind) || !dateIn2(thing, kind))
      return undefined
    const which = (['start', 'end'] as const).filter((w) => dateIn2(thing, w))
    return {
      text: `${name} ${set.role === 'systems' ? 'has its end of support' : (kind === 'end' ? 'end' : 'start') + (dateOf(set, kind)!.of(thing)! < atlas.today() ? 'ed' : 's')} ${/^\d+ /.test(dateSaid(thing, kind)) ? 'on' : 'in'} ${dateSaid(thing, kind)}`,
      nodes: nodesOfThings([thing]),
      proof: {
        how: `This date comes from the list ${set.label}.`,
        columns: which.map((w) => dateOf(set, w)!.title),
        rows: [{ name, values: which.map((w) => dateSaid(thing, w)) }],
      },
      look: lookOf(question, { atlas, things, amount: capabilitiesOf() }, [thing]),
    }
  }
  const owns =
    set?.role === 'units' && s.has(/\b(?:responsible|accountable|own\w*|look(?:s|ing)? after|charge)\b/)
  // The kind of the thing beside its name says nothing new: `the project Renew leasing`.
  if (set) s.drop(new RegExp(`(?<!\\bhow many )\\b(?:${wordsOf(set)})\\b`, 'g'))
  const many2 = /\b(?:how many|number of) (?:different )?(\p{L}+(?: \p{L}+)?)/u.exec(s.text)
  if (many2) {
    const kind = kinds.find((k) => new RegExp(`^(?:${k.words})\\b`).test(many2[1]) && k.things.set !== set)
    if (!kind) return undefined
    const capabilities = !kind.things.set && kind.words.includes('capabilit')
    if (!capabilities && !kind.things.set) return undefined
    s.drop(new RegExp(`\\b(?:how many|number of) (?:different )?(?:${kind.words})\\b`))
    s.drop(verbs)
    s.drop(/\b(?:needs?|depends? on|relies on)\b/g)
    if (s.left.length) return undefined
    const own = new Set(thing.leaves)
    const amount = capabilities ? capabilitiesOf() : countOf(kind.things)
    if (capabilities && !set) return undefined
    const rows: ProofRow[] = capabilities
      ? thing.leaves.map((l) => ({ id: l.id, name: l.name, values: [l.domain.name] }))
      : kind.things.list.flatMap((t) => {
          const n = t.leaves.filter((l) => own.has(l)).length
          return n ? [{ name: t.name, values: [n] }] : []
        })
    if (!capabilities) rows.sort((a, b) => (b.values[0] as number) - (a.values[0] as number))
    const n = rows.length
    return {
      text: capabilities
        ? `${name} has ${number(n)} of the ${counted(atlas.leaves.length, lowestOf(atlas))}`
        : `${name} has ${n ? number(n) : 'none'} of the ${counted(kind.things.list.length, kind.things)}`,
      nodes: thing.node ? [thing.node.id] : nodesOfThings([thing]),
      proof: {
        how: capabilities
          ? 'These are the capabilities at the lowest level.'
          : `These are the ${kind.things.more} that have a capability of ${name}. The number is how many they have there.`,
        columns: [capabilities ? 'Domain' : 'Capabilities'],
        rows,
      },
      look: lookOf(
        question,
        { atlas, things, amount, place: thing.node && thing },
        thing.node ? [] : [thing],
      ),
    }
  }
  if (
    !s.has(/\b(?:how|what|show|give|tell|total|average|mean|sum)\b/) ||
    s.has(/\b(?:which|where|why|who)\b/)
  )
    return undefined
  // Only the columns of the list itself. The attributes of the capabilities have their own sentence.
  const own = set && columnsOfItems(set, atlas)
  if (own?.length) {
    const column =
      own.find((c) =>
        new RegExp(`\\b${c.label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')}\\b`, 'u').test(s.text),
      ) ?? (new RegExp(money.source).test(s.text) ? own.find((c) => moneyLabel.test(c.label)) : undefined)
    const a = column && ownAmount(column)
    const v = a?.of(thing)
    if (a && v !== undefined) {
      s.drop(new RegExp(`\\b${column.label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')}\\b`, 'gu'))
      s.drop(money)
      s.drop(verbs)
      if (s.left.length) return undefined
      const rows = things.list.flatMap((t) => (a.of(t) === undefined ? [] : [{ thing: t, v: a.of(t)! }]))
      rows.sort((x, y) => y.v - x.v)
      const place = rows.filter((r) => r.v > v).length + 1
      const total = rows.reduce((sum, r) => sum + r.v, 0)
      const proof = proofOf({ atlas, things, amount: a, rows })
      return {
        text: `${name} has ${phrase(a, v)}, ${partText(v / total)} of the total of the ${counted(rows.length, things)}`,
        nodes: nodesOfThings([thing]),
        proof: {
          ...proof,
          how: `${proof.how} It is number ${place} of ${number(rows.length)}, and the rows have all of them.`,
        },
        look: lookOf(question, { atlas, things, amount: a }, [thing]),
      }
    }
  }
  if (set?.role === 'programmes' && new RegExp(money.source).test(s.text)) return undefined
  const a = amountIn(s, { ...things, list: [thing] }, [], atlas, undefined, undefined)
  if (!a?.measure) return undefined
  s.drop(verbs)
  if (s.left.length) return undefined
  if (a.label.includes('gap to the target')) {
    const v = a.of(thing)
    if (v === undefined) return undefined
    const target = roleOf(atlas, 'target')!
    const rows = thing.leaves
      .flatMap((l) => {
        const gap = atlas.gap(a.measure!, target, l)
        return gap === undefined ? [] : [{ id: l.id, name: l.name, values: [round(gap)] }]
      })
      .sort((x, y) => y.values[0] - x.values[0])
    return {
      text: `The mean gap to the target of ${name} is ${a.says(round(v))}`,
      nodes: thing.node ? [thing.node.id] : nodesOfThings([thing]),
      proof: {
        how: `This is the mean of the ${many(rows.length, 'capability', 'capabilities')} of ${name} with both values: ${inside(target.label)} minus ${inside(a.measure.label)}. A capability above its target counts below zero.`,
        columns: ['Gap to the target'],
        rows,
      },
      look: lookOf(
        question,
        { atlas, things, amount: a, place: thing.node && thing },
        thing.node ? [] : [thing],
      ),
    }
  }
  const { measure } = a
  const amount = set ? measured(atlas, measure, things) : a
  const v = amount.of(thing)
  if (v === undefined) return undefined
  const known = thing.leaves.filter((l) => atlas.number(measure, l) !== undefined).length
  const none = thing.leaves.length - known
  const shared = amount.parts && set ? sharedOf(thing, set, atlas).length : 0
  const all = atlas.overall(measure) ?? 0
  const sum = amount.kind === 'sum'
  const mean = `mean ${inside(measure.label).replace(/^mean /, '')}`
  const work = byWork(things, amount)
  const text =
    work && shared
      ? `The share of ${name} in the ${amount.label} of its capabilities is ${amount.says(v)}, ${partText(all ? v / all : 0)} of the total`
      : sum
        ? `${work ? `The capabilities of ${name} have` : `${name} has`} ${owns ? `${number(thing.leaves.length)} of the ${counted(atlas.leaves.length, lowestOf(atlas))}, and ` : ''}${amount.says(v)} of ${amount.label}, ${partText(all ? v / all : 0)} of the total`
        : `The ${thing.leaves.length === 1 ? inside(measure.label) : mean} of ${work ? 'the capabilities of ' : ''}${name} is ${amount.says(v)}`
  return {
    text,
    nodes: thing.node ? [thing.node.id] : nodesOfThings([thing]),
    proof: {
      how:
        ((thing.node && givenAbove(atlas, measure, thing)) ??
          (sum
            ? `This is the sum of the ${amount.label} of the ${many(known, 'capability', 'capabilities')} of ${name} at the lowest level.`
            : `This is the mean of the ${many(known, 'capability', 'capabilities')} of ${name} at the lowest level. The scale goes from ${number(measure.domain[0])} to ${number(measure.domain[1])}.`)) +
        (none
          ? ` ${number(none)} of the ${many(thing.leaves.length, 'capability has', 'capabilities have')} no value, and ${none === 1 ? 'it is' : 'they are'} not in it.`
          : '') +
        (shared && set
          ? ` ${many(shared, 'shared capability counts', 'shared capabilities count')} with an equal part for each of ${shared === 1 ? 'its' : 'their'} ${things.more}. In full it is ${amount.says(amount.full!(thing)!)}.`
          : '') +
        (set?.role === 'systems' && sum ? ` The data has no cost of the ${things.more} themselves.` : ''),
      ...leafRows(atlas, measure, thing, set),
    },
    look: lookOf(
      question,
      { atlas, things, amount, place: thing.node && thing },
      thing.node ? [] : [thing],
    ),
    lacks: lackOfCost(things, amount),
  }
}
const dateIn2 = (t: Thing, w: 'start' | 'end') => typeof t.item?.data[w] === 'string' && !!t.item.data[w]

/** `Group risk` is an owner, so `Finance` beside it is the owner with this name, and not the domain. */
function alike(given: readonly Match[], raw: readonly (readonly string[])[]): readonly Match[] {
  const of = given.find((n) => n.is.kind === 'item')?.is
  return given.map((n, k): Match => {
    if (of?.kind !== 'item' || n.is.kind === 'item') return n
    const own = plainName(raw[k].join(' '))
    const found = of.set.items.filter((i) => ` ${plainName(i.name)} `.includes(` ${own} `))
    return found.length === 1 ? { ...n, full: true, is: { kind: 'item', set: of.set, item: found[0] } } : n
  })
}
const plainName = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/**
 * What `more mature`, `cheaper` or `fewer weak capabilities` compares, and which way. A count of capabilities stays in
 * the sentence behind a `^`, as after a superlative.
 */
function comparative(s: Sentence): { wish?: string; way: 1 | -1 } | undefined {
  // `More than 9 million` and `3 or more` are a limit, and do not compare two things.
  const m =
    /(?<!\d or )\b(?!\p{L}+ than (?:\p{Sc}|eur |euro |dkk |usd |gbp |level )?(?:\d|(?:one|two|three|four|five|six|seven|eight|nine|ten|half)\b))(more|less|fewer|higher|lower|bigger|larger|greater|smaller)\b(?: (mature|immature|expensive|costly|important|critical|strategic)\b(?! capabilit))?|\b(stronger|better|weaker|worse|cheaper|costlier)\b/u.exec(
      s.text,
    )
  if (!m) return undefined
  const word = m[2] ?? m[3]
  const wish =
    word &&
    {
      mature: 'maturity',
      immature: 'maturity',
      stronger: 'maturity',
      better: 'maturity',
      weaker: 'maturity',
      worse: 'maturity',
      expensive: 'cost',
      costly: 'cost',
      cheaper: 'cost',
      costlier: 'cost',
      important: 'importance',
      critical: 'importance',
      strategic: 'importance',
    }[word]
  const way = /^(?:less|fewer|lower|smaller|weaker|worse|cheaper)$/.test(m[1] ?? m[3]) ? -1 : 1
  const counts =
    !word && /^ (?:\p{L}+ ){0,6}capabilit(?:ies|y)\b/u.test(s.text.slice(m.index + m[0].length))
  s.text = `${s.text.slice(0, m.index)}${counts ? '^' : ' '}${s.text.slice(m.index + m[0].length)}`
  s.drop(/\s{2,}/g)
  return { wish, way: word === 'immature' ? (-way as 1 | -1) : way }
}

/**
 * `Which domains cost more than Payments?` and `Is Payments weaker than average?` The limit is the value of a name, or
 * the average.
 */
function beyond(
  question: string,
  s: Sentence,
  name: Match | undefined,
  kinds: readonly Kind[],
  atlas: Atlas,
): Told | undefined {
  const than = s.take(
    /\bthan (?:(§0)|(?:(?:the|our|an|is|a) )*(?:average|mean|usual|normal)(?: (?:domain|project|system|application|owner|team|one|capability|of (?:all|the|our)(?: \w+)?))?)(?= |$)/,
  )
  if (!than) return undefined
  const asks = /^(?:is|are|does|do|has|have)\b/.test(s.text)
  const more = comparative(s)
  if (!more) return undefined
  const { is } = name ?? {}
  const node = is && is.kind !== 'item' ? atlas.find(is.node.id) : undefined
  let things: Things | undefined
  if (asks) {
    // The things of the same kind make the average.
    if (!name || than[1] || !is) return undefined
    things =
      is.kind === 'item'
        ? itemsOf(is.set, atlas)
        : node && (node.children.length ? levelOf(atlas, node.depth) : lowestOf(atlas))
    if (is.kind === 'item') s.drop(new RegExp(`\\b(?:${wordsOf(is.set)})\\b`))
  } else {
    if (!than[1] === !!name) return undefined
    things = thingsIn(s, kinds, atlas)
  }
  if (!things) return undefined
  const amount = amountIn(s, things, kinds, atlas, more.wish, undefined)
  s.drop(verbs)
  s.drop(/§0/g)
  if (!amount || amount.kind === 'date' || s.left.length) return undefined
  const rows = things.list
    .flatMap((thing) => {
      const v = amount.of(thing)
      return v === undefined ? [] : [{ thing, v }]
    })
    .sort((x, y) => more.way * (y.v - x.v))
  if (rows.length < 2) return undefined
  const isOwn = (t: Thing) =>
    is?.kind === 'item' ? t.item?.id === is.item.id : !!node && t.node?.id === node.id
  const own: Thing | undefined =
    rows.find((r) => isOwn(r.thing))?.thing ??
    (node
      ? { name: nameOf(name!), leaves: node.leaves, node }
      : is?.kind === 'item'
        ? itemsOf(is.set, atlas).list.find(isOwn)
        : undefined)
  const mean =
    amount.kind === 'mean' && amount.measure && !amount.own
      ? atlas.overall(amount.measure)
      : rows.reduce((sum, r) => sum + r.v, 0) / rows.length
  const value = own && amount.of(own)
  const base = than[1] ? value : mean
  if (base === undefined) return undefined
  const fits = (v: number) => more.way * (round(v) - round(base)) > 0
  const table = { atlas, things, amount, rows }
  const ofAll =
    amount.kind === 'mean' && !amount.own ? 'the model' : `the ${counted(rows.length, things)} on average`
  const lacks = lackOfCost(things, amount)
  if (asks) {
    if (!own || value === undefined) return undefined
    const says = byShare(things, amount)
      ? `the share of ${own.name} in the ${amount.label} of its capabilities is ${amount.says(round(value))}`
      : `${byWork(things, amount) ? `the work of ${own.name}` : own.name} has ${phrase(amount, round(value))}`
    return {
      text: `${fits(value) ? 'Yes' : 'No'}: ${says}, and ${ofAll} ${amount.kind === 'mean' && !amount.own ? 'has' : 'have'} ${amount.says(round(base))}`,
      nodes: nodesOfThings([own]),
      proof: proofOf(table),
      look: lookOf(question, table, [own]),
      lacks,
      ...(amount.taken && { taken: amount.taken }),
    }
  }
  const others = than[1] ? rows.filter((r) => !isOwn(r.thing)) : rows
  const found = others.filter((r) => fits(r.v))
  const on = found.map((r) => r.thing)
  const n = on.length
  const what =
    amount.kind === 'count'
      ? `${more.way > 0 ? 'more' : 'fewer'} ${amount.label}`
      : `a ${more.way > 0 ? 'higher' : 'lower'} ${byShare(things, amount) ? `share of the ${amount.label}` : amount.label}`
  return {
    text:
      `${n || 'None'} of the ${than[1] && others.length < rows.length ? `${number(others.length)} other ${things.more}` : counted(others.length, things)} ${n > 1 ? 'have' : 'has'} ` +
      `${what} than ${than[1] ? own!.name : ofAll}, ${amount.says(round(base))}${n && n <= 5 ? `: ${join(on.map((t) => t.name))}` : ''}`,
    nodes: nodesOfThings(on),
    proof: { ...proofOf({ ...table, rows: found }, found.length), ...(n ? {} : { rows: [] }) },
    look: lookOf(question, table, on),
    lacks,
    ...(amount.taken && { taken: amount.taken }),
  }
}

/** Two named things side by side: `Is Payments more mature than Lending?` */
function compared(question: string, s: Sentence, given: readonly Match[], atlas: Atlas): Told | undefined {
  // One name two times is no comparison.
  if (new Set(given.map(nameOf)).size < given.length) return undefined
  let names = given
  // `Is Payments or Lending more mature?` wants a name, and not yes or no.
  const asks = /^(?:is|are|does|do|has|have)\b.*\bthan\b/.test(s.text)
  // `Do Payments and Lending cost more than Risk and Finance together?` has two sides.
  const summed = /\b(?:together|combined|altogether|in total|all together|the sum of|put together)\b/.test(
    question,
  )
  // `Compare Payments with Risk and Finance together` has two sides too.
  const middle = summed ? /(?<=§\d.*)\b(?:than|or|with|against|versus|vs|to)\b(?=.*§\d)/ : /\bthan\b/
  const than = s.text.search(middle)
  const isLeft = given.map((_, k) => s.text.indexOf('§' + k) < than)
  const apartBy = /\bdifference\b|\bhow (?:much|many) (?:more|less|fewer)\b/.test(s.text)
  s.drop(/\bhow (?:much|many) (?=more|less|fewer)/)
  const m = comparative(s)
  s.text = s.text.replace(/\bdifference (?:in|of) (.+?) between\b/, '$1 difference between')
  const versus = s.has(/\b(?:compare[ds]?|comparison|versus|vs|difference between|against|each|per)\b/)
  const both = !m && !versus && !s.has(/\bor\b/)
  if (both && !s.has(/\b(?:how|what|total|sum|average|mean)\b/)) return undefined
  const { wish, way = 1 } = m ?? {}
  let sets = new Set(names.map((n) => (n.is.kind === 'item' ? n.is.set : undefined)))
  if (sets.size > 1) {
    // `Claims` is a team and a domain, and `Distribution` is a domain only, so both are domains.
    names = names.map((n): Match => {
      const node = n.is.kind === 'item' && atlas.nodes.find((x) => x.name === nameOf(n))
      return node ? { ...n, is: { kind: node.children.length ? 'part' : 'capability', node } } : n
    })
    sets = new Set(names.map((n) => (n.is.kind === 'item' ? n.is.set : undefined)))
    if (sets.size > 1) return undefined
  }
  const [set] = sets
  const base = set ? itemsOf(set, atlas) : undefined
  const list = names.flatMap((n): Thing[] => {
    const { is } = n
    if (is.kind === 'item') return base!.list.filter((t) => t.item!.id === is.item.id)
    const node = atlas.find(is.node.id)
    return node ? [{ name: nameOf(n), leaves: node.leaves, node }] : []
  })
  if (list.length !== names.length || list.length < 2) return undefined
  const things: Things = base ?? { one: 'part', more: 'parts', list }
  if (set) s.drop(new RegExp(`\\b(?:${wordsOf(set)})\\b`, 'g'))
  s.drop(/\bdifference between\b|\bagainst\b/g)
  // `More applications` counts them, as `the most applications` does.
  const kinds = m && !wish ? kindsOf(atlas, undefined) : []
  for (const k of kinds)
    if (k.things.set && k.things.set !== set)
      s.text = s.text.replace(
        new RegExp(`(?<=^|(?:has|have|does|do|there|§\\d) )(?=(?:${k.words})\\b)`),
        '^ ',
      )
  let amount = amountIn(s, things, kinds, atlas, wish, undefined)
  // `The capabilities in Payments or Lending` are one choice, and `Payments or Lending?` compares.
  if (!amount && !m && !versus && s.has(/\bcapabilit(?:y|ies)\b/)) return undefined
  if (!amount && !m && !both) {
    const maturity = roleOf(atlas, 'maturity') ?? roleOf(atlas, 'cost')
    amount = maturity && measured(atlas, maturity, things)
  }
  s.drop(verbs)
  s.drop(/\b(?:capabilit(?:y|ies)|domains?|difference)\b/g)
  if (!amount || s.left.length) return undefined
  const { taken } = amount
  const rows = list.flatMap((thing) => {
    const v = amount.of(thing)
    return v === undefined ? [] : [{ thing, v }]
  })
  if (rows.length !== list.length) return undefined
  const work = byWork(things, amount)
  // `Which is cheaper, Payments or Lending?` The answer starts with the one that is.
  if (m && !asks && !summed && /\bor\b/.test(question)) rows.sort((x, y) => way * (y.v - x.v))
  // `Our total spend on Payments and Lending` is one number, when no capability is in both.
  const apart =
    new Set(list.flatMap((t) => t.leaves)).size === list.reduce((sum, t) => sum + t.leaves.length, 0)
  if (both && amount.kind === 'sum' && amount.measure && apart) {
    const total = rows.reduce((sum, r) => sum + r.v, 0)
    const all = atlas.overall(amount.measure) ?? 0
    return {
      text: byShare(things, amount)
        ? `The shares of ${join(rows.map((r) => r.thing.name))} in the ${amount.label} of their capabilities are ${amount.says(round(total))} together, ${partText(all ? total / all : 0)} of the total`
        : `${byWork(things, amount) ? 'The capabilities of ' : ''}${join(rows.map((r) => r.thing.name))} have ${amount.says(round(total))} of ${amount.label} together, ${partText(all ? total / all : 0)} of the total`,
      nodes: nodesOfThings(list),
      proof: proofOf({ atlas, things: { ...things, list }, amount, rows }),
      look: lookOf(question, { atlas, things, amount }, set ? list : []),
      lacks: lackOfCost(things, amount),
    }
  }
  // `What is the maturity of Payments and Lending together?` is the mean of all their capabilities.
  if (both && summed && amount.kind === 'mean' && !amount.own) {
    const v = amount.of({ name: '', leaves: [...new Set(list.flatMap((t) => t.leaves))] })
    if (v === undefined) return undefined
    return {
      text: `${work ? 'The work of ' : ''}${join(rows.map((r) => r.thing.name))} ${work ? 'has' : 'have'} ${phrase(amount, round(v))} together`,
      nodes: nodesOfThings(list),
      proof: proofOf({ atlas, things: { ...things, list }, amount, rows }),
      look: lookOf(question, { atlas, things, amount }, set ? list : []),
    }
  }
  const [left, right] = [rows.filter((_, k) => isLeft[k]), rows.filter((_, k) => !isLeft[k])]
  /** One side as one number. A mean is the mean of all its capabilities. */
  const valueOf = (side: readonly Row[]) =>
    side.length === 1
      ? side[0].v
      : amount.own || (amount.kind === 'sum' && (apart || amount.parts))
        ? side.reduce((sum, r) => sum + r.v, 0)
        : amount.of({ name: '', leaves: [...new Set(side.flatMap((r) => r.thing.leaves))] })
  const sides =
    (m || summed) && left.length && right.length && rows.length > 2 ? [left, right].map(valueOf) : undefined
  // Without `together`, the question can also mean each one. Then CapViz says yes or no only when both agree.
  let clear = true
  let sum = ''
  if (sides) {
    const [x, y] = sides
    if (x === undefined || y === undefined) return undefined
    const more = way * (round(x) - round(y)) > 0
    const fits = (r: Row, o: Row) => way * (r.v - o.v) > 0 === more
    clear =
      summed ||
      (left.length > 1 && amount.kind !== 'mean') ||
      left.every((l) => right.every((r) => fits(l, r)))
    if (summed || left.length > 1) {
      const say = (side: readonly Row[], v: number, first: boolean) =>
        `${plus(side.map((r) => r.thing.name))} ${side.length === 1 ? 'has' : 'have'} ` +
        (first
          ? (byShare(things, amount) ? 'a share of ' : '') + phrase(amount, round(v))
          : amount.says(round(v))) +
        (side.length > 1 ? ' together' : '')
      return {
        text: `${asks && clear ? (more ? 'Yes: ' : 'No: ') : ''}${work ? 'the work of ' : ''}${say(left, x, true)}, and ${say(right, y, false)}`.replace(
          /^the /,
          'The ',
        ),
        nodes: nodesOfThings(list),
        proof: proofOf({ atlas, things: { ...things, list }, amount, rows }),
        look: lookOf(question, { atlas, things, amount }, set ? list : []),
        lacks: lackOfCost(things, amount),
        ...(taken && { taken }),
      }
    }
    if (!clear) sum = `, ${amount.says(round(y))} together`
  }
  // `Compare Payments with Risk and Finance together` has no clear sides.
  if (summed) return undefined
  const [a] = rows
  const others = rows.slice(1)
  const same = rows.every((r) => near(round(r.v), round(a.v)))
  const yes = others.every((r) => way * (a.v - r.v) > 0)
  const say = (r: Row) =>
    byShare(things, amount)
      ? `The share of ${r.thing.name} in the ${amount.label} of its capabilities is ${amount.says(round(r.v))}`
      : `${work ? `The work of ${r.thing.name}` : r.thing.name} has ${phrase(amount, round(r.v))}`
  const text = same
    ? `${asks && m ? 'No: ' : ''}${join(rows.map((r) => r.thing.name))} have the same: ${phrase(amount, round(a.v))} each`
    : `${asks && m && clear ? (yes ? 'Yes: ' : 'No: ') + say(a).replace(/^The /, 'the ') : say(a)}, and ${listed(others.map((r) => `${r.thing.name} has ${amount.says(round(r.v))}`))}${sum}`
  const gap = Math.abs(round(rows[0].v) - round(rows[1].v))
  // `How many capabilities are in Payments and Lending?` can want one number, and this is the third one.
  const union =
    !m &&
    !versus &&
    (both || /\bcapabilit(?:y|ies)\b/.test(question)) &&
    !apartBy &&
    !amount.own &&
    !amount.parts &&
    (amount.kind !== 'sum' || apart)
      ? amount.of({ name: '', leaves: [...new Set(list.flatMap((t) => t.leaves))] })
      : undefined
  return {
    text:
      apartBy && !same && rows.length === 2
        ? `${text}. The difference is ${amount.says(round(gap))}`
        : union && !(same && amount.kind === 'mean')
          ? `${text}. Together they have ${amount.says(round(union))}`
          : text,
    nodes: nodesOfThings(list),
    proof: proofOf({ atlas, things: { ...things, list }, amount, rows }),
    look: lookOf(question, { atlas, things, amount }, set ? list : []),
    lacks: lackOfCost(things, amount),
    ...(taken && { taken }),
  }
}

/** A value in a column of a list, such as the vendor `Litware` of the applications. */
export interface Choice {
  set: ItemSet
  /** `vendor Litware`. */
  says: string
  /** The question without the words of the choice. */
  text: string
  items: ReadonlySet<unknown>
  /** The chosen words of each column. `Red or amber` is one column with two words. */
  parts: readonly { one: string; names: readonly string[]; items: readonly unknown[] }[]
}
/** `Eliminated` and `elimination` are the value `Eliminate`. `Supports` is not the value `Supported`. */
const formsOf = (word: string) =>
  word.length > 5 && /[^e]e$/.test(word)
    ? `${word.slice(0, -1)}(?:e|es|ed|ing|ion|ions)`
    : word.replace(/[^\p{L}\p{N} ]/gu, '\\$&')
export function choiceIn(text: string, atlas: Atlas, before?: Choice): Choice | undefined {
  for (const set of before ? [before.set] : atlas.sets.values()) {
    const kind = new RegExp(`\\b(?:${wordsOf(set)})\\b`)
    for (const { things } of groupsOf(set, atlas))
      for (const t of things.list) {
        const own = spelled(t.name, namesOf(atlas).words)
        const words = new RegExp(`(?<![\\p{L}\\p{N}])${own.map(formsOf).join(' ')}(?![\\p{L}\\p{N}])`, 'u')
        if (!own.length || t.name.length < 3 || !words.test(text)) continue
        const label = new RegExp(`\\b(?:${things.one}|${things.more})\\b`, 'g')
        // `Supported` is a usual word too, so it needs the name of its column or of its list. A layer with the name
        // `Applications` is a word for the list itself.
        const usual = own.every((w) => isQuiet(w) || isKnown(stem(w)))
        if (usual && !label.test(text) && (!kind.test(text) || kind.test(t.name.toLowerCase()))) continue
        const old = before?.parts ?? []
        const same = old.find((p) => p.one === things.one)
        const part = {
          one: things.one,
          names: [...(same?.names ?? []), t.name.replace(/(?<=\p{Ll})-(?=\p{Ll})/gu, ' ')],
          items: [...(same?.items ?? []), ...t.items!],
        }
        const parts = same ? old.map((p) => (p === same ? part : p)) : [...old, part]
        const choice: Choice = {
          set,
          says: parts.map((p) => `${p.one} ${p.names.join(' or ')}`).join(' and '),
          text: text.replace(words, ' ').replace(label, ' '),
          items: new Set(set.items.filter((i) => parts.every((p) => p.items.includes(i)))),
          parts,
        }
        return choiceIn(choice.text, atlas, choice) ?? choice
      }
  }
  return undefined
}
const only2 = (things: Things, { says, items }: Choice): Things => ({
  ...things,
  one: `${things.one} with ${says}`,
  more: `${things.more} with ${says}`,
  list: things.list.filter((t) => items.has(t.item)),
})

/** `Which projects touch Claims?`: the things of a list that have a capability in one part of the model. */
function withPart(
  question: string,
  s: Sentence,
  things: Things,
  node: Node,
  atlas: Atlas,
): Told | undefined {
  const rest = new Sentence(s.text)
  rest.drop(verbs)
  rest.drop(
    /\b(?:do|does|needs?|depends?|rely|relies|works?|affects?|helps?|improves?|on|in|for|to|with|from)\b/g,
  )
  rest.drop(/\b(?:involve[ds]?|behind|inside|within|hits?|about|have|has|exists?)\b/g)
  if (rest.left.length) return undefined
  const own = new Set(node.leaves)
  const rows = things.list
    .flatMap((thing) => {
      const n = thing.leaves.filter((l) => own.has(l)).length
      return n ? [{ thing, n }] : []
    })
    .sort((x, y) => y.n - x.n)
  const on = rows.map((r) => r.thing)
  const names = on.length && on.length <= 5 && on.length < things.list.length
  return {
    text: `${node.name} has ${on.length ? number(on.length) : 'none'} of the ${counted(things.list.length, things)}${names ? `: ${join(on.map((t) => t.name))}` : ''}`,
    nodes: [node.id],
    proof: {
      how: `These are the ${things.more} that have a capability of ${node.name}. The number is how many they have there.`,
      columns: ['Capabilities'],
      rows: rows.map(({ thing, n }) => ({ name: thing.name, values: [n] })),
    },
    look: lookOf(
      question,
      { atlas, things, amount: capabilitiesOf(), place: { name: node.name, node } },
      [],
    ),
  }
}

/** What a superlative wants: `the 5 most expensive` is the cost, from the highest one, and five of them. */
function wishIn(sup: RegExpExecArray | null) {
  const [, before, more, adjective, one, word, after] = sup ?? []
  const [wish, end = 1] = fused[adjective ?? one ?? ''] ?? []
  const low = more === 'least' || new RegExp(`^(?:${least})$`).test(word ?? '')
  return { wish, way: sup ? ((low ? -end : end) as 1 | -1) : undefined, wanted: before ?? after }
}

/** `Is Payments our weakest domain?` compares it with all others of its kind, and says yes or no. */
function isFirst(
  question: string,
  s: Sentence,
  name: Match,
  sup: RegExpExecArray,
  kinds: readonly Kind[],
  atlas: Atlas,
): Told | undefined {
  const { is } = name
  const node = is.kind === 'item' ? undefined : atlas.find(is.node.id)
  const things =
    is.kind === 'item'
      ? itemsOf(is.set, atlas)
      : node && (node.children.length ? levelOf(atlas, node.depth) : lowestOf(atlas))
  if (!things) return undefined
  s.drop(
    new RegExp(
      is.kind === 'item' ? `\\b(?:${wordsOf(is.set)})\\b` : '\\b(?:domain|group|area|part|one)\\b',
    ),
  )
  if (is.kind !== 'item') s.drop(/(?<=\^ )capability\b/)
  const { wish, way = 1 } = wishIn(sup)
  const amount = amountIn(s, things, kinds, atlas, wish, undefined)
  s.drop(verbs)
  if (!amount || amount.kind === 'date' || s.left.length) return undefined
  const rows = things.list.flatMap((thing) => {
    const v = amount.of(thing)
    return v === undefined ? [] : [{ thing, v }]
  })
  const own = rows.find((r) => (node ? r.thing.node?.id === node.id : r.thing.name === nameOf(name)))
  const fact = own && ranked(question, { atlas, things, amount, rows }, way, 1)
  if (!fact) return undefined
  const yes = rows.every((r) => way * (own.v - r.v) >= -1e-9)
  const text = fact.text.replace(/^Each |^All /, (x) => x.toLowerCase())
  return {
    ...fact,
    text: yes ? `Yes: ${text}` : `No: ${text}. ${own.thing.name} has ${amount.says(round(own.v))}`,
  }
}

/** `Which domain has the most expensive capability?` One capability is the most expensive one, and it is in a domain. */
function holder(
  question: string,
  s: Sentence,
  things: Things,
  wish: string,
  way: 1 | -1,
  atlas: Atlas,
  pool: ReadonlySet<string> | undefined,
  /** ` in Payments`, when the question is about a part. */
  where: string,
): Told | undefined {
  const m = roleOf(atlas, wish)
  s.drop(/\^ capability\b/)
  s.drop(verbs)
  if (!m || s.left.length) return undefined
  const all = atlas.leaves
    .filter((l) => !pool || pool.has(l.id))
    .flatMap((node) => {
      const v = atlas.number(m, node)
      const of = things.list.filter((t) => t.leaves.some((l) => l.id === node.id))
      return v === undefined || !of.length ? [] : [{ node, v, of }]
    })
    .sort((x, y) => way * (y.v - x.v))
  if (!all.length) return undefined
  const top = all.filter((r) => near(r.v, all[0].v))
  const on = things.list
    .map((thing) => ({ thing, n: top.filter((r) => r.of.includes(thing)).length }))
    .filter((r) => r.n)
    .sort((x, y) => y.n - x.n || x.thing.name.localeCompare(y.thing.name))
  const amount = measured(atlas, m, lowestOf(atlas))
  const label = `the ${way > 0 ? 'highest' : 'lowest'} ${inside(m.label)}`
  const value = amount.says(round(top[0].v))
  const says = byWork(things, amount) ? 'supports' : 'has'
  return {
    text:
      top.length === 1
        ? `${join(on.map((r) => r.thing.name))} ${on.length === 1 ? says : says === 'has' ? 'have' : 'support'} the capability${where} with ${label}: ${top[0].node.name}, ${value}`
        : `${on[0].thing.name} has ${on[0].n === top.length ? 'all' : `${number(on[0].n)} of the`} ${number(top.length)} capabilities${where} with ${label}, ${value} each${on.length > 1 ? `, then ${listed(on.slice(1, 3).map((r) => `${r.thing.name} ${number(r.n)}`))}` : ''}`,
    nodes: top.map((r) => r.node.id),
    proof: {
      how: `Each row is one capability with its ${inside(m.label)}, and the ${things.more} that have it.`,
      columns: [amount.title, things.more[0].toUpperCase() + things.more.slice(1)],
      rows: all.map((r) => ({
        id: r.node.id,
        name: r.node.name,
        values: [round(r.v), listed(r.of.map((t) => t.name))],
      })),
    },
    look: lookOf(
      question,
      { atlas, things, amount },
      on.map((r) => r.thing),
    ),
  }
}

/** The answer of the table that the question is about, or nothing when it is about something else. */
export function tableFact(
  question: string,
  given: readonly Match[],
  raw: readonly (readonly string[])[],
  atlas: Atlas,
  full: readonly string[],
): Told | undefined {
  const fact = factOfTable(question, given, raw, atlas, full)
  if (fact) return fact
  // `Who has the most important capabilities below target?` counts them, when no column alone is the answer.
  const counting = question.replace(
    /\b(ha(?:s|ve)|owns?) the most (?=(?:mature|immature|expensive|costly|important|strategic) (?:[\p{L}-]+ ){0,5}capabilities\b)/iu,
    '$1 the highest number of ',
  )
  if (counting !== question) return factOfTable(counting, given, raw, atlas, full)
  // `Which projects touch weak capabilities?` wants the ones that have one or more of them.
  const some = question.replace(
    /^((?:which|what|how many) (?:of (?:our|the) )?(?:[\p{L}-]+ ){1,3}?)(?:have|has|supports?|touch(?:es)?|improves?|changes?|helps?|affects?|hits?|covers?|contains?|includes?|uses?|serves?|needs?|depends? on|rel(?:y|ies) on) (?:(?:our|the|any|some) )*(?=(?:(?!no |not |zero |most|least|more|less|fewer|over|under|all|only|both|too)[\p{L}-]+ ){1,5}capabilit(?:ies|y)\b|capabilit(?:ies|y) \S)/iu,
    '$1have at least 1 ',
  )
  if (some !== question) {
    const told = factOfTable(some, given, raw, atlas, full)
    return told && { ...told, asked: some }
  }
  // `Which owners have no weak capabilities?` wants the ones that have none of them.
  const none = question.replace(
    /^((?:which|what|how many) (?:of (?:our|the) )?(?:[\p{L}-]+ ){1,3}?)(?:have|has|supports?|touch(?:es)?|covers?|contains?) (?:no|zero|not any) (?=(?:[\p{L}-]+ ){0,5}capabilit(?:ies|y)\b)/iu,
    '$1have fewer than 1 ',
  )
  const told = none === question ? undefined : factOfTable(none, given, raw, atlas, full)
  return (
    told && {
      ...told,
      asked: none,
      text: told.text
        .replace(/(?:below|(?:less|fewer) than) 1 capability/, 'no capability')
        .replace(/^None of the (.+?) ha(?:s|ve) no capability/, 'All $1 have at least 1 capability'),
    }
  )
}
function factOfTable(
  question: string,
  given: readonly Match[],
  raw: readonly (readonly string[])[],
  atlas: Atlas,
  full: readonly string[],
): Told | undefined {
  const names = alike(given, raw)
  if (!names.every(isClear)) return undefined
  const text = plain(question, names, raw, [...full])
  if (names.some((_, k) => !text.includes(`§${k}`))) return undefined
  const choice = choiceIn(text, atlas)
  const start = () => {
    const s = new Sentence(choice?.text ?? text)
    // `The applications that we must eliminate` are the ones with this word in their list.
    if (choice)
      s.drop(
        /\b(?:suppl\w+|provide\w*|deliver\w*|made|sold|bought|come|comes|state|status|by|from|marked|due|must|should|can|could|will|would|have to|need to|want to|going to)\b/g,
      )
    s.drop(extras)
    s.drop(/\b(?:please|us)\b/g)
    return s
  }
  if (names.length > 1) return compared(question, start(), names, atlas)
  const [name] = names
  const node = name && name.is.kind !== 'item' ? atlas.find(name.is.node.id) : undefined
  const kinds = kindsOf(atlas, node).map((k) =>
    choice && k.things.set === choice.set && !k.things.list[0]?.items
      ? { ...k, things: only2(k.things, choice) }
      : k,
  )
  const s = start()
  // `Not important` and `no owner` choose capabilities, and they are no amounts.
  const chooses = s.has(
    /\b(?:most|fewest|highest number of|lowest number of|at least|more than) (?:\S+ ){0,6}capabilit(?:ies|y)\b/,
  )
  if (
    s.has(/\b(?:nobody|never|if|when|why|where|should|must|can|could|will|would)\b/) &&
    !(name && s.has(/^when\b/))
  )
    return undefined
  if (!chooses && s.has(/\b(?:not|no|without)\b/)) return undefined
  if (s.has(/\bthan\b/)) {
    const other = beyond(question, start(), name, kindsOf(atlas, undefined), atlas)
    if (other) return other
  }
  const pool =
    name &&
    new Set(
      (node ? node.leaves : name.is.kind === 'item' ? name.is.item.nodes.flatMap((n) => n.leaves) : []).map(
        (l) => l.id,
      ),
    )
  const sup = superlative.exec(s.text)
  // `The 3rd most expensive domain` has two before it.
  const nth = sup ? Number(/(?:^| )(\d+)(?:nd|rd|th) $/.exec(s.text.slice(0, sup.index))?.[1] ?? 1) : 1
  if (sup)
    s.text = s.text
      .replace(nth > 1 ? new RegExp(`\\b${nth}(?:nd|rd|th) ${sup[0]}`) : sup[0], ' ^ ')
      .replace(/\s+/g, ' ')
      .trim()
  // `The average budget per project` is one number for all of them, and no ranking.
  if (!sup && !limits.test(s.text) && s.has(/\b(?:average|mean)\b/) && s.has(/\b(?:per|by|each|every)\b/)) {
    const mean = overall(question, start(), kinds, atlas)
    if (mean && !name) return mean
  }
  if (sup && name && /^(?:is|are|does|do|has|have)\b/.test(s.text))
    return nth > 1 ? undefined : isFirst(question, s, name, sup, kindsOf(atlas, undefined), atlas)
  const things = thingsIn(s, kinds, atlas)
  if (!things || (!sup && /\bhow many\b/.test(text) && !limits.test(text) && !hasTime(text))) {
    if (sup) return undefined
    return name ? single(question, start(), name, atlas, kinds) : overall(question, start(), kinds, atlas)
  }
  // `Which applications from Litware must we eliminate?` These are some of a list, as in `how many`.
  if (choice && !sup && !name && !limits.test(text) && !hasTime(text)) {
    const which = start()
    which.text = which.text.replace(/\b(?:which|what)\b(?: are)?/, 'how many')
    const some = which.has(/\bhow many\b/) && overall(question, which, kinds, atlas)
    if (some) return some
  }
  if (!things.list.length) return undefined
  const { wish, way, wanted } = wishIn(sup)
  // `Our worst risk` is not the one with the weakest capabilities.
  if (sup && things.set && isBad(things.set) && /\b(?:worst|best)\b/.test(sup[0])) return undefined
  if (wish && way && things.one !== 'capability' && s.has(/\^ capability\b/) && nth > 1) return undefined
  if (wish && way && things.one !== 'capability' && s.has(/\^ capability\b/))
    return holder(
      question,
      s,
      things,
      wish,
      way,
      atlas,
      pool,
      name ? ` ${node ? 'in' : 'of'} ${nameOf(name)}` : '',
    )
  // `The weakest capabilities` of an owner is about the mean of all its capabilities.
  if (sup && wish && things.one !== 'capability') s.drop(/(?<=\^ )capabilities\b/g)
  const at = name ? ` ${node ? 'in' : 'of'} ${nameOf(name)}` : ''
  const moment = !sup && dated(question, s, things, atlas, pool, at)
  if (moment) return moment
  if (!sup && name && things.set && name.is.kind === 'item' && name.is.set === things.set) return undefined
  const those = !sup && node && things.set && withPart(question, s, things, node, atlas)
  if (those) return those
  // An age of a thing: `Which project ends last?` has no superlative, and `How many projects do we have?` no limit.
  const limit = !sup && limits.test(s.text)
  const amount = limitedAmount()
  function limitedAmount() {
    if (!limit) return amountIn(s, things!, kinds, atlas, wish, pool)
    // `Cheaper than 1 million` is about the cost, and has no other word for it.
    const about = /\bcheaper than\b/.test(s.text) ? 'cost' : wish
    // The number must not be a part of the label, so the amount comes from the sentence without the limit.
    const rest = new Sentence(s.text.replace(limits, ' ^ ').replace(/\s+/g, ' '))
    const a = amountIn(rest, things!, kinds, atlas, about, pool)
    if (a) s.text = rest.text + ' ' + limits.exec(s.text)![0]
    return a
  }
  if (!amount || amount.kind === 'date') return undefined
  const unit = amount.measure?.unit ?? /\(([^()]+)\)$/.exec(amount.title)?.[1] ?? ''
  const bound = limit ? limitIn(s, amount, unit) : undefined
  if (limit && !bound) return undefined
  s.drop(verbs)
  if (s.left.length) return undefined
  const single1 = things.one === 'capability'
  // Without a wish, a table of 2,000 capabilities is a list, and a filter does that.
  if (single1 && (!sup || bound)) return undefined
  if (!sup && !bound && !/\b(?:by|per|each|every|across|rank|compare)\b/.test(text)) return undefined
  const list = !pool
    ? things.list
    : things.set
      ? only(things.list, pool)
      : things.list.filter((t) => t.leaves.some((l) => pool.has(l.id)))
  const rows = list.flatMap((thing) => {
    const v = amount.of(thing)
    return v === undefined || (pool && amount.kind === 'count' && !v) ? [] : [{ thing, v }]
  })
  const place =
    name && !(node && things.list.every((t) => t.node)) ? { name: nameOf(name), node } : undefined
  const inPart = name && !place ? { name: node!.name, node } : place
  const table: Table = {
    atlas,
    things: { ...things, list },
    amount,
    rows,
    place: things.one.startsWith('part of') ? undefined : inPart,
  }
  if (!rows.length) return undefined
  if (bound) return within(question, table, bound)
  if (nth > 1) return atPlace(question, table, way ?? 1, nth)
  const [, some] = new RegExp(`\\b(?:which|what)(?: are)?(?: the| our)? (${count})\\b`).exec(text) ?? []
  return ranked(question, table, way ?? 1, amountOfWord(wanted ?? some) ?? 1)
}

/** `What is the total budget of our projects?`: one number for all things of a list. */
function overall(question: string, s: Sentence, kinds: readonly Kind[], atlas: Atlas): Told | undefined {
  // `How many vendors do we have?` The lists themselves have their own sentence.
  const kindOf = kinds.find((k) =>
    s.has(new RegExp(`\\bhow many (?:of )?(?:(?:our|the|these|all|different) )*(?:${k.words})\\b`)),
  )
  if (kindOf?.things.list[0]?.items && !limits.test(s.text)) {
    const { things } = kindOf
    s.drop(new RegExp(`\\bhow many (?:of )?(?:(?:our|the|these|all|different) )*(?:${kindOf.words})\\b`))
    s.drop(verbs)
    if (s.left.length) return undefined
    const items = itemsOf(things.set!, atlas)
    const rows = things.list.map((t) => ({ name: t.name, values: [t.items!.length] }))
    rows.sort((x, y) => y.values[0] - x.values[0])
    const n = items.list.length
    return {
      text: `The ${counted(n, items)} have ${counted(rows.length, things)}${rows.length < 5 ? `: ${join(rows.map((r) => r.name))}` : ''}`,
      nodes: [],
      proof: {
        how: `These are all names in the column ${kindOf.things.one} of the list ${things.set!.label}.`,
        columns: [items.more[0].toUpperCase() + items.more.slice(1)],
        rows,
      },
      look: lookOf(question, { atlas, things, amount: capabilitiesOf() }, []),
    }
  }
  // `How many applications come from Litware?`
  const full = kindOf?.things.set && itemsOf(kindOf.things.set, atlas)
  if (kindOf && full && full.more !== kindOf.things.more && !kindOf.things.list[0]?.items) {
    const { list } = kindOf.things
    s.drop(new RegExp(`\\bhow many (?:of )?(?:(?:our|the|these|all|different) )*(?:${kindOf.words})\\b`))
    s.drop(verbs)
    if (s.left.length) return undefined
    const says = kindOf.things.more
      .slice(full.more.length)
      .replace(/^ with/, list.length === 1 ? ' has' : ' have')
    const rows = list.map((t) => ({ name: t.name, values: [t.leaves.length] }))
    return {
      text: `${number(list.length)} of the ${counted(full.list.length, full)}${says}${list.length && list.length <= 5 ? `: ${join(list.map((t) => t.name))}` : ''}`,
      nodes: nodesOfThings(list),
      proof: {
        how: `This counts the rows of the list ${full.set!.label}.`,
        columns: ['Capabilities'],
        rows,
      },
      look: lookOf(question, { atlas, things: full, amount: capabilitiesOf() }, list),
    }
  }
  const mean = s.has(/\b(?:average|mean)\b/)
  if (!s.has(/\b(?:total|sum|how much|what|average|mean|altogether)\b/) || s.has(/\b(?:which|who)\b/))
    return undefined
  const each = kinds.find((k) => s.has(new RegExp(`\\b(?:per|by|each|every|an?|one) (?:${k.words})\\b`)))
  const kind =
    (mean ? each : undefined) ??
    kinds.find((k) => k.things.set && s.has(new RegExp(`\\b(?:${k.words})\\b`))) ??
    // `What do we pay Litware?` is about the applications of Litware, and their list has the money.
    kinds.find(
      (k) =>
        k.things.set && itemsOf(k.things.set, atlas).more !== k.things.more && !k.things.list[0]?.items,
    )
  if (!kind) return undefined
  const rest = new Sentence(s.text.replace(new RegExp(`\\b(?:${kind.words})\\b`), ' '))
  // `The projects that end in 2027` are some of them.
  const things = timed(rest, kind.things, atlas)
  if (!things) return undefined
  const a = amountIn(rest, things, kinds, atlas, undefined, undefined)
  rest.drop(verbs)
  if (!a || a.kind !== 'sum' || rest.left.length) return undefined
  const rows = things.list.flatMap((thing) => {
    const v = a.of(thing)
    return v === undefined ? [] : [{ thing, v }]
  })
  if (!rows.length) return undefined
  rows.sort((x, y) => y.v - x.v)
  const total = rows.reduce((sum, r) => sum + r.v, 0)
  const all = a.measure && atlas.overall(a.measure)
  const proof = proofOf({ atlas, things, amount: a, rows })
  const v = a.says(round(mean ? total / rows.length : total))
  const part = all ? `, ${partText(total / all)} of the total` : ''
  return {
    text: byWork(things, a)
      ? mean
        ? `The mean share of the ${counted(rows.length, things)} in the ${a.label} of the capabilities is ${v}`
        : byShare(things, a) && rows.length < (things.set?.items.length ?? 0)
          ? `The shares of the ${counted(rows.length, things)} in the ${a.label} of the capabilities are ${v} together${part}`
          : `The capabilities that ${useOf(things)} the ${counted(rows.length, things)} have ${v} of ${a.label}${part}`
      : `The ${mean ? 'mean' : 'total'} ${a.label} of the ${counted(rows.length, things)} is ${v}${mean ? '' : part && part + ' of the model'}`,
    nodes: [],
    proof: { ...proof, how: `${proof.how} The rows have all ${counted(rows.length, things)}.` },
    look: lookOf(question, { atlas, things, amount: a }, []),
    lacks: lackOfCost(things, a),
  }
}
