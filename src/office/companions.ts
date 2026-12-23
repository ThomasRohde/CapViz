import type { ListColumn } from '../model/table.js'
import type { ItemInput, LinkInput, MeasureInput, ModelInput, SetInput, StepInput } from '../model/types.js'
import { heads, sheetNames } from './book.js'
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
    const label = column.replace(/\s*\([^()]*\)$/, '')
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
function readLinks(
  sheets: readonly Sheet[],
  main: string,
  find: (id: string, name: string) => string | undefined,
) {
  const links: LinkInput[] = []
  for (const s of sheets) {
    if (s.name === main) continue
    const rows = rowsOf(s, ['From', 'To']) ?? rowsOf(s, ['Source', 'Target'])
    if (!rows) continue
    const found = rows.map((r): LinkInput => {
      const end = (side: string, other: string) =>
        find(r(side + ' ID') || r(other + ' ID'), r(side) || r(other)) ??
        (r(side + ' ID') || r(side) || r(other))
      const delay = [r('Delay (hours)'), r('Delay')].map(number).find((v) => v !== undefined)
      return {
        from: end('From', 'Source'),
        to: end('To', 'Target'),
        ...filled({ delay, weight: number(r('Weight')), kind: r('Kind') }),
      }
    })
    // A sheet with these words can be about something else. Then its rows do not name capabilities.
    const good = found.filter((l) => find(l.from, l.from) && find(l.to, l.to)).length
    if (good >= found.length / 2) links.push(...found)
  }
  return links
}

const moment = (s: string) => number(s) ?? (s || undefined)

/** Add what the other sheets say: the links, the details of the lists, and the facts about the model. */
export function withCompanions(
  model: ModelInput,
  sheets: readonly Sheet[],
  main: string,
  meaning: Meaning | undefined,
): ModelInput {
  const ids = new Set<string>()
  const names = new Map<string, string | undefined>()
  const visit = (nodes: NonNullable<ModelInput['roots']>) => {
    for (const n of nodes) {
      ids.add(n.id!)
      // A name that two capabilities have does not tell which one it is.
      names.set(n.name, names.has(n.name) ? undefined : n.id)
      if (n.children) visit(n.children)
    }
  }
  visit(model.roots ?? [])
  const find = (id: string, name: string) =>
    ids.has(id) ? id : (names.get(name) ?? (ids.has(name) ? name : undefined))

  const links = [...(model.links ?? []), ...readLinks(sheets, main, find)]
  const out: ModelInput = { ...model, ...(links.length ? { links } : {}) }
  if (!meaning) return out

  const sets: Record<string, SetInput> = { ...model.sets }
  const change = (
    list: string,
    name: string,
    edit: (item: ItemInput | undefined) => ItemInput | undefined,
  ) => {
    const about = meaning.lists.get(list)
    if (!about || !name) return
    const set = (sets[about.id] ??= {
      label: about.label,
      ...(about.role ? { role: about.role } : {}),
      items: [],
    })
    const at = set.items.findIndex((i) => i.name === name)
    const next = edit(set.items[at])
    if (!next) return
    const items = [...set.items]
    items.splice(at < 0 ? items.length : at, at < 0 ? 0 : 1, next)
    sets[about.id] = { ...set, items }
  }
  const order = new Map<string, number>()
  for (const [i, r] of (
    rowsOf(sheetOf(sheets, sheetNames.items), heads.items.slice(0, 3)) ?? []
  ).entries()) {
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
    }))
  }
  const steps = new Map<string, { list: string; item: string; steps: StepInput[] }>()
  for (const r of rowsOf(sheetOf(sheets, sheetNames.steps), heads.steps.slice(0, 3)) ?? []) {
    const key = r('List') + '\n' + r('Item')
    const capability = find(r('Capability ID'), r('Capability')) ?? r('Capability ID')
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
    const set = sets[id]
    if (!set) continue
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
