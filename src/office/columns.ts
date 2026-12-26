import {
  comment,
  earned,
  graded,
  ident,
  isLater,
  level,
  listLabel,
  needs,
  personal,
  questionOf,
  roleWord,
  setRole,
  slug,
} from '../model/table.js'
import type { ListColumn } from '../model/table.js'
import { guessRole } from '../model/roles.js'
import type { ColumnUse, Question } from '../model/reading.js'
import type { MeasureInput } from '../model/types.js'
import { plain, put } from '../model/words.js'
import { amountOf, isEmpty, markOfTexts, median, splitOf } from './amounts.js'
import type { Amount, Cell, Mark } from './amounts.js'
import { readAs, waysOf } from './ways.js'
import type { Full } from './ways.js'
import { cellOf } from './grid.js'
import type { Table } from './grid.js'
import { momentOf } from '../model/moments.js'
import type { Moment, Order } from '../model/moments.js'
import { arePeople, formsOf, namesIn, nobody } from './persons.js'
import { cut, listed, many, number, topic } from './questions.js'
import type { Questions } from './questions.js'
import { headingOf } from '../model/units.js'
import type { Heading } from '../model/units.js'

/** What a column became. */
export interface Column {
  name: string
  heading: Heading
  /** The place in the table. */
  x: number
  /** The name of the attribute. */
  key: string
  use: ColumnUse
  role?: string
  /** What the heading means, when a person took the role away. */
  meant?: string
  measure?: MeasureInput
  list?: ListColumn
  /** One value for each line of the table. */
  values: unknown[]
  says: string
}

/** What one person decided about a column. */
export interface Wish {
  use: ColumnUse
  level?: number
  role?: string
}

type Numbers = readonly (number | undefined)[]

/** The place where the columns stand. The main sheet and the other sheets give their own functions. */
export interface Scope {
  table: Table
  ask: Questions
  note: (message: string) => void
  /** The start of the id of each question: nothing for the main sheet, and `applications.` for another one. */
  prefix: string
  /** The name of a line, for the notes. */
  who: (y: number) => string | undefined
  /** The sum of an amount, as a view gets it. */
  total: (values: Numbers) => number
  /** How many rows with totals agree with these values. */
  agree: (x: number, values: Numbers) => { good: number; all: number }
  /** Remove the sums from the upper levels. */
  upper?: (values: Numbers) => Upper | undefined
  /** The words of a grade that other cells or sheets explain, such as `defined` for 3. */
  words: () => ReadonlyMap<string, number>
  /** All words of the sheets with lists of choices. */
  choices: () => ReadonlySet<string>
  /** The words that CapViz left empty, for one question about all of them. */
  empty: { column: string; text: string; count: number; where?: string }[]
}

/** The values of an amount on more than one level. */
export interface Upper {
  /** The number of capabilities with a value of their own and with values below them. */
  count: number
  /** How many of them are the sum of the values below them. */
  same: number
  lowest: Numbers
  highest: Numbers
  examples: Question['examples']
}

/** Words for a person that do not say what the person does. */
const someone =
  /(^|[^\p{L}])(who|person|people|executive|director|officer|chief|vp|chair|chairman|champion|approver|decision[\s-]?maker|hvem|wer|vem|direktør|chef|ansprechpartner)([^\p{L}]|$)/iu
/** A person who did something one time is not the owner. */
const past =
  /(^|[^\p{L}])((?!named)\p{L}+ed|by|uses?|users?|customers?|clients?|feels?|asks?|interview\p{L}*|review\p{L}*|assess\p{L}*|author|editor|af|von)([^\p{L}]|$)/iu
const apart =
  /(^|[^\p{L}])(gap|delta|diff|difference|variance|trend|weight|rank|savings?|reduction|afvigelse|abweichung|lücke)([^\p{L}]|$)|\bper\s/iu
const about = [
  'description',
  'definition',
  'beskrivelse',
  'beschreibung',
  'definitionen',
  'purpose',
  'formål',
]
const shorts = ['short', 'shortname', 'kurzname', 'kortnavn', 'abbreviation']
export const feeds = [
  'feeds',
  'supplies',
  'suppliesto',
  'outputto',
  'usedby',
  'neededby',
  'enables',
  'downstream',
  'consumers',
]
export const needed = [
  ...needs,
  'upstream',
  'suppliers',
  'input',
  'inputs',
  'afhængeraf',
  'behøver',
  'benötigt',
  'abhängigvon',
]
const dated =
  /date|dato|datum|review|start|end\b|ends|until|since|assessed|updated|frist|deadline|go-?live|expir|retire|stand\b|slut|beginn|ende\b/i
const timeWords = new Set([
  ...['wanted', 'desired', 'aspired', 'aspiration', 'ambition', 'future', 'goal', 'target', 'planned'],
  ...['to', 'be', 'tobe', 'level', 'score', 'grade', 'rating', 'in', 'by', 'for', 'at', 'the', 'end', 'of'],
])
/** True for a name with nothing but the time in it, such as `Wanted in 2028` and `Desired level`. */
const onlyTime = (name: string) =>
  name
    .toLowerCase()
    .split(/[^\p{L}\d]+/u)
    .every((w) => !w || timeWords.has(w) || /^20\d\d$/.test(w))
/** What a heading means to a view: `maturity`, `cost` and so on. */
export function roleOf(h: Heading): { role?: string; label?: string } {
  if (ident.test(h.base) || comment.test(h.base) || personal.test(h.base) || apart.test(h.base)) return {}
  const question = questionOf(h.base)
  if (question) return question
  const role = roleWord(h.base)
  if (role === 'maturity' && (h.when === 'target' || isLater(h.base))) return { role: 'target' }
  if (role === undefined && h.when === 'target' && /reifegrad|modenhed|mognad/i.test(h.base))
    return { role: 'target' }
  if (h.scale && h.when === 'target' && onlyTime(h.base)) return { role: 'target' }
  return role ? { role } : {}
}

/** Low, medium and high, and the words around them. The number is the place, from the usual `low`. */
const ranks: readonly [number, readonly string[]][] = [
  [-1, ['verylow', 'vl', 'megetlav', 'sehrniedrig', 'sehrgering', 'lowest', 'mycketlåg']],
  [0, ['low', 'l', 'lav', 'niedrig', 'gering', 'låg', 'minor', 'small']],
  [1, ['medium', 'med', 'm', 'moderate', 'mid', 'middle', 'mellem', 'middel', 'mittel', 'medel', 'normal']],
  [2, ['high', 'h', 'høj', 'hoch', 'hög', 'major', 'large']],
  [
    3,
    ['veryhigh', 'vh', 'megethøj', 'sehrhoch', 'mychethög', 'highest', 'critical', 'kritisk', 'kritisch'],
  ],
]
function rankOf(text: string): number | undefined {
  const one = (word: string) => ranks.find(([, words]) => words.includes(plain(word)))?.[0]
  const own = one(text)
  if (own !== undefined) return own
  const pair = text.split(/\s*[-–/]\s*|\s+to\s+/)
  const [a, b] = pair.map(one)
  return pair.length === 2 && a !== undefined && b !== undefined && Math.abs(a - b) === 1
    ? (a + b) / 2
    : undefined
}

