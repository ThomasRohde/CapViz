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

const own = ({ children: _, ...values }) => JSON.stringify(values)

test('without a date of the model, the dates count from today when the app tells it', () => {
  const model = {
    measures: { seen: { type: 'date', role: 'assessed' } },
    ...roots(
      { name: 'A', seen: '2027-08-15' },
      { name: 'B', seen: '2026-02-01' },
      { name: 'C', seen: '2025-02-01' },
    ),
  }
  const found = (options) =>
    checkModel(createAtlas(model, options))
      .filter((f) => f.code.startsWith('date'))
      .map((f) => f.title)
  assert.deepEqual(found({ now: '2026-12-26' }), [
    '1 date of Seen is after today',
    '1 date of Seen is more than a year old',
  ])
  // The date of the model comes first.
  assert.equal(
    createAtlas({ ...model, asOf: '2024-01' }, { now: '2026-12-26' }).today(),
    2024 * 12 + 30 / 31,
  )
})

/** Apply each fix, for all and for one case. What the fix repairs is gone, and nothing else is wrong after it. */
function repair(model, key, where = '') {
  const found = find(model, key)
  const wrong = new Set(
    checkModel(model)
      .filter((f) => f.level === 'wrong')
      .map((f) => f.key),
  )
  const facts = (m) =>
    new Map(createAtlas(m).nodes.map((n) => [n.id, JSON.stringify([n.parent?.id, own(n.data)])]))
  const before = facts(model)
  const after = (fix) => {
    const next = applyEdits(model, fix.edits)
    // Only what the edits name can be another one than before.
    const named = new Set(fix.edits.flatMap((e) => [e.id, e.into, e.do === 'move' ? e.id : null]))
    const now = facts(next)
    for (const [id, fact] of before)
      if (!named.has(id) && now.get(id) !== fact)
        assert.ok(
          named.has(JSON.parse(fact)[0]) &&
            now.has(id) &&
            JSON.parse(now.get(id))[1] === JSON.parse(fact)[1],
          `${where} ${key}: "${fix.label}" changes ${id} too`,
        )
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
  const old = 'date-old:assessed'
  const expected = {
    airline: ['many-owners:owner', 'date-old:Assessed'],
    'city-hospital': ['date-old:reviewed', 'circle'],
    'electricity-grid': [old, 'circle'],
    insurer: [old, 'circle'],
    manufacturer: [old, 'circle'],
    'online-retailer': [old, 'circle'],
    // The target of Workplace management is 0.5 below today. A difference of 0.1 says nothing.
    'retail-bank': ['target-below:target', old, 'circle'],
    'small-city': [],
    'telecom-operator': [old, 'circle'],
    // Mobile bank and Data warehouse are capabilities here, and also systems.
    'universal-bank': ['not-a-capability', old, 'long-name', 'circle'],
    university: [old, 'circle'],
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
  'a parent with another sum': ({ cost, domain, atlas }) =>
    cost && {
      edits: [set(domain.id, { [cost.id]: atlas.value(cost, domain) * 2 })],
      code: 'sum-differs',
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
          { from: c.id, to: d.id },
        ],
      },
      code: 'link-to-nothing',
      count: 3,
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
      if (!given.count && !given.more) assert.equal(found.cases.length, 1, name + ': ' + found.title)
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
  assert.deepEqual(codes(roots('Pricing')), [])
  assert.deepEqual(codes(roots('Pricing', 'Claims')), [])
  const one = roots({ name: 'Sales', children: [{ name: 'Pricing' }, { name: 'Order taking' }] })
  assert.deepEqual(codes(one), [])
  // A list has no level that helps a reader. That is one sentence, and not one for each capability.
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
  assert.deepEqual(codes(roots(...letters.map((x) => x + 'aaaa work'))), ['no-levels'])
})

test('all names the same is one finding for each kind, and not one for each capability', () => {
  const list = checkModel(roots(...Array(200).fill('Pricing')))
  assert.ok(list.length <= 3, list.map((f) => f.title).join(' / '))
  assert.equal(list[0].code, 'same-name-here')
  assert.equal(list[0].cases.length, 1)
})

