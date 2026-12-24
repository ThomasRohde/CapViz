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
/** The chips of a domain that have no room for a name. They stand close together, with their number. */
export interface Rest {
  domain: Node
  nodes: Node[]
  box: Box
}
export interface Layout {
  areas: Area[]
  chips: Chip[]
  /** Empty when each capability has a chip with room for its name. */
  rest: Rest[]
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

/** A domain with its capabilities, the best place for AI first. */
export interface Part {
  node: Node
  leaves: Node[]
  /** The number of capabilities where AI can do much. They need a name more than the others. */
  much: number
  /** The width that the area needs for the name of the domain. */
  title: number
}
interface Side {
  areas: (Part & { columns: number })[]
  columns: number
}

const sideOf = (areas: Side['areas']): Side => ({ areas, columns: sum(areas.map((a) => a.columns)) })

/** Put the domains above and below the processor, in order, with almost the same number of columns. */
function divide(parts: readonly Part[], rows: number): [Side, Side] {
  const all = parts.map((p) => ({ ...p, columns: Math.ceil(p.leaves.length / rows) }))
  let best: [Side, Side] | undefined
  for (let i = 1; i < Math.max(2, all.length); i++) {
    const pair: [Side, Side] = [sideOf(all.slice(0, i)), sideOf(all.slice(i))]
    const most = (p: [Side, Side]) => Math.max(p[0].columns, p[1].columns)
    if (!best || most(pair) < most(best)) best = pair
  }
  return best!
}

/**
 * The same when there is no room for all: both sides have this number of columns. The next column goes
 * to the domain that has the most capabilities without a place, where the ones with much work count more.
 */
function choose(
  parts: readonly Part[],
  rows: number,
  columns: number,
  /** The least number of columns, which gives room for the name of the domain. */
  least: number,
): [Side, Side] {
  const half = Math.ceil(parts.length / 2)
  return [parts.slice(0, half), parts.slice(half)].map((own) => {
    const areas = own.map((p) => ({ ...p, columns: least }))
    const need = (a: (typeof areas)[number]) =>
      a.leaves.length <= a.columns * rows ? 0 : (a.much + a.leaves.length * 0.3) / a.columns
    for (let i = areas.length * least; i < columns; i++) {
      const [next] = [...areas].sort((a, b) => need(b) - need(a))
      if (next && need(next) > 0) next.columns++
    }
    return sideOf(areas)
  }) as [Side, Side]
}

/** How close the traces are, and how much space is round a chip. */
interface Style {
  shared: boolean
  pitch: number
  stub: number
  margin: number
}

/**
 * The processor is in the middle. Each chip has its own trace to it. The order of the traces is such that
 * none crosses another one: the inner columns leave first, and the chips near the processor leave first
 * in each column. When the names of a large model have no room, only the best chips of each domain get a
 * trace, and the others stand close together at the edge.
 */
export function plan(
  width: number,
  height: number,
  parts: readonly Part[],
  title: number,
  foot: number,
  /** The part of the names that fits on a chip of this size, from 0 to 1. */
  names: (nodes: readonly Node[], width: number, height: number) => number,
): Layout {
  const count = sum(parts.map((p) => p.leaves.length))
  const every = parts.flatMap((p) => p.leaves)
  // In a small space, each part of the board is smaller, so that the chips keep room for their names.
  const small = width < 1000
  const core = {
    width: clamp(width * 0.3, 200, 430),
    height: clamp(height * (count < 20 ? 0.32 : 0.2), 82, count < 20 ? 260 : 176),
  }
  const wide: Style = {
    shared: count > 130 || width * height < 520000,
    pitch: small ? 4 : 5,
    stub: small ? 10 : 15,
    margin: small ? 5 : 8,
  }
  if (!wide.shared) wide.pitch = clamp(Math.min(width, height) / 220, 2.8, 3.9)
  /** The free space between the chips and the processor. */
  const room = small ? 10 : 15
  /** The space between two chips of a column. */
  const gapOf = (row: number, style: Style) =>
    Math.min(8.5, row * (small || style.pitch < wide.pitch ? 0.2 : 0.24))
  /** The distance from the corner of the processor to its first pin. */
  const first = small ? 7 : 12
  const wayOf = (rows: number, s: Style) => (s.shared ? 1 : rows) * s.pitch + s.stub + (small ? 4 : 8)
  /** The traces that run from one side of the processor to one side of the board. */
  const lanes = (side: Side, rows: number, s: Style) => {
    const w = width / Math.max(1, side.columns)
    const outer = Math.ceil((width - core.width) / 2 / w)
    return outer * (s.shared ? 1 : rows)
  }
  /** The size of the processor and of the chips. `strip` is the space for the chips without a name. */
  const measure = (rows: number, [a, b]: [Side, Side], style: Style, strip: number) => {
    const free = height < 560 ? 46 : 58
    const band = Math.max(
      core.height,
      (lanes(a, rows, style) + lanes(b, rows, style)) * style.pitch +
        (small ? 14 : 24) +
        (width > 800 ? free : 40),
    )
    const w = Math.min(190, width / Math.max(a.columns, b.columns) - wayOf(rows, style) - style.margin)
    const row = ((height - band - 2 * room) / 2 - title - foot / 2 - strip) / rows
    const h = Math.min(66, row - gapOf(row, style))
    return { rows, a, b, band, style, strip, w, h, size: Math.min(w / 2.35, h, 60) }
  }
  const all = (style: Style) =>
    range(16).map((i) => {
      const pair = divide(parts, i + 1)
      const m = measure(i + 1, pair, style, 0)
      // Few empty places give a calm board and wide areas.
      const full = count / (m.rows * (m.a.columns + m.b.columns))
      const part = m.size < 8 ? 0 : names(every, m.w, m.h)
      return { ...m, part, score: m.size < 8 ? m.size / 100 : part + m.size / 90 + 0.9 * full }
    })
  type Try = ReturnType<typeof all>[number]
  const top = (tries: readonly Try[]): Try | undefined =>
    [...tries].sort((p, q) => q.score - p.score || p.rows - q.rows)[0]
  /** Does each area have room for the name of its domain? */
  const titled = (x: Pick<Try, 'a' | 'b'>) =>
    [x.a, x.b].every((s) => s.areas.every((q) => (q.columns * width) / s.columns >= q.title))
  /** The best chips only. The score is the number of names that a reader gets. */
  const some = (style: Style): Try[] =>
    range(6).flatMap((i) =>
      range(20).map((k) => {
        const rows = i + 3
        const columns = Math.ceil(parts.length / 2) + (k >> 1)
        const pair = choose(parts, rows, columns, 1 + (k % 2))
        const m = measure(rows, pair, style, clamp(height * 0.055, 20, 54))
        const best = [...m.a.areas, ...m.b.areas].flatMap((x) => x.leaves.slice(0, x.columns * rows))
        const part = m.size < 14 ? 0 : names(best, m.w, m.h)
        const score = best.length * (2.5 * part - 1.5) * (0.35 + m.size / 40)
        return { ...m, part, score: titled(m) ? score : score * 0.6 }
      }),
    )
  let best = top(all(wide))!
  // Flat chips have small names. When the traces stand closer together, or when a column has one trace,
  // more chips can be in one row.
  const close = { pitch: 2.6, stub: 10, margin: small ? 5 : 8 }
  const styles: Style[] = [
    { ...close, shared: false },
    { ...close, pitch: 4, shared: true },
  ]
  if (!wide.shared && (best.part < 0.95 || best.size < 24)) {
    const other = top(
      styles
        .flatMap((x) => all(x))
        .filter((x) => x.size >= 24 && x.part > 0.9 && titled(x))
        // A trace for each chip tells more, so it can cost a little of the size.
        .map((x) => ({ ...x, score: x.score + 2 * x.part + (x.style.shared ? 0 : 0.08) })),
    )
    if (other) best = other
  }
  // With very many domains no chip has room for a name, and then each one is on the board again.
  if (best.part < 0.75) best = top(styles.flatMap((x) => some(x)).filter((x) => x.part > 0.3)) ?? best
  const { rows, a, b, band, strip } = best
  const { style } = best
  const { shared, pitch, stub, margin } = style
  const way = wayOf(rows, style)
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
    rest: Rest[] = [],
    pins: Layout['pins'] = []
  const used = { left: [0, 0], right: [0, 0] }
  ;[a, b].forEach((side, s) => {
    const above = s === 0
    const w = width / Math.max(1, side.columns)
    const edge = above ? processor.y - room : processor.y + band + room
    const high = (above ? edge : height - foot - edge) - title - strip
    const row = Math.min(high / rows, 190)
    const chipH = row - gapOf(row, style)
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
          y: above ? edge - title - strip - rows * row : edge,
          width: part.columns * w,
          height: rows * row + title + strip,
        },
      })
      if (strip) {
        const nodes = part.leaves.slice(part.columns * rows)
        const box = {
          x: k * w + 16,
          y: above ? edge - rows * row - strip : edge + rows * row + 4,
          width: part.columns * w - 32,
          height: strip - 4,
        }
        if (nodes.length) rest.push({ domain: part.node, nodes, box })
      }
      const heap: Node[][] = range(part.columns).map(() => [])
      part.leaves.slice(0, part.columns * rows).forEach((l, i) => heap[i % part.columns].push(l))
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
    rest,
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
