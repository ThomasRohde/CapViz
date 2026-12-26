import { slideSize } from '@trohde/capviz'
import type { Mounted } from '@trohde/capviz'
import type { DeckSlide } from '@trohde/capviz/answers'
import { isWide, live, shrink } from './deck.js'
import { el, toast } from './dom.js'
import { quiet } from './slides.js'
import type { Shown, Slides } from './slides.js'
import { answers } from './stage.js'
import type { Stage } from './stage.js'

type Cover = NonNullable<Awaited<ReturnType<Awaited<ReturnType<typeof answers>>['deckScenes']>>['cover']>
interface Page {
  kind: 'cover' | 'list' | 'slide'
  slide?: DeckSlide
  shown?: Shown
}

/** How many capabilities one square stands for, so that the highest column has at most 18 squares. */
function squares({ blocks = [] }: Cover) {
  const most = Math.max(1, ...blocks.map((b) => b.count))
  const each =
    [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((n) => most / n <= 18) ?? Math.ceil(most / 18)
  return { each, columns: blocks.map((b) => ({ ...b, squares: Math.max(1, Math.round(b.count / each)) })) }
}

/**
 * The show of the deck: the title, the page with all headlines, and one page for each slide. All slides use one live
 * view, so each capability moves from its place in one picture to its place in the next one.
 */
export function show(stage: Stage, slides: Slides) {
  if (!slides.deck || document.getElementById('show')) return
  const deck = slides.deck
  const before = document.activeElement as HTMLElement | null
  let pages: Page[] = [{ kind: 'cover' }]
  let at = 0
  let view: Mounted | null = null
  let ready = false
  let rest = 0

  const button = (label: string, text: string, f: () => void) =>
    el(
      'button',
      {
        type: 'button',
        'aria-label': label,
        title: label,
        onclick: (e: Event) => {
          e.stopPropagation()
          f()
        },
      },
      text,
    )
  const label = el('p', { class: 'show-label' })
  const headline = el('h1', {})
  const texts = el('div', { class: 'show-texts' })
  const picture = el('div', { class: 'show-view' })
  const cover = el('div', { class: 'show-cover on' })
  const list = el('div', { class: 'show-answers' })
  const page = el('div', { class: 'show-page' }, el('header', {}, label, headline), picture, texts)
  const place = el('span', { class: 'show-place' })
  const line = el('i', {})
  const notes = el('div', { class: 'show-notes', hidden: true, 'aria-label': 'Notes for the speaker' })
  const talk = button('Notes for the speaker (P)', 'Notes', () => note())
  const tools = el(
    'div',
    { class: 'show-tools' },
    button('Back', '←', () => go(at - 1)),
    place,
    button('Next', '→', () => go(at + 1)),
    talk,
    button('End the show (Escape)', 'End', () => end()),
  )
  const heard = el('p', { class: 'hush', role: 'status' })
  const screen = el(
    'div',
    { class: 'show-screen' },
    cover,
    list,
    page,
    el('div', { class: 'show-line' }, line),
  )
  const box = el(
    'div',
    {
      id: 'show',
      class: 'deck-show',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': deck.title,
      tabindex: -1,
    },
    screen,
    notes,
    tools,
    heard,
  )

  // The pages -------------------------------------------------------------------------------------

  function first(c: Cover) {
    const { each, columns } = squares(c)
    cover.replaceChildren(
      el(
        'div',
        { class: 'show-title' },
        // A long title takes smaller letters.
        el('h1', { class: c.title.length > 48 && 'long' }, c.title),
        c.subtitle && el('p', {}, c.subtitle),
        el('small', { class: 'show-wait' }),
      ),
      el(
        'div',
        { class: 'show-blocks', 'aria-hidden': 'true' },
        el(
          'div',
          {},
          ...columns.map((b, i) => el('span', { style: `--n: ${b.squares}; --c: ${b.color}; --i: ${i}` })),
        ),
        columns.length > 0 &&
          el(
            'small',
            {},
            `Each square is ${each === 1 ? 'one capability' : each.toLocaleString('en-GB') + ' capabilities'}. Each colour is a ${c.block ?? 'domain'}.`,
          ),
      ),
      c.note ? el('small', { class: 'show-note' }, c.note) : '',
    )
  }
  /** A button that opens a page of the show. */
  const openAt = (i: number) => ({
    type: 'button',
    onclick: (e: Event) => {
      e.stopPropagation()
      go(i)
    },
  })
  function answersPage(answer: string | undefined) {
    const every = pages.flatMap((p, i) => (p.slide ? [{ p, i }] : []))
    // When one slide says it with the same words, the sentence is the button of this slide, and it is not there two times.
    const same = every.find(({ p }) => p.shown!.title === answer)
    const all = every.filter((a) => a !== same)
    list.style.setProperty('--n', String(all.length))
    list.style.setProperty('--room', answer ? '33.5' : '42')
    list.style.setProperty('--long', String(Math.max(60, ...all.map(({ p }) => p.shown!.title.length))))
    list.replaceChildren(
      el('p', { class: 'show-label' }, deck.title),
      el('h1', {}, 'The answer on one page'),
      (answer &&
        el(
          same ? 'button' : 'p',
          { class: answer.length > 130 ? 'show-answer long' : 'show-answer', ...(same && openAt(same.i)) },
          answer,
        )) ||
        '',
      el(
        'ol',
        {},
        ...all.map(({ p, i }) =>
          el(
            'li',
            {},
            el(
              'button',
              openAt(i),
              el('b', {}, p.shown!.title),
              // With many slides, the questions would be too small to read from a chair.
              all.length > 10 ? '' : el('small', {}, p.shown!.scene!.question),
            ),
          ),
        ),
      ),
    )
  }

  /** The texts of the last slide go away first, then the new ones come. The picture moves in the meantime. */
  function words(shown: Shown) {
    const put = () => {
      label.textContent = shown.scene!.question
      headline.textContent = shown.title
      // A long headline takes smaller letters, and not a third line.
      headline.classList.toggle('long', shown.title.length > 78)
      texts.replaceChildren(...shown.texts.map((t) => el('p', {}, t)))
      page.classList.toggle('alone', !shown.texts.length)
      page.classList.toggle('wide', isWide(shown.scene!) && shown.texts.length > 0)
      shrink(texts, 1.55, '0px', () => texts.offsetHeight > picture.offsetHeight)
      page.classList.remove('out')
    }
    clearTimeout(rest)
    if (quiet() || !headline.textContent) return put()
    page.classList.add('out')
    rest = window.setTimeout(put, 220)
  }

  function go(to: number) {
    // During the preparation there is only the title.
    if (to < 0 || (to >= pages.length && !ready)) return
    if (to >= pages.length) return void (at === pages.length - 1 && blink())
    const old = pages[at]
    at = to
    const now = pages[at]
    for (const [kind, e] of [
      ['cover', cover],
      ['list', list],
      ['slide', page],
    ] as const)
      e.classList.toggle('on', kind === now.kind)
    const scene = now.shown?.scene
    if (now.slide && scene) {
      words(now.shown!)
      // The first picture comes in with its page. The others move.
      const motion = old.kind === 'slide' || old === now ? 1200 : 0
      view = live(picture, view, stage, now.slide, now.shown!, motion)
    }
    box.dataset.kind = now.kind
    box.style.setProperty('--ground', now.kind === 'cover' ? '' : (scene?.ground ?? ''))
    box.style.setProperty('--ink', now.kind === 'cover' ? '' : (scene?.ink ?? ''))
    // The first page and the list have no number of a slide, so the count is that of the pages of the show.
    place.textContent = `${at + 1} / ${pages.length}`
    line.style.width = (100 * at) / Math.max(1, pages.length - 1) + '%'
    // The words of the person come first, and they are larger than the notes of CapViz.
    const own = now.slide?.notes?.trim() ? now.slide.notes.trim().split('\n').length : 0
    const said = now.shown?.notes.split('\n') ?? [
      now.kind === 'cover' ? 'The first page.' : 'Each sentence has its own page. Select one to go there.',
    ]
    notes.replaceChildren(...said.map((t, i) => el('p', { class: i < own && 'own' }, t)))
    notes.scrollTop = 0
    heard.textContent = now.shown?.title ?? (now.kind === 'cover' ? deck.title : 'The answer on one page')
  }
  /** The last page: tell that there is no next one. */
  function blink() {
    tools.classList.add('end')
    awake()
    setTimeout(() => tools.classList.remove('end'), 900)
  }
  function note() {
    notes.hidden = !notes.hidden
    box.classList.toggle('talks', !notes.hidden)
    talk.setAttribute('aria-pressed', String(!notes.hidden))
  }

  // Keys, pointer and end ---------------------------------------------------------------------------

  const stop = new AbortController()
  const { signal } = stop
  let sleep = 0
  /** The pointer and the buttons go away when nobody uses them. */
  function awake() {
    box.classList.remove('still')
    clearTimeout(sleep)
    sleep = window.setTimeout(() => box.classList.add('still'), 2600)
  }
  function end() {
    if (stop.signal.aborted) return
    stop.abort()
    clearTimeout(sleep)
    clearTimeout(rest)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    view?.destroy()
    box.remove()
    document.body.classList.remove('showing')
    before?.focus?.({ preventScroll: true })
  }
  addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const on = (e.target as HTMLElement).closest('#show button')
      const next =
        ['ArrowRight', 'ArrowDown', 'PageDown'].includes(e.key) || (!on && [' ', 'Enter'].includes(e.key))
      if (next) go(at + 1)
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) go(at - 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(pages.length - 1)
      else if (e.key.toLowerCase() === 'p') note()
      else if (e.key === 'Escape') end()
      // The Tab key stays inside the show.
      else if (e.key === 'Tab') return trap(e)
      else return e.stopPropagation()
      e.preventDefault()
      e.stopPropagation()
    },
    { signal, capture: true },
  )
  function trap(e: KeyboardEvent) {
    e.stopPropagation()
    awake()
    const all = [...box.querySelectorAll<HTMLElement>('button')].filter((b) => b.offsetParent)
    const i = all.indexOf(document.activeElement as HTMLElement)
    const to = all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]
    e.preventDefault()
    to?.focus()
  }
  let press: { x: number; y: number } | null = null
  let swiped = false
  box.addEventListener('pointerdown', (e) => {
    press = { x: e.clientX, y: e.clientY }
    swiped = false
  })
  box.addEventListener('pointerup', (e) => {
    const x = press ? e.clientX - press.x : 0
    if (
      e.pointerType !== 'mouse' &&
      Math.abs(x) > 40 &&
      Math.abs(x) > 1.5 * Math.abs(e.clientY - press!.y)
    ) {
      swiped = true
      go(at + (x < 0 ? 1 : -1))
    }
    press = null
  })
  screen.addEventListener(
    'click',
    (e) => {
      if ((e.target as HTMLElement).closest('button')) return
      // A click goes on, so it does not select a capability in the picture.
      e.stopPropagation()
      if (!swiped) go(at + 1)
    },
    { capture: true },
  )
  box.addEventListener('pointermove', awake)
  let full = false
  document.addEventListener(
    'fullscreenchange',
    () => {
      // The browser takes the Escape key for itself, so the end of the full screen is the end of the show.
      if (full && !document.fullscreenElement) end()
      full = !!document.fullscreenElement
    },
    { signal },
  )

  // Start -----------------------------------------------------------------------------------------

  first({ title: deck.title, ...(deck.subtitle && { subtitle: deck.subtitle }) })
  document.body.append(box)
  document.body.classList.add('showing')
  box.focus({ preventScroll: true })
  // A browser can refuse the full screen. Then the show fills the window.
  void box.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined)
  awake()
  go(0)

  void (async () => {
    const { deckAnswer, deckScenes } = await answers()
    // The cover does not need the pictures, so it comes first.
    const { cover: c } = await deckScenes({ ...deck, slides: [] }, stage.atlas, { theme: slides.theme })
    if (c && !signal.aborted) first(c)
    const wait = cover.querySelector('.show-wait')!
    const made: Page[] = []
    for (const [i, slide] of deck.slides.entries()) {
      // A deck that Atlas showed before is ready at once, and then a message would only flash.
      if (i) wait.textContent = `Atlas prepares the pictures, ${i} of ${deck.slides.length}`
      const shown = await slides.shown(slide)
      if (signal.aborted) return
      if (shown.scene) made.push({ kind: 'slide', slide, shown })
      await new Promise((done) => setTimeout(done))
    }
    wait.textContent = ''
    if (!made.length) {
      end()
      return toast('The model has the data for no slide of this deck')
    }
    pages = [{ kind: 'cover' }, ...(made.length > 1 ? [{ kind: 'list' as const }] : []), ...made]
    ready = true
    // The answer comes from the titles of the slides that the show has.
    const told = made.map(({ slide, shown }) => ({ ...slide!, headline: shown!.title }))
    answersPage(deckAnswer({ ...deck, slides: told }, stage.atlas, { ...slideSize, theme: slides.theme }))
    go(at)
  })().catch((error: unknown) => {
    end()
    toast(error instanceof Error ? error.message : String(error))
  })
}
