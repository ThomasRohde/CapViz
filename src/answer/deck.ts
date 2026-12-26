import type { Atlas } from '../model/atlas.js'
import { ModelError } from '../model/types.js'
import type { Cover, PptxOptions, SlideInput, TextSlide } from '../office/pptx.js'
import { slideSize } from '../office/size.js'
import { stillGuide } from '../scene/frame.js'
import { makeTheme, pick } from '../scene/theme.js'
import type { Param } from '../views/view.js'
import { checkHeadline } from './check.js'
import type { Page } from './deck-answer.js'
import { answerOf, storyOf } from './deck-plan.js'
import {
  difference,
  namesBehind,
  newsFor,
  newsOfNames,
  oldNumbers,
  repeats,
  successor,
} from './deck-same.js'
import { levelAbove, levelSaid } from './deck-level.js'
import { lost, partOf, pictureOf } from './deck-scene.js'
import type { Drawn, Paper } from './deck-scene.js'
import { ringed } from './filter-marks.js'
import { isOnly } from './only.js'
import { listed, number } from './say.js'
import { namesStart } from './start.js'
import type { Scene } from '../scene/frame.js'
import type { DeckSlide, Found, Headline, Proof, SavedDeck, SlideReview } from './types.js'

export { planDeck, planDeckSteps, purposes, purposesFor } from './deck-plan.js'
export type { PlanOptions, PlanProgress } from './deck-plan.js'

/** Look at a deck again after the data changed, one slide after the other. */
export function* reviewDeckSteps(
  deck: SavedDeck,
  atlas: Atlas,
  paper: Paper = slideSize,
): Generator<SlideReview, SlideReview[]> {
  const out: SlideReview[] = []
  const taken = new Set<string>()
  for (const slide of deck.slides) {
    const review = reviewOf(slide, atlas, paper, taken)
    taken.add(slide.own ? slide.headline : (review.now?.text ?? slide.headline))
    out.push(review)
    yield review
  }
  return out
}

/**
 * What a person must hear whose own headline stands above a picture for which CapViz says something else now. `said` is
 * the headline of CapViz when the person wrote the words, and `list` has the headlines of now. Nothing is no news.
 */
export function newsOf(
  said: string,
  list: readonly Headline[],
  atlas: Atlas,
  nth?: number,
): string | undefined {
  const now = successor(said, list, atlas, nth) ?? list[0]
  return now && now.text !== said ? newsFor(said, now.text, atlas) : undefined
}

function reviewOf(slide: DeckSlide, atlas: Atlas, paper: Paper, taken: ReadonlySet<string>): SlideReview {
  const { id, headline: text } = slide
  const nothing = { text, verdict: 'unknown', claims: [] } as const
  const gone = lost(atlas, slide, paper)
  if (gone) return { id, state: 'gone', checked: nothing, because: gone }
  const { scene, headlines } = pictureOf(atlas, slide, paper)
  const checked = checkHeadline(text, scene)
  const free = headlines.filter((h) => !taken.has(h.text))
  const said = slide.own ? slide.said : undefined
  const now = successor(said ?? text, free, scene.atlas, slide.nth) ?? free[0] ?? headlines[0]
  // The own sentences beside the picture can become false too, and nobody looks at them again.
  const texts = slide.texts?.map((t) => checkHeadline(t, scene))
  const wrong = [slide.own ? checked : nothing, ...(texts ?? [])].filter((c) => c.verdict === 'false')
  const more = { ...(now && { now }), checked, ...(texts?.length && { texts }) }
  if (wrong.length) {
    const reason = wrong.flatMap((c) =>
      c.claims.filter((q) => q.verdict === 'false').map((q) => q.because),
    )[0]
    return { id, state: 'false', ...more, because: reason ?? 'The data says something else now.' }
  }
  if (said !== undefined && now && now.text !== said)
    return { id, state: 'look', ...more, because: newsFor(said, now.text, scene.atlas) }
  // The sentence can have one name of a list of six. The other five are the advice too.
  const names = now && slide.names && namesBehind(now, scene.atlas)
  const others = names ? newsOfNames(slide.names!, names) : ''
  if (slide.own || now?.text === text)
    return { id, state: 'same', ...more, ...(!slide.own && others && { because: others }) }
  if (!now) return { id, state: 'gone', ...more, because: 'The picture gives no clear answer now.' }
  // CapViz writes a new headline, but the sentences of a person below it can still have the number of last month.
  const old = (slide.texts ?? []).flatMap((t) => {
    const numbers = oldNumbers(t, text, now.text, scene.atlas)
    return numbers.length ? [` Look: the own sentence “${t}” still has ${listed(numbers)}.`] : []
  })
  const because =
    [difference(text, now.text, scene.atlas, !others), others].filter(Boolean).join(' ') + old.join('')
  return { id, state: 'changed', ...more, because, ...(old.length && { old: true }) }
}

