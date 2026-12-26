import type { Atlas } from '../model/atlas.js'
import type { Measure, Node } from '../model/types.js'
import { money } from './ask-sentence.js'
import { gapOf, lowestOf, measured, writtenIn } from './ask-things.js'
import type { Amount } from './ask-things.js'
import { isQuiet, split, stem } from './ask-words.js'
import { inside, maybeColumn } from './filter-columns.js'
import { sizeIn } from './filter-order.js'
import { asWritten, withUnit } from './filter-read.js'
import { amongIn, filterOf, find, wordsToFilter } from './filter.js'
import { listed, many, number, partText } from './say.js'
import type { Condition, Fact, Filter, ProofRow } from './types.js'

// `How much money is in unimportant capabilities?` is an amount and a choice. The words up to a small word such as `in`
// ask for the amount, and the words after it are a filter. Each word belongs to one of the two, or there is no fact:
// the number of the complete model is a wrong answer to a question about a part of it.

/** The words of the amount that say no more: `how much of our money do we spend`. */
const frame =
  /\b(?:how much|how many|what|which|total|sum|overall|altogether|combined|together|share|part|percentage|percent|proportion|fraction|portion|%|average|mean|typical|number|amount|figure|value|values|level|score|scores|rating|run|runs|running|yearly|annual|annually|per year|a year|each year|every year|goes|go|going|went|sits?|sitting|flows?|stuck|tied up|locked|sunk|buried|ends? up|disappears?|gets?|spent|used|combined|does|do|cost|costs|us)\b/g
const links = new Set(
  'in on to into of for by from at across with that which where inside goes tied'.split(' '),
)
/** These words leave something out, so they are a part of the choice. */
const leaves = new Set('without outside except excluding not besides ignoring'.split(' '))
const asksMean =
  /\b(?:average|mean|typical|how (?:mature|immature|good|bad|strong|weak|important|strategic|expensive))\b/
const asksTotal =
  /\b(?:how much|total|sum|altogether|combined|share|part|percentage|percent|proportion|fraction|portion|how expensive|costs?|spend|budget)\b/

const plainOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%]+/gu, ' ')
    .trim()

interface Wanted {
  measure?: Measure
  /** The gap to the target, which no column has. */
  gap?: boolean
  mean: boolean
}

/** The amount in the first words of a question, when all of them belong to it. */
function amountIn(head: string, atlas: Atlas): Wanted | undefined {
  let rest = ` ${plainOf(head)} `
  const numbers = [...atlas.measures.values()].filter((m) => m.coverage > 0 && m.type === 'number')
  const role = (r: string) => numbers.find((m) => m.role === r)
  let measure: Measure | undefined
  const mean = asksMean.test(rest)
  const total = asksTotal.test(rest)
  let gap = false
  if (/\bgaps?(?: to (?:the |their |our )?targets?)?\b/.test(rest) && role('maturity') && role('target')) {
    gap = true
    rest = rest.replace(/\bgaps?(?: to (?:the |their |our )?targets?)?\b/, ' ')
  }
  if (!gap)
    for (const m of [...numbers].sort((a, b) => b.label.length - a.label.length)) {
      const words = plainOf(m.label).split(' ')
      const short = words.filter((w) => !/^20\d\d$/.test(w))
      const found = [words, short]
        .filter((w) => w.length)
        .map((w) => new RegExp(`\\b${w.map((x) => x.replace(/s$/, '') + 's?').join(' ')}\\b`))
        .find((re) => re.test(rest))
      if (!found) continue
      measure = m
      rest = rest.replace(found, ' ')
      break
    }
  if (!measure && !gap) {
    const said = [
      ['cost', new RegExp(money.source)],
      ['cost', /\bexpensive\b/],
      ['target', /\btargets?\b/],
      ['maturity', /\b(?:im)?matur(?:e|ity)\b|\bgood\b|\bbad\b|\bstrong\b|\bweak\b/],
      ['importance', /\bimportan(?:t|ce)\b|\bstrategic\b/],
      ['people', /\b(?:people|staff|employees|fte|headcount)\b/],
    ] as const
    measure = said.flatMap(([r, re]) => (re.test(rest) ? (role(r) ?? []) : []))[0]
  }
  if (!measure && !gap) return undefined
  if (gap || measure!.role === 'maturity')
    rest = rest.replace(/\b(?:im)?matur(?:e|ity)\b|\bgood\b|\bbad\b|\bstrong\b|\bweak\b/g, ' ')
  if (measure?.role === 'cost') rest = rest.replace(money, ' ').replace(/\bexpensive\b/g, ' ')
  if (measure?.role === 'importance') rest = rest.replace(/\bimportan(?:t|ce)\b|\bstrategic\b/g, ' ')
  if (measure?.role === 'target') rest = rest.replace(/\btargets?\b/g, ' ')
  if (measure?.role === 'people') rest = rest.replace(/\b(?:people|staff|employees|fte|headcount)\b/g, ' ')
  rest = rest.replace(frame, ' ')
  if (rest.split(' ').some((w) => w && !isQuiet(w))) return undefined
  const sum = measure?.aggregate === 'sum'
  if (measure && !sum && measure.aggregate !== 'mean') return undefined
  // Nobody adds up a maturity. `What is the maturity of` wants its mean.
  if (sum ? !total && !mean : !mean && !/\b(?:what|how)\b/.test(plainOf(head))) return undefined
  return {
    ...(measure && { measure }),
    ...(gap && { gap }),
    mean: sum ? /\b(?:average|mean|typical)\b/.test(plainOf(head)) : true,
  }
}

