import {
  ModelError,
  createAtlas,
  fromTable,
  fromWorkbook,
  openFile,
  overview,
  parseTable,
  viewOf,
} from '@trohde/capviz'
import type { Atlas, ModelInput, Opened, Sheet, TableNotes } from '@trohde/capviz'
import { el, get, light, plural } from './dom.js'

/** What each column of a sheet became, and what the reader changed. */
interface Reading {
  columns: string[]
  levels: string[]
  about: string[]
  notes: string[]
}

/** Read text as a model. It can be JSON, or rows from a sheet. */
export function readModel(text: string, name?: string, reading?: Reading): ModelInput {
  const t = text.trim()
  if (/^[[{]/.test(t)) {
    const data = JSON.parse(t) as ModelInput | ModelInput[]
    return Array.isArray(data) ? ({ name, roots: data } as unknown as ModelInput) : { name, ...data }
  }
  const says = reading ? listen(reading) : {}
  return fromTable(parseTable(t, says), { name: name ?? 'My model', ...says })
}

/** What the library says while it reads a sheet. */
const listen = (reading: Reading): TableNotes => ({
  note: (message) => void reading.notes.push(message),
  columns: (names, tree) => {
    reading.columns = [...names]
    reading.levels = [...(tree.levels ?? (tree.label ? [tree.label] : []))]
    reading.about = [tree.id, tree.parent, tree.outline].filter((c) => c !== undefined)
  },
})
const nothing = (): Reading => ({ columns: [], levels: [], about: [], notes: [] })

function explain(error: unknown) {
  if (error instanceof SyntaxError) return 'This starts as JSON, but it is not complete: ' + error.message
  return error instanceof Error ? error.message + '.' : String(error)
}

/** The first bytes of an Excel workbook, an old Excel file, or a file with XML. All other files are text. */
const isOffice = (b: Uint8Array) =>
  (b[0] === 0x50 && b[1] === 0x4b) ||
  (b[0] === 0xd0 && b[1] === 0xcf) ||
  /^[\uFEFF\uFFFD\0\s]*</.test(new TextDecoder().decode(b.subarray(0, 60)))

/** The first rows of a sheet. */
function grid(s: Sheet) {
  const rows = s.rows.filter((r) => r.some(Boolean)).slice(0, 30)
  const wide = rows.reduce((a, r) => Math.max(a, r.length), 0)
  const used = Array.from({ length: wide }, (_, x) => x)
    .filter((x) => rows.some((r) => r[x]))
    .slice(0, 12)
  return el(
    'table',
    {},
    ...rows.map((r) => el('tr', {}, ...used.map((x) => el('td', {}, (r[x] ?? '').slice(0, 60))))),
  )
}

/** The first capabilities of a model, with their place in the tree. */
function outline(model: ModelInput) {
  const lines: HTMLElement[] = []
  const visit = (nodes: NonNullable<ModelInput['roots']>, depth: number) => {
    for (const n of nodes) {
      if (lines.length >= 40) return
      lines.push(el('li', { style: 'padding-left:' + depth * 18 + 'px' }, n.name))
      if (n.children) visit(n.children, depth + 1)
    }
  }
  visit(model.roots ?? [], 0)
  return el('div', { class: 'file-rows', tabindex: 0 }, el('ul', {}, ...lines))
}

/** The text of a file. Excel on Windows can save a CSV in an older encoding. */
function decode(data: Uint8Array) {
  const [a, b] = data
  if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff))
    return new TextDecoder(a === 0xff ? 'utf-16le' : 'utf-16be').decode(data)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    return new TextDecoder('windows-1252').decode(data)
  }
}

/** The dialog that opens the user's own data, and says which views it opens. */
export class Own {
  private readonly dialog = get<HTMLDialogElement>('own')
  private readonly text = el('textarea', {
    'aria-label': 'Your rows',
    spellcheck: 'false',
    placeholder: 'Domain\tCapability\tMaturity\tCost\nSales\tFare Management\t4\t4.8\n…',
    oninput: () => this.read(),
  })
  /** The place for the text, or for a card about the file. */
  private readonly source = el('div', { class: 'own-source' }, this.text)
  private readonly result = el('div', { class: 'result', 'aria-live': 'polite' })
  private model: ModelInput | null = null
  private reading = nothing()
  private name: string | undefined
  /** The number of the last file, so that a slow file does not replace a newer one. */
  private turn = 0

