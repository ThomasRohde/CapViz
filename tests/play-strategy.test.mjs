import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import * as rules from '../site/play/strategy-rules.js'

// The rules of the game Strategy cards, without its page.

const load = (file) => {
  const text = readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')
  return createAtlas(file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text))
}
const samples = ['retail-bank.json', 'city-hospital.json', 'airline.tsv'].map((f) => [f, load(f)])
const table = (rows, head = 'Domain\tCapability\tMaturity\tTarget\tNeeds\tCost') =>
  createAtlas(fromTable(parseTable([head, ...rows].join('\n'))))
const NORMAL = rules.NORMAL,
  EPS = 1e-6
/** Random numbers that are the same in each run. */
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647
const now = () => undefined
const card = (w, name) => rules.createDeck(w).find((c) => c.name === name)

/** The levels that some cards need, in the simplest way: repeat until nothing changes. */
function needOf(w, cards, below) {
  const need = new Map()
  const ask = (c, level) => {
    if (w.now[c] === undefined || level === undefined || (need.get(c) ?? 0) >= level - EPS) return false
    need.set(c, level)
    return true
  }
  cards.forEach((c) => c.needs.forEach(([x, level]) => ask(x, level)))
  for (let again = true; again; ) {
    again = false
    for (const [c, level] of [...need])
      if (below !== null && w.now[c] < level - EPS)
        for (const s of w.suppliers[c]) if (ask(s, level - below)) again = true
  }
  return need
}
/** All rules of a plan, read from its steps and not from the code that made them. */
function checkPlan(w, r, rule) {
  const parts = r.growth.flatMap((g) => g.parts.map((p) => ({ ...p, cap: g.cap, group: w.group[g.cap] })))
  const levelAt = (c, t) => {
    const done = r.growthOf.get(c)?.parts.filter((p) => p.end <= t + EPS)
    return done?.length ? done.at(-1).to : w.now[c]
  }
  for (const p of parts) {
    const same = parts.filter((x) => x.start <= p.start + EPS && x.end > p.start + EPS)
    assert.ok(same.length <= r.crew, 'the whole organization')
    assert.ok(
      same.filter((x) => x.group === p.group).length <= rules.placesOf(w, p.group, rule),
      'one group',
    )
    if (rule.below !== null)
      for (const s of w.suppliers[p.cap])
        if (w.now[s] !== undefined)
          assert.ok(
            levelAt(s, p.start) >= p.to - rule.below - EPS || r.need.get(s) === undefined,
            'a supplier first',
          )
  }
  for (const g of r.growth) {
    assert.ok(Math.abs(g.from - w.now[g.cap]) < EPS && Math.abs(g.to - r.need.get(g.cap)) < EPS)
    const length = g.parts.reduce((s, p) => s + p.end - p.start, 0)
    assert.ok(Math.abs(length - (g.to - g.from)) < EPS, 'the time of one step is its size')
  }
  assert.ok(Math.abs(Math.max(0, ...r.growth.map((g) => g.end)) - r.span) < EPS)
}
/** Some sets of cards from the whole deck of a model. */
function* sets(w, count, seed) {
  const deck = rules.createDeck(w),
    chance = dice(seed)
  for (let i = 0; i < count; i++) {
    const n = 1 + Math.floor(chance() * 4)
    yield [...new Set(Array.from({ length: n }, () => deck[Math.floor(chance() * deck.length)]))]
  }
}

test('one capability grows one level in the months of the rule', () => {
  const w = rules.createWorld(table(['Shop\tOffers\t2\t4\t\t', 'Shop\tOrders\t3\t3\t\t']))
  const r = rules.test(w, [card(w, 'Offers')], NORMAL)
  assert.equal(r.span, 2, 'two levels')
  assert.equal(r.state, 'yes')
  assert.equal(
    rules.test(w, [card(w, 'Offers')], { ...NORMAL, months: 18 }).state,
    'yes',
    '36 of 36 months',
  )
  assert.equal(rules.test(w, [card(w, 'Offers')], { ...NORMAL, months: 19 }).state, 'no', '38 of 36 months')
})

test('a supplier grows first when it is more than one level lower', () => {
  const w = rules.createWorld(table(['Shop\tOffers\t2\t4\tPrices\t', 'Shop\tPrices\t1\t1\t\t']))
  const r = rules.test(w, [card(w, 'Offers')], NORMAL)
  assert.deepEqual([...r.need].sort(), [
    [0, 4],
    [1, 3],
  ])
  assert.equal(r.work, 4)
  assert.equal(r.span, 2.5, 'offers waits half a level for prices')
  const free = rules.test(w, [card(w, 'Offers')], { ...NORMAL, below: null })
  assert.equal(free.work, 2, 'suppliers do not count')
})