const round = (v: number) => Number(v.toPrecision(12))
const count = (list: readonly unknown[]) => list.reduce<number>((n, v) => (v === undefined ? n : n + 1), 0)
const named = (h: Heading) => cut(h.base)
const verb = (n: number, one: string, more: string) => (n === 1 ? one : more)

/**
 * True for a column of lists that has no name that CapViz knows, such as `Pain points` with `Late data; High cost`. In
 * a list, the same parts come back in other cells. In a comment with a semicolon, they do not.
 */
function areLists(texts: readonly string[]): boolean {
  const cells = texts.map((t) => t.split(/[;|\n]/).flatMap((p) => plain(p) || []))
  const more = cells.filter((c) => c.length > 1).flat()
  if (more.length < 4 || cells.flat().some((p) => p.length > 60)) return false
  const times = new Map<string, number>()
  for (const c of cells) for (const p of new Set(c)) times.set(p, (times.get(p) ?? 0) + 1)
  return more.filter((p) => times.get(p)! > 1).length >= more.length / 2
}

/** Read the numbers of one column, or nothing when it holds something else. */
export class Reader {
  private readonly keys = new Set<string>()
  private mark: Mark | null | undefined

  constructor(readonly scope: Scope) {}

  /** Keep a name, so that no attribute gets it. */
  keep(name: string) {
    this.keys.add(name)
  }

  private cells(x: number): Cell[] {
    return this.scope.table.lines.map((l) => cellOf(l, x))
  }

  /** The sign before the decimals in all texts of the sheet. */
  private markOfSheet(): Mark | undefined {
    if (this.mark === undefined) {
      const { table } = this.scope
      const texts: string[] = []
      for (const l of table.lines)
        for (let x = 0; x < l.cells.length; x++)
          if (/^\D{0,5}\d[\d.,]*\D{0,5}$/.test(l.cells[x]) && cellOf(l, x).typed) texts.push(l.cells[x])
      this.mark = markOfTexts(texts) ?? null
    }
    return this.mark ?? undefined
  }

  private id(key: string, kind: string) {
    return topic(this.scope.prefix, key) + ':' + kind
  }

  private about(x: number) {
    const { table } = this.scope
    return { sheet: table.sheet.name || undefined, column: table.names[x] }
  }

  /** The key of an attribute. The unit and the scale are not a part of it, when the name stays the only one. */
  private keyOf(x: number, short: boolean): string {
    const { table } = this.scope
    const h = table.headings[x]
    const name = table.names[x]
    const free = (k: string) =>
      !this.keys.has(k) && !['id', 'name', 'children', '__proto__', 'collapsed'].includes(k)
    const other = table.headings.some((o, i) => i !== x && o.text === h.base)
    // `Maturity (target)` without the word in brackets is only `Maturity`.
    const target = h.when === 'target' && headingOf(h.base).when !== 'target'
    let key = short && h.base !== name && !other && free(h.base) && !target ? h.base : name
    for (let k = 2; !free(key); k++) key = name + ' ' + k
    this.keys.add(key)
    return key
  }

  /** The words that are not a value, for the notes and for one question. */
  private lost(x: number, cells: readonly Cell[], read: readonly unknown[], what: 'number' | 'date') {
    const { note, who, empty, table } = this.scope
    const lost = cells.flatMap((c, i) => (c.text && read[i] === undefined ? [i] : []))
    if (!lost.length) return
    const at = (i: number) => (who(i) ? ' (' + who(i) + ')' : '')
    const words = new Map<string, number[]>()
    for (const i of lost) put(words, cells[i].text, i)
    for (const [text, rows] of words)
      empty.push({ column: table.names[x], text, count: rows.length, where: who(rows[0]) })
    note(
      `${table.names[x]}: ${lost.length === 1 ? `one value is not a ${what}` : lost.length + ` values are not ${what}s`}, and CapViz leaves ${lost.length === 1 ? 'it' : 'them'} empty: ` +
        (lost.length < 4
          ? lost.map((i) => cells[i].text + at(i)).join(', ')
          : [...words.keys()].slice(0, 4).join(', ')),
    )
  }

  /** Read one column. `wish` is the decision of a person. */
  read(x: number, wish?: Wish): Column {
    const { table } = this.scope
    const h = table.headings[x]
    const cells = this.cells(x)
    const filled = cells.filter((c) => c.text && !isEmpty(c.text))
    const { role: found, label } = roleOf(h)
    const base = {
      name: table.names[x],
      heading: h,
      x,
      key: '',
      values: [] as unknown[],
      ...(wish?.role === '' && found ? { meant: found } : {}),
    }
    const skip = (says: string): Column => ({ ...base, use: 'skip', says })
    const role = wish?.role === undefined ? found : wish.role || undefined
    if (wish?.use === 'skip') return skip('not in the model')
    if (!filled.length && !wish) return skip('no values')
    const word = plain(h.base)
    const use = wish?.use
    const texts = () => cells.map((c) => c.text || undefined)
    if (use ? use === 'description' : about.includes(word) && !this.keys.has('description')) {
      this.keys.add('description')
      return {
        ...base,
        key: 'description',
        use: 'description',
        values: texts(),
        says: 'what each capability is',
      }
    }
    if (use ? use === 'short' : shorts.includes(word) && !this.keys.has('short')) {
      this.keys.add('short')
      return { ...base, key: 'short', use: 'short', values: texts(), says: 'a shorter name' }
    }
    if (use ? use === 'needs' || use === 'feeds' : needed.includes(word) || feeds.includes(word)) {
      const way = use === 'needs' || use === 'feeds' ? use : needed.includes(word) ? 'needs' : 'feeds'
      return {
        ...base,
        key: this.keyOf(x, false),
        use: way,
        values: texts(),
        says: way === 'needs' ? 'the capabilities that it needs' : 'the capabilities that it supplies',
      }
    }
    const numeric = filled.filter((c) => amountOf(c)).length
    const isList =
      numeric < filled.length / 2 &&
      ((!!setRole(h.text) && !guessRole(h.text, undefined)) ||
        (personal.test(h.base) &&
          (!/accountable$/i.test(h.base) || arePeople(filled.map((c) => c.text)))) ||
        (!comment.test(h.base) && !ident.test(h.base) && areLists(filled.map((c) => c.text))))
    if (use ? use === 'items' : isList) return this.names(x, cells, base, wish)
    if (!wish && this.owners(x, filled)) return this.names(x, cells, base, { use: 'items', role: 'units' })
    const typed = { ...base, role, label }
    if (use === 'number' || (!use && !comment.test(h.base) && !ident.test(h.base))) {
      const dates = use ? undefined : this.dates(x, cells, filled.length, typed, false)
      if (dates) return dates
      const numbers = this.numbers(x, cells, filled.length, typed, use === 'number')
      if (numbers) return numbers
    }
    if (use === 'date') {
      const dates = this.dates(x, cells, filled.length, typed, true)
      if (dates) return dates
    }
    return this.words(x, cells, filled, typed, use)
  }

