import type { Found, Headline, Proof, ProofRow } from '@trohde/capviz/answers'
import { copy, el, plural, save, toast } from './dom.js'
import { answers } from './stage.js'
import type { Stage } from './stage.js'

type Library = Awaited<ReturnType<typeof answers>>

/** What stands in the panel with the rows. */
export interface Sheet {
  /** `proof`: where the number of the headline comes from. `list`: what the filter finds. */
  kind: 'proof' | 'list'
  title: string
  /** The sentences above the rows. */
  lead: readonly string[]
  proof: Proof
  /** Lines for the second sheet of the Excel file, such as the headline and the source of the data. */
  about: readonly (readonly [string, string])[]
  /** The name of the Excel file. */
  file: string
}

/** The height of a row. A long list only draws the rows that a person can see. */
const high = 42
const spare = 12

/** The sign that this computer writes before the decimals. Excel wants the same one. */
const decimal = (1.5).toLocaleString().includes(',') ? ',' : '.'
const value = (v: string | number | undefined | null) =>
  typeof v === 'number' ? v.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : (v ?? '')

const activeButton = () => {
  const e = document.activeElement
  return e instanceof HTMLElement && e !== document.body ? e : null
}

/** The rows behind a sentence or a filter, at the right of the picture. On a phone, they are below it. */
export class Rows {
  private readonly box = el('section', { class: 'rows', id: 'rows', hidden: true })
  private sheet: Sheet | null = null
  private list: readonly ProofRow[] = []
  private selected: string | null = null
  private readonly body = el('tbody')
  private readonly scroll = el('div', { class: 'rows-scroll' })
  private first = -1
  private after: (() => void)[] = []
  /** The element that had the focus before the panel opened. */
  private from: HTMLElement | null = null
  private back: (() => void) | null = null
  private asked = false

