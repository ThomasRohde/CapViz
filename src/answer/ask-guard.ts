import type { Atlas } from '../model/atlas.js'
import type { ItemSet, Measure } from '../model/types.js'
import { monthNames, nameOf } from './ask-sentence.js'
import { placeText } from './ask-everyday.js'
import type { Match } from './ask-names.js'
import { wordsOf } from './ask-things.js'
import { ideasOf, isQuiet, spelled, split, stem } from './ask-words.js'
import type { Headline } from './types.js'

// A number is the answer only when it is about all that the question says. `How much money is in work the customer does
// not see?` wants a part, and the number of the complete model is then a wrong answer that looks right. Each fact goes
// through this file, whoever made it. It looks for each word of the question in the sentence of the fact, and it does
// not know how the fact was made. So a new kind of fact cannot lose a word without a word about it.

/** These say nothing about which part of the data the question wants. */
const free = new Set(
  (
    'capability capabilities total sum overall altogether combined together number amount figure ' +
    'value values level levels score scores rating share part parts percentage percent proportion fraction portion much many ' +
    'count year years yearly annual annually annum per compare compared comparison versus vs difference rank ranking list ' +
    'table responsible accountable charge own owns owned have has had hold holds run runs running use uses used using ' +
    'support supports supported cover covers contain contains include includes serve serves carry carries take takes ' +
    'get gets touch touches change changes changed manage manages belong belongs sit sits score scored need needs ' +
    'depend depends rely relies come comes from kind kinds type types kindly currently current now today business model map ' +
    'file data company bank organisation organization group domain domains area areas us goes end ends ended ending start ' +
    'starts finish finishes complete deliver delivers name names called there lot thing things pay pays paid paying ' +
    'everything whole entire anything must should shall may might ought going want wants like please supplier suppliers supply supplies provide provided delivered made bought state status mark marked'
  ).split(' '),
)
/** Small words that choose, and the words of a sentence that show that somebody took them. */
const choosing: readonly (readonly [RegExp, RegExp])[] = [
  [
    /^(?:not|no|nobody|noone|none|nothing|never|neither|without|except|excluding|excludes?|outside|besides|unless|lack|lacks|lacking|missing|apart|aside|ignoring|ignore|minus)$/,
    /\b(?:no|not|none|nobody|without|outside|each of the)\b/i,
  ],
  [/^(?:other|others|else|rest|remaining)$/, /\b(?:others?|rest)\b/i],
  [
    /^(?:most|least|highest|lowest|largest|biggest|smallest|greatest|fewest|top|bottom|half|quarter|weakest|strongest|poorest|worst|best|cheapest|costliest|dearest|priciest)$/,
    /\b(?:most|least|highest|lowest|fewest|first|last|same|worst|largest)\b/i,
  ],
  [
    /^(?:more|less|below|under|above|over|beyond|exceed\w*|fewer|higher|lower|bigger|larger|smaller|better|worse)$/,
    /\b(?:more|less|fewer|higher|lower|below|above|at least|at most|low|high|yes|no|same)\b|, and /i,
  ],
  [
    /^(?:before|after|since|until|till|ago|recent|recently|latest|earliest|first|last|next|previous|soon|later)$/,
    /\b(?:before|after|since|until|till|by|in|within|during|from|first|last|earlier|later|both)\b|, and | and /i,
  ],
  [
    /^(?:new|simple|wrong|right|possible|possibly|different|only|alone|real|full|whole|if|when|why|where)$/,
    /./,
  ],
]
/** These are right for some facts only: `The average per domain` is no ranking, and nobody sells an application. */
const needs: readonly (readonly [RegExp, RegExp])[] = [
  [/^(?:average|mean|typical|median)$/, /\bmean\b/i],
  [
    /^(?:sell|sells|selling|sold|offer|offers|make|makes|making|produce|produces)$/,
    /\b(?:products?|vendors?|suppliers?)\b/i,
  ],
  [/^(?:people|persons?)$/, /\b(?:owners?|units?|people|staff|fte|teams?|departments?|managers?)\b/i],
  [/^(?:times?|days?)$/, /\b(?:time|days?|months?|hours?|before|after|(?:in|since) 20\d\d|review\w*)\b/i],
  [/^(?:able|move|moves|moving|help|helps|play|plays|call|calls|present|feel|hear)$/, /$^/],
  // The cost of today is not what a bank should spend, and not the price of a change.
  [
    /^(?:must|should|shall|might|ought|will|would|could)$/,
    /\b(?:with|state|support|below|above|target|(?:start(?:s|ed)?|end(?:s|ed)?|runs?) (?:in|on|by|from|since|until|till|before|after|first|last))\b/i,
  ],
  [/^chang(?:e|es|ed|ing)$/, /\b(?:projects?|programmes?|programs?|initiatives?|change)\b/i],
  [
    /^(?:starts?|starting|ends?|ended|ending|finish|finishes|complete|deliver|delivers|delivered)$/,
    /\b(?:(?:start(?:s|ed)?|end(?:s|ed)?|runs?) (?:in|on|by|from|since|until|till|before|after|first|last)|support)\b/i,
  ],
  [
    /^(?:suppliers?|supply|supplies|provided?|bought|made)$/,
    /\b(?:vendors?|suppliers?|applications?|systems?|with)\b/i,
  ],
]
/** The state that something is in: `the projects on hold`, `the shared applications`, `what is out`. */
const states =
  /\b(?:on (?:hold|track|time)|in (?:place|use|progress|scope)|going on|run(?:ning)? out(?! of)|up for|out of(?! (?:\w+ )?support)|(?:is|are|be|was|were) (?:off|out|up|down|on|in)(?=$| \^)|live|gone|spare)\b/gu