  /** Ask if a column with names of persons, such as `Executive`, tells who the owner is. */
  private owners(x: number, filled: readonly Cell[]) {
    const { ask, table } = this.scope
    const h = table.headings[x]
    if (!someone.test(h.base) || past.test(h.base) || comment.test(h.base) || ident.test(h.base))
      return false
    if (table.headings.some((o) => personal.test(o.base) || setRole(o.base) === 'units')) return false
    const names = filled.map((c) => c.text)
    if (!arePeople(names)) return false
    const some = [...new Set(names)]
    const chosen = ask.add(
      {
        id: this.id(h.base, 'owner'),
        ...this.about(x),
        weight: 'ask',
        text: `${named(h)} has ${many(some.length, 'name of a person', 'names of persons')}, and no column has the owner`,
        examples: some.slice(0, 5).map((from) => ({ from })),
        count: filled.length,
        choices: [
          { id: 'owner', label: 'These persons are the owners' },
          { id: 'words', label: 'They are something else' },
        ],
      },
      'owner',
    )
    return chosen === 'owner'
  }

  /** A column with words: categories, or a text that no view needs. */
  private words(
    x: number,
    cells: readonly Cell[],
    filled: readonly Cell[],
    { role, label: _, ...base }: Omit<Column, 'use' | 'says'> & { label?: string },
    wish: ColumnUse | undefined,
  ): Column {
    const { heading: h } = base
    const key = this.keyOf(x, false)
    const values = cells.map((c) => c.text || undefined)
    const distinct = new Set(filled.map((c) => c.text))
    const rows = cells.length
    const measure: MeasureInput = {}
    let says = many(distinct.size, 'different text')
    let use: ColumnUse =
      distinct.size <= 12 && distinct.size < Math.max(3, filled.length) ? 'category' : 'text'
    if (use === 'category') says = many(distinct.size, 'word') + ', such as ' + listed([...distinct], 2)
    const quiet = (why: string) => {
      use = 'text'
      measure.type = 'text'
      says = why
    }
    if (comment.test(h.base) || ident.test(h.base)) quiet('a text that the views do not use')
    else if (distinct.size === 1 && rows >= 8 && filled.length >= rows * 0.9)
      quiet(`the same in all rows (${cut([...distinct][0], 30)}), so the views do not use it`)
    else if (rows >= 100 && filled.length < rows * 0.05)
      quiet(`only ${many(filled.length, 'row has', 'rows have')} a value, so the views do not use it`)
    if ((wish === 'category' || wish === 'text') && use !== wish) {
      use = wish
      measure.type = wish
      says = wish === 'text' ? 'a text that the views do not use' : many(distinct.size, 'word')
    }
    // Without this, the names in the column become a list.
    if (!measure.type && setRole(key) && !guessRole(key, undefined)) measure.type = use
    if (measure.type === 'text' && guessRole(key, undefined)) measure.role = ''
    const own = use === 'category' && !adding(role) ? role : undefined
    // The name can give a role that the values do not have, such as the cost for `Cost type`.
    if (use === 'category' && own !== guessRole(key, undefined)) measure.role = own ?? ''
    return {
      ...base,
      key,
      use,
      ...(own ? { role: own } : {}),
      ...(Object.keys(measure).length ? { measure } : {}),
      values,
      says,
    }
  }

  // Names --------------------------------------------------------------------------------------------

  private names(
    x: number,
    cells: readonly Cell[],
    base: Omit<Column, 'use' | 'says'>,
    wish: Wish | undefined,
  ): Column {
    const { ask, note, who } = this.scope
    const h = base.heading
    const guess = setRole(h.text) ?? (personal.test(h.base) ? 'units' : undefined)
    const role = wish?.role === undefined ? guess : wish.role
    const key = this.keyOf(x, false)
    const people = guess === 'units' || role === 'units'
    let texts = cells.map((c) => c.text)
    const where = (i: number) => who(i)
    const free = people ? texts.flatMap((t, i) => (t && nobody.test(t.trim()) ? [i] : [])) : []
    if (free.length) {
      const chosen = ask.add(
        {
          id: this.id(key, 'nobody'),
          ...this.about(x),
          weight: 'tell',
          text: `${many(free.length, 'cell', 'cells')} in ${cut(key)} ${free.length === 1 ? 'has' : 'have'} a word for no person, such as "${cut(texts[free[0]])}"`,
          examples: free
            .slice(0, 5)
            .map((i) => ({ from: texts[i], to: 'empty', ...(where(i) ? { where: where(i) } : {}) })),
          count: free.length,
          choices: [
            { id: 'empty', label: 'Leave these cells empty' },
            { id: 'keep', label: 'Read the word as a name' },
          ],
        },
        'empty',
      )
      if (chosen === 'empty') texts = texts.map((t) => (t && nobody.test(t.trim()) ? '' : t))
    }
    const names = namesIn(texts, people)
    for (const [kind, rows] of [
      ['two', names.two],
      ['comma', names.comma],
    ] as const) {
      if (!rows.length) continue
      const split = names.parts[rows[0]]!.names.length > names.parts[rows[0]]!.other!.length
      const sign = kind === 'comma' ? 'a comma' : 'a sign such as / or &'
      const guess = split ? 'two' : 'one'
      const chosen = ask.add(
        {
          id: this.id(key, kind),
          ...this.about(x),
          weight: 'ask',
          text: `${many(rows.length, 'cell has', 'cells have')} ${sign} between words that can be names: "${cut(texts[rows[0]])}"`,
          examples: rows.slice(0, 5).map((i) => ({
            from: texts[i],
            to: names.parts[i]!.names.join(' and '),
            ...(where(i) ? { where: where(i) } : {}),
          })),
          count: rows.length,
          choices: [
            { id: 'two', label: 'Read them as different names' },
            { id: 'one', label: 'Read all of the cell as one name' },
          ],
        },
        guess,
      )
      if (chosen !== guess)
        for (const i of rows) {
          const part = names.parts[i]!
          if (part.other) names.parts[i] = { names: part.other }
        }
      if (chosen === 'one')
        note(
          `${key}: CapViz reads "${cut(texts[rows[0]])}"${rows.length > 1 ? ` and ${rows.length - 1} more like it` : ''} as one name. Put a semicolon between two names`,
        )
    }
    const atEnd = /\s*\(\d[^()]*\)$/
    const bare = (n: string) => n.replace(atEnd, '')
    const all = names.parts.flatMap((p) => p?.names.map(bare) ?? [])
    const { forms, simple, unclear } = formsOf(all, people)
    const before = new Set(all).size
    if (forms.size) {
      const after = before - forms.size
      const rows = names.parts.flatMap((p, i) => (p?.names.some((n) => forms.has(bare(n))) ? [i] : []))
      const chosen = ask.add(
        {
          id: this.id(key, 'same'),
          ...this.about(x),
          weight: simple ? 'tell' : 'ask',
          text: `${many(before, 'name')} in ${cut(key)} look like ${many(after, 'name')} in other forms`,
          examples: [...forms].slice(0, 6).map(([from, to]) => ({ from, to })),
          count: rows.length,
          choices: [
            {
              id: 'one',
              label: 'Read the forms of a name as one name',
              gives: many(after, 'name'),
            },
            { id: 'keep', label: 'Keep each form', gives: many(before, 'name') },
          ],
        },
        'one',
      )
      if (chosen === 'keep') forms.clear()
    }
    for (const { name, fits } of unclear.slice(0, 3)) {
      const chosen = ask.add(
        {
          id: this.id(key, 'who-' + slug(name)),
          ...this.about(x),
          weight: 'ask',
          text: `${name} can be ${listed(fits).replace(/ and (?=[^,]*$)/, ' or ')}`,
          examples: [{ from: name }],
          count: all.filter((n) => n === name).length,
          choices: [
            { id: 'own', label: 'Keep it as a name of its own' },
            ...fits.map((f) => ({ id: slug(f), label: 'It is ' + f })),
          ],
        },
        'own',
      )
      const to = fits.find((f) => slug(f) === chosen)
      if (to) forms.set(name, to)
    }
    const values = names.parts.map((p) => {
      if (!p) return undefined
      const own = p.names.map((n) => (forms.get(bare(n)) ?? bare(n)) + (atEnd.exec(n)?.[0] ?? ''))
      return [...new Set(own)].join('; ') || undefined
    })
    const size = before - forms.size
    return {
      ...base,
      key,
      use: 'items',
      ...(role ? { role } : {}),
      list: {
        id: slug(key),
        label: /\d$/.test(key) ? key : listLabel(key),
        ...(role === undefined ? {} : { role }),
      },
      values,
      says: many(size, 'name') + (role ? ', as ' + (role === 'units' ? 'owners' : role) : ''),
    }
  }

