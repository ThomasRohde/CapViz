import { views } from '../views/index.js'
import { words as said } from './words.js'

// How CapViz reads the words of a question: their stems, their spelling, and what they are about. No model is
// necessary for this. The notes about each view give most of the words. This file adds the ideas that many views
// share, such as a failure or money, because no list can have each sentence.

const small = new Set(
  `a an and any anything anywhere everywhere somewhere are as at be been being board but by can capability capabilities could did do does doing done
  each else ever for from get gets give had has have how i if in into is it its just let me my now of off on or our ours
  out please should so some something tell than that the their them there these they thing things this those to up us
  very via under over above into through during after against about around per within upon between among was we were what when where whether which while who whose why will with would you your`.split(
    /\s+/,
  ),
)
/** Words with a stem of their own, which the rules do not find. */
const odd: Readonly<Record<string, string>> = {
  spent: 'spend',
  sold: 'sell',
  bought: 'buy',
  lost: 'lose',
  broken: 'break',
  broke: 'break',
  paid: 'pay',
  gone: 'gone',
  ran: 'run',
  running: 'run',
  runs: 'run',
  goes: 'go',
  people: 'people',
  analyses: 'analysis',
  analysis: 'analysis',
  business: 'business',
  process: 'process',
  processes: 'process',
  programs: 'programme',
  program: 'programme',
}
const stems = new Map<string, string>()
/** The start of a word, so that `spending` finds `spend`. */
export function stem(w: string): string {
  let s = stems.get(w)
  if (s === undefined) {
    s = Object.hasOwn(odd, w)
      ? odd[w]
      : w.length > 4
        ? w
            .replace(/(ings?|ies|ys|ed|es|e|s|y)$/, '')
            // `Stopped` and `stop`, but `selling` and `sell`.
            .replace(/([bdgkmnprt])\1$/, '$1')
        : w.replace(/^(\w\w[^s])s$/, '$1')
    // `Gives` and `give`, `dates` and `date`: a word of four letters keeps its last one.
    if (/^\w[aeiou][^aeiouxsz]es$/.test(w) && !Object.hasOwn(odd, w)) s = w.slice(0, 4)
    stems.set(w, s)
  }
  return s
}

const letters = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '')
/** The words of a text in lower case, without its signs. */
export const split = (text: string) =>
  letters(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
/** The stems of a text, without the small words. */
export const stemsOf = (text: string) =>
  split(text)
    .filter((w) => !small.has(w))
    .map(stem)

/** One word of a question. */
export interface Word {
  /** As the person wrote it. */
  raw: string
  /** In lower case, and with the correct spelling when CapViz knows the word. */
  text: string
  /** The stem of `text`. It is empty for a small word. */
  stem: string
  /** True when a view or an idea uses the word. */
  known: boolean
}

/** The number of letters to change between two words, or more than `most`. Two letters in the wrong order are one. */
export function distance(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1
  let before: number[] = []
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        next[j] = Math.min(next[j], before[j - 2] + 1)
    }
    if (Math.min(...next) > most) return most + 1
    before = row
    row = next
  }
  return row[b.length]
}

/**
 * Words that a question uses for one idea. A view then needs only the idea, and not each word. A word with = before it
 * counts only in this form: `changed` asks for a difference, and `change` can be a project.
 */
