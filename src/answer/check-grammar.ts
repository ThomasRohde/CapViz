import { nameAt, namesOf } from './check-names.js'
import type { Named } from './check-names.js'
import { quantityAt, tokensOf, trailAt } from './check-words.js'
import type { Quantity, Token } from './check-words.js'
import type { Metric, UnitWord, World } from './check-world.js'
import type { Measure } from '../model/types.js'

// A sentence becomes a row of symbols. Then a small number of patterns can read it, because each meaning has one
// symbol: `costs`, `spends` and `yearly spend` are all the measure for money. A word that has no meaning here gets the
// symbol W, and no pattern accepts it. So CapViz never judges a sentence that it understands only in part.

export interface Symbol {
  /** One capital letter with a number for a thing with a meaning, or a small word. */
  sign: string
  from: number
  to: number
  /** The first token, and the one after the last. */
  first: number
  last: number
  name?: Named
  metric?: Metric
  quantity?: Quantity
  unit?: UnitWord
  /** For `largest` and `weaker`: more is 1, and less is -1. */
  direction?: 1 | -1
  /** A role, or `size` for a word such as `largest`, which does not say what it compares. */
  about?: string
  set?: string
  /** 2 for `the second largest`. */
  rank?: number
  /** A value in words, such as `high risk`. */
  kind?: { measure: Measure; value: string; label: string }
  /** The start of a date, such as `2024-09`, to compare with the dates of the data. */
  date?: string
}

