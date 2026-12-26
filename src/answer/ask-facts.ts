import type { Atlas } from '../model/atlas.js'
import { insideText, levelName, modelCount } from '../model/count.js'
import { damage, failedThings, failing, failures, usualFailure } from '../model/worst.js'
import type { Item, ItemSet, Measure, Node } from '../model/types.js'
import type { Match } from './ask-names.js'
import { givenAbove } from './ask-things.js'
import { inside, maybeColumn, namesOf } from './filter-columns.js'
import { withUnit } from './filter-read.js'
import { lastLevel } from './filter.js'
import { listed, many, number, percent } from './say.js'
import type { Fact, Headline, ProofRow } from './types.js'

// Some questions want one number: `What is our total cost?`, `How many owners do we have?` No picture has this number
// as its answer, so CapViz tells it first, and the picture comes after it.

const label = (m: Measure) => inside(m.label)
const amount = (m: Measure, v: number) => withUnit(Number(v.toFixed(2)), m.type === 'date' ? '' : m.unit)
const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length

/** What the question is about: the complete model, one part of it, or the capabilities of an owner or a system. */
interface Whole {
  /** How many of the capabilities also belong to another one of the same kind, such as two products. */
  shared?: number
  /** `Payments`, or nothing for the complete model. */
  name?: string
  leaves: readonly Node[]
  node?: Node
}
function wholeOf(names: readonly Match[], atlas: Atlas): Whole | undefined {
  const [one, ...more] = names
  if (!one) return { leaves: atlas.leaves }
  if (more.length || !one.full) return undefined
  const { is } = one
  if (is.kind !== 'item') {
    const node = atlas.find(is.node.id)
    return node && { name: node.name, leaves: node.leaves, node }
  }
  const items = atlas.sets
    .get(is.set.id)
    ?.items.filter((i: Item) => i.name === is.item.name || one.spellings.includes(i.name))
  const leaves = [...new Set(items?.flatMap((i) => i.nodes))]
  const set = atlas.sets.get(is.set.id)
  const shared = leaves.filter(
    (l) => (set?.items.filter((i) => i.nodes.includes(l)).length ?? 0) > 1,
  ).length
  return leaves.length ? { name: is.item.name, leaves, shared } : undefined
}

/** How many capabilities have no value. A sum or a mean without them is not the complete truth. */
const missing = (leaves: readonly Node[], known: number) => {
  const none = leaves.length - known
  return none
    ? ` ${number(none)} of ${many(leaves.length, 'capability has', 'capabilities have')} no value, and ${none === 1 ? 'it is' : 'they are'} not in it.`
    : ''
}

function valueFact(atlas: Atlas, m: Measure, whole: Whole): (Headline & { measure: string }) | undefined {
  const values = whole.leaves.flatMap((n) => {
    const v = atlas.number(m, n)
    return v === undefined ? [] : [v]
  })
  if (!values.length || (m.aggregate !== 'sum' && m.aggregate !== 'mean')) return undefined
  const sum = m.aggregate === 'sum'
  const { name, leaves, node } = whole
  // A domain can have an amount of its own that its capabilities do not give. Each picture uses that one too.
  const own = node ? atlas.number(m, node) : name === undefined ? atlas.overall(m) : undefined
  const v = own ?? (sum ? values.reduce((a, b) => a + b, 0) : mean(values))
  // The parts of what the question names, or the domains of the model.
  const parts = (node ? node.children : name === undefined ? atlas.domains : []).flatMap((n) => {
    const own = atlas.number(m, n)
    return own === undefined ? [] : [{ n, own }]
  })
  const all = sum ? (atlas.overall(m) ?? 0) : 0
  const rows: ProofRow[] = parts
    .sort((a, b) => b.own - a.own)
    .map(({ n, own }) => ({
      id: n.id,
      name: n.name,
      values: [Number(own.toFixed(2)), ...(sum && v ? [Number(((100 * own) / v).toFixed(1))] : [])],
    }))
  const level = levelName(atlas) && ' ' + levelName(atlas)
  const of = name === undefined ? '' : ` of ${name}`
  const text = sum
    ? name === undefined
      ? `The total ${label(m).replace(/^total /, '')} is ${amount(m, v)}`
      : `${name} has ${amount(m, v)} of ${label(m)}, ${percent(all ? v / all : 0)} of the total`
    : `The mean ${label(m).replace(/^mean /, '')}${of} is ${amount(m, v)}`
  return {
    text,
    measure: m.id,
    nodes: node ? [node.id] : [],
    proof: {
      how:
        ((own === undefined ? undefined : givenAbove(atlas, m, whole)) ??
          (sum
            ? `This is the sum of the ${label(m)} of ${many(values.length, 'capability', 'capabilities')}${of}${level}.`
            : `This is the mean of ${many(values.length, 'capability', 'capabilities')}${of}${level}. The scale goes from ${number(m.domain[0])} to ${number(m.domain[1])}.`)) +
        missing(leaves, values.length) +
        (sum && whole.shared
          ? ` Others use ${number(whole.shared)} of these capabilities also, so this is not the cost of ${name} alone.`
          : ''),
      columns: rows.length ? [m.label + (m.unit && ` (${m.unit})`), ...(sum && v ? ['Part (%)'] : [])] : [],
      rows,
    },
  }
}

