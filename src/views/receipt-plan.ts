import { range, sum } from '../scene/geometry.js'

/**
 * How to put the receipts and the long strip on the counter. All parts of a receipt have one scale, so
 * a line has the same height on each paper and the length of a paper shows the number of its lines.
 */

/** The heights and widths at a scale of 1. */
export const paper = {
  line: 21,
  head: 86,
  total: 46,
  code: 62,
  end: 16,
  narrow: 176,
  wide: 262,
  strip: 182,
  gap: 20,
  /** The printer above the strip. */
  slot: 30,
}
/** The height of the display with the answer, when it has a row for itself. */
export const display = 270
/** The height of a paper with this number of lines. */
export const tall = (lines: number) =>
  paper.head + lines * paper.line + paper.total + paper.code + paper.end

export interface Plan {
  scale: number
  /** The most lines on one receipt. */
  most: number
  columns: number
  rows: number
  /** The width of one receipt. */
  width: number
  /** The width of one place for a receipt. */
  place: number
  /** The left side of the first place. */
  left: number
  /** The strip is below the receipts, and not at the right. */
  below: boolean
  /** The strip goes up and down so many times. */
  folds: number
  /** The width of one part of the strip. */
  strip: number
  /** The box of the strip. */
  box: { x: number; y: number; width: number; height: number }
  /** The number of lines that the strip can show, with the last line for the rest. */
  room: number
}

/** The number of lines in each part of the strip. The first part has the head, the last one the total. */
export function parts(height: number, folds: number, scale: number): number[] {
  const all = height / scale
  const fit = (used: number) => Math.max(0, Math.floor((all - used) / paper.line))
  const foot = paper.total + paper.code + paper.end
  if (folds === 1) return [fit(paper.slot + paper.head + foot)]
  return range(folds).map((i) =>
    i === 0 ? fit(paper.slot + paper.head + 14) : fit(i === folds - 1 ? 16 + foot : 28),
  )
}
const folded = (height: number, folds: number, scale: number) => sum(parts(height, folds, scale))

/** Try the ways to arrange the papers, and take the one that shows the most at the best size. */
export function planOf(
  width: number,
  height: number,
  lines: readonly number[],
  loose: number,
  /** There is something to say in a free place. */
  note: boolean,
  /** The least width of a receipt and of the strip, so that most names have room. */
  least: { receipt: number; strip: number } = { receipt: paper.narrow, strip: paper.strip },
  /** The least scale, when a reader cannot see small letters. */
  floor = width < 1000 ? 0.62 : 0.83,
): Plan | undefined {
  let best: Plan | undefined
  let top = -1
  const items = lines.length
  const longest = Math.max(1, ...lines)
  const limits = [...new Set([longest, 16, 12, 9, 7, 5, 4].filter((n) => n <= longest))]
  for (const most of limits)
    for (const free of note ? [true, false] : [false])
      for (let rows = 1; rows <= 4; rows++) {
        const places = items + (free ? 1 : 0)
        const columns = Math.ceil(places / rows)
        if (rows > places || (columns * rows - places >= columns && rows > 1)) continue
        for (const side of [true, false])
          for (let folds = loose ? 1 : 0; folds <= (loose ? 8 : 0); folds++) {
            // The rows are as high as their longest receipt.
            const inRow = (r: number) =>
              lines.slice(r * columns, (r + 1) * columns).map((n) => Math.min(n, most))
            const high = (r: number) => (inRow(r).length ? tall(Math.max(...inRow(r))) : display) + 8
            const needed = sum(range(rows).map(high)) + (rows - 1) * 14
            const across = folds * (least.strip + 12) + (folds ? 22 : 0)
            const grid = columns * least.receipt + (columns - 1) * paper.gap
            const largest = Math.min(
              Math.max(1.75, floor / 0.84),
              side ? width / (grid + across) : Math.min(width / grid, width / (across || 1)),
              height / (side || !folds ? needed : needed + tall(3) + 30),
            )
            // A little smaller can be better, when it gives room for all lines.
            for (const less of [1, 0.96, 0.92, 0.88, 0.84]) {
              const scale = largest * less
              if (scale < floor) continue
              const left = side ? height : height - (needed + 26) * scale
              const room = folds ? Math.min(loose, folded(left, folds, scale)) : 0
              if (folds && room < Math.min(3, loose)) continue
              if (folds > 1 && folded(left, folds - 1, scale) >= loose) continue
              const shown = sum(lines.map((n) => Math.min(n, most))) / Math.max(1, sum(lines))
              const place = side
                ? Math.min((width / scale - across) / columns, paper.wide + paper.gap * 1.5) * scale
                : Math.min(width / columns, (paper.wide + paper.gap * 1.5) * scale)
              const own = Math.min(place - paper.gap * scale * 0.7, paper.wide * scale)
              const strip = side
                ? least.strip * scale
                : Math.min(width / folds - 19 * scale, Math.max(214, least.strip) * scale)
              const boxed = folds === 1 ? Math.min(left, (tall(room) + paper.slot + 16) * scale) : left
              const used =
                sum(lines.map((n) => tall(Math.min(n, most)))) * scale * own +
                (tall(room) + folds * 20) * scale * strip
              const score =
                Math.min(scale, 1.2) ** 0.8 *
                (0.25 + 0.35 * shown + 0.4 * (loose ? room / loose : 1)) *
                (0.5 + 0.5 * Math.min(1, used / (0.75 * width * height))) *
                (free ? 1.3 : 1) *
                // Wide papers have room for long names.
                (0.8 + (0.2 * own) / (paper.wide * scale)) *
                (shown === 1 && room >= loose ? 1.1 : 1) *
                // The last part of the strip has a few lines too, not only the total.
                (folds > 1 && sum(parts(left, folds, scale).slice(0, -1)) >= loose ? 0.8 : 1)
              if (score <= top) continue
              top = score
              const all = side ? columns * place + across * scale : width
              const x = (width - all) / 2
              best = {
                scale,
                most,
                columns,
                rows,
                place,
                left: side ? x : (width - columns * place) / 2,
                width: own,
                folds,
                strip,
                box: side
                  ? {
                      x: x + columns * place + 16 * scale,
                      y: (height - boxed) / 2,
                      width: across * scale - 16 * scale,
                      height: boxed,
                    }
                  : { x: 0, y: height - left, width, height: left },
                below: !side,
                room,
              }
            }
          }
      }
  return best
}

/** A very small space gets the receipts alone, with few lines. */
export const tinyPlan = (width: number, height: number, items: number): Plan => ({
  scale: 0.5,
  most: 3,
  columns: items,
  rows: 1,
  place: width / items,
  width: (width / items) * 0.9,
  left: 0,
  below: false,
  folds: 0,
  strip: 0,
  box: { x: width, y: 0, width: 0, height },
  room: 0,
})
