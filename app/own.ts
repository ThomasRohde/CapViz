import { ModelError, createAtlas, detectColumns, fromTable, overview, parseTable, viewOf } from 'capviz'
import type { Atlas, ModelInput } from 'capviz'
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
  const note = (message: string) => void reading?.notes.push(message)
  const rows = parseTable(t, { note })
  if (reading && rows.length) {
    const cols = detectColumns(rows)
    reading.columns = Object.keys(rows[0])
    reading.levels = [...(cols.levels ?? (cols.label ? [cols.label] : []))]
    reading.about = [cols.id, cols.parent].filter((c) => c !== undefined)
  }
  return fromTable(rows, { name: name ?? 'My model', note })
}

function explain(error: unknown) {
  if (error instanceof SyntaxError) return 'This starts as JSON, but it is not complete: ' + error.message
  return error instanceof Error ? error.message + '.' : String(error)
}

/** The text of a file. Excel on Windows can save a CSV in an older encoding. */
function decode(data: ArrayBuffer) {
  const [a, b] = new Uint8Array(data)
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
  private readonly result = el('div', { class: 'result', 'aria-live': 'polite' })
  private model: ModelInput | null = null
  private reading: Reading = { columns: [], levels: [], about: [], notes: [] }
  private name: string | undefined

  constructor(private readonly done: (model: ModelInput) => void) {
    const file = el('input', {
      type: 'file',
      accept: '.json,.csv,.tsv,.txt',
      hidden: true,
      onchange: () => file.files?.[0] && void this.file(file.files[0]),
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
            'Copy rows from Excel or Google Sheets and paste them here. You can also drop a CSV or JSON file. The data stays in this browser.',
          ),
          this.text,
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
    this.name = f.name.replace(/\.[^.]+$/, '')
    this.text.value = decode(await f.arrayBuffer())
    this.read()
  }
  private async example() {
    const r = await fetch(new URL('../models/airline.tsv', document.baseURI))
    this.name = 'Airline'
    this.text.value = await r.text()
    this.read()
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
      this.reading = { columns: [], levels: [], about: [], notes: [] }
      const model = readModel(this.text.value, this.name, this.reading)
      const atlas = createAtlas(model)
      this.model = model
      this.report(atlas)
    } catch (error) {
      this.result.replaceChildren(
        el('h3', {}, 'This does not work yet'),
        el(
          'p',
          { class: 'fault' },
          error instanceof ModelError || error instanceof Error ? explain(error) : 'Unknown error',
        ),
      )
    }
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
      return /^(short|description)$/i.test(c) ? 'text' : atlas.links.length ? 'links' : 'no values'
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
        plural(atlas.leaves.length, 'capability', 'capabilities') +
          ' in ' +
          plural(atlas.domains.length, 'domain') +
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
