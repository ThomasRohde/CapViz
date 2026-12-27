/** A drawing of one view of one model. */
interface Drawing {
  model: string
  view: string
  at: number
  /** The tab that made it. */
  tab?: string
}
const now = 'capviz-atlas-drawing'
const slow = 'capviz-atlas-slow'
const tabKey = 'capviz-atlas-tab'
/** A drawing on another tab can be busy, but not as long as this. */
const long = 4000
/** After a week, Atlas tries the view again. A new version can be faster. */
const week = 7 * 24 * 3600 * 1000

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}
function write(key: string, value: unknown) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value))
    else localStorage.removeItem(key)
  } catch {
    // The browser refuses. Then there is no guard, and all else works.
  }
}
function thisTab() {
  try {
    const id = sessionStorage.getItem(tabKey) ?? Math.random().toString(36).slice(2)
    sessionStorage.setItem(tabKey, id)
    return id
  } catch {
    return undefined
  }
}

/**
 * A drawing that does not end stops the page. The next start opens the same model again, and then no other model is
 * in reach. So each drawing leaves a note, which goes away when it ends. A page that starts and finds a note knows
 * which view stopped, and does not draw it by itself again.
 */
export class Guard {
  private readonly tab = thisTab()
  private timer = 0
  private busy: Drawing | null = null
  /** What stopped the page the last time. */
  readonly left: Drawing | null = null

  /** `model` gives the id of the model on the screen, or nothing for a sample. */
  constructor(private readonly model: () => string | null) {
    const note = read<Drawing>(now)
    if (note && (note.tab === this.tab || Date.now() - note.at > long)) {
      this.left = note
      write(now, null)
      write(slow, [...this.list().filter((d) => !same(d, note)), note])
    }
    // A page that closes in the normal way is not stopped.
    addEventListener('pagehide', () => this.end())
  }

  private list() {
    const list = read<Drawing[]>(slow)
    return Array.isArray(list) ? list.filter((d) => Date.now() - d.at < week) : []
  }
  /** This view did not come to its end with this model. */
  stops(view: string) {
    const model = this.model()
    return !!model && this.list().some((d) => same(d, { model, view }))
  }
  /** Some view stopped the page with this model, so another one can do it too. */
  get careful() {
    const model = this.model()
    return this.list().some((d) => d.model === model)
  }
  /** A drawing starts. It ends with `end`, or when the page is free again. */
  begin(view: string) {
    const model = this.model()
    if (!model) return
    this.busy = { model, view, at: Date.now(), tab: this.tab }
    write(now, this.busy)
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.end(), 400)
  }
  end() {
    clearTimeout(this.timer)
    const { busy } = this
    if (!busy) return
    this.busy = null
    write(now, null)
    const list = this.list()
    if (list.some((d) => same(d, busy)))
      write(
        slow,
        list.filter((d) => !same(d, busy)),
      )
  }
}
const same = (a: Pick<Drawing, 'model' | 'view'>, b: Pick<Drawing, 'model' | 'view'>) =>
  a.model === b.model && a.view === b.view
