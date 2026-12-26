import { applyEdits, createAtlas, light as lightTheme, overview, viewOf, views } from '@trohde/capviz'
import type { CapabilityNode, Edit, Measure, MeasureInput, ModelInput } from '@trohde/capviz'
import { el, light, plural } from './dom.js'
import {
  capabilities,
  commaIn,
  given,
  groupsOf,
  isBlank,
  keepCalculated,
  limitsOf,
  mixed,
  nameKey,
  put,
  read,
  readNumber,
  retype,
  twoWays,
  typeNames,
  usesComma,
  short,
  shows,
  small,
  tests,
  testsOf,
} from './editor-data.js'
import type { Column, Condition, Sheet } from './editor-data.js'
import { linkForm } from './editor-links.js'
import { linkText, newLines } from './editor-paste.js'
import type { Line, Match, Pasted } from './editor-paste.js'
import { Suggest } from './editor-parts.js'

/** A dialog that goes away when it closes. */
function dialog(kind: string, label: string, back: () => void) {
  const box = el('dialog', { class: 'ed-dialog ' + kind, 'aria-label': label })
  box.addEventListener('close', () => {
    box.remove()
    back()
  })
  light(box)
  document.body.append(box)
  return box
}
const field = (label: string, input: HTMLElement, about?: string) =>
  el('label', { class: 'ed-field' }, el('span', {}, label), input, about && el('small', {}, about))

// What a column opens ------------------------------------------------------------------------------------

/** The words for the roles that the views know. */
export const meanings: Readonly<Record<string, string>> = {
  maturity: 'Maturity now',
  target: 'Target maturity',
  importance: 'Importance for the strategy',
  cost: 'Cost',
  people: 'People',
  advantage: 'Lead over other companies',
  assessed: 'Date of the last review',
  load: 'Load over time',
  partner: 'Maturity of another company',
  decision: 'Decision, such as ours, theirs or new',
  risk: 'Risk',
  tolerance: 'Longest stop that is allowed',
  restart: 'Time to start again',
  automation: 'Part that a machine can do',
  visibility: 'Part that customers see',
  products: 'Products or services',
  journeys: 'Journeys or value streams',
  systems: 'Systems or applications',
  programmes: 'Projects or programmes',
  units: 'Owners or organisation units',
  goals: 'Goals',
}
/** The roles that a view uses for a type of column. */
export function rolesFor(type: Column['type']): string[] {
  const kind = type === 'names' ? 'set' : 'measure'
  const roles = views.flatMap((v) =>
    v.channels.flatMap((ch) =>
      (type === 'names' ? ch.kind === kind : ch.kind === 'measure' || ch.kind === 'measures') &&
      (type === 'names' || (ch.types ?? ['number']).includes(type as Measure['type']))
        ? [...(ch.roles ?? [])]
        : [],
    ),
  )
  return Object.keys(meanings).filter((r) => roles.includes(r))
}
const ready = (model: ModelInput) => {
  const atlas = createAtlas(model)
  return { atlas, views: overview(atlas).flatMap((s) => (s.ready ? [s.view] : [])) }
}
const some: Readonly<Record<string, unknown>> = {
  number: 3,
  date: '2026-01-01',
  category: 'ours',
  text: 'text',
}
/** The views that open when a column of a small model gets its first value. */
function opens(model: ModelInput, id: string, type: Column['type'], edits: readonly Edit[]) {
  const { atlas, views: before } = ready(model)
  const leaf = atlas.leaves[0]
  const value: Edit =
    type === 'names'
      ? { do: 'list', set: id, id: leaf.id, names: ['One'] }
      : { do: 'set', id: leaf.id, values: { [id]: some[type] } }
  const after = ready(applyEdits(model, [...edits, value]))
  const role = type === 'names' ? after.atlas.sets.get(id)?.role : after.atlas.measures.get(id)?.role
  return { role, list: after.views.filter((v) => !before.includes(v)) }
}
const titles = (ids: readonly string[]) => {
  const names = ids.map((v) => viewOf(v).title)
  return names.length > 4
    ? names.slice(0, 3).join(', ') + ' and ' + (names.length - 3) + ' more'
    : names.join(', ')
}
const more = (n: number) => (n === 1 ? '1 more view opens' : n + ' more views open')

// Add a column, or change it -----------------------------------------------------------------------------

type Kind = 'scale' | 'number' | 'amount' | 'category' | 'date' | 'text' | 'names'
const kinds: readonly [Kind, string, string][] = [
  ['scale', 'Scale from 1 to 5', 'Maturity, importance'],
  ['amount', 'Amount', 'Cost, people. Groups show the sum'],
  ['number', 'Number', 'Hours, percent. Groups show the average'],
  ['names', 'List of names', 'Owners, systems, journeys'],
  ['category', 'Category', 'One of some words'],
  ['date', 'Date', 'The last review'],
  ['text', 'Text', 'A comment'],
]
const typeOf = (k: Kind): Column['type'] => (k === 'scale' || k === 'amount' ? 'number' : k)
const facts: Readonly<Record<Kind, MeasureInput>> = {
  scale: { type: 'number', domain: [1, 5] },
  number: { type: 'number', aggregate: 'mean' },
  amount: { type: 'number', aggregate: 'sum' },
  category: { type: 'category' },
  date: { type: 'date' },
  text: { type: 'text' },
  names: {},
}
/** Columns that people often add, with the views that they can open. */
const ideas: readonly [string, Kind][] = [
  ['Maturity', 'scale'],
  ['Target', 'scale'],
  ['Importance', 'scale'],
  ['Cost', 'amount'],
  ['Owners', 'names'],
  ['Systems', 'names'],
  ['Reviewed', 'date'],
]

