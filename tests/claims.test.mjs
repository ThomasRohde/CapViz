import assert from 'node:assert/strict'
import test from 'node:test'
import { checkHeadline, headlines } from '../dist/answers.js'
import { draw, toSvg } from '../dist/capviz.js'

// No sentence says more than the data. Each model here is small, so that a person can work out the true answer.

const size = { width: 1200, height: 800 }
/** The headlines and the findings of a view, as text. */
const tell = (model, view, options) => {
  const scene = draw(model, view, { ...size, ...options })
  return { heads: headlines(scene).map((h) => h.text), finds: scene.findings.map((f) => f.text), scene }
}
const all = (t) => [...t.heads, ...t.finds].join('\n')
const measures = {
  mat: { label: 'Maturity', role: 'maturity', domain: [1, 5] },
  tgt: { label: 'Target', role: 'target', domain: [1, 5] },
  imp: { label: 'Importance', role: 'importance', domain: [1, 5] },
  cost: { label: 'Cost', role: 'cost', unit: 'EUR m' },
}

/**
 * November 2026. Four of six capabilities are below the target. The project for Pricing ended in May, Quotes and
 * Returns have one that still works, and Repairs never had one. So 2 can close, 1 has none, and 1 has none any more.
 */
const past = () => ({
  asOf: '2026-11-15',
  measures,
  roots: [
    {
      id: 'x',
      name: 'Sales',
      children: [
        { id: 'a', name: 'Pricing', mat: 2, tgt: 4, imp: 5, cost: 10 },
        { id: 'b', name: 'Quotes', mat: 2, tgt: 3, imp: 3, cost: 20 },
        { id: 'c', name: 'Orders', mat: 4, tgt: 4, imp: 4, cost: 30 },
      ],
    },
    {
      id: 'y',
      name: 'Service',
      children: [
        { id: 'd', name: 'Repairs', mat: 1, tgt: 4, imp: 5, cost: 15 },
        { id: 'e', name: 'Returns', mat: 3, tgt: 4, imp: 2, cost: 5 },
        { id: 'f', name: 'Advice', mat: 3, tgt: 3, imp: 1, cost: 20 },
      ],
    },
  ],
  links: [
    { from: 'a', to: 'b' },
    { from: 'd', to: 'e' },
    { from: 'a', to: 'c' },
  ],
  sets: {
    projects: {
      label: 'Projects',
      role: 'programmes',
      items: [
        {
          id: 'p1',
          name: 'New price list',
          start: '2026-01-10',
          end: '2026-05-31',
          capabilities: ['a', 'c'],
        },
        { id: 'p2', name: 'Quote tool', start: '2027-01-01', end: '2027-06-30', capabilities: ['b', 'c'] },
        { id: 'p3', name: 'Return desk', start: '2026-06-01', end: '2027-03-31', capabilities: ['e'] },
      ],
    },
  },
})

test('A project that has ended closes no gap, and its end is not next', () => {
  for (const drop of [false, true]) {
    const model = past()
    // Without a date of the model, it is the latest date in the data.
    if (drop) {
      delete model.asOf
      model.measures.seen = { label: 'Assessed', type: 'date' }
      model.roots[0].children[0].seen = '2026-11-15'
    }
    const arrivals = tell(model, 'arrivals')
    assert.match(arrivals.heads[0], /^The plan closes 2 of the 4 gaps to the target by June 2027/)
    assert.ok(arrivals.heads.includes('1 gap is still open after the last programme for it has ended'))
    assert.ok(arrivals.heads.includes('The next to reach its target is Returns, in March 2027'))
    assert.doesNotMatch(all(arrivals), /May 2026/)
    assert.ok(
      tell(model, 'ladders').heads.includes('A programme works on 2 of the 4 capabilities below target'),
    )
  }
})

test('"No project" is for no project at all, with one number in each view', () => {
  const eyes = tell(past(), 'eyes')
  assert.equal(eyes.heads[0], '1 of the 4 capabilities below target has no programme')
  assert.ok(eyes.heads.includes('1 capability is still below target after its last programme ended'))
  assert.match(
    eyes.finds[0],
    /^1 capability has a gap and no programme\. For 1 more, the last programme has ended\./,
  )
  const regatta = tell(past(), 'regatta')
  // Repairs has 3 of the 7 points: 2 + 1 + 3 + 1.
  assert.ok(
    regatta.heads.includes('1 of the 4 capabilities with a gap has no project: 43% of the full gap'),
  )
  assert.ok(regatta.heads.includes('1 capability is still below target after its last project ended'))
  assert.ok(regatta.finds.includes('No project moves Repairs, which has a gap.'), regatta.finds.join('\n'))
  // Pricing and Repairs stay: 5 of the 7 points.
  assert.match(regatta.finds[0], /71% of the gap stays open/)
  assert.match(
    tell(past(), 'arrivals').finds[0],
    /^1 capability has a gap and no programme\. It is Repairs/,
  )
})

test('Weakest links: a project that has ended needs no repair', () => {
  assert.doesNotMatch(all(tell(past(), 'chains', { params: { set: 'projects' } })), /New price list/)
})

