import test from 'node:test'
import assert from 'node:assert/strict'
import { createAtlas, draw, simulate } from '../dist/capviz.js'
import { chainOf } from '../dist/model/chain.js'
import { realOf } from '../dist/views/real.js'
import { json, universal } from './samples.mjs'

const near = (a, b) => Math.abs(a - b) < 1e-6

/** A tree from "x: x1 x2", and links from "x1 y2 5": when x1 stops, y2 feels it after 5 hours. */
const model = (tree, links) => {
  const all = new Map()
  const at = (id) => all.get(id) ?? all.set(id, { id, name: 'Work ' + id.toUpperCase() }).get(id)
  const below = new Set()
  for (const line of tree) {
    const [top, parts] = line.split(': ')
    at(top).children = parts.split(' ').map((id) => (below.add(id), at(id)))
  }
  return {
    roots: [...all.values()].filter((x) => !below.has(x.id)),
    links: links.map((l) => {
      const [from, to, delay] = l.split(' ')
      return { from, to, ...(delay && { delay: Number(delay) }) }
    }),
  }
}
/** The visible capabilities that feel a failure, as "b 5": the name and the hours. */
const felt = (atlas, start, by) => {
  const reach = chainOf(atlas).reach(atlas.find(start), by)
  return atlas.leaves
    .filter((l) => l.id !== start && reach.at(l) !== undefined)
    .map((l) => l.id + ' ' + reach.at(l))
}

/** Part a1 supplies b1, and the other part b2 supplies c1. So a failure of `a` never gets to `c`. */
const jump = model(['a: a1 a2', 'b: b1 b2', 'c: c1 c2', 'd: d1 d2'], ['a1 b1 2', 'b2 c1 3', 'b1 d1 4'])

test('a chain does not jump from one part of a group to another part', () => {
  const atlas = createAtlas(jump, { level: 1 })
  assert.deepEqual(
    atlas.leaves.map((l) => l.id),
    ['a', 'b', 'c', 'd'],
  )
  // The combined links of the picture say that a supplies b, and that b supplies c.
  assert.deepEqual(
    atlas.links.map((l) => l.from.id + ' ' + l.to.id),
    ['a b', 'b c', 'b d'],
  )
  assert.deepEqual(felt(atlas, 'a'), ['b 2', 'd 6'])
  // When all of b stops, both of its customers feel it.
  assert.deepEqual(felt(atlas, 'b'), ['c 3', 'd 4'])
  // The full model gives the same answer for the same parts.
  assert.deepEqual(felt(createAtlas(jump), 'a1'), ['b1 2', 'd1 6'])
})

test('a visible capability feels a failure with its first part, and the number of parts is known', () => {
  const atlas = createAtlas(jump, { level: 1 })
  const [a, b, c, d] = atlas.leaves
  const reach = chainOf(atlas).reach(a)
  assert.deepEqual([reach.parts(a), reach.parts(b), reach.parts(c), reach.parts(d)], [2, 1, 0, 1])
  assert.equal(reach.parts(d, 5), 0, 'nothing in it feels this in the first 5 hours')
  assert.equal(reach.total(), 2)
  assert.equal(reach.total(2), 1)
  assert.equal(reach.first(d).node.id, 'd1')
  assert.equal(reach.first(d).from.id, 'b1')
  assert.equal(reach.first(c), undefined)
  assert.deepEqual(
    reach.path(d).map((n) => n.id),
    ['a1', 'b1', 'd1'],
  )
  assert.deepEqual(reach.path(c), [])
})

test('the steps to a capability also go through the real parts', () => {
  const atlas = createAtlas(jump, { level: 1 })
  const { steps, stepsTo, units, unitsOf, home } = chainOf(atlas)
  const unit = (id) => units.find((u) => u.id === id)
  assert.deepEqual([...steps([unit('c1')])].map(([n, k]) => n.id + ' ' + k).sort(), ['b2 1', 'c1 0'])
  const far = stepsTo([unit('d1')])
  assert.deepEqual(
    ['d1', 'b1', 'a1', 'b2', 'c1'].map((id) => far(unit(id))),
    [0, 1, 2, undefined, undefined],
  )
  assert.deepEqual(
    unitsOf(atlas.find('b')).map((u) => u.id),
    ['b1', 'b2'],
  )
  assert.equal(home(unit('b2')).id, 'b')
})

