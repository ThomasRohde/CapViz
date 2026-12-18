// Verify the shipped selector directly against the pre-integration study, not its own predictions.
import assert from 'node:assert/strict'
import { dir, readJson, models } from './auto-study/archive.mjs'
import { defaults, frames, layout, renderSvg } from 'capviz'
import { validate } from 'capviz/evaluation'
import { fingerprint } from '../dist/experiments/hash.js'
import { choose } from './auto-study/rule.mjs'

assert.equal(defaults.revision, 'flush')
const { records } = readJson(dir + 'predictions.json')
assert.equal(records.length, 288)
const checked = new Set()
let adaptive = 0
for (const r of records) {
  const key = r.id + ' / ' + r.frame
  const m = models.get(r.id)
  assert.ok(m && Object.hasOwn(frames, r.frame) && !checked.has(key), key)
  checked.add(key)
  const map = layout(m, { revision: 'auto', frame: frames[r.frame] })
  assert.equal(map.stats.fallback, false, key)
  assert.deepEqual(validate(m, map), [], key)
  assert.equal(map.options.revision, 'auto', key)
  const decision = map.auto
  assert.equal(decision.rule, 'auto-v1', key)
  assert.equal(choose(r), r.auto, key)
  assert.equal(decision.selected, r.auto, key)
  const c = decision.comparison
  assert.deepEqual(c.rows, r.rows, key)
  assert.deepEqual(c.displayType, r.type, key)
  assert.equal(c.savedLeafAreas, r.saved, key)
  assert.equal(c.relief, r.relief, key)
  assert.equal(c.groupId, r.promoted.find((p) => r.relief > 0 && p.from - p.to === r.relief)?.id, key)
  assert.equal(fingerprint(renderSvg(map)), r[r.auto].svg, key)
  if (decision.selected === 'adaptive') adaptive++
}
assert.equal(adaptive, 16)
console.log(
  'Verified all ' +
    checked.size +
    ' Auto decisions, measurements and drawings. ' +
    adaptive +
    ' selected Adaptive Flush.',
)