/** A scale with four steps, as in a workbook with Low, Medium, High and Very high. */
const steps = () => ({
  measures: { ...measures, imp: { label: 'Importance', role: 'importance', domain: [1, 4] } },
  roots: [
    {
      id: 'x',
      name: 'Sales',
      children: [
        { id: 'a', name: 'Pricing', mat: 1, tgt: 4, imp: 4, cost: 10 },
        { id: 'b', name: 'Quotes', mat: 1, tgt: 4, imp: 3, cost: 20 },
        { id: 'c', name: 'Orders', mat: 1.5, tgt: 4, imp: 3, cost: 30 },
      ],
    },
    {
      id: 'y',
      name: 'Service',
      children: [
        { id: 'd', name: 'Repairs', mat: 1, tgt: 4, imp: 2 },
        { id: 'e', name: 'Returns', mat: 4, tgt: 4, imp: 1, cost: 5 },
        { id: 'f', name: 'Advice', tgt: 4, imp: 4, cost: 5 },
      ],
    },
  ],
  links: [{ from: 'a', to: 'b' }],
})

test('"Important" has one border in all sentences: the two highest of four steps', () => {
  // Pricing, Quotes and Orders are far below the target. Advice is important too, but it has no maturity and no gap.
  const wordmap = tell(steps(), 'wordmap')
  assert.match(wordmap.heads[0], /^3 .*important/)
  assert.match(wordmap.finds.join('\n'), /3 capabilities are important and far from the target/)
  assert.ok(
    tell(steps(), 'jigsaw').heads.includes(
      'All 4 capabilities with an importance of 3 or more are not complete',
    ),
    tell(steps(), 'jigsaw').heads.join('\n'),
  )
  assert.match(all(tell(steps(), 'stadium')), /3 of the 5 capabilities with a known need are important and/)
  assert.match(
    all(tell(steps(), 'stadium')),
    /3 of the 5 capabilities with a known need have an importance of 3/,
  )
  // One without a maturity is not in the total.
  const fortress = tell(steps(), 'fortress', { params: { limit: 1.2 } })
  assert.equal(
    fortress.heads[0],
    '2 important capabilities have a maturity below 1.2, and both are in Sales',
  )
  const [{ proof }] = headlines(fortress.scene)
  assert.match(proof.how, /4 of 6 capabilities have that\. 1 of these has no maturity\./)
})

test('An owner that comes from the group is not an owner that somebody gave', () => {
  const model = steps()
  const unit = (id, name, ...capabilities) => ({ id, name, capabilities })
  // Ann has the domain Service, so nobody wrote her name at the three capabilities in it.
  const owners = (...items) => ({ ...model, sets: { owners: { label: 'Owners', role: 'units', items } } })
  const given = owners(unit('ann', 'Ann', 'y', 'c'), unit('bob', 'Bob', 'a', 'b'))
  const said = all(tell(given, 'jugglers')) + all(tell(given, 'patchwork'))
  assert.match(said, /3 (of 6 capabilities )?take the one of their group/)
  assert.match(said, /Each of the 6 capabilities has one owner\. 3 of them take the one of their group\./)
  const full = owners(unit('ann', 'Ann', 'c', 'd', 'e', 'f'), unit('bob', 'Bob', 'a', 'b'))
  assert.doesNotMatch(all(tell(full, 'jugglers')) + all(tell(full, 'patchwork')), /group/)
})

/** Four domains with five capabilities, and 40% of the values are missing. */
const holes = () => {
  const _ = undefined
  // Domain, maturity, target, importance, cost.
  const rows = [
    ...[
      [1, _, 4, _, 10],
      [2, 2, _, 2, _],
      [3, 3, 4, _, _],
      [4, _, 4, 4, 40],
      [1, 1, _, 5, 50],
    ],
    ...[
      [2, _, 4, _, 60],
      [3, 3, _, 2, _],
      [4, 4, 4, _, _],
      [1, _, 4, 4, 90],
      [2, 2, _, 5, 100],
    ],
    ...[
      [3, _, 4, _, 110],
      [4, 4, _, 2, _],
      [1, 1, 4, _, _],
      [2, _, 4, 4, 140],
      [3, 3, _, 5, 150],
    ],
    ...[
      [4, _, 4, _, 160],
      [1, 1, _, 2, _],
      [2, 2, 4, _, _],
      [3, _, 4, 4, 190],
      [4, 4, _, 5, 200],
    ],
  ]
  const roots = [1, 2, 3, 4].map((d) => ({ id: `d${d}`, name: `D${d}`, children: [] }))
  rows.forEach(([d, mat, tgt, imp, cost], i) =>
    roots[d - 1].children.push({ id: `c${i + 1}`, name: `Cap ${i + 1}`, mat, tgt, imp, cost }),
  )
  return JSON.parse(JSON.stringify({ measures, roots }))
}