const ideas = {
  fail: `fail failure outage down break breakdown crash crashed offline unavailable disaster incident attack attacked
    ransomware hack hacked blackout disruption interruption stop stopped halt halted lose dead gone survive fragile collapse flood bankrupt crisis emergency resilience resilient robust recover recovery breach malware virus interrupted malfunction restore resume withstand domino ripple consequence fault`,
  money: `cost costly spend burn money expensive budget cheap pay euro dollar expense invest investment fund funded
    underfunded underfunding underinvested overspend million millions finance overinvest overinvested overfunded =profitable =unprofitable financial spender costliest cheapest cheaper overpay afford affordable salary bill amount`,
  invest: `invest investment fund`,
  waste: `waste wasted worth inefficient inefficiency pointless`,
  right: `unbalanced overinvest overinvested underinvested underfunded right align aligned alignment match fit agree agrees balance balanced follow follows`,
  weak: `weak weakness weaknesses bad badly poor poorly worst worse low lowest immature struggle little lag lagging mediocre underperform underperforming inadequate shaky deficient lousy terrible unhealthy red`,
  good: `maturity maturities mature good well strong strongest quality performance perform score =rating =ratings skilled better
    best strength strengths healthy health excellent competent advanced green rank ranking rated status professional`,
  goal: `target goal okr okrs kpi ambition gap aim objective desired success vision aspiration shortfall promise promised commitment lacking lack`,
  far: `far distance reach reached`,
  matter: `important importance strategic strategy strategies strategically matter priority priorities critical key
    essential crucial vital core flagship jewel significant mission`,
  trivial: `unimportant trivial unnecessary useless needless superfluous optional marginal peripheral`,
  who: `boss bosses owner own owned ownership responsible responsibility responsibilities accountable team department unit manager
    leader person ownerless`,
  system: `system application app software tool platform technology technologies database server cloud vendor legacy
    mainframe provider datacentre supplier infrastructure solution stack tooling spreadsheet hardware`,
  base: `foundation stand carry carried support underneath rest underpin beneath underlying`,
  staff: `staff people =employees fte headcount workforce colleagues personnel worker`,
  need: `depend dependent dependency need needed connection connected relation relationship rely reliance link linked
    upstream downstream interface interfaces supplier require supply interact feed input output traffic hinge hinges exchange =lean =leans`,
  rival: `market competitor competition competitive compete rival rivals unique uniqueness differentiate differentiation
    peers industry advantage ahead commodity startup fintech outperform benchmark peer disruptor imitate copy distinctive distinguish overtake outpace envy edge`,
  change: `=changed difference version previous compare compared diff delta added removed add remove earlier deleted delete modified modify edited renamed evolve evolved history`,
  project: `project programme initiative transformation =changing =changes workstream epic backlog ongoing underway`,
  journey: `journey process stream flow step travel touchpoint lifecycle experience pass`,
  product: `product offering service services`,
  time: `when time month quarter year week season timeline date deadline late soon long day hour future schedule scheduled calendar tomorrow weekend duration`,
  late: `late delay delayed overdue slip slipping missed`,
  slow: `slow slowly bureaucracy faster speed lengthy turnaround`,
  busy: `=fair =fairly =unfair =unfairly unevenly =juggle =juggles busy busiest load capacity peak overloaded overload workload quiet pressure stretched seasonal bandwidth strained stress stressed overworked understaffed burnout occupied occupancy utilisation spare exhausted`,
  release: `release deploy deployment migration migrate rollout launch cutover window freeze upgrade install switchover maintenance`,
  plan: `plan planned planning roadmap path route way schedule milestone`,
  same: `same duplicate duplicated duplication overlap overlapping double twice redundant redundancy similar shared
    common both collide collision reuse reused consolidate identical parallel repeat repeated synergy commonality alike replicate`,
  ai: `ai automation automate automated automatic robot chatbot chatbots machine learning agent genai llm copilot bot robotics algorithm chatgpt gpt claude human manual manually digitise script`,
  old: `trust believe reliable reliability old outdated reviewed review assessed assessment stale fresh age expired
    legacy trustworthy accurate accuracy correct updated ageing aging obsolete verify verified validate validated confident confidence doubtful guess dated`,
  spread: `average mean spread vary varies variation distribution hide hiding outlier range uneven consistent consistency inconsistent uniform differ mixed extreme disparity mask surprise fluctuate inside`,
  drop: `cut save saving savings reduce reduction drop dropped eliminate cancel scrap abandon simplify shrink trim slash discontinue cheaper`,
  merge: `merge merger acquisition acquire acquired takeover theirs integrate combine joint`,
  part: `sell sold divest divestment carve outsource outsourced outsourcing spin separate separation offload standalone demerge detach disentangle untangle apart spinoff`,
  hands: `handover handoff handoffs handovers`,
  loop: `circular loop cycle deadlock deadlocked wait waiting stuck blocked mutual mutually idle`,
  order: `first order sequence sequencing prerequisite before start begin urgent urgently`,
  improve: `improve improvement better fix raise strengthen repair enhance develop boost lift grow`,
  easy: `effort easy easily quick quickly win fruit return benefit easiest cheapest fastest quickest payoff payback reward gain pays`,
  seen: `see seen hidden visible invisible front backstage behind notice internal`,
  customer: `customer client patient citizen student user buyer shopper member passenger guest consumer`,
  meet: `invite stakeholder room meeting steering involve involved affected affect approve consult inform sponsor approval convince persuade committee impacted`,
  group: `together cluster belong community communities neighbours pattern grouping`,
  nobody: `nobody ignored ignore forgotten neglected uncovered covered missing none no not without overlooked unattended unaddressed orphan untouched unfunded unowned`,
  trouble: `exposed exposure vulnerable vulnerability threat trouble problem expect forecast risk risky danger hurt warning worry issue difficult difficulty storm hotspot concern fear threaten looming`,
  show: `map picture overview poster page chart slide diagram draw visualise visual plot display print colour dashboard`,
  learn: `explain introduce introduction newcomer introduce`,
  split: `split border boundary boundaries seam`,
  everything: `everything entire hierarchy tree complete`,
  web: `complex complexity entangled tangled intertwined network talk communicate collaborate collaboration cooperate cooperation`,
  retire: `retire retired retirement obsolete unsupported deprecated sunset replace replacement modernise`,
  finish: `finish finished complete completed deliver delivered delivery`,
  size: `sized`,
  holes: `hole holes blank blanks =empty incomplete completeness unscored unassessed unrated =complete collect gather`,
  focus: `attention urgent urgently urgency shortlist deserve focus hotspot hotspots ranking =rank worst`,
  most: `most largest biggest highest top few half concentrated concentration main major`,
  made: `made consist contain composed built ingredients use uses used component recipe element`,
} as const
type Idea = keyof typeof ideas

