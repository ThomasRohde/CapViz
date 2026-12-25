import type { Node } from '../model/types.js'
import { g, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { random, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { moved, saw } from './jigsaw-cut.js'
import type { Fact } from './jigsaw-facts.js'
import { iconPath } from './jigsaw-icons.js'
import type { Tones } from './jigsaw-pieces.js'
import { decimal } from './view.js'
import type { Context } from './view.js'

/** The trays below the puzzle: one for each kind of fact, with the pieces that the model does not have. */
export interface Trays {
  height: number
  /** The number of missing facts that one loose piece stands for. */
  unit: number
  lines: number
  across: number
  width: number
  /** The size of a loose piece, and how many of them have room side by side. */
  size: number
  row: number
}

const gap = 8
const title = 25
/** A loose piece needs this much more than its size, because it is turned. */
const loosely = 1.13
const units = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 25000]

/** The trays are only as high as the longest pile needs. A model without holes keeps a low line of names. */
export function planTrays(c: Context, facts: readonly Fact[], lost: readonly (readonly Node[])[]): Trays {
  const small = c.width < 1000
  const least = small ? 116 : 150
  const count = facts.length
  const lines = range(count)
    .map((i) => i + 1)
    .find((n) => (c.width + gap) / Math.ceil(count / n) - gap >= least || n === count)!
  const across = Math.ceil(count / lines)
  const width = (c.width - 4 + gap) / across - gap
  const size = small ? 12 : 15
  const row = Math.max(1, Math.floor((width - 14) / (size * loosely)))
  const most = Math.max(...lost.map((l) => l.length))
  const rows = c.height < 560 ? 1 : lines > 1 ? 2 : c.height < 760 ? 3 : 4
  const unit = units.find((u) => Math.ceil(most / u) <= row * rows) ?? most
  const used = Math.ceil(Math.ceil(most / unit) / row)
  const deep = used ? title + used * size * loosely + 7 : title + 3
  return { height: lines * (deep + gap) - gap, unit, lines, across, width, size, row }
}

/** One piece that lies on its own, turned a little. */
export function loose(x: number, y: number, size: number, seed: string, most = 1.3) {
  const cell = (i: number, k: number) => ({
    box: { x: i * size, y: k * size, width: size, height: size },
    rank: 0,
  })
  const [middle] = saw([cell(0, 0), cell(-1, 0), cell(1, 0), cell(0, -1), cell(0, 1)], seed)
  const turn = (random(seed)() - 0.5) * most
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const at = ([a, b]: Point): Point => {
    const [u, v] = [a - size / 2, b - size / 2]
    return [x + u * cos - v * sin, y + u * sin + v * cos]
  }
  return moved(middle, at)
}

/** Share out the loose pieces between the domains, so that the sum stays the same. */
function shares(counts: readonly number[], pieces: number) {
  const total = sum(counts)
  const parts = counts.map((v) => (total ? (v * pieces) / total : 0))
  const out = parts.map(Math.floor)
  const order = parts.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (const [, i] of order.slice(0, pieces - sum(out))) out[i]++
  return out
}

/** The loose pieces in one tray, one path for each domain. */
function pathsOf(c: Context, plan: Trays, box: Box, fact: Fact, lost: readonly Node[]): string[] {
  const { domains } = c.atlas
  const counts = domains.map(() => 0)
  const order = new Map(domains.map((d, i) => [d, i]))
  for (const l of lost) counts[order.get(c.atlas.visible(l.id)!.domain)!]++
  const paths = domains.map(() => '')
  const next = random(fact.id)
  const step = { x: (box.width - 14) / plan.row, y: plan.size * loosely }
  shares(counts, Math.ceil(lost.length / plan.unit))
    .flatMap((n, d) => range(n).map(() => d))
    .forEach((d, i) => {
      const x = box.x + 7 + ((i % plan.row) + 0.5 + (next() - 0.5) * 0.2) * step.x
      const y = box.y + title + (Math.floor(i / plan.row) + 0.5 + (next() - 0.5) * 0.2) * step.y
      paths[d] += loose(x, y, plan.size, fact.id + i)
    })
  return paths
}

/** The pile in one tray. The colour of a piece is the domain of the capabilities that miss the fact. */
const pile = (c: Context, plan: Trays, box: Box, fact: Fact, lost: readonly Node[], t: Tones): Mark[] =>
  c
    .keep(['pile', fact.id, plan.unit, box.x, box.y].join(' '), () => pathsOf(c, plan, box, fact, lost))
    .flatMap((d, i) => {
      const fill = t.paper(t.hue(c.atlas.domains[i]))
      return d ? [path(d, { fill, stroke: t.cut(fill), 'stroke-width': 0.8 })] : []
    })

/** Draw the trays below `top`. A click on a tray shows only the holes of its kind. */
export function drawTrays(
  c: Context,
  plan: Trays,
  top: number,
  facts: readonly Fact[],
  lost: readonly (readonly Node[])[],
  t: Tones,
  chosen: Fact | undefined,
): Mark[] {
  const small = plan.width < 160
  const left = small ? 24 : 28
  const high = (plan.height + gap) / plan.lines - gap
  return facts.map((fact, i) => {
    const box: Box = {
      x: 2 + (i % plan.across) * (plan.width + gap),
      y: top + Math.floor(i / plan.across) * (high + gap),
      width: plan.width,
      height: high,
    }
    const on = chosen?.id === fact.id
    const number = lost[i].length ? decimal(lost[i].length) : 'none'
    const size = lost[i].length ? 17 : 13
    const y = box.y + 14
    const name = c.text.place(fact.label, {
      width: box.width - left - 16 - c.text.width(number, size, 700),
      height: 20,
      max: 13.5,
      min: small ? 9.6 : 10.5,
      weight: 600,
      lines: 1,
    })
    return g(
      { 'data-set': 'fact=' + (on ? 'all' : fact.id) },
      rect(box.x, box.y, box.width, box.height, {
        rx: 5,
        fill: t.tray,
        stroke: on ? t.ink : t.rim,
        'stroke-width': on ? 2.4 : 1.2,
      }),
      path(iconPath(fact.icon, box.x + left - 13, y, 6.4), { fill: t.ink, 'fill-rule': 'evenodd' }),
      c.label(box.x + left, y + 4.6, name.lines[0], name.size, { 'font-weight': 600, fill: t.ink }),
      c.label(box.x + box.width - 9, y + size * 0.35, number, size, {
        'text-anchor': 'end',
        'font-weight': 700,
        fill: lost[i].length ? t.ink : t.soft,
      }),
      pile(c, plan, box, fact, lost[i], t),
    )
  })
}
