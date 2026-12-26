import { modelCount } from '@trohde/capviz'
import type { CapabilityInput, CapabilityNode, Edit } from '@trohde/capviz'
import { dateField, lastDay } from './dates.js'
import { copy as copyText, el, get, plural, toast } from './dom.js'
import {
  called,
  amounts,
  capabilities,
  changed,
  columnsOf,
  commaIn,
  copies,
  filters,
  firstLevels,
  groupsOf,
  hitsOf,
  indent,
  keepCalculated,
  keepType,
  limitsOf,
  mergeInto,
  namesWith,
  moveTo,
  nameColumn,
  noFilter,
  openTo,
  outdent,
  put,
  read,
  removeAll,
  rowsOf,
  Sheet,
  shift,
  short,
  shows,
  sorted,
  targets,
  tests,
  tops,
  twoWays,
  usesComma,
  within,
  wordsOf,
} from './editor-data.js'
import type { Column, Condition, Filter, Order, Row } from './editor-data.js'
import { linkForm } from './editor-links.js'
import type { Links, Place, Way } from './editor-links.js'
import {
  columnDialog,
  conditionPanel,
  pasteDialog,
  phoneSheet,
  renamePanel,
  swatches,
} from './editor-dialogs.js'
import { Later } from './editor-later.js'
import {
  addLines,
  matchLines,
  linkText,
  newLines,
  readCells,
  readLines,
  readSheet,
  readTree,
  writeCells,
} from './editor-paste.js'
import type { Pasted } from './editor-paste.js'
import { ask, marked, menu, panel, released, Suggest } from './editor-parts.js'
import type { Item } from './editor-parts.js'
import type { Work } from './work.js'

/** What the user chose for the columns. It belongs to the model, but it is not a part of it. */
interface Prefs {
  order: string[]
  hidden: string[]
  /** The links are hidden in a model without them, until the user wants to see their columns. */
  shown?: string[]
  widths: Record<string, number>
}
/** A new capability that has no name yet. It is only in the grid. */
interface Draft {
  parent: string | null
  at: number
}
interface Cell {
  id: string | null
  column: Column
  input: HTMLInputElement | HTMLTextAreaElement
  /** The text at the time when the cell opened. A field can change the line ends, and that is no change of a user. */
  was: string
  box: HTMLElement
  suggest?: Suggest
  /** The user started to write at once, so the arrows leave the cell. */
  quick: boolean
}
/** The elements of one row. */
interface Strip {
  box: HTMLElement
  cells: HTMLElement[]
  /** What each cell shows now, and how the row is marked, to leave out a write that changes nothing. */
  now: string[]
  marks: string
  kind: string
  id: string | null
}

const widths: Record<Column['type'], number> = {
  name: 320,
  number: 88,
  category: 118,
  date: 104,
  text: 220,
  series: 104,
  names: 190,
}
const mac = /Mac|iP(hone|ad)/.test(navigator.platform)
const ctrl = mac ? '⌘' : 'Ctrl+'
const phone = matchMedia('(max-width: 640px)')
const add = (a: number, b: number) => Math.round((a + b) * 1e9) / 1e9
const firstName = 'Type the name of your first capability'
/** From this number of capabilities, Atlas keeps a version before it changes them together. */
const large = 100

/**
 * The editor of a capability model: one grid with the tree at the left and the columns beside it. It draws only the
 * rows on the screen. Each change goes through `work`, so it has an undo.
 */
export class Editor {
  readonly later = new Later(get('table'))
  private readonly root = get('table')
  private sheet: Sheet | null = null
  private seen: unknown = null

  private all: Column[] = []
  private columns: Column[] = [nameColumn]
  /** The user hid, moved or widened a column. */
  private arranged = false
  private prefs: Prefs = { order: [], hidden: ['f:short', 'f:description'], widths: {} }
  /** The value column on a phone. */
  private beside = ''

  private readonly opened = new Set<string>()
  private filter: Filter = noFilter
  /** What the filter found at the time when the user set it. A row does not go away while the user works on it. */
  private hits: Set<string> | null = null
  /** What the filter found, and a change took away. An undo brings it back. */
  private readonly gone = new Set<string>()
  private readonly shut = new Set<string>()
  private readonly wide = new Set<string>()
  private order: Order | null = null
  private flat: string[] | null = null
  private lines: (Row | null)[] = []
  private readonly places = new Map<string | null, number>()

  /** The active cell. A row of `null` is the new capability without a name, or nothing. */
  private row: string | null = null
  private col = 'name'
  private top = false
  private anchor: { row: string | null; col: string } = { row: null, col: 'name' }
  private readonly picked = new Set<string>()
  private kept = new Set<string>()
  private span: [number, number] = [0, 0]
  private whole = false

  private draft: Draft | null = null
  /** The row that gets the focus again when the user leaves the new one. */
  private from: string | null = null
  private cell: Cell | null = null
  private cut: { ids: Set<string>; text: string } | null = null
  /** The rows that the user copied, and the model at that moment. */
  private copied: { ids: string[]; text: string; sheet: Sheet } | null = null
  /** The text that the editor put in the clipboard. */
  private text: string | null = null
  private leave = false
  /** The selection of the page that the grid knows. */
  private heard: string | null = null
  private telling = 0
  /** The last change was an undo or a redo, so the grid shows what came back. */
  private stepped = false
  private typing = 0

  // The parts of the page
  private readonly find = el('input', {
    type: 'search',
    'aria-label': 'Filter by name',
    placeholder: 'Filter by name',
    autocomplete: 'off',
    // The letter paints first, and then the rows follow.
    oninput: () => {
      clearTimeout(this.typing)
      this.typing = window.setTimeout(() => this.found(), 50)
    },
    onkeydown: (e: KeyboardEvent) => this.findKey(e),
  })
  private readonly levels = el('div', { class: 'ed-levels', role: 'group', 'aria-label': 'Levels to show' })
  private readonly chips = el('div', { class: 'ed-chips', hidden: true })
  private readonly head = el('div', { class: 'ed-head', role: 'row', 'aria-rowindex': 1 })
  private readonly body = el('div', { class: 'ed-rows', role: 'rowgroup' })
  private readonly grid = el(
    'div',
    {
      class: 'ed-grid',
      role: 'treegrid',
      'aria-label': 'Capabilities',
      'aria-multiselectable': 'true',
      'aria-describedby': 'ed-help',
    },
    el('div', { role: 'rowgroup', class: 'ed-top' }, this.head),
    this.body,
  )
  /** What a person can do in an empty model. */
  private readonly start = el(
    'div',
    { class: 'ed-start', hidden: true },
    el('p', { class: 'keys' }, 'Enter makes the next capability. Tab puts it one level down.'),
    el('p', {}, 'Or paste rows of a spreadsheet, or a list. Spaces before a name make the levels:'),
    el('pre', {}, 'Sales\n    Pipeline\n    Offers\nService'),
    el('button', { type: 'button', onclick: () => void this.pasteClipboard() }, 'Paste from the clipboard'),
  )
  private readonly box = el('div', { class: 'ed-box' }, this.grid, this.start)
  private readonly line = el('div', { class: 'ed-line', hidden: true })
  private readonly status = el('p', { class: 'ed-status', role: 'status' })
  private readonly bulk = el('div', {
    class: 'ed-bulk',
    role: 'group',
    'aria-label': 'Selected capabilities',
    'aria-keyshortcuts': 'F6',
    hidden: true,
  })
  private readonly date = dateField((asOf) => {
    this.finish()
    this.work.edit([{ do: 'about', values: { asOf } }], 'Change the date of the values')
  })
  private readonly foot = el('div', { class: 'ed-foot' }, this.status, this.date.box, this.bulk)
  private readonly strips = new Map<string | null, Strip>()
  private pool: Strip[] = []

