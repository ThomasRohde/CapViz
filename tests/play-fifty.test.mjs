import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import * as rules from '../site/play/fifty-rules.js'
import { take, whole } from '../site/play/parts.js'

// The rules of the game Fifty million, without its page.

const load = (file) => {
  const text = readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')
  return createAtlas(file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text))
}
const table = (head, rows) =>
  createAtlas(fromTable(parseTable([head, ...rows].join('\n').replaceAll('|', '\t'))))
const full = load('universal-bank.json')
const lands = {
  bank: rules.createLand(load('retail-bank.json')),
  hospital: rules.createLand(load('city-hospital.json')),
  airline: rules.createLand(load('airline.tsv')),
  universal: rules.createLand(take(full, whole(full), createAtlas)),
}
const { bank } = lands
const none = (land) => land.caps.map(() => 0)
const sum = (list) => list.reduce((a, b) => a + b, 0)
const at = (land, name) => land.caps.find((c) => c.name === name).i
const near = (a, b, limit = 1e-9) => assert.ok(Math.abs(a - b) <= limit, `${a} and ${b}`)
/** Random numbers that are the same in each run. */
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647

/** The rule again, written in another way: each capability from its suppliers, until nothing changes. */
function slow(land, rule, plan) {
  let now = land.caps.map((c) => c.start)
  for (let turn = 0; turn < 400; turn++)
    now = land.caps.map((c, i) => {
      const values = c.from.map((s) => Math.min(rule.strong, now[s]))
      const level = !values.length
        ? rule.strong
        : rule.mean
          ? sum(values) / values.length
          : Math.min(...values)
      const stays = Math.max(0, 1 - rule.loss * (rule.strong - level))
      const closed = 1 - 0.5 ** (plan[i] / (rule.half * c.cost ** rule.size))
      return c.start + c.gap * closed * stays
    })
  const weights = land.caps.map((c) => (c.known ? c.importance ** rule.weight : 0))
  return { now, score: sum(now.map((v, i) => v * weights[i])) / sum(weights) }
}

test('money raises maturity as the page says', () => {
  const start = rules.solve(bank, rules.RULE, none(bank)),
    analytics = at(bank, 'Analytics and AI')
  near(start.score, 2.8, 0.005)
  // Data quality has 1.5, which is 2.5 points below a strong supplier. So 75% of the money runs away.
  near(start.hold[analytics], 0.25)
  assert.deepEqual(
    rules.weakest(bank, rules.RULE, start.now, analytics).map((i) => bank.caps[i].name),
    ['Data quality'],
  )
  assert.equal(rules.heldBy(bank, rules.RULE, start.now, analytics).length, 4)
  // Three million close half of the gap, but only a quarter of the effect stays.
  const plan = none(bank)
  plan[analytics] = 3
  near(rules.solve(bank, rules.RULE, plan).now[analytics], 2 + (4.5 - 2) * 0.5 * 0.25)
  near(rules.solve(bank, rules.RULE, plan).lost, 3 * 0.75)
})

test('a second program gives the same maturity for strange plans and rules', () => {
  const chance = dice(7)
  for (const land of Object.values(lands))
    for (const rule of rules.draw({ ...rules.RULE, half: 3 }, 6)) {
      const plan = land.caps.map(() => (chance() < 0.3 ? chance() * 9 : 0)),
        a = rules.solve(land, rule, plan),
        b = slow(land, rule, plan)
      near(a.score, b.score, 1e-7)
      a.now.forEach((v, i) => near(v, b.now[i], 1e-6))
    }
})

test('more money never lowers a maturity, and no maturity goes above its target', () => {
  const chance = dice(3)
  for (const land of Object.values(lands)) {
    const plan = none(land)
    let before = rules.solve(land, rules.RULE, plan)
    for (let k = 0; k < 40; k++) {
      plan[Math.floor(chance() * plan.length)] += chance() * 4
      const next = rules.solve(land, rules.RULE, plan)
      next.now.forEach((v, i) => {
        assert.ok(v >= before.now[i] - 1e-9)
        assert.ok(v <= Math.max(land.caps[i].start, land.caps[i].target) + 1e-9)
      })
      before = next
    }
  }
})