/** Look at a deck again after the data changed. */
export function reviewDeck(deck: SavedDeck, atlas: Atlas): SlideReview[] {
  return [...reviewDeckSteps(deck, atlas)]
}

/**
 * The deck with the headlines that the data gives now. The headlines of a person stay as they are, also when they are
 * not true now: `reviewDeck` tells which ones. An own headline gets the one of CapViz beside it, in `said`. A slide without data stays in the deck, and the file leaves it out.
 */
export function refreshDeck(
  deck: SavedDeck,
  atlas: Atlas,
  reviews: readonly SlideReview[] = reviewDeck(deck, atlas),
): SavedDeck {
  return {
    ...deck,
    slides: deck.slides.map((slide, i) => {
      // A person can copy a slide, and then two slides have one id. So the place comes first.
      const review = reviews[i]?.id === slide.id ? reviews[i] : reviews.find((r) => r.id === slide.id)
      if (slide.own) return slide.said || !review?.now ? slide : { ...slide, said: review.now.text }
      if (!review?.now) return slide
      const { nth: _, names: was, ...rest } = slide
      const names = namesBehind(review.now, atlas)
      const listed = names && { names }
      if (review.now.text === slide.headline)
        return was && listed && newsOfNames(was, names!) ? { ...slide, ...listed } : slide
      const at = pictureOf(atlas, slide).headlines.findIndex((h) => h.text === review.now!.text)
      return { ...rest, headline: review.now.text, ...(at > 0 && { nth: at }), ...listed }
    }),
  }
}

/**
 * The answer of a deck in one or two sentences, for the page with all its headlines. The headlines of the deck must be
 * those of this data, as `refreshDeck` gives them. A deck that a person puts together has no answer of CapViz.
 */
export function deckAnswer(deck: SavedDeck, atlas: Atlas, paper: Paper = slideSize): string | undefined {
  // The pictures of a large model take a second or more, so CapViz draws them only for a deck that can have an answer.
  if (!storyOf(deck) && !deck.slides.some((s) => s.answers)) return undefined
  const pages = deck.slides.flatMap((slide): Page[] => {
    if (lost(atlas.full, slide, paper)) return []
    const drawn = pictureOf(atlas.full, slide, paper)
    return [{ slide, title: slide.headline.trim() || drawn.scene.question, drawn }]
  })
  return pages.length > 1 ? answerOf(deck, atlas, pages) : undefined
}

export interface AnswerDeckOptions extends Omit<PptxOptions, 'cover'> {
  cover?: boolean
  /**
   * These slides are a part of a deck with more slides. The title of one slide tells where to start, so the sentences
   * beside a picture name no other start. The default is true for two slides or more.
   */
  part?: boolean
  /** One slide after the cover with all headlines. The default is true for three slides or more. */
  summary?: boolean
}

/** The slides of a deck, ready for `toPptx` or for a preview. */
export interface DeckScenes {
  cover?: Cover
  slides: (SlideInput | TextSlide)[]
  /** The slides that have no picture now. They are not in `slides`. */
  gone: readonly { id: string; because: string }[]
}

/** The size and the colours of the drawings. A template of a company changes both, and only here. */
async function paperOf({ template, theme }: AnswerDeckOptions): Promise<Paper> {
  if (!template) return { ...slideSize, theme }
  const look = await (await import('../office/company.js')).templateLook(template)
  // A theme of the caller is stronger, as in `toDeck`.
  return { ...look.picture, theme: theme ?? look.theme }
}

const sentence = (s: string) => (/[.!?…]$/.test(s.trim()) ? s.trim() : s.trim() + '.')
const said = (v: string | number) => (typeof v === 'number' ? number(v) : v)

/** A value with the title of its column in a line of text: `yearly spend 18.6 million euro`, or `load 78%`. */
function withLabel(title: string, value: string) {
  // The parentheses can also tell how CapViz made the value, as in `Gap (Target - Maturity)`.
  const [, label = title, unit = ''] = /^(.*) \(((?!.* - ).+)\)$/.exec(title) ?? []
  // `AI` and `FTE` keep their capital letters.
  const low = /^\p{Lu}\p{Lu}/u.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1)
  return `${low} ${value}${unit && unit !== '%' ? ' ' : ''}${unit}`
}