/** What the money is for: `How much do we spend on data?` is not about all money. */
const object =
  /\b(?:spend|spent|spending|pay|paid|paying|costs?|budget|money) (?:\p{L}+ )?(?:(?:on|for|to|into|of) |(?=(?:the |our |all )*(?:owners?|managers?|staff)))(?:the |our |all |this |these |any |some )*(it|managers?|staff|support|data|change|use|charge|value|values|levels?|list|lists|model|models|table|tables|status|parts?|cover|score|scores|number|numbers|owners?|need|needs|name|names|maps?|supply|suppliers?)\b/gu
/** Pay for a person is a salary. */
const salary =
  /\b(pay|paying|paid) (?:the |our |all )*(?:capability )?(?:owners?|managers?|people|staff|employees|teams?|directors?)\b/gu
/** A word before a capability or a thing of a list chooses too. */
const before = (list: string) =>
  new RegExp(
    `\\b(?!(?:need|spend|kind|inde)\\b)(\\p{L}{2,}(?:ed|ing)|real|full|made|sold|bought|paid|known|current|existing) (?:capabilit(?:y|ies)|${list})\\b`,
    'gu',
  )
/** A noun here, and a verb in `the systems that support Payments`. */
const noun =
  /\b(?:have|has|having|with|without|need|needs|lose|loses|lost|under|in|no|get|gets|still) (support|change|changes|use|cover)\b/gu

/** These choose too, and no sentence of CapViz has them. */
const strangers = /^(?:new|newest|simple|wrong|if|why)$/

/** Words of one meaning: `expensive` is in a sentence about a cost. */
const near = (w: string, said: ReadonlySet<string>, ideas: ReadonlySet<string>) =>
  said.has(stem(w)) || ideasOf(stem(w)).some((i) => ideas.has(i))
/** An idea such as `most` or `time` is in too many words to tell something. */
const vague = new Set([
  'most',
  'time',
  'everything',
  'show',
  'order',
  'spread',
  'far',
  'improve',
  'change',
  'learn',
  'size',
])

/**
 * `The strong capabilities` and `the ones that are strong` choose. `How strong`, `the most expensive` and `more mature`
 * ask for the amount.
 */
const adjective =
  /(?<!\b(?:most|least|more|less|how|as|so|too) )\b(strong|good|mature|weak|poor|bad|immature|expensive|costly|cheap|important|unimportant|strategic|critical|key|core|vital|essential|crucial)\b/gu

/** The idea of the words for each list: a team, a department and a manager are all owners. */
const kinds: Readonly<Record<string, string>> = {
  units: 'who',
  systems: 'system',
  products: 'product',
  journeys: 'journey',
  programmes: 'project',
  goals: 'goal',
}