/** Every way to give `parts` equal parts to the capabilities. */
function* ways(n, parts) {
  if (n === 1) return yield [parts]
  for (let k = 0; k <= parts; k++) for (const rest of ways(n - 1, parts - k)) yield [k, ...rest]
}
test('on small models the search finds the best of all plans', async () => {
  const chance = dice(11)
  let same = 0
  for (let t = 0; t < 24; t++) {
    const rows = Array.from({ length: 6 }, (_, i) => {
      const needs = [0, 1, 2, 3, 4, 5].filter((j) => j !== i && chance() < 0.3).map((j) => 'C' + j)
      return `D|C${i}|${1 + Math.floor(chance() * 5) / 2}|${3.5 + Math.floor(chance() * 4) / 2}|${1 + Math.floor(chance() * 5)}|${needs.join('; ')}`
    })
    const land = rules.createLand(table('Domain|Capability|Maturity|Target|Importance|Needs', rows)),
      rule = rules.draw(rules.RULE, 40)[t],
      found = await rules.best(land, rule, 8, { parts: 8 })
    let top = 0
    for (const plan of ways(6, 8)) top = Math.max(top, rules.solve(land, rule, plan).score)
    const start = rules.solve(land, rule, none(land)).score,
      part = (found.score - start) / (top - start)
    assert.ok(part > 0.99, `${t}: ${part}`)
    near(sum(found.plan), 8)
    same += part > 1 - 1e-9
  }
  assert.ok(same >= 23, `${same} of 24`)
})

test('the best plan for the bank', async () => {
  const { plan, score } = await rules.best(bank, rules.RULE, 50),
    paid = bank.caps.filter((c) => plan[c.i] > 0)
  near(sum(plan), 50)
  near(score, rules.solve(bank, rules.RULE, plan).score, 1e-9)
  assert.equal(paid.length, 19)
  assert.equal(plan[at(bank, 'Data governance')], 6)
  assert.equal(plan[at(bank, 'Data quality')], 6)
  assert.ok(paid.every((c) => c.gap > 0))
})

test('one hundred rules: the ranges, the numbers and the steady plan', async () => {
  const drawn = rules.draw(rules.RULE)
  assert.equal(drawn.length, 100)
  for (const [k, [lo, hi]] of Object.entries(rules.LIMITS)) {
    const scale = k === 'half' ? rules.RULE.half : 1,
      values = drawn.map((r) => r[k] / scale)
    assert.ok(Math.min(...values) >= lo && Math.max(...values) <= hi)
    if (k !== 'mean') assert.equal(new Set(values).size, 100)
  }
  assert.equal(sum(drawn.map((r) => r.mean)), 50)

  for (const land of Object.values(lands)) {
    const many = await rules.hundred(land, rules.RULE, 50),
      calm = await rules.steady(land, many)
    for (const a of many.all) near(sum(a.plan), 50, 1e-6)
    for (const f of many.facts) {
      assert.equal(f.times, many.all.filter((a) => a.plan[f.i] > 0).length)
      assert.ok(f.low <= f.middle && f.middle <= f.high)
      if (f.times) assert.ok(land.caps[f.i].gap > 0)
    }
    near(sum(calm.plan), 50, 1e-6)
    // The steady plan is at least as good as each of the 100 plans, as a mean of all rules.
    const mean = rules.average(calm.shares)
    for (const a of many.all) assert.ok(rules.average(rules.shares(land, many, a.plan)) <= mean + 1e-9)
  }
})

test('what the page says about the bank: the best plan for one rule is not a safe plan', async () => {
  const many = await rules.hundred(bank, rules.RULE, 50),
    calm = await rules.steady(bank, many),
    first = await rules.best(bank, rules.RULE, 50),
    a = rules.shares(bank, many, first.plan)
  assert.equal(Math.round(rules.average(a) * 100), 82)
  assert.equal(Math.round(Math.min(...a) * 100), 52)
  assert.equal(Math.round(rules.average(calm.shares) * 100), 92)
  assert.equal(Math.round(Math.min(...calm.shares) * 100), 69)
  assert.equal(many.facts.filter((f) => f.times >= rules.SURE).length, 10)
  assert.equal(many.facts[at(bank, 'Data governance')].times, 100)
})

