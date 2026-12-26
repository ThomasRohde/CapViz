import { mount, slideSize, toSvg, viewOf } from '@trohde/capviz'
import type { MountOptions, Mounted, Scene, View } from '@trohde/capviz'
import type { Checked, DeckSlide, PlanProgress, SavedDeck, SlideReview } from '@trohde/capviz/answers'
import { el, get, painted, plural, put, toast } from './dom.js'
import { deckFile, sendPage, sending, templateLine, templatePaper } from './send.js'
import { show } from './show.js'
import { promise } from './headline.js'
import { quiet, slideNow, Slides } from './slides.js'
import type { Shown } from './slides.js'
import { answers, answersNow, orders } from './stage.js'
import type { Stage } from './stage.js'

const icon = (d: string) => {
  const box = el('span', { class: 'icon', 'aria-hidden': 'true' })
  box.innerHTML = `<svg viewBox="0 0 20 20"><path d="${d}"/></svg>`
  return box
}
const plus = 'M10 4v12M4 10h12'
const done = 'm4 10.5 4 4 8-9'
const up = 'm5 12 5-5 5 5'
const down = 'm5 8 5 5 5-5'

/** The deck of the user: the slides, the show, and the files. */
export function decks(stage: Stage) {
  const slides = new Slides(stage)
  const panel = new Panel(stage, slides)
  const add = addButton(stage, slides, panel)
  // The button stands with the other buttons of the headline. Without them, it follows the name of the view.
  const beside = document.getElementById('headline-change') ?? get('title')
  beside.after(add)
  barButton(slides, panel)
  orders.deck = (about) => panel.order(about)
  sending(stage)
  // A reload in the deck comes back to the same slide.
  const [model, id] = remembered()
  if (model === stage.work.id && slides.slides.some((s) => s.id === id)) panel.open(id)
}

/** The open deck of this tab: its model and its slide. */
const place = 'capviz-atlas-deck'
const remembered = (): (string | undefined)[] => {
  try {
    return JSON.parse(sessionStorage.getItem(place) ?? '[]') as string[]
  } catch {
    return []
  }
}
function remember(model?: string, id?: string | null) {
  try {
    if (model && id) sessionStorage.setItem(place, JSON.stringify([model, id]))
    else sessionStorage.removeItem(place)
  } catch {
    // Without the store of the browser, a reload shows the map.
  }
}

/** Pictures of the slides as an address, one for each drawing. Only the last ones stay in the memory. */
const pictures = new Map<Scene, string>()
function pictureOf(scene: Scene) {
  let url = pictures.get(scene)
  if (!url) {
    url = URL.createObjectURL(new Blob([toSvg(scene)], { type: 'image/svg+xml' }))
    pictures.set(scene, url)
    if (pictures.size > 100) {
      const [old, address] = pictures.entries().next().value!
      URL.revokeObjectURL(address)
      pictures.delete(old)
    }
  }
  return url
}

// The button near the headline --------------------------------------------------------------------

/**
 * The button that puts the picture on the screen in the deck. It can stand at any place of the page. When the deck
 * has the picture, the button opens its slide.
 */
export function addButton(stage: Stage, slides: Slides, panel: Panel): HTMLButtonElement {
  const button = el('button', { type: 'button', id: 'deck-add' })
  let at = -2
  const renew = () => {
    button.disabled = !stage.scene
    const now = stage.scene ? slides.has(stage.look) : -1
    if (now === at) return
    at = now
    button.classList.toggle('in', at >= 0)
    // The second text is the shorter one, so that the headline beside it never needs one more line.
    button.replaceChildren(icon(at < 0 ? plus : done), at < 0 ? 'Add to deck' : `Slide ${at + 1}`)
    button.title = at < 0 ? 'Put this picture in the deck' : `Open slide ${at + 1} of the deck`
  }
  stage.on(renew)
  slides.on(renew)
  renew()
  button.addEventListener('click', (e) => {
    // The second click of a fast double click is not a wish to go to the deck.
    if (e.detail > 1) return
    if (at >= 0) return panel.open(slides.slides[at].id)
    button.disabled = true
    const { atlas } = stage
    void slideNow(stage)
      .then((made) => {
        // Another model is open now, and this slide does not belong to its deck.
        if (!made || stage.atlas !== atlas) return
        const { scene } = stage
        slides.add(made.slide, stage.atlas.name)
        if (scene) fly(scene)
        if (made.care) toast(made.care.says)
      })
      .catch((error: unknown) => toast(error instanceof Error ? error.message : String(error)))
      .finally(renew)
  })
  return button
}

/** The slide goes from the picture into the button of the deck. */
function fly(scene: Scene) {
  const to = get('deck-open').getBoundingClientRect()
  const from = document.querySelector('#stage-a svg')?.getBoundingClientRect()
  if (quiet() || !from?.width || !to.width) return
  const width = Math.min(from.width, from.height * 1.7) * 0.62
  const card = el('img', { class: 'deck-fly', alt: '', src: pictureOf(scene) })
  card.style.width = width + 'px'
  card.style.left = from.left + (from.width - width) / 2 + 'px'
  card.style.top = from.top + from.height * 0.18 + 'px'
  document.body.append(card)
  void card
    .decode()
    .catch(() => undefined)
    .then(() => {
      const box = card.getBoundingClientRect()
      const x = to.left + to.width / 2 - (box.left + box.width / 2)
      const y = to.top + to.height / 2 - (box.top + box.height / 2)
      const small = `translate(${x}px, ${y}px) scale(${28 / box.width})`
      const move = card.animate(
        [
          { transform: 'scale(1.06)', opacity: 0 },
          { transform: 'scale(1)', opacity: 1, offset: 0.22, easing: 'cubic-bezier(.5,0,.2,1)' },
          { transform: small, opacity: 0.9, offset: 0.92 },
          { transform: small, opacity: 0 },
        ],
        { duration: 820 },
      )
      move.onfinish = move.oncancel = () => card.remove()
      const bump = [{ transform: 'none' }, { transform: 'scale(1.35)' }, { transform: 'none' }]
      get('deck-open').querySelector('i')?.animate(bump, { duration: 320, delay: 740, easing: 'ease-out' })
    })
}

