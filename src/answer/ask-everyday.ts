import type { Atlas } from '../model/atlas.js'

// A tired person does not write `Which applications must we eliminate?` but `whats up with the stuff we should get rid
// of`. This file puts such expressions into the plain words that the readers of a question know. It adds no meaning: when
// CapViz does not know an expression, it stays as it is, and the answer then tells that CapViz does not know it.

type Rule = readonly [RegExp, string]

/** The short forms of the small verbs. */
const short: readonly Rule[] = [
  [/[’`´]/g, "'"],
  [/\b(what|who|where|how|that|there|here)'?s\b(?! (?:own|fault)\b)/gi, '$1 is'],
  [/\bit's\b/gi, 'it is'],
  [/\b(?:can'?t|cannot)\b/gi, 'can not'],
  [/\bwon'?t\b/gi, 'will not'],
  [/\b(do|does|did|is|are|was|were|has|have|had|could|should|would|must|need)n'?t\b/gi, '$1 not'],
  [/\b(we|they|you|i)'(?:ve)\b/gi, '$1 have'],
  [/\b(we|they|you)'re\b/gi, '$1 are'],
  [/\b(we|they|you|i)'(?:ll|d)\b/gi, '$1 will'],
  [/\bgotta\b/gi, 'must'],
  [/\bgonna\b/gi, 'going to'],
  [/\bwanna\b/gi, 'want to'],
  [/\b(?:pls|plz|thx|btw|kinda|sorta)\b/gi, ' '],
  // `Who's got` is `who has`.
  [/\b(who|what|he|she|it|that) (?:is|has) got\b/gi, '$1 has'],
  [/\b(have|has) got\b/gi, '$1'],
]
const app = /\bapp(s?)\b/gi

/** Words before the question itself. */
const before =
  /^\W*(?:(?:hi|hey|hello|ok|okay|so|and|but|well|please|quick question|quick one|remind me|tell me|show me|any idea|any chance you know|do (?:you|we) (?:happen to )?know|(?:can|could) you (?:please )?(?:tell|show|remind) me|i (?:need|want|have|would like) to know|i wonder|just)\b[\s,:;-]*)+(?=(?:which|what|who|whose|where|when|why|how|is|are|do|does|did|has|have)\b)/i

const person = '(?!(?:we|i|you|they|it|he|she|this|that)\\b)(.+?)'
/** ` weak and important capabilities in Payments`, with one word or more that chooses. */
const chosenOnes =
  '((?: [a-z-]+){0,4} (?:weak|strong|mature|immature|important|unimportant|critical|strategic|cheap|expensive) ' +
  '(?:[a-z-]+ ){0,3}?capabilit(?:y|ies)\\b.{0,60}?)'
const judged = '(?:weak|strong|mature|immature|important|unimportant|critical|strategic|cheap|expensive)'
const few = '(?:\\d+|two|three|four|five|six|seven|eight|nine|ten)'
const say: readonly Rule[] = [
  // Things without a name are capabilities, because a model has nothing else.
  [/\b(?:bits and pieces|bits|pieces|stuff|chunks)\b/gi, 'capabilities'],
  [
    /\b((?:most|least) [\w-]+|\w{3,}(?:iest|est)|worst|best|which|what) (?:bit|piece|chunk)\b/gi,
    '$1 capability',
  ],
  [/\b(which|what|how many|the) things\b/gi, '$1 capabilities'],
  [
    /\bthings (?=(?:that|which|with|without|nobody|no one|we (?:have|run|do) that|in|of|are|have|need)\b)/gi,
    'capabilities ',
  ],
  [/\b((?:most|least) \w+|\w{3,}(?:iest|est)|worst|best) thing\b/gi, '$1 capability'],
  [/\b((?:most|least) \w+|\w{3,}(?:iest|est)|worst|best) things\b/gi, '$1 capabilities'],
  [
    /\bwork (?=(?:that|which|the customers?|customers?|nobody|no one|with|without|can|could)\b)/gi,
    'capabilities ',
  ],
  [
    /^(?:(?:do|have) we (?:have|got)|is there|are there) (?:any|some)(?:thing|where)?(?: (?:capabilities|capability|ones))?(?: (?:that|which|where))?\b(?! (?:projects?|systems?|applications?|owners?|products?|programmes?|plans?|goals?))/i,
    'which capabilities',
  ],
  [/^what (?=(?:(?:has|have|is|are) )?(?:not|never|no|without)\b)/i, 'which capabilities '],
  // `Which ones are weak, and what do they cost?` wants one amount.
  [
    /^(?:which|what) (?!(?:is|are|do|does|has|have)\b)(.+?),? and (?:what|how much) (?:do|would|will|did) (?:they|these|those) (?:cost|costs)(?: us)?(?: (?:in total|together|per year|a year))*\W*$/i,
    'what is the total cost of the $1',
  ],
  [/\bhow (?:big|large|high|wide|great|low) (?:is|are|was|were)(?= (?:[\w-]+ ){0,3}gaps?\b)/gi, 'what is'],
  [
    /^(?:do|have) we (?:have|got) ((?!(?:enough|too|the|an?)\b)(?:[\w-]+ ){0,3}capabilities\b)/i,
    'which $1',
  ],
  [/\b(which .+?|who) (has|have|owns?) (?:the )?most of (?:our |the )?(?=\p{L}+s\b)/giu, '$1 $2 the most '],
  [
    /\b(?:what|which) (?:share|part|percentage|percent|proportion|fraction) of (?:our |the |all )*(capabilities|applications|systems|projects|programmes) /gi,
    'how many $1 ',
  ],
  [
    /\b(?:over|above|beyond|past|ahead of|better than|higher than) (?:the |their |its |our )*targets?\b/gi,
    'above target',
  ],
  // Nobody is `still` at a level of the map.
  [/\b(still|only|stuck|stay|remain|already) (at|on) (?:a )?level (?=\d)/gi, 'with a maturity of '],
  [
    /^(?:what|which) (?:is|are) (?:the|our) (biggest|largest|widest|smallest) gaps?\b/i,
    'which capability has the $1 gap',
  ],
  [/\bmost to (?:fix|improve|repair|close)\b/gi, 'most capabilities below target'],
  // Good and bad.
  [/\b(?:rubbish|crap|terrible|awful|lousy|hopeless|useless)\b/gi, 'weak'],
  [/\bin (?:an? )?(?:much |far )?better (?:shape|state|condition)\b/gi, 'more mature'],
  [/\bin (?:an? )?(?:much |far )?worse (?:shape|state|condition)\b/gi, 'less mature'],
  [
    /\bin (?:an? )?(?:very |really |pretty |such )?(?:bad|poor|terrible|rough|awful|sorry) (?:shape|state|condition)\b/gi,
    'weak',
  ],
  [
    /\bin (?:an? )?(?:very |really |pretty )?(?:good|great|excellent) (?:shape|state|condition)\b/gi,
    'strong',
  ],
  [/\b(maturity|score|rating)(?: (?:that is|is|are|of))? (?:worse|poorer) than (?=\d)/gi, '$1 below '],
  [/\b(maturity|score|rating)(?: (?:that is|is|are|of))? better than (?=\d)/gi, '$1 above '],
  [
    /\b(?:(?:that|which|who) )?(?:(?:is|are|score|scores|scored|rated|sit|sits) )?(?:worse|poorer) than (?:an? )?(?=\d)/gi,
    'with a maturity below ',
  ],
  [
    /\b(?:(?:that|which|who) )?(?:(?:is|are|score|scores|scored|rated|sit|sits) )?better than (?:an? )?(?=\d)/gi,
    'with a maturity above ',
  ],
  [
    /\b(?:(?:that|which) )?(?:do|does|did) not (?:really |actually |even )?(?:matter|count)(?: (?:much|at all|to us|that much))*\b/gi,
    'that are unimportant',
  ],
  [/\b(?:that )?nobody cares about\b/gi, 'that are unimportant'],
  [/\bweaker\b(?=.*\b(?:than|or)\b)/gi, 'less mature'],
  [/\bstronger\b(?=.*\b(?:than|or)\b)/gi, 'more mature'],
  [/\bcheaper\b(?=.*\b(?:than|or)\b)(?! than (?:\S+ )?\d)/gi, 'less expensive'],
  [/\b(?:costlier|dearer|pricier)\b(?=.*\b(?:than|or)\b)/gi, 'more expensive'],
  [
    /^((?:which|what|how many) (?:[\p{L}-]+ ){1,3}?)(?:improves?|affects?|hits?|helps?|fix(?:es)?|address(?:es)?|touch(?:es)?|changes?|depends? on|rel(?:y|ies) on) (?=(?:(?:the )?(?:most|fewest)|at least|more than|fewer than) )/iu,
    '$1have ',
  ],
  // `Which 5 weak capabilities in Payments cost the most?`
  [
    new RegExp(
      `^(?:which|what)(?: of (?:our|the|all))?( ${few})?${chosenOnes} costs?(?: us)? the most(?=\\W*$)`,
      'i',
    ),
    'what are the$1 most expensive$2',
  ],
  [
    new RegExp(
      `^(?:which|what)(?: of (?:our|the|all))?( ${few})${chosenOnes} (?:are|is) the ((?:most|least) [a-z]+|weakest|strongest|cheapest|costliest)(?=\\W*$)`,
      'i',
    ),
    'what are the$1 $3$2',
  ],
  [/^what is the (?:total )?number of /i, 'how many '],
  // `What do we spend?` without a name wants the total.
  [
    /^what (?:(?:do|will|did) we (?:all )?(?:spend|pay)|does (?:it|everything|this) (?:all )?cost(?: us)?)(?= ?(?:in (?:total|20\d\d)|this year|(?:a|per|each|every) year|now|today|altogether|overall|all together)?\s*(?:\?|$))/i,
    'how much do we spend',
  ],
  [/^(?:please )?count (?:all )?(?:the |our |all )*(?=\S+ )/i, 'how many '],
  // `Of the capabilities in Payments, which one costs the most?`
  [
    /^(?:out )?of ((?:the|our|all) .+?),? (?:which|what)(?: one)? costs? (?:us )?the (most|least)\W*$/i,
    'which of $1 is the $2 expensive',
  ],
  [
    /^(?:out )?of ((?:the|our|all) .+?),? (?:which|what)(?: one)? is the ((?:most|least) [a-z]+|[a-z]+est)\W*$/i,
    'which of $1 is the $2',
  ],
  // `What is the most expensive weak capability in Payments?`
  [
    new RegExp(
      `^(?:what|which) is (?:the|our) ((?:most|least) [a-z]+|weakest|strongest|cheapest|costliest) ((?:${judged},? (?:and )?)+)capability\\b(.*?)\\W*$`,
      'i',
    ),
    'which of the $2capabilities$3 is the $1',
  ],
  // Who has what.
  [/\b(?:accountable|responsible) (?:person|people|manager|leader)\b/gi, 'owner'],
  [
    /\b(costs?|spend|maturity|budget|money) (of|on|for|in) (?:everything|all|(?:the )?capabilities)(?: that)? (.{3,40}?) (?:is|are) (?:responsible|accountable|in charge) (?:for|of)\b/gi,
    '$1 $2 the capabilities of $3',
  ],
  [
    new RegExp(
      `\\bwhat (?:does|do) ${person} (?:have|has|got|carry|carries) on (?:his|her|their|its|the) (?:plate|desk)\\b`,
      'gi',
    ),
    'which capabilities does $1 own',
  ],
  [/\bwhat is on (.+?)(?:'s?)? (?:plate|desk)\b/gi, 'which capabilities does $1 own'],
  [
    new RegExp(
      `\\bwhat (?:is|are) ${person} (?:responsible|accountable|in charge) (?:for|of)(?=\\W*$)`,
      'gi',
    ),
    'which capabilities does $1 own',
  ],
  [
    new RegExp(
      `\\b(what|which capabilities) (?:does|do) ${person} (?:own|look after|manage|take care of|run|lead)(?=\\W*$)`,
      'gi',
    ),
    'which capabilities does $2 own',
  ],
  [
    /\bwho (?:do|should|can|must|could) (?:i|we) (?:call|ask|contact|speak (?:to|with)|talk (?:to|with)|phone|ring|email|mail|go to|see|blame|turn to|chase)(?: (?:about|for|on|regarding|with))?\b/gi,
    'who owns',
  ],
  [
    /\bwho (?:is|are) (?:the )?(?:boss|head|lead|leader|manager|contact|person)(?: person)? (?:of|for|behind)\b/gi,
    'who owns',
  ],
  [
    /\bwho (?:runs|leads|manages|heads|looks after|takes care of)(?= (?!the\b|most\b|too\b|a\b|no\b|more\b))/gi,
    'who owns',
  ],
  [/\blooks after\b/gi, 'owns'],
  [/\b(?:look|looking|looked) after\b/gi, 'own'],
  [
    /\b(is|are) (?:the )?(?:furthest|farthest) (?:away )?from (?:its |their |the |our )*targets?\b/gi,
    'has the highest gap to target',
  ],
  [/\b(?:at|of|with|on) (?:a )?(?:level (\d) maturity|maturity level (\d))\b/gi, 'with maturity $1$2'],
  [
    /^(which .+?) (?:is|are) ((?:over|above|under|below|more than|less than|at least) (?:€ ?)?\d[\d.,]* ?(?:million|billion|m|bn|eur|euros?)\b)/i,
    '$1 cost $2',
  ],
  // Money.
  [/\bhow much (?:does|do|is) the average ([\p{L}-]+) costs?\b/giu, 'what is the average cost of a $1'],
  [/\b(?:altogether|all in all|all told)\b/gi, 'in total'],
  [/\bcosting\b/gi, 'cost'],
  [
    /\bwhere (?:is|does|do|are) (?:we )?(?:spend(?:ing)? )?most of (?:the |our )*(?:money|budget|cost|costs|spend) ?(?:going|go|spent)?(?=\W*$)/gi,
    'which domain has the highest cost',
  ],
  [
    /\bhow much (?:money )?(?:is|sits|do we have) (?:\w+ ){0,2}in (?:the |our |all )*(?=projects?\b|programmes?\b)/gi,
    'what is the total budget of the ',
  ],
  [/\b(how much|what) (?:are|were) we (?:paying|spending)(?: (?:for|on|to))?\b/gi, '$1 do we spend on'],
  [
    /\b(what|how much) (do|does|did|will) (.+?) (?:charge|bill|invoice)(?: (?:us|the bank|our company))?\b/gi,
    '$1 $2 $3 cost',
  ],
  [/\bspend on (?:on|to|for|into)\b/gi, 'spend on'],
  [
    /\b(?:burn|burning|blow|blowing|sink|sinking|sunk|pour|pouring|throw|throwing|waste|wasting)(?: money)? (?:into|on|through|at|in)\b/gi,
    'spend on',
  ],
  [/\bdo we (?:pay|give|owe)(?: to)?\b/gi, 'do we pay'],
  [/\b(?:set|sets|setting) us back\b/gi, 'cost'],
  // Nobody owns a cost, so `Who owns the most cost?` is about the capabilities behind it.
  [
    /\b(who|which (?:of (?:our|the) )?(?:owners?|managers?|people|persons?|teams?|units?|departments?|leaders?)) (?:owns?|(?:is|are) (?:responsible|accountable) for|(?:is|are) in charge of|looks? after|manages?|runs?|controls?|answers? for) (?:the )?(most|least|highest|largest|biggest|lowest|smallest) (?:of (?:our|the) )?(?=(?:\p{L}+ )?(?:costs?|spend|spending|money|budgets?)\b)/giu,
    '$1 has the $2 ',
  ],
  [/\b(which (?:vendor|supplier|company|firm)|who) (?:is|are|stands?) behind\b/gi, '$1 makes'],
  // What the customer sees.
  [
    /\b(?:the |our )?(?:customers?|clients?) (?:(?:do|does|can|will) )?(?:not|never) (?:ever )?(?:see|sees|notice|notices)\b/gi,
    'invisible to the customer',
  ],
  [
    /\b(?:the |our )?(?:customers?|clients?) (?:actually |really |can |do |does )*(?:see|sees|notice|notices)\b/gi,
    'seen by the customer',
  ],
  [
    /\b(?:hidden from|invisible to|not (?:seen by|visible to|visible for)) (?:the |our )?(?:customers?|clients?)\b/gi,
    'invisible to the customer',
  ],
  // A date on which somebody looked.
  [
    /\b(?:has|have|had|did)? ?(?:nobody|no one|noone)(?: (?:has|have|had))?(?: (?:ever|yet|even))* (?:looked at|look at|gone over|checked|reviewed|assessed|rated|scored|updated)(?: (?:it|them|these|those))?\b/gi,
    ' not reviewed',
  ],
  [
    /\b(?:we |they )?(?:have|has|had|did|were|was) not (?:been |we )?(?:looked at|look at|gone over|checked|check|reviewed|review|assessed|assess|updated)\b/gi,
    'not reviewed',
  ],
  [/\b(last|been|were|was) (?:looked at|checked|gone over)\b/gi, '$1 reviewed'],
  [
    /\b(?:lose|loses|losing|run|runs|running|end|ends|stop|stops) (?:out of )?(?:(?:their|its|the|all) )*(?:(?:vendor|supplier) )?support\b/gi,
    'go out of support',
  ],
  [
    /^which (?:owners|people|persons|managers|teams|units) (?:have|has|own|are (?:responsible|accountable) for) (?!the |more|less|fewer|at |over |under |no )(.{3,80}? capabilities)\b(?=\W*$| (?:in|that|with)\b)/i,
    'who owns the $1',
  ],
  // Machines.
  [
    /\b(?:can|could) (?:be (?:done|handled|taken over|run) by )?(?:an? |the |our )?(?:robots?|bots?|machines?|computers?)(?: (?:do|take over|handle|run))?\b/gi,
    'automatable',
  ],
  [
    /\b(?:an? |the )?(?:robots?|bots?|machines?|computers?) (?:can|could) (?:do|take over|handle|run)\b/gi,
    'automatable',
  ],
  [/\b(?:we )?(?:can|could) (?:be )?automated?\b/gi, 'automatable'],
]

/** What a person wants to do with a system, and the word that an assessment of the systems has for it. */
const leave =
  /\b(?:get rid of|getting rid of|got rid of|ditch|throw (?:out|away)|scrap|kill(?: off)?|switch off|turn off|phase out|decommission|retire|shut down|drop)\b/gi

const systems = /\b(?:systems?|applications?|software|tools?|platforms?)\b/i
/** All that the columns of the lists say. */
const valuesOf = (atlas: Atlas) =>
  [...atlas.sets.values()].flatMap((s) => s.items.flatMap((i) => Object.values(i.data)))
const old = /(?<!\bhow )\b(?:old|older|outdated|legacy|obsolete)\b/gi

const aYear =
  /\b(?:per year|per annum|annually)\b|(?<!\b(?:than|in|for|within|least|half|over|once|about|last|next|this)) a year(?=\W*$)/gi
const projects = /\b(?:projects?|programmes?|programs?|initiatives?)\b/i
const named = 'January February March April May June July August September October November December'.split(
  ' ',
)
/** The date of the data in words. */
interface Today {
  /** `before 26 December 2026` */
  before: string
  /** `by 26 December 2026`, so this day counts too. */
  by: string
  after: string
  on: string
  /** `after 25 December 2026`, so today counts too. */
  still: string
}
function todayOf(atlas: Atlas): Today {
  const today = atlas.today()
  const now = Math.floor(today)
  const day = Math.round((today - now) * 31) + 1
  const text = (back: number) => {
    const d = new Date(Date.UTC(Math.floor(now / 12), now % 12, day - back))
    return `${d.getUTCDate()} ${named[d.getUTCMonth()]} ${d.getUTCFullYear()}`
  }
  const at = text(0)
  return {
    before: `before ${at}`,
    by: `by ${at}`,
    after: `after ${at}`,
    on: `on ${at}`,
    still: `after ${text(1)}`,
  }
}

type Moment = readonly [RegExp, (now: Today) => string]
/** `The projects that have started` are the ones that start by today. */
const moments: readonly Moment[] = [
  [
    /\b(?:have|has|are|is|did|do) not (?:yet )?(?:started|begun|begin|start)(?: yet)?\b/gi,
    (now) => `start ${now.after}`,
  ],
  [
    /\b(?:have|has|are|is|did|do) not (?:yet )?(?:been )?(?:finished|completed|delivered|done|ended|closed)(?: yet)?\b/gi,
    (now) => `end ${now.still}`,
  ],
  [
    /\b(?:(?:have|has|are|is|did) (?:we |already )*(?:started|begun|begin|start))\b(?: already)?(?! (?:before|after|in|since|by|on)\b)/gi,
    (now) => `start ${now.by}`,
  ],
  [
    /\b(?:(?:have|has|are|is|did) (?:we |already |now |been )*(?:finished|completed|delivered|done|ended|over|closed|finish|complete|deliver))\b(?: already| now)?(?! (?:before|after|in|since|by|on)\b)/gi,
    (now) => `end ${now.before}`,
  ],
  // `Which projects ended?`
  [/\b(?:already )?(?:finished|completed|ended)(?: already)?(?=\W*$)/gi, (now) => `end ${now.before}`],
  [
    /\b(?:are |is |do we )?(?:currently |already )?(?:run|running|active|ongoing|under way|underway|going on|in progress)(?: (?:right now|now|at the moment|today|currently|at present))*(?=\W*$)/gi,
    (now) => `run ${now.on}`,
  ],
]
/** `The applications that are out of support` lost it by today. */
const unsupported =
  /\b(?:(?:are|is|run|runs|running) (?:(?:already|now|currently|today) )*(?:out of|without) (?:(?:their|its|any|vendor|supplier) )*support|(?:are|is) (?:(?:already|now|currently) )*(?:no longer|not) supported(?: any ?more)?|have (?:already )?(?:go|gone|lost|run) (?:out of )?(?:(?:their|its|vendor|supplier) )*support)(?: (?:already|now|today|right now|at the moment))*(?=\W*$)/gi

const outOfSupport: readonly Moment[] = [[unsupported, (now) => `go out of support ${now.by}`]]
const momentsIn = (text: string, atlas: Atlas): readonly Moment[] => {
  const dated = (role: string) => [...atlas.sets.values()].some((s) => s.role === role && s.dated)
  return [
    ...(projects.test(text) && dated('programmes') ? moments : []),
    ...(systems.test(text) && dated('systems') ? outOfSupport : []),
  ]
}
/** The words such as `finished already`, which nobody can count without the date of the data. */
export const sinceToday = (text: string, atlas: Atlas): string | undefined =>
  [...(projects.test(text) ? moments : []), ...momentsIn(text, atlas)]
    .map(([re]) => text.match(re)?.[0])
    .find(Boolean)
/** `Before summer 2027` is before June. */
const summer = /\b(before|by|until|after) (?:the |next )?summer(?: (?:of )?(20\d\d))?\b/gi

/** `The third most expensive domain` has no `Third-party risk` in it, so it becomes `the 3rd most expensive domain`. */
const places = 'first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ')
const ordinals = '1st 2nd 3rd 4th 5th 6th 7th 8th 9th 10th'.split(' ')
const later = new RegExp(
  `\\b(${places.slice(1).join('|')})[ -](?=(?:most|least|fewest|highest|lowest|largest|biggest|greatest|smallest|` +
    'weakest|strongest|worst|best|poorest|cheapest|costliest|dearest|priciest)\\b)',
  'gi',
)
/** `third` for 3. */
export const placeText = (n: number) => places[n - 1] ?? `${n}th`

const relative =
  /(\b(?:since|than|from|to|with|of|before|after|until|by|the end of|the start of) )?(?:\b(?:in|during) )?\b(last|this|next) year\b/gi

/** The question in plain words. */
/** `How many people work in Manufacturing?` */
const workers =
  /\bhow many (?:people|persons|employees|workers|colleagues|ftes?|full[- ]time employees) (?:do we have |are there |are |work |sit )(?:working |employed )?(in|on|for|with)\b/gi

const employed =
  /\bhow many (?:employees|persons|workers|colleagues|ftes?|full[- ]time employees) (?:do we have|are there|work here)\b(?=\W*$)/gi

export function everyday(question: string, atlas?: Atlas): string {
  let text = question
  for (const [from, to] of short) text = text.replace(from, to)
  // `Shop and app` can be the name of an owner.
  const named = atlas?.full.memo('names with app', () =>
    [...atlas.full.nodes, ...[...atlas.full.sets.values()].flatMap((s) => s.items)]
      .map((n) => n.name.toLowerCase())
      .filter((n) => /\bapps?\b/.test(n)),
  )
  if (!named?.some((n) => text.toLowerCase().includes(n))) text = text.replace(app, 'application$1')
  text = text.replace(before, '')
  text = text.replace(later, (_, word: string) => ordinals[places.indexOf(word.toLowerCase())] + ' ')
  for (const [from, to] of say) text = text.replace(from, to)
  // `Anna Bergs capabilities` are those of Anna Berg.
  for (const set of atlas?.sets.values() ?? [])
    if (set.role === 'units')
      for (const { name } of set.items)
        if (text.toLowerCase().includes(name.toLowerCase() + 's '))
          text = text.replace(
            new RegExp(`\\b(${name.replace(/[^\p{L}\p{N} ]/gu, '\\$&')})s (?=\\p{L})`, 'giu'),
            "$1's ",
          )
  // `The maturity in 2028` is the column `Maturity 2028`.
  for (const { label } of atlas?.measures.values() ?? []) {
    const [, name, year] = /^(\p{L}[\p{L} ]*?) (20\d\d)$/u.exec(label) ?? []
    if (name) text = text.replace(new RegExp(`\\b(${name}) (?:in|for|by) (?=${year}\\b)`, 'gi'), '$1 ')
  }
  // The people of a domain are a column of the data, and its owners are a few of them.
  if (atlas) {
    const has = [...atlas.measures.values()].some((m) => m.role === 'people' && m.coverage > 0)
    text = text.replace(workers, has ? 'how many staff are $1' : 'how many employees are $1')
    if (has) text = text.replace(employed, 'how many staff do we have')
  }
  if (atlas && systems.test(text) && valuesOf(atlas).includes('Eliminate'))
    text = text.replace(leave, 'eliminate')
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * The words of the data: `old` is `ageing`, and `next year` is a year, when the data has a date. `Better than last year`
 * compares, and stays as it is. Only the readers of a number and of a filter need these words, because `next year` and
 * `old` tell the views more than `2027` and `ageing`.
 */
export function inData(text: string, atlas: Atlas): string {
  // All costs are costs of one year.
  text = text.replace(aYear, ' ')
  // The list has its own word for an old system.
  const ageing =
    systems.test(text) && valuesOf(atlas).find((v) => typeof v === 'string' && /^age?ing$/i.test(v))
  if (ageing) text = text.replace(old, String(ageing))
  const today = atlas.today()
  if (!today) return text
  const now = Math.floor(today)
  for (const [re, to] of momentsIn(text, atlas)) text = text.replace(re, to(todayOf(atlas)))
  // `How many projects does Payments have running?`
  text = text.replace(
    /\bhow many (\p{L}+) (?:does|do|has|have) (.+?) (?:have )?((?:run|start|end) (?:in|on|by|before|after) (?:\d+ )?\p{L}+ \d{4})/giu,
    'how many $1 in $2 $3',
  )
  text = text.replace(summer, (_, word: string, y?: string) => {
    const at = word.toLowerCase() === 'after' ? 7 : 5
    const year = y ? Number(y) : Math.floor(now / 12) + (now % 12 > at ? 1 : 0)
    return `${at === 7 ? 'after' : 'before'} ${named[at]} ${year}`
  })
  return text.replace(relative, (all, link: string | undefined, which: string) => {
    const year = Math.floor(today / 12) + { last: -1, this: 0, next: 1 }[which.toLowerCase()]!
    return !link ? `in ${year}` : /since|than|from|to|with|of/i.test(link) ? all : `${link}${year}`
  })
}
