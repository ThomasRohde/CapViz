// The rules of Capability trumps. A second, simple program checks the dealer, the bars and the sentences.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import * as T from '../site/play/trumps-rules.js'
import { ART, COLOURS, choose } from '../site/play/trumps-art.js'
import { parts, take, whole } from '../site/play/parts.js'

const text = (file) => readFileSync(new URL(`../models/${file}`, import.meta.url), 'utf8')
const json = (file) => createAtlas(JSON.parse(text(file)))
const large = json('universal-bank.json')
const models = {
  bank: json('retail-bank.json'),
  hospital: json('city-hospital.json'),
  airline: createAtlas(fromTable(parseTable(text('airline.tsv')))),
  universal: take(large, whole(large), createAtlas),
  payments: take(
    large,
    parts(large).find((p) => p.focus === '5'),
    createAtlas,
  ),
}
const decks = Object.fromEntries(Object.entries(models).map(([name, atlas]) => [name, T.createDeck(atlas)]))

/** Plays one match. `choice(pair, deck, match)` returns the key of a value. */
function play(deck, seed, choice, look = () => {}) {
  const match = T.newMatch(deck, seed)
  for (let i = 0; i < deck.rounds; i++) {
    const pair = T.deal(deck, match)
    if (!pair) break
    const key = choice(pair, deck, match)
    look(pair, match, key, T.answer(deck, match, pair, key))
  }
  return match
}
const random = (chance) => (pair) => pair.free[Math.floor(chance() * pair.free.length)]

test('each model gives a deck with a card for each capability', () => {
  for (const [name, deck] of Object.entries(decks)) {
    assert.equal(deck.cards.length, models[name].leaves.length, name)
    assert.ok(deck.playable, name)
    assert.ok(deck.values.length >= 3 && deck.values.length <= 6, name)
    assert.equal(new Set(deck.values.map((v) => v.key)).size, deck.values.length, name)
    assert.equal(new Set(deck.cards.map((c) => `${c.name} ${c.where}`)).size, deck.cards.length, name)
  }
})

test('the values on the cards are the values of the model', () => {
  const { cards } = decks.bank,
    links = models.bank.links
  for (const c of cards) {
    const { maturity, target, spend } = c.node.data
    assert.equal(c.v.maturity, maturity)
    assert.equal(c.v.cost, spend)
    assert.ok(Math.abs(c.v.gap - (target - maturity)) < 0.051, c.name)
    assert.equal(
      c.v.needed,
      new Set(links.filter((l) => l.from.id === c.id).map((l) => l.to.id)).size,
      c.name,
    )
  }
})

test('a bar is the share of the other cards with a lower value', () => {
  for (const deck of Object.values(decks))
    for (const { key } of deck.values) {
      const known = deck.cards.filter((c) => c.v[key] !== undefined)
      for (const c of known.filter((_, i) => i % 7 === 0)) {
        let lower = 0,
          higher = 0
        for (const o of known) {
          if (o.v[key] < c.v[key]) lower++
          if (o.v[key] > c.v[key]) higher++
        }
        assert.equal(T.bar(deck, c, key), lower / (known.length - 1))
        assert.equal(c.above[key], higher)
      }
    }
})

test('the dealer gives a choice in each round: no tie, some values win and some lose', () => {
  for (const [name, deck] of Object.entries(decks))
    for (let seed = 1; seed <= 60; seed++) {
      const seen = new Set()
      const match = play(deck, seed, random(T.dice(seed * 7)), (pair, m) => {
        const { mine, other, free, up } = pair,
          first = m.log.length <= deck.turn
        assert.notEqual(mine, other)
        assert.equal(up, first, `${name}: the table turns in the middle`)
        assert.ok(free.length >= 2, name)
        const wins = free.filter((k) => (up ? mine.v[k] > other.v[k] : mine.v[k] < other.v[k]))
        for (const k of free) assert.notEqual(mine.v[k], other.v[k], name)
        assert.ok(wins.length > 0 && wins.length < free.length, name)
        if (name === 'bank') for (const c of [mine, other]) assert.ok(!seen.has(c), 'no card comes back')
        seen.add(mine).add(other)
      })
      assert.equal(match.log.length, deck.rounds, name)
      assert.ok(Object.values(match.uses).every((n) => n >= 0))
    }
})

test('a player who only looks at the bars gets about half of the rounds', () => {
  for (const [name, deck] of Object.entries(decks)) {
    let right = 0
    for (let seed = 1; seed <= 100; seed++) {
      const match = play(deck, seed, (pair) => {
        // The best bar, found again here: the longest one first, and the shortest one after the table turns.
        const share = (k) => (pair.up ? pair.mine.below[k] : pair.mine.above[k]) / (deck.known[k] - 1)
        return [...pair.free].sort((a, b) => share(b) - share(a))[0]
      })
      right += match.log.filter((r) => r.won).length
      assert.equal(T.result(deck, match).base, match.log.filter((r) => !r.trap).length)
    }
    assert.ok(Math.abs(right / 100 - Math.ceil(deck.rounds / 2)) < 0.35, `${name}: ${right / 100}`)
  }
})

test('a player who knows all the cards gets all the rounds', () => {
  for (const [name, deck] of Object.entries(decks)) {
    const match = play(deck, 5, ({ mine, other, free, up }) =>
      free.find((k) => (up ? mine.v[k] > other.v[k] : mine.v[k] < other.v[k])),
    )
    assert.equal(T.result(deck, match).right.length, deck.rounds, name)
  }
})