const digit = /^\d/
/** A word that chooses some capabilities, such as `weak`, `not`, `below` or a number. */
export const chooses = (w: string) =>
  digit.test(w) || isJudging(w) || choosing.slice(0, 5).some(([re]) => re.test(w))
/** A word such as `weak`. It chooses capabilities only before their name: `the weak capabilities`. */
export const isJudging = (w: string) => [...w.matchAll(adjective)].length > 0
const numbers = (text: string) =>
  (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => Number(n.replace(/,/g, '')))
const spoken = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ')

/** The question without the words that a filter took. A filter knows each of its words, or there is no filter. */
export function without(question: string, taken: string): string {
  // A name can stand between the words, such as in `weak capabilities §0 without a project`.
  for (const part of taken.split(/§\d/).map((x) => x.trim())) {
    const at = part ? question.toLowerCase().indexOf(part.toLowerCase()) : -1
    if (at >= 0) question = question.slice(0, at) + ' ' + question.slice(at + part.length)
  }
  return question
}

/**
 * The words of the question that the fact is not about. Nothing left means that the fact answers all of it. `question`
 * is in plain words.
 */
export function leftOver(
  question: string,
  names: readonly Match[],
  fact: Pick<Headline, 'text' | 'proof'>,
  atlas: Atlas,
  full: readonly string[] = [],
): string[] {
  const { columns } = fact.proof
  const text = `${fact.text} ${columns.join(' ')}`
  const told = split(text)
  const said = new Set(told.map(stem))
  const ideas = new Set(told.flatMap((w) => [...ideasOf(stem(w))]).filter((i) => !vague.has(i)))
  // `Which owner` is about the organisation units, and both are words for one list.
  for (const c of [...atlas.sets.values(), ...atlas.measures.values()] as (ItemSet | Measure)[]) {
    const own = split(c.label).map(stem)
    if (own.length && own.every((s) => said.has(s)))
      for (const i of ideasOf(stem(c.role ?? ''))) if (!vague.has(i)) ideas.add(i)
  }
  // The rows of a ranking are the items of one list, and then the question can use each word for this list.
  const { rows } = fact.proof
  for (const set of atlas.sets.values()) {
    const items = new Set(set.items.map((i) => i.name))
    if (!rows.length || !rows.every((r) => items.has(r.name))) continue
    for (const w of split(set.label)) said.add(stem(w))
    const idea = kinds[set.role ?? '']
    if (idea) ideas.add(idea)
  }
  // The names in the question are in the sentence, or in the rows when the sentence only counts.
  const known = new Set<string>()
  const lower = ` ${split(text).join(' ')} `
  for (const n of names) {
    const { is } = n
    const own = is.kind === 'item' ? [is.item.name] : n.place ? [] : [is.node.name, is.node.short]
    if ([...own, nameOf(n)].some((x) => lower.includes(` ${split(x).join(' ')} `)))
      for (const x of [...own, n.text]) for (const w of split(x)) known.add(stem(w))
  }
  // `None of 191 capabilities fits` is a number, and it does not say that the question leaves something out.
  const says = fact.text.replace(/\b(?:none of|no (?:other )?capabilit(?:y|ies) (?:fits?|stops?))\b/gi, ' ')
  const values = numbers(text)
  const named = (n: number) =>
    n > 1 && rows.length >= n && rows.slice(0, n).every((r) => fact.text.includes(r.name))
  const today = atlas.today()
  const year = today ? Math.floor(today / 12) : undefined
  const all = spelled(question, full)
  const line = all.join(' ')
  const lists = [...atlas.sets.values()].map(wordsOf).join('|') || 'items'
  const out = [adjective, noun, states, object, salary, before(lists)]
    .flatMap((re) => [...line.matchAll(re)])
    .flatMap(([w, own]) => (own ?? w).split(' '))
    .filter((w) => !said.has(stem(w)) && !/^(?:is|on|in|of|up|be)$/.test(w))
  all.forEach((w, i) => {
    const [, place] = /^(\d+)(?:st|nd|rd|th)$/.exec(w) ?? []
    if (place) {
      // `The 1st of July` is a day.
      const day = all[i + 1] === 'of' || monthNames.some((m) => m.split('|').includes(all[i + 1]))
      if (!fact.text.includes(` ${placeText(Number(place))} `) && !(day && values.includes(Number(place))))
        out.push(w)
      return
    }
    if (digit.test(w)) {
      const v = Number(w.replace('%', '').replace(',', '.'))
      // An amount for a year is an amount of now, when the column does not tell another year.
      const now = v === year && !/\b20\d\d\b/.test(columns.join(' '))
      // A domain is at level 1.
      if (v === 1 && all[i - 1] === 'level' && /\bdomains?\b/.test(fact.text)) return
      // `The top 5 domains` are five names in the sentence.
      if (
        !/^(?:than|below|under|above|over|of|least|most|level|is|=|<|>)$/.test(all[i - 1] ?? '') &&
        named(v)
      )
        return
      // `20 million` is 20,000 for a column in thousands, and 20,000,000 for one in euro.
      const large = /^(?:million|billion|thousand|bn|mn|m|k)$/.test(all[i + 1] ?? '')
      const same = (x: number) =>
        [1, 1e3, 1e6].some((n) => x * n === v || (large && Math.abs(x - v * n) < 1e-6 * x))
      if (!values.some(same) && !now) out.push(w)
      return
    }
    const at = spoken.indexOf(w)
    if (at > 1) {
      if (!values.includes(at) && !named(at)) out.push(w)
      return
    }
    if (known.has(stem(w)) || said.has(stem(w))) return
    const need = needs.find(([re]) => re.test(w))
    if (need) {
      // `What does it cost to sell furniture?` is about the furniture.
      const usual = /^(?:these|those|the same|same)$/.test(all[i - 1] ?? '') && /^(?:days?|times?)$/.test(w)
      if (!usual && !need[1].test(text) && !(all[i - 1] === 'to' && w === 'sell')) out.push(w)
      return
    }
    const small = choosing.find(([re]) => re.test(w))
    if (small) {
      // `In the next year` and `last reviewed` are a date, and the date has its own words.
      if (strangers.test(w) || !small[1].test(says)) out.push(w)
      return
    }
    if (free.has(w) || isQuiet(w)) return
    if (near(w, said, ideas)) return
    // A word for good or bad work, after `most` or `how`, asks for the maturity.
    if (/^(?:im)?mature$|^(?:strong|good|weak|poor|bad)$/.test(w) && said.has(stem('maturity'))) return
    // A word that goes together with a number, such as `EUR 5 million`.
    if (
      /^(?:million|billion|thousand|bn|mn|m|k|eur|euros?|dollars?|usd|dkk|kroner|points?|months?|hours?|days?)$/.test(
        w,
      ) &&
      digit.test((all[i - 1] ?? '') + (all[i + 1] ?? ''))
    )
      return
    out.push(w)
  })
  return [...new Set(out)]
}

