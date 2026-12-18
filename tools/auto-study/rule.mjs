// Shared with the retrospective analysis. Frozen before the prospective families.
import assert from 'node:assert/strict'
import { layout, renderSvg } from '../../dist/index.js'
import { evaluate } from '../../dist/evaluation/index.js'
import { fingerprint } from '../../dist/experiments/hash.js'

const area = (n) => n.width * n.height
const expansion = (n) => (n.fit ? area(n) / area(n.fit) : 1)
const band = (px) => (px < 10 ? 0 : px < 13 ? 1 : 2)

function measure(model, frame, revision, expected) {
  const map = layout(model, { frame, revision })
  const { analysis, violations } = evaluate(model, map)
  assert.deepEqual(violations, [])
  assert.equal(map.stats.fallback, false)
  if (expected) assert.equal(fingerprint(renderSvg(map)), expected.svg)
  const roots = map.nodes.filter((n) => n.parentId === null)
  const peers =
    roots.length === 1 && !roots[0].leaf ? map.nodes.filter((n) => n.parentId === roots[0].id) : roots
  const rows = Object.values(Object.groupBy(peers, (n) => n.row))
  const { empty, displayType } = analysis.metrics
  return { map, rows, free: empty * area(map), displayType }
}

// No labels or votes enter the decision. Match IDs only across the two layouts.
function compare(f, a) {
  const promoted = []
  for (const row of a.rows) {
    if (row.length !== 1 || row[0].leaf) continue
    const after = row[0]
    const before = f.rows.find((r) => r.some((n) => n.id === after.id))
    if (before.length < 2) continue
    const prior = before.find((n) => n.id === after.id)
    if (after.width > prior.width)
      promoted.push({ id: after.id, from: expansion(prior), to: expansion(after) })
  }
  const { leafWidth, leafHeight } = f.map.options
  return {
    rows: [f.rows.length, a.rows.length],
    type: [f.displayType, a.displayType],
    saved: (f.free - a.free) / (leafHeight * leafWidth),
    promoted,
    relief: Math.max(0, ...promoted.map((p) => p.from - p.to)),
  }
}

const more = (r) => r.rows[1] > r.rows[0]
const readable = (r) => band(r.type[1]) >= band(r.type[0])
const select = (r, minimum = 1) => more(r) && r.relief > 0 && r.saved >= minimum && readable(r)

export { measure, compare, more, select }
export const choose = (geometry) => (select(geometry) ? 'adaptive' : 'flush')
