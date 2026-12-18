import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { read } from '../cli/data.mjs'
import { defaults, frames, layout, renderSvg } from '../dist/index.js'
import { validate } from '../dist/evaluation/index.js'
import { steps } from '../dist/experiments/sequence.js'
import { geometryId, fingerprint } from '../dist/experiments/hash.js'

// Reuse the study's original fingerprints without regenerating the measurements or ballots.
const results = (name) => JSON.parse(readFileSync('research/results/' + name + '.json', 'utf8'))
const { fresh, edits } = results('r6')
const probes = results('r6-new-models')
const extra = results('r6-new').fresh
assert.equal(defaults.revision, 'flush')
assert.deepEqual([fresh.length, edits.length, extra.length], [104, 48, 52])
let checked = 0
for (const cell of [...fresh, ...extra]) {
  const model = probes.find((m) => m.id === cell.id) ?? read(cell.id)
  for (const revision of ['stable', 'flush', 'adaptive']) {
    const options = { frame: frames[cell.frame] }
    if (revision !== 'flush') options.revision = revision
    function replay(input, record, previous) {
      const map = layout(input, { ...options, previous })
      const label = [cell.id, cell.frame, revision, record.step ?? 'fresh'].join(' ')
      assert.equal(map.options.revision, revision, label)
      assert.equal(map.stats.fallback, false, label)
      assert.deepEqual(validate(input, map), [], label)
      const expected = record[revision]
      assert.equal(fingerprint(renderSvg(map)), expected.svg, label)
      if (expected.geometry) assert.equal(geometryId(map), expected.geometry, label)
      checked++
      return map
    }
    const original = replay(model, cell)
    for (const sequence of model.editSequences ?? []) {
      let prior = original
      const series = steps(model, sequence)
      for (const [i, step] of sequence.steps.entries()) {
        const record = edits.find(
          (e) =>
            e.id === cell.id && e.frame === cell.frame && e.sequence === sequence.id && e.step === step.id,
        )
        assert.ok(record, 'Missing recorded edit ' + step.id)
        prior = replay(series[i + 1], record, prior)
      }
    }
  }
}
assert.equal(checked, (fresh.length + extra.length + edits.length) * 3)
console.log('Reproduced ' + checked + ' fresh and edited drawings with Flush as the default.')
