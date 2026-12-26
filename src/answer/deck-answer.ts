import type { Atlas } from '../model/atlas.js'
import type { Drawn } from './deck-scene.js'
import { join, plain } from './headline/words.js'
import { allRows } from './tell.js'
import type { DeckSlide, Headline } from './types.js'

// A deck answers one question, so it has one answer. These functions make it from the headlines of its slides. They
// change the words only, and never a number or a name, so the answer and the slides cannot disagree.

/** A slide that is in the deck, with all that CapViz can say about its picture. */
export interface Page {
  slide: DeckSlide
  /** The title that a reader sees. */
  title: string
  drawn: Drawn
}

/** What the slides of a deck say, for the function that makes its answer. */
export class Said {
  constructor(
    readonly atlas: Atlas,
    private readonly pages: readonly Page[],
  ) {}

  /** The title of the slide with this view, as a reader sees it. */
  title(view: string): string | undefined {
    return this.pages.find((p) => p.slide.view === view)?.title
  }
  /** The title of the slide with this view, when a person wrote it. It is stronger than all that CapViz can say. */
  own(view: string): string | undefined {
    return this.pages.find((p) => p.slide.view === view && p.slide.own)?.title
  }
  /**
   * The first sentence of a picture with these words. It can be the title, or another one of the same picture. A person
   * who writes an own title does not want the sentence of CapViz, so there is none.
   */
  find(view: string, words: RegExp): Headline | undefined {
    const page = this.pages.find((p) => p.slide.view === view && !p.slide.own)
    const own = page?.drawn.headlines.find((h) => h.text === page.title && words.test(h.text))
    return own ?? page?.drawn.headlines.find((h) => words.test(h.text))
  }
  /** All rows of the proof of a headline. */
  rows(h: Headline) {
    return allRows(h.proof)
  }
  /** The names of the capabilities of a headline: all of them, or the first ones when they are too long to read. */
  names(h: Headline, room = 110) {
    const all = h.nodes.flatMap((id) => {
      const name = this.atlas.full.find(id)?.name
      return name === undefined ? [] : [plain(name)]
    })
    if (join(all).length <= room) return join(all)
    let n = all.length - 1
    while (n > 1 && all.slice(0, n).join(', ').length > room - 14) n--
    return `${all.slice(0, n).join(', ')} and ${all.length - n} ${all.length - n === 1 ? 'other' : 'others'}`
  }
}

const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** `At level 2, start with A and 5 others: 10% of the value for 4% of the effort`, with all names. */
function harvest(said: Said, begin: string): string | undefined {
  const h = said.find('orchard', /\bstart with\b/i)
  const [, level, tail] =
    (h && /^(?:In .+?, )?(?:at (level \d+), )?start with .+?(?:: (.+))?$/i.exec(h.text)) ?? []
  if (!h || !h.nodes.length) return undefined
  const [, value, effort] =
    /(.*?\d+%|half) of (?:the )?(?:estimated )?value(?:,| for) (.*?\d+%|half) of (?:the )?effort$/.exec(
      tail ?? '',
    ) ?? []
  const gain = value ? `${value} of the value for ${effort} of the effort` : tail
  const place = level ? `, ${h.nodes.length > 1 ? 'all ' : ''}at ${level}` : ''
  return `${begin} ${said.names(h)}${place}${gain ? `: ${gain}` : ''}`
}
/** `Improve Network first: 39 other capabilities at level 3 wait for it`. */
function unlock(said: Said, begin: (name: string) => string): string | undefined {
  const h = said.find('ascent', /\bimprove .+ first: /i)
  const [, place = '', name, tail] = (h && /^(In .+?, )?improve (.+) first: (.+)$/i.exec(h.text)) ?? []
  return name && `${place}${place ? low(begin(name)) : begin(name)}: ${tail}`
}

/** Where to invest: the improvements that give the most, or the one that the most others wait for. */
export const investFirst = (said: Said) =>
  harvest(said, 'Invest first in') ?? unlock(said, (name) => `Invest first in ${name}`)

/** What to do first: the improvement that the others wait for, or the ones that give the most. */
export const doFirst = (said: Said) =>
  said.own('ascent') ?? unlock(said, (name) => `Improve ${name} first`) ?? harvest(said, 'Improve first')

/** Where to save: the capabilities that matter least, with their cost. */
export function saveFirst(said: Said): string | undefined {
  const h = said.find('autumn', /\bmatters? least (costs?|takes?) /)
  const [, what, does, cost] = (h && /^The (.+ matters? least) (costs?|takes?) (.+)$/.exec(h.text)) ?? []
  const it = /s$/.test(does ?? '') ? 'it' : 'they'
  return what ? `Look for savings first in the ${what}: ${it} ${does} ${cost}` : undefined
}

