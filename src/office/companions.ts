import { Places } from '../model/places.js'
import type { ColumnReading, Reading, ReadingPlan, SheetReading } from '../model/reading.js'
import { fromTable, toRows } from '../model/table.js'
import type { ListColumn, TableNotes, TableOptions } from '../model/table.js'
import type {
  Issue,
  ItemInput,
  LinkInput,
  MeasureInput,
  ModelInput,
  SetInput,
  StepInput,
} from '../model/types.js'
import { heads, labelOf, sheetNames } from './book.js'
import { tableOf } from './grid.js'
import { plain } from '../model/words.js'
import { Questions, many } from './questions.js'
import { strayGroups } from './stray.js'
import { describe } from './tell.js'
import type { Sheet } from './xlsx.js'

/** What the other sheets of a workbook from CapViz say about the columns of the main sheet. */
export interface Meaning {
  /** The key of an attribute by the name of its column. */
  keys: Map<string, string>
  measures: Record<string, MeasureInput>
  lists: Map<string, ListColumn>
}

type Reader = (name: string) => string
/** The rows of a sheet that has these columns. The order of the columns is free, and more columns are no problem. */
function rowsOf(sheet: Sheet | undefined, needs: readonly string[]): Reader[] | undefined {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
  const head = (sheet?.rows[0] ?? []).map(plain)
  if (!sheet || !needs.every((n) => head.includes(plain(n)))) return undefined
  return sheet.rows
    .slice(1)
    .filter((r) => r.some(Boolean))
    .map((r) => (name) => r[head.indexOf(plain(name))] ?? '')
}
const sheetOf = (sheets: readonly Sheet[], name: string) =>
  sheets.find((s) => s.name.toLowerCase() === name.toLowerCase())

const number = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? undefined : Number(s))
const parts = (s: string) =>
  s
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
/** An object without its empty values. */
const filled = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as Partial<T>
const safe = (key: string) => key !== '' && key !== '__proto__'

/** Read the sheet `Columns` of a workbook that CapViz made. Other workbooks do not have it. */
export function readMeaning(sheets: readonly Sheet[]): Meaning | undefined {
  const rows = rowsOf(sheetOf(sheets, sheetNames.columns), heads.columns.slice(0, 3))
  if (!rows) return undefined
  const out: Meaning = { keys: new Map(), measures: {}, lists: new Map() }
  for (const r of rows) {
    const [column, kind, key, role] = heads.columns.slice(0, 4).map(r)
    if (!column || kind === 'tree' || !safe(key)) continue
    if (kind === 'list') {
      out.lists.set(column, { id: key, label: column.replace(/ list$/, ''), ...(role ? { role } : {}) })
      continue
    }
    const [low, high] = [number(r('Lowest')), number(r('Highest'))]
    const names = parts(r('Names'))
    const label = r('Label') || labelOf(column)
    out.keys.set(column, key)
    out.measures[key] = filled({
      label,
      description: r('Meaning'),
      type: kind,
      role,
      unit: r('Unit'),
      domain: low !== undefined && high !== undefined ? [low, high] : undefined,
      aggregate: r('Combine'),
      limit: number(r('Limit')),
      labels: kind === 'series' && names.length ? names : undefined,
      categories:
        kind !== 'series' && names.length
          ? Object.fromEntries(
              names
                .map((n) => n.split(' = '))
                .map(([value, ...text]) => [value, text.join(' = ') || value]),
            )
          : undefined,
    })
  }
  return out
}

/** The links on a sheet of their own, with a column `From` and a column `To`. */
function readLinks(sheets: readonly Sheet[], main: string, places: Places) {
  const links: LinkInput[] = []
  for (const s of sheets) {
    if (s.name === main) continue
    const rows = rowsOf(s, ['From', 'To']) ?? rowsOf(s, ['Source', 'Target'])
    if (!rows) continue
    let good = 0
    const found = rows.map((r): LinkInput => {
      const end = (side: string, other: string) => {
        const id = r(side + ' ID') || r(other + ' ID'),
          name = r(side) || r(other)
        return id && (!name || places.has(id)) ? id : name
      }
      const [one, two] = [end('From', 'Source'), end('To', 'Target')]
      const [from, to] = places.pair(one, two)
      if (from && to) good++
      const delay = [r('Delay (hours)'), r('Delay')].map(number).find((v) => v !== undefined)
      return {
        from: from ?? one,
        to: to ?? two,
        ...filled({ delay, weight: number(r('Weight')), kind: r('Kind') }),
      }
    })
    // A sheet with these words can be about something else. Then its rows do not name capabilities.
    if (good >= found.length / 2) links.push(...found)
  }
  return links
}

/** What the items say in columns that a person or another file gave a name: the vendor or the budget. */
function othersOf(sheet: Sheet | undefined): Record<string, unknown>[] {
  const own = heads.items.map((h) => h.toLowerCase())
  const [head = [], ...rows] = sheet?.rows ?? []
  const free = head.flatMap((name, x) =>
    name && safe(name) && !own.includes(name.toLowerCase()) ? [x] : [],
  )
  return rows.flatMap((r, y) =>
    r.some(Boolean)
      ? [
          Object.fromEntries(
            free.flatMap((x) => {
              if (!r[x]) return []
              const text = sheet!.texts?.[y + 1]?.includes(x)
              return [[head[x], text ? r[x] : (number(r[x]) ?? r[x])]]
            }),
          ),
        ]
      : [],
  )
}

