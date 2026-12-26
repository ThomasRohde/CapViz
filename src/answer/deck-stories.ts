import type { Atlas } from '../model/atlas.js'
import type { Node } from '../model/types.js'
import * as tell from './deck-answer.js'
import type { Said } from './deck-answer.js'
import type { Look, Purpose } from './types.js'

/** One slide of a story: the views that can fill it, the best one first. */
export interface Step {
  views: readonly (string | Choice)[]
  /** What the slide tells, for the subtitle of the deck. It is true for each of the views. */
  tells: string
  /** A deck with fewer slides keeps the steps with the lowest numbers. */
  rank: number
  /** This step answers the question of the story. Without one of these steps, the deck must say so. */
  answers?: boolean
}
/** A view with settings that depend on the model. */
export interface Choice {
  view: string
  /** In place of the words of the step, when this view tells something else. */
  tells?: string
  /** The channels of the view that must have data here, also when the view can draw without them. */
  needs?: readonly string[]
  /** The model must have a set with this role. */
  role?: string
  /** The headline that fits this story best. When the picture does not have one, its first new headline is used. */
  says?: RegExp
  /** The slide has a use here only with such a headline. */
  only?: (text: string) => boolean
  set?: (atlas: Atlas) => Partial<Look>
}
export interface Story extends Purpose {
  steps: readonly Step[]
  /** The answer of the deck in the words of its question, from what its slides say. */
  answer: (said: Said) => string | undefined
  /** The usual number of slides, when it is not 6. */
  slides?: number
  /** Words in a question of a person that lead to this story. */
  words: RegExp
  /** When one of these views answers the question of a person, this story tells the reasons. */
  leads: readonly string[]
  /** CapViz uses this story for a question only. A person does not see it in the list of purposes. */
  quiet?: boolean
}

/** With names only, these two views show the names. A step about the target or the products needs more. */
const important: Choice = { view: 'wordmap', needs: ['size', 'now', 'target'] }
/** After the date of the plan, the names of the gaps are the news, and not their number. */
const open: Choice = { view: 'eyes', says: /most important gap/ }
/** The last slide of the deck names the thing to do first. So this one says how many need us, and shows the first ones. */
const few: Choice = {
  view: 'stadium',
  needs: ['value', 'importance'],
  says: /\bimportant (and|capabilities)\b/,
}
/**
 * Who does the same work is a way to save money when it is a part of the model that a person can see. Five of 405
 * capabilities with two owners, or with two systems, are no reason for a slide.
 */
const same = (text: string) => {
  const [, few, all] =
    /^([\d,]+) of (?:the )?([\d,]+) .* (?:are in two|have two systems)\b/.exec(text) ?? []
  const [, part] = /\bshare (\d+)% of their\b/.exec(text) ?? []
  const count = (s: string | undefined) => Number(s?.replace(/,/g, ''))
  return (part ? count(part) / 100 : count(few) / count(all)) >= 0.1
}
const twice: Choice[] = [
  { view: 'tenants', tells: 'which systems do the same work', only: same },
  { view: 'patchwork', only: same },
  { view: 'spectrum', only: same },
]
/** The link to cut is the news for a person who must act, and not only the circle. */
const loops: Choice = {
  view: 'clockwork',
  says: /\bno longer needs\b/,
  only: (text) => /\b(cut|no longer needs|wait for each other)\b/i.test(text),
}
const parts: Choice = { view: 'periodic', needs: ['products'], tells: 'what the products use' }
/** The mean at the end of the plan tells more than the number of the gaps, when there is a target. */
const plan: Choice[] = [
  { view: 'regatta', only: (text) => /\bbrings? the mean\b/.test(text) },
  { view: 'arrivals' },
]
/** One capability in many goals is the first one to talk about. */
const together: Choice = {
  view: 'spectrum',
  role: 'goals',
  only: (text) => /\bin the most \w+/.test(text),
  set: (atlas) => {
    const goals = [...atlas.sets.values()].find((s) => s.role === 'goals')
    return goals ? { encode: { set: goals.id } } : {}
  },
}

