import { overview, viewOf } from '@trohde/capviz'
import type {
  Atlas,
  ColumnReading,
  ModelInput,
  Question,
  ReadingPlan,
  SheetReading,
  SheetUse,
} from '@trohde/capviz'
import { ask, checks, swap } from './asks.js'
import { dateField, lastDay, today } from './dates.js'
import { el, get, light, painted, plural } from './dom.js'
import { meanings } from './editor-dialogs.js'
import { optionsFor, sheetUses, valueOf } from './meaning.js'
import { Source, why } from './source.js'
import { store } from './store.js'
import type { Card } from './store.js'

type Node = Atlas['nodes'][number]
export type About = Partial<Pick<Card, 'origin' | 'plan' | 'root'>>

const phone = matchMedia('(max-width: 720px)')
const ctrl = /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘' : 'Ctrl+'
const caps = (n: number) => plural(n, 'capability', 'capabilities')
const number = (n: number) => n.toLocaleString('en-GB')
const button = (label: string, onclick: () => void, props: Record<string, unknown> = {}) =>
  el('button', { type: 'button', onclick, ...props }, label)

const stays = () =>
  store.lasting ? 'The data stays in this browser.' : 'The data stays in this page until you close it.'

/** What a file is, in some words. */
function kindOf({ kind, reading, file }: Source) {
  if (kind === 'workbook') return 'Excel workbook, ' + plural(reading?.sheets.length ?? 1, 'sheet')
  if (kind === 'table' && /\.[ct]sv$/i.test(file)) return 'CSV file'
  return { archimate: 'ArchiMate model', json: 'JSON', table: 'Rows of text' }[kind]
}

/** The size of a model in one line. A list without levels has no domains. */
export function sizeOf(atlas: Atlas) {
  const { total, levels, domains } = atlas.full
  if (levels.length < 2) return caps(total) + (total > 1 ? ', without levels' : '')
  return caps(total) + ' on ' + levels.length + ' levels, ' + plural(domains.length, 'domain')
}

/** The dialog for the user's own data: what CapViz read, what it is not sure about, and what the user can correct. */
export class Own {
  private readonly dialog = get<HTMLDialogElement>('own')
  private readonly head = el('header', { class: 'own-head' })
  /** Below the rows of the user: the ways to other data, or the tree. */
  private readonly under = el('div', { class: 'own-under' })
  private readonly left = el('div', { class: 'own-left' }, this.under)
  private readonly right = el('div', { class: 'own-right' })
  private readonly body = el('div', { class: 'own-body' }, this.left, this.right)
  private readonly said = el('p', { class: 'own-said', role: 'status' })
  private readonly fault = el('div', { class: 'own-fault', role: 'alert' })
  private readonly text = el('textarea', {
    'aria-label': 'Your rows',
    spellcheck: 'false',
    placeholder: 'Domain\tCapability\tMaturity\tCost\nSales\tFare Management\t4\t4.8\n…',
    // Many rows need more time to read, and the keys come first.
    oninput: () => this.later(this.text.value.length > 40000 ? 1000 : 250),
    onpaste: () => this.later(0),
  })
  private readonly name = el('input', {
    type: 'text',
    maxlength: 120,
    autocomplete: 'off',
    oninput: () => (this.named = !!this.name.value.trim()),
  })
  private readonly date = dateField(() => (this.dated = true))
  private readonly back = button('Undo my changes', () => void this.undo(), { class: 'own-back' })
  private readonly go = button('Show my map', () => void this.finish(), {
    class: 'solid own-go',
    title: ctrl + 'Enter',
    'aria-keyshortcuts': 'Control+Enter Meta+Enter',
  })
  private readonly foot = el(
    'footer',
    { class: 'own-foot' },
    this.said,
    this.back,
    el('label', { class: 'own-name' }, el('span', {}, 'Name'), this.name),
    this.date.box,
    this.go,
  )
  private readonly pick = el('input', {
    type: 'file',
    accept: '.xlsx,.xlsm,.xml,.archimate,.json,.csv,.tsv,.txt',
    hidden: true,
    onchange: () => {
      const file = this.pick.files?.[0]
      // The same file can be chosen again, for example after a change in Excel.
      this.pick.value = ''
      if (file) this.act.take(file)
    },
  })
  private source: Source | null = null
  private named = false
  /** The user chose the date of the values. */
  private dated = false
  /** The number of the last file or text, so that a slow one does not replace a newer one. */
  private turn = 0
  private timer = 0
  /** The sheets and the capabilities that the user opened or closed. */
  private readonly opened = new Map<string, boolean>()
  /** The place in the tree for the next Tab. */
  private at = ''
  /** The reading that is not complete yet. */
  private job: Promise<void> = Promise.resolve()
  /** The last choice for a column or a sheet that was not possible, and why. */
  private no?: { key: string; text: string }