interface ColumnDialog {
  sheet: Sheet
  /** Null adds a new column. */
  column: Column | null
  all: readonly Column[]
  /** The columns that the grid shows now. */
  shown: ReadonlySet<string>
  save: (edits: Edit[], label: string, key?: string) => void
  drop?: () => void
  back: () => void
}
export function columnDialog(o: ColumnDialog) {
  if (o.column) return settings(o, o.column)
  const model = o.sheet.atlas.input
  const test = small(o.sheet)
  const box = dialog('ed-new', 'Add a column', o.back)
  let kind: Kind = 'scale'
  let touched = false
  /** The user chose what the column holds, so the name does not change it. */
  let chosen = false
  const taken = new Set([
    ...['id', 'name', 'short', 'description', 'children', 'collapsed', 'color', 'constructor'],
    ...o.all.map((c) => c.id),
    ...Object.keys(model.sets ?? {}),
  ])
  const newId = (label: string) => {
    const base = nameKey(label).replace(/ /g, '-') || 'column'
    let id = base
    for (let i = 2; taken.has(id) || id in {}; i++) id = base + '-' + i
    return id
  }
  const edit = (
    label: string,
    k = kind,
    role = meaning.value,
    unit = units.value.trim(),
  ): [string, Edit] => {
    const id = newId(label)
    return [
      id,
      k === 'names'
        ? { do: 'define', set: id, values: { label, items: [], ...(role ? { role } : {}) } }
        : {
            do: 'measure',
            id,
            values: {
              label,
              ...facts[k],
              ...(role ? { role } : {}),
              ...(unit && typeOf(k) === 'number' ? { unit } : {}),
            },
          },
    ]
  }
  const says = el('p', { class: 'ed-says', role: 'status' })
  const name = el('input', {
    type: 'text',
    autocomplete: 'off',
    oninput: () => {
      touched = false
      guess()
      tell()
    },
  })
  const units = el('input', { type: 'text', autocomplete: 'off', placeholder: 'EUR m, hours, %' })
  const unitField = field('Unit', units)
  const meaning = el('select', { onchange: () => ((touched = true), tell()) })
  const group = el(
    'div',
    { class: 'ed-kinds', role: 'radiogroup', 'aria-label': 'What it holds' },
    ...kinds.map(([k, label, about]) =>
      el(
        'label',
        {},
        el('input', {
          type: 'radio',
          name: 'ed-kind',
          value: k,
          checked: k === kind,
          onchange: () => {
            kind = k
            chosen = true
            touched = false
            roles()
            tell()
          },
        }),
        el('b', {}, label),
        el('small', {}, about),
      ),
    ),
  )
  const roles = () => {
    unitField.hidden = typeOf(kind) !== 'number' || kind === 'scale'
    meaning.replaceChildren(
      new Option('From the name', ''),
      ...rolesFor(typeOf(kind)).map((r) => new Option(meanings[r], r)),
      new Option('No special meaning', 'none'),
    )
  }
  const tell = () => {
    const label = name.value.trim()
    if (!label) return void (says.textContent = '')
    const twin = o.all.find((c) => nameKey(c.label) === nameKey(label))
    if (twin)
      return void (says.textContent =
        'The model has a column with the name ' +
        twin.label +
        ' already.' +
        (o.shown.has(twin.key) ? '' : ' It is hidden. Select Columns to show it.'))
    const [id, e] = edit(label)
    const { role, list } = opens(test, id, typeOf(kind), [e])
    if (!touched)
      meaning.options[0].text =
        role && meanings[role] ? 'From the name: ' + meanings[role] : 'From the name'
    says.textContent = list.length
      ? 'With ' + label + ', ' + more(list.length) + ' when it has values: ' + titles(list) + '.'
      : 'No other view opens with this column.'
  }
  /** `Owner` is a list of names and `Last review` is a date, also when the user presses Enter at once. */
  const guess = () => {
    const label = name.value.trim()
    if (chosen || !label) return
    const role = (k: Kind) => {
      const [id, e] = edit(label, k, '', '')
      return opens(test, id, typeOf(k), [e]).role
    }
    const next: Kind = role('scale') ? 'scale' : role('names') ? 'names' : role('date') ? 'date' : 'scale'
    if (next === kind) return
    kind = next
    group.querySelector<HTMLInputElement>('[value="' + next + '"]')!.checked = true
    roles()
  }
  const save = () => {
    const label = name.value.trim().replace(/\s+/g, ' ')
    if (!label) {
      name.focus()
      return void (says.textContent = 'Type a name first.')
    }
    if (o.all.some((c) => nameKey(c.label) === nameKey(label))) return tell()
    const [id, e] = edit(label)
    box.close()
    o.save([e], 'Add the column ' + label, (kind === 'names' ? 's:' : 'm:') + id)
  }
  const quick = el('div', { class: 'ed-ideas' })
  roles()
  box.append(
    el('h2', {}, 'Add a column'),
    quick,
    field('Name', name),
    el('div', { class: 'ed-field' }, el('span', {}, 'It holds'), group),
    el('div', { class: 'ed-two' }, field('Meaning for the views', meaning), unitField),
    says,
    el(
      'footer',
      {},
      el('button', { type: 'button', onclick: () => box.close() }, 'Cancel'),
      el('button', { type: 'button', class: 'solid', onclick: save }, 'Add'),
    ),
  )
  name.addEventListener('keydown', (e) => e.key === 'Enter' && save())
  box.showModal()
  name.focus()
  const has = new Set(
    [...o.sheet.atlas.measures.values(), ...o.sheet.atlas.sets.values()].map((x) => x.role),
  )
  for (const [label, k] of isBlank(model) ? [] : ideas) {
    if (o.all.some((c) => nameKey(c.label) === nameKey(label))) continue
    const [id, e] = edit(label, k, '', '')
    const { role, list } = opens(test, id, typeOf(k), [e])
    if (!list.length || has.has(role)) continue
    const use = () => {
      name.value = label
      kind = k
      group.querySelector<HTMLInputElement>('[value="' + k + '"]')!.checked = true
      touched = false
      roles()
      tell()
      name.focus()
    }
    quick.append(el('button', { type: 'button', onclick: use }, label, el('small', {}, more(list.length))))
  }
}

