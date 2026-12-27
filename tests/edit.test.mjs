import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyEdits, createAtlas, withIds } from '../dist/capviz.js'

const small = () => ({
  name: 'Shop',
  measures: { cost: { role: 'cost', unit: 'million' } },
  roots: [
    {
      id: 'a',
      name: 'Sales',
      children: [
        { id: 'a1', name: 'Pricing', cost: 2, maturity: 3 },
        { id: 'a2', name: 'Offers', cost: 1, children: [{ id: 'a21', name: 'Discounts' }] },
      ],
    },
    { id: 'b', name: 'Service', children: [{ id: 'b1', name: 'Claims', cost: 4 }] },
  ],
  links: [
    { from: 'a1', to: 'b1', delay: 4 },
    { from: 'a2', to: 'b1' },
    { from: 'b1', to: 'a21' },
  ],
  sets: {
    units: {
      items: [
        { name: 'Retail', capabilities: ['a1', 'a2'] },
        { name: 'Care', capabilities: ['b1'] },
      ],
    },
    journeys: { items: [{ name: 'Buy', capabilities: [{ capability: 'a1', start: 0, end: 2 }, 'b1'] }] },
  },
})
const freeze = (o) => {
  if (o && typeof o === 'object') Object.values(o).forEach(freeze)
  return Object.freeze(o)
}
const edit = (...edits) => applyEdits(freeze(small()), edits)
const tree = (m) => createAtlas(m, { root: true }).nodes.map((n) => '-'.repeat(n.depth - 1) + n.name)
const units = (m) => m.sets.units.items.map((i) => i.name + ': ' + i.capabilities.join(' '))

test('no edit gives the same objects', () => {
  const model = small()
  const next = applyEdits(model, [])
  assert.deepEqual(next, model)
  assert.equal(next.roots, model.roots)
  assert.equal(next.sets, model.sets)
})

test('an edit makes new objects only on its path', () => {
  const model = small()
  const next = applyEdits(model, [{ do: 'set', id: 'a21', values: { name: ' Rebates ', cost: 9 } }])
  assert.deepEqual(next.roots[0].children[1].children[0], { id: 'a21', name: 'Rebates', cost: 9 })
  assert.equal(next.roots[1], model.roots[1])
  assert.equal(next.roots[0].children[0], model.roots[0].children[0])
  assert.deepEqual(model, small())
})

test('an empty value goes away, but a capability keeps its name and its id', () => {
  const next = edit({
    do: 'set',
    id: 'a1',
    values: { cost: null, maturity: '', name: ' ', id: 'x', children: [] },
  })
  assert.deepEqual(next.roots[0].children[0], { id: 'a1', name: 'Pricing' })
})

test('a new capability gets its own id and its place', () => {
  const next = edit(
    { do: 'add', capability: { name: 'Pricing' }, parent: 'a', at: 1 },
    { do: 'add', capability: { name: 'Finance', children: [{ name: 'Tax' }] } },
    { do: 'add', capability: { name: 'Pricing' }, parent: 'finance', at: 99 },
  )
  assert.deepEqual(tree(next), [
    'Sales',
    '-Pricing',
    '-Pricing',
    '-Offers',
    '--Discounts',
    'Service',
    '-Claims',
    'Finance',
    '-Tax',
    '-Pricing',
  ])
  assert.equal(next.roots[0].children[1].id, 'pricing')
  assert.equal(next.roots[2].children[1].id, 'pricing-2')
  // A new id does not take the id that a capability deeper in the same tree already has.
  const mixed = { name: 'Risk', children: [{ name: 'Risk', children: [{ id: 'risk', name: 'Limits' }] }] }
  const [risk] = edit({ do: 'add', capability: mixed }).roots.slice(-1)
  assert.deepEqual(
    [risk.id, risk.children[0].id, risk.children[0].children[0].id],
    ['risk-2', 'risk-3', 'risk'],
  )
  // Two equal ids of the same tree are still an error.
  const twins = { name: 'Risk', children: ['A', 'B'].map((name) => ({ id: 'x', name })) }
  assert.throws(() => edit({ do: 'add', capability: twins }), /Two capabilities have the id x/)
})

test('a move keeps the id, the links and the owners', () => {
  const next = edit({ do: 'move', id: 'a2', parent: 'b', at: 0 })
  assert.deepEqual(tree(next), ['Sales', '-Pricing', 'Service', '-Offers', '--Discounts', '-Claims'])
  assert.equal(next.links.length, 3)
  assert.deepEqual(units(next), ['Retail: a1 a2', 'Care: b1'])
  assert.deepEqual(tree(edit({ do: 'move', id: 'a21', at: 0 }))[0], 'Discounts')
  assert.throws(() => edit({ do: 'move', id: 'a', parent: 'a21' }), /cannot move to a place inside itself/)
})