test('A missing amount is not zero, and a missing value is not a no', () => {
  // The importance of 2, 7, 12 and 17 is the lowest, and none of them has a cost.
  const autumn = tell(holes(), 'autumn')
  assert.equal(
    autumn.heads[0],
    'The 4 capabilities that matter least have no cost, so nobody knows what they cost',
  )
  assert.doesNotMatch(all(autumn) + toSvg(autumn.scene), /(^|\D)0( EUR m)?( or 0)?% ?of/)
  // Cap 13 and Cap 18 are 3 and 2 points below the target, and their importance is not known.
  assert.doesNotMatch(all(tell(holes(), 'wordmap')), /no important/i)
  const spread = tell(holes(), 'spread')
  assert.equal(spread.heads[0], 'No domain is known to have differences in maturity inside')
  assert.ok(
    tell(holes(), 'sealevel').heads.includes(
      'In 3 of 4 domains, no capability is known to have a maturity above 3',
    ),
  )
  assert.match(all(tell(holes(), 'map')), /The lowest known maturity is 1: Cap 5, Cap 13 and Cap 17\./)
  // Nobody knows the value of these gaps, so they all give as much as they ask for.
  assert.doesNotMatch(all(tell(holes(), 'orchard')), /% of the value/)
})

test('Programmes in one quarter are at the same time only when one day has all of them', () => {
  const model = past()
  const item = (id, start, end) => ({ id, name: id, start, end, capabilities: ['a', 'd'] })
  const loom = (...items) => all(tell({ ...model, sets: { p: { role: 'programmes', items } } }, 'loom'))
  // One ends on 10 November, and another one starts on 20 November. The fourth makes the plan longer.
  const rest = [item('Two', '2027-10-01', '2027-12-31'), { ...item('Long', '2027-01-01', '2027-02-01') }]
  const apart = loom(
    item('One', '2027-10-01', '2027-11-10'),
    item('Three', '2027-11-20', '2027-12-31'),
    ...rest,
  )
  assert.match(apart, /3 programmes change \w+ and \w+ in one quarter|in the same quarter/)
  assert.doesNotMatch(apart, /at the same time/)
  const same = loom(
    item('One', '2027-10-01', '2027-11-25'),
    item('Three', '2027-11-20', '2027-12-31'),
    ...rest,
  )
  assert.match(same, /at the same time, in Q4 2027/)
})

test('The check knows what an owner has, and says the right number', () => {
  const unit = (id, name, ...capabilities) => ({ id, name, capabilities })
  const items = [unit('ann', 'Ann Berg', 'c', 'd', 'e', 'f'), unit('bob', 'Bob Dahl', 'a', 'b')]
  const scene = draw(
    { ...steps(), sets: { o: { label: 'Owners', role: 'units', items } } },
    'jugglers',
    size,
  )
  const verdict = (text) => checkHeadline(text, scene).verdict
  const why = (text) =>
    checkHeadline(text, scene)
      .claims.map((c) => c.because)
      .join(' ')
  for (const text of [
    'Ann Berg owns more capabilities than anyone else',
    'Ann Berg has the most capabilities',
    'Bob Dahl has the fewest capabilities',
    'Ann Berg owns more capabilities than Bob Dahl',
    // 30 + 5 + 5 of 70.
    'Ann Berg has 57% of the cost',
  ])
    assert.equal(verdict(text), 'true', text)
  for (const text of [
    'Bob Dahl owns more capabilities than anyone else',
    'Bob Dahl has the most capabilities',
    'Ann Berg has the fewest capabilities',
    'Ann Berg has 20% of the cost',
  ])
    assert.equal(verdict(text), 'false', text)
  assert.match(why('Ann Berg has 20% of the cost'), /57%/)
  // The mean says how many have no value.
  assert.match(why('The mean maturity is 1.7'), /mean maturity is 1\.7\. 1 of 6 has no maturity/)
})

test('The check knows a part that two owners share: all of it, or an equal part', () => {
  const unit = (id, name, ...capabilities) => ({ id, name, capabilities })
  const items = [unit('ann', 'Ann Berg', 'c', 'd', 'e', 'f'), unit('bob', 'Bob Dahl', 'a', 'b', 'c')]
  const scene = draw(
    { ...steps(), sets: { o: { label: 'Owners', role: 'units', items } } },
    'jugglers',
    size,
  )
  const verdict = (text) => checkHeadline(text, scene).verdict
  // Orders costs 30 of 70. Ann has 40 in full, and 25 with half of it.
  assert.equal(verdict('Ann Berg has 57% of the cost'), 'true')
  assert.equal(verdict('Ann Berg has 36% of the cost'), 'true')
  assert.equal(verdict('Ann Berg has 45% of the cost'), 'unknown')
  assert.equal(verdict('Ann Berg has 20% of the cost'), 'false')
})

test('A sentence is not true because CapViz wrote it', () => {
  const scene = draw(steps(), 'wordmap', size)
  // The data says that 1 of the 5 with both values is at the target.
  const text = 'All 6 capabilities are below their target'
  scene.findings.push({ text, nodes: [] })
  const { verdict, claims } = checkHeadline(text, scene)
  assert.notEqual(verdict, 'true')
  assert.doesNotMatch(claims.map((c) => c.because).join(' '), /says the same/)
})
