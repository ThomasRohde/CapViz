import test from 'node:test'
import assert from 'node:assert/strict'
import { read } from '../cli/data.mjs'
import { layout, frames, renderSvg } from '../dist/index.js'
import { evaluate, validate } from '../dist/evaluation/index.js'
import { steps } from '../dist/experiments/sequence.js'

const fixtures = read('catalog').filter((x) => x.id !== 'enterprise-1700')
test('flush stretches containers only and keeps the stable arrangement', () => {
  for (const { id } of fixtures)
    for (const frame of Object.values(frames)) {
      const m = read(id)
      const a = layout(m, { frame, revision: 'stable' }),
        b = layout(m, { frame })
      assert.deepEqual(b, layout(m, { frame, revision: 'flush' }))
      assert.deepEqual(validate(m, b), [], id)
      assert.deepEqual([b.width, b.height], [a.width, a.height], id)
      assert.equal(renderSvg(b), renderSvg(layout(structuredClone(m), { frame })))
      const before = new Map(a.nodes.map((n) => [n.id, n]))
      for (const n of b.nodes) {
        const s = before.get(n.id)
        assert.equal(n.row, s.row, id + ' ' + n.id)
        assert.ok(n.width >= s.width && n.height >= s.height, id + ' ' + n.id)
        if (n.leaf) assert.deepEqual([n.width, n.height, n.y], [s.width, s.height, s.y], id + ' ' + n.id)
        else
          assert.deepEqual(n.fit ?? { width: n.width, height: n.height }, {
            width: s.width,
            height: s.height,
          })
      }
    }
})
test('flush rows end on one line and reach the edge of their parent', () => {
  const m = read('care'),
    l = layout(m, { revision: 'flush' })
  const top = l.nodes.filter((n) => !n.parentId)
  for (const row of new Set(top.map((n) => n.row))) {
    const items = top.filter((n) => n.row === row)
    assert.equal(new Set(items.map((n) => n.y + n.height)).size, 1)
    assert.equal(Math.max(...items.map((n) => n.x + n.width)), l.width)
  }
  const hug = structuredClone(l)
  hug.nodes.find((n) => !n.leaf && n.fit).height -= 2
  assert.ok(validate(m, hug).length)
})
test('flush updates reuse the previous map as well as stable updates', () => {
  for (const id of ['retail-bank-reference', 'care']) {
    const m = read(id)
    for (const [index] of (m.editSequences ?? []).entries()) {
      const run = (revision) => {
        let previous,
          moved = 0
        for (const step of steps(m, m.editSequences[index])) {
          const map = layout(step, { revision, previous, frame: frames['1:1'] })
          const { violations, analysis } = evaluate(step, map, previous)
          assert.deepEqual(violations, [])
          if (previous) moved += analysis.metrics.motion ?? 0
          previous = map
        }
        return moved
      }
      const stable = run('stable'),
        flush = run('flush')
      assert.ok(flush <= stable * 1.25 + 8, `${id}: ${flush} vs ${stable}`)
    }
  }
})
test('a flush budget fallback keeps the hugging contract', () => {
  const m = read('care'),
    l = layout(m, { revision: 'flush', budget: 3 })
  assert.equal(l.stats.fallback, true)
  assert.deepEqual(evaluate(m, l).violations, [])
  assert.ok(l.nodes.every((n) => !n.fit))
})
