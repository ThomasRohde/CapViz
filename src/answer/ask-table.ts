import type { Atlas } from '../model/atlas.js'
import type { ItemSet, Measure, Node } from '../model/types.js'
import { namesOf } from './ask-names.js'
import type { Match } from './ask-names.js'
import {
  capabilitiesOf,
  columnsOfItems,
  counted,
  countOf,
  dateIn,
  dateOf,
  dateSaid,
  domainsOf,
  gapOf,
  groupsOf,
  itemsOf,
  levelOf,
  lowestOf,
  measured,
  ownAmount,
  partsOf,
  sharedOf,
  wordsOf,
  writtenIn,
} from './ask-things.js'
import type { Amount, Thing, Things } from './ask-things.js'
import { isKnown, isQuiet, spelled, stem } from './ask-words.js'
import { inside } from './filter-columns.js'
import { filterOf, find, wordsToFilter } from './filter.js'
import { listed, many, number } from './say.js'
import type { Fact, Look, ProofRow } from './types.js'

// Many questions are one pivot table: an amount for each thing of a kind, such as the mean maturity of each domain.
// Then the question wants the largest or the smallest one, those under a limit, the total, or the one that it names. So
// CapViz reads the kind of things, the amount and the wish, and all other words must say nothing. When one word is left
// over, the question wants something else, and there is no fact.

const digits = 'one two three four five six seven eight nine ten'.split(' ')
const count = `(?:\\d+|${digits.join('|')})`
const amountOfWord = (w: string | undefined) =>
  w === undefined ? undefined : digits.includes(w) ? digits.indexOf(w) + 1 : Number(w)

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
  `\\b(?:(${count}) )?(?:(most|least) (mature|immature|expensive|costly|important|strategic)|` +
    `(weakest|worst|strongest|best|cheapest|costliest|dearest|priciest)|(${most}|${least}))(?: (${count})\\b)?`,
)

const money = /\b(?:costs?|spend(?:s|ing)?|spent|budgets?|money|pays?|expens(?:es?|ive)|cheap|bills?)\b/g
const moneyLabel = /cost|budget|spend|price|fee|expense/i
const gapWords =
  /\b(?:gaps?(?: to (?:the |their |its |our )?targets?)?|shortfall|(?:(?:far|away) )?(?:from|below|behind|short of) (?:the |their |its |our )?targets?)\b/
const verbs =
  /\b(?:own\w*|supports?|covers?|contains?|includes?|holds?|runs?|serves?|carr(?:y|ies)|uses?|used|using|takes?|gets?|touch(?:es)?|changes?|responsible|accountable|looks? after|charge|manages?|consumes?|burns?|brings?|belongs?|sits?|scores?|values?|levels?|kinds?|types?|numbers?|amounts?|figures?|rank(?:ed|ing)?|percentage|proportion|share|fraction|portion|compare[ds]?|comparison|versus|vs|rather|than|average|mean|overall|total|sum|together|combined|altogether|each|per|there)\b/g
const extras =
  /\b(?:in total|all together|(?:per|a|each|every) year|annually|per annum|at the moment|right now|in (?:our|the|this|your) (?:bank|company|organi[sz]ation|model|map|group|business|file|data))\b/g

const monthNames = 'january february march april may june july august september october november december'
  .split(' ')
  .map((m) => `${m}|${m.slice(0, 3)}`)
const dates = new RegExp(
  `\\b(before|until|till|by|after|since|from|in|during|within)(?: the)?(?: (end|start|beginning) of)?(?: the)?` +
    `(?: (${monthNames.join('|')})| q([1-4])| (first|second|third|fourth|last) quarter(?: of)?)?(?: (20\\d\\d)|(?: (this|next) year))\\b`,
)
const limits = new RegExp(
  '\\b(below|under|less than|lower than|fewer than|smaller than|cheaper than|at most|up to|above|over|more than|' +
    'higher than|greater than|larger than|bigger than|at least|<=?|>=?)( eur| euro| dkk| usd)? ' +
    `(\\d+(?:[.,]\\d+)?|${digits.join('|')})(%| percent| million| m| mn| billion| bn| thousand| k)?( euros?| eur| dkk| usd| points?)?` +
    '|\\b(\\d+(?:[.,]\\d+)?) or (more|less|higher|lower|fewer|above|below|better|worse)\\b',
)

interface Limit {
  test(v: number): boolean
  says: string
}

