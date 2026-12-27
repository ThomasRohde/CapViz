import type { Scene } from '@trohde/capviz'
import type { Checked, Claim, Headline } from '@trohde/capviz/answers'
import { el, get } from './dom.js'
import { isObject } from './file-format.js'
import { factBy, foundBy, rows, sourceOf } from './proof.js'
import { answers, answersNow } from './stage.js'
import type { Stage } from './stage.js'

type Library = Awaited<ReturnType<typeof answers>>
/** What a person chose for one picture: another headline of CapViz, or own words. */
interface Choice {
  nth?: number
  own?: string
  /** What CapViz said when the person wrote the own words, and the level of the picture then. */
  said?: string
  level?: number | string
}

let now = { headline: '', own: false }
/** The sentence of the picture on the screen can still wait for the end of a movement. This writes it now. */
let settle: (() => void) | undefined
/** The headline on the screen, and if a person wrote it. */
export const current = () => {
  settle?.()
  return now
}
/** The headline that the next picture must have, because a person chose this answer. */
let promised: { text: string; own: boolean; asked?: Opened } | null = null
/** The question of a person that opened a picture, and its second part when the answer is only for the first one. */
interface Opened {
  question: string
  rest?: string
}
export const promise = (text: string, own = false, asked?: Opened) => void (promised = { text, own, asked })

/** Show the rows of the headline that the picture on the screen has now. */
let prove: (() => void) | undefined
export const showRows = () => prove?.()

/** How many other headlines a person can take. */
const others = 4
type Choices = Readonly<Record<string, Choice>>
/** The model of a person keeps the choices, so they go into its file and its backup. A sample keeps them in this tab. */
const store = 'capviz-headlines'
/** The place in the data that belongs to a model. */
const place = 'headlines'
const most = 500
function kept(): Record<string, Choices> {
  try {
    return JSON.parse(sessionStorage.getItem(store) ?? '{}') as Record<string, Choices>
  } catch {
    // The browser refuses its store. Then the choices stay in this page only.
    return {}
  }
}
/** A file can have other things in this place. */
const isChoice = (v: unknown): v is Choice =>
  isObject(v) &&
  [v.own, v.said].every((s) => s === undefined || typeof s === 'string') &&
  (v.nth === undefined || typeof v.nth === 'number')
/** On a phone, the page scrolls and a headline can be as high as it needs. */
const narrow = matchMedia('(max-width: 860px)')
/** The sizes of a headline, the largest one first. The first one that fits its place is good. */
const sizes = [30, 28, 26, 24, 22, 21, 20, 19, 18, 17, 16]

function icon(verdict: Checked['verdict'] | 'look') {
  return el('i', { class: 'verdict ' + verdict, 'aria-hidden': 'true' })
}
const verdicts = {
  true: 'The data says the same.',
  false: 'The data says something else.',
  unknown: 'CapViz cannot check this.',
}
/** The level that a picture has. A window of another size can show another one, with another headline. */
const levelOf = ({ atlas }: Scene) => atlas.options.level ?? 'all'
/** The settings of a picture that are not the usual ones. The usual ones change with the data, and nobody chose them. */
const chosenIn = ({ params, values }: Scene) =>
  params.flatMap((p) => (values[p.key] === p.default ? [] : [[p.key, values[p.key]]]))