/** A number with the two decimals that the title of a fact has. */
const exact = (v: string | number) =>
  typeof v === 'number' ? v.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : v

/** The most important rows of a proof, each one on its own line. */
function rowsOf({ columns, rows, more = 0 }: Proof, most: number, all = false) {
  // A column with one value in all rows tells nothing in a short list, such as the owner in a list of one owner.
  const news = columns
    .map((_, i) => i)
    .filter((i) => all || rows.length < 2 || rows.some((r) => r.values[i] !== rows[0].values[i]))
  const lines = rows.slice(0, most).map((r) => {
    const values = news.flatMap((i) => {
      const v = r.values[i]
      return v === undefined || v === '' ? [] : [withLabel(columns[i], said(v))]
    })
    return r.name + (values.length ? ': ' + values.join(', ') : '')
  })
  const left = rows.length - lines.length + more
  return { lines, left }
}

/** The room at the side of a slide with letters of 10 points, for a list that must be complete. */
const dense = { high: 27, wide: 36 }

const noProof: Proof = { how: '', columns: [], rows: [] }

/**
 * How many of these lines have room beside a picture, with the smallest letters. The slide leaves out what has no room,
 * and then nobody knows that something is missing.
 */
function roomFor(lines: readonly string[], { high, wide } = { high: 20, wide: 32 }) {
  let room = high
  const fits = lines.findIndex((l) => (room -= Math.ceil(l.length / wide) + 0.5) < 0)
  return fits < 0 ? lines.length : Math.max(1, fits)
}

/** Nobody can ask a slide what a number at a ring says. */
function ringText({ ids }: Found, scene: Scene) {
  const most = ringed(ids, scene)
  return most > 1 ? [`A ring with ${most} is around ${most} of the ${number(ids.length)}.`] : []
}

/**
 * The sentences at the side: the first names of a filter, or what else the picture says. A headline is true also when a
 * person does not see the picture, so the other headlines come first. A finding can tell about the groups of a higher
 * level as if they were the capabilities, so it stands here only when the picture shows all levels.
 */
function textsOf(
  slide: DeckSlide,
  headline: string,
  { scene, found, headlines }: Drawn,
  many = false,
): readonly string[] {
  if (slide.texts) return slide.texts
  // The title is the first of a ranking, or a total. The rows beside it are the others.
  const fact = slide.asked === undefined ? undefined : headlines.find((h) => h.text === headline)
  const ranked = fact ? fact.proof.rows.length + (fact.proof.more ?? 0) : 0
  if (fact && ranked > 1 && ranked <= 24) {
    // The title says what the numbers are, so each row has only its name and its number.
    const unit = /\(([^()]*)\)$/.exec(fact.proof.columns[0] ?? '')?.[1] ?? ''
    const lines = fact.proof.rows.map(({ name, values: [v] }) =>
      v === undefined || v === '' ? name : `${name}: ${exact(v)}${unit && unit !== '%' ? ' ' : ''}${unit}`,
    )
    const shown = lines.slice(0, roomFor(lines, dense))
    return [
      ...shown,
      ...(shown.length < ranked ? [`And ${number(ranked - shown.length)} more.`] : []),
      ...(found && !isOnly(slide, found) ? ringText(found, scene) : []),
    ]
  }
  if (found) {
    // A row tells only what the filter asks for. The notes have all columns.
    const { filter, proof } = found
    const columns = proof.columns.slice(0, new Set(filter.conditions.map((c) => c.column)).size)
    const all = proof.rows.length + (proof.more ?? 0)
    const { lines } = rowsOf({ ...proof, columns }, 24)
    const names = proof.rows.map((r) => r.name)
    // All names are a better answer than the values of some of them.
    const whole = [lines, names].find((l) => l.length >= all && roomFor(l, dense) >= all)
    const shown = whole ?? lines.slice(0, roomFor(lines, dense))
    const left = all - shown.length
    return [
      ...shown,
      ...(left ? [`And ${number(left)} more.`] : []),
      ...(isOnly(slide, found) ? [] : ringText(found, scene)),
    ]
  }
  const { atlas } = scene
  const level = levelSaid(titleOf(headline, headlines), scene)
  const as = (text: string, nodes: readonly string[]): Headline => ({
    text: text.replace(/\.$/, ''),
    nodes,
    proof: noProof,
  })
  const shown: Headline[] = [headlines.find((h) => h.text === headline) ?? as(headline, [])]
  const add = (list: readonly Headline[], most: number) => {
    for (const h of list)
      // The title of one slide in a deck names the start. Another start beside a picture is a second answer.
      if (
        !(many && namesStart(h.text)) &&
        h.text &&
        shown.length <= most &&
        !shown.some((s) => repeats(s, h, atlas) || twins(s, h))
      )
        shown.push(h)
  }
  add(headlines, level ? 2 : 3)
  if (isWhole(atlas))
    add(
      scene.findings.map((f) => as(stillGuide(f.text), f.nodes)),
      2,
    )
  return [...shown.slice(1).map((h) => sentence(h.text)), ...(level ? [level] : [])]
}
/** The headline of CapViz with these words, or the own words of a person, which have no rows. */
const titleOf = (text: string, list: readonly Headline[]): Headline =>
  list.find((h) => h.text === text) ?? { text, nodes: [], proof: noProof }

