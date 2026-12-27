import type { Atlas } from '../model/atlas.js'
import type { ItemSet, Measure } from '../model/types.js'
import { columnsOfItems } from './ask-things.js'
import { ideasOf, isQuiet, split, stem } from './ask-words.js'
import { inside } from './filter-columns.js'
import { listed } from './say.js'

// A question can ask for a thing that the data does not have: `Which partner is our largest risk?` Some views come near
// to it, but none of them is the answer. So CapViz says first what the data does not have.

interface Thing {
  /** The words in a question that ask for it. */
  asked: RegExp
  /** What the data does not have, after `Your data says nothing about`. Without it, the word of the question. */
  name?: string
  /** The roles that have it. */
  roles?: readonly string[]
  /** The names of the columns that have it. */
  label?: RegExp
  /** It is an amount, and a score with this name is none. */
  amount?: boolean
  /** Only a list can answer it, and one number for each capability cannot. */
  list?: boolean
}
const things: readonly Thing[] = [
  {
    asked: /\b(?:which|what|whose|our|the|all|many|most) (?:\w+ )?(partners?|vendors?)\b/i,
    label: /partner|vendor|supplier|third.?part|provider/i,
    list: true,
  },
  {
    // `Who makes SAP?` The name of a thing is a dash here.
    asked: /\bwho (?:makes?|made|sells?|sold|suppl(?:y|ies|ied)|provides?|provided|built) (?:the |our )?-/i,
    name: 'vendors',
    label: /partner|vendor|supplier|third.?part|provider/i,
    list: true,
  },
  { asked: /\bsponsor(?:s|ed|ing)?\b/i, name: 'sponsors', label: /sponsor/i, list: true },
  {
    // `Which goal is at risk?` asks for a weak part, and not for a list of risks.
    asked: /(?<!\bat )\b(?:risks?|risky|riskier|riskiest)\b/i,
    name: 'risks',
    roles: ['risk', 'risks'],
    label: /risk|threat|exposure/i,
  },
  {
    asked: /\b(?:revenues?|(?<!(?:staff|employee|people) )turnover|sales figures|income)\b/i,
    name: 'revenue',
    label: /revenue|turnover|sales|income/i,
  },
  {
    asked:
      /\b(?:salar(?:y|ies)|wages?|payroll)\b|\bpay(?:ing)? (?:the |our |all )*(?:owners?|managers?|people|staff|employees|teams?|directors?)\b/i,
    name: 'salaries',
    label: /salar|wage|payroll|staff cost/i,
  },
  {
    asked: /\b(?:profits?|profitab\w+|earnings|ebit\w*|margins?)\b/i,
    name: 'profit',
    label: /profit|earning|ebit|margin/i,
  },
  {
    asked: /\b(?:customer satisfaction|satisfied|nps|net promoter\w*|churn)\b/i,
    name: 'customer satisfaction',
    label: /satisf|nps|promoter|churn/i,
  },
  {
    asked: /\b(?:how many|number of) (?:incidents?|outages?|failures?|errors?|defects?)\b/i,
    name: 'the number of incidents',
    label: /incident|outage|failure|error|defect/i,
  },
  {
    asked: /\b(?:market (?:value|cap\w*)|share price|stock price|valuation)\b/i,
    name: 'the market value',
    label: /market (?:value|cap)|price|valuation/i,
  },
  { asked: /\bcomplain(?:ts?|s|ed|ing)?\b/i, name: 'complaints', label: /complain/i },
  {
    asked: /\breturns? on (?:our |the )?investments?\b|\broi\b|\bpayback\b/i,
    name: 'the return on an investment',
    label: /return|\broi\b|benefit|payback/i,
  },
  {
    // `Effort` is an estimate from the gap and the cost, and no price.
    asked:
      /\b(?:costs?|price|much|expensive)\b.*\bto (?:fix|close|improve|repair|solve|reach|get to|bring)\b|\bcosts? of (?:fixing|closing|improving|reaching)\b/i,
    name: 'the cost to close a gap',
    label: /effort|estimate|price to|cost to/i,
  },
  {
    asked: /\b(?:co2|carbon|emissions?|footprint)\b/i,
    name: 'emissions',
    label: /co2|carbon|emission|footprint/i,
  },
  {
    asked: /\b(countr(?:y|ies)|regions?|cit(?:y|ies)|locations?)\b/i,
    label: /countr|region|location|cit(?:y|ies)\b|\bsite|place/i,
  },
  {
    asked: /\b(?:contracts?|licen[cs]es?)\b/i,
    name: 'contracts',
    label: /contract|licen[cs]e/i,
  },
  {
    asked:
      /\b(?:fte|ftes|headcount|employees|staff|workforce)\b|\bpeople (?:do|does) .*\bemploy|\bhow many people\b/i,
    name: 'the number of people',
    amount: true,
    roles: ['people'],
    label: /fte|staff|headcount|employee|people|workforce/i,
  },
  {
    asked: /\b(?:costs?|costly|costliest|spend(?:ing)?|spent|expens\w+|budgets?|money|cheap\w*)\b/i,
    name: 'costs',
    roles: ['cost'],
    label: /cost|spend|budget|money/i,
  },
  {
    asked: /\b(?:owners?|ownership|responsible|accountable)\b/i,
    name: 'owners',
    roles: ['units'],
    label: /owner|responsib|accountab|manager|lead/i,
  },
  {
    asked: /\b(?:systems?|applications?|software)\b/i,
    name: 'systems',
    roles: ['systems'],
    label: /system|application|software/i,
  },
  { asked: /\bproducts?\b/i, name: 'products', roles: ['products'], label: /product/i },
  { asked: /\bjourneys?\b/i, name: 'journeys', roles: ['journeys'], label: /journey|process/i },
  {
    asked: /\b(?:projects?|programmes?|initiatives?)\b/i,
    name: 'projects',
    roles: ['programmes'],
    label: /project|program|initiative/i,
  },
  {
    asked: /\b(?:okrs?|objectives?|strategic goals?|which goals?)\b/i,
    name: 'strategic goals',
    roles: ['goals'],
    label: /goal|objective|okr/i,
  },
  {
    asked: /\b(?:competitors?|rivals?|competition)\b/i,
    name: 'competitors',
    roles: ['advantage', 'partner'],
    label: /advantage|compet|market|rival|benchmark/i,
  },
  {
    asked: /\b(?:polic(?:y|ies)|regulations?)\b/i,
    name: 'policies',
    roles: ['policies'],
    label: /polic|regulat|law/i,
  },
  {
    asked: /\bpain points?\b/i,
    name: 'pain points',
    roles: ['issues'],
    label: /pain|issue|problem/i,
  },
  {
    asked:
      /\b(?:over|under|above|within|exceed\w*|blow\w*|bust\w*) (?:the |their |its |our )?budgets?\b|\boverspen\w+|\b(?:cost|budget) overruns?\b/i,
    name: 'what a project really cost',
    label: /actual|forecast|spent|to date/i,
  },
  { asked: /\b(?:dependenc\w+|depends?|relies)\b/i, name: 'dependencies', roles: ['links'] },
]

