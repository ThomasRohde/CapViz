import {
  applyEdits,
  createAtlas,
  draw,
  fromTable,
  modelCount,
  parseTable,
  toSvg,
  withIds,
} from '@trohde/capviz'
import type { CapabilityInput, ModelInput } from '@trohde/capviz'
import { el } from './dom.js'
import { samples } from './samples.js'
import type { Card } from './store.js'
import { loadSample } from './work.js'

// From a list -------------------------------------------------------------------------------------

interface Line {
  /** How far the line stands from the left, or its level when numbers tell it. */
  at: number
  name: string
}
export interface Listed {
  model: ModelInput
  /** What Atlas did with the text, for the user. */
  notes: string[]
}

const code = /^(\d+(?:\.\d+)+|\d+)[.)]?\s+(?=\S)/
const bullet = /^(?:[-*•–+▪◦]|\d+[.)])\s+(?=\S)/

/** Rows with the same number of cells, such as rows from a sheet or a CSV file. */
function isTable(lines: readonly string[]) {
  const inner = lines.filter((l) => /\S\t+\S/.test(l)).length
  if (inner > lines.length / 2) return true
  return [';', ','].some((s) => {
    const n = lines[0].split(s).length
    return n > 1 && lines.length > 1 && lines.every((l) => l.split(s).length === n)
  })
}

/**
 * Read a list as a model. The space before a line tells its level, and numbers such as 1.2.3 do it too. Rows with
 * columns are a sheet.
 */
export function readList(text: string, name: string): Listed | null {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r\n?|\n/)
    .filter((l) => l.trim())
  if (!lines.length) return null
  const notes: string[] = []
  if (isTable(lines)) {
    const note = (message: string) => void notes.push(message)
    return { model: withIds(fromTable(parseTable(lines.join('\n'), { note }), { name, note })), notes }
  }
  const coded = lines.filter((l) => code.test(l.trim())).length
  const deep = lines.filter((l) => /^\d+\.\d+/.test(l.trim())).length
  const byCode = deep > 0 && coded >= lines.length * 0.8
  let last = 0
  const read = lines.map((l): Line => {
    const bare = l.trim()
    if (byCode) {
      const found = code.exec(bare)
      // A line without a number stays below the line before it.
      if (!found) return { at: last + 1, name: bare }
      last = found[1].split('.').filter((p, i) => !i || p !== '0').length
      return { at: last, name: bare.slice(found[0].length) }
    }
    let at = 0
    for (const c of l) {
      if (c === '\t') at += 4 - (at % 4)
      else if (/\s/.test(c)) at++
      else break
    }
    return { at, name: bare.replace(bullet, '') }
  })
  const roots: CapabilityInput[] = []
  const above: { at: number; children: CapabilityInput[] }[] = []
  /** The names that a place has already, in small letters, and the ones that it has more than one time. */
  const seen = new Map<CapabilityInput[], Map<string, { name: string; times: number }>>()
  for (const { at, name } of read) {
    while (above.length && above.at(-1)!.at >= at) above.pop()
    const list = above.at(-1)?.children ?? roots
    const names = seen.get(list) ?? new Map<string, { name: string; times: number }>()
    seen.set(list, names)
    const had = names.get(name.toLowerCase())
    if (had) had.times++
    else names.set(name.toLowerCase(), { name, times: 1 })
    const children: CapabilityInput[] = []
    list.push({ name: name.slice(0, 200), children })
    above.push({ at, children })
  }
  const clean = (list: readonly CapabilityInput[]): CapabilityInput[] =>
    list.map(
      ({ children, ...c }) =>
        (children?.length ? { ...c, children: clean(children) } : c) as CapabilityInput,
    )
  if (byCode) notes.push('The numbers at the start of the lines tell the levels. They are not in the names')
  const twins = [...seen.values()].flatMap((names) => [...names.values()].filter((n) => n.times > 1))
  if (twins.length === 1)
    notes.push(
      twins[0].name + ' is ' + twins[0].times + ' times in the same place. Atlas keeps all of them',
    )
  else if (twins.length)
    notes.push(
      twins.length.toLocaleString('en-GB') +
        ' names are more than one time in the same place, for example ' +
        twins[0].name +
        '. Atlas keeps all of them',
    )
  return { model: withIds({ name, roots: clean(roots) }), notes }
}

