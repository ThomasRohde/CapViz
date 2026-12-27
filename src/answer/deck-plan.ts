import type { Atlas } from '../model/atlas.js'
import { ModelError } from '../model/types.js'
import type { Place } from '../scene/slide.js'
import { viewOf } from '../views/index.js'
import { ask } from './ask.js'
import { Said } from './deck-answer.js'
import type { Page } from './deck-answer.js'
import { namesBehind, repeats } from './deck-same.js'
import { partOf, pictureOf, ready } from './deck-scene.js'
import type { Drawn } from './deck-scene.js'
import { mostUrgent, stories } from './deck-stories.js'
import type { Choice, Step, Story } from './deck-stories.js'
import { doubts } from './doubts.js'
import { listed } from './say.js'
import { namesStart } from './start.js'
import type { Asked, DeckSlide, Headline, Look, Purpose, SavedDeck } from './types.js'

/** The reasons to make a deck. Each one has its own order of slides. */
export const purposes: readonly Purpose[] = stories
  .filter((s) => !s.quiet)
  .map(({ id, title, about, role }) => ({ id, title, about, ...(role && { role }) }))

const rolesOf = (atlas: Atlas) =>
  new Set<string | undefined>([...atlas.full.sets.values()].map((s) => s.role))
/** The reasons that fit this model. A model without goals has no deck about them. */
export function purposesFor(atlas: Atlas): Purpose[] {
  const roles = rolesOf(atlas)
  return purposes.filter((p) => p.role === undefined || roles.has(p.role))
}

export interface PlanOptions {
  /** The id of a purpose, or a question in the words of a person. */
  about: string
  /** The most slides with a view. The default is 6. */
  slides?: number
  /** Only one part of the model. */
  focus?: string
  /**
   * The place for a picture on the slides of a company: the `picture` of `templateLook`. Then the deck has only
   * pictures that a person can read there.
   */
  paper?: Place
}

/** How far a plan is, before it draws the next picture. */
export interface PlanProgress {
  /** The slides that are ready. */
  slides: readonly DeckSlide[]
  /** How many slides the deck will have, as far as CapViz knows now. */
  of: number
  /** The question of the picture that comes next. */
  next: string
}

