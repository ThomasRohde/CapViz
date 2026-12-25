import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  applyEdits,
  checkKey,
  checkModel,
  createAtlas,
  fromTable,
  parseTable,
  withIds,
} from '../dist/capviz.js'

const samples = readdirSync('models').map((file) => {
  const text = readFileSync('models/' + file, 'utf8')
  return [
    file.split('.')[0],
    withIds(file.endsWith('.tsv') ? fromTable(parseTable(text)) : JSON.parse(text)),
  ]
})
const codes = (m) => checkModel(m).map((f) => f.key)
const find = (m, key) => checkModel(m).find((f) => f.key === key || f.code === key)
const change = (m, ...edits) => applyEdits(m, edits)
const set = (id, values) => ({ do: 'set', id, values })
const roots = (...names) => ({
  roots: names.map((n, i) => (typeof n === 'string' ? { id: 'c' + i, name: n } : { id: 'c' + i, ...n })),
})

/** Apply each fix, for all and for one case. What the fix repairs is gone, and nothing else is wrong after it. */
function repair(model, key, where = '') {
  const found = find(model, key)
  const wrong = new Set(
    checkModel(model)
      .filter((f) => f.level === 'wrong')
      .map((f) => f.key),
  )
  const after = (fix) => {
    const next = applyEdits(model, fix.edits)
    for (const f of checkModel(next))
      if (f.level === 'wrong')
        assert.ok(wrong.has(f.key), `${where} ${key}: "${fix.label}" makes ${f.title}`)
    return checkModel(next).find((f) => f.key === found.key)
  }
  for (const fix of found.fixes) {
    const left = after(fix)?.cases.length ?? 0
    assert.equal(left, found.cases.length - fix.cases, `${where} ${key}: "${fix.label}" leaves ${left}`)
  }
  // On the large sample each step takes long, so one case is sufficient there.
  for (const c of found.cases.slice(0, createAtlas(model).total > 1000 ? 1 : 3))
    for (const fix of c.fixes) {
      const left = after(fix)
      assert.ok(
        !left?.cases.some((x) => x.key === c.key),
        `${where} ${key}: "${fix.label}" does not repair it`,
      )
    }
  return found
}

test('the samples have no fault, and each advice about them is true', () => {
  const expected = {
    airline: ['many-owners:owner', 'no-date'],
    'city-hospital': ['link-both', 'date-old:reviewed'],
    'electricity-grid': ['target-below:target', 'link-both', 'date-old:assessed'],
    insurer: ['link-both', 'date-old:assessed'],
    manufacturer: ['link-both', 'date-old:assessed'],
    'online-retailer': ['date-old:assessed'],
    'retail-bank': ['target-below:target', 'link-both', 'date-old:assessed'],
    'small-city': ['names-only'],
    'telecom-operator': ['target-below:target', 'link-both', 'date-old:assessed'],
    // Mobile bank and Data warehouse are capabilities here, and also systems.
    'universal-bank': ['not-a-capability', 'date-old:assessed', 'long-name'],
    university: ['target-below:target', 'link-both', 'date-old:assessed'],
  }
  for (const [name, model] of samples) {
    assert.deepEqual(codes(model), expected[name], name)
    for (const f of checkModel(model)) {
      assert.equal(f.level, 'advice', name + ': ' + f.title)
      repair(model, f.key, name)
    }
  }
})