/**
 * What each view is about: ideas that come together in a question, and how much they count. `money product 6` counts 6
 * for a question that has both.
 */
const signs: Readonly<Record<string, string>> = {
  map: 'show 2, show good 2, weak 1.5, good 1.5, who 1, who good weak 2, learn 3, everything 1.5, size 2',
  deep: 'show 1, everything 3, size 1.5',
  wordmap: 'show 1, matter 2, learn 2.5',
  periodic: 'product made 4, product same 4, product 1',
  patchwork: 'who 3, who same 2, who made 1',
  constellations: 'group 4, group who 1, web 2, web who 1',
  spectrum: 'same 3, same system 3, same who 3',
  iris: 'goal 3, goal good 2, weak 2, good 1.5, good matter 1, far 2, far goal 1',
  spread: 'spread 4, spread good 2',
  garden: 'aspects 6, aspects weak 2',
  fog: 'old 4',
  ladders: 'weak need 5, weak base 5, weak 1, trouble 1',
  circuit: 'ai 6',
  territory: 'money 3, staff 2, money system 1',
  relief: 'money weak 5, money good 3, money 1, money waste 4, invest 2, waste 2',
  mobile: 'money matter 6, money right 5, invest 2.5',
  sealevel: 'rival 4',
  receipt: 'money product 6, money 1',
  fortress: 'rival 3, rival weak 3, matter weak 3',
  orchard: 'easy 3, easy money 2, improve easy 2, improve money 2, improve 1, invest 4',
  autumn: 'drop 2, drop money 4, money trivial 4, trivial 3',
  balance: 'money 2, money most 3',
  transit: 'journey 3, journey weak 3, journey most 2, journey fail 1, thing 1, slow customer 3',
  contact: 'need 3, need who 1, split 4, web 3',
  shockwave: 'fail 4, fail time 1, fail meet 2, need matter 2, trouble 1',
  bedrock:
    'system 3, system old 4, system need 5, system made 2, system most 1, base 1.5, retire 3, system retire 3',
  compass: 'need 2, one need 5, one 1',
  outage: 'fail 4, fail system 2, fail hours 2, fail most 1, trouble 1',
  iceberg: 'seen customer 6',
  clockwork: 'loop 5, loop who 1, slow 1.5',
  division: 'part 6, split 3',
  pinball: 'hands 6, journey who 3, journey time 1, slow 2, thing who 5, thing group 4, slow who 3',
  pulse: 'release time 4, busy 4, busy time 2',
  score: 'journey time 4, journey who 3, journey 1, thing who 3, slow 1.5',
  loom: 'project same 5, project busy 3, project plan 2, project 2, project finish 1, finish time 1',
  redline: 'change 4',
  zipper: 'merge 5',
  eyes: 'goal nobody 5, project goal 3, project nobody 4, improve nobody 5, weak nobody 4, trouble nobody 4',
  forecast: 'trouble time 5, busy time 2, trouble busy 2, project busy 3, plan 1',
  arrivals:
    'goal time 6, goal plan 5, project goal 1, late 2, late improve 3, time far 3, plan 2, finish 2, finish time 4, project finish 3',
  table: 'meet 2, project meet 4, project who 4',
  ascent: 'order improve 5, order goal 3, order 1.5, goal plan 4, plan 1.5',
  tenants:
    'system 2, system same 5, system busy 6, system nobody 5, system made 2, system need 1, system most 1',
  jugglers: 'who busy 6, who busy weak 4, who most 3, who nobody 5, who weak 3, who 1, busy 1',
  stadium: 'focus 6, weak matter 3, weak most 2, weak 1, order 1.5, order improve 2',
  jigsaw: 'holes 6, holes old 2, weak nobody 1',
  chains:
    'goal trouble 6, goal trouble most 2, goal weak 4, goal need 5, goal need weak 4, goal fail 4, goal 1.5',
  freight: 'need 3, need everything 3, need show 2, need who 3, need split 2',
  regatta:
    'goal plan 6, goal time 4, goal project 4, goal order 3, goal change 4, plan 1.5, project time 1',
}

