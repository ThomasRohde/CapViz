import * as base from '@trohde/capviz'
import { families, overview, views } from '@trohde/capviz'
import type { Atlas, Support, View } from '@trohde/capviz'
import { el, get, plural } from './dom.js'
import { small } from './pictures.js'
import type { Order, Picture } from './pictures.js'
import type { Guard } from './guard.js'

const idle: (f: () => void) => void =
  'requestIdleCallback' in window
    ? (f) => void requestIdleCallback(f, { timeout: 1500 })
    : (f) => void setTimeout(f, 40)

/** Above this number of capabilities, one picture can stop the page for a moment that a person feels. */
const large = 500

/** The list of views at the side, and the wall with all of them. The pictures are real drawings. */
export class Rail {
  private pictures = new Map<string, string>()
  private draw: (view: View) => void = () => undefined
  /** The views whose picture is not there, or is a picture of older data. */
  private old = new Set<string>()
  /** The views with a card on the screen, or near it: in the list, and on the wall. */
  private readonly near = [new Set<string>(), new Set<string>()]
  private waits = false
  private turn = 0
  private worker: Worker | null | undefined
  private again: () => void = () => undefined
  /** The time of the last key. */
  private typed = -Infinity
  private readonly watch: readonly IntersectionObserver[]
  private support: Support[] = []
  private current = ''
  private readonly wall = get('wall')

