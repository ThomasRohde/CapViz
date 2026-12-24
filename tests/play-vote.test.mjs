import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import * as codes from '../site/play/codes.js'
import { needs, sets } from '../site/play/decks.js'
import { parts, take, whole } from '../site/play/parts.js'
import * as rules from '../site/play/vote-rules.js'

// The rules of the game The quiet vote, without a page.

const load = (file) => {
  const text = readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')
  return createAtlas(file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text))
}
const bank = load('retail-bank.json')
const reader = (atlas) => (role) => {
  const m = [...atlas.measures.values()].find((x) => x.role === role && x.type === 'number')
  return (c) => {
    const v = m && atlas.value(m, c)
    return Number.isFinite(v) ? v : undefined
  }
}
const firstSet = (atlas) => {
  const get = reader(atlas)
  return sets(atlas, { cost: get('cost'), importance: get('importance'), gap: () => undefined })[0]
}
const units = (atlas) => [...atlas.sets.values()].find((s) => s.role === 'units')
let seed = 11
const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const score = () => 1 + Math.floor(dice() * 5)
/** All rows of n votes. */
const every = (n, from) =>
  n ? every(n - 1, from).flatMap((r) => [0, 1, 2, 3, 4, 5].slice(from).map((s) => [...r, s])) : [[]]

test('the shapes of some rows', () => {
  const kind = (text) => rules.read([...text].map(Number)).kind
  for (const [text, want] of Object.entries({
    1114455: 'camps',
    11441123: 'camps',
    13333333: 'lone',
    1333: 'lone',
    135: 'spread',
    14: 'camps',
    23: 'calm',
    23333444: 'calm',
    2233445: 'spread',
    '0003': 'unknown',
    '03': 'unknown',
    '0000': 'unknown',
    '0033': 'unknown',
    '00333': 'calm',
  }))
    assert.equal(kind(text), want, text)
})

test('the page says of a shape only what is true, in all rows of 2 to 6 votes', () => {
  for (const n of [2, 3, 4, 5, 6])
    for (const votes of every(n, n < 6 ? 0 : 1)) {
      const r = rules.read(votes),
        known = votes.filter(Boolean),
        k = known.length,
        text = votes.join('')
      const near = Math.max(...[1, 2, 3, 4].map((s) => known.filter((v) => v === s || v === s + 1).length))
      if (r.kind === 'unknown') {
        assert.ok(k * 2 <= n, text)
        continue
      }
      const low = r.low.map((i) => votes[i]),
        high = r.high.map((i) => votes[i]),
        gap = Math.min(...high) - Math.max(...low),
        mid = k - low.length - high.length,
        less = Math.min(low.length, high.length)
      if (r.kind === 'camps') {
        assert.ok(gap >= 2 && less >= rules.camp(k) && mid <= rules.between(k), text)
        assert.ok(gap === r.gap && r.at > Math.max(...low) && r.at < Math.min(...high), text)
      }
      if (r.kind === 'lone') assert.ok(gap >= 2 && mid === 0 && less < rules.camp(k), text)
      if (r.kind === 'calm') assert.ok(near >= 0.8 * k, text)
      if (r.kind === 'spread')
        assert.ok(near < 0.8 * k && Math.max(...known) - Math.min(...known) >= 2, text)
      // The middle vote has as many votes below as above, and the average is the average.
      const at = r.middle
      assert.ok(
        known.filter((v) => v < at).length <= k / 2 && known.filter((v) => v > at).length <= k / 2,
        text,
      )
      assert.ok(Math.abs(r.mean - known.reduce((a, b) => a + b) / k) < 1e-9)
      assert.equal(rules.hollow(r), k > 1 && !known.includes(Math.round(r.mean)))
      // The order of the people does not change the shape.
      assert.equal(rules.read([...votes].reverse()).kind, r.kind)
    }
})