/** The words of the question, and what CapViz took from them. */
class Sentence {
  constructor(public text: string) {}
  take(re: RegExp): RegExpExecArray | undefined {
    const m = re.exec(this.text)
    re.lastIndex = 0
    if (!m) return undefined
    this.text = this.text.slice(0, m.index) + ' ' + this.text.slice(m.index + m[0].length)
    this.tidy()
    return m
  }
  drop(re: RegExp) {
    this.text = this.text.replace(re, ' ')
    this.tidy()
  }
  has(re: RegExp) {
    return re.test(this.text)
  }
  private tidy() {
    this.text = this.text.replace(/\s+/g, ' ').trim()
  }
  /** The words that still say something. */
  get left(): string[] {
    return this.text.split(' ').filter((w) => w && !isQuiet(w) && !/^(?:§\d|\^)$/.test(w))
  }
}

const nameOf = ({ is }: Match) => (is.kind === 'item' ? is.item.name : is.node.name)
/** A name that only one thing in the model can have. */
export const isClear = (m: Match) => m.full || m.text === nameOf(m)

/** The question with a sign in the place of each name, such as `what does §0 cost`. */
function plain(
  question: string,
  names: readonly Match[],
  raw: readonly (readonly string[])[],
  full: string[],
) {
  let words = spelled(question, full)
  const low = (s: string) => spelled(s, full).join(' ')
  names.forEach((_, k) => {
    const own = raw[k].map(low)
    for (let from = 0; from < words.length; from++) {
      let [i, to] = [0, from]
      // Small words can stand between the words of a name.
      for (; to < words.length && i < own.length; to++)
        if (words[to] === own[i]) i++
        else if (!i || !isQuiet(words[to])) break
      if (i < own.length) continue
      words = [...words.slice(0, from), `§${k}`, ...words.slice(to)]
      break
    }
  })
  return words.join(' ')
}

