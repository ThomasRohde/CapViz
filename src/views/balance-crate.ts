import type { Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { clamp, range, sum } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { g, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import type { Weight } from './balance-pile.js'
import { halo } from './parts.js'
import type { Context } from './view.js'

/**
 * A very large model has hundreds of weights that are too small for a name. The small weights of one
 * domain then stand together as one weight. Its area is the area of its parts, and each part stays a
 * capability that the reader can point at.
 */
export const together = (domain: Node, parts: readonly Weight[]): Weight =>
  parts.length === 1 ? parts[0] : { node: domain, value: sum(parts.map((p) => p.value)), parts }

/**
 * The weights of one pan. The first `single` places of the full list stand alone. The shared weights
 * can keep the order that they have in another pile.
 */
export function pack(
  list: readonly Weight[],
  single: number,
  from: number,
  to: number,
  like: readonly Weight[] = [],
): Weight[] {
  const small = new Map<Node, Weight[]>()
  for (let i = Math.max(from, single); i < to; i++) {
    const { domain } = list[i].node
    const parts = small.get(domain)
    if (parts) parts.push(list[i])
    else small.set(domain, [list[i]])
  }
  const old = new Map(like.map((w) => [w.node.domain, w.value]))
  const crates = [...small].map(([domain, parts]) => together(domain, parts))
  const order = (w: Weight) => old.get(w.node.domain) ?? 0
  return [
    ...list.slice(from, Math.min(to, single)),
    ...crates.sort((a, b) => order(b) - order(a) || b.value - a.value),
  ]
}

/** The least number of small weights that stand together. Some small weights without a name are not a problem. */
const many = 24

/**
 * How many weights stand alone: the longest part of the list in which almost each weight has the area
 * for its name.
 */
export function singles(list: readonly Weight[], scale: number, needOf: (node: Node) => number): number {
  let score = 0,
    best = 0,
    kept = 0
  list.forEach((w, i) => {
    score += w.value * scale >= needOf(w.node) * 1.12 ? 1 : -2
    if (score > best) {
      best = score
      kept = i + 1
    }
  })
  return list.length - kept > many ? kept : list.length
}

/** The parts in rows that fill a box. The area of each part is exact. */
function tiles(parts: readonly Weight[], box: Box): Box[] {
  const all = sum(parts.map((p) => p.value))
  const about = Math.sqrt((parts.length * box.height) / box.width)
  let best = Infinity,
    kept: Box[] = []
  for (let rows = Math.max(1, Math.floor(about * 0.7)); rows <= Math.ceil(about * 1.5); rows++) {
    let before = 0
    const lines: number[][] = range(rows).map(() => [])
    parts.forEach((p, i) => {
      lines[Math.min(rows - 1, Math.floor(((before + p.value / 2) / all) * rows))].push(i)
      before += p.value
    })
    let y = box.y,
      cost = 0
    const boxes: Box[] = []
    for (const line of lines) {
      const mine = sum(line.map((i) => parts[i].value))
      const height = (box.height * mine) / all
      let x = box.x
      for (const i of line) {
        const width = (box.width * parts[i].value) / mine
        boxes.push({ x, y, width, height })
        cost += Math.abs(Math.log(width / height / 1.3))
        x += width
      }
      y += height
    }
    if (cost < best) {
      best = cost
      kept = boxes
    }
  }
  return kept
}

/** The lines on a crate: the name of the domain, the number of its parts and their money. */
function labelOf(c: Context, node: Node, extra: readonly string[][], box: Box, min: number) {
  const width = box.width - 8,
    height = box.height - 7
  const max = clamp(Math.sqrt(box.width * box.height) * 0.19, min, 26)
  for (const more of extra) {
    const name = c.text.fit(node.short, {
      width,
      height: height - more.length * Math.max(min, max * 0.6) * 1.25,
      max,
      min: Math.min(max, min * (more.length ? 1.1 : 1)),
      weight: 700,
      lines: 2,
    })
    if (!name) continue
    const size = Math.max(min, name.size * 0.74)
    const high = name.height + more.length * size * 1.22
    if (high > height || more.some((t) => c.text.width(t, size, 600) > width)) continue
    return { name, more, size, high }
  }
  return undefined
}

/** One weight for the small capabilities of a domain. The seams show its parts. */
export function crate(
  c: Context,
  w: Weight,
  box: Box,
  /** What to write below the name. The first one that has room is used. */
  extra: readonly string[][],
  min: number,
): Mark {
  const fill = c.plate(c.color(w.node))
  const edge = Math.min(3, box.height * 0.09)
  const parts = w.parts!
  const boxes = tiles(parts, box)
  const label = labelOf(c, w.node, extra, box, min)
  const middle = box.x + box.width / 2
  const top = box.y + box.height / 2 - (label?.high ?? 0) / 2
  const ink = { fill: c.on(fill), ...halo(fill, 5) }
  return g(
    {},
    rect(box.x, box.y, box.width, box.height, { rx: Math.min(3, edge), fill: mix(fill, '#000000', 0.3) }),
    parts.map(({ node }, i) => {
      const b = boxes[i]
      const seam = clamp(Math.min(b.width, b.height) * 0.05, 0.2, 0.45)
      return c.cap(
        node,
        b,
        {},
        rect(b.x + seam, b.y + seam, b.width - 2 * seam, b.height - 2 * seam, { fill, 'data-mark': 1 }),
      )
    }),
    rect(box.x + 1, box.y + 0.6, box.width - 2, edge * 0.8, {
      rx: edge * 0.4,
      fill: mix(fill, '#FFFFFF', 0.38),
    }),
    rect(box.x + 1, box.y + box.height - edge, box.width - 2, edge, {
      rx: edge * 0.4,
      fill: mix(fill, '#000000', 0.3),
    }),
    label && [
      c.block(middle, top + label.name.height / 2, label.name, { 'font-weight': 700, ...ink }),
      label.more.map((t, i) =>
        c.label(middle, top + label.name.height + label.size * (0.95 + i * 1.22), t, label.size, {
          'text-anchor': 'middle',
          'font-weight': 600,
          ...ink,
        }),
      ),
    ],
  )
}