test('the chance of a false alarm agrees with a simulation', () => {
  for (const n of [2, 3, 5, 8, 13, 24]) {
    const exact = rules.chance(n),
      seen = { camps: 0, lone: 0, spread: 0, calm: 0, unknown: 0 },
      runs = 6000
    assert.ok(Math.abs(Object.values(exact).reduce((a, b) => a + b) - 1) < 1e-9)
    for (let i = 0; i < runs; i++)
      seen[
        rules.read(
          Array.from({ length: n }, () => {
            const d = dice()
            return d < rules.SLIP ? 2 : d < 2 * rules.SLIP ? 4 : 3
          }),
        ).kind
      ] += 1 / runs
    for (const k in seen) assert.ok(Math.abs(seen[k] - exact[k]) < 0.03, `${n} ${k}`)
  }
})

test('the minutes always make the full meeting, and the most urgent talk gets the most', () => {
  for (let i = 0; i < 400; i++) {
    const heat = Array.from({ length: 1 + Math.floor(dice() * 3) }, () => 0.2 + dice() * 9).sort(
      (a, b) => b - a,
    )
    for (const total of [15, 30, 45, 60, 90, 120]) {
      const m = rules.minutes(heat, total)
      assert.equal(
        m.reduce((a, b) => a + b),
        total,
      )
      assert.ok(m.every((x, k) => x >= 5 && x % 5 === 0 && (!k || m[k - 1] >= x)))
    }
  }
  assert.deepEqual(rules.minutes([], 60), [])
})

test('one moved vote changes the agenda only where the page says so', () => {
  for (let i = 0; i < 40; i++) {
    const people = 2 + Math.floor(dice() * 7),
      rows = Array.from({ length: 12 }, () =>
        rules.read(Array.from({ length: people }, () => (dice() < 0.05 ? 0 : score()))),
      ),
      weights = rows.map(() => 1 + Math.floor(dice() * 5)),
      { first, sure, can } = rules.steady(rows, weights, 3)
    assert.deepEqual(first, rules.rank(rows, weights).talks.slice(0, 3))
    for (let j = 0; j < 30; j++) {
      const r = Math.floor(dice() * 12),
        p = Math.floor(dice() * people),
        s = rows[r].votes[p] + (dice() < 0.5 ? -1 : 1)
      if (!rows[r].votes[p] || s < 1 || s > 5) continue
      const now = rules.rank(rows.with(r, rules.read(rows[r].votes.with(p, s))), weights).talks.slice(0, 3)
      assert.ok(sure.every((x) => now.includes(x)))
      assert.ok(now.every((x) => first.includes(x) || can.includes(x)))
    }
  }
})

test('talks come before agreement, and a missing weight counts as a usual one', () => {
  const rows = ['3334', '1155', '1144', '0003', '2233'].map((t) => rules.read([...t].map(Number)))
  assert.deepEqual(rules.rank(rows).talks, [1, 2])
  assert.deepEqual(rules.rank(rows, [5, 1, 5, 5, 5]).talks, [2, 1])
  assert.deepEqual(rules.rank(rows, [undefined, undefined, 2, 2, 2]).talks, [1, 2])
  assert.equal(rules.rank(rows).order.length, 5)
})

test('a vote goes through a code, with a name and with “I do not know”', () => {
  const deck = { rule: 0, at: 0, list: [3, 9, 12, 44, 80], print: 77 },
    want = { game: 'vote', question: codes.OWN, ask: 'Can we do this next year', model: 1234, deck }
  for (let i = 0; i < 60; i++) {
    const votes = Array.from({ length: 5 }, () => Math.floor(dice() * 6)),
      name = i % 2 ? 'Ægir Ø. 2' : ''
    const code = codes.write({ ...want, name }, (w) => rules.pack(votes, w)),
      [found] = codes.find(`Hello\n${name}: ${code}\nBye`)
    assert.equal(codes.refuse(found, want), '')
    assert.equal(found.name, name)
    assert.deepEqual(
      found.read((r) => rules.unpack(5, r)),
      votes,
    )
  }
  const [invitation] = codes.find(codes.write({ ...want, invite: true }, () => {}))
  assert.ok(invitation.invite && invitation.ask === want.ask)
  assert.match(codes.refuse(invitation, { ...want, game: 'duel' }), /This is “Head to head”/)
})

