import type { Frame, Layout, PlacedNode, Settings } from './types.js'
import { adaptive, flush } from './plan.js'

/** One vertical pitch, half a horizontal pitch, and a joint area ceiling.
 * These are limits on the entire expansion, including inherited width. */
export function withinStretch(natural: Frame, box: Frame, o: Settings) {
  return (
    box.height - natural.height <= o.leafHeight + o.gap &&
    box.width - natural.width <= (o.leafWidth + o.gap) / 2 &&
    box.width * box.height <= 1.5 * natural.width * natural.height
  )
}

export function spatialRows(nodes: PlacedNode[]) {
  const rows = new Map<number, PlacedNode[]>()
  for (const n of nodes) {
    if (!rows.has(n.y)) rows.set(n.y, [])
    rows.get(n.y)!.push(n)
  }
  return rows
}

/** Auto stores the request for replay. Check the actual placement contract. */
export function placementSettings(l: Layout, o = l.options): Settings {
  return o?.revision === 'auto' && l.auto ? { ...o, revision: l.auto.selected } : o
}

/** Independently reconstruct the unstretched tree from spatial bands, even
 * when every child in a band has been widened. Never use fit as an input. */
export function checkFit(l: Layout, fail: (code: string, message: string, id?: string) => void) {
  if (l.options?.revision === 'auto') {
    if (
      l.options.algorithm !== 'capviz' ||
      l.auto?.rule !== 'auto-v1' ||
      !['flush', 'adaptive'].includes(l.auto.selected)
    ) {
      fail('invalid-auto', 'Auto requires a recorded Flush or Adaptive Flush decision')
      return
    }
  } else if (l.auto !== undefined) fail('invalid-auto', 'Unexpected Auto decision')
  const o = placementSettings(l)
  const allowed = o && (flush(o) || adaptive(o)) && !l.stats?.fallback && l.source !== 'manual'
  if (!allowed) {
    for (const n of l.nodes) if (n?.fit !== undefined) fail('invalid-fit', 'Unexpected natural size', n.id)
    return
  }
  const children = new Map<string | null, PlacedNode[]>()
  for (const n of l.nodes) {
    if (!children.has(n.parentId)) children.set(n.parentId, [])
    children.get(n.parentId)!.push(n)
  }
  const sizes = new Map<string, Frame>()
  function measure(id: string | null) {
    const pad = id === null ? 0 : o.padding
    let width = 0,
      height = (id === null ? 0 : o.titleHeight) + 2 * pad - o.gap
    for (const row of spatialRows(children.get(id) ?? []).values()) {
      let w = -o.gap,
        h = 0
      for (const n of row) {
        const size = sizes.get(n.id)
        if (!size) return
        w += size.width + o.gap
        h = Math.max(h, size.height)
      }
      width = Math.max(width, w)
      height += h + o.gap
    }
    return { width: width + 2 * pad, height }
  }
  for (const n of l.nodes.slice().sort((a, b) => b.depth - a.depth)) {
    const size = n.leaf ? { width: o.leafWidth, height: o.leafHeight } : measure(n.id)
    if (
      !size ||
      size.width <= 0 ||
      size.height <= 0 ||
      !Number.isSafeInteger(size.width) ||
      !Number.isSafeInteger(size.height)
    ) {
      fail('invalid-fit', 'Cannot reconstruct natural dimensions', n.id)
      continue
    }
    sizes.set(n.id, size)
    const expanded = n.width !== size.width || n.height !== size.height
    const valid = expanded
      ? !n.leaf &&
        n.width >= size.width &&
        n.height >= size.height &&
        n.fit?.width === size.width &&
        n.fit?.height === size.height &&
        (!adaptive(o) || withinStretch(size, n, o))
      : n.fit === undefined
    if (!valid)
      fail(
        'invalid-fit',
        'Natural size must match the unstretched child rows and occur only on expanded groups',
        n.id,
      )
  }
  const canvas = measure(null)
  if (canvas?.width !== l.width || canvas?.height !== l.height)
    fail('insets', 'Canvas must match the natural size of the root rows')
}