  // Dates --------------------------------------------------------------------------------------------

  private dates(
    x: number,
    cells: readonly Cell[],
    filled: number,
    { role, label: _, ...base }: Omit<Column, 'use' | 'says'> & { label?: string },
    forced: boolean,
  ): Column | undefined {
    const { ask, table } = this.scope
    const h = base.heading
    if (!forced && role && graded.includes(role)) return undefined
    let some = 0
    // Below `Last review`, 2025 is a year, and 45900 is a day that Excel did not write as a date.
    const time = dated.test(h.base)
    for (const c of cells) if (c.text && momentOf(c.text, 'day', time)) some++
    if (forced ? !some && !dated.test(h.base) : some < filled * 0.5 || !some) return undefined
    const read = (order: Order) => cells.map((c) => (c.text ? momentOf(c.text, order, true) : undefined))
    const key = this.keyOf(x, false)
    let moments: (Moment | undefined)[] = read('day')
    // 23/09/2025 tells that the day comes first, and 09/23/2025 that the month does.
    const slash = cells.flatMap((c, i) =>
      /^\d{1,2}[./-]\s?\d{1,2}[./-]/.test(c.text) && moments[i] ? [i] : [],
    )
    const double = slash.filter((i) => moments[i]!.other)
    if (double.length) {
      const first = (i: number) => Number(/^\d+/.exec(cells[i].text)![0]) > 12
      const clear = slash.filter((i) => !moments[i]!.other && !/^(\d{1,2})\D+0?\1\D/.test(cells[i].text))
      const days = clear.filter(first).length
      const guess = days * 2 >= clear.length ? 'day' : 'month'
      const sure = clear.length > 0 && (days === clear.length || !days)
      if (!sure) {
        const other = read('month')
        const chosen = ask.add(
          {
            id: this.id(key, 'order'),
            ...this.about(x),
            weight: 'ask',
            text: `${many(double.length, 'date')} in ${named(h)} can have the day or the month first, such as ${cells[double[0]].text}`,
            examples: double.slice(0, 5).map((i) => ({ from: cells[i].text, to: moments[i]!.start })),
            count: double.length,
            choices: [
              {
                id: 'day',
                label: 'The day comes first',
                gives: `${cells[double[0]].text} is ${moments[double[0]]!.start}`,
              },
              {
                id: 'month',
                label: 'The month comes first',
                gives: `${cells[double[0]].text} is ${other[double[0]]!.start}`,
              },
            ],
          },
          guess,
        )
        if (chosen === 'month') moments = other
      } else if (guess === 'month') moments = read('month')
    }
    const spans = moments.flatMap((m, i) => (m?.end ? [i] : []))
    let last = /\bend|until|ende\b|slut|finish|expir|retire|deadline/i.test(h.base)
    if (spans.length) {
      const [i] = spans
      const chosen = ask.add(
        {
          id: this.id(key, 'period'),
          ...this.about(x),
          weight: 'tell',
          text: `${many(spans.length, 'date')} in ${named(h)} ${verb(spans.length, 'is', 'are')} a full period, such as ${cells[i].text}. A view needs one month`,
          examples: spans
            .slice(0, 5)
            .map((k) => ({ from: cells[k].text, to: last ? moments[k]!.end! : moments[k]!.start })),
          count: spans.length,
          choices: [
            { id: 'start', label: `Use its first month: ${moments[i]!.start}` },
            { id: 'end', label: `Use its last month: ${moments[i]!.end}` },
          ],
        },
        last ? 'end' : 'start',
      )
      last = chosen === 'end'
    }
    const values = moments.map((m) => m && ((last && m.end) || m.start))
    this.lost(x, cells, values, 'date')
    const sorted = values.filter((v) => v !== undefined).sort()
    const measure: MeasureInput = {
      ...(setRole(key) || !sorted.length ? { type: 'date' } : {}),
      ...(role !== guessRole(key, undefined) ? { role: role ?? '' } : {}),
    }
    return {
      ...base,
      key,
      use: 'date',
      ...(role ? { role } : {}),
      ...(Object.keys(measure).length ? { measure } : {}),
      values,
      says: !sorted.length
        ? 'no dates in ' + table.names[x]
        : sorted[0] === sorted.at(-1)
          ? (sorted.length > 1 ? 'always the date ' : 'only one date, ') + sorted[0]
          : `dates from ${sorted[0]} to ${sorted.at(-1)}`,
    }
  }

  // Numbers ------------------------------------------------------------------------------------------

  private numbers(
    x: number,
    cells: readonly Cell[],
    filled: number,
    base: Omit<Column, 'use' | 'says'> & { label?: string },
    forced: boolean,
  ): Column | undefined {
    // A person can say that words such as `3 - Defined` or `High` are a number that no view knows.
    const wordy = () => cells.filter((c) => c.text && !isEmpty(c.text) && !amountOf(c)).length > filled / 10
    if (base.role ? graded.includes(base.role) : forced && wordy()) {
      const grades = this.grades(x, cells, filled, base, forced)
      if (grades) return grades
    }
    return this.amounts(x, cells, filled, base, forced)
  }

