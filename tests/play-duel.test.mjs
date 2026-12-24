import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import * as codes from '../site/play/codes.js'
import * as rules from '../site/play/duel-rules.js'
import { parts, take, whole } from '../site/play/parts.js'

// The rules of the game Head to head and the codes that two games share, without a page.

const load = (file) => {
  const text = readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')
  return createAtlas(file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text))
}
const bank = load('retail-bank.json')
const reader = (atlas) => (role) => {
  const m = [...atlas.measures.values()].find((x) => x.role === role)
  return (c) => (m ? atlas.number(m, c) : undefined)
}
const values = (atlas) => {
  const get = reader(atlas)
  return {
    cost: get('cost'),
    importance: get('importance'),
    gap: (c) => {
      const gap = get('target')(c) - get('maturity')(c)
      return Number.isNaN(gap) ? undefined : gap
    },
  }
}
/** A player with a secret order. The larger `clear`, the fewer slips. */
function play(n, secret, clear, seed, count = rules.goalFor(n)) {
  const dice = rules.seeded(seed),
    choices = []
  let now = rules.fit(n, choices, { seed, size: 300 })
  while (choices.length < count) {
    const [a, b] = rules.nextPair(now, dice)
    choices.push([a, b, dice() < rules.chance(clear * (secret[a] - secret[b])) ? 1 : 0])
    now = rules.fit(n, choices, { seed: seed + choices.length, size: 300 })
  }
  return choices
}
const secretOf = (n, seed) => {
  const dice = rules.seeded(seed)
  return Array.from({ length: n }, () => dice() * 4 - 2)
}
const truePlaces = (secret) => secret.map((v) => 1 + secret.filter((x) => x > v).length)

test('the page finds the order of a player who does not slip', () => {
  const secret = secretOf(8, 5),
    choices = []
  for (let a = 0; a < 8; a++)
    for (let b = a + 1; b < 8; b++) choices.push([a, b, secret[a] > secret[b] ? 1 : 0])
  const now = rules.fit(8, choices)
  assert.deepEqual(now.place, truePlaces(secret))
  assert.ok(now.right > 0.9)
  assert.equal(rules.circle(choices), null)
})

test('the ranges keep their promise: about 80 per cent of them hold the true place', () => {
  let inside = 0,
    all = 0
  for (let k = 0; k < 24; k++) {
    const secret = secretOf(12, 40 + k),
      now = rules.fit(12, play(12, secret, [1, 2, 4][k % 3], 900 + k, 24), { seed: k }),
      place = truePlaces(secret)
    now.range.forEach(([lo, hi], i) => {
      assert.ok(lo <= now.place[i] && now.place[i] <= hi, 'the place is in its own range')
      inside += lo <= place[i] && place[i] <= hi
      all++
    })
  }
  const share = inside / all
  assert.ok(share > 0.74 && share < 0.97, `${Math.round(share * 100)}% of the ranges hold the true place`)
})

test('without a choice, the page says nothing about the order', () => {
  const now = rules.fit(10, [])
  assert.ok(now.range.every(([lo, hi]) => hi - lo >= 6))
  assert.ok(now.above.every((p, k) => k % 11 === 0 || (p > 0.35 && p < 0.65)))
})

test('the page asks for each pair one time before it asks again', () => {
  const n = 6,
    dice = rules.seeded(3),
    choices = []
  for (let k = 0; k < 15; k++) {
    const [a, b] = rules.nextPair(rules.fit(n, choices, { size: 100 }), dice)
    choices.push([a, b, 1])
  }
  assert.equal(new Set(choices.map(([a, b]) => Math.min(a, b) * n + Math.max(a, b))).size, 15)
})

test('the shortest circle in the choices', () => {
  const choices = [
    [0, 1, 1],
    [1, 2, 1],
    [2, 3, 1],
    [3, 0, 1],
    [2, 0, 1],
    [4, 0, 0.5],
  ]
  assert.deepEqual([...rules.circle(choices)].sort(), [0, 1, 2])
})

test('two people with opposite opinions split, and two people with one opinion do not', () => {
  const n = 12
  let alarms = 0
  for (let k = 0; k < 12; k++) {
    const secret = secretOf(n, 70 + k),
      other = secret.map((v) => -v),
      person = (s, seed) => rules.fit(n, play(n, s, 3, seed, 24), { seed })
    const against = rules.splits([person(secret, k * 9 + 1), person(other, k * 9 + 2)])
    assert.ok(against.length >= 1, 'opposite opinions give a talk')
    for (const s of against) {
      assert.ok(s.gap >= rules.apart(n) && s.sure >= rules.SPLIT)
      assert.ok(s.ask === null || s.ask !== s.i)
    }
    alarms += rules.splits([person(secret, k * 9 + 3), person(secret, k * 9 + 4)]).length
  }
  assert.ok(alarms <= 6, `${alarms} false splits in 12 pairs with ${n} things each`)
})

