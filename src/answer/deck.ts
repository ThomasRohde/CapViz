import type { Atlas } from '../model/atlas.js'
import type { Cover, PptxOptions, SlideInput, TextSlide } from '../office/pptx.js'
import { slideSize } from '../office/size.js'
import { stillGuide } from '../scene/frame.js'
import { makeTheme, pick } from '../scene/theme.js'
import { count } from '../views/view.js'
import { checkHeadline } from './check.js'
import { difference, repeats, successor } from './deck-same.js'
import { lost, partOf, pictureOf } from './deck-scene.js'
import type { Drawn, Paper } from './deck-scene.js'
import { number } from './say.js'
import type { DeckSlide, Proof, SavedDeck, SlideReview } from './types.js'

export { planDeck, planDeckSteps, purposes } from './deck-plan.js'
export type { PlanOptions, PlanProgress } from './deck-plan.js'

/** Look at a deck again after the data changed, one slide after the other. */
export function* reviewDeckSteps(deck: SavedDeck, atlas: Atlas): Generator<SlideReview, SlideReview[]> {
  const out: SlideReview[] = []
  const taken = new Set<string>()
  for (const slide of deck.slides) {
    const review = reviewOf(slide, atlas, taken)
    taken.add(slide.own ? slide.headline : (review.now?.text ?? slide.headline))
    out.push(review)
    yield review
  }
  return out
}

function reviewOf(slide: DeckSlide, atlas: Atlas, taken: ReadonlySet<string>): SlideReview {
  const { id, headline: text } = slide
  const nothing = { text, verdict: 'unknown', claims: [] } as const
  const gone = lost(atlas, slide)
  if (gone) return { id, state: 'gone', checked: nothing, because: gone }
  const { scene, headlines } = pictureOf(atlas, slide)
  const checked = checkHeadline(text, scene)
  const free = headlines.filter((h) => !taken.has(h.text))
  const now = successor(text, free, scene.atlas, slide.nth) ?? free[0] ?? headlines[0]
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
  if (slide.own || now?.text === text) return { id, state: 'same', ...more }
  if (!now) return { id, state: 'gone', ...more, because: 'The picture gives no clear answer now.' }
  return { id, state: 'changed', ...more, because: difference(text, now.text, scene.atlas) }
}

/** Look at a deck again after the data changed. */
export function reviewDeck(deck: SavedDeck, atlas: Atlas): SlideReview[] {
  return [...reviewDeckSteps(deck, atlas)]
}

/**
 * The deck with the headlines that the data gives now. The headlines of a person stay as they are, also when they are
 * not true now: `reviewDeck` tells which ones. A slide without data stays in the deck, and the file leaves it out.
 */
export function refreshDeck(
  deck: SavedDeck,
  atlas: Atlas,
  reviews: readonly SlideReview[] = reviewDeck(deck, atlas),
): SavedDeck {
  const by = new Map(reviews.map((r) => [r.id, r]))
  return {
    ...deck,
    slides: deck.slides.map((slide) => {
      const review = by.get(slide.id)
      if (slide.own || !review?.now || review.now.text === slide.headline) return slide
      const { nth: _, ...rest } = slide
      const at = pictureOf(atlas, slide).headlines.findIndex((h) => h.text === review.now!.text)
      return { ...rest, headline: review.now.text, ...(at > 0 && { nth: at }) }
    }),
  }
}