  constructor(private readonly stage: Stage) {
    document.querySelector('.plate')!.after(this.box)
    this.scroll.addEventListener('scroll', () => this.draw(), { passive: true })
    new ResizeObserver(() => this.draw()).observe(this.scroll)
    stage.entered((room) => room !== 'view' && this.close(false))
    // Escape closes the panel from each place, but first the thing that is above it.
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !this.sheet) return
      const above = 'dialog[open], [popover]:popover-open, .condition, .writer, .wall:not([hidden])'
      if ((e.target as HTMLElement).closest('input, select, textarea') || document.querySelector(above))
        return
      this.close()
    })
    this.box.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') this.step(e)
    })
  }

  get kind() {
    return this.sheet?.kind ?? null
  }
  /** A question opens the next rows. They get the focus, and after them `back` takes it. */
  opener(back: () => void) {
    this.back = back
    this.asked = true
  }
  /** Hear when the panel closes. */
  closed(f: () => void) {
    this.after.push(f)
  }

  /** Show rows. With the same kind of rows as before, the panel keeps its place and the focus stays. */
  async show(sheet: Sheet) {
    const { allRows } = await answers()
    const same = this.sheet?.kind === sheet.kind
    if (!this.sheet) {
      this.from = activeButton()
      this.height = scrollY
    }
    const { asked } = this
    this.asked = false
    this.sheet = sheet
    this.list = allRows(sheet.proof)
    const top = same ? this.scroll.scrollTop : 0
    const inside = this.box.contains(document.activeElement)
    this.fill(sheet)
    this.box.hidden = false
    document.body.classList.add('with-rows')
    this.first = -1
    this.scroll.scrollTop = top
    this.draw()
    // The new parts of the panel take the place of the element that had the focus.
    if (same && !asked && (!inside || this.box.contains(document.activeElement))) return
    // On a phone, the panel is below the picture, so the page goes there.
    if (!same && matchMedia('(max-width: 860px)').matches) this.box.scrollIntoView({ block: 'start' })
    this.box.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true })
  }

  /** Where the page was before the panel opened. */
  private height = 0
  close(focus = true) {
    if (!this.sheet) return
    this.sheet = null
    this.box.hidden = true
    document.body.classList.remove('with-rows')
    for (const f of this.after) f()
    // The page went down to the panel. Without the panel, the answer is the thing to see.
    if (matchMedia('(max-width: 860px)').matches) scrollTo(0, this.height)
    const { from, back: other } = this
    this.from = this.back = null
    if (!focus) return
    if (other) return other()
    const back = [
      from,
      document.getElementById('list-open'),
      document.querySelector<HTMLElement>('.headline'),
    ]
    back.find((e) => e?.isConnected && e.offsetParent)?.focus({ preventScroll: true })
  }

  private fill({ title, lead, proof }: Sheet) {
    const { list } = this
    // A column with numbers only stands at the right, as in Excel.
    const numbers = proof.columns.map((_, i) =>
      list.every((r) => r.values[i] === undefined || /^[^\p{L}]*$/u.test(String(r.values[i] ?? ''))),
    )
    const wide = ['var(--name)', ...numbers.map((n) => (n ? '84px' : '150px'))]
    this.scroll.replaceChildren(
      el(
        'table',
        { 'aria-rowcount': String(list.length + 1) },
        el('colgroup', {}, ...wide.map((w) => el('col', { style: 'width:' + w }))),
        el(
          'thead',
          {},
          el(
            'tr',
            { 'aria-rowindex': '1' },
            el('th', { scope: 'col' }, 'Name'),
            ...proof.columns.map((c, i) =>
              el('th', { scope: 'col', class: numbers[i] ? 'n' : undefined, title: c }, c),
            ),
          ),
        ),
        this.body,
      ),
    )
    this.numbers = numbers
    this.box.setAttribute('aria-label', title)
    this.box.replaceChildren(
      el(
        'div',
        { class: 'rows-head' },
        el('h2', { tabindex: '-1' }, title),
        el(
          'button',
          { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => this.close() },
          '×',
        ),
      ),
      el('div', { class: 'rows-lead' }, ...lead.map((t) => el('p', {}, t))),
      el(
        'div',
        { class: 'rows-files', hidden: !list.length },
        el('button', { type: 'button', onclick: () => void this.copy() }, 'Copy the rows'),
        el('button', { type: 'button', onclick: () => void this.save() }, 'Save as Excel'),
        el('span', {}, plural(list.length, 'row')),
      ),
      this.scroll,
    )
    this.scroll.hidden = !list.length
  }
  private numbers: boolean[] = []

  private row(r: ProofRow, i: number) {
    const on = !!r.id && r.id === this.selected
    const tr = el(
      'tr',
      { 'data-row': String(i), 'aria-rowindex': String(i + 2), class: on ? 'on' : undefined },
      el(
        'th',
        { scope: 'row', title: r.name },
        r.id
          ? el('button', { type: 'button', 'data-id': r.id, 'aria-pressed': String(on) }, r.name)
          : el('span', { class: 'plain' }, r.name),
      ),
      ...this.numbers.map((n, x) => {
        const text = value(r.values[x])
        return el('td', { class: n ? 'n' : undefined, title: n ? undefined : text }, text)
      }),
    )
    if (r.id) tr.addEventListener('click', () => this.pick(r.id!))
    return tr
  }

  /** Draw the rows that a person can see, and some more on both sides. */
  private draw() {
    if (!this.sheet) return
    const { list, scroll } = this
    const all = list.length <= 80
    const from = all ? 0 : Math.max(0, Math.floor(scroll.scrollTop / high) - spare)
    const seen = Math.ceil((scroll.clientHeight || 600) / high) + 2 * spare
    const to = all ? list.length : Math.min(list.length, from + seen)
    // Some rows of the spare ones can go before the panel must draw again.
    if (this.first >= 0 && Math.abs(from - this.first) < spare / 2 && this.body.childElementCount >= seen)
      return
    this.first = from
    const space = (rows: number) =>
      rows > 0 &&
      el(
        'tr',
        { 'aria-hidden': 'true' },
        el('td', { colspan: String(this.numbers.length + 1), style: `height:${rows * high}px;padding:0` }),
      )
    const active = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-row]')
      ?.dataset.row
    const parts = [
      space(from),
      ...list.slice(from, to).map((r, i) => this.row(r, from + i)),
      space(list.length - to),
    ]
    this.body.replaceChildren(...parts.filter((p) => p !== false))
    if (active !== undefined) this.at(Number(active))?.focus({ preventScroll: true })
  }

  private at(i: number) {
    return this.body.querySelector<HTMLElement>(`[data-row="${i}"] button`)
  }
  private step(e: KeyboardEvent) {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-row]')
    const next = row ? Number(row.dataset.row) + (e.key === 'ArrowDown' ? 1 : -1) : 0
    if (next < 0 || next >= this.list.length) return
    e.preventDefault()
    const { scroll } = this
    const head = 48
    if (next * high < scroll.scrollTop) scroll.scrollTop = next * high
    else if ((next + 1) * high + head > scroll.scrollTop + scroll.clientHeight)
      scroll.scrollTop = (next + 1) * high + head - scroll.clientHeight
    this.first = -1
    this.draw()
    this.at(next)?.focus({ preventScroll: true })
  }

  private pick(id: string) {
    this.selected = this.selected === id ? null : id
    for (const b of this.body.querySelectorAll<HTMLElement>('[data-id]')) {
      const on = b.dataset.id === this.selected
      b.setAttribute('aria-pressed', String(on))
      b.closest('tr')!.classList.toggle('on', on)
    }
    this.stage.select(this.selected)
  }

  private async copy() {
    const { rowsText } = await answers()
    await copy(
      rowsText(this.sheet!.proof, decimal),
      plural(this.list.length, 'row') + ' copied. Paste them in Excel',
    )
  }
  private async save() {
    const { rowsBytes } = await answers()
    const { proof, about, file } = this.sheet!
    const bytes = await rowsBytes(proof, about)
    save(
      file.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-') + '.xlsx',
      new Blob([bytes as BlobPart], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    )
    toast('The Excel file is ready')
  }
}