/** The answer above the picture. A person can take another one, write an own one, and see where it comes from. */
class Heading {
  /** Only the headlines. This part is small, so the first page has its headline soon. */
  private light!: typeof import('@trohde/capviz/headlines')
  /** The rest of the answers. A filter, own words and the rows need it. */
  private get library(): Library {
    return answersNow()!
  }
  private readonly box = get('answer')
  private readonly text = el('span', { id: 'headline', title: 'Change this headline' })
  private readonly mark = el('button', { type: 'button', class: 'mark', hidden: true })
  private readonly why = el(
    'button',
    {
      type: 'button',
      id: 'headline-rows',
      title: 'Where does this number come from?',
      'aria-pressed': 'false',
    },
    'See the rows',
  )
  private readonly change = el(
    'button',
    { type: 'button', id: 'headline-change', title: 'Take another headline, or write your own' },
    'Change',
    el('span', { class: 'long' }, ' the headline'),
  )
  private readonly line = el(
    'h1',
    { class: 'headline', tabindex: '-1' },
    this.text,
    ' ',
    el('span', { class: 'acts' }, this.mark, this.why, this.change),
  )
  private scene: Scene | null = null
  /** The rows open with the next headline. */
  private wanted = false
  private list: readonly Headline[] = []
  private key = ''
  /** The question of the person, and the picture that it opened. */
  private asked: (Opened & { key: string }) | null = null
  /** The choices in this tab, for each model and each picture. */
  private readonly tab = kept()
  /** The choices that the model had at the last look. Another tab can write new ones. */
  private known: unknown
  private model = ''
  private cost = 0
  private timer = 0
  private writer: Writer | null = null
  private readonly rows

