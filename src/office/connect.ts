import { listLabel, setRole, slug } from '../model/table.js'
import type { ColumnReading, ReadingPlan, SheetReading } from '../model/reading.js'
import { severity } from '../model/roles.js'
import type { ItemInput, LinkInput, MeasureInput, ModelInput, SetInput, StepInput } from '../model/types.js'
import { put } from '../model/words.js'
import { amountOf, isEmpty } from './amounts.js'
import { Reader, without } from './columns.js'
import type { Column, Scope } from './columns.js'
import { cellOf, tableOf } from './grid.js'
import type { Line, Table } from './grid.js'
import { isAbove, pathOf } from './outline.js'
import type { Numbers, Outline, Place, Token } from './outline.js'
import { sameKey } from './persons.js'
import { cut, listed, many, number } from './questions.js'
import type { Questions } from './questions.js'
import { delays, hint, isMarked, roleOfSheet, Side, yes } from './shape.js'
import type { Shape } from './shape.js'
import { describe, tellEmpty } from './tell.js'
import { totalOf } from './tree.js'
import type { Sheet } from './xlsx.js'

type Values = Record<string, unknown>
/** An application, a project or another item, with the capabilities that it names. */
interface Made {
  item: Values & { name: string }
  on: Map<string, Values>
}
interface Group {
  id: string
  label: string
  role?: string
  items: Made[]
  by: Map<string, Made>
}

export interface Joining {
  model: ModelInput
  sheets: readonly Sheet[]
  plan: ReadingPlan
  ask: Questions
  say: (message: string) => void
  outline: Outline
  /** The columns of the main sheet. */
  columns: readonly Column[]
  main: string
  table: Table
  words: Scope['words']
  choices: Scope['choices']
}

/** The words on small sheets, such as a sheet with the choices for each column. */
export function lookupWords(sheets: readonly Sheet[]): ReadonlySet<string> {
  const out = new Set<string>()
  for (const { rows } of sheets)
    if (rows.length <= 60)
      for (const row of rows) for (const c of row) if (c && c.length < 40) out.add(c.trim())
  return out
}

/** What a column of an item or of a link is for: `End of support` is the end, and `TIME` is the state. */
const properties: readonly [string, RegExp][] = [
  [
    'end',
    /^(end|finish|until|retire|expir|sunset|slut|ende\b|bis\b|udløb|(to|til)( (date|dato|year|år|quarter|kvartal|month|måned))?$)|\bend(s| date| of)?\b|end of|go-?live|\b(valid|active|in use|gyldig|gültig) (to|until|til|bis)$/i,
  ],
  [
    'start',
    /^(start|begin|from|since|introduced|live|kick-?off|beginn|fra\b|von\b)|\bstart\b|\b(valid|active|in use|gyldig|gültig) (from|since|fra|von|ab)$/i,
  ],
  [
    'state',
    /^(time|state|status|life ?cycle|disposition|lebenszyklus|livscyklus)\b|\b(status|state|life ?cycle)$/i,
  ],
  ['layer', /^(layer|tier|lag|schicht|ebene)$/i],
  ['color', /^(colou?r|farve|farbe)$/i],
]
const propertyOf = (heading: string) => properties.find(([, words]) => words.test(heading))?.[0] ?? ''
/** A date with such a heading is probably the end, when no other column has it. */
const ready =
  /deadline|\bdue\b|complet|deliver|\bdone\b|\bclosed?\b|\bready\b|roll-?out|færdig|afslut|lever|fertig|abschluss/i
/** A date of this kind is about the row, and it is never the end. */
const looked = /review|updat|check|approv|assess|audit|patch|\blast\b|created|godkendt|revider|geprüft/i

/**
 * Connect the other sheets with the map. The values of a column tell what it is: a column that has the names or the
 * IDs of capabilities is the connection, and its heading is free.
 */