/** `The model has 12 capability owners`, with their names. */
function setFact(atlas: Atlas, word: string, words: string): Headline | undefined {
  const column = maybeColumn(atlas, word)
  if (!column || (column.kind !== 'set' && column.kind !== 'words')) return undefined
  const set: ItemSet | undefined = column.set
  // A part of the model has only the things with a capability in it, and the complete model has all of them.
  const whole = atlas.options.focus === undefined
  const rows = set
    ? set.items.filter((i) => whole || i.nodes.length).map((i) => ({ name: i.name, count: i.nodes.length }))
    : // `ann` and `Ann Hill` are two words for one name.
      [...new Set(namesOf(atlas, column).values())].map((name) => ({
        name,
        count: atlas.leaves.filter((n) => column.of(n) === name).length,
      }))
  if (!rows.some((r) => r.count)) return undefined
  rows.sort((a, b) => b.count - a.count)
  const idle = rows.filter((r) => !r.count).length
  // `34 technology` is no text, so a list with a name in the singular gets the usual word for it.
  const plural = set && /s$/.test(set.label) ? inside(set.label) : words + 's'
  const one = rows.length === 1
  return {
    text: `The model has ${number(rows.length)} ${one ? words : plural}${rows.length < 5 ? `: ${listed(rows.map((r) => r.name))}` : ''}`,
    nodes: [],
    proof: {
      how: `These are all names in ${column.title}${idle ? `. ${number(idle)} of them ${idle === 1 ? 'has' : 'have'} no capability` : ' that have a capability'}.`,
      columns: ['Capabilities'],
      rows: rows.map((r) => ({ name: r.name, values: [r.count] })),
    },
  }
}