  constructor(private readonly stage: Stage) {
    this.rows = rows(stage)
    this.model = stage.work.id
    // The first change of a sample makes a copy with another id. The headlines go with it.
    const { work } = stage
    this.known = work.extra.get(place)
    work.on(({ reason }) => {
      if (reason !== 'open') return
      this.model = work.id
      this.known = work.extra.get(place)
    })
    work.watch(() => {
      if (this.model !== work.id) {
        const mine = Object.entries(this.tab[this.model] ?? {})
        this.model = work.id
        if (work.card && mine.length) return this.keep(mine)
      }
      const now = work.extra.get(place)
      if (now === this.known) return
      this.known = now
      if (this.scene && this.light && !this.writer) this.draw()
    })
    this.why.addEventListener('click', (e) => {
      // The second click of a fast double click would close what the first one opened.
      if (e.detail > 1) return
      if (this.rows.kind === 'proof') this.rows.close()
      else void answers().then(() => this.prove())
    })
    const write = () => void answers().then(() => this.write())
    this.change.addEventListener('click', write)
    this.text.addEventListener('click', () => getSelection()?.isCollapsed !== false && write())
    this.mark.addEventListener('click', write)
    this.rows.closed(() => {
      this.why.setAttribute('aria-pressed', 'false')
      this.stage.highlight(null)
    })
    this.box.replaceChildren(this.line)
    get('reads').before(this.data)
    document.addEventListener('pointerdown', (e) => {
      const at = e.target as Node
      if (!this.data.contains(at) && !get('reads').contains(at)) this.open(false)
    })
    get('reads').addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.data.offsetParent) return
      this.open(false)
      this.data.focus()
    })
    stage.on(() => {
      this.fold()
      this.hear()
    })
    void import('@trohde/capviz/headlines').then((light) => {
      this.light = light
      settle = () => this.settle()
      prove = () => {
        this.wanted = true
        this.settle()
        if (this.wanted) this.draw()
      }
      this.show()
      let width = 0
      new ResizeObserver(() => {
        if (width === this.box.clientWidth) return
        width = this.box.clientWidth
        this.fold()
        this.fit()
      }).observe(this.box)
      void document.fonts?.ready.then(() => this.fit())
    })
  }

  /** A slider draws many times. With a large model, the sentence waits for the end of the movement. */
  private hear() {
    clearTimeout(this.timer)
    if (!this.light || this.stage.scene === this.scene) return
    if (this.cost < 12) this.show()
    else this.timer = window.setTimeout(() => this.show(), 90)
  }

  private settle() {
    if (!this.light || this.stage.scene === this.scene) return
    clearTimeout(this.timer)
    this.show()
  }

  private get choice(): Choice {
    const { extra, card } = this.stage.work
    for (const all of [card && extra.get<unknown>(place), this.tab[this.model]]) {
      const own = isObject(all) && Object.hasOwn(all, this.key) ? all[this.key] : undefined
      if (isChoice(own)) return own
    }
    return {}
  }
  /** `lasting` is false for a headline that comes with a question. Only a choice of a person changes the model. */
  private choose(choice: Choice | null, lasting = true) {
    const { extra, card } = this.stage.work
    const tab: Record<string, Choice> = { ...this.tab[this.model] }
    delete tab[this.key]
    const saved = card ? extra.get<unknown>(place) : undefined
    const { [this.key]: old, ...rest } = isObject(saved) ? (saved as Choices) : {}
    if (choice && !(card && lasting)) tab[this.key] = choice
    this.keepHere(tab)
    if (!card || !(old || (choice && lasting))) return
    // The last choice stands at the end, and the oldest ones go when there are too many.
    this.keep([...Object.entries(rest), ...(choice && lasting ? [[this.key, choice] as const] : [])])
  }
  /** Own words, with what CapViz says now. After new data, the person hears when CapViz says something else. */
  private words(own: string): Choice {
    const { scene, list } = this
    const { own: old, said, nth = 0 } = this.choice
    // The picture can have more than one headline, and the person read this one.
    const read = (old === undefined ? list[nth] : list.find((h) => h.text === said)) ?? list[0]
    return { own, ...(read && scene && { said: read.text, level: levelOf(scene) }) }
  }
  /** What a person must hear about own words that were written for older data. */
  private get news(): string | undefined {
    const { scene, list, choice } = this
    if (choice.said === undefined || !scene || !answersNow() || levelOf(scene) !== choice.level) return
    return this.library.newsOf(choice.said, list, scene.atlas)
  }
  private keep(all: readonly (readonly [string, Choice])[]) {
    this.known = all.length ? Object.fromEntries(all.slice(-most)) : undefined
    this.stage.work.extra.set(place, this.known)
  }
  private keepHere(all: Choices) {
    this.tab[this.model] = all
    try {
      sessionStorage.setItem(store, JSON.stringify(this.tab))
    } catch {
      // Without the store of the browser, the headline stays until the page closes.
    }
  }

  private show() {
    const { scene, look } = this.stage
    const start = performance.now()
    const key = scene
      ? JSON.stringify([
          look.view,
          look.focus,
          this.stage.level,
          look.where,
          look.asked,
          chosenIn(scene),
          look.encode ?? {},
        ])
      : ''
    // The words in the field belong to the picture before this one.
    if (key !== this.key) this.writer?.end(true)
    this.scene = scene
    this.key = key
    this.list = scene ? this.told(scene) : []
    this.cost = performance.now() - start
    const { text, own, asked } = promised ?? {}
    if (promised) this.asked = asked ? { ...asked, key } : null
    // Words that wait for a picture without data belong to no other picture.
    promised = null
    if (text !== undefined && scene) {
      const nth = this.list.findIndex((h) => h.text === text)
      if (own) this.choose(this.words(text))
      // The own words of a person stay.
      else if (nth >= 0 && this.choice.own === undefined) this.choose(nth ? { nth } : null, false)
    }
    this.draw()
    this.writer?.look()
  }

  /**
   * What this picture tells. With a filter, the best sentence tells what the filter finds. The fact that a person asked
   * for comes first.
   */
  private told(scene: Scene) {
    const { headlines } = this.light
    const { asked, where } = this.stage.look
    if (!where && !asked) return headlines(scene)
    if (!answersNow()) {
      void answers().then(() => this.show())
      return headlines(scene)
    }
    const { foundLine } = this.library
    const fact = asked && factBy(this.library, this.stage.atlas, asked)
    if (fact) return [fact, ...headlines(scene)]
    const found = foundBy(this.library, this.stage, true)
    return found ? [foundLine(found, scene.atlas), ...headlines(scene)] : headlines(scene)
  }

  /** Write the headline of this picture. */
  private draw() {
    const { scene, list, choice } = this
    const told = list[choice.nth ?? 0] ?? list[0]
    const own = choice.own !== undefined && !!scene
    const text = !scene
      ? 'This view needs more data'
      : own
        ? choice.own!
        : (told?.text ?? scene.view.question)
    now = { headline: scene ? text : '', own }
    if (own && !answersNow()) void answers().then(() => this.draw())
    this.near(told)
    const checked = own ? answersNow()?.checkHeadline(text, scene) : undefined
    this.text.replaceChildren(...(checked ? marked(text, checked.claims) : [text]))
    this.mark.hidden = !checked
    if (checked) {
      const because = checked.claims.find((c) => c.verdict === checked.verdict)?.because
      const news = checked.verdict === 'false' ? undefined : this.news
      const words = news
        ? [news]
        : [verdicts[checked.verdict], checked.verdict === 'false' && because ? because : '']
      this.mark.replaceChildren(icon(news ? 'look' : checked.verdict), news ? 'Look' : '')
      this.mark.classList.toggle('look', !!news)
      this.mark.title = words.join(' ').trim()
      this.mark.setAttribute('aria-label', 'Your own headline. ' + this.mark.title)
    }
    this.why.hidden = !told?.proof.rows.length
    this.change.hidden = !scene
    this.fit()
    if (this.rows.kind === 'proof' || this.wanted) {
      if (told?.proof.rows.length) this.prove()
      else this.rows.close()
    }
    this.wanted = false
  }

  /** The words of the question that this picture does not use. They stay as long as the picture that the question opened. */
  private near(told: Headline | undefined) {
    const { asked, key, stage } = this
    const place = get('near')
    const open = told && asked?.key === key
    if (open && !answersNow()) void answers().then(() => this.draw())
    // A number has all words of the question, and a picture is sometimes only near to it.
    const all = asked?.rest || stage.look.asked
    const words = open && !all && answersNow()?.notUsed(asked.question, told, stage.look, stage.atlas)
    const text = words
      ? `Near to your question. Not used: “${words}”.`
      : open && asked.rest
        ? `The first part of your question. Not answered: “${asked.rest}”`
        : ''
    if (place.textContent === text) return
    place.textContent = place.title = text
    this.fold()
  }

  /** Give the headline the largest letters that fit. The place has one height, so that the picture stays. */
  fit() {
    const { box } = this
    if (narrow.matches) {
      box.style.fontSize = ''
      return
    }
    // One line is best. A long headline takes two lines with the largest letters that fit.
    const fits = (size: number, height: number) => {
      box.style.fontSize = size + 'px'
      return this.line.offsetHeight <= height + 1
    }
    if (!sizes.some((s) => s >= 23 && fits(s, 1.6 * s))) sizes.some((s) => fits(s, box.clientHeight))
  }

  /** Many choices of data do not fit beside the question. Then they stand in a small menu. */
  private fold() {
    const head = document.querySelector<HTMLElement>('.plate > .head')!
    const reads = get('reads')
    head.classList.remove('folded')
    this.open(false)
    if (!reads.childElementCount) return
    const wide =
      narrow.matches ||
      (reads.childElementCount > 1 &&
        get('question').offsetWidth +
          get('near').offsetWidth +
          get('title').offsetWidth +
          reads.offsetWidth +
          40 >
          head.clientWidth)
    head.classList.toggle('folded', wide)
  }
  private readonly data = el(
    'button',
    {
      type: 'button',
      id: 'reads-open',
      'aria-expanded': 'false',
      'aria-controls': 'reads',
      title: 'Choose the data for each part of the picture',
      onclick: () => this.open(this.data.getAttribute('aria-expanded') === 'false'),
    },
    'Data in this view',
  )
  private open(on: boolean) {
    this.data.setAttribute('aria-expanded', String(on))
    get('reads').classList.toggle('open', on)
  }

  private prove() {
    const { list, choice, stage } = this
    const told = list[choice.nth ?? 0] ?? list[0]
    if (!told || !this.scene) return
    const text = this.text.textContent!
    const own = choice.own !== undefined
    // CapViz has no rows for the words of a person. It tells what it found, and shows its own headline.
    const claims = own ? this.library.checkHeadline(text, this.scene).claims.map((c) => c.because) : []
    const lead = own
      ? [
          ...(claims.length ? claims : [verdicts.unknown]),
          `The rows are for the headline of CapViz: ${told.text}.`,
        ]
      : []
    this.why.setAttribute('aria-pressed', 'true')
    stage.highlight(told.nodes.length ? [...told.nodes] : null)
    const source = sourceOf(stage, this.library.dateText)
    void this.rows.show({
      kind: 'proof',
      title: 'Where this comes from',
      lead: [
        ...lead,
        told.proof.how,
        source
          .slice(1)
          .map(([k, v]) => `${k}: ${v}`)
          .join(' '),
      ],
      proof: told.proof,
      about: [['Headline', told.text], ['View', this.scene.view.title], ...source],
      file: stage.atlas.name + ' ' + this.scene.view.title,
    })
  }

  /** Change the headline in its place. */
  private write() {
    if (this.writer || !this.scene) return
    this.writer = new Writer(this.box, {
      text: this.text.textContent!,
      list: () => this.list.slice(0, others + 1).map((h) => h.text),
      check: (text) => this.library.checkHeadline(text, this.scene!),
      news: () => (this.choice.own === undefined ? undefined : this.news),
      end: (text) => {
        this.writer = null
        this.box.classList.remove('writing')
        this.line.hidden = false
        if (text !== undefined) {
          const nth = this.list.findIndex((h) => h.text === text)
          this.choose(nth === 0 || !text ? null : nth > 0 ? { nth } : this.words(text))
          this.draw()
        }
      },
    })
    this.line.hidden = true
    this.box.classList.add('writing')
    this.writer.start()
  }
}