export function connect(given: Joining) {
  const { model, ask, outline, plan, say } = given
  const readings: SheetReading[] = []
  const columns: ColumnReading[] = []
  const links: LinkInput[] = [...(model.links ?? [])]
  const measures: Record<string, MeasureInput> = { ...model.measures }
  const rows = new Map<string, Map<string, number>>()
  const nodes = new Map<string, Values>()
  const collect = (list: ModelInput['roots']) => {
    for (const n of list ?? []) {
      nodes.set(n.id!, n)
      collect(n.children)
    }
  }
  collect(model.roots)

  const groups: Group[] = Object.entries(model.sets ?? {}).map(([id, set]) => {
    const items = set.items.map(
      (i): Made => ({
        item: { ...i, name: i.name },
        on: new Map(
          i.capabilities?.map((c) => (typeof c === 'string' ? [c, {}] : [c.capability, { ...c }])),
        ),
      }),
    )
    return {
      id,
      label: set.label ?? id,
      role: set.role,
      items,
      by: new Map(items.map((i) => [sameKey(i.item.name), i])),
    }
  })
  const before = groups.length
  /** The columns of the sheets with values that are in the model now. */
  const known: Column[] = []

  /** Find the set that has these items, or make a new one. */
  const groupFor = (names: readonly string[], label: string, role: string | undefined) => {
    const keys = [...new Set(names.map(sameKey))]
    for (const g of groups) {
      const same = keys.filter((k) => g.by.has(k)).length
      if (same && same >= Math.min(keys.length, g.items.length) * 0.5) return g
    }
    let id = slug(label)
    for (let k = 2; groups.some((g) => g.id === id); k++) id = slug(label) + '-' + k
    const group: Group = { id, label, role, items: [], by: new Map() }
    groups.push(group)
    return group
  }
  const itemOf = (group: Group, name: string, id?: string, fresh = false): Made => {
    const [named, coded] = [group.by.get(sameKey(name)), id ? group.by.get(sameKey(id)) : undefined]
    // Two items with one name and two IDs are two items.
    const same = named && (!id || !named.item.id || named.item.id === slug(id)) ? named : undefined
    const found = fresh ? undefined : (coded ?? same)
    const made = found ?? { item: { name }, on: new Map<string, Values>() }
    if (!found) group.items.push(made)
    // A sheet with pairs often has only the code. The list of the items tells the name.
    if (coded && coded === found) made.item.name = name
    if (id) made.item.id ??= slug(id)
    if (!named) group.by.set(sameKey(name), made)
    if (id) group.by.set(sameKey(id), made)
    return made
  }

  /** Read one sheet that names capabilities, or that has more about known items. */
  const read = (side: Side, shape: Shape): SheetReading => {
    const { table } = side
    const sheet = table.sheet.name
    const prefix = slug(sheet) + '.'
    const uses = new Map<
      number,
      { use: ColumnReading['use']; says: string; role?: string; key?: string; unit?: string }
    >()
    const use = (xs: readonly number[], what: ColumnReading['use'], says: string) =>
      xs.forEach((x) => uses.set(x, { use: what, says }))
    takeTotals(table, shape.name < 0 ? 0 : shape.name)
    const done = (says: string, more: Partial<SheetReading> = {}): SheetReading => {
      table.names.forEach((_, x) =>
        columns.push({
          ...describe(table, x, sheet),
          ...(uses.get(x) ?? { use: 'skip', says: 'not in the model' }),
        }),
      )
      return { name: sheet, use: shape.use, rows: table.lines.length, says, ...more }
    }

    // The capabilities of each row.
    let from = shape.use === 'links' && shape.from.length ? resolve(side, [shape.from]) : undefined
    let on = resolve(side, shape.capability)
    if (from) [from, on] = [notItself(from, on), notItself(on, from)]
    if (from) use(shape.from, 'from', 'the capability that supplies')
    use(
      shape.capability.flat(),
      from ? 'to' : 'capability',
      from ? 'the capability that needs it' : 'the capabilities of each row',
    )
    use(shape.marks, 'mark', shape.heads ? 'one capability' : 'one item')
    settle(given, prefix, table, [...(from ?? []), ...on], from && ((y) => [from[y], on[y]]))
    const placed = on.map((list) => [...new Set(list.flatMap((n) => n.places))])
    const taken = new Set([...uses.keys(), shape.name, shape.id])

    const empty: Scope['empty'] = []
    const ids = placed.map((p) => (p.length === 1 ? p[0].id : undefined))
    const cells = table.lines.map((l) => {
      const id = (shape.id >= 0 && l.cells[shape.id]) || undefined
      return { name: (shape.name >= 0 && l.cells[shape.name]) || id || '', id }
    })
    const named = cells.filter((c) => c.name)
    /** Most names have more than one row, so each row is one pair of an item and a capability. */
    const pairs = new Set(named.map((c) => sameKey(c.id ?? c.name))).size < named.length * 0.8
    const isValues = shape.use === 'values'
    const total = (values: Numbers) => {
      if (isValues) return outline.sum(values, ids)()
      // An item in more than one row has its cost one time.
      const seen = new Set<string>()
      return values.reduce<number>((a, v, y) => {
        const key = pairs ? sameKey(cells[y].id ?? cells[y].name) : String(y)
        if (v === undefined || seen.has(key)) return a
        seen.add(key)
        return a + v
      }, 0)
    }
    const scope: Scope = {
      table,
      ask,
      note: (message) => say(sheet + ', ' + message),
      prefix,
      who: (y) =>
        (shape.name >= 0 ? table.lines[y].cells[shape.name] : placed[y]?.[0]?.name) ||
        'Row ' + (table.lines[y].row + 1),
      total,
      agree: () => ({ good: 0, all: 0 }),
      ...(isValues ? { upper: (values: Numbers) => outline.upper(values, ids) } : {}),
      words: given.words,
      choices: given.choices,
      empty,
    }
    const reader = new Reader(scope)
    const free = table.names.flatMap((_, x) => (taken.has(x) ? [] : [x]))
    const tell = (c: Column, extra: { role?: string; key?: string } = {}) => {
      const role = extra.role ?? (c.list ? c.list.role : c.role)
      uses.set(c.x, {
        use: c.use,
        says: c.says,
        ...(role ? { role } : {}),
        ...(c.use === 'skip' ? {} : { key: extra.key ?? c.list?.id ?? c.key }),
        ...(c.measure?.unit ? { unit: c.measure.unit } : {}),
      })
    }

    if (isValues) {
      for (const c of [...given.columns.map((o) => o.key), 'id', 'name', 'children']) if (c) reader.keep(c)
      const found = free.map((x) => reader.read(x, side.wish(x)))
      rowsOfOne(given, prefix, table, ids, found, total)
      const others = [...given.columns, ...known]
      for (const c of found) {
        const loser = mainRole(given, prefix, sheet, c, others, ids)
        if (loser && loser !== c) measures[loser.key] = loser.measure!
        tell(c)
        if (c.use === 'skip') continue
        if (c.use === 'needs' || c.use === 'feeds') {
          const others = notItself(
            table.lines.map((line, y) => (ids[y] === undefined ? [] : side.names(line, c.x))),
            on,
          )
          settle(given, prefix + slug(c.key) + '.', table, others, (y) => [others[y], on[y]])
          others.forEach((list, y) => {
            for (const { places, delay } of list) {
              if (places.length !== 1) continue
              const pair = [places[0].id, ids[y]!]
              if (c.use === 'feeds') pair.reverse()
              links.push({ from: pair[0], to: pair[1], ...(delay === undefined ? {} : { delay }) })
            }
          })
          continue
        }
        const group = c.list && groupFor(namesOf(c), c.list.label, c.list.role)
        c.values.forEach((v, y) => {
          if (ids[y] === undefined || v === undefined) return
          if (group) for (const n of String(v).split('; ')) itemOf(group, n).on.set(ids[y]!, {})
          else nodes.get(ids[y]!)![c.key] = v
        })
        if (!c.list && c.measure) measures[c.key] = c.measure
      }
      known.push(...found)
      tellEmpty(ask, empty, sheet, prefix)
      const own = new Map<string, number>()
      ids.forEach((id, y) => id !== undefined && !own.has(id) && own.set(id, table.lines[y].row + 1))
      if (own.size) rows.set(sheet, own)
      return done(
        `${many(found.filter((c) => c.use !== 'skip').length, 'more column')} for ${many(new Set(ids.filter(Boolean)).size, 'capability', 'capabilities')}`,
      )
    }

    // Each other column is a part of an item or of a link: its start, its end, its state, or a value of its own.
    const parts: { key: string; values: readonly unknown[] }[] = []
    const props = new Set<string>()
    /** The other dates, by the key that they have when they are not the end. */
    const dates: { x: number; c: Column; part: (typeof parts)[number] }[] = []
    for (const x of free) {
      const wish = side.wish(x)
      const h = table.headings[x]
      const isLink = shape.use === 'links'
      const wanted =
        wish?.role !== undefined
          ? wish.role
          : isLink
            ? delays.test(h.text) || h.about.hours
              ? 'delay'
              : /^(weight|strength)$/i.test(h.base)
                ? 'weight'
                : /^(kind|type|art)$/i.test(h.base)
                  ? 'kind'
                  : ''
            : propertyOf(h.base)
      if (isLink && wanted === 'delay' && !props.has('delay') && wish?.use !== 'skip') {
        const read = table.lines.map((l) => {
          const cell = cellOf(l, x)
          const a = cell.text && !isEmpty(cell.text) ? amountOf(cell, '.') : undefined
          const own = a && !a.word && !a.currency && !a.percent && !a.size
          if (!own && cell.text && !isEmpty(cell.text))
            empty.push({ column: table.names[x], text: cell.text, count: 1 })
          return own ? Number((a.value * (a.hours ?? h.about.hours ?? 1)).toPrecision(12)) : undefined
        })
        if (read.some((v) => v !== undefined)) {
          props.add('delay')
          parts.push({ key: 'delay', values: read })
          uses.set(x, {
            use: 'number',
            role: 'delay',
            key: 'delay',
            says: 'the hours until the customer stops',
          })
          continue
        }
      }
      const c = reader.read(x, wish)
      if (c.use === 'skip') {
        tell(c)
        continue
      }
      const texts = c.values.filter((v) => typeof v === 'string')
      const fits =
        wanted === 'start' || wanted === 'end'
          ? c.use === 'date'
          : wanted === 'state'
            ? wish?.role !== undefined ||
              texts.some((v) => (severity(v) ?? 0) > 0) ||
              /status|state|time/i.test(h.base)
            : wanted === 'color'
              ? texts.length > 0 && texts.every((v) => /^#[0-9a-f]{3,6}$/i.test(v))
              : ['layer', 'weight', 'kind'].includes(wanted)
      const own = fits && !props.has(wanted) ? wanted : ''
      if (own) props.add(own)
      // The unit has no other place in an item, so it stays in the name.
      const key = own || (c.measure?.unit ? table.names[x] : c.key)
      parts.push({
        key,
        values: own === 'state' || own === 'kind' ? c.values.map((v) => v && String(v)) : c.values,
      })
      if (c.role && !['cost', 'people'].includes(c.role)) {
        c.says = c.says.replace(', as ' + c.role, '')
        delete c.role
      }
      tell(c, { key, ...(own ? { role: own } : {}) })
      if (
        c.use === 'date' &&
        !isLink &&
        !propertyOf(h.base) &&
        !looked.test(h.base) &&
        wish?.role !== '' &&
        (!own || own === 'end')
      )
        dates.push({ x, c, part: parts.at(-1)! })
      const says = {
        start: 'the start',
        end: 'the end',
        state: 'the state',
        layer: 'the layer',
        color: 'the colour',
      }[own]
      if (says) uses.get(x)!.says += ', as ' + says
    }
    const told = dates.find((d) => d.part.key === 'end')
    if (props.has('start') && dates.length && (told || !props.has('end'))) {
      const start = parts.find((p) => p.key === 'start')!.values
      const after = (d: (typeof dates)[number]) =>
        d.part.values.every((v, y) => !v || !start[y] || String(v) >= String(start[y]))
      const guess = told ?? dates.find((d) => ready.test(d.c.name) && after(d))
      const chosen = ask.add(
        {
          id: prefix + 'role:end',
          sheet,
          weight: 'ask',
          text: `${sheet} has a start, and no heading tells the end. ${many(dates.length, 'more column has', 'more columns have')} dates: ${listed(dates.map((d) => cut(d.c.name, 40)))}`,
          examples: dates.map((d) => ({ from: d.c.name })),
          count: table.lines.length,
          choices: [
            ...dates.map((d) => ({
              id: slug(d.c.key),
              label: cut(d.c.name) + ' is the end',
              gives: many(d.part.values.filter((v) => v !== undefined).length, 'date'),
            })),
            { id: 'none', label: 'No column has the end' },
          ],
        },
        guess ? slug(guess.c.key) : 'none',
        !!told,
      )
      const end = !told && dates.find((d) => slug(d.c.key) === chosen)
      if (end) {
        end.part.key = 'end'
        Object.assign(uses.get(end.x)!, { key: 'end', role: 'end' })
        uses.get(end.x)!.says += ', as the end'
      }
    } else if (props.has('start') && !props.has('end') && roleOfSheet(sheet) === 'programmes')
      ask.add(
        {
          id: prefix + 'dates:open',
          sheet,
          weight: 'tell',
          text: `${sheet} has a start, and no column with dates tells the end. So no view knows when the work is ready`,
          examples: [],
          count: table.lines.length,
          choices: [{ id: 'keep', label: 'Use only the start' }],
        },
        'keep',
      )
    tellEmpty(ask, empty, sheet, prefix)

    if (shape.use === 'links') {
      let count = 0
      const add = (one: Place, two: Place, y: number, more: Values = {}) => {
        if (one === two) return
        count++
        links.push({
          from: one.id,
          to: two.id,
          ...Object.fromEntries(
            parts.flatMap((p) => (p.values[y] === undefined ? [] : [[p.key, p.values[y]]])),
          ),
          ...more,
        })
      }
      const turned = shape.sure ? false : direction(given, prefix, side, shape, placed, from)
      if (from)
        from.forEach((names, y) => {
          for (const a of names)
            for (const b of on[y]) {
              const delay = a.delay ?? b.delay
              const more = delay === undefined ? {} : { delay }
              for (const one of a.places)
                for (const two of b.places) turned ? add(two, one, y, more) : add(one, two, y, more)
            }
        })
      else
        table.lines.forEach((line, y) => {
          for (const x of shape.marks) {
            const head = outline.find(table.headings[x].text)
            if (!isMarked(line.cells[x]) || head.length !== 1) continue
            for (const own of placed[y]) turned ? add(own, head[0], y) : add(head[0], own, y)
          }
        })
      return done(many(count, 'link') + ' between capabilities')
    }

    // Items: a row for each item, a row for each pair, or a matrix.
    // `App ID` on a sheet with pairs tells that these are apps.
    const heading =
      shape.name >= 0
        ? table.headings[shape.name].base.replace(/[\s_-]*(id|code|ref|key|nr|no)\.?$/i, '')
        : ''
    const crossed = shape.marks.length > 0 && !shape.heads
    const names = crossed
      ? shape.marks.map((x) => table.headings[x].text)
      : table.lines.flatMap((l) => l.cells[shape.name] || [])
    const role = side.wish(shape.name)?.role ?? roleOfSheet(sheet) ?? setRole(heading)
    const label =
      (setRole(sheet) && !/map|matrix/i.test(sheet)) || crossed || !setRole(heading)
        ? sheet
        : listLabel(heading)
    const codes = shape.id >= 0 ? table.lines.flatMap((l) => l.cells[shape.id] || []) : []
    const group = groupFor([...names, ...codes], label, role || undefined)
    const mine = new Set<Made>()
    let nameless = 0
    if (crossed) {
      for (const x of shape.marks) {
        const made = itemOf(group, table.headings[x].text)
        mine.add(made)
        table.lines.forEach((line, y) => {
          if (isMarked(line.cells[x])) for (const p of placed[y]) made.on.set(p.id, markOf(line, x))
        })
      }
    } else {
      const first = new Map<string, number>()
      const again: string[] = []
      let last: Made | undefined
      const at = cells.map(({ name, id }, y) => {
        // Below an item, an empty name means the same item, when the row has only capabilities.
        if (!name) {
          const more = parts.some((p) => p.values[y] !== undefined)
          if (!last || more) nameless++
          return more ? undefined : last
        }
        // Two rows with one name and other values are two items, such as two projects with one name.
        const key = sameKey(id ?? name)
        const row = pairs ? undefined : first.get(key)
        const fresh = row !== undefined && parts.some((p) => p.values[y] !== p.values[row])
        if (fresh) again.push(name)
        else first.set(key, y)
        last = itemOf(group, name, id, fresh)
        mine.add(last)
        return last
      })
      if (again.length)
        ask.add(
          {
            id: prefix + 'items:same',
            sheet,
            weight: 'tell',
            text: `${many(new Set(again).size, 'name')} on ${sheet} ${new Set(again).size === 1 ? 'has' : 'have'} more than one row with other values: ${listed(
              [...new Set(again)].map((n) => cut(n, 40)),
              3,
            )}. CapViz keeps each row as an item`,
            examples: [...new Set(again)].slice(0, 5).map((n) => ({ from: n })),
            count: again.length,
            choices: [{ id: 'keep', label: 'Keep each row as an item' }],
          },
          'keep',
        )
      // A value that differs between the rows of one item belongs to the pair, and not to the item.
      const pair = parts.filter(({ values }) => {
        if (!pairs) return false
        const seen = new Map<Made, unknown>()
        return at.some((m, y) => {
          if (!m || values[y] === undefined) return false
          if (seen.has(m) && seen.get(m) !== values[y]) return true
          seen.set(m, values[y])
          return false
        })
      })
      at.forEach((made, y) => {
        if (!made) return
        const own: Values = {}
        for (const p of parts)
          if (p.values[y] !== undefined) {
            if (pair.includes(p)) own[p.key] = p.values[y]
            else if (!Object.hasOwn(made.item, p.key) || made.item[p.key] === undefined)
              made.item[p.key] = p.values[y]
          }
        for (const p of placed[y]) made.on.set(p.id, own)
        if (shape.heads)
          for (const x of shape.marks) {
            const head = isMarked(table.lines[y].cells[x]) && headOf(table, x)
            if (head) made.on.set(head.id, markOf(table.lines[y], x))
          }
      })
    }
    if (nameless)
      ask.add(
        {
          id: prefix + 'rows:nameless',
          sheet,
          weight: 'tell',
          text: `${many(nameless, 'row')} on ${sheet} ${nameless === 1 ? 'has' : 'have'} no name, so CapViz leaves ${nameless === 1 ? 'it' : 'them'} out`,
          examples: [],
          count: nameless,
          choices: [{ id: 'skip', label: 'Leave these rows out' }],
        },
        'skip',
      )
    if (shape.name >= 0)
      uses.set(shape.name, {
        use: 'name',
        says: 'the name of each item',
        ...(group.role ? { role: group.role } : {}),
      })
    if (shape.id >= 0) uses.set(shape.id, { use: 'id', says: 'the ID of each item' })
    const touched = new Set([...mine].flatMap((m) => [...m.on.keys()]))
    const alone = [...mine].filter((m) => !m.on.size).length
    const noun = group.label.toLowerCase()
    return done(
      `${/s$/.test(noun) ? many(mine.size, noun.slice(0, -1), noun) : many(mine.size, 'item') + ' of ' + group.label}, on ${many(touched.size, 'capability', 'capabilities')}` +
        (alone ? `. ${many(alone, 'of them has', 'of them have')} no capability` : ''),
      { set: group.id },
    )
  }

  /** The capability at the top of a column. Two capabilities with one name stand there in the order of the map. */
  const headOf = ({ headings }: Table, x: number): Place | undefined => {
    const found = outline.find(headings[x].text)
    return found[headings.slice(0, x).filter((h) => h.text === headings[x].text).length] ?? found[0]
  }

  const later: Side[] = []
  for (const sheet of given.sheets) {
    const wish = own(plan.sheets, sheet.name)
    const table = wish === 'skip' ? undefined : tableOf(sheet)
    const count = table?.lines.length ?? sheet.rows.filter((r) => r.some(Boolean)).length
    if (!table?.lines.length) {
      readings.push({
        name: sheet.name,
        use: 'skip',
        rows: count,
        says: wish === 'skip' ? 'not in the model' : 'no table',
      })
      continue
    }
    const side = new Side(table, outline, own(plan.columns, sheet.name))
    const shape = side.shape(wish === 'capabilities' ? undefined : wish)
    if (shape.use === 'skip' || (!shape.capability.length && !shape.marks.length)) later.push(side)
    else readings.push(read(side, shape))
  }
  // A list of applications without capabilities can tell more about the applications of another sheet.
  for (const side of later) {
    const { table } = side
    const shape = side.shape('items')
    const names = [shape.name, shape.id].flatMap((x) =>
      x < 0 ? [] : table.lines.flatMap((l) => l.cells[x] || []),
    )
    const keys = new Set(names.map(sameKey))
    const rows = table.lines.length
    const fits = groups.some((g) => {
      const same = [...keys].filter((k) => g.by.has(k)).length
      return same > 1 && same >= Math.min(g.items.length, rows) * 0.5
    })
    if (fits && table.names.length > 1)
      readings.push(read(side, { ...shape, use: 'items', capability: [], marks: [] }))
    else {
      const { capability, use } = side.shape(undefined)
      const bare = use === 'skip' && capability.length === 1 && capability[0].length > 1
      const says = bare
        ? 'names capabilities, and tells nothing more about them'
        : whySkip(table, given.table)
      readings.push({ name: table.sheet.name, use: 'skip', rows, says })
      if (says === strange) unconnected(ask, side)
      // It tells nothing more, but it can name a capability that the map does not have.
      if (bare) {
        const lost = resolve(side, capability).map((names) => names.filter((n) => !n.places.length))
        settle(given, slug(table.sheet.name) + '.', table, lost, undefined)
      }
    }
  }

  // Two sets can have one role. A view uses one of them.
  for (const role of new Set(groups.slice(before).flatMap((g) => g.role ?? []))) {
    const same = groups.filter((g) => g.role === role)
    if (same.length < 2) continue
    const size = (g: Group) => g.items.reduce((a, i) => a + i.on.size, 0)
    const best = same.reduce((a, g) => (size(g) > size(a) ? g : a))
    const chosen = ask.add(
      {
        id: 'sets:' + role,
        weight: 'ask',
        text: `${many(same.length, 'list')} can be the ${role}: ${listed(same.map((g) => g.label))}`,
        examples: same.map((g) => ({ from: g.label })),
        count: same.length,
        choices: same.map((g) => ({
          id: g.id,
          label: 'The views use ' + g.label,
          gives: many(g.items.length, 'item'),
        })),
      },
      best.id,
    )
    for (const g of same) if (g.id !== chosen) g.role = ''
  }
  const sets = Object.fromEntries(
    groups.map((g): [string, SetInput] => {
      const about = own(model.sets, g.id)
      return [
        g.id,
        { ...about, label: g.label, ...(g.role === undefined ? {} : { role: g.role }), items: itemsOf(g) },
      ]
    }),
  )
  return {
    model: {
      ...model,
      ...(Object.keys(measures).length ? { measures } : {}),
      ...(links.length ? { links } : {}),
      ...(groups.length ? { sets } : {}),
    } as ModelInput,
    sheets: readings,
    columns,
    rows,
  }
}

const own = <T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined

const namesOf = (c: Column) => [
  ...new Set(c.values.flatMap((v) => (v === undefined ? [] : String(v).split('; ')))),
]

/** The mark itself, when it says more than yes, such as `R` or `2`. */
const markOf = (line: Line, x: number): Values => (yes.test(line.cells[x]) ? {} : { mark: line.cells[x] })

/** The items of a set, each with its own id. */
function itemsOf(group: Group): ItemInput[] {
  const ids = new Set<string>()
  return group.items.map(({ item, on }) => {
    const wish = typeof item.id === 'string' ? item.id : slug(item.name)
    let id = wish
    for (let k = 2; ids.has(id); k++) id = wish + '-' + k
    ids.add(id)
    const capabilities = [...on].map(([capability, more]): string | StepInput =>
      Object.keys(more).length ? { ...more, capability } : capability,
    )
    return { ...item, id, capabilities }
  })
}

/** Take the rows with a total out of a list. */
function takeTotals(table: Table, name: number) {
  table.lines = table.lines.filter((l) => {
    const text = l.cells[name] || l.cells.find(Boolean) || ''
    return (
      totalOf(text) !== '' ||
      l.cells.filter(Boolean).length > 1 + l.cells.filter((c) => /\d/.test(c)).length
    )
  })
}

/** The names of capabilities in each row. The columns of one group name the same capability. */
function resolve(side: Side, groups: readonly number[][]): Token[][] {
  const known = (n: readonly Token[]) => n.length === 1 && n[0].places.length > 0
  // How deep the names of a column stand in the map: a domain is less deep than its capabilities.
  const depths = new Map(
    groups.flatMap((xs) =>
      xs.map((x) => {
        const found = side.table.lines.map((line) => side.names(line, x)).filter(known)
        return [x, found.reduce((a, n) => a + n[0].places[0].depth, 0) / (found.length || 1)] as const
      }),
    ),
  )
  return side.table.lines.map((line) =>
    groups.flatMap((xs) => {
      if (xs.length === 1) return side.names(line, xs[0])
      const named = xs.map((x) => ({ x, names: side.names(line, x) })).filter((c) => c.names.length)
      const cells = named.map((c) => c.names)
      const clear = cells.filter(known)
      // `Sales | Ghost work`: the map has Sales, but the row is about a capability that the map does not have.
      const deep = Math.max(...named.filter((c) => known(c.names)).map((c) => depths.get(c.x)!))
      const ghost = named.find(
        (c) => c.names.every((n) => !n.places.length) && depths.get(c.x)! > deep + 0.5,
      )
      if (clear.length && ghost) return ghost.names
      if (clear.length < 2) return clear[0] ?? cells[0] ?? []
      // `1.2` and `Payments`, or `Bank`, `Payments` and `Cards`: the place that all of them name.
      const all = [...new Set(clear.flatMap((n) => n[0].places))]
      const good = all.filter((p) => clear.every((n) => n[0].places.some((q) => isAbove(q, p))))
      const lowest = good.reduce((a, p) => Math.max(a, p.depth), 0)
      return [
        { text: clear.map((n) => n[0].text).join(' / '), places: good.filter((p) => p.depth === lowest) },
      ]
    }),
  )
}

/** No link goes from a capability to itself. So of two with one name, a cell means the one that is not in `others`. */
const notItself = (rows: readonly Token[][], others: readonly Token[][]) =>
  rows.map((names, y) => {
    const own = others[y].length === 1 && others[y][0].places.length === 1 && others[y][0].places[0]
    return names.map((n) =>
      own && n.places.length > 1 ? { ...n, places: n.places.filter((p) => p !== own) } : n,
    )
  })

/** Names that no capability has, and names that more than one capability has. */
function settle(
  { ask, outline }: Joining,
  prefix: string,
  table: Table,
  rows: readonly Token[][],
  pair: false | undefined | ((y: number) => [Token[], Token[]]),
) {
  const sheet = table.sheet.name
  const all = rows.flat()
  const lost = all.filter((n) => !n.places.length)
  if (lost.length) {
    const texts = [...new Set(lost.map((n) => n.text))]
    const near = new Map(
      texts.slice(0, 200).flatMap((t) => (outline.nearly(t) ? [[t, outline.nearly(t)!] as const] : [])),
    )
    const chosen = ask.add(
      {
        id: prefix + 'names:unknown',
        sheet,
        weight: 'ask',
        text: `${many(texts.length, 'name')} on ${sheet} ${texts.length === 1 ? 'is' : 'are'} not in the map: ${listed(
          texts.map((t) => cut(t, 40)),
          3,
        )}`,
        examples: [...texts]
          .sort((a, b) => Number(near.has(b)) - Number(near.has(a)))
          .slice(0, 6)
          .map((from) => ({ from, ...(near.has(from) ? { to: near.get(from)!.name } : {}) })),
        count: lost.length,
        choices: [
          ...(near.size
            ? [
                {
                  id: 'near',
                  label: 'Use the capability with nearly the same name',
                  gives: `${number(near.size)} of ${many(texts.length, 'name')}`,
                },
              ]
            : []),
          { id: 'skip', label: 'Leave them out' },
        ],
      },
      near.size ? 'near' : 'skip',
    )
    if (chosen === 'near') for (const n of lost) if (near.has(n.text)) n.places = [near.get(n.text)!]
  }
  const twice = all.filter((n) => n.places.length > 1)
  if (!twice.length) return
  // When all clear names stand on level 3, the others also do.
  const depths = new Map<number, number>()
  const sure = all.filter((n) => n.places.length === 1)
  for (const n of sure) depths.set(n.places[0].depth, (depths.get(n.places[0].depth) ?? 0) + 1)
  const [usual] = [...depths].filter(([, n]) => sure.length > 2 && n >= sure.length * 0.9)
  const level = new Map(
    twice.flatMap((n) => {
      const same = usual ? n.places.filter((p) => p.depth === usual[0]) : []
      return same.length === 1 ? [[n, same[0]] as const] : []
    }),
  )
  const texts = (list: readonly Token[]) => [...new Set(list.map((n) => n.text))]
  const path = (p: Place) => pathOf(p).join(' / ')
  if (level.size) {
    const names = texts([...level.keys()])
    const chosen = ask.add(
      {
        id: prefix + 'names:level',
        sheet,
        weight: 'tell',
        text: `${many(names.length, 'name')} on ${sheet} ${names.length === 1 ? 'is' : 'are'} on more than one level of the map. CapViz uses level ${usual[0]}, as for the other names`,
        examples: [...level].slice(0, 5).map(([n, p]) => ({ from: n.text, to: path(p) })),
        count: level.size,
        choices: [
          { id: 'level', label: `Use the capability on level ${usual[0]}` },
          { id: 'skip', label: 'Leave them out' },
        ],
      },
      'level',
    )
    for (const [n, p] of level) n.places = chosen === 'level' ? [p] : []
  }
  const open = twice.filter((n) => n.places.length > 1)
  if (!open.length) return
  const names = texts(open)
  const chosen = ask.add(
    {
      id: prefix + 'names:twice',
      sheet,
      weight: 'ask',
      text: `${many(names.length, 'name')} on ${sheet} ${names.length === 1 ? 'fits' : 'fit'} more than one capability: ${listed(
        names.map((t) => cut(t, 40)),
        3,
      )}`,
      examples: open
        .slice(0, 5)
        .map((n) => ({ from: n.text, to: n.places.slice(0, 2).map(path).join(' or ') })),
      count: open.length,
      choices: [
        ...(pair
          ? [{ id: 'near', label: 'Use the capability that is the nearest to the other side of the link' }]
          : []),
        { id: 'skip', label: 'Leave them out' },
        { id: 'all', label: 'Use each of them' },
      ],
    },
    pair ? 'near' : 'skip',
  )
  if (chosen === 'near' && pair)
    rows.slice(0, rows.length / 2).forEach((_, y) => {
      const [from, to] = pair(y)
      if (from.length === 1 && to.length === 1)
        [from[0].places, to[0].places] = outline.nearest(from[0].places, to[0].places)
    })
  if (chosen !== 'all') for (const n of open) if (n.places.length > 1) n.places = []
}

/** Which side of a link supplies, when the headings do not tell it. */
function direction(
  { ask }: Joining,
  prefix: string,
  side: Side,
  shape: Shape,
  placed: readonly Place[][],
  from: Token[][] | undefined,
) {
  const { table } = side
  const one = from ? cut(table.names[shape.from[0]]) : 'a column'
  const two = from ? cut(table.names[shape.capability[0][0]]) : 'its row'
  const y = placed.findIndex((p, i) => p.length && (!from || from[i].some((n) => n.places.length)))
  const x = shape.marks.find((m) => y >= 0 && isMarked(table.lines[y].cells[m]))
  const [a, b] = [
    from ? from[y]?.[0]?.places[0]?.name : x === undefined ? undefined : table.headings[x].text,
    placed[y]?.[0]?.name,
  ]
  return (
    ask.add(
      {
        id: prefix + 'links:direction',
        sheet: table.sheet.name,
        weight: 'ask',
        text: `The sheet ${table.sheet.name} connects capabilities, and its headings do not tell which one needs the other`,
        examples: a && b ? [{ from: a, to: b }] : [],
        count: table.lines.length,
        choices: [
          {
            id: 'first',
            label:
              `The capability in ${one} supplies the one in ${two}` +
              (a && b ? `: ${b} stops when ${a} stops` : ''),
          },
          {
            id: 'second',
            label:
              `The capability in ${two} supplies the one in ${one}` +
              (a && b ? `: ${a} stops when ${b} stops` : ''),
          },
        ],
      },
      'first',
    ) === 'second'
  )
}

/**
 * One capability in more than one row, with other values in each. The model has one value for each capability, so the
 * amounts are added, or one row counts.
 */
export function rowsOfOne(
  { ask, outline }: Pick<Joining, 'ask' | 'outline'>,
  prefix: string,
  table: Table,
  ids: readonly (string | undefined)[],
  columns: readonly Column[],
  total: (values: Numbers) => number,
) {
  const rows = new Map<string, number[]>()
  ids.forEach((id, y) => {
    if (id !== undefined) put(rows, id, y)
  })
  const more = [...rows].filter(([, list]) => list.length > 1)
  if (!more.length) return
  const values = (c: Column, list: readonly number[]) => new Set(list.flatMap((y) => c.values[y] ?? []))
  const other = columns.filter((c) => !c.list && c.use !== 'skip' && c.use !== 'needs' && c.use !== 'feeds')
  const numbers = other.filter((c) => c.use !== 'text' && more.some(([, list]) => values(c, list).size > 1))
  if (!numbers.length) return
  const sums = numbers.filter(
    (c) => c.use === 'number' && (/^(cost|people)$/.test(c.role ?? '') || c.measure?.aggregate === 'sum'),
  )
  const found = more.filter(([, list]) => numbers.some((c) => values(c, list).size > 1))
  const sheet = table.sheet.name || undefined
  /** The values of a column with one choice. All rows of a capability get the same value. */
  const settled = (c: Column, choice: string) => {
    const out = [...c.values]
    for (const [, list] of more) {
      const filled = list.filter((y) => c.values[y] !== undefined)
      if (filled.length < 2) continue
      const value =
        choice === 'sum' && sums.includes(c)
          ? Number(filled.reduce((a, y) => a + (c.values[y] as number), 0).toPrecision(12))
          : c.values[choice === 'first' ? filled[0] : filled.at(-1)!]
      for (const y of list) out[y] = value
    }
    return out
  }
  const gives = (choice: string) =>
    sums[0]
      ? { gives: `Total ${number(total(settled(sums[0], choice) as Numbers))} in ${cut(sums[0].name)}` }
      : {}
  const chosen = ask.add(
    {
      id: prefix + 'rows:twice',
      sheet,
      weight: 'ask',
      text: `${many(found.length, 'capability has', 'capabilities have')} more than one row${sheet ? ' on ' + sheet : ''}, with other values in ${listed(
        numbers.map((c) => cut(c.name)),
        3,
      )}`,
      examples: found.slice(0, 5).map(([id, list]) => ({
        from: outline.places.get(id)!.name,
        where: 'Rows ' + listed(list.map((y) => String(table.lines[y].row + 1))),
      })),
      count: found.length,
      choices: [
        ...(sums.length
          ? [
              {
                id: 'sum',
                label: `Add the amounts in ${listed(
                  sums.map((c) => cut(c.name)),
                  3,
                )}. For the rest, use the last row`,
                ...gives('sum'),
              },
            ]
          : []),
        { id: 'last', label: 'Use the last row', ...gives('last') },
        { id: 'first', label: 'Use the first row', ...gives('first') },
      ],
    },
    sums.length ? 'sum' : 'last',
  )
  for (const c of other) {
    c.values = settled(c, chosen)
    if (sums.includes(c))
      c.says = c.says.replace(/total -?[\d.,]*\d/, 'total ' + number(total(c.values as Numbers)))
  }
}

/** A sheet and the main sheet can both have the maturity. A view uses one of them. */
function mainRole(
  { ask, main, plan, outline, columns }: Joining,
  prefix: string,
  sheet: string,
  c: Column,
  others: readonly Column[],
  ids: readonly (string | undefined)[],
) {
  const same = c.role && (c.use === 'number' || c.use === 'date') && others.find((o) => o.role === c.role)
  if (!same) return undefined
  const count = (o: Column) => o.values.filter((v) => v !== undefined).length
  // The plan gives the role to one of them.
  const gives = (on: string, name: string) => own(own(plan.columns, on), name)?.role === c.role
  const told = gives(sheet, c.name) && !gives(main, same.name)
  // An overview has the totals of the main sheet again. Then both columns give the same numbers.
  const sum = columns.includes(same) ? outline.sum(same.values as Numbers) : undefined
  const parts = c.values.flatMap((v, y) => {
    const place = ids[y] === undefined ? undefined : outline.places.get(ids[y]!)
    return typeof v === 'number' && place ? [{ v, is: sum?.(place) ?? NaN }] : []
  })
  const agree =
    !!parts.length &&
    [1, 1000, 1e6].some((k) =>
      parts.every(({ v, is }) => [v * k, v / k].some((n) => Math.abs(n - is) <= Math.abs(is) * 0.01)),
    )
  const chosen = ask.add(
    {
      id: prefix + 'role:' + c.role,
      sheet,
      column: c.name,
      weight: agree ? 'tell' : 'ask',
      text:
        `Two sheets have the ${c.role}: ${cut(same.name)} on ${main}, and ${cut(c.name)} on ${sheet}` +
        (agree ? '. They have the same totals' : ''),
      examples: [
        { from: same.name, where: main },
        { from: c.name, where: sheet },
      ],
      count: 2,
      choices: [
        {
          id: 'main',
          label: `The views use ${cut(same.name)} on ${main}`,
          gives: many(count(same), 'value'),
        },
        { id: 'other', label: `The views use ${cut(c.name)} on ${sheet}`, gives: many(count(c), 'value') },
      ],
    },
    told ? 'other' : 'main',
    told,
  )
  const lose = chosen === 'main' ? c : same
  without(lose)
  return lose
}

/** A sheet with applications or projects that names no capability of the map. The views then miss all of it. */
function unconnected(ask: Questions, { table }: Side) {
  const sheet = table.sheet.name
  const x = table.headings.findIndex((h) => hint.test(h.text))
  if (x < 0 && !roleOfSheet(sheet)) return
  const names = x < 0 ? table.names : [...new Set(table.lines.flatMap((l) => l.cells[x] || []))]
  ask.add(
    {
      id: slug(sheet) + '.sheet:open',
      sheet,
      ...(x < 0 ? {} : { column: table.names[x] }),
      weight: 'ask',
      text:
        `CapViz cannot connect the sheet ${sheet}. ` +
        (x < 0
          ? 'No column has the names or the IDs of capabilities'
          : `The names in ${cut(table.names[x])} are not in the map`),
      examples: names.slice(0, 5).map((n) => ({ from: cut(n) })),
      count: table.lines.length,
      choices: [{ id: 'skip', label: 'Leave the sheet out' }],
    },
    'skip',
  )
}

const strange = 'no column has the names or the IDs of capabilities, so CapViz cannot connect it'
/** Why a sheet is not in the model. */
function whySkip(table: Table, main: Table): string {
  const words = new Set(table.lines.flatMap((l) => l.cells.filter(Boolean)))
  const wide = table.lines.filter((l) => l.cells.filter(Boolean).length > 1).length
  if (table.lines.length <= 100) {
    // The cells of the main sheet use the words of such a list.
    const used = new Set(main.lines.flatMap((l) => l.cells).concat(main.names))
    if ([...words].filter((w) => /\p{L}/u.test(w) && used.has(w)).length > words.size * 0.4)
      return 'a list of choices, and not a part of the map'
  }
  if (table.names.length < 2 || wide < table.lines.length * 0.3) return 'only text, no table'
  return strange
}