test('a model without owners has no holes in its owners', () => {
  for (const [name, model] of samples) {
    const { sets: _, ...rest } = model
    const strip = ({ owner: __, children, ...c }) =>
      children ? { ...c, children: children.map(strip) } : c
    const list = checkModel({ ...rest, roots: rest.roots.map(strip) })
    assert.ok(!list.some((f) => /owner/.test(f.code)), name)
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
    const bad = list.filter((f) => /name|spelling/.test(f.code))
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

/** The invented bank with 3,073 capabilities, as a tired person keeps it in Excel. */
function untidy() {
  let i = 0
  const owners = ['Anna Berg', 'Jonas Holm', 'Priya Nair', 'Lucas Meyer']
  const visit = (n, owner) => {
    const at = i++
    const [first, last] = owner.split(' ')
    const said = [owner, owner, last + ', ' + first, owner.toLowerCase(), first[0] + '. ' + last][at % 5]
    return {
      id: n.id,
      name: n.name + (at % 17 ? '' : '  '),
      ...(at % 23 && { owner: said }),
      ...(n.children
        ? { children: n.children.map((c, k) => visit(c, n.children.length > 6 ? owners[k % 4] : owner)) }
        : {
            maturity: at % 29 ? n.maturity : at % 2 ? null : 'TBD',
            cost: at % 11 ? n.spend : n.spend * 1e6,
          }),
    }
  }
  const bank = samples.find(([n]) => n === 'universal-bank')[1]
  return {
    name: 'Untidy bank',
    measures: { cost: { label: 'Run cost', unit: 'EUR m' }, maturity: { type: 'number' } },
    roots: bank.roots.map((r) => visit(r, owners[0])),
  }
}

test('an untidy model of 3,073 capabilities: few findings, true numbers, and the fixes repair it', () => {
  let model = untidy()
  const total = (m) => createAtlas(m).leaves.reduce((a, l) => a + (l.data.cost ?? 0), 0)
  const list = checkModel(model)
  assert.deepEqual(
    list.map((f) => f.key),
    [
      'far-value:cost',
      'owner-names:owner',
      'no-owner:owner',
      'text-in-numbers:maturity',
      'no-value:maturity',
      'spaces',
      'long-name',
    ],
  )
  const bank = createAtlas(samples.find(([n]) => n === 'universal-bank')[1])
  const right = bank.leaves.reduce((a, l) => a + l.data.spend, 0)
  assert.match(
    list[0].why,
    new RegExp('and ' + right.toLocaleString('en-GB', { maximumFractionDigits: 2 })),
  )
  for (const key of ['far-value', 'owner-names', 'no-owner', 'text-in-numbers', 'spaces'])
    model = applyEdits(model, find(model, key).fixes[0].edits)
  assert.ok(Math.abs(total(model) - right) < 0.01)
  assert.deepEqual(codes(model), ['no-value:maturity', 'long-name'])
  assert.equal(new Set(createAtlas(model).leaves.map((l) => l.data.owner)).size, 4)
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

test('the sum of the parts says what it takes out of the total', () => {
  const model = {
    measures: { cost: { role: 'cost', unit: 'EUR m' } },
    roots: [
      {
        id: 'a',
        name: 'Sales',
        cost: 5,
        children: [
          { id: 'a1', name: 'Pricing', cost: 2 },
          { id: 'a2', name: 'Offers', cost: 1 },
        ],
      },
      { id: 'b', name: 'Service', cost: 2, children: [{ id: 'b1', name: 'Claims', cost: 5 }] },
    ],
  }
  const f = find(model, 'sum-differs')
  assert.equal(
    f.fixes[0].label,
    'Use the sum of the parts in all 2. The total goes from 7 EUR m to 8 EUR m',
  )
  assert.equal(
    f.cases[0].fixes[0].label,
    'Use the sum of its parts: 3 EUR m. The total goes from 7 EUR m to 5 EUR m',
  )
})

test('a text such as 1,250 becomes the number that fits the others', () => {
  const model = (values) => ({
    measures: { cost: { role: 'cost', type: 'number' } },
    roots: values.map((cost, i) => ({ id: 'c' + i, name: 'Part ' + 'ABCDEFG'[i], cost })),
  })
  const label = (values) => find(model(values), 'text-in-numbers').cases[0].fixes[0].label
  assert.equal(label(['1,250', 2, 3, 1.5]), 'Write 1.25')
  assert.equal(label(['0,250', 2000, 3000, 1500]), 'Write 0.25')
  assert.equal(label(['1,250', 2000, 3000, 1500]), 'Write 1,250')
})

test('a value outside the scale is no plan for a target', () => {
  const model = {
    measures: {
      maturity: { type: 'number', domain: [1, 5], role: 'maturity' },
      target: { type: 'number', domain: [1, 5], role: 'target' },
    },
    roots: [
      { id: 'a', name: 'Sales', maturity: 45, target: 4 },
      { id: 'b', name: 'Service', maturity: 4, target: 2 },
    ],
  }
  const f = find(model, 'target-below')
  assert.deepEqual(
    f.cases.map((c) => c.ids),
    [['b']],
  )
  assert.equal(find(model, 'outside-scale').count, 1)
})

test('a name on three levels, and equal names in equal names: each button works', () => {
  const tree = (n) => (typeof n === 'string' ? { name: n } : { name: n[0], children: n.slice(1).map(tree) })
  const part = ['Procurement', 'Buying', 'Buying', ['Suppliers', 'Rating']]
  for (const roots of [
    [['Procurement', ['Procurement', ['Procurement', 'Procurement', 'Tenders'], 'Contracts'], 'Tax']],
    [
      ['Finance', part, part, 'Tax'],
      ['Sales', part],
    ],
    [
      ['Tax', ['Tax', ['Tax']]],
      ['Care', ['Care', 'Care', 'Care']],
    ],
  ]) {
    const model = withIds({ roots: roots.map(tree) })
    const fixes = checkModel(model).flatMap((f) => [...f.fixes, ...f.cases.flatMap((c) => c.fixes)])
    assert.ok(fixes.length > 1)
    for (const f of fixes) {
      const next = createAtlas(applyEdits(model, f.edits))
      assert.equal(next.issues.length, 0, f.label)
    }
  }
  const model = withIds({
    roots: [tree(['Procurement', ['Procurement', 'Procurement', 'Contracts'], 'Tax']), tree('Care')],
  })
  const all = find(model, 'same-as-parent').fixes[0]
  assert.equal(all.label, 'Repair all 2')
  const next = createAtlas(applyEdits(model, all.edits))
  assert.deepEqual(next.nodes.map((n) => n.name).sort(), [
    'Care',
    'Contracts',
    'Procurement',
    'Procurement (general)',
    'Tax',
  ])
})

test('links in a circle: a small one has its names, and the large ones share one line', () => {
  const link = (text) => text.split(' ').map((l) => ({ from: 'c' + l[0], to: 'c' + l[1] }))
  const names = ['Sales', 'Booking', 'Tax', 'Care', 'Audit', 'Rent', 'Pay', 'Trade', 'Risk']
  const model = (text) => ({ ...roots(...names), links: link(text) })
  assert.equal(find(model('01 12 23 02 13 03'), 'circle'), undefined)
  const two = find(model('01 10 12'), 'circle')
  assert.equal(two.level, 'advice')
  assert.equal(two.title, 'The links go in a circle in 1 group of capabilities')
  assert.deepEqual(
    two.cases.map((c) => [c.name, c.note, c.ids]),
    [['Sales and Booking', 'Each of them needs the other', ['c0', 'c1']]],
  )
  // `from` supplies `to`, so `to` needs `from`.
  assert.equal(
    find(model('02 21 10'), 'circle').cases[0].note,
    'Sales needs Booking, Booking needs Tax and Tax needs Sales',
  )
  assert.equal(find(model('01 10 12 21'), 'circle').cases[0].note, 'Each of them needs the others')
  const many = find(model('01 10 23 34 45 56 62'), 'circle')
  assert.equal(many.count, 2)
  assert.deepEqual(
    many.cases.map((c) => c.name + ': ' + c.note),
    [
      'Sales and Booking: Each of them needs the other',
      '1 larger group: It has 5 capabilities. This is usual',
    ],
  )
  // A person who knows that it is correct does not see it again.
  assert.equal(
    checkModel(model('01 10'), { ignore: [checkKey(two, two.cases[0])] }).some((f) => f.code === 'circle'),
    false,
  )
  for (const [name, m] of samples) assert.ok((find(m, 'circle')?.cases.length ?? 0) < 6, name)
})

test('3,000 different owners do not stop the page', () => {
  const syllable = (i) => 'bdfgklmnrstv'[i % 12] + 'aeiou'[Math.floor(i / 12) % 5]
  const family = (i) => 'M' + syllable(i).slice(1) + syllable(Math.floor(i / 60)) + syllable(i % 60) + 'sen'
  const model = {
    roots: Array.from({ length: 3000 }, (_, i) => ({
      id: 'c' + i,
      name: 'Capability ' + i,
      owner: ['Anna', 'Bo', 'Carl', 'Dina', 'Emil'][i % 5] + ' ' + family(i),
    })),
  }
  model.roots[7].owner = model.roots[2].owner.toLowerCase()
  const start = performance.now()
  const found = find(model, 'owner-names')
  const time = performance.now() - start
  assert.ok(found.cases.some((c) => c.ids.includes('c7') && c.ids.includes('c2')))
  assert.ok(time < 4000, Math.round(time) + ' ms')
})

test('a repair of the tree keeps the total of each amount, also when a group has its own', () => {
  // These change a value, or take away what is there two times. Their texts say so.
  const count = new Set(['far-value', 'outlier', 'outside-scale', 'sum-differs', 'text-in-numbers', 'copy'])
  const planted = {
    measures: { cost: { role: 'cost', aggregate: 'sum' } },
    sets: { apps: { role: 'systems', items: [{ name: 'Mail', capabilities: ['f1'] }] } },
    roots: [
      {
        id: 'f',
        name: 'Finance',
        cost: 100,
        children: [
          { id: 'f1', name: 'Closing', cost: 44, children: [{ id: 'f11', name: 'Reporting', cost: 42 }] },
          { id: 'f2', name: 'Tax', children: [{ id: 'f21', name: 'Filing', cost: 5 }] },
          { id: 'f3', name: 'Treasury', children: [{ id: 'f31', name: 'Treasury', cost: 7 }] },
        ],
      },
      {
        id: 's',
        name: 'Sales',
        children: [
          { id: 's1', name: 'Pricing', cost: 3 },
          { id: 's2', name: 'SAP system', cost: 4 },
          { id: 's3', name: 'Mail', cost: 6 },
        ],
      },
    ],
  }
  let tried = 0
  for (const [name, model] of [['planted', planted], ...samples]) {
    const sums = [...createAtlas(model).full.measures.values()].filter((m) => m.aggregate === 'sum')
    const totals = (m) => sums.map((s) => Math.round((createAtlas(m).full.overall(s) ?? 0) * 1e6) / 1e6)
    const before = totals(model)
    for (const found of checkModel(model)) {
      if (count.has(found.code) || found.code === 'same-name-here') continue
      for (const fix of [...found.fixes, ...found.cases.slice(0, 5).flatMap((c) => c.fixes)]) {
        if (fix.edits.every((e) => e.do !== 'remove' && e.do !== 'merge' && e.do !== 'move')) continue
        tried++
        assert.deepEqual(totals(applyEdits(model, fix.edits)), before, name + ': ' + fix.label)
      }
    }
  }
  assert.ok(tried > 8, 'tried ' + tried)
  const sap = find(planted, 'not-a-capability').cases.find((c) => c.ids[0] === 's2').fixes[0]
  assert.match(sap.label, /take it out of the map\. Its Cost stays in Sales$/)
  assert.equal(applyEdits(planted, sap.edits).roots[1].cost, 13)
})

test('a correction of names and links changes the right item when a name is the id of another one', () => {
  const model = {
    ...roots('A', 'B', 'C'),
    sets: {
      systems: {
        items: [
          { id: 'first', name: 'sap', capabilities: ['c0'] },
          { id: 'SAP', name: 'ERP', capabilities: ['c1'] },
          { id: 'third', name: 'SAP', capabilities: ['c2', 'gone'] },
        ],
      },
    },
  }
  const items = (fix) =>
    change(model, ...fix.edits).sets.systems.items.map((i) => [i.name, String(i.capabilities)])
  const all = checkModel(model).flatMap((f) => f.cases.flatMap((c) => c.fixes))
  const fix = (label) => all.find((f) => label.test(f.label))
  // The first one and the third one are one system. ERP stays as it is.
  assert.deepEqual(items(fix(/^Make one of/)), [
    ['sap', 'c0,c2,gone'],
    ['ERP', 'c1'],
  ])
  assert.deepEqual(items(fix(/^Remove 1 link/)), [
    ['sap', 'c0'],
    ['ERP', 'c1'],
    ['SAP', 'c2'],
  ])
})