/** Words with the same meaning. A phrase wins from a shorter one. */
const table: Readonly<Record<string, string>> = {
  '': `the|a|an|our|own|now|today|currently|right now|at the moment|at present|still|already|also|even|overall|
    actually|really|clearly|in fact|as well|itself|themselves|alone|here|by far|all in all|entire|whole|per year|
    a year|each year|every year|yearly|annually|annual|per annum|of course|a mere|as of today|some of|both|so far|again|
    exactly|very|own|of them all|"|“|”|'|’|‘|'s|’s|-|*|•|#`,
  be: `is|are|be|being|remain|remains|stay|stays|sit|sits|stand|stands|lie|lies|rank|ranks|is rated|are rated|is scored|
    are scored|is ranked|are ranked|is now|comes out|come out|is assessed|are assessed|means|equals`,
  score: 'score|scores|rate|rates|rating',
  have: `has|have|having|shows|show|reports|report|has got|have got|counts|includes|include|contains|contain|owns|
    is responsible for|are responsible for|is accountable for|are accountable for`,
  with: 'with',
  take: `takes|take|taking|gets|get|receives|receive|uses|use|consumes|consume|absorbs|absorb|eats|eat|eats up|
    accounts for|account for|makes up|make up|represents|represent|holds|hold|swallows|carries|carry|claims|is given|
    are given|gets through|ties up`,
  goto: `goes to|go to|goes into|go into|goes on|is spent on|are spent on|is spent in|are spent in|sits in|sit in|
    lies in|flows to|flows into|comes from|come from|belongs to|falls in|is with|goes toward|goes towards|is used by|
    are used by|is tied up in`,
  need: `needs|need|depends on|depend on|relies on|rely on|requires|require|is dependent on|are dependent on|
    depends directly on|depend directly on`,
  support: `is needed by|are needed by|supports|support|serves|serve|feeds|feed|supplies|supply`,
  only: 'only|just',
  nearly: 'nearly all|almost all|virtually all|practically all|close to all',
  allbut: 'all but|all except|everything but|everyone but',
  not: "not|isn't|aren't|doesn't|don't|does not|do not|is not|are not",
  no: 'no|none of|not one|not a single|none',
  notall: 'not all|not every|not all of|not every one of|not each of',
  all: 'all|every|every one of|every single|all of|each of',
  each: 'each|apiece',
  any: 'any',
  anyelse: 'anyone else|anybody else|everyone else|everybody else|all others|all the others|any other one',
  run: 'run|operate|manage',
  most: 'most',
  mostof: 'most of|the majority of|a majority of|the bulk of|the lion share of',
  least: 'least|fewest',
  more: 'more',
  less: 'less|fewer',
  than: 'than',
  as: 'as',
  of: 'of|out of|from the total of',
  in: 'in|within|inside|across|among',
  on: 'on',
  at: 'at',
  to: 'to',
  for: 'for',
  per: 'per',
  by: 'by',
  from: 'from',
  where: 'where',
  there: 'there',
  other: 'other|another',
  one: 'one of',
  mean: 'mean|average|avg|on average|typical',
  total: 'total|in total|sum|the sum of',
  below: 'below|under|beneath|behind|short of|away from|off|shy of|lower than',
  above: 'above|over|beyond|ahead of|higher than',
  lag: `lags|lag|trails|trail|misses|miss|falls short of|fall short of|is short of|are short of|lags behind|lag behind|
    trails behind`,
  reach:
    'reaches|reach|meets|meet|hits|hit|has reached|have reached|has met|have met|is on|are on|achieves',
  beat: 'exceeds|exceed|beats|beat|surpasses|surpass|tops',
  pt: 'point|points|percentage points|percentage point|pp|pts|level points',
  link: 'link|links|dependency|dependencies|connection|connections',
  share: 'share|part|portion|proportion|slice|chunk',
  together: 'together|combined|jointly|in sum',
  it: 'it|they|this|these|this one|that one',
  its: 'its|their',
  that: 'that|which|who',
  scale:
    'on a scale of|on a scale from 1 to|on a scale from 0 to|on a scale to|on the scale of|on a scale of 1 to|out of a possible',
  much: 'much|many',
  go: 'goes|go|moves|move|climbs|climb|rises|rise|grows|grow',
  last: `the last level|the lowest level|the bottom level|the deepest level|their last level`,
  deep: 'all levels|every level|all levels together',
  level: 'level',
  levels: 'levels',
  Kc: 'capability|capabilities',
  Kg: 'group|groups',
  Kd: 'domain|domains|business domains|business domain|top-level domains|top level domains',
  Ka: 'area|areas|part of the model|parts of the model|business area|business areas|ones|field|fields',
  Ko: 'others|other capabilities|other ones|other capability',
  and: 'and|&|plus|as well as',
  but: 'but|yet|however|;|–|—',
  or: 'or',
  brk: `because|so|although|though|even though|despite|while|whereas|therefore|thus|hence|so that|even so|in spite of|
    which is why|and so`,
  cond: `if|when|unless|until|before|after|once|except|excluding|besides|assuming|during|since|previously|then|
    without|formerly|by the end of`,
  mod: `must|should|could|can|cannot|can't|may|might|will|would|shall|needs to|need to|has to|have to|had|was|were|wants|
    want|did|used to|let us|let's|going to|won't|wouldn't|wasn't|weren't|please`,
}
const superlatives: [string, 1 | -1, string][] = [
  ['largest|biggest|greatest|main|leading|number one|no 1|top', 1, 'size'],
  ['smallest|tiniest', -1, 'size'],
  ['highest|maximum|deepest', 1, ''],
  ['lowest|minimum', -1, ''],
  [
    'weakest|worst|poorest|least mature|most immature|least developed|lowest rated|lowest scoring',
    -1,
    'maturity',
  ],
  ['strongest|best|most mature|highest rated|most developed|highest scoring', 1, 'maturity'],
  ['most expensive|costliest|priciest|most costly|highest cost|biggest spending', 1, 'cost'],
  ['cheapest|least expensive|least costly|lowest cost', -1, 'cost'],
  ['most important|most strategic', 1, 'importance'],
  ['least important|least strategic', -1, 'importance'],
  [
    `furthest from target|farthest from target|furthest from its target|farthest from its target|furthest below target|
    furthest behind target|furthest behind|furthest from the target|farthest from the target|furthest below its target`,
    1,
    'gap',
  ],
  [
    'closest to target|nearest to target|closest to its target|nearest to its target|closest to the target',
    -1,
    'gap',
  ],
]
const comparatives: [string, 1 | -1, string][] = [
  ['weaker|worse|poorer|less mature|less developed', -1, 'maturity'],
  ['stronger|better|more mature|more developed', 1, 'maturity'],
  ['more expensive|costlier|pricier|more costly', 1, 'cost'],
  ['cheaper|less expensive|less costly', -1, 'cost'],
  ['more important|more strategic', 1, 'importance'],
  ['less important|less strategic', -1, 'importance'],
  ['larger|bigger|greater', 1, 'size'],
  ['smaller', -1, 'size'],
  ['higher', 1, ''],
  ['lower', -1, ''],
  ['further from target|further from its target|further behind target|further below target', 1, 'gap'],
  ['closer to target|closer to its target|nearer to its target', -1, 'gap'],
]
/** The first form of an adjective, for `twice as expensive as`. */
const plains: [string, 1 | -1, string][] = [
  ['weak|poor|immature', -1, 'maturity'],
  ['strong|good|mature', 1, 'maturity'],
  ['expensive|costly', 1, 'cost'],
  ['cheap', -1, 'cost'],
  ['important|strategic', 1, 'importance'],
  ['large|big|great', 1, 'size'],
  ['small', -1, 'size'],
  ['high', 1, ''],
  ['low', -1, ''],
]
const words = (list: string) => list.split('|').map((w) => w.replace(/\s+/g, ' ').trim())