  constructor(
    private readonly open: (view: string) => void,
    private readonly guard: Guard,
  ) {
    get('wall-open').addEventListener('click', () => this.showWall(this.wall.hidden))
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.wall.hidden) this.showWall(false)
    })
    addEventListener('keydown', () => (this.typed = performance.now()), { capture: true })
    get('rail').addEventListener('keydown', (e) => this.key(e))
    this.watch = [get('rail'), this.wall].map(
      (root, i) =>
        new IntersectionObserver(
          (list) => {
            for (const { target, isIntersecting } of list) {
              const id = (target as HTMLElement).dataset.open!
              if (isIntersecting) this.near[i].add(id)
              else this.near[i].delete(id)
            }
            this.soon()
          },
          { root, rootMargin: '500px' },
        ),
    )
  }

  /** The views that can show this model, in their order. */
  get ready() {
    return this.support.filter((s) => s.ready).map((s) => s.view)
  }

  show(atlas: Atlas, dark: boolean, current: string) {
    this.again = () => this.show(atlas, dark, this.current)
    this.support = overview(atlas)
    this.current = current
    this.turn++
    const painter = atlas.full.total > large ? this.painter() : null
    if (painter) {
      const { input: model, options } = atlas
      painter.postMessage({ model, options, dark, turn: this.turn } satisfies Order)
      this.draw = (view) => painter.postMessage({ view: view.id } satisfies Order)
    } else
      this.draw = (view) => {
        // The pictures draw each view. After one that stopped the page, only the user opens another one.
        if (this.guard.careful) return
        this.guard.begin(view.id)
        const picture = small(base, atlas, view.id, dark)
        this.guard.end()
        this.put(picture)
      }
    this.old = new Set(this.ready)
    this.list()
    this.soon()
  }

  /** Draw the next picture that a person can see, when the page has nothing else to do. */
  private soon(wait = 0) {
    if (this.waits) return
    this.waits = true
    const next = () => {
      this.waits = false
      // A picture of a large model takes some time, and the keys must not wait for it.
      const rest = 700 - (performance.now() - this.typed)
      if (rest > 0) return this.soon(rest)
      const at = views.findIndex((v) => v.id === this.current)
      const far = (v: View) => Math.abs(views.indexOf(v) - at)
      const [view] = views
        .filter((v) => this.old.has(v.id) && this.near.some((n) => n.has(v.id)))
        .sort((a, b) => far(a) - far(b))
      if (!view) return
      this.old.delete(view.id)
      this.draw(view)
      this.soon()
    }
    if (wait) setTimeout(() => idle(next), wait)
    else idle(next)
  }

  /** A worker draws the pictures of a large model. Null where the browser does not permit one. */
  private painter(): Worker | null {
    if (this.worker !== undefined) return this.worker
    try {
      this.worker = new Worker(new URL('./pictures.js', import.meta.url), { type: 'module' })
      this.worker.onmessage = ({ data }: MessageEvent<Picture>) => data.turn === this.turn && this.put(data)
      this.worker.onerror = () => {
        // The pictures that are missing come from the page then.
        this.worker?.terminate()
        this.worker = null
        this.again()
      }
    } catch {
      this.worker = null
    }
    return this.worker
  }

  private put({ view, svg, ground }: Omit<Picture, 'turn'>) {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const old = this.pictures.get(view)
    this.pictures.set(view, url)
    for (const img of document.querySelectorAll<HTMLImageElement>('img[data-view="' + view + '"]')) {
      img.src = url
      img.parentElement!.style.background = ground
    }
    if (old) URL.revokeObjectURL(old)
  }

  private readonly cards = () => [...get('rail').querySelectorAll<HTMLElement>('[data-open]')]

  /** The list is one stop of the keyboard, because 49 stops are a wall before the page. The arrow keys go inside it. */
  private key(e: KeyboardEvent) {
    const cards = this.cards()
    const at = cards.indexOf(document.activeElement as HTMLElement)
    const to = {
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: cards.length - 1,
    }[e.key]
    if (to === undefined || at < 0 || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const next = cards[(to + cards.length) % cards.length]
    for (const c of cards) c.tabIndex = c === next ? 0 : -1
    next.focus()
  }

  mark(current: string) {
    this.current = current
    for (const b of this.cards()) {
      const on = b.dataset.open === current
      b.tabIndex = on ? 0 : -1
      if (on) {
        b.setAttribute('aria-current', 'true')
        const list = get('rail')
        const r = b.getBoundingClientRect(),
          box = list.getBoundingClientRect()
        const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches
        list.scrollBy({
          top: r.top + r.height / 2 - box.top - box.height / 2,
          left: r.left + r.width / 2 - box.left - box.width / 2,
          behavior: quiet ? 'auto' : 'smooth',
        })
      } else b.removeAttribute('aria-current')
    }
  }

  /** Look which cards of this place are near the screen. */
  private look(place: 0 | 1) {
    this.watch[place].disconnect()
    this.near[place].clear()
    for (const card of [get('rail'), this.wall][place].querySelectorAll('[data-open]'))
      this.watch[place].observe(card)
  }

  private card(view: View, large: boolean) {
    const s = this.support.find((x) => x.view === view.id)!
    const src = this.pictures.get(view.id)
    return el(
      'button',
      {
        type: 'button',
        class: 'card' + (s.ready ? '' : ' locked'),
        'data-open': view.id,
        onclick: () => {
          this.showWall(false)
          this.open(view.id)
        },
      },
      el('span', { class: 'shot' }, s.ready && el('img', { 'data-view': view.id, alt: '', src })),
      el('strong', {}, view.title),
      large && el('span', { class: 'say' }, view.question),
      !s.ready &&
        el(
          'span',
          { class: 'lack' },
          s.missing.every((m) => m.elsewhere)
            ? s.missing.map((m) => m.hint).join(' ')
            : 'Needs: ' + s.missing.map((m) => m.label.toLowerCase()).join(', '),
        ),
    )
  }

  private list() {
    get('rail').replaceChildren(
      ...(Object.keys(families) as (keyof typeof families)[]).flatMap((f) => [
        el('h2', {}, families[f]),
        ...views.filter((v) => v.family === f).map((v) => this.card(v, false)),
      ]),
    )
    this.mark(this.current)
    this.look(0)
    if (!this.wall.hidden) this.fillWall()
  }

  private fillWall() {
    const ready = this.ready.length
    this.wall.replaceChildren(
      el(
        'div',
        { class: 'wall-head' },
        el('h2', {}, 'One model. ' + plural(ready, 'question') + '.'),
        el('button', { type: 'button', onclick: () => this.showWall(false) }, 'Close'),
      ),
      ...(Object.keys(families) as (keyof typeof families)[]).map((f) =>
        el(
          'section',
          {},
          el('h3', {}, families[f]),
          el(
            'div',
            { class: 'wall-row' },
            ...views.filter((v) => v.family === f).map((v) => this.card(v, true)),
          ),
        ),
      ),
    )
    this.look(1)
  }

  showWall(on: boolean) {
    if (on === !this.wall.hidden) return
    this.wall.hidden = !on
    get('wall-open').setAttribute('aria-expanded', String(on))
    if (on) {
      this.fillWall()
      this.wall
        .querySelector<HTMLElement>('[data-open="' + this.current + '"]')
        ?.focus({ preventScroll: true })
      this.wall.scrollTop = 0
    } else get('wall-open').focus({ preventScroll: true })
  }
}