/**
 * The reasons to make a deck. Each story goes from what we have now to the problem, its reason, what it does to us,
 * and what to do. A step must add a new thing, so that a person can tell the story with the headlines only. The last
 * slide stays on the screen while the board talks, so it has the step that people can take.
 */
export const stories: readonly Story[] = [
  {
    id: 'invest',
    title: 'Where should we invest?',
    about: 'For the people who decide about the budget.',
    words: /\b(invest\w*|fund(s|ed|ing)?|budget\w*|spend more|money to|worth)\b/i,
    leads: ['orchard', 'stadium', 'mobile', 'relief', 'fortress', 'sealevel'],
    answer: tell.investFirst,
    steps: [
      { views: ['mobile', 'territory', 'balance'], tells: 'where the money goes now', rank: 2 },
      { views: ['relief', 'spread'], tells: 'what is weak', rank: 3 },
      { views: [few, 'iris', important], tells: 'which few need us first', rank: 4 },
      { views: ['garden', 'ladders'], tells: 'what holds us back', rank: 7 },
      { views: ['fortress', 'sealevel'], tells: 'where a rival can win', rank: 5 },
      { views: ['eyes', 'arrivals'], tells: 'which gaps have no plan', rank: 6 },
      { views: ['orchard', 'ascent'], tells: 'what to improve first', rank: 1, answers: true },
    ],
  },
  {
    id: 'save',
    title: 'Where can we save money?',
    about: 'For the people who must lower the cost and not harm the business.',
    words:
      /\b(sav(e|es|ing|ings)|cheap\w*|cut|cuts|reduc\w*|lower|costs?|expensive|double|twice|duplicat\w*)\b/i,
    leads: ['territory', 'balance', 'autumn', 'receipt', 'spectrum', 'tenants', 'circuit', 'iceberg'],
    answer: tell.saveFirst,
    steps: [
      { views: ['balance', 'territory'], tells: 'where the money goes', rank: 2 },
      { views: ['mobile', 'relief'], tells: 'what gets too much', rank: 3 },
      {
        views: [{ view: 'jugglers', only: (text) => /\bof the yearly spend: /.test(text) }],
        tells: 'who decides about the money',
        rank: 7,
      },
      {
        views: ['iceberg', { view: 'receipt', tells: 'what the products cost' }],
        tells: 'what nobody outside sees',
        rank: 6,
      },
      { views: twice, tells: 'who does the same work', rank: 4 },
      { views: ['circuit'], tells: 'where AI can do the work', rank: 5 },
      { views: ['autumn'], tells: 'what we can let go', rank: 1, answers: true },
    ],
  },
  {
    id: 'stop',
    title: 'What can stop us, and for how long?',
    about: 'For the people who keep the business running.',
    words:
      /\b(stops?|stopp\w*|outages?|fail\w*|down|crash\w*|resilien\w*|critical|depend\w*|break\w*|disaster|recover\w*)\b/i,
    leads: ['outage', 'shockwave', 'clockwork', 'bedrock', 'ladders', 'compass', 'forecast'],
    answer: tell.stopsUs,
    steps: [
      { views: ['outage', 'shockwave', 'compass'], tells: 'what a failure does', rank: 1, answers: true },
      { views: ['bedrock'], tells: 'which systems carry the work', rank: 2 },
      { views: ['ladders', 'shockwave'], tells: 'which part carries many others', rank: 4 },
      { views: ['pulse', 'forecast'], tells: 'when the work is most difficult', rank: 5 },
      { views: [loops], tells: 'what makes a restart slow', rank: 3 },
    ],
  },
  {
    id: 'target',
    title: 'How good are we, and do we reach the target?',
    about: 'For the people who follow the progress.',
    words: /\b(good|matur\w*|targets?|gaps?|weak\w*|strong\w*|progress|on track|behind|improv\w*)\b/i,
    leads: ['iris', 'spread', 'garden', 'fog', 'arrivals', 'regatta', 'wordmap'],
    answer: tell.reachTarget,
    steps: [
      { views: ['iris', important], tells: 'how far we are from the target', rank: 1, answers: true },
      { views: ['spread'], tells: 'what the mean hides', rank: 4 },
      { views: ['fog'], tells: 'how sure we are', rank: 7 },
      { views: ['garden', 'ladders'], tells: 'what holds us back', rank: 6 },
      { views: plan, tells: 'how far the plan takes us', rank: 2, answers: true },
      { views: [open], tells: 'which gaps have no plan', rank: 5 },
      { views: ['ascent', 'orchard'], tells: 'what comes first', rank: 3 },
    ],
  },
  {
    id: 'goals',
    title: 'Do we reach our goals?',
    about: 'For the people who promised the goals.',
    role: 'goals',
    words: /\b(goals?|objectives?|okrs?|strateg(y|ic)|promis\w*|outcomes?)\b/i,
    leads: ['chains'],
    answer: tell.reachGoals,
    steps: [
      { views: ['iris', important], tells: 'how far we are from the target', rank: 4 },
      { views: [together], tells: 'what the goals need together', rank: 3 },
      { views: [open], tells: 'which gaps have no plan', rank: 5 },
      { views: plan, tells: 'how far the plan takes us', rank: 2 },
      {
        // The weakest link of a goal comes before all other work, so no other slide says what comes first.
        views: [{ view: 'chains', says: /^(Repair\b|\d+ repairs lift\b)/ }],
        tells: 'what makes the goals stronger',
        rank: 1,
        answers: true,
      },
    ],
  },
  {
    id: 'changed',
    title: 'What changed, and what comes next?',
    about: 'For the people who saw the last version.',
    words: /\b(chang\w*|new|since|differen\w*|last (time|month|year|version)|versions?|before|coming)\b/i,
    leads: ['redline'],
    answer: tell.changedAndNext,
    steps: [
      { views: ['redline'], tells: 'what is different', rank: 1, answers: true },
      { views: ['iris'], tells: 'how far we are from the target', rank: 7 },
      { views: plan, tells: 'how far the plan takes us', rank: 2 },
      { views: ['loom'], tells: 'where the programmes overlap', rank: 3 },
      { views: ['forecast', 'pulse'], tells: 'which months are difficult', rank: 5 },
      { views: [open], tells: 'what is still open', rank: 6 },
      { views: ['ascent', 'orchard'], tells: 'what comes next', rank: 4 },
    ],
  },
  {
    id: 'first',
    title: 'What must we do first?',
    about: 'For the people who plan the work of the next year.',
    words: /\b(first|start|priorit\w*|urgent|order|next|plan|roadmap|begin)\b/i,
    leads: ['ascent', 'stadium', 'loom', 'eyes', 'pulse', 'table'],
    answer: tell.doFirst,
    steps: [
      { views: [few, 'iris', important], tells: 'which few need us first', rank: 5 },
      { views: ['eyes', 'arrivals'], tells: 'which gaps have no plan', rank: 3 },
      { views: ['loom'], tells: 'where the programmes overlap', rank: 4 },
      {
        views: [{ view: 'pulse', says: /\bgood time\b|\bNo \w+ is free\b/ }, 'forecast'],
        tells: 'when there is time for a change',
        rank: 6,
      },
      { views: ['table'], tells: 'who must be in the room', rank: 7 },
      {
        views: [{ view: 'orchard', only: (text) => /improvements give/.test(text) }],
        tells: 'what gives the most for the least effort',
        rank: 2,
        answers: true,
      },
      { views: ['ascent'], tells: 'what the others wait for', rank: 1, answers: true },
    ],
  },
  {
    id: 'domain',
    title: 'What must we know about one domain?',
    about: 'For the owner of one domain, on five pages.',
    slides: 5,
    words: /\b(domain|department|division|part of)\b/i,
    leads: [],
    answer: tell.oneDomain,
    steps: [
      { views: [{ view: 'map', says: /lowest/ }, 'deep'], tells: 'what is inside', rank: 1, answers: true },
      { views: ['iris', important], tells: 'how good it is', rank: 2 },
      { views: ['relief', 'territory', 'balance'], tells: 'where its money goes', rank: 3 },
      { views: ['outage', 'shockwave', 'compass'], tells: 'what a failure does', rank: 4 },
      { views: ['patchwork', 'spectrum'], tells: 'who does the work', rank: 6 },
      { views: ['eyes', 'arrivals', 'orchard'], tells: 'what comes next', rank: 5 },
    ],
  },
  {
    id: 'what',
    title: 'What do we have?',
    about: 'For a new member of the board.',
    words: /\b(what do we (have|do)|overview|summary|everything|products?|explain|about us|board|know)\b/i,
    leads: ['map', 'deep', 'periodic', 'transit'],
    answer: tell.whatWeHave,
    steps: [
      { views: ['map', 'deep'], tells: 'what we do', rank: 1, answers: true },
      {
        views: [{ view: 'patchwork', says: /most capabilities/ }, 'spectrum'],
        tells: 'who does it',
        rank: 5,
      },
      { views: ['transit', parts], tells: 'how the work flows', rank: 7 },
      { views: ['territory', 'balance'], tells: 'where the money goes', rank: 2 },
      { views: ['iris', important], tells: 'how good we are', rank: 3 },
      { views: [{ view: 'sealevel', says: /highest/ }, 'fortress'], tells: 'what sets us apart', rank: 4 },
      { views: ['loom', 'eyes'], tells: 'what we change now', rank: 6 },
    ],
  },
  {
    id: 'organise',
    title: 'Is the work in the right place?',
    about: 'For the people who plan the organisation.',
    quiet: true,
    words:
      /\b(who|owns?|owners?|units?|teams?|organi[sz]\w*|reorgani\w*|merge\w*|split\w*|hands?|silos?)\b/i,
    leads: ['patchwork', 'jugglers', 'pinball', 'division', 'contact', 'constellations', 'zipper', 'score'],
    answer: tell.rightPlace,
    steps: [
      { views: ['patchwork', 'spectrum'], tells: 'who does the work', rank: 1, answers: true },
      { views: ['pinball', 'transit'], tells: 'how the work moves', rank: 2 },
      { views: ['spectrum'], tells: 'who does the same work', rank: 5 },
      { views: ['constellations'], tells: 'what belongs together', rank: 3 },
      { views: ['contact'], tells: 'where the natural borders are', rank: 4 },
      { views: ['jugglers'], tells: 'who carries too much', rank: 6 },
      { views: ['division'], tells: 'what a part takes with it', rank: 7 },
    ],
  },
]

/**
 * The domain that needs a deck most: the largest sum of the gaps, each one with its importance. Without these values,
 * it is the largest domain.
 */
export function mostUrgent(atlas: Atlas): Node {
  const by = (role: string) => [...atlas.measures.values()].find((m) => m.role === role)
  const [now, target, importance] = ['maturity', 'target', 'importance'].map(by)
  const need = (d: Node) =>
    !now || !target
      ? 0
      : d.leaves.reduce((sum, l) => {
          const [a, b, c] = [now, target, importance].map((m) => m && atlas.number(m, l))
          return a === undefined || b === undefined
            ? sum
            : sum + Math.max(0, b - a) * (importance ? (c ?? 0) : 1)
        }, 0)
  const rank = atlas.domains.map((d) => ({ d, need: need(d), size: atlas.size(d) }))
  return rank.reduce((a, b) => (b.need > a.need || (b.need === a.need && b.size > a.size) ? b : a)).d
}