const has = (atlas: Atlas, { roles = [], label, list, amount }: Thing) => {
  const fits = (c: Measure | ItemSet) => roles.includes(c.role ?? '') || !!label?.test(c.label)
  const words = (m: Measure) => m.type === 'category' || m.type === 'text'
  return (
    (roles.includes('links') && atlas.full.written.length > 0) ||
    [...atlas.full.measures.values()].some(
      (m) => m.coverage > 0 && (!list || words(m)) && (!amount || m.aggregate === 'sum') && fits(m),
    ) ||
    [...atlas.full.sets.values()].some(
      (s) =>
        s.items.some((i) => i.nodes.length) &&
        // The column of a list has it too, such as the vendor of each system.
        (fits(s) || (!!label && s.items.some((i) => Object.keys(i.data).some((k) => label.test(k))))),
    )
  )
}

const plural = (word: string) =>
  word
    .toLowerCase()
    .replace(/([^aeiou])y$/, '$1ie')
    .replace(/s$/, '') + 's'

/** The money of a year that the data does not have: `What was the run cost in 2024?` */
function yearIn(question: string, atlas: Atlas): string | undefined {
  const m = [...atlas.full.measures.values()].find((x) => x.role === 'cost' && x.coverage > 0)
  const [, year] = /\b(?:in|of|for|during) ((?:19|20)\d\d)\b/i.exec(question) ?? []
  if (!m || !year || !spending.test(question)) return undefined
  if (/\b(?:projects?|programmes?|initiatives?|systems?|applications?)\b/i.test(question)) return undefined
  const own = /\b(?:19|20)\d\d\b/.exec(m.label)?.[0]
  const now = atlas.full.today()
  const known = own ?? (now === undefined ? undefined : String(Math.floor(now / 12)))
  if (known === year) return undefined
  return `${inside(own ? m.label.replace(own, '').trim() : m.label)} of ${year}`
}
const spending = /\b(?:costs?|spend(?:ing)?|spent|expens\w+|budgets?|pa(?:y|id))\b/i