function settings(o: ColumnDialog, c: Column) {
  const model = o.sheet.atlas.input
  const m = c.measure
  const was: MeasureInput = model.measures?.[c.id] ?? {}
  const box = dialog('ed-settings', 'Column ' + c.label, o.back)
  const number = c.type === 'number'
  const name = el('input', { type: 'text', value: c.label, autocomplete: 'off' })
  const unit = el('input', {
    type: 'text',
    value: was.unit ?? '',
    placeholder: 'EUR m, hours, %',
    autocomplete: 'off',
  })
  const own = c.kind === 'set' ? model.sets?.[c.id]?.role : was.role
  const found = c.kind === 'set' ? o.sheet.atlas.sets.get(c.id)?.role : m?.role
  const meaning = el(
    'select',
    {},
    new Option(
      !own && found && meanings[found] ? 'From the name: ' + meanings[found] : 'From the name',
      '',
    ),
    ...rolesFor(c.type).map((r) => new Option(meanings[r], r)),
    new Option('No special meaning', 'none'),
  )
  if (own && ![...meaning.options].some((x) => x.value === own))
    meaning.append(new Option(meanings[own] ?? own, own))
  meaning.value = own ?? ''
  const sums = el(
    'select',
    {},
    ...(
      [
        ['mean', 'The average'],
        ['sum', 'The sum'],
        ['max', 'The highest value'],
        ['min', 'The lowest value'],
      ] as const
    ).map(([v, l]) => new Option(l, v)),
  )
  sums.value = m?.aggregate ?? 'mean'
  const amount = (value: unknown, label: string) =>
    el('input', {
      type: 'text',
      inputmode: 'decimal',
      value: given(value) ? String(value) : '',
      'aria-label': label,
      autocomplete: 'off',
    })
  const from = amount(was.domain?.[0], 'Lowest value of the scale')
  const to = amount(was.domain?.[1], 'Highest value of the scale')
  // Two limits are the usual case. A file can have other bands, with their own names and colours. They stay until the
  // user writes two limits here.
  const limitsNow = was.bands && 'limits' in was.bands ? was.bands.limits : was.bands
  const bands = (limitsNow ?? []).every((b) => typeof b === 'number')
    ? ((limitsNow ?? []) as readonly number[])
    : []
  const other = !!limitsNow?.length && bands.length !== 2
  const amber = amount(other ? undefined : bands[0], 'Amber starts at')
  const top = amount(other ? undefined : bands[1], 'Green starts at')
  const high = el(
    'select',
    { onchange: () => paint() },
    new Option('A high value is good', 'good'),
    new Option('A high value is bad', 'bad'),
  )
  const usual = () =>
    ['risk', 'cost', 'assessed', 'load', 'restart'].includes(meaning.value || m?.role || '')
      ? 'bad'
      : 'good'
  const wasHigh = (was.bands && 'high' in was.bands ? was.bands.high : undefined) ?? was.high
  high.value = wasHigh ?? usual()
  const last = el('i', {})
  const below = el('small', {})
  const paint = () => {
    const bad = high.value === 'bad'
    last.className = bad ? 'red' : 'green'
    top.setAttribute('aria-label', (bad ? 'Red' : 'Green') + ' starts at')
    below.textContent = other
      ? 'This column has other limits: ' + (c.measure?.bands ?? []).map((b) => b.label).join(', ')
      : (bad ? 'Green' : 'Red') + ' is below amber'
  }
  meaning.addEventListener('change', () => {
    if (!wasHigh) high.value = usual()
    paint()
  })
  paint()
  // Another type is possible when all values fit. The others say why not.
  const holds = el('select', {})
  if (c.kind === 'measure' && c.type !== 'series')
    for (const [type, label] of Object.entries(typeNames)) {
      const to = type === c.type ? [] : retype(o.sheet, c, type as keyof typeof typeNames)
      const option = new Option(
        typeof to === 'number' ? label + ', but ' + plural(to, 'value') + ' cannot be this' : label,
        type,
      )
      option.disabled = typeof to === 'number'
      holds.append(option)
    }
  holds.value = c.type
  const says = el('p', { class: 'ed-says', role: 'status' })
  const filled =
    c.kind === 'set'
      ? o.sheet.atlas.leaves.filter((l) => o.sheet.shown(c, l).text).length
      : Math.round((m?.coverage ?? 0) * o.sheet.atlas.leaves.length)
  const pair = (a: HTMLInputElement, b: HTMLInputElement): [number, number] | null | undefined => {
    const [x, y] = [a.value.trim(), b.value.trim()]
    if (!x && !y) return null
    // The fields write a point before the decimals. A comma can be both.
    const read = (t: string) => readNumber(t, t.includes(',') ? commaIn(o.sheet, c, [t]) : undefined)
    const [p, q] = [read(x), read(y)]
    return p === null || q === null || p >= q ? undefined : [p, q]
  }
  const save = () => {
    const label = name.value.trim().replace(/\s+/g, ' ')
    const stop = (text: string, at: HTMLElement) => {
      says.textContent = text
      at.focus()
    }
    if (!label) return stop('A column needs a name.', name)
    if (o.all.some((x) => x.key !== c.key && nameKey(x.label) === nameKey(label)))
      return stop('Another column has the name ' + label + '.', name)
    const values: Record<string, unknown> = {}
    if (label !== c.label) values.label = label
    if ((meaning.value || undefined) !== own) values.role = meaning.value || null
    if (number) {
      const scale = pair(from, to)
      if (scale === undefined) return stop('The scale needs two numbers, the lower one first.', from)
      const limits = pair(amber, top)
      if (limits === undefined) return stop('The two limits need two numbers, the lower one first.', amber)
      const range = scale ?? (was.domain ? null : limitsOf(c, model))
      const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
      // Limits that a file brought stay when the user changes only the name.
      if (limits && range && !(same(limits, bands) && same(scale, was.domain)))
        if (limits[0] < range[0] || limits[1] > range[1])
          return stop(
            range[1] === Infinity
              ? 'The two limits cannot be below ' + range[0] + '.'
              : 'The two limits must be in the scale, from ' + range[0] + ' to ' + range[1] + '.',
            limits[0] < range[0] ? amber : top,
          )
      if (unit.value.trim() !== (was.unit ?? '')) values.unit = unit.value.trim() || null
      if (sums.value !== m!.aggregate) values.aggregate = sums.value
      if (JSON.stringify(scale) !== JSON.stringify(was.domain ?? null)) values.domain = scale
      if (limits ? JSON.stringify(limits) !== JSON.stringify(bands) : bands.length === 2)
        values.bands = limits
      if (limits && high.value !== (wasHigh ?? usual()))
        Object.assign(values, { bands: limits, high: high.value === usual() ? null : high.value })
    }
    const other = holds.options.length > 0 && holds.value !== c.type
    const type = other ? retype(o.sheet, c, holds.value as keyof typeof typeNames) : []
    box.close()
    if (typeof type === 'number' || (!Object.keys(values).length && !type.length)) return
    const what =
      Object.keys(values).length === 1 && values.label && !type.length
        ? 'Rename the column ' + c.label + ' to ' + label
        : 'Change the column ' + label
    // The words in the form belong to the old type.
    if (other) for (const k of Object.keys(values)) if (k !== 'label' && k !== 'role') delete values[k]
    o.save(
      [
        c.kind === 'set'
          ? { do: 'define', set: c.id, values }
          : // The type stays, also when the first values change.
            {
              do: 'measure',
              id: c.id,
              values: { ...(!mixed(o.sheet, c) && { type: c.type }), ...values } as MeasureInput,
            },
        ...type,
      ],
      what,
    )
  }
  const all = o.sheet.atlas.leaves.length
  says.textContent =
    filled.toLocaleString('en-GB') +
    ' of ' +
    capabilities(all) +
    ' at the lowest level ' +
    (filled === 1 ? 'has' : 'have') +
    ' a value.'
  box.append(
    el('h2', {}, c.label),
    field('Name', name),
    holds.options.length
      ? el('div', { class: 'ed-two' }, field('Meaning for the views', meaning), field('It holds', holds))
      : field('Meaning for the views', meaning),
    ...(number
      ? [
          el(
            'div',
            { class: 'ed-two' },
            field('Unit', unit),
            field('A capability above others shows', sums),
          ),
          el(
            'div',
            { class: 'ed-two' },
            el(
              'div',
              { class: 'ed-field' },
              el('span', {}, 'Scale'),
              el('span', { class: 'ed-pair' }, from, 'to', to),
            ),
            el(
              'div',
              { class: 'ed-field' },
              el('span', {}, 'Limits for the colours'),
              el(
                'span',
                { class: 'ed-pair' },
                el('i', { class: 'amber' }),
                'from',
                amber,
                last,
                'from',
                top,
              ),
              below,
              high,
            ),
          ),
        ]
      : []),
    says,
    el(
      'footer',
      {},
      o.drop &&
        el(
          'button',
          {
            type: 'button',
            class: 'left',
            onclick: () => {
              box.close()
              o.drop!()
            },
          },
          'Remove the column',
        ),
      el('button', { type: 'button', onclick: () => box.close() }, 'Cancel'),
      el('button', { type: 'button', class: 'solid', onclick: save }, 'Done'),
    ),
  )
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') save()
  })
  box.showModal()
  name.focus()
  name.select()
  // What the model loses without this column.
  const test = small(o.sheet)
  const drop: Edit =
    c.kind === 'set' ? { do: 'define', set: c.id, values: null } : { do: 'measure', id: c.id, values: null }
  const less = ready(applyEdits(test, [drop])).views
  const need = ready(test).views.filter((v) => !less.includes(v))
  says.textContent +=
    ' ' +
    (need.length
      ? (need.length === 1 ? '1 view needs' : need.length + ' views need') + ' this column: ' + titles(need)
      : 'No view needs this column') +
    '.'
}