  /** A maturity or another grade: `3 - Defined`, `3,5`, `4`, or `High`. */
  private grades(
    x: number,
    cells: readonly Cell[],
    filled: number,
    { label, ...base }: Omit<Column, 'use' | 'says'> & { label?: string },
    forced: boolean,
  ): Column | undefined {
    const { ask, words, who } = this.scope
    const h = base.heading
    const between: number[] = []
    const mark = markOfTexts(cells.filter((c) => c.typed).map((c) => c.text))
    let percent = 0
    const read = cells.map((c, i): number | undefined => {
      if (!c.text || isEmpty(c.text)) return undefined
      const a = amountOf(c, mark ?? (c.typed ? ',' : '.'))
      if (a && !a.size && !a.currency && !a.word) {
        if (a.percent) percent++
        return a.value
      }
      // Excel makes the date 3 April of `3-4`.
      const pair = /^(\d)\s*[-–]\s*(\d)$/.exec(c.text) ?? /^\d{4}-0(\d)-0(\d)$/.exec(c.text)
      if (pair) {
        const [p, q] = [Number(pair[1]), Number(pair[2])]
        if (Math.abs(p - q) !== 1) return undefined
        between.push(i)
        return (p + q) / 2
      }
      const step = level.exec(c.text)
      return step ? Number(step[1].replace(',', '.')) : words().get(plain(c.text))
    })
    const numbers = read.filter((v) => v !== undefined)
    if (!numbers.length || (!forced && numbers.length < 1.5 * (filled - numbers.length)))
      return this.ordered(x, cells, filled, { ...base, label })
    const key = this.keyOf(x, true)
    let values = read
    if (between.length) {
      const [i] = between
      const chosen = ask.add(
        {
          id: this.id(key, 'between'),
          ...this.about(x),
          weight: 'ask',
          text: `${many(between.length, 'value')} in ${cut(key)} ${verb(between.length, 'stands', 'stand')} between two grades, such as ${cells[i].text}`,
          examples: between
            .slice(0, 5)
            .map((k) => ({ from: cells[k].text, to: String(read[k]), where: who(k) })),
          count: between.length,
          choices: [
            { id: 'middle', label: `Use the middle: ${cells[i].text} is ${read[i]}` },
            { id: 'empty', label: 'Leave them empty' },
          ],
        },
        'middle',
      )
      if (chosen === 'empty') values = values.map((v, k) => (between.includes(k) ? undefined : v))
    }
    // One 44 in a scale from 1 to 5 makes all other values look low.
    const inside = numbers.filter((v) => v >= 1 && v <= 5).length
    const five =
      (inside >= numbers.length * 0.95 && inside > 10) ||
      (inside >= numbers.length * 0.7 && inside > 2 && numbers.every((v) => v <= 5 || v > 10))
    const scale = h.scale ?? (!percent && five ? [1, 5] : undefined)
    if (scale && !percent) {
      const [low, high] = [h.scale ? scale[0] : Math.min(0, scale[0]), scale[1]]
      const out = values.flatMap((v, i) => (v !== undefined && (v < low || v > high) ? [i] : []))
      if (out.length) {
        const chosen = ask.add(
          {
            id: this.id(key, 'outside'),
            ...this.about(x),
            weight: 'ask',
            text: `${many(out.length, 'value')} in ${cut(key)} ${verb(out.length, 'is', 'are')} not on the scale from ${scale[0]} to ${scale[1]}: ${listed([...new Set(out.map((i) => cells[i].text))], 3)}`,
            examples: out.slice(0, 5).map((i) => ({ from: cells[i].text, where: who(i) })),
            count: out.length,
            choices: [
              { id: 'empty', label: 'Leave them empty' },
              { id: 'keep', label: 'Keep them, and use a longer scale' },
            ],
          },
          'empty',
        )
        if (chosen === 'empty') values = values.map((v, i) => (out.includes(i) ? undefined : v))
      }
    }
    this.lost(x, cells, read, 'number')
    const final = values.filter((v) => v !== undefined)
    const unit = percent > numbers.length / 2 ? '%' : h.unit && !h.scale ? h.unit : undefined
    const measure: MeasureInput = {
      ...(label ? { label } : {}),
      ...(h.when && key !== h.base ? { label: key } : {}),
      ...(unit ? { unit } : {}),
      ...(h.scale ? { domain: h.scale } : {}),
    }
    return this.measured(base, key, values, measure, span(final))
  }

  /** Words with an order, such as Low, Medium and High, become numbers. A view can compare numbers. */
  private ordered(
    x: number,
    cells: readonly Cell[],
    filled: number,
    { label, ...base }: Omit<Column, 'use' | 'says'> & { label?: string },
  ): Column | undefined {
    const { ask, choices } = this.scope
    const ranked = cells.map((c) => (c.text && !isEmpty(c.text) ? rankOf(c.text) : undefined))
    const critical = (i: number) => /^[ck]riti[ck]/.test(plain(cells[i].text))
    // `Critical` is the same as `Very high`, unless the column has both words.
    const both =
      ranked.some((r, i) => r === 3 && critical(i)) && ranked.some((r, i) => r === 3 && !critical(i))
    const found = ranked.map((r, i) => (both && r === 3 && critical(i) ? 4 : r))
    const known = found.filter((v) => v !== undefined)
    if (!known.length || known.length < filled * 0.9) return undefined
    const own = new Set(known)
    // The list of the choices has all steps, also one that nobody uses this month.
    const listedToo = [...choices()].flatMap((w) => rankOf(w) ?? [])
    const all = new Set([...own, ...(listedToo.some((v) => own.has(v)) ? listedToo : [])])
    const lowest = all.has(-1) ? -1 : 0
    const value = (rank: number) => rank - lowest + 1
    const names = new Map<number, string>()
    cells.forEach((c, i) => {
      const v = found[i]
      if (v !== undefined && Number.isInteger(v) && !names.has(value(v))) names.set(value(v), c.text)
    })
    const steps = [...names].sort((a, b) => a[0] - b[0])
    const key = this.keyOf(x, true)
    const chosen = ask.add(
      {
        id: this.id(key, 'order'),
        ...this.about(x),
        weight: 'tell',
        text:
          steps.length === 1
            ? `${cut(key)} has one word, ${steps[0][1]}, and CapViz reads it as a step in an order`
            : `${cut(key)} has words with an order: ${listed(
                steps.map(([, w]) => w),
                6,
              )}`,
        examples: steps.map(([v, w]) => ({ from: w, to: String(v) })),
        count: known.length,
        choices: [
          { id: 'numbers', label: 'Use numbers: ' + steps.map(([v, w]) => w + ' is ' + v).join(', ') },
          { id: 'words', label: 'Keep the words' },
        ],
      },
      'numbers',
    )
    if (chosen === 'words') {
      this.keys.delete(key)
      return undefined
    }
    const values = found.map((v) => (v === undefined ? undefined : value(v)))
    this.lost(x, cells, values, 'number')
    const top = Math.max(3, ...[...all].map((v) => value(Math.ceil(v))))
    return this.measured(
      base,
      key,
      values,
      {
        ...(label ? { label } : {}),
        domain: [1, top],
        categories: Object.fromEntries(steps.map(([v, w]) => [String(v), w])),
      },
      `number from 1 to ${top}, for ${listed(
        steps.map(([, w]) => w),
        6,
      )}`,
    )
  }

  private measured(
    base: Omit<Column, 'use' | 'says'>,
    key: string,
    values: Numbers,
    measure: MeasureInput,
    says: string,
  ): Column {
    const { role } = base
    const own = { ...measure }
    if (role !== guessRole(key, own.label)) own.role = role ?? ''
    return {
      ...base,
      key,
      use: 'number',
      ...(Object.keys(own).length ? { measure: own } : {}),
      values: [...values],
      says: says + (role ? ', as ' + role : ''),
    }
  }