/** The words of a sentence, with a line below each part that the data does not support. */
function marked(text: string, claims: readonly Claim[]): (string | HTMLElement)[] {
  const out: (string | HTMLElement)[] = []
  let at = 0
  for (const c of [...claims].filter((x) => x.verdict === 'false').sort((a, b) => a.at[0] - b.at[0])) {
    if (c.at[0] < at) continue
    out.push(text.slice(at, c.at[0]), el('mark', {}, text.slice(...c.at)))
    at = c.at[1]
  }
  return [...out, text.slice(at)]
}

interface WriterActions {
  text: string
  /** The headlines that a person can take. */
  list(): string[]
  check(text: string): Checked
  /** What changed in the data after a person wrote these words. */
  news(): string | undefined
  /** Without a text, the headline stays as it was. */
  end(text?: string): void
}

/** The field in the place of the headline, and the small panel below it. */
class Writer {
  private readonly field: HTMLTextAreaElement
  /** The same words behind the field. It gives the field its height and draws the lines below false parts. */
  private readonly behind = el('div', { class: 'behind', 'aria-hidden': 'true' })
  private readonly said = el('div', { class: 'said', role: 'status' })
  private readonly takes = el('ul', {})
  private readonly sheet: HTMLElement
  private claims: readonly Claim[] = []
  private timer = 0
  private done = false