/** The words for a role, besides the name that the model gives. */
const roleWords: Readonly<Record<string, string>> = {
  maturity: 'maturity|maturity level|maturity score|maturity rating|level of maturity',
  target: 'target|targets|target maturity|target level|ambition|goal|goals|target score',
  gap: 'gap|gaps|shortfall|distance|maturity gap|gap to target|gap to the target|gap to its target|distance to target|gap to goal',
  cost: `cost|costs|spend|spends|spending|budget|budgets|money|expense|expenses|expenditure|yearly cost|yearly spend|
    yearly budget|annual cost|annual costs|annual spend|annual budget|total cost|total spend|total budget|run cost|costing`,
  importance: 'importance|strategic importance|priority',
  people: 'staff|people|fte|ftes|employees|headcount|staff members|full-time staff',
  tolerance: 'tolerance|impact tolerance',
  restart: 'restart time|recovery time|restart',
  advantage: 'lead|lead over the market|advantage|lead over the competition',
}
const setWords: Readonly<Record<string, string>> = {
  units: 'owner|owners|unit|units|team|teams|department|departments|organisation units|organisation unit',
  systems: 'system|systems|application|applications|app|apps',
  products: 'product|products|service|services',
  journeys: 'journey|journeys|value stream|value streams|customer journeys|customer journey',
  programmes:
    'programme|programmes|program|programs|project|projects|initiative|initiatives|change programmes',
}
const months =
  'january february march april may june july august september october november december'.split(' ')
const hours: Readonly<Record<string, number>> = { minute: 1 / 60, hour: 1, hr: 1, h: 1, day: 24, week: 168 }
/** `Tier 1`, `ISO 27001`: the number is a part of a name, also when the model does not have it. */
const numbered = new Set(
  `tier phase wave version basel horizon stage step release class type category chapter section page slide figure
  appendix priority week month quarter hour day year iso window room area zone region option scenario plan sprint act
  article rule no nr number`.split(/\s+/),
)

type Entry = Pick<Symbol, 'sign' | 'metric' | 'direction' | 'about' | 'set' | 'kind'>
/** The words of one picture: the fixed ones, and the names of its measures and its sets. */
export interface Vocabulary {
  map: Map<string, Entry>
  longest: number
  /** Names of measures that are common words, such as `Data`. A capability with this name wins. */
  soft: Set<string>
  index: ReturnType<typeof namesOf>
  /** The year of the data, and its month when the model has one. */
  asOf?: { year: number; month: number }
}
const keyOf = (text: string) =>
  tokensOf(text)
    .map((t) => t.low)
    .join(' ')

