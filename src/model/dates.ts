/** `2026-01-05`, where the computer is. */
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

/** The first date in a text: `2026-11-30`, or `2026-11` when it has no day. */
function writtenIn(text: string): string | undefined {
  const [, y, m, d] = digits.exec(text) ?? []
  const [, day, month, of] = points.exec(text) ?? lines.exec(text) ?? []
  const [, word, year] = named.exec(text) ?? []
  const parts = y
    ? [y, m, d]
    : of
      ? [of, month, day]
      : word && [
          year,
          months.indexOf(word.slice(0, 3).toLowerCase()) + 1,
          before.exec(text.slice(0, text.search(named)))?.[1],
        ]
  return parts ? parts.flatMap((p) => (p ? [two(+p)] : [])).join('-') : undefined
}

/** The date in the name of a file, such as `Capability map 2026-11.xlsx` or `map_November 2026.csv`. */
export function dateIn(name: string): string | undefined {
  const found = isoDay(writtenIn(name))
  // The file of this month exists before the month ends.
  return found && (found > today() ? today() : found)
}

/** The words that stand before the date of a list. A date without them can be a plan, such as `Target for 2027-06`. */
const about =
  /(?:^|[^\p{L}])(?:version|edition|release|status|state|stand|snapshot|as (?:of|at|per)|(?:data|values|valid) (?:of|from|on|at)|date|dated|export(?:ed)?|(?:last )?(?:updated?|changed?|refresh(?:ed)?))(?!\p{L})/giu
/** The end of a sentence. The points in `30.11.2026` are not one. */
const end = /[.;|](?=\s|$)/

/**
 * The date of the values in the lines above a list: `Version November 2026. Owner: Finance` is `2026-11`. The date must
 * stand near the word that tells what it is. A date that is not there yet is a plan.
 */
export function dateAbove(lines: readonly string[]): string | undefined {
  for (const line of lines)
    for (const { index, 0: word } of line.matchAll(about)) {
      const [near] = line.slice(index + word.length).split(end)
      const found = writtenIn(near.slice(0, 40))
      if (found && isoDay(found) && found <= today()) return found
    }
  return undefined
}
