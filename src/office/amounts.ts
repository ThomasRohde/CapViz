import { blank, nearly } from '../model/table.js'
import { unitOf } from '../model/units.js'
import type { Unit } from '../model/units.js'

/** One cell of a table. */
export interface Cell {
  text: string
  /** True when the file has it as text. A number of Excel is exact, and a text such as `1,200` is not. */
  typed: boolean
}

/** A number in a cell, with what stands beside it. */
export interface Amount extends Unit {
  value: number
  /** The other number that the text can mean: `1.200` is 1200 or 1.2. */
  other?: number
  /** A word after the number, such as `FTE` in `12 FTE`. */
  word?: string
  /** The text has signs between the thousands, such as `280,000`. */
  grouped?: boolean
}

/** The sign before the decimals. */
export type Mark = '.' | ','

const numeral = /^(\D*?)(\d[\d.,'’\s\u00a0\u202f]*)(.*)$/su
const groups = /^\d{1,3}(?:[\s\u00a0\u202f'’]\d{3})+(?:[.,]\d+)?$/
/** The marks of a number in a text that can mean two things. */
const double = /^[1-9]\d{0,2}([.,])\d{3}$/

/**
 * Read the number in a text: `€ 0.28m`, `1.200,50`, `(1,200)`, `ca. 7000`, `12 FTE`. Without a `mark`, a text such as
 * `1.200` is 1200, and `other` has 1.2.
 */
export function amountOf(cell: Cell, mark?: Mark): Amount | undefined {
  if (!cell.typed) {
    const text = cell.text.endsWith('%') ? cell.text.slice(0, -1) : cell.text
    const value = Number(text)
    if (text.trim() && Number.isFinite(value))
      return cell.text === text ? { value } : { value, percent: true }
  }
  let text = cell.text.replace(nearly, '').trim()
  let sign = 1
  if (/^\(.*\)$/.test(text)) {
    text = text.slice(1, -1)
    sign = -1
  }
  const m = numeral.exec(text)
  if (!m) return undefined
  let [, before, digits] = m
  let after = m[3].trim()
  before = before.trim()
  if (/[-−–]$/.test(before)) {
    before = before.slice(0, -1).trim()
    sign = -sign
  } else if (/^[-−]/.test(before)) {
    before = before.slice(1).trim()
    sign = -sign
  } else if (/^[-−]$/.test(after)) {
    after = ''
    sign = -sign
  }
  digits = digits.trim().replace(/[.,]$/, '')
  // `5 t` can be tonnes or hours. Only a currency makes it thousands, as in `5 T€`.
  const unit =
    !before && /^t\.?$/i.test(after) ? undefined : before || after ? unitOf(before + ' ' + after) : {}
  const word =
    !unit && !before && /^\p{L}[\p{L}\s./]*$/u.test(after) && after.length <= 20 ? after : undefined
  if (!unit && !word) return undefined
  const out: Amount = { value: 0, ...unit, ...(word ? { word } : {}) }
  const done = (value: number) => {
    if (!Number.isFinite(value)) return undefined
    out.value = value * sign
    return out
  }
  if (/[\s\u00a0\u202f'’]/.test(digits)) {
    if (!groups.test(digits)) return undefined
    out.grouped = true
    return done(Number(digits.replace(/[\s\u00a0\u202f'’]/g, '').replace(',', '.')))
  }
  const [point, comma] = [digits.split('.').length - 1, digits.split(',').length - 1]
  if (!point && !comma) return done(Number(digits))
  if (point && comma) {
    // The last sign is the one before the decimals.
    const last = digits.lastIndexOf('.') > digits.lastIndexOf(',') ? '.' : ','
    const other = last === '.' ? ',' : '.'
    const [whole, part] = [
      digits.slice(0, digits.lastIndexOf(last)),
      digits.slice(digits.lastIndexOf(last) + 1),
    ]
    const thousands = new RegExp('^\\d{1,3}(\\' + other + '\\d{3})+$')
    if (whole.includes(last) || !thousands.test(whole)) return undefined
    out.grouped = true
    return done(Number(whole.replaceAll(other, '') + '.' + part))
  }
  const used = point ? '.' : ','
  if (point + comma > 1) {
    if (!/^\d{1,3}([.,]\d{3})+$/.test(digits)) return undefined
    out.grouped = true
    return done(Number(digits.replaceAll(used, '')))
  }
  const part = Number(digits.replace(used, '.'))
  if (!double.test(digits)) return done(part)
  const whole = Number(digits.replace(used, ''))
  if (mark === used) {
    out.other = whole * sign
    return done(part)
  }
  out.other = part * sign
  out.grouped = true
  return done(whole)
}

/** What the signs of one number tell. In `1,200.5` both are clear, and in `1.200` the sign can be one or the other. */
export interface Signs {
  sign?: Mark
  thousands?: Mark
  decimals?: Mark
  /** How many digits stand behind the last sign. */
  digits?: number
  /** True for a number such as `1234.5`. Its writer puts no sign between the thousands. */
  bare?: boolean
}
export function signsOf(text: string): Signs {
  const found = /(?:^|[^\d.,])(\d[\d.,]*)(?![\d.,])/.exec(text)?.[1].replace(/[.,]$/, '')
  if (!found || !/[.,]/.test(found)) return {}
  const [point, comma] = [found.lastIndexOf('.'), found.lastIndexOf(',')]
  const sign = point > comma ? '.' : ','
  const digits = found.length - Math.max(point, comma) - 1
  if (point >= 0 && comma >= 0) return { sign, decimals: sign, thousands: sign === '.' ? ',' : '.', digits }
  // `1.200.000` has points between the thousands.
  if (found.split(sign).length > 2)
    return /^\d{1,3}([.,]\d{3})+$/.test(found) ? { sign, thousands: sign, digits } : {}
  if (double.test(found)) return { sign, digits }
  return { sign, decimals: sign, digits, ...(found.length - digits > 4 ? { bare: true } : {}) }
}

/** The sign before the decimals, when all clear numbers have the same one. */
export function markOf(list: readonly Signs[]): Mark | undefined {
  const marks = new Set(
    list.flatMap((s) => s.decimals ?? (s.thousands ? (s.thousands === '.' ? ',' : '.') : [])),
  )
  return marks.size === 1 ? [...marks][0] : undefined
}
export const markOfTexts = (texts: readonly string[]) => markOf(texts.map(signsOf))

/** Words for a cell that a person did not fill yet. */
const empty =
  /^(not (?:yet |)(?:applicable|assessed|known|rated|scored|set|defined|relevant|decided)|unrated|unscored|to be (?:defined|decided|confirmed|assessed)|na|n\.a|pending|open|missing|ukendt|mangler|ikke (?:vurderet|relevant|kendt)|unbekannt|offen|k\.? ?a\.?|keine angabe|nicht bewertet|x\.x|#+)$/i
export const isEmpty = (text: string) => blank.test(text) || empty.test(text)

export const median = (list: readonly number[]) => {
  const sorted = [...list].sort((a, b) => a - b)
  return sorted[sorted.length >> 1]
}

/** Two groups of numbers in one column, when one of them is written in another unit. */
export interface Split {
  /** The numbers of `large` are this many times too large: 1000 or 1000000. */
  factor: number
  large: number[]
  small: number[]
}

/**
 * Find the numbers that are about a thousand or a million times larger than the others. `sure` has the numbers with
 * their own unit, so they are in the correct group. The result has positions in `list`.
 */
export function splitOf(list: readonly number[], sure: readonly number[]): Split | undefined {
  const at = list.flatMap((v, i) => (v ? [{ i, v: Math.abs(v) }] : [])).sort((a, b) => a.v - b.v)
  const known = sure.filter(Boolean).map(Math.abs)
  if (at.length + known.length < 5) return undefined
  const fits = (small: number[], large: number[]) => {
    const ratio = median(large) / median(small)
    const factor = [1e3, 1e6].find((f) => Math.abs(Math.log10(ratio / f)) < 0.8)
    if (!factor) return undefined
    const [low, high] = [Math.min(...small), small.reduce((a, b) => Math.max(a, b))]
    const inside = large.filter((v) => v / factor >= low / 30 && v / factor <= high * 30).length
    return inside >= large.length * 0.9 ? factor : undefined
  }
  // All numbers without a unit can be in the wrong one.
  if (known.length) {
    const factor = at.length
      ? fits(
          known,
          at.map((a) => a.v),
        )
      : undefined
    if (factor) return { factor, large: at.map((a) => a.i), small: [] }
    // `0.6` and `1.9` beside `€1.9M`, `€0.6M` and `€2.2M` are in millions too.
    const less =
      at.length && known.length > 2
        ? fits(
            at.map((a) => a.v),
            known,
          )
        : undefined
    if (less) return { factor: less, large: [], small: at.map((a) => a.i) }
  }
  let best = { j: -1, gap: 10 }
  for (let j = 0; j + 1 < at.length; j++) {
    const gap = at[j + 1].v / at[j].v
    if (gap >= best.gap) best = { j, gap }
  }
  if (best.j < 0) return undefined
  const [small, large] = [at.slice(0, best.j + 1), at.slice(best.j + 1)]
  const factor = fits(
    [...small.map((a) => a.v), ...known],
    large.map((a) => a.v),
  )
  return factor && small.length + known.length >= 2
    ? { factor, large: large.map((a) => a.i), small: small.map((a) => a.i) }
    : undefined
}