test('suppliers in a circle do not stop the page', () => {
  const w = rules.createWorld(
    table(['One\tA\t1\t5\tC\t', 'One\tB\t1\t1\tA\t', 'Two\tC\t1\t1\tB\t', 'Two\tD\t\t4\tD\t']),
  )
  const r = rules.test(w, [card(w, 'One')], NORMAL)
  assert.deepEqual([...r.need].sort(), [
    [0, 5],
    [1, 3],
    [2, 4],
  ])
  checkPlan(w, r, NORMAL)
})

test('each plan keeps all rules, and each no has a reason that holds for all plans', () => {
  for (const [file, atlas] of samples) {
    const w = rules.createWorld(atlas)
    for (const rule of [
      NORMAL,
      { ...NORMAL, months: 9, together: 3, crew: 5 },
      { ...NORMAL, below: null, busy: 0 },
    ])
      for (const cards of sets(w, 60, 11)) {
        const r = rules.test(w, cards, rule),
          need = needOf(w, cards, rule.below)
        assert.deepEqual(
          [...r.need].sort((a, b) => a[0] - b[0]),
          [...need].sort((a, b) => a[0] - b[0]),
          file,
        )
        const work = [...need].reduce((s, [c, level]) => s + Math.max(0, level - w.now[c]), 0)
        assert.ok(Math.abs(work - r.work) < EPS)
        checkPlan(w, r, rule)
        assert.ok(r.floor <= r.span + EPS, 'no plan is shorter than the shortest time that is possible')
        assert.ok(r.floor >= work / r.crew - EPS)
        if (r.state === 'yes') assert.ok(r.span * rule.months <= rule.years * 12 + EPS && !r.fights.length)
        if (r.state === 'no') assert.ok(r.fights.length || r.floor * rule.months > rule.years * 12 - EPS)
        for (const f of r.fights) {
          assert.ok(cards[f.stop].stop.includes(f.cap) && need.get(f.cap) > w.now[f.cap])
          for (const k of f.grow) assert.ok(needOf(w, [cards[k]], rule.below).get(f.cap) > w.now[f.cap])
        }
      }
  }
})

test('the shortest time that is possible is right for small tables', () => {
  // All orders of the steps, one place in the whole organization or two places in one group.
  const chance = dice(5)
  for (let i = 0; i < 40; i++) {
    const n = 4,
      rows = Array.from({ length: n }, (_, k) => {
        const from = 1 + Math.floor(chance() * 4) / 2,
          to = Math.min(5, from + 0.5 + Math.floor(chance() * 2) / 2)
        return `One\tC${k}\t${from}\t${to}\t${k && chance() < 0.6 ? `C${Math.floor(chance() * k)}` : ''}\t`
      })
    const w = rules.createWorld(table(rows)),
      all = { stop: [], needs: w.caps.map((_, c) => [c, w.goal[c]]) },
      r = rules.test(w, [all], { ...NORMAL, years: 0.5, crew: 2 })
    let best = Infinity
    const steps = r.steps,
      go = (start, left) => {
        if (!left.length)
          return void (best = Math.min(best, ...[Math.max(...start.map((s, k) => s + steps[k].size))]))
        for (const k of left) {
          if (steps[k].before.some((b) => start[b] === undefined)) continue
          const from = Math.max(0, ...steps[k].before.map((b) => start[b] + steps[b].size))
          const times = [from, ...start.map((s, j) => (s === undefined ? 0 : s + steps[j].size))].filter(
            (t) => t >= from,
          )
          const free = times.filter(
            (t) =>
              start.filter((s, j) => s !== undefined && s <= t + EPS && s + steps[j].size > t + EPS)
                .length < 2,
          )
          const next = [...start]
          next[k] = Math.min(...free)
          if (next[k] + steps[k].size < best - EPS)
            go(
              next,
              left.filter((x) => x !== k),
            )
        }
      }
    if (steps.length > 7) continue
    go(
      Array(steps.length).fill(undefined),
      steps.map((_, k) => k),
    )
    assert.ok(r.floor <= best + EPS, `${r.floor} is not above ${best}`)
    assert.ok(best <= r.span + EPS)
  }
})

test('the numbers of sets are true, and a set with a part that fails also fails', async () => {
  for (const [, atlas] of samples) {
    const w = rules.createWorld(atlas),
      hand = rules.deal(w, rules.createDeck(w))
    assert.equal(hand.length, 8)
    const sizes = await rules.countSets(w, hand, NORMAL, 3, now)
    for (const s of sizes) {
      let yes = 0,
        all = 0
      for (let m = 1; m < 256; m++) {
        const cards = hand.filter((_, i) => (m >> i) & 1)
        if (cards.length !== s.size) continue
        all++
        if (rules.test(w, cards, NORMAL).state === 'yes') yes++
      }
      assert.deepEqual([s.all, s.yes], [all, yes])
    }
  }
})