test('a loop of the combined links is only a loop when the real links close it', () => {
  // The picture has a loop between a and b. No part waits for itself.
  const open = createAtlas(model(['a: a1 a2', 'b: b1 b2'], ['a1 b1', 'b2 a2']), { level: 1 })
  assert.equal(open.links.length, 2)
  assert.deepEqual(chainOf(open).loops, [])
  const closed = createAtlas(model(['a: a1 a2', 'b: b1 b2'], ['a1 b1', 'b1 a1']), { level: 1 })
  assert.deepEqual(
    chainOf(closed).loops.map((l) => l.map((n) => n.id).sort()),
    [['a1', 'b1']],
  )
})

test('a link can go from one level to another level', () => {
  // The capability x at level 2 supplies y111 at level 5, and then y111 supplies z. The part y12 supplies w.
  const mixed = model(
    ['r: x y z w', 's: v', 'x: x1 x2', 'y: y1 y2', 'y1: y11 y12', 'y11: y111 y112'],
    ['x y111 2', 'y111 z 3', 'y12 w 1'],
  )
  const [top, full] = [createAtlas(mixed, { level: 2 }), createAtlas(mixed)]
  assert.deepEqual(felt(top, 'x'), ['y 2', 'z 5'])
  assert.equal(chainOf(top).reach(top.find('x')).parts(top.find('y')), 1)
  assert.equal(chainOf(top).reach(top.find('x')).first(top.find('y')).node.id, 'y111')
  assert.deepEqual(felt(top, 'y'), ['z 3', 'w 1'])
  // The group x stops its customers only when all its parts are down.
  assert.deepEqual(felt(full, 'x1'), [])
  assert.deepEqual(felt(full, 'x'), ['x1 0', 'x2 0', 'y111 2', 'z 5'])
  // A link to a group gets to all in it.
  const into = createAtlas(model(['q: q1 q2', 'q1: q11 q12', 'p: p1'], ['p q 1', 'q12 p 1']), { level: 1 })
  assert.equal(chainOf(into).reach(into.find('p')).parts(into.find('q')), 3)
})

test('links without a delay count as steps, and a missing delay is one day when others have one', () => {
  const plain = createAtlas(model(['r: a b c'], ['a b', 'b c']))
  assert.equal(chainOf(plain).timed, false)
  assert.deepEqual(felt(plain, 'a'), ['b 1', 'c 2'])
  const some = createAtlas(model(['r: a b c'], ['a b 2', 'b c']))
  assert.deepEqual(felt(some, 'a'), ['b 2', 'c 26'])
  assert.deepEqual(felt(some, 'a', 'steps'), ['b 1', 'c 2'])
})

test('a model without links, and one with wrong links, have no chain', () => {
  const none = createAtlas({ roots: [{ name: 'One' }, { name: 'Two' }] })
  assert.deepEqual([chainOf(none).needs.length, chainOf(none).loops.length], [0, 0])
  assert.deepEqual(felt(none, none.leaves[0].id), [])
  const wrong = createAtlas({
    roots: [{ name: 'One' }, { name: 'Two' }],
    links: [{ from: 'nobody', to: 'two' }, null],
  })
  assert.equal(chainOf(wrong).needs.length, 0)
})

// The numbers below come from a script that reads the JSON file and does not use this library.
test('the chains of the universal bank are those of its real links', () => {
  const atlas = createAtlas(universal(), { level: 2 })
  const chain = chainOf(atlas)
  assert.equal(chain.units.length, 405)
  assert.equal(chain.needs.length, 845)
  assert.deepEqual(
    chain.loops.map((l) => l.length),
    [245, 3],
  )
  const effects = [1, 24, 168, Infinity].map(() => 0)
  for (const start of atlas.leaves) {
    const reach = chain.reach(start)
    for (const l of atlas.leaves) {
      const at = l === start ? undefined : reach.at(l)
      if (at !== undefined) [1, 24, 168, Infinity].forEach((h, i) => (effects[i] += Number(at <= h)))
    }
  }
  // The combined links would give 149, 2,377, 7,571 and 7,833.
  assert.deepEqual(effects, [110, 933, 5467, 7495])
  const reach = chain.reach(atlas.leaves.find((l) => l.name === 'Platform operations'))
  assert.deepEqual([reach.total(1), reach.total(24)], [318, 1534])
})

