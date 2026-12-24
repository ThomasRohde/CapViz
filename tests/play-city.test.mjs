import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import * as rules from '../site/play/city-rules.js'
import { parts, take, whole } from '../site/play/parts.js'

// The rules of the game Bank city, without its page.

const load = (file) => {
  const text = readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')
  return createAtlas(file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text))
}
const table = (head, rows) =>
  createAtlas(fromTable(parseTable([head, ...rows].join('\n').replaceAll('|', '\t'))))
const atlases = {
  bank: load('retail-bank.json'),
  hospital: load('city-hospital.json'),
  airline: load('airline.tsv'),
}
const bank = rules.readCity(atlases.bank)
const names = (caps) => caps.map((c) => c.short)
/** Random numbers that are the same in each run. */
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647

test('the five most dangerous buildings of the bank', () => {
  const r = rules.rank(bank)
  assert.deepEqual(names(r.five), [
    'Data platform',
    'Identity and access',
    'Analytics and AI',
    'Data quality',
    'Know your customer',
  ])
  assert.equal(rules.formula(bank, r.five[0]), '5 × 2.5 × 9 = 112.5')
  assert.equal(
    rules.homes(r.five).replace(/ and data\./i, ' and Data.'),
    'Four of the five are in Technology and Data.',
  )
  assert.equal(
    rules.tallest(bank, r),
    'Of the five buildings with the highest yearly spend, only one is in the five.',
  )
})

test('the danger is the product of the values in the model, in each model and under each rule', () => {
  for (const atlas of Object.values(atlases)) {
    const city = rules.readCity(atlas),
      five = (role, c) => {
        const m = [...atlas.measures.values()].find((x) => x.role === role),
          v = atlas.number(m, c.node),
          [lo, hi] = m.domain
        return hi === 5 && lo <= 1 ? v : 1 + (4 * (v - lo)) / (hi - lo)
      }
    for (const { rule, result } of rules.variants(city))
      for (const c of city.caps) {
        const reach = 1 + atlas.links.filter((l) => l.from === c.node).length
        const values = [
          [five('importance', c), rule.importance],
          [5 - five('maturity', c), rule.weakness],
          [reach, rule.reach],
        ].filter(([, times]) => times)
        const mine = values.reduce((x, [v, times]) => x * v ** times, 1),
          theirs = result.value.get(c)
        if (Number.isNaN(mine))
          assert.equal(theirs, undefined, `${c.name} has no value, so it has no place`)
        else assert.ok(Math.abs(mine - theirs) < 0.2 + mine * 0.01, `${c.name}: ${mine}`)
      }
  }
})

test('the order goes down, and buildings with the same danger share a place', () => {
  for (const atlas of Object.values(atlases)) {
    const city = rules.readCity(atlas),
      r = rules.rank(city)
    for (let i = 1; i < r.order.length; i++) {
      const [a, b] = [r.order[i - 1], r.order[i]],
        [x, y] = [r.value.get(a), r.value.get(b)]
      assert.ok(x >= y)
      assert.equal(r.place.get(a) === r.place.get(b), x === y)
    }
    assert.ok(r.tied.every((c) => r.value.get(c) === r.edge && r.has(c)))
    assert.equal(r.order.length + r.unknown.length, atlas.leaves.length)
  }
})

test('a building is called stable only when no other one has the same danger', () => {
  let shared = 0
  for (const atlas of Object.values(atlases)) {
    const city = rules.readCity(atlas),
      all = rules.variants(city),
      text = rules.steady(city, all),
      [firm, more] = text.split(/ stays? in the five under all/),
      equal = (c) => all.some(({ result: r }) => r.tied.length && r.value.get(c) === r.edge)
    if (/^All |^The answer/.test(text)) continue
    for (const c of all.find((v) => v.now).result.five) {
      const always = all.every(({ result }) => result.has(c))
      assert.equal(more !== undefined && firm.includes(c.short), always && !equal(c), text)
      shared += always && equal(c)
    }
  }
  assert.ok(shared > 1, 'the samples have this case')
})

test('a building at its target is less dangerous, and the others stay as they are', () => {
  const r = rules.rank(bank),
    first = r.five[0],
    after = rules.repaired(bank, first, r)
  assert.equal(after.danger, 5 * (5 - first.target) * first.reach)
  assert.equal(after.place, 1 + r.order.filter((c) => c !== first && r.value.get(c) > after.danger).length)
  assert.equal(rules.repaired(bank, { ...first, target: first.maturity }, r), null)
})

