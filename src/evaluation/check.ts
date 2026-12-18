import { hierarchy, settings } from '../core/model.js'
import { labelFor } from '../core/text.js'
import { adaptive, flush } from '../core/plan.js'
import { checkFit, placementSettings, spatialRows } from '../core/fit.js'
import type { Bounds, Diagnostic, Input, Layout, PlacedNode } from '../core/types.js'
export type Placement = Bounds & { id: string }
export interface Constraints {
  /** External hard placement expectations, e.g. for an imported manual map. */
  locked?: readonly Placement[]
  /** Only manual diagrams may deliberately reserve extra space inside a group. */
  looseInsets?: boolean
}
export function siblings(l: Layout) {
  const groups = new Map<string | null, PlacedNode[]>()
  for (const n of l.nodes) {
    if (!groups.has(n.parentId)) groups.set(n.parentId, [])
    groups.get(n.parentId)!.push(n)
  }
  return groups
}
export const right = (n: Bounds) => n.x + n.width
export const bottom = (n: Bounds) => n.y + n.height
const sameBounds = (n: Bounds, p: Bounds) =>
  n.x === p.x && n.y === p.y && n.width === p.width && n.height === p.height

/** Reconstruct geometry and order independently of search internals. Does not
 * trust stored violations, the placement sequence, or recorded row numbers. */