  constructor(
    private readonly act: {
      /** A file of any kind goes through one place, also when it is a file of Atlas. */
      take: (file: File) => void
      done: (model: ModelInput, about: About) => Promise<void>
    },
  ) {
    // The text stays in its place, so that a new reading does not disturb the keys.
    this.left.prepend(this.text)
    this.dialog.tabIndex = -1
    this.dialog.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.altKey || !this.source) return
      e.preventDefault()
      void this.finish()
    })
    this.dialog.append(this.head, this.fault, this.body, this.foot, this.pick)
    light(this.dialog)
    this.draw()
  }

  get open() {
    return this.dialog.open
  }
  show() {
    this.reveal()
    if (!this.source) this.text.focus()
  }
  close() {
    this.dialog.close()
  }
  private reveal() {
    if (!this.dialog.open) this.dialog.showModal()
  }
  private clear() {
    this.turn++
    this.source = null
    this.text.value = ''
    this.named = this.dated = false
    this.forget()
    this.fault.replaceChildren()
    this.draw()
  }
  /** What the user opened belongs to one file. */
  private forget() {
    this.opened.clear()
    this.at = ''
    this.no = undefined
  }

  // The data ----------------------------------------------------------------------------------------

  /** Read a file. `plan` has the decisions about an earlier version of it. */
  async take(file: File, plan?: ReadingPlan) {
    this.reveal()
    // The keys stay in the dialog, and no button looks chosen.
    this.dialog.focus()
    if (!this.source)
      this.head.replaceChildren(
        el('h2', { id: 'own-title' }, file.name),
        el('p', {}, 'CapViz reads the file. ' + stays()),
      )
    await this.read(file, file.name, undefined, plan)
  }
  /** Say why a file did not open. What the user had before it stays. */
  fail(name: string, error: unknown) {
    this.reveal()
    this.no = undefined
    this.draw()
    this.fault.replaceChildren(
      el(
        'p',
        { class: 'fault' },
        el('b', {}, name + ' did not open. '),
        why(error),
        this.source && ' You still see ' + this.source.file + '.',
      ),
    )
  }
  private async example() {
    try {
      const r = await fetch(new URL('../models/airline.tsv', document.baseURI))
      if (!r.ok) throw new Error('Atlas could not load the example. Look at your connection')
      this.text.value = await r.text()
      await this.read(this.text.value, 'the example', 'Airline')
    } catch (error) {
      this.fail('The example', error)
    }
  }
  private later(ms: number) {
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.rows(), ms)
  }
  /** Read the rows as they are now. */
  private async rows() {
    if (this.text.value.trim()) await this.read(this.text.value, 'your rows')
    else this.clear()
  }

  private async read(data: File | string, what: string, name?: string, plan?: ReadingPlan) {
    const turn = ++this.turn
    clearTimeout(this.timer)
    this.timer = 0
    this.no = undefined
    this.fault.replaceChildren()
    this.busy('CapViz reads ' + what)
    await painted()
    try {
      const old = this.source
      const next =
        typeof data === 'string' && typeof old?.data === 'string'
          ? await old.other(data)
          : await Source.open(data, plan)
      if (turn !== this.turn) return
      this.source = next
      if (name) next.name = name
      if (typeof data !== 'string') {
        this.text.value = ''
        this.named = this.dated = false
        this.forget()
      }
      this.draw()
      if (typeof data !== 'string') this.top()
    } catch (error) {
      if (turn !== this.turn) return
      if (typeof data !== 'string') return this.fail(data.name, error)
      this.source = null
      this.draw()
      this.fault.replaceChildren(el('p', { class: 'fault' }, why(error)))
    }
  }

  /** The result is the first thing that a screen reader says, and the first thing that the eyes see. */
  private top() {
    for (const box of [this.left, this.right, this.body]) box.scrollTop = 0
    this.head.querySelector<HTMLElement>('.count')?.focus()
  }

  /**
   * Read again after a decision. When this is not possible, the last good reading stays, and the reason stands below
   * the choice with this key.
   */
  private change(does: (source: Source) => Promise<void>, key?: string) {
    return (this.job = this.again(does, key))
  }
  private async again(does: (source: Source) => Promise<void>, key?: string) {
    const { source, turn } = this
    if (!source) return
    this.busy('CapViz reads the data again')
    await painted()
    this.fault.replaceChildren()
    this.no = undefined
    try {
      await does(source)
    } catch (error) {
      if (turn !== this.turn) return
      const text = 'This choice is not possible, so nothing changed. ' + why(error)
      if (key) this.no = { key, text }
      else this.fault.replaceChildren(el('p', { class: 'fault' }, text))
    }
    if (turn === this.turn) this.draw()
  }
  private reason(key: string) {
    return this.no?.key === key && el('p', { class: 'fault own-no', role: 'alert' }, this.no.text)
  }

  private async undo() {
    await this.change((s) => s.undo())
    // The button is gone, and the keys must stay in the dialog.
    if (this.back.hidden) this.head.querySelector<HTMLElement>('.count')?.focus()
  }

  private async finish() {
    // The last letters or the last choice of the user are not in the map yet.
    const early = !!this.timer || this.go.disabled
    if (this.timer) this.job = this.rows()
    await this.job
    if (early && (this.no || this.fault.hasChildNodes())) return
    const { source } = this
    if (!source) return
    this.busy('Atlas makes your map')
    await painted()
    try {
      const { about } = source
      const { asOf: _, asOfKind: __, ...model } = source.model
      // The field needs a day, and a sheet can tell only a month.
      const asOf = this.dated ? this.date.input.value : (source.date ?? today())
      const kind = !this.dated && !source.date && { asOfKind: 'import' as const }
      await this.act.done(
        { ...model, name: this.name.value.trim() || source.title, ...(asOf && { asOf, ...kind }) },
        about,
      )
      this.dialog.close()
      this.clear()
    } catch (error) {
      this.fault.replaceChildren(el('p', { class: 'fault' }, 'Atlas could not make the map. ' + why(error)))
      this.draw()
    }
  }

  // The page ----------------------------------------------------------------------------------------

  private busy(text: string) {
    this.said.textContent = text + '…'
    this.body.setAttribute('aria-busy', 'true')
    this.go.disabled = true
  }

  private draw() {
    const { source } = this
    this.body.removeAttribute('aria-busy')
    this.dialog.classList.toggle('has', !!source)
    this.go.disabled = !source
    this.said.textContent = stays() + (source && !phone.matches ? ` ${ctrl}Enter shows your map.` : '')
    const close = button('×', () => this.dialog.close(), { class: 'close', 'aria-label': 'Close' })
    const file = (props = {}) => button('Choose a file', () => this.pick.click(), props)
    if (!source) {
      this.head.replaceChildren(
        el('h2', { id: 'own-title' }, 'Use your data'),
        el(
          'p',
          {},
          'Drop a file here: an Excel workbook, an ArchiMate model, CSV or JSON. You can also paste rows from a sheet.',
        ),
        close,
      )
      this.text.hidden = false
      this.under.replaceChildren(
        file({ class: 'solid' }),
        button('Load an example sheet', () => void this.example()),
      )
      this.right.replaceChildren(help())
      return
    }
    if (!this.named) this.name.value = source.title
    if (!this.dated) this.date.input.value = lastDay(source.date) ?? today()
    this.date.says(this.dated ? '' : source.dated)
    this.back.hidden = !source.changed
    this.head.replaceChildren(
      el(
        'div',
        { class: 'own-file' },
        el('h2', { id: 'own-title' }, source.file),
        el('span', {}, kindOf(source)),
        file(),
        button('Start again', () => {
          this.clear()
          this.text.focus()
        }),
      ),
      el('p', { class: 'count', tabindex: -1 }, sizeOf(source.atlas)),
      close,
    )
    this.text.hidden = typeof source.data !== 'string'
    const parts = [
      [this.left, this.under, () => this.tree(source.atlas)],
      [this.right, this.right, () => [...this.questions(source), ...this.sheets(source), ...views(source)]],
    ] as const
    // On a phone, the two columns are one, and the body scrolls.
    swap(
      () => this.body,
      () => {
        for (const [scroller, box, make] of parts)
          swap(
            () => scroller,
            () => box.replaceChildren(...make()),
          )
      },
    )
  }

  /** A part that the user opens and closes. It stays so after a new reading. */
  private fold(key: string, open: boolean, summary: HTMLElement[], ...inside: HTMLElement[]) {
    const box = el(
      'details',
      { open: this.opened.get(key) ?? open },
      el('summary', { 'data-key': key }, ...summary),
      ...inside,
    )
    box.addEventListener('toggle', () => this.opened.set(key, box.open))
    return box
  }

  // The tree ----------------------------------------------------------------------------------------

  /**
   * The first domains and groups with their sizes. When a level is wrong, it is easy to see here. On a phone the
   * questions stand below the tree, so the tree is short.
   */
  private tree(atlas: Atlas) {
    const { nodes, domains } = atlas.full
    const below = new Map<string, number>()
    const size = (n: Node): number => {
      const all = n.children.reduce((a, c) => a + size(c) + 1, 0)
      below.set(n.id, all)
      return all
    }
    domains.forEach(size)
    const each: number[] = []
    for (const n of nodes) each[n.depth - 1] = (each[n.depth - 1] ?? 0) + 1
    // One item for each capability that is open to see, and one for those that are not in the list yet.
    const item = (id: string, level: number, props: Record<string, unknown>, ...inside: HTMLElement[]) =>
      el(
        'div',
        {
          role: 'treeitem',
          class: 'own-item',
          'aria-level': level,
          tabindex: id === this.at ? 0 : -1,
          'data-key': id,
          ...props,
        },
        ...inside,
      )
    const fill = (ul: HTMLElement, all: readonly Node[], first: boolean, key: string, level: number) => {
      const most = level > 1 ? 3 : phone.matches ? 6 : 16
      const some = this.opened.get(key + ' all')
        ? all
        : all.slice(0, all.length > most + 1 ? most : undefined)
      const rows = some.map((n, i) => {
        const count = below.get(n.id)!
        const id = 'tree ' + n.id
        const name = el('span', {}, n.name)
        if (!count) return el('li', { role: 'none' }, item(id, level, {}, name))
        const top = first && !i
        const row = item(
          id,
          level,
          { 'aria-label': n.name + ', ' + caps(count), onclick: () => turn() },
          name,
          el('small', {}, number(count)),
        )
        const li = el('li', { role: 'none' }, row)
        const show = (open: boolean) => {
          row.setAttribute('aria-expanded', String(open))
          if (!open) return row.nextElementSibling?.remove()
          const group = el('ul', { role: 'group' })
          fill(group, n.children, top, id, level + 1)
          li.append(group)
        }
        const turn = () => {
          const open = row.getAttribute('aria-expanded') !== 'true'
          this.opened.set(id, open)
          show(open)
        }
        show(this.opened.get(id) ?? top)
        return li
      })
      const rest = all.length - some.length
      const more = () => {
        this.opened.set(key + ' all', true)
        fill(ul, all, first, key, level)
        // The keys go on with the first capability that was not there.
        ul.children[some.length].querySelector<HTMLElement>('.own-item')!.focus()
      }
      if (rest)
        rows.push(
          el(
            'li',
            { role: 'none' },
            item(
              key + ' more',
              level,
              { class: 'own-item own-more', onclick: more },
              el('span', {}, 'and ' + number(rest) + ' more'),
            ),
          ),
        )
      ul.replaceChildren(...rows)
    }
    const tree = el('ul', {
      role: 'tree',
      class: 'own-tree',
      'aria-label': 'The map',
      onkeydown: (e: KeyboardEvent) => this.walk(tree, e),
      onfocusin: (e: FocusEvent) => {
        const now = (e.target as HTMLElement).closest<HTMLElement>('.own-item')
        if (!now) return
        for (const o of tree.querySelectorAll('[tabindex="0"]')) o.setAttribute('tabindex', '-1')
        now.tabIndex = 0
        this.at = now.dataset.key!
      },
    })
    fill(tree, domains, !phone.matches, 'top', 1)
    if (!tree.querySelector('[tabindex="0"]')) tree.querySelector<HTMLElement>('.own-item')!.tabIndex = 0
    return [
      el('h3', {}, 'The map'),
      ...(each.length > 1
        ? [
            el(
              'p',
              { class: 'own-levels' },
              ...each.map((n, i) => el('span', {}, 'Level ' + (i + 1) + ' ', el('b', {}, number(n)))),
            ),
          ]
        : []),
      tree,
    ]
  }

  /** The keys in the tree. The tree is one stop for Tab, and the arrows go from one capability to the next. */
  private walk(tree: HTMLElement, e: KeyboardEvent) {
    const now = (e.target as HTMLElement).closest<HTMLElement>('.own-item')
    if (!now || e.ctrlKey || e.metaKey || e.altKey) return
    const all = [...tree.querySelectorAll<HTMLElement>('.own-item')]
    const at = all.indexOf(now)
    const open = now.getAttribute('aria-expanded')
    const above = () =>
      now.closest('[role="group"]')?.parentElement?.querySelector<HTMLElement>('.own-item')
    const go: Record<string, () => void> = {
      ArrowDown: () => all[at + 1]?.focus(),
      ArrowUp: () => all[at - 1]?.focus(),
      Home: () => all[0].focus(),
      End: () => all.at(-1)!.focus(),
      ArrowRight: () => (open === 'true' ? all[at + 1]?.focus() : open && now.click()),
      ArrowLeft: () => (open === 'true' ? now.click() : above()?.focus()),
      Enter: () => now.click(),
      ' ': () => now.click(),
    }
    if (!Object.hasOwn(go, e.key)) return
    e.preventDefault()
    go[e.key]()
  }

  // The questions -----------------------------------------------------------------------------------

  private questions(source: Source) {
    const { asks, tells, alsoDid } = source
    const choose = (q: Question, id: string) => void this.change((s) => s.answer(q, id))
    const out: HTMLElement[] = []
    if (asks.length)
      out.push(
        el('h3', {}, plural(asks.length, 'question can', 'questions can') + ' change a number or a name'),
        el(
          'p',
          {},
          'You do not have to answer. The most probable answer is chosen' +
            (asks.some((q) => q.choices.some((c) => c.gives)) ? ', and you see what a choice gives.' : '.'),
        ),
        ...asks.map((q) => ask(source, q, choose)),
      )
    out.push(...checks(source))
    // A model in JSON or ArchiMate has no columns, and so no questions about them.
    if (!out.length && (source.reading || alsoDid.length))
      out.push(
        el(
          'h3',
          {},
          source.reading ? 'CapViz has no question about your data' : 'How CapViz read this model',
        ),
      )
    if (alsoDid.length) {
      const say = (n: string) => el('li', {}, n.replace(/\.?$/, '.'))
      out.push(
        el(
          'ul',
          { class: 'own-notes' },
          ...alsoDid.slice(0, 3).map(say),
          alsoDid.length > 3 &&
            el(
              'li',
              {},
              this.fold(
                'notes',
                false,
                [el('span', {}, plural(alsoDid.length - 3, 'more note'))],
                el(
                  'ul',
                  {},
                  ...alsoDid.slice(3, 60).map(say),
                  alsoDid.length > 60 && el('li', {}, 'And ' + number(alsoDid.length - 60) + ' more.'),
                ),
              ),
            ),
        ),
      )
    }
    if (tells.length)
      out.push(
        this.fold(
          'tells',
          false,
          [
            el(
              'span',
              {},
              plural(tells.length, 'other thing') +
                ' that ' +
                (tells.length === 1 ? 'is' : 'are') +
                ' good to know',
            ),
          ],
          ...tells.map((q) => ask(source, q, choose)),
        ),
      )
    return out.length ? [el('section', { class: 'own-asks', 'aria-label': 'Questions' }, ...out)] : []
  }

  // The sheets and the columns ----------------------------------------------------------------------

  private sheets(source: Source) {
    const { reading } = source
    if (!reading) return []
    const one = reading.sheets.length === 1
    return [
      el(
        'section',
        { class: 'own-sheets', 'aria-label': 'Sheets and columns' },
        el('h3', {}, one ? 'How CapViz reads your columns' : 'How CapViz reads your sheets and columns'),
        el('p', {}, 'Is something wrong? Choose what it really is. CapViz reads the data again.'),
        ...reading.sheets.map((s) => this.sheet(source, s, one)),
      ),
    ]
  }

  private sheet(source: Source, s: SheetReading, one: boolean) {
    const columns = source.reading!.columns.filter((c) => c.sheet === s.name)
    const table = () => el('div', { class: 'own-columns' }, ...columns.map((c) => this.column(source, c)))
    if (one && !s.name) return table()
    const id = 'sheet ' + s.name
    const use = el(
      'select',
      {
        'aria-label': 'What the sheet ' + s.name + ' is for',
        'data-key': id,
        onchange: () => void this.change((r) => r.sheet(s.name, use.value as SheetUse), id),
      },
      ...sheetUses.map(([v, label]) => el('option', { value: v }, label)),
    )
    use.value = s.use
    const key = 'columns ' + s.name
    const open = this.opened.get(key) ?? s.use === 'capabilities'
    const says = s.says.charAt(0).toUpperCase() + s.says.slice(1) + '.'
    return el(
      'div',
      { class: 'own-sheet' },
      el(
        'div',
        { class: source.isNew(s) ? 'own-column new' : 'own-column' },
        el(
          'div',
          { class: 'own-what' },
          el('b', {}, s.name),
          el('small', {}, says + (s.hidden ? '' : ' ' + plural(s.rows, 'row') + '.')),
        ),
        use,
        columns.length > 0 &&
          button(
            plural(columns.length, 'column'),
            () => {
              this.opened.set(key, !open)
              this.no = undefined
              this.draw()
            },
            { class: 'own-fold', 'aria-expanded': String(open), 'data-key': key },
          ),
        this.reason(id),
      ),
      open && columns.length > 0 && table(),
    )
  }

  private column(source: Source, c: ColumnReading) {
    const name = c.name || 'Column without a heading'
    const id = 'column ' + c.sheet + '\n' + c.name
    const use = el(
      'select',
      {
        'aria-label': 'What the column ' + name + ' is',
        'data-key': id,
        onchange: () => void this.change((r) => r.column(c, use.value), id),
      },
      ...optionsFor(source.reading!, c).flatMap(({ group, options }): HTMLElement[] => {
        const list = options.map(([v, label]) => el('option', { value: v }, label))
        return group ? [el('optgroup', { label: group }, ...list)] : list
      }),
    )
    use.value = valueOf(source.reading!, c)
    const share = Math.round(c.filled * 100)
    return el(
      'div',
      { class: 'own-column' + (source.isNew(c) ? ' new' : '') + (c.use === 'skip' ? ' off' : '') },
      el(
        'div',
        { class: 'own-what' },
        el('b', {}, name),
        el('small', {}, share || !c.filled ? share + '% filled' : 'less than 1% filled'),
      ),
      el('div', { class: 'own-eg' }, c.examples.join(' · ') || 'No values'),
      use,
      el('div', { class: 'own-says' }, c.says.charAt(0).toUpperCase() + c.says.slice(1) + '.'),
      this.reason(id),
    )
  }
}

