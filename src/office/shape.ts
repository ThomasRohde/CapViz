import { columnKind, comment, ident, personal, setRole } from '../model/table.js'
import type { ColumnUse, SheetUse } from '../model/reading.js'
import { plain } from '../model/words.js'
import { amountOf, isEmpty } from './amounts.js'
import { feeds, needed } from './columns.js'
import type { Wish } from './columns.js'
import { cellOf } from './grid.js'
import type { Line, Table } from './grid.js'
import { momentOf } from '../model/moments.js'
import { isAbove } from './outline.js'
import type { Outline, Token } from './outline.js'
import { totalOf } from './tree.js'

/** What the rows and the columns of another sheet are. */
export interface Shape {
  use: SheetUse
  /** The columns that name the capabilities of a row. The columns of one group name the same capability. */
  capability: number[][]
  /** For links: the columns that name the supplier. The customer is in `capability`. */
  from: number[]
  /** The columns with marks, such as `x`. Each heading is an item, or a capability. */
  marks: number[]
  /** True when the headings of the marks are capabilities. */
  heads: boolean
  /** The column with the name of the item, and the one with its code. */
  name: number
  id: number
  /** False when the headings of links do not tell which side supplies. */
  sure: boolean
}

/** Words for a column with capabilities. */
export const hint = /capabilit|kapabilit|fähigkeit|förmåg|forretningsevne|geschäftsfähig/i
/** Words for the time that a link has before its customer stops. */
export const delays = /delay|hours?|stops?|timer|stunden|minutes|days|lag\b/i
/** A column about a link, and not about one of its two capabilities. */
const ofLink = new RegExp(delays.source + '|^(weight|strength|kind|type|art)$', 'i')
const code = /(^|[^\p{L}])(ref|id|code|key|nr|no|number|nummer)\.?($|[^\p{L}])/iu
const supplier =
  /^(from|source|supplier|provider|upstream|predecessor|fra|von|quelle|kilde|lieferant|leverandør)\b|\b(supplier|provider|source)\)?$/i
const customer =
  /^(to|target|consumer|customer|receiver|downstream|successor|til|nach|ziel|mål|empfänger|modtager)\b|\b(consumer|customer|receiver)\)?$/i
const mark = /^(?:x|✓|✔|☑|●|•|■|yes|ja|y|j|1|true|[racsi](?:\s*[/,]\s*[racsi])*)$/i
/** A mark that only says yes. `R` and `A` say more. */
export const yes = /^(?:x|✓|✔|☑|●|•|■|yes|ja|y|j|1|true)$/i
/** A cell of a matrix that says no. */
const noMark = /^(?:0|no|nej|nein|n|o|false|☐|✗|✘)$/i
/** True for a cell with a mark, and not for one that says no. */
export const isMarked = (text: string) => !!text && !isEmpty(text) && !noMark.test(text)
/** The words in the name of a sheet that do not tell what is on it. */
const around =
  /\b(mapping|matrix|map|list|liste|overview|inventory|portfolio|register|details?|data|sheet|by|per|to|vs|and|x|\d+|\p{L}*capabilit\p{L}*)\b/giu
/** The columns with a mark for each row that they are about, when a sheet has hardly anything else beside its names. */
export function matrixOf({ names, lines }: Table): number[] {
  let others = 0
  const marks = names.flatMap((n, x) => {
    const texts = lines.flatMap((l) => (isTotal(l) ? [] : l.cells[x] || [])).filter((t) => !isEmpty(t))
    if (texts.some((t) => !noMark.test(t)) && texts.every((t) => mark.test(t) || noMark.test(t))) return [x]
    if (!['level', 'id', 'parent'].includes(columnKind(n) ?? '')) others++
    return []
  })
  return marks.length > 2 && marks.length > others * 2 ? marks : []
}
const isTotal = (line: Line) => totalOf(line.cells.find(Boolean) ?? '') === ''

/** The role of the items on a sheet, from its name: `Application mapping` has applications. */
export const roleOfSheet = (name: string) => {
  const word = name
    .replace(/[^\p{L}\d]+/gu, ' ')
    .replace(around, ' ')
    .trim()
  return word ? setRole(word) : undefined
}
const usual = /^(name|title|titel|navn|bezeichnung|benævnelse|label)$|(name|navn)$/i
/** A heading for a name, and not for the kind of thing that it names. */
export const bareName = /^(name|title|titel|navn)$/i
/** `Name | Capability`: a sheet with a list of items, and the capability of each of them. */
export const isItems = ({ headings }: Table) => {
  const item = headings.findIndex(({ base }) => bareName.test(base))
  return (
    item >= 0 && headings.some(({ text }, x) => x > item && hint.test(text) && columnKind(text) === 'level')
  )
}