/** What a project costs is not what the capabilities cost that it changes. */
const priced =
  /\b(?:budgets?|costs?|price) (?:of|for)(?: \w+){0,2} (?:projects?|programmes?|initiatives?)\b|\b(?:projects?|programmes?|initiatives?) (?:budgets?|costs?)\b|\b(?:which|what|each|every)(?: of our| of the)? (?:projects?|programmes?|initiatives?)\b.*\b(?:expensive|costs?|budgets?|cheapest|costliest)\b/i

/** `Are we getting better or worse?` compares with an earlier date. */
const earlier: readonly RegExp[] = [
  /^\W*(?:are|is|have|has|did|do) (?:we|it|things|our [\p{L} ]+?|the [\p{L} ]+?|-)(?: [\p{L}-]+)* ?\b(?:improv(?:e|ed|ing)|better|worse|stronger|weaker|progress(?:ed)?|more mature|less mature)(?: or (?:better|worse|weaker|stronger|not))?\W*$/iu,
  /\b(?:improv(?:e|ed|ing|ement)|better|worse|stronger|weaker|matur\w+|develop(?:ed|ment)|more|less|higher|lower|gr(?:ow|ew|own)\w*|increas\w+|decreas\w+|ris(?:e|en|ing)|rose|fell|fall\w*|dropped|went (?:up|down)|gone (?:up|down))\b.*\b(?:since (?:last|20\d\d)|over (?:the )?(?:last|past)|than (?:last|a year|before|in 20\d\d)|(?:compared )?(?:to|with) last|last year|over time|year on year)\b/iu,
  /\b(?:maturity|cost|spend\w*) trends?\b|\btrend (?:of|in) (?:our |the )?(?:maturity|costs?|spend\w*)\b/iu,
]
function beforeIn(topic: string, atlas: Atlas): string | undefined {
  if (
    !earlier.some((re) => re.test(topic)) ||
    /\b(?:targets?|plan\w*|next|review\w*|assess\w*)\b/i.test(topic)
  )
    return undefined
  const { baseline } = atlas.full
  const role = spending.test(topic) ? 'cost' : 'maturity'
  const m = [...atlas.full.measures.values()].find((x) => x.role === role && x.coverage > 0)
  if (!m || baseline?.measures.get(m.id)?.coverage) return undefined
  return `the ${inside(m.label)} at an earlier date`
}

/** Systems without a date cannot tell when their support ends, and their state is not a date. */
const expiry =
  /\b(?:run|runs|running|go|goes) out of support\b|\bend of (?:its |their )?(?:support|life)\b|\bsupport ends?\b|\bexpires?\b/i

