import type { Issue } from '../model/types.js'
import { visible } from '../model/words.js'
import type { Sheet } from './xlsx.js'

const most = 3
const issue = (where: readonly string[], one: string, many: string): Issue[] =>
  where.length
    ? [
        {
          code: 'unseen-character',
          severity: 'warning',
          message:
            `${where.length} ${where.length === 1 ? one : many} a control character, which no picture can show. ` +
            `CapViz leaves it out: ${where.slice(0, most).join(', ')}` +
            (where.length > most ? ` and ${where.length - most} more` : ''),
        },
      ]
    : []

/** The names in JSON that had a control character. */
export const unseenIn = (names: readonly string[]) => issue(names, 'name has', 'names have')

/** The sheets without the control characters that another system left in a cell, and a warning with the rows. */
export function withoutUnseen(sheets: readonly Sheet[]): { sheets: readonly Sheet[]; issues: Issue[] } {
  const where: string[] = []
  const clean = sheets.map((sheet) => {
    let same = true
    const rows = sheet.rows.map((row, y) =>
      row.map((cell) => {
        const text = visible(cell)
        if (text === cell) return cell
        same = false
        where.push(`${sheets.length > 1 ? `sheet ${sheet.name}, ` : ''}row ${y + 1} (${text.trim()})`)
        return text.trim()
      }),
    )
    return same ? sheet : { ...sheet, rows }
  })
  return { sheets: where.length ? clean : sheets, issues: issue(where, 'cell has', 'cells have') }
}