const moment = (s: string) => number(s) ?? (s || undefined)

/** Add what the other sheets say: the links, the details of the lists, and the facts about the model. */
function withCompanions(
  model: ModelInput,
  sheets: readonly Sheet[],
  main: string,
  meaning: Meaning | undefined,
  coded: boolean,
): ModelInput {
  // The model has an id for each capability now, from the file or from its name.
  const places = new Places(model.roots ?? [], coded)
  const links = [...(model.links ?? []), ...readLinks(sheets, main, places)]
  const issues = [...(model.issues ?? []), ...places.issues()]
  const out: ModelInput = {
    ...model,
    ...(links.length ? { links } : {}),
    ...(issues.length ? { issues } : {}),
  }
  if (!meaning) return out

  const sets: Record<string, SetInput> = { ...model.sets }
  const change = (
    list: string,
    name: string,
    edit: (item: ItemInput | undefined) => ItemInput | undefined,
  ) => {
    const about = meaning.lists.get(list)
    if (!about || !name) return
    if (!Object.hasOwn(sets, about.id))
      sets[about.id] = { label: about.label, ...(about.role ? { role: about.role } : {}), items: [] }
    const set = sets[about.id]
    const at = set.items.findIndex((i) => i.name === name)
    const next = edit(set.items[at])
    if (!next) return
    const items = [...set.items]
    items.splice(at < 0 ? items.length : at, at < 0 ? 0 : 1, next)
    sets[about.id] = { ...set, items }
  }
  const order = new Map<string, number>()
  const items = sheetOf(sheets, sheetNames.items)
  const more = othersOf(items)
  for (const [i, r] of (rowsOf(items, heads.items.slice(0, 3)) ?? []).entries()) {
    order.set(r('List') + '\n' + r('Item'), i)
    change(r('List'), r('Item'), (item) => ({
      capabilities: [],
      ...item,
      name: r('Item'),
      ...filled({
        id: r('ID') || item?.id,
        layer: r('Layer'),
        state: r('State'),
        start: moment(r('Start')),
        end: moment(r('End')),
        color: r('Colour'),
      }),
      ...more[i],
    }))
  }
  const steps = new Map<string, { list: string; item: string; steps: StepInput[] }>()
  for (const r of rowsOf(sheetOf(sheets, sheetNames.steps), heads.steps.slice(0, 3)) ?? []) {
    const key = r('List') + '\n' + r('Item')
    const [id, name] = [r('Capability ID'), r('Capability')]
    const capability = places.only(id) ?? places.only(name) ?? id
    if (!steps.has(key)) steps.set(key, { list: r('List'), item: r('Item'), steps: [] })
    steps
      .get(key)!
      .steps.push({ capability, ...filled({ start: moment(r('Start')), end: moment(r('End')) }) })
  }
  for (const { list, item: name, steps: timed } of steps.values())
    change(list, name, (item) => {
      if (!item) return undefined
      // The main sheet tells which capabilities are in the list. This sheet tells when.
      const members = new Set(item.capabilities?.map((c) => (typeof c === 'string' ? c : c.capability)))
      const kept = timed.filter((s) => members.has(s.capability))
      const known = new Set(kept.map((s) => s.capability))
      return { ...item, capabilities: [...kept, ...[...members].filter((c) => !known.has(c))] }
    })
  for (const [list, { id }] of meaning.lists) {
    if (!Object.hasOwn(sets, id)) continue
    const set = sets[id]
    const at = (i: ItemInput) => order.get(list + '\n' + i.name) ?? Infinity
    const items = [...set.items]
      .sort((a, b) => at(a) - at(b) || 0)
      // Two items with the same name have their id in the name, but only in the workbook.
      .map((i) =>
        i.name.endsWith(' [' + i.id + ']') ? { ...i, name: i.name.slice(0, -i.id!.length - 3) } : i,
      )
    const layers = [...new Set(items.flatMap((i) => (i.layer ? [i.layer] : [])))]
    sets[id] = { ...set, items, ...(layers.length ? { layers } : {}) }
  }
  const facts = new Map(sheetOf(sheets, sheetNames.about)?.rows.map((r) => [r[0], r[1]]))
  const fact = (key: string) => facts.get(key) || undefined
  return {
    ...filled({
      id: fact('ID'),
      name: fact('Name'),
      description: fact('Description'),
      source: fact('Source'),
      asOf: fact('Date'),
    }),
    ...out,
    ...(Object.keys(sets).length ? { sets } : {}),
  }
}

/** What each sheet of a workbook from CapViz is for. */
const own: Readonly<Record<string, [SheetReading['use'], string]>> = {
  [sheetNames.items]: ['items', 'the details of the lists'],
  [sheetNames.steps]: ['items', 'the steps of the items'],
  [sheetNames.links]: ['links', 'the links between capabilities'],
  [sheetNames.columns]: ['skip', 'what the columns mean'],
  [sheetNames.about]: ['skip', 'the facts about the model'],
}

