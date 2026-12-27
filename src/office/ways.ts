import { markOf, median, signsOf } from './amounts.js'
import type { Amount, Cell, Mark, Signs } from './amounts.js'
import { put } from '../model/words.js'
import type { Unit } from '../model/units.js'

type Amounts = readonly (Amount | undefined)[]

/** The numbers of a column with one unit and one sign, such as `€1.959M`, when each of them can mean two things. */
export interface Way {
  rows: number[]
  size?: number
  sign: Mark
  /** True when the sign stands between the thousands. */
  large: boolean
  /** How a person hears about it. Without it, the column itself tells what the sign means. */
  weight?: 'ask' | 'tell'
}

/** The numbers with a currency and no size, such as `€183,000` below `EUR k`, when they can be in full euros. */
export interface Full {
  rows: number[]
  /** True when the size of the other numbers shows it. */
  likely: boolean
}

/** The larger or the smaller number of a text with two meanings. */
const pick = ({ value, other = value }: Amount, large: boolean) =>
  Math.abs(value) > Math.abs(other) === large ? value : other

/** The column, with the numbers of one way read as large or as small. */
export function readAs(read: Amounts, rows: readonly number[], large: boolean): (Amount | undefined)[] {
  const out = [...read]
  for (const i of rows) {
    const a = read[i]!
    out[i] = { ...a, value: pick(a, large), other: pick(a, !large), grouped: large }
  }
  return out
}

/** One number with the same unit as the numbers of a way. */
interface Own {
  signs: Signs
  /** The number, when it is a text without a sign, such as `850`. */
  whole?: number
}

/**
 * What the signs tell about the numbers of a way: more than 0 for the thousands, and less for the decimals. 1 is enough
 * to be sure, when nothing speaks against it. `money` is true for an amount in full euros.
 */
function evidence(way: Way, own: readonly Own[], zeros: number, money: boolean, column?: Mark) {
  const { rows, sign, size = 1 } = way
  const thousands = own.some((o) => o.signs.thousands === sign)
  const decimals = own.filter((o) => o.signs.decimals === sign)
  // `0.608` tells that three digits can stand behind the point. `1.95` and `6,346.0` can be the way of another person.
  const three = decimals.some((o) => o.signs.digits! >= 3)
  let points = thousands ? 4 : 0
  const bare = decimals.some((o) => o.signs.bare)
  if (decimals.length) points -= (three ? 2.5 : 1.5) * (decimals.length < rows.length * 5 ? 1 : 2)
  if (bare) points -= 1.5
  if (size < 1e6 && !three && !bare) {
    // Nobody writes the zero at the end of 1.200, and no price in euros has three decimals.
    if (zeros >= rows.length / 2) points += 0.5
    if (money) points += 1
  }
  // `1.200` goes on where `850` stops. With decimals, there would also be a number such as `1.5`.
  const whole = own.flatMap((o) => o.whole ?? [])
  const goesOn = size < 1e6 && !decimals.length && whole.length > 0 && whole.every((n) => n < 1000)
  if (goesOn) points += Math.min(2, whole.length)
  // Without a clear number of its own, a way follows the other sign with the same unit, and then the other units.
  const near = own.some((o) => o.signs.decimals) ? 1.5 : 1
  const same = markOf(own.map((o) => o.signs))
  const mark = same ?? column
  if (mark && !thousands && !decimals.length) points += (mark === sign ? -1 : 1) * (same ? near : 0.5)
  return { points, goesOn }
}

/**
 * Find what the sign means, for each way to write a number in the column. The point of `€1.959M` says nothing about
 * the comma of `€183,000`, or about the point of `183.000 kr.`. So each way has its own evidence, and then the ways
 * must agree in size.
 */
