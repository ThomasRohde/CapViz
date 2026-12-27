import { insideText } from '@trohde/capviz'
import type { Atlas, CapabilityNode, Finding, Measure, Scene } from '@trohde/capviz'
import { el, get } from './dom.js'
import { wire } from './voice.js'

export interface NotesActions {
  select(id: string | null): void
  highlight(ids: string[] | null): void
  /** Mark the capabilities of the sentence with this number, from 1, until the person chooses again. */
  choose(finding: number | null): void
  go(view: string, select: string): void
  open(id: string): void
  ready(view: string): boolean
}

/** A number below 1 keeps three digits, so that 0.06 is not 0.1. */
const text = (v: number) =>
  v.toLocaleString(
    'en-GB',
    Math.abs(v) < 1 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 1 },
  )
const given = (v: unknown) => v !== undefined && v !== null && v !== ''

/** All names of a list. With more than four, the first ones and a button for the rest. */
function namesOf(names: string[]): (Node | string)[] {
  if (names.length < 5) return [names.join(', ')]
  const rest = el('span', { hidden: true }, ', ' + names.slice(3).join(', '))
  const more = el(
    'button',
    {
      type: 'button',
      class: 'link',
      onclick: () => {
        rest.hidden = false
        more.remove()
      },
    },
    `and ${names.length - 3} more`,
  )
  return [names.slice(0, 3).join(', '), rest, ' ', more]
}

/** The panel at the right: what the view says, how to read it, and the selected capability. */
export class Notes {
  private pinned = -1
  constructor(private readonly act: NotesActions) {}

  /** `atlas` is all of the model, and `shown` is the part and the level that the view shows. */
  show(atlas: Atlas, shown: Atlas, scene: Scene | null, selected: string | null, finding: number | null) {
    const node = selected ? atlas.find(selected) : undefined
    this.pinned = (finding ?? 0) - 1
    const back = document.activeElement?.closest<HTMLElement>('.finding')?.dataset.finding
    get('notes').replaceChildren(
      ...(node ? [this.capability(atlas, shown, node)] : []),
      ...(scene ? [this.findings(scene.findings), this.guide(scene)] : []),
    )
    if (back) get('notes').querySelector<HTMLElement>(`[data-finding="${back}"]`)?.focus()
    void wire(get('notes'))
  }

  private findings(list: readonly Finding[]) {
    const items = list.map((f, i) => {
      const lit = f.nodes.length ? f.nodes : null
      const b = el(
        'button',
        {
          type: 'button',
          class: 'finding',
          'data-finding': i + 1,
          disabled: !lit,
          'aria-pressed': lit ? String(this.pinned === i) : undefined,
          onpointerenter: () => this.act.highlight(lit),
          onpointerleave: () => this.act.highlight(null),
          onclick: () => {
            this.pinned = this.pinned === i ? -1 : i
            this.act.choose(this.pinned < 0 ? null : i + 1)
          },
        },
        f.text,
      )
      return el('li', {}, b)
    })
    return el('section', {}, el('h2', {}, 'What it says'), el('ul', { class: 'findings' }, ...items))
  }

  private guide(scene: Scene) {
    return el(
      'section',
      {},
      el('h2', {}, 'How to read it'),
      el('p', { class: 'guide' }, scene.view.guide),
      el(
        'button',
        { type: 'button', class: 'listen', 'data-voice': 'view/' + scene.view.id, hidden: true },
        'Listen',
      ),
    )
  }

  /**
   * Where a value comes from. `above`: the name of the capability above this one that has it. `texts`: the number of
   * different texts below it, when no text is there two times.
   */
  private from(atlas: Atlas, m: Measure, node: CapabilityNode): { above?: string; texts: number } {
    if (given(node.data[m.id])) return { texts: 0 }
    const times = new Map<string, number>()
    const walk = (n: CapabilityNode) => {
      const v = n.data[m.id]
      if (given(v)) times.set(String(v), (times.get(String(v)) ?? 0) + 1)
      else n.children.forEach(walk)
    }
    walk(node)
    if (times.size) return { texts: Math.max(...times.values()) === 1 ? times.size : 0 }
    let at = node.parent
    while (at && !given(at.data[m.id])) at = at.parent
    return { above: at?.short ?? atlas.name, texts: 0 }
  }