// A condition on a column ------------------------------------------------------------------------------

/** A new name for one item of a list, at all capabilities. */
export function renamePanel(
  name: string,
  count: number,
  known: readonly string[],
  done: (next: string) => void,
): HTMLElement {
  const value = el('input', { type: 'text', 'aria-label': 'New name', autocomplete: 'off', value: name })
  const says = el('p', { class: 'ed-says', role: 'status' })
  const tell = () => {
    const next = value.value.trim()
    says.textContent =
      next !== name && known.includes(next)
        ? next + ' is there already. The two become one.'
        : capabilities(count) + (count === 1 ? ' has' : ' have') + ' this name.'
  }
  const suggest = new Suggest(value, () => known.filter((n) => n !== name), { done: tell })
  const run = () => {
    const next = value.value.trim()
    if (next && next !== name) return done(next)
    says.textContent = 'Type another name first'
    value.focus()
  }
  value.addEventListener('input', tell)
  value.addEventListener('keydown', (e) => {
    if (!suggest.key(e) && e.key !== 'Enter') return
    e.preventDefault()
    if (e.key === 'Enter') run()
  })
  tell()
  return el(
    'div',
    { class: 'ed-test' },
    el('div', {}, value, el('button', { type: 'button', class: 'solid', onclick: run }, 'Rename')),
    says,
  )
}