/** One of the other sheets, and what its cells mean on the map. */
export class Side {
  /** Only some rows are necessary to see what a column is. */
  private readonly some: Line[]

  constructor(
    readonly table: Table,
    readonly outline: Outline,
    readonly plan: Readonly<Record<string, Wish>> | undefined,
  ) {
    const { lines } = table
    const step = Math.max(1, Math.floor(lines.length / 400))
    this.some = lines.filter((l, i) => i % step === 0 && !isTotal(l))
  }

  wish(x: number): Wish | undefined {
    const name = this.table.names[x]
    return this.plan && Object.hasOwn(this.plan, name) ? this.plan[name] : undefined
  }

  /** The capabilities in one cell. */
  names(line: Line, x: number): Token[] {
    const { text, typed } = cellOf(line, x)
    if (!text || isEmpty(text)) return []
    const use = this.wish(x)?.use
    const link = use ? ['needs', 'feeds', 'from', 'to'].includes(use) : !!this.way(x)
    const found = this.outline.tokens(text, link)
    // Excel makes the number 1.1 of the ID 1.10, so this cell can mean both of them.
    if (!typed && this.outline.tree.coded && /^\d+\.\d+$/.test(text) && found[0]) {
      const ten = this.outline.find(text + '0')
      if (ten.length) return [{ text, places: [...found[0].places, ...ten] }]
    }
    return found
  }

  /** How well the cells of a column name capabilities, from 0 to 1. A number is not a name without a heading for it. */
  private fit(x: number): { share: number; single: boolean } | undefined {
    const h = this.table.headings[x]
    let [filled, good, single, digits] = [0, 0, 0, 0]
    for (const line of this.some) {
      const names = this.names(line, x)
      if (!names.length) continue
      filled++
      if (names.filter((n) => n.places.length).length * 2 >= names.length) good++
      if (names.length === 1) single++
      if (names.every((n) => /^\d+([.,]\d+)?$/.test(n.text))) digits++
    }
    if (!good) return undefined
    const share = good / filled
    const told = hint.test(h.text) || supplier.test(h.text) || customer.test(h.text)
    if (digits > filled * 0.9 && !(share >= 0.9 && !h.unit && (told || code.test(h.text)))) return undefined
    return share >= (hint.test(h.text) ? 0.1 : 0.5) ? { share, single: single >= filled * 0.95 } : undefined
  }

  /** The different texts of a column, and how many cells have one. */
  private texts(x: number) {
    const texts = this.some.map((l) => l.cells[x]).filter((t) => t && !isEmpty(t))
    return { filled: texts.length, all: [...new Set(texts)] }
  }

  /** True when two columns say the same in each row, or when one of them has the capability above the other. */
  private related(a: number, b: number) {
    let [good, all] = [0, 0]
    for (const line of this.some) {
      const [one, two] = [this.names(line, a), this.names(line, b)]
      if (one.length !== 1 || two.length !== 1 || !one[0].places.length || !two[0].places.length) continue
      all++
      if (one[0].places.some((p) => two[0].places.some((q) => isAbove(p, q) || isAbove(q, p)))) good++
    }
    return all > 0 && good >= all * 0.8
  }

  /** True for a heading such as `Needs`: the column has other capabilities than the one of the row. */
  private others(x: number) {
    const word = plain(this.table.headings[x].base)
    return needed.includes(word) || feeds.includes(word)
  }
  /** The side of a link that a heading names. */
  private way(x: number): 'from' | 'to' | undefined {
    const { text, base } = this.table.headings[x]
    if (this.others(x)) return needed.includes(plain(base)) ? 'from' : 'to'
    return supplier.test(text) ? 'from' : customer.test(text) ? 'to' : undefined
  }

  /** The column with the names of the items: a word such as `Application`, and different texts. */
  private nameColumn(free: readonly number[], first: number) {
    const { table } = this
    const sheet = plain(table.sheet.name)
    const list = free.flatMap((x) => {
      const { filled, all } = this.texts(x)
      if (!filled || (filled < 2 && this.some.length > 2)) return []
      const numbers = all.filter((t) => amountOf({ text: t, typed: true }) ?? momentOf(t)).length
      if (numbers > all.length / 2) return []
      const { base } = table.headings[x]
      const word = plain(base)
      const score =
        (usual.test(base) ? 3 : 0) +
        (setRole(base) ? 3 : 0) +
        (word.length > 3 && sheet.includes(word.slice(0, 6)) ? 2 : 0) -
        (comment.test(base) || ident.test(base) ? 6 : personal.test(base) ? 3 : 0) +
        (2 * all.length) / filled -
        (all.length === 1 && filled > 2 ? 3 : 0) +
        (x < first ? 1 : 0) -
        x / 100
      return [{ x, score }]
    })
    return list.sort((a, b) => b.score - a.score)[0]
  }

