import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAtlas, draw, fromTable, parseTable } from '../dist/capviz.js'
import { supportOf } from '../dist/model/support.js'

// The numbers of a large model must not change when a reader opens a level or a part. These tests count again from
// the model itself.

const model = JSON.parse(readFileSync('models/universal-bank.json', 'utf8'))
const bank = createAtlas(model)
const raw = new Map()
for (
  const visit = (n, parent) => {
      raw.set(n.id, { ...n, parent })
      n.children?.forEach((c) => visit(c, n.id))
    },
    roots = [...model.roots];
  roots.length;
)
  visit(roots.shift(), null)
const isIn = (id, top) => {
  for (let n = raw.get(id); n; n = raw.get(n.parent)) if (n.id === top) return true
  return false
}
const lowest = (id) => [...raw.values()].filter((n) => !n.children?.length && isIn(n.id, id))
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} and ${b}`)
const says = (atlas, view, params) =>
  draw(atlas, view, { width: 1200, height: 800, params })
    .findings.map((f) => f.text)
    .join(' ')

test('a group has one value at each level', () => {
  const groups = bank.with({ level: 2 }).leaves
  assert.equal(groups.length, 90)
  for (const { id, name } of groups) {
    const own = lowest(id).filter((n) => n.maturity !== undefined)
    for (const level of [1, 2, 3, 4, 5]) {
      const atlas = bank.with({ level })
      const node = atlas.find(id)
      if (node)
        near(atlas.value('maturity', node), mean(own.map((n) => n.maturity)), `${name}, ${level} levels`)
    }
  }
  for (const measure of bank.measures.keys())
    for (const level of [1, 2, 3, 4]) {
      const atlas = bank.with({ level })
      for (const node of atlas.nodes) {
        const [a, b] = [atlas.value(measure, node), bank.value(measure, bank.find(node.id))]
        if (typeof b === 'number') near(a, b, `${measure} of ${node.name}`)
        else assert.deepEqual(a, b, `${measure} of ${node.name}`)
      }
    }
  const all = [...raw.values()].filter((n) => !n.children?.length)
  for (const options of [{}, { level: 2 }])
    near(
      bank.with(options).overall('maturity'),
      mean(all.flatMap((n) => n.maturity ?? [])),
      'the mean of all',
    )
  near(
    bank.with({ level: 1 }).overall('spend'),
    all.reduce((a, n) => a + (n.spend ?? 0), 0),
    'the sum of all',
  )
  const part = lowest('11').flatMap((n) => n.maturity ?? [])
  near(bank.with({ focus: '11', level: 1 }).overall('maturity'), mean(part), 'the mean of an opened part')
})

test('a value on a group stands for all that is in it', () => {
  const small = {
    measures: { cost: { aggregate: 'sum' } },
    roots: [
      {
        id: 'a',
        name: 'A',
        cost: 100,
        children: [
          {
            id: 'b',
            name: 'B',
            maturity: 4,
            children: [1, 2, 3].map((i) => ({ id: 'b' + i, name: 'B' + i })),
          },
          { id: 'c', name: 'C', children: [{ id: 'c1', name: 'C1', maturity: 2 }] },
        ],
      },
    ],
  }
  for (const level of [1, 2, 3]) {
    const atlas = createAtlas(small, { root: true, level })
    // Three capabilities have 4, and one has 2.
    assert.equal(atlas.value('maturity', atlas.find('a')), 3.5)
    if (level > 1) assert.equal(atlas.value('cost', atlas.find('b')), 75)
  }
})

test('an opened part knows its links to the rest of the model', () => {
  const top = '11',
    level = 3
  const part = bank.with({ focus: top, level: level - 1 })
  assert.equal(part.wide, bank.with({ level }))
  assert.equal(bank.wide, bank)
  assert.deepEqual(bank.crossing, [])
  const out = (id) =>
    new Set(model.links.filter((l) => isIn(l.from, id) && !isIn(l.to, id)).map((l) => l.to)).size
  let more = 0
  for (const node of part.leaves) {
    const to = [...part.links, ...part.crossing].filter((l) => l.from.id === node.id).map((l) => l.to.id)
    assert.equal(new Set(to).size, out(node.id), node.name)
    if (part.crossing.some((l) => l.from.id === node.id)) more++
  }
  assert.ok(more > 5, 'Some capabilities supply other parts')
  assert.ok(part.crossing.every((l) => !part.find(l.from.id) !== !part.find(l.to.id)))
  assert.equal(out('11.5.1'), 42)
  assert.match(
    says(part, 'compass', { capability: '11.5.1' }),
    /42 capabilities at level 3 need it\. 38 of them/,
  )
  for (const view of ['constellations', 'contact', 'division', 'ladders', 'table'])
    assert.match(
      says(part, view),
      new RegExp(`${part.crossing.length} more links go between Technology`),
      view,
    )
  assert.doesNotMatch(says(bank.with({ level }), 'contact'), /links go between/)
})

test('a picture hides no weak part of a group, at each level that it can show', () => {
  const seen = [3, 4, 5].map((level) => says(bank.with({ level }), 'spread'))
  assert.match(seen[0], /wide spread in 72 of the 90 groups/)
  assert.equal(new Set(seen).size, 1)
  // A picture of a higher level tells first what its own blocks have. Then it tells the same as the lowest level.
  const money = [2, 3, 5].map((level) =>
    says(bank.with({ level }), 'relief').match(/\d+% of [^.]*below [\d.]+/g),
  )
  assert.deepEqual(
    money.map((m) => m.length),
    [2, 2, 2],
  )
  assert.match(money[0][0], /in the 51 capabilities at level 2 where the mean maturity is below 3/)
  assert.equal(new Set(money.map((m) => m.at(-1))).size, 1)
})

test('nobody says that a system has support when the model does not say it', () => {
  const tree = [{ id: 'a', name: 'A', children: [{ id: 'b', name: 'B' }] }]
  const words = {
    supported: 0,
    invest: 0,
    ending: 1,
    'Phase-out': 1,
    ended: 2,
    'End of support': 2,
    Eliminate: 2,
    none: 3,
    'to be confirmed': undefined,
    '': undefined,
  }
  const items = Object.keys(words).map((state, i) => ({
    id: 's' + i,
    name: 'S' + i,
    state,
    capabilities: ['b'],
  }))
  const atlas = createAtlas({ roots: tree, sets: { systems: { items } } })
  const set = atlas.sets.get('systems')
  for (const item of set.items) assert.equal(supportOf(atlas, set, item), words[item.state], item.state)

  // A date that is over is stronger than an old word.
  const dated = createAtlas({
    asOf: '2026-12-01',
    roots: tree,
    sets: {
      systems: {
        items: [
          { id: 'x', name: 'X', state: 'supported', end: '2026-06-30', capabilities: ['b'] },
          { id: 'y', name: 'Y', end: '2028-06-30', capabilities: ['b'] },
        ],
      },
    },
  })
  const dates = dated.sets.get('systems')
  assert.deepEqual(
    dates.items.map((i) => supportOf(dated, dates, i)),
    [2, 0],
  )
  assert.match(says(bank, 'bedrock'), /Custody ledger and Core bank are at the end of support/)
  const plain = createAtlas({
    roots: tree,
    sets: { systems: { items: [{ name: 'X', capabilities: ['b'] }] } },
  })
  const text = says(plain, 'bedrock')
  assert.match(text, /does not say which systems have support/)
  assert.doesNotMatch(text, /No layer is at the end/)
})

test('a programme without a date is not at the same time as others', () => {
  const programmes = (dates) => ({
    ...model,
    sets: {
      programmes: {
        role: 'programmes',
        items: ['P', 'Q', 'R'].map((name, i) => ({ name, capabilities: ['4.1'], ...dates[i] })),
      },
    },
  })
  const year = { start: '2027-01', end: '2027-12' }
  const loom = (dates) => says(createAtlas(programmes(dates), { level: 2 }), 'loom')
  assert.match(loom([year, year, year]), /3 programmes change \w+ at the same time/)
  assert.match(loom([year, year, {}]), /No \w+ has three.* 1 programme of 3 has no start or no end/)
  const none = loom([{}, {}, {}])
  assert.match(none, /nobody knows which ones come at the same time/)
  assert.doesNotMatch(none, /has three/)
})

test('a column with goals becomes a set, and a column with a goal in numbers is the target', () => {
  const read = (text) => createAtlas(fromTable(parseTable(text)))
  const goals = read('Domain\tCapability\tGoals\tMaturity\nA\tB\tGrow; Save\t2\nA\tC\tGrow\t3')
  assert.deepEqual(
    [...goals.sets.values()].map((s) => [s.role, s.items.map((i) => i.name)]),
    [['goals', ['Grow', 'Save']]],
  )
  const target = read('Domain\tCapability\tMaturity\tGoal\nA\tB\t2\t4\nA\tC\t3\t5')
  assert.equal(target.measures.get('Goal').role, 'target')
})
