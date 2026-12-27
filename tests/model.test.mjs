import test from 'node:test'
import assert from 'node:assert/strict'
import {
  compare,
  compareValues,
  createAtlas,
  fromTable,
  ModelError,
  parseTable,
  withValues,
} from '../dist/capviz.js'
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

test('a change of the places in the list of colours gives another atlas', () => {
  const atlas = createAtlas({ name: 'Two', roots: ['a', 'b'].map((id) => ({ id, name: id })) })
  const placed = (a) => a.domains.map((d) => d.tone)
  const other = atlas.with({ tones: { b: 5, a: 3 } })
  assert.deepEqual(placed(atlas), [0, 1])
  assert.deepEqual(placed(other), [3, 5])
  assert.equal(atlas.with({ tones: { a: 3, b: 5 } }), other)
  assert.deepEqual(placed(other.with({ focus: 'a' }).full), [3, 5])
  assert.equal(other.with({ tones: undefined }), atlas)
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
  // The words of a Danish and of a German sheet, also with a year.
  assert.equal(role('Nu'), 'maturity')
  assert.equal(role('Mål'), 'target')
  assert.equal(role('Udgift 2026'), 'cost')
  assert.equal(role('Årsværk'), 'people')
  assert.equal(role('Ziel'), 'target')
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

test('compareValues finds each number and each list that changed', () => {
  const at = (cost, maturity, owner, more = {}) =>
    createAtlas({
      roots: [
        {
          name: 'Shop',
          children: [
            { id: 'buy', name: 'Buy', cost, maturity, ...more },
            { id: 'sell', name: 'Sell', cost: 4, maturity: 3 },
          ],
        },
      ],
      sets: {
        units: {
          items: [
            { name: 'Ann', capabilities: owner === 'Ann' ? ['buy', 'sell'] : ['sell'] },
            ...(owner === 'Bo' ? [{ name: 'Bo', capabilities: ['buy'] }] : []),
          ],
        },
      },
    })
  const [cost, maturity, owner, ...rest] = compareValues(at(2, 2, 'Ann'), at(5, 4, 'Bo'))
  assert.deepEqual(rest, [])
  assert.deepEqual([cost.column, cost.how, cost.before, cost.after], ['cost', 'sum', 6, 9])
  assert.deepEqual(cost.steps, [{ id: 'buy', name: 'Buy', from: 2, to: 5 }])
  assert.deepEqual([maturity.how, maturity.before, maturity.after], ['mean', 2.5, 3.5])
  assert.deepEqual(owner.steps, [{ id: 'buy', name: 'Buy', from: ['Ann'], to: ['Bo'] }])
  const [risk] = compareValues(at(2, 2, 'Ann'), at(2, 2, 'Ann', { risk: 3 }))
  assert.deepEqual([risk.column, risk.status], ['risk', 'new'])
  assert.deepEqual(compareValues(at(2, 2, 'Ann'), at(2, 2, 'Ann')), [])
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

const modelOf = (text, options) => fromTable(parseTable(text), options)
const linksOf = (model) => (model.links ?? []).map((l) => [l.from, l.to, ...(l.delay ? [l.delay] : [])])
const issuesOf = (model) => createAtlas(model).issues.map((i) => i.code)

test('a comma between two names in Needs gives two links, and a comma in a name does not', () => {
  const model = modelOf(
    [
      'Domain,Capability,Needs',
      'Pay,"Cards, wallets",',
      'Pay,Transfers,"Cards, wallets"',
      'Risk,Fraud,"Cards, wallets, Transfers"',
      'Risk,Audit,"Transfers (1,5 h), Fraud (2 d)"',
      'Risk,Law,"Fraud; Audit, Transfers"',
    ].join('\n'),
  )
  assert.deepEqual(linksOf(model), [
    ['cards-wallets', 'transfers'],
    ['cards-wallets', 'fraud'],
    ['transfers', 'fraud'],
    ['transfers', 'audit', 1.5],
    ['fraud', 'audit', 48],
    ['fraud', 'law'],
    ['audit', 'law'],
    ['transfers', 'law'],
  ])
  assert.deepEqual(issuesOf(model), [])
  // A name with a comma can also have the names above it, and one of these can have a comma too.
  const deep = modelOf(
    [
      ...[
        'Domain,Capability,Needs',
        'Pay,"Cards, wallets",',
        '"Risk, law","Cards, wallets",',
        'Pay,Fraud,',
      ],
      ...['Pay,Audit,"Pay / Cards, wallets, Fraud"', 'Pay,Rules,"Fraud, Risk, law / Cards, wallets (3 h)"'],
    ].join('\n'),
  )
  assert.deepEqual(linksOf(deep), [
    ['cards-wallets', 'audit'],
    ['fraud', 'audit'],
    ['fraud', 'rules'],
    ['risk-law-cards-wallets', 'rules', 3],
  ])
  // A name without a comma can have one in the cell, between two other names too.
  const free = modelOf(
    [
      ...['Capability,Needs', 'Cards wallets,', 'Transfers,', '"Law, tax",'],
      ...['Fraud,"Transfers, Cards, wallets"', 'Audit,"Cards, wallets (2 h), Law tax"'],
    ].join('\n'),
  )
  assert.deepEqual(linksOf(free), [
    ['transfers', 'fraud'],
    ['cards-wallets', 'fraud'],
    ['cards-wallets', 'audit', 2],
    ['law-tax', 'audit'],
  ])
  // One name is wrong. The other link stays, and the atlas tells about the wrong one.
  const wrong = createAtlas(modelOf('Capability,Needs\nCards,\nFraud,"Cards, Transfer"'))
  assert.equal(wrong.links.length, 1)
  assert.match(wrong.issues[0].message, /points to Transfer,/)
  // A cell with very many commas needs little time. The other tests that run now must not count.
  const start = process.cpuUsage()
  modelOf('Capability,Needs\n"A, b, c, d, e, f, g, h, i",\nFraud,"' + 'x,'.repeat(50000) + 'y"')
  assert.ok(process.cpuUsage(start).user < 2_000_000)
})

test('a name in Needs that two domains have goes to the nearest one, with an issue', () => {
  const rows = (needs, id = '') =>
    [
      'Domain,Capability,Needs',
      'Pay,Reporting,',
      'Pay,Cards,Reporting',
      'Risk,Reporting,',
      'Risk,Fraud,Reporting',
      'Law,Contracts,' + needs,
    ]
      .map((r, i) => (id ? (i ? 'X' + i : id) + ',' + r : r))
      .join('\n')
  const near = modelOf(rows('Pay / Reporting'))
  assert.deepEqual(linksOf(near), [
    ['reporting', 'cards'],
    ['risk-reporting', 'fraud'],
    ['reporting', 'contracts'],
  ])
  const [issue, ...others] = createAtlas(near).issues
  assert.equal(others.length, 0)
  assert.equal(issue.code, 'ambiguous-name')
  assert.match(
    issue.message,
    /^2 capabilities have the name Reporting: Pay \/ Reporting, Risk \/ Reporting\./,
  )
  assert.equal(linksOf(modelOf(rows('risk>reporting')))[2][0], 'risk-reporting')
  assert.equal(linksOf(modelOf(rows('X1', 'ID')))[2][0], 'X1')
  // A capability does not need itself, so this name is clear.
  const other = modelOf('Domain,Capability,Needs\nPay,Reporting,\nRisk,Reporting,Reporting')
  assert.deepEqual(linksOf(other), [['reporting', 'risk-reporting']])
  assert.deepEqual(issuesOf(other), [])
  // Names without capital letters are the same as the ids that CapViz makes.
  const small = modelOf('Domain,Capability,Needs\npay,reporting,\nrisk,reporting,\nrisk,fraud,reporting')
  assert.deepEqual(linksOf(small), [['risk-reporting', 'fraud']])
  assert.deepEqual(issuesOf(small), ['ambiguous-name'])
})

test('two rows with the same name tell that they become one capability', () => {
  const codes = (text) => issuesOf(modelOf(text))
  const same = 'Domain,Capability,Cost\nPay,Reporting,5\nPay,Reporting,'
  assert.deepEqual(codes(same + '3'), ['repeated-row'])
  assert.match(createAtlas(modelOf(same + '3')).issues[0].message, /different values. The last value stays/)
  assert.deepEqual(codes(same + '5'), ['repeated-row'])
  assert.deepEqual(codes('Domain,Capability\nPay,Cards\nPay,Cards'), ['repeated-row'])
  // The sentence goes to one place only.
  const notes = []
  const told = modelOf(same + '3', { note: (m) => notes.push(m) })
  assert.equal(notes.length, 1)
  assert.deepEqual(issuesOf(told), [])
  // One row for each system is a usual form of a sheet, and two IDs are two capabilities.
  assert.deepEqual(codes('Capability,Systems\nPayroll,HR\nPayroll,Bank link\nAudit,HR'), [])
  const two = modelOf('ID,Domain,Capability,Cost\na,Pay,Reporting,5\nb,Pay,Reporting,3')
  assert.equal(createAtlas(two).leaves.length, 2)
  assert.deepEqual(issuesOf(two), [])
})

test('a parent with a name that is not clear is the last one above the row', () => {
  const model = modelOf(
    'Name,Parent\nPay,\nReporting,Pay\nDaily,Reporting\nRisk,\nReporting,Risk\nWeekly,Reporting',
  )
  assert.deepEqual(
    model.roots.map((d) => [d.name, d.children[0].children.map((c) => c.name)]),
    [
      ['Pay', ['Daily']],
      ['Risk', ['Weekly']],
    ],
  )
  assert.deepEqual(issuesOf(model), ['ambiguous-name'])
  // A capability can have the name of its parent.
  const twin = modelOf('Name,Parent\nPay,\nReporting,Pay\nReporting,Reporting')
  assert.equal(twin.roots[0].children[0].children[0].name, 'Reporting')
  assert.deepEqual(issuesOf(twin), [])
})

test('a list of systems with a comma tells how CapViz reads it', () => {
  const systems = (text) => {
    const atlas = createAtlas(modelOf(text))
    const [set] = atlas.sets.values()
    return [set.items.map((i) => i.name), atlas.issues.map((i) => i.code)]
  }
  assert.deepEqual(systems('Capability,Systems\nA,"SAP, Core"\nB,Visa'), [
    ['SAP, Core', 'Visa'],
    ['comma-in-name'],
  ])
  assert.deepEqual(systems('Capability,Systems\nA,"SAP, Core"\nB,SAP'), [['SAP', 'Core'], []])
  assert.deepEqual(systems('Capability,Owner\nA,"Smith, Ann"\nB,"Jones, Bo"'), [
    ['Smith, Ann', 'Jones, Bo'],
    [],
  ])
  assert.deepEqual(systems('Capability,Owner\nA,"Ann, Bo"\nB,Ann')[1], ['comma-in-name'])
  assert.deepEqual(systems('Capability,Journeys\nA,"Search (1), Pay (3)"\nB,"Search (2), Pay (1)"'), [
    ['Search', 'Pay'],
    [],
  ])
})

test('a model with one domain does not call its capabilities domains', () => {
  const flat = {
    roots: [{ id: 'p', name: 'Pay', children: ['a', 'b', 'c'].map((id) => ({ id, name: id })) }],
  }
  const atlas = createAtlas(flat)
  assert.equal(atlas.topLevel, 'part')
  assert.deepEqual(atlas.root, { id: 'p', name: 'Pay' })
  const kept = createAtlas(flat, { root: true })
  assert.deepEqual([kept.domains.length, kept.leaves.length, kept.root], [1, 3, undefined])
  assert.equal(kept.topLevel, 'domain')
  assert.equal(createAtlas(['a', 'b'].map((id) => ({ id, name: id }))).topLevel, 'part')
  const deep = createAtlas({
    roots: [
      { id: 'x', name: 'X', children: flat.roots },
      ...flat.roots.map((r) => ({ ...r, id: 'y', children: [] })),
    ],
  })
  assert.equal(deep.topLevel, 'domain')
  // With one level, the domains have hidden capabilities, so they are still domains.
  assert.equal(deep.with({ level: 1 }).topLevel, 'domain')
  assert.equal(deep.with({ focus: 'x' }).topLevel, 'part')
})