test('each bead has its own letters', () => {
  const lists = [
    ['Ada', 'Ben', 'Anna', 'Anders', 'Bo', 'Person 7', 'Person 8'],
    ['Ann', 'Anna', 'Anne', 'Ann 2'],
    ['李雷', '韩梅', 'Ægir', 'Åse', 'Øyvind', 'Ole'],
    Array.from({ length: 24 }, (_, i) => `Person ${i + 1}`),
  ]
  for (const names of lists) {
    const out = rules.letters(names)
    assert.equal(new Set(out).size, names.length, out.join())
    assert.ok(out.every((x) => x.length >= 1 && x.length <= 3))
  }
  assert.deepEqual(
    rules.shorts(['Personal customers', 'Business customers', 'Group risk', 'Group finance', 'Technology']),
    ['Personal', 'Business', 'Risk', 'Finance', 'Technology'],
  )
  assert.deepEqual(rules.shorts(['Person 1', 'Person 2']), ['Person 1', 'Person 2'])
})

test('each model gives invented people who vote from 1 to 5', () => {
  const full = load('universal-bank.json'),
    small = createAtlas(
      fromTable(parseTable('Domain\tCapability\nShop\tSell\nShop\tDeliver\nMoney\tPay\nMoney\tBook')),
    )
  const all = [
    bank,
    load('city-hospital.json'),
    load('airline.tsv'),
    small,
    take(full, whole(full), createAtlas),
  ]
  for (const p of parts(full).filter((_, i) => i % 12 === 5)) all.push(take(full, p, createAtlas))
  for (const atlas of all) {
    const nodes = firstSet(atlas).nodes,
      { people } = rules.cast(atlas, nodes, units(atlas)),
      need = needs(atlas)
    assert.ok(people.length >= 3 && people.length <= 7, atlas.name)
    assert.equal(new Set(people.map((p) => p.name)).size, people.length)
    for (const own of [true, false])
      for (const node of nodes)
        for (const [i, p] of people.entries())
          for (const base of [1, 2.5, 5]) {
            const s = rules.invented(p, node, base, need, own, i)
            assert.ok(Number.isInteger(s) && s >= 1 && s <= 5)
          }
  }
})

test('the bank shows what the site says: an average that nobody gave', () => {
  const node = bank.leaves.find((c) => (c.short || c.name).toLowerCase() === 'anti-money laundering'),
    { people } = rules.cast(bank, firstSet(bank).nodes, units(bank)),
    need = needs(bank),
    votes = people.map((p) => rules.invented(p, node, bank.number('maturity', node), need, true)),
    row = rules.read(votes)
  assert.ok(firstSet(bank).nodes.includes(node))
  assert.deepEqual([...votes].sort(), [1, 1, 1, 1, 3, 4, 4])
  assert.equal(row.mean.toFixed(1), '2.1')
  assert.ok(rules.hollow(row) && row.kind === 'camps')
})

test('a second vote closes a crack only when the sides are not apart', () => {
  const read = (t) => rules.read([...t].map(Number))
  assert.deepEqual(rules.moved(read('1144'), read('2233')), {
    closed: true,
    agreed: true,
    nearer: true,
    people: 4,
  })
  assert.equal(rules.moved(read('1155'), read('1144')).closed, false)
  assert.equal(rules.moved(read('1155'), read('1144')).nearer, true)
  assert.equal(rules.moved(read('1144'), read('0004')).closed, false)
  for (const votes of every(5, 1)) {
    const next = rules.nearer(votes),
      m = rules.moved(rules.read(votes), rules.read(next))
    assert.ok(next.every((s, i) => s >= 1 && s <= 5 && Math.abs(s - votes[i]) <= 1))
    assert.ok(rules.read(next).apart <= rules.read(votes).apart + 1e-9 && !(m.closed && !m.nearer))
  }
})