test('each person counts the same in the shared order', () => {
  const n = 8,
    up = rules.fit(n, play(n, [8, 7, 6, 5, 4, 3, 2, 1], 3, 1)),
    down = rules.fit(n, play(n, [1, 2, 3, 4, 5, 6, 7, 8], 3, 2)),
    two = rules.share([up, up, down])
  assert.ok(two.place[0] < two.place[7], 'two of three put the first thing first')
  // The order follows the places that the page shows for each person.
  const three = [up, down, rules.fit(n, play(n, [5, 1, 7, 3, 8, 2, 6, 4], 3, 4))],
    shared = rules.share(three),
    mean = (i) => three.reduce((sum, f) => sum + f.place[i], 0)
  shared.order.slice(1).forEach((c, k) => assert.ok(mean(shared.order[k]) <= mean(c)))
  shared.range.forEach(([lo, hi], i) =>
    assert.ok(lo <= shared.place[i] && shared.place[i] <= hi, 'the place is in its own range'),
  )
  const pair = rules.between([up, down])[0]
  assert.equal(pair.pairs, 28)
  assert.ok(pair.same < 8, 'they agree about few pairs')
})

test('the places of the model: equal numbers share a row of places', () => {
  assert.deepEqual(rules.bands([5, 3, 3, undefined, 1]), [
    [1, 2],
    [2, 4],
    [2, 4],
    [1, 5],
    [4, 5],
  ])
  const numbers = [1, 2, 3, 4, 5, 6],
    now = rules.fit(6, play(6, [6, 5, 4, 3, 2, 1], 4, 11, 15)),
    all = rules.against(now, rules.bands(numbers), numbers)
  assert.ok(all.length >= 4)
  assert.ok(all.some((x) => x.i === 0 && x.higher && x.sure > 0.8))
  assert.equal(rules.contrary([[0, 1, 1], [1, 0, 1], [2, 3, 0.5]], numbers), 1) // prettier-ignore
})

test('a code holds the choices, the name and the question, and each wrong sign is found', () => {
  const dice = rules.seeded(8)
  for (const n of [3, 12, 24, 87, 150]) {
    const choices = Array.from({ length: 30 }, () => {
      const a = Math.floor(dice() * n),
        b = (a + 1 + Math.floor(dice() * (n - 1))) % n
      return [a, b, [0, 0.5, 1][Math.floor(dice() * 3)]]
    })
    const head = {
      game: 'duel',
      question: 2,
      model: codes.printOf(bank.leaves),
      deck: { rule: 1, at: 0, print: 77 },
    }
    const code = codes.write({ ...head, name: codes.clean('Ærø Müller-Łoś') }, (w) =>
      rules.pack(n, choices, w),
    )
    const [back] = codes.find(`Hello, this is mine: ${code.toLowerCase()} . Bye`)
    assert.equal(back.fault, undefined)
    assert.equal(back.question, 2)
    assert.equal(back.name.replace(/[^\p{L}-]/gu, '').slice(0, 3), 'Ærø')
    const same = ([a, b, r]) => (a < b ? [a, b, r] : [b, a, 1 - r]).join()
    assert.deepEqual(back.read((r) => rules.unpack(n, r)).map(same), choices.map(same))
    // One wrong sign, at 20 places
    for (let k = 0; k < 20; k++) {
      const at = 5 + Math.floor(dice() * (code.length - 5))
      if (code[at] === '-') continue
      const wrong = code.slice(0, at) + (code[at] === '7' ? '8' : '7') + code.slice(at + 1)
      assert.ok(
        codes.find(wrong).every((c) => c.fault),
        'the page sees the wrong sign',
      )
    }
  }
})

test('each set of a model has names to compare, also in a part of a very large model', () => {
  const full = load('universal-bank.json')
  const atlases = [
    bank,
    load('city-hospital.json'),
    load('airline.tsv'),
    take(full, whole(full), createAtlas),
  ]
  for (const p of parts(full).filter((_, i) => i % 12 === 5)) atlases.push(take(full, p, createAtlas))
  for (const atlas of atlases) {
    const all = rules.sets(atlas, values(atlas))
    assert.ok(all.length > 0, atlas.name)
    for (const s of all) {
      assert.ok(s.nodes.length >= rules.LEAST && s.nodes.length <= rules.ALL, `${atlas.name}: ${s.label}`)
      assert.equal(new Set(s.nodes).size, s.nodes.length)
      assert.doesNotMatch(s.label, /undefined|NaN/)
    }
  }
})