/** Words that say nothing about the view. A question that has only these and unknown words gets no answer. */
const empty = `happen company companies organisation bank firm group area part place thing number new two three four five
  many much lot lots more less several all every whole list give want know find work people's would right wrong able
  model name currently really actually exactly today run make take come put look other different say said think go going see
  understand conclude call bring keep hold move live provide set help play hear ask try allow feel seem become touch
  question answer real possible sure clear full simple recent present day time moment again together often
  always never still already yet too also once maybe please hello hi hey thanks somebody someone everybody everyone
  only mark highlight filter with ones those`

/** Parts of a sentence that mean one thing together, and the word that says it. */
const together: readonly (readonly [RegExp, string])[] = [
  [/\bIT\b/g, ' technology '],
  [/\bL(?=\d\b)/g, ' level '],
  [/\bas[- ]is\b|\bto-be\b|\bwhere (?:we|it) (?:want|should|needs?|wants?)(?: to)? be\b/gi, ' target '],
  // The first and the last word can be far from each other: `What does this company really do?`
  [/\bwhat (?:do|does) (?:[\p{L}]+ ){1,4}do\b/giu, ' what do we do '],
  [/\bwho (?:does|do|is doing) (?:what|this|the|it|which)\b/gi, ' who owns '],
  // CapViz knows nothing about persons, so `Who is the best employee?` is not about good and bad capabilities.
  [/\bwho (?:is|are|was) (?:the |our )?(?:best|worst|strongest|weakest|greatest|smartest)\b/gi, ' who '],
  [/\b(?:good|best|right|quiet|safe) (?:time|moment|month|week|weekend|day)\b/gi, ' quiet time '],
  [/\b(?:in|during|this|next|by|until) (?:the )?(?:autumn|spring|summer|winter)\b/gi, ' next season '],
  [/\btoo many (?:people|hands|teams|steps|departments|persons)\b/gi, ' handover '],
  [/\b(?:too (?:little|much)|not enough|enough) (?=money|budget|funding|investment)/gi, ' unbalanced '],
  // A person with a full plate has too much work.
  [
    /\b(?:too much|a lot|enough) on (?:their|his|her|our|my|the) (?:plate|hands|desk)\b/gi,
    ' overloaded owner ',
  ],
  [/\blooks? after\b/gi, ' owns '],
  [/\b(?:the )?(?:blanks|gaps|holes) in (?:the|our) (?:data|model|numbers)\b/gi, ' missing data '],
  // `How many capabilities have no maturity?` asks about the data, and not about good or bad work.
  [
    /\b(?:no|without(?: an?)?|missing(?: an?)?) (?=(?:maturity|target|importance|cost|date|score|value|rating|assessment)s?\b)/gi,
    ' incomplete ',
  ],
  [/\bwhere (?:do|should|must|can) (?:i|we) (?:start|begin|look first)\b/gi, ' need attention first '],
  [/\b(?:awake|sleep) at night\b|\blose sleep\b/gi, ' attention trouble '],
  [/\bcloser look\b|\blook at first\b/gi, ' attention '],
  [
    /\b(?:carr(?:y|ies)|owns?|holds?) too (?:many|much)\b|(?<=\b(?:who|owner|manager|team|person|department)\b.*)(?:has|have|does) too (?:many|much)\b/gi,
    ' overloaded owner ',
  ],
  [
    /\b(?:one|a single) (?:person|manager|owner|team|department)\b(?=.*\b(?:too|hold\w*|carr\w*|depend\w*)\b)/gi,
    ' overloaded owner ',
  ],
  [/\bwho has (?:the )?(?:longest|biggest|largest|most)\b/gi, ' owner with most '],
  [/\b(?:can|could|may) (?:only|just) (?:fix|do|improve|fund|repair|choose)\b/gi, ' shortlist fix first '],
  [/\bfrom one (?:domain|part|group|area) to (?:an)?other\b/gi, ' across the boundaries '],
  [
    /\b(?:poor\w*|worst|bad|patchy|thin\w*|weak\w*|least) (?:data|information|numbers)\b|\b(?:data|information) quality\b/gi,
    ' incomplete data ',
  ],
  [/\bflows? between\b|\bgoes between\b/gi, ' dependencies between '],
  [/\bfinish(?:ing)? line\b/gi, ' target date '],
  [/\brace to (?:the|our)\b/gi, ' plan time '],
  [/\b(?:data|information) (?:is |looks )?(?:thin|poor|bad|weak|patchy)\b/gi, ' incomplete data '],
  [/\bplate is (?:the |too )?full(?:est)?\b|\bfull(?:est)? plate\b/gi, ' overloaded owner '],
  [
    /\bsends? (?:the most |most |\p{L}+ )?to (?:the )?others?\b|\btrade between\b/giu,
    ' dependencies between ',
  ],
  [/\bmissing (?:from|in) (?:the|our|this) (?=assessment|data|model|file|list)/gi, ' incomplete '],
  [/\bmore than (?:they|he|she) can\b/gi, ' overloaded owner '],
  [/\b(?:talk about|discuss|decide|look at|speak about) first\b/gi, ' attention first '],
  [
    /\bwho (?:still )?(?:has|have|needs?|must|should)(?: still)? (?:to )?(?:send|give|fill|enter|deliver)\b/gi,
    ' owner incomplete data ',
  ],
  [/\bwhat (?:has to|must|needs to) be (?:true|in place|ready|there)\b/gi, ' depends '],
  [/\btoo (?:much|many)\b/gi, ' overload '],
  // A person who leaves takes the knowledge with him, so the question is who has the most.
  [/\bwho (?:would|will|do) (?:we|you|i) miss\b/gi, ' overloaded owner '],
  [
    /\b(?:if|when) (?:an? |the |one |our )?(?:he|she|they|who|owner|manager|person|leader|lead)s? (?:left|leaves?|quits?|resigns?|retires?)\b/gi,
    ' overloaded owner ',
  ],
  // `Who delivers to whom?` asks for the arrows between the parts.
  [
    /\bwho (?:delivers?|gives?|supplies|provides?|passes|sends|feeds?|works?)(?: \p{L}+){0,2} (?:to|for|with) (?:whom|who)\b/giu,
    ' who needs who ',
  ],
  [/\bneeds? (?:us|me|you)\b|\bneeds? (?:our |more |some )?(?:help|attention|care)\b/gi, ' attention '],
  // The way from today to the target.
  [/\b(?:between|from) (?:today|now|here) (?:and|to)\b/gi, ' plan time '],
  [/\bhow (?:do|can|will|should) we (?:get|come|arrive) (?:to|at|there)\b/gi, ' plan time '],
  [/\bwhere (?:will|do) we (?:stand|end up|land|be) (?=after|when|at the end|by|in)/gi, ' target plan '],
  [
    /\b(?:ahead|behind|further|better off) (?=(?:of|than) (?:last|the previous) (?:year|quarter|month)\b)/gi,
    ' target changed ',
  ],
  [/\bso long\b|\btoo long\b|\bslow\w* down\b|\b(?:los\w+|wast\w+) time\b/gi, ' slow '],
  [/\b(?:start|beginning|end) to (?:end|finish)\b/gi, ' end to end process '],
  [/\bworks? again\b|\bback to normal\b|\bup and running\b/gi, ' recovery '],
  [/\bneeds? to\b/gi, ' must '],
  [/\bin charge\b/gi, ' responsible '],
  [/\bwork(?:s|ing)? on\b/gi, ' project '],
  [
    /\b(?:buy|buying|bought|acquire|acquiring) (?:\p{L}+ ){1,3}(?:competitor|company|business|bank|rival|firm)\b/giu,
    ' merger ',
  ],
  [/\bwhat (?:did|has|have) (?:\p{L}+ ){1,6}change\b/giu, ' changed '],
  [
    /\b(?:from|since|than|to|with) (?:the )?last (?:month|quarter|year|week|time|version|meeting)\b/gi,
    ' previous version ',
  ],
  [/\b(?:cut|split|divide|break)\w* (?:\p{L}+ ){1,4}(?:into|up)\b/giu, ' split '],
  [/\bahead\b.*\bbehind\b|\bbehind\b.*\bahead\b/gi, ' target gap '],
  [/\bbang for (?:the|our|your) buck\b/gi, ' return for effort '],
  [/\b(?:list|show|see|find) (?:me |us )?(?:all|every|each)\b|\ball capabilities\b/gi, ' everything '],
  [/\b(the|a|our|your|market) share\b/gi, '$1 part '],
  [
    /\b(?:switch\w*|turn\w*|shut\w*|power\w*|go|goes|went|is|are|be|was) (?:it |them )?(?:off|down)\b/gi,
    ' offline ',
  ],
  [/\bstop\w* (?=doing|spending|paying|funding|working on)/gi, ' drop '],
  [/\blet (?:\p{L}+ )?go\b|\bget rid of\b/giu, ' drop '],
  [
    /\b(?:not|less|nor) (?:very |that |so |really )?(?:important|strategic|critical)\b|\b(?:nobody|no ?one) needs?\b|\b(?:no longer|not|don't|doesn't) need(?:ed)?\b/gi,
    ' trivial ',
  ],
  [/\bfall(?:s|ing)? (?:over|down|apart)\b/gi, ' fail '],
  [/\bchang\w* (?:of )?hands\b|\bhand(?:ed|ing|s)?[- ](?:over|off)s?\b/gi, ' handover '],
  [/\bout of date\b|\bup[- ]to[- ]date\b/gi, ' outdated '],
  [
    /\b(loan|credit|mortgage|job|card|account|grant|permit|visa|insurance|policy|membership) applications?\b/gi,
    '$1 request ',
  ],
  [/\bnext (?:euro|dollar|pound|krone|million|billion)\b/gi, ' invest '],
  [/\bnice to have\b|\b(?:can|could) (?:\p{L}+ )?(?:live|do) without\b/giu, ' trivial '],
  [/\bnot good enough\b/gi, ' weak '],
  [/\bbehind schedule\b|\bon track\b|\bon schedule\b/gi, ' late '],
  [/\bgo(?:es|ing)?[- ]live\b/gi, ' release time '],
  [/\benough (?:hands|people|staff|capacity)\b/gi, ' overload '],
  [/\bsign(?:s|ed)?[- ]off\b/gi, ' approve '],
  [
    /\b(?:two|both) (?:\p{L}+ )?(?:companies|banks|organi[sz]ations|firms|insurers|hospitals)\b/giu,
    ' merger ',
  ],
  [
    /\bhow many (?:departments|teams|people|units|hands|persons)\b(?=.*\b(?:touch|involved|pass|through|handle|need)\b)/gi,
    ' handover ',
  ],
  [
    /\bwhere (?:in the \p{L}+ )?(?:do|can) (?:i|we) find\b|\blocate\b|\bwhere in the (?:model|map)\b/giu,
    ' everything ',
  ],
  [/\b(?:how many|most|fewest|number of) capabilities\b/gi, ' sized '],
  [/\bmore than on(?:e|ce)\b|\b(?:two|three|several|many) or more\b/gi, ' double '],
]
const joined = (text: string) => together.reduce((t, [from, to]) => t.replace(from, to), text)

