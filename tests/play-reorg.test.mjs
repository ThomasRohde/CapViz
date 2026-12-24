import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import { parts, take, whole } from '../site/play/parts.js'
import * as rules from '../site/play/reorg-rules.js'

// The rules of the game Reorg studio, without its page.

const load = (file) => {
  const text = readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')
  return createAtlas(file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text))
}
const table = (head, rows) =>
  createAtlas(fromTable(parseTable([head, ...rows].join('\n').replaceAll('|', '\t'))))
const full = load('universal-bank.json')
const atlases = {
  bank: load('retail-bank.json'),
  hospital: load('city-hospital.json'),
  airline: load('airline.tsv'),
  universal: take(full, whole(full), createAtlas),
}
const size = (n) => full.find(n.id)?.leaves.length || n.leaves.length || 1
const studio = (name, options = {}) =>
  rules.createStudio(atlases[name], { ...(name === 'universal' && { size }), ...options })
const free = { wait: () => {} }
const lines = new Map()
/** The line of each model. The search runs one time for all tests. */
async function line(name) {
  if (!lines.has(name)) {
    const s = studio(name)
    lines.set(name, { s, all: await rules.frontier(s, free) })
  }
  return lines.get(name)
}
const sum = (list) => list.reduce((a, b) => a + b, 0)
/** Random numbers that are the same in each run. */
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647

/** The rules again, written in another way: from the model itself, one department after the other. */
function second(s, org) {
  const home = new Map()
  s.groups.forEach((g) => {
    const inside = g.node.leaves.length ? g.node.leaves : [g.node]
    for (const c of inside) home.set(c.id, org[g.i])
  })
  const handoffs = s.atlas.links.filter(
    (l) => home.has(l.from.id) && home.has(l.to.id) && home.get(l.from.id) !== home.get(l.to.id),
  ).length
  const members = s.departments.map((d) => s.groups.filter((g) => org[g.i] === d.i))
  const legal = members.every(
    (list) =>
      sum(list.map((g) => g.size)) <= s.limit &&
      list.every(
        (a) => !(s.apart && s.free.has(a.i)) || list.every((b) => a === b || s.today[a.i] === s.today[b.i]),
      ),
  )
  return {
    handoffs,
    legal: legal && [...s.locked].every((i) => org[i] === s.today[i]),
    moves: org.filter((d, i) => d !== s.today[i]).length,
  }
}
/** The fewest hand-offs of all organisations with this number of moves or fewer. It looks at each one. */
function exhaustive(s, most) {
  const best = Array(most + 1).fill(Infinity)
  const go = (org, first, moves) => {
    if (rules.legal(s, org)) best[moves] = Math.min(best[moves], rules.handoffs(s, org))
    if (moves === most) return
    for (let i = first; i < org.length; i++)
      for (const d of s.departments)
        if (d.i !== s.today[i]) {
          org[i] = d.i
          go(org, i + 1, moves + 1)
          org[i] = s.today[i]
        }
  }
  go(s.today.slice(), 0, 0)
  return best.map((_, k) => Math.min(...best.slice(0, k + 1)))
}
const at = (all, moves) => all.filter((e) => e.moves <= moves).at(-1).handoffs

test('the four samples and each part of the large bank start with a legal organisation', () => {
  for (const name of Object.keys(atlases)) {
    assert.equal(rules.missing(atlases[name]), '', name)
    const s = studio(name)
    assert.ok(rules.legal(s, s.today), name)
    assert.ok(s.limit > s.largest)
    assert.equal(rules.moved(s, s.today).length, 0)
  }
  assert.equal(rules.handoffs(studio('bank'), studio('bank').today), 93)
  for (const p of parts(full)) {
    const s = take(full, p, createAtlas)
    if (!rules.missing(s))
      assert.ok(rules.legal(rules.createStudio(s), rules.createStudio(s).today), p.name)
  }
})