  /** A cost, a number of persons, or another number. */
  private amounts(
    x: number,
    cells: readonly Cell[],
    filled: number,
    { label, ...base }: Omit<Column, 'use' | 'says'> & { label?: string },
    forced: boolean,
  ): Column | undefined {
    const { ask, who, total, note } = this.scope
    const { heading: h, role } = base
    let read = cells.map((c) => (c.text && !isEmpty(c.text) ? amountOf(c) : undefined))
    // A word after a number is a unit when all numbers have the same one: `12 FTE`.
    const after = new Set(read.flatMap((a) => (a?.word ? [a.word.toLowerCase()] : [])))
    const word = after.size === 1 && h.about.currency === undefined ? [...after][0] : undefined
    if (after.size && !word) read = read.map((a) => (a?.word ? undefined : a))
    const good = count(read)
    const money = !!h.about.currency || read.some((a) => a?.currency)
    const sum = money || adding(role) || adding(base.meant)
    if (!good) return undefined
    const mostly = good >= 1.5 * (filled - good)
    if (!forced && !mostly && !(sum && good >= filled * 0.3)) return undefined
    const key = this.keyOf(x, true)
    const about = this.about(x)
    const adds = (values: Numbers) => (sum ? { gives: 'Total ' + number(total(values)) + unit(' ') } : {})

    // `1,200` can be 1200 or 1.2. The clear numbers in the same column tell which one it is.
    const { ways, full } = waysOf(read, cells, h.about, () => this.markOfSheet())
    const told = Math.min(...ways.flatMap((w) => w.rows))
    for (const w of ways) read = readAs(read, w.rows, w.large)

    // The unit of the column. An amount with a unit of its own, such as `€ 0.28m`, changes to it.
    const sized = read.filter((a): a is Amount => !!a?.size)
    const bare = read.filter((a): a is Amount => !!a && !a.size)
    let size = h.about.size ?? (h.about.currency ? 1 : undefined)
    if (size === undefined && sized.length) {
      const least = sized.reduce((m, a) => Math.min(m, a.size!), Infinity)
      if (!bare.length) size = least
      else {
        const middle = median(sized.map((a) => Math.log10(Math.abs(a.value * a.size!) || 1)))
        const plainly = median(bare.map((a) => Math.log10(Math.abs(a.value) || 1)))
        // Without a word about it, the numbers are probably not in thousands.
        const near = (s: number) => Math.abs(plainly + Math.log10(s) - middle) + (s > 1 ? 1 : 0)
        size = [1, 1e3, 1e6, 1e9].sort((a, b) => near(a) - near(b))[0]
      }
    }
    const percent = read.filter((a) => a?.percent).length
    const currency = h.about.currency ?? read.find((a) => a?.currency)?.currency
    const words = { 1e3: 'thousand', 1e6: 'million', 1e9: 'billion' }[size ?? 1]
    const text =
      h.unit ??
      (percent > good / 2
        ? '%'
        : [words, currency].filter(Boolean).join(' ') ||
          (word && word !== role && word !== h.base.toLowerCase() ? word : undefined))
    const unit = (before = '') => (text ? before + text : '')

    const change = (list: typeof read): Numbers =>
      list.map((a) => a && (a.size ? (a.value * a.size) / (size ?? 1) : a.value))
    for (const { rows, size: own, sign, large, weight } of ways) {
      if (!weight) continue
      const both = [true, false].map((l) => readAs(read, rows, l))
      const [thousands, decimals] = both.map(change)
      const [i] = rows
      const say = (list: Numbers) => `${cells[i].text} is ${number(list[i]!, 3)}`
      const chosen = ask.add(
        {
          id: this.id(
            key,
            'thousands' +
              (own ? '-' + ({ 1e3: 'k', 1e6: 'm' }[own] ?? 'bn') : '') +
              (sign === '.' ? '-point' : ''),
          ),
          ...about,
          weight,
          text: `${many(rows.length, 'value')} in ${cut(key)} can mean two numbers, such as ${cells[i].text}`,
          examples: rows.slice(0, 5).map((k) => ({
            from: cells[k].text,
            to: number((large ? thousands : decimals)[k]!, 3),
            where: who(k),
          })),
          count: rows.length,
          choices: [
            {
              id: 'thousands',
              label: 'The sign stands between the thousands: ' + say(thousands),
              ...adds(thousands),
            },
            {
              id: 'decimals',
              label: 'The sign stands before the decimals: ' + say(decimals),
              ...adds(decimals),
            },
          ],
        },
        large ? 'thousands' : 'decimals',
      )
      read = both[chosen === 'thousands' ? 0 : 1]
    }
    let values = change(read)

    // Two currencies have no sum.
    const others = read.flatMap((a, i) => (a?.currency && currency && a.currency !== currency ? [i] : []))
    if (others.length) {
      const without = values.map((v, i) => (others.includes(i) ? undefined : v))
      const chosen = ask.add(
        {
          id: this.id(key, 'currency'),
          ...about,
          weight: 'ask',
          text: `${many(others.length, 'value')} in ${cut(key)} ${verb(others.length, 'has', 'have')} another currency than ${currency}`,
          examples: others.slice(0, 5).map((i) => ({ from: cells[i].text, where: who(i) })),
          count: others.length,
          choices: [
            { id: 'empty', label: 'Leave them empty', ...adds(without) },
            { id: 'as-is', label: 'Read them as ' + currency, ...adds(values) },
          ],
        },
        'empty',
      )
      if (chosen === 'empty') values = without
    }

    // A part of the column is in percent, and a part is a number such as 0.45.
    const parts = values.flatMap((v, i) => (v !== undefined && !read[i]!.percent ? [i] : []))
    const share = (percent > 0 || h.about.percent) && parts.length > 0
    if (share && parts.every((i) => Math.abs(values[i]!) <= 1) && parts.some((i) => values[i]! % 1)) {
      const [i] = parts
      const hundred = values.map((v, k) => (v !== undefined && !read[k]!.percent ? round(v * 100) : v))
      const chosen = ask.add(
        {
          id: this.id(key, 'percent'),
          ...about,
          weight: 'ask',
          text: `${many(parts.length, 'value')} in ${cut(key)} ${verb(parts.length, 'is a part', 'are parts')} of 1, and not a percentage`,
          examples: parts
            .slice(0, 5)
            .map((k) => ({ from: cells[k].text, to: number(hundred[k]!) + '%', where: who(k) })),
          count: parts.length,
          choices: [
            { id: 'hundred', label: `Change them: ${cells[i].text} is ${number(hundred[i]!)}%` },
            { id: 'as-is', label: `Keep them: ${cells[i].text} is ${cells[i].text}%` },
          ],
        },
        'hundred',
      )
      if (chosen === 'hundred') values = hundred
    }

    values = this.sizes(x, key, cells, read, values, { size, sum, unit: unit(' '), full })
    if (sum) values = this.levels(x, key, values, unit(' '))
    this.lost(x, cells, read, 'number')
    values = values.map((v) => (v === undefined ? undefined : round(v)))
    if (values[told] !== undefined)
      note(
        `${this.scope.table.names[x]}: ${cells[told].text} is read as ${values[told]}${who(told) ? ' (' + who(told) + ')' : ''}`,
      )
    const final = values.filter((v) => v !== undefined)
    const same = final.length === cells.length && final.length >= 8 && new Set(final).size === 1
    if (same && !role && !forced && !sum)
      return {
        ...base,
        key,
        use: 'text',
        measure: { type: 'text' },
        values: values.map(String),
        says: `the same in all rows (${final[0]}), so the views do not use it`,
      }
    const measure: MeasureInput = {
      ...(label ? { label } : {}),
      ...(text ? { unit: text } : {}),
      ...(h.scale ? { domain: h.scale } : {}),
      ...(sum && !adding(role) ? { aggregate: 'sum' } : {}),
    }
    return this.measured(
      base,
      key,
      values,
      measure,
      sum ? `amount${unit(' in ')}, total ${number(total(values))}` : span(final) + unit(' '),
    )
  }