interface Notes {
  id: string
  phrases: { stems: Set<string>; text: string }[]
  own: Set<string>
  signs: { ideas: readonly string[]; weight: number }[]
}
interface Lexicon {
  views: Notes[]
  /** How much a word says. A word that stands in the notes of many views says less. */
  weight: Map<string, number>
  ideas: Map<string, Idea[]>
  neutral: Set<string>
  /** All words that can correct a spelling, in full. */
  all: string[]
}
let made: Lexicon | undefined
function lexicon(): Lexicon {
  if (made) return made
  const list = views.map((v): Notes => {
    const find = said[v.id]?.find.split('|') ?? []
    return {
      id: v.id,
      phrases: find.map((f) => ({
        stems: new Set(stemsOf(joined(f))),
        text: ` ${split(joined(f)).join(' ')} `,
      })),
      own: new Set(stemsOf(`${v.question} ${v.title}`)),
      signs: (signs[v.id] ?? '')
        .split(', ')
        .filter(Boolean)
        .map((s) => ({ ideas: s.split(' ').slice(0, -1), weight: Number(s.split(' ').at(-1)) })),
    }
  })
  const weight = new Map<string, number>()
  for (const { phrases } of list)
    for (const s of new Set(phrases.flatMap((p) => [...p.stems]))) weight.set(s, (weight.get(s) ?? 0) + 1)
  for (const [s, n] of weight) weight.set(s, 1 / (1 + n))
  const byIdea = new Map<string, Idea[]>()
  const raw: string[] = [...small]
  for (const [idea, text] of Object.entries(ideas) as [Idea, string][])
    for (const w of text.split(/\s+/)) {
      const word = w.replace('=', '')
      raw.push(word)
      const key = w === word ? stem(word) : w
      byIdea.set(key, [...new Set([...(byIdea.get(key) ?? []), idea])])
    }
  const neutral = split(empty)
  raw.push(...neutral, ...views.flatMap((v) => split(`${v.question} ${v.title}`)))
  for (const v of views) raw.push(...split(joined(said[v.id]?.find ?? '')))
  return (made = {
    views: list,
    weight,
    ideas: byIdea,
    neutral: new Set(neutral.map(stem)),
    all: [...new Set(raw)].filter((w) => w.length > 4),
  })
}
/** Does a view or an idea use this stem? */
export const isKnown = (s: string) => {
  const { weight, ideas: byIdea, neutral } = lexicon()
  return !neutral.has(s) && (weight.has(s) || byIdea.has(s))
}
/** Is this a word of a question that a view has itself? */
export const isOwn = (s: string) => lexicon().views.some((v) => v.own.has(s))
/** Is this one of the words that a view answers, such as `invest` for the view of the best start? */
export function isAbout(view: string, word: string): boolean {
  const one = lexicon().views.find((v) => v.id === view)
  const s = stem(word)
  const ideas = ideasOf(s)
  return (
    !!one &&
    (one.own.has(s) ||
      one.phrases.some((p) => p.stems.has(s)) ||
      one.signs.some((sign) => sign.ideas.some((i) => ideas.includes(i))))
  )
}
export const isNeutral = (s: string) => lexicon().neutral.has(s)
export const ideasOf = (s: string): readonly string[] => lexicon().ideas.get(s) ?? []
/** Is this a usual expression for a view, such as `capacity planning`? */
export const isPhrase = (text: string) => {
  const t = ` ${split(text).join(' ')} `
  return lexicon().views.some((v) => v.phrases.some((p) => p.text === t))
}

