import type { ColumnReading, ColumnUse, Question, Reading, ReadingPlan, SheetUse } from '@trohde/capviz'
import { meanings, rolesFor } from './editor-dialogs.js'

/** What a person can choose for a sheet or a column of a file, in plain words, and what the choice changes in the plan. */

type Wish = NonNullable<ReadingPlan['columns']>[string][string]
export interface Options {
  group: string
  options: [value: string, label: string][]
}

export const sheetUses: readonly [SheetUse, string][] = [
  ['capabilities', 'The capabilities'],
  ['values', 'More columns for the capabilities'],
  ['items', 'Items, such as applications'],
  ['links', 'Links between capabilities'],
  ['skip', 'Not used'],
]

const isTree = (use: ColumnUse) => ['level', 'name', 'id', 'parent', 'outline'].includes(use)
const isMap = (use: SheetUse) => use === 'capabilities' || use === 'values'
const useOf = (r: Reading, sheet: string) => r.sheets.find((s) => s.name === sheet)?.use ?? 'capabilities'
const beside = (r: Reading, c: ColumnReading) =>
  r.columns.filter((o) => o.sheet === c.sheet && o.name !== c.name)

/** The choice that a column has now, as the value of an option. */
export function valueOf(r: Reading, c: ColumnReading): string {
  if (c.use === 'level') return 'level:' + c.level
  if (['number', 'category', 'date', 'items'].includes(c.use)) return c.use + ':' + (c.role ?? '')
  return c.use === 'name' && useOf(r, c.sheet) === 'items' ? 'name:' + (c.role ?? '') : c.use
}

function wishOf(value: string): Wish {
  const [use, about] = value.split(':') as [ColumnUse, string | undefined]
  if (use === 'level') return { use, level: Number(about) }
  return about === undefined ? { use } : { use, role: about }
}

/** All that a column can be, in groups. The words are those of the editor. */
export function optionsFor(r: Reading, c: ColumnReading): Options[] {
  const sheet = useOf(r, c.sheet)
  const roles = (use: ColumnUse, all: readonly string[], prefix = '') =>
    all.map((x): [string, string] => [use + ':' + x, prefix + (meanings[x] ?? x)])
  const out: Options[] = []
  if (sheet === 'capabilities') {
    const levels = r.columns.filter((o) => o.sheet === c.sheet && o.use === 'level').length
    const most = Math.min(9, Math.max(3, levels + (c.use === 'level' ? 0 : 1)))
    out.push({
      group: 'Place in the tree',
      options: [
        ...Array.from({ length: most }, (_, i): [string, string] => [
          'level:' + (i + 1),
          'Level ' + (i + 1),
        ]),
        ['name', 'Name of the capability'],
        ['id', 'ID of the capability'],
        ['parent', 'The capability above it'],
        ['outline', 'The number of the level'],
      ],
    })
  } else if (sheet === 'links')
    out.push({
      group: 'The link',
      options: [
        ['from', 'The capability that supplies'],
        ['to', 'The capability that needs it'],
        ['number:delay', 'Hours until it stops'],
      ],
    })
  else
    out.push({
      group: 'The capability',
      options: [['capability', sheet === 'items' ? 'The capabilities of the item' : 'Its name or its ID']],
    })
  if (sheet === 'items')
    out.push({
      group: 'The item',
      options: [
        ...roles('name', rolesFor('names'), 'Name: '),
        ['name:', 'Name: other items'],
        ['id', 'ID of the item'],
        ['date:start', 'Start'],
        ['date:end', 'End'],
        ['category:state', 'State'],
      ],
    })
  if (isMap(sheet))
    out.push(
      {
        group: 'A number',
        options: [...roles('number', rolesFor('number')), ['number:', 'Another number']],
      },
      {
        group: 'Names, with a sign between them',
        options: [...roles('items', rolesFor('names')), ['items:', 'Other names']],
      },
      {
        group: 'Links between capabilities',
        options: [
          ['needs', 'What it needs'],
          ['feeds', 'What it supplies'],
        ],
      },
      {
        group: 'Other',
        options: [
          ['description', 'Description'],
          ['short', 'Short name'],
          ['date:assessed', meanings.assessed],
          ['date:', 'Another date'],
          ['category:decision', meanings.decision],
          ['category:', 'Words, such as a status'],
          ['text', 'A text that the views do not use'],
        ],
      },
    )
  else
    out.push({
      group: 'Other',
      options: [
        ...(sheet === 'items' ? roles('number', ['cost', 'people']) : []),
        ['number:', 'Another number'],
        ['date:', 'Another date'],
        ['category:', 'Words, such as a kind'],
        ['text', 'A text that the views do not use'],
      ],
    })
  // The reader knows more than these lists, for example a column of a matrix.
  const now = valueOf(r, c)
  if (now !== 'skip' && !out.some((g) => g.options.some(([v]) => v === now)))
    out.unshift({ group: 'Now', options: [[now, label(c)]] })
  out.push({ group: '', options: [['skip', 'Not used']] })
  return out
}
function label(c: ColumnReading) {
  if (c.use === 'mark') return c.says.charAt(0).toUpperCase() + c.says.slice(1)
  const word = c.role && (meanings[c.role] ?? c.role.charAt(0).toUpperCase() + c.role.slice(1))
  const kind = { number: 'number', category: 'words', date: 'date', items: 'names' }[c.use as 'number']
  return word ? word + (kind ? ', as ' + kind : '') : c.says
}

