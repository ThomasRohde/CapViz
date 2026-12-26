import type { Atlas } from '../model/atlas.js'
import type { ItemSet, Measure } from '../model/types.js'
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
    // `Which goal is at risk?` asks for a weak part, and not for a list of risks.
    asked: /(?<!\bat )\b(?:risks?|risky|riskier|riskiest)\b/i,
    name: 'risks',
    roles: ['risk', 'risks'],
    label: /risk|threat|exposure/i,
  },
  {
    asked: /\b(?:revenues?|turnover|sales figures|income)\b/i,
    name: 'revenue',
    label: /revenue|turnover|sales|income/i,
  },
  {
    asked: /\b(?:profits?|profitab\w+|earnings|ebit\w*|margins?)\b/i,
    name: 'profit',
    label: /profit|earning|ebit|margin/i,
  },
  {
    asked: /\b(?:customer satisfaction|nps|net promoter\w*|churn|complaints?)\b/i,
    name: 'customer satisfaction',
    label: /satisf|nps|promoter|churn|complaint/i,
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
    asked: /\b(?:fte|ftes|headcount|employees|staff|workforce)\b/i,
    name: 'the number of people',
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
  { asked: /\b(?:dependenc\w+|depends?|relies)\b/i, name: 'dependencies', roles: ['links'] },
]

const has = (atlas: Atlas, { roles = [], label, list }: Thing) => {
  const fits = (c: Measure | ItemSet) => roles.includes(c.role ?? '') || !!label?.test(c.label)
  const words = (m: Measure) => m.type === 'category' || m.type === 'text'
  return (
    (roles.includes('links') && atlas.full.written.length > 0) ||
    [...atlas.full.measures.values()].some((m) => m.coverage > 0 && (!list || words(m)) && fits(m)) ||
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

/**
 * What the question asks for and the data does not have, in one sentence. `topic` has the words of the question without
 * the names of the model, because `Risk and compliance` does not ask for a risk. The links tell the risk of a failure.
 */
export function lacksIn(topic: string, ideas: ReadonlySet<string>, atlas: Atlas): string | undefined {
  const lost = things.flatMap((t) => {
    const found = t.asked.exec(topic)
    if (!found || has(atlas, t)) return []
    if (t.name === 'risks' && ideas.has('fail') && atlas.full.written.length) return []
    return [t.name ?? plural(found[1])]
  })
  if (!lost.length) return undefined
  return `Your data says nothing about ${listed(lost, 'or')}, so it does not answer this question.`
}
