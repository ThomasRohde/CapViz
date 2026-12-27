import { el, get } from './dom.js'

/** A state that the user must know while it lasts, such as an old version on the screen. */
export interface Told {
  text: string
  /** The buttons after the text. The first one is the best next step. */
  does: readonly (readonly [label: string, run: () => void])[]
  /** Something is wrong. */
  alarm?: boolean
}
/** The most important one is the first. Only one line is visible. */
const order = ['store', 'look', 'bin', 'file', 'against'] as const
export type Topic = (typeof order)[number]

/** One line below the bar. */
export class Line {
  private readonly all = new Map<Topic, Told>()
  private shown = ''

  tell(topic: Topic, told: Told | null) {
    if (told) this.all.set(topic, told)
    else this.all.delete(topic)
    const now = order.map((t) => this.all.get(t)).find((t) => t)
    const box = get('line')
    box.hidden = !now
    document.body.classList.toggle('told', !!now)
    // A screen reader reads the line again only when it is a new one.
    const key = now ? now.text + now.does.map(([label]) => label).join() : ''
    if (now && key !== this.shown) {
      box.classList.toggle('alarm', !!now.alarm)
      box.replaceChildren(
        el('p', { role: 'status' }, now.text),
        ...now.does.map(([label], i) =>
          el('button', { type: 'button', onclick: () => this.run(i) }, label),
        ),
      )
    }
    this.shown = key
  }
  private run(i: number) {
    order
      .map((t) => this.all.get(t))
      .find((t) => t)
      ?.does[i][1]()
  }
}
