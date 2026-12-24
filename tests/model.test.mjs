import test from 'node:test'
import assert from 'node:assert/strict'
import { compare, createAtlas, fromTable, ModelError, parseTable, withValues } from '../dist/capviz.js'
import { airline, json } from './samples.mjs'

const code = (want) => (e) => e instanceof ModelError && e.code === want

test('an atlas accepts each form of input and does not change it', () => {
  const tree = [{ id: 'a', name: 'A', children: [{ id: 'b', name: 'B' }] }]
  const forms = [tree, { roots: tree }, { capabilities: tree }, { tree: tree[0] }, tree[0]]
  for (const form of forms) {
    const before = structuredClone(form)
    const atlas = createAtlas(form)
    assert.ok(atlas.find('b'))
    assert.deepEqual(form, before)
  }
})

test('names are sufficient', () => {
  const atlas = createAtlas([
    { name: 'Sales', children: [{ name: 'Pricing' }, { name: 'Orders' }] },
    { name: 'IT' },
  ])
  assert.deepEqual(
    atlas.leaves.map((l) => l.id),
    ['1.1', '1.2', '2'],
  )
  assert.equal(atlas.issues.filter((i) => i.code === 'missing-id').length, 4)
  const next = createAtlas(withValues(atlas.input, { 1.2: { cost: 5 } }))
  assert.equal(next.number('cost', next.find('1.2')), 5)
})

test('a tree of any depth has domains, groups and leaves', () => {
  const atlas = createAtlas([
    { id: 'flat', name: 'Flat' },
    { id: 'two', name: 'Two', children: [{ id: 'x', name: 'X' }] },
    {
      id: 'four',
      name: 'Four',
      children: [
        { id: 'g', name: 'G', children: [{ id: 'h', name: 'H', children: [{ id: 'i', name: 'I' }] }] },
      ],
    },
  ])
  assert.deepEqual(
    atlas.leaves.map((l) => l.id),
    ['flat', 'x', 'i'],
  )
  assert.equal(atlas.find('i').group.id, 'g')
  assert.equal(atlas.find('x').group.implicit, true)
  assert.equal(atlas.find('i').domain.id, 'four')
  assert.deepEqual(
    atlas.with({ level: 2 }).leaves.map((l) => l.id),
    ['flat', 'x', 'g'],
  )
  assert.deepEqual(
    atlas.with({ focus: 'four' }).domains.map((l) => l.id),
    ['g'],
  )
})

test('a group combines the values of its capabilities', () => {
  const atlas = createAtlas({
    measures: { cost: { aggregate: 'sum' } },
    roots: [
      {
        id: 'd',
        name: 'D',
        children: [
          { id: 'a', name: 'A', cost: 2, maturity: 1, assessed: '2026-01-01' },
          { id: 'b', name: 'B', cost: 4, maturity: 4, assessed: '2026-07-01' },
        ],
      },
      {
        id: 'e',
        name: 'E',
        cost: 10,
        maturity: 3,
        children: [
          { id: 'c', name: 'C' },
          { id: 'f', name: 'F' },
        ],
      },
    ],
  })
  const at = (m, id) => atlas.number(m, atlas.find(id))
  assert.equal(at('cost', 'd'), 6)
  assert.equal(at('maturity', 'd'), 2.5)
  // A sum on a parent is divided between its capabilities. A level applies to each of them.
  assert.equal(at('cost', 'c'), 5)
  assert.equal(at('maturity', 'c'), 3)
  // A date is an age in months, back from the latest date.
  assert.equal(at('assessed', 'a'), 6)
  assert.equal(at('assessed', 'b'), 0)
  assert.deepEqual([...atlas.measures.get('maturity').domain], [1, 5])
})

test('roles come from the names of the attributes, or from the model', () => {
  const role = (key, measure) =>
    createAtlas({
      measures: measure ? { [key]: measure } : {},
      roots: [{ name: 'A', [key]: 3 }],
    }).measures.get(key).role
  assert.equal(role('Annual cost'), 'cost')
  assert.equal(role('to_be'), 'target')
  assert.equal(role('Current'), 'maturity')
  assert.equal(role('smell'), undefined)
  assert.equal(role('smell', { role: 'maturity' }), 'maturity')
})

