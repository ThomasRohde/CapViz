import type { Layout } from '../core/types.js'
/** A short deterministic fingerprint for matching experiment records, never for security. */
export function fingerprint(value: unknown) {
  const s = JSON.stringify(value)
  let a = 2166136261,
    b = 3456789
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 16777619)
    b = Math.imul(b + s.charCodeAt(i), 2654435761)
  }
  return [a, b].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('')
}
export function geometryId(l: Layout) {
  return fingerprint(
    l.nodes.map((n) => [
      n.id,
      n.parentId,
      n.name,
      n.x,
      n.y,
      n.width,
      n.height,
      n.label.lines,
      n.label.size,
    ]),
  )
}