  private capability(atlas: Atlas, shown: Atlas, node: CapabilityNode) {
    const { act } = this
    const leaf = node.leaves.includes(node)
    // In the view, a capability can stand for all that is inside it.
    const visible = shown.find(node.id)
    const end = leaf || !!visible?.leaves.includes(visible)
    const link = (n: CapabilityNode, extra = '') =>
      el(
        'li',
        {},
        el('button', { type: 'button', class: 'link', onclick: () => act.select(n.id) }, n.short),
        extra && el('span', {}, extra),
      )
    const path = atlas.path(node).slice(0, -1)
    const rows = [...atlas.measures.values()].flatMap((m) => {
      const v = atlas.value(m, node)
      // The dates of a group are those of its parts, and there is no mean of dates.
      if (v === undefined || m.type === 'series' || (m.type === 'date' && typeof v === 'number')) return []
      const from = this.from(atlas, m, node)
      if (m.type !== 'number' || typeof v !== 'number') {
        const label = m.categories.find((c) => c.value === String(v))?.label ?? String(v)
        return [
          el(
            'div',
            { class: 'fact' },
            el('dt', {}, m.label),
            // Many different texts, such as comments, have no text together.
            el('dd', {}, from.texts > 1 ? from.texts.toLocaleString('en-GB') + ' different values' : label),
            from.above && el('small', {}, 'from ' + from.above),
          ),
        ]
      }
      const [lo, hi] = m.domain
      const own =
        m.aggregate === 'sum' && !leaf ? null : Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1)))
      return [
        el(
          'div',
          { class: 'fact' },
          el('dt', {}, m.label),
          el('dd', {}, text(v) + (m.unit ? (m.unit === '%' ? '' : ' ') + m.unit : '')),
          from.above && el('small', {}, (m.aggregate === 'sum' ? 'its part of ' : 'from ') + from.above),
          own !== null &&
            el('span', { class: 'meter' }, el('i', { style: 'width:' + (own * 100).toFixed(1) + '%' })),
        ),
      ]
    })
    const own = new Set<CapabilityNode>()
    const add = (n: CapabilityNode) => {
      own.add(n)
      n.children.forEach(add)
    }
    add(node)
    const hours = (d: number | undefined) =>
      d === undefined
        ? ''
        : d < 1
          ? Math.round(d * 60) + ' min'
          : d < 48
            ? text(d) + ' h'
            : text(d / 24) + ' days'
    const near = (side: 'needs' | 'neededBy') =>
      [...atlas.partners(node)[side]].sort((x, y) => (x[1] ?? 1e9) - (y[1] ?? 1e9))
    const links = (title: string, list: [CapabilityNode, number | undefined][]) =>
      list.length > 0 && [
        el('h3', {}, title, el('span', {}, String(list.length))),
        el('ul', { class: 'links' }, ...list.slice(0, 8).map(([n, d]) => link(n, hours(d)))),
      ]
    const sets = [...atlas.sets.values()].flatMap((s) => {
      const items = s.items.filter((i) => i.nodes.some((n) => own.has(n)))
      return items.length
        ? [
            el(
              'div',
              { class: 'fact' },
              el('dt', {}, s.label),
              el('dd', {}, ...namesOf(items.map((i) => i.name))),
            ),
          ]
        : []
    })
    return el(
      'section',
      { class: 'capability' },
      el(
        'div',
        { class: 'cap-head' },
        path.length > 0 &&
          el(
            'p',
            { class: 'path' },
            ...path.flatMap((p, i) => [
              i > 0 && ' / ',
              el('button', { type: 'button', class: 'link', onclick: () => act.select(p.id) }, p.name),
            ]),
          ),
        el(
          'button',
          {
            type: 'button',
            class: 'close',
            'aria-label': 'Clear the selection',
            onclick: () => act.select(null),
          },
          '×',
        ),
      ),
      el('h2', { class: 'name' }, node.name),
      node.description && el('p', { class: 'guide' }, node.description),
      !leaf && el('p', { class: 'guide' }, insideText(atlas, node) + '. Values are combined.'),
      el(
        'div',
        { class: 'jumps' },
        node.children.length > 0 &&
          el('button', { type: 'button', onclick: () => act.open(node.id) }, 'Open'),
        end &&
          act.ready('compass') &&
          el('button', { type: 'button', onclick: () => act.go('compass', node.id) }, 'See its neighbours'),
        end &&
          (act.ready('outage') || act.ready('shockwave')) &&
          el(
            'button',
            {
              type: 'button',
              onclick: () => act.go(act.ready('outage') ? 'outage' : 'shockwave', node.id),
            },
            'What if it stops?',
          ),
      ),
      el('dl', { class: 'facts' }, ...rows, ...sets),
      links('Needs', near('needs')),
      links('Is needed by', near('neededBy')),
    )
  }
}
