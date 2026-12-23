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

/** Place the full tree as nested boxes with the CapViz engine, and choose the box size that reads best. */
export function floorPlan(c: Context, width: number, height: number, o: PlanOptions = {}): Plan {
  const { widths = [92, 106, 124], shapes = [[1, 1]], order, key = '', grow = false, ...rest } = o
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
    const make = (sizes: typeof settings) => {
      let best: { l: Layout; scale: number; score: number } | undefined
      for (const [leafWidth, fw, fh] of small.flatMap((w) => shapes.map((s) => [w, ...s]))) {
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
    const { l, scale } = best
    return {
      width: l.width,
      height: l.height,
      scale: Math.min(scale, 1.9),
      title: sizes.titleHeight,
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