/** The button in the bar, with the number of slides and a mark when a slide needs a look. */
function barButton(slides: Slides, panel: Panel) {
  const button = el('button', { type: 'button', id: 'deck-open', 'aria-pressed': 'false' })
  button.addEventListener('click', () => (panel.shown ? panel.close() : panel.open()))
  get('deck-place').replaceChildren(button)
  const renew = () => {
    const { length } = slides.slides
    const news = slides.news.length
    button.replaceChildren('Deck', ...(length ? [el('i', {}, length)] : []))
    button.classList.toggle('news', news > 0)
    button.title = news
      ? `The data changed. ${news === 1 ? 'One slide needs' : news + ' slides need'} a look`
      : ''
    button.setAttribute(
      'aria-label',
      ['Deck', length && plural(length, 'slide'), news && plural(news, 'slide') + ' to look at']
        .filter(Boolean)
        .join(', '),
    )
    button.setAttribute('aria-pressed', String(panel.shown))
  }
  slides.on(renew)
  panel.changed = renew
  renew()
}

// The page of the deck ----------------------------------------------------------------------------

/** Make a text field as high as its text. */
function fit(field: HTMLTextAreaElement) {
  field.style.height = 'auto'
  field.style.height = field.scrollHeight + 'px'
}
/**
 * A long list takes smaller letters. `--u` is a hundredth of the width of the slide, so 1.05 of it are 10 points. On a
 * small screen, the letters are not smaller than a person can read.
 */
export function shrink(e: HTMLElement, normal: number, least: string, isTall: () => boolean) {
  e.style.fontSize = ''
  for (let n = normal - 0.07; n >= 1.04 && isTall(); n -= 0.07)
    e.style.fontSize = `max(${least}, ${n.toFixed(2)} * var(--u))`
}
/** Give a field its text, but not while a person writes in it. */
function fill(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  if (document.activeElement !== field && field.value !== text) field.value = text
  if (field instanceof HTMLTextAreaElement) fit(field)
}
const fitTexts = (field: HTMLTextAreaElement) => {
  fit(field)
  shrink(field, 1.4, '10px', () => (fit(field), field.scrollHeight > field.clientHeight + 1))
}
const lines = (text: string) => text.split(/\n+/).flatMap((t) => t.trim() || [])

const say: Record<Exclude<SlideReview['state'], 'same'>, string> = {
  changed: 'New headline',
  false: 'Not true',
  look: 'Look',
  gone: 'No picture',
}

class Panel {
  /** Called when the page opens or closes. */
  changed: () => void = () => undefined
  private readonly box = el('section', { id: 'deck', class: 'deck', 'aria-label': 'Deck', hidden: true })
  /** The id of the slide that is open. */
  private at: string | null = null
  private view: Mounted | null = null
  private plan: PlanProgress | null = null
  private planned = 0
  /** A message about the last question of the person. */
  private word = ''
  private taken: string | null = null
  private dark = false
  private readonly parts = this.make()
  private kind = ''

  constructor(
    private readonly stage: Stage,
    private readonly slides: Slides,
  ) {
    get('stages').closest('main')!.after(this.box)
    // The slide gets another size with the window, and when a line above it comes or goes.
    const { headline, texts, notes, title, subtitle } = this.parts
    new ResizeObserver(() => {
      ;[headline, notes, title, subtitle].forEach(fit)
      fitTexts(texts)
    }).observe(this.parts.sheet)
    slides.on((content) => {
      if (this.shown) this.sync(content)
    })
    stage.work.on(({ reason }) => {
      if (reason === 'open') this.close()
    })
    stage.on(() => {
      if (this.shown && this.dark !== stage.dark) this.sync(true)
    })
    stage.entered((room) => room !== 'deck' && this.close(false))
    addEventListener('keydown', (e) => this.key(e), { capture: true })
  }

  get shown() {
    return !this.box.hidden
  }

  /** Open the page of the deck, at one slide. */
  open(id?: string) {
    if (id) this.at = id
    if (!this.shown) {
      this.stage.enter('deck')
      this.box.hidden = false
      document.body.classList.add('decking')
      this.taken = null
      this.word = ''
      this.replaced = null
    }
    this.sync(true)
    this.changed()
    if (!this.plan) this.box.querySelector<HTMLElement>('[aria-current], .deck-story')?.focus()
  }
  /** Open the page, and make a new deck about these words. The undo brings the last one back. */
  order(about: string) {
    this.open()
    void this.planFor(about)
  }
  close(back = true) {
    if (!this.shown) return
    this.planned++
    this.plan = null
    this.box.hidden = true
    remember()
    document.body.classList.remove('decking')
    this.view?.destroy()
    this.view = null
    this.changed()
    if (back) get('deck-open').focus({ preventScroll: true })
  }