/** The words that CapViz did not use, as the person wrote them, from the first one to the last one. */
export function unusedText(question: string, plain: string, unused: readonly string[]): string {
  // `The 3rd most expensive` is `the third most expensive` in the words of the person.
  const left = unused.map((w) => {
    const place = /^\d+(?=(?:st|nd|rd|th)$)/.test(w) ? placeText(parseInt(w, 10)) : w
    return new RegExp(`\\b${place}\\b`, 'i').test(question) ? place : w
  })
  const at = (text: string, some = false) => {
    const words = [...text.matchAll(/[\p{L}\p{N}'’%-]+/gu)]
    const places = words.flatMap((m, i) => (left.includes(m[0].toLowerCase()) ? [i] : []))
    const found = new Set(places.map((i) => words[i][0].toLowerCase()))
    if ((found.size < left.length && !some) || !places.length) return undefined
    const [first, end] = [words[places[0]], places.at(-1)!]
    // `3 days` is easier to read than `3`.
    const counts = /^\d|^(?:second|third|(?:four|fif|six|seven|eigh|nin|ten)th)$/i
    const last = (counts.test(words[end][0]) && words[end + 1]) || words[end]
    return text.slice(first.index, last.index + last[0].length)
  }
  return at(question) ?? at(plain) ?? at(question, true) ?? left.join(' ')
}
