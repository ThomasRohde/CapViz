import { el, get, light, plural } from './dom.js'
import { samples } from './samples.js'
import { cards } from './store.js'
import type { Work } from './work.js'

/** All models: those of the user, and the samples. */
export class Shelf {
  private readonly dialog = get<HTMLDialogElement>('shelf')
  constructor(
    private readonly work: Work,
    private readonly open: (id: string) => void,
    private readonly file: () => void,
  ) {
    light(this.dialog)
  }

  async show() {
    await this.work.flush()
    const mine = await cards()
    const card = (id: string, name: string, about: string) =>
      el(
        'button',
        {
          type: 'button',
          class: 'shelf-card',
          'data-model': id,
          'aria-current': id === this.work.id ? 'true' : undefined,
          onclick: () => {
            this.dialog.close()
            if (id !== this.work.id) this.open(id)
          },
        },
        el('strong', {}, name),
        el('span', {}, about),
      )
    this.dialog.replaceChildren(
      el('h2', { id: 'shelf-title' }, 'Models'),
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            this.dialog.close()
            this.file()
          },
        },
        'Open a file',
      ),
      ...(mine.length ? [el('h3', {}, 'Your models')] : []),
      el(
        'div',
        { class: 'shelf-row' },
        ...mine.map((c) =>
          card(
            c.id,
            c.name,
            plural(c.count, 'capability', 'capabilities') +
              ', changed ' +
              new Date(c.changed).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
          ),
        ),
      ),
      el('h3', {}, 'Samples'),
      el('div', { class: 'shelf-row' }, ...samples.map((s) => card(s.id, s.name, 'Sample'))),
    )
    if (!this.dialog.open) this.dialog.showModal()
  }
}
