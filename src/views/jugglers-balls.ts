import type { Node } from '../model/types.js'
import { clamp, overlap } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { circle, line } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import type { Fitted } from '../scene/text.js'
import type { Placed } from './jugglers-storm.js'
import { halo } from './parts.js'
import type { Context } from './view.js'

/** Lines of text for the middle of a ball. */
type Name = Pick<Fitted, 'lines' | 'size' | 'leading'>

/** The largest text for a name inside a circle, or nothing when the ball is too small. */
function inside(c: Context, name: string, r: number, most: number, least: number, cut: boolean) {
  for (let size = most; size >= least - 1e-6; size -= 0.5)
    for (let lines = 1; lines <= 4; lines++) {
      const half = (lines * size * 1.04) / 2
      if (half > r - 2) break
      const wrapped = c.text.wrap(name, size, 2 * r - 5, 600, cut)
      if (wrapped.length !== lines) continue
      const fits = wrapped.every((text, i) => {
        const far = Math.abs((i - (lines - 1) / 2) * size * 1.04) + size * 0.42
        return c.text.width(text, size, 600) / 2 <= Math.sqrt(Math.max(0, (r - 1.5) ** 2 - far * far))
      })
      if (fits) return { size, lines: wrapped, leading: size * 1.04 }
    }
  return undefined
}

/** The place of the cut in a ball with more than one owner, as a part of the radius. */
const cut = 0.56

/**
 * How to draw one capability. A solid ball is weak, and a ring is not. A pale ball without an edge has no value.
 * A ball with a part cut off at the bottom has more than one owner, and a large one tells how many.
 */
export function painter(c: Context, ruled: boolean) {
  // A model has thousands of balls, but only some domains.
  const paints = new Map<Node, { strong: string; ring: string; plain: string }>()
  const paintOf = ({ domain }: Node) => {
    let paint = paints.get(domain)
    if (!paint) {
      const strong = c.plate(c.color(domain))
      paint = { strong, ring: c.tint(strong, 0.68), plain: c.tint(strong, 0.45) }
      paints.set(domain, paint)
    }
    return paint
  }
  return (p: Placed, x: number, y: number, name?: Name): Mark => {
    const { node, weak, owners } = p.ball
    const { r } = p
    const cx = x + p.x,
      cy = y + p.y
    const { strong, ring, plain } = paintOf(node)
    const fill = weak || !ruled ? strong : weak === false ? ring : plain
    const edge = Math.min(2.6, Math.max(0.8, r * 0.2))
    const marks: (Mark | false)[] = [
      weak === false
        ? circle(cx, cy, r - edge / 2, { fill, stroke: strong, 'stroke-width': edge, 'data-mark': 1 })
        : circle(cx, cy, r, { fill, 'data-mark': 1 }),
    ]
    if (owners > 1 && r > 2.4) {
      const h = r * cut,
        half = r * Math.sqrt(1 - cut * cut)
      marks.push(
        line(cx - half, cy + h, cx + half, cy + h, {
          stroke: weak === false ? strong : c.ground,
          'stroke-width': Math.max(0.8, Math.min(2, r * 0.09)),
        }),
        r > 27 &&
          c.label(cx, cy + r * 0.775 + 3.4, String(owners), 9.5, {
            'text-anchor': 'middle',
            'font-weight': 700,
            fill: c.on(fill),
          }),
      )
    }
    if (name)
      marks.push(
        c.block(cx, cy - (owners > 1 ? r * 0.18 : 0), name, { 'font-weight': 600, fill: c.on(fill) }),
      )
    return c.cap(node, { x: cx - r, y: cy - r, width: 2 * r, height: 2 * r }, {}, ...marks)
  }
}

/** The names of one storm: some are in their balls, and some are beside them. */
export interface Names {
  inside: Map<Placed, Name>
  beside: Mark[]
  boxes: Box[]
}

/**
 * The largest balls choose first. A name that does not fit in its ball stands beside it, where the storm has air.
 * `number` is the box of the number above the storm, `others` are the hands and the ruler, and `side` is the
 * distance to the next storm.
 */
export function namesOf(
  c: Context,
  balls: readonly Placed[],
  o: { x: number; y: number; side: number; number?: Box; others?: readonly Box[] },
): Names {
  const names: Names = { inside: new Map(), beside: [], boxes: [] }
  const small = c.width < 1000
  const around = balls.length <= 60 && !small && !!o.number
  if (!around && !balls.some((b) => b.r > 15)) return names
  /** The room between a name and the edge of a ball. */
  const gap = (box: Box, b: Placed) => {
    const x = o.x + b.x,
      y = o.y + b.y
    const dx = Math.max(box.x - x, 0, x - box.x - box.width),
      dy = Math.max(box.y - y, 0, y - box.y - box.height)
    return Math.hypot(dx, dy) - b.r
  }
  const free = (box: Box, own: number) =>
    box.x >= o.x - o.side &&
    box.x + box.width <= o.x + o.side &&
    // A name is clearly nearer to its own ball than to each other one.
    !balls.some((b, i) => i !== own && gap(box, b) < 6.5) &&
    !names.boxes.some((b) => overlap(b, box, 2)) &&
    !overlap(o.number!, box, 2) &&
    !o.others?.some((b) => overlap(b, box, 2))
  const beside = (b: Placed, own: number, size: number) => {
    const { short } = b.ball.node
    const lines = c.text.wrap(short, size, Math.max(size * 5.4, 2 * b.r + 20))
    if (lines.length > 2) return false
    const width = Math.max(...lines.map((s) => c.text.width(s, size)))
    const height = lines.length * size * 1.02
    for (const [dx, dy] of [
      [0, b.r + 0.5],
      [b.r + width / 2 + 3, -height / 2],
      [-b.r - width / 2 - 3, -height / 2],
      [0, -b.r - height - 0.5],
    ]) {
      const box = { x: o.x + b.x + dx - width / 2, y: o.y + b.y + dy, width, height }
      if (!free(box, own)) continue
      names.boxes.push(box)
      const at = { lines, size, leading: size * 1.02 }
      names.beside.push(
        c.block(box.x + width / 2, box.y + height / 2, at, {
          ...halo(c.ground, 2.5),
          // The colour of its ball is one more tie.
          fill: c.tone(c.color(b.ball.node)),
        }),
      )
      return true
    }
    return false
  }
  for (const own of balls.map((_, i) => i).sort((i, j) => balls[j].r - balls[i].r)) {
    const b = balls[own]
    if (b.r < 4.5) break
    // A ball with a cut has less room.
    const r = b.ball.owners > 1 ? b.r * 0.86 : b.r
    const fit = (least: number, cut: boolean) =>
      b.r > 15 ? inside(c, b.ball.node.short, r, clamp(b.r * 0.34 + 3, least, 17), least, cut) : undefined
    let name = fit(small ? 8.5 : 10.5, false)
    if (!name && around && (beside(b, own, 11) || beside(b, own, 10))) continue
    // A broken word needs a ball without a cut, because the last line is near its lower edge.
    if (!name && b.ball.owners < 2) name = fit(small ? 8 : 9.5, true)
    if (name) names.inside.set(b, name)
  }
  return names
}