test('a removed capability takes its links and its places with it', () => {
  const next = edit({ do: 'remove', id: 'b' })
  assert.deepEqual(tree(next), ['Sales', '-Pricing', '-Offers', '--Discounts'])
  assert.equal(next.links.length, 0)
  assert.deepEqual(units(next), ['Retail: a1 a2'])
  assert.deepEqual(next.sets.journeys.items[0].capabilities, [{ capability: 'a1', start: 0, end: 2 }])
  assert.equal(createAtlas(next).issues.length, 0)
})

test('a merge gives one capability with all that both had', () => {
  const next = edit({ do: 'merge', id: 'a2', into: 'b1', add: ['cost'] })
  assert.deepEqual(tree(next), ['Sales', '-Pricing', 'Service', '-Claims', '--Discounts'])
  assert.equal(next.roots[1].children[0].cost, 5)
  assert.deepEqual(next.links, [
    { from: 'a1', to: 'b1', delay: 4 },
    { from: 'b1', to: 'a21' },
  ])
  assert.deepEqual(units(next), ['Retail: a1 b1', 'Care: b1'])
  const other = edit({ do: 'merge', id: 'a1', into: 'b1' })
  assert.equal(other.roots[1].children[0].cost, 4)
  assert.equal(other.roots[1].children[0].maturity, 3)
  assert.deepEqual(other.sets.journeys.items[0].capabilities, ['b1'])
  assert.throws(() => edit({ do: 'merge', id: 'a', into: 'a21' }), /cannot merge/)
})

const cost = (m, id) => {
  const atlas = createAtlas(m)
  return id ? atlas.value('cost', atlas.find(id)) : atlas.overall('cost')
}

test('a merge into a capability with parts keeps the total, and leaves the values of the parts on the screen', () => {
  // Sales has 3 in its parts, and nothing of its own.
  const next = edit({ do: 'merge', id: 'b1', into: 'a', add: ['cost'] })
  assert.equal(cost(small()), 7)
  assert.equal(cost(next), 7)
  assert.equal(next.roots[0].cost, 7)
  const other = edit({ do: 'merge', id: 'a1', into: 'a2', add: ['cost'] })
  assert.equal(cost(other, 'a2'), 3)
  // The parts of Sales have a maturity, so Sales does not get one that hides them.
  const model = small()
  model.roots[1].children[0].maturity = 5
  assert.equal(applyEdits(model, [{ do: 'merge', id: 'b1', into: 'a' }]).roots[0].maturity, undefined)
  // All that is in the group goes to the group that stays, so no own value is necessary.
  const groups = edit({ do: 'merge', id: 'b', into: 'a', add: ['cost'] })
  assert.equal(groups.roots[0].cost, undefined)
  assert.equal(cost(groups), 7)
  // A part becomes one with the capability above it. Its cost stays there.
  const up = edit({ do: 'merge', id: 'b1', into: 'b', add: ['cost'] })
  assert.deepEqual([up.roots[1].cost, cost(up)], [4, 7])
})

test('a move changes the own amounts above it, so that the total stays', () => {
  const into = edit({ do: 'move', id: 'b1', parent: 'a1', add: ['cost'] })
  assert.deepEqual([cost(into, 'a1'), cost(into)], [6, 7])
  // Without the amounts, only the place changes.
  assert.equal(cost(edit({ do: 'move', id: 'b1', parent: 'a1' })), 3)
  // Totals as in a sheet: each group has the sum of its parts as its own value.
  const model = small()
  model.roots[0].cost = 3
  model.roots[1].cost = 4
  const next = applyEdits(model, [
    { do: 'move', id: 'a1', parent: 'b', add: ['cost'] },
    { do: 'move', id: 'a2', parent: 'b1', add: ['cost'] },
  ])
  assert.deepEqual(
    ['a', 'b', 'b1'].map((id) => cost(next, id)),
    [0, 7, 5],
  )
  assert.equal(cost(next), 7)
  // An own value that is smaller than the part that leaves it is not a sum. It stays.
  model.roots[0].cost = 1
  assert.equal(cost(applyEdits(model, [{ do: 'move', id: 'a1', parent: 'b', add: ['cost'] }]), 'a'), 1)
})

