import { el } from './dom.js'

const two = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`

/** The date of today, where the user is. */
export const today = () => iso(new Date())

/** `2026-11` is the last day of the month. A text that is not a date gives nothing. */
export function isoDay(value: unknown): string | undefined {
  const [, y, m, d] = /^(\d{4})-(\d\d)(?:-(\d\d))?/.exec(String(value ?? '')) ?? []
  if (!y || !m) return
  const date = d ? new Date(+y, +m - 1, +d) : new Date(+y, +m, 0)
  // 31 June does not exist.
  return +m > 0 && +m < 13 && (!d || date.getDate() === +d) ? iso(date) : undefined
}

/** `26 December 2026` */
export const inFull = (value: string) =>
  new Date(value + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const named =
  /(?<![a-z])(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[ _.-]*(20\d\d)(?!\d)/i
const digits = /(?<!\d)(20\d\d)[-_.]?(0[1-9]|1[0-2])(?:[-_.]?(0[1-9]|[12]\d|3[01]))?(?!\d)/
/** `14.11.2026` and `11.2026`: with points, the day stands before the month. */
const points = /(?<![\d.])(?:(\d{1,2})[.])?(0?[1-9]|1[0-2])[.](20\d\d)(?!\d)/
/** `14-11-2026` has only one meaning. `03-04-2026` has two, so it is not a date here. */
const lines = /(?<!\d)(1[3-9]|2\d|3[01])[-_](0?[1-9]|1[0-2])[-_](20\d\d)(?!\d)/
/** The day before the name of a month: `14 November 2026`. */
const before = /(?<!\d)(\d{1,2})(?:st|nd|rd|th)?[ _.-]*$/

/** The date in the name of a file, such as `Capability map 2026-11.xlsx` or `map_November 2026.csv`. */
export function dateIn(name: string): string | undefined {
  const [, y, m, d] = digits.exec(name) ?? []
  const [, day, month, of] = points.exec(name) ?? lines.exec(name) ?? []
  const [, word, year] = named.exec(name) ?? []
  const parts = y
    ? [y, m, d]
    : of
      ? [of, month, day]
      : word && [
          year,
          months.indexOf(word.slice(0, 3).toLowerCase()) + 1,
          before.exec(name.slice(0, name.search(named)))?.[1],
        ]
  const found = parts && isoDay(parts.flatMap((p) => (p ? [two(+p)] : [])).join('-'))
  // The file of this month exists before the month ends.
  return found && (found > today() ? today() : found)
}

/** `Values of 26 December 2026`: from when the values are. The user can change it. */
export function dateField(change: (value: string) => void) {
  const input = el('input', {
    type: 'date',
    // While the user types the year, the first digits already make a date.
    onchange: () => {
      if (!input.value || input.value >= '1900') change(input.value)
    },
  })
  return { input, box: el('label', { class: 'as-of' }, el('span', {}, 'Values of'), input) }
}