  constructor(private readonly done: (model: ModelInput) => void) {
    const file = el('input', {
      type: 'file',
      accept: '.xlsx,.xlsm,.xml,.archimate,.json,.csv,.tsv,.txt',
      hidden: true,
      onchange: () => {
        if (file.files?.[0]) void this.file(file.files[0])
        // The same file can be chosen again, for example after a change in Excel.
        file.value = ''
      },
    })
    this.dialog.append(
      el(
        'div',
        { class: 'own-in' },
        el(
          'div',
          { class: 'own-left' },
          el('h2', { id: 'own-title' }, 'Use your data'),
          el(
            'p',
            {},
            'Drop a file here: an Excel workbook, an ArchiMate model, CSV or JSON. You can also copy rows from a sheet and paste them. The data stays in this browser.',
          ),
          this.source,
          el(
            'div',
            { class: 'own-more' },
            el('button', { type: 'button', onclick: () => void this.example() }, 'Load an example sheet'),
            el('button', { type: 'button', onclick: () => file.click() }, 'Choose a file'),
            file,
          ),
        ),
        this.result,
      ),
      el(
        'button',
        { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => this.dialog.close() },
        '×',
      ),
    )
    light(this.dialog)
    for (const type of ['dragover', 'drop'] as const)
      addEventListener(type, (e) => {
        const f = e.dataTransfer?.files[0]
        if (type === 'dragover' && !e.dataTransfer?.types.includes('Files')) return
        e.preventDefault()
        if (type === 'drop' && f) {
          this.show()
          void this.file(f)
        }
      })
    this.read()
  }

  show() {
    if (!this.dialog.open) this.dialog.showModal()
    this.text.focus()
  }

  private async file(f: File) {
    const turn = ++this.turn
    const name = f.name.replace(/\.[^.]+$/, '')
    this.model = null
    this.result.replaceChildren(el('h3', {}, 'Reading ' + f.name + '…'))
    try {
      const bytes = new Uint8Array(await f.arrayBuffer())
      if (!isOffice(bytes)) {
        if (turn === this.turn) this.paste(decode(bytes), name)
        return
      }
      const reading = nothing()
      const opened = await openFile(bytes, listen(reading))
      if (turn !== this.turn) return
      this.reading = reading
      this.card(f.name, name, opened)
    } catch (error) {
      if (turn !== this.turn) return
      this.source.replaceChildren(
        el('div', { class: 'file' }, this.fileHead(f.name, 'This file did not open')),
      )
      this.fail(error)
    }
  }
  private async example() {
    const r = await fetch(new URL('../models/airline.tsv', document.baseURI))
    this.paste(await r.text(), 'Airline')
  }
  private paste(text: string, name: string | undefined) {
    this.turn++
    this.source.replaceChildren(this.text)
    this.text.value = text
    this.name = name
    this.read()
  }