test('a model that this game cannot use gets one sentence', () => {
  const links = 'Domain|Capability|Needs'
  assert.match(rules.missing(table('Domain|Capability', ['A|One', 'B|Two'])), /no links/)
  assert.match(rules.missing(table(links, ['A|One|Two', 'A|Two|'])), /only one domain/)
  assert.match(rules.missing(table(links, ['A|One|Two', 'B|Two|'])), /three or more links/)
  const many = Array.from({ length: 16 }, (_, i) => `Domain ${i}|Thing ${i}|Thing ${(i + 1) % 16}`)
  assert.match(rules.missing(table(links, many)), /14 domains and 100 groups at most.*16 and 16/)
  assert.match(rules.missing(load('small-city.json')), /no links/)
})

test('a second program counts the same hand-offs and finds the same legal organisations', () => {
  const chance = dice(11)
  for (const name of Object.keys(atlases)) {
    const s = studio(name)
    let legal = 0
    for (let k = 0; k < 300; k++) {
      const org = s.today.slice()
      for (let m = 0; m < 1 + k / 60; m++)
        org[Math.floor(chance() * org.length)] = Math.floor(chance() * s.departments.length)
      const other = second(s, org)
      assert.equal(rules.handoffs(s, org), other.handoffs)
      assert.equal(rules.legal(s, org), other.legal)
      legal += other.legal
      const i = Math.floor(chance() * org.length),
        next = org.slice()
      next[i] = Math.floor(chance() * s.departments.length)
      if (next[i] !== org[i])
        assert.equal(
          rules.handoffs(s, org) - rules.pull(s, org, i, next[i]) + rules.pull(s, org, i, org[i]),
          second(s, next).handoffs,
        )
    }
    assert.ok(legal > 20 && legal < 300, `${name}: ${legal}`)
  }
})

test('each organisation that the page finds is legal, and each one has fewer hand-offs', async () => {
  for (const name of Object.keys(atlases)) {
    const { s, all } = await line(name)
    assert.equal(all[0].moves, 0)
    assert.ok(all.length > 3, name)
    all.forEach((e, k) => {
      const other = second(s, e.org)
      assert.ok(other.legal, `${name} ${e.moves}`)
      assert.equal(other.handoffs, e.handoffs)
      assert.equal(other.moves, e.moves)
      if (k) assert.ok(e.handoffs < all[k - 1].handoffs && e.moves > all[k - 1].moves)
    })
  }
})

test('with one and two moved groups, no organisation is better than the one that the page finds', async () => {
  for (const name of ['bank', 'hospital', 'airline']) {
    const { s, all } = await line(name)
    exhaustive(s, 2).forEach((best, moves) => assert.equal(at(all, moves), best, `${name} ${moves}`))
  }
  const { s, all } = await line('universal')
  assert.equal(at(all, 1), exhaustive(s, 1)[1])
})

test('in small models, the page finds the best organisation of all', async () => {
  const chance = dice(5)
  let same = 0
  for (let k = 0; k < 30; k++) {
    const rows = Array.from({ length: 7 }, (_, i) => {
      const needs = [0, 1, 2, 3, 4, 5, 6].filter((j) => j !== i && chance() < 0.4).map((j) => `C${j}`)
      return `D${i % 3}|C${i}|${needs.join('; ')}`
    })
    const s = rules.createStudio(table('Domain|Capability|Needs', rows), { limit: 4 })
    if (k % 3 === 0) s.free.add(k % 7)
    if (k % 5 === 0) s.locked.add((k + 3) % 7)
    const all = await rules.frontier(s, free),
      best = exhaustive(s, 7)
    if (best.every((n, moves) => at(all, moves) === n)) same++
  }
  assert.equal(same, 30)
})

