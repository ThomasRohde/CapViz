import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import * as rules from '../site/play/outage-engine.js'

// The rules of the game Outage night, without its page.

const load = (file) => {
  const text = readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')
  return createAtlas(file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text))
}
const bank = load('retail-bank.json')
const at = (atlas, id) => atlas.leaves.findIndex((c) => c.id === id)
const table = (rows) =>
  createAtlas(fromTable(parseTable('Domain\tCapability\tMaturity\tProducts\tNeeds\n' + rows.join('\n'))))
const names = (atlas, caps) => [...caps].map((i) => atlas.leaves[i].name).sort()
/** Random numbers that are the same in each run. */
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647

// A makes B dark after 2 hours, and B makes C dark after 1 hour. The shop needs C.
const chain = table(['One\tA\t3\t\t', 'One\tB\t3\t\tA (2 h)', 'One\tC\t3\tShop\tB (1 h)'])

test('a failure moves along the links with their delays, and ends with the repair', () => {
  const w = rules.createWorld(chain, { repair: 6 })
  assert.equal(rules.total(rules.play(w, 0, [])), 13, 'from 3 h to 16 h')
  assert.equal(
    rules.total(rules.play(w, 0, [0])),
    3,
    'from 3 h to 6 h: all rooms start again with the source',
  )
  assert.deepEqual(rules.reachOf(w, 0), [0, 1, 2])
})

test('manual work keeps a room and its customers running', () => {
  const w = rules.createWorld(chain, { repair: 6 })
  assert.equal(rules.handHours(chain)[1], 1.5, 'half of (6 - maturity)')
  assert.equal(rules.total(rules.play(w, 0, [1])), 0, 'B is ready after 1.5 h, before it goes dark')
  const slow = rules.createWorld(chain, { repair: 6, late: 1 })
  assert.equal(
    rules.total(rules.play(slow, 0, [1])),
    0,
    'B is ready after 2.5 h, and C feels B only after 3 h',
  )
  const none = rules.createWorld(chain, { repair: 6, hand: [1, null, null] })
  assert.equal(rules.canWork(none, 1, 0), false)
  assert.equal(
    rules.total(rules.play(none, 0, [1])),
    13,
    'the order has no effect in a room without manual work',
  )
})

test('rooms that need each other do not start again with the source', () => {
  const loop = table(['One\tA\t3\t\t', 'One\tB\t3\tShop\tA (1 h); C (1 h)', 'One\tC\t3\t\tB (1 h)'])
  const w = rules.createWorld(loop, { repair: 4 })
  assert.equal(rules.total(rules.play(w, 0, [0])), 15, 'the shop stops after 1 h and stays closed')
  assert.equal(rules.total(rules.play(w, 0, [0, 2])), 3, 'with C by hand, B starts again with A')
})

test('a separate repair team works from the start, and the other teams do not repair', () => {
  const w = rules.createWorld(chain, { repair: 6, teams: 1, crew: true })
  assert.equal(rules.canWork(w, 0, 0), false)
  const night = rules.play(w, 0, [2])
  assert.equal(night.down[0], -1)
  assert.equal(rules.total(night), 0)
})

test('a link without a delay counts as a day when other links have one, and as an hour when none has', () => {
  assert.equal(rules.usualDelay(table(['One\tA\t3\t\t', 'One\tB\t3\tShop\tA'])), 1)
  assert.equal(
    rules.usualDelay(table(['One\tA\t3\t\t', 'One\tB\t3\tShop\tA', 'One\tC\t3\tShop\tB (2 h)'])),
    24,
  )
})

test('the fast loss is the same as the played night', () => {
  for (const file of ['retail-bank.json', 'city-hospital.json', 'airline.tsv']) {
    const atlas = load(file),
      next = dice(7)
    const some = rules.handHours(atlas).map((h, i) => (i % 4 ? h : null))
    for (const rule of [
      {},
      { teams: 1, length: 48, repair: 9 },
      { crew: true, late: 1, hand: some },
      { limits: { 'card-payment': 4, birth: 2 }, teams: 5 },
    ]) {
      const w = rules.createWorld(atlas, rule)
      for (let i = 0; i < 150; i++) {
        const source = Math.floor(next() * atlas.leaves.length),
          reach = rules.reachOf(w, source)
        const order = Array.from({ length: Math.floor(next() * 9) }, () =>
          next() < 0.8
            ? reach[Math.floor(next() * reach.length)]
            : Math.floor(next() * atlas.leaves.length),
        )
        const night = rules.play(w, source, order),
          loss = rules.lossOf(w, source, order)
        assert.equal(loss.hours, rules.total(night), `${file}, source ${source}, order ${order}`)
        assert.equal(loss.above, rules.above(night), `limits in ${file}, source ${source}, order ${order}`)
      }
    }
  }
})