// From an example ---------------------------------------------------------------------------------

/** The example without the domains that the user does not want, and without its values when he wants names only. */
export function fromExample(
  model: ModelInput,
  keep: ReadonlySet<string>,
  values: boolean,
  name: string,
): ModelInput {
  const all = withIds(model)
  const gone = (all.roots ?? []).filter((r) => !keep.has(String(r.id)))
  const {
    baseline: _,
    id: __,
    $schema: ___,
    ...part
  } = applyEdits(
    all,
    gone.map((r) => ({ do: 'remove', id: String(r.id) })),
  )
  if (values) return { ...part, name }
  const bare = ({ id, name, short, description, children }: CapabilityInput): CapabilityInput => ({
    id,
    name,
    ...(short && { short }),
    ...(description && { description }),
    ...(children?.length && { children: children.map(bare) }),
  })
  return { name, roots: (part.roots ?? []).map(bare) }
}

// The page ----------------------------------------------------------------------------------------

type Way = 'example' | 'list' | 'empty'
export type Origin = NonNullable<Card['origin']>

const listExample =
  'Sales\n  Pricing\n  Quotes and orders\n  Key accounts\nOperations\n  Planning\n  Delivery'

/** The text of the list, until there is a map of it. A reload or a closed window does not lose it. */
const listKey = 'capviz-atlas-list'
function typed(text?: string): string {
  try {
    if (text) localStorage.setItem(listKey, text)
    else if (text === '') localStorage.removeItem(listKey)
    return localStorage.getItem(listKey) ?? ''
  } catch {
    return ''
  }
}

/** The way to a first model: from an example, from a list, or empty. */
export class Start {
  readonly box = el('div', { class: 'st' })
  /** A text that waits is the way to go on. */
  private way: Way = typed() ? 'list' : 'example'
  private sample = samples[0].id
  private readonly off = new Set<string>()
  private source: ModelInput | null = null
  private ready: { model: ModelInput; origin: Origin } | null = null
  private timer = 0
  private turn = 0
  private url = ''
  /** The user gave the name, so an other example does not change it. */
  private named = false

  private readonly side = el('div', { class: 'st-side' })
  private readonly picture = el('img', { alt: 'The map of the new model', hidden: true })
  private readonly empty = el('p', { class: 'st-none' })
  private readonly says = el('div', { class: 'st-says', role: 'status' })
  private readonly go = el(
    'button',
    { type: 'button', class: 'solid', onclick: () => void this.make() },
    'Start with this',
  )
  private readonly name = el('input', {
    type: 'text',
    maxlength: 120,
    oninput: () => {
      this.named = !!this.name.value.trim()
      this.later()
    },
  })
  private readonly domain = el('input', {
    type: 'text',
    maxlength: 120,
    value: 'First domain',
    oninput: () => this.later(),
  })
  private readonly text = el('textarea', {
    'aria-label': 'The names',
    spellcheck: 'false',
    placeholder: listExample,
    value: typed(),
    oninput: () => this.wrote(),
    onkeydown: (e: KeyboardEvent) => this.indent(e),
  })
  private readonly names = el('input', {
    type: 'radio',
    name: 'st-values',
    checked: true,
    onchange: () => this.later(0),
  })
  private readonly values = el('input', { type: 'radio', name: 'st-values', onchange: () => this.later(0) })

  constructor(
    private readonly dark: () => boolean,
    private readonly done: (model: ModelInput, origin: Origin) => Promise<void>,
  ) {
    this.box.append(
      this.side,
      el('div', { class: 'st-view' }, this.says, el('div', { class: 'st-map' }, this.picture, this.empty)),
    )
  }

