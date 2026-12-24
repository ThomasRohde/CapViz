import type { Atlas, CapabilityNode, Measure } from '@trohde/capviz'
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
    this.selected = selected
    if (selected) this.fill.get(selected)?.()
    this.light(get('table'))
  }

  private selected: string | null = null
  /** Makes the rows of the group of a capability. */
  private readonly fill = new Map<string, () => void>()

  private light(box: HTMLElement) {
    for (const tr of box.querySelectorAll<HTMLElement>('tr[data-id]')) {
      const on = tr.dataset.id === this.selected
      if (on && !tr.classList.contains('on') && !tr.contains(document.activeElement))
        tr.scrollIntoView({ block: 'center' })
      tr.classList.toggle('on', on)
    }
  }

  private watch: IntersectionObserver | null = null

  private build(atlas: Atlas) {
    this.watch?.disconnect()
    const columns = [...atlas.measures.values()].filter((m) => m.type === 'number' || m.type === 'category')
    const table = get('table')
    // A model can have thousands of rows. Each group gets its rows when it comes near.
    const wait = new Map<Element, () => void>()
    const near = new IntersectionObserver(
      (list) => {
        for (const { target, isIntersecting } of list)
          if (isIntersecting) {
            near.unobserve(target)
            wait.get(target)?.()
          }
      },
      { root: table, rootMargin: '1200px 0px' },
    )
    this.watch = near
    this.fill.clear()
    const row = (l: CapabilityNode, above: CapabilityNode) => {
      const between = atlas.path(l).slice(atlas.path(above).length, -1)
      return el(
        'tr',
        { 'data-id': l.id },
        el(
          'th',
          { scope: 'row' },
          el('button', { type: 'button', class: 'link', onclick: () => this.select(l.id) }, l.name),
          between.length > 0 && el('small', {}, between.map((p) => p.short).join(' / ')),
        ),
        ...columns.map((m) => el('td', {}, this.cell(atlas, m, l))),
      )
    }
    const large = atlas.leaves.length > 200
    const groups = atlas.domains.flatMap((d) =>
      large && d.children.length ? d.children.map((g) => [d, g] as const) : [[d, d] as const],
    )
    const bodies = groups.map(([d, g]) => {
      const head = el(
        'tr',
        { class: 'domain' },
        el(
          'th',
          { colspan: columns.length + 1, scope: 'rowgroup' },
          d === g ? d.name : d.name + ' / ' + g.name,
        ),
      )
      const body = el('tbody', {}, head)
      const fill = () => {
        if (!wait.delete(body)) return
        near.unobserve(body)
        body.replaceChildren(head, ...g.leaves.map((l) => row(l, g)))
        this.light(body)
      }
      wait.set(body, fill)
      for (const l of g.leaves) this.fill.set(l.id, fill)
      if (large) {
        body.append(el('tr', { style: 'height:' + g.leaves.length * 31 + 'px' }))
        near.observe(body)
      } else fill()
      return body
    })
    table.scrollTop = 0
    table.replaceChildren(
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
            ...bodies,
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
