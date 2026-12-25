import { slideSize } from '@trohde/capviz'
import type { Atlas, DrawOptions, Scene } from '@trohde/capviz'
import type { DeckSlide, Look, SavedDeck, SlideReview } from '@trohde/capviz/answers'
import { answers } from './stage.js'
import type { Stage } from './stage.js'

/** Work that can wait until the page has nothing else to do. Safari does not have the function for it. */
export const idle: (f: () => void) => void =
  'requestIdleCallback' in window
    ? (f) => void requestIdleCallback(f, { timeout: 800 })
    : (f) => void setTimeout(f, 40)
/** Let the browser draw the page before the next piece of work. */
export const painted = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done)))

export const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** What a slide shows with the data of now. */
export interface Shown {
  /** Null when the model has no data for the picture. */
  scene: Scene | null
  /** The marks of the filter, for a live view of the same picture. */
  over?: DrawOptions['over']
  because?: string
  /** The headline, the sentences beside the picture, and the notes, as the file has them. */
  title: string
  texts: readonly string[]
  notes: string
}

interface Step {
  label: string
  deck: SavedDeck | null
  at: number
  key?: string
}

const isDeck = (d: unknown): d is SavedDeck =>
  !!d && typeof d === 'object' && Array.isArray((d as SavedDeck).slides)

/** The parts of a look in one order, so that two equal pictures give one text. */
const lookText = ({ view, params, encode, focus, detail, where }: Look) =>
  JSON.stringify([
    view,
    Object.entries(params ?? {}).sort(),
    Object.entries(encode ?? {}).sort(),
    focus ?? null,
    detail ?? 'auto',
    where ?? null,
  ])

/** The deck of the model on the screen. Each change of the deck happens here, so each one is stored and has an undo. */
export class Slides {
  deck: SavedDeck | null = null
  /** What the data says about each slide now, by the id of the slide. */
  readonly reviews = new Map<string, SlideReview>()
  /** The model that each review is about. After a change, a review is old until its turn comes. */
  private readonly models = new Map<string, Atlas>()
  private past: Step[] = []
  private readonly hearers = new Set<(content: boolean) => void>()
  private turn = 0
  private timer = 0
  private readonly drawings = new WeakMap<Atlas, Map<string, Promise<Shown>>>()

  constructor(readonly stage: Stage) {
    this.load()
    stage.work.on(({ reason }) => {
      if (reason === 'open') this.load()
      else {
        // Letters of a name come fast after each other, and one look at the end is enough.
        this.look(300)
        if (this.deck) this.tell(true)
      }
    })
  }

  /** Hear about a new deck, new slides and new reviews. `content` is false when only the reviews are new. */
  on(f: (content: boolean) => void) {
    this.hearers.add(f)
  }
  private tell(content: boolean) {
    for (const f of this.hearers) f(content)
  }

  private load() {
    const saved = this.stage.work.extra.get<unknown>('deck')
    this.deck = isDeck(saved) && saved.slides.length ? saved : null
    this.past = []
    this.reviews.clear()
    this.look(600)
    this.tell(true)
  }

  get slides(): readonly DeckSlide[] {
    return this.deck?.slides ?? []
  }
  get theme() {
    return this.stage.dark ? ('dark' as const) : undefined
  }

  // Change ------------------------------------------------------------------------------------------

  /** Another deck in place of this one. With a `key`, the changes that follow each other are one step for the undo. */
  set(deck: SavedDeck | null, label: string, key?: string) {
    const last = this.past.at(-1)
    const now = Date.now()
    if (key && last?.key === key && now - last.at < 4000) last.at = now
    else this.past.push({ label, deck: this.deck, at: now, key })
    if (this.past.length > 100) this.past.shift()
    this.put(deck)
  }
  private put(deck: SavedDeck | null) {
    this.deck = deck
    this.stage.work.extra.set('deck', deck ?? undefined)
    const ids = new Set(this.slides.map((s) => s.id))
    for (const id of this.reviews.keys()) if (!ids.has(id)) this.reviews.delete(id)
    this.look(500)
    this.tell(true)
  }
  get undoes() {
    return this.past.at(-1)?.label ?? null
  }
  undo() {
    const step = this.past.pop()
    if (step) this.put(step.deck)
  }

  /** Change one slide. */
  edit(id: string, change: (s: DeckSlide) => DeckSlide, label: string, key?: string) {
    if (!this.deck) return
    this.set(
      { ...this.deck, slides: this.slides.map((s) => (s.id === id ? change(s) : s)) },
      label,
      key && id + '\n' + key,
    )
  }
  /** An id that no slide has. */
  private free(id: string) {
    const ids = new Set(this.slides.map((s) => s.id))
    let own = id
    for (let n = 2; ids.has(own); n++) own = `${id}-${n}`
    return own
  }
  add(slide: DeckSlide, title: string): string {
    const id = this.free(slide.id)
    const deck = this.deck ?? { version: 1 as const, title, slides: [] }
    this.set({ ...deck, slides: [...deck.slides, { ...slide, id }] }, 'Add a slide')
    return id
  }
  remove(id: string) {
    if (!this.deck) return
    const slides = this.slides.filter((s) => s.id !== id)
    this.set(slides.length ? { ...this.deck, slides } : null, 'Take out a slide')
  }
  /** Put a slide in another place, from 0. */
  move(id: string, to: number) {
    const from = this.slides.findIndex((s) => s.id === id)
    if (!this.deck || from < 0 || to < 0 || to >= this.slides.length || to === from) return
    const slides = [...this.slides]
    slides.splice(to, 0, ...slides.splice(from, 1))
    this.set({ ...this.deck, slides }, 'Move a slide')
  }