  constructor(
    private readonly box: HTMLElement,
    private readonly act: WriterActions,
  ) {
    this.field = el('textarea', {
      rows: '1',
      id: 'headline-field',
      'aria-label': 'Your headline',
      spellcheck: 'true',
      value: act.text,
      oninput: () => this.typed(),
    })
    const panel = el(
      'div',
      { class: 'writer', tabindex: '-1' },
      this.said,
      el('p', { class: 'writer-head' }, 'What the data says'),
      this.takes,
      el(
        'div',
        { class: 'writer-end' },
        el('button', { type: 'button', class: 'solid', onclick: () => this.end(true) }, 'Done'),
        el('button', { type: 'button', onclick: () => this.end(false) }, 'Cancel'),
      ),
    )
    this.sheet = el(
      'div',
      { class: 'writer-sheet' },
      el('div', { class: 'paper' }, this.behind, this.field),
      panel,
    )
    box.addEventListener('keydown', this.key)
    box.addEventListener('focusout', this.left)
  }

  start() {
    this.box.append(this.sheet)
    this.typed()
    this.look()
    this.field.focus()
    this.field.select()
    // The first check of a picture reads all its names, so it comes before the first letter.
    setTimeout(() => !this.done && this.act.check(this.act.text), 60)
  }

  /** The picture is another one, so the headlines are too. */
  look() {
    this.takes.replaceChildren(
      ...this.act.list().map((text) =>
        el(
          'li',
          {},
          el(
            'button',
            {
              type: 'button',
              'aria-pressed': String(text === this.field.value),
              onclick: () => this.take(text),
            },
            text,
          ),
        ),
      ),
    )
    this.judge()
  }