/** The capabilities that a part of a question chooses, and how a sentence says it. */
interface Chosen {
  ids: ReadonlySet<string>
  /** `strategic importance Low`. */
  says: string
  /** `with strategic importance Low`. */
  phrase: string
  where?: string
  unknown: number
  note?: string
  /** The words that the filter took. */
  taken: string
}
export function chosenBy(words: string, atlas: Atlas, all = false): Chosen | undefined {
  // `Which` and `how many` ask for a list, and a filter does that.
  if (!/\p{L}/u.test(words) || /^\W*(?:how|what|why|when|who|whose)\b/i.test(words)) return undefined
  if (
    all &&
    /^\W*(?:(?:an?|one|each|every|our|the|all|single|typical) )*capabilit(?:y|ies)\W*$/i.test(words)
  )
    return {
      ids: new Set(atlas.leaves.map((l) => l.id)),
      says: 'all of them',
      phrase: '',
      unknown: 0,
      taken: words,
    }
  const filter = wordsToFilter(words, atlas) ?? wordsToFilter('capabilities ' + words, atlas)
  if (!filter || !isNamed(words, filter, atlas)) return undefined
  const found = find(filter, atlas)
  const base = {
    says: filter.says,
    phrase: phraseOf(filter, atlas),
    where: filter.text,
    unknown: found.unknown,
    taken: words,
  }
  if (found.ids.length || found.help) return found.help ? undefined : { ...base, ids: new Set(found.ids) }
  // The owner of a group goes down to all that is in it. So nobody is without an owner, and some have none of their own.
  const units = [...atlas.sets.values()].find((s) => s.role === 'units')
  const [only, ...more] = filter.conditions
  if (units && !more.length && only.column === units.id && only.sign === '=' && only.value === '') {
    const own = writtenIn(units, atlas)
    const ids = own && atlas.leaves.filter((l) => !own.has(l.id)).map((l) => l.id)
    const nobody = `no ${inside(units.label).replace(/s$/, '')} of their own`
    if (ids?.length)
      return {
        ids: new Set(ids),
        says: nobody,
        phrase: 'with ' + nobody,
        unknown: 0,
        taken: words,
        note: ' The data has no name for them, so CapViz shows them with the owner of their group.',
      }
  }
  return { ...base, ids: new Set() }
}

/**
 * `Data` is not the group `Risk and customer data`, and `the customer` is no project with this word in its name. A short
 * name is clear for a person only: `Lucas`.
 */