/** The short words of a question that people write with a mistake, such as `whcih` or `wich`. */
const asking = ['which', 'where', 'what', 'when', 'does', 'cost', 'gaps', 'money', 'nobody']

/** The word that a person can have meant. Only a word with 6 letters or more has room for a mistake. */
function corrected(w: string, others: readonly string[]): string | undefined {
  if (w.length > 3 && w.length < 6 && !others.includes(w))
    return asking.find((c) => c[0] === w[0] && c.length >= w.length && distance(w, c, 1) <= 1)
  if (w.length < 6 || /\d/.test(w)) return undefined
  const most = w.length < 8 ? 1 : 2
  let best: string | undefined
  let cost = most + 1
  for (const list of [others, lexicon().all])
    for (const c of list) {
      if (c[0] !== w[0] && c[1] !== w[1]) continue
      let d = distance(w, c, Math.min(most, cost))
      // `Automatization` and `automation` have a long part that is the same.
      if (d > most && w.length > 8 && c.length > 7 && c.slice(0, 7) === w.slice(0, 7)) d = most
      if (d < cost) {
        cost = d
        best = c
      }
    }
  return best
}

/** The question in lower case and with the correct spelling, but with all its words, also the small ones. */
export function spelled(question: string, full: readonly string[] = []): string[] {
  return (letters(question).match(/[\p{L}\p{N}]+(?:[.,]\d+)?%?|[<>≤≥]=?/gu) ?? []).map((raw) => {
    const w = raw.toLowerCase()
    const s = stem(w)
    return small.has(w) || isKnown(s) || isNeutral(s) ? w : (corrected(w, full) ?? w)
  })
}
/** Does this word say nothing about what the question wants? */
export const isQuiet = (w: string) => small.has(w) || isNeutral(stem(w))