/** A picture that a slide can have, and what it tells. */
interface Wish {
  look: Look
  tells: string
  needs?: readonly string[]
  says?: RegExp
  only?: (text: string) => boolean
}
/** A slide of the plan: the pictures that can fill it, and later the slide. */
interface Part {
  /** 0 for the answer to a question. */
  rank: number
  wishes: Wish[]
  step?: Step
  /** The slide answers the question of a person. A doubt does not remove it: the notes tell the doubt. */
  direct?: boolean
  slide?: DeckSlide
  tells?: string
  /** No picture of this part can add something to the deck. */
  out?: boolean
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const viewOfStep = (v: string | Choice) => (typeof v === 'string' ? v : v.view)

/** The story that explains the answer: that of the first answers, and that of the words of the person. */
function storyFor({ question, answers }: Asked): Story | undefined {
  let best: Story | undefined
  let most = 0
  for (const story of stories) {
    const words = new Set([...question.matchAll(new RegExp(story.words, 'gi'))].map(([w]) => plain(w)))
    const score = answers
      .slice(0, 4)
      .reduce((sum, a, i) => sum + (story.leads.includes(a.view) ? 3 / (1 + i) : 0), words.size)
    if (score > most) [best, most] = [story, score]
  }
  return best
}

/** What a person wrote, as the title of a deck. */
function titleOf(question: string) {
  const text = question.replace(/\s+/g, ' ')
  const asks =
    /^(what|where|which|who|whose|when|why|how|if|is|are|do|does|did|can|could|should|will|must|have|has)\b/i.test(
      text,
    )
  return text.charAt(0).toUpperCase() + text.slice(1) + (asks && !/[.!?…]$/.test(text) ? '?' : '')
}

/**
 * Keep the parts of a look that have a value, and the settings that the picture really has. The level of the slide
 * is one of them, because its headline names things of that level. The page and the screen have more room, and
 * without the level they show another one.
 */
function saved(look: Look, { scene }: Drawn): Look {
  const params = Object.fromEntries(
    Object.keys(look.params ?? {}).flatMap((k) => (k in scene.values ? [[k, scene.values[k]]] : [])),
  )
  const detail = look.detail ?? scene.atlas.options.level ?? 'all'
  return {
    view: look.view,
    ...(Object.keys(params).length && { params }),
    ...(look.encode && { encode: look.encode }),
    ...(look.focus !== undefined && { focus: look.focus }),
    ...(detail !== undefined && { detail }),
    ...(look.where !== undefined && { where: look.where }),
    ...(look.finding !== undefined && { finding: look.finding }),
    ...(look.asked !== undefined && { asked: look.asked }),
  }
}

/** A headline that says that there is nothing to see. Another picture is better, when the story has one. */
const nothing = new RegExp(
  [
    /(^|, )(none of|no) (the \d+ )?(capability|important|two|group|layer|systems?)\b(?!.*, but )/,
    /\b(no other capability stops|the same at this level|has no loop|makes? no loop)\b/,
    /\b(a programme works on|sees) each of\b/,
  ]
    .map((r) => r.source)
    .join('|'),
  'i',
)
const empty = (h: Headline) => nothing.test(h.text)

/** The doubts about a picture. A story can choose other data for a view, such as the goals in place of the units. */
const doubtsOf = (look: Look, ...given: Parameters<typeof doubts>) =>
  doubts(...given).filter((d) => !look.encode || !/ and its question is about /.test(d))

/** Why a person cannot trust a picture, or cannot have it. An empty list is a good picture. */
function faults(atlas: Atlas, { look, needs = [] }: Wish, paper?: Place): string[] {
  try {
    const { shows, view, support } = ready(atlas, look, paper)
    if (!support.ready) return support.missing.map((m) => m.hint)
    const without = view.channels.filter(
      (c) => needs.includes(c.key) && support.encoding[c.key] === undefined,
    )
    if (without.length) return without.map((c) => c.hint)
    return doubtsOf(look, shows, view, support).map((d) => d.charAt(0).toUpperCase() + d.slice(1) + '.')
  } catch (error) {
    if (error instanceof ModelError) return [error.message]
    throw error
  }
}

/** The picture, or nothing when CapViz cannot draw it. Then the next view of the step gets its place. */
function drawnOr(model: Atlas, look: Look, paper?: Place): Drawn | undefined {
  try {
    return pictureOf(model, look, paper)
  } catch (error) {
    if (error instanceof ModelError) return undefined
    throw error
  }
}

/** The pictures that can fill a step of a story, with the settings for this part of the model. */
function wishesOf(step: Step, model: Atlas, part: Atlas, focus: string | undefined): Wish[] {
  const roles = rolesOf(model)
  return step.views
    .filter((v) => typeof v === 'string' || v.role === undefined || roles.has(v.role))
    .map((v) =>
      typeof v === 'string'
        ? { look: { view: v, focus }, tells: step.tells }
        : {
            look: { view: v.view, focus, ...v.set?.(part) },
            tells: v.tells ?? step.tells,
            needs: v.needs,
            says: v.says,
            only: v.only,
          },
    )
}

/** The slides that a question or a story wants, in the order of the deck. */
function wanted(model: Atlas, { about, focus, paper }: PlanOptions) {
  const text = about.trim()
  const parts: Part[] = []
  let story = stories.find((s) => s.id === text.toLowerCase() || plain(s.title) === plain(text))
  let title = story?.title ?? titleOf(text)
  if (!story) {
    const asked: Asked = text
      ? ask(text, partOf(model, { view: 'map', focus }), { limit: 8 })
      : { question: '', about: [], answers: [] }
    story = storyFor(asked)
    if (!story && !asked.answers.length)
      throw new ModelError(
        'no-answer',
        `CapViz found no view for the question "${text}". Use other words, or one of these: ` +
          purposes.map((p) => `${p.id} (${p.title})`).join(', '),
      )
    const wishes = asked.answers
      .filter((a) => a.ready)
      .map(({ view, params, encode, detail, ...a }, i): Wish => {
        const where = a.where ?? (i ? undefined : asked.where)
        return {
          look: { view, params, encode, detail, where, focus: a.focus ?? focus },
          tells: 'the answer',
        }
      })
    // The first answers are nearly as good as each other, so one without a doubt is the best.
    const safe = wishes.slice(0, 3).findIndex((w) => !faults(model, w, paper).length)
    if (safe > 0) wishes.unshift(...wishes.splice(safe, 1))
    // The number or the name that the question asks for is the first slide, and the best view tells more about it.
    const { fact } = asked
    if (fact) parts.push({ rank: 0, wishes: [{ look: fact.look, tells: 'the answer' }], direct: true })
    if (wishes.length)
      parts.push(
        fact
          ? { rank: 0, wishes: wishes.map((w) => ({ ...w, tells: 'more about it' })) }
          : { rank: 0, wishes, direct: true },
      )
    const other = asked.together?.filter((v) => v !== wishes[0]?.look.view) ?? []
    for (const view of wishes.length ? other : [])
      parts.push({ rank: 0, wishes: wishes.filter((w) => w.look.view === view) })
    // No story has this answer in it, such as the parts of a product that leaves. Then the next answers explain it.
    if (!story)
      for (const w of wishes.slice(1, 4))
        parts.push({ rank: parts.length, wishes: [{ ...w, tells: 'more about it' }] })
    // When the question is about one part of the model, the reasons are about this part too.
    focus = wishes[0]?.look.focus ?? focus
  }
  if (story?.id === 'domain') {
    focus ??= mostUrgent(model).id
    if (title === story.title)
      title = `What must we know about ${partOf(model, { view: 'map', focus }).name}?`
  }
  const part = partOf(model, { view: 'map', focus })
  for (const step of story?.steps ?? [])
    parts.push({ rank: step.rank, step, wishes: wishesOf(step, model, part, focus) })
  return { story, title, part, parts, asked: text }
}

/** `Bank: what the deck is about`. The name `Bank: business capability model` has a colon of its own. */
export const named = (name: string, text: string) =>
  name.includes(':') ? `${name}. ${text[0].toUpperCase()}${text.slice(1)}` : `${name}: ${text}`

/** What the deck is about, below its title. It names the slides that carry the story, and no number. */
function subtitleOf(model: Atlas, { story, part, parts }: ReturnType<typeof wanted>) {
  const name = part.name === model.name ? model.name : `${part.name} in ${model.name}`
  const made = parts.filter((p) => p.slide)
  if (!lacksRole(model, story) && made.some((p) => p.direct || p.step?.answers)) {
    const told = [...made].sort((a, b) => a.rank - b.rank).slice(0, 3)
    const cost = [...model.measures.values()].some((m) => m.role === 'cost')
    const tells = made
      .filter((p) => told.includes(p))
      .map((p) => (cost ? p.tells! : p.tells!.replace(/money goes/, 'people work')))
    return named(name, listed([...new Set(tells)]))
  }
  return `${name}. ${noAnswer(model, story, parts)}`
}

/** Another set in place of the goals does not answer a question about goals. */
const lacksRole = (model: Atlas, story: Story | undefined) =>
  story?.role !== undefined && !rolesOf(model).has(story.role)

/** A deck that does not answer its question must say so, and tell what the model needs. */
function noAnswer(model: Atlas, story: Story | undefined, parts: readonly Pick<Part, 'step' | 'wishes'>[]) {
  const answers = parts.filter((p) => p.step?.answers)
  const hint = answers
    .flatMap((p) => (lacksRole(model, story) ? p.wishes : []))
    .flatMap((w) => viewOf(w.look.view).channels.filter((c) => c.kind === 'set'))[0]?.hint
  const reasons = hint
    ? [hint]
    : answers
        .flatMap((p) => p.wishes.map((w) => faults(model, w)))
        .filter((f) => f.length)
        .sort((a, b) => a.length - b.length)[0]
  return ['The model cannot answer this question yet.', ...(reasons ?? [])].join(' ')
}

/** The story of a deck. A deck from before `about` has the title of its story. */
export function storyOf({ about, title }: SavedDeck): Story | undefined {
  if (about !== undefined) return stories.find((s) => s.id === about)
  const told = stories.find((s) => plain(s.title) === plain(title))
  return (
    told ??
    (/^What must we know about .+\?$/.test(title) ? stories.find((s) => s.id === 'domain') : undefined)
  )
}

/**
 * The answer of a deck in one or two sentences, for the page with all its headlines. It has only the numbers and the
 * names of the slides. The words of a person on the slide that answers are the answer. There is none when a person puts
 * the deck together, or takes the slide away that answers.
 */
export function answerOf(deck: SavedDeck, atlas: Atlas, pages: readonly Page[]): string | undefined {
  const text = answerIn(deck, atlas, pages)
  // A headline has no full stop, but two sentences need one each.
  return text && /[.?!] \p{Lu}/u.test(text) && !/[.?!]$/.test(text) ? text + '.' : text
}
function answerIn(deck: SavedDeck, atlas: Atlas, pages: readonly Page[]): string | undefined {
  const story = storyOf(deck)
  if (!story) {
    // A slide of another deck can have the mark too, and it answers another question.
    const question = plain(deck.about ?? deck.title)
    return pages.find(({ slide }) => slide.answers && plain(slide.asked ?? question) === question)?.title
  }
  const model = atlas.full
  const focus = deck.slides[0]?.focus
  const part = partOf(model, { view: 'map', focus })
  const parts = story.steps.map((step) => ({ step, wishes: wishesOf(step, model, part, focus) }))
  const views = parts.flatMap((p) => (p.step.answers ? p.step.views.map(viewOfStep) : []))
  const answers = pages.filter((p) => views.includes(p.slide.view))
  const told = story.answer(new Said(model, pages))
  if (answers.length && !lacksRole(model, story)) return told ?? answers.at(-1)!.title
  // The data is there, so a person did not want this slide.
  const can = parts.some((p) => p.step.answers && p.wishes.some((w) => !faults(model, w).length))
  if (can && !lacksRole(model, story)) return undefined
  return [noAnswer(model, story, parts), told].filter(Boolean).join(' ')
}

/**
 * Make a deck, and stop before each picture, so that a page can show the progress and stay alive:
 * `for (let s = steps.next(); !s.done; s = steps.next()) await show(s.value)`. The last value is the deck.
 */
export function* planDeckSteps(atlas: Atlas, options: PlanOptions): Generator<PlanProgress, SavedDeck> {
  const model = atlas.full
  const plan = wanted(model, { ...options, focus: options.focus ?? atlas.options.focus })
  const { story, parts } = plan
  const wish = options.slides ?? story?.slides ?? 6
  const most = wish >= 1 ? Math.floor(wish) : 1
  // This looks at the data only, so it is fast. After it, each picture that CapViz draws can be in the deck.
  const usable = new Map<Part, Wish[]>(
    parts.map((p) => [
      p,
      p.direct ? p.wishes : p.wishes.filter((w) => !faults(model, w, options.paper).length),
    ]),
  )
  const taken: Headline[] = []
  const inDeck = () => parts.flatMap((p) => p.slide ?? [])
  const has = (view: string) => inDeck().some((s) => s.view === view)
  /**
   * A deck names one start: on the slide that answers the question of a person, or on its last slide. Two slides with
   * another start each are two answers to one question.
   */
  const mayStart = (part: Part, last: Part | undefined) =>
    (part.direct || part === last) && !taken.some((t) => namesStart(t.text))
  for (;;) {
    const open = parts.filter((p) => !p.out && usable.get(p)!.length).sort((a, b) => a.rank - b.rank)
    const chosen = new Set(open.slice(0, most))
    // The slides come in the order of the story, so the second one of two with the same news takes other words.
    const next = parts.find((p) => chosen.has(p) && !p.slide)
    if (!next) break
    const start = mayStart(next, parts.filter((p) => chosen.has(p)).at(-1))
    let best: { wish: Wish; drawn: Drawn; at: number } | undefined
    // The answer to the question is one of these pictures, so the story has told this step.
    const told = parts.some(
      (p) => p.direct && next.step?.views.some((v) => viewOfStep(v) === p.slide?.view),
    )
    for (const wish of told ? [] : usable.get(next)!) {
      const { look } = wish
      if (has(look.view)) continue
      yield { slides: inDeck(), of: chosen.size, next: ready(model, look, options.paper).view.question }
      const drawn = drawnOr(model, look, options.paper)
      // A board cannot read the names of this model in this view. So the next view of the step gets its place.
      if (!drawn || (drawn.hard && !next.direct)) continue
      const { scene } = drawn
      // The picture can show a higher level than the data that CapViz looked at first.
      if (!next.direct && doubtsOf(look, scene.atlas, scene.view, scene.support).length) continue
      const fresh = (h: Headline) =>
        (wish.only?.(h.text) ?? true) &&
        (start || !namesStart(h.text)) &&
        !taken.some((t) => repeats(t, h, drawn.scene.atlas))
      const good = (h: Headline) => fresh(h) && !empty(h)
      const fits = drawn.headlines.findIndex((h) => wish.says?.test(h.text) && fresh(h))
      const at = fits < 0 ? drawn.headlines.findIndex(good) : fits
      if (at >= 0) {
        best = { wish, drawn, at }
        break
      }
      const quiet = drawn.headlines.findIndex(fresh)
      // "Nothing changed" is an answer when the deck asks what changed.
      if (quiet >= 0 && (next.direct || next.step?.answers)) best ??= { wish, drawn, at: quiet }
    }
    if (!best) {
      next.out = true
      continue
    }
    const { wish, drawn, at } = best
    const care = next.direct ? faults(model, wish) : []
    const headline = drawn.headlines[at]
    taken.push(headline)
    next.tells = wish.tells
    const names = namesBehind(headline, drawn.scene.atlas)
    next.slide = {
      id: wish.look.view,
      ...saved(wish.look, drawn),
      headline: headline.text,
      ...(at && { nth: at }),
      ...(names && { names }),
      ...(next.direct && { answers: true }),
      ...(care.length && { notes: `Look at this picture with care. ${care.join(' ')}` }),
    }
  }
  const slides = inDeck()
  if (!slides.length) {
    const look: Look = { view: 'map', focus: plan.part.options.focus }
    yield { slides, of: 1, next: ready(model, look, options.paper).view.question }
    const drawn = pictureOf(model, look, options.paper)
    slides.push({
      id: 'map',
      ...saved(look, drawn),
      headline: drawn.headlines[0]?.text ?? drawn.scene.view.question,
    })
  }
  return {
    version: 1,
    title: plan.title,
    subtitle: subtitleOf(model, plan),
    // The words of a person can name a story. Its id stays the same when the deck gets another title.
    about: parts.some((p) => p.direct) ? plan.asked : (story?.id ?? plan.asked),
    slides,
  }
}

/** Make a deck: the views that answer the question in a good order, each with a true headline. */
export function planDeck(atlas: Atlas, options: PlanOptions): SavedDeck {
  const steps = planDeckSteps(atlas, options)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}