export interface AnswerDeckOptions extends Omit<PptxOptions, 'cover'> {
  cover?: boolean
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
function paperOf(options: AnswerDeckOptions): Paper {
  return { ...slideSize, theme: options.theme }
}

const sentence = (s: string) => (/[.!?…]$/.test(s.trim()) ? s.trim() : s.trim() + '.')
const said = (v: string | number) => (typeof v === 'number' ? number(v) : v)

/** The most important rows of a proof, each one on its own line. */
function rowsOf({ columns, rows, more = 0 }: Proof, most: number, all = false) {
  // A column with one value in all rows tells nothing in a short list, such as the owner in a list of one owner.
  const news = columns
    .map((_, i) => i)
    .filter((i) => all || rows.length < 2 || rows.some((r) => r.values[i] !== rows[0].values[i]))
  const lines = rows.slice(0, most).map((r) => {
    const values = news.flatMap((i) => {
      const v = r.values[i]
      return v === undefined || v === '' ? [] : [`${columns[i].toLowerCase()} ${said(v)}`]
    })
    return r.name + (values.length ? ': ' + values.join(', ') : '')
  })
  const left = rows.length - lines.length + more
  return { lines, left }
}

/** The sentences at the side: the first names of a filter, or the findings that the headline does not say. */
function textsOf(
  slide: DeckSlide,
  headline: string,
  { scene, found, headlines }: Drawn,
): readonly string[] {
  if (slide.texts) return slide.texts
  if (found) {
    const { lines, left } = rowsOf(found.proof, 9)
    return [
      ...lines,
      ...(left ? [`And ${number(left)} more.`] : []),
      ...(found.unknown ? [`${count(found.unknown, 'capability')} without a value.`] : []),
    ]
  }
  const own = headlines.find((h) => h.text === headline) ?? { text: headline, nodes: [], proof: noProof }
  return scene.findings
    .filter(
      (f) =>
        !repeats(own, { text: f.text.replace(/\.$/, ''), nodes: f.nodes, proof: noProof }, scene.atlas),
    )
    .map((f) => stillGuide(f.text))
    .filter(Boolean)
}
const noProof: Proof = { how: '', columns: [], rows: [] }

function notesOf(slide: DeckSlide, headline: string, drawn: Drawn, review?: SlideReview): string {
  const { scene, headlines } = drawn
  const { atlas, view } = scene
  const proof = headlines.find((h) => h.text === headline)?.proof
  const out: string[] = []
  if (slide.notes?.trim()) out.push(slide.notes.trim())
  if (review?.state === 'false') out.push(`Check the text of this slide: ${review.because}`)
  if (proof?.how) {
    const { lines, left } = rowsOf(proof, 6, true)
    out.push(
      `Where the number comes from: ${sentence(proof.how)}`,
      ...lines,
      ...(left ? [`And ${number(left)} more.`] : []),
    )
  }
  if (atlas.leaves.some((l) => atlas.below(l)))
    out.push(
      `The picture shows level ${atlas.levels.length > (atlas.options.level ?? 0) ? atlas.options.level : atlas.levels.length} of ${atlas.levels.length}. A capability in it also stands for all that is inside it.`,
    )
  out.push(`How to read the picture: ${stillGuide(view.guide)}`)
  const set = scene.params.flatMap((p) => {
    const v = scene.values[p.key]
    const label =
      p.type === 'choice'
        ? p.options.find((o) => o.value === v)?.label
        : p.type === 'capability'
          ? atlas.find(String(v))?.name
          : `${p.labels?.[Number(v) - p.min] ?? v}${p.unit ? ' ' + p.unit : ''}`
    return label ? [`${p.label}: ${label}`] : []
  })
  if (set.length) out.push(`Settings: ${set.join(', ')}.`)
  return out.join('\n')
}

/** The level of a picture that does not show all levels, such as `Level 2 of 5`. */
function placeOf(atlas: Atlas, name: string) {
  const { level } = atlas.options
  const depth = atlas.levels.length
  return name + (level !== undefined && level < depth ? `. Level ${level} of ${depth}` : '')
}

function coverOf(deck: SavedDeck, atlas: Atlas, options: AnswerDeckOptions): Cover {
  const theme = makeTheme(options.theme)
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
  const paper = paperOf(options)
  const model = atlas.full
  const names = new Map(model.nodes.map((n) => [n.id, n.name]))
  const reviews: SlideReview[] = []
  const steps = reviewDeckSteps(deck, model)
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
  const views = left.map(({ slide, review }): SlideInput & { title: string; question: string } => {
    const drawn = pictureOf(model, slide, paper)
    const { scene } = drawn
    const title = slide.own ? slide.headline : (review.now?.text ?? slide.headline)
    const { question } = scene.view
    const name = slide.focus === undefined ? model.name : `${scene.atlas.name} in ${model.name}`
    return {
      scene,
      id: slide.id,
      title,
      question,
      label: `${question} ${placeOf(scene.atlas, name)}`,
      findings: textsOf(slide, title, drawn),
      source: model.source,
      notes: notesOf(slide, title, drawn, review),
      section: 'The pictures',
      names,
      ...(summary && { links: [{ to: summaryId, label: 'Back to the answer' }] }),
    }
  })
  const first: TextSlide = {
    id: summaryId,
    title: 'The answer on one page',
    label: deck.title,
    points: views.map((v) => ({ text: v.title, more: v.question, to: v.id })),
    source: model.source,
    section: 'The answer',
    notes:
      'Each sentence has its own slide after this one. In a slide show, select a sentence to go to its slide.',
  }
  return {
    ...(options.cover !== false && { cover: coverOf(deck, model, options) }),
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
  const { cover, slides } = await deckScenes(deck, atlas, {
    ...options,
    onProgress: onProgress && ((done, total, title) => onProgress(done, 2 * total, title)),
  })
  const { toPptxBytes } = await import('../office/pptx.js')
  return toPptxBytes(slides as SlideInput[], {
    ...options,
    cover,
    onProgress: onProgress && ((done, total, title) => onProgress(total + done, 2 * total, title)),
  })
}
