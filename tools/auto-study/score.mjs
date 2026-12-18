import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dir, hashFile, readJson, save } from './lock.mjs'
import { choose } from './rule.mjs'

for (const stage of ['families', 'panel'])
  for (const [file, hash] of Object.entries(readJson(dir + stage + '-lock.json').hashes))
    assert.equal(hashFile(file), hash, file)
const { pairs, decks } = readJson(dir + 'key.json')
const { records } = readJson(dir + 'predictions.json')
assert.equal(records.length, 72 * 4)
assert.equal(new Set(records.map((r) => r.id + '/' + r.frame)).size, records.length)
for (const record of records) assert.equal(choose(record), record.auto)
const mean = (xs) => xs.reduce((s, n) => s + n, 0) / xs.length
const cases = pairs.map((p) => ({ ...p, ballots: [] }))
const reviewers = decks.map((deck, i) => {
  const file = dir + 'p' + (i + 1) + '.tsv'
  const lines = readFileSync(file, 'utf8')
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r?\n/)
  assert.equal(lines.length, deck.length)
  const original = new Map(),
    repeats = []
  const positions = { A: 0, B: 0, T: 0, N: 0 }
  for (const [j, item] of deck.entries()) {
    const [seq, choice, reason, ...extra] = lines[j].split('\t')
    assert.equal(Number(seq), j + 1)
    assert.ok(['A', 'B', 'T', 'N'].includes(choice) && reason?.trim() && !extra.length, lines[j])
    const pick =
      choice === 'T'
        ? 'tie'
        : choice === 'N'
          ? 'neither'
          : (choice === 'A') === (item.left === 'adaptive')
            ? 'adaptive'
            : 'flush'
    if (item.repeat) {
      const first = original.get(item.pair)
      assert.ok(first)
      assert.notEqual(first.left, item.left)
      repeats.push({ page: j + 1, original: first.page, agree: first.pick === pick })
    } else {
      assert.ok(!original.has(item.pair))
      original.set(item.pair, { page: j + 1, pick, left: item.left })
      positions[choice]++
      cases[item.pair].ballots.push({ reviewer: i + 1, page: j + 1, choice, pick, reason })
    }
  }
  assert.equal(original.size, pairs.length)
  return { file, hash: hashFile(file), positions, repeats }
})
const picks = ['adaptive', 'flush', 'tie', 'neither']
const tally = (list, keys, fn) =>
  Object.fromEntries(keys.map((k) => [k, list.filter((x) => fn(x) === k).length]))
const majority = [...picks, 'split']
for (const c of cases) {
  assert.equal(c.ballots.length, 3)
  c.votes = tally(c.ballots, picks, (v) => v.pick)
  c.outcome = picks.find((k) => c.votes[k] >= 2) ?? 'split'
  c.net = c.votes.adaptive - c.votes.flush
  c.unanimous = Math.max(...Object.values(c.votes)) === 3
}
const group = (xs, key) => Object.groupBy(xs, (x) => x[key])
const results = records.map((r) => {
  const c = cases.find((c) => r.id === c.id && c.frames.includes(r.frame))
  const switched = r.auto === 'adaptive'
  if (switched) assert.equal(c?.kind, 'switch')
  return {
    id: r.id,
    frame: r.frame,
    archetype: r.archetype,
    switched,
    net: switched ? c.net : 0,
    outcome: switched ? c.outcome : 'identical',
  }
})
const aggregate = (list) => ({
  pairs: list.length,
  votes: tally(
    list.flatMap((p) => p.ballots),
    picks,
    (v) => v.pick,
  ),
  majority: tally(list, majority, (c) => c.outcome),
  unanimous: list.filter((p) => p.unanimous).length,
})
const primary = cases.filter((c) => c.kind === 'switch')
const audit = cases.filter((c) => c.kind !== 'switch')
const breakdown = Object.fromEntries(
  Object.entries(group(results, 'archetype')).map(([name, rs]) => {
    const here = (xs) => xs.filter((c) => c.archetype === name)
    return [
      name,
      {
        families: new Set(rs.map((r) => r.id)).size,
        settings: rs.length,
        affectedFamilies: new Set(rs.filter((r) => r.switched).map((r) => r.id)).size,
        switches: rs.filter((r) => r.switched).length,
        net: mean(rs.map((r) => r.net)) / 3,
        primary: aggregate(here(primary)),
        audit: aggregate(here(audit)),
      },
    ]
  }),
)
const strata = Object.values(group(results, 'archetype')).map((rs) =>
  Object.values(group(rs, 'id')).map((family) => {
    assert.equal(family.length, 4)
    return family.reduce((s, r) => s + r.net, 0)
  }),
)
assert.equal(strata.length, 6)
assert.ok(strata.every((s) => s.length === 12))
const totals = strata.flat()
const total = totals.reduce((a, b) => a + b, 0)
const denom = 3 * results.length
let seed = 731907
const boot = Array.from({ length: 10000 }, () => {
  let n = 0
  for (const block of strata)
    for (let i = 0; i < block.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      n += block[Math.floor((seed / 2 ** 32) * block.length)]
    }
  return n / denom
}).sort((a, b) => a - b)
// Double the probability mass of each sign assignment by convolution, including exact ties.
let dist = new Map([[0, 1]])
for (const n of totals.filter(Boolean)) {
  const next = new Map()
  for (const [value, mass] of dist)
    for (const shifted of [value - n, value + n]) next.set(shifted, (next.get(shifted) ?? 0) + mass / 2)
  dist = next
}
const p = [...dist].filter(([s]) => Math.abs(s) >= Math.abs(total)).reduce((acc, [, m]) => acc + m, 0)
const switches = results.filter((r) => r.switched)
const summary = {
  settings: results.length,
  unchanged: results.length - switches.length,
  switches: switches.length,
  affectedFamilies: new Set(switches.map((r) => r.id)).size,
  distinct: aggregate(primary),
  bySetting: tally(switches, majority, (c) => c.outcome),
  net: total / denom,
  interval: [boot[249], boot[9749]],
  p,
  familySigns: {
    positive: totals.filter((n) => n > 0).length,
    negative: totals.filter((n) => n < 0).length,
    neutral: totals.filter((n) => n === 0).length,
  },
  controls: reviewers.flatMap((r) => r.repeats).filter((r) => r.agree).length,
  repeats: reviewers.flatMap((r) => r.repeats).length,
  audit: aggregate(audit),
  extra: aggregate(audit.filter((c) => c.kind === 'extra')),
  other: aggregate(audit.filter((c) => c.kind === 'other')),
}
save(dir + 'scores.json', { summary, breakdown, reviewers, cases })
console.log(summary)
console.table(
  primary.map((c) => ({
    id: c.id,
    frames: c.frames.join(', '),
    outcome: c.outcome,
    auto: c.votes.adaptive,
    flush: c.votes.flush,
  })),
)