  show(way: Way = this.way) {
    this.way = way
    const tab = (id: Way, label: string) =>
      el(
        'button',
        {
          type: 'button',
          role: 'tab',
          'aria-selected': String(id === way),
          tabindex: id === way ? 0 : -1,
          'data-way': id,
          onclick: () => {
            this.show(id)
            this.side.querySelector<HTMLElement>('[data-way="' + id + '"]')?.focus()
          },
        },
        label,
      )
    const tabs = el(
      'div',
      {
        class: 'st-ways',
        role: 'tablist',
        'aria-label': 'How do you want to start?',
        onkeydown: (e: KeyboardEvent) => {
          const all: Way[] = ['example', 'list', 'empty']
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? 2 : 0
          if (!step) return
          e.preventDefault()
          const next = all[(all.indexOf(way) + step) % 3]
          this.show(next)
          this.side.querySelector<HTMLElement>('[data-way="' + next + '"]')?.focus()
        },
      },
      tab('example', 'From an example'),
      tab('list', 'From a list'),
      tab('empty', 'Empty'),
    )
    const field = (label: string, input: HTMLElement) =>
      el('label', { class: 'st-field' }, el('span', {}, label), input)
    this.side.replaceChildren(
      tabs,
      ...(way === 'example' ? [this.example()] : []),
      ...(way === 'list'
        ? [
            el(
              'p',
              {},
              'Write one name on each line. Put spaces or a tab before a line, and it goes below the line above it. You can also paste rows from Excel, with the names of the columns.',
            ),
            this.text,
          ]
        : []),
      ...(way === 'empty'
        ? [
            el('p', {}, 'The editor opens with one domain. Add the capabilities there.'),
            field('Name of the first domain', this.domain),
          ]
        : []),
      field('Name of the model', this.name),
      el('div', { class: 'st-go' }, this.go),
    )
    if (!this.named) this.name.value = way === 'example' ? this.usual() : 'My capability map'
    void this.preview()
  }
  focus() {
    const first =
      this.way === 'list' ? this.text : this.side.querySelector<HTMLElement>('[aria-selected="true"]')
    first?.focus()
  }

  private usual() {
    const s = samples.find((x) => x.id === this.sample)!
    return 'My ' + s.name.replace(/,.*/, '').toLowerCase()
  }

  private example() {
    const pick = el(
      'select',
      {
        onchange: () => {
          this.sample = pick.value
          this.source = null
          this.off.clear()
          this.show()
        },
      },
      ...samples.map((s) => el('option', { value: s.id }, s.name)),
    )
    pick.value = this.sample
    const domains = el('div', { class: 'st-domains' })
    void loadSample(this.sample).then(
      (m) => {
        this.source = withIds(m)
        this.domains(domains)
        void this.preview()
      },
      () =>
        domains.replaceChildren(el('p', {}, 'Atlas could not load this example. Look at your connection.')),
    )
    return el(
      'div',
      { class: 'st-example' },
      el('label', { class: 'st-field' }, el('span', {}, 'Line of business'), pick),
      domains,
      el(
        'fieldset',
        {},
        el('legend', {}, 'What do you want to take?'),
        el('label', {}, this.names, ' Only the names'),
        el('label', {}, this.values, ' The names and the example values'),
      ),
      el(
        'p',
        { class: 'st-note' },
        'The names are an example, and not the names of your company. Change them after the start.',
      ),
    )
  }

  private domains(box: HTMLElement) {
    const roots = this.source?.roots ?? []
    const inside = (c: CapabilityInput): number => (c.children ?? []).reduce((a, x) => a + 1 + inside(x), 0)
    const all = (on: boolean) => () => {
      for (const r of roots) {
        if (on) this.off.delete(String(r.id))
        else this.off.add(String(r.id))
      }
      this.domains(box)
      this.later(0)
    }
    box.replaceChildren(
      el(
        'div',
        { class: 'st-all' },
        el('b', {}, 'Domains to keep'),
        el('button', { type: 'button', class: 'link', onclick: all(true) }, 'All'),
        el('button', { type: 'button', class: 'link', onclick: all(false) }, 'None'),
      ),
      ...roots.map((r) => {
        const check = el('input', {
          type: 'checkbox',
          checked: !this.off.has(String(r.id)),
          onchange: () => {
            if (check.checked) this.off.delete(String(r.id))
            else this.off.add(String(r.id))
            this.later(0)
          },
        })
        return el(
          'label',
          {},
          check,
          el('span', {}, r.name),
          el('small', {}, inside(r).toLocaleString('en-GB')),
        )
      }),
    )
  }

