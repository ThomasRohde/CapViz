// Retrospective research on fresh maps only. Use npm run build first.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { read } from '../cli/data.mjs'
import { frames, layout, renderSvg } from '../dist/index.js'
import { evaluate } from '../dist/evaluation/index.js'
import { fingerprint } from '../dist/experiments/hash.js'
import { scoreSix } from './score-six.mjs'

const results = (name) => JSON.parse(readFileSync('research/results/' + name + '.json', 'utf8'))
const probes = results('r6-new-models')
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
const policies = {
  'Any row change': (r) => r.rearranged,
  'More domain rows': more,
  'Wider solo group and one leaf saved': (r) => more(r) && r.promoted.length > 0 && r.saved >= 1,
  'Also reduce its expansion': (r) => more(r) && r.relief > 0 && r.saved >= 1,
  'Also keep type band': (r) => select(r),
  'Half leaf threshold': (r) => select(r, 0.5),
  'Two leaf threshold': (r) => select(r, 2),
  'Minimum 0.10 ratio reduction': (r) => select(r) && r.relief >= 0.1,
  'Existing Auto preview': (r) => r.preview,
}
const records = [],
  plates = []
for (const probe of [false, true]) {
  const { fresh } = results(probe ? 'r6-new' : 'r6')
  const review = scoreSix(probe)
  for (const entry of review.rows) {
    const { id, frame, family, representative, reviews, trial } = entry
    const model = probe ? probes.find((m) => m.id === id) : read(id)
    const cell = fresh.find((c) => c.id === id && c.frame === frame)
    const pair = (target, ref) =>
      ['flush', 'adaptive'].map((revision) => measure(model, target, revision, ref?.[revision]))
    const [f, a] = pair(frames[frame], cell)
    const geometry = compare(f, a)
    const switchToAdaptive = select(geometry)
    const different = cell.adaptive.svg !== cell.flush.svg
    const votes = reviews.filter((v) => v.ranks.adaptive < v.ranks.flush).length
    const against = reviews.filter((v) => v.ranks.flush < v.ranks.adaptive).length
    if (different) assert.ok(votes >= 2 || against >= 2)
    const outcome = votes >= 2 ? 1 : against >= 2 ? -1 : 0
    const rec = {
      id,
      frame,
      family,
      probe,
      representative,
      different,
      votes,
      against,
      outcome,
      delta: entry.score.adaptive - entry.score.flush,
      preview: trial.revision === 'adaptive',
      rearranged: cell.rowChanges > 0,
      ...geometry,
      switchToAdaptive,
    }
    // Local sensitivity of the decisions, never transfer votes to the new frames.
    if (switchToAdaptive) {
      rec.nearby = [0.95, 1.05].map((factor) => {
        const { width, height } = frames[frame]
        const [left, right] = pair({ width: Math.round(width * factor), height })
        if (renderSvg(left.map) === renderSvg(right.map)) return 'same drawing'
        const next = compare(left, right)
        if (select(next)) return 'adaptive'
        if (!more(next)) return 'no extra row'
        if (!next.relief) return 'no expansion relief'
        return next.saved < 1 ? 'small saving' : 'smaller type band'
      })
    }
    records.push(rec)
    if (representative && (outcome === 1 || more(geometry))) plates.push({ model, id, frame, f, a })
  }
}
const distinct = records.filter((r) => r.representative && r.different)
assert.equal(distinct.length, 60)
assert.equal(distinct.filter((r) => r.outcome === 1).length, 15)
const tally = (rows) =>
  [rows.filter((r) => r.outcome === 1).length, rows.filter((r) => r.outcome === -1).length].join(' / ')
// Match the original review weighting. A family gets one vote regardless of its model count.
const mean = (xs) => xs.reduce((sum, n) => sum + n, 0) / xs.length
const groups = (xs, prop) => Object.values(Object.groupBy(xs, (x) => x[prop]))
function points(rows, choose) {
  const delta = groups(rows, 'family').map((family) =>
    mean(groups(family, 'id').map((model) => mean(model.map((r) => (choose(r) ? r.delta : 0))))),
  )
  return +(100 * mean(delta)).toFixed(2)
}
const report = Object.entries(policies).map(([rule, choose]) => {
  const picks = distinct.filter((r) => choose(r))
  return {
    rule,
    catalog: tally(picks.filter((r) => !r.probe)),
    newer: tally(picks.filter((r) => r.probe)),
    distinct: tally(picks),
    settings: tally(records.filter((r) => r.different && choose(r))),
    families: new Set(picks.map((r) => r.family)).size,
    catalogPoints: points(
      records.filter((r) => !r.probe),
      choose,
    ),
    newerPoints: points(
      records.filter((r) => r.probe),
      choose,
    ),
    points: points(records, choose),
  }
})
console.table(report)
console.table(
  records
    .filter((r) => r.switchToAdaptive)
    .map((r) => ({ id: r.id, frame: r.frame, narrow: r.nearby[0], wide: r.nearby[1] })),
)
mkdirSync('.tmp', { recursive: true })
writeFileSync('.tmp/auto-geometry.json', JSON.stringify({ report, records }, null, 2) + '\n')
if (process.argv.includes('--render')) {
  const { browser } = await import('./browser.mjs')
  const { sheet } = await import('./plates.mjs')
  const dir = 'research/gallery/adaptive-wins/'
  mkdirSync(dir, { recursive: true })
  const b = await browser()
  try {
    const page = await b.newPage()
    for (const { model, id, frame, f, a } of plates) {
      const w = Math.max(960, Math.max(f.map.width, a.map.width) + 26)
      const h = Math.max(f.map.height, a.map.height) + 64
      const entries = [
        { map: f.map, title: 'Flush · ' + model.name + ' · ' + frame },
        { map: a.map, title: 'Adaptive Flush · ' + model.name + ' · ' + frame },
      ]
      await sheet(page, dir + id + '-' + frame.replace(':', 'x') + '.png', entries, {
        cols: 2,
        w,
        h,
        sameScale: true,
      })
    }
  } finally {
    await b.close()
  }
}