test('the chain does not depend on the level that the reader sees', () => {
  const input = universal()
  const [two, three, all] = [2, 3, undefined].map((level) => createAtlas(input, level ? { level } : {}))
  for (const id of ['11.3', '4.1', '7.2']) {
    const totals = [two, three, all].map((a) => {
      const reach = chainOf(a).reach(a.full.find(id))
      return [reach.total(1), reach.total(24), reach.total()]
    })
    assert.deepEqual(totals[1], totals[0], id)
    assert.deepEqual(totals[2], totals[0], id)
  }
})

test('the shock wave and the outage agree when nobody repairs the fault', () => {
  const cases = [
    createAtlas(json('retail-bank')),
    createAtlas(json('city-hospital')),
    createAtlas(universal(), { level: 2 }),
  ]
  for (const atlas of cases)
    for (const start of atlas.leaves.filter((_, i) => i % 5 === 0)) {
      const reach = chainOf(atlas).reach(start)
      const first = new Map(),
        parts = new Map()
      for (const { id, stops } of simulate(atlas, { fail: start.id, until: 72.05 }).outages) {
        const l = atlas.visible(id)
        first.set(l, Math.min(first.get(l) ?? Infinity, stops[0].from))
        parts.set(l, (parts.get(l) ?? 0) + 1)
      }
      for (const l of atlas.leaves) {
        if (l === start) continue
        const at = reach.at(l) <= 72 ? reach.at(l) : undefined
        const what = start.name + ' to ' + l.name
        // The simulation counts in minutes.
        if (at === undefined) assert.equal(first.get(l), undefined, what)
        else assert.ok(Math.abs(first.get(l) - at) < 0.02, what)
        assert.equal(parts.get(l) ?? 0, reach.parts(l, 72), what)
      }
    }
})

test('a repair stops the wave: the outage never has a capability that the shock wave does not have', () => {
  const atlas = createAtlas(json('retail-bank'))
  let saved = 0
  for (const start of atlas.leaves) {
    const reach = chainOf(atlas).reach(start)
    const { outages } = simulate(atlas, { fail: { id: start.id, hours: 8 }, coldStart: 4 })
    for (const o of outages) assert.ok(reach.at(atlas.find(o.id)) <= o.stops[0].from + 0.02, o.name)
    saved += reach.total(168) + 1 - outages.length
  }
  assert.ok(saved > 0)
})

test('the views that follow a chain work with the real parts of a large model', () => {
  const atlas = createAtlas(universal(), { level: 2 })
  const { parts, home, hidden, links, level } = realOf({ atlas })
  assert.deepEqual([parts.length, links.length, hidden, level], [405, 845, true, ' at level 3'])
  assert.ok(parts.every((x) => atlas.leaves.includes(home(x))))
  const say = (view) =>
    draw(atlas, view, { width: 1200, height: 800 })
      .findings.map((f) => f.text)
      .join(' ')
  assert.match(say('clockwork'), /^245 capabilities at level 3 wait for each other in the largest loop\./)
  assert.match(say('clockwork'), /The model has 2 loops\. 114 more capabilities wait behind them\./)
  assert.match(say('iceberg'), /318 of the 405 capabilities at level 3/)
  assert.match(say('iceberg'), /80 capabilities at level 3 have no path to the customer/)
  assert.match(say('ascent'), /44 capabilities at level 3 can start now\. Network in Platform operations/)
  assert.match(say('ascent'), /The longest chain goes through 8 camps/)
})

test('a model that shows all its levels keeps its own capabilities and links', () => {
  for (const name of ['retail-bank', 'city-hospital']) {
    const atlas = createAtlas(json(name))
    const real = realOf({ atlas })
    assert.equal(real.hidden, false)
    assert.equal(real.level, '')
    assert.deepEqual(real.parts, atlas.leaves)
    assert.equal(real.links, atlas.links)
    // Each value of the shock wave is then a chain of the visible links.
    const start = atlas.leaves[0]
    const at = new Map([[start, 0]])
    for (let again = true; again; ) {
      again = false
      for (const { from, to, delay } of atlas.links) {
        const time = at.get(from) + (delay ?? 24)
        if (time < (at.get(to) ?? Infinity) - 1e-9) {
          at.set(to, time)
          again = true
        }
      }
    }
    const reach = chainOf(atlas).reach(start)
    for (const l of atlas.leaves) {
      const [a, b] = [reach.at(l), at.get(l)]
      assert.ok(a === b || near(a, b), l.name)
    }
  }
})