  constructor(
    private readonly work: Work,
    private readonly select: (id: string) => void,
  ) {
    // The page closes with a cell still open. What the user typed is a change too, and the model must have it in time.
    addEventListener('pagehide', () => this.open && this.finish(), { capture: true })
    this.root.append(
      el(
        'div',
        { class: 'ed-bar' },
        el('label', { class: 'ed-find' }, this.find),
        el(
          'button',
          { type: 'button', id: 'ed-filter', 'aria-haspopup': 'menu', onclick: () => this.filterMenu() },
          'Filter',
        ),
        this.levels,
        el('span', { class: 'grow' }),
        el(
          'button',
          { type: 'button', id: 'ed-add', 'aria-haspopup': 'menu', onclick: () => this.addMenu() },
          'Add',
        ),
        el(
          'button',
          { type: 'button', id: 'ed-columns', 'aria-haspopup': 'menu', onclick: () => this.columnsMenu() },
          'Columns',
        ),
      ),
      this.chips,
      this.box,
      this.foot,
      el(
        'p',
        { id: 'ed-help', class: 'hush' },
        'Arrow keys move. Type to write. In the name column, Enter adds a capability, and Tab changes its level. ' +
          'Shift and F10 opens the menu. Press Escape and then Tab to leave the grid.',
      ),
    )
    work.on(({ reason, label }) => {
      if (reason === 'open') return this.reset()
      const back = reason === 'undo' || reason === 'redo'
      if (this.open) this.stepped = back
      // Also without the list, the user must know what went back.
      if (back) toast((reason === 'undo' ? 'Undone: ' : 'Done again: ') + label)
    })
    let frame = 0
    this.box.addEventListener('scroll', () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => this.paint())
    })
    new ResizeObserver(() => this.open && this.sheet && this.paint()).observe(this.box)
    phone.addEventListener('change', () => this.open && this.fresh())
    this.grid.addEventListener('keydown', (e) => this.key(e))
    this.grid.addEventListener('pointerdown', (e) => this.press(e))
    this.grid.addEventListener('dblclick', (e) => this.twice(e))
    this.grid.addEventListener('contextmenu', (e) => this.context(e))
    this.grid.addEventListener('click', (e) => this.tap(e))
    // A key can also open the menu, or leave the cell of a quote.
    this.root.addEventListener('copy', (e) => this.onCopy(e, false))
    this.root.addEventListener('cut', (e) => this.onCopy(e, true))
    this.root.addEventListener('paste', (e) => this.onPaste(e))
    this.makeBulk()
  }

  // Open and refresh ---------------------------------------------------------------------------------

  get open() {
    return !this.root.hidden
  }

  toggle(on: boolean, selected: string | null) {
    if (!on) this.finish()
    const was = this.open
    this.root.hidden = !on
    get('table-open').setAttribute('aria-pressed', String(on))
    if (!on) return
    this.show(selected)
    // The keyboard goes into the grid when the user opens the editor.
    if (!was && !phone.matches) this.focus()
    // On a phone, the list is below the view.
    if (!was && phone.matches) this.root.scrollIntoView()
  }

  /** Another model is open. Nothing of the old one stays. */
  private reset() {
    this.close()
    Object.assign(this, {
      sheet: null,
      seen: null,
      filter: noFilter,
      hits: null,
      order: null,
      flat: null,
      row: null,
      col: 'name',
      top: false,
      whole: false,
      span: [0, 0],
      draft: null,
      cut: null,
      copied: null,
      arranged: false,
      heard: null,
      beside: '',
    })
    this.find.value = ''
    for (const s of [this.opened, this.shut, this.wide, this.picked, this.kept, this.gone]) s.clear()
    const saved = this.work.extra.get<Prefs>('columns')
    this.prefs = {
      order: [...(saved?.order ?? [])],
      hidden: [...(saved?.hidden ?? ['f:short', 'f:description'])],
      shown: [...(saved?.shown ?? [])],
      widths: { ...saved?.widths },
    }
    this.box.scrollTo(0, 0)
  }

  /** The model or the selection of the page changed. */
  show(selected: string | null) {
    if (!this.open) return
    if (this.seen !== this.work.atlas) this.refresh()
    if (selected === this.heard) return
    this.heard = selected
    if (selected && selected !== this.row) this.go(selected)
  }

  private refresh() {
    const old = this.sheet
    const sheet = new Sheet(this.work.atlas)
    const had = this.grid.contains(document.activeElement)
    this.seen = this.work.atlas
    this.sheet = sheet
    if (!old) this.later.first = sheet.nodes.length > 500 ? 500 : 0
    if (old) {
      // A new capability is there for the user, also when a filter would not find it. After an undo, the list has what
      // it had before.
      const came = this.stepped && filters(this.filter) ? hitsOf(sheet, this.filter, this.all) : null
      if (this.hits || this.flat)
        for (const n of sheet.nodes)
          if (!old.order.has(n.id) && (!came || came.has(n.id) || this.gone.has(n.id))) {
            this.hits?.add(n.id)
            this.flat?.push(n.id)
          }
    } else {
      for (const id of openTo(sheet, firstLevels(sheet))) this.opened.add(id)
    }
    for (const s of [this.opened, this.picked, this.kept])
      for (const id of s) if (!sheet.order.has(id)) s.delete(id)
    if (this.hits)
      this.hits = new Set([...this.hits].filter((id) => sheet.order.has(id) || (this.gone.add(id), false)))
    if (this.flat) this.flat = this.flat.filter((id) => sheet.order.has(id))
    if (sheet.blank && !this.draft) this.draft = { parent: null, at: 0 }
    const at = this.places.get(this.row) ?? 0
    const lost = this.row !== null && !sheet.order.has(this.row)
    // The first row on the screen that did not change its place holds the others, so a move does not move the list.
    const still = this.lines
      .slice(Math.ceil(this.box.scrollTop / this.height))
      .find((r) => r && sheet.order.has(r.id) && !this.picked.has(r.id))
    this.arrange()
    this.build(still?.id)
    if (lost || (this.row === null && !this.draft)) {
      const next = this.lines[Math.min(at, this.lines.length - 1)] ?? this.lines[0]
      this.put(next?.id ?? null, this.col, false, lost)
    }
    this.draw()
    if (old && this.stepped && !sheet.blank) {
      const ids = changed(old, sheet)
      if (ids.length && !ids.includes(this.row ?? '')) {
        // A filter shows only what it found, also after an undo.
        const list = tops(sheet, ids)
          .map((n) => n.id)
          .filter((id) => !this.hits || this.places.has(id))
        if (list.length) this.go(list[0])
        if (list.length > 1) this.pick(list, this.col)
        this.bring()
        this.paint()
        this.mark()
      }
    }
    this.stepped = false
    // The row with the focus can be away now, for example after an undo.
    if (had && !this.cell) this.focus()
  }

  /** The names and the places of the columns. A new column comes at the end, and the others keep their places. */
  private arrange() {
    const all = columnsOf(this.sheet!.atlas)
    const keys = new Set(all.map((c) => c.key))
    const order = this.prefs.order.filter((k) => keys.has(k))
    const known = new Set(order)
    const more = all.filter((c) => !known.has(c.key)).map((c) => c.key)
    // The texts about a capability stay behind the values.
    if (order.length) {
      const end = order.findIndex((k) => k.startsWith('f:'))
      order.splice(end < 0 ? order.length : end, 0, ...more)
    } else order.push(...more)
    this.prefs.order = order
    const by = new Map(all.map((c) => [c.key, c]))
    this.all = order.map((k) => by.get(k)!)
    if (!this.all.length || this.all[0].kind !== 'name')
      this.all = [nameColumn, ...this.all.filter((c) => c.kind !== 'name')]
    let shown = this.all.filter((c) => c.kind === 'name' || !this.hidden(c))
    if (phone.matches) {
      const one =
        shown.find((c) => c.key === this.beside) ?? shown.find((c) => c.type === 'number') ?? shown[1]
      this.beside = one?.key ?? ''
      shown = one && one.kind !== 'name' ? [shown[0], one] : [shown[0]]
    }
    this.columns = shown
    if (!shown.some((c) => c.key === this.col)) this.col = 'name'
    this.span = [Math.min(this.span[0], shown.length - 1), Math.min(this.span[1], shown.length - 1)]
  }
  private hidden(c: Column) {
    const { hidden, shown } = this.prefs
    if (c.kind === 'link' && !this.sheet!.atlas.links.length && !shown?.includes(c.key)) return true
    return hidden.includes(c.key)
  }
  private keepPrefs() {
    // A sample has no place for this. It gets one with its first change.
    this.arranged = true
    if (this.work.card) this.work.extra.set('columns', this.prefs)
  }

  /** The rows, from the tree, the filter and the order. */
  private build(still = this.row) {
    const sheet = this.sheet!
    const h = this.height
    const was = this.places.get(still)
    const before = was === undefined ? -1 : was * h - this.box.scrollTop
    const rows: (Row | null)[] = rowsOf(sheet, {
      open: this.opened,
      hits: this.hits,
      shut: this.shut,
      wide: this.wide,
      flat: this.flat,
    })
    if (this.draft) rows.splice(this.draftPlace(rows as Row[]), 0, null)
    this.lines = rows
    this.places.clear()
    rows.forEach((r, i) => this.places.set(r?.id ?? null, i))
    this.body.style.height = rows.length * h + 'px'
    this.grid.setAttribute('aria-rowcount', String(rows.length + 1))
    // One row keeps its place on the screen when others come or go above it.
    const now = this.places.get(still)
    if (now !== undefined && before >= 0 && before < this.box.clientHeight) {
      const to = now * h - before
      if (Math.abs(to - this.box.scrollTop) > 0.5) this.box.scrollTop = to
    }
  }
  private draftPlace(rows: readonly Row[]) {
    const { parent, at } = this.draft!
    if (this.flat) return Math.max(0, rows.findIndex((r) => r.id === this.from) + 1)
    const list = this.sheet!.kids(parent)
    for (let i = at - 1; i >= 0; i--) {
      const start = rows.findIndex((r) => r.id === list[i]?.id)
      if (start < 0) continue
      let end = start + 1
      while (end < rows.length && rows[end].level > rows[start].level) end++
      return end
    }
    return parent === null ? 0 : rows.findIndex((r) => r.id === parent) + 1
  }
  private get draftLevel() {
    const p = this.draft?.parent
    return this.flat ? 1 : p ? this.sheet!.node(p)!.depth + 1 : 1
  }

  /** Draw all again: another model, other columns or another width. */
  private fresh() {
    if (!this.sheet) return
    this.arrange()
    this.build()
    this.draw()
  }
  private draw() {
    this.start.hidden = !this.sheet!.blank
    this.bars()
    this.headers()
    const template = this.columns
      .map((c) => {
        const w = this.width(c)
        return c.kind === 'name' ? `minmax(${w}px, 1fr)` : w + 'px'
      })
      .join(' ')
    if (this.grid.style.getPropertyValue('--cols') !== template)
      this.grid.style.setProperty('--cols', template)
    this.grid.style.minWidth = this.columns.reduce((a, c) => a + this.width(c), 0) + 'px'
    this.grid.setAttribute('aria-colcount', String(this.columns.length))
    this.paint()
    this.mark()
  }
  private width(c: Column) {
    if (phone.matches) return c.kind === 'name' ? 180 : 96
    const own = this.prefs.widths[c.key]
    if (own) return own
    // On a small screen, the name leaves space for two or three values.
    // A list without a tree also has the path beside the name.
    if (c.kind === 'name') {
      const all = this.box.clientWidth || 720
      return Math.round(
        this.flat ? Math.max(260, all * 0.58) : Math.max(200, Math.min(widths.name, all * 0.44)),
      )
    }
    return widths[c.type]
  }
  private get height() {
    return phone.matches ? 46 : 30
  }

  // Paint --------------------------------------------------------------------------------------------

  private paint() {
    if (!this.sheet || !this.open) return
    const h = this.height
    const { scrollTop, clientHeight } = this.box
    const first = Math.max(0, Math.floor(scrollTop / h) - 5)
    const last = Math.min(this.lines.length - 1, Math.ceil((scrollTop + clientHeight) / h) + 5)
    const want = new Set<string | null>()
    for (let i = first; i <= last; i++) want.add(this.lines[i]?.id ?? null)
    // The active row stays in the page when it is not on the screen, so the focus stays too.
    if (this.places.has(this.row)) want.add(this.row)
    if (this.draft) want.add(null)
    for (const [id, s] of this.strips)
      if (!want.has(id) || s.cells.length !== this.columns.length) {
        this.strips.delete(id)
        if (s.cells.length === this.columns.length && this.pool.length < 80) {
          this.pool.push(s)
          s.box.className = s.kind = ''
          s.box.removeAttribute('data-id')
        } else s.box.remove()
      }
    this.pool = this.pool.filter((s) => s.cells.length === this.columns.length || (s.box.remove(), false))
    for (const id of want) {
      const i = this.places.get(id)!
      let s = this.strips.get(id)
      if (!s) {
        s = this.pool.pop() ?? this.strip()
        s.id = id
        this.strips.set(id, s)
        s.box.hidden = false
        if (!s.box.isConnected) this.body.append(s.box)
      }
      this.fill(s, this.lines[i], i)
    }
    for (const s of this.pool) s.box.hidden = true
    this.marks()
  }

  private strip(): Strip {
    const cells = this.columns.map((c, i) =>
      el('div', {
        role: c.kind === 'name' ? 'rowheader' : 'gridcell',
        'aria-colindex': i + 1,
        class: 'ed-cell',
      }),
    )
    return {
      box: el('div', { class: 'ed-row', role: 'row' }, ...cells),
      cells,
      now: [],
      marks: '',
      kind: '',
      id: null,
    }
  }

  private fill(s: Strip, row: Row | null, i: number) {
    const { box } = s
    const top = i * this.height + 'px'
    if (box.style.top !== top) box.style.top = top
    const set = (name: string, value: string | null) => {
      if (box.getAttribute(name) === value) return
      if (value === null) box.removeAttribute(name)
      else box.setAttribute(name, value)
    }
    set('aria-rowindex', String(i + 2))
    set('data-id', row?.id ?? null)
    set('aria-level', String(row?.level ?? this.draftLevel))
    set('aria-expanded', row?.kids ? String(row.open) : null)
    set('aria-posinset', row ? String(row.pos) : null)
    set('aria-setsize', row ? String(row.of) : null)
    const kind =
      'ed-row' +
      (!row ? ' draft' : this.sheet!.levels > 1 ? ' l' + Math.min(3, row.level) : '') +
      (row?.dim ? ' dim' : '') +
      (row && this.cut?.ids.has(row.id) ? ' cut' : '') +
      (this.flat ? ' flat' : '')
    if (s.kind !== kind) {
      s.kind = box.className = kind
      s.marks = ''
    }
    this.columns.forEach((c, k) => {
      const cell = s.cells[k]
      if (this.cell?.box === cell) return
      const [sign, make] = row ? this.content(c, row) : this.invite(c)
      const whole = c.key + '\n' + sign
      if (s.now[k] === whole) return
      s.now[k] = whole
      s.marks = ''
      cell.dataset.col = c.key
      cell.className = 'ed-cell ' + c.type
      cell.removeAttribute('title')
      if (c.type === 'series') cell.setAttribute('aria-readonly', 'true')
      else cell.removeAttribute('aria-readonly')
      cell.replaceChildren(...make(cell))
    })
  }

  /** The first row of an empty model. */
  private invite(c: Column): [string, () => (Node | string)[]] {
    if (c.kind !== 'name' || !this.sheet!.blank) return ['', () => []]
    return ['first', () => [el('span', { class: 'ed-invite' }, firstName)]]
  }
  /** A sign that is the same for the same content, and the content itself. */
  private content(c: Column, row: Row): [string, (cell: HTMLElement) => (Node | string)[]] {
    const sheet = this.sheet!
    const n = row.node
    if (c.kind === 'name') {
      const words = this.hits && !row.dim ? wordsOf(this.filter.text) : []
      const path = this.flat ? sheet.path(n) : ''
      const inside = row.kids && !row.open ? sheet.inside(n) : 0
      const color = typeof n.data.color === 'string' ? n.data.color : ''
      const sign = [n.name, row.level, row.kids, row.open, words.join(' '), path, inside, color].join('\t')
      return [
        sign,
        (cell) => {
          cell.style.setProperty('--level', String(row.level - 1))
          cell.title = path ? path + ' / ' + n.name : n.name
          const chip = color && el('i', { class: 'ed-chip', 'aria-hidden': 'true' })
          if (chip) chip.style.background = color
          return [
            el('span', { class: 'ed-grip', 'aria-hidden': 'true' }),
            el('span', {
              class: 'ed-twist' + (row.kids ? (row.open ? ' on' : ' off') : ''),
              'aria-hidden': 'true',
            }),
            ...(chip ? [chip] : []),
            el('span', { class: 'ed-name' }, ...marked(n.name, words)),
            ...(path ? [el('small', {}, path)] : []),
            ...(inside
              ? [el('small', { title: capabilities(inside) + ' inside' }, inside.toLocaleString('en-GB'))]
              : []),
          ]
        },
      ]
    }
    const s = sheet.shown(c, n)
    const sign = [s.text, s.own, s.more, s.from].join('\t')
    return [
      sign + (s.own && n.children.length ? sheet.why(c, n, s) : ''),
      (cell) => {
        if (!s.text) return []
        cell.title = sheet.why(c, n, s) + (s.more ? '. From other levels: ' + s.more : '')
        cell.classList.toggle('calc', !s.own)
        // An own value of a group hides the values below it, so it has a mark.
        if (s.own && c.kind === 'measure' && cell.title !== s.text) cell.classList.add('over')
        if (c.type === 'series') return [line(s.value as number[])]
        if (c.type === 'category') {
          const color = c.measure!.categories.find((x) => x.label === s.text)?.color
          const dot = color && el('i', { class: 'ed-chip', 'aria-hidden': 'true' })
          if (dot) dot.style.background = color
          return dot ? [dot, s.text] : [s.text]
        }
        return s.more ? [s.text, el('span', { class: 'ed-more' }, '; ' + s.more)] : [s.text]
      },
    ]
  }

  private headers() {
    this.head.replaceChildren(
      ...this.columns.map((c, i) => {
        const on = this.order?.column === c.key
        const cell = el(
          'div',
          {
            role: 'columnheader',
            'aria-colindex': i + 1,
            'aria-sort': on ? (this.order!.down ? 'descending' : 'ascending') : undefined,
            'aria-haspopup': 'menu',
            class: 'ed-cell ' + c.type + (on ? (this.order!.down ? ' down' : ' up') : ''),
            'data-col': c.key,
            title:
              c.label + (c.unit ? ', ' + c.unit : '') + (c.kind === 'link' ? linkWords[c.id as Way] : ''),
          },
          el('span', {}, c.label, c.unit && el('small', {}, ' ' + c.unit)),
          !phone.matches && el('i', { class: 'ed-size', 'aria-hidden': 'true' }),
        )
        return cell
      }),
    )
  }

  /** The selection, without other work. */
  private marks() {
    const [a, b] = this.span
    const many = this.picked.size > 1 || a !== b || this.whole
    const active = this.columns.findIndex((c) => c.key === this.col)
    for (const [id, s] of this.strips) {
      const on = id !== null && this.picked.has(id)
      const at = id === this.row && !this.top
      const sign = [on, at && active, on && many && a + '-' + b].join()
      if (s.marks === sign) continue
      s.marks = sign
      s.box.setAttribute('aria-selected', String(on))
      s.cells.forEach((cell, k) => {
        const here = at && k === active
        cell.classList.toggle('sel', on && many && k >= a && k <= b)
        cell.classList.toggle('on', here)
        if (here) cell.tabIndex = 0
        else cell.removeAttribute('tabindex')
      })
      s.box.classList.toggle('at', at)
    }
    ;[...this.head.children].forEach((cell, k) => {
      const here = this.top && k === active
      cell.classList.toggle('on', here)
      if (here) (cell as HTMLElement).tabIndex = 0
      else cell.removeAttribute('tabindex')
    })
  }

  private at() {
    const k = this.columns.findIndex((c) => c.key === this.col)
    return this.top
      ? (this.head.children[k] as HTMLElement | undefined)
      : this.strips.get(this.row)?.cells[k]
  }
  /** Put the focus on the active cell. */
  focus() {
    if (this.cell) return this.cell.input.focus({ preventScroll: true })
    // Without a row, the names of the columns have the focus, so that the keys and the undo still work.
    if (!this.at() && !this.lines.length) {
      this.top = true
      this.marks()
    }
    this.at()?.focus({ preventScroll: true })
  }
  private get column() {
    return this.columns.find((c) => c.key === this.col) ?? this.columns[0]
  }
  private get node() {
    return this.row === null ? undefined : this.sheet?.node(this.row)
  }

  /** Scroll until the active cell is on the screen. */
  private bring(middle = false) {
    const { box } = this
    const i = this.places.get(this.row)
    if (i !== undefined && !this.top) {
      const h = this.height
      const space = box.clientHeight - this.head.offsetHeight
      const y = i * h
      if (y < box.scrollTop || y + h > box.scrollTop + space)
        box.scrollTop = middle ? y - space / 2 + h / 2 : y < box.scrollTop ? y : y + h - space
    }
    const k = this.columns.findIndex((c) => c.key === this.col)
    if (k > 0) {
      const heads = this.head.children as unknown as HTMLElement[]
      const side = heads[0].offsetWidth
      const x = heads[k].offsetLeft
      const w = heads[k].offsetWidth
      if (x - side < box.scrollLeft) box.scrollLeft = x - side
      else if (x + w > box.scrollLeft + box.clientWidth) box.scrollLeft = x + w - box.clientWidth
    }
  }

  // Selection ----------------------------------------------------------------------------------------

  /** Make a cell active. `more` makes the block from the first cell to this one. */
  private put(row: string | null, col: string, more = false, tell = true) {
    this.row = row
    this.col = col
    this.top = false
    const k = this.columns.findIndex((c) => c.key === col)
    if (!more || this.anchor.row === null || !this.places.has(this.anchor.row)) {
      this.anchor = { row, col }
      this.kept.clear()
      this.whole = false
    }
    this.picked.clear()
    for (const id of this.kept) this.picked.add(id)
    const from = this.places.get(this.anchor.row),
      to = this.places.get(row)
    if (from !== undefined && to !== undefined)
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
        const r = this.lines[i]
        // A grey row is only there to show the way. It is not a part of a selection of more rows.
        if (r && (!r.dim || from === to)) this.picked.add(r.id)
      }
    const a = Math.max(
      0,
      this.columns.findIndex((c) => c.key === this.anchor.col),
    )
    this.span = this.whole ? [0, this.columns.length - 1] : [Math.min(a, k), Math.max(a, k)]
    if (tell) this.tell()
  }
  /** Select and draw it, with the focus on the active cell. */
  private to(row: string | null, col = this.col, more = false) {
    this.put(row, col, more)
    this.bring()
    this.paint()
    this.mark()
    this.focus()
  }
  /** Add one row to the selection, or take it out. */
  private also(id: string, col: string) {
    const all = new Set(this.picked)
    if (all.has(id) && all.size > 1) all.delete(id)
    else all.add(id)
    this.row = all.has(id) ? id : ([...all].at(-1) ?? id)
    this.col = col
    this.top = false
    this.anchor = { row: this.row, col }
    this.kept = all
    this.picked.clear()
    for (const x of all) this.picked.add(x)
    const k = this.columns.findIndex((c) => c.key === col)
    this.span = this.whole ? [0, this.columns.length - 1] : [k, k]
    this.tell()
    this.paint()
    this.mark()
    this.focus()
  }
  /** The view shows the active capability after a short time, so a held arrow key does not draw each one. */
  private tell() {
    clearTimeout(this.telling)
    const id = this.row
    if (id === null || id === this.heard) return
    this.telling = window.setTimeout(() => {
      this.later.run('select', () => {
        // The page has the old selection until this moment, so a change before it does not move the user back.
        if (this.row !== id || !this.sheet?.order.has(id)) return
        this.heard = id
        this.select(id)
      })
    }, 140)
  }
  /** The selected rows, in their order on the screen. */
  private chosen(): string[] {
    return this.lines.flatMap((r) => (r && this.picked.has(r.id) ? [r.id] : []))
  }

  /** Go to a capability that the user selected at another place. */
  private go(id: string) {
    const sheet = this.sheet!
    const n = sheet.node(id)
    if (!n) return
    const had = this.grid.contains(document.activeElement)
    this.finish()
    if (!this.places.has(id)) {
      if (this.flat) this.sort(null)
      if (this.hits) this.hits.add(id)
      for (let p = n.parent; p; p = p.parent) {
        this.opened.add(p.id)
        this.shut.delete(p.id)
      }
      this.build()
    }
    this.put(id, this.col, false, false)
    this.bring(true)
    this.paint()
    this.mark()
    if (had) this.focus()
  }
  /** For other parts of Atlas: go to a capability and show its row. */
  reveal(id: string) {
    this.show(this.heard)
    if (!this.sheet?.order.has(id)) return
    this.go(id)
    this.tell()
    if (!phone.matches) this.focus()
  }
  /** For other parts of Atlas, such as the checks: show only these capabilities. The title says what they are. */
  only(ids: Iterable<string>, title: string) {
    this.show(this.heard)
    if (!this.sheet) return
    if (this.order) this.sort(null)
    this.find.value = ''
    this.refilter({ ...noFilter, only: { ids: new Set(ids), label: title } })
    const first = this.lines.find((r) => r && !r.dim)
    if (first) this.reveal(first.id)
  }

  // The bars -----------------------------------------------------------------------------------------

  private bars() {
    const sheet = this.sheet!
    const n = sheet.levels
    // The buttons for the levels. A list of one level has none.
    const deep = Math.min(n, 6)
    const now = this.hits || this.flat ? -1 : this.level()
    this.levels.hidden = n < 2 || !!this.flat
    this.levels.replaceChildren(
      el('span', { 'aria-hidden': 'true' }, 'Levels'),
      ...Array.from({ length: deep }, (_, i) => {
        const l = i + 1
        const last = l === deep
        return el(
          'button',
          {
            type: 'button',
            'aria-label': last ? 'Show all levels' : l === 1 ? 'Show level 1' : 'Show levels 1 to ' + l,
            'aria-pressed': String(now === l || (last && now === n)),
            onclick: (e: MouseEvent) => {
              this.showLevels(last ? n : l)
              // After a click, the keys work in the grid. A person who pressed Enter here stays here.
              if (e.detail) this.focus()
            },
          },
          last ? 'All' : l,
        )
      }),
    )
    const count = filters(this.filter) && this.hits ? this.hits.size : 0
    const chips: (HTMLElement | false)[] = this.filter.conditions.map((q, i) => {
      const c = this.all.find((x) => x.key === q.column)
      const words = (c?.label ?? '') + ' ' + tests[q.test] + (q.value ? ' ' + q.value : '')
      return this.chip(words, () =>
        this.refilter({ ...this.filter, conditions: this.filter.conditions.filter((_, k) => k !== i) }),
      )
    })
    if (this.filter.only)
      chips.push(this.chip(this.filter.only.label, () => this.refilter({ ...this.filter, only: null })))
    if (this.order) {
      const c = this.all.find((x) => x.key === this.order!.column)
      chips.push(
        el(
          'span',
          { class: 'ed-tag' },
          'Lowest level, sorted by ' +
            (c?.label ?? '') +
            ', ' +
            sortWords(c, this.order.down).toLowerCase(),
          el(
            'button',
            { type: 'button', class: 'link', onclick: () => this.sort(null, true) },
            'Back to the tree',
          ),
        ),
      )
    }
    if ((this.hits || this.flat) && this.old())
      chips.push(
        el(
          'span',
          { class: 'ed-tag' },
          'You changed rows in this list',
          el('button', { type: 'button', class: 'link', onclick: () => this.again() }, 'Filter again'),
        ),
      )
    this.chips.hidden = !chips.length
    this.chips.replaceChildren(...chips.filter((c): c is HTMLElement => !!c))
    this.root.classList.toggle('found', !!this.hits)
    this.find.parentElement!.dataset.count = this.filter.text.trim() ? count.toLocaleString('en-GB') : ''
    get('ed-filter').classList.toggle('used', !!(this.filter.conditions.length || this.filter.only))
  }
  private chip(text: string, off: () => void) {
    return el(
      'span',
      { class: 'ed-tag' },
      text,
      el(
        'button',
        {
          type: 'button',
          class: 'close',
          'aria-label': 'Remove the filter: ' + text,
          onclick: () => {
            off()
            // This button is away now.
            this.focus()
          },
        },
        '×',
      ),
    )
  }
  private level() {
    const sheet = this.sheet!
    for (let l = 1; l <= sheet.levels; l++)
      if (sheet.nodes.every((n) => !n.children.length || this.opened.has(n.id) === n.depth < l)) return l
    return -1
  }
  private showLevels(l: number) {
    const sheet = this.sheet!
    this.shut.clear()
    this.wide.clear()
    this.opened.clear()
    for (const id of openTo(sheet, l)) this.opened.add(id)
    if (filters(this.filter)) {
      this.find.value = ''
      this.filter = noFilter
      this.hits = null
    }
    // The active row can be inside a closed one now. Then the one above it takes its place.
    this.climb()
    this.fresh()
    this.bring()
    this.paint()
  }
  private climb() {
    let n = this.node
    while (n?.parent && !this.shows(n)) n = n.parent
    if (n && n.id !== this.row) this.put(n.id, this.col)
  }
  private shows(n: CapabilityNode) {
    for (let p = n.parent; p; p = p.parent) if (!this.opened.has(p.id)) return false
    return true
  }

  /** Write the number of rows, and what the user can do with the selected ones. */
  private mark() {
    const sheet = this.sheet
    if (!sheet) return
    this.marks()
    const list = this.chosen()
    const many = list.length > 1
    this.bulk.hidden = !many
    this.status.hidden = this.date.box.hidden = many
    if (document.activeElement !== this.date.input)
      this.date.input.value = lastDay(this.work.model.asOf) ?? ''
    if (many) this.showBulk(list)
    if (sheet.blank) this.status.textContent = 'An empty model'
    // A filter finds rows of each level, also domains and groups. The words for the model are those of the picture.
    else if (this.hits)
      this.status.textContent =
        this.hits.size.toLocaleString('en-GB') + ' of ' + plural(sheet.nodes.length, 'row')
    else this.status.textContent = modelCount(this.work.atlas.full)
  }

  // Filter and sort ----------------------------------------------------------------------------------

  private refilter(f: Filter) {
    const sheet = this.sheet!
    this.finish()
    const had = this.hits
    this.filter = f
    this.shut.clear()
    this.wide.clear()
    this.gone.clear()
    this.hits = filters(f) ? hitsOf(sheet, f, this.all) : null
    if (this.order) this.flat = sorted(sheet, this.orderColumn!, this.order.down, this.hits)
    // After a filter, the row of the user is open in the tree.
    if (had && !this.hits) for (let p = this.node?.parent; p; p = p.parent) this.opened.add(p.id)
    this.stamp = this.work.atlas
    this.build()
    if (!this.places.has(this.row)) {
      const first = this.lines.find((r) => r && !r.dim) ?? this.lines[0]
      if (first) this.put(first.id, this.col, false, false)
      this.box.scrollTop = 0
    }
    this.fresh()
    this.bring()
    this.paint()
  }
  private stamp: unknown = null
  /** True when the model changed after the filter or the sort, so that the list can be another one now. */
  private old() {
    if (this.stamp === this.work.atlas || !this.sheet) return false
    const hits = filters(this.filter) ? hitsOf(this.sheet, this.filter, this.all) : null
    if (hits && this.hits && (hits.size !== this.hits.size || [...hits].some((id) => !this.hits!.has(id))))
      return true
    if (!this.order || !this.flat) return false
    const next = sorted(this.sheet, this.orderColumn!, this.order.down, hits)
    return next.some((id, i) => id !== this.flat![i])
  }
  private again() {
    this.refilter(this.filter)
    this.focus()
  }
  private get orderColumn() {
    return this.all.find((c) => c.key === this.order?.column)
  }
  private sort(order: Order | null, focus = false) {
    const was = this.order
    this.order = order
    this.flat = order ? sorted(this.sheet!, this.orderColumn!, order.down, this.hits) : null
    this.stamp = this.work.atlas
    if (was && !order) for (let p = this.node?.parent; p; p = p.parent) this.opened.add(p.id)
    this.build()
    if (!this.places.has(this.row) || order) this.put(this.lines[0]?.id ?? null, this.col, false, false)
    if (order) this.box.scrollTop = 0
    this.fresh()
    this.bring(true)
    this.paint()
    if (focus) this.focus()
  }
  private condition(column?: Column, test?: Condition['test']) {
    if (column && test)
      return this.refilter({
        ...this.filter,
        conditions: [...this.filter.conditions, { column: column.key, test }],
      })
    const list = this.all.filter((c) => c.kind !== 'name')
    const close = panel(
      'Show only some rows',
      conditionPanel(
        this.sheet!,
        list,
        column ?? (this.column.kind === 'name' ? list[0] : this.column),
        (q) => {
          close()
          this.refilter({ ...this.filter, conditions: [...this.filter.conditions, q] })
          this.focus()
        },
      ),
      (column
        ? this.head.querySelector('[data-col="' + CSS.escape(column.key) + '"]')!
        : get('ed-filter')
      ).getBoundingClientRect(),
      () => (column ? this.focus() : get('ed-filter').focus()),
    )
  }
  private found() {
    clearTimeout(this.typing)
    if (this.sheet && this.find.value !== this.filter.text)
      this.refilter({ ...this.filter, text: this.find.value })
  }
  private findKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && this.find.value) {
      this.find.value = ''
      this.found()
    } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      this.found()
      const at = this.lines.find((r) => r && !r.dim)
      if (at) this.to(at.id, 'name')
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  // Menus --------------------------------------------------------------------------------------------

  private filterMenu() {
    const c = this.column.kind === 'name' ? null : this.column
    menu(
      'Filter',
      [
        { label: 'A condition on a column…', run: () => this.condition() },
        ...(c ? [{ label: c.label + ' has no value', run: () => this.condition(c, 'empty') }] : []),
        ...(this.hits
          ? [
              {
                label: 'Show all rows',
                line: true,
                run: () => {
                  this.find.value = ''
                  this.refilter(noFilter)
                },
              },
            ]
          : []),
      ],
      get('ed-filter').getBoundingClientRect(),
      () => get('ed-filter').focus(),
    )
  }
  private addMenu() {
    const n = this.node
    menu(
      'Add',
      [
        ...(n
          ? [
              { label: 'Capability below ' + short(n.name, 24), hint: 'Enter', run: () => this.addBelow() },
              {
                label: 'Capability inside ' + short(n.name, 24),
                hint: ctrl + 'Enter',
                run: () => this.addInside(),
              },
            ]
          : []),
        {
          label: 'Capability at level 1',
          run: () => this.startDraft({ parent: null, at: this.sheet!.kids(null).length }),
        },
        { label: 'Column…', line: true, run: () => this.columnForm(null) },
      ],
      get('ed-add').getBoundingClientRect(),
      () => this.focus(),
    )
  }
  private columnsMenu() {
    menu(
      'Columns',
      [
        { label: 'Add a column…', run: () => this.columnForm(null) },
        ...this.all
          .filter((c) => c.kind !== 'name')
          .map(
            (c, i): Item => ({
              label: c.label,
              line: i === 0,
              on: phone.matches ? c.key === this.beside : !this.hidden(c),
              stay: !phone.matches,
              run: () => {
                if (phone.matches) {
                  this.beside = c.key
                  this.reveals(c)
                  this.fresh()
                } else this.hide(c, !this.hidden(c))
              },
            }),
          ),
      ],
      get('ed-columns').getBoundingClientRect(),
      () => get('ed-columns').focus(),
    )
  }
  private reveals(c: Column) {
    this.prefs.hidden = this.prefs.hidden.filter((k) => k !== c.key)
    if (c.kind === 'link') this.prefs.shown = [...new Set([...(this.prefs.shown ?? []), c.key])]
  }
  private hide(c: Column, on: boolean) {
    if (on) {
      this.prefs.hidden = [...new Set([...this.prefs.hidden, c.key])]
      this.prefs.shown = this.prefs.shown?.filter((k) => k !== c.key)
    } else this.reveals(c)
    this.keepPrefs()
    this.fresh()
    if (!on) {
      this.put(this.row, c.key, false, false)
      this.bring()
      this.paint()
      this.mark()
    }
  }

  private headMenu(c: Column, at?: { x: number; y: number }) {
    const on = this.order?.column === c.key
    const place = this.all.indexOf(c)
    const head = this.head.querySelector('[data-col="' + CSS.escape(c.key) + '"]')!
    const swap = (step: number) => {
      const keys = this.all.map((x) => x.key)
      keys.splice(place, 1)
      keys.splice(place + step, 0, c.key)
      this.prefs.order = keys
      this.keepPrefs()
      this.fresh()
      this.bring()
      this.focus()
    }
    const items: Item[] = [
      {
        label: sortWords(c, false),
        on: on ? !this.order!.down : undefined,
        run: () => this.sort({ column: c.key, down: false }, true),
      },
      {
        label: sortWords(c, true),
        on: on ? this.order!.down : undefined,
        run: () => this.sort({ column: c.key, down: true }, true),
      },
      ...(this.order ? [{ label: 'Back to the tree', run: () => this.sort(null, true) }] : []),
      ...(c.kind === 'name'
        ? []
        : [
            { label: 'Show only rows without a value', line: true, run: () => this.condition(c, 'empty') },
            { label: 'Show only some values…', run: () => this.condition(c) },
            ...(c.kind === 'field' || c.kind === 'link'
              ? []
              : [{ label: 'Settings…', line: true, run: () => this.columnForm(c) }]),
            {
              label: 'Move left',
              off: place <= 1,
              run: () => swap(-1),
              line: c.kind === 'field' || c.kind === 'link',
            },
            { label: 'Move right', off: place === this.all.length - 1, run: () => swap(1) },
          ]),
      { label: 'Fit the width', line: c.kind === 'name', run: () => this.fit(c) },
      ...(c.kind === 'name' ? [] : [{ label: 'Hide', run: () => this.hide(c, true) }]),
      ...(c.kind === 'name' || c.kind === 'field' || c.kind === 'link'
        ? []
        : [{ label: 'Remove the column', line: true, run: () => this.dropColumn(c) }]),
    ]
    menu('Column ' + c.label, items, at ?? head.getBoundingClientRect(), () => this.focus())
  }
  private fit(c: Column) {
    const cells = [...this.grid.querySelectorAll<HTMLElement>('[data-col="' + CSS.escape(c.key) + '"]')]
    const was = this.prefs.widths[c.key]
    // Each cell is as wide as its content for one moment.
    this.grid.classList.add('measure')
    const w = Math.max(...cells.map((x) => x.scrollWidth))
    this.grid.classList.remove('measure')
    this.prefs.widths[c.key] = Math.max(64, Math.min(560, w + 6))
    if (was !== this.prefs.widths[c.key]) this.keepPrefs()
    this.fresh()
  }

  private rowMenu(at: DOMRect | { x: number; y: number }, name = this.column.kind === 'name') {
    const n = this.node
    if (!n) return
    const list = this.chosen()
    const many = list.length > 1
    const c = this.column
    const top = this.work.atlas.full.domains.some((d) => d.id === n.id)
    const values = !name && c.type !== 'series'
    menu(
      many ? capabilities(list.length) : n.name,
      [
        ...(values
          ? [
              { label: 'Change the value', hint: 'F2', run: () => this.write() },
              {
                label: many ? 'Clear the values' : 'Clear the value',
                hint: 'Delete',
                run: () => this.clear(),
              },
              ...(many
                ? [{ label: 'Copy the first value down', hint: ctrl + 'D', run: () => this.down() }]
                : []),
              ...this.namesHere(n, c).map((name) => ({
                label: 'Rename ' + short(name) + ' everywhere…',
                run: () => this.renameAll(c, name),
              })),
            ]
          : []),
        {
          label: 'Add below',
          hint: values ? undefined : 'Enter',
          line: values,
          run: () => this.addBelow(),
        },
        { label: 'Add inside', hint: ctrl + 'Enter', off: !!this.flat, run: () => this.addInside() },
        {
          label: 'Rename',
          hint: values ? undefined : 'F2',
          off: many,
          run: () => this.write(undefined, 'name'),
        },
        ...(top ? [{ label: 'Colour…', off: many, run: () => this.colour(n) }] : []),
        { label: 'Move to…', line: true, run: () => this.askMove() },
        { label: 'Merge into…', run: () => this.askMerge() },
        { label: 'Copy', line: true, hint: ctrl + 'C', run: () => void this.copyRows() },
        { label: 'Cut', hint: ctrl + 'X', off: values, run: () => void this.copyRows(true) },
        { label: 'Remove', hint: values ? undefined : 'Delete', line: true, run: () => this.remove() },
      ],
      at,
      () => this.focus(),
    )
  }
  /** The names in a cell of owners, systems and so on. More than three make a long menu. */
  private namesHere(n: CapabilityNode, c: Column) {
    const names = c.kind === 'set' ? this.sheet!.shown(c, n).value : undefined
    return Array.isArray(names) ? (names as string[]).slice(0, 3) : []
  }
  /** One name of a list gets another name, at all capabilities. A name that is there already takes the place. */
  private renameAll(c: Column, name: string) {
    const items = this.work.atlas.input.sets?.[c.id]?.items ?? []
    const item = items.find((i) => (i.name ?? i.id) === name)
    if (!item) return
    const count = item.capabilities?.length ?? 0
    const close = panel(
      'Rename ' + name + ' everywhere',
      renamePanel(name, count, this.sheet!.known(c), (next) => {
        close()
        const edits: Edit[] = [{ do: 'item', set: c.id, item: item.id ?? name, values: { name: next } }]
        if (this.change(edits, 'Rename ' + short(name) + ' to ' + short(next) + ' everywhere'))
          this.say(capabilities(count) + (count === 1 ? ' has' : ' have') + ' the name ' + next + ' now')
        this.after()
      }),
      this.at()!.getBoundingClientRect(),
      () => this.focus(),
    )
  }
  /** The colour of a top capability, for the views. */
  private colour(n: CapabilityNode) {
    const now = typeof n.data.color === 'string' ? n.data.color : null
    const close = panel(
      'Colour of ' + n.name,
      swatches(now, (color) => {
        close()
        this.change(
          [{ do: 'set', id: n.id, values: { color } }],
          (color ? 'Set the colour of ' : 'Clear the colour of ') + short(n.name),
        )
      }),
      this.at()!.getBoundingClientRect(),
      () => this.focus(),
    )
  }

  // Keys ---------------------------------------------------------------------------------------------

  private key(e: KeyboardEvent) {
    if (this.cell && e.target === this.cell.input) return
    if (!this.sheet || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return
    const mod = e.ctrlKey || e.metaKey
    const name = this.column.kind === 'name'
    const i = this.places.get(this.row) ?? 0
    const k = this.columns.findIndex((c) => c.key === this.col)
    const page = Math.max(1, Math.floor((this.box.clientHeight - this.head.offsetHeight) / this.height) - 1)
    const leave = this.leave
    this.leave = false
    const row = (to: number) => {
      if (to < 0 && !e.shiftKey) return this.up()
      const next = this.lines[Math.max(0, Math.min(this.lines.length - 1, to))]
      if (next !== undefined) this.to(next?.id ?? null, this.col, e.shiftKey)
    }
    const column = (to: number) => {
      const c = this.columns[Math.max(0, Math.min(this.columns.length - 1, to))]
      if (this.top) {
        this.col = c.key
        this.bring()
        this.marks()
        this.focus()
      } else this.to(this.row, c.key, e.shiftKey)
    }
    const at = this.lines[i]
    const done = () => {
      e.preventDefault()
      // The page has its own keys, such as `/` and `[`.
      e.stopPropagation()
    }
    if (this.top) {
      if (e.key === 'ArrowDown' && !e.altKey) this.to(this.lines[0]?.id ?? null)
      else if (e.key === 'ArrowLeft') column(k - 1)
      else if (e.key === 'ArrowRight') column(k + 1)
      else if (e.key === 'Home') column(0)
      else if (e.key === 'End') column(this.columns.length - 1)
      else if (['Enter', ' ', 'ArrowDown', 'ContextMenu', 'F10'].includes(e.key)) this.headMenu(this.column)
      else return
      return done()
    }
    if (e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown'))
      this.shift(e.key === 'ArrowUp' ? -1 : 1)
    else if (e.altKey && e.key !== 'Enter') return
    else if (e.key === 'ArrowDown') row(mod ? this.lines.length - 1 : i + 1)
    else if (e.key === 'ArrowUp') row(mod ? 0 : i - 1)
    else if (e.key === 'PageDown') row(i + page)
    else if (e.key === 'PageUp') row(Math.max(0, i - page))
    else if (e.key === 'Home') {
      if (mod) this.to(this.lines[0]?.id ?? null, 'name', e.shiftKey)
      else column(0)
    } else if (e.key === 'End') {
      if (mod) this.to(this.lines.at(-1)?.id ?? null, this.columns.at(-1)!.key, e.shiftKey)
      else column(this.columns.length - 1)
    } else if (e.key === 'ArrowRight') {
      if (name && at?.kids && !at.open && !e.shiftKey) this.turn(at, true)
      else column(mod ? this.columns.length - 1 : k + 1)
    } else if (e.key === 'ArrowLeft') {
      if (name && !e.shiftKey) {
        if (at?.kids && at.open) this.turn(at, false)
        else if (at && !this.flat && at.node.parent) this.to(at.node.parent.id)
      } else column(mod ? 0 : k - 1)
    } else if (e.key === 'F6') {
      if (this.bulk.hidden) return
      this.toBulk()
    } else if (e.key === 'Tab') {
      if (leave) return
      // The next stop for selected rows is their bar. In the column of the names, Tab gives them another level.
      if (!name && !this.bulk.hidden) {
        if (e.shiftKey) return
        this.toBulk()
      } else if (name) this.indent(e.shiftKey ? -1 : 1)
      else {
        const next = k + (e.shiftKey ? -1 : 1)
        if (next >= this.columns.length) return
        this.to(this.row, this.columns[next].key)
      }
    } else if (e.key === 'Enter') {
      if (!name && !mod) this.write()
      else if (mod) this.addInside()
      else this.addBelow()
    } else if (e.key === 'F2') this.write()
    else if (e.key === 'Delete') name ? this.remove() : this.clear()
    else if (e.key === 'Backspace') {
      if (!name) this.clear()
      else if (mod) this.remove()
    } else if (e.key === ' ' && (e.shiftKey || mod)) {
      if (mod && this.row !== null) this.also(this.row, this.col)
      else this.wholeRows()
    } else if (e.key === ' ' && name && at?.kids) this.turn(at, !at.open)
    else if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))
      this.rowMenu(this.at()!.getBoundingClientRect())
    else if (mod && e.key.toLowerCase() === 'a') this.everything()
    else if (mod && e.key.toLowerCase() === 'f') {
      this.find.focus()
      this.find.select()
    } else if (mod && e.key.toLowerCase() === 'd') this.down()
    else if (e.key === 'Escape') {
      if (this.cut) {
        this.cut = null
        this.paint()
      } else if (this.picked.size > 1 || this.whole || this.span[0] !== this.span[1]) this.to(this.row)
      else this.leave = true
    } else if (!mod && (e.key.length === 1 || e.key === 'Dead' || e.key === 'Process')) {
      // The field gets the focus before the browser writes the letter, so an accent and a Chinese name work too.
      this.write('')
      e.stopPropagation()
      return
    } else return
    done()
  }
  private up() {
    this.top = true
    this.picked.clear()
    this.mark()
    this.focus()
  }
  private everything() {
    const last = [...this.lines].reverse().find((r) => r)
    const first = this.lines.find((r) => r)
    if (!first || !last) return
    this.anchor = { row: first.id, col: 'name' }
    const row = this.row
    this.put(last.id, this.columns.at(-1)!.key, true, false)
    this.row = row
    this.col = 'name'
    this.anchor = { row, col: 'name' }
    this.kept = new Set(this.picked)
    this.whole = true
    this.span = [0, this.columns.length - 1]
    this.paint()
    this.mark()
    this.focus()
  }
  private wholeRows() {
    this.whole = true
    this.span = [0, this.columns.length - 1]
    this.mark()
  }
  /** Open or close a row. */
  private turn(r: Row, on: boolean) {
    if (this.hits) {
      if (on) {
        if (this.shut.has(r.id)) this.shut.delete(r.id)
        else this.wide.add(r.id)
      } else {
        this.shut.add(r.id)
        this.wide.delete(r.id)
      }
    } else if (on) this.opened.add(r.id)
    else this.opened.delete(r.id)
    // A closed row takes the place of the active one inside it.
    if (!on && this.row && this.row !== r.id && within(this.sheet!, this.row, new Set([r.id])))
      this.put(r.id, this.col)
    this.fresh()
  }

  // Mouse --------------------------------------------------------------------------------------------

  private hit(e: Event) {
    const t = e.target as HTMLElement
    const cell = t.closest<HTMLElement>('.ed-cell')
    const strip = t.closest<HTMLElement>('.ed-row')
    return { t, cell, id: strip?.dataset.id ?? null, col: cell?.dataset.col, head: !!t.closest('.ed-head') }
  }
  private press(e: PointerEvent) {
    const { t, cell, id, col, head } = this.hit(e)
    if (e.button !== 0 || !cell || !col || t === this.cell?.input || t.closest('.ed-why')) return
    this.finish()
    if (t.classList.contains('ed-size')) return this.resize(e, col)
    if (head) {
      this.top = true
      this.col = col
      this.marks()
      return
    }
    if (id === null) return
    const r = this.lines[this.places.get(id)!]!
    if (t.classList.contains('ed-twist') && r.kids) {
      e.preventDefault()
      return this.turn(r, !r.open)
    }
    if (e.pointerType === 'touch') return
    e.preventDefault()
    const grip = t.classList.contains('ed-grip')
    const name = col === 'name'
    if (e.ctrlKey || e.metaKey) {
      this.whole ||= grip
      return this.also(id, col)
    }
    if (e.shiftKey) {
      this.whole ||= grip
      return this.to(id, col, true)
    }
    // A selected row stays selected until the button goes up, because the user can drag all of them.
    const kept = name && this.picked.has(id) && this.picked.size > 1
    if (!kept) {
      this.put(id, col)
      if (grip) this.whole = true
      this.span = this.whole ? [0, this.columns.length - 1] : this.span
      this.paint()
      this.mark()
      this.focus()
      this.bring()
    }
    if (name) this.drag(e, id, kept)
    else this.sweep(e)
  }
  /** Select a block of values with the mouse. */
  private sweep(down: PointerEvent) {
    const stop = new AbortController()
    const move = (e: PointerEvent) => {
      const { id, col } = this.hit({
        target: document.elementFromPoint(e.clientX, e.clientY) ?? this.box,
      } as unknown as Event)
      this.edge(e)
      if (id === null || !col || (id === this.row && col === this.col)) return
      this.put(id, col, true)
      this.paint()
      this.mark()
      this.focus()
    }
    addEventListener('pointermove', (e) => e.pointerId === down.pointerId && move(e), {
      signal: stop.signal,
    })
    addEventListener('pointerup', () => stop.abort(), { signal: stop.signal })
    addEventListener('pointercancel', () => stop.abort(), { signal: stop.signal })
  }
  /** Scroll when the pointer is at the end of the rows. */
  private edge(e: PointerEvent) {
    const r = this.box.getBoundingClientRect()
    const top = r.top + this.head.offsetHeight
    const step =
      e.clientY < top + 24
        ? e.clientY - top - 24
        : e.clientY > r.bottom - 24
          ? e.clientY - r.bottom + 24
          : 0
    if (step) this.box.scrollTop += Math.max(-24, Math.min(24, step / 2))
  }

  /** Drag rows to another place. A line shows where they land, and its start shows the level. */
  private drag(down: PointerEvent, id: string, kept: boolean) {
    const stop = new AbortController()
    const { signal } = stop
    const ids = () => new Set(kept ? this.picked : [id])
    let place: { parent: string | null; before: string | null } | null = null
    let going = false
    let last = down
    let timer = 0
    const end = () => {
      stop.abort()
      clearInterval(timer)
      this.line.hidden = true
      this.root.classList.remove('drags')
    }
    const look = () => {
      this.edge(last)
      const all = ids()
      const r = this.body.getBoundingClientRect()
      const h = this.height
      const gap = Math.max(0, Math.min(this.lines.length, Math.round((last.clientY - r.top) / h)))
      const step = 16
      const before = this.lines[gap - 1],
        after = this.lines[gap]
      // Between two rows, the level can be from that of the lower one to one more than the upper one. A move of the
      // pointer to the side changes the level that the row has now.
      const most = before ? before.level + 1 : 1
      const least = Math.min(most, after ? after.level : 1)
      const level = Math.max(
        least,
        Math.min(
          most,
          (this.sheet!.node(id)?.depth ?? 1) + Math.round((last.clientX - down.clientX) / step),
        ),
      )
      let parent: CapabilityNode | null = before?.node ?? null
      while (parent && parent.depth >= level) parent = parent.parent
      // The next one of the same parent stands behind the line.
      const list = this.sheet!.kids(parent?.id ?? null)
      let prev: CapabilityNode | null = before?.node ?? null
      while (prev && prev !== parent && prev.parent !== parent) prev = prev.parent
      const next = prev && prev !== parent ? list[list.indexOf(prev) + 1] : list[0]
      const bad = within(this.sheet!, parent?.id ?? null, all)
      place = bad ? null : { parent: parent?.id ?? null, before: next?.id ?? null }
      this.line.hidden = false
      this.line.classList.toggle('bad', bad)
      this.line.style.top = gap * h + 'px'
      this.line.style.left = 38 + (level - 1) * step + 'px'
      this.line.dataset.say = bad
        ? 'Not inside itself'
        : parent
          ? 'In ' + short(parent.name, 40)
          : 'At level 1'
    }
    addEventListener(
      'pointermove',
      (e) => {
        last = e
        if (!going) {
          if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6) return
          if (this.flat) {
            end()
            return toast('Go back to the tree to move capabilities')
          }
          going = true
          this.root.classList.add('drags')
          if (!this.line.isConnected) this.body.append(this.line)
          timer = window.setInterval(look, 60)
        }
        look()
      },
      { signal },
    )
    addEventListener(
      'pointerup',
      () => {
        end()
        if (!going) {
          if (kept) this.to(id, 'name')
          return
        }
        if (place) this.move(ids(), place.parent, place.before)
      },
      { signal },
    )
    addEventListener('pointercancel', end, { signal })
    addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        end()
      },
      { signal, capture: true },
    )
  }
  private resize(down: PointerEvent, key: string) {
    down.preventDefault()
    const c = this.columns.find((x) => x.key === key)!
    const cell = this.head.querySelector<HTMLElement>('[data-col="' + CSS.escape(key) + '"]')!
    const was = cell.offsetWidth
    const stop = new AbortController()
    let moved = false
    addEventListener(
      'pointermove',
      (e) => {
        moved = true
        this.prefs.widths[c.key] = Math.max(56, Math.min(900, Math.round(was + e.clientX - down.clientX)))
        this.fresh()
      },
      { signal: stop.signal },
    )
    const end = () => {
      stop.abort()
      if (moved) this.keepPrefs()
    }
    addEventListener('pointerup', end, { signal: stop.signal })
    addEventListener('pointercancel', end, { signal: stop.signal })
  }
  private twice(e: MouseEvent) {
    const { t, id, col, head } = this.hit(e)
    if (t.classList.contains('ed-size') && col) return this.fit(this.columns.find((c) => c.key === col)!)
    if (head || id === null || t.classList.contains('ed-twist') || this.cell) return
    this.write()
  }
  private tap(e: MouseEvent) {
    const { t, id, col, head } = this.hit(e)
    if (!col || t.classList.contains('ed-size')) return
    if (head) return this.headMenu(this.columns.find((c) => c.key === col)!)
    if (phone.matches && id !== null && !t.classList.contains('ed-twist')) {
      this.put(id, col)
      this.mark()
      this.details()
    } else if (
      (e as PointerEvent).pointerType === 'touch' &&
      id !== null &&
      !t.classList.contains('ed-twist')
    ) {
      // With a finger, the second touch opens the cell.
      if (this.row === id && this.col === col && !this.top) this.write()
      else this.to(id, col)
    }
  }
  private context(e: MouseEvent) {
    const { id, col, head, t } = this.hit(e)
    if (t === this.cell?.input || !col) return
    e.preventDefault()
    this.finish()
    const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : undefined
    if (head) return released(() => this.headMenu(this.columns.find((c) => c.key === col)!, at))
    if (id === null) return
    if (!this.picked.has(id)) this.to(id, col)
    else if (col !== this.col && this.picked.size === 1) this.to(id, col)
    released(() => this.rowMenu(at ?? this.at()!.getBoundingClientRect(), col === 'name'))
  }

  // Write in a cell ----------------------------------------------------------------------------------

  /** Open the active cell. With a text, the user already writes, and the old value goes away. */
  private write(text?: string, col = this.col) {
    if (this.row === null && !this.draft) return
    if (col !== this.col) this.to(this.row, col)
    if (phone.matches && this.row !== null) return this.details()
    const c = this.column
    const n = this.node
    if (this.row !== null && !n) return
    if (c.type === 'series') return toast(c.label + ' is a row of values. The grid cannot change it')
    this.bring()
    this.paint()
    const box = this.at()
    if (!box) return
    const quick = text !== undefined
    const long = c.type === 'text' && c.id !== 'short'
    const input = el(long ? 'textarea' : 'input', {
      type: long ? undefined : 'text',
      rows: long ? 1 : undefined,
      class: 'ed-input',
      inputmode: c.type === 'number' ? 'decimal' : undefined,
      autocomplete: 'off',
      spellcheck: c.type === 'text' ? 'true' : 'false',
      'aria-label': n ? c.label + ', ' + n.name : 'Name of the new capability',
      placeholder: n ? (c.kind === 'link' ? linkForm : undefined) : this.sheet!.blank ? firstName : 'Name',
      value: quick || !n ? (text ?? '') : this.sheet!.plain(c, n, true),
    })
    const suggest =
      input instanceof HTMLInputElement && (c.type === 'names' || c.type === 'category')
        ? new Suggest(input, () => this.sheet!.known(c), {
            many: c.type === 'names',
            closed: c.type === 'category',
            done: () => this.commit(0, 0),
          })
        : undefined
    this.cell = { id: this.row, column: c, input, was: input.value, box, suggest, quick }
    box.classList.add('write')
    box.append(input)
    input.addEventListener('keydown', (e) => this.cellKey(e as KeyboardEvent))
    // The field of a long text is as high as the text.
    const grow = () => {
      input.style.height = 'auto'
      input.style.height = Math.min(220, input.scrollHeight) + 'px'
    }
    input.addEventListener('input', () => {
      this.fine()
      if (long) grow()
    })
    input.addEventListener('blur', () => {
      // Another window has the focus now, and the user comes back to this cell.
      if (document.activeElement === input || this.cell?.input !== input) return
      this.finish()
      if (document.activeElement === document.body) this.focus()
    })
    input.addEventListener('paste', (e) => this.pasteName(e as ClipboardEvent))
    if (long) grow()
    input.focus({ preventScroll: true })
    if (!quick) input.select()
    // A list that is short helps at once.
    if (c.type === 'category' && !quick) suggest?.show(true)
  }
  private fine() {
    this.cell?.input.removeAttribute('aria-invalid')
    this.root.querySelector('.ed-why')?.remove()
  }
  private cellKey(e: KeyboardEvent) {
    const { cell } = this
    if (!cell || e.isComposing) return
    const mod = e.ctrlKey || e.metaKey
    if (cell.suggest?.key(e)) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    const across = cell.quick && (cell.column.type === 'number' || cell.column.type === 'date')
    if (cell.input instanceof HTMLTextAreaElement) {
      // In a text with more lines, the arrows go from line to line. Alt and Enter makes a new line, as in Excel.
      if (/^Arrow(Up|Down)$/.test(e.key) && cell.input.offsetHeight > 34) return e.stopPropagation()
      if (e.key === 'Enter' && (e.altKey || e.shiftKey)) {
        e.preventDefault()
        e.stopPropagation()
        cell.input.setRangeText('\n', cell.input.selectionStart, cell.input.selectionEnd, 'end')
        return void cell.input.dispatchEvent(new Event('input'))
      }
    }
    if (e.key === 'Escape') this.close(true)
    else if (e.key === 'Enter' && cell.id === null) this.commitDraft(true)
    else if (e.key === 'Tab' && cell.id === null) this.draftLevelBy(e.shiftKey ? -1 : 1)
    else if (e.key === 'Enter') {
      if (mod && this.picked.size > 1) this.commitAll()
      else if (cell.column.kind === 'name') this.commit(0, 0)
      else this.commit(e.shiftKey ? -1 : 1, 0)
    } else if (e.key === 'Tab') this.commit(0, e.shiftKey ? -1 : 1)
    else if (e.key === 'ArrowDown' && !mod && !e.altKey && cell.id !== null) this.commit(1, 0)
    else if (e.key === 'ArrowUp' && !mod && !e.altKey && cell.id !== null) this.commit(-1, 0)
    else if (across && e.key === 'ArrowLeft') this.commit(0, -1)
    else if (across && e.key === 'ArrowRight') this.commit(0, 1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  /** Close the cell without a change. */
  private close(focus = false, quiet = false) {
    const { cell } = this
    if (!cell) return
    this.cell = null
    const had = document.activeElement === cell.input
    cell.suggest?.hide()
    this.root.querySelector('.ed-why')?.remove()
    if (cell.id === null) {
      // The first row of an empty model stays.
      if (!this.sheet?.blank) {
        this.draft = null
        this.row =
          this.from !== null && this.sheet?.order.has(this.from)
            ? this.from
            : (this.lines.find((r) => r)?.id ?? null)
        this.col = 'name'
        this.anchor = { row: this.row, col: 'name' }
        this.picked.clear()
        if (this.row) this.picked.add(this.row)
      }
      if (this.sheet) this.build()
    }
    const strip = [...this.strips.values()].find((s) => s.cells.includes(cell.box))
    if (strip) strip.now = []
    // The focus moves before the field goes away, so the page does not lose it. After a commit, it goes to the next
    // cell, and the change draws the grid.
    if ((focus || had) && !quiet) {
      if (cell.id === null) this.paint()
      this.focus()
    }
    cell.input.remove()
    cell.box.classList.remove('write')
    if (this.sheet && !quiet) {
      this.paint()
      this.mark()
    }
  }

  /** The value of the open cell goes into the model. False when it is not correct. */
  private store(): boolean {
    const { cell } = this
    if (!cell || cell.id === null) return true
    const sheet = this.sheet!
    const n = sheet.node(cell.id)
    const c = cell.column
    const text = cell.input.value
    const same = !cell.quick && text === cell.was
    if (!n || same || text.trim() === sheet.plain(c, n, true).trim()) {
      this.close(false, true)
      return true
    }
    const to = read(sheet, c, text, undefined, n.id)
    if (!to.ok) {
      this.why(to.why)
      return false
    }
    this.close(false, true)
    const note = this.setOne(c, n, to.value, text)
    if (note) toast(note)
    return true
  }
  /** Give one cell its new value. The answer is what the user must know about it. */
  private setOne(c: Column, n: CapabilityNode, value: unknown, text: string): string {
    const edits = [...keepType(this.sheet!, [c]), ...put(this.sheet!, c, n.id, value)]
    // The views show the short name, and it belongs to the old name.
    const old = c.kind === 'name' && typeof n.data.short === 'string' ? n.data.short : ''
    if (old) edits.push({ do: 'set', id: n.id, values: { short: null } })
    if (!this.change(edits, this.label(c, [n], value))) return ''
    if (old) return 'The short name “' + short(old) + '” went away with the old name'
    return c.type === 'number' ? twoWays(text, value) : ''
  }
  private why(text: string) {
    const { cell } = this
    if (!cell) return
    cell.input.setAttribute('aria-invalid', 'true')
    this.root.querySelector('.ed-why')?.remove()
    cell.box.append(el('p', { class: 'ed-why', role: 'alert' }, text))
  }
  /** Store the cell and go on. A wrong value stays in the cell with a sentence below it. */
  private commit(rows: number, columns: number) {
    const { cell } = this
    if (!cell || !this.store()) return
    const i = Math.max(0, Math.min(this.lines.length - 1, (this.places.get(this.row) ?? 0) + rows))
    const k = this.columns.findIndex((c) => c.key === this.col) + columns
    this.to(
      this.lines[i]?.id ?? this.row,
      this.columns[Math.max(0, Math.min(this.columns.length - 1, k))].key,
    )
  }
  /** Leave the open cell, for example because the user clicks at another place. A wrong value goes away. */
  private finish() {
    const { cell } = this
    if (!cell) return
    if (cell.id === null) return this.commitDraft(false)
    if (this.store()) {
      this.paint()
      return this.mark()
    }
    const to = read(this.sheet!, cell.column, cell.input.value, undefined, cell.id)
    this.close()
    if (!to.ok) toast(to.why + '. The old value stays')
  }
  /** Ctrl and Enter: the same value in all selected rows. */
  private commitAll() {
    const { cell } = this
    if (!cell) return
    const to = read(this.sheet!, cell.column, cell.input.value)
    if (!to.ok) return this.why(to.why)
    this.close(true)
    this.setAll(cell.column, to.value, 'to', cell.input.value)
  }

  private label(c: Column, nodes: readonly CapabilityNode[], value: unknown) {
    const who = called(nodes)
    if (c.kind === 'name') return 'Rename ' + who + ' to ' + short(String(value))
    if (value === null || (Array.isArray(value) && !value.length)) return 'Clear ' + c.label + ' of ' + who
    const text = Array.isArray(value)
      ? value.join('; ')
      : (c.measure?.categories.find((x) => x.value === value)?.label ?? String(value))
    return 'Set ' + c.label + ' of ' + who + ' to ' + short(text.replace(/\s+/g, ' '))
  }

  /** Each change of the model goes through here. */
  private change(edits: readonly Edit[], label: string): boolean {
    if (!edits.length) return false
    try {
      this.work.edit(edits, label)
      this.save()
      return true
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error))
      return false
    }
  }
  /** Move or merge. The sum of an amount can be in another place after it, so the user reads the new numbers. */
  private arrangeAs(edits: readonly Edit[], label: string, said = '', hint = '') {
    const before = this.sheet!
    if (!this.change(edits, label)) return false
    this.say([said, amounts(before, this.sheet!, edits)].filter(Boolean).join('. '), hint)
    return true
  }
  /** Say what happened. On a phone, the undo of the page is far above the list, so the message has one too. */
  private say(text: string, hint = '') {
    if (!phone.matches) return void (text && toast(text + hint))
    const last = this.work.undoes
    toast(text || (last ?? ''), true)
    const box = get('toast')
    const undo = el(
      'button',
      { type: 'button', onclick: () => this.work.undoes === last && this.work.undo() },
      'Undo',
    )
    box.append(undo)
    setTimeout(() => {
      if (!undo.isConnected) return
      box.classList.remove('show')
      undo.remove()
    }, 8000)
  }
  private save() {
    // The first change of a sample gives it a place for the columns.
    if (this.arranged && this.work.card && !this.work.extra.get('columns')) this.keepPrefs()
  }
  /** Before a large change, Atlas keeps the model as it is. */
  private safe(count: number, label: string) {
    if (count >= large) void this.work.keep('Before: ' + label, 'auto')
  }

  // A new capability ---------------------------------------------------------------------------------

  private addBelow() {
    const n = this.node
    if (!n) return this.startDraft({ parent: null, at: 0 })
    const r = this.lines[this.places.get(n.id)!]
    // Below an open capability is its first place inside.
    if (r?.open) return this.startDraft({ parent: n.id, at: 0 })
    const parent = n.parent?.id ?? null
    this.startDraft({ parent, at: this.sheet!.kids(parent).indexOf(n) + 1 })
  }
  private addInside() {
    const n = this.node
    if (n) this.startDraft({ parent: n.id, at: n.children.length })
  }
  private startDraft(d: Draft, text = '') {
    this.finish()
    if (phone.matches) return this.details(d)
    this.from = this.row
    this.placeDraft(d)
    this.write(text)
  }
  private placeDraft(d: Draft) {
    this.draft = d
    if (d.parent !== null) {
      this.opened.add(d.parent)
      if (this.hits) this.wide.add(d.parent)
    }
    this.build()
    this.row = null
    this.col = 'name'
    this.top = false
    this.whole = false
    this.anchor = { row: null, col: 'name' }
    this.kept.clear()
    this.picked.clear()
    this.span = [0, 0]
    this.bring()
    this.paint()
    this.mark()
  }
  /** Tab in a new row: one level down or up. The text stays. */
  private draftLevelBy(step: 1 | -1) {
    const d = this.draft
    if (!d || this.flat) return
    const sheet = this.sheet!
    let next: Draft | null = null
    if (step > 0) {
      const above = sheet.blank ? undefined : sheet.kids(d.parent)[d.at - 1]
      if (above) next = { parent: above.id, at: above.children.length }
    } else if (d.parent !== null) {
      const p = sheet.node(d.parent)!
      next = { parent: p.parent?.id ?? null, at: sheet.kids(p.parent?.id ?? null).indexOf(p) + 1 }
    }
    if (!next) return toast(step > 0 ? 'No capability above it on this level' : 'This is the top level')
    this.placeDraft(next)
    const strip = this.strips.get(null)
    const cell = this.cell
    if (strip && cell) {
      strip.cells[0].style.setProperty('--level', String(this.draftLevel - 1))
      cell.input.focus({ preventScroll: true })
    }
  }
  /** Give the new capability its name. With `more`, the next new row comes at once. */
  private commitDraft(more: boolean) {
    const { cell, draft } = this
    if (!cell || !draft) return
    const name = cell.input.value.trim().replace(/\s+/g, ' ')
    if (!name) {
      if (more || !this.sheet!.blank) this.close(more)
      else this.close()
      return
    }
    const { parent, at } = this.sheet!.blank ? { parent: null, at: 0 } : draft
    this.from = null
    if (!this.addNew([{ name }], parent, at, 'Add ' + short(name))) return
    const made = this.sheet!.kids(parent)[at]
    this.from = made?.id ?? null
    if (more) {
      cell.input.value = ''
      cell.input.placeholder = 'Name'
      this.placeDraft({ parent, at: at + 1 })
      cell.input.focus({ preventScroll: true })
      return
    }
    // The focus is at another place already, so it stays there.
    this.close()
  }
  /** Put new capabilities at a place. In an empty model, they come in the place of the first empty row. */
  private addNew(
    list: readonly CapabilityInput[],
    parent: string | null,
    at: number,
    label: string,
    more: Edit[] = [],
  ) {
    const blank = this.sheet!.blank ? this.sheet!.nodes[0] : null
    return this.change(
      [
        ...list.map((capability, i): Edit => ({ do: 'add', capability, parent, at: at + i })),
        ...(blank ? [{ do: 'remove', id: blank.id } as const] : []),
        ...more,
      ],
      label,
    )
  }

  // Change many --------------------------------------------------------------------------------------

  private indent(step: 1 | -1) {
    if (this.flat) return toast('Go back to the tree to change the level')
    const ids = this.chosen()
    const sheet = this.sheet!
    const list = tops(sheet, ids)
    if (step > 0) {
      const { edits, into } = indent(sheet, ids)
      if (!into) return toast('No capability above it on this level')
      this.opened.add(into.id)
      this.arrangeAs(edits, 'Move ' + called(list) + ' into ' + short(into.name))
    } else {
      const edits = outdent(sheet, ids)
      if (!edits.length) return toast('This is the top level')
      const up = list.find((n) => n.parent)!.parent!.parent
      this.arrangeAs(edits, 'Move ' + called(list) + (up ? ' into ' + short(up.name) : ' to level 1'))
    }
    this.after()
  }
  private shift(step: 1 | -1) {
    if (this.flat) return toast('Go back to the tree to move capabilities')
    const ids = this.chosen()
    const edits = shift(this.sheet!, ids, step)
    if (!edits.length) return
    const list = tops(this.sheet!, ids)
    const parent = (edits[0] as { parent?: string | null }).parent
    if (parent) this.opened.add(parent)
    this.arrangeAs(edits, 'Move ' + called(list) + (step < 0 ? ' up' : ' down'))
    this.after()
  }
  /** Select these rows, for example those that the user pasted. */
  private pick(ids: readonly string[], col = 'name') {
    const all = ids.filter((id) => this.places.has(id))
    if (all.length) this.put(all[0], col)
    for (const id of all) this.picked.add(id)
    this.kept = new Set(all)
  }
  /** After a move, the rows stay selected and on the screen. */
  private after() {
    this.bring()
    this.paint()
    this.mark()
    this.focus()
  }
  private move(
    ids: ReadonlySet<string>,
    parent: string | null,
    before: string | null = null,
    tell = false,
  ) {
    const sheet = this.sheet!
    const edits = moveTo(sheet, ids, parent, before)
    if (!edits.length) return this.focus()
    const list = tops(sheet, ids)
    const same = list.every((n) => (n.parent?.id ?? null) === parent)
    const to = parent === null ? 'level 1' : short(sheet.node(parent)!.name)
    const label = 'Move ' + called(list) + (same ? ' in ' : ' to ') + to
    if (parent) this.opened.add(parent)
    this.safe(edits.length, label)
    if (tell) this.arrangeAs(edits, label, label.replace('Move', 'Moved'), '. Undo takes it back')
    else this.arrangeAs(edits, label)
    this.after()
  }
  private askMove() {
    const sheet = this.sheet!
    const ids = new Set(this.chosen())
    const list = tops(sheet, ids)
    if (!list.length) return
    ask({
      title: 'Move ' + called(list) + ' to',
      note: list.some((n) => n.children.length) ? 'All that is inside goes along.' : undefined,
      sheet,
      not: (n) => within(sheet, n.id, ids) || list.every((x) => x.parent === n),
      top: list.every((n) => !n.parent) ? undefined : 'Level 1',
      first: sheet.kids(null),
      back: () => this.focus(),
      done: (id) => {
        const next = this.beyond(ids)
        const edits = moveTo(sheet, ids, id)
        const label =
          'Move ' + called(list) + ' to ' + (id === null ? 'level 1' : short(sheet.node(id)!.name))
        this.safe(edits.length, label)
        this.arrangeAs(edits, label, label.replace('Move', 'Moved'))
        // The user stays in this part of the list, for the next one.
        if (next && this.places.has(next)) this.put(next, this.col)
        this.after()
      },
    })
  }
  /** The first row after these that does not go with them, or the one before them. */
  private beyond(ids: ReadonlySet<string>) {
    const sheet = this.sheet!
    const stays = (r: Row | null) => !!r && !within(sheet, r.id, ids)
    const i = this.lines.findIndex((r) => r && ids.has(r.id))
    return (
      (this.lines.slice(i).find(stays) ?? this.lines.slice(0, Math.max(0, i)).reverse().find(stays))?.id ??
      null
    )
  }
  private askMerge() {
    const sheet = this.sheet!
    const ids = new Set(this.chosen())
    const list = [...ids].flatMap((id) => sheet.node(id) ?? [])
    if (!list.length || sheet.nodes.length < 2) return toast('The model has no other capability')
    const sums = [...sheet.atlas.measures.values()].filter(
      (m) => m.type === 'number' && m.aggregate === 'sum' && m.coverage,
    )
    ask({
      title: list.length > 1 ? 'Which one stays?' : 'Merge ' + called(list) + ' into',
      note:
        'The one that you choose keeps its name and its values. It gets what is inside the other' +
        (list.length > 2 ? 's' : '') +
        ', the links, the names in the lists, and a value that it does not have.' +
        (sums.length ? ' ' + sums.map((m) => m.label).join(' and ') + ' becomes the sum.' : ''),
      sheet,
      not: (n) => (list.length === 1 && n === list[0]) || within(sheet, n.parent?.id ?? null, ids),
      first:
        list.length > 1
          ? list
          : (list[0].parent?.children ?? sheet.kids(null)).filter((n) => n !== list[0]),
      back: () => this.focus(),
      done: (id) => {
        const rest = list.filter((n) => n.id !== id)
        const into = sheet.node(id!)!
        const label = 'Merge ' + called(rest) + ' into ' + short(into.name)
        this.safe(rest.length, label)
        if (!this.arrangeAs(mergeInto(sheet, ids, into.id), label, label.replace('Merge', 'Merged')))
          return this.focus()
        this.go(into.id)
        this.tell()
        this.focus()
      },
    })
  }
  private remove() {
    const sheet = this.sheet!
    if (sheet.blank) return
    const ids = new Set(this.chosen())
    const { edits, gone, list } = removeAll(sheet, ids)
    if (!list.length) return
    const next = this.beyond(ids)
    const label = 'Remove ' + this.withAll(ids)
    this.safe(gone, label)
    if (next) this.put(next, this.col)
    if (this.change(edits, label))
      this.say(
        [label.replace('Remove', 'Removed'), amounts(sheet, this.sheet!, edits)].filter(Boolean).join('. '),
        '. Undo brings it back',
      )
    if (this.sheet!.blank) {
      this.placeDraft({ parent: null, at: 0 })
      this.write('')
    } else this.after()
  }

  /** What some capabilities take with them. A selection can have a group and also some of its parts. */
  private withAll(ids: ReadonlySet<string>, sheet = this.sheet!) {
    const all = tops(sheet, ids).reduce((a, n) => a + 1 + sheet.inside(n), 0)
    const inside = all - ids.size
    return (
      called([...ids].map((id) => sheet.node(id)!)) +
      (inside
        ? ' with ' +
          capabilities(inside) +
          ' inside' +
          (ids.size > 1 ? ', ' + all.toLocaleString('en-GB') + ' in all' : '')
        : '')
    )
  }

  /** Empty the selected cells. */
  private clear() {
    const sheet = this.sheet!
    const ids = this.chosen()
    const [a, b] = this.span
    const columns = this.columns.slice(a, b + 1).filter((c) => c.kind !== 'name' && c.type !== 'series')
    const edits: Edit[] = []
    const nodes = new Set<CapabilityNode>()
    let cells = 0
    for (const id of ids) {
      const n = sheet.node(id)!
      for (const c of columns)
        if (sheet.own(c, n) !== undefined) {
          edits.push(...put(sheet, c, id, null))
          nodes.add(n)
          cells++
        }
    }
    if (!edits.length) return
    const what = columns.length === 1 ? columns[0].label : plural(cells, 'value')
    const label = 'Clear ' + what + ' of ' + called([...nodes])
    this.safe(edits.length, label)
    this.change([...keepType(sheet, columns), ...edits], label)
    this.after()
  }
  /** The value of the first selected row also for the others. */
  private down() {
    const sheet = this.sheet!
    const [first, ...rest] = this.chosen()
    if (!rest.length) return
    const n = sheet.node(first)!
    const [a, b] = this.span
    const all = this.columns.slice(a, b + 1).filter((c) => c.kind !== 'name' && c.type !== 'series')
    if (!all.length) return
    // An empty cell, or the sum of a group, is nothing to copy. The values below it stay.
    const columns = all.filter((c) => sheet.own(c, n) !== undefined)
    const none = all.filter((c) => !columns.includes(c))
    const left = none.length
      ? short(n.name) +
        ' has no ' +
        none.map((c) => c.label).join(' and no ') +
        ' of its own, so there is nothing to copy'
      : ''
    const edits = columns.flatMap((c) =>
      targets(sheet, new Set(rest), c)
        .filter((x) => String(sheet.own(c, x) ?? '') !== String(sheet.own(c, n)))
        .flatMap((x) => put(sheet, c, x.id, sheet.own(c, n))),
    )
    if (!edits.length) return toast(left || 'All have the same value already')
    const what = columns.length === 1 ? columns[0].label : plural(columns.length, 'column')
    this.change(
      [...keepType(sheet, columns), ...edits],
      'Copy ' + what + ' of ' + short(n.name) + ' to ' + capabilities(rest.length),
    )
    if (left) toast(left)
    this.after()
  }

  /** One value for all selected capabilities. */
  private setAll(
    c: Column,
    value: unknown,
    how: 'to' | 'plus' | 'minus' | 'add' | 'take' = 'to',
    text = '',
  ) {
    const sheet = this.sheet!
    const ids = new Set(this.chosen())
    const nodes = targets(sheet, ids, c)
    const limits = limitsOf(c, sheet.atlas.input)
    const edits: Edit[] = []
    const done: CapabilityNode[] = []
    let empty = 0,
      outside = 0,
      self = 0,
      same = 0
    for (const n of nodes) {
      const own = sheet.own(c, n)
      let next = value
      if (how === 'plus' || how === 'minus') {
        if (typeof own !== 'number') {
          empty++
          continue
        }
        next = add(own, how === 'plus' ? Number(value) : -Number(value))
        if (limits && (Number(next) < limits[0] || Number(next) > limits[1])) {
          outside++
          continue
        }
      } else if (how === 'add' || how === 'take')
        next = namesWith(sheet, c, (own as string[] | undefined) ?? [], value as string[], how === 'add')
      let me = false
      if (c.kind === 'link' && Array.isArray(next)) {
        const others = next.filter((x) => sheet.links.idOf(x) !== n.id)
        me = others.length < next.length
        next = others
      }
      if (me) self++
      if (String(next ?? '') === String(own ?? '')) {
        if (!me) same++
        continue
      }
      edits.push(...put(sheet, c, n.id, next))
      done.push(n)
    }
    const skipped = [
      same &&
        capabilities(same) +
          (same === 1 ? ' has' : ' have') +
          (value === null ? ' no value' : ' it') +
          ' already',
      empty &&
        capabilities(empty) +
          (empty === 1 ? ' has' : ' have') +
          ' no value of ' +
          (empty === 1 ? 'its' : 'their') +
          ' own',
      outside && capabilities(outside) + ' would go outside ' + limits![0] + ' to ' + limits![1],
      self && 'A capability cannot need itself',
      ids.size > nodes.length && keepCalculated(ids.size - nodes.length, c),
      c.type === 'number' && twoWays(text, value),
    ].filter(Boolean)
    if (!edits.length) return toast('Nothing changed. ' + skipped.join('. '))
    const names = Array.isArray(value) ? value.join('; ') : String(value)
    const label =
      how === 'plus'
        ? 'Add ' + names + ' to ' + c.label + ' of ' + called(done)
        : how === 'minus'
          ? 'Take ' + names + ' from ' + c.label + ' of ' + called(done)
          : how === 'add'
            ? 'Add ' + short(names) + ' to ' + c.label + ' of ' + called(done)
            : how === 'take'
              ? 'Remove ' + short(names) + ' from ' + c.label + ' of ' + called(done)
              : this.label(c, done, value)
    this.safe(edits.length, label)
    if (this.change([...keepType(sheet, [c]), ...edits], label))
      toast(
        c.label + ' of ' + called(done) + ' changed' + (skipped.length ? '. ' + skipped.join('. ') : ''),
      )
    // The keys work in the grid again, also when a button of the bar did this.
    this.after()
  }

  // The bar for the selected rows ----------------------------------------------------------------------

  private readonly much = {
    count: el('b', {}),
    column: el('select', { 'aria-label': 'Column to change' }),
    how: el('select', { 'aria-label': 'How to change it' }),
    value: el('input', { type: 'text', 'aria-label': 'New value', autocomplete: 'off' }),
  }
  private makeBulk() {
    const { count, column, how, value } = this.much
    const run = () => {
      const c = this.all.find((x) => x.key === column.value)
      if (!c || !this.sheet) return
      const way = how.value as 'to' | 'plus' | 'minus' | 'add' | 'take' | 'none'
      if (way === 'none') return this.setAll(c, null)
      const text = value.value.trim()
      if (!text) {
        value.focus()
        return toast('Type a value first')
      }
      // A number to add has no limits, only the sum has.
      const change = way === 'plus' || way === 'minus'
      const to = read(this.sheet, change ? { ...c, measure: undefined } : c, text)
      if (!to.ok) {
        value.focus()
        return toast(to.why)
      }
      this.setAll(c, to.value, way, text)
    }
    const suggest = new Suggest(
      value,
      () => {
        const c = this.all.find((x) => x.key === column.value)
        return c && (c.type === 'names' || c.type === 'category') ? this.sheet!.known(c) : []
      },
      { many: false },
    )
    value.addEventListener('keydown', (e) => {
      if (suggest.key(e)) e.preventDefault()
      else if (e.key === 'Enter') run()
      else return
      e.preventDefault()
      e.stopPropagation()
    })
    value.addEventListener('focus', () => suggest.show())
    // Back to the grid. The rows stay selected.
    this.bulk.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' && e.key !== 'F6') return
      e.preventDefault()
      e.stopPropagation()
      this.focus()
    })
    column.addEventListener('change', () => this.ways())
    how.addEventListener('change', () => (value.hidden = how.value === 'none'))
    this.bulk.append(
      count,
      el(
        'span',
        { class: 'ed-set' },
        column,
        how,
        value,
        el('button', { type: 'button', class: 'solid', onclick: run }, 'Set'),
      ),
      el('button', { type: 'button', onclick: () => this.askMove() }, 'Move to…'),
      el('button', { type: 'button', onclick: () => this.askMerge() }, 'Merge…'),
      el('button', { type: 'button', onclick: () => this.remove() }, 'Remove'),
      el(
        'button',
        {
          type: 'button',
          class: 'close',
          'aria-label': 'Select one row only',
          onclick: () => this.to(this.row),
        },
        '×',
      ),
    )
  }
  /** Go to the bar with the keyboard. */
  private toBulk() {
    const all = [...this.bulk.querySelectorAll<HTMLElement>('select, button')]
    all.find((x) => x.offsetParent)?.focus()
  }
  private showBulk(ids: readonly string[]) {
    const { count, column } = this.much
    count.textContent = capabilities(ids.length)
    const list = this.all.filter((c) => c.kind !== 'name' && c.type !== 'series')
    const sign = list.map((c) => c.key + c.label).join('\n')
    this.bulk.classList.toggle('bare', !list.length)
    if (column.dataset.sign !== sign) {
      const was = column.value
      column.dataset.sign = sign
      column.replaceChildren(...list.map((c) => new Option(c.label, c.key)))
      column.value = list.some((c) => c.key === was) ? was : (list[0]?.key ?? '')
      this.ways()
    }
    // The column of the active cell is the one that the user looks at.
    if (
      this.col !== 'name' &&
      column.value !== this.col &&
      list.some((c) => c.key === this.col) &&
      !this.bulk.contains(document.activeElement)
    ) {
      column.value = this.col
      this.ways()
    }
  }
  private ways() {
    const { column, how, value } = this.much
    const c = this.all.find((x) => x.key === column.value)
    const list: [string, string][] =
      c?.type === 'names'
        ? [
            ['add', 'add'],
            ['to', 'to only'],
            ['take', 'without'],
            ['none', 'to no value'],
          ]
        : c?.type === 'number'
          ? [
              ['to', 'to'],
              ['plus', '+'],
              ['minus', '−'],
              ['none', 'to no value'],
            ]
          : [
              ['to', 'to'],
              ['none', 'to no value'],
            ]
    how.replaceChildren(...list.map(([v, l]) => new Option(l, v)))
    value.hidden = false
    value.value = ''
    value.placeholder = c?.type === 'names' ? 'Name' : c?.type === 'date' ? '2026-12' : 'Value'
  }

  // Copy and paste -----------------------------------------------------------------------------------

  private block() {
    const sheet = this.sheet!
    const [a, b] = this.span
    const columns = this.columns.slice(a, b + 1)
    return this.chosen().map((id) => {
      const n = sheet.node(id)!
      return columns.map((c) => ({ text: sheet.plain(c, n), number: c.type === 'number' }))
    })
  }
  private onCopy(e: ClipboardEvent, cut: boolean) {
    if (!this.grid.contains(document.activeElement) || this.cell || !this.sheet || this.sheet.blank) return
    const rows = this.block()
    if (!rows.length) return
    e.preventDefault()
    const { text, html } = writeCells(rows)
    e.clipboardData?.setData('text/plain', text)
    e.clipboardData?.setData('text/html', html)
    this.copiedNow(text, cut)
  }
  private copiedNow(text: string, cut: boolean, ids = this.chosen(), sheet = this.sheet!) {
    this.text = text
    const rows = this.span[0] === 0
    this.copied = rows ? { ids, text, sheet } : null
    this.cut = rows && cut ? { ids: new Set(ids), text } : null
    if (cut && !rows) this.clear()
    this.paint()
    toast(
      cut && rows
        ? capabilities(ids.length) + ' cut. Select a place, and paste'
        : (cut ? 'Cut: ' : 'Copied: ') + plural(ids.length, 'row'),
    )
  }
  /** The menu has no event with a clipboard, so it asks the browser. */
  private async copyRows(cut = false) {
    if (this.column.kind === 'name') this.wholeRows()
    const { text, html } = writeCells(this.block())
    const [ids, sheet] = [this.chosen(), this.sheet!]
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ])
      this.copiedNow(text, cut, ids, sheet)
    } catch {
      await copyText(text, 'Copied: ' + plural(this.picked.size, 'row'))
    }
  }

  private async pasteClipboard() {
    const text = await navigator.clipboard.readText().catch(() => null)
    if (text?.trim()) this.pasteNew(text, null, 0)
    else
      toast(
        text === null
          ? 'The browser did not permit it. Go to the first row, and press ' + ctrl + 'V'
          : 'The clipboard has no text',
      )
  }
  private onPaste(e: ClipboardEvent) {
    // The field of a new name takes a list itself.
    if (e.defaultPrevented || this.cell || !this.sheet || !this.grid.contains(document.activeElement))
      return
    const text = e.clipboardData?.getData('text/plain') ?? ''
    e.preventDefault()
    if (text.trim()) this.paste(text)
  }
  /** A list in the field of a name makes capabilities, not one long name. */
  private pasteName(e: ClipboardEvent) {
    const { cell } = this
    const text = e.clipboardData?.getData('text/plain') ?? ''
    if (!cell || cell.id !== null || !/[\n\t]/.test(text.trim())) return
    e.preventDefault()
    const { parent, at } = this.sheet!.blank ? { parent: null, at: 0 } : this.draft!
    this.close(true)
    this.pasteNew(text, parent, at)
  }

  private paste(text: string) {
    const sheet = this.sheet!
    const n = this.node
    if (sheet.blank || !n) return this.pasteNew(text, null, 0)
    const parent = n.parent?.id ?? null
    const at = sheet.kids(parent).indexOf(n) + 1
    const same = (x: { text: string } | null) => x !== null && x.text === text.replace(/\r\n?/g, '\n')
    if (this.column.kind === 'name' || this.whole) {
      if (this.cut && same(this.cut)) {
        const { ids } = this.cut
        this.cut = null
        this.copied = null
        if (within(sheet, n.id, ids)) return toast('Select a place outside the rows that you cut')
        const list = tops(sheet, ids)
        // A part of a domain goes inside the domain that the user selects, and not beside it.
        const inside = list.every((x) => x.depth === n.depth + 1)
        this.move(ids, inside ? n.id : parent, inside ? null : (sheet.kids(parent)[at]?.id ?? null), true)
        this.pick(list.map((x) => x.id))
        return this.after()
      }
      if (this.copied && same(this.copied)) {
        // The rows come as they were at the copy, and not as they are now.
        const { ids, sheet: then } = this.copied
        const made = copies(sheet, ids, parent, at, then)
        this.change(made.edits, 'Paste ' + this.withAll(new Set(ids), then))
        this.pick(made.ids)
        return this.after()
      }
      const cells = readCells(text)
      if (cells.length > 1 || cells[0]?.length > 1) return this.pasteRows(text, parent, at)
    }
    this.pasteCells(readCells(text))
  }

  /** Lines with names: values for the capabilities that exist, or new ones. */
  private pasteRows(text: string, parent: string | null, at: number) {
    const sheet = this.sheet!
    const k = this.columns.findIndex((c) => c.key === 'name')
    const next = this.columns.slice(k + 1)
    const pasted = readTree(text, sheet, this.all, next) ?? readLines(text, this.all, next)
    const matches = matchLines(sheet, pasted.lines)
    const known = matches.filter((m) => m.nodes.length).length
    const values = pasted.lines.some((l) => l.cells.some(Boolean))
    // Only new names: no question is necessary.
    if (!known && !values)
      return pasted.point ? this.addPasted(pasted, parent, at) : this.pasteNew(text, parent, at)
    pasteDialog({
      sheet,
      columns: this.all,
      pasted,
      matches,
      place: this.node!,
      back: () => this.focus(),
      add: (lines, columns) => this.addPasted({ ...pasted, lines, columns }, parent, at),
      set: (edits, map, label, note, extra, later) => {
        // The new names come with the same change, so one undo takes all of it back.
        const p = { ...pasted, columns: map }
        const fresh = this.newcomers()
        for (const m of matches) if (m.nodes.length === 1) fresh.ids.set(m.line, m.nodes[0].id)
        const added = (extra ? newLines(pasted.lines, matches) : []).map(({ parent: up, lines }) =>
          up
            ? this.pasted({ ...p, lines }, up.id, up.children.length, fresh)
            : this.pasted({ ...p, lines }, parent, at, fresh),
        )
        const values = added.map((a) => a.values())
        // A capability of the model can need a new one.
        const links = later.map(({ id, line, cell }) => {
          const net = fresh.net()
          const way = map[cell]!.id as Way
          const to = net.read(linkText(p, pasted.lines[line], cell, net, fresh.ids), way, id)
          return to.ok ? net.edits(way, id, to.value) : null
        })
        const all = [
          ...edits,
          ...added.flatMap((a) => a.adds),
          ...values.flatMap((v) => v.edits),
          ...links.flatMap((l) => l ?? []),
        ]
        const ids = added.flatMap((a) => a.ids)
        const wrong = values.reduce((a, v) => a + v.wrong, 0) + links.filter((l) => !l).length
        const more = ids.length ? capabilities(ids.length) : ''
        const whole = label + (more && (label ? ', and add ' : 'Add ') + more)
        this.safe(all.length, whole)
        if (this.change([...this.typesOf(map), ...all], whole)) {
          for (const id of ids)
            for (let q = this.sheet!.node(id)?.parent; q; q = q.parent) this.opened.add(q.id)
          if (ids.length) {
            this.build()
            this.pick([ids[0]])
          }
          toast(
            [note, more && 'Added ' + more, wrong && plural(wrong, 'value') + ' did not fit the column']
              .filter(Boolean)
              .join('. '),
          )
        }
        this.after()
      },
    })
  }
  private pasteNew(text: string, parent: string | null, at: number) {
    const model = this.sheet!.blank ? readSheet(text) : null
    if (model?.roots) {
      const { roots, measures = {}, sets = {}, links = [] } = model
      const more: Edit[] = [
        ...Object.entries(measures).map(([id, values]): Edit => ({ do: 'measure', id, values })),
        ...Object.entries(sets).map(([set, values]): Edit => ({ do: 'define', set, values })),
        ...links.map(({ from, to, ...values }): Edit => ({ do: 'link', from, to, values })),
      ]
      const count = (l: readonly CapabilityInput[]): number =>
        l.reduce((a, c) => a + 1 + count(c.children ?? []), 0)
      const n = count(roots)
      if (this.addNew(roots, null, 0, 'Paste ' + capabilities(n), more)) this.pastedNow(n)
      return
    }
    this.addPasted(readLines(text, this.all, this.columns.slice(1)), parent, at)
  }
  private typesOf(columns: readonly (Column | null)[]) {
    return keepType(
      this.sheet!,
      columns.flatMap((c) => c ?? []),
    )
  }
  /** What one paste adds. A new capability can need another new one, also one in another group. */
  private newcomers() {
    const sheet = this.sheet!
    const places: Place[] = []
    let net: Links | undefined
    return {
      used: new Set(sheet.order.keys()),
      /** The capability of each line. */
      ids: new Map<number, string>(),
      places,
      net: () => (net ??= sheet.links.and(places)),
    }
  }
  /** The edits for pasted lines: the new capabilities, and then their values, when all new ones have their ids. */
  private pasted(p: Pasted, parent: string | null, at: number, fresh = this.newcomers()) {
    const { edits: adds, ids } = addLines(this.sheet!, p.lines, parent, at, fresh.used)
    p.lines.forEach((l, i) => {
      fresh.places.push({ id: ids[i], name: l.name })
      if (l.at !== undefined) fresh.ids.set(l.at, ids[i])
    })
    return { adds, ids, values: () => this.valuesOf(p, ids, fresh) }
  }
  private valuesOf(p: Pasted, ids: readonly string[], fresh: ReturnType<Editor['newcomers']>) {
    const sheet = this.sheet!
    const all = p.lines.flatMap((l) => l.cells)
    const commas = p.columns.map((c, k) =>
      p.point || !c
        ? false
        : commaIn(
            sheet,
            c,
            p.lines.flatMap((l) => l.cells[k] ?? []),
            all,
          ),
    )
    const edits: Edit[] = []
    let wrong = 0
    let two = ''
    const sure = p.point || usesComma(all) !== undefined
    p.lines.forEach((l, i) =>
      l.cells.forEach((text, k) => {
        const c = p.columns[k]
        if (!c || !text) return
        const to =
          c.kind === 'link'
            ? fresh.net().read(linkText(p, l, k, fresh.net(), fresh.ids), c.id as Way, ids[i])
            : read(sheet, c, text, commas[k])
        if (!to.ok) return void wrong++
        edits.push(
          ...(c.kind === 'link'
            ? fresh.net().edits(c.id as Way, ids[i], to.value as string[])
            : put(sheet, c, ids[i], to.value)),
        )
        if (c.type === 'number' && !sure) two ||= twoWays(text, to.value)
      }),
    )
    return { edits, wrong, two }
  }
  private addPasted(p: Pasted, parent: string | null, at: number) {
    if (!p.lines.length) return toast('The clipboard has no names')
    const { adds, ids, values } = this.pasted(p, parent, at)
    const { edits, wrong, two } = values()
    const roots = adds.flatMap((e) => (e.do === 'add' ? [e.capability] : []))
    const more = [...this.typesOf(p.columns), ...edits]
    if (!this.addNew(roots, parent, at, 'Paste ' + capabilities(p.lines.length), more)) return
    if (parent) this.opened.add(parent)
    // A short list shows all of it.
    if (ids.length <= 60) for (const id of ids) this.opened.add(id)
    this.pastedNow(
      p.lines.length,
      wrong,
      [two, p.lost && plural(p.lost, 'row') + ' had no name'].filter(Boolean).join('. '),
    )
    this.pick([ids[0]])
    this.after()
  }
  private pastedNow(n: number, wrong = 0, two = '') {
    this.draft = null
    this.cell = null
    const sheet = this.sheet!
    if (sheet.nodes.length === n) for (const id of openTo(sheet, firstLevels(sheet))) this.opened.add(id)
    this.build()
    this.put(this.lines[0]?.id ?? null, 'name')
    this.fresh()
    this.focus()
    toast(
      'Added ' +
        capabilities(n) +
        (wrong
          ? '. ' +
            plural(wrong, 'value') +
            ' did not fit the column, and ' +
            (wrong === 1 ? 'is' : 'are') +
            ' not in the model'
          : '') +
        (two && '. ' + two),
    )
  }

  /** A block of cells from the active cell to the right and down. One value fills all selected cells. */
  private pasteCells(block: string[][]) {
    const sheet = this.sheet!
    if (!block.length) return
    const ids = this.chosen()
    const [a, b] = this.span
    const one = block.length === 1 && block[0].length === 1
    const start = Math.min(...ids.map((id) => this.places.get(id)!))
    const fill = ids.length > 1 && ids.length % block.length === 0
    // A filter shows grey rows that it did not find. A column of values goes past them.
    const rows = fill
      ? ids
      : this.lines
          .slice(start)
          .flatMap((r, i) => (r && (!r.dim || (i === 0 && block.length === 1)) ? [r.id] : []))
          .slice(0, block.length)
    if (!rows.length) return toast('Select a row that the filter found')
    const width = one || (b > a && (b - a + 1) % block[0].length === 0) ? b - a + 1 : block[0].length
    const columns = this.columns.slice(a, a + width)
    // What the editor copied has its own numbers, with a point before the decimals.
    const mine = block.map((r) => r.join('\t')).join('\n') === this.text
    const sure = mine || usesComma(block.flat()) !== undefined
    const commas = columns.map((c, k) =>
      mine
        ? false
        : commaIn(
            sheet,
            c,
            block.flatMap((r) => r[k % r.length] ?? []),
            block.flat(),
          ),
    )
    const edits: Edit[] = []
    const used = new Set<Column>()
    const nodes = new Set<CapabilityNode>()
    const groups = groupsOf(sheet, rows)
    const kept = new Set<string>()
    let cells = 0
    let wrong = 0
    let why = ''
    let two = ''
    let last: unknown
    rows.forEach((id, i) => {
      const n = sheet.node(id)!
      columns.forEach((c, k) => {
        const row = block[i % block.length]
        const text = row[k % row.length]
        if (text === undefined) return
        if (sheet.plain(c, n).trim() === text.trim()) return
        const to = read(sheet, c, text, commas[k], id)
        if (!to.ok) {
          wrong++
          why ||= to.why
          return
        }
        const own = sheet.own(c, n) !== undefined
        if (to.value === null ? !own : shows(sheet, c, n, text, to.value)) return
        // A group that comes with its parts keeps the value that they give.
        if (!own && groups.has(id)) return void kept.add(id)
        edits.push(...put(sheet, c, id, to.value))
        cells++
        used.add(c)
        nodes.add(n)
        last = to.value
        if (c.type === 'number' && !sure) two ||= twoWays(text, to.value)
      })
    })
    const lost = fill ? 0 : block.length - rows.length
    const beyond = one ? 0 : Math.max(0, block[0].length - columns.length)
    const say = [
      wrong && plural(wrong, 'cell') + ' did not change: ' + why,
      kept.size && keepCalculated(kept.size),
      lost && plural(lost, 'row') + ' had no place',
      beyond && plural(beyond, 'column') + ' had no place. Add a column first, or paste at a name',
      two,
    ].filter(Boolean)
    if (!edits.length) return void (say.length && toast(say.join('. ')))
    const c = [...used][0]
    const label =
      cells === 1 || (one && used.size === 1)
        ? this.label(c, [...nodes], last)
        : 'Paste ' + (used.size === 1 ? c.label : plural(cells, 'value')) + ' for ' + called([...nodes])
    this.safe(edits.length, label)
    this.change([...keepType(sheet, used), ...edits], label)
    // The pasted block is selected, so the user sees where the values went.
    this.anchor = { row: rows[0], col: columns[0].key }
    this.put(rows.at(-1)!, columns.at(-1)!.key, true, false)
    if (say.length) toast(say.join('. '))
    this.after()
  }

  // Columns ------------------------------------------------------------------------------------------

  private columnForm(c: Column | null) {
    columnDialog({
      sheet: this.sheet!,
      column: c,
      all: this.all,
      shown: new Set(this.columns.map((x) => x.key)),
      back: () => this.focus(),
      save: (edits, label, key) => {
        if (!this.change(edits, label)) return
        if (!key) return
        this.put(this.row, key, false, false)
        this.bring()
        this.paint()
        this.mark()
        this.focus()
      },
      drop: c ? () => this.dropColumn(c) : undefined,
    })
  }
  private dropColumn(c: Column) {
    const sheet = this.sheet!
    const n = sheet.nodes.filter((x) => sheet.own(c, x) !== undefined).length
    const label = 'Remove the column ' + c.label
    this.safe(n, label)
    const i = this.columns.findIndex((x) => x.key === c.key)
    this.put(this.row, this.columns[Math.max(0, i - 1)].key, false, false)
    if (
      this.change(
        [
          c.kind === 'set'
            ? { do: 'define', set: c.id, values: null }
            : { do: 'measure', id: c.id, values: null },
        ],
        label,
      )
    )
      this.say('Removed ' + c.label + (n ? ' with ' + plural(n, 'value') : ''), '. Undo brings it back')
    this.after()
  }

  // A phone ------------------------------------------------------------------------------------------

  /** All values of one capability in a sheet at the bottom. */
  private details(draft?: Draft) {
    const sheet = this.sheet!
    const n = draft ? undefined : this.node
    if (!draft && !n) return
    phoneSheet({
      sheet: () => this.sheet!,
      id: n?.id ?? null,
      columns: this.all.filter((c) => c.type !== 'series'),
      add: (name) => {
        const { parent, at } = sheet.blank ? { parent: null, at: 0 } : draft!
        if (!this.addNew([{ name }], parent, at, 'Add ' + short(name))) return null
        this.draft = null
        const id = this.sheet!.kids(parent)[at].id
        if (parent) this.opened.add(parent)
        this.build()
        this.put(id, 'name')
        this.fresh()
        return id
      },
      set: (c, id, text) => {
        const to = read(this.sheet!, c, text, undefined, id)
        if (!to.ok) return { ok: false, say: to.why + '. The old value stays' }
        return { ok: true, say: this.setOne(c, this.sheet!.node(id)!, to.value, text) }
      },
      below: () => {
        const p = this.node?.parent?.id ?? null
        this.details({ parent: p, at: this.sheet!.kids(p).indexOf(this.node!) + 1 })
      },
      inside: () => this.details({ parent: this.row, at: this.node!.children.length }),
      move: () => this.askMove(),
      merge: () => this.askMerge(),
      remove: () => this.remove(),
    })
  }
}

