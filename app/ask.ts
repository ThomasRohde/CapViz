import { viewOf } from '@trohde/capviz'
import type { Atlas, Hit } from '@trohde/capviz'
import type { Asked, Headline, Look } from '@trohde/capviz/answers'
import { el, get, painted, plural } from './dom.js'
import { headline, promise, showRows } from './headline.js'
import { filtering } from './list.js'
import { rows } from './proof.js'
import { answers, orders } from './stage.js'
import type { Stage } from './stage.js'
import { ideas, load, Thinker } from './think.js'
import type { Message, Reply, Short } from './think.js'

/** One line below the question field. */
interface Row {
  /** The picture that it opens. */
  look?: Look
  /** The number that the question asks for. Its rows open at the side of the picture. */
  fact?: Headline
  /** Or the capability that it opens. */
  id?: string
  /** Or the words that a new deck is about. */
  deck?: string
  /** Open the list too. */
  where?: string
  element: HTMLElement
}

const picture = () => el('span', { class: 'ask-shot' })
const looks = ({ view, params, encode, focus, detail, where, asked }: Look): Look => ({
  view,
  ...(params && { params }),
  ...(encode && { encode }),
  ...(focus && { focus }),
  ...(detail !== undefined && { detail }),
  ...(where && { where }),
  ...(asked && { asked }),
})

/** The part of the model and the view: another one is no answer to the question in the field. */
const placeOf = ({ view, focus }: Look) => view + ' ' + (focus ?? '')

/** The words that a person sees in the empty field, for a wide, a narrow and a very narrow one. */
const hints: [least: number, text: string][] = [
  [215, 'Ask, or find a capability'],
  [105, 'Ask or find'],
  [0, 'Ask'],
]

/**
 * The question field in the bar. A person asks in own words, and gets the views that answer, with their answers. The
 * same field finds a capability by its name.
 */
class Asking {
  private readonly input: HTMLInputElement
  private readonly list = el('ul', { id: 'ask-list', role: 'listbox', 'aria-label': 'Answers' })
  private readonly told = el('div', { class: 'ask-told' })
  private readonly live = el('p', { class: 'hush', role: 'status' })
  private readonly panel: HTMLElement
  private readonly filter
  private rows: Row[] = []
  /** The capabilities whose names have the words of the question. */
  private names: Hit[] = []
  /** The words are a name or its beginning, so the names come before the answers. */
  private named = false
  private active = -1
  private turn = 0
  /** The question of the answers on the screen. While a person types, it is an older one. */
  private answered = ''
  /** The second question in the words of the person. The answers are not about it. */
  private rest: string | undefined
  /** A person pressed Enter before the answers were ready. */
  private eager = false
  private calm = false
  private timer = 0
  private send: ((m: Message) => void) | null = null
  private sent: unknown
  private links: string[] = []
  /** The picture that the last answer opened. The question goes when another one comes. */
  private opened = ''