test('the dark spreads as in a simulation that goes from hour to hour', () => {
  const random = dice(7)
  for (let n = 0; n < 40; n++) {
    const stopped = [...bank.caps].sort(() => random() - 0.5).slice(0, 1 + Math.floor(random() * 5)),
      at = new Map(stopped.map((c) => [c.node, 0]))
    for (let more = true; more; ) {
      more = false
      for (const l of atlases.bank.links) {
        const next = (at.get(l.from) ?? Infinity) + (l.delay ?? rules.DAY)
        if (next < (at.get(l.to) ?? Infinity) - 1e-9) {
          at.set(l.to, next)
          more = true
        }
      }
    }
    const dark = rules.blackout(bank, stopped)
    assert.equal(dark.dark.length, at.size - stopped.length)
    for (const d of dark.dark) assert.ok(Math.abs(d.at - at.get(d.cap.node)) < 0.01)
    for (const h of [4, 24, 168])
      assert.equal(dark.by(h), [...at].filter(([, t]) => t > 0 && t <= h + 1e-9).length)
  }
})

test('each capability has one building, on its own ground', () => {
  for (const [name, atlas] of Object.entries(atlases)) {
    const city = rules.readCity(atlas),
      plan = rules.planCity(city),
      ground = [...plan.blocks, ...plan.parks].map((b) => `${b.i},${b.j}`)
    assert.equal(new Set(plan.blocks.flatMap((b) => b.caps)).size, city.caps.length, name)
    assert.equal(plan.blocks.flatMap((b) => b.caps).length, city.caps.length, name)
    assert.equal(new Set(ground).size, ground.length, 'no two blocks on one place')
    assert.equal(ground.length, plan.cols * plan.rows, 'no hole in the island')
    assert.ok(plan.blocks.every((b) => b.caps.length <= 5))
  }
})

test('a model that cannot be a city gets one sentence with the reason', () => {
  const head = 'Domain|Capability|Maturity|Importance|Needs'
  assert.equal(rules.fits(atlases.bank), '')
  assert.match(rules.fits(table(head, ['A|One|2|3|', 'A|Two|2|3|'])), /needs 6 or more/)
  const many = Array.from({ length: 8 }, (_, i) => `A|Work ${i}`)
  assert.match(rules.fits(table('Domain|Capability', many)), /no maturity/)
  assert.match(
    rules.fits(
      table(
        head,
        many.map((r) => r + '|5|3|'),
      ),
    ),
    /No building is dangerous/,
  )
})

test('a model without importance or links has a shorter rule', () => {
  const rows = Array.from({ length: 12 }, (_, i) => `D ${i % 3}|Work ${i}|${1 + (i % 4)}`),
    city = rules.readCity(table('Domain|Capability|Maturity', rows))
  assert.deepEqual(city.parts, ['weakness'])
  assert.equal(rules.ruleText(city), 'maturity steps below 5')
  assert.equal(rules.variants(city).length, 1, 'there is no other rule to compare with')
  assert.equal(rules.blackoutText(city, rules.rank(city).five), '')
})

test('the sentences are complete for each part of a model with 3,000 capabilities', () => {
  const full = load('universal-bank.json'),
    bad = /undefined|NaN|Infinity|null|\[object| {2,}\S+ {2,}|\(\)|, and and|\. \./
  let played = 0
  for (const p of [whole(full), ...parts(full).filter((_, i) => i % 4 === 0)]) {
    const atlas = take(full, p, createAtlas),
      no = rules.fits(atlas)
    if (no) {
      assert.match(no, /^[A-Z].*\.$/)
      continue
    }
    const city = rules.readCity(atlas),
      all = rules.variants(city),
      result = rules.rank(city),
      marks = result.order.slice(-3)
    rules.planCity(city)
    const text = [
      rules.reportText(city, { title: 'T', note: 'N', date: 'D', result, rules: all, marks, doors: 4 }),
      rules.tallest(city, result),
      rules.costs(city, result.five),
      ...marks.map((c) => rules.whyNot(city, c, result)),
      ...rules.ruleNotes(city),
    ].join('\n')
    assert.doesNotMatch(text.replace(/Owner: +Date:/g, ''), bad, atlas.name)
    played++
  }
  assert.ok(played > 15, `${played} parts`)
})
