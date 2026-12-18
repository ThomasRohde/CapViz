import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decode, scoreSix } from '../tools/score-six.mjs'
import { profile, previewChoice, archetypes } from '../dist/research/archetypes.js'
import { read } from '../cli/data.mjs'
import { defaults, layout } from '../dist/index.js'

test('decode position permutations, shared drawings and ties without creating extra votes', () => {
  const choices = [{ revisions: ['stable'] }, { revisions: ['flush', 'adaptive'] }],
    p = { order: [1, 0] }
  const parse = (rank) => decode('07\t' + rank + '\tClear upper edge', p, choices, 7)
  assert.deepEqual(parse('A>B').ranks, { flush: 0, adaptive: 0, stable: 1 })
  assert.deepEqual(parse('A=B').ranks, { flush: 0, adaptive: 0, stable: 0 })
  assert.deepEqual(parse('B>A').ranks, { flush: 1, adaptive: 1, stable: 0 })
  for (const s of ['A>A', 'A', 'A>B>C', 'A>C', 'C>B', 'A>>B']) assert.throws(() => parse(s))
})

test('replay all blind ballots and repeated controls from their anonymous positions', () => {
  for (const probe of [false, true]) {
    const file = probe ? 'r6-new-review' : 'r6-review'
    const report = JSON.parse(readFileSync('research/results/' + file + '.json', 'utf8'))
    const replay = scoreSix(probe)
    const rounded = JSON.parse(
      JSON.stringify(replay, (_, v) => (typeof v === 'number' ? Number(v.toFixed(7)) : v)),
    )
    assert.deepEqual(rounded, report)
    assert.equal(report.rows.length, probe ? 52 : 104)
    assert.equal(report.rows.filter((r) => r.representative).length, probe ? 37 : 60)
    assert.equal(report.summary.raters.flatMap((r) => r.repeats).length, probe ? 0 : 12)
    assert.deepEqual(new Set(report.inputs.map((m) => m.archetype)), new Set(Object.keys(archetypes)))
    for (const row of report.rows) {
      assert.equal(row.reviews.length, row.distinct === 1 ? 0 : 3)
      assert.ok(Math.abs(Object.values(row.score).reduce((a, b) => a + b) - 1.5) < 1e-6)
      if (row.distinct === 3)
        for (const method of ['stable', 'flush', 'adaptive']) {
          const positions = row.reviews.map((v) =>
            Object.keys(v.letters).find((k) => v.letters[k].includes(method)),
          )
          assert.equal(new Set(positions).size, 3)
        }
    }
  }
})

test('the structural profile follows visible geometry, ignoring labels and identifiers', () => {
  const m = read('care')
  assert.equal(profile(m).archetype, 'uneven')
  assert.equal(profile(m, { depth: 1 }).archetype, 'flat')
  assert.equal(profile(m, { collapsed: [m.roots[0].id] }).archetype, 'mixed')
  const changed = structuredClone(m),
    stack = [...changed.roots]
  for (const n of stack) {
    n.id = 'new-' + n.id
    n.name = 'Anonymous'
    stack.push(...(n.children ?? []))
  }
  assert.deepEqual(profile(changed), profile(m))
  assert.equal(profile({ id: 'wrap', name: 'Wrap', children: m.roots }).archetype, profile(m).archetype)
})

test('the offline choice respects reading bands and requires real row changes', () => {
  const shape = profile(read('care'))
  const trial = {
    rowChanges: 0,
    stable: { svg: 'one', displayType: 14 },
    flush: { svg: 'two', maxAreaRatio: 2.4, maxAddedHeight: 140, empty: 0.3 },
    adaptive: { svg: 'three', displayType: 14, empty: 0.1 },
  }
  assert.equal(defaults.revision, 'flush')
  assert.throws(() => layout(read('care'), { revision: 'auto' }), { code: 'invalid-option' })
  assert.equal(previewChoice(shape, trial, 72).revision, 'flush')
  trial.rowChanges = 3
  assert.equal(previewChoice(shape, trial, 72).revision, 'adaptive')
  trial.adaptive.displayType = 12
  assert.equal(previewChoice(shape, trial, 72).revision, 'flush')
  assert.throws(() => previewChoice(shape, trial, 0))
})
