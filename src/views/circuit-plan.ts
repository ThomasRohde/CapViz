import type { Node } from '../model/types.js'
import { clamp, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'

/** One domain on the board: some columns of chips, above or below the processor. */
export interface Area {
  node: Node
  box: Box
  above: boolean
}
export interface Chip {
  node: Node
  box: Box
  /** The trace from the processor to the chip. */
  trace: Point[]
  /** The side of the chip where the trace comes in: -1 is the left side. */
  side: -1 | 1
}
export interface Layout {
  areas: Area[]
  chips: Chip[]
  processor: Box
  /** Where the pins of the processor are, and to which side they point. */
  pins: { at: Point; way: Point }[]
  /** The free space in the middle, left and right of the processor. */
  left: Box
  right: Box
  /** Places in a column that have no chip. */
  gaps: Box[]
  /** The distance from one trace to the next. */
  pitch: number
  /** True when all chips in a column share one trace, because there are too many for one each. */
  shared: boolean
  /** The distance from a chip to the open end of its switch. */
  reach: number
}

interface Side {
  areas: { node: Node; leaves: Node[]; columns: number }[]
  columns: number
}

/** Put the domains above and below the processor, in order, with almost the same number of columns. */
function divide(parts: readonly { node: Node; leaves: Node[] }[], rows: number): [Side, Side] {
  const all = parts.map((p) => ({ ...p, columns: Math.ceil(p.leaves.length / rows) }))
  let best: [Side, Side] | undefined
  for (let i = 1; i < Math.max(2, all.length); i++) {
    const make = (areas: typeof all): Side => ({ areas, columns: sum(areas.map((a) => a.columns)) })
    const pair: [Side, Side] = [make(all.slice(0, i)), make(all.slice(i))]
    const most = (p: [Side, Side]) => Math.max(p[0].columns, p[1].columns)
    if (!best || most(pair) < most(best)) best = pair
  }
  return best!
}

/**
 * The processor is in the middle. Each chip has its own trace to it. The order of the traces is such that
 * none crosses another one: the inner columns leave first, and the chips near the processor leave first
 * in each column.
 */
export function plan(
  width: number,
  height: number,
  parts: readonly { node: Node; leaves: Node[] }[],
  title: number,
  foot: number,
  /** The part of the names that fits on a chip of this size, from 0 to 1. */
  names: (width: number, height: number) => number,
): Layout {
  const count = sum(parts.map((p) => p.leaves.length))
  const shared = count > 130 || width * height < 520000
  // In a small space, each part of the board is smaller, so that the chips keep room for their names.
  const small = width < 1000
  const stub = small ? 10 : 15
  const core = {
    width: clamp(width * 0.3, 200, 430),
    height: clamp(height * (count < 20 ? 0.32 : 0.2), 82, count < 20 ? 260 : 176),
  }
  const pitch = shared ? (small ? 4 : 5) : clamp(Math.min(width, height) / 220, 2.8, 3.9)
  /** The free space at the other side of a chip, and between the chips and the processor. */
  const margin = small ? 5 : 8,
    room = small ? 10 : 15
  /** The space between two chips of a column. */
  const gapOf = (row: number) => Math.min(8.5, row * (small ? 0.2 : 0.24))
  /** The distance from the corner of the processor to its first pin. */
  const first = small ? 7 : 12
  const wayOf = (rows: number) => (shared ? 1 : rows) * pitch + stub + (small ? 4 : 8)
  /** The traces that run from one side of the processor to one side of the board. */
  const lanes = (side: Side, rows: number) => {
    const w = width / Math.max(1, side.columns)
    const outer = Math.ceil((width - core.width) / 2 / w)
    return outer * (shared ? 1 : rows)
  }
  const tries = range(16).map((i) => {
    const rows = i + 1
    const [a, b] = divide(parts, rows)
    const columns = Math.max(a.columns, b.columns)
    const free = height < 560 ? 46 : 58
    const band = Math.max(
      core.height,
      (lanes(a, rows) + lanes(b, rows)) * pitch + (small ? 14 : 24) + (width > 800 ? free : 40),
    )
    const w = Math.min(190, width / columns - wayOf(rows) - margin)
    const row = ((height - band - 2 * room) / 2 - title - foot / 2) / rows
    const h = Math.min(66, row - gapOf(row))
    // Few empty places give a calm board and wide areas.
    const full = count / (rows * (a.columns + b.columns))
    const size = Math.min(w / 2.35, h, 60)
    return { rows, a, b, band, score: size < 8 ? size / 100 : names(w, h) + size / 90 + 0.9 * full }
  })
  const { rows, a, b, band } = tries.sort((p, q) => q.score - p.score || p.rows - q.rows)[0]
  const middle = (height - foot) / 2
  const processor: Box = {
    x: (width - core.width) / 2,
    y: middle - band / 2,
    width: core.width,
    height: band,
  }
  const areas: Area[] = [],
    chips: Chip[] = [],
    gaps: Box[] = [],
    pins: Layout['pins'] = []
  const used = { left: [0, 0], right: [0, 0] }
  ;[a, b].forEach((side, s) => {
    const above = s === 0
    const w = width / Math.max(1, side.columns)
    const way = wayOf(rows)
    const edge = above ? processor.y - room : processor.y + band + room
    const high = (above ? edge : height - foot - edge) - title
    const row = Math.min(high / rows, 190)
    const chipH = row - gapOf(row)
    const chipW = Math.min(w - way - margin, 380)
    // Columns from the middle to the outside, so that the inner ones get the first traces.
    const columns: { x: number; nodes: Node[]; left: boolean }[] = []
    let k = 0
    for (const part of side.areas) {
      areas.push({
        node: part.node,
        above,
        box: {
          x: k * w,
          y: above ? edge - title - rows * row : edge,
          width: part.columns * w,
          height: rows * row + title,
        },
      })
      const heap: Node[][] = range(part.columns).map(() => [])
      part.leaves.forEach((l, i) => heap[i % part.columns].push(l))
      // The best chips are in the row that is nearest to the processor. Columns near the middle fill first.
      for (const nodes of heap) {
        columns.push({ x: k * w, nodes, left: (k + 0.5) * w <= width / 2 })
        k++
      }
    }
    for (const left of [true, false]) {
      const own = columns.filter((q) => q.left === left).sort((p, q) => (left ? q.x - p.x : p.x - q.x))
      let lane = 0
      for (const q of own) {
        const pad = Math.max(0, (w - way - margin - chipW) / 2)
        const x = left ? q.x + pad + way : q.x + w - pad - way - chipW
        const track = (i: number) =>
          left ? x - stub - 2 - (shared ? 0 : i) * pitch : x + chipW + stub + 2 + (shared ? 0 : i) * pitch
        for (let i = q.nodes.length; i < rows; i++)
          gaps.push({
            x,
            y: above ? edge - (i + 1) * row + (row - chipH) / 2 : edge + i * row + (row - chipH) / 2,
            width: chipW,
            height: chipH,
          })
        const direct = q.nodes.every(
          (_, i) => track(i) > processor.x + 8 && track(i) < processor.x + core.width - 8,
        )
        q.nodes.forEach((node, i) => {
          const y = above ? edge - (i + 1) * row + (row - chipH) / 2 : edge + i * row + (row - chipH) / 2
          const cy = y + chipH / 2
          const tx = track(i)
          const door: Point = [left ? x : x + chipW, cy]
          const turn = Math.min(6, chipH * 0.25)
          const back = above ? 1 : -1
          const end: Point[] = [[tx, cy + back * turn], [tx + (left ? turn : -turn), cy], door]
          let start: Point[]
          if (direct) {
            const py = above ? processor.y : processor.y + band
            start = [[tx, py]]
            if (!shared || i === 0) pins.push({ at: [tx, py], way: [0, above ? -1 : 1] })
          } else {
            const at = lane + (shared ? 0 : i)
            const ly = above ? processor.y + first + at * pitch : processor.y + band - first - at * pitch
            const px = left ? processor.x : processor.x + core.width
            const bend = Math.min(20, Math.abs(px - tx) * 0.6)
            start = [
              [px, ly],
              [tx + (left ? bend : -bend), ly],
              [tx, ly - back * bend],
            ]
            if (!shared || i === 0) pins.push({ at: [px, ly], way: [left ? -1 : 1, 0] })
          }
          chips.push({
            node,
            box: { x, y, width: chipW, height: chipH },
            trace: [...start, ...end],
            side: left ? -1 : 1,
          })
        })
        if (!direct) lane += shared ? 1 : q.nodes.length
      }
      used[left ? 'left' : 'right'][s] = lane
    }
  })
  // The signs at the left and the right are at the same height, between all traces.
  const high = processor.y + first + Math.max(used.left[0], used.right[0]) * pitch,
    low = processor.y + band - first - Math.max(used.left[1], used.right[1]) * pitch
  const gap = { y: high, height: Math.max(0, low - high) }
  return {
    areas,
    chips,
    processor,
    pins,
    gaps,
    left: { x: 0, width: processor.x - 16, ...gap },
    right: {
      x: processor.x + core.width + 16,
      width: width - processor.x - core.width - 16,
      ...gap,
    },
    pitch,
    shared,
    reach: small ? 9 : 14,
  }
}