  /** Tab makes a level in the list. Escape and then Tab leaves the field, for a person with a keyboard only. */
  private leaves = false
  private indent(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      this.leaves = true
      e.stopPropagation()
      e.preventDefault()
      return
    }
    // Shift alone comes before Shift+Tab.
    if (e.key === 'Shift') return
    if (e.key !== 'Tab' || this.leaves || e.ctrlKey || e.altKey || e.metaKey) {
      this.leaves = false
      return
    }
    e.preventDefault()
    const { text } = this
    const { value, selectionStart: a, selectionEnd: b } = text
    const from = value.lastIndexOf('\n', a - 1) + 1
    const lines = value.slice(from, b).split('\n')
    const next = lines.map((l) => (e.shiftKey ? l.replace(/^(\t| {1,2})/, '') : '  ' + l)).join('\n')
    const first =
      (e.shiftKey ? lines[0].replace(/^(\t| {1,2})/, '') : '  ' + lines[0]).length - lines[0].length
    text.setRangeText(next, from, b, 'end')
    text.setSelectionRange(
      a === b ? Math.max(from, a + first) : from,
      a === b ? Math.max(from, a + first) : from + next.length,
    )
    this.wrote()
  }
  private wrote() {
    typed(this.text.value)
    this.later()
  }

  // The preview -------------------------------------------------------------------------------------

  private later(ms = 250) {
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.preview(), ms)
  }

  private read(): { model: ModelInput; origin: Origin; notes: string[] } | string {
    const name = this.name.value.trim() || (this.way === 'example' ? this.usual() : 'My capability map')
    const at = Date.now()
    if (this.way === 'empty') {
      const domain = this.domain.value.trim() || 'First domain'
      return {
        model: withIds({ name, roots: [{ name: domain }] }),
        origin: { kind: 'empty', at },
        notes: [],
      }
    }
    if (this.way === 'list') {
      const list = readList(this.text.value, name)
      return list ? { ...list, origin: { kind: 'list', at } } : 'The map comes here while you write.'
    }
    if (!this.source) return 'Atlas loads the example.'
    const keep = new Set(
      (this.source.roots ?? []).map((r) => String(r.id)).filter((id) => !this.off.has(id)),
    )
    if (!keep.size) return 'Select one domain or more.'
    const sample = samples.find((s) => s.id === this.sample)?.name
    const model = fromExample(this.source, keep, this.values.checked, name)
    return { model, origin: { sample, kind: 'example', at }, notes: [] }
  }

  private async preview() {
    clearTimeout(this.timer)
    const turn = ++this.turn
    let problem = ''
    this.ready = null
    const says: HTMLElement[] = []
    try {
      const read = this.read()
      if (typeof read === 'string') problem = read
      else {
        const atlas = createAtlas(read.model, { root: true })
        const levels = atlas.full.levels.length
        says.push(
          el('p', {}, el('b', {}, modelCount(atlas))),
          ...read.notes.map((n) => el('p', { class: 'st-note' }, n + '.')),
        )
        if (this.way === 'list' && levels === 1 && atlas.full.total > 1)
          says.push(
            el(
              'p',
              { class: 'st-note' },
              'All names are on one level. Put spaces before a line to put it below the one above.',
            ),
          )
        this.ready = { model: read.model, origin: read.origin }
        // A large map takes some time to draw. The words and the button come first.
        if (atlas.full.total > 400) await new Promise((done) => setTimeout(done, 30))
        if (turn !== this.turn) return
        this.paint(atlas)
      }
    } catch (error) {
      problem = (error instanceof Error ? error.message : String(error)) + '.'
    }
    this.says.replaceChildren(...says)
    this.picture.hidden = !this.ready
    this.empty.hidden = !!this.ready
    this.empty.textContent = problem
    this.go.disabled = !this.ready
  }

  private paint(atlas: ReturnType<typeof createAtlas>) {
    const scene = draw(atlas, 'map', {
      width: 900,
      height: 640,
      legend: false,
      theme: this.dark() ? 'dark' : 'light',
    })
    const old = this.url
    this.url = URL.createObjectURL(new Blob([toSvg(scene)], { type: 'image/svg+xml' }))
    this.picture.src = this.url
    if (old) URL.revokeObjectURL(old)
  }

  private async make() {
    try {
      // The last letters of a list can be newer than the preview.
      const read = this.read()
      if (typeof read === 'string') return
      await this.done(read.model, read.origin)
      if (this.way === 'list') this.text.value = typed('')
      this.named = false
    } catch (error) {
      this.says.replaceChildren(
        el('p', { class: 'fault' }, (error instanceof Error ? error.message : String(error)) + '.'),
      )
    }
  }
}