test('the search for the bank finds the known orders, and the safe order is better over all nights', async () => {
  const source = at(bank, 'iam'),
    w = rules.createWorld(bank),
    hand = rules.handHours(bank)
  const loss = (world, order) => rules.lossOf(world, source, order).hours
  assert.equal(loss(w, [source]), 73)
  const nights = [{}, { repair: 12 }, { hand: hand.map((h) => h * 1.5) }, { late: 1 }, { teams: 2 }].map(
    (r) => rules.createWorld(bank, r),
  )
  const orders = await Promise.all(nights.map((n) => rules.betterOrder(n, source)))
  assert.equal(loss(w, orders[0]), 9.5)
  const safe = await rules.safeOrder(nights, source, orders),
    over = (order) => nights.reduce((sum, n) => sum + loss(n, order), 0)
  assert.ok(over(safe) < over(orders[0]) - 10, `${over(safe)} hours against ${over(orders[0])}`)
  const change = rules.oneChange(w, source, [source])
  assert.equal(bank.leaves[change.cap].id, 'payment-initiation')
  assert.equal(change.saves, 48)
})

test('a limit counts before the hours', () => {
  const source = at(bank, 'iam'),
    w = rules.createWorld(bank, { limits: { 'card-payment': 4 } }),
    night = rules.play(w, source, [source])
  assert.ok(rules.above(night) > 0)
  assert.ok(rules.value(w, source, [source]) > 1e4 * rules.above(night))
})

test('the best three procedures are the best of all sets of three', async () => {
  const small = table([
    'Front\tOrders\t3\tShop\tBilling; Stock; Support',
    'Back\tBilling\t4.5\tShop; Club; Export\tStock; Payroll',
    'Back\tStock\t4\tExport\tShipping; Website; Planning',
    'Front\tShipping\t1\tExport\tSupport; Website',
    'Front\tSupport\t2.5\tExport\tShipping; Website; Planning',
    'Back\tPayroll\t3\tShop\tOrders; Stock; Pricing; Website',
    'Front\tPricing\t5\tShop; Club\tBilling',
    'Back\tWebsite\t2.5\t\tOrders',
    'Back\tReturns\t4.5\t\tPlanning',
    'Back\tPlanning\t5\t\tOrders; Billing',
  ])
  const year = rules.createYear(rules.createWorld(small)),
    search = await year.best(3, { swap: true }),
    best = await year.best(3, { swap: true, within: 60000 })
  assert.equal(best.sure, true)
  assert.deepEqual(names(small, best.ready), ['Billing', 'Stock', 'Support'])
  assert.equal(year.sum(best.losses), 84.75)
  assert.ok(year.sum(search.losses) > 90, 'the short search alone does not find it')
  let least = Infinity
  const rooms = year.candidates()
  for (const a of rooms)
    for (const b of rooms)
      for (const c of rooms)
        if (a < b && b < c) least = Math.min(least, year.sum(await year.lossesOf(new Set([a, b, c]))))
  assert.equal(least, 84.75)
})

test('all failures of the bank: three procedures cut the loss from 504 to 328 hours', async () => {
  const year = rules.createYear(rules.createWorld(bank)),
    best = await year.best(3, { swap: true })
  assert.equal(year.fails.length, 31)
  assert.equal(year.sum(await year.lossesOf(new Set())), 504)
  assert.equal(year.sum(best.losses), 328)
  assert.deepEqual([...best.ready].map((i) => bank.leaves[i].short).sort(), [
    'Fraud prevention',
    'Know your customer',
    'Technology operations',
  ])
  const list = await year.ranked(best.ready, 5)
  assert.deepEqual(
    list.map((s) => s.saves),
    [118, 52, 6, 5, 4],
  )
})

test('a search with a time limit ends in time, with a good order', async () => {
  const big = table(
    Array.from(
      { length: 240 },
      (_, i) =>
        `D${i % 8}\tC${i}\t${1 + (i % 9) / 2}\t${i % 40 === 39 ? 'P' + i : ''}\t` +
        [1, 7, 31]
          .filter((k) => i >= k)
          .map((k) => `C${i - k} (${1 + ((i * k) % 5)} h)`)
          .join('; '),
    ),
  )
  const w = rules.createWorld(big, { repair: 30, length: 72 }),
    hours = (order) => rules.lossOf(w, 0, order).hours,
    started = performance.now(),
    order = await rules.betterOrder(w, 0, { wait: rules.within(300) })
  assert.ok(performance.now() - started < 1500, `${performance.now() - started} ms`)
  assert.ok(hours(order) <= hours([0]))
  // The clock of a busy machine does not decide how good the order is. So count the pauses, not the time.
  let pauses = 0
  assert.ok(hours(await rules.betterOrder(w, 0, { wait: () => ++pauses > 60 })) < hours([0]))
})