export function waysOf(
  read: Amounts,
  cells: readonly Cell[],
  { size = 1, currency = read.find((a) => a?.currency)?.currency }: Unit,
  sheet: () => Mark | undefined,
): { ways: Way[]; full?: Full } {
  // Below `EUR k`, `€183,000` can follow the heading, or it can be in full euros.
  const unit = (a: Amount) => (a.percent ? '%' : `${a.size ?? (a.currency && size > 1 ? 'full' : 'none')}`)
  const signs = cells.map((c, i) => (c.typed && read[i] ? signsOf(c.text) : {}))
  const clear = new Map<string, number[]>()
  const double = new Map<string, Way>()
  read.forEach((a, i) => {
    if (!a?.value) return
    const { sign = '.' } = signs[i]
    const key = unit(a) + sign
    if (a.other === undefined) put(clear, unit(a), i)
    else if (double.has(key)) double.get(key)!.rows.push(i)
    else double.set(key, { rows: [i], size: a.size, sign, large: true })
  })
  const ways = [...double.values()]
  const kinds = ways.map((w) => unit(read[w.rows[0]]!))
  const mixed = clear.has('full') || kinds.includes('full')
  if (!ways.length && !mixed) return { ways }

  const column = markOf(signs)
  const told = ways.map((way, k) => {
    const own = read.flatMap((a, i): Own[] => {
      if (!a?.value || unit(a) !== kinds[k]) return []
      const whole = cells[i].typed && !signs[i].sign
      return [{ signs: signs[i], ...(whole ? { whole: Math.abs(a.value) } : {}) }]
    })
    const zeros = way.rows.filter((i) => /0\D*$/.test(cells[i].text)).length
    return evidence(way, own, zeros, kinds[k] === 'none' && size === 1 && !!currency, column)
  })
  /** The usual size of some numbers, as a power of ten. */
  const usual = (rows: readonly number[], large: boolean) =>
    median(rows.map((i) => Math.log10(Math.abs(pick(read[i]!, large)) * (read[i]!.size ?? 1))))
  const step = Math.log10(size)
  const group = (kind: string, rows: readonly number[], way = -1) => {
    const more = kind === 'none' || kind === 'full' ? step : 0
    return { kind, way, count: rows.length, at: [usual(rows, true) + more, usual(rows, false) + more] }
  }
  const groups = [
    ...[...clear].map(([kind, rows]) => group(kind, rows)),
    ...ways.map((w, k) => group(kinds[k], w.rows, k)),
  ]
  // One capability does not cost 100 million euros, but it can cost 100 million crowns.
  const much = !currency ? Infinity : /EUR|USD|GBP|CHF/.test(currency) ? 8 : 9
  const usualMark = column ?? sheet()
  /** What speaks against one way to read all numbers: the signs, and the distance between the groups. */
  const against = (large: readonly boolean[], full: boolean) => {
    const at = groups.map((g) => g.at[large[g.way] ? 0 : 1] - (full && g.kind === 'full' ? step : 0))
    let sum = full ? 0.5 : 0
    large.forEach((l, k) => {
      const { sign, size: own = 1 } = ways[k]
      sum += Math.max(0, told[k].points * (l ? -1 : 1))
      // When nothing else helps, `1.959 M` is less than two million, and `1,959` is nearly two thousand.
      if (l === own >= 1e6) sum += 0.2
      if (usualMark && l === (usualMark === sign)) sum += 0.2
    })
    groups.forEach((g, i) => {
      if (g.kind !== '%') sum += Math.min(1, Math.max(0, at[i] - much))
      groups.slice(0, i).forEach((other, j) => {
        if ((g.kind === '%') !== (other.kind === '%')) return
        if (g.kind === other.kind && other.way < 0 && told[g.way]?.goesOn) return
        const far = Math.abs(at[i] - at[j])
        const least = Math.min(g.count, other.count)
        sum += 2 * Math.min(1, Math.max(0, far - 1)) * (least / (least + 1))
        // Numbers far above the others can be in another unit. Far below them, the larger number is more probable.
        if (g.way >= 0 && other.way < 0 && at[i] < at[j]) sum += far / 10
      })
    })
    return sum
  }
  let all = (mixed ? [false, true] : [false]).map((full) => ({ full, large: [] as boolean[], sum: 0 }))
  for (const _ of ways)
    all = all.flatMap((c) => [true, false].map((l) => ({ ...c, large: [...c.large, l] })))
  for (const c of all) c.sum = against(c.large, c.full)
  const best = all.reduce((a, b) => (b.sum < a.sum ? b : a))
  /** How much more speaks against the other ways to read the column. */
  const more = (list: typeof all) => list.reduce((a, c) => Math.min(a, c.sum), Infinity) - best.sum
  ways.forEach((way, k) => {
    way.large = best.large[k]
    const margin = more(all.filter((c) => c.full === best.full && c.large[k] !== way.large))
    const own = told[k].points * (way.large ? 1 : -1)
    // The signs must not say something else, unless the size of the other numbers leaves no doubt.
    if (margin < (own > -1 ? 1 : 2)) way.weight = 'ask'
    else if (own <= 0) way.weight = 'tell'
  })
  const sure = more(all.filter((c) => c.full)) >= 0.5 || groups.every((g) => g.kind === 'full')
  if (!mixed || (!best.full && sure)) return { ways }
  const rows = read.flatMap((a, i) => (a && unit(a) === 'full' ? [i] : []))
  return { ways, full: { rows, likely: best.full } }
}
