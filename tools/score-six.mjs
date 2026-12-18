import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { defaults } from '../dist/index.js'
import { profile, previewChoice, stretchOnly } from '../dist/research/archetypes.js'
import { read } from '../cli/data.mjs'

const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const methods = ['stable', 'flush', 'adaptive']
const pairs = [
  ['flush', 'stable'],
  ['adaptive', 'stable'],
  ['adaptive', 'flush'],
]
const keyed = (fn) => Object.fromEntries(methods.map((m) => [m, fn(m)]))
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
const group = (xs, key) => Object.groupBy(xs, (x) => x[key])
const grouped = (xs, key, fn) =>
  Object.fromEntries(Object.entries(group(xs, key)).map(([k, g]) => [k, fn(g)]))
const balance = (rows, metric) =>
  mean(
    Object.values(group(rows, 'family')).map((f) =>
      mean(Object.values(group(f, 'id')).map((model) => mean(model.map(metric)))),
    ),
  )
const preference = (a, b) => (a === b ? 0.5 : a < b ? 1 : 0)
const margin = (r, a, b) => Math.sign(r[b] - r[a])
const byRank = (r) => keyed((m) => mean(methods.filter((k) => k !== m).map((k) => preference(r[m], r[k]))))
const maximize = (score) => methods.filter((m) => Math.max(...Object.values(score)) - score[m] < 1e-9)
const rates = (rows) => keyed((m) => balance(rows, (row) => row.score[m]))
const totals = (rows) => ({
  families: new Set(rows.map((r) => r.family)).size,
  models: new Set(rows.map((r) => r.id)).size,
  frames: rows.length,
  automatic: rows.filter((r) => !r.reviews.length).length,
  preference: rates(rows),
})
const keyFor = (c) => c.id + '@' + c.frame

export function decode(line, plate, variants, no) {
  const [id, rank, reason, ...rest] = line.split('\t')
  assert.equal(Number(id), no)
  assert.ok(reason?.trim() && !rest.length && /^[ABC]([>=][ABC])+$/.test(rank), 'Malformed vote ' + line)
  assert.deepEqual([...rank].filter((x) => 'ABC'.includes(x)).sort(), [
    ...'ABC'.slice(0, plate.order.length),
  ])
  assert.deepEqual(
    plate.order.slice().sort(),
    variants.map((_, i) => i),
  )
  const levels = rank.split('>')
  const ranks = {}
  for (const [j, index] of plate.order.entries())
    for (const method of variants[index].revisions)
      ranks[method] = levels.findIndex((s) => s.includes('ABC'[j]))
  assert.deepEqual(Object.keys(ranks).sort(), methods.slice().sort())
  const letters = Object.fromEntries(plate.order.map((index, j) => ['ABC'[j], variants[index].revisions]))
  return { no, rank, reason, ranks, letters }
}

// Resample families, retaining all their frames and all three ballots together.
function interval(deltas) {
  let seed = 90363
  const samples = Array.from({ length: 5000 }, () =>
    mean(
      deltas.map(() => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return deltas[Math.floor((seed / 2 ** 32) * deltas.length)]
      }),
    ),
  ).sort((a, b) => a - b)
  return [samples[124], samples[4874]]
}
const contrast = (rows, a, b) => {
  const perFamily = Object.values(group(rows, 'family')).map((rs) =>
    balance(rs, (r) => r.score[a] - r.score[b]),
  )
  return { difference: mean(perFamily), interval: interval(perFamily) }
}