/** Two sentences that start with the same words, about the same capabilities. One can have their short names. */
const twins = (a: Headline, b: Headline) =>
  a.nodes.length > 1 &&
  a.nodes.length === b.nodes.length &&
  a.nodes.every((id) => b.nodes.includes(id)) &&
  a.text.split(' ', 2).join() === b.text.split(' ', 2).join()

/** True when each capability of the model has its own place in the picture. */
const isWhole = (atlas: Atlas) => !atlas.leaves.some((l) => atlas.below(l))

/** What the speaker can say: the words of the person first, then where the number comes from, then the picture. */
function notesOf(slide: DeckSlide, headline: string, drawn: Drawn, review?: SlideReview): string {
  const { scene, headlines } = drawn
  const { atlas, view } = scene
  // A person can say it in other words. Then the proof is that of the nearest sentence, and the notes give this sentence.
  const own = headlines.find((h) => h.text === headline)
  const from = own ?? review?.now
  const out: string[] = []
  if (slide.notes?.trim()) out.push(slide.notes.trim())
  if (review?.state === 'false') out.push(`Check the text of this slide: ${review.because}`)
  if (review?.state === 'look' || review?.old) out.push(review.because!)
  if (from?.proof.how) {
    if (!own) out.push(`The data says: ${sentence(from.text)}`)
    const { lines, left } = rowsOf(from.proof, 6, true)
    out.push(`Where the number comes from: ${sentence(from.proof.how)}`, ...lines)
    if (left) out.push(`And ${number(left)} more.`)
  }
  const { level } = atlas.options
  if (level !== undefined && !/\bshows level \d/.test(from?.proof.how ?? ''))
    out.push(
      `The picture shows level ${level} of ${atlas.levels.length}. A capability in it also stands for all that is inside it.`,
    )
  out.push(`How to read the picture: ${stillGuide(view.guide)}`)
  const set = scene.params.flatMap((p) => {
    const text = settingText(p, scene.values[p.key], atlas)
    return text ? [`${p.label}: ${text}`] : []
  })
  if (set.length) out.push(`Settings: ${set.join(', ')}.`)
  return out.join('\n')
}

/** The value of a setting in words. */
function settingText(p: Param, value: string | number, atlas: Atlas) {
  if (p.type === 'choice') return p.options.find((o) => o.value === value)?.label
  if (p.type === 'capability') return atlas.find(String(value))?.name
  const label = p.labels?.[Math.round((Number(value) - p.min) / p.step)]
  return label ?? value + (p.unit === '%' ? '%' : p.unit ? ' ' + p.unit : '')
}

/** The name of the model, and the level of a picture that does not show all levels, such as `Level 2 of 5`. */
const placeOf = (title: Headline, scene: Scene, name: string) =>
  [name, levelAbove(title, scene)].filter(Boolean).join('. ')

function coverOf(deck: SavedDeck, atlas: Atlas, paper: Paper): Cover {
  const theme = makeTheme(paper.theme)
  const focus = deck.slides[0]?.focus
  const one = focus !== undefined && deck.slides.every((s) => s.focus === focus) && !lostPart(atlas, focus)
  const part = one ? partOf(atlas, { view: 'map', focus }) : atlas.full
  const many = part.levels.length > 2 && part.total > 200
  return {
    title: deck.title,
    ...(deck.subtitle && { subtitle: deck.subtitle }),
    ...(part.source && part.source !== deck.title && { note: part.source }),
    blocks: part.domains.map((d) => ({
      name: d.name,
      color: pick(theme.domains, d.tone, theme.ink),
      count: many ? part.size(d) + 1 : d.leaves.length,
    })),
    block: part.topLevel,
  }
}
const lostPart = (atlas: Atlas, focus: string) => atlas.full.find(focus) === undefined