test('errors name the problem, and small faults are only issues', () => {
  assert.throws(() => createAtlas([{ id: 'a' }]), code('missing-name'))
  assert.throws(() => createAtlas([]), code('empty-model'))
  assert.throws(() => createAtlas({ hello: 1 }), code('invalid-model'))
  assert.throws(
    () =>
      createAtlas([
        { id: 'a', name: 'A' },
        { id: 'a', name: 'B' },
      ]),
    code('duplicate-id'),
  )
  assert.throws(() => createAtlas([{ name: 'A' }], { focus: 'x' }), code('unknown-focus'))
  const atlas = createAtlas({
    roots: [{ id: 'a', name: 'A' }],
    links: [{ from: 'a', to: 'z' }],
    sets: { products: { items: [{ name: 'P', capabilities: ['a', 'y'] }] }, empty: {} },
  })
  assert.deepEqual(
    atlas.issues.map((i) => i.code),
    ['unknown-capability', 'unknown-capability', 'invalid-set'],
  )
  assert.equal(atlas.links.length, 0)
  const odd = createAtlas({
    measures: { cost: { type: 'money', aggregate: 'total', domain: [5] } },
    roots: [{ id: 'a', name: 'A', cost: 3 }],
  })
  assert.deepEqual(
    odd.issues.map((i) => i.code),
    ['invalid-measure', 'invalid-measure', 'invalid-measure'],
  )
  assert.equal(odd.measures.get('cost').type, 'number')
})

test('a link to a parent stands for all capabilities below it', () => {
  const atlas = createAtlas({
    roots: [
      { id: 'a', name: 'A' },
      {
        id: 'b',
        name: 'B',
        children: [
          { id: 'c', name: 'C' },
          { id: 'd', name: 'D' },
        ],
      },
    ],
    links: [{ from: 'a', to: 'b', delay: 4 }],
  })
  assert.deepEqual(
    atlas.links.map((l) => [l.from.id, l.to.id, l.delay]),
    [
      ['a', 'c', 4],
      ['a', 'd', 4],
    ],
  )
  // At a higher level, the links of the hidden capabilities become one link.
  const top = atlas.with({ level: 1 })
  assert.deepEqual(
    top.links.map((l) => [l.from.id, l.to.id]),
    [['a', 'b']],
  )
})

test('compare finds each change by the id', () => {
  const atlas = createAtlas(json('retail-bank'))
  const all = compare(atlas.baseline, atlas)
  const kinds = Object.groupBy(all, (d) => d.kind)
  assert.deepEqual(Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, v.length])), {
    renamed: 3,
    moved: 2,
    added: 3,
    removed: 2,
  })
  assert.deepEqual(compare(atlas, atlas), [])
})

test('a sheet becomes a model with sets and links', () => {
  const model = airline()
  const atlas = createAtlas(model)
  assert.equal(atlas.domains.length, 5)
  assert.equal(atlas.leaves.length, 19)
  assert.deepEqual([...atlas.sets.values()].map((s) => s.role).sort(), ['journeys', 'systems', 'units'])
  const link = atlas.links.find((l) => l.from.id === 'demand-forecasting' && l.to.id === 'network-planning')
  assert.equal(link.delay, 48)
  assert.equal(atlas.issues.length, 0)
})

test('the parser reads quotes, commas, decimal commas and parents', () => {
  const rows = parseTable('name,parent,note\nSales,,"One, two"\nPricing,Sales,"He said ""yes"""\n')
  assert.equal(rows[0].note, 'One, two')
  assert.equal(rows[1].note, 'He said "yes"')
  const model = fromTable(rows)
  assert.equal(model.roots[0].children[0].name, 'Pricing')
  assert.equal(parseTable('Capability;Cost\nPricing;4,5\n')[0].Cost, 4.5)
  assert.throws(() => fromTable(parseTable('name,parent\nA,Nobody')), code('unknown-parent'))
  assert.throws(() => fromTable([]), code('empty-table'))
})

test('an earlier version with one domain stays at the same level', () => {
  const now = [
    { id: 'a', name: 'A', children: [{ id: 'x', name: 'X' }] },
    { id: 'b', name: 'B' },
  ]
  const atlas = createAtlas({ roots: now, baseline: [now[0]] })
  assert.deepEqual(
    compare(atlas.baseline, atlas).map((d) => [d.kind, d.id]),
    [['added', 'b']],
  )
})

test('an atlas counts the links of a node, and between groups or domains', () => {
  const atlas = createAtlas({
    roots: [
      {
        id: 'a',
        name: 'A',
        children: [
          { id: 'a1', name: 'A1' },
          { id: 'a2', name: 'A2' },
        ],
      },
      { id: 'b', name: 'B', children: [{ id: 'b1', name: 'B1' }] },
    ],
    links: [
      { from: 'a1', to: 'a2' },
      { from: 'a1', to: 'b1' },
      { from: 'a2', to: 'b1' },
    ],
  })
  assert.deepEqual(atlas.degree(atlas.find('a1')), { in: 0, out: 2 })
  assert.deepEqual(atlas.degree(atlas.find('a')), { in: 0, out: 2 })
  assert.deepEqual(atlas.degree(atlas.find('b1')), { in: 2, out: 0 })
  assert.deepEqual(
    atlas.linksBetween('domain').map((l) => [l.from.id, l.to.id, l.count]),
    [['a', 'b', 2]],
  )
})