export function scoreSix(probe = false) {
  const lab = probe ? 'research/reviews/r6-new/' : 'research/reviews/r6/'
  const { fresh, checks } = json(probe ? 'research/results/r6-new.json' : 'research/results/r6.json')
  assert.deepEqual(checks, { identicalRepeats: true, violations: 0, fallbacks: 0, inkOverflow: 0 })
  const { cases, identical, panels } = json(lab + 'manifest.json')
  const assigned = new Map()
  for (const [i, c] of cases.entries()) {
    c.reviews = []
    for (const spec of c.specs) {
      assert.ok(!assigned.has(spec))
      assigned.set(spec, i)
    }
  }
  const raters = panels.map((deck, i) => {
    const lines = readFileSync(lab + 'r' + (i + 1) + '.tsv', 'utf8')
      .trimEnd()
      .split(/\r?\n/)
    assert.equal(lines.length, deck.length)
    const first = new Map(),
      repeats = []
    for (const [j, p] of deck.entries()) {
      const c = cases[p.index],
        vote = decode(lines[j], p, c.options, j + 1)
      if (!p.repeat) {
        assert.ok(!first.has(p.index))
        first.set(p.index, vote)
        c.reviews.push(vote)
      } else {
        const origin = first.get(p.index)
        const top = (v) => methods.filter((m) => v.ranks[m] === 0).join(',')
        repeats.push({
          first: origin.no,
          again: j + 1,
          top: top(origin) === top(vote),
          ranking: methods.every((m) => origin.ranks[m] === vote.ranks[m]),
        })
      }
    }
    assert.equal(first.size, cases.length)
    return { id: i + 1, repeats }
  })
  const inputs = probe
    ? json('research/results/r6-new-models.json').map((m) => ({
        id: m.id,
        family: m.id,
        name: m.name,
        ...profile(m),
      }))
    : read('catalog').map(({ id, family, name }) => ({ id, family, name, ...profile(read(id)) }))
  const index = new Map(inputs.map((x) => [x.id, x]))
  const allTie = keyed(() => 0.5)
  const rows = fresh.map((cell) => {
    const spec = keyFor(cell),
      shape = index.get(cell.id)
    const c = cases[assigned.get(spec)]
    if (!c) {
      assert.ok(identical.includes(spec))
      assert.equal(new Set(methods.map((m) => cell[m].svg)).size, 1)
    } else {
      assert.equal(c.reviews.length, panels.length)
      for (const m of methods) assert.equal(c.options.find((x) => x.revisions.includes(m)).svg, cell[m].svg)
    }
    const reviews = c?.reviews ?? [],
      votes = reviews.map((v) => byRank(v.ranks))
    const score = c ? keyed((m) => mean(votes.map((v) => v[m]))) : allTie
    const trial = previewChoice(shape, cell, defaults.leafHeight + defaults.gap)
    const first = stretchOnly(shape, cell, defaults.leafHeight + defaults.gap)
    return {
      id: cell.id,
      family: shape.family,
      frame: cell.frame,
      archetype: shape.archetype,
      distinct: c?.options.length ?? 1,
      representative: c?.specs[0] === spec,
      reviews,
      score,
      top: maximize(score),
      trial,
      first,
    }
  })
  assert.equal(assigned.size + identical.length, rows.length)
  const distinct = rows.filter((r) => r.representative)
  assert.equal(distinct.length, cases.length)
  const headToHead = {}
  for (const [a, b] of pairs) {
    const counts = { win: 0, loss: 0, tie: 0, split: 0, identical: 0, ballots: [0, 0, 0] }
    for (const r of distinct) {
      const c = cases[assigned.get(keyFor(r))]
      if (c.options.some((o) => o.revisions.includes(a) && o.revisions.includes(b))) {
        counts.identical++
        continue
      }
      const votes = r.reviews.map((v) => margin(v.ranks, a, b))
      for (const v of votes) counts.ballots[1 - v]++
      const [w, t, l] = [1, 0, -1].map((x) => votes.filter((y) => x === y).length)
      counts[w >= 2 ? 'win' : l >= 2 ? 'loss' : t >= 2 ? 'tie' : 'split']++
    }
    headToHead[a + ' vs ' + b] = counts
  }
  for (const [i, r] of raters.entries())
    r.preference = keyed((m) =>
      balance(rows, (x) => (x.reviews.length ? byRank(x.reviews[i].ranks)[m] : 0.5)),
    )
  const votes = distinct.map((r) => r.reviews.map((v) => methods.filter((m) => v.ranks[m] === 0).join(',')))
  const agreement = {
    unanimous: votes.filter((v) => new Set(v).size === 1).length,
    majority: votes.filter((v) => new Set(v).size === 2).length,
    threeDifferent: votes.filter((v) => new Set(v).size === 3).length,
  }
  // Hide the entire family before learning either the best fixed choice
  // or a lookup by archetype. Require three other families in that category.
  for (const row of rows) {
    const train = rows.filter((x) => x.family !== row.family)
    const peers = train.filter((x) => x.archetype === row.archetype)
    row.fixed = maximize(rates(train))[0]
    row.lookup = new Set(peers.map((x) => x.family)).size < 3 ? row.fixed : maximize(rates(peers))[0]
  }
  const strategies = {
    fixed: (r) => r.fixed,
    lookup: (r) => r.lookup,
    stretch: (r) => r.first.revision,
    geometry: (r) => r.trial.revision,
    oracle: (r) => r.top[0],
  }
  const policies = Object.fromEntries(
    Object.entries(strategies).map(([k, fn]) => [
      k,
      {
        preference: balance(rows, (r) => r.score[fn(r)]),
        choices: keyed((m) => rows.filter((r) => fn(r) === m).length),
        vsFlush: interval(
          Object.values(group(rows, 'family')).map((rs) =>
            balance(rs, (r) => r.score[fn(r)] - r.score.flush),
          ),
        ),
        better: rows.filter((r) => r.score[fn(r)] > r.score.flush).length,
        worse: rows.filter((r) => r.score[fn(r)] < r.score.flush).length,
      },
    ]),
  )
  const summary = {
    overall: totals(rows),
    unique: keyed((m) => mean(distinct.map((r) => r.score[m]))),
    archetypes: grouped(rows, 'archetype', totals),
    headToHead,
    agreement,
    raters,
    policies,
    contrasts: pairs.map(([a, b]) => ({ a, b, ...contrast(rows, a, b) })),
  }
  return { summary, inputs, rows }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const probe = process.argv.includes('--new')
  const report = scoreSix(probe)
  writeFileSync(
    probe ? 'research/results/r6-new-review.json' : 'research/results/r6-review.json',
    JSON.stringify(report, (_, v) => (typeof v === 'number' ? Number(v.toFixed(7)) : v), 2) + '\n',
  )
  console.log(
    report.summary.overall,
    report.summary.headToHead,
    report.summary.agreement,
    report.summary.policies,
  )
}