export function vocabularyOf(world: World): Vocabulary {
  const map = new Map<string, Entry>()
  const soft = new Set<string>()
  let longest = 1
  const add = (list: string, entry: Entry, over = false) => {
    for (const w of words(list)) {
      const key = keyOf(w)
      if (!key || (!over && map.has(key))) continue
      map.set(key, entry)
      longest = Math.max(longest, key.split(' ').length)
    }
  }
  for (const [sign, list] of Object.entries(table)) add(list, { sign })
  map.set('', { sign: '' })
  for (const [letter, rows] of [
    ['Z', superlatives],
    ['C', comparatives],
    ['A', plains],
  ] as const)
    for (const [list, direction, about] of rows) add(list, { sign: letter, direction, about }, true)

  const signOf = (m: Metric) => (m.role === 'target' ? 'T' : m.role === 'gap' ? 'G' : 'M')
  const taken = new Set<string>()
  // The measures in the picture come first, because two measures can have one role.
  for (const m of [...world.shown, ...world.metrics]) {
    const entry = { sign: signOf(m), metric: m }
    if (m.role && !taken.has(m.role) && roleWords[m.role]) {
      taken.add(m.role)
      add(roleWords[m.role], entry, true)
    }
  }
  for (const m of world.metrics) {
    if (!m.measure) continue
    const entry = { sign: signOf(m), metric: m }
    for (const name of [m.noun, m.measure.label, m.id]) {
      const key = keyOf(name)
      if (!key || (map.has(key) && m.role === 'aspect')) continue
      if (m.role === 'aspect') {
        soft.add(key)
        add(name + ' score|' + name + ' rating|' + name + ' maturity', entry, true)
      }
      add(name, entry, true)
      if (m.sum) add('total ' + name, entry, true)
    }
  }
  for (const m of world.full.measures.values()) {
    // A value such as `High` needs the name of its measure beside it. Alone, it is a common word.
    if (m.type === 'category')
      for (const { value, label } of m.categories)
        for (const v of new Set([value, label]))
          add(`${v} ${m.label}|${m.label} ${v}|${m.label} of ${v}|${m.label} is ${v}`, {
            sign: 'Q',
            kind: { measure: m, value, label },
          })
    if (m.type === 'date' && m.role === 'assessed')
      for (const verb of ['assessed', 'reviewed', 'rated', 'checked', 'updated'])
        add(`was last ${verb}|is last ${verb}|last ${verb}|was ${verb}`, {
          sign: 'V',
          kind: { measure: m, value: '', label: verb },
        })
  }
  // Without a target or a money measure, these words still have their meaning. Then the answer is unknown.
  for (const [role, list] of Object.entries(roleWords))
    if (!taken.has(role) && ['target', 'gap', 'cost', 'maturity'].includes(role))
      add(list, { sign: role === 'target' ? 'T' : role === 'gap' ? 'G' : 'M' })
  for (const s of world.full.sets.values()) {
    const entry = { sign: 'U', set: s.id }
    if (s.role && setWords[s.role]) add(setWords[s.role], entry)
    add(s.label, entry)
    add(s.id, entry)
  }
  const root = world.full.root?.name
  for (const name of [world.full.name, root, world.full.name.split(/\s+/).pop()])
    if (name) add(name, { sign: 'we' })
  add(
    'we|us|the model|the map|this model|this map|model|map|company|organisation|organization|business|enterprise|firm',
    {
      sign: 'we',
    },
  )
  const date = /^(\d{4})(?:-(\d{2}))?/.exec(world.full.input.asOf ?? '')
  return {
    map,
    longest,
    soft,
    index: namesOf(world.atlas),
    ...(date && { asOf: { year: Number(date[1]), month: Number(date[2] ?? 0) } }),
  }
}

/** A year, a month or a quarter. */
function timeAt(
  tokens: readonly Token[],
  i: number,
  v: Vocabulary,
): { length: number; now: boolean; date?: string } | undefined {
  const year = (t: Token | undefined) =>
    t && /^(?:19|20)\d\d$/.test(t.low) && !t.low.includes('.') ? Number(t.low) : undefined
  const t = tokens[i]
  const same = (y: number | undefined) => y !== undefined && y === v.asOf?.year
  const month = months.findIndex((m) => m === t.low || (m.slice(0, 3) === t.low && t.text !== t.low))
  const two = (n: number) => String(n).padStart(2, '0')
  // `9 June 2024`
  if (/^[1-9]\d?$/.test(t.low)) {
    const m = months.findIndex((name) => name === tokens[i + 1]?.low)
    const y = year(tokens[i + 2])
    return m >= 0 && y
      ? { length: 3, now: false, date: `${y}-${two(m + 1)}-${two(Number(t.low))}` }
      : undefined
  }
  if (month >= 0 && (t.low !== 'may' || year(tokens[i + 1]))) {
    const y = year(tokens[i + 1])
    return {
      length: y ? 2 : 1,
      now: same(y) && month + 1 === v.asOf?.month,
      ...(y && { date: `${y}-${two(month + 1)}` }),
    }
  }
  if (/^[qh][1-4]$/.test(t.low) || /^fy\d\d(?:\d\d)?$/.test(t.low))
    return { length: year(tokens[i + 1]) ? 2 : 1, now: false }
  if (year(t)) {
    // `2,030 capabilities` has a sign in it, but some people leave it out.
    const next = tokens[i + 1]
    const counts = next && /^[\p{L}%]/u.test(next.low) && v.map.get(next.low)?.sign.startsWith('K')
    if (counts || next?.low === '%' || (next?.low === '-' && tokens[i + 2]?.number))
      return counts ? undefined : { length: 1, now: false }
    return { length: 1, now: same(year(t)), date: t.low }
  }
  if (
    ['last', 'next', 'previous', 'past', 'coming'].includes(t.low) &&
    /^(?:year|month|quarter|week|decade|two|three|five|ten|few|\d+)s?$/.test(tokens[i + 1]?.low ?? '')
  )
    return { length: 2, now: false }
  if (['tomorrow', 'yesterday', 'soon', 'ago', 'later', 'earlier'].includes(t.low))
    return { length: 1, now: false }
  return undefined
}