test('the steps to an organisation keep each rule', async () => {
  for (const name of Object.keys(atlases)) {
    const { s, all } = await line(name)
    for (const [a, b] of [...all.map((e) => [all[0], e]), [all.at(-1), all[1]], [all[2], all.at(-1)]]) {
      const plan = rules.steps(s, a.org, b.org)
      let org = a.org.slice()
      for (const { moves, saved } of plan) {
        const before = rules.handoffs(s, org)
        org = org.slice()
        for (const [i, d] of moves) org[i] = d
        assert.ok(second(s, org).legal, name)
        assert.equal(before - rules.handoffs(s, org), saved)
      }
      assert.deepEqual(org, b.org)
      assert.equal(sum(plan.map((p) => p.saved)), a.handoffs - b.handoffs)
    }
  }
})

test('two full departments change groups in one step', () => {
  const s = rules.createStudio(
    table('Domain|Capability|Needs', ['A|One|Two', 'A|Three|Four', 'B|Two|', 'B|Four|Two']),
    { limit: 2 },
  )
  const plan = rules.steps(s, s.today, [1, 0, 0, 1])
  assert.equal(plan.length, 1)
  assert.deepEqual(plan[0].moves, [
    [0, 1],
    [2, 0],
  ])
})

test('fewer rules never give more hand-offs', async () => {
  const best = async (change) => {
    const s = studio('bank')
    change?.(s)
    const all = await rules.frontier(s, free)
    assert.ok(all.every((e) => second(s, e.org).legal))
    return { s, all, low: all.at(-1).handoffs }
  }
  const now = await best()
  const open = await best((s) => (s.apart = false))
  const large = await best((s) => (s.limit = 20))
  const fixed = await best((s) => [...'abcdefghij'].forEach((_, i) => s.locked.add(i)))
  assert.equal(now.low, 78)
  assert.ok(open.low <= now.low && large.low < now.low && fixed.low > now.low)
  assert.ok(fixed.all.every((e) => rules.moved(fixed.s, e.org).every((i) => i > 9)))
  // An independent group has no new neighbour, and it is not a new neighbour.
  const { s, all } = now
  assert.deepEqual(
    [...s.free].map((i) => s.groups[i].full.toLowerCase()),
    ['risk management', 'regulatory compliance'],
  )
  for (const e of all)
    for (const i of s.free)
      for (const g of s.groups)
        if (g.i !== i && e.org[g.i] === e.org[i]) assert.equal(s.today[g.i], s.today[i])
})

test('groups that control others are found by name, and similar names are not', () => {
  const names = ['Internal audit', 'Regulatory Compliance', 'Risk Management', 'Fraud supervision']
  const others = ['Infection control', 'Operations control', 'Climate risk', 'Risk appetite']
  const s = rules.createStudio(
    table(
      'Domain|Capability|Needs',
      [...names, ...others].map((n, i) => `D${i % 2}|${n}|${names[0]}`),
    ),
  )
  assert.deepEqual(
    s.groups
      .filter((g) => s.free.has(g.i))
      .map((g) => g.full)
      .sort(),
    names.sort(),
  )
})

test('the advice is the organisation with the lowest sum of hand-offs and moves', async () => {
  const { all } = await line('bank')
  assert.deepEqual([rules.advice(all, 2).moves, rules.advice(all, 2).handoffs], [4, 82])
  assert.equal(rules.advice(all, 0), all.at(-1))
  assert.equal(rules.advice(all, 50).moves, 0)
  for (let price = 0, last = Infinity; price < 6; price += 0.5) {
    const { moves } = rules.advice(all, price)
    assert.ok(moves <= last)
    last = moves
  }
})

