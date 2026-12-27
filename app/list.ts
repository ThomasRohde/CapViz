import type { Atlas } from '@trohde/capviz'
import type { Condition, Found } from '@trohde/capviz/answers'
import { el, plural } from './dom.js'
import { foundBy, rows, sourceOf } from './proof.js'
import { answers, answersNow } from './stage.js'
import type { Stage } from './stage.js'

type Library = Awaited<ReturnType<typeof answers>>
type Sign = Condition['sign']
type Kind = 'number' | 'date' | 'words' | 'name'

/** A column that a condition can use. */
interface Column {
  key: string
  label: string
  kind: Kind
  group: 'Numbers' | 'Dates' | 'Words' | 'Place'
  /** A sentence about the values, for a person who must write one. */
  hint?: string
  names?: () => string[]
}

const number = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 1 })

/** The columns of the model, in the order that a person looks for them. */
function columnsOf(atlas: Atlas): Column[] {
  const out: Column[] = []
  const roles = new Map([...atlas.measures.values()].filter((m) => m.coverage > 0).map((m) => [m.role, m]))
  for (const m of atlas.measures.values()) {
    if (!m.coverage || m.type === 'series') continue
    const values = () => {
      const seen = new Set<string>()
      for (const n of atlas.full.nodes) {
        const v = n.children.length ? undefined : atlas.value(m, n)
        if (v !== undefined) seen.add(String(v))
      }
      return [...seen]
    }
    if (m.type === 'number') {
      const all = atlas.full.leaves.flatMap((n) => atlas.number(m, n) ?? [])
      const [low, high] = all.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity])
      const unit = m.unit === '%' ? '%' : m.unit && ' ' + m.unit
      const hint = `The values go from ${number(low)} to ${number(high)}${unit}.`
      out.push({ key: m.id, label: m.label, kind: 'number', group: 'Numbers', hint })
    } else if (m.type === 'date')
      out.push({
        key: m.id,
        label: m.label,
        kind: 'date',
        group: 'Dates',
        hint: `Write a month, such as ${values().sort().at(-1)?.slice(0, 7) ?? '2026-12'}.`,
      })
    else {
      const named = new Map(m.categories.map((c) => [String(c.value), c.label]))
      const names = () => values().map((v) => named.get(v) ?? v)
      out.push({ key: m.id, label: m.label, kind: 'words', group: 'Words', names })
    }
  }
  if (roles.has('maturity') && roles.has('target'))
    out.push({ key: 'gap', label: 'Gap to the target', kind: 'number', group: 'Numbers' })
  for (const s of atlas.sets.values()) {
    const items = s.items.filter((i) => i.nodes.length)
    if (!items.length) continue
    // Two lists can have one word in their label, and then the id is the only sure name.
    out.push({
      key: s.id,
      label: s.label,
      kind: 'words',
      group: 'Words',
      names: () => items.map((i) => i.name),
    })
  }
  const { domains } = atlas.full
  if (domains.length > 1)
    out.push({
      key: 'domain',
      label: 'Domain',
      kind: 'words',
      group: 'Place',
      names: () => domains.map((d) => d.name),
    })
  const groups = atlas.full.nodes.filter((n) => n.children.length && n.depth > 1 && !n.implicit)
  if (groups.length)
    out.push({
      key: 'in',
      label: 'Group',
      kind: 'words',
      group: 'Place',
      names: () => [...new Set(groups.map((n) => n.name))],
    })
  out.push({ key: 'name', label: 'Name', kind: 'name', group: 'Place' })
  return out
}

/** A choice of a person in the menu, and the sign and the value that a filter has for it. */
interface Verb {
  id: string
  label: string
  sign: Sign
  /** The words before the number in a rank. */
  rank?: 'highest' | 'lowest'
  none?: boolean
}
const none: Verb = { id: 'none', label: 'has no value', sign: '=', none: true }
const verbs: Readonly<Record<Kind, readonly Verb[]>> = {
  number: [
    { id: '<', label: 'below', sign: '<' },
    { id: '<=', label: 'at most', sign: '<=' },
    { id: '=', label: 'exactly', sign: '=' },
    { id: '!=', label: 'not', sign: '!=' },
    { id: '>=', label: 'at least', sign: '>=' },
    { id: '>', label: 'above', sign: '>' },
    { id: 'highest', label: 'the highest', sign: '=', rank: 'highest' },
    { id: 'lowest', label: 'the lowest', sign: '=', rank: 'lowest' },
    none,
  ],
  date: [
    { id: '<', label: 'before', sign: '<' },
    { id: '=', label: 'in', sign: '=' },
    { id: '>', label: 'after', sign: '>' },
    none,
  ],
  words: [{ id: '=', label: 'is', sign: '=' }, { id: '!=', label: 'is not', sign: '!=' }, none],
  name: [{ id: '~', label: 'contains', sign: '~' }],
}

