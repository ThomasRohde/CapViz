/** A date in a cell: `2025-09-23`, or only a month such as `2025-09`. */
export interface Moment {
  /** The first day or month that the text can mean. */
  start: string
  /** The last month of a quarter, a half year or a year. */
  end?: string
  /** The day and the month can also be the other way round: `03/04/2025`. */
  other?: string
}

const months: readonly RegExp[] = [
  /^(jan|januar|january|januari|janvier)$/,
  /^(feb|februar|february|februari|février)$/,
  /^(mar|mär|mrz|marts|march|märz|mars)$/,
  /^(apr|april|avril)$/,
  /^(may|maj|mai)$/,
  /^(jun|juni|june|juin)$/,
  /^(jul|juli|july|juillet)$/,
  /^(aug|august|augusti|août)$/,
  /^(sep|sept|september|septembre)$/,
  /^(oct|okt|october|oktober|octobre)$/,
  /^(nov|november|novembre)$/,
  /^(dec|dez|december|dezember|décembre)$/,
]
const monthOf = (word: string) => months.findIndex((m) => m.test(word.toLowerCase())) + 1
const two = (n: number) => String(n).padStart(2, '0')
const yearOf = (text: string) => (text.length === 2 ? 2000 + Number(text) : Number(text))
const fine = (y: number) => y >= 1900 && y < 2200

function day(y: number, m: number, d: number): string | undefined {
  const date = new Date(Date.UTC(y, m - 1, d))
  return fine(y) && m >= 1 && m <= 12 && d >= 1 && date.getUTCDate() === d && date.getUTCMonth() === m - 1
    ? `${y}-${two(m)}-${two(d)}`
    : undefined
}
const span = (y: number, from: number, to: number): Moment | undefined =>
  fine(y) ? { start: `${y}-${two(from)}`, end: `${y}-${two(to)}` } : undefined

/** The day comes before the month, or after it. */
export type Order = 'day' | 'month'

/** Read a date as people write it. `years` is true when a number such as `2025` alone is a date too. */
export function momentOf(raw: string, order: Order = 'day', years = false): Moment | undefined {
  const text = raw.trim().replace(/\s+/g, ' ')
  let m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:[T ]\d{1,2}:\d{2}.*)?$/.exec(text)
  if (m) {
    const [y, month] = [Number(m[1]), Number(m[2])]
    const start = m[3] ? day(y, month, Number(m[3])) : day(y, month, 1)?.slice(0, 7)
    return start ? { start } : undefined
  }
  m = /^(\d{1,2})([./-])\s?(\d{1,2})\2\s?(\d{4}|\d{2})(?: \d{1,2}:\d{2}.*)?$/.exec(text)
  if (m) {
    const [a, b, y] = [Number(m[1]), Number(m[3]), yearOf(m[4])]
    const [first, second] = [day(y, b, a), day(y, a, b)]
    const [one, two] = order === 'day' ? [first, second] : [second, first]
    if (!one && !two) return undefined
    return one && two && one !== two ? { start: one, other: two } : { start: (one ?? two)! }
  }
  m = /^(\d{4})[./](\d{1,2})(?:[./](\d{1,2}))?$/.exec(text)
  if (m) {
    const start = m[3]
      ? day(Number(m[1]), Number(m[2]), Number(m[3]))
      : day(Number(m[1]), Number(m[2]), 1)?.slice(0, 7)
    return start ? { start } : undefined
  }
  m = /^(\d{1,2})[./](\d{4})$/.exec(text)
  if (m) {
    const start = day(Number(m[2]), Number(m[1]), 1)?.slice(0, 7)
    return start ? { start } : undefined
  }
  m = /^(?:q|k|kv|kvartal|quarter|quartal)\.? ?([1-4])[ ,./'-]*(\d{4}|\d{2})$/i.exec(text)
  m ??= /^([1-4])\. ?(?:quarter|quartal|kvartal|q|kv)\.? ?(\d{4})$/i.exec(text)
  if (m) return span(yearOf(m[2]), Number(m[1]) * 3 - 2, Number(m[1]) * 3)
  m = /^(\d{4})[ ./-]*(?:q|k|kv)\.? ?([1-4])$/i.exec(text)
  if (m) return span(Number(m[1]), Number(m[2]) * 3 - 2, Number(m[2]) * 3)
  m = /^h([12])[ ./-]*(\d{4})$/i.exec(text)
  if (m) return span(Number(m[2]), Number(m[1]) * 6 - 5, Number(m[1]) * 6)
  m = /^(\d{4})[ ./-]*h([12])$/i.exec(text)
  if (m) return span(Number(m[1]), Number(m[2]) * 6 - 5, Number(m[2]) * 6)
  m =
    /^(?:(\d{1,2})(?:st|nd|rd|th)?\.?[ -])?(\p{L}{3,9})\.?[ ,'’-]*(?:(\d{1,2})(?:st|nd|rd|th)?,? )?(\d{4}|\d{2})$/iu.exec(
      text,
    )
  if (m) {
    const month = monthOf(m[2])
    const d = m[1] ?? m[3]
    if (!month) return undefined
    const start = d ? day(yearOf(m[4]), month, Number(d)) : day(yearOf(m[4]), month, 1)?.slice(0, 7)
    return start ? { start } : undefined
  }
  if (/^(?:fy ?)?(19|20)\d\d$/i.test(text) && years) {
    const y = Number(text.slice(-4))
    return span(y, 1, 12)
  }
  // Excel counts the days from 1900. A date without its format is such a number.
  if (years && /^[345]\d{4}(\.\d+)?$/.test(text)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(text)) * 86400000)
    return { start: date.toISOString().slice(0, 10) }
  }
  return undefined
}
