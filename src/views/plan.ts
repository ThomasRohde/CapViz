import { layout } from '../core/layout.js'
import type { Capability, Layout, Options } from '../core/types.js'
import type { Node } from '../model/types.js'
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
  /** Room for something above each row, in the units of the plan. */
  key?: string
}

/** Place the full tree as nested boxes with the CapViz engine, and choose the box size that reads best. */
export function floorPlan(c: Context, width: number, height: number, o: PlanOptions = {}): Plan {
  const { widths = [92, 106, 124], shapes = [[1, 1]], order, key = '', ...rest } = o
  const settings = { leafHeight: 43, padding: 7, gap: 5, titleHeight: 25, fontSize: 12, ...rest }
  return c.keep(['plan', width, height, key, widths.join(), JSON.stringify(settings)].join('|'), () => {
    const nodes = new Map<string, Node>()
    const copy = (node: Node): Capability => {
      nodes.set(node.id, node)
      const children = order ? [...node.children].sort(order) : node.children
      return { id: node.id, name: node.name, ...(children.length ? { children: children.map(copy) } : {}) }
    }
    const roots = c.atlas.domains.map(copy)
    let best: { l: Layout; scale: number; score: number } | undefined
    // A large model takes longer, so it tries the middle width only.
    const tried = c.atlas.leaves.length > 220 ? [widths[Math.floor(widths.length / 2)]] : widths
    for (const [leafWidth, fw, fh] of tried.flatMap((w) => shapes.map((s) => [w, ...s]))) {
      const l = layout(
        { id: 'plan', name: 'plan', roots },
        {
          ...settings,
          leafWidth,
          frame: { width: Math.round(width * fw), height: Math.round(height * fh) },
        },
      )
      const scale = Math.min(width / l.width, height / l.height)
      // Larger text is better, but a very wide box wastes space.
      const score = scale * (1 + leafWidth / 900)
      if (!best || score > best.score) best = { l, scale, score }
    }
    const { l, scale } = best!
    return {
      width: l.width,
      height: l.height,
      scale: Math.min(scale, 1.9),
      title: settings.titleHeight,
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
