import { layout } from '../core/layout.js'
import type { Capability, Layout, Options } from '../core/types.js'
import type { Node } from '../model/types.js'
import type { FitOptions } from '../scene/text.js'
import type { Context } from './view.js'

export interface Place {
  node: Node
  x: number
  y: number
  width: number
  height: number
  depth: number
  leaf: boolean
}
export interface Plan {
  width: number
  height: number
  /** The factor that fits the plan in the view. */
  scale: number
  title: number
  /** What a name leaves free in its box, for the width and the height. */
  inset: readonly [number, number]
  places: Place[]
}
export interface PlanOptions extends Pick<
  Options,
  'gap' | 'padding' | 'titleHeight' | 'fontSize' | 'leafHeight'
> {
  widths?: readonly number[]
  /** Other shapes of the frame to try, as factors for the width and the height. */
  shapes?: readonly (readonly [number, number])[]
  /** The order of the capabilities in a group. */
  order?: (a: Node, b: Node) => number
  /** A name for what else changes the plan, such as the order. */
  key?: string
  /** Make the boxes higher when the host asks for larger text. */
  grow?: boolean
  /** Give the boxes other sizes when names do not fit with the text size of the host. */
  names?: boolean
}

/** The size of a title in the units of the plan, so that it is about `size` pixels on the screen. */
export const titleSize = (c: Context, plan: Plan, size: number, least: number, most: number) =>
  Math.max(least, Math.min(most, size / plan.scale), Math.min(plan.title * 0.8, c.text.floor / plan.scale))

/**
 * One size for the names of all capabilities, in the units of the plan. When the plan is drawn small,
 * the names become larger in their boxes, and a short name can replace a long one.
 */
export function nameSize(
  c: Context,
  plan: Plan,
  normal: number,
  names: (node: Node) => string | readonly string[],
  room: (place: Place) => Omit<FitOptions, 'max'>,
): number {
  const leaves = plan.places.filter((p) => p.leaf)
  const spare = Math.floor(leaves.length * 0.04)
  for (let size = normal / plan.scale; size > normal; size -= 0.5) {
    let long = 0
    const fits = (p: Place) => c.text.fit(names(p.node), { ...room(p), max: size, min: size })
    if (leaves.every((p) => fits(p) || ++long <= spare)) return size
  }
  return normal
}

/**
 * Two plans for large text: with some room between the boxes, and with almost none. The height of a box with two lines
 * and of a title is next to the size of the text. The other numbers are units of the plan.
 */
const plans = [
  { gap: 2, padding: 3, box: 2.5, title: 1.4, inset: [6, 3] },
  { gap: 1, padding: 2, box: 2.4, title: 1.2, inset: [4, 1] },
] as const
/** In a box that is narrower than this, next to the size of the text, most names of two words lose letters. */
const narrow = 5.8
/** With more boxes, one more layout takes too long. */
const mostBoxes = 150

/** The title of a box with others in it. The largest one has room at its sides, and the smallest one has less. */
export function titleIn(
  c: Context,
  node: Node,
  size: number,
  { width }: Pick<Place, 'width'>,
  least = size,
) {
  const name = c.title(node, size, width - 18, 600)
  return name.endsWith('…') && least < size
    ? { name: c.title(node, least, width - 10, 600), size: least, left: 5 }
    : { name, size, left: 9 }
}