test('a removed capability takes its cost out of the groups that have their own', () => {
  const bank = {
    roots: [
      {
        id: 'risk',
        name: 'Risk',
        cost: 60,
        maturity: 3,
        children: [
          { id: 'fraud', name: 'Fraud', cost: 20, maturity: 2 },
          { id: 'credit', name: 'Credit', children: [{ id: 'limits', name: 'Limits', cost: 15 }] },
        ],
      },
    ],
  }
  const [remove, keep] = [
    { do: 'remove', id: 'credit' },
    { do: 'remove', id: 'credit', add: [] },
  ]
  assert.equal(applyEdits(bank, [remove]).roots[0].cost, 45)
  assert.equal(applyEdits(bank, [remove]).roots[0].maturity, 3, 'a mean is no sum')
  assert.equal(applyEdits(bank, [keep]).roots[0].cost, 60)
  // What the model says about an attribute counts more than its name.
  const mean = { ...bank, measures: { cost: { aggregate: 'mean' } } }
  assert.equal(applyEdits(mean, [remove]).roots[0].cost, 60)
  // A move and a removal give the same as a removal.
  const there = applyEdits({ roots: [...bank.roots, { id: 'x', name: 'X' }] }, [
    { do: 'move', id: 'credit', parent: 'x', add: ['cost'] },
    { do: 'remove', id: 'x' },
  ])
  assert.equal(there.roots[0].cost, 45)
})

test('links and owners', () => {
  assert.equal(edit({ do: 'link', from: 'a1', to: 'b1', values: { delay: 8 } }).links[0].delay, 8)
  assert.equal(edit({ do: 'link', from: 'a21', to: 'a1' }).links.length, 4)
  assert.equal(edit({ do: 'unlink', from: 'a1', to: 'b1' }).links.length, 2)
  assert.throws(() => edit({ do: 'link', from: 'a1', to: 'a1' }), /cannot need itself/)
  const next = edit({ do: 'list', set: 'units', id: 'b1', names: [' retail', 'Legal', 'Legal'] })
  assert.deepEqual(units(next), ['Retail: a1 a2 b1', 'Legal: b1'])
  const fresh = edit({ do: 'list', set: 'systems', id: 'b1', names: ['SAP'] })
  assert.deepEqual(fresh.sets.systems.items, [{ id: 'sap', name: 'SAP', capabilities: ['b1'] }])
  assert.equal(createAtlas(fresh).sets.get('systems').role, 'systems')
})

test('one name for two owners makes one owner', () => {
  const next = edit({ do: 'item', set: 'units', item: 'Care', values: { name: 'retail' } })
  assert.equal(next.sets.units.items.length, 1)
  assert.deepEqual(next.sets.units.items[0].capabilities, ['a1', 'a2', 'b1'])
  assert.deepEqual(units(edit({ do: 'item', set: 'units', item: 'Care', values: null })), ['Retail: a1 a2'])
})

test('an attribute, the facts about the model, and a set', () => {
  const next = edit(
    { do: 'measure', id: 'risk', values: { label: 'Risk', domain: [1, 5] } },
    { do: 'measure', id: 'cost', values: null },
    { do: 'about', values: { name: 'Store', source: 'Finance', roots: [] } },
    { do: 'define', set: 'units', values: { label: 'Owners' } },
    { do: 'define', set: 'journeys', values: null },
  )
  assert.deepEqual(next.measures, { risk: { label: 'Risk', domain: [1, 5] } })
  assert.ok(!JSON.stringify(next.roots).includes('cost'))
  assert.equal(next.name, 'Store')
  assert.equal(next.roots.length, 2)
  assert.deepEqual(
    [next.sets.units.label, next.sets.units.items.length, next.sets.journeys],
    ['Owners', 2, undefined],
  )
})

test('an edit that is not possible changes nothing', () => {
  const model = freeze(small())
  assert.throws(
    () =>
      applyEdits(model, [
        { do: 'remove', id: 'a1' },
        { do: 'set', id: 'a1', values: {} },
      ]),
    {
      code: 'unknown-capability',
    },
  )
  assert.throws(() => applyEdits(model, [{ do: 'explode' }]), { code: 'unknown-edit' })
})

