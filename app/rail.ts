import { draw, families, overview, toSvg, views } from '@trohde/capviz'
import type { Atlas, Support, View } from '@trohde/capviz'
import { el, get, plural } from './dom.js'
import type { Guard } from './guard.js'

const idle: (f: () => void) => void =
  'requestIdleCallback' in window
    ? (f) => void requestIdleCallback(f, { timeout: 1500 })
    : (f) => void setTimeout(f, 40)

/** The list of views at the side, and the wall with all of them. The pictures are real drawings. */
export class Rail {
  private pictures = new Map<string, string>()
  private turn = 0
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
  }

  /** The views that can show this model, in their order. */
  get ready() {
    return this.support.filter((s) => s.ready).map((s) => s.view)
  }

  show(atlas: Atlas, dark: boolean, current: string) {
    this.support = overview(atlas)
    const turn = ++this.turn
    this.current = current
    this.list()
    // The pictures draw each view. After one that stopped the page, only the user opens another one.
    const queue = this.guard.careful ? [] : views.filter((_, i) => this.support[i].ready)
    // The current view and its neighbours come first.
    const at = views.findIndex((v) => v.id === current)
    queue.sort((a, b) => Math.abs(views.indexOf(a) - at) - Math.abs(views.indexOf(b) - at))
    const next = () => {
      if (turn !== this.turn) return
      const view = queue.shift()
      if (!view) return
      this.picture(atlas, view, dark)
      idle(next)
    }
    idle(next)
  }

  private picture(atlas: Atlas, view: View, dark: boolean) {
    this.guard.begin(view.id)
    const scene = draw(atlas, view, {
      width: 960,
      height: 600,
      legend: false,
      theme: dark ? 'dark' : 'light',
    })
    this.guard.end()
    const url = URL.createObjectURL(new Blob([toSvg(scene)], { type: 'image/svg+xml' }))
    const old = this.pictures.get(view.id)
    this.pictures.set(view.id, url)
    for (const img of document.querySelectorAll<HTMLImageElement>('img[data-view="' + view.id + '"]')) {
      img.src = url
      img.parentElement!.style.background = scene.ground
    }
    if (old) URL.revokeObjectURL(old)
  }

  mark(current: string) {
    this.current = current
    for (const b of document.querySelectorAll<HTMLElement>('#rail [data-open]')) {
      const on = b.dataset.open === current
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
  }

  showWall(on: boolean) {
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
