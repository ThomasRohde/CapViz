import type { Box } from '../scene/geometry.js'
import type { TextTools } from '../scene/text.js'

/** Lines of text and their place. */
export interface Written {
  lines: string[]
  size: number
  leading: number
  box: Box
  /** The part of the name that a snake or a ladder covers. 0 is good. */
  hidden: number
}

/** How much of a box the snakes and the ladders cover. */
export type Covered = (x: number, y: number, width: number, height: number) => number

export interface Pen {
  text: TextTools
  max: number
  min: number
  weight: number
}

/** Different ways to break a name in lines, from one long line to some short ones. */
function shapes(name: string, size: number, room: Box, pen: Pen) {
  const seen = new Set<string>()
  return [1, 0.82, 0.68, 0.55, 0.42].flatMap((part) => {
    const lines = pen.text.wrap(name, size, room.width * part, pen.weight)
    const key = lines.join('|')
    const widths = lines.map((l) => pen.text.width(l, size, pen.weight))
    const height = lines.length * size * 1.05
    if (seen.has(key) || lines.length > 4 || height > room.height + 0.1) return []
    seen.add(key)
    return Math.max(...widths) <= room.width ? [{ lines, widths, height }] : []
  })
}

/**
 * Write a name where a square is free. The size, the breaks and the place of the lines can all change, so
 * that a ladder beside the name does not go through it. `low` names stand at the lower side.
 */
export function write(name: string, room: Box, pen: Pen, covered: Covered, low = false): Written {
  const busy = covered(room.x, room.y, room.width, room.height) > 0
  let best = Infinity,
    kept: Written | undefined
  for (let size = pen.max; size >= pen.min - 1e-6; size -= busy ? 0.75 : 0.5) {
    const small = (pen.max - size) * 0.42
    if (small >= best) break
    for (const { lines, widths, height } of shapes(name, size, room, pen)) {
      const width = Math.max(...widths)
      const free = [room.width - width, Math.max(0, room.height - height)]
      const across = busy ? Math.max(1, Math.ceil(free[0] / 5)) : 1,
        down = busy ? Math.max(1, Math.ceil(free[1] / 5)) : 1
      for (let j = 0; j <= (busy ? down : 0); j++)
        for (let i = 0; i <= (busy ? across : 0); i++) {
          const v = j / down,
            u = i / across
          let cost = small + 0.13 * (lines.length - 1) + 0.6 * u + 0.45 * v
          if (cost >= best) continue
          const x = room.x + free[0] * u,
            y = room.y + free[1] * (low ? 1 - v : v)
          let hidden = 0
          if (busy)
            for (let k = 0; k < lines.length; k++)
              hidden += covered(x - 1, y + k * size * 1.05 + size * 0.1, widths[k] + 2, size * 0.8)
          cost += hidden * 0.35
          if (cost < best) {
            best = cost
            kept = { lines, size, leading: size * 1.05, box: { x, y, width, height }, hidden }
          }
        }
      // Without a snake or a ladder, the first way is the best one.
      if (!busy) return kept!
    }
  }
  if (kept) return kept
  const f = pen.text.place(name, {
    ...pen,
    width: room.width,
    height: room.height,
    lines: 4,
    leading: 1.05,
  })
  const y = low ? room.y + room.height - f.height : room.y
  return {
    lines: f.lines,
    size: f.size,
    leading: f.leading,
    box: { x: room.x, y, width: f.width, height: f.height },
    hidden: covered(room.x, y, f.width, f.height),
  }
}