test('each capability gets the id that an atlas gives it, and keeps it', () => {
  const model = {
    tree: { name: 'All', children: [{ name: 'Sales' }, { id: 7, name: 'Care' }, { name: 'IT' }] },
  }
  const next = withIds(model)
  assert.deepEqual(
    createAtlas(next, { root: true }).nodes.map((n) => n.id),
    createAtlas(model, { root: true }).nodes.map((n) => n.id),
  )
  assert.deepEqual(
    next.roots[0].children.map((c) => c.id),
    ['1.1', '7', '1.3'],
  )
  assert.equal(createAtlas(next).issues.length, 0)
  const moved = applyEdits(next, [{ do: 'move', id: '1.3', parent: '1', at: 0 }])
  assert.deepEqual(
    moved.roots[0].children.map((c) => c.id),
    ['1.3', '1.1', '7'],
  )
})

test('a thousand edits of 3,000 capabilities take less than a second', () => {
  const model = JSON.parse(readFileSync('models/universal-bank.json', 'utf8'))
  const leaves = createAtlas(model).leaves.map((l) => l.id)
  const start = performance.now()
  const next = applyEdits(model, [
    ...leaves.slice(0, 700).map((id) => ({ do: 'set', id, values: { maturity: 1 } })),
    ...leaves.slice(700, 900).map((id) => ({ do: 'remove', id })),
    ...leaves.slice(900, 1000).map((id) => ({ do: 'move', id, parent: '1' })),
  ])
  assert.ok(performance.now() - start < 1000)
  const atlas = createAtlas(next)
  assert.equal(atlas.total, createAtlas(model).total - 200)
  assert.equal(atlas.issues.length, 0)
})

test('one edit for each of 20,000 capabilities takes no longer than a moment', () => {
  const ids = Array.from({ length: 20000 }, (_, i) => 'c' + i)
  const model = {
    roots: ids.map((id, i) => ({ id, name: 'Capability ' + i })),
    links: ids.slice(1).map((id, i) => ({ from: ids[i], to: id })),
    sets: { owner: { label: 'Owner', items: [{ id: 'anna', name: 'Anna', capabilities: ids }] } },
  }
  const time = (edits) => {
    const start = performance.now()
    const next = applyEdits(model, edits)
    const ms = performance.now() - start
    assert.ok(ms < 3000, edits[0].do + ' ' + Math.round(ms) + ' ms')
    return next
  }
  const half = ids.filter((_, i) => i % 2)
  const gone = time(half.map((id) => ({ do: 'remove', id })))
  assert.deepEqual([gone.roots.length, gone.links.length], [10000, 0])
  assert.equal(gone.sets.owner.items[0].capabilities.length, 10000)
  const lists = time(half.map((id, i) => ({ do: 'list', set: 'owner', id, names: ['Team ' + (i % 300)] })))
  assert.deepEqual(
    [lists.sets.owner.items.length, lists.sets.owner.items[1].capabilities.length],
    [301, 34],
  )
  assert.equal(time(half.map((id) => ({ do: 'unlink', from: 'c0', to: id }))).links.length, 19998)
  const linked = time(half.map((to) => ({ do: 'link', from: 'c0', to, values: { delay: 4 } })))
  assert.deepEqual([linked.links.length, linked.links[0].delay], [29998, 4])
})

test('links and lists stay in their order, and what is the same stays the same object', () => {
  const model = {
    roots: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() })),
    links: [
      { from: 'a', to: 'b', delay: 1 },
      { from: 'c', to: 'd', delay: 2 },
      { from: 'b', to: 'd', delay: 3 },
      { from: 'b', to: 'c', delay: 4 },
    ],
    sets: {
      way: {
        items: [
          { id: 'one', name: 'One', capabilities: ['a', { capability: 'b', start: 1 }, 'c', 'b'] },
          { id: 'two', name: 'Two', capabilities: ['d'] },
        ],
      },
    },
  }
  const merged = applyEdits(model, [{ do: 'merge', id: 'b', into: 'c' }])
  assert.deepEqual(merged.links, [
    { from: 'a', to: 'c', delay: 1 },
    { from: 'c', to: 'd', delay: 2 },
  ])
  assert.deepEqual(merged.sets.way.items[0].capabilities, ['a', 'c'])
  assert.equal(merged.sets.way.items[1], model.sets.way.items[1])
  const other = applyEdits(model, [{ do: 'merge', id: 'b', into: 'd' }])
  assert.deepEqual(other.sets.way.items[0].capabilities, ['a', { capability: 'd', start: 1 }, 'c', 'd'])
  // A link that is not there is no change.
  assert.equal(applyEdits(model, [{ do: 'unlink', from: 'd', to: 'a' }]).links, model.links)
  assert.equal(applyEdits(model, [{ do: 'set', id: 'a', values: { cost: 1 } }]).sets, model.sets)
})