/** `How many branches do we have?` counts a thing that no part of the data has. */
function countedIn(topic: string, question: string, atlas: Atlas): string | undefined {
  const [, first, second = ''] =
    /\b(?:how many|number of)(?: (?:of(?: -)+(?: s)?(?= \p{L})|of|our|the|different|other|new|more))* ([\p{L}-]+)(?: ([\p{L}-]+))?/iu.exec(
      topic,
    ) ?? []
  if (!first) return undefined
  // A name of the model that somebody wants to count, such as `How many claims did we get?`
  const word = first === '-' ? /\b(?:how many|number of) ([\p{L}-]+)/iu.exec(question)?.[1] : first
  const near = [first, second].map((w) => stem(w.toLowerCase()))
  const { measures, sets } = atlas.full
  const words = (label: string) => split(label).map(stem)
  // A score such as `Seen by the customer` does not count the customers.
  const known = new Set([
    ...[...measures.values()].flatMap((m) =>
      m.aggregate === 'sum' ? words(m.label) : [stem(m.label.toLowerCase())],
    ),
    ...[...sets.values()].flatMap((s) =>
      [s.label, ...s.items.flatMap((i) => Object.keys(i.data))].flatMap(words),
    ),
  ])
  if (near.some((w) => w && (known.has(w) || built.has(w)))) return undefined
  const [w] = near
  const plain = !w || (isQuiet(first.toLowerCase()) && !countable.has(w))
  if (plain || ideasOf(w).some((i) => i !== 'customer' && i !== 'staff')) return undefined
  return `the number of ${(word ?? first).toLowerCase()}`
}
/** These have a usual meaning in a question, but CapViz has no number of them. */
const countable = new Set(['branch', 'customer', 'client', 'employee'].map(stem))

/** Each model has these. */
const built = new Set(
  'capability domain group level area part link connection score value'.split(' ').map(stem),
)

/** The columns that the data has, so that a person can ask for one of them. */
function columnsText(atlas: Atlas): string {
  const { measures, sets } = atlas.full
  const lists = [...sets.values()].filter((s) => s.items.some((i) => i.nodes.length)).map((s) => s.label)
  const all = [...measures.values()].filter((m) => m.coverage > 0 && m.type !== 'text').map((m) => m.label)
  const some = all.length > 6 ? all.slice(0, 5) : all
  const own = [...some, ...lists].map(inside)
  const left = all.length - some.length
  if (!own.length) return ''
  return ` It has: ${listed(left ? [...own, `${left} more`] : own)}.`
}

/**
 * What the question asks for and the data does not have, in one sentence. `topic` has the words of the question without
 * the names of the model, because `Risk and compliance` does not ask for a risk. The links tell the risk of a failure.
 */
export function lacksIn(
  topic: string,
  /** The same words as the person wrote them. A correction can lose a word that CapViz does not know. */
  plain: string,
  question: string,
  ideas: ReadonlySet<string>,
  atlas: Atlas,
  strange: readonly string[] = [],
): string | undefined {
  const lost = things.flatMap((t) => {
    const found = t.asked.exec(topic) ?? t.asked.exec(plain)
    if (!found || has(atlas, t)) return []
    if (t.name === 'risks' && ideas.has('fail') && atlas.full.written.length) return []
    return [t.name ?? plural(found[1])]
  })
  if (!lost.length) {
    const role = (r: string) => [...atlas.full.sets.values()].find((s) => s.role === r)
    const [projects, systems] = [role('programmes'), role('systems')]
    const money =
      projects && columnsOfItems(projects, atlas).some((c) => /cost|budget|spend|price/i.test(c.label))
    if (projects && !money && priced.test(topic)) lost.push(`the cost of a ${singularOf(projects.label)}`)
    if (systems && !systems.dated && expiry.test(topic) && /\b20\d\d\b|\bwhen\b/.test(topic))
      lost.push('the date when the support of a system ends')
    const other = beforeIn(question, atlas) ?? yearIn(question, atlas) ?? countedIn(topic, question, atlas)
    if (other) lost.push(other)
  }
  if (!lost.length && strange.length === 1) {
    // `What is the interest rate?` is about one thing only, and nobody knows it.
    const [what] = strange
    const about =
      /^\W*(?:what|how (?:much|high|large|big)) (?:is|are|was|were) (?:our |the )?(.+?)\W*$/iu.exec(
        question,
      )?.[1]
    if (about?.toLowerCase().endsWith(what.toLowerCase()))
      lost.push(/^\p{Lu}\p{Ll}/u.test(what) ? what : `the ${what}`)
  }
  if (!lost.length) return undefined
  return `Your data says nothing about ${listed(lost, 'or')}, so it does not answer this question.${columnsText(atlas)}`
}
const singularOf = (label: string) => inside(label).replace(/s$/, '')