interface Kind {
  things: Things
  words: string
}
/** What the question can compare: the domains, the capabilities of a level, the lists. */
function kindsOf(atlas: Atlas, node: Node | undefined): Kind[] {
  return [
    ...[...atlas.sets.values()]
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
  const counting = /(?:\^|\bhow many) ((?:\p{L}+ ){0,2})capabilities\b(.*)$/u.exec(s.text)
  if (counting && !wish) {
    const rest = new Sentence(`${counting[1]} capabilities ${counting[2]}`)
    rest.drop(verbs)
    s.text = s.text.slice(0, counting.index)
    if (!rest.left.length) return capabilitiesOf(pool)
    const filter = wordsToFilter(rest.text, atlas)
    if (!filter) return undefined
    const ids = new Set(find(filter, atlas).ids.filter((id) => !pool || pool.has(id)))
    return { ...capabilitiesOf(ids), label: `capabilities with ${filter.says}` }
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
  const numbers = [...atlas.measures.values()].filter((m) => m.coverage > 0 && m.type === 'number')
  let m: Measure | undefined = wish ? roleOf(atlas, wish) : undefined
  if (wish && !m) return undefined
  // The longest label first, because `Maturity` is also a part of `Maturity (to-be)`.
  m ??= [...numbers].sort((a, b) => b.label.length - a.label.length).find((x) => labelled(x.label))
  if (!m && s.has(new RegExp(money.source))) m = roleOf(atlas, 'cost')
  if (!m && s.take(/\bto be\b|\btargets?\b/)) m = roleOf(atlas, 'target')
  if (!m && s.take(/\b(?:im)?matur(?:e|ity|ities)\b|\bstrong\b|\bweak\b|\bgood\b/))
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
    if (s.take(new RegExp(`(?:\\^|\\bhow many|\\bnumber of) (?:${k.words})\\b`)))
      return k.words.includes('capabilit') ? capabilitiesOf(pool) : countOf(k.things, pool)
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
const join = (names: readonly string[]) =>
  names.length > 1 && names.some((n) => / and /.test(n))
    ? `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`
    : listed(names)

const article = (label: string) => (/^[aeiou]/i.test(label) ? 'an ' : 'a ') + label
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

/** The part of a total, and never `0%` for something that is not nothing. */
export const partText = (part: number) =>
  part > 0 && part < 0.01
    ? 'less than 1%'
    : part < 1 && part > 0.99
      ? 'more than 99%'
      : Math.round(part * 100) + '%'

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
        (a.scale ? ` The scale goes from ${number(a.scale[0])} to ${number(a.scale[1])}.` : ''),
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
function lookOf(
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
const nodesOfThings = (on: readonly Thing[]) =>
  on.flatMap((t) => (t.node ? [t.node.id] : t.leaves.map((l) => l.id)))

/** The largest or the smallest of a table, with all others behind it. */
function ranked(question: string, table: Table, way: 1 | -1, wanted: number): Fact | undefined {
  const { things, amount: a, place } = table
  const rows = [...table.rows].sort((x, y) => way * (y.v - x.v) || x.thing.name.localeCompare(y.thing.name))
  if (!rows.length) return undefined
  const first = rows.filter((r) => near(r.v, rows[0].v))
  const n = Math.min(wanted, rows.length)
  const top = n > first.length ? rows.slice(0, n) : first
  const where = place ? ` in ${place.name}` : ''
  const of = rows.length > 1 ? ` of the ${counted(rows.length, things)}${where}` : where
  const names = top.map((r) => r.thing.name)
  const adjective = a.kind === 'count' ? (way > 0 ? 'most' : 'fewest') : way > 0 ? 'highest' : 'lowest'
  const what = `the ${adjective} ${a.label}`
  const values = top.map((r) => a.says(round(r.v)))
  const each = top.length === first.length
  let text: string
  if (first.length === rows.length && rows.length > 1)
    text = `All ${counted(rows.length, things)}${where} have the same ${a.kind === 'count' ? 'number of ' : ''}${a.label}: ${values[0]}`
  else if (top.length === 1) text = `${names[0]} has ${what}${of}: ${values[0]}`
  else if (top.length <= 5)
    text = `${join(names)} have ${what}${of}: ${each ? `${values[0]} each` : series(values)}`
  else if (each) text = `${number(top.length)}${of} have ${what}: ${values[0]} each`
  else
    text = `The ${top.length} ${things.more} with ${what}${where} go from ${names[0]} with ${values[0]} to ${names.at(-1)} with ${values.at(-1)}`
  const on = top.map((r) => r.thing)
  const proof = proofOf({ ...table, rows })
  return {
    text,
    nodes: nodesOfThings(on),
    proof: { ...proof, how: `${proof.how} The rows have all ${counted(rows.length, things)}.` },
    look: lookOf(question, table, on),
  }
}

/** The things of a table on one side of a limit. */
function within(question: string, table: Table, limit: Limit): Fact {
  const { things, amount: a, place } = table
  const low = /below|less|before/.test(limit.says)
  const rows = table.rows.filter((r) => limit.test(r.v)).sort((x, y) => (low ? x.v - y.v : y.v - x.v))
  const all = table.rows.length
  const on = rows.map((r) => r.thing)
  const has = (n: number) => (n === 1 ? 'has' : 'have')
  const what =
    a.kind === 'count'
      ? `${limit.says} ${/ 1$/.test(limit.says) ? singular(a.label) : a.label}`
      : `${article(a.label)} ${limit.says}`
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
  }
}

const bigger: Readonly<Record<string, number>> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mn: 1e6,
  million: 1e6,
  bn: 1e9,
  billion: 1e9,
}
/** What the unit of a column stands for: `EUR m` has millions. */
const sizeOfUnit = (unit: string) =>
  /\bmillions?\b|\bm\b|\bmn\b|\bmio\b/i.test(unit)
    ? 1e6
    : /\bthousands?\b|\bk\b/i.test(unit)
      ? 1e3
      : /\bbillions?\b|\bbn\b/i.test(unit)
        ? 1e9
        : 1

function limitIn(s: Sentence, a: Amount, unit: string): Limit | undefined {
  const m = s.take(limits)
  if (!m) return undefined
  const [, word, , value, size, , before, after] = m
  let v =
    value === undefined
      ? Number(before.replace(',', '.'))
      : (amountOfWord(digits.includes(value) ? value : undefined) ?? Number(value.replace(',', '.')))
  const factor = bigger[(size ?? '').trim()]
  if (factor) v = (v * factor) / sizeOfUnit(unit)
  if (!Number.isFinite(v)) return undefined
  const kind =
    word === undefined
      ? /more|higher|above|better/.test(after)
        ? '>='
        : '<='
      : /at most|up to|<=/.test(word)
        ? '<='
        : /at least|>=/.test(word)
          ? '>='
          : /below|under|less|lower|fewer|smaller|cheaper|</.test(word)
            ? '<'
            : '>'
  const said = a.says(v)
  const tiny = 1e-9
  return {
    '<': {
      test: (x: number) => x < v - tiny,
      says: a.kind === 'count' ? `less than ${said}` : `below ${said}`,
    },
    '<=': {
      test: (x: number) => x <= v + tiny,
      says: a.kind === 'count' ? `at most ${said}` : `of ${said} or less`,
    },
    '>': {
      test: (x: number) => x > v + tiny,
      says: a.kind === 'count' ? `more than ${said}` : `above ${said}`,
    },
    '>=': {
      test: (x: number) => x >= v - tiny,
      says: a.kind === 'count' ? `at least ${said}` : `of ${said} or more`,
    },
  }[kind]
}

/** `Before the end of 2027`, as months since the year 0. */
function timeIn(s: Sentence, atlas: Atlas): { from: number; to: number; says: string } | undefined {
  const m = s.take(dates)
  if (!m) return undefined
  const [, word, edge, named, q, ordinal, digitsOfYear, relative] = m
  const now = atlas.today()
  const year = digitsOfYear
    ? Number(digitsOfYear)
    : now === undefined
      ? NaN
      : Math.floor(now / 12) + (relative === 'next' ? 1 : 0)
  if (!Number.isFinite(year)) return undefined
  const quarter = q
    ? Number(q)
    : ordinal
      ? { first: 1, second: 2, third: 3, fourth: 4, last: 4 }[ordinal]!
      : undefined
  const at = named
    ? monthNames.findIndex((n) => n.split('|').includes(named) || n.startsWith(named))
    : quarter
      ? (quarter - 1) * 3
      : 0
  const size = named ? 1 : quarter ? 3 : 12
  let [from, to] = [year * 12 + at, year * 12 + at + size]
  if (edge === 'end') from = to
  else if (edge) to = from
  const [start, end] = [-Infinity, Infinity]
  const says = m[0]
    .trim()
    .replace(/\bq(?=\d)/, 'Q')
    .replace(new RegExp(`\\b(${monthNames.join('|')})\\b`), (x) => x[0].toUpperCase() + x.slice(1))
  if (word === 'before') return { from: start, to: edge === 'end' ? to : from, says }
  if (/until|till|by/.test(word)) return { from: start, to, says }
  if (word === 'after') return { from: to, to: end, says }
  if (/since|from/.test(word)) return { from, to: end, says }
  return edge ? undefined : { from, to, says }
}

const stops =
  /\b(?:runs?|ran|running|go|goes|get|gets) out of(?: \p{L}+)? support\b|\b(?:end|ends) of(?: \p{L}+)? support\b|\bsupport (?:ends?|stops?|expires?|runs out)\b|\b(?:lose|loses|losing|out of|without|no longer have)(?: \p{L}+)? support\b|\bno longer supported\b|\bunsupported\b|\bexpir(?:e|es|ing)\b/u
const ends =
  /\b(?:ends?|ending|finish(?:es|ed)?|completed?|completes|done|deliver(?:s|ed)?|clos(?:e|es|ing))\b/
const starts = /\b(?:starts?|starting|begins?|beginning|launch(?:es)?|kick off)\b/
const runs = /\b(?:runs?|running|active|ongoing|under way|underway|planned|open)\b/

/** Which date of an item a question is about. */
function dateKind(s: Sentence, set: ItemSet): 'start' | 'end' | 'run' | undefined {
  if (set.role === 'systems') return s.take(stops) ? 'end' : undefined
  return s.take(starts) ? 'start' : s.take(ends) ? 'end' : s.take(runs) ? 'run' : undefined
}

/** `33 of the 140 applications have their end of support before the end of 2027`. */
function dated(
  question: string,
  s: Sentence,
  things: Things,
  atlas: Atlas,
  pool?: ReadonlySet<string>,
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
        text: `${join(top.map((t) => t.name))} ${says} ${ends[1] ? 'first' : 'last'} of the ${counted(rows.length, things)}: ${dateSaid(rows[0], kind)}`,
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
  const rows = known
    .filter((t) => {
      const v = by.of(t)!
      // The last month of a project is a month in which it runs.
      if (kind === 'run') return (start!.of(t) ?? -Infinity) < time.to && v >= time.from
      return v >= time.from && v < time.to
    })
    .sort((x, y) => by.of(x)! - by.of(y)!)
  const n = rows.length
  const one = (n || 1) === 1
  const does = { start: one ? 'starts' : 'start', end: one ? 'ends' : 'end', run: one ? 'runs' : 'run' }[
    kind
  ]
  const verb = by.label === 'end of support' ? `${one ? 'has its' : 'have their'} end of support` : does
  const which = kind === 'end' ? (['end'] as const) : (['start', 'end'] as const)
  const shown = which.filter((w) => dateOf(set, w))
  const without = list.length - known.length
  const amount = capabilitiesOf(pool)
  return {
    text: `${n || 'None'} of the ${counted(known.length, things)} ${verb} ${time.says}${n > 0 && n < 5 ? `: ${join(rows.map((t) => t.name))}` : ''}`,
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
): Fact | undefined {
  const { is } = m
  const set = is.kind === 'item' ? is.set : undefined
  const things = set ? itemsOf(set, atlas) : ({ one: 'part', more: 'parts', list: [] } as Things)
  const thing = set
    ? sameName(
        things.list.filter((t) => t.name === nameOf(m)),
        things,
      )
    : ((node) => node && { name: node.name, leaves: node.leaves, node })(atlas.find(is.node!.id))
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
      text: `${name} ${set.role === 'systems' ? 'has its end of support' : kind === 'end' ? 'ends' : 'starts'} ${/^\d+ /.test(dateSaid(thing, kind)) ? 'on' : 'in'} ${dateSaid(thing, kind)}`,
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
  const text = sum
    ? `${name} has ${owns ? `${number(thing.leaves.length)} of the ${counted(atlas.leaves.length, lowestOf(atlas))}, and ` : ''}${amount.says(v)} of ${amount.label}, ${partText(all ? v / all : 0)} of the total`
    : `The ${thing.leaves.length === 1 ? inside(measure.label) : mean} of ${name} is ${amount.says(v)}`
  return {
    text,
    nodes: thing.node ? [thing.node.id] : nodesOfThings([thing]),
    proof: {
      how:
        (sum
          ? `This is the sum of the ${amount.label} of the ${many(known, 'capability', 'capabilities')} of ${name} at the lowest level.`
          : `This is the mean of the ${many(known, 'capability', 'capabilities')} of ${name} at the lowest level. The scale goes from ${number(measure.domain[0])} to ${number(measure.domain[1])}.`) +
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

/** Two named things side by side: `Is Payments more mature than Lending?` */
function compared(question: string, s: Sentence, given: readonly Match[], atlas: Atlas): Fact | undefined {
  let names = given
  const asks = /^(?:is|are|does|do|has|have)\b/.test(s.text)
  const m = s.take(
    /\b(more|less|fewer|higher|lower|bigger|larger|greater|smaller)\b(?: (mature|immature|expensive|costly|important)\b)?|\b(stronger|better|weaker|worse|cheaper|costlier)\b/,
  )
  const both = !m && !s.has(/\b(?:compare[ds]?|comparison|versus|vs|difference between|or|against)\b/)
  if (both && !s.has(/\b(?:how|what|total|sum|average|mean)\b/)) return undefined
  const word = m?.[2] ?? m?.[3]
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
    }[word]
  let way = m && /^(?:less|fewer|lower|smaller|weaker|worse|cheaper)$/.test(m[1] ?? m[3]) ? -1 : 1
  if (word === 'immature') way = -way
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
  const list = names.flatMap(({ is }): Thing[] => {
    if (is.kind === 'item') return base!.list.filter((t) => t.item!.id === is.item.id)
    const node = atlas.find(is.node.id)
    return node ? [{ name: node.name, leaves: node.leaves, node }] : []
  })
  if (list.length !== names.length || list.length < 2) return undefined
  const things: Things = base ?? { one: 'part', more: 'parts', list }
  if (set) s.drop(new RegExp(`\\b(?:${wordsOf(set)})\\b`, 'g'))
  s.drop(/\bdifference between\b|\bagainst\b/g)
  let amount = amountIn(s, things, kindsOf(atlas, undefined).slice(0, 0), atlas, wish, undefined)
  if (!amount && /\bmore capabilities|fewer capabilities\b/.test(question)) amount = capabilitiesOf()
  if (!amount && !m && !both) {
    const maturity = roleOf(atlas, 'maturity') ?? roleOf(atlas, 'cost')
    amount = maturity && measured(atlas, maturity, things)
  }
  s.drop(verbs)
  s.drop(/\b(?:capabilit(?:y|ies)|domains?)\b/g)
  if (!amount || s.left.length) return undefined
  const rows = list.flatMap((thing) => {
    const v = amount.of(thing)
    return v === undefined ? [] : [{ thing, v }]
  })
  if (rows.length !== list.length) return undefined
  // `Our total spend on Payments and Lending` is one number, when no capability is in both.
  const apart =
    new Set(list.flatMap((t) => t.leaves)).size === list.reduce((sum, t) => sum + t.leaves.length, 0)
  if (both && amount.kind === 'sum' && amount.measure && apart) {
    const total = rows.reduce((sum, r) => sum + r.v, 0)
    const all = atlas.overall(amount.measure) ?? 0
    return {
      text: `${join(rows.map((r) => r.thing.name))} have ${amount.says(round(total))} of ${amount.label} together, ${partText(all ? total / all : 0)} of the total`,
      nodes: nodesOfThings(list),
      proof: proofOf({ atlas, things: { ...things, list }, amount, rows }),
      look: lookOf(question, { atlas, things, amount }, set ? list : []),
    }
  }
  const [a] = rows
  const others = rows.slice(1)
  const same = rows.every((r) => near(round(r.v), round(a.v)))
  const yes = others.every((r) => way * (a.v - r.v) > 0)
  const say = (r: Row) => `${r.thing.name} has ${phrase(amount, round(r.v))}`
  const text = same
    ? `${asks && m ? 'No: ' : ''}${join(rows.map((r) => r.thing.name))} have the same: ${phrase(amount, round(a.v))} each`
    : `${asks && m ? (yes ? 'Yes: ' : 'No: ') : ''}${say(a)}, and ${listed(others.map((r) => `${r.thing.name} has ${amount.says(round(r.v))}`))}`
  return {
    text,
    nodes: nodesOfThings(list),
    proof: proofOf({ atlas, things: { ...things, list }, amount, rows }),
    look: lookOf(question, { atlas, things, amount }, set ? list : []),
  }
}

/**
 * `Which capabilities have nobody accountable for them?` The owner of a group goes down to all that is in it, so a
 * capability without a name in its own cell has an owner that nobody gave it. The answer tells both.
 */
function ownerless(
  question: string,
  text: string,
  names: readonly Match[],
  atlas: Atlas,
): Fact | undefined {
  const set = [...atlas.sets.values()].find((s) => s.role === 'units' && s.items.length)
  if (!set) return undefined
  const { list, one, more } = itemsOf(set, atlas)
  const people = `(?:${wordsOf(set)})`
  const duty = '(?:accountable|responsible|own\\w*|in charge|look\\w* after)'
  const none = new RegExp(
    `\\b(?:no|without|without an?|missing|missing an?|lacks?|lacks? an?|not have an?) (?:clear |named )?${people}\\b|` +
      `\\b(?:nobody|no one|noone)(?: (?:is|has|who|that|feels))* ${duty}|\\bnot (?:owned|assigned)\\b|\\b(?:unowned|ownerless|orphan\\w*)\\b`,
  )
  const s = new Sentence(text)
  if (!s.take(none) || names.length > 1 || names.some((n) => n.is.kind === 'item')) return undefined
  s.drop(verbs)
  s.drop(/\b(?:anyone|anybody|them|show|list|find)\b/g)
  if (s.left.length) return undefined
  const node = names[0] && atlas.find(names[0].is.node!.id)
  const leaves = node?.leaves ?? atlas.leaves
  const owners = new Map<string, string[]>()
  for (const t of list) for (const l of t.leaves) owners.set(l.id, [...(owners.get(l.id) ?? []), t.name])
  const written = writtenIn(set, atlas)
  const nobody = leaves.filter((l) => !owners.has(l.id))
  const given = written ? leaves.filter((l) => owners.has(l.id) && !written.has(l.id)) : []
  const all = `of the ${many(leaves.length, 'capability', 'capabilities')}${node ? ` of ${node.name}` : ''}`
  const have = (n: number) => (n === 1 ? 'has' : 'have')
  const their = (n: number) => (n === 1 ? 'its' : 'their')
  const of = (n: number) => `${number(n)} ${all} ${have(n)}`
  const text1 =
    nobody.length && given.length
      ? `${of(nobody.length)} no ${one}, and ${number(given.length)} more take the one of their group`
      : nobody.length
        ? `${of(nobody.length)} no ${one}`
        : given.length
          ? `${of(given.length)} no ${one} of ${their(given.length)} own and ${given.length === 1 ? 'takes' : 'take'} the one of ${their(given.length)} group`
          : `Each ${all} has ${article(one)}`
  const rows = [...nobody, ...given]
  const things = lowestOf(atlas, node)
  return {
    text: text1,
    nodes: rows.map((l) => l.id),
    proof: {
      how:
        `This compares the list ${set.label} with the capabilities at the lowest level.` +
        (given.length
          ? ` For ${many(given.length, 'capability', 'capabilities')} the data has no name of ${their(given.length)} own, so CapViz takes the ${one} of the group above.`
          : written
            ? ''
            : ` The data does not tell which ${more} come from a group.`),
      columns: ['Domain', `${one[0].toUpperCase()}${one.slice(1)} of the group`],
      rows: rows.map((l) => ({
        id: l.id,
        name: l.name,
        values: [l.domain.name, listed(owners.get(l.id) ?? [])],
      })),
    },
    look: {
      ...lookOf(
        question,
        { atlas, things, amount: capabilitiesOf(), place: node && { name: node.name, node } },
        [],
      ),
    },
  }
}

/** A value in a column of a list, such as the vendor `Litware` of the applications. */
interface Choice {
  set: ItemSet
  /** `vendor Litware`. */
  says: string
  words: RegExp
  label: RegExp
  items: ReadonlySet<unknown>
}
function choiceIn(text: string, atlas: Atlas): Choice | undefined {
  for (const set of atlas.sets.values())
    for (const { things } of groupsOf(set, atlas))
      for (const t of things.list) {
        const own = spelled(t.name, namesOf(atlas).words)
        const words = new RegExp(
          `(?<![\\p{L}\\p{N}])${own.map((w) => w.replace(/[^\p{L}\p{N} ]/gu, '\\$&')).join(' ')}(?![\\p{L}\\p{N}])`,
          'u',
        )
        if (!own.length || t.name.length < 3 || !words.test(text)) continue
        const label = new RegExp(`\\b(?:${things.one}|${things.more})\\b`, 'g')
        // `Supported` and `Applications` are usual words too, so they need the name of their column.
        if (own.every((w) => isQuiet(w) || isKnown(stem(w))) && !label.test(text)) continue
        label.lastIndex = 0
        return { set, says: `${things.one} ${t.name}`, words, label, items: new Set(t.items) }
      }
  return undefined
}
const only2 = (things: Things, { says, items }: Choice): Things => ({
  ...things,
  one: `${things.one} with ${says}`,
  more: `${things.more} with ${says}`,
  list: things.list.filter((t) => items.has(t.item)),
})

/** The answer of the table that the question is about, or nothing when it is about something else. */
export function tableFact(
  question: string,
  given: readonly Match[],
  raw: readonly (readonly string[])[],
  atlas: Atlas,
  full: readonly string[],
): Fact | undefined {
  const names = alike(given, raw)
  if (!names.every(isClear)) return undefined
  const text = plain(question, names, raw, [...full])
  if (names.some((_, k) => !text.includes(`§${k}`))) return undefined
  const without = ownerless(question, text, names, atlas)
  if (without) return without
  const start = () => {
    const chosen = choiceIn(text, atlas)
    const s = new Sentence(chosen ? text.replace(chosen.words, ' ') : text)
    if (chosen) s.drop(chosen.label)
    if (chosen)
      s.drop(/\b(?:suppl\w+|provide\w*|deliver\w*|made|sold|bought|come|comes|state|status|by|from)\b/g)
    s.drop(extras)
    s.drop(/\b(?:please|us)\b/g)
    return s
  }
  if (names.length > 1) return compared(question, start(), names, atlas)
  const [name] = names
  const node = name && name.is.kind !== 'item' ? atlas.find(name.is.node.id) : undefined
  const choice = choiceIn(text, atlas)
  const kinds = kindsOf(atlas, node).map((k) =>
    choice && k.things.set === choice.set && !k.things.list[0]?.items
      ? { ...k, things: only2(k.things, choice) }
      : k,
  )
  const s = start()
  // `Not important` and `no owner` choose capabilities, and they are no amounts.
  if (
    s.has(/\b(?:not|no|without|nobody|never|if|when|why|where|should|must|can|could|will|would)\b/) &&
    !(name && s.has(/^when\b/))
  )
    return undefined
  const pool =
    name &&
    new Set(
      (node ? node.leaves : name.is.kind === 'item' ? name.is.item.nodes.flatMap((n) => n.leaves) : []).map(
        (l) => l.id,
      ),
    )
  const sup = superlative.exec(s.text)
  if (sup) s.text = s.text.replace(sup[0], ' ^ ').replace(/\s+/g, ' ').trim()
  const things = thingsIn(s, kinds, atlas)
  if (!things || (!sup && /\bhow many\b/.test(text) && !limits.test(text) && !dates.test(text))) {
    if (sup) return undefined
    return name ? single(question, start(), name, atlas, kinds) : overall(question, start(), kinds, atlas)
  }
  if (!things.list.length) return undefined
  const [, before, more, adjective, one, plainWord, after] = sup ?? []
  const [wish, end] = fused[adjective ?? one ?? ''] ?? []
  const way = sup
    ? (((end ?? 1) * (more === 'least' || new RegExp(`^(?:${least})$`).test(plainWord ?? '') ? -1 : 1)) as
        | 1
        | -1)
    : undefined
  // `The weakest capabilities` of an owner is about the mean of all its capabilities.
  if (sup && wish && things.one !== 'capability') s.drop(/(?<=\^ )capabilities\b/g)
  const moment = !sup && dated(question, s, things, atlas, pool)
  if (moment) return moment
  if (!sup && name && things.set && name.is.kind === 'item' && name.is.set === things.set) return undefined
  // An age of a thing: `Which project ends last?` has no superlative, and `How many projects do we have?` no limit.
  const limit = !sup && limits.test(s.text)
  const amount = limitedAmount()
  function limitedAmount() {
    if (!limit) return amountIn(s, things!, kinds, atlas, wish, pool)
    // The number must not be a part of the label, so the amount comes from the sentence without the limit.
    const rest = new Sentence(s.text.replace(limits, ' ^ ').replace(/\s+/g, ' '))
    const a = amountIn(rest, things!, kinds, atlas, wish, pool)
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
  const list = pool && things.set ? only(things.list, pool) : things.list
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
  const [, some] = new RegExp(`\\b(?:which|what)(?: are)?(?: the| our)? (${count})\\b`).exec(text) ?? []
  return ranked(question, table, way ?? 1, amountOfWord(before ?? after ?? some) ?? 1)
}

/** `What is the total budget of our projects?`: one number for all things of a list. */
function overall(question: string, s: Sentence, kinds: readonly Kind[], atlas: Atlas): Fact | undefined {
  // `How many vendors do we have?` The lists themselves have their own sentence.
  const kindOf = kinds.find((k) => s.has(new RegExp(`\\bhow many (?:different )?(?:${k.words})\\b`)))
  if (kindOf?.things.list[0]?.items && !limits.test(s.text)) {
    const { things } = kindOf
    s.drop(new RegExp(`\\bhow many (?:different )?(?:${kindOf.words})\\b`))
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
    s.drop(new RegExp(`\\bhow many (?:different )?(?:${kindOf.words})\\b`))
    s.drop(verbs)
    if (s.left.length) return undefined
    const says = kindOf.things.more
      .slice(full.more.length)
      .replace(/^ with/, list.length === 1 ? ' has' : ' have')
    const rows = list.map((t) => ({ name: t.name, values: [t.leaves.length] }))
    return {
      text: `${number(list.length)} of the ${counted(full.list.length, full)}${says}`,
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
  const kind =
    kinds.find((k) => k.things.set && s.has(new RegExp(`\\b(?:${k.words})\\b`))) ??
    // `What do we pay Litware?` is about the applications of Litware, and their list has the money.
    kinds.find(
      (k) =>
        k.things.set && itemsOf(k.things.set, atlas).more !== k.things.more && !k.things.list[0]?.items,
    )
  if (!kind) return undefined
  const { things } = kind
  const rest = new Sentence(s.text.replace(new RegExp(`\\b(?:${kind.words})\\b`), ' '))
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
  return {
    text: `The ${mean ? 'mean' : 'total'} ${a.label} of the ${counted(rows.length, things)} is ${v}${all && !mean ? `, ${partText(total / all)} of the total of the model` : ''}`,
    nodes: [],
    proof: { ...proof, how: `${proof.how} The rows have all ${counted(rows.length, things)}.` },
    look: lookOf(question, { atlas, things, amount: a }, []),
  }
}