/** What the columns with links mean, for their headings. */
const linkWords: Readonly<Record<Way, string>> = {
  needs: ': the capabilities that this one needs. A number in brackets is the delay before it feels a stop',
  feeds: ': the capabilities that need this one. A number in brackets is the delay before they feel a stop',
}
const sortWords = (c: Column | undefined, down: boolean) =>
  c?.type === 'number'
    ? down
      ? 'Highest first'
      : 'Lowest first'
    : c?.type === 'date'
      ? down
        ? 'Newest first'
        : 'Oldest first'
      : down
        ? 'Z to A'
        : 'A to Z'

const brief = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 })
/** A row of values as a small line. */
function line(values: readonly number[]) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const path = document.createElementNS(ns, 'path')
  const lo = Math.min(...values),
    hi = Math.max(...values)
  const at = (v: number, i: number) =>
    ((i / Math.max(1, values.length - 1)) * 76 + 2).toFixed(1) +
    ' ' +
    (hi > lo ? 16 - ((v - lo) / (hi - lo)) * 14 : 9).toFixed(1)
  path.setAttribute('d', 'M' + values.map(at).join('L'))
  svg.setAttribute('viewBox', '0 0 80 18')
  svg.setAttribute('aria-hidden', 'true')
  svg.append(path)
  const box = el(
    'span',
    { class: 'ed-spark' },
    el('span', { class: 'hush' }, values.length + ' values from ' + brief(lo) + ' to ' + brief(hi)),
  )
  box.append(svg)
  return box
}