/** Put one fault in a model. A fault returns the code that must come, and the count in its title. */
const faults = {
  'the same name two times in one parent': ({ leaf, other }) => ({
    edits: [{ do: 'add', parent: leaf.parent.id, capability: { ...leaf.data, id: 'x1', ...other } }],
    code: 'same-name-here',
  }),
  'the same name in two parents': ({ leaf, far }) => ({
    edits: [{ do: 'add', parent: far.id, capability: { id: 'x1', name: leaf.name.toUpperCase() } }],
    code: 'same-name',
  }),
  'a copy in another parent': ({ leaf, far, bare }) =>
    !bare && {
      edits: [{ do: 'add', parent: far.id, capability: { ...leaf.data, id: 'x1' } }],
      code: 'copy',
    },
  'a typing error in a second name': ({ far, long }) => ({
    edits: [
      {
        do: 'add',
        parent: far.id,
        capability: { id: 'x1', name: long.name.slice(0, 3) + long.name.slice(4) },
      },
    ],
    code: 'almost-same-name',
  }),
  'the other order of the words': ({ far, two }) => ({
    edits: [
      {
        do: 'add',
        parent: far.id,
        capability: { id: 'x1', name: two.name.split(' ')[1] + ' of ' + two.name.split(' ')[0] },
      },
    ],
    code: 'almost-same-name',
  }),
  'spaces in names': ({ leaves }) => ({
    edits: leaves.slice(0, 3).map((n) => set(n.id, { name: n.name + '  x' })),
    code: 'spaces',
    count: 3,
  }),
  'names in capitals': ({ leaves, deep }) => ({
    edits: leaves
      .filter((n) => n.depth === deep && n.name.includes(' '))
      .slice(0, 2)
      .map((n) => set(n.id, { name: n.name.toUpperCase() })),
    code: 'capitals',
    count: 2,
  }),
  'numbers before the names': ({ leaves }) => ({
    edits: leaves.slice(0, 5).map((n, i) => set(n.id, { name: '1.' + (i + 1) + ' ' + n.name })),
    code: 'number-in-name',
    count: 5,
  }),
  'a name that says nothing': ({ leaves }) => ({
    edits: [set(leaves[0].id, { name: 'TBD' }), set(leaves.at(-1).id, { name: 'Other' })],
    code: 'empty-name',
    count: 2,
  }),
  'a system on the map': ({ far }) => ({
    edits: [{ do: 'add', parent: far.id, capability: { id: 'x1', name: 'SAP Finance' } }],
    code: 'not-a-capability',
    more: true,
  }),
  'a capability with the name of its parent': ({ domain }) => ({
    edits: [{ do: 'add', parent: domain.id, capability: { id: 'x1', name: domain.name } }],
    code: 'same-as-parent',
  }),
  'only one part inside': ({ leaf }) => ({
    edits: [{ do: 'add', parent: leaf.id, capability: { id: 'x1', name: 'Zebra grooming' } }],
    code: 'only-child',
  }),
  'a very large group': ({ domain }) => ({
    edits: Array.from({ length: 60 }, (_, i) => ({
      do: 'add',
      parent: domain.id,
      capability: { id: 'x' + i, name: 'Zebra grooming ' + i },
    })),
    code: 'uneven-size',
  }),
  'a branch with nothing inside': () => ({
    edits: [{ do: 'add', capability: { id: 'x1', name: 'Zebra grooming' } }],
    code: 'uneven-depth',
  }),
  'a cost in another unit': ({ cost, ends }) =>
    cost && {
      edits: ends(cost)
        .slice(2, 5)
        .map((n) => set(n.id, { [cost.id]: n.data[cost.id] * 1e6 })),
      code: 'far-value',
      count: 3,
    },
  'a score outside its scale': ({ maturity, leaves }) =>
    maturity && {
      edits: [set(leaves[1].id, { [maturity.id]: 3500 }), set(leaves[2].id, { [maturity.id]: -2 })],
      code: 'outside-scale',
      count: 2,
    },
  'text between numbers': ({ cost, maturity, ends }) =>
    cost && {
      edits: [
        set(ends(cost)[0].id, { [cost.id]: '1,5' }),
        set(ends(cost)[1].id, { [cost.id]: 'TBD' }),
        set(ends(cost)[2].id, { [cost.id]: 'ask Anna' }),
      ],
      code: 'text-in-numbers',
      count: 3,
      maturity,
    },
  'text between dates': ({ date, ends }) =>
    date && {
      edits: [
        set(ends(date)[0].id, { [date.id]: '28/02/2026' }),
        set(ends(date)[1].id, { [date.id]: 'Mar 2025' }),
        set(ends(date)[2].id, { [date.id]: 'Q3 2025' }),
      ],
      code: 'text-in-dates',
      count: 3,
    },
  'a parent with another sum': ({ cost, domain, atlas }) =>
    cost && {
      edits: [set(domain.id, { [cost.id]: atlas.value(cost, domain) * 2 })],
      code: 'sum-differs',
    },
  'a parent with a score that nothing inside it has': ({ maturity, domain }) =>
    maturity && {
      edits: [set(domain.id, { [maturity.id]: maturity.domain[1] })],
      code: 'parent-outside',
    },
  'no value for some': ({ cost, ends }) =>
    cost && {
      edits: ends(cost)
        .slice(0, 4)
        .map((n) => set(n.id, { [cost.id]: null })),
      code: 'no-value',
      count: 4,
    },
  'a target below today': ({ maturity, target, leaves }) =>
    target && {
      edits: [set(leaves[0].id, { [maturity.id]: maturity.domain[1], [target.id]: maturity.domain[0] })],
      code: 'target-below',
      more: true,
    },
  'a review after the date of the model': ({ date, atlas, ends }) =>
    date &&
    atlas.input.asOf && {
      edits: [
        set(ends(date)[0].id, { [date.id]: '2027-05-01' }),
        set(ends(date)[1].id, { [date.id]: '2031-01-01' }),
      ],
      code: 'date-future',
      count: 2,
    },
  'the same score for all': ({ maturity, leaves, atlas }) =>
    maturity && {
      edits: atlas.nodes.map((n) => set(n.id, { [maturity.id]: leaves.includes(n) ? 3 : null })),
      code: 'same-value',
    },
  'words in place of numbers': ({ maturity, leaves }) =>
    maturity && {
      edits: [
        { do: 'measure', id: maturity.id, values: null },
        ...leaves.map((n, i) => set(n.id, { importance: ['Low', 'Medium', 'High'][i % 3] })),
        { do: 'measure', id: 'importance', values: null },
        ...leaves.map((n, i) => set(n.id, { importance: ['Low', 'Medium', 'High'][i % 3] })),
      ],
      code: 'words-for-numbers',
    },
  'owners with holes, with two owners and with two names': ({ leaves }) => ({
    edits: [
      ...[...['units', 'sites', 'owner'].map((s) => ({ do: 'define', set: s, values: null }))],
      ...leaves.map((n, i) => ({
        do: 'list',
        set: 'owners',
        id: n.id,
        names:
          i < 3
            ? []
            : i === 4
              ? ['Bo Holm', 'Ann Lee']
              : i === 5
                ? ['Holm, Bo']
                : i === 6
                  ? ['B. Holm']
                  : ['Bo Holm'],
      })),
    ],
    code: 'no-owner',
    count: 3,
    also: ['many-owners', 'owner-names'],
  }),
  'items of a list': ({ leaves }) => ({
    edits: [
      {
        do: 'define',
        set: 'tools',
        values: {
          role: 'systems',
          items: [
            { name: 'Mail server', capabilities: [leaves[0].id, 'gone', 'lost'] },
            { name: 'mail  server', capabilities: [leaves[1].id] },
            { name: 'Old ledger', capabilities: [] },
            { name: 'New ledger', capabilities: ['gone'] },
            { name: 'File store', capabilities: [] },
          ],
        },
      },
    ],
    code: 'item-to-nothing',
    count: 2,
    also: ['list-names', 'empty-item'],
  }),
  'links that cannot be': ({ leaves, atlas }) => {
    const [a, b, c, d] = leaves
    return {
      model: {
        ...atlas.input,
        links: [
          { from: a.id, to: 'gone' },
          { from: 'lost', to: 'gone' },
          { from: b.name, to: a.id, delay: 4 },
          { from: a.id, to: a.id },
          { from: a.parent.id, to: a.id },
          { from: b.id, to: c.id, delay: 2 },
          { from: b.id, to: c.id, delay: 2 },
          { from: c.id, to: d.id },
          { from: d.id, to: c.id },
        ],
      },
      code: 'link-to-nothing',
      count: 3,
      also: ['link-inside', 'link-twice', 'link-both'],
    }
  },
}