test('the bank: 56 sets of three cards, and it can carry only one of them', async () => {
  const w = rules.createWorld(samples[0][1]),
    hand = rules.deal(w, rules.createDeck(w)),
    three = (await rules.countSets(w, hand, NORMAL, 3, now))[2]
  assert.deepEqual([three.all, three.yes, three.open], [56, 1, 0])
  assert.deepEqual(
    three.sets[0].map((i) => hand[i].name).sort(),
    ['Investment plan', 'Report to the regulator', 'Security'].sort(),
  )
})

test('the cards to keep: each choice fits, and no other card can join it', () => {
  for (const [, atlas] of samples) {
    const w = rules.createWorld(atlas)
    for (const cards of sets(w, 25, 3))
      for (const { part } of rules.keepers(w, cards, NORMAL)) {
        const kept = part.map((k) => cards[k])
        assert.equal(rules.test(w, kept, NORMAL).state, 'yes')
        for (const c of cards)
          if (!kept.includes(c))
            assert.notEqual(
              rules.test(
                w,
                cards.filter((x) => kept.includes(x) || x === c),
                NORMAL,
              ).state,
              'yes',
            )
      }
  }
})

test('the limits of each assumption are true', async () => {
  for (const [, atlas] of samples) {
    const w = rules.createWorld(atlas)
    for (const cards of sets(w, 12, 21)) {
      const r = rules.test(w, cards, NORMAL),
        range = await rules.rangeOf(w, cards, NORMAL, now)
      if (r.fights.length) {
        assert.equal(range, null)
        continue
      }
      const yes = (change) => rules.test(w, cards, { ...NORMAL, ...change }).state === 'yes'
      if (!r.growth.length) continue
      assert.ok(yes({ months: range.months - 1e-9 }), 'months for one level')
      assert.ok(yes({ years: range.plan / 12 + 1e-9 }), 'months in the plan')
      for (const key of ['together', 'crew'])
        if (typeof range[key] === 'number') {
          assert.ok(yes({ [key]: range[key] }))
          if (range[key] > 1) assert.ok(!yes({ [key]: range[key] - 1 }))
        } else assert.ok(!yes({ [key]: w.caps.length }))
      for (const b of [1, 2, null]) assert.equal(yes({ below: b }), range.below.includes(b))
      for (const c of await rules.fragile(w, cards, NORMAL, now)) {
        const lower = { ...w, now: w.now.map((v, i) => (i === c ? Math.max(1, v - 1) : v)) }
        assert.notEqual(rules.test(lower, cards, NORMAL).state, 'yes')
      }
    }
  }
})

test('the cost card stops the smallest number of costly capabilities that make a quarter of all cost', () => {
  const w = rules.createWorld(samples[0][1]),
    stop = rules.mostCostly(w),
    sum = (cs) => cs.reduce((s, c) => s + (w.cost[c] ?? 0), 0),
    all = sum(w.caps.map((_, c) => c))
  assert.ok(sum(stop) >= all / 4 && sum(stop.slice(0, -1)) < all / 4)
  const other = w.caps.map((_, c) => c).filter((c) => !stop.includes(c))
  assert.ok(Math.min(...stop.map((c) => w.cost[c])) >= Math.max(...other.map((c) => w.cost[c] ?? 0)))
})

test('a small table without targets, sets, links or cost gives cards', () => {
  const w = rules.createWorld(
    table(['A\tOne\t2', 'A\tTwo\t3', 'B\tThree\t5', 'B\tFour\t'], 'Domain\tCapability\tMaturity'),
  )
  const deck = rules.createDeck(w)
  assert.equal(rules.missing(w.atlas), '')
  assert.deepEqual(
    deck.map((c) => c.name),
    ['A', 'One', 'Two'],
  )
  assert.equal(w.goal[0], rules.AIM, 'without targets, the aim is level 4')
  assert.equal(w.goal[2], 5, 'and a capability above it stays there')
  assert.equal(rules.test(w, [deck[0]], NORMAL).work, 3)
})

test('a model that the game cannot use gets a sentence that says what is missing', () => {
  const none = table(['A\tOne', 'A\tTwo'], 'Domain\tCapability')
  assert.match(rules.missing(none), /maturity/)
  const strong = table(['A\tOne\t4\t4', 'A\tTwo\t5\t3'], 'Domain\tCapability\tMaturity\tTarget')
  assert.match(rules.missing(strong), /\w/)
  for (const [, atlas] of samples) assert.equal(rules.missing(atlas), '')
})

test('300 capabilities give an answer in time', () => {
  const chance = dice(9),
    rows = Array.from({ length: 300 }, (_, i) =>
      [
        `D${i % 12}`,
        `C${i}`,
        1 + Math.floor(chance() * 4),
        4,
        i > 5 ? `C${Math.floor(chance() * i)}; C${Math.floor(chance() * i)}` : '',
        10,
      ].join('\t'),
    )
  const w = rules.createWorld(table(rows)),
    hand = rules.deal(w, rules.createDeck(w)),
    from = performance.now(),
    r = rules.test(w, hand.slice(0, 5), NORMAL)
  checkPlan(w, r, NORMAL)
  assert.ok(performance.now() - from < 1000)
})
