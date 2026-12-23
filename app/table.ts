import type { Atlas, CapabilityNode, Measure } from 'capviz'
import { el, get, toast } from './dom.js'

/** The numbers behind the view. A change in a cell changes the view. */
export class Table {
  private atlas: Atlas | null = null
  constructor(
    private readonly edit: (id: string, measure: string, value: unknown) => void,
    private readonly select: (id: string) => void,
  ) {}

  get open() {
    return !get('table').hidden
  }

  toggle(on: boolean, atlas: Atlas, selected: string | null) {
    get('table').hidden = !on
    get('table-open').setAttribute('aria-pressed', String(on))
    this.atlas = null
    if (on) this.show(atlas, selected)
  }

  show(atlas: Atlas, selected: string | null) {
    if (!this.open) return
    // While the user types, the cells stay. Only the values around them change.
    if (this.atlas !== atlas && !get('table').contains(document.activeElement)) this.build(atlas)
    this.atlas = atlas
    for (const tr of get('table').querySelectorAll<HTMLElement>('tr[data-id]')) {
      const on = tr.dataset.id === selected
      if (on && !tr.classList.contains('on') && !tr.contains(document.activeElement))
        tr.scrollIntoView({ block: 'center' })
      tr.classList.toggle('on', on)
    }
  }

  private build(atlas: Atlas) {
    const columns = [...atlas.measures.values()].filter((m) => m.type === 'number' || m.type === 'category')
    const rows: HTMLElement[] = []
    for (const d of atlas.domains) {
      rows.push(
        el('tr', { class: 'domain' }, el('th', { colspan: columns.length + 1, scope: 'rowgroup' }, d.name)),
      )
      for (const l of d.leaves)
        rows.push(
          el(
            'tr',
            { 'data-id': l.id },
            el(
              'th',
              { scope: 'row' },
              el('button', { type: 'button', class: 'link', onclick: () => this.select(l.id) }, l.name),
            ),
            ...columns.map((m) => el('td', {}, this.cell(atlas, m, l))),
          ),
        )
    }
    get('table').scrollTop = 0
    get('table').replaceChildren(
      columns.length
        ? el(
            'table',
            {},
            el(
              'thead',
              {},
              el(
                'tr',
                {},
                el('th', {}, 'Capability'),
                ...columns.map((m) =>
                  el('th', { scope: 'col' }, m.label, m.unit && el('small', {}, m.unit)),
                ),
              ),
            ),
            el('tbody', {}, ...rows),
          )
        : el(
            'p',
            { class: 'nothing' },
            'This model has names only. Add a column to your sheet, such as Maturity or Cost, and more views open.',
          ),
    )
  }

  private cell(atlas: Atlas, m: Measure, node: CapabilityNode) {
    const value = atlas.value(m, node)
    const name = m.label + ', ' + node.name
    if (m.type === 'category') {
      const select = el(
        'select',
        { 'aria-label': name, onchange: () => this.edit(node.id, m.id, select.value || null) },
        el('option', { value: '' }, ''),
        ...m.categories.map((c) => el('option', { value: c.value }, c.label)),
      )
      select.value = value === undefined ? '' : String(value)
      return select
    }
    const [lo, hi] = m.domain
    const span = hi - lo
    // The last value that the view shows.
    let good = typeof value === 'number' ? String(Math.round(value * 100) / 100) : ''
    const input = el('input', {
      type: 'number',
      'aria-label': name,
      min: m.aggregate === 'sum' ? 0 : lo,
      max: m.aggregate === 'sum' ? undefined : hi,
      step: span <= 10 ? 0.5 : span <= 100 ? 1 : 'any',
      value: good,
      oninput: () => {
        if (input.value === '' && !input.validity.badInput) {
          good = ''
          this.edit(node.id, m.id, null)
        } else if (
          Number.isFinite(input.valueAsNumber) &&
          !input.validity.rangeOverflow &&
          !input.validity.rangeUnderflow
        ) {
          good = input.value
          this.edit(node.id, m.id, input.valueAsNumber)
        }
      },
      onchange: () => {
        const { rangeOverflow, rangeUnderflow, badInput } = input.validity
        if (!rangeOverflow && !rangeUnderflow && !badInput) return
        input.value = good
        toast(
          m.label +
            (m.aggregate === 'sum' ? ' cannot be below 0' : ' goes from ' + lo + ' to ' + hi) +
            '. The old value stays',
        )
      },
      onfocus: () => this.select(node.id),
    })
    return input
  }
}
