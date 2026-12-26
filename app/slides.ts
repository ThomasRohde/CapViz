import { slideSize, viewOf } from '@trohde/capviz'
import type { Atlas, DrawOptions, Scene } from '@trohde/capviz'
import type { Care, DeckSlide, Look, Paper, SavedDeck, SlideReview } from '@trohde/capviz/answers'
import { painted } from './dom.js'
import { current } from './headline.js'
import { answers, completed } from './stage.js'
import type { Stage } from './stage.js'

/** Work that can wait until the page has nothing else to do. Safari does not have the function for it. */
export const idle: (f: () => void) => void =
  'requestIdleCallback' in window
    ? (f) => void requestIdleCallback(f, { timeout: 800 })
    : (f) => void setTimeout(f, 40)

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

const text = (v: unknown) => (typeof v === 'string' ? v : undefined)
/** The deck of a file, which another program can have changed. What is no slide goes away, and the rest stays. */
function deckIn(value: unknown): SavedDeck | null {
  const deck = value as SavedDeck | undefined
  if (!deck || typeof deck !== 'object' || !Array.isArray(deck.slides)) return null
  const ids = new Set<string>()
  const slides = deck.slides.flatMap((s: DeckSlide | null, i) => {
    if (!s || typeof s !== 'object' || !text(s.view)) return []
    let id = text(s.id) || s.view
    if (ids.has(id)) id += '-' + i
    ids.add(id)
    const { texts, names, ...rest } = s
    const said = Array.isArray(texts) ? texts.filter((t) => text(t)) : undefined
    const headline = text(s.headline) ?? viewOf(s.view)?.question ?? ''
    const few: Pick<DeckSlide, 'names'> =
      Array.isArray(names) && names.every((n) => text(n)) ? { names } : {}
    // A slide that is correct stays the same object, so its drawing and its review stay too.
    const good =
      id === s.id && headline === s.headline && said?.length === texts?.length && !names === !few.names
    return [good ? s : { ...rest, ...few, id, headline, ...(said && { texts: said }) }]
  })
  return slides.length ? { ...deck, title: text(deck.title) ?? '', slides } : null
}

/** The parts of a look in one order, so that two equal pictures give one text. The last level is all levels. */
const lookText = (
  { view, params, encode, focus, detail, where, finding, asked, only }: Look,
  atlas: Atlas,
) => {
  const last = () =>
    (focus && atlas.full.find(focus) ? atlas.full.with({ focus }) : atlas.full).levels.length
  return JSON.stringify([
    view,
    Object.entries(params ?? {}).sort(),
    Object.entries(encode ?? {}).sort(),
    focus ?? null,
    typeof detail === 'number' && detail >= last() ? 'all' : (detail ?? 'auto'),
    where ?? null,
    finding ?? null,
    asked ?? null,
    only ?? null,
  ])
}

