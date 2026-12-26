import { plain, put } from '../model/words.js'
import type { Table } from './grid.js'
import { many } from './questions.js'
import type { Questions } from './questions.js'

/** The last place in a list that passes a test, or -1. */
export const lastAt = <T>(list: readonly T[], test: (value: T) => boolean) => {
  let i = list.length - 1
  while (i >= 0 && !test(list[i])) i--
  return i
}

/**
 * In a file with a row for each group, a person can give a group another name or place in its own row only. The rows
 * below it still have the old one. Without this, the group is empty, and a new group without an ID has the rows.
 */
export function strayGroups(
  table: Table,
  columns: readonly number[],
  id: number,
  ask: Questions,
  sheet: string | undefined,
) {
  const { lines } = table
  const depth = lines.map(({ cells }) => lastAt(columns, (x) => !!cells[x]))
  const paths = lines.map(({ cells }) => columns.map((x) => cells[x]))
  const key = (path: readonly string[], d: number) => plain(path.slice(0, d + 1).join('\n'))
  /** The row of the group, and the rows below it. */
  const found: { own: number; below: number[]; d: number }[] = []
  const alone: { name: string; row: number }[] = []
  let groups = 0
  for (let d = 0; d < columns.length - 1; d++) {
    const own = new Set<string>()
    const below = new Map<string, number[]>()
    lines.forEach((_, i) => {
      if (depth[i] === d) own.add(key(paths[i], d))
      else if (depth[i] > d && paths[i][d]) put(below, key(paths[i], d), i)
    })
    groups += below.size
    for (const [name, rows] of below) {
      if (own.has(name)) continue
      const at = rows[0] - 1
      if (at >= 0 && depth[at] === d && lines[at].cells[id] && !below.has(key(paths[at], d))) {
        found.push({ own: at, below: rows, d })
        for (const i of rows) paths[i].splice(0, d + 1, ...paths[at].slice(0, d + 1))
      } else alone.push({ name: paths[rows[0]][d], row: lines[rows[0]].row + 1 })
    }
  }
  if (found.length + alone.length > groups * 0.2) return
  const place = (i: number, d: number) => {
    const { cells } = lines[i]
    return columns
      .slice(0, d + 1)
      .map((x) => cells[x])
      .filter(Boolean)
      .join(' / ')
  }
  if (found.length) {
    const chosen = ask.add(
      {
        id: 'tree:stray',
        sheet,
        weight: 'ask',
        text: `${many(found.length, 'group has', 'groups have')} another name or place in ${found.length === 1 ? 'its' : 'their'} own row than in the rows below`,
        examples: found.slice(0, 5).map((f) => ({
          from: place(f.below[0], f.d),
          to: place(f.own, f.d),
          where: 'Row ' + (lines[f.own].row + 1),
        })),
        count: found.length,
        choices: [
          { id: 'own', label: 'Use the row of the group' },
          { id: 'below', label: 'Use the rows below the group' },
        ],
      },
      'own',
    )
    if (chosen === 'own')
      lines.forEach(({ cells }, i) => columns.forEach((x, k) => k < depth[i] && (cells[x] = paths[i][k])))
    else
      for (const f of found)
        for (const x of columns.slice(0, f.d + 1)) lines[f.own].cells[x] = lines[f.below[0]].cells[x]
  }
  if (alone.length)
    ask.add(
      {
        id: 'tree:alone',
        sheet,
        weight: 'tell',
        text: `${many(alone.length, 'group has', 'groups have')} no row of ${alone.length === 1 ? 'its' : 'their'} own, so ${alone.length === 1 ? 'it is' : 'they are'} new in the map. The other groups have one`,
        examples: alone.slice(0, 5).map((a) => ({ from: a.name, where: 'Row ' + a.row })),
        count: alone.length,
        choices: [{ id: 'new', label: 'Make the group' }],
      },
      'new',
    )
}