for (const [what, fault] of Object.entries(faults))
  test('it finds and repairs: ' + what, () => {
    for (const [name, model] of samples) {
      const atlas = createAtlas(model)
      const { leaves, domains } = atlas
      const role = (r) => [...atlas.measures.values()].find((m) => m.role === r)
      const leaf = leaves.find((l) => l.name.includes(' '))
      const deep = Math.max(...leaves.map((l) => l.depth))
      const given = fault({
        atlas,
        leaves,
        deep,
        leaf,
        long: leaves.find((l) => l.name.length > 14 && l.name.indexOf(' ') > 7),
        two: leaves.find(
          (l) => /^\w+ (planning|management|support|control)$/i.test(l.name) && l.domain !== domains.at(-1),
        ),
        domain: domains[0],
        far: domains.at(-1),
        bare: !atlas.measures.size,
        other: atlas.measures.size ? { spend: 77, Cost: 77, budget: 77 } : {},
        cost: role('cost'),
        maturity: role('maturity'),
        target: role('target'),
        date: role('assessed'),
        ends: (m) => leaves.filter((l) => l.data[m.id] !== undefined),
      })
      if (!given) continue
      const next = given.model ?? applyEdits(model, given.edits)
      const found = repair(next, given.code, name)
      if (!given.more) assert.equal(found.count, given.count ?? found.count, name + ': ' + found.title)
      if (!given.count && !given.more && !/same-value|words/.test(given.code))
        assert.equal(found.cases.length, 1, name + ': ' + found.title)
      for (const also of given.also ?? []) repair(next, also, name)
      // A sentence for a person, with its number.
      for (const f of checkModel(next)) {
        assert.doesNotMatch(
          f.title + f.why + JSON.stringify(f.cases.slice(0, 5)),
          /undefined|NaN|\[object/,
          name,
        )
        assert.ok(
          f.title.length < 130 && f.why.endsWith('.') === !f.why.endsWith('?'),
          f.title + ' ' + f.why,
        )
      }
    }
  })

// Models that are not usual ---------------------------------------------------------------------------

test('a model with one capability, one domain, or only names has no list of faults', () => {
  assert.deepEqual(codes(roots('Pricing')), ['names-only'])
  assert.deepEqual(codes(roots('Pricing', 'Claims')), ['names-only'])
  const one = roots({ name: 'Sales', children: [{ name: 'Pricing' }, { name: 'Order taking' }] })
  assert.deepEqual(codes(one), ['names-only'])
})

test('all names the same is one finding for each kind, and not one for each capability', () => {
  const list = checkModel(roots(...Array(200).fill('Pricing')))
  assert.ok(list.length <= 3, list.map((f) => f.title).join(' / '))
  assert.equal(list[0].code, 'same-name-here')
  assert.equal(list[0].cases.length, 1)
})

test('no owner at all is one advice, and not a fault of each capability', () => {
  for (const [name, model] of samples) {
    const { sets, ...rest } = model
    const bare = rest.roots.map(function strip({ owner, children, ...c }) {
      return children ? { ...c, children: children.map(strip) } : c
    })
    const list = checkModel({ ...rest, roots: bare })
    assert.ok(!list.some((f) => f.code === 'no-owner'), name)
    if (name === 'small-city') continue
    const found = list.find((f) => f.code === 'no-owners')
    assert.equal(found?.level, 'advice', name)
    assert.ok(found.cases.length <= 1, name)
  }
})

test('values on parents only: the parts have the value of their parent, and nothing is missing', () => {
  const group = (name, maturity) => ({
    name,
    maturity,
    children: ['planning', 'control', 'reporting'].map((w) => ({ name: name + ' ' + w })),
  })
  const list = checkModel(roots(group('Pricing', 2), group('Claims', 3), group('Fraud', 4)))
  assert.ok(!list.some((f) => f.level !== 'advice'), list.map((f) => f.title).join(' / '))
})

test('names that look the same are not always one capability', () => {
  const pairs = [
    ['Digital fraud detection', 'Assisted fraud detection', 'Partner fraud detection'],
    ['Region 1', 'Region 2', 'Region 12'],
    ['Contact management', 'Contract management'],
    ['Consent management', 'Content management'],
    ['Internal communication', 'External communication'],
    ['Order picking', 'Order packing'],
    ['Data product management', 'Product data management'],
    ['Inbound logistics', 'Outbound logistics'],
    ['Product planning', 'Production planning'],
    ['Customer service', 'Customer services strategy'],
    ['Billing', 'Filling'],
    ['Risk reporting', 'Risk management'],
  ]
  for (const names of pairs) {
    const list = checkModel(roots(...names, 'Zebra grooming', 'Tent rental', 'Cheese tasting'))
    const bad = list.filter((f) => /name|spelling/.test(f.code) && f.code !== 'names-only')
    assert.deepEqual(
      bad.map((f) => f.title + ': ' + f.cases.map((c) => c.name)),
      [],
      names.join(', '),
    )
  }
})

test('names that are one capability with another form', () => {
  const pairs = [
    ['Risk mgmt', 'Risk management'],
    ['Risk managment', 'Risk management'],
    ['Vendor management', 'Supplier management'],
    ['Customer onboarding', 'Client onboarding'],
    ['Data centre operations', 'Data center operations'],
    ['Back office support', 'Backoffice support'],
    ['Complaint handling', 'Complaints handling'],
    ['Capacity planning', 'Planning of capacity'],
    ['Recieving of goods', 'Receiving of goods'],
    ['Organisation design', 'Organization design'],
    ['Research & development', 'Research and development'],
  ]
  for (const names of pairs) {
    const model = roots(...names, 'Zebra grooming', 'Tent rental', 'Cheese tasting')
    const found = checkModel(model).find((f) => /^(almost-)?same-name/.test(f.code))
    assert.equal(found?.cases.length, 1, names.join(', '))
    assert.deepEqual(found.ids.length, 2, names.join(', '))
    repair(model, found.key)
  }
})

test('one person with four names becomes one owner, and two persons stay two', () => {
  const names = [
    'Anna Berg',
    'Berg, Anna',
    'A. Berg',
    'anna berg',
    'Anna Berg',
    'Bo Holm',
    'Bo Holm',
    'Anders Berg',
  ]
  const model = roots(...names.map((owner, i) => ({ name: 'Work ' + 'ABCDEFGHI'[i], owner })))
  const found = find(model, 'owner-names')
  assert.ok(found, codes(model).join(' '))
  const all = found.cases.flatMap((c) => c.fixes).flatMap((f) => f.label)
  assert.ok(!all.some((l) => /Bo Holm/.test(l)), all.join(' / '))
  // `A. Berg` can be Anna or Anders. No button for all makes this choice.
  for (const fix of found.fixes) assert.ok(!JSON.stringify(fix.edits).includes('Anders'), fix.label)
})

test('a cost in euros between costs in millions: the total before and after is in the sentence', () => {
  const cost = [1.2, 0.8, 540000, 3.1, 2.2, 0.9, 1700000, 4.5, 0.6, 1.1, 2.8, 0.7]
  const model = {
    measures: {
      cost: { label: 'Run cost', role: 'cost', unit: 'EUR m', aggregate: 'sum', type: 'number' },
    },
    ...roots(...cost.map((c, i) => ({ name: 'Work ' + 'ABCDEFGHIJKL'[i], cost: c }))),
  }
  const found = find(model, 'far-value')
  assert.equal(found.level, 'wrong')
  assert.match(found.title, /2 values of Run cost are about a million times larger/)
  assert.match(found.why, /2,240,017\.9 EUR m now, and 20\.14 EUR m after/)
  assert.equal(createAtlas(applyEdits(model, found.fixes[0].edits)).leaves[2].data.cost, 0.54)
  // One large cost is a fact, and not another unit.
  assert.ok(
    !codes({
      ...model,
      ...roots(
        ...[1.2, 0.8, 40, 3.1, 2.2, 0.9, 1.7].map((c, i) => ({ name: 'Work ' + 'ABCDEFG'[i], cost: c })),
      ),
    }).some((k) => k.startsWith('far')),
  )
})

// The options -------------------------------------------------------------------------------------------

test('a finding or one capability of it can be ignored, and shown again', () => {
  const m = applyEdits(
    samples.find(([n]) => n === 'insurer')[1],
    ['a', 'b', 'c'].map((id) => ({ do: 'add', capability: { id, name: 'SAP Module ' + id } })),
  )
  const all = checkModel(m)
  const systems = all.find((f) => f.code === 'not-a-capability')
  assert.equal(systems.cases.length, 3)
  const one = checkKey(systems, systems.cases[0])
  const less = checkModel(m, { ignore: [one] }).find((f) => f.code === 'not-a-capability')
  assert.equal(less.cases.length, 2)
  assert.notEqual(less.title, systems.title)
  assert.ok(!less.ids.includes(systems.cases[0].ids[0]))
  assert.ok(!JSON.stringify(less.fixes).includes('SAP Module a'))
  const whole = checkKey(systems)
  assert.ok(!checkModel(m, { ignore: [whole] }).some((f) => f.code === 'not-a-capability'))
  // The list of what is ignored has only that.
  assert.deepEqual(
    checkModel(m, { ignore: [one], ignored: true }).map((f) => [f.code, f.cases.length]),
    [['not-a-capability', 1]],
  )
  assert.deepEqual(checkModel(m, { ignored: true }), [])
  // A key for something that is not there does nothing.
  assert.deepEqual(checkModel(m, { ignore: ['gone', 'not-a-capability\nother'] }), all)
})

test('it does not change the model, and gives the same answer again', () => {
  const freeze = (x) => {
    if (x && typeof x === 'object' && !Object.isFrozen(x)) {
      Object.freeze(x)
      Object.values(x).forEach(freeze)
    }
    return x
  }
  for (const [, model] of samples.slice(0, 4)) {
    const text = JSON.stringify(model)
    const first = JSON.stringify(checkModel(freeze(structuredClone(model))))
    assert.equal(first, JSON.stringify(checkModel(createAtlas(model))))
    assert.equal(JSON.stringify(model), text)
  }
})

test('3,073 capabilities are ready in less than 300 ms', () => {
  const model = samples.find(([n]) => n === 'universal-bank')[1]
  const time = [1, 2, 3, 4, 5].map(() => {
    const atlas = createAtlas(structuredClone(model))
    const start = performance.now()
    checkModel(atlas)
    return performance.now() - start
  })
  assert.ok(Math.min(...time) < 300, time.map(Math.round).join(', ') + ' ms')
})