export function conditionPanel(
  sheet: Sheet,
  columns: readonly Column[],
  first: Column,
  done: (q: Condition) => void,
): HTMLElement {
  const column = el('select', { 'aria-label': 'Column', onchange: () => fill() })
  column.append(...columns.map((c) => new Option(c.label, c.key)))
  column.value = columns.includes(first) ? first.key : columns[0].key
  const test = el('select', { 'aria-label': 'Condition', onchange: () => (value.hidden = none()) })
  const value = el('input', { type: 'text', 'aria-label': 'Value', autocomplete: 'off' })
  const why = el('p', { class: 'ed-says', role: 'alert' })
  const now = () => columns.find((c) => c.key === column.value)!
  const none = () => test.value === 'empty' || test.value === 'filled'
  const fill = () => {
    test.replaceChildren(...testsOf(now()).map((t) => new Option(tests[t], t)))
    value.value = ''
    value.hidden = none()
  }
  const suggest = new Suggest(value, () => sheet.known(now()))
  const run = () => {
    const t = test.value as Condition['test']
    if (none()) return done({ column: column.value, test: t })
    const text = value.value.trim()
    const c = now()
    const fits =
      c.type === 'number' || c.type === 'date' ? read(sheet, { ...c, measure: undefined }, text) : null
    if (!text || (fits && !fits.ok)) {
      why.textContent = fits && !fits.ok && text ? fits.why : 'Type a value first'
      return value.focus()
    }
    // The filter shows the number that it uses.
    done({
      column: column.value,
      test: t,
      value: fits && c.type === 'number' ? String(fits.ok && fits.value) : text,
    })
  }
  value.addEventListener('keydown', (e) => {
    if (!suggest.key(e) && e.key !== 'Enter') return
    // The focus goes to a button now, and the same key must not press it.
    e.preventDefault()
    if (e.key === 'Enter') run()
  })
  value.addEventListener('focus', () => suggest.show())
  fill()
  return el(
    'div',
    { class: 'ed-test' },
    el(
      'div',
      {},
      column,
      test,
      value,
      el('button', { type: 'button', class: 'solid', onclick: run }, 'Show'),
    ),
    why,
  )
}

