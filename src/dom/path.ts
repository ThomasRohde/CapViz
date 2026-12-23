import type { Atlas } from '../model/atlas.js'

export interface PathState {
  atlas: Atlas
  /** The capability that the host opened itself. The path begins there. */
  root: string | null
  /** The name of the selected capability, when there is something to open in it. */
  inside: { id: string; name: string; count: number } | null
}

const number = (v: number) => v.toLocaleString('en-GB')

/** Where a reader is in a large model: the opened capabilities, the levels, and the way back. */
export class Path {
  readonly element = document.createElement('nav')
  private readonly crumbs = document.createElement('ol')
  private readonly says = document.createElement('span')
  private readonly less = document.createElement('button')
  private readonly more = document.createElement('button')
  private readonly enter = document.createElement('button')
  private level = 1
  private inside: string | null = null
  private key = ''

  constructor(
    private readonly open: (id: string | null) => void,
    private readonly detail: (level: number) => void,
  ) {
    const { element, crumbs, says, less, more, enter } = this
    element.className = 'cv-path'
    element.setAttribute('aria-label', 'Your place in the model')
    element.hidden = true
    says.className = 'cv-says'
    enter.className = 'cv-enter'
    for (const b of [less, more, enter]) b.type = 'button'
    less.textContent = '−'
    more.textContent = '+'
    less.className = more.className = 'cv-step'
    less.title = 'Show one level less'
    more.title = 'Show one level more'
    less.setAttribute('aria-label', less.title)
    more.setAttribute('aria-label', more.title)
    less.addEventListener('click', () => this.detail(this.level - 1))
    more.addEventListener('click', () => this.detail(this.level + 1))
    enter.addEventListener('click', () => this.inside && this.open(this.inside))
    element.append(crumbs, enter, says, less, more)
  }

  show({ atlas, root, inside }: PathState) {
    const { trail, levels } = atlas
    const from = trail.findIndex((t) => t.id === root) + 1
    const shown = trail.slice(from)
    this.level = Math.min(atlas.options.level ?? levels.length, levels.length)
    this.inside = inside?.id ?? null
    this.enter.hidden = !inside
    this.enter.textContent = inside ? 'Open ' + inside.name : ''
    this.enter.title = inside ? number(inside.count) + ' capabilities inside' : ''
    const count = levels[this.level - 1]
    const first = trail.length + 1,
      last = trail.length + this.level
    this.says.textContent =
      (first === last ? 'Level ' + first : 'Levels ' + first + ' to ' + last) +
      ' of ' +
      (trail.length + levels.length) +
      '. ' +
      (count === atlas.total ? number(count) : number(count) + ' of ' + number(atlas.total)) +
      ' capabilities'
    this.less.disabled = this.level <= 1
    this.more.disabled = this.level >= levels.length
    // The buttons stay the same elements when the path is the same, so that the focus stays on them.
    const key = JSON.stringify([root, shown])
    if (key === this.key) return
    this.key = key
    const top = from ? trail[from - 1].name : atlas.full.name
    const items = [{ id: root, name: top }, ...shown]
    this.crumbs.replaceChildren(
      ...items.map((it, i) => {
        const li = document.createElement('li')
        const here = i === items.length - 1
        const e = document.createElement(here ? 'strong' : 'button')
        e.textContent = it.name
        if (here) e.setAttribute('aria-current', 'location')
        else {
          e.setAttribute('type', 'button')
          e.addEventListener('click', () => this.open(it.id))
        }
        li.append(e)
        return li
      }),
    )
    this.crumbs.scrollLeft = 1e6
  }
}