const facts = new WeakMap<Stage['atlas'], Map<string, Headline | null>>()
/** The fact that a question asks for, with the data of now. */
export function factBy(library: Library, atlas: Stage['atlas'], question: string): Headline | null {
  const all = facts.get(atlas) ?? new Map<string, Headline | null>()
  facts.set(atlas, all)
  let fact = all.get(question)
  if (fact === undefined) all.set(question, (fact = library.ask(question, atlas).fact ?? null))
  return fact
}

const kept = new WeakMap<Stage['atlas'], Map<string, Found | null>>()
/**
 * What the filter of the picture finds. The list is always about the complete model, because a click in it can open a
 * part. The headline is about the opened part, the same as the picture.
 */
export function foundBy(library: Library, { atlas, look }: Stage, part = false): Found | null {
  const { where } = look
  if (!where) return null
  const focus = part ? look.focus : undefined
  const all = kept.get(atlas) ?? new Map<string, Found | null>()
  kept.set(atlas, all)
  const key = JSON.stringify([where, focus])
  let found = all.get(key)
  if (found === undefined) {
    try {
      const own = focus === undefined ? atlas : atlas.with({ focus })
      found = library.find(library.filterOf(where, own), own)
    } catch {
      // `main.ts` tells the person that the filter is not correct.
      found = null
    }
    all.set(key, found)
  }
  return found
}

/** Where the data comes from, for a person who asks who said this and when. */
export function sourceOf({ atlas }: Stage, dateText: (date: string) => string): [string, string][] {
  const { source, asOf, asOfKind } = atlas.input
  const label = asOfKind === 'import' ? 'Day of the import' : 'Date of the data'
  return [
    ['Model', atlas.name],
    ...(source ? [['Source', source] as [string, string]] : []),
    ...(asOf ? [[label, dateText(String(asOf))] as [string, string]] : []),
  ]
}

let panel: Rows | undefined
/** The only panel with rows. The headline and the filter use the same one. */
export const rows = (stage: Stage) => (panel ??= new Rows(stage))
