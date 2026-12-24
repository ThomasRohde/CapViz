import test from 'node:test'
import assert from 'node:assert/strict'
import { read } from '../cli/data.mjs'
import { frames, layout, renderSvg } from '@trohde/capviz'
import { validate } from '@trohde/capviz/evaluation'
import { measure, compare, choose } from '../tools/auto-study/rule.mjs'

const auto = { revision: 'auto', frame: frames['1:1'] }
const telecom = read('telecom')

test('Flush stays the default and Auto preserves the explicit request and rendered decision', () => {
  const ordinary = layout(telecom)
  assert.equal(ordinary.options.revision, 'flush')
  assert.equal(ordinary.auto, undefined)
  for (const [id, frame, selected] of [
    ['telecom', '1:1', 'adaptive'],
    ['telecom', '16:9', 'flush'],
    ['grid', '4:3', 'adaptive'],
    ['care', '1:1', 'flush'],
    ['port', 'A4', 'flush'],
  ]) {
    const model = read(id),
      target = frames[frame]
    const map = layout(model, { revision: 'auto', frame: target })
    const frozen = compare(measure(model, target, 'flush'), measure(model, target, 'adaptive'))
    assert.equal(map.options.revision, 'auto')
    assert.equal(map.auto.rule, 'auto-v1')
    assert.equal(map.auto.selected, selected)
    assert.equal(map.auto.selected, choose(frozen))
    assert.equal(map.auto.comparison.savedLeafAreas, frozen.saved)
    assert.equal(map.auto.comparison.relief, frozen.relief)
    assert.equal(renderSvg(map), renderSvg(layout(model, { frame: target, revision: selected })))
    assert.deepEqual(validate(model, map), [])
    assert.deepEqual(layout(model, map.options), map)
    if (id === 'care') assert.match(map.auto.reason, /text size band/)
  }
  assert.throws(() => layout(telecom, { ...auto, algorithm: 'ordered' }), { code: 'invalid-option' })
})

test('Auto preserves constraints, collapse and odd pitches without expanding the selected layout again', () => {
  for (const extra of [
    { maxWidth: 880 },
    { depth: 1 },
    { collapsed: [telecom.roots[0].id] },
    { gap: 7, padding: 13, leafWidth: 179, leafHeight: 71 },
    { frontier: 5, neighbourRetention: false },
  ]) {
    const options = { ...auto, ...extra }
    const result = layout(telecom, options)
    const explicit = layout(telecom, { ...options, revision: result.auto.selected })
    assert.deepEqual(result.nodes, explicit.nodes)
    assert.deepEqual(validate(telecom, result), [])
  }
})

test('Auto uses a prior choice for edits, including serialized layouts, without a new comparison', () => {
  const edited = structuredClone(telecom)
  edited.roots[0].name = 'Updated network'
  for (const revision of ['auto', 'flush', 'adaptive', 'stable']) {
    const previous = JSON.parse(JSON.stringify(layout(telecom, { ...auto, revision })))
    const selected = ['auto', 'adaptive'].includes(revision) ? 'adaptive' : 'flush'
    const next = layout(edited, { ...auto, previous })
    assert.equal(next.auto.selected, selected)
    assert.equal(next.auto.comparison, undefined)
    assert.deepEqual(next.nodes, layout(edited, { ...auto, previous, revision: selected }).nodes)
    assert.deepEqual(validate(edited, next), [])
  }
  for (const change of [
    (m) => delete m.auto,
    (m) => (m.auto.selected = 'stable'),
    (m) => (m.auto.rule = 'unknown'),
    (m) => m.nodes.find((n) => n.fit).fit.height++,
  ]) {
    const previous = layout(telecom, auto)
    change(previous)
    assert.ok(validate(telecom, previous).length)
    assert.throws(() => layout(edited, { ...auto, previous }), { code: 'invalid-previous' })
  }
})

test('Auto gates validation and both budget fallbacks, preserving the selected map diagnostics', () => {
  const limited = layout(telecom, { ...auto, budget: 0 })
  assert.equal(limited.stats.fallback, true)
  assert.equal(limited.auto.selected, 'flush')
  assert.deepEqual(validate(telecom, limited), [])
  const budget = layout(telecom, { frame: auto.frame }).stats.attempts
  const keep = layout(telecom, { ...auto, budget })
  assert.equal(keep.stats.fallback, false)
  assert.equal(keep.auto.selected, 'flush')
  assert.match(keep.auto.reason, /Adaptive Flush reached/)
  assert.deepEqual(validate(telecom, keep), [])
  const tiny = layout(telecom, { ...auto, leafHeight: 5 })
  assert.equal(tiny.auto.selected, 'flush')
  assert.equal(tiny.auto.comparison, undefined)
  assert.ok(validate(telecom, tiny).some((d) => d.code === 'label-overflow'))
})
