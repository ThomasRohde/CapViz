import type { Atlas } from '../model/atlas.js'
import { endsSoon, soonMonths, supportOf } from '../model/support.js'
import type { Item, ItemSet, Node } from '../model/types.js'
import { line, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { nice } from '../model/atlas.js'
import { count, decimal, list } from './view.js'
export { lower } from './view.js'
import type { Bound, Context } from './view.js'

/** Round values for the lines of a scale. */
export function ticks(low: number, high: number, most = 6): number[] {
  const span = high - low
  if (!(span > 0)) return [low]
  const step = Number.isInteger(low) && Number.isInteger(high) && span < most ? 1 : nice(span / (most - 1))
  const out: number[] = []
  for (let v = Math.ceil(low / step - 1e-9) * step; v <= high + step * 1e-6; v += step)
    out.push(Number(v.toFixed(6)))
  return out
}

/** Divide a list of widths into `n` rows of almost the same width and keep the order. */
export function rowsOf(widths: readonly number[], n: number): number[][] {
  const total = widths.reduce((a, b) => a + b, 0)
  const rows: number[][] = [[]]
  let used = 0
  widths.forEach((w, i) => {
    const goal = (rows.length * total) / n
    if (rows.length < n && used >= goal - w / 2 && rows[rows.length - 1].length) rows.push([])
    rows[rows.length - 1].push(i)
    used += w
  })
  return rows
}

/** A line of the ground colour behind a text, so that it stays readable on other marks. */
export const halo = (color: string, width = 4) => ({
  stroke: color,
  'stroke-width': width,
  'stroke-linejoin': 'round',
  'paint-order': 'stroke',
})

export interface PanelRow {
  name: string
  value: string
  node?: Node
}
/** A short list with a title, beside the view. */
export function panel(
  c: Context,
  x: number,
  y: number,
  width: number,
  title: string,
  rows: readonly PanelRow[],
  pitch = 29,
): Mark {
  return {
    tag: 'g',
    attrs: {},
    children: [
      c.label(x, y + 14, title, 15.5, { 'font-weight': 700 }),
      ...rows.flatMap((r, i) => {
        const y0 = y + 26 + i * pitch
        const w = c.text.width(r.value, 14, 700)
        const marks = [
          line(x, y0, x + width, y0, { stroke: c.tint(c.quiet, 0.72) }),
          c.label(x, y0 + pitch / 2 + 5, c.text.cut(r.name, 14, width - w - 10), 14),
          c.label(x + width, y0 + pitch / 2 + 5, r.value, 14, { 'text-anchor': 'end', 'font-weight': 700 }),
        ]
        return r.node
          ? [
              {
                tag: 'g',
                attrs: { 'data-cap': r.node.id },
                children: [rect(x, y0, width, pitch, { fill: c.ground, 'fill-opacity': 0 }), ...marks],
              },
            ]
          : marks
      }),
    ],
  }
}

/**
 * A gap with one decimal. A very small one has two, because a 0 says that the capability is at its target. So all
 * views count the same ones there.
 */
export const roundGap = (gap: number) => (Math.round(gap * 10) || Math.round(gap * 100) / 10 || 0) / 10
/** The words for such a gap. */
export const gapText = (gap: number) => (gap && !Math.round(gap * 10) ? gap.toFixed(2) : decimal(gap))

const months =
  'January,February,March,April,May,June,July,August,September,October,November,December'.split(',')
/** A month in words, such as "December 2026", from the number of months since year 0. */
export const month = (v: number) => months[Math.floor(v) % 12] + ' ' + Math.floor(v / 12)
/** The systems that lose support soon, by date: "The support of Core bank ends in January 2027." */
export function endingText(atlas: Atlas, set: ItemSet, items: readonly Item[]): string | undefined {
  const soon = items
    .filter((i) => endsSoon(atlas, set, i) && supportOf(atlas, set, i) === 1)
    .sort((a, b) => a.end! - b.end!)
  if (!soon.length) return undefined
  const when = 'in ' + month(soon[0].end!)
  if (soon.length === 1) return `The support of ${soon[0].name} ends ${when}.`
  const first = soon.filter((i) => month(i.end!) === month(soon[0].end!))
  const names = list(first.map((i) => i.name))
  return first.length === soon.length
    ? `The support of ${names} ends ${when}.`
    : `The support of ${count(soon.length, 'system')} ends within ${soonMonths} months. ` +
        `The first ${first.length === 1 ? 'one is' : 'ones are'} ${names}, ${when}.`
}
export const from = (m: Bound, a: number, b: number) => decimal(a) + ' to ' + m.text(b)
/**
 * The border of the values that need attention. It is `wish` when some values pass it. If none does,
 * it is the border of the strongest part of the values, so that a view always has something to say.
 */
export function border(values: readonly number[], wish: number, part = 0.12) {
  const list = [...values].sort((a, b) => b - a)
  if (!list.length || list[0] >= wish) return wish
  return list[Math.floor((list.length - 1) * part)]
}
/** True when an amount is below zero somewhere. Then a part can be more than the total, and a percentage misleads. */
export const belowZero = (nodes: readonly Node[], m: Bound) => nodes.some((l) => (m.of(l) ?? 0) < 0)
/** The leaves that have a value, and the value. */
export const known = (nodes: readonly Node[], m: Bound) =>
  nodes.flatMap((node) => {
    const value = m.of(node)
    return value === undefined ? [] : [{ node, value }]
  })
