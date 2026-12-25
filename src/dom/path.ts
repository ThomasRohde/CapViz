import type { Atlas } from '../model/atlas.js'
import { allLevels, isDeep, levelsOf, modelCount, shownCount } from '../model/count.js'
import { count } from '../views/view.js'

export interface PathState {
  atlas: Atlas
  /** The deepest level that the view can draw. */
  last: number
  /** For a view with a sheet: how far the reader is in, from 0 to 1. Else `null`. */
  zoom: number | null
  /** The capability that the host opened itself. The path begins there. */
  root: string | null
  /** The name of the selected capability, when there is something to open in it. */
  inside: { id: string; name: string; count: number } | null
}

const number = (v: number) => v.toLocaleString('en-GB')

/**
 * What the reader sees, and how much there is. The words are those of the views: "90 capabilities at level 2 of 5.
 * 3,073 on all levels."
 */
function saying(atlas: Atlas, zoom: number | null): [string, string] {
  const { shown, last } = levelsOf(atlas)
  const all = modelCount(atlas)
  // A sheet has all levels, and the reader sees more of them with each step of the zoom.
  if (zoom !== null) return [all.replace(/, .*/, ''), '']
  if (shown === last && !isDeep(atlas)) return [all, '']
  const rest = isDeep(atlas)
    ? number(atlas.total) + ' on all levels'
    : number(allLevels(atlas).leaves.length) + ' at the lowest level'
  return [shownCount(atlas) + (shown < last ? ' of ' + last : ''), '. ' + rest + '.']
}

/** Where a reader is in a large model: the opened capabilities, the levels, and the way back. */
export class Path {
  readonly element = document.createElement('nav')
  private readonly crumbs = document.createElement('ol')
  private readonly says = document.createElement('span')
  private readonly less = document.createElement('button')
  private readonly more = document.createElement('button')
  private readonly enter = document.createElement('button')
  private level: number | null = 1
  private inside: string | null = null
  private key = ''

  constructor(
    private readonly open: (id: string | null) => void,
    private readonly detail: (level: number) => void,
    private readonly closer: (step: 1 | -1) => void,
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
    const step = (by: 1 | -1) => () =>
      this.level === null ? this.closer(by) : this.detail(this.level + by)
    less.addEventListener('click', step(-1))
    more.addEventListener('click', step(1))
    enter.addEventListener('click', () => this.inside && this.open(this.inside))
    const row = document.createElement('div')
    row.append(crumbs, enter, says, less, more)
    element.append(row)
  }

  /** The number of capabilities and their level, in words. */
  get text() {
    return this.says.textContent ?? ''
  }

  show({ atlas, last: deepest, zoom, root, inside }: PathState) {
    const { trail, levels } = atlas
    const from = trail.findIndex((t) => t.id === root) + 1
    const shown = trail.slice(from)
    const level = Math.min(atlas.options.level ?? levels.length, levels.length)
    this.level = zoom === null ? level : null
    this.inside = inside?.id ?? null
    this.enter.hidden = !inside
    this.enter.textContent = inside ? 'Open ' + inside.name : ''
    this.enter.title = inside ? count(inside.count, 'capability') + ' inside' : ''
    const [now, rest] = saying(atlas, zoom)
    const more = document.createElement('span')
    more.className = 'cv-rest'
    more.textContent = rest
    this.says.replaceChildren(now, more)
    this.less.title = zoom === null ? 'Show one level less' : 'Zoom out'
    this.more.title = zoom === null ? 'Show one level more' : 'Zoom in'
    for (const b of [this.less, this.more]) b.setAttribute('aria-label', b.title)
    this.less.disabled = zoom === null ? level <= 1 : zoom === 0
    this.more.disabled = zoom === null ? level >= deepest : zoom > 0.98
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