const summaryId = 'answer'
const breathe = () => new Promise<void>((done) => setTimeout(done))

/**
 * The slides of a deck with the data of now: the headlines of CapViz are always those of this model. An app can show
 * them, and `toPptx` makes a file from them.
 */
export async function deckScenes(
  deck: SavedDeck,
  atlas: Atlas,
  options: AnswerDeckOptions = {},
): Promise<DeckScenes> {
  const paper = await paperOf(options)
  const model = atlas.full
  const names = new Map(model.nodes.map((n) => [n.id, n.name]))
  const reviews: SlideReview[] = []
  const steps = reviewDeckSteps(deck, model, paper)
  for (const slide of deck.slides) {
    options.onProgress?.(reviews.length, deck.slides.length, slide.headline)
    await breathe()
    reviews.push(steps.next().value as SlideReview)
  }
  const gone = reviews.flatMap((r) => (r.state === 'gone' ? [{ id: r.id, because: r.because! }] : []))
  const left = deck.slides.flatMap((slide, i) =>
    reviews[i].state === 'gone' ? [] : [{ slide, review: reviews[i] }],
  )
  const summary = options.summary ?? left.length > 2
  const ids = new Set<string>([summaryId])
  const pages: Page[] = []
  const views = left.map(({ slide, review }): SlideInput & { title: string; question: string } => {
    const drawn = pictureOf(model, slide, paper)
    const { scene } = drawn
    const { question } = scene
    const headline = slide.own ? slide.headline : (review.now?.text ?? slide.headline)
    const title = headline.trim() || question
    // A link needs an id for one slide only, and a person can copy a slide.
    let id = slide.id
    for (let n = 2; ids.has(id); n++) id = `${slide.id}-${n}`
    ids.add(id)
    pages.push({ slide, title, drawn })
    const told = textsOf(slide, title, drawn, options.part ?? left.length > 1)
    const name = slide.focus === undefined ? model.name : `${scene.atlas.name} in ${model.name}`
    return {
      scene,
      id,
      title,
      question,
      label: `${question} ${placeOf(titleOf(title, drawn.headlines), scene, name)}`,
      findings: drawn.alone ? [] : told,
      source: model.source,
      notes: [
        notesOf(slide, title, drawn, review),
        ...(drawn.alone && told.length ? [`The picture also says: ${told.join(' ')}`] : []),
      ].join('\n'),
      section: 'The pictures',
      names,
      ...(summary && { links: [{ to: summaryId, label: 'Back to the answer' }] }),
    }
  })
  const lead = summary ? answerOf(deck, model, pages) : undefined
  // When one slide says it with the same words, the sentence goes to this slide, and it is not there two times.
  const same = views.find((v) => v.title === lead)
  const first: TextSlide = {
    id: summaryId,
    title: 'The answer on one page',
    label: deck.title,
    ...(lead && { lead: { text: lead, ...(same && { to: same.id }) } }),
    points: views.filter((v) => v !== same).map((v) => ({ text: v.title, more: v.question, to: v.id })),
    source: model.source,
    section: 'The answer',
    notes:
      'Each sentence has its own slide after this one. In a slide show, select a sentence to go to its slide.',
  }
  return {
    ...(options.cover !== false && { cover: coverOf(deck, model, paper) }),
    slides: [
      ...(summary && views.length ? [first] : []),
      ...views.map(({ question: _, ...slide }) => slide),
    ],
    gone,
  }
}

/** The deck as a PowerPoint file, with the data of now. */
export async function deckBytes(
  deck: SavedDeck,
  atlas: Atlas,
  options: AnswerDeckOptions = {},
): Promise<Uint8Array> {
  const { onProgress } = options
  const { cover, slides, gone } = await deckScenes(deck, atlas, {
    ...options,
    onProgress: onProgress && ((done, total, title) => onProgress(done, 2 * total, title)),
  })
  if (!slides.length)
    throw new ModelError(
      'empty-deck',
      gone.length
        ? `The model has the data for no slide of this deck. ${gone[0].because}`
        : 'The deck has no slides',
    )
  const { toPptxBytes } = await import('../office/pptx.js')
  return toPptxBytes(slides as SlideInput[], {
    ...options,
    cover,
    onProgress: onProgress && ((done, total, title) => onProgress(total + done, 2 * total, title)),
  })
}