  /** Numbers that are a thousand or a million times larger than the others: `280,000` in a column in millions. */
  private sizes(
    x: number,
    key: string,
    cells: readonly Cell[],
    read: readonly (Amount | undefined)[],
    values: Numbers,
    { size, sum, unit, full }: { size: number | undefined; sum: boolean; unit: string; full?: Full },
  ): (number | undefined)[] {
    const { ask, who, total, agree } = this.scope
    const places = values.flatMap((v, i) => (v !== undefined && !read[i]!.size ? [i] : []))
    const sized = values.flatMap((v, i) => (v !== undefined && read[i]!.size ? [i] : []))
    let found = splitOf(
      places.map((i) => values[i]!),
      sized.map((i) => values[i]!),
    )
    // A currency without a size tells more than the distance between the numbers.
    const euros = full && size && (full.likely || !found) ? new Set(full.rows) : undefined
    if (euros) {
      const large = places.flatMap((i, k) => (euros.has(i) ? [k] : []))
      found = { factor: size!, large, small: places.flatMap((i, k) => (euros.has(i) ? [] : [k])) }
    }
    const example = (i: number, to: number) => ({
      from: cells[i].text,
      to: number(to),
      ...(who(i) ? { where: who(i) } : {}),
    })
    const gives = (list: Numbers) => {
      if (!sum) return {}
      const { good, all } = agree(x, list)
      const rows = many(all, 'row', 'rows') + ' with a total'
      const test = !all
        ? ''
        : good === all || all === 1
          ? `. ${all > 1 ? 'All ' + rows + ' agree' : 'The row with a total ' + (good ? 'agrees' : 'does not agree')}`
          : `. ${good} of ${rows} ${verb(good, 'agrees', 'agree')}`
      return { gives: 'Total ' + number(total(list)) + unit + test }
    }
    // In a column in millions, no capability costs ten billion. Then the heading is wrong for all of the values.
    const usual = (list: readonly number[]) => median(list.map((i) => Math.abs(values[i]!)))
    const impossible = (list: readonly number[]) =>
      sum && size !== undefined && size > 1 && list.length > 0 && usual(list) * size >= 1e10
    if (
      size &&
      !sized.length &&
      ((euros && !found!.small.length) || impossible(found ? found.small.map((k) => places[k]) : places))
    ) {
      const [i] = places
      const less = values.map((v) => (v === undefined ? undefined : round(v / size)))
      const chosen = ask.add(
        {
          id: this.id(key, 'size'),
          ...this.about(x),
          weight: 'ask',
          text: `The values in ${cut(key)} are very large for an amount in${unit}, such as ${cells[i].text}`,
          examples: places.slice(0, 5).map((k) => example(k, less[k]!)),
          count: places.length,
          choices: [
            {
              id: 'same',
              label: `The heading is wrong: ${cells[i].text} is ${number(less[i]!)}${unit}`,
              ...gives(less),
            },
            {
              id: 'as-is',
              label: `Read the number as it is: ${cells[i].text} is ${number(values[i]!)}${unit}`,
              ...gives(values),
            },
          ],
        },
        'same',
      )
      return chosen === 'same' ? less : [...values]
    }
    if (!found) {
      if (
        sized.length &&
        size !== undefined &&
        (places.length || sized.some((i) => read[i]!.size !== size))
      )
        ask.add(
          {
            id: this.id(key, 'unit'),
            ...this.about(x),
            weight: 'tell',
            text: `${many(sized.length, 'value')} in ${cut(key)} ${verb(sized.length, 'has', 'have')} a unit of ${verb(sized.length, 'its', 'their')} own, such as ${cells[sized[0]].text}`,
            examples: sized.slice(0, 5).map((i) => example(i, values[i]!)),
            count: sized.length,
            choices: [{ id: 'same', label: 'Change them to the unit of the column', ...gives(values) }],
          },
          'same',
        )
      return [...values]
    }
    const { factor } = found
    const [large, small] = [found.large.map((k) => places[k]), found.small.map((k) => places[k])]
    // The most values are correct, also when the heading names another unit: one typing mistake must not change all the
    // others. Only amounts of ten billion each show that the heading is not about them.
    const absurd = impossible(large)
    const down = absurd || !!euros || (large.length > 0 && large.length <= small.length + sized.length)
    const wrong = down ? large : small
    if (!wrong.length) return [...values]
    const set = new Set(wrong)
    const same = values
      .map((v, i) => (set.has(i) ? v! * (down ? 1 / factor : factor) : v))
      .map((v) => v && round(v))
    const empty = values.map((v, i) => (set.has(i) ? undefined : v))
    // Without a proof, a number stays as the file has it. A proof is a total in the file, a unit in the heading or in
    // the cells that is exactly this step away, or another way to write the numbers.
    const [changed, kept] = [same, values].map((list) => (sum ? agree(x, list).good : 0))
    const step = down ? (size ?? 1) / factor : (size ?? 1) * factor
    const units = (down && size === factor) || sized.some((i) => read[i]!.size === step)
    const few = absurd || !large.length || wrong.length < places.length - wrong.length + sized.length
    const share = (list: readonly number[], test: (i: number) => boolean) =>
      list.filter(test).length / Math.max(1, list.length)
    const others = down ? small : large
    const asText = (i: number) => !!read[i]!.grouped || cells[i].typed
    const decimals = (i: number) => values[i]! % 1 !== 0
    const written =
      (share(wrong, asText) >= 0.8 && share(others, asText) <= 0.2) ||
      // `0.28` and `280000`: no currency has both.
      (sum &&
        factor === 1e6 &&
        wrong.length > 4 &&
        share(large, decimals) === 0 &&
        share(small, decimals) >= 0.8)
    const proof = changed === kept ? few && (units || written) : changed > kept
    const guess = (euros ? full!.likely : proof) ? 'same' : 'as-is'
    const [i] = wrong
    const times = factor === 1e3 ? 'a thousand' : 'a million'
    const chosen = ask.add(
      {
        id: this.id(key, 'size'),
        ...this.about(x),
        weight: 'ask',
        text:
          (euros
            ? `${many(wrong.length, 'value')} in ${cut(key)} ${verb(wrong.length, 'has', 'have')} only a currency, such as ${cells[i].text}, and the heading says${unit}`
            : `${many(wrong.length, 'value')} in ${cut(key)} ${verb(wrong.length, 'is', 'are')} about ${times} times ${down ? 'larger' : 'smaller'} than the others, such as ${cells[i].text}`) +
          (sized.length
            ? `. ${number(sized.length)} more ${verb(sized.length, 'has a unit of its own', 'have a unit of their own')}, such as ${cells[sized[0]].text}`
            : ''),
        examples: [
          ...wrong.slice(0, 4).map((k) => example(k, same[k]!)),
          ...sized.slice(0, 2).map((k) => example(k, values[k]!)),
        ],
        count: wrong.length + sized.length,
        choices: [
          {
            id: 'same',
            label: `${euros ? 'Read them as full amounts' : 'Read them in the unit of the others'}: ${cells[i].text} is ${number(same[i]!)}${euros ? unit : ''}`,
            ...gives(same),
          },
          {
            id: 'as-is',
            label: `Read the number as it is: ${cells[i].text} is ${number(values[i]!)}${euros ? unit : ''}`,
            ...gives(values),
          },
          { id: 'empty', label: 'Leave them empty', ...gives(empty) },
        ],
      },
      guess,
    )
    return chosen === 'same' ? same : chosen === 'empty' ? empty : [...values]
  }