  private key(e: KeyboardEvent) {
    if (!this.shown || document.querySelector('dialog[open], #show, [popover]:popover-open')) return
    const field = (e.target as HTMLElement).closest('input, textarea, select')
    if (e.key === 'Escape') {
      if (field) (field as HTMLElement).blur()
      else this.close()
      e.stopPropagation()
    } else if (!field && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      // In this page, the undo is for the deck. The model has its own undo in the bar.
      e.preventDefault()
      e.stopPropagation()
      if (!e.shiftKey) this.undo()
    } else if (!field && ['/', '[', ']'].includes(e.key)) e.stopPropagation()
  }
  private undo() {
    const label = this.slides.undoes
    if (!label) return
    this.taken = null
    this.replaced = null
    this.slides.undo()
    this.tell('Undone: ' + label)
  }
  private tell(text: string) {
    this.parts.live.textContent = text
  }

  // The parts of the page. Each one stays, so a person can write while the data changes.
  private make() {
    // A long title takes a second line, and Enter ends it.
    const line = (kind: string, label: string, placeholder: string, write: (text: string) => void) => {
      const field: HTMLTextAreaElement = el('textarea', {
        class: kind,
        rows: 1,
        'aria-label': label,
        placeholder,
        oninput: () => {
          fit(field)
          write(field.value.replace(/\s*\n\s*/g, ' '))
        },
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter') (e.preventDefault(), field.blur())
        },
      })
      return field
    }
    const title = line('deck-title', 'Title of the deck', 'Title of the deck', (title) =>
      this.words({ title }),
    )
    const subtitle = line('deck-sub', 'Line below the title', 'A line below the title', (text) =>
      this.words({ subtitle: text || undefined }),
    )
    const list = el('ol', { class: 'deck-list' })
    const headline = el('textarea', {
      class: 'paper-head',
      rows: 1,
      'aria-label': 'Headline of the slide',
      'aria-describedby': 'deck-check',
      oninput: () => this.write(headline.value),
      onkeydown: (e: KeyboardEvent) => {
        // A headline is one sentence, so Enter ends it.
        if (e.key === 'Enter') (e.preventDefault(), headline.blur())
      },
      onblur: () => this.sync(false),
    })
    const texts = el('textarea', {
      class: 'paper-texts',
      'aria-label': 'Sentences beside the picture. Each line is one sentence.',
      placeholder: 'No sentences. The picture has all the room in the file.',
      oninput: () => {
        fit(texts)
        const own = lines(texts.value)
        this.slides.edit(this.at!, (s) => ({ ...s, texts: own }), 'Change the sentences', 'texts')
      },
      onblur: () => this.sync(false),
    })
    const notes = el('textarea', {
      class: 'deck-notes',
      rows: 2,
      id: 'deck-notes',
      placeholder:
        'What you want to say. Only you see it in the show, and it goes into the notes of PowerPoint.',
      oninput: () => {
        fit(notes)
        const text = notes.value
        this.slides.edit(
          this.at!,
          ({ notes: _, ...s }) => ({ ...s, ...(text.trim() && { notes: text }) }),
          'Change the notes',
          'notes',
        )
      },
    })
    return {
      title,
      subtitle,
      list,
      headline,
      texts,
      notes,
      top: el('div', { class: 'deck-top' }),
      news: el('div', { class: 'deck-news', role: 'status' }),
      place: el('p', { class: 'deck-place' }),
      label: el('p', { class: 'paper-label' }),
      picture: el('div', { class: 'paper-view' }),
      empty: el('p', { class: 'paper-gone', hidden: true }),
      foot: el('p', { class: 'paper-foot' }),
      sheet: el('article', { class: 'deck-paper', 'aria-label': 'Slide' }),
      check: el('div', { class: 'deck-check', id: 'deck-check', role: 'status' }),
      template: el('p', { class: 'deck-template' }),
      live: el('p', { class: 'hush', role: 'status' }),
    }
  }

  private words(change: Partial<SavedDeck>) {
    const { deck } = this.slides
    if (deck) this.slides.set({ ...deck, ...change }, 'Change the title', 'title')
  }
  /** The person writes a headline. The same words as CapViz has are not an own headline. */
  private write(value: string) {
    const text = value.replace(/\s*\n\s*/g, ' ')
    const review = this.slides.reviews.get(this.at!)
    const mine = text.trim() !== '' && text !== review?.now?.text
    fit(this.parts.headline)
    this.slides.edit(
      this.at!,
      ({ own, said, ...s }) => ({
        ...s,
        headline: mine || !review?.now ? text : review.now.text,
        ...(mine && { own: true, said: review?.now?.text ?? (own ? said : s.headline) }),
      }),
      'Change the headline',
      'headline',
    )
  }

  /** Bring the page up to date. `content` is false when only the reviews are new. */
  private sync(content: boolean) {
    this.dark = this.stage.dark
    const kind = this.plan ? 'plan' : this.slides.deck ? 'deck' : 'empty'
    if (kind !== this.kind || kind === 'plan') {
      this.kind = kind
      if (kind !== 'deck') {
        this.view?.destroy()
        this.view = null
      }
      if (kind === 'deck') this.editor()
      else if (kind === 'plan') this.progress()
      else this.stories()
    } else if (kind === 'empty') return
    if (kind !== 'deck') return
    const all = this.slides.slides
    if (!all.some((s) => s.id === this.at)) this.at = all[0].id
    remember(this.stage.work.id, this.at)
    if (!this.view) content = true
    fill(this.parts.title, this.slides.deck!.title)
    fill(this.parts.subtitle, this.slides.deck!.subtitle ?? '')
    this.strip()
    this.news()
    this.under()
    if (content) this.paper()
  }

  // No deck -----------------------------------------------------------------------------------------

  private stories() {
    const { focus } = this.stage.look
    const part = focus ? this.stage.atlas.full.find(focus) : undefined
    const only = el('input', { type: 'checkbox', checked: true })
    const where = () => (part && only.checked ? part.id : undefined)
    const field = el('input', {
      type: 'text',
      'aria-label': 'Your question',
      placeholder: 'Or ask your own question, such as: What stops when the payments stop?',
    })
    const grid = el('div', { class: 'deck-stories' })
    const word = el('p', { class: 'deck-word', role: 'status' }, this.word)
    const back = this.slides.undoes || this.slides.before
    this.box.replaceChildren(
      el(
        'div',
        { class: 'deck-empty' },
        el('h2', {}, 'Which question must the deck answer?'),
        el(
          'p',
          { class: 'deck-lead' },
          'CapViz chooses the pictures, puts them in an order, and writes each headline from your data. You can change all of it.',
        ),
        grid,
        el(
          'form',
          {
            class: 'deck-own',
            onsubmit: (e: Event) => {
              e.preventDefault()
              if (field.value.trim()) void this.planFor(field.value.trim(), where())
              else field.focus()
            },
          },
          field,
          el('button', { class: 'solid' }, 'Make the deck'),
        ),
        word,
        part &&
          el(
            'label',
            { class: 'deck-only' },
            only,
            `Only about ${part.name}, the part that is open in Atlas`,
          ),
        el(
          'p',
          { class: 'deck-lead' },
          'You can also start with one picture: open it in Atlas, and select ',
          el('b', {}, 'Add to deck'),
          '.',
        ),
        back &&
          el(
            'button',
            {
              type: 'button',
              class: 'plain',
              onclick: () => (this.slides.undoes ? this.undo() : this.slides.back()),
            },
            'Take the last deck back',
          ),
        this.parts.live,
      ),
    )
    void answers().then(({ purposesFor }) =>
      grid.replaceChildren(
        // A question that the data cannot answer is no choice.
        ...purposesFor(this.stage.atlas).map((p) =>
          el(
            'button',
            {
              type: 'button',
              class: 'deck-story',
              onclick: () => void this.planFor(p.id, where(), p.title),
            },
            el('b', {}, p.title),
            el('span', {}, p.about),
          ),
        ),
      ),
    )
  }

  /** Make a deck for a question, one picture after the other, so the page never stops. */
  private async planFor(about: string, focus?: string, title = about) {
    const turn = ++this.planned
    const [{ ask, planDeckSteps }, paper] = await Promise.all([answers(), templatePaper()])
    if (turn !== this.planned) return
    this.word = ''
    try {
      const { atlas } = this.stage
      this.plan = { slides: [], of: 6, next: '' }
      this.title = title
      this.sync(true)
      await painted()
      const steps = planDeckSteps(atlas, { about, focus, paper })
      let step = steps.next()
      for (; !step.done; step = steps.next()) {
        this.plan = step.value
        this.sync(true)
        await painted()
        if (turn !== this.planned) return
      }
      // A person must know which words the deck does not answer.
      const unknown = title === about ? (ask(about, atlas).unknown ?? []) : []
      if (unknown.length)
        this.word = `CapViz does not know ${unknown.map((w) => `“${w}”`).join(' and ')}, and no name in the model has it. So the deck is not about it.`
      // What the model lacks is for the person who makes the deck, and not for its first page.
      const [subtitle, lack] = (step.value.subtitle ?? '').split(
        '. The model cannot answer this question yet. ',
      )
      if (lack) this.word = 'The model cannot answer this question yet. ' + lack
      this.plan = null
      this.at = step.value.slides[0].id
      this.replaced = this.slides.deck
      this.slides.replace({ ...step.value, subtitle }, 'Make a deck')
      this.box.querySelector<HTMLElement>('[aria-current]')?.focus()
    } catch (error) {
      if (turn !== this.planned) return
      this.plan = null
      const code = (error as { code?: string }).code
      this.word =
        code === 'no-answer'
          ? 'CapViz found no picture for these words. Use other words, or choose one of the questions above.'
          : error instanceof Error
            ? error.message
            : String(error)
      this.kind = ''
      this.sync(true)
    }
  }
  private title = ''
  /** The deck that the new one replaced, until the person closes the message or changes the new one. */
  private replaced: SavedDeck | null = null

  private progress() {
    const { slides, of, next } = this.plan!
    const old = this.box.querySelector('.deck-making')
    const part = Math.round((100 * slides.length) / Math.max(1, of))
    const head = [
      el('h2', {}, this.title),
      el(
        'p',
        { class: 'deck-lead', role: 'status' },
        next ? `Slide ${Math.min(of, slides.length + 1)} of ${of}. ${next}` : 'Looking at the data',
      ),
      el('div', { class: 'deck-bar' }, el('i', { style: `width: ${part}%` })),
    ]
    const row = old?.querySelector('ol') ?? el('ol')
    // The pictures that are ready stay, so that each new one comes in one time.
    const has = new Map([...row.children].map((c) => [(c as HTMLElement).dataset.slide, c]))
    row.replaceChildren(
      ...Array.from({ length: Math.max(of, slides.length) }, (_, i) => {
        const s = slides[i]
        if (!s) return el('li', { class: 'wait' }, el('span', { class: 'shot' }))
        return has.get(s.id) ?? this.card(s)
      }),
    )
    const box = el('div', { class: 'deck-empty deck-making' }, ...head, row)
    box.append(
      el(
        'button',
        {
          type: 'button',
          class: 'plain',
          onclick: () => {
            this.planned++
            this.plan = null
            this.sync(true)
          },
        },
        'Stop',
      ),
    )
    this.box.replaceChildren(box)
  }
  private card(slide: DeckSlide) {
    const img = el('img', { alt: '' })
    void this.slides.shown(slide).then(({ scene }) => scene && (img.src = pictureOf(scene)))
    return el(
      'li',
      { 'data-slide': slide.id },
      el('span', { class: 'shot' }, img),
      el('b', {}, slide.headline),
    )
  }

  // The deck ----------------------------------------------------------------------------------------

  private editor() {
    const p = this.parts
    const button = (text: string, f: () => void, kind = '') =>
      el('button', { type: 'button', class: kind, onclick: f }, text)
    const question = el('input', {
      type: 'text',
      'aria-label': 'A question for one more slide',
      placeholder: 'Ask for one more slide',
    })
    p.top.replaceChildren(
      el('div', { class: 'deck-names' }, p.title, p.subtitle),
      el(
        'div',
        { class: 'deck-do' },
        button('Start the show', () => show(this.stage, this.slides), 'solid'),
        button('PowerPoint', () => void deckFile(this.stage, this.slides)),
        button('Page to send', () => void sendPage(this.stage, this.slides.deck!)),
        p.template,
      ),
    )
    templateLine(p.template)
    put(p.sheet, p.label, p.headline, el('div', { class: 'paper-in' }, p.picture, p.empty, p.texts), p.foot)
    this.box.replaceChildren(
      p.top,
      p.news,
      el(
        'div',
        { class: 'deck-body' },
        el(
          'div',
          { class: 'deck-side' },
          p.list,
          el(
            'form',
            {
              class: 'deck-more',
              onsubmit: (e: Event) => {
                e.preventDefault()
                if (question.value.trim()) void this.one(question)
              },
            },
            question,
            el('button', { 'aria-label': 'Add the slide' }, icon(plus)),
          ),
          button('Start a new deck', () => this.clear(), 'plain'),
        ),
        el(
          'div',
          { class: 'deck-main' },
          el(
            'div',
            { class: 'deck-tools' },
            p.place,
            button('Open in Atlas', () => this.goto(), 'plain'),
            button('Take out', () => this.take(), 'plain'),
          ),
          p.sheet,
          el(
            'div',
            { class: 'deck-under' },
            p.check,
            el('div', {}, el('label', { for: 'deck-notes' }, 'Notes for the speaker'), p.notes),
          ),
        ),
      ),
      p.live,
    )
  }

  private clear() {
    this.slides.set(null, 'Start a new deck')
    this.box.querySelector<HTMLElement>('.deck-own input')?.focus()
  }
  private goto() {
    const slide = this.slides.slides.find((s) => s.id === this.at)
    if (!slide) return
    this.close()
    const {
      id: _,
      headline,
      own,
      nth: _n,
      texts: _t,
      notes: _s,
      ...look
    } = {
      ...slide,
      ...this.slides.lookOf(slide),
    }
    promise(headline, own)
    this.stage.show(look)
  }
  private take() {
    const all = this.slides.slides
    const at = all.findIndex((s) => s.id === this.at)
    if (at < 0) return
    this.taken = all[at].headline
    this.at = (all[at + 1] ?? all[at - 1])?.id ?? null
    this.slides.remove(all[at].id)
    this.box.querySelector<HTMLElement>('.deck-taken button, .deck-empty .plain')?.focus()
  }
  /** One more slide: the best picture for a question. */
  private async one(field: HTMLInputElement) {
    const about = field.value.trim()
    this.word = ''
    try {
      const [{ ask, planDeck }, paper] = await Promise.all([answers(), templatePaper()])
      const { atlas } = this.stage
      const unknown = ask(about, atlas).unknown ?? []
      const [slide] = planDeck(atlas, { about, slides: 1, paper }).slides
      const at = this.slides.has(slide)
      if (unknown.length)
        this.word = `CapViz does not know ${unknown.map((w) => `“${w}”`).join(' and ')}. Look if the slide answers your question.`
      this.at = at < 0 ? null : this.slides.slides[at].id
      if (at >= 0) this.word = `Slide ${at + 1} has the picture for this question.`
      else this.at = this.slides.add(slide, atlas.name)
      field.value = ''
      this.sync(true)
    } catch (error) {
      this.word =
        (error as { code?: string }).code === 'no-answer'
          ? 'CapViz found no picture for these words. Use other words.'
          : String(error instanceof Error ? error.message : error)
      this.news()
    }
  }

  /** The rows of the list, with what they show. A row that is still correct stays, so a click on it is not lost. */
  private rows = new Map<string, { key: string; row: HTMLElement }>()
  /** The list of the slides, with a small picture of each one. */
  private strip() {
    const { list } = this.parts
    const all = this.slides.slides
    const focus = list.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.do
      : undefined
    const rows = new Map<string, { key: string; row: HTMLElement }>()
    for (const [i, s] of all.entries()) {
      const state = this.slides.reviews.get(s.id)?.state ?? 'same'
      const key = JSON.stringify([i, all.length, s.headline, state, s.id === this.at])
      const old = this.rows.get(s.id)
      rows.set(s.id, old?.key === key ? old : { key, row: this.row(s, i, state, old?.row) })
      const img = rows.get(s.id)!.row.querySelector('img')!
      void this.slides.soon(s).then((shown) => {
        if (!shown) return
        const src = shown.scene ? pictureOf(shown.scene) : null
        if (!src) img.removeAttribute('src')
        else if (img.getAttribute('src') !== src) img.src = src
      })
    }
    this.rows = rows
    const next: Element[] = [...rows.values()].map((r) => r.row)
    if (this.taken)
      next.push(
        list.querySelector('.deck-taken') ??
          el(
            'li',
            { class: 'deck-taken' },
            el('span', {}, 'You took out a slide.'),
            el('button', { type: 'button', class: 'plain', onclick: () => this.undo() }, 'Undo'),
          ),
      )
    if (next.length === list.children.length && next.every((e, i) => e === list.children[i])) return
    list.replaceChildren(...next)
    if (focus)
      (
        list.querySelector<HTMLElement>(`.on [data-do="${focus}"]:not(:disabled)`) ??
        list.querySelector<HTMLElement>('.on .deck-pick')
      )?.focus()
  }
  private row(s: DeckSlide, i: number, state: SlideReview['state'], old?: HTMLElement) {
    const last = this.slides.slides.length - 1
    const on = s.id === this.at
    const step = (to: number, name: 'up' | 'down', label: string) =>
      el(
        'button',
        {
          type: 'button',
          'data-do': name,
          'aria-label': label,
          disabled: to < 0 || to > last,
          onclick: () => this.move(s.id, to),
        },
        icon(name === 'up' ? up : down),
      )
    const src = old?.querySelector('img')?.getAttribute('src')
    const row = el(
      'li',
      { 'data-slide': s.id, class: on && 'on' },
      el(
        'button',
        {
          type: 'button',
          class: 'deck-pick',
          'data-do': 'pick',
          'aria-current': on && 'true',
          'aria-label': `Slide ${i + 1}. ${s.headline}${state === 'same' ? '' : '. ' + say[state]}`,
          title: 'Drag it, or use Alt and the arrow keys, to move the slide',
          onclick: () => this.pick(s.id),
          onkeydown: (e: KeyboardEvent) => this.stripKey(e, s.id, i),
        },
        el('span', { class: 'deck-number' }, i + 1),
        el('span', { class: 'shot' }, el('img', { alt: '', src, draggable: 'false' })),
        el(
          'span',
          { class: 'deck-words' },
          state !== 'same' && el('em', { class: state }, say[state]),
          s.headline || 'No headline',
        ),
      ),
      on &&
        last > 0 &&
        el(
          'span',
          { class: 'deck-move' },
          step(i - 1, 'up', 'Move the slide one place earlier'),
          step(i + 1, 'down', 'Move the slide one place later'),
        ),
    )
    row.addEventListener('pointerdown', (e) => this.drag(e, row, s.id, i))
    return row
  }

  private pick(id: string) {
    if (id === this.at && this.view) return
    this.at = id
    this.taken = null
    this.sync(true)
    this.box.querySelector('.deck-list .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  private move(id: string, to: number) {
    this.at = id
    this.slides.move(id, to)
    this.tell(`The slide is now number ${this.slides.slides.findIndex((s) => s.id === id) + 1}`)
    this.box.querySelector('.deck-list .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  private stripKey(e: KeyboardEvent, id: string, i: number) {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]
    if (e.key === 'Delete' || e.key === 'Backspace') this.take()
    else if (!step) return
    else if (e.altKey) this.move(id, i + step)
    else {
      const next = this.slides.slides[i + step]
      if (next) this.pick(next.id)
    }
    e.preventDefault()
    e.stopPropagation()
  }

  /** Move a slide with the pointer. A finger scrolls the list, so it uses the buttons. */
  private drag(e: PointerEvent, item: HTMLElement, id: string, from: number) {
    if (e.button !== 0 || e.pointerType === 'touch' || (e.target as HTMLElement).closest('.deck-move'))
      return
    const items = [...this.parts.list.querySelectorAll<HTMLElement>('li[data-slide]')]
    if (items.length < 2) return
    const boxes = items.map((x) => x.getBoundingClientRect())
    // On a phone the list is a row.
    const wide = boxes[1].left > boxes[0].left + boxes[0].width / 2
    const middle = boxes.map((r) => (wide ? r.left + r.width / 2 : r.top + r.height / 2))
    const size = wide ? boxes[1].left - boxes[0].left : boxes[from].height
    const start = wide ? e.clientX : e.clientY
    let to = from
    let on = false
    const stop = new AbortController()
    const move = (m: PointerEvent) => {
      const way = (wide ? m.clientX : m.clientY) - start
      if (!on && Math.abs(way) < 6) return
      if (!on) {
        on = true
        this.parts.list.classList.add('dragging')
        item.classList.add('held')
      }
      const here = middle[from] + way
      to = from
      while (to < items.length - 1 && here > middle[to + 1]) to++
      while (to > 0 && to <= from && here < middle[to - 1]) to--
      items.forEach((x, i) => {
        const shift = i === from ? way : i > from && i <= to ? -size : i < from && i >= to ? size : 0
        x.style.transform = shift ? `translate${wide ? 'X' : 'Y'}(${shift}px)` : ''
      })
    }
    const end = (cancel: boolean) => {
      stop.abort()
      if (!on) return
      this.parts.list.classList.remove('dragging')
      // The click that follows the drag must not open another slide.
      const eat = (c: Event) => c.stopPropagation()
      addEventListener('click', eat, { capture: true })
      setTimeout(() => removeEventListener('click', eat, { capture: true }))
      for (const x of items) x.style.transform = ''
      item.classList.remove('held')
      if (!cancel && to !== from) {
        this.move(id, to)
        this.sync(true)
      }
    }
    const { signal } = stop
    addEventListener('pointermove', move, { signal })
    addEventListener('pointerup', () => end(false), { signal })
    addEventListener('pointercancel', () => end(true), { signal })
    addEventListener('keydown', (k) => k.key === 'Escape' && (k.stopPropagation(), end(true)), {
      signal,
      capture: true,
    })
  }

  /** The new headlines, above the slides. The list has a mark at each slide that needs a look. */
  private news() {
    const count = (state: SlideReview['state']) => this.slides.news.filter((r) => r.state === state).length
    const [fresh, looks] = [count('changed'), count('look')]
    // The headline is the same, and other capabilities stand behind it.
    const moved = this.slides.news.filter((r) => r.state === 'same').length
    const { news } = this.parts
    const { replaced } = this
    news.hidden = !fresh && !looks && !moved && !this.word && !replaced
    put(
      news,
      fresh + looks + moved > 0 &&
        el(
          'span',
          {},
          el('b', {}, 'The data changed. '),
          [
            fresh &&
              (fresh === 1 ? 'One slide has a new headline.' : `${fresh} slides have a new headline.`),
            looks &&
              (looks === 1
                ? 'One slide with your own headline needs a look.'
                : `${looks} slides with your own headline need a look.`),
            moved &&
              (moved === 1
                ? 'One slide has the same headline and other names behind it.'
                : `${moved} slides have the same headline and other names behind it.`),
          ]
            .filter(Boolean)
            .join(' '),
        ),
      fresh + moved > 0 &&
        el(
          'button',
          { type: 'button', class: 'solid', onclick: () => void this.takeAll() },
          fresh === 1 ? 'Take the new headline' : 'Take all new headlines',
        ),
      replaced &&
        el(
          'span',
          {},
          `This deck is in place of “${replaced.title}” with ${plural(replaced.slides.length, 'slide')}.`,
        ),
      replaced &&
        el(
          'button',
          {
            type: 'button',
            class: 'solid',
            onclick: () => {
              this.replaced = null
              this.slides.back()
            },
          },
          'Take the last deck back',
        ),
      this.word && el('span', {}, this.word),
      (this.word || replaced) &&
        el(
          'button',
          {
            type: 'button',
            class: 'plain',
            onclick: () => {
              this.word = ''
              this.replaced = null
              this.news()
            },
          },
          'Close',
        ),
    )
  }
  private async takeAll() {
    const next = await this.slides.renewed()
    if (next) this.slides.set(next, 'Take all new headlines')
  }
  /** Change the open slide to the headline that the data gives now. */
  private async takeNew(review: SlideReview) {
    const { refreshDeck } = await answers()
    const { deck } = this.slides
    if (!deck) return
    this.slides.edit(
      review.id,
      ({ own: _, said: __, ...s }) =>
        refreshDeck({ ...deck, slides: [s] }, this.stage.atlas, [review]).slides[0],
      'Take the new headline',
    )
  }

  /** What the data says about the open slide, below it. */
  private under() {
    const { check } = this.parts
    const all = this.slides.slides
    const at = all.findIndex((s) => s.id === this.at)
    const slide = all[at]
    const review = this.slides.reviews.get(slide.id)
    this.parts.place.textContent = `Slide ${at + 1} of ${all.length}`
    const act = (text: string, f: () => void, kind = '') =>
      el('button', { type: 'button', class: kind, onclick: f }, text)
    // The review comes some moments after the last letter.
    const old = review && review.state !== 'gone' && review.checked.text !== slide.headline
    // A click on a button in here takes the focus from the headline, and a new button would lose that click.
    const known = JSON.stringify([slide, review, old, this.slides.isFresh(slide.id)])
    if (known === check.dataset.about) return
    check.dataset.about = known
    if (!review || old || !this.slides.isFresh(slide.id)) {
      check.className = 'deck-check'
      put(check, el('p', { class: 'hush-text' }, 'Atlas compares the headline with the data.'))
      return
    }
    check.className = 'deck-check ' + review.state
    const { now, checked, because = '' } = review
    const set = (headline: string, own: boolean) =>
      this.slides.edit(
        slide.id,
        ({ own: _, said: __, names: ___, ...s }) => ({
          ...s,
          headline,
          ...(own && { own, said: now?.text }),
        }),
        'Change the headline',
      )
    const faults = (c: Checked) => c.claims.filter((q) => q.verdict === 'false')
    const wrongTexts = (review.texts ?? []).filter((c) => c.verdict === 'false')
    if (review.state === 'gone')
      return put(
        check,
        el('h3', {}, 'This slide has no picture now'),
        el('p', {}, because, ' The show and the files leave the slide out.'),
      )
    if (review.state === 'changed' && now)
      return put(
        check,
        el('h3', {}, 'The data gives a new headline'),
        el(
          'dl',
          {},
          el('dt', {}, 'Before'),
          el('dd', {}, slide.headline),
          el('dt', {}, 'Now'),
          el('dd', { class: 'new' }, now.text),
        ),
        because && el('p', {}, because),
        el(
          'div',
          { class: 'deck-act' },
          act('Take the new one', () => void this.takeNew(review), 'solid'),
          act('Keep the old one', () => set(slide.headline, true)),
        ),
      )
    if (review.state === 'look')
      return put(
        check,
        el('h3', {}, 'Look at your own headline'),
        el('p', {}, because),
        checked.verdict === 'true' && el('p', {}, 'The numbers in your words are still true.'),
        el(
          'div',
          { class: 'deck-act' },
          act('Keep my headline', () => set(slide.headline, true), 'solid'),
          act('Use the headline of CapViz', () => void this.takeNew(review)),
        ),
      )
    const own = slide.own && checked.verdict === 'false'
    if (review.state === 'false')
      return put(
        check,
        el('h3', {}, own ? 'The data does not say this' : 'A sentence beside the picture is not true'),
        ...[...(own ? [checked] : []), ...wrongTexts].flatMap((c) =>
          (faults(c).length ? faults(c) : []).map((q) => el('p', {}, el('q', {}, q.text), ' ', q.because)),
        ),
        own && now && el('p', {}, 'The headline of CapViz: ' + now.text),
        el(
          'div',
          { class: 'deck-act' },
          own &&
            checked.corrected &&
            act('Use: ' + checked.corrected, () => set(checked.corrected!, true), 'solid'),
          own && now && act('Use the headline of CapViz', () => void this.takeNew(review)),
          wrongTexts.length > 0 && act('Use the sentences of CapViz', () => this.plainTexts()),
        ),
      )
    put(
      check,
      el(
        'h3',
        {},
        !slide.own || checked.verdict === 'true'
          ? 'The data says the same'
          : 'Your own words. CapViz cannot compare them with the data',
      ),
      ...(slide.own && now && now.text !== slide.headline
        ? [
            el('p', {}, 'The headline of CapViz: ' + now.text),
            el(
              'div',
              { class: 'deck-act' },
              act('Use the headline of CapViz', () => void this.takeNew(review)),
            ),
          ]
        : now?.proof.how
          ? [
              because && el('p', {}, because),
              el('p', {}, now.proof.how),
              because &&
                el(
                  'div',
                  { class: 'deck-act' },
                  act('Take the new names', () => void this.takeNew(review), 'solid'),
                ),
            ]
          : []),
      ...(slide.texts
        ? [
            el(
              'div',
              { class: 'deck-act' },
              act('Use the sentences of CapViz', () => this.plainTexts()),
            ),
          ]
        : []),
    )
  }
  private plainTexts() {
    this.slides.edit(this.at!, ({ texts: _, ...s }) => s, 'Use the sentences of CapViz')
  }

  /** The open slide as the file shows it. The picture is live, so its capabilities move to their new places. */
  private paper() {
    const slide = this.slides.slides.find((s) => s.id === this.at)!
    const p = this.parts
    fill(p.headline, slide.headline)
    fill(p.notes, slide.notes ?? '')
    void this.slides.shown(slide).then((shown) => {
      if (this.at !== slide.id || !this.shown || this.kind !== 'deck') return
      const { scene } = shown
      p.empty.hidden = !!scene
      p.empty.textContent = shown.because ?? ''
      p.picture.hidden = !scene
      if (document.activeElement !== p.texts) p.texts.value = shown.texts.join('\n\n')
      fitTexts(p.texts)
      if (!scene) return
      p.label.textContent = scene.question
      p.foot.textContent = this.stage.atlas.full.source ?? ''
      p.picture.parentElement!.classList.toggle('wide', isWide(scene) && shown.texts.length > 0)
      this.view = live(p.picture, this.view, this.stage, slide, shown)
    })
  }
}

/** The views of slides. A slide has no zoom, so the map shows only the opened part, as in the file. */
const flat = new Map<string, View>()
function flatOf(id: string): View {
  const view = flat.get(id) ?? { ...viewOf(id), sheet: undefined }
  flat.set(id, view)
  return view
}
/** A picture that is wider than its place beside the sentences has them below it, as in the file. */
export const isWide = ({ width, height }: Scene) => width / height > 2

/**
 * Show a slide in a live view: a new one, or the same one, and then each capability moves to its new place. The view
 * shows the drawing of the file. It draws again only when a person changes a setting in the picture.
 */
export function live(
  box: HTMLElement,
  view: Mounted | null,
  stage: Stage,
  slide: DeckSlide,
  { scene, over }: Shown,
  motion?: number,
): Mounted {
  const drawing = scene!
  const { width, height, values } = drawing
  const detail = drawing.atlas.options.level ?? ('all' as const)
  const options: MountOptions = {
    model: stage.atlas,
    view: flatOf(slide.view),
    params: { ...values },
    encode: slide.encode,
    focus: slide.focus ?? null,
    detail,
    theme: stage.dark ? ('dark' as const) : ('light' as const),
    over,
    width,
    height,
    sketch: (_, __, { params = {} }) =>
      Object.entries(params).every(([k, v]) => values[k] === v)
        ? drawing
        : answersNow()!.pictureOf(
            stage.atlas,
            { ...slide, params: { ...slide.params, ...(params as typeof values) }, detail },
            { ...slideSize, theme: options.theme },
          ).scene,
    selected: null,
    highlight: null,
  }
  if (view) return view.update({ ...options, motion: quiet() ? 0 : (motion ?? 800) })
  return mount(box, {
    ...options,
    fit: 'box',
    fonts: 'atlas',
    path: false,
    zoom: false,
    controls: false,
    tooltip: 'all',
    motion: 0,
  })
}
