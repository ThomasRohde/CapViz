import type { Node } from '../model/types.js'
import { clamp, range } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { exact } from './jigsaw-cut.js'

/** Where each capability is in the puzzle, and where the trays are. */

/** One place in the puzzle: the name of a domain, or a capability. */
export interface Place {
  node: Node
  box: Box
}
export interface Puzzle {
  heads: Place[]
  areas: Place[]
}

/** A name needs an area that is wider than it is high. */
const shape = 1.6
/** More rows than this in one domain make a tall column that nobody reads as an area. */
const mostRows = 9

/** The width of the name of a domain that has only one row. */
const widest = 210

/** The rows of areas in one part of the puzzle: some domains side by side, all with the same height. */
interface Band {
  domains: Node[]
  rows: number
}

const hasHead = (d: Node) => d.children.length > 0
/** A domain takes one cell for each capability, and one for its own name. */
const cells = (d: Node) => (hasHead(d) ? d.leaves.length + 1 : 1)
const wide = (d: Node, rows: number) => Math.ceil(cells(d) / rows)

/**
 * Put the domains into bands from the top to the bottom, in the order of the model. It looks at each number of
 * rows, and takes the one with the largest names: a small area and an area with a bad shape both cost.
 */
function bandsOf(domains: readonly Node[], width: number, height: number): Band[] {
  const count = domains.length
  const total = domains.reduce((a, d) => a + d.leaves.length, 0)
  const ideal = Math.sqrt((width * height) / total / shape)
  const deepest = Math.min(mostRows, Math.max(...domains.map(cells)))
  const sums = range(deepest + 1).map((rows) => {
    const out = [0]
    for (const d of domains) out.push(out[out.length - 1] + (rows ? wide(d, rows) : 0))
    return out
  })
  const leaves = [0]
  for (const d of domains) leaves.push(leaves[leaves.length - 1] + d.leaves.length)
  const likely = Math.sqrt((total * shape * height) / width)
  // For very many domains, all bands have one row and almost the same number of cells.
  if (count > 300) {
    const bands = range(Math.max(1, Math.round(likely))).map((): Band => ({ domains: [], rows: 1 }))
    const long = sums[1][count] / bands.length
    domains.forEach((d, i) => bands[Math.floor((sums[1][i] + 0.5) / long)].domains.push(d))
    return bands.filter((b) => b.domains.length)
  }
  let best: { cost: number; bands: Band[] } | undefined
  for (let rows = 1; rows <= clamp(Math.ceil(likely * 2), 3, 26); rows++) {
    const high = height / rows
    // The least cost of the first `i` domains in `t` rows, and the band that ends there.
    const cost = range(count + 1).map(() => new Array<number>(rows + 1).fill(Infinity))
    const from = range(count + 1).map(() => new Array<[number, number]>(rows + 1))
    cost[0][0] = 0
    for (let i = 1; i <= count; i++)
      for (let j = Math.max(0, i - 40); j < i; j++)
        for (let b = 1; b <= Math.min(deepest, rows); b++) {
          const w = width / (sums[b][i] - sums[b][j])
          const own = (leaves[i] - leaves[j]) * (ideal / Math.min(w / shape, high)) ** 2
          for (let t = b; t <= rows; t++) {
            const sum = cost[j][t - b] + own
            if (sum >= cost[i][t] - 1e-9) continue
            cost[i][t] = sum
            from[i][t] = [j, b]
          }
        }
    if (cost[count][rows] >= (best?.cost ?? Infinity) - 1e-9) continue
    const bands: Band[] = []
    for (let i = count, t = rows; i > 0; ) {
      const [j, b] = from[i][t]
      bands.unshift({ domains: domains.slice(j, i), rows: b })
      i = j
      t -= b
    }
    best = { cost: cost[count][rows], bands }
  }
  return best!.bands
}