/** The capabilities with their domain, one measure, and what the reader said. */
function sheet(text, measure) {
  const notes = []
  const note = (m) => notes.push(m)
  const atlas = createAtlas(fromTable(parseTable(text, { note }), { note }))
  return {
    names: atlas.leaves.map((l) => (l.domain === l ? '' : l.domain.name + '/') + l.name),
    values: measure ? atlas.leaves.map((l) => atlas.number(measure, l)) : [],
    sets: [...atlas.sets.keys()],
    notes,
  }
}

test('a sheet keeps each capability, also when its columns have other names', () => {
  const rows = (a, b) =>
    `${a},${b},Maturity,Owner\nSales,Pricing,3,Ann\nSales,Quotes,2,Bo\nOps,Payroll,4,Ann`
  for (const [a, b] of [
    ['Domain', 'Business Capability'],
    ['Domain', 'Capability name'],
    ['Domain', 'Function'],
    ['Business area', 'Capability'],
    ['L1 Capability', 'L2 Capability'],
    ['Level 1', 'Level 2'],
    ['Domain', 'Something else'],
    ['Område', 'Forretningskapabilitet'],
  ]) {
    const { names, values, sets } = sheet(rows(a, b), 'Maturity')
    assert.deepEqual(names, ['Sales/Pricing', 'Sales/Quotes', 'Ops/Payroll'], a + ', ' + b)
    assert.deepEqual(values, [3, 2, 4], a + ', ' + b)
    assert.deepEqual(sets, ['owner'], a + ', ' + b)
  }
  assert.deepEqual(
    sheet('Capability,Domain,Category\nPricing,Sales,Core\nPayroll,Ops,Support').names,
    ['Sales/Core/Pricing', 'Ops/Support/Payroll'].map((n) => n.replace(/\/.*\//, '/')),
  )
})

test('a sheet says how it reads a number, and which values it leaves out', () => {
  const euro = sheet(
    'Domain;Capability;Maturity;Cost\nA;One;3,5;1.200\nA;Two;2,5;950\nB;Three;4;2.400,50',
    'Cost',
  )
  assert.deepEqual(euro.values, [1200, 950, 2400.5])
  assert.match(euro.notes.join(), /1\.200 is read as 1200/)
  const tabs = sheet('Capability\tCost\nOne\t1,200\nTwo\t950\nThree\t12,400.5', 'Cost')
  assert.deepEqual(tabs.values, [1200, 950, 12400.5])
  const gaps = sheet('Capability,Maturity\nOne,n/a\nTwo,2\nThree,4\nFour,3', 'Maturity')
  assert.deepEqual(gaps.values, [undefined, 2, 4, 3])
  assert.match(gaps.notes.join(), /Maturity: one value is not a number.*n\/a/)
  assert.deepEqual(
    sheet('Capability,Cost\nOne,€5m\nTwo,€500k\nThree,"€1,200k"', 'Cost').values,
    [5000, 500, 1200],
  )
  assert.deepEqual(sheet('Capability,Share\nOne,12%\nTwo,7.5%', 'Share').values, [12, 7.5])
  // A code is not a number, and a column of words stays a column of words.
  assert.equal(parseTable('ID,Capability\n1.10,One\n1.1,Two')[0].ID, '1.10')
  assert.equal(parseTable('Capability,Phase\nOne,1\nTwo,Later\nThree,Never')[0].Phase, '1')
})

test('a sheet does not lose a row without a word', () => {
  const twice = sheet(
    'Domain,Capability,Maturity\nSales,Pricing,3\nOps,Payroll,2\nOps,Payroll,4',
    'Maturity',
  )
  assert.deepEqual(twice.values, [3, 4])
  assert.match(twice.notes.join(), /Ops \/ Payroll is in more than one row/)
  const atlas = createAtlas(
    fromTable(parseTable('Capability,Systems\nPayroll,HR\nPayroll,Bank link\nAudit,HR')),
  )
  assert.deepEqual(
    atlas.sets.get('systems').items.map((i) => [i.name, i.nodes.length]),
    [
      ['HR', 2],
      ['Bank link', 1],
    ],
  )
  const bare = sheet('Sales,Pricing,3\nSales,Quotes,2\nOps,Payroll,4', 'Column 3')
  assert.deepEqual(bare.names, ['Sales/Pricing', 'Sales/Quotes', 'Ops/Payroll'])
  assert.deepEqual(bare.values, [3, 2, 4])
  assert.match(bare.notes.join(), /first row looks like data/)
})