test('the same number gives the same match', () => {
  const names = (seed) =>
    play(decks.hospital, seed, (p) => p.free[0]).log.map((r) => `${r.mine.name}/${r.other.name}`)
  assert.deepEqual(names(11), names(11))
  assert.notDeepEqual(names(11), names(12))
})

test('the sentences are true and complete', () => {
  const MORE = /more|larger|further|higher|better/,
    LESS = /less|fewer|smaller|nearer|lower|weaker/
  for (const [name, deck] of Object.entries(decks))
    for (let seed = 1; seed <= 40; seed++) {
      const match = play(deck, seed, random(T.dice(seed)), (pair, m, key, r) => {
        const v = deck.values.find((x) => x.key === key),
          { head, text: bet } = T.claim(deck, r)
        assert.match(head, pair.up ? MORE : LESS, name)
        assert.match(bet, new RegExp(`^You bet: ${pair.up ? 'below' : 'above'} `))
        if (!r.won) {
          assert.ok(pair.up ? r.other.v[key] > r.mine.v[key] : r.other.v[key] < r.mine.v[key])
          assert.ok(pair.free.includes(r.better) && r.better !== key)
        }
        const fact = T.truth(deck, r.other, key),
          said = /(No|one|\d+)( of \d+)? (capability|have)/.exec(fact.split(/[.:] /).at(-1))
        const n = said[1] === 'No' ? 0 : said[1] === 'one' ? 1 : +said[1]
        assert.equal(n, Math.min(r.other.above[key], r.other.below[key]), fact)
        for (const s of [head, bet, fact, T.ask(deck, r), T.question(deck, r.other), v.label, v.about])
          assert.doesNotMatch(s, /undefined|NaN|null|\bInfinity|  /, s)
        assert.match(T.ask(deck, r), /\?$/)
      })
      const e = T.result(deck, match)
      assert.equal(e.right.length + e.wrong.length, deck.rounds)
      assert.ok(e.more + e.less <= e.wrong.length)
      assert.equal(
        e.values.reduce((n, x) => n + x.asked.length, 0),
        deck.rounds,
      )
      if (e.wrong.some((r) => r.miss)) assert.equal(e.top.miss, Math.max(...e.wrong.map((r) => r.miss)))
    }
})

test('a card that no card loses against is not a guess', () => {
  const deck = decks.bank,
    match = T.newMatch(deck, 1),
    low = Math.min(...deck.cards.map((c) => c.v.importance)),
    mine = deck.cards.find((c) => c.v.importance === low),
    other = deck.cards.find((c) => c.v.importance > low)
  const r = T.answer(deck, match, { mine, other, up: true, free: ['importance', 'maturity'] }, 'importance')
  assert.equal(r.won, false)
  assert.equal(r.miss, 0)
})

test('a model without values gives cards to write on, and a very small model is refused', () => {
  const list = (n) =>
    createAtlas(
      fromTable(
        parseTable(
          `Name\tDomain\n${Array.from({ length: n }, (_, i) => `Skill ${i}\tArea ${i % 3}`).join('\n')}`,
        ),
      ),
    )
  const names = list(15)
  assert.equal(T.missing(names), '')
  const deck = T.createDeck(names)
  assert.equal(deck.playable, false)
  assert.equal(deck.cards.length, 15)
  assert.equal(choose(deck.cards).size, 15)
  assert.match(T.missing(list(9)), /needs 10 capabilities.*has 9/)
})

test('missing values are not dealt', () => {
  const model = JSON.parse(text('retail-bank.json')),
    chance = T.dice(3)
  let gone = 0
  const strip = (n) => {
    n.children?.forEach(strip)
    for (const k of ['maturity', 'importance']) if (k in n && chance() < 0.3) (delete n[k], gone++)
  }
  model.roots.forEach(strip)
  assert.ok(gone > 20)
  const deck = T.createDeck(createAtlas(model))
  for (let seed = 1; seed <= 30; seed++)
    play(deck, seed, random(T.dice(seed)), ({ mine, other, free }) => {
      for (const k of free) assert.ok(mine.v[k] !== undefined && other.v[k] !== undefined)
    })
})

test('each card gets a picture that exists', () => {
  assert.deepEqual(Object.keys(ART).sort(), Object.keys(COLOURS).sort())
  for (const [name, colours] of Object.entries(COLOURS)) {
    assert.equal(colours[0].length, 3, name)
    assert.equal(colours.length, 4, name)
    assert.doesNotMatch(ART[name], /undefined|NaN/, name)
  }
  for (const [name, deck] of Object.entries(decks)) {
    const pictures = choose(deck.cards)
    assert.equal(pictures.size, deck.cards.length, name)
    for (const { art, tint } of pictures.values()) assert.ok(ART[art] && COLOURS[art][0][tint], name)
    // One picture is not on more than a quarter of the cards.
    const times = {}
    for (const { art } of pictures.values()) times[art] = (times[art] ?? 0) + 1
    assert.ok(Math.max(...Object.values(times)) <= Math.max(5, deck.cards.length * 0.26), name)
  }
  const of = (deck, name) => choose(deck.cards).get(deck.cards.find((c) => c.name === name)).art
  assert.equal(of(decks.airline, 'Boarding'), 'plane')
  assert.equal(of(decks.hospital, 'Prescribing'), 'pills')
  assert.equal(of(decks.bank, 'Credit risk'), 'umbrella')
  assert.ok(
    [...choose(decks.payments.cards).values()].every((p) => !['bed', 'plane', 'pills'].includes(p.art)),
  )
})