/** Place the full tree as nested boxes with the CapViz engine, and choose the box size that reads best. */
export function floorPlan(c: Context, width: number, height: number, o: PlanOptions = {}): Plan {
  const {
    widths = [92, 106, 124],
    shapes = [[1, 1]],
    order,
    key = '',
    grow = false,
    names: named = false,
    ...rest
  } = o
  const settings = { leafHeight: 43, padding: 7, gap: 5, titleHeight: 25, fontSize: 12, ...rest }
  return c.keep(['plan', width, height, key, widths.join(), JSON.stringify(settings)].join('|'), () => {
    const nodes = new Map<string, Node>()
    const copy = (node: Node): Capability => {
      nodes.set(node.id, node)
      const children = order ? [...node.children].sort(order) : node.children
      return { id: node.id, name: node.name, ...(children.length ? { children: children.map(copy) } : {}) }
    }
    const roots = c.atlas.domains.map(copy)
    // A large model takes longer, so it tries the middle width only.
    const small = c.atlas.leaves.length > 220 ? [widths[Math.floor(widths.length / 2)]] : widths
    const make = (sizes: typeof settings, across = small) => {
      let best: { l: Layout; scale: number; score: number } | undefined
      for (const [leafWidth, fw, fh] of across.flatMap((w) => shapes.map((s) => [w, ...s]))) {
        const l = layout(
          { id: 'plan', name: 'plan', roots },
          {
            ...sizes,
            leafWidth,
            frame: { width: Math.round(width * fw), height: Math.round(height * fh) },
          },
        )
        const scale = Math.min(width / l.width, height / l.height)
        // Larger text is better, but a very wide box wastes space.
        const score = scale * (1 + leafWidth / 900)
        if (!best || score > best.score) best = { l, scale, score }
      }
      return best!
    }
    let sizes = settings
    let best = make(sizes)
    // When the host asks for larger text, the boxes become higher: one line for a title, two for a name.
    for (let round = 0; grow && round < 3; round++) {
      const line = Math.min(26, c.text.floor / best.scale)
      const titleHeight = Math.max(sizes.titleHeight, Math.round(line * 1.5))
      const leafHeight = Math.max(sizes.leafHeight, Math.round(line * 2.2 + 9))
      if (titleHeight === sizes.titleHeight && leafHeight === sizes.leafHeight) break
      sizes = { ...sizes, titleHeight, leafHeight }
      best = make(sizes)
    }
    let inset: Plan['inset'] = [10, 6]
    /** The names that lose letters with the text size of the host. A name with a hyphen is a small fault. */
    const lost = ({ l, scale }: typeof best, [across, down]: Plan['inset']) => {
      const size = c.text.floor / scale
      return l.nodes.reduce((sum, p) => {
        const all = c.names(nodes.get(p.id)!)
        if (!p.leaf) return sum + (all.some((n) => c.text.width(n, size, 600) <= p.width - 10) ? 0 : 1)
        const room = { width: p.width - across, height: p.height - down, min: size, max: size }
        if (c.text.fit(all, room)) return sum
        return sum + (c.text.place(all[all.length - 1], room).cut ? 1 : 0.1)
      }, 0)
    }
    const { leaves } = c.atlas
    const { floor } = c.text
    let least = named && floor && leaves.length <= mostBoxes ? lost(best, inset) : 0
    if (least >= 1) {
      // The titles take rows too. A group has about as many boxes in one row as it has rows.
      const across = c.atlas.nodes
        .filter((n) => n.children.length)
        .reduce((sum, n) => sum + Math.ceil(Math.sqrt(n.leaves.length)), 0)
      for (const { gap, padding, box, title, inset: free } of plans) {
        const leafHeight = Math.ceil(box * floor)
        const titleHeight = Math.round(title * floor)
        // The text keeps its size when the plan has the size of the view, so only the width of the boxes is open.
        const wide =
          (width * height * 0.93) /
          (leaves.length * (leafHeight + gap) + across * (titleHeight + 2 * padding))
        for (const part of [1.06, 0.98, 0.9]) {
          if (least < 1 || part * wide < narrow * floor) break
          const tight = { ...sizes, gap, padding, leafHeight, titleHeight }
          const next = make(tight, [Math.round(part * wide)])
          const without = lost(next, free)
          if (without < least) [best, sizes, least, inset] = [next, tight, without, free]
        }
      }
    }
    const { l, scale } = best
    return {
      width: l.width,
      height: l.height,
      scale: Math.min(scale, 1.9),
      title: sizes.titleHeight,
      inset,
      places: l.nodes.map((p) => ({
        node: nodes.get(p.id)!,
        x: p.x,
        y: p.y,
        width: p.width,
        height: p.height,
        depth: p.depth,
        leaf: p.leaf,
      })),
    }
  })
}