/** A name with a comma or with the word `or` needs quotation marks in a filter. */
const quoted = (s: string) =>
  /,|(^|\s)(and|or|&&|\|\|)(\s|$)|^["']|^\s|\s$/i.test(s) ? (s.includes('"') ? `'${s}'` : `"${s}"`) : s
const plain = (s: string) => s.replace(/^(["'])(.*)\1$/, '$2')
const textOf = (c: Condition) => c.column + c.sign + c.value

/** The conditions above the picture, the menu to change them, and the list of what they find. */
class Filtering {
  /** It is there when the picture has a filter. */
  private get library(): Library {
    return answersNow()!
  }
  private readonly bar = el('div', {
    class: 'filter',
    id: 'filter',
    role: 'group',
    'aria-label': 'Filter',
    hidden: true,
  })
  private readonly button: HTMLButtonElement
  private readonly rows
  private found: Found | null = null
  private seen: { atlas: Atlas; where: string; only?: boolean } | null = null
  private menu: HTMLElement | null = null
  /** The list opens when the next filter is ready. */
  private wanted = false

  constructor(
    private readonly stage: Stage,
    place: HTMLElement,
  ) {
    this.rows = rows(stage)
    document.querySelector('.plate > .head')!.after(this.bar)
    this.button = el(
      'button',
      {
        type: 'button',
        id: 'filter-open',
        title: 'Choose capabilities by their values',
        'aria-pressed': 'false',
        onclick: () => this.toggle(),
      },
      'Filter',
    )
    place.append(this.button)
    this.rows.closed(() => this.draw())
    document.addEventListener('pointerdown', (e) => {
      if (this.menu && !this.menu.contains(e.target as Node)) this.shut()
    })
    stage.marked(() => this.look())
    stage.on(() => this.look())
    this.look()
  }

  /** The next picture has a filter, and a person wants its list too. */
  expect() {
    this.wanted = true
  }

  /** The button in the bar: begin a filter, or take it away. */
  private toggle() {
    if (this.stage.look.where) {
      this.shut()
      this.stage.mark(null)
      return
    }
    if (this.menu) return this.shut()
    void answers().then(() => this.edit())
  }

  /** The picture changed. The filter can be another one, or the data can. */
  private look() {
    const { atlas, look } = this.stage
    const where = look.where ?? ''
    if (!answersNow()) {
      if (where) void answers().then(() => this.look())
      return
    }
    if (this.seen?.atlas === atlas && this.seen.where === where) {
      if (this.found && this.seen.only !== look.only && !this.menu) {
        this.seen.only = look.only
        this.draw()
      } else if (this.found) this.lost()
      if (!this.wanted) return
    }
    this.seen = { atlas, where, only: look.only }
    this.found = foundBy(this.library, this.stage)
    if (!this.menu) this.draw()
    if (!this.found) {
      if (this.rows.kind === 'list') this.rows.close()
    } else if (this.wanted || this.rows.kind === 'list') void this.show()
    this.wanted = false
  }

  private async show() {
    const { found, stage } = this
    if (!found) return
    const { filter, proof } = found
    await this.rows.show({
      kind: 'list',
      title: plural(found.ids.length, 'capability', 'capabilities'),
      lead: [proof.how],
      proof,
      about: [['Filter', filter.says], ...sourceOf(stage, this.library.dateText)],
      file: stage.atlas.name + ' list',
    })
    this.draw()
  }

  /** How many found capabilities have no box in this picture. */
  private lost() {
    const { scene, look } = this.stage
    const place = this.bar.querySelector<HTMLElement>('.lost')
    if (!place || !this.found) return
    const count = scene ? this.library.hidden(this.found.ids, scene) : 0
    const rings = this.bar.querySelector<HTMLElement>('.rings')!
    const n = scene && !look.only ? this.library.ringed(this.found.ids, scene) : 0
    rings.hidden = !n
    rings.replaceChildren(
      el('i', { 'aria-hidden': 'true' }),
      n > 1
        ? `The ring marks them. A number, such as ${n}: ${n} of the ${number(this.found.ids.length)} are in here`
        : 'The ring marks them',
    )
    place.hidden = !count
    place.textContent = count ? `${number(count)} not in this picture` : ''
  }

  /** `begin`: a person starts with the first condition, so there is no filter yet. */
  private draw(begin = false) {
    const { found, bar, button } = this
    button.setAttribute('aria-pressed', String(!!found))
    if (!found && !begin) {
      bar.hidden = true
      bar.replaceChildren()
      return
    }
    bar.hidden = false
    const open = this.wanted || this.rows.kind === 'list'
    const texts = found?.filter.conditions.map(textOf) ?? []
    const parts = [
      el(
        'div',
        { class: 'chips' },
        ...(found?.filter.conditions ?? []).map((c, i) =>
          el(
            'span',
            { class: 'chip' },
            el(
              'button',
              { type: 'button', title: 'Change this condition', onclick: () => this.edit(i) },
              c.says,
            ),
            el(
              'button',
              {
                type: 'button',
                class: 'less',
                'aria-label': 'Remove: ' + c.says,
                onclick: () => {
                  this.apply(texts.filter((_, j) => j !== i))
                  bar.querySelector<HTMLElement>('.add')?.focus()
                },
              },
              '×',
            ),
          ),
        ),
        el(
          'button',
          { type: 'button', class: 'add', title: 'Add a condition', onclick: () => this.edit() },
          found ? '+ Condition' : 'Choose a condition',
        ),
      ),
      ...(found
        ? [
            el(
              'p',
              { class: 'count' + (open ? ' again' : ''), role: 'status' },
              el(
                'b',
                {},
                `${number(found.ids.length)} of ${plural(found.of, 'capability', 'capabilities')}`,
              ),
              found.unknown > 0 &&
                el('span', { title: found.proof.how }, `${number(found.unknown)} without a value`),
              el('span', { class: 'rings', hidden: true }),
              el('span', { class: 'lost', hidden: true }),
              found.help && el('span', { class: 'help' }, found.help),
            ),
            found.ids.length > 0 &&
              found.ids.length <= 240 &&
              el(
                'button',
                {
                  type: 'button',
                  class: 'show-list',
                  id: 'only-open',
                  'aria-pressed': String(!!this.stage.look.only),
                  title: 'The map with only these capabilities, or the complete map with marks',
                  onclick: () => this.stage.alone(!this.stage.look.only),
                },
                found.ids.length === 1 ? 'Only this one' : `Only these ${number(found.ids.length)}`,
              ),
            // The panel has its own button to close it.
            !open &&
              found.ids.length > 0 &&
              el(
                'button',
                { type: 'button', class: 'show-list', id: 'list-open', onclick: () => void this.show() },
                'Show the list',
              ),
          ]
        : []),
    ]
    bar.replaceChildren(...parts.filter((p) => p !== false))
    this.lost()
  }

  /** Use these conditions. */
  private apply(texts: readonly string[]) {
    this.shut()
    this.stage.mark(texts.length ? texts.join(' and ') : null)
  }

  private shut() {
    if (!this.menu) return
    this.menu.remove()
    this.menu = null
    this.draw()
  }

  // The menu for one condition -------------------------------------------------------------------

  /** Change the condition with this number, or add one. */
  private edit(index?: number) {
    this.menu?.remove()
    this.menu = null
    this.draw(true)
    const { atlas } = this.stage
    const list = this.found?.filter.conditions ?? []
    const old = index === undefined ? undefined : list[index]
    const columns = columnsOf(atlas)
    // A question can use a column that the menu does not have, such as the number of links.
    if (old && !columns.some((c) => c.key === old.column))
      columns.push({
        key: old.column,
        label: old.column[0].toUpperCase() + old.column.slice(1),
        kind: typeof old.value === 'number' ? 'number' : 'words',
        group: typeof old.value === 'number' ? 'Numbers' : 'Place',
        names: () => [],
      })
    const rank = /^(highest|lowest)(?: (.+))?$/.exec(String(old?.value ?? ''))

    const groups = ['Numbers', 'Words', 'Dates', 'Place'] as const
    const column = el(
      'select',
      { 'aria-label': 'Column', name: 'column' },
      ...groups.flatMap((g) => {
        const own = columns.filter((c) => c.group === g)
        return own.length
          ? [el('optgroup', { label: g }, ...own.map((c) => new Option(c.label, c.key)))]
          : []
      }),
    )
    const sign = el('select', { 'aria-label': 'Sign', name: 'sign' })
    const slot = el('span', { class: 'slot' })
    const hint = el('p', { class: 'hint', role: 'status' })
    const use = el('button', { type: 'submit', class: 'solid' }, old ? 'Change it' : 'Add it')
    let input: HTMLInputElement | HTMLSelectElement | null = null
    let help = ''
    const now = () => columns.find((c) => c.key === column.value)!
    const verb = () => verbs[now().kind].find((v) => v.id === sign.value) ?? verbs[now().kind][0]

    const values = (first: string) => {
      const { kind, names, hint: about } = now()
      const { none: empty, rank: top } = verb()
      if (empty) input = null
      else if (kind === 'words') {
        const all = names!().sort((a, b) => a.localeCompare(b, 'en'))
        const wish = all.find((n) => quoted(n) === first || n === first)
        input = el('select', { 'aria-label': 'Value', name: 'value' })
        // One condition can have two names, such as `Anna Berg or Chen Wei`.
        if (first && wish === undefined) input.append(new Option(first, '=' + first))
        input.append(...all.map((n) => new Option(n, n)))
        if (wish !== undefined) input.value = wish
      } else
        input = el('input', {
          'aria-label': top ? 'How many' : 'Value',
          name: 'value',
          inputmode: kind === 'number' ? 'decimal' : undefined,
          autocomplete: 'off',
          placeholder: top ? '10' : kind === 'date' ? '2026-06' : undefined,
          value: top && !first ? '10' : first,
        })
      slot.replaceChildren(...(input ? [input] : []))
      help = top || empty ? '' : (about ?? '')
    }
    const signs = (first?: string) => {
      const before = first ?? sign.value
      const all = verbs[now().kind]
      sign.replaceChildren(...all.map((v) => new Option(v.label, v.id)))
      if (all.some((v) => v.id === before)) sign.value = before
      sign.hidden = all.length < 2
    }
    /** The condition as text, or nothing when it is not complete. */
    const text = (): string | undefined => {
      const v = verb()
      if (v.none) return now().key + v.sign
      const raw = input?.value.trim() ?? ''
      if (!raw) return undefined
      if (v.rank) return `${now().key}${v.sign}${v.rank} ${raw}`
      if (now().kind === 'words') return now().key + v.sign + (raw[0] === '=' ? raw.slice(1) : quoted(raw))
      return now().key + v.sign + (now().kind === 'name' ? quoted(raw) : raw)
    }
    const texts = () => {
      const own = text()
      const all = list.map(textOf)
      if (own !== undefined) all.splice(index ?? all.length, index === undefined ? 0 : 1, own)
      return { all, complete: own !== undefined }
    }
    /** Tell what the condition finds, before the person uses it. */
    const preview = () => {
      const { all, complete } = texts()
      hint.className = 'hint'
      use.disabled = !complete
      hint.textContent = help
      if (!complete) return
      try {
        const { ids, of, help } = this.library.find(this.library.filterOf(all.join(' and '), atlas), atlas)
        hint.textContent =
          help ?? `This finds ${number(ids.length)} of ${plural(of, 'capability', 'capabilities')}.`
      } catch (error) {
        use.disabled = true
        hint.classList.add('wrong')
        hint.textContent = error instanceof Error ? error.message : String(error)
      }
    }
    let timer = 0
    const later = () => {
      clearTimeout(timer)
      timer = window.setTimeout(preview, 120)
    }

    const form = el(
      'form',
      {
        class: 'condition',
        'aria-label': old ? 'Change this condition' : 'Add a condition',
        onsubmit: (e: Event) => {
          e.preventDefault()
          clearTimeout(timer)
          preview()
          if (!use.disabled) this.apply(texts().all)
        },
        onkeydown: (e: KeyboardEvent) => {
          if (e.key !== 'Escape') return
          e.stopPropagation()
          this.shut()
          const chip = this.bar.querySelectorAll<HTMLElement>('.chip > :first-child')[index ?? -1]
          ;(chip ?? this.bar.querySelector<HTMLElement>('.add') ?? this.button).focus()
        },
      },
      el('div', { class: 'fields' }, column, sign, slot),
      hint,
      el(
        'div',
        { class: 'condition-end' },
        use,
        el('button', { type: 'button', onclick: () => this.shut() }, 'Cancel'),
      ),
    )
    column.addEventListener('change', () => {
      signs()
      values('')
      preview()
    })
    sign.addEventListener('change', () => {
      const same = verb().rank || rank ? '' : (input?.value ?? '')
      values(same.replace(/^=/, ''))
      preview()
    })
    slot.addEventListener('input', later)
    if (old) {
      column.value = old.column
      signs(old.value === '' ? 'none' : (rank?.[1] ?? old.sign))
      values(rank ? (rank[2] ?? '1') : now().kind === 'name' ? plain(String(old.value)) : String(old.value))
    } else {
      signs()
      values('')
    }
    this.menu = form
    this.bar.append(form)
    // The menu stands below the words that it changes.
    const at =
      index === undefined
        ? this.bar.querySelector<HTMLElement>('.add')!
        : this.bar.querySelectorAll<HTMLElement>('.chip')[index]
    const [a, b] = [this.bar.getBoundingClientRect(), at.getBoundingClientRect()]
    form.style.left = Math.max(0, Math.min(b.left - a.left, a.width - form.offsetWidth)) + 'px'
    form.style.top = b.bottom - a.top + 6 + 'px'
    preview()
    const field = old ? (slot.firstElementChild as HTMLElement | null) : column
    ;(field ?? sign).focus()
    if (field instanceof HTMLInputElement) field.select()
  }
}

let only: Filtering | undefined
/** The filter of the page. `place` is where its button goes. */
export const filtering = (stage: Stage, place: HTMLElement) => (only ??= new Filtering(stage, place))
