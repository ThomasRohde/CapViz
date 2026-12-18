import test from 'node:test'
import assert from 'node:assert/strict'
import { layout, defaults, frames } from '../dist/index.js'
import { assess, evaluate, geometry, validate, trajectory } from '../dist/evaluation/index.js'
import { steps } from '../dist/experiments/sequence.js'
import { geometryId } from '../dist/experiments/hash.js'
import { read } from '../cli/data.mjs'

const leaf = (i) => ({ id: 'c' + i, name: 'Cell ' + i })
// Enumerate every row break and child shape, with no pruning beyond
// duplicate sizes. Small by design and independent of the search code.
function exact(n, virtual = false) {
  if (!n.children) return [[defaults.leafWidth, defaults.leafHeight]]
  const choices = n.children.map((c) => exact(c))
  const sizes = new Map()
  const p = virtual ? 0 : defaults.padding
  const title = virtual ? 0 : defaults.titleHeight
  function visit(i, wide, done, w, h) {
    if (i === choices.length) {
      const box = [Math.max(wide, w) + 2 * p, done + h + title + 2 * p]
      sizes.set(box.join(','), box)
      return
    }
    for (const [x, y] of choices[i]) {
      visit(i + 1, wide, done, w + (i ? defaults.gap : 0) + x, Math.max(h, y))
      if (i) visit(i + 1, Math.max(wide, w), done + h + defaults.gap, x, y)
    }
  }
  visit(0, 0, 0, 0, 0)
  return [...sizes.values()]
}
test('independent exhaustive tiny-tree width oracle', () => {
  let cases = 0
  for (const ns of [
    [2, 3, 1],
    [1, 1, 3, 1],
    [3, 2],
    [4, 2, 2],
    [1, 4, 1],
  ]) {
    let j = 0
    const children = ns.map((n) =>
      n === 1 ? leaf(++j) : { ...leaf(++j), children: Array.from({ length: n }, () => leaf(++j)) },
    )
    const sizes = exact({ children }, true)
    for (const maxWidth of [196, 380, 404, 584, 600, 800, 1020, 1500]) {
      const min = Math.min(...sizes.filter(([w]) => w <= maxWidth).map(([, h]) => h))
      const ordered = layout(children, { algorithm: 'ordered', maxWidth })
      const selected = layout(children, { maxWidth })
      assert.equal(ordered.height, min)
      assert.ok(selected.height >= min && selected.height <= min + defaults.leafHeight + defaults.gap)
      assert.ok(sizes.some(([w, h]) => w === selected.width && h === selected.height))
      assert.deepEqual(validate(children, selected), [])
      cases++
    }
  }
  assert.equal(cases, 40)
})
test('a deliberate column has no stray narrow row', () => {
  const l = layout(
    Array.from({ length: 7 }, (_, i) => leaf(i)),
    { maxWidth: 176 },
  )
  const m = geometry(l).metrics
  assert.equal(m.singletons, 7)
  assert.equal(m.orphanRows, 0)
  assert.equal(m.largestHole, 0)
  const three = layout([leaf(1), leaf(2), leaf(3)], { algorithm: 'ordered', maxWidth: 360 })
  assert.deepEqual(
    three.nodes.map((n) => n.row),
    [0, 0, 1],
  )
  assert.equal(geometry(three).metrics.orphanRows, 1)
})
test('correctness and reading take priority, fallbacks stay visible', () => {
  const model = read('grid')
  const x = layout(model, { budget: 0, frame: { width: 300, height: 180 } })
  const info = evaluate(model, x)
  const q = assess(x, info.analysis, info.violations)
  assert.equal(q.first, 'reading')
  assert.equal(q.comparable, false)
  const bad = layout(model, { fontSize: 42 })
  const v = evaluate(model, bad)
  assert.equal(assess(bad, v.analysis, v.violations).first, 'correctness')
})
test('bank change keeps the grid under bounded local repair', () => {
  const m = read('retail-bank-reference')
  const maps = []
  for (const model of steps(m, m.editSequences[0])) {
    const result = layout(model, { frame: frames['1:1'], previous: maps.at(-1) })
    assert.deepEqual(validate(model, result), [])
    maps.push(result)
  }
  const t = trajectory(maps)
  assert.ok(t[1].stepMovement < 5)
  assert.equal(t[2].stepMovement, 0)
  assert.equal(maps[0].width, maps[1].width)
  assert.equal(maps[0].height, maps[1].height)
})
test('configuration and texts cannot silently change the contract', () => {
  assert.throws(() => layout(leaf(1), { pinned: [] }), { code: 'unsupported-option' })
  assert.throws(() => layout({ id: 'a', name: 'A\u0000B' }), { code: 'invalid-text' })
  assert.throws(() => layout({ id: 'b', name: '\ud800' }), { code: 'invalid-text' })
  const n = { id: 'a', name: 'Space 🌎' }
  assert.equal(layout(n).nodes[0].name, n.name)
})
test('neighbour reservation is deterministic, including under narrow beams', () => {
  const m = read('retail-bank-reference')
  for (const neighbourRetention of [true, false]) {
    const options = { neighbourRetention, frontier: 4 }
    const a = layout(m, options)
    assert.equal(geometryId(a), geometryId(layout(m, options)))
    assert.equal(a.stats.heightMatches > 0, neighbourRetention)
    assert.ok(a.stats.maxFrontier <= 4)
  }
})
