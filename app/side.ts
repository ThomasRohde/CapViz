import { el, get } from './dom.js'

/** A panel beside the editor, such as the checks or the versions. */
export interface Panel {
  id: string
  label: string
  /** Fill the panel. Atlas calls it when the panel opens, and after each change of the model while it is open. */
  show(box: HTMLElement): void
  /** A short text beside the label, such as the number of faults. */
  count?(): string | number | null
  /** The view stays above the panel, because the panel marks capabilities in it. */
  view?: boolean
  /** Another panel opened, or the editor closed. */
  hide?(): void
}

/** The tabs beside the editor. The first one is the live view, and the others are panels. */
export class Side {
  private readonly panels: Panel[] = []
  private current = 'view'
  private last: Panel | undefined

  /** `toggle` opens or closes the editor. A panel needs it, so `open` can open both. */
  constructor(private readonly toggle: (on: boolean) => void) {}

  add(panel: Panel) {
    this.panels.push(panel)
  }

  get editing() {
    return document.body.classList.contains('editing')
  }
  get shown() {
    return this.editing ? this.current : null
  }

  /** Open the editor with this panel beside it. `view` is the live view. */
  open(id: string) {
    this.current = id
    if (!this.editing) this.toggle(true)
    else this.refresh()
  }

  /** The editor opened or closed, or the model changed. */
  refresh() {
    const panel = this.editing ? this.panels.find((p) => p.id === this.current) : undefined
    get('side-tabs').hidden = !this.editing
    get('side').hidden = !panel
    document.querySelector<HTMLElement>('.plate')!.hidden = !!panel && !panel.view
    document.body.classList.toggle('both', !!panel?.view)
    if (this.last !== panel) this.last?.hide?.()
    this.last = panel
    if (this.editing) this.tabs()
    if (panel) panel.show(get('side'))
  }

  /** Write the tabs again, for example when a count is ready. */
  tabs() {
    const tab = (id: string, label: string, count?: string | number | null) =>
      el(
        'button',
        {
          type: 'button',
          role: 'tab',
          'data-panel': id,
          'aria-controls': id === 'view' ? 'stages' : 'side',
          'aria-selected': String(id === this.current),
          onclick: () => this.open(id),
        },
        label,
        count !== undefined && count !== null && count !== 0 && el('i', {}, count),
      )
    get('side-tabs').replaceChildren(
      tab('view', 'Map'),
      ...this.panels.map((p) => tab(p.id, p.label, p.count?.())),
    )
  }
}