  /** The slide that shows this picture, or -1. */
  has(look: Look) {
    const text = lookText(look)
    return this.slides.findIndex((s) => lookText(s) === text)
  }

  // Look at the data --------------------------------------------------------------------------------

  /** The slides that a person must look at, because the data is not the same as before. */
  get news() {
    return this.slides.flatMap((s) => {
      const r = this.reviews.get(s.id)
      return r && r.state !== 'same' ? [r] : []
    })
  }

  /** True when the review of a slide is about the model as it is now. */
  isFresh(id: string) {
    return this.models.get(id) === this.stage.atlas
  }

  /**
   * The deck with the new headlines of CapViz. It looks at each slide first, because the person can ask for it before
   * all reviews are ready. It gives nothing when the deck or the model changed in the meantime.
   */
  async renewed(): Promise<SavedDeck | null> {
    const { refreshDeck, reviewDeckSteps } = await answers()
    const { deck } = this
    const { atlas } = this.stage
    if (!deck) return null
    const reviews: SlideReview[] = []
    for (const review of reviewDeckSteps(deck, atlas, { ...slideSize, theme: this.theme })) {
      reviews.push(review)
      await painted()
    }
    return deck === this.deck && atlas === this.stage.atlas ? refreshDeck(deck, atlas, reviews) : null
  }

  /** Look at each slide again: one slide for each moment without other work, so the page never stops. */
  private look(wait: number) {
    const turn = ++this.turn
    clearTimeout(this.timer)
    if (!this.deck) return
    this.timer = window.setTimeout(() => {
      void answers().then(({ reviewDeckSteps }) => {
        const { deck, stage } = this
        if (turn !== this.turn || !deck) return
        const steps = reviewDeckSteps(deck, stage.atlas, { ...slideSize, theme: this.theme })
        const next = () => {
          if (turn !== this.turn) return
          const step = steps.next()
          if (step.done) return
          const old = JSON.stringify(this.reviews.get(step.value.id))
          const late = !this.isFresh(step.value.id)
          this.reviews.set(step.value.id, step.value)
          this.models.set(step.value.id, stage.atlas)
          if (late || JSON.stringify(step.value) !== old) this.tell(false)
          idle(next)
        }
        idle(next)
      })
    }, wait)
  }

  /** The picture and the texts of one slide. The same slide and model give the same drawing again. */
  shown(slide: DeckSlide): Promise<Shown> {
    const { atlas } = this.stage
    const all = this.drawings.get(atlas) ?? new Map<string, Promise<Shown>>()
    this.drawings.set(atlas, all)
    const { id: _, ...rest } = slide
    const key = JSON.stringify([rest, this.theme])
    let made = all.get(key)
    if (!made) {
      made = this.draw(slide, atlas)
      if (all.size > 60) all.delete(all.keys().next().value!)
      all.set(key, made)
    }
    return made
  }
  private line: Promise<unknown> = Promise.resolve()
  /**
   * The same for a picture that can wait, such as a small one in the list: one for each moment without other work.
   * It gives nothing when the model changed in the meantime.
   */
  soon(slide: DeckSlide): Promise<Shown | null> {
    const { atlas } = this.stage
    const { id: _, ...rest } = slide
    if (this.drawings.get(atlas)?.has(JSON.stringify([rest, this.theme]))) return this.shown(slide)
    const turn = this.line
      .then(() => new Promise<void>((done) => idle(done)))
      .then(() => (this.stage.atlas === atlas ? this.shown(slide) : null))
    this.line = turn.catch(() => undefined)
    return turn
  }
  private async draw(slide: DeckSlide, atlas: Atlas): Promise<Shown> {
    const { deckScenes, filterOf, find, marksOf } = await answers()
    const one = { version: 1 as const, title: '', slides: [slide] }
    const { slides, gone } = await deckScenes(one, atlas, {
      cover: false,
      summary: false,
      theme: this.theme,
    })
    const s = slides[0]
    if (!s || !('scene' in s))
      return { scene: null, because: gone[0]?.because, title: slide.headline, texts: [], notes: '' }
    const part = slide.focus ? atlas.full.with({ focus: slide.focus }) : atlas.full
    const over = slide.where ? marksOf(find(filterOf(slide.where, part), part).ids, part) : undefined
    return { scene: s.scene, over, title: s.title ?? '', texts: s.findings ?? [], notes: s.notes ?? '' }
  }
}

/**
 * The headline of the picture on the screen. This is the only place that asks for it: `headlineNow.from` can be
 * `current` of app/headline.ts, which also knows the words of a person.
 */
export const headlineNow: { from: ((stage: Stage) => { headline: string; own: boolean }) | null } = {
  from: null,
}

/** The picture on the screen as a slide. */
export async function slideNow(stage: Stage): Promise<DeckSlide | null> {
  const { scene, look } = stage
  if (!scene) return null
  const { headlines, reviewDeck } = await answers()
  // With a filter, the best headline tells what the filter finds. The review below gives it.
  const { headline, own } = headlineNow.from?.(stage) ?? {
    headline: look.where ? '' : (headlines(scene)[0]?.text ?? ''),
    own: false,
  }
  const slide: DeckSlide = { id: look.view, ...look, headline, ...(own && headline && { own: true }) }
  if (slide.own) return slide
  // A slide has another shape than the window, so the picture can show another level. Its headline must fit it.
  const [review] = reviewDeck({ version: 1, title: '', slides: [slide] }, stage.atlas)
  return { ...slide, headline: review.now?.text ?? (headline || scene.view.question) }
}