/** What stops us, and for how long: the worst failure, what stops with it, and when all work again. */
export function stopsUs(said: Said): string | undefined {
  const h = said.find('outage', /^If .+ stops for .+ stops? too$/)
  const [, name, hours, more] = (h && /^If (.+?) stops for (.+?), (.+)$/.exec(h.text)) ?? []
  if (!name) return undefined
  const worst = said.find('outage', /\bmore damage than\b/)
  const back = /work again only after (.+)$/.exec(
    said.find('outage', /work again only after/)?.text ?? '',
  )?.[1]
  const [, week, down] =
    /^(.+) after .+ stops for .+?, (.+ still down)$/.exec(
      said.find('outage', / still down$/)?.text ?? '',
    ) ?? []
  const end = back
    ? `, and all work again only after ${back}`
    : down
      ? `, and after ${low(week)}, ${down}`
      : ''
  return worst
    ? `A stop of ${name} for ${hours} does the most damage: ${more}${end}`
    : `When ${name} stops for ${hours}, ${more}${end}`
}

/** How good we are, and if the plan is enough: the gaps of now, and the mean after the last project. */
export function reachTarget(said: Said): string | undefined {
  const own = said.own('regatta') ?? said.own('arrivals') ?? said.own('iris') ?? said.own('wordmap')
  if (own) return own
  const now = said.title('iris') ?? said.title('wordmap')
  const plan = said.find('regatta', /\bbrings? the mean\b/)
  const [, from, to] = (plan && / from ([\d.,]+\S*) to ([\d.,]+\S*?)(?: |$)/.exec(plan.text)) ?? []
  const goal = plan && /The mean target is ([\d.,]+[^\s.]*)\. /.exec(plan.proof.how + ' ')?.[1]
  if (plan && from && to && goal) {
    const [a, b, c] = [from, to, goal].map((v) => parseFloat(v.replace(/,/g, '')))
    const there = c >= a ? b >= c : b <= c
    const text = low(plan.text.replace(/\. The target is .+$/, ''))
    return there
      ? `Yes, on average: ${text}, and the target is ${goal}`
      : `No, not with this plan: ${text}, and the target is ${goal}`
  }
  const closes = said.find('arrivals', /\bplan closes\b/)
  if (closes) return `Not yet: ${low(now ?? closes.text)}. ${now ? closes.text : ''}`.replace(/\. $/, '')
  if (!now) return undefined
  return /\b(all|both|the only) .*(at|above) (its|their) target/i.test(now)
    ? `Yes: ${low(now)}`
    : `Not yet: ${low(now)}`
}

/** If we reach the goals: how many need a capability below its target, and what makes them stronger. */
export function reachGoals(said: Said): string | undefined {
  const h = said.find('chains', /\bbreaks? first\b/)
  const repair = said.find('chains', /^(Repair .+, and |\d+ repairs lift )/)
  if (!h) return undefined
  const all = said.rows(h)
  const weak = all.filter((r) => typeof r.values[0] === 'number' && r.values[0] < 100).length
  const some =
    weak === all.length
      ? weak > 2
        ? `all ${weak}`
        : weak === 2
          ? 'both'
          : 'the only'
      : `${weak} of the ${all.length}`
  const goals = weak === 1 && all.length === 1 ? 'goal needs' : weak === 1 ? 'goals needs' : 'goals need'
  const next = repair?.text.replace(/^Repair (.+?), and /, 'Repair $1 first, and ')
  return weak
    ? `Not yet: ${some} ${goals} a capability that is below its target. ${next ?? h.text}`
    : `Yes: ${low(h.text)}`
}

/** What changed, and what comes next. */
export function changedAndNext(said: Said): string | undefined {
  const changed = said.title('redline')
  const next = comesNext(said)
  return changed && next ? `${changed}. ${next}` : (changed ?? next)
}
/** The next thing to do, for a deck that tells first what happened. */
export const comesNext = (said: Said) =>
  said.own('ascent') ??
  said.own('orchard') ??
  unlock(said, (name) => `Next comes ${name}`) ??
  harvest(said, 'Next come')

/** One domain in one sentence: how far it is from its target, and its weakest part. */
export function oneDomain(said: Said): string | undefined {
  const [far, weak] = [said.title('iris') ?? said.title('wordmap'), said.title('map') ?? said.title('deep')]
  // Both sentences start with the name of the domain, and the reader needs it one time.
  return far && weak
    ? `${far}. ${up(weak.replace(/^In .+?, (?=at |[^,]+$|.* ha(s|ve) )/, ''))}`
    : (weak ?? far)
}

/** What we have: the size of the model, and its largest domain. */
export function whatWeHave(said: Said): string | undefined {
  const size = said.find('map', /^The model has /)
  const [, name, are, of, count] =
    /^(.+) (is|are) the largest of [\d,]+ (\w+), with (.+?)(?: of .+)?$/.exec(
      said.find('map', / the largest of /)?.text ?? '',
    ) ?? []
  if (!size) return undefined
  const we = size.text.replace(/^The model has/, 'We have')
  return name
    ? `${we}. The largest ${are === 'is' ? of.replace(/s$/, '') : of} ${are} ${name}, with ${count}`
    : we
}

/** If the work is in the right place: the capabilities that more than one owner does. */
export function rightPlace(said: Said): string | undefined {
  const twice = said.find('patchwork', /\b(in two or more|do the same work|has two or more)\b/)
  const hands = said.find('pinball', /\bchanges hands\b/)
  if (!twice) return hands?.text
  const none = /^(In .+, )?no /i.test(twice.text)
  const first = none ? twice.text : `Not all of it: ${low(twice.text)}`
  return hands ? `${first}. ${hands.text}` : first
}