  /** Close the field. With `keep`, the words in it are the headline. */
  end(keep: boolean) {
    if (this.done) return
    this.done = true
    clearTimeout(this.timer)
    this.box.removeEventListener('keydown', this.key)
    this.box.removeEventListener('focusout', this.left)
    this.sheet.remove()
    this.act.end(keep ? this.words : undefined)
  }

  private get words() {
    return this.field.value.replace(/\s+/g, ' ').trim()
  }

  private take(text: string) {
    this.field.value = text
    this.end(true)
    document.getElementById('headline-change')?.focus({ preventScroll: true })
  }

  private typed() {
    const { value } = this.field
    // The marks before the new letters are still correct.
    const old = this.behind.textContent!
    let same = 0
    while (same < value.length && value[same] === old[same]) same++
    this.claims = this.claims.filter((c) => c.at[1] <= same)
    this.paint()
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.judge(), 160)
  }

  private paint() {
    const { value } = this.field
    this.behind.replaceChildren(...marked(value, this.claims), '\u200b')
  }

  private judge() {
    const text = this.field.value
    const list = this.act.list()
    for (const b of this.takes.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.textContent === text))
    if (!text.trim() || list.includes(text)) {
      this.claims = []
      this.paint()
      this.said.hidden = true
      return
    }
    const checked = this.act.check(text)
    const { claims, verdict, corrected } = checked
    this.claims = claims
    this.paint()
    const wrong = claims.filter((c) => c.verdict === 'false')
    const open = claims.filter((c) => c.verdict === 'unknown')
    const put = (words: string) => {
      this.field.value = words
      this.typed()
      this.judge()
      this.field.focus()
    }
    /** A button that writes the correct words. */
    const take = (words: string, all: string) =>
      el('button', { type: 'button', class: 'instead', onclick: () => put(all) }, 'Write “' + words + '”')
    const lines =
      verdict === 'false'
        ? [
            // Two parts of one sentence can have the same reason.
            ...[...new Set(wrong.map((c) => c.because))].map((why) => el('p', {}, why)),
            ...(corrected
              ? [take(corrected, corrected)]
              : wrong.flatMap((c) =>
                  c.instead === undefined
                    ? []
                    : [take(c.instead, text.slice(0, c.at[0]) + c.instead + text.slice(c.at[1]))],
                )),
          ]
        : verdict === 'true'
          ? // A word such as `largest` can have two meanings, so a person must see which one is true.
            [...new Set(claims.map((c) => c.because))].slice(0, 2).map((why) => el('p', {}, why))
          : verdict === 'unknown'
            ? open.slice(0, 1).map((c) => c.because !== verdicts.unknown && el('p', {}, c.because))
            : []
    const news = verdict !== 'false' && text === this.act.text ? this.act.news() : undefined
    const sign = news ? 'look' : verdict
    this.said.hidden = false
    this.said.className = 'said ' + sign
    this.said.replaceChildren(
      icon(sign),
      news
        ? el('div', {}, el('b', {}, 'The data changed after you wrote this.'), el('p', {}, news))
        : el('div', {}, el('b', {}, verdicts[verdict]), ...lines),
    )
  }

  private readonly key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      this.end(false)
    } else if (e.key === 'Enter' && e.target === this.field && !e.isComposing) this.end(true)
    else return
    e.preventDefault()
    document.getElementById('headline-change')?.focus({ preventScroll: true })
  }
  /** A person who goes on with the picture keeps the words. */
  private readonly left = (e: FocusEvent) => {
    if (e.relatedTarget instanceof Node && this.box.contains(e.relatedTarget)) return
    // A click on a place without a focus, such as the panel itself, is not the end.
    setTimeout(() => {
      if (!this.box.contains(document.activeElement) && document.hasFocus())
        this.end(this.words !== this.act.text)
    })
  }
}

export const headline = (stage: Stage) => void new Heading(stage)