/** `How many owners do we have?`, and not `How many old systems must leave?`, because that wants another number. */
const count =
  /^(?:.*\b(?:tell me|show me|know|and|so|please|what is the|what's the|the)\s+)?(?:how many|number of|count of) (?:(?:different|business|own|separate) )?[\p{L}-]+(?: (?:do|does|did|are|is|have|has|we|you|there|the|our|my|in|of|on|at|this|model|map|file|bank|company|organisation|total|all|altogether|exist|now|today|currently|got|own|use|work|sell|offer|make|run|support|manage|operate))*\W*$/iu
const total = /\b(?:total|in total|sum|altogether|how much)\b/i
const average = /\b(?:average|mean|overall)\b|^\s*how (?:mature|good|strong) (?:are|is) (?:we|our|the)\b/i
/** `What is our maturity?` wants the mean, because a model has no other one number for it. */
const state =
  /^\s*what(?: is|'s) (?:our|the)(?: current| own)? (?:maturity|target)(?: (?:of|in) [^?]+)?\??\s*$/i
/** `What does Payments cost?`, `What do we spend on Payments?`, and for the complete model `What is our run cost?`. */
const price = /^\s*what (?:does|do|is|are) /i
const bill =
  /^\s*what (?:is|are) (?:our|the)(?: \w+){0,2} (?:costs?|spend|spending|budget)(?: \d{4})?\??\s*$/i
/** `Which owner has the highest total cost?` wants a name, and not a number. */
const others =
  /\b(?:which|who|where|why|per|by|each|every|most|least|highest|lowest|largest|biggest|top|compare\w*|if|below|above|without|no|than|weak|old|need|needs)\b/i

const sets: readonly [RegExp, string, string][] = [
  [/\b(?:owners?|teams?|departments?|units?|managers?)\b/i, 'units', 'owner'],
  [/\b(?:systems?|applications?|apps?)\b/i, 'systems', 'system'],
  [/\bproducts?\b/i, 'products', 'product'],
  [/\bjourneys?\b/i, 'journeys', 'journey'],
  [/\b(?:projects?|programmes?|programs?|initiatives?)\b/i, 'programmes', 'project'],
  [/\b(?:goals?|objectives?)\b/i, 'goals', 'goal'],
]

/** `What are our single points of failure?` It is the ranking of all failures, the worst one first. */
export function failureFact(question: string, names: readonly Match[], atlas: Atlas): Fact | undefined {
  if (!/\bsingle[- ]points?[- ]of[- ]failures?\b/i.test(question) || names.length) return undefined
  if (!atlas.full.written.length) return undefined
  // The picture of an outage and the command `rank` take the same failures, so they name the same one.
  const at = failing(atlas)
  const all = failures(at)
  const rows = all.filter((r) => r.others)
  const [worst] = rows
  if (!worst) return undefined
  const { hours } = usualFailure
  const tie = rows.filter((r) => Math.abs(r.hours - worst.hours) < 1e-6).length > 1
  const things = failedThings(at, all)
  return {
    text: `${worst.name} is ${tie ? 'one of the worst single points' : 'the worst single point'} of failure: ${many(worst.others, 'other capability stops', 'other capabilities stop')} too, with ${damage(worst)} down in all`,
    nodes: [worst.id],
    proof: {
      how: `CapViz stops each of the ${things} for ${hours} hours, with all that is inside it, and follows the links. The worst one has the most hours down in all, at the lowest level of the model. The rows are the ${number(rows.length)} that stop others, the worst one first.`,
      columns: ['Hours down in all', 'Others that stop', 'Down too long'],
      rows: rows.map((r) => ({
        id: r.id,
        name: r.name,
        values: [Number(r.hours.toFixed(1)), r.others, r.breaches],
      })),
    },
    look: { view: 'outage', params: { capability: worst.id, hours }, asked: question },
  }
}

/** The one number that a question asks for, with its proof, or nothing when the question asks for something else. */
export function factIn(
  question: string,
  ideas: ReadonlySet<string>,
  names: readonly Match[],
  named: readonly (Measure | ItemSet)[],
  atlas: Atlas,
): Fact | undefined {
  const found = numberIn(question, ideas, names, named, atlas)
  if (!found) return undefined
  const { measure, ...fact } = found
  const land = measure !== undefined && atlas.measures.get(measure)?.aggregate === 'sum'
  const [node] = names.flatMap((n) => (n.is.kind === 'item' ? [] : [n.is.node]))
  return {
    ...fact,
    look: {
      view: land ? 'territory' : 'map',
      ...(measure && { encode: { [land ? 'size' : 'color']: measure } }),
      ...(node && fact.nodes.length && { focus: node.id }),
      asked: question,
    },
  }
}

function numberIn(
  question: string,
  ideas: ReadonlySet<string>,
  names: readonly Match[],
  named: readonly (Measure | ItemSet)[],
  given: Atlas,
): (Headline & { measure?: string }) | undefined {
  if (others.test(question)) return undefined
  const atlas = lastLevel(given)
  const measures = [...atlas.measures.values()].filter((m) => m.coverage > 0 && m.type === 'number')
  const role = (r: string) => measures.find((m) => m.role === r)
  // The name in the question is not a condition: `How many capabilities are in Payments?`
  const plain = names.reduce((q, n) => q.replace(n.text, ' '), question).replace(/ {2,}/g, ' ')
  if (count.test(plain)) {
    const people = /\bhow many (?:people|fte|ftes|staff|employees)\b/i.test(plain) && role('people')
    const whole = wholeOf(names, atlas)
    if (people) return whole && valueFact(atlas, people, whole)
    if (/\b(?:links?|dependenc(?:y|ies)|connections?)\b/i.test(question) && !names.length) {
      const n = given.full.input.links?.length ?? 0
      return n
        ? {
            text: `The model has ${many(n, 'dependency', 'dependencies')}`,
            nodes: [],
            proof: {
              how: 'This is the number of links in the model, as the file has them.',
              columns: [],
              rows: [],
            },
          }
        : undefined
    }
    if (/\bdomains?\b/i.test(question) && !names.length)
      return {
        text: `The model has ${many(atlas.domains.length, 'domain')}`,
        nodes: [],
        proof: {
          how: 'These are the capabilities at level 1.',
          columns: ['Capabilities at the lowest level'],
          rows: atlas.domains.map((n) => ({ id: n.id, name: n.name, values: [n.leaves.length] })),
        },
      }
    if (/\b(?:capabilit(?:y|ies)|levels?)\b/i.test(question)) {
      if (names.length && !whole?.node) return undefined
      const rows = (whole?.node ? whole.node.children : atlas.domains).map((n) => ({
        id: n.id,
        name: n.name,
        values: [n.leaves.length],
      }))
      return {
        text: whole?.node
          ? `${whole.node.name} has ${insideText(atlas, whole.node)}`
          : `The model has ${modelCount(atlas)}`,
        nodes: whole?.node ? [whole.node.id] : [],
        proof: {
          how: 'The rows have the number of capabilities at the lowest level.',
          columns: ['Capabilities at the lowest level'],
          rows,
        },
      }
    }
    const set = names.length ? undefined : sets.find(([words]) => words.test(question))
    return set && setFact(atlas, set[1], set[2])
  }
  const sums = named.filter((c): c is Measure => measures.includes(c as Measure))
  const cost = ideas.has('money') ? role('cost') : undefined
  if (total.test(question) || (ideas.has('money') && (names.length ? price : bill).test(question))) {
    const m = sums.find((x) => x.aggregate === 'sum') ?? cost
    const whole = m?.aggregate === 'sum' ? wholeOf(names, atlas) : undefined
    if (whole) return valueFact(atlas, m!, whole)
  }
  if (average.test(question) || state.test(question)) {
    const m = /\b(?:target|to-be)\b/i.test(question)
      ? role('target')
      : (sums.find((x) => x.aggregate === 'mean') ??
        (/\b(?:maturity|mature|good|strong)\b/i.test(question)
          ? role('maturity')
          : /\bimportance\b/i.test(question)
            ? role('importance')
            : undefined))
    const whole = m && wholeOf(names, atlas)
    if (whole) return valueFact(atlas, m!, whole)
  }
  return undefined
}
