import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize, analyze } from '../tools/preferences.mjs'
const vote = (id, choice, role = 'human', family = 'A', pairId = 'e') => ({
  reviewer: { type: role, id },
  choice,
  source: { family, split: 'development', id: family },
  pairId,
  sides: [
    { variant: 'flush', metrics: { empty: 0.2 } },
    { variant: 'ordered', metrics: { empty: 0.5 } },
  ],
})
test('calibration keeps role provenance, repeats, ties, neither and equal family weighting', () => {
  const repeat = vote('y', 'B')
  repeat.sides.reverse()
  const records = [
    vote('x', 'A'),
    vote('y', 'A'),
    repeat,
    vote('q', 'B', 'agent'),
    vote('x', 'B', 'human', 'B', 'b'),
    vote('t', 'tie', 'human', 'B', 'b'),
    vote('n', 'reject both', 'human', 'B', 'b'),
  ]
  const h = summarize(records)
  assert.equal(h.repeats, 1)
  assert.equal(h.repeatAgreements, 1)
  assert.equal(h.total.n, 5)
  assert.equal(h.total.ties, 1)
  assert.equal(h.total.neither, 1)
  assert.ok(Math.abs(h.equalFamilyNet - 1 / 3) < 1e-10)
  assert.equal(h.predictors.find((x) => x.field === 'empty').decisive, 3)
  assert.equal(summarize(records, { role: 'agent' }).total.net, -1)
  assert.equal(summarize(records, { split: 'held-out' }).equalFamilyNet, null)
})
test('archived blind review outcomes can be recalculated from randomized sides', () => {
  const files = ['raven', 'pine'].map((x) => 'research/reviews/held/holdout_' + x + '.json')
  assert.equal(analyze(files, { role: 'agent' }).total.n, 0)
  const q = analyze(files, { role: 'agent', candidate: 'capviz' })
  assert.equal(q.families.length, 8)
  assert.equal(q.total.wins, 9)
  assert.equal(q.total.losses, 7)
  assert.deepEqual(q.familyBootstrap95, [-0.5, 0.75])
  assert.equal(analyze(files, {}).total.n, 0)
})