// Paste lines with names --------------------------------------------------------------------------------

/** A cell with links of a capability of the model, where one goes to a capability that is new. */
export interface Later {
  id: string
  line: number
  cell: number
}
interface PasteDialog {
  sheet: Sheet
  columns: readonly Column[]
  pasted: Pasted
  matches: readonly Match[]
  place: CapabilityNode
  /** `extra`: also add the names that the model does not have. */
  set: (
    edits: Edit[],
    columns: (Column | null)[],
    label: string,
    note: string,
    extra: boolean,
    later: Later[],
  ) => void
  add: (lines: Line[], columns: (Column | null)[]) => void
  back: () => void
}
/** The user sees which pasted names the model has, and where each column goes, before something changes. */
export function pasteDialog({ sheet, columns, pasted, matches, place, set, add, back }: PasteDialog) {
  // In a tree, one row of the clipboard can have more than one name.
  const what = 'Paste ' + plural(pasted.lines.length, pasted.point ? 'name' : 'row')
  const box = dialog('ed-paste', what, back)
  const map = [...pasted.columns]
  const one = matches.filter((m) => m.nodes.length === 1).length
  const twice = matches.filter((m) => m.nodes.length > 1)
  const none = matches.filter((m) => !m.nodes.length)
  const picks = columns.filter((c) => c.kind !== 'name' && c.type !== 'series')
  const all = pasted.lines.flatMap((l) => l.cells)
  const sure = pasted.point || usesComma(all) !== undefined
  /** The way to read the numbers of a pasted column, for its place in the model. */
  const commas = new Map<string, boolean | undefined>()
  const commaAt = (c: Column, k: number) => {
    if (pasted.point) return false
    const key = c.key + '\n' + k
    if (!commas.has(key))
      commas.set(
        key,
        commaIn(
          sheet,
          c,
          pasted.lines.flatMap((l) => l.cells[k] ?? []),
          all,
        ),
      )
    return commas.get(key)
  }
  const used = () => map.flatMap((c) => c ?? [])
  const cells = pasted.columns.length
  const found = matches.flatMap((m) => (m.nodes.length === 1 ? [{ n: m.nodes[0], line: m.line }] : []))
  const again = found.length - new Set(found.map((f) => f.n)).size
  const groups = groupsOf(
    sheet,
    found.map((f) => f.n.id),
  )
  const ids = new Map(found.map((f) => [f.line, f.n.id]))
  const textOf = (line: number, k: number) => linkText(pasted, pasted.lines[line], k, sheet.links, ids)
  /** True for a link to a line that the model gets with the same change. */
  const waits = (line: number, k: number) =>
    extra.checked &&
    k === pasted.links &&
    !!pasted.lines[line].needs?.some((x) => x.at !== undefined && !matches[x.at].nodes.length)
  const values = () => {
    let bad = 0
    let two = ''
    const kept = new Set<string>()
    const edits = new Map<string, Edit[]>()
    const later = new Map<string, Later>()
    for (const { n, line } of found)
      pasted.lines[line].cells.forEach((_, k) => {
        const c = map[k]
        const text = textOf(line, k)
        if (!c || !text) return
        if (c.kind === 'link' && waits(line, k)) return void later.set(n.id, { id: n.id, line, cell: k })
        const to = read(sheet, c, text, commaAt(c, k), n.id)
        if (!to.ok) return void bad++
        if (c.type === 'number' && !sure) two ||= twoWays(text, to.value)
        // A name that comes two times gives its last value.
        const key = n.id + '\n' + c.key
        if (shows(sheet, c, n, text, to.value)) edits.delete(key)
        // A group that comes with its parts keeps the value that they give.
        else if (groups.has(n.id) && sheet.own(c, n) === undefined) kept.add(n.id)
        else edits.set(key, put(sheet, c, n.id, to.value))
      })
    const count = new Set([...[...edits.keys()].map((k) => k.split('\n')[0]), ...later.keys()]).size
    return {
      edits: [...edits.values()].flat(),
      later: [...later.values()],
      bad,
      two,
      kept: kept.size,
      count,
    }
  }
  const says = el('p', { class: 'ed-says', role: 'status' })
  const go = el('button', { type: 'button', class: 'solid' }, 'Set the values')
  const extra = el('input', { type: 'checkbox', onchange: () => update() })
  const update = () => {
    const { bad, two, kept, count } = values()
    const doubles = new Set(used().map((c) => c.key)).size < used().length
    says.textContent = doubles
      ? 'Two columns go to the same place. Change one of them.'
      : !used().length
        ? 'Choose where the values go, above the columns.'
        : (count
            ? capabilities(count) + (count === 1 ? ' gets' : ' get') + ' new values'
            : 'All values are in the model already') +
          (kept ? '. ' + keepCalculated(kept) : '') +
          (bad
            ? '. ' +
              plural(bad, 'cell') +
              (bad === 1 ? ' does' : ' do') +
              ' not fit the column, and will not change'
            : '') +
          (two && '. ' + two) +
          '.'
    go.disabled = doubles || !(count || extra.checked)
    // A value that does not fit is red, so the user finds it.
    for (const [cell, line, k] of shown) {
      const c = map[k]
      const text = textOf(line, k)
      const to = c && text && !waits(line, k) ? read(sheet, c, text, commaAt(c, k)) : null
      cell.className = to && !to.ok ? 'bad' : c ? '' : 'out'
      cell.title = to && !to.ok ? to.why : ''
    }
  }
  const known = one > 0 && cells > 0
  const shown: [cell: HTMLElement, line: number, k: number][] = []
  const head = cells
    ? el(
        'tr',
        {},
        el('th', {}, 'In the clipboard'),
        el('th', {}, 'In the model'),
        ...map.map((c, k) => {
          const pick = el('select', {
            'aria-label': 'Column ' + (k + 2) + ' of the clipboard goes to',
            onchange: () => {
              map[k] = picks.find((x) => x.key === pick.value) ?? null
              update()
            },
          })
          pick.append(new Option('Leave out', ''), ...picks.map((x) => new Option(x.label, x.key)))
          pick.value = c && picks.includes(c) ? c.key : ''
          const title = pasted.titles?.[k]
          return el('th', {}, title && el('span', {}, title), pick)
        }),
      )
    : null
  // The rows with a question come first. The user must see them.
  const rows = [...twice, ...none, ...matches.filter((m) => m.nodes.length === 1)].slice(0, 200)
  box.append(
    el('h2', {}, what),
    el(
      'p',
      {},
      [
        one && (one === 1 ? '1 name is' : one.toLocaleString('en-GB') + ' names are') + ' in the model',
        none.length &&
          (none.length === 1 ? '1 name is' : none.length.toLocaleString('en-GB') + ' names are') +
            ' not in the model',
        again &&
          plural(again, 'row') +
            (again === 1 ? ' has' : ' have') +
            ' a name that comes again, and the last one counts',
        pasted.lost &&
          plural(pasted.lost, 'row') +
            (pasted.lost === 1 ? ' has' : ' have') +
            ' no name, so CapViz leaves it out',
        twice.length &&
          (twice.length === 1 ? '1 name is' : twice.length.toLocaleString('en-GB') + ' names are') +
            ' there more than one time, so CapViz leaves ' +
            (twice.length === 1 ? 'it' : 'them') +
            ' out',
      ]
        .filter(Boolean)
        .join('. ') + '.',
    ),
    el(
      'div',
      { class: 'ed-rows-of' },
      el(
        'table',
        {},
        el(
          'thead',
          {},
          head ?? el('tr', {}, el('th', {}, 'In the clipboard'), el('th', {}, 'In the model')),
        ),
        el(
          'tbody',
          {},
          ...rows.map((m) =>
            el(
              'tr',
              { class: m.nodes.length === 1 ? '' : 'open' },
              el('td', {}, m.name),
              el(
                'td',
                {},
                m.nodes.length === 1
                  ? sheet.path(m.nodes[0]) || 'Level 1'
                  : m.nodes.length
                    ? m.nodes.length + ' with this name'
                    : 'New',
              ),
              ...map.map((_, k) => {
                const text = pasted.lines[m.line].cells[k] ?? ''
                const cell = el('td', {}, text)
                shown.push([cell, m.line, k])
                return cell
              }),
            ),
          ),
        ),
      ),
      matches.length > rows.length &&
        el(
          'p',
          { class: 'nothing' },
          'And ' + plural(matches.length - rows.length, 'more row', 'more rows'),
        ),
    ),
    says,
    ...(known && none.length
      ? [
          el(
            'label',
            { class: 'ed-check' },
            extra,
            ' Also add the new ' +
              (none.length === 1 ? 'name' : 'names') +
              (newLines(pasted.lines, matches).some((g) => g.parent)
                ? ', each in its own parent'
                : ' below ' + short(place.name)),
          ),
        ]
      : []),
    el(
      'footer',
      {},
      el('button', { type: 'button', onclick: () => box.close() }, 'Cancel'),
      el(
        'button',
        {
          type: 'button',
          class: known ? '' : 'solid',
          onclick: () => {
            box.close()
            add([...pasted.lines], map)
          },
        },
        'Add all as new capabilities',
      ),
      known && go,
    ),
  )
  go.addEventListener('click', () => {
    const { edits, later, bad, count } = values()
    box.close()
    const list = used()
    const label =
      'Paste ' +
      (list.length === 1 ? list[0].label : plural(list.length, 'column')) +
      ' for ' +
      capabilities(count)
    const note =
      capabilities(count) +
      (count === 1 ? ' has' : ' have') +
      ' new values' +
      (bad ? '. ' + plural(bad, 'cell') + ' did not fit' : '')
    set(edits, map, count ? label : '', count ? note : '', extra.checked, later)
  })
  if (known) update()
  else if (!cells)
    says.textContent =
      'The clipboard has names only. The model has ' + (one === 1 ? 'one' : one) + ' of them already.'
  box.showModal()
  if (known && !go.disabled) go.focus()
}