  private fileHead(name: string, about: string) {
    return el(
      'div',
      { class: 'file-head' },
      el('div', {}, el('b', {}, name), el('span', {}, about)),
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            this.paste('', undefined)
            this.text.focus()
          },
        },
        'Remove',
      ),
    )
  }

  /** A workbook or an ArchiMate model is not a text to change, so the dialog shows what is in the file. */
  private card(file: string, name: string, { model, kind, sheet, sheets }: Opened) {
    const show = (m: ModelInput) => this.use({ ...m, name: m.name ?? name })
    if (kind !== 'workbook' || !sheets) {
      this.source.replaceChildren(
        el('div', { class: 'file' }, this.fileHead(file, 'ArchiMate model'), outline(model)),
      )
      show(model)
      return
    }
    const box = el('div', { class: 'file-rows', tabindex: 0 })
    const pick = el(
      'select',
      {
        onchange: () => {
          const turn = ++this.turn
          fill(pick.value)
          const reading = nothing()
          fromWorkbook(sheets, { sheet: pick.value, ...listen(reading) }).then(
            (m) => {
              if (turn !== this.turn) return
              this.reading = reading
              show(m)
            },
            (error: unknown) => turn === this.turn && this.fail(error),
          )
        },
      },
      ...sheets.map((s) => el('option', {}, s.name)),
    )
    const said = el('p', {})
    const fill = (wanted: string) => {
      const s = sheets.find((x) => x.name === wanted)!
      const rows = s.rows.filter((r) => r.some(Boolean)).length
      said.textContent = 'CapViz read this sheet. It has ' + plural(rows, 'row') + '.'
      box.replaceChildren(grid(s))
    }
    pick.value = sheet ?? sheets[0]?.name ?? ''
    if (sheets.length) fill(pick.value)
    this.source.replaceChildren(
      el(
        'div',
        { class: 'file' },
        this.fileHead(file, 'Excel workbook, ' + plural(sheets.length, 'sheet')),
        el('div', { class: 'file-sheet' }, el('label', {}, 'Sheet ', pick), said),
        box,
      ),
    )
    show(model)
  }

  private read() {
    this.model = null
    if (!this.text.value.trim()) {
      this.name = undefined
      this.result.replaceChildren(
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
          'Only the names are necessary. Each other column opens more views. The names of the columns can be different.',
        ),
      )
      return
    }
    try {
      this.reading = nothing()
      this.use(readModel(this.text.value, this.name, this.reading))
    } catch (error) {
      this.fail(error)
    }
  }

  private use(model: ModelInput) {
    try {
      const atlas = createAtlas(model)
      this.model = model
      this.report(atlas)
    } catch (error) {
      this.fail(error)
    }
  }

  private fail(error: unknown) {
    this.model = null
    this.result.replaceChildren(
      el('h3', {}, 'This does not work yet'),
      el(
        'p',
        { class: 'fault' },
        error instanceof ModelError || error instanceof Error ? explain(error) : 'Unknown error',
      ),
    )
  }

  /** Say what each column became, so that the user sees a wrong reading before the map opens. */
  private columns(atlas: Atlas) {
    const { columns, levels, about } = this.reading
    if (!columns.length) return false
    const what = (c: string): string => {
      const level = levels.indexOf(c)
      if (level >= 0)
        return level === levels.length - 1 ? 'the capability' : 'level ' + (level + 1) + ' of the map'
      if (about.includes(c)) return 'the place in the tree'
      const m = atlas.measures.get(c)
      if (m?.type === 'number')
        return m.role && m.role !== c.toLowerCase() ? 'number, as ' + m.role : 'number'
      if (m) return m.type === 'date' ? 'date' : m.type === 'category' ? 'category' : 'text'
      const found = [...atlas.sets.values()].find((s) => s.label === c || s.label === c + 's')
      if (found) return plural(found.items.length, 'name')
      return /^(short|description)$/i.test(c) ? 'text' : atlas.written.length ? 'links' : 'no values'
    }
    return el(
      'details',
      { open: true, class: 'read' },
      el('summary', {}, 'How CapViz reads your columns'),
      el('dl', {}, ...columns.flatMap((c) => [el('dt', {}, c), el('dd', {}, what(c))])),
      el('p', {}, 'Is a level wrong? Give the columns the names Domain, Group and Capability.'),
    )
  }

  private report(atlas: Atlas) {
    const all = overview(atlas)
    const ready = all.filter((s) => s.ready)
    const deep = atlas.nodes.reduce((a, n) => Math.max(a, n.depth), 1)
    const chip = (id: string, on: boolean) => el('li', { class: on ? 'on' : '' }, viewOf(id).title)
    const body = el(
      'div',
      {},
      el(
        'p',
        { class: 'count' },
        el('b', {}, String(ready.length)),
        ' of ' + all.length + ' views can show this',
      ),
      el(
        'p',
        {},
        // In a deep model, each level has capabilities. In a small one, the upper levels are only groups.
        deep > 3
          ? plural(atlas.nodes.length, 'capability', 'capabilities') + ' in ' + deep + ' levels.'
          : plural(atlas.leaves.length, 'capability', 'capabilities') +
              ' in ' +
              plural(atlas.domains.length, atlas.topLevel) +
              '.',
      ),
      ...this.reading.notes.map((n) => el('p', { class: 'fault' }, n + '.')),
      this.columns(atlas),
      el('ul', { class: 'chips' }, ...ready.map((s) => chip(s.view, true))),
      ready.length < all.length &&
        el(
          'details',
          {},
          el('summary', {}, 'Open ' + plural(all.length - ready.length, 'more view')),
          el(
            'dl',
            {},
            ...all
              .filter((s) => !s.ready)
              .flatMap((s) => [
                el('dt', {}, viewOf(s.view).title),
                el('dd', {}, s.missing.map((m) => m.hint).join(' ')),
              ]),
          ),
        ),
      atlas.issues.length > 0 &&
        el(
          'details',
          {},
          el('summary', {}, plural(atlas.issues.length, 'note') + ' about the data'),
          el('ul', {}, ...atlas.issues.slice(0, 20).map((i) => el('li', {}, i.message + '.'))),
        ),
      el(
        'button',
        {
          type: 'button',
          class: 'solid',
          onclick: () => {
            if (!this.model) return
            this.done(this.model)
            this.dialog.close()
          },
        },
        'Show my map',
      ),
    )
    this.result.replaceChildren(...body.childNodes)
  }
}