  /** True for a sheet such as `Application | Supports | Cloud | Critical`, where the marks tell about the item of the row. */
  private isList(free: readonly number[], capability: number) {
    const name = this.nameColumn(free, this.table.names.length)?.x
    if (name === undefined || !setRole(this.table.headings[name].base)) return false
    const once = (x: number) => {
      const { filled, all } = this.texts(x)
      return all.length >= filled * 0.9
    }
    return once(name) && (name < capability || !once(capability))
  }

  /** True when each code has one name. */
  private oneFor(id: number, name: number) {
    const names = new Map<string, Set<string>>()
    for (const { cells } of this.some)
      if (cells[id] && cells[name])
        names.set(cells[id], (names.get(cells[id]) ?? new Set()).add(cells[name]))
    return [...names.values()].filter((n) => n.size > 1).length <= names.size * 0.1
  }

  shape(wish: SheetUse | undefined): Shape {
    const { table, outline } = this
    const all = table.names.map((_, x) => x)
    const given = (use: ColumnUse) => all.filter((x) => this.wish(x)?.use === use)
    const none: Shape = {
      use: 'skip',
      capability: [],
      from: [],
      marks: [],
      heads: false,
      name: given('name')[0] ?? -1,
      id: given('id')[0] ?? -1,
      sure: true,
    }
    if (wish === 'skip') return none
    let free = all.filter((x) => !this.wish(x))
    const fits = new Map(
      all.flatMap((x) => {
        const use = this.wish(x)?.use
        if (use && !['capability', 'from', 'to'].includes(use)) return []
        const fit = this.fit(x) ?? (use ? { share: 0, single: true } : undefined)
        return fit ? [[x, fit] as const] : []
      }),
    )

    // A matrix has a mark where a row and a column meet.
    const short = (x: number, only: boolean) => {
      const words = this.texts(x).all.filter((t) => !noMark.test(t) || !only)
      return only
        ? words.length > 0 && words.every((t) => mark.test(t))
        : words.length <= 8 && words.every((t) => t.length <= 12)
    }
    let marks = given('mark')
    const heads = marks.length ? marks : free.filter((x) => outline.find(table.headings[x].text).length)
    const isHead = heads.filter((x) => outline.find(table.headings[x].text).length && short(x, false))
    let headed = isHead.length > heads.length * 0.6
    if (!marks.length && headed && (isHead.length > 2 || isHead.length * 2 >= all.length)) marks = isHead
    if (!marks.length) headed = false
    for (const x of marks) fits.delete(x)
    const best = [...fits].sort(
      ([a, f], [b, g]) =>
        Number(hint.test(table.headings[b].text)) - Number(hint.test(table.headings[a].text)) ||
        Number(this.others(a)) - Number(this.others(b)) ||
        g.share - f.share ||
        a - b,
    )[0]?.[0]
    if (!marks.length && best !== undefined && (!wish || wish === 'items')) {
      const crossed = free.filter((x) => !fits.has(x) && short(x, true))
      const rest = free.filter((x) => !fits.has(x) && !crossed.includes(x))
      if (
        (crossed.length > 2 || (crossed.length > 1 && crossed.length + fits.size === all.length)) &&
        !this.isList(rest, best)
      )
        marks = crossed
    }
    free = free.filter((x) => !marks.includes(x) && !fits.has(x))

    // `Domain | Capability`, and the map has only the domains. The rows are about other capabilities, not about a domain.
    const strangers = free.some((x) => hint.test(table.headings[x].text) && this.texts(x).all.length > 2)
    const isUpper = (x: number) =>
      columnKind(table.names[x]) === 'level' &&
      !hint.test(table.headings[x].text) &&
      !bareName.test(table.headings[x].base) &&
      !this.wish(x)
    // A person can say which column has the items.
    const told = none.name >= 0 || none.id >= 0
    if (!wish && !told && !marks.length && strangers && fits.size && [...fits.keys()].every(isUpper))
      return none

    // The two sides of a link.
    const both = [...fits.keys()]
    let [from, to] = [given('from'), given('to')]
    let sure = true
    const linked = !wish || wish === 'links'
    if (linked && !from.length && !to.length && !marks.length && both.length > 1) {
      const ways = both.map((x) => ({ x, way: this.way(x) }))
      const told = ways.find((w) => w.way)
      const other =
        told && ways.find((w) => w.x !== told.x && w.way !== told.way && !this.related(w.x, told.x))
      if (told && other) {
        const mine = ways.filter((w) => w.way === told.way && (w.x === told.x || this.related(w.x, told.x)))
        const theirs = ways.filter(
          (w) => !mine.includes(w) && (w.x === other.x || this.related(w.x, other.x)),
        )
        const sides = [mine.map((w) => w.x), theirs.map((w) => w.x)]
        ;[from, to] = told.way === 'from' ? sides : sides.reverse()
        // More columns about the capability itself: the sheet has values, and one of them is what it needs.
        const about = free.filter((x) => !ofLink.test(table.headings[x].base))
        const { filled, all: names } = this.texts(other.x)
        const values = this.others(told.x)
          ? about.length > 1 || (about.length > 0 && names.length >= filled * 0.95)
          : free.length > 1
        if (!wish && theirs.every((w) => !w.way) && values) [from, to] = [[], []]
      } else if (!told && !this.related(both[0], both[1]) && both.length === 2) {
        const single = both.every((x) => fits.get(x)!.single)
        const named = this.nameColumn(free, both[0])
        if (wish || (single && (!named || named.score < 3))) {
          ;[from, to] = [[both[0]], [both[1]]]
          sure = false
        }
      }
    }
    if (from.length && to.length) return { ...none, use: 'links', from, capability: [to], sure }

    // The columns that name one capability, such as its ID and its name, or its path.
    const groups: number[][] = given('capability').length ? [] : best === undefined ? [] : [[best]]
    for (const x of given('capability').length ? given('capability') : both) {
      if (x === best && !this.wish(x)) continue
      const group = this.others(x) && !this.wish(x) ? undefined : groups.find((g) => this.related(g[0], x))
      if (group) group.push(x)
      else if (this.wish(x) || hint.test(table.headings[x].text)) groups.push([x])
      else free.push(x)
    }
    if (marks.length) {
      const rows = this.nameColumn(free, all.length)?.x ?? free[0] ?? -1
      if (headed && groups.length)
        return { ...none, use: 'links', capability: groups.slice(0, 1), marks, heads: true, sure: false }
      if (headed)
        return { ...none, use: 'items', marks, heads: true, name: none.name < 0 ? rows : none.name }
      if (groups.length) return { ...none, use: 'items', marks, capability: groups.slice(0, 1) }
    }
    const first = groups[0]?.[0] ?? all.length
    const found = none.name < 0 ? this.nameColumn(free, first) : { x: none.name, score: 9 }
    const ids = free.filter((x) => ident.test(table.headings[x].base) && this.texts(x).filled > 0)
    const id = none.id < 0 ? (ids[0] ?? -1) : none.id
    const name = found && (id < 0 || (found.score > 0 && this.oneFor(id, found.x))) ? found.x : id
    const items: Shape = { ...none, use: 'items', capability: groups, name, id: id === name ? -1 : id }
    if (!groups.length) return { ...items, use: wish ?? 'skip' }
    const values: Shape = { ...none, use: 'values', capability: groups, name: -1, id: -1 }
    if (wish) return wish === 'values' ? values : { ...items, use: wish }

    const role = roleOfSheet(table.sheet.name)
    // Two capabilities in two domains can have one name. The columns of the group together tell which one it is.
    const keysWith = (upper: number) =>
      this.some.flatMap((l) => {
        const own = groups[0].flatMap((x) => this.names(l, x))
        const above = upper < 0 ? '' : l.cells[upper] + '\n'
        return own.length ? [above + own.map((n) => n.places[0]?.id ?? n.text).join('\n')] : []
      })
    const once = (keys: readonly string[]) => new Set(keys).size >= keys.length * 0.95
    const single = groups.length === 1 && groups[0].every((x) => fits.get(x)?.single)
    const unique = once(keysWith(-1))
    const about = name >= 0 ? table.headings[name].base : ''
    // A person can say what all other columns are.
    const decided = all.some(
      (x) => this.wish(x) && !['capability', 'from', 'to', 'skip'].includes(this.wish(x)!.use),
    )
    if (!free.length && !decided) return { ...none, capability: groups }
    if (name < 0) return values
    // `No | Name | Budget`: the number of a row is no item. The row is about the capability.
    const counted = name === id && this.texts(id).all.every((t) => /^\d+$/.test(t))
    if (single && !role && (counted || (unique && name === id))) return values
    if (single && unique && !role && (first < name || personal.test(about) || comment.test(about)))
      return values
    if (single && !role && first < name && !setRole(about) && !usual.test(about)) return values
    // `Domain | Capability | Maturity`, with other names for the domains than the map has. An `Area` with only
    // capabilities can be a team.
    const alone = free.length < 2 && groups[0].length < 2 && !/dom[aäæe]/i.test(about)
    // In `Function | Domain | Cost`, the row is about the function, and the map does not have it.
    const upper = !told && isUpper(name) && !groups[0].every(isUpper)
    if (single && !role && !alone && upper && once(keysWith(name))) return values
    return items
  }
}