// The colour of a top capability --------------------------------------------------------------------------

export function swatches(now: string | null, done: (color: string | null) => void): HTMLElement {
  const own = el('input', {
    type: 'color',
    value: now ?? '#2B6CB0',
    'aria-label': 'Another colour',
    onchange: () => done(own.value.toUpperCase()),
  })
  const names = ['Blue', 'Orange', 'Teal', 'Gold', 'Rose', 'Green', 'Violet', 'Red']
  return el(
    'div',
    { class: 'ed-swatches' },
    ...lightTheme.domains.map((color, i) =>
      el('button', {
        type: 'button',
        'aria-label': names[i] ?? color,
        title: names[i],
        'aria-pressed': String(now?.toUpperCase() === color.toUpperCase()),
        style: 'background:' + color,
        onclick: () => done(color),
      }),
    ),
    own,
    el('button', { type: 'button', class: 'plain', onclick: () => done(null) }, 'As the view selects'),
  )
}

// A phone -------------------------------------------------------------------------------------------------

interface PhoneSheet {
  sheet: () => Sheet
  /** Null for a new capability. */
  id: string | null
  columns: readonly Column[]
  add: (name: string) => string | null
  /** `say` is a sentence for the user, for example when the text does not fit. */
  set: (c: Column, id: string, text: string) => { ok: boolean; say: string }
  below: () => void
  inside: () => void
  move: () => void
  merge: () => void
  remove: () => void
}
export function phoneSheet(o: PhoneSheet) {
  let { id } = o
  const box = dialog('ed-sheet', 'Capability', () => {})
  const node = () => (id === null ? undefined : o.sheet().node(id))
  const act = (label: string, run: () => void) =>
    el(
      'button',
      {
        type: 'button',
        onclick: () => {
          box.close()
          run()
        },
      },
      label,
    )
  const draw = () => {
    const n = node()
    const sheet = o.sheet()
    const path = n ? sheet.path(n) : ''
    box.replaceChildren(
      el('p', { class: 'path', tabindex: '-1', autofocus: true }, n ? path || 'Level 1' : 'New capability'),
      el(
        'button',
        { type: 'button', class: 'close', 'aria-label': 'Close', onclick: () => box.close() },
        '×',
      ),
      el(
        'div',
        { class: 'ed-values' },
        (n ? o.columns : o.columns.slice(0, 1)).map((c) => {
          const line = (input: HTMLElement) => {
            const f = field(c.label + (c.unit ? ', ' + c.unit : ''), input)
            f.classList.add(c.type)
            return f
          }
          const long = c.type === 'text' && c.id !== 'short'
          const input = el(long ? 'textarea' : 'input', {
            type: long ? undefined : 'text',
            rows: long ? 3 : undefined,
            inputmode: c.type === 'number' ? 'decimal' : undefined,
            autocomplete: 'off',
            value: n ? sheet.plain(c, n, true) : '',
            placeholder:
              c.kind === 'name'
                ? 'Name'
                : (n && sheet.shown(c, n).text) || (c.kind === 'link' ? linkForm : ''),
          })
          let was = input.value
          // The sheet is in front of the page, so what the user must know stands below the field.
          const note = el('small', { class: 'ed-note', role: 'status' })
          const store = () => {
            const text = input.value
            if (id === null) {
              if (!text.trim()) return
              id = o.add(text.trim())
              return draw()
            }
            const now = node()
            note.textContent = ''
            if (!now || text === was || text.trim() === o.sheet().plain(c, now, true).trim()) return
            const { ok, say } = o.set(c, id, text)
            note.textContent = say
            note.classList.toggle('bad', !ok)
            input.value = was = o.sheet().plain(c, node() ?? now, true)
          }
          if (c.type === 'category' && n) {
            const pick = el('select', { onchange: () => o.set(c, n.id, pick.value) })
            pick.append(new Option('', ''), ...sheet.known(c).map((l) => new Option(l, l)))
            pick.value = sheet.plain(c, n, true)
            return line(pick)
          }
          if (c.type === 'names' && input instanceof HTMLInputElement) {
            const suggest = new Suggest(input, () => o.sheet().known(c), { many: true })
            input.addEventListener('keydown', (e) => suggest.key(e) && e.preventDefault())
          }
          input.addEventListener('change', store)
          input.addEventListener('keydown', (e) => {
            if (!long && (e as KeyboardEvent).key === 'Enter' && !e.defaultPrevented) input.blur()
          })
          const f = line(input)
          f.append(note)
          return f
        }),
      ),
      el(
        'footer',
        {},
        ...(n
          ? [
              act('Add below', o.below),
              act('Add inside', o.inside),
              act('Move to…', o.move),
              act('Merge into…', o.merge),
              act('Remove', o.remove),
            ]
          : [
              el(
                'button',
                { type: 'button', class: 'solid', onclick: () => box.querySelector('input')?.blur() },
                'Add',
              ),
            ]),
      ),
    )
  }
  draw()
  box.showModal()
  if (id === null) box.querySelector('input')?.focus()
}