/** Read the words of a question. `names` holds the words in the names of the model, in full. */
export function read(
  question: string,
  names: ReadonlyMap<string, unknown> = new Map(),
  full: readonly string[] = [],
) {
  // In a sentence with capitals only, `IT` is not special.
  const loud = question === question.toUpperCase() && /\S\s+\S/.test(question)
  const text = loud ? question.toLowerCase() : question
  return letters(joined(text))
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((raw): Word => {
      let w = raw.toLowerCase()
      if (small.has(w)) return { raw, text: w, stem: '', known: true }
      const there = (s: string) => isKnown(s) || isNeutral(s) || names.has(s)
      if (!there(stem(w))) w = corrected(w, full) ?? w
      const s = small.has(w) ? '' : stem(w)
      return { raw, text: w, stem: s, known: !s || isKnown(s) }
    })
}

/** The ideas in the words of a question. */
export function ideasIn(words: readonly Word[]): Set<string> {
  const { ideas: byIdea } = lexicon()
  // A small word can bring an idea too, such as `when`.
  const out = new Set<string>(
    words.flatMap((w) => [...(byIdea.get(stem(w.text)) ?? []), ...(byIdea.get('=' + w.text) ?? [])]),
  )
  // People, process and technology are aspects only when a person says two of them.
  const has = (...list: string[]) => words.some((w) => list.includes(w.stem))
  const aspects = [
    has('people', stem('skills'), stem('training')),
    has('process'),
    has(stem('technology'), stem('system'), stem('tools')),
    has('data'),
    has(stem('governance')),
    has(stem('culture')),
  ].filter(Boolean).length
  const back = words.some(
    (w, i) => /^h(old|eld)/.test(w.text) && words.slice(i).some((x) => x.text === 'back'),
  )
  if (aspects > 1 || back || has(stem('aspect'))) out.add('aspects')
  return out
}

