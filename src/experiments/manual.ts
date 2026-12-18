import { layout } from '../core/layout.js'
import type { Input } from '../core/types.js'
import { labelFor } from '../core/text.js'
import { siblings, validate } from '../evaluation/check.js'

export interface Drawing {
  unit_px: number
  rectangles: Record<string, { x: number; y: number; w: number; h: number }>
}
/** Read the explicit September coordinate sheet. This does not optimize the map. */
export function manualReference(input: Input, drawing: Drawing) {
  const l = layout(input, {
    algorithm: 'balanced',
    leafWidth: 160,
    leafHeight: 56,
    titleHeight: 24,
    padding: 8,
    gap: 8,
    fontSize: 13,
  })
  const byId = new Map(l.nodes.map((n) => [n.id, n]))
  const scale = drawing.unit_px
  for (const n of l.nodes) {
    const box = drawing.rectangles[n.id]
    if (!box) throw new Error('Missing reference geometry for ' + n.id)
    const parent = byId.get(n.parentId ?? '')
    n.localX = scale * box.x
    n.localY = scale * box.y
    n.x = n.localX + (parent?.x ?? 0)
    n.y = n.localY + (parent?.y ?? 0)
    n.width = scale * box.w
    n.height = scale * box.h
    n.label = labelFor(n.name, n.width, n.height, n.leaf, l.options)
  }
  for (const ns of siblings(l).values()) {
    const starts = Array.from(new Set(ns.map((n) => n.y))).sort((a, b) => a - b)
    for (const n of ns) n.row = starts.indexOf(n.y)
  }
  l.width = l.nodes[0].width
  l.height = l.nodes[0].height
  l.source = 'manual'
  l.diagnostics = validate(input, l, { looseInsets: true })
  l.stats = {
    ...l.stats,
    candidates: 0,
    finalists: 0,
    maxFrontier: 0,
    reasons: [
      'Imported hand composition from the September coordinate sheet. Extra inner space permitted.',
    ],
  }
  l.name = 'Hand composition · September'
  return l
}
