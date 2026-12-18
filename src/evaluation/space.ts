import type { Bounds } from '../core/types.js'
import { right, bottom } from './check.js'
export interface Space {
  free: number
  components: number
  fragmentation: number
  largest: Bounds
}
/** Whitespace after assigning half the gutter to each adjacent rectangle.
 * Coordinate compression preserves fractional offsets and thin gaps. A
 * histogram over the free cells finds the largest empty axis-aligned box.
 * Connected components distinguish large connected voids from loose crumbs. */
export function whitespace(box: Bounds, items: Bounds[], gap: number): Space {
  const half = gap / 2
  const blocks = items.map((p) => [
    Math.max(box.x, p.x - half),
    Math.max(box.y, p.y - half),
    Math.min(right(box), right(p) + half),
    Math.min(bottom(box), bottom(p) + half),
  ])
  const unique = (ns: number[]) => [...new Set(ns)].sort((a, b) => a - b)
  const xs = unique([box.x, right(box), ...blocks.flatMap((r) => [r[0], r[2]])])
  const ys = unique([box.y, bottom(box), ...blocks.flatMap((r) => [r[1], r[3]])])
  const cols = xs.length - 1,
    rows = ys.length - 1
  const xAt = new Map(xs.map((x, i) => [x, i])),
    yAt = new Map(ys.map((y, i) => [y, i]))
  const cells = new Uint8Array(cols * rows)
  for (const [x, y, r, b] of blocks) {
    const first = xAt.get(x)!,
      last = xAt.get(r)!
    for (let j = yAt.get(y)!; j < yAt.get(b)!; j++) cells.fill(1, j * cols + first, j * cols + last)
  }
  const heights = new Float64Array(cols + 1)
  let largest = { x: box.x, y: box.y, width: 0, height: 0 },
    free = 0
  for (let j = 0; j < rows; j++) {
    const stack: number[] = []
    for (let i = 0; i <= cols; i++) {
      if (i < cols) heights[i] = cells[j * cols + i] ? 0 : heights[i] + ys[j + 1] - ys[j]
      while (stack.length && heights[stack[stack.length - 1]] > heights[i]) {
        const h = heights[stack.pop()!]
        const x = xs[(stack.at(-1) ?? -1) + 1],
          w = xs[i] - x
        if (h * w > largest.width * largest.height) largest = { x, y: ys[j + 1] - h, width: w, height: h }
      }
      stack.push(i)
    }
  }
  let components = 0,
    biggest = 0
  for (let index = 0; index < cells.length; index++) {
    if (cells[index]) continue
    let size = 0
    const queue = [index]
    cells[index] = 1
    components++
    while (queue.length) {
      const k = queue.pop()!,
        i = k % cols,
        j = Math.floor(k / cols)
      size += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j])
      for (const next of [i ? k - 1 : -1, i + 1 < cols ? k + 1 : -1, k - cols, k + cols]) {
        if (next >= 0 && next < cells.length && !cells[next]) {
          cells[next] = 1
          queue.push(next)
        }
      }
    }
    free += size
    biggest = Math.max(biggest, size)
  }
  return { free, components, fragmentation: free ? 1 - biggest / free : 0, largest }
}
