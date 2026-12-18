import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { read } from '../cli/data.mjs'
import { asModel, layout as compute, frames, renderSvg, LayoutError } from '../dist/index.js'
import { validate, whitespace, geometry, trajectory } from '../dist/evaluation/index.js'
import { manualReference } from '../dist/experiments/manual.js'
import { steps } from '../dist/experiments/sequence.js'

const f = JSON.parse(readFileSync('docs/matched-rows-bank.json'))
const reference = { fontSize: 10, leafWidth: 96, leafHeight: 48, gap: 8, padding: 8, titleHeight: 30 }
const leaf = (id, name = id) => ({ id, name })
const algorithms = ['balanced', 'ordered', 'matched', 'capviz']
const layout = (input, options = {}) =>
  compute(input, { revision: process.env.CAPVIZ_REVISION, ...options })
test('October reference geometry at every published width including infeasibility', () => {
  for (const [w, size] of Object.entries(f.reference.expectedSizesByWidth)) {
    const opts = { ...reference, maxWidth: +w, algorithm: 'matched' }
    if (!size) {
      for (const algorithm of algorithms)
        assert.throws(
          () => layout(f.tree, { ...opts, algorithm }),
          (e) => e.code === 'width-infeasible',
        )
      continue
    }
    const m = layout(f.tree, opts)
    assert.deepEqual(validate(f.tree, m), [])
    assert.deepEqual([m.width, m.height], size)
    if (+w === 498) {
      assert.equal(m.stats.retainedSizes, 131)
      assert.equal(m.stats.finalists, 5)
      assert.equal(geometry(m).metrics.rootMismatch, 10)
      const candidate = layout(f.tree, { ...opts, algorithm: 'capviz' })
      assert.ok(geometry(candidate).metrics.rootMismatch <= 10)
      assert.ok(candidate.height <= 568)
    }
  }
})
test('all development data and target frames pass the spatial audit', () => {
  for (const { id, split } of read('catalog')) {
    if (split !== 'development') continue
    const m = read(id),
      snapshot = JSON.stringify(m)
    for (const frame of Object.values(frames)) {
      const result = layout(m, { frame })
      assert.deepEqual(validate(m, result), [], id)
      assert.ok(!result.stats.exhausted, id)
      assert.ok(result.stats.maxFrontier <= result.options.frontier)
      assert.ok(result.stats.maxBeam <= 32)
      assert.ok(result.stats.attempts <= result.options.budget)
    }
    assert.equal(JSON.stringify(m), snapshot)
  }
})
test('all algorithms preserve geometry on repeated calls and serialized input', () => {
  for (const algorithm of algorithms) {
    const m = read('uneven-forest'),
      options = { algorithm, frontier: 12 }
    const a = layout(m, options),
      b = layout(structuredClone(m), options)
    assert.deepEqual(a, b)
    assert.deepEqual(validate(m, JSON.parse(JSON.stringify(b))), [])
    assert.equal(renderSvg(a), renderSvg(b))
  }
})
test('manual reference permits reserved inner space without changing the engine contract', () => {
  const m = read('gallery-36'),
    l = manualReference(m, read('manual-gallery'))
  assert.deepEqual([l.width, l.height], [1064, 624])
  assert.deepEqual(l.diagnostics, [])
  assert.ok(validate(m, l).some((d) => d.code === 'insets'))
})
test('reject malformed settings, shared ids, cycles and invalid prior geometry', () => {
  const a = leaf('x')
  a.children = [a]
  for (const v of [[], {}, null, a, [leaf('x'), leaf('x')], { ...leaf('y'), children: 'oops' }])
    assert.throws(() => layout(v), LayoutError)
  for (const opts of [
    { gap: -1 },
    { maxWidth: Infinity },
    { fontSize: NaN },
    { budget: 1.5 },
    { frame: null },
    { previous: { nodes: [{}] } },
    { algorithm: 'bogus' },
    { locks: [{ id: 'a' }] },
  ])
    assert.throws(() => layout(leaf('a'), opts), LayoutError)
})
test('explicit search budget fallback returns a valid independent baseline', () => {
  const model = read('care'),
    expected = layout(model, { algorithm: 'balanced' })
  for (const algorithm of algorithms.slice(1)) {
    const l = layout(model, { algorithm, budget: 3 })
    assert.equal(l.stats.fallback, true)
    assert.equal(l.diagnostics[0].code, 'fallback')
    assert.deepEqual(l.nodes, expected.nodes)
    assert.ok(l.stats.attempts <= 3)
  }
})
test('supports forests, depth and collapse without hiding malformed subtrees', () => {
  const m = read('care')
  const l = layout(m, { depth: 2, collapsed: ['care-1'] })
  assert.ok(l.nodes.every((n) => n.depth <= 2))
  assert.equal(l.nodes[0].collapsed, true)
  assert.deepEqual(validate(m, l), [])
  assert.equal(layout(m, { depth: 1 }).nodes.length, m.roots.length)
  assert.deepEqual(asModel(f.tree).roots, [f.tree])
})
test('very deep hierarchies need no recursive placement stack', () => {
  let m = leaf('base')
  for (let j = 0; j < 1800; j++) m = { ...leaf('g' + j), children: [m] }
  const l = layout(m)
  assert.equal(l.nodes.length, 1801)
  assert.deepEqual(validate(m, l), [])
})
test('independent audit detects post-layout corruption and verifies hard bounds', () => {
  const m = [leaf('first'), leaf('second')],
    l = layout(m, { frame: { width: 600, height: 100 } })
  assert.equal(l.nodes[1].y, 0)
  const detect = (fn, code) => {
    const x = structuredClone(l)
    fn(x)
    assert.ok(
      validate(m, x).some((d) => d.code === code),
      code,
    )
  }
  detect((l) => l.nodes.pop(), 'missing-node')
  detect((l) => l.nodes.push(l.nodes[0]), 'duplicate-node')
  detect((l) => (l.nodes[1].x = 0), 'overlap')
  detect((l) => l.nodes[1].x--, 'gap')
  detect((l) => (l.nodes[0].y = NaN), 'invalid-coordinate')
  detect((l) => l.nodes[0].width++, 'leaf-size')
  detect((l) => (l.nodes[0].name = 'Changed'), 'label-content')
  detect((l) => l.nodes[0].localX++, 'relative-coordinate')
  detect((l) => (l.nodes[0].label.lines[0] = 'wrong'), 'label-bounds')
  detect((l) => (l.nodes[0].x = 500), 'reading-order')
  detect((l) => (l.nodes[0].x = 500), 'containment')
  assert.ok(validate(m, l, { locked: [{ ...l.nodes[0], x: 20 }] }).some((d) => d.code === 'placement'))
})
test('labels are XML-escaped, fixed boxes report overflow', () => {
  const m = leaf('a&b', '</text><script>alert(1)</script>')
  const l = layout(m, { leafWidth: 40, leafHeight: 16 })
  assert.ok(l.diagnostics.some((d) => d.code === 'label-overflow'))
  assert.ok(validate(m, l).some((d) => d.code === 'label-overflow'))
  assert.ok(!renderSvg(l).includes('<script>'))
  const group = { ...leaf('g', 'This is a very long title for a branch'), children: [leaf('s')] }
  assert.ok(validate(group, layout(group, { titleHeight: 10 })).some((d) => d.code === 'title-overflow'))
})
test('empty-space calculation excludes reserved gutters and detects connected holes', () => {
  const box = { x: 0, y: 0, width: 100, height: 100 }
  const parts = [
    { ...box, width: 45 },
    { ...box, x: 55, width: 45 },
  ]
  assert.equal(whitespace(box, parts, 10).free, 0)
  const w = whitespace(box, [{ ...box, x: 40, width: 20 }], 0)
  assert.equal(w.free, 8000)
  assert.equal(w.largest.width, 40)
  assert.equal(w.components, 2)
  assert.equal(w.fragmentation, 0.5)
})
test('edit playback is immutable, measures drift and preserves equal layouts', () => {
  const m = read('care'),
    models = steps(m, m.editSequences[0]),
    maps = []
  for (const model of models) {
    const l = layout(model, { previous: maps.at(-1) })
    assert.deepEqual(validate(model, l), [])
    maps.push(l)
  }
  const t = trajectory(maps)
  assert.equal(t.length, 6)
  assert.equal(t[0].drift, 0)
  assert.equal(t[2].stepMovement, 0)
  assert.ok(t.at(-1).path > 0)
  assert.deepEqual(m, read('care'))
})
test('seeded trees survive constrained widths, small budgets and odd gaps', () => {
  let state = 17
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  function node(depth = 0) {
    const n = leaf('x' + state, 'Node')
    const k = next()
    if (depth < 4 && k > 0.35)
      n.children = Array.from({ length: Math.ceil(next() * 4) }, () => node(depth + 1))
    return n
  }
  for (let i = 0; i < 80; i++) {
    const m = [node(), node(), node()]
    const options = {
      maxWidth: 300 + Math.floor(next() * 620),
      gap: i % 9,
      padding: i % 13,
      algorithm: algorithms[i % 4],
      budget: 12000,
    }
    const result = layout(m, options)
    assert.deepEqual(validate(m, result), [], 'Seeded model ' + i)
  }
})