export function validate(input: Input, l: Layout, contract: Constraints = {}): Diagnostic[] {
  const errors: Diagnostic[] = []
  const fail = (code: string, message: string, id?: string) => {
    errors.push({ code, severity: 'error', message, id })
  }
  if (!l || l.version !== 1 || !l.options || !Array.isArray(l.nodes)) {
    fail('invalid-layout', 'Expected a v1 layout including options and nodes')
    return errors
  }
  const o = placementSettings(l, settings(l.options))
  const { branches } = hierarchy(input, o)
  const expected = new Map(branches.map((n) => [n.id, n]))
  const actual = new Map<string, PlacedNode>()
  if (!Number.isFinite(l.width) || !Number.isFinite(l.height) || l.width <= 0 || l.height <= 0)
    fail('invalid-size', 'Invalid outer dimensions')
  if (o.maxWidth && l.width > o.maxWidth) fail('width-limit', 'Maximum width exceeded')
  for (const n of l.nodes) {
    if (!n || typeof n.id !== 'string') {
      fail('invalid-node', 'Expected node with an ID')
      continue
    }
    if (actual.has(n.id)) fail('duplicate-node', 'Duplicate placement', n.id)
    actual.set(n.id, n)
    const src = expected.get(n.id)
    if (!src?.depth) {
      fail('unknown-node', 'Unexpected capability', n.id)
      continue
    }
    if (
      ![n.x, n.y, n.localX, n.localY, n.width, n.height].every(Number.isFinite) ||
      n.x < 0 ||
      n.y < 0 ||
      n.width <= 0 ||
      n.height <= 0
    )
      fail('invalid-coordinate', 'Expected non-negative coordinates and positive finite dimensions', n.id)
    if (
      n.parentId !== src.parentId ||
      n.depth !== src.depth ||
      n.leaf !== !src.children.length ||
      n.collapsed !== src.collapsed
    )
      fail('hierarchy', 'Parent, leaf status, collapsed state or depth changed', n.id)
    if (n.name !== src.name) fail('label-content', 'The model label changed', n.id)
    if (!src.children.length && (n.width !== o.leafWidth || n.height !== o.leafHeight))
      fail('leaf-size', 'Unequal leaf dimensions', n.id)
    if (Number.isFinite(n.width) && Number.isFinite(n.height)) {
      const label = labelFor(src.name, n.width, n.height, !src.children.length, o)
      if (!label.fits)
        fail(n.leaf ? 'label-overflow' : 'title-overflow', 'Text does not fit the allotted space', n.id)
      const got = n.label
      if (
        !got ||
        !got.box ||
        !sameBounds(got.box, label.box) ||
        got.size !== label.size ||
        got.lineHeight !== label.lineHeight ||
        got.fits !== label.fits ||
        JSON.stringify(got.lines) !== JSON.stringify(label.lines) ||
        JSON.stringify(got.widths) !== JSON.stringify(label.widths)
      )
        fail('label-bounds', 'Text metadata does not match the measured label', n.id)
    }
  }
  if (actual.size === l.nodes.length) checkFit(l, fail)
  for (const src of branches) {
    if (src.depth && !actual.has(src.id)) fail('missing-node', 'Capability missing', src.id)
    if (!src.children.length) continue
    const p = src.depth ? actual.get(src.id) : { x: 0, y: 0, width: l.width, height: l.height }
    if (!p) continue
    const children = src.children.map((c) => actual.get(c.id)).filter((n): n is PlacedNode => !!n)
    const pad = src.depth ? o.padding : 0,
      top = src.depth ? o.padding + o.titleHeight : 0
    let left = Infinity,
      first = Infinity,
      last = -Infinity,
      end = -Infinity
    for (const n of children) {
      if (n.x !== n.localX + p.x || n.y !== n.localY + p.y)
        fail('relative-coordinate', 'Local offsets disagree with parent', n.id)
      if (n.x < p.x + pad || right(n) > right(p) - pad || n.y < p.y + top || bottom(n) > bottom(p) - pad)
        fail('containment', 'Child crosses a parent inset, title or outer boundary', n.id)
      left = Math.min(left, n.x)
      first = Math.min(first, n.y)
      last = Math.max(last, right(n))
      end = Math.max(end, bottom(n))
    }
    const stretch = (flush(o) || adaptive(o)) && !l.stats?.fallback && l.source !== 'manual'
    // Neither justification nor a loose interior permits an inflated canvas.
    if (
      (!src.depth || (!stretch && !(contract.looseInsets && l.source === 'manual'))) &&
      (left !== p.x + pad || first !== p.y + top || last !== right(p) - pad || end !== bottom(p) - pad)
    )
      fail('insets', 'Parent bounds must hug the collective child bounds', src.id || undefined)
    if (stretch) {
      let y = p.y + top
      for (const [start, row] of spatialRows(children)) {
        let height = 0,
          natural = 0,
          x = row[0].x
        let spans = start === y
        for (const n of row) {
          spans &&= n.x === x
          x = right(n) + o.gap
          height = Math.max(height, n.height)
          natural = Math.max(natural, n.fit?.height ?? n.height)
        }
        const groups = row.filter((n) => !n.leaf)
        if (flush(o) && groups.length)
          spans &&=
            groups.every((n) => n.height === height) &&
            row[0].x === p.x + pad &&
            x - o.gap === right(p) - pad
        if (!spans || height !== natural)
          fail(
            'insets',
            'Justified rows must preserve the natural row height, gaps and required edges',
            src.id || undefined,
          )
        y += height + o.gap
      }
    }
    const scan = children.slice().sort((a, b) => a.y - b.y || a.x - b.x)
    let row = -1
    for (let i = 0; i < scan.length; i++) {
      const n = scan[i]
      if (i === 0 || n.y !== scan[i - 1].y) row++
      if (n.id !== children[i].id) fail('reading-order', 'Spatial scan changed the order of siblings', n.id)
      if (n.row !== row) fail('row', 'Recorded row does not match geometry', n.id)
    }
    // Sweep in x. Most siblings are discarded as soon as their right edge clears.
    const sorted = children.slice().sort((a, b) => a.x - b.x || a.y - b.y)
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i]
      for (let j = i + 1; j < sorted.length && sorted[j].x < right(a) + o.gap; j++) {
        const b = sorted[j]
        if (b.y >= bottom(a) + o.gap || a.y >= bottom(b) + o.gap) continue
        fail(
          b.x < right(a) && b.y < bottom(a) && a.y < bottom(b) ? 'overlap' : 'gap',
          'Insufficient separation from ' + a.id,
          b.id,
        )
      }
    }
  }
  for (const lock of contract.locked ?? []) {
    const n = actual.get(lock.id)
    if (!n || !sameBounds(n, lock)) fail('placement', 'Expected fixed bounds were violated', lock.id)
  }
  return errors
}