test('another budget takes from the weakest choices and gives to the best ones', async () => {
  const many = await rules.hundred(bank, rules.RULE, 50),
    plan = none(bank)
  plan[at(bank, 'Data governance')] = 30
  plan[at(bank, 'Custody')] = 20 // It is at its target, so its money has no effect.
  const less = rules.change(bank, many, plan, -10),
    more = rules.change(bank, many, plan, 10)
  assert.deepEqual(
    less.moves.map((m) => [bank.caps[m.i].name, Math.round(m.amount)]),
    [['Custody', -10]],
  )
  near(less.gain, 0)
  near(sum(more.moves.map((m) => m.amount)), 10, 1e-6)
  assert.ok(more.gain > 0.05)
  // The gain is the real change of the mean share.
  const next = plan.slice()
  for (const m of more.moves) next[m.i] += m.amount
  near(
    rules.average(rules.shares(bank, many, next)) - rules.average(rules.shares(bank, many, plan)),
    more.gain,
    1e-6,
  )
})

test('models without some of the data, and strange models', async () => {
  const bare = table('Domain|Capability|Maturity', ['A|One|1', 'A|Two|2', 'B|Three|3', 'B|Four|5'])
  assert.equal(rules.missing(bare), '')
  const land = rules.createLand(bare),
    { plan } = await rules.best(land, rules.RULE, 50)
  assert.deepEqual(rules.keysOf(land), ['half'])
  assert.equal(plan[3], 0) // Above the target of 4 that the page uses.
  assert.match(rules.ruleText(land, rules.RULE, 50).join(' '), /no targets, so the page uses 4 /)
  assert.match(rules.rangeText(land, rules.RULE, 50), /change one number: /)
  assert.match(rules.missing(table('Domain|Capability', ['A|One', 'A|Two'])), /no maturity/)
  assert.match(
    rules.missing(table('Domain|Capability|Maturity|Target', ['A|One|3|3', 'A|Two|2|4', 'B|Three|5|4'])),
    /This model has 1\./,
  )
  // Suppliers in a ring, and two names that are the same.
  const ring = rules.createLand(
    table('Domain|Capability|Maturity|Needs', [
      'A|One|1|Two',
      'A|Two|1|Three',
      'B|Three|1|One',
      'B|Same|2|',
      'A|Same|2|',
    ]),
  )
  const all = await rules.best(ring, rules.RULE, 50)
  near(sum(all.plan), 50)
  assert.deepEqual(
    ring.caps
      .map((c) => c.name)
      .filter((n) => n.startsWith('Same'))
      .sort(),
    ['Same (A)', 'Same (B)'],
  )
  assert.ok(
    Number.isFinite(
      rules.solve(
        ring,
        { ...rules.RULE, loss: 0.5, strong: 5 },
        ring.caps.map(() => 9),
      ).score,
    ),
  )
})

test('no sentence has an undefined value, and one is not many', async () => {
  const chance = dice(5)
  for (const land of [lands.bank, lands.hospital, lands.airline]) {
    const many = await rules.hundred(land, rules.RULE, 50),
      calm = await rules.steady(land, many),
      start = rules.solve(land, rules.RULE, none(land)).now
    const plans = [
      none(land),
      calm.plan,
      land.caps.map(() => 50 / land.caps.length),
      land.caps.map((c) => (c.i === 2 ? 50 : 0)),
    ]
    for (let k = 0; k < 3; k++)
      plans.push(land.caps.map(() => (chance() < 0.1 ? 1 + Math.floor(chance() * 9) : 0)))
    for (const plan of plans) {
      const text = [
        ...rules.talks(land, many, plan, calm.plan),
        ...land.caps.map((c) => rules.reasonText(land, rules.RULE, 50, start, c.i, many.facts[c.i].times)),
        ...[-5, 5].map((v) => rules.moveText(land, 50, rules.change(land, many, plan, v).moves)),
        ...many.facts.map((f) => rules.whenText(f.why)),
      ].join('\n')
      assert.doesNotMatch(text, /undefined|NaN|Infinity|\b1 (others|units)\b|\b0 (million|units)/)
    }
  }
})