  constructor(
    private readonly stage: Stage,
    place: HTMLElement,
  ) {
    this.input = el('input', {
      id: 'ask',
      type: 'text',
      role: 'combobox',
      autocomplete: 'off',
      enterkeyhint: 'go',
      placeholder: hints[0][1],
      'aria-label': 'Ask a question, or find a capability',
      'aria-expanded': 'false',
      'aria-controls': 'ask-list',
      'aria-autocomplete': 'list',
      oninput: () => this.typed(),
      onfocus: () => this.calm || this.open(),
      onclick: () => this.open(),
      onkeydown: (e: KeyboardEvent) => this.key(e),
      // A long question starts with its first word again.
      onblur: () => (this.input.scrollLeft = 0),
    })
    const wipe = el(
      'button',
      {
        type: 'button',
        class: 'wipe',
        'aria-label': 'Clear the question',
        onclick: () => {
          this.input.value = ''
          this.input.focus()
          this.open()
        },
      },
      '×',
    )
    this.panel = el('div', { class: 'ask-panel', id: 'ask-panel', hidden: true }, this.told, this.list)
    const box = el(
      'div',
      { class: 'ask-box' },
      el('div', { class: 'ask-field' }, this.input, wipe, el('kbd', { 'aria-hidden': 'true' }, '/')),
      this.panel,
      this.live,
    )
    place.append(box)
    this.filter = filtering(stage, place)
    // In a narrow window, a part of the words would say nothing.
    new ResizeObserver(() => {
      const wide = this.input.clientWidth
      this.input.placeholder = hints.find(([least]) => wide >= least)![1]
    }).observe(this.input)
    // The library for the questions starts when a person comes near.
    box.addEventListener('pointerenter', () => this.brain(), { once: true })
    // A press on the panel must not take the focus from the field.
    this.panel.addEventListener('pointerdown', (e) => e.preventDefault())
    this.panel.addEventListener('mousedown', (e) => e.preventDefault())
    this.list.addEventListener('click', (e) => {
      const at = this.rows.findIndex((r) => r.element.contains(e.target as Node))
      if (at >= 0) this.choose(at)
    })
    this.list.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return
      const at = this.rows.findIndex((r) => r.element.contains(e.target as Node))
      if (at >= 0 && at !== this.active) this.mark(at, false)
    })
    document.addEventListener('pointerdown', (e) => {
      if (!box.contains(e.target as Node)) this.close()
    })
    box.addEventListener('focusout', (e) => {
      if (!box.contains(e.relatedTarget as Node | null)) this.close()
    })
    addEventListener('keydown', (e) => {
      if (!['/', '?'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.target as HTMLElement).closest('input, select, textarea, dialog')) return
      e.preventDefault()
      this.input.focus()
      this.input.select()
    })
    stage.on(() => {
      if (this.opened && this.opened !== placeOf(this.stage.look)) {
        this.opened = ''
        if (document.activeElement !== this.input) this.input.value = ''
      }
    })
    // On a phone, the bar is too narrow for a question. The field gets a line of its own.
    const bar = document.querySelector('.bar')!
    const home = el('span', { hidden: true })
    place.before(home)
    const small = matchMedia('(max-width: 860px)')
    const move = () => (small.matches ? bar.after(place) : home.after(place))
    small.addEventListener('change', move)
    move()
  }

  // The worker ------------------------------------------------------------------------------------

  /** The worker finds the answers and draws them, so that the page stays quick with a large model. */
  private brain() {
    if (this.send) return
    // An answer needs its rows and its marks in the page too.
    void answers()
    const waiting: Message[] = []
    /** Some browsers and some pages do not permit a worker. Then the page does the work in idle moments. */
    const here = async () => {
      const queue: Message[] = [...waiting]
      this.send = (m) => void queue.push(m)
      const [base, library] = await load()
      const thinker = new Thinker(base, library, (r) => this.hear(r))
      this.send = (m) => thinker.hear(m)
      for (const m of queue) thinker.hear(m)
    }
    try {
      const worker = new Worker(new URL('./think.js', import.meta.url), { type: 'module' })
      let alive = false
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        alive = true
        this.hear(data)
      }
      worker.onerror = (e) => {
        if (alive) return
        e.preventDefault()
        worker.terminate()
        void here()
      }
      this.send = (m) => {
        if (!alive) waiting.push(m)
        worker.postMessage(m)
      }
    } catch {
      void here()
    }
  }

  private wish(question?: string) {
    this.brain()
    const { atlas, work, scene, dark } = this.stage
    if (this.sent !== atlas) {
      this.sent = atlas
      this.send!({ model: work.model, options: atlas.options })
    }
    // The same size as the picture on the screen gives the same level, and so the same numbers.
    const wide = scene && !matchMedia('(max-width: 860px)').matches
    const size = wide ? { width: scene.width, height: scene.height } : { width: 1000, height: 592 }
    this.send!({ turn: ++this.turn, question, size, dark })
  }

  private hear(reply: Reply) {
    if (reply.turn !== this.turn) return
    if (reply.kind === 'asked') this.answers(reply.asked, reply.list, reply.deck)
    else if (reply.kind === 'idea') this.idea(reply.at, reply)
    else if (reply.kind === 'done') this.end()
    else {
      const row = this.places.get(reply.at)
      if (!row) return
      if (reply.kind === 'headline') {
        const line = row.querySelector('.ask-line')!
        line.classList.remove('wait')
        line.textContent = reply.text || (row.dataset.question ?? '')
        this.speak()
      } else {
        const url = URL.createObjectURL(new Blob([reply.svg], { type: 'image/svg+xml' }))
        this.links.push(url)
        const shot = row.querySelector<HTMLElement>('.ask-shot')!
        shot.style.background = reply.ground
        shot.replaceChildren(el('img', { src: url, alt: '' }))
      }
    }
  }
  /** The row for each answer or idea of the worker. */
  private places = new Map<number, HTMLElement>()

  // The panel ---------------------------------------------------------------------------------------

  private open() {
    if (!this.panel.hidden) return
    const { panel } = this
    panel.hidden = false
    panel.style.marginLeft = ''
    // The panel is wider than the field, and it stays in the window.
    const { left, right } = panel.getBoundingClientRect()
    const off = right > innerWidth - 12 ? innerWidth - 12 - right : Math.max(0, 12 - left)
    if (off) panel.style.marginLeft = off + 'px'
    this.input.setAttribute('aria-expanded', 'true')
    this.ask()
  }
  private close() {
    if (this.panel.hidden) return
    this.panel.hidden = true
    this.eager = false
    clearTimeout(this.timer)
    this.turn++
    this.input.setAttribute('aria-expanded', 'false')
    this.input.removeAttribute('aria-activedescendant')
  }

  private typed() {
    this.eager = false
    this.list.setAttribute('aria-busy', 'true')
    if (this.panel.hidden) return this.open()
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.ask(), 110)
  }

  /** Ask the words in the field, or ask for ideas. */
  private ask() {
    const question = this.input.value.trim()
    this.list.setAttribute('aria-busy', 'true')
    this.names = this.stage.atlas.search(question, 60)
    this.named = this.names.length > 0 && (question.includes(' ') || begins(this.names[0].name, question))
    if (question) {
      // The page finds the names, so they come before the worker has the answers.
      if (this.named) {
        this.start()
        this.found()
        this.answered = question
        this.mark(0, false)
        this.speak()
        if (this.eager) return this.choose(0)
      }
      this.wish(question)
    } else {
      this.answered = ''
      this.start(el('p', {}, 'Questions that your data can answer'))
      this.wait(ideas)
      this.wish()
    }
  }

  /** Begin with an empty list. */
  private start(...told: (HTMLElement | false | undefined)[]) {
    for (const url of this.links) URL.revokeObjectURL(url)
    this.links = []
    this.rows = []
    this.places.clear()
    this.active = -1
    this.input.removeAttribute('aria-activedescendant')
    this.list.replaceChildren()
    this.told.replaceChildren(...told.filter((t) => t !== false && t !== undefined))
    this.panel.scrollTop = 0
  }

  /** Empty lines keep the place of the ideas that come. */
  private wait(count: number) {
    for (let i = 0; i < count; i++)
      this.list.append(
        el(
          'li',
          { class: 'ask-row soon', role: 'presentation' },
          picture(),
          el(
            'span',
            { class: 'ask-words' },
            el('b', { class: 'ask-line wait' }),
            el('span', { class: 'wait' }),
          ),
        ),
      )
  }

  private add(row: Row, instead?: Element | null) {
    row.element.id = 'ask-' + this.rows.length
    this.rows.push(row)
    if (instead) instead.replaceWith(row.element)
    else this.list.append(row.element)
  }

  /** A new deck about the question. */
  private offer(deck: string) {
    this.add({
      deck,
      element: el(
        'li',
        { class: 'ask-row found', role: 'option', 'aria-selected': 'false', 'data-deck': deck },
        el('span', { class: 'ask-shot ask-count', 'aria-hidden': 'true' }, el('i'), el('i'), el('i')),
        el(
          'span',
          { class: 'ask-words' },
          el('b', { class: 'ask-line' }, 'Make a deck: ' + deck),
          el('span', {}, 'About six slides with their headlines, as PowerPoint or as a page'),
        ),
      ),
    })
  }

  /** The number that the question asks for, with the first rows behind it. */
  private number(fact: Headline & { look?: Look }, question: string) {
    const look = looks({ view: 'map', ...fact.look, asked: question })
    const { how, columns, rows, more = 0 } = fact.proof
    const shown = rows.slice(0, 4)
    const left = rows.length - shown.length + more
    const value = (v: string | number | undefined) =>
      typeof v === 'number' ? v.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : (v ?? '')
    this.add({
      fact,
      look,
      element: el(
        'li',
        { class: 'ask-row fact', role: 'option', 'aria-selected': 'false' },
        el(
          'span',
          { class: 'ask-words' },
          el('b', { class: 'ask-line' }, fact.text),
          el('span', {}, how),
          shown.length > 0 &&
            el(
              'span',
              { class: 'ask-proof' },
              el('small', {}),
              el('small', {}, columns[0] ?? ''),
              ...shown.flatMap((r) => [el('span', {}, r.name), el('b', {}, value(r.values[0]))]),
            ),
          el('span', {}, left > 0 ? `Open all ${rows.length + more} rows` : 'Open the rows'),
        ),
      ),
    })
  }

  /** The capabilities with these words in their names. */
  private found() {
    const { names, named } = this
    const count = named ? 5 : 3
    for (const { id, name, path, level } of names.slice(0, count))
      this.add({
        id,
        element: el(
          'li',
          { class: 'ask-row name', role: 'option', 'aria-selected': 'false', 'data-find': id },
          el(
            'span',
            { class: 'ask-words' },
            el('b', { class: 'ask-line' }, name),
            el('span', {}, ['Level ' + level, path.join(' / ')].filter(Boolean).join(' · ')),
          ),
        ),
      })
    const more = names.length - count
    if (more > 0)
      this.list.append(
        el(
          'li',
          { class: 'ask-more', role: 'presentation' },
          `${more + count === 60 ? 'Many' : more} more ${more === 1 ? 'name has' : 'names have'} these words. Type more to find them.`,
        ),
      )
  }

  private idea(at: number, { idea }: Extract<Reply, { kind: 'idea' }>) {
    const element = el(
      'li',
      { class: 'ask-row', role: 'option', 'aria-selected': 'false' },
      picture(),
      el(
        'span',
        { class: 'ask-words' },
        el('b', { class: 'ask-line' }, idea.question),
        el('span', {}, idea.headline.text),
      ),
    )
    this.places.set(at, element)
    this.add({ look: looks(idea), element }, this.list.querySelector('.soon'))
  }

  /** The answers to the words of the person. */
  private answers(asked: Asked, list?: Short, deck?: string) {
    const { about, unknown, answers, together, lacks, fact } = asked
    this.answered = asked.question
    this.rest = asked.rest
    const words = [...new Set(about.filter((a) => !list || a.kind !== 'data').map((a) => a.text))]
    const { named } = this
    const nothing = !answers.length && !list && !fact && !this.names.length && !deck
    // A person can be at a name already.
    const at = named ? Math.max(0, this.active) : 0
    this.start(
      !!lacks && !named && el('p', { class: 'ask-lacks' }, lacks),
      words.length > 0 &&
        !named &&
        !deck &&
        !lacks &&
        el('p', {}, 'About ', ...words.flatMap((w, i) => [i > 0 && ', ', el('b', {}, w)])),
      // The words of an order, such as `make a deck`, are no words about the data.
      !!unknown?.length &&
        !named &&
        !deck &&
        el(
          'p',
          {},
          'CapViz does not know ',
          ...unknown.flatMap((w, i) => [
            i > 0 && (i === unknown.length - 1 ? ' and ' : ', '),
            el('b', {}, w),
          ]),
          nothing ? '.' : ', so the answers are not about ' + (unknown.length > 1 ? 'them.' : 'it.'),
        ),
      !!asked.rest &&
        !named &&
        !deck &&
        el(
          'p',
          {},
          'This answers only the first part. Ask the other part alone: ',
          el('b', {}, asked.rest),
        ),
      nothing &&
        el(
          'p',
          {},
          lacks
            ? 'Your data can answer these questions:'
            : 'No view answers this question. Try other words, or one of these questions that your data can answer.',
        ),
      // The line of a list is the complete answer, and the pictures below it show all capabilities.
      !!together?.length &&
        !list &&
        el(
          'p',
          {},
          `No single view shows all of this. The first ${together.length === 2 ? 'two' : 'three'} answer it together.`,
        ),
    )
    if (nothing) {
      this.eager = false
      this.wait(ideas)
      this.wish()
      return
    }
    if (deck) this.offer(deck)
    if (named) this.found()
    if (fact) this.number(fact, asked.question)
    // The map shows the marks best. So the line of the list opens it, and it is not an answer of its own.
    const map = list ? answers.findIndex((a) => a.view === 'map') : -1
    if (list) {
      const look = { ...(answers[map] ?? { view: 'map' }), where: asked.where }
      const count = plural(list.count, 'capability', 'capabilities')
      this.add({
        look: looks(look),
        where: asked.where,
        element: el(
          'li',
          { class: 'ask-row found', role: 'option', 'aria-selected': 'false' },
          el(
            'span',
            { class: 'ask-shot ask-count', 'aria-hidden': 'true' },
            list.count.toLocaleString('en-GB'),
          ),
          el(
            'span',
            { class: 'ask-words' },
            el('b', { class: 'ask-line' }, `${count}: ${list.filter.says}`),
            el('span', {}, list.help ?? 'The list, and the marks on the map'),
          ),
        ),
      })
    }
    const heading = (text: string) =>
      this.list.append(el('li', { class: 'ask-more ask-heading', role: 'presentation' }, text))
    if (answers.length && lacks && !named) heading('Near to your question')
    else if (list && answers.some((_, i) => i !== map)) heading('Pictures of all capabilities')
    else if (answers.length && fact) heading('Pictures that tell more')
    for (const [at, a] of answers.entries()) {
      // The first line opens this view with the marks and the list.
      if (at === map) continue
      const { title } = viewOf(a.view)
      const element = el(
        'li',
        {
          class: 'ask-row' + (a.ready ? '' : ' locked'),
          role: 'option',
          'aria-selected': 'false',
          'data-view': a.view,
          'data-question': a.question,
        },
        picture(),
        el(
          'span',
          { class: 'ask-words' },
          el('b', { class: 'ask-line' + (a.ready ? ' wait' : '') }, !a.ready && a.question),
          el('span', {}, a.ready ? `${title}: ${a.question}` : title),
          a.doubts.length > 0 && el('span', { class: 'doubt' }, 'Take care: ' + a.doubts.join('; ') + '.'),
          !a.ready &&
            el(
              'span',
              { class: 'doubt' },
              'Your model does not have this data. ' + a.missing.map((m) => m.hint).join(' '),
            ),
        ),
      )
      this.places.set(at, element)
      this.add({ look: looks(a), element })
    }
    if (!named) this.found()
    // The data does not answer, so no line is ready to open: the person must see that first.
    const near = !!lacks && !named && !fact && !list && !deck
    this.mark(near ? -1 : at, false)
    this.speak()
    if (near) this.eager = false
    if (this.eager && asked.question === this.input.value.trim()) this.choose(0)
  }

  /** All ideas or all answers are here. */
  private end() {
    this.list.removeAttribute('aria-busy')
    for (const e of this.list.querySelectorAll('.soon')) e.remove()
    if (!this.rows.length && !this.input.value.trim())
      this.told.replaceChildren(
        el(
          'p',
          {},
          'This model has names only. Add a column, such as maturity or cost, and CapViz can answer questions about it.',
        ),
      )
  }

  private speak() {
    const first = this.rows[0]?.element.querySelector('.ask-words')
    const lacks = this.told.querySelector('.ask-lacks')?.textContent
    this.live.textContent = !this.input.value.trim()
      ? ''
      : lacks
        ? `${lacks} ${plural(this.rows.length, 'answer')} near to your question.`
        : `${plural(this.rows.length, 'answer')}. ${first?.firstElementChild?.textContent ?? ''}`
  }

  private mark(at: number, scroll = true) {
    this.rows[this.active]?.element.setAttribute('aria-selected', 'false')
    this.active = at
    const row = this.rows[at]?.element
    if (!row) return this.input.removeAttribute('aria-activedescendant')
    row.setAttribute('aria-selected', 'true')
    this.input.setAttribute('aria-activedescendant', row.id)
    if (scroll) row.scrollIntoView({ block: 'nearest' })
  }

  private key(e: KeyboardEvent) {
    if (e.isComposing) return
    const { rows, input } = this
    // The key that goes to this field is not a part of the new question.
    if (e.key === '/' && input.selectionStart === 0 && input.selectionEnd === input.value.length)
      return e.preventDefault()
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (this.panel.hidden) return this.open()
      if (!rows.length) return
      const next = this.active + (e.key === 'ArrowDown' ? 1 : -1)
      this.mark((next + rows.length) % rows.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const words = this.input.value.trim()
      if (this.panel.hidden) return this.open()
      if (words && words !== this.answered) {
        clearTimeout(this.timer)
        this.eager = true
        this.ask()
      } else if (this.active >= 0) this.choose(this.active)
    } else if (e.key === 'Escape') {
      if (!this.panel.hidden) this.close()
      else if (this.input.value) this.input.value = ''
      else this.input.blur()
    }
  }

  private async choose(at: number) {
    const row = this.rows[at]
    if (!row) return
    const { look, where, id, deck, fact } = row
    const { stage } = this
    const words = this.input.value.trim()
    const { rest } = this
    const asked = words && words === this.answered ? { question: words, ...(rest && { rest }) } : undefined
    this.close()
    this.input.blur()
    // The list goes away at once, and then the picture comes.
    await painted()
    if (id) {
      this.input.value = ''
      stage.select(id)
      // The keys of the picture work at once, for example Backspace to go up.
      document.querySelector<HTMLElement>('#stage-a [tabindex="0"]')?.focus({ preventScroll: true })
    }
    if (deck) {
      this.input.value = ''
      orders.deck?.(deck)
    }
    if (!look) return
    this.opened = placeOf(look)
    // The answer that a person chose stays the headline, also when the picture has marks.
    const { question } = row.element.dataset
    if (fact) promise(fact.text, false, rest ? asked : undefined)
    else if (question)
      promise(row.element.querySelector('.ask-line')!.textContent!, false, where ? undefined : asked)
    // The list takes a part of the width, so the picture has its new size from the beginning.
    if (where || fact) {
      document.body.classList.add('with-rows')
      rows(stage).opener(() => {
        // The answers stay closed until the person asks again.
        this.calm = true
        this.input.focus({ preventScroll: true })
        // The next key begins a new question.
        this.input.select()
        this.calm = false
      })
    }
    if (where) this.filter.expect()
    stage.show(look)
    if (fact) return showRows()
    // The next Tab goes to the rows behind the answer, and a screen reader says the answer.
    if (!where) document.querySelector<HTMLElement>('.headline')!.focus({ preventScroll: true })
  }
}

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
const begins = (name: string, words: string) => plain(name).startsWith(plain(words))

/** The question field in the bar, the headline above the view, and the list of a filter. */
export function questions(stage: Stage) {
  headline(stage)
  new Asking(stage, get('ask-place'))
}