test('the numbers of the page for the meeting agree with each other', async () => {
  for (const name of Object.keys(atlases)) {
    const { s, all } = await line(name)
    for (const e of all) {
      const rows = rules.table(s, e.org),
        between = rules.borders(s, e.org)
      assert.equal(sum(between.map((b) => b.count)), e.handoffs)
      assert.equal(sum(rows.map((r) => r.after.out)), e.handoffs * 2)
      assert.equal(sum(rows.map((r) => r.after.inside)), s.links.length - e.handoffs)
      assert.equal(sum(rows.map((r) => r.after.size)), sum(rows.map((r) => r.before.size)))
      for (const { a, b, count, top } of between) {
        assert.ok(e.org[top[0]] === a && e.org[top[1]] === b && top[2] <= count)
        assert.equal(top[2], s.W[top[0]][top[1]])
      }
      for (const w of rules.worth(s, e.org)) {
        const back = e.org.slice()
        back[w.i] = s.today[w.i]
        assert.equal(rules.handoffs(s, back) - e.handoffs, w.saves)
        if (w.makesRoom) assert.equal(rules.legal(s, back), false)
      }
    }
    const stay = sum(
      rules
        .always(
          s,
          all.map((e) => e.org),
        )
        .map((p) => p.count),
    )
    assert.ok(stay > 0 && stay <= all.at(-1).handoffs, name)
  }
  const { s, all } = await line('bank')
  assert.equal(
    sum(
      rules
        .always(
          s,
          all.map((e) => e.org),
        )
        .map((p) => p.count),
    ),
    58,
  )
})

test('the page tells its rules and asks up to three questions', async () => {
  for (const name of Object.keys(atlases)) {
    const { s, all } = await line(name)
    const chance = dice(3)
    for (const e of all.slice(1)) {
      const org = e.org.slice()
      if (chance() < 0.5) org[0] = s.departments.length - 1
      const text = [...rules.talks(s, org, all), ...rules.ruleText(s)]
      assert.ok(text.length > 2 && rules.talks(s, org, all).length <= 3)
      for (const t of text) {
        assert.match(t, /^[A-Z‘].*[.?]$/)
        assert.doesNotMatch(t, /undefined|NaN|\[object|\b1 (groups|hand-offs|capabilities)\b|  /)
      }
    }
  }
  const { s, all } = await line('bank')
  const org = s.today.slice(),
    treasury = s.groups.findIndex((g) => g.name === 'Treasury')
  org[treasury] = 0
  assert.match(
    rules.talks(s, org, all)[0],
    /^Why does Treasury.* move\? When only this group goes back, the number of hand-offs falls by \d+\.$/,
  )
  assert.match(
    rules.talks(s, org, all)[1],
    /^With one moved group, the page found 91 hand-offs, not \d+\. What speaks against/,
  )
  s.locked.add(0)
  assert.match(rules.ruleText(s).at(-1), new RegExp(`^${s.groups[0].full} does not move\\.$`))
  s.locked.clear()
})

test('names with the word and get quotation marks in a list', () => {
  assert.equal(rules.names(['Risk']), 'Risk')
  assert.equal(rules.names(['Risk', 'Data', 'Tax']), 'Risk, Data and Tax')
  assert.equal(rules.names(['Sales and Service']), 'Sales and Service')
  assert.equal(rules.names(['Sales and Service', 'Tax']), '‘Sales and Service’ and ‘Tax’')
})

test('the organisation units of a model can also be the departments of today', async () => {
  for (const name of ['bank', 'hospital', 'universal']) {
    const set = rules.unitSet(atlases[name]),
      s = studio(name, { from: 'units' })
    assert.ok(set, name)
    assert.ok(s.departments.length > 1 && s.departments.length <= rules.MOST.departments)
    assert.ok(s.departments.every((d) => s.today.includes(d.i)))
    assert.ok(rules.legal(s, s.today))
    // The page names the units that have no group.
    const here = s.departments.map((d) => d.name),
      absent = set.items.filter((i) => i.nodes.length && !here.includes(i.name)).map((i) => i.name)
    assert.deepEqual(s.units.absent, absent, name)
    for (const unit of absent) assert.ok(rules.ruleText(s).join(' ').includes(unit), unit)
    // Each group is in the unit that has the most of its capabilities.
    for (const g of s.groups) {
      const count = (item) => g.node.leaves.filter((c) => item.nodes.includes(c)).length
      const mine = set.items.find((i) => i.name === s.departments[s.today[g.i]].name)
      if (mine)
        assert.ok(
          set.items.every((i) => count(i) <= count(mine)),
          g.full,
        )
    }
  }
})