/** Divide a list into rows of almost the same length. The first rows are the longer ones. */
function even(count: number, rows: number) {
  const out: number[] = []
  for (let i = 0, left = count; i < rows; i++) {
    const n = Math.ceil(left / (rows - i))
    out.push(n)
    left -= n
  }
  return out.filter(Boolean)
}

/** Boxes in rows, from the left. Each row fills the full width. */
export function rowsIn(box: Box, counts: readonly number[]): Box[] {
  return counts.flatMap((n, r) => {
    const y = exact(box.y + (box.height * r) / counts.length),
      y1 = exact(box.y + (box.height * (r + 1)) / counts.length)
    return range(n).map((i) => {
      const x = exact(box.x + (box.width * i) / n),
        x1 = exact(box.x + (box.width * (i + 1)) / n)
      return { x, y, width: exact(x1 - x), height: exact(y1 - y) }
    })
  })
}

/** One domain: its name in the first cell, and then its capabilities in the order of the model. */
function fill(d: Node, box: Box, across: number, rows: number, puzzle: Puzzle) {
  if (!hasHead(d)) {
    puzzle.areas.push({ node: d, box })
    return
  }
  const free = across * rows - d.leaves.length
  const step = box.height / rows
  const at = (from: number, count: number): Box => {
    const y = exact(box.y + from * step)
    return { ...box, y, height: exact(exact(box.y + (from + count) * step) - y) }
  }
  const full = Math.floor(free / across)
  const first = full ? 0 : across - free
  if (full) puzzle.heads.push({ node: d, box: at(0, full) })
  else {
    // The name takes all cells of the first row that no capability needs.
    const row = at(0, 1)
    const share = (box.width * free) / across
    // In a domain with one row, no column asks for a wide name.
    const x = exact(box.x + (rows > 1 ? share : Math.min(share, Math.max(widest, box.width * 0.12))))
    puzzle.heads.push({ node: d, box: { ...row, width: exact(x - box.x) } })
    const rest = { ...row, x, width: exact(exact(box.x + box.width) - x) }
    rowsIn(rest, [first]).forEach((b, i) => puzzle.areas.push({ node: d.leaves[i], box: b }))
  }
  const above = full || 1
  if (rows > above) {
    const others = d.leaves.slice(first)
    rowsIn(at(above, rows - above), even(others.length, rows - above)).forEach((b, i) =>
      puzzle.areas.push({ node: others[i], box: b }),
    )
  }
}

export function puzzleOf(domains: readonly Node[], box: Box): Puzzle {
  const bands = bandsOf(domains, box.width, box.height)
  const rows = bands.reduce((a, b) => a + b.rows, 0)
  const puzzle: Puzzle = { heads: [], areas: [] }
  let row = 0
  for (const band of bands) {
    const y = exact(box.y + (box.height * row) / rows)
    row += band.rows
    const height = exact(exact(box.y + (box.height * row) / rows) - y)
    const total = band.domains.reduce((a, d) => a + wide(d, band.rows), 0)
    let column = 0
    for (const d of band.domains) {
      const across = wide(d, band.rows)
      const x = exact(box.x + (box.width * column) / total)
      column += across
      const width = exact(exact(box.x + (box.width * column) / total) - x)
      fill(d, { x, y, width, height }, across, band.rows, puzzle)
    }
  }
  return puzzle
}

/** The number of pieces in each row, so that `count` pieces in a box are almost square. */
export function grid(count: number, box: { width: number; height: number }): number[] {
  let best: { cost: number; rows: number } | undefined
  for (let rows = 1; rows <= count; rows++) {
    const across = count / rows
    const ratio = Math.abs(Math.log(box.width / Math.ceil(across) / (box.height / rows)))
    // A last row with few pieces has very wide ones.
    const cost = ratio + (Math.ceil(across) - Math.floor(across)) * (0.4 / Math.max(1, Math.floor(across)))
    if (!best || cost < best.cost) best = { cost, rows }
  }
  return even(count, best?.rows ?? 1)
}
