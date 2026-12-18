import assert from 'node:assert/strict'
import test from 'node:test'
import { read } from '../cli/data.mjs'
import { defaults, frames, layout, renderSvg } from '../dist/index.js'
import { evaluate, validate } from '../dist/evaluation/index.js'
import { steps } from '../dist/experiments/sequence.js'

const options = { revision: 'adaptive', frame: frames['1:1'] }
function rejects(model, previous, code) {
  const { violations, analysis } = evaluate(model, previous)
  assert.ok(
    violations.some((v) => v.code === code),
    JSON.stringify(violations),
  )
  assert.equal(analysis, null)
  assert.throws(() => layout(model, { ...options, previous }), { code: 'invalid-previous' })
}

test('the forest canvas stays tight for stretched, flat and single-root maps', () => {
  for (const revision of ['flush', 'adaptive']) {
    for (const m of [
      read('telecom'),
      read('grid'),
      [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
    ]) {
      const l = layout(m, { ...options, revision })
      for (const key of ['width', 'height']) rejects(m, { ...l, [key]: l[key] + 900 }, 'insets')
      assert.deepEqual(validate(m, { ...l, nodes: l.nodes.slice().reverse() }), [])
    }
    const model = read('grid')
    const map = layout(model, { revision })
    const root = map.nodes[0]
    root.fit = { width: root.width, height: root.height }
    root.height += 10
    map.height += 10
    rejects(model, map, 'insets')
  }
})

test('recompute every fit from child rows, including nested groups, before evaluation or reuse', () => {
  const model = read('telecom')
  for (const revision of ['flush', 'adaptive']) {
    const l = layout(model, { ...options, revision, frame: frames['16:9'] })
    const nested = l.nodes.find((n) => n.fit && n.parentId)
    assert.ok(nested)
    for (const fit of [
      undefined,
      null,
      { width: 9000, height: 9000 },
      { ...nested.fit, width: nested.fit.width - 1 },
      { ...nested.fit, height: nested.fit.height - 1 },
      { ...nested.fit, height: NaN },
    ]) {
      const copy = structuredClone(l)
      copy.nodes.find((n) => n.id === nested.id).fit = fit
      rejects(model, copy, 'invalid-fit')
    }
    for (const leaf of [true, false]) {
      const copy = structuredClone(l),
        n = copy.nodes.find((x) => x.leaf === leaf && !x.fit)
      n.fit = { width: n.width, height: n.height }
      rejects(model, copy, 'invalid-fit')
    }
  }
  for (const opts of [{}, { ...options, budget: 0 }, { ...options, algorithm: 'balanced' }]) {
    const map = layout(model, opts)
    map.nodes[0].fit = { width: 1, height: 1 }
    rejects(model, map, 'invalid-fit')
  }
})

test('adaptive preserves modest alignment, recomposes the square map, and rejects excessive stretch', () => {
  assert.equal(defaults.revision, 'stable')
  const m = read('telecom')
  assert.equal(renderSvg(layout(m, { revision: 'flush' })), renderSvg(layout(m, { revision: 'adaptive' })))
  const original = layout(m, { ...options, revision: 'flush' }),
    adaptive = layout(m, options)
  assert.ok(original.nodes.some((n) => n.fit && n.height - n.fit.height > 400))
  assert.ok(original.nodes.some((n, i) => n.row !== adaptive.nodes[i].row))
  const metrics = (l) => evaluate(m, l).analysis.metrics
  assert.ok(metrics(adaptive).largestHole < metrics(original).largestHole)
  assert.equal(metrics(adaptive).worstMismatch, 0)
  original.options.revision = 'adaptive'
  rejects(m, original, 'invalid-fit')
})

test('adaptive respects the joint area and pitch bounds, preserves order, and replays its own geometry', () => {
  for (const { id } of read('catalog').filter((x) => x.id !== 'enterprise-1700')) {
    const model = read(id)
    for (const frame of Object.values(frames)) {
      const o = { ...options, frame },
        map = layout(model, o)
      assert.deepEqual(validate(model, map), [], id)
      assert.ok(!map.stats.fallback && map.stats.attempts <= map.options.budget)
      assert.deepEqual(layout(model, { ...o, previous: structuredClone(map) }).nodes, map.nodes, id)
      for (const n of map.nodes.filter((n) => n.fit)) {
        assert.ok(!n.leaf)
        assert.ok(n.height - n.fit.height <= map.options.leafHeight + map.options.gap)
        assert.ok(n.width - n.fit.width <= (map.options.leafWidth + map.options.gap) / 2)
        assert.ok(n.width * n.height <= 1.5 * n.fit.width * n.fit.height)
      }
    }
  }
})

test('width, odd pitches, depth, collapse and late budget exhaustion remain valid', () => {
  const model = read('care')
  for (const extra of [
    { maxWidth: 820, gap: 9, padding: 7, leafWidth: 174, leafHeight: 67 },
    { depth: 2, collapsed: ['care-1'] },
    { gap: 0, padding: 0 },
  ]) {
    const l = layout(model, { ...options, ...extra })
    assert.deepEqual(validate(model, l), [])
    if (extra.maxWidth) assert.ok(l.width <= extra.maxWidth)
  }
  const budget = layout(model, options).stats.attempts - 1
  const fallback = layout(model, { ...options, budget })
  assert.ok(fallback.stats.fallback && fallback.stats.attempts <= budget)
  assert.deepEqual(fallback.nodes, layout(model, { algorithm: 'balanced', frame: options.frame }).nodes)
  assert.deepEqual(validate(model, fallback), [])
})

test('each edit uses the actual previous boxes and a new domain can wrap without moving existing nodes', () => {
  const m = read('care')
  let previous, movement
  for (const model of steps(m, m.editSequences[0])) {
    const l = layout(model, { ...options, frame: frames.A4, previous })
    const result = evaluate(model, l, previous)
    assert.deepEqual(result.violations, [])
    movement = result.analysis.metrics.motion
    previous = l
  }
  assert.equal(movement, 0)
})