/** How well each view fits the words. A view without a clear sign is not there. */
export function scores(
  words: readonly Word[],
  ideas: ReadonlySet<string>,
): { view: string; score: number; clear: boolean }[] {
  const { views: list, weight } = lexicon()
  const asked = new Set(words.map((w) => w.stem).filter(Boolean))
  // `What do we do` has only small words, so a phrase of the notes also counts as it is.
  const full = ` ${words.map((w) => w.text).join(' ')} `
  const worth = (s: string) => weight.get(s) ?? 0
  return list.flatMap(({ id, phrases, own, signs: mine }) => {
    let score = 0
    let clear = false
    let whole = 0
    for (const { stems: all, text } of phrases) {
      const hit = [...all].filter((s) => asked.has(s))
      const sum = hit.reduce((a, s) => a + worth(s), 0)
      const complete = hit.length > 0 && hit.length === all.size
      score += complete ? sum * 3 * all.size : all.size ? (sum * hit.length) / all.size : 0
      if (complete) clear = true
      if (text.trim().includes(' ') && full.includes(text)) whole = Math.max(whole, 6)
    }
    score += whole
    if (whole) clear = true
    const same = [...asked].filter((s) => own.has(s))
    score += same.reduce((a, s) => a + 4 * (worth(s) || 0.5), 0)
    if (same.length > 1) clear = true
    for (const s of mine)
      if (s.ideas.every((i) => ideas.has(i))) {
        score += s.weight
        clear ||= s.weight >= 1.5
      }
    return score > 0 ? [{ view: id, score, clear }] : []
  })
}