  /** An amount on more than one level. The views add the lowest level, so a sum above it counts two times. */
  private levels(x: number, key: string, values: Numbers, unit: string): (number | undefined)[] {
    const { ask, total, upper } = this.scope
    const found = upper?.(values)
    if (!found) return [...values]
    const sums = found.same >= found.count * 0.9
    const chosen = ask.add(
      {
        id: this.id(key, 'levels'),
        ...this.about(x),
        weight: sums ? 'tell' : 'ask',
        text: sums
          ? `${many(found.count, 'capability has', 'capabilities have')} the sum of the level below in ${cut(key)}. CapViz makes these sums itself`
          : `${many(found.count, 'capability has', 'capabilities have')} a value in ${cut(key)} that is not the sum of the values below`,
        examples: found.examples,
        count: found.count,
        choices: [
          {
            id: 'lowest',
            label: 'Use the values of the lowest level',
            gives: 'Total ' + number(total(found.lowest)) + unit,
          },
          {
            id: 'highest',
            label: 'Use the values of the highest level',
            gives: 'Total ' + number(total(found.highest)) + unit,
          },
        ],
      },
      'lowest',
    )
    return [...(chosen === 'highest' ? found.highest : found.lowest)]
  }
}

/** A view adds a cost and a number of persons. Of the other numbers, it takes the mean. */
const adding = (role: string | undefined) => role === 'cost' || role === 'people'

const span = (list: readonly number[]) => {
  if (!list.length) return 'no number'
  const [low, high] = list.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity])
  if (low < high) return `number from ${number(low)} to ${number(high)}`
  return (list.length > 1 ? 'always the number ' : 'only one number, ') + number(low)
}

/** The mean or the sum of a column, for a choice between two columns. */
const result = (c: Column, scope: Scope) => {
  const values = c.values as Numbers
  if (adding(c.role ?? c.meant))
    return 'Total ' + number(scope.total(values)) + (c.measure?.unit ? ' ' + c.measure.unit : '')
  const known = values.filter((v) => typeof v === 'number')
  return known.length ? 'Average ' + number(known.reduce((a, v) => a + v, 0) / known.length) : ''
}

/** `Total cost` stands beside its parts, such as `Opex`. */
const whole = /\btotal\b|gesamt|samlet/i

/** Two columns can have one role, such as two costs. A view can use one of them, so the person chooses. */
export function settleRoles(
  columns: readonly Column[],
  scope: Scope,
  plan: Readonly<Record<string, Wish>> = {},
) {
  const groups = new Map<string, Column[]>()
  for (const c of columns)
    if (c.role && (c.use === 'number' || c.use === 'date' || c.use === 'items'))
      put(groups, c.role + (c.use === 'items' ? ' ' : ''), c)
  // One amount of money without a role is the cost.
  const spent = columns.filter((c) => c.use === 'number' && c.measure?.aggregate === 'sum')
  const [one] = spent.filter((c) => !c.role && !earned.test(c.name) && !apart.test(c.heading.base))
  if (one && spent.length === 1 && !groups.has('cost') && plan[one.name]?.role === undefined) {
    one.role = 'cost'
    const { aggregate: _, ...rest } = one.measure!
    one.measure = { ...rest, role: 'cost' }
    one.says += ', as cost'
  }
  for (const [name, group] of groups) {
    const role = name.trim()
    group.push(
      ...columns.filter(
        (c) => c.meant === role && c.use === group[0].use && group.some((o) => plan[o.name]?.role),
      ),
    )
    if (group.length < 2 || role === 'aspect') continue
    // The plan gives a role to one of them.
    const told = group.filter((c) => plan[c.name]?.role)
    const year = (c: Column) => Number(/\b(?:19|20)\d\d\b/.exec(c.heading.base)?.[0] ?? 0)
    const exact = (c: Column) => plain(c.heading.base.replace(/\b(?:19|20)\d\d\b/, '')) === role
    const now = (c: Column) => (role === 'maturity' && c.heading.when === 'now' ? 1 : 0)
    const best = [...group].sort(
      (a, b) =>
        now(b) - now(a) ||
        Number(exact(b)) - Number(exact(a)) ||
        year(b) - year(a) ||
        Number(whole.test(b.name)) - Number(whole.test(a.name)) ||
        Math.sign(Math.round((count(b.values) - count(a.values)) / Math.max(20, a.values.length / 10))) ||
        a.x - b.x,
    )[0]
    const what = { units: 'the owner', systems: 'the systems' }[role] ?? 'the ' + role
    const chosen = scope.ask.add(
      {
        id: scope.prefix + 'role:' + role,
        sheet: scope.table.sheet.name || undefined,
        weight: group.filter((c) => exact(c) || now(c)).length === 1 ? 'tell' : 'ask',
        text: `${many(group.length, 'column')} can be ${what}: ${listed(group.map((c) => cut(c.name)))}`,
        examples: group.map((c) => ({ from: c.name })),
        count: group.length,
        choices: group.map((c) => {
          const gives = c.use === 'number' ? result(c, scope) : ''
          return { id: slug(c.key), label: 'The views use ' + cut(c.name), ...(gives ? { gives } : {}) }
        }),
      },
      slug((told[0] ?? best).key),
      told.length > 0,
    )
    for (const c of group) if (slug(c.key) !== chosen) without(c)
  }
}

/** The column stays in the model, but a view does not take it for this role. */
export function without(c: Column) {
  c.says = c.says.replace(', as ' + (c.role === 'units' ? 'owners' : c.role), '')
  if (c.list) c.list = { id: c.list.id, label: c.list.label, role: '' }
  else {
    // The short name of a question belongs to the column that the views use. The other one keeps its own name.
    const { label, ...rest } = c.measure ?? {}
    const own = label !== undefined && label !== questionOf(c.heading.base)?.label
    c.measure = {
      ...rest,
      ...(own && { label }),
      ...(adding(c.role) ? { aggregate: 'sum' } : {}),
      role: '',
    }
  }
  delete c.role
}