const ranks = ['second', 'third', 'fourth', 'fifth']
const strong = (t: Token) => /^[\p{L}\p{N}]/u.test(t.low)

/**
 * Make the symbols of a sentence. A word can be the name of a capability and a word of the language, such as `People`.
 * `names` tells which one wins when the sentence does not make it clear.
 */
export function symbolsOf(
  tokens: readonly Token[],
  v: Vocabulary,
  names: 'capital' | 'always' | 'never',
): { symbols: Symbol[]; unclear: boolean } {
  const out: Symbol[] = []
  let unclear = false
  const push = (sign: string, i: number, length: number, more: Partial<Symbol> = {}) => {
    if (sign)
      out.push({
        sign: /^[A-Z]$/.test(sign) ? sign + out.length : sign,
        from: tokens[i].from,
        to: tokens[i + length - 1].to,
        first: i,
        last: i + length,
        ...more,
      })
  }
  const wordAt = (i: number) => {
    let key = '',
      found: { entry: Entry; length: number } | undefined
    for (let k = 0; k < v.longest && tokens[i + k]; k++) {
      const { low } = tokens[i + k]
      key += (k ? ' ' : '') + low
      const entry = v.map.get(key)
      if (entry) found = { entry, length: k + 1 }
    }
    return found
  }
  for (let i = 0; i < tokens.length; ) {
    const t = tokens[i]
    if (/^[.!?…]$/.test(t.low)) {
      // `approx. 5` and `vs. Payments` are not the end of a sentence.
      const cut =
        t.low === '.' &&
        t.glued &&
        ['approx', 'ca', 'c', 'vs', 'incl', 'excl', 'e.g', 'i.e'].includes(tokens[i - 1]?.low)
      if (!cut) push(t.low === '?' ? '?' : '.', i, 1)
      i++
      continue
    }
    if (/^[,:()[\]]$/.test(t.low)) {
      push(t.low === '[' ? '(' : t.low === ']' ? ')' : t.low, i, 1)
      i++
      continue
    }
    const word = wordAt(i)
    // `The second largest`: a place in a row.
    const rank = ranks.indexOf(t.low)
    if (rank >= 0 && wordAt(i + 1)?.entry.sign === 'Z') {
      push('R', i, 1, { rank: rank + 2 })
      i++
      continue
    }
    const exact = nameAt(v.index, tokens, i, true)
    if (exact && (!word || exact.length >= word.length)) {
      const plain = word && exact.length === word.length && word.entry.sign !== 'we'
      const label =
        plain &&
        v.soft.has(
          keyOf(
            tokens
              .slice(i, i + exact.length)
              .map((x) => x.text)
              .join(' '),
          ),
        )
      const capital = /^\p{Lu}/u.test(t.text)
      if (plain && !label) unclear ||= i === 0 || !capital || names !== 'capital'
      const take = !plain || label || names === 'always' || (names === 'capital' && capital)
      if (take) {
        push('E', i, exact.length, { name: exact })
        i += exact.length
        continue
      }
    }
    const deep = /^l([1-9])$/.exec(t.low)
    if (deep) {
      push('L', i, 1, { quantity: quantityAt(tokensOf(deep[1]), 0)!.q })
      i++
      continue
    }
    const time = timeAt(tokens, i, v)
    if (time) {
      // `Last assessed in December 2026` is about a date, also when it is the date of the data.
      if (time.now && !out.some((x) => x.sign.startsWith('V'))) {
        // The data is of this time, so the words say nothing new.
        if (['in', 'at', 'for', 'as', 'of'].includes(out[out.length - 1]?.sign)) out.pop()
        if (out[out.length - 1]?.sign === 'as') out.pop()
      } else push('D', i, time.length, { date: time.date })
      i += time.length
      continue
    }
    const amount = quantityAt(tokens, i)
    // `Most of`, `one of` and `below` without a number are words.
    const one = t.low === 'one' && tokens[i + 1]?.low === 'of' && !tokens[i + 2]?.number
    if (amount && !one && amount.end - i >= (word?.length ?? 0)) {
      const before = tokens[i - 1]
      const { q } = amount
      const bare = q.kind === 'number' && q.scale === 1 && !q.currency && t.number && !q.word
      const label =
        bare &&
        before &&
        !/[.,:;()]/.test(before.low) &&
        (numbered.has(before.stem) ||
          (/^\p{Lu}{2,}$/u.test(before.text) && !v.map.has(before.low) && Number.isInteger(q.value)))
      if (label && out.length && out[out.length - 1].last === i) {
        const last = out[out.length - 1]
        if (numbered.has(before.stem) && /week|month|quarter|hour|day|year/.test(before.stem)) {
          out.pop()
          push('D', last.first, amount.end - last.first)
        } else if (!last.name) {
          out.pop()
          push('W', last.first, amount.end - last.first)
        } else push('W', i, amount.end - i)
        i = amount.end
        continue
      }
      // `Level 2` names a level.
      if (bare && out[out.length - 1]?.sign === 'level') {
        const last = out.pop()!
        push('L', last.first, amount.end - last.first, { quantity: q })
        i = amount.end
        continue
      }
      const sign = q.kind === 'times' ? 'X' : q.kind === 'number' ? 'N' : 'P'
      let end = amount.end
      const unit: UnitWord = {}
      const skip = tokens[end]?.low === '-' ? end + 1 : end
      const next = tokens[skip]
      if (sign === 'N' && next) {
        if (/^(?:points?|pts?|pp|percentage)$/.test(next.low)) unit.points = true
        else if (hours[next.stem] !== undefined) {
          unit.hours = hours[next.stem]
          end = skip + 1
        }
        if (next.low === 'percentage') end = skip
        // `2 points or more`, `24 hours or less`
        const after = skip + (next.low === 'percentage' ? 2 : 1)
        const trail = (unit.points || unit.hours) && q.sign === '=' ? trailAt(tokens, after) : undefined
        if (trail) {
          q.sign = trail.sign
          end = after + trail.length
        }
      }
      push(sign, i, end - i, { quantity: q, unit })
      i = end
      continue
    }
    // A part of a name wins from a shorter word: `Cost control` for `Cost control and reporting`.
    const part = nameAt(v.index, tokens, i, false)
    if (part && !part.exact && part.length > (word?.length ?? 0)) {
      const run = tokens.slice(i, i + part.length).filter(strong)
      const known = run.filter((x, k) => v.map.has(x.low) || (k === 0 && word)).length
      const capitals = run.every((x) => /^\p{Lu}/u.test(x.text) || v.map.get(x.low)?.sign === 'and')
      const wide = part.things.length === 0 && part.maybe.length > 12 && !capitals
      if (!wide && (known < run.length || (capitals && run.length > 1))) {
        push('E', i, part.length, { name: part })
        i += part.length
        continue
      }
    }
    if (word) {
      const { sign, ...more } = word.entry
      push(sign, i, word.length, more)
      i += word.length
      continue
    }
    push(strong(t) ? 'W' : ',', i, 1)
    i++
  }
  // `Only 3 domains` and `costs only 5 million` need no symbol, but `only Payments` says something about all others.
  const kept = out.filter((x, i) => {
    if (x.sign !== 'only') return true
    const next = out[i + 1]?.sign ?? ''
    return (
      /^(?:E|K)/.test(next) &&
      (i === 0 || !/^[a-zA-Z]/.test(out[i - 1].sign) || /^(?:and|but|brk)$/.test(out[i - 1].sign))
    )
  })
  return {
    symbols: kept.map((x, i) => ({ ...x, sign: x.sign.replace(/^([A-Z])\d+$/, '$1' + i) })),
    unclear,
  }
}