const copy = (plan: ReadingPlan) => {
  const { sheets = {}, columns = {}, answers = {} } = structuredClone(plan)
  return { sheets, columns, answers }
}

export function withSheet(plan: ReadingPlan, r: Reading, name: string, use: SheetUse): ReadingPlan {
  const next = copy(plan)
  // Only one list has the capabilities. The reader still joins a sheet with the same columns.
  if (use === 'capabilities')
    for (const s of r.sheets) if (s.use === 'capabilities') delete next.sheets[s.name]
  next.sheets[name] = use
  delete next.columns[name]
  return next
}

export function withColumn(plan: ReadingPlan, r: Reading, c: ColumnReading, value: string): ReadingPlan {
  const next = copy(plan)
  const mine = (next.columns[c.sheet] ??= {})
  const wish = wishOf(value)
  const sheet = useOf(r, c.sheet)
  const others = beside(r, c)
  if (sheet === 'capabilities' && (isTree(c.use) || isTree(wish.use))) {
    // The places in the tree depend on each other, so the plan gets all of them.
    const one = Object.fromEntries(others.map((o) => [o.use, o.name])) as Partial<Record<ColumnUse, string>>
    let names = others
      .filter((o) => o.use === 'level' || o.use === 'name')
      .sort((a, b) => (a.level ?? 0) - (b.level ?? 0))
      .map((o) => o.name)
    for (const o of [...others, c]) if (isTree(o.use)) delete mine[o.name]
    if (wish.use === 'level') {
      delete one.parent
      delete one.outline
      names.splice(wish.level! - 1, 0, c.name)
    } else if (wish.use === 'name') names = one.name || names.length < 2 ? [c.name] : [...names, c.name]
    else if (wish.use === 'parent' || wish.use === 'outline') {
      delete one[wish.use === 'parent' ? 'outline' : 'parent']
      names = names.slice(-1)
    }
    names.forEach((n, i) => {
      mine[n] = names.length > 1 ? { use: 'level', level: i + 1 } : { use: 'name' }
    })
    for (const use of ['id', 'parent', 'outline'] as const) if (one[use]) mine[one[use]] = { use }
    if (wish.use !== 'level' && wish.use !== 'name') mine[c.name] = wish
    return next
  }
  // There is one name, one ID, and one column for each side of a link. The two columns change places.
  const same = others.find((o) => o.use === wish.use)
  if (same && ['id', 'name', 'from', 'to'].includes(wish.use)) {
    if (['id', 'name', 'from', 'to'].includes(c.use)) mine[same.name] = wishOf(valueOf(r, c))
    else delete mine[same.name]
  }
  // A view uses one column for a role, and that is now this one.
  if (wish.role)
    for (const s of r.sheets)
      if (s.name === c.sheet || (isMap(sheet) && isMap(s.use)))
        for (const w of Object.values(next.columns[s.name] ?? {})) if (w.role === wish.role) delete w.role
  mine[c.name] = wish
  return next
}

/** A column in the plan is stronger than an answer. What a question decides is only in the answers, as in `planOf`. */
export function withAnswer(plan: ReadingPlan, q: Question, choice: string): ReadingPlan {
  const next = copy(plan)
  const kind = q.id.slice(q.id.lastIndexOf('.') + 1)
  const columns = next.columns[q.sheet ?? '']
  if (kind.startsWith('sheets:')) for (const e of q.examples) delete next.sheets[e.from]
  if (kind.startsWith('role:'))
    for (const e of q.examples) delete next.columns[e.where ?? q.sheet ?? '']?.[e.from]?.role
  if (kind === 'links:direction')
    for (const [name, w] of Object.entries(columns ?? {}))
      if (w.use === 'from' || w.use === 'to') delete columns[name]
  if (q.column && (kind === 'level:use' || q.choices.some((c) => c.id === 'words')))
    delete columns?.[q.column]
  next.answers[q.id] = choice
  return next
}