function isNamed(words: string, { conditions }: Filter, atlas: Atlas): boolean {
  const said = new Set(split(words).map(stem))
  const whole = (name: string) =>
    split(name).every((w) => said.has(stem(w)) || (isQuiet(w) && w.length < 4))
  return conditions.every(({ column, sign, value, says }) => {
    const set = atlas.sets.get(column)
    const place = !set && /^(?:in|not in) /.test(says)
    if ((!place && (!set || set.role === 'units')) || typeof value !== 'string' || !value || sign === '~')
      return true
    const names = value.split(/ or /).map((v) => v.replace(/"/g, ''))
    return names.every((v) => {
      const node = place && atlas.nodes.find((n) => n.name.toLowerCase() === v.toLowerCase())
      return whole(v) || (!!node && !!node.short && whole(node.short))
    })
  })
}

const readers: readonly RegExp[] = [
  // `What do the weak capabilities of Anna cost?`
  /^(?<a>\W*(?:what|how much) (?:do|does|did|is|are)) (?<rest>.+?) (?<b>costs?(?: us)?(?: (?:per|a|each|every) year)?(?: in total| together)?)\W*$/i,
  // `How mature are our important capabilities?`
  /^(?<a>\W*how (?:mature|immature|good|bad|strong|weak|important|strategic|expensive)) (?:are|is) (?<b>)(?<rest>.+?)\W*$/i,
]

/** The amount and the choice in a question. */
function parted(question: string, atlas: Atlas): { wanted: Wanted; chosen: Chosen } | undefined {
  for (const re of readers) {
    const { a, b = '', rest } = re.exec(question)?.groups ?? {}
    if (rest === undefined) continue
    const wanted = amountIn(`${a} ${b}`, atlas)
    const chosen = wanted && chosenBy(rest, atlas, wanted.mean)
    if (chosen) return { wanted, chosen }
  }
  // The first small word after which all is a choice. The words before it are the amount.
  const words = question.split(/\s+/)
  for (let i = 1; i < words.length; i++) {
    const w = plainOf(words[i])
    if (!links.has(w) && !leaves.has(w) && !/^(?:capabilit|unimportant|important|weak|strong)/.test(w))
      continue
    const wanted = amountIn(words.slice(0, i).join(' '), atlas)
    if (!wanted) continue
    const chosen =
      (leaves.has(w) ? undefined : chosenBy(words.slice(i + 1).join(' '), atlas, wanted.mean)) ??
      chosenBy(words.slice(i).join(' '), atlas)
    if (chosen) return { wanted, chosen }
  }
  return undefined
}

const plus = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)

/** `The 600 capabilities with strategic importance Low have 349.95 EUR m of run cost 2026, 24% of the total`. */
export function partFact(question: string, atlas: Atlas): (Fact & { taken: string }) | undefined {
  const found = parted(question, atlas)
  if (!found) return undefined
  const { wanted, chosen } = found
  const all = atlas.leaves
  const leaves = all.filter((l) => chosen.ids.has(l.id))
  const things = lowestOf(atlas)
  const a: Amount | undefined = wanted.gap ? gapOf(atlas, things) : measured(atlas, wanted.measure!, things)
  if (!a?.measure) return undefined
  const m = a.measure
  const of = (l: Node) => a.of({ name: l.name, leaves: [l], node: l })
  const known = leaves.flatMap((l) => {
    const v = of(l)
    return v === undefined ? [] : [{ l, v }]
  })
  const count = leaves.length
  const one = count === 1
  const says = chosen.says
  const who = `${one ? 'The' : `The ${number(count)}`} ${one ? 'capability' : 'capabilities'}${chosen.phrase && ' ' + chosen.phrase}`
  const label = a.label.replace(/^mean /, '')
  const sum = m.aggregate === 'sum' && !wanted.gap
  const total = plus(known.map((x) => x.v))
  const whole = sum ? (atlas.overall(m) ?? 0) : 0
  const v = sum && !wanted.mean ? total : total / known.length
  if (!count || !known.length) {
    if (count) return undefined
    return {
      text: `No capability fits: ${says}`,
      nodes: [],
      proof: {
        how: `CapViz looked at ${many(all.length, 'capability', 'capabilities')} at the lowest level.`,
        columns: [],
        rows: [],
      },
      look: { view: 'map', asked: question },
      taken: chosen.taken,
    }
  }
  const value = a.says(Number(v.toFixed(2)))
  const text =
    sum && !wanted.mean
      ? `${who} ${one ? 'has' : 'have'} ${value} of ${label}, ${partText(whole ? total / whole : 0)} of the total`
      : `${who} ${one ? 'has' : 'have'} a mean ${label} of ${value}`
  const none = count - known.length
  const rows: ProofRow[] = known
    .sort((x, y) => (sum ? y.v - x.v : x.v - y.v))
    .map(({ l, v }) => ({ id: l.id, name: l.name, values: [Number(v.toFixed(3)), l.domain.name] }))
  return {
    text,
    nodes: leaves.map((l) => l.id),
    proof: {
      how:
        `This is the ${sum && !wanted.mean ? 'sum' : 'mean'} of the ${label} of ${many(known.length, 'capability', 'capabilities')} at the lowest level: ${says}.` +
        (sum
          ? ''
          : ` The mean of all ${number(all.length)} is ${a.says(Number(meanOf(all.flatMap((l) => of(l) ?? [])).toFixed(2)))}.`) +
        (none
          ? ` ${number(none)} more ${none === 1 ? 'has' : 'have'} no value, and ${none === 1 ? 'is' : 'are'} not in it.`
          : '') +
        (chosen.unknown
          ? ` For ${many(chosen.unknown, 'capability', 'capabilities')} the data has no value to choose by.`
          : '') +
        (chosen.note ?? ''),
      columns: [a.title.replace(/^Mean /, ''), 'Domain'],
      rows,
    },
    look: {
      view: sum ? 'territory' : 'map',
      encode: { [sum ? 'size' : 'color']: m.id },
      ...(wanted.gap && { params: { shows: 'gap' } }),
      ...(chosen.where && { where: chosen.where }),
      asked: question,
    },
    taken: chosen.taken,
  }
}
const shareOf =
  /^\W*(?:how much|(?:what|which) (?:share|part|percentage|percent|proportion|fraction)) of (?:the |our |all )*(.+?) (?:of|in|for) (?:the )?(.+?) (?:(?:is|are|sits?|goes|go|comes?|lies|lie|belongs?|falls?) (?:spent |tied up |used |owned |run |managed )?(?:in|on|to|into|with|from|for|by|under) (.+?)|((?:has|have|with|without) .+?))\W*$/i
/** `What percentage of the money of Anna Berg is in Payments?` All of it is the money of Anna, and not of the model. */
export function shareFact(question: string, atlas: Atlas): (Fact & { taken: string }) | undefined {
  // `Anna's money` is the money of Anna.
  const [, head, base, first, taken = first] =
    shareOf.exec(
      question.replace(/\bof ([\p{L}\p{N} ]+?)'s (\p{L}+(?: cost| spend| budget)?)\b/u, 'of $2 of $1'),
    ) ?? []
  const wanted = taken === undefined ? undefined : amountIn('how much ' + head, atlas)
  if (!wanted?.measure || wanted.measure.aggregate !== 'sum') return undefined
  const whole = chosenBy(`in ${base}`, atlas) ?? chosenBy(`of ${base}`, atlas)
  // `Belongs to Technology` is about an owner, and not about the domain `Technology and data`.
  const owned = /\b(?:belongs? to|(?:owned|run|managed) by)\b/i.test(question)
  const part = (owned ? chosenBy(`of ${taken}`, atlas) : undefined) ?? chosenBy(taken, atlas)
  if (!whole?.ids.size || !part) return undefined
  const m = wanted.measure
  const a = measured(atlas, m, lowestOf(atlas))
  const rows = atlas.leaves
    .filter((l) => whole.ids.has(l.id))
    .flatMap((l) => {
      const v = atlas.number(m, l)
      return v === undefined ? [] : [{ l, v, in: part.ids.has(l.id) }]
    })
    .sort((x, y) => Number(y.in) - Number(x.in) || y.v - x.v)
  const all = plus(rows.map((r) => r.v))
  if (!rows.length || all <= 0) return undefined
  const on = rows.filter((r) => r.in)
  const some = plus(on.map((r) => r.v))
  const says = (v: number) => a.says(Number(v.toFixed(2)))
  return {
    text: `The capabilities ${part.phrase} have ${says(some)} of the ${says(all)} of ${a.label} ${whole.phrase}, ${partText(some / all)}`,
    nodes: on.map((r) => r.l.id),
    proof: {
      how: `CapViz adds up the ${a.label} of the ${many(rows.length, 'capability', 'capabilities')} ${whole.phrase} at the lowest level. ${number(on.length)} of them fit: ${part.says}.${part.note ?? ''}`,
      columns: [a.title, 'Fits'],
      rows: rows.map((r) => ({
        id: r.l.id,
        name: r.l.name,
        values: [Number(r.v.toFixed(3)), r.in ? 'Yes' : 'No'],
      })),
    },
    look: {
      view: 'territory',
      encode: { size: m.id },
      ...(on.length > 0 && on.length <= 100 && { where: 'id=' + on.map((r) => r.l.id).join(' or ') }),
      asked: question,
    },
    taken,
  }
}

/** `With maturity below 3` becomes `have maturity below 3`, and `in Payments` becomes `are in Payments`. */
const predicate = (phrase: string, one: boolean) =>
  phrase.startsWith('with ')
    ? `${one ? 'has' : 'have'} ${phrase.slice(5)}`
    : `${one ? 'is' : 'are'} ${phrase}`

/** `5 of the 10 capabilities with the highest run cost 2026 have maturity below 3`. */
export function amongFact(question: string, atlas: Atlas): (Fact & { taken: string }) | undefined {
  for (const { asks, first, then, taken } of amongIn(question)) {
    // `Which of the weak ones is the most expensive?` wants the first of them, and `bestFact` has it.
    if (
      /^\W*(?:which|what)\b/i.test(asks) &&
      /\b(?:is|are|has|have|costs?) (?:the )?(?:most|least|[a-z]+est)\b[^,]*$/i.test(then)
    )
      continue
    const all = chosenBy(first, atlas)
    const some = all && chosenBy('capabilities that ' + then, atlas)
    if (!some || !all.ids.size) continue
    const on = atlas.leaves.filter((l) => all.ids.has(l.id) && some.ids.has(l.id))
    const n = on.length
    const names = n > 0 && n <= 5 ? `: ${listed(on.map((l) => l.name))}` : ''
    const domain = new Map(on.map((l) => [l.id, l.domain.name]))
    // The first words choose the capabilities, and their order is the order of the list.
    const rows = find(filterOf(all.where!, atlas), atlas).proof.rows.filter((r) => domain.has(r.id!))
    return {
      text:
        `${n ? number(n) : 'None'} of the ${many(all.ids.size, 'capability', 'capabilities')} ${all.phrase} ` +
        `${predicate(some.phrase, n <= 1)}${/share|part|perc|prop/.test(asks) ? `, ${partText(n / all.ids.size)}` : ''}${names}`,
      nodes: on.map((l) => l.id),
      proof: {
        how: `CapViz first takes the ${many(all.ids.size, 'capability', 'capabilities')} ${all.phrase}, at the lowest level. Then it takes those of them that fit: ${some.says}.${some.note ?? ''}`,
        columns: ['Domain'],
        rows: rows.map((r) => ({ id: r.id, name: r.name, values: [domain.get(r.id!)!] })),
      },
      look: {
        view: 'map',
        ...(n > 0 && n <= 100 && { where: 'id=' + on.map((l) => l.id).join(' or ') }),
        asked: question,
      },
      taken,
    }
  }
  return undefined
}
const meanOf = (list: readonly number[]) => plus(list) / list.length

/** The roles whose names are words for an amount. Another label, such as `Seen by the customer`, needs its marks. */
const amounts = new Set([
  'maturity',
  'target',
  'importance',
  'cost',
  'advantage',
  'risk',
  'people',
  'assessed',
])

/** A filter as a part of a sentence: `in Payments with maturity below 3 and strategic importance High`. */
export function phraseOf({ conditions }: Filter, atlas: Atlas): string {
  const [places, of, more]: [string[], string[], string[]] = [[], [], []]
  for (const { column, sign, value, says } of conditions) {
    const set = atlas.sets.get(column)
    const m = atlas.measures.get(column)
    if (/^(?:in|not in) /.test(says)) places.push(says)
    else if (set?.role === 'units' && sign === '=' && value !== '')
      of.push(`of ${String(value).replace(/"/g, '')}`)
    else if (set?.role === 'units' && sign === '!=' && value !== '')
      of.push(`not of ${String(value).replace(/"/g, '')}`)
    else if (/^with /.test(says)) more.push(says.slice(5))
    else if (column === 'gap') more.push('a ' + says.replace(/^gap (?=\d)/, 'gap of '))
    else if (m && !amounts.has(m.role ?? '')) {
      const label = inside(m.label)
      more.push(says.startsWith(label) ? `“${m.label}”${says.slice(label.length)}` : says)
    } else more.push(says.replace(/^the \d+ with (?=the )/, ''))
  }
  return [...places, ...of, ...(more.length ? ['with ' + listed(more)] : [])].join(' ')
}

/** One capability, and not a list: `the most expensive capability`, `which of them is the weakest`. */
const one = new RegExp(
  '\\bcapability\\b(?! (?:owners?|managers?|map|model)\\b)|' +
    '^\\W*(?:which|what) (?:one )?of\\b.* (?:is|has|costs|scores|needs)\\b|^\\W*(?:which|what) one\\b|' +
    // `Of the weak ones in Payments, which is the most expensive?`
    '^\\W*(?:out )?of (?:the |our |all )+.*, (?:which|what)(?: one)? (?:is|has|costs|scores|needs)\\b',
  'i',
)
/** `Which of the weak capabilities in Payments is the most expensive?` wants one name, and not a list of ten. */
export function bestFact(question: string, atlas: Atlas): (Fact & { taken: string }) | undefined {
  if (!one.test(question)) return undefined
  const filter = wordsToFilter(question, atlas)
  const isRank = (c: Condition) => /^(?:highest|lowest)\b/.test(String(c.value))
  const [rank, ...more] = filter?.conditions.filter(isRank) ?? []
  if (!filter || !rank || more.length || /%/.test(String(rank.value))) return undefined
  const rest = filter.conditions.filter((c) => !isRank(c))
  const column = maybeColumn(atlas, rank.column)
  const size = column && sizeIn(atlas, column)
  if (!column || !size) return undefined
  const base = { text: '', says: listed(rest.map((c) => c.says)) || 'all of them', conditions: rest }
  const ids = new Set(rest.length ? find(base, atlas).ids : atlas.leaves.map((l) => l.id))
  const all = atlas.leaves.filter((l) => ids.has(l.id))
  const way = /^highest/.test(String(rank.value)) ? -1 : 1
  const known = all
    .flatMap((l) => {
      const v = size(l)
      return v === undefined ? [] : [{ l, v, says: asWritten(column, column.of(l)) }]
    })
    .sort((a, b) => way * (a.v - b.v) || a.l.index - b.l.index)
  const phrase = phraseOf(base, atlas)
  const how = `CapViz looked at ${many(atlas.leaves.length, 'capability', 'capabilities')} at the lowest level.`
  if (!all.length)
    return {
      text: `No capability fits: ${base.says}`,
      nodes: [],
      proof: { how, columns: [], rows: [] },
      look: { view: 'map', asked: question },
      taken: question,
    }
  if (!known.length) return undefined
  const best = known.filter((k) => k.v === known[0].v)
  const value = (v: unknown) => (typeof v === 'number' ? withUnit(v, column.unit) : String(v))
  const names = listed(best.map((b) => b.l.name))
  const what = rank.says.replace(/^the (?:\d+ with the )?/, '')
  const among = `of the ${many(all.length, 'capability', 'capabilities')}${phrase && ' ' + phrase}`
  const none = all.length - known.length
  return {
    text:
      all.length === 1
        ? `${names} is the only capability ${phrase}: ${value(best[0].says)}`
        : best.length === known.length && !none
          ? `${all.length === 2 ? 'Both' : `All ${number(all.length)}`} capabilities${phrase && ' ' + phrase} have the same ${what.replace(/^(?:highest|lowest) /, '')}: ${value(best[0].says)}`
          : best.length > 5
            ? `${number(best.length)} ${among} have the ${what}: ${value(best[0].says)} each`
            : `${names} ${best.length > 1 ? 'have' : 'has'} the ${what} ${among}: ${value(best[0].says)}${best.length > 1 ? ' each' : ''}`,
    nodes: best.map((b) => b.l.id),
    proof: {
      how:
        `The rows are the ${many(known.length, 'capability', 'capabilities')} at the lowest level that fit: ${base.says}.` +
        (none
          ? ` ${number(none)} more ${none === 1 ? 'has' : 'have'} no value for ${column.one}, and ${none === 1 ? 'is' : 'are'} not in the list.`
          : ''),
      columns: [column.title, 'Domain'],
      rows: known.map(({ l, says }) => ({
        id: l.id,
        name: l.name,
        values: [typeof says === 'number' ? Number(says.toFixed(3)) : String(says), l.domain.name],
      })),
    },
    look: {
      view: 'map',
      ...(column.measure && { encode: { color: column.measure.id } }),
      ...(best.length <= 100 && { where: 'id=' + best.map((b) => b.l.id).join(' or ') }),
      asked: question,
    },
    taken: question,
  }
}