/** The deck of the model on the screen. Each change of the deck happens here, so each one is stored and has an undo. */
export class Slides {
  deck: SavedDeck | null = null
  /** What the data says about each slide now, by the id of the slide. */
  readonly reviews = new Map<string, SlideReview>()
  /** The model that each review is about. After a change, a review is old until its turn comes. */
  private readonly models = new Map<string, Atlas>()
  private past: Step[] = []
  /** The deck as the model has it. */
  private stored: unknown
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
    // Another tab or the file of the model can bring a new deck. The next change here must not write the old one over it.
    stage.work.watch(() => {
      const saved = stage.work.extra.get<unknown>('deck')
      if (saved !== this.stored && JSON.stringify(saved) !== JSON.stringify(this.stored)) this.load()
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
    this.stored = this.stage.work.extra.get<unknown>('deck')
    this.deck = deckIn(this.stored)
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
    this.stored = deck ?? undefined
    this.stage.work.extra.set('deck', this.stored)
    const ids = new Set(this.slides.map((s) => s.id))
    for (const id of this.reviews.keys()) if (!ids.has(id)) this.reviews.delete(id)
    this.look(500)
    this.tell(true)
  }
  /** A new deck in place of this one. The old one stays with the model, so that it can come back after a reload too. */
  replace(deck: SavedDeck, label: string) {
    if (this.deck) this.stage.work.extra.set('deck-before', this.deck)
    this.set(deck, label)
  }
  /** The deck that a new one replaced. */
  get before(): SavedDeck | null {
    return deckIn(this.stage.work.extra.get('deck-before'))
  }
  /** Take that deck back. The one of now takes its place. */
  back() {
    const { before } = this
    if (before) this.replace(before, 'Take the last deck back')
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

  /** The slide that shows this picture, or -1. A slide of CapViz can leave its level to the size of the slide. */
  has(look: Look) {
    const { atlas } = this.stage
    const text = lookText(look, atlas)
    return this.slides.findIndex((s) => lookText(this.lookOf(s), atlas) === text)
  }
  private readonly looks = new WeakMap<DeckSlide, { atlas: Atlas; look: Look }>()
  /** All of the picture of a slide, with the level that it shows. Before its first drawing, it is as it was written. */
  lookOf(slide: DeckSlide): Look {
    const known = this.looks.get(slide)
    return known?.atlas === this.stage.atlas ? known.look : slide
  }

  // Look at the data --------------------------------------------------------------------------------

  /** The slides that a person must look at, because the data is not the same as before. */
  get news() {
    return this.slides.flatMap((s) => {
      const r = this.reviews.get(s.id)
      return r && (r.state !== 'same' || r.because) ? [r] : []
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

  /** In a deck with more slides, the sentences beside a picture name no other start than the deck. */
  private get many() {
    return this.slides.length > 1
  }
  private keyOf({ id: _, ...slide }: DeckSlide) {
    return JSON.stringify([slide, this.theme, this.many])
  }
  /** The picture and the texts of one slide. The same slide and model give the same drawing again. */
  shown(slide: DeckSlide): Promise<Shown> {
    const { atlas } = this.stage
    const all = this.drawings.get(atlas) ?? new Map<string, Promise<Shown>>()
    this.drawings.set(atlas, all)
    const key = this.keyOf(slide)
    let made = all.get(key)
    if (!made) {
      made = this.draw(slide, atlas)
      if (all.size > 60) all.delete(all.keys().next().value!)
      all.set(key, made)
    }
    if (this.looks.get(slide)?.atlas !== atlas)
      void made.then(({ scene }) => {
        if (scene) this.looks.set(slide, { atlas, look: completed(slide, scene) })
      })
    return made
  }
  private line: Promise<unknown> = Promise.resolve()
  /**
   * The same for a picture that can wait, such as a small one in the list: one for each moment without other work.
   * It gives nothing when the model changed in the meantime.
   */
  soon(slide: DeckSlide): Promise<Shown | null> {
    const { atlas } = this.stage
    if (this.drawings.get(atlas)?.has(this.keyOf(slide))) return this.shown(slide)
    const turn = this.line
      .then(() => new Promise<void>((done) => idle(done)))
      .then(() => (this.stage.atlas === atlas ? this.shown(slide) : null))
    this.line = turn.catch(() => undefined)
    return turn
  }
  private async draw(slide: DeckSlide, atlas: Atlas): Promise<Shown> {
    const part = this.many
    const { deckScenes, marksFor } = await answers()
    const one = { version: 1 as const, title: '', slides: [slide] }
    const { slides, gone } = await deckScenes(one, atlas, {
      cover: false,
      summary: false,
      part,
      theme: this.theme,
    })
    const s = slides[0]
    if (!s || !('scene' in s))
      return { scene: null, because: gone[0]?.because, title: slide.headline, texts: [], notes: '' }
    const seen = slide.focus ? atlas.full.with({ focus: slide.focus }) : atlas.full
    return {
      scene: s.scene,
      over: slide.only ? undefined : marksFor(slide, seen),
      title: s.title ?? '',
      texts: s.findings ?? [],
      notes: s.notes ?? '',
    }
  }
}

/** The picture on the screen as a slide. `care` tells when the slide has another level, or names that nobody can read. */
export async function slideNow(
  stage: Stage,
  paper: Paper = slideSize,
): Promise<{ slide: DeckSlide; care?: Care } | null> {
  const { scene, look, atlas } = stage
  if (!scene) return null
  // The person can open another picture while the library loads, so the headline comes first.
  let { headline, own } = current()
  const { careOf, namesBehind, pictureOf, refreshDeck } = await answers()
  const place = { ...paper, theme: stage.dark ? ('dark' as const) : undefined }
  // A fast person is here before the first headline of the page. A question is no title for a slide.
  if (!headline && stage.scene === scene) ({ headline, own } = current())
  headline ||= pictureOf(atlas, look, place).headlines[0]?.text ?? ''
  const slide: DeckSlide = {
    id: look.view,
    ...look,
    headline: headline || scene.view.question,
    ...(own && headline && { own: true }),
  }
  // With new data, the number of the sentence helps CapViz to find the same one again.
  const { headlines } = pictureOf(atlas, slide, place)
  const nth = own ? 0 : headlines.findIndex((h) => h.text === headline)
  const names = !own && nth >= 0 ? namesBehind(headlines[nth], atlas) : undefined
  // With an own title, the sentence of CapViz stays beside it, so a new number is not silent.
  const [first] = slide.own
    ? refreshDeck({ version: 1, title: '', slides: [slide] }, atlas).slides
    : [slide]
  return {
    slide: { ...first, ...(nth > 0 && { nth }), ...(names && { names }) },
    care: careOf(atlas, slide, place),
  }
}