/** Which views this data opens, and which columns would open more. */
function views({ atlas, reading }: Source) {
  const all = overview(atlas)
  const ready = all.filter((s) => s.ready)
  const more = new Map<string, number>()
  for (const { view, ready, missing } of all) {
    if (ready || missing.length !== 1) continue
    const ch = viewOf(view).channels.find((c) => c.key === missing[0].channel)
    if (!ch) continue
    const label = ch.kind === 'links' ? 'Links between capabilities' : meanings[ch.roles?.[0] ?? '']
    if (label) more.set(label, (more.get(label) ?? 0) + 1)
  }
  const best = [...more].sort((a, b) => b[1] - a[1]).slice(0, 5)
  return [
    el(
      'section',
      { class: 'own-views', 'aria-label': 'Views' },
      el('h3', {}, ready.length + ' of ' + all.length + ' views can show this'),
      best.length > 0 &&
        el(
          'p',
          {},
          (reading ? 'One more column opens' : 'More data opens') +
            ' more views: ' +
            best
              .map(([label, n]) => label.charAt(0).toLowerCase() + label.slice(1) + ' (' + n + ')')
              .join(', ') +
            '.',
        ),
      el('ul', { class: 'chips' }, ...ready.map((s) => el('li', {}, viewOf(s.view).title))),
    ),
  ]
}

const help = () =>
  el(
    'div',
    { class: 'own-help' },
    el('h3', {}, 'What CapViz reads'),
    el(
      'dl',
      {},
      ...[
        ['Domain, Group, Capability', 'The levels of the map, from the top down'],
        ['Maturity, Target, Importance', 'Numbers on a scale'],
        ['Cost, People', 'Amounts'],
        ['Assessed', 'A date'],
        ['Owner, Systems, Journeys', 'Names, with a semicolon between them'],
        ['Needs', 'Other capabilities. Add the delay in brackets: Booking (4 h)'],
      ].flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)]),
    ),
    el(
      'p',
      {},
      'Only the names are necessary. The headings can be different, other sheets can have more, and you see how CapViz read each column.',
    ),
  )