/** Read a workbook that CapViz made. It tells what all is, so there is only a question when a person changed the tree. */
export function readOwn(
  sheets: readonly Sheet[],
  meaning: Meaning,
  { sheet: wish, plan = {}, ...table }: TableOptions & TableNotes & { sheet?: string; plan?: ReadingPlan },
): { model: ModelInput; reading: Reading; sheet: string } {
  const main =
    sheets.find((s) => s.name === (wish ?? sheetNames.main)) ??
    sheets.find((s) => !Object.hasOwn(own, s.name))!
  const found = tableOf(main)!
  const issues: Issue[] = []
  const say =
    table.note ??
    ((message: string) => void issues.push({ code: 'sheet-value', severity: 'warning', message }))
  const wishes = plan.columns && Object.hasOwn(plan.columns, main.name) ? plan.columns[main.name] : {}
  const columns: ColumnReading[] = []
  const used: number[] = []
  found.names.forEach((name, x) => {
    const key = meaning.keys.get(name)
    const list = meaning.lists.get(name)
    const wished = Object.hasOwn(wishes, name) ? wishes[name] : undefined
    const measure = key === undefined ? undefined : meaning.measures[key]
    if (wished?.use !== 'skip') used.push(x)
    else if (key !== undefined) delete meaning.measures[key]
    if (measure && wished?.role !== undefined) measure.role = wished.role
    if (
      measure &&
      wished &&
      ['number', 'category', 'date', 'text'].includes(wished.use) &&
      measure.type !== 'series'
    )
      measure.type = wished.use
    const level = /^L(\d)$/.exec(name)?.[1]
    const role = list?.role ?? measure?.role
    columns.push({
      ...describe(found, x, main.name),
      use:
        wished?.use ??
        (list
          ? 'items'
          : level
            ? 'level'
            : name === 'ID'
              ? 'id'
              : ((['number', 'category', 'date', 'text'] as const).find((t) => t === measure?.type) ??
                'text')),
      ...(level ? { level: Number(level) } : {}),
      ...(role ? { role } : {}),
      ...((list?.id ?? key) ? { key: list?.id ?? key } : {}),
      ...(measure?.unit ? { unit: measure.unit } : {}),
      says: wished?.use === 'skip' ? 'not in the model' : 'as CapViz wrote it',
    })
  })
  const ask = new Questions(plan.answers)
  const levels = found.names.flatMap((n, x) => (/^L\d$/.test(n) ? [x] : []))
  const id = found.names.indexOf('ID')
  if (id >= 0 && levels.length > 1) strayGroups(found, levels, id, ask, main.name)
  // The names of a list are texts, also names such as `1.0`.
  const typeOf = (name: string) =>
    Object.hasOwn(meaning.measures, name)
      ? meaning.measures[name].type
      : meaning.lists.has(name)
        ? 'text'
        : undefined
  /** The number for a word such as `High`. */
  const numberOf = (x: number) => {
    const key = meaning.keys.get(found.names[x])
    const measure = key === undefined ? undefined : meaning.measures[key]
    const words = new Map(
      Object.entries((measure?.type === 'number' && measure.categories) || {}).map(([v, c]) => [
        plain(typeof c === 'string' ? c : (c.label ?? v)),
        v,
      ]),
    )
    return (text: string) => words.get(plain(text)) ?? text
  }
  const read = new Map(used.map((x) => [x, numberOf(x)]))
  const cells = [
    used.map((x) => meaning.keys.get(found.names[x]) ?? found.names[x]),
    ...found.lines.map((l) => used.map((x) => read.get(x)!(l.cells[x]))),
  ]
  let coded = false
  const rows = new Map<string, number>()
  const list = fromTable(
    toRows(cells, { typeOf, note: say }),
    {
      ...table,
      note: say,
      columns: (names, tree) => {
        coded = !!tree.id
        table.columns?.(names, tree)
      },
      placed: (ids) =>
        ids.forEach((id, y) => {
          if (id !== undefined && !rows.has(id)) rows.set(id, found.lines[y].row + 1)
        }),
      name: table.name ?? found.title,
    },
    meaning,
  )
  const model = withCompanions(list, sheets, main.name, meaning, coded)
  const all = [...issues, ...(model.issues ?? [])]
  return {
    model: { ...model, ...(all.length ? { issues: all } : {}) },
    sheet: main.name,
    reading: {
      sheets: sheets.map((s) => {
        const [use, says] =
          s === main
            ? (['capabilities', many(rows.size, 'capability', 'capabilities')] as const)
            : Object.hasOwn(own, s.name)
              ? own[s.name]
              : (['skip', 'not a sheet of CapViz'] as const)
        return {
          name: s.name,
          use,
          says,
          rows: Math.max(0, s.rows.filter((r) => r.some(Boolean)).length - 1),
        }
      }),
      columns,
      questions: ask.sorted(),
      rows: { [main.name]: Object.fromEntries(rows) },
    },
  }
}
