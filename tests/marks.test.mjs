import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, draw, fromArchimate, fromTable, parseTable, toSvg } from '../dist/capviz.js'

const sheet = `Domain	Capability	Maturity	Pain points	Risks	Projects	Objectives	Countries	Comment
Sales	Pricing	3	Late data; High cost	Data leak	New CRM	Grow; Save	DK; SE	Ask Ann; not Bo
Sales	Offers	2	Late data			Save	DK
Work	Payments	2	Late data; Old system	Fraud; Outage; Data leak	Payment hub	Grow; Save; Trust	SE
Work	Archive	4					SE	Ask Ann; not Bo
Work	Reports	1		Outage`
const atlas = createAtlas(fromTable(parseTable(sheet)))
const map = (model, marks, options) => draw(model, 'map', { params: marks ? { marks } : {}, ...options })
/** The texts of the picture, in their order. The legend is the last part. */
const texts = (scene) => [...toSvg(scene).matchAll(/<text[^>]*>(?:<tspan[^>]*>)?([^<]*)/g)].map((m) => m[1])
const says = (scene) => scene.findings.map((f) => f.text)

test('columns with pain points, risks and objectives become sets', () => {
  const sets = [...atlas.sets.values()].map((s) => [s.label, s.role, s.items.length])
  assert.deepEqual(sets, [
    ['Pain points', 'issues', 3],
    ['Risks', 'risks', 3],
    ['Projects', 'programmes', 2],
    ['Objectives', 'goals', 3],
    // CapViz does not know this name, but a cell has two names, and each name comes back.
    ['Countries', undefined, 2],
  ])
  assert.equal(atlas.measures.get('Comment').type, 'category', 'a remark stays a text')
})

test('a column with a grade for each capability is not a list', () => {
  const graded = createAtlas(
    fromTable(parseTable('Capability,Risks,Policy\nA,High,yes\nB,Low,no\nC,High,yes')),
  )
  assert.equal(graded.sets.size, 0)
  assert.deepEqual([...graded.measures.keys()], ['Risks', 'Policy'])
})

test('the map shows all kinds at once, and counts them', () => {
  const scene = map(atlas)
  assert.equal(scene.values.marks, 'all', 'pain points are there without a choice')
  const all = says(scene)
  assert.equal(
    all[1],
    '4 of 5 capabilities have a mark. Payments has the most: 2 pain points, 3 risks, 1 project and 3 objectives.',
  )
  assert.equal(
    all[2],
    '2 of 5 capabilities have a pain point or a risk, but no project: Offers and Reports.',
  )
  const labels = texts(scene)
  for (const label of ['Pain points (3)', 'Risks (3)', 'Projects (2)', 'Objectives (3)'])
    assert.ok(labels.includes(label), label)
  assert.ok(!labels.some((l) => /Countries/.test(l)))
})

test('one kind has a number for each thing, and the legend has the names', () => {
  const scene = map(atlas, 'objectives')
  assert.ok(
    says(scene).includes(
      '3 of 5 capabilities serve an objective. Payments serves all 3 objectives, more than any other.',
    ),
  )
  assert.ok(says(scene).includes('Save is on 3 capabilities, more than any other objective.'))
  const labels = texts(scene)
  assert.deepEqual(labels.slice(labels.indexOf('Objectives:')), [
    'Objectives:',
    '1',
    'Grow',
    '2',
    'Save',
    '3',
    'Trust',
  ])
  assert.ok(!texts(map(atlas, 'none')).includes('Grow'))
})

test('a model without lists has no choice of marks, and one with goals starts without marks', () => {
  assert.deepEqual(
    map({
      roots: [
        { id: 'A', name: 'A' },
        { id: 'B', name: 'B' },
      ],
    }).values,
    {},
  )
  const goals = {
    roots: [
      { id: 'A', name: 'A' },
      { id: 'B', name: 'B' },
    ],
    sets: { goals: { items: [{ name: 'Grow', capabilities: ['A'] }] } },
  }
  assert.equal(map(goals).values.marks, 'none')
  assert.equal(says(map(goals, 'goals'))[1], '1 of 2 capabilities serves a goal.')
})

test('a thing on no capability is in a sentence', () => {
  const model = {
    roots: [
      { id: 'A', name: 'A' },
      { id: 'B', name: 'B' },
    ],
    sets: {
      risks: {
        items: [
          { name: 'Fraud', capabilities: ['A'] },
          { name: 'New law', capabilities: [] },
        ],
      },
    },
  }
  assert.ok(says(map(model)).includes('1 risk is on no capability: New law.'))
})

test('in a large model, a pain point without a project counts at the lowest level', () => {
  const bank = JSON.parse(readFileSync('models/universal-bank.json', 'utf8'))
  const full = createAtlas(bank)
  const leaves = full.leaves.map((l) => l.id)
  const busy = new Set([...full.sets.get('programmes').items].flatMap((i) => i.nodes.map((n) => n.id)))
  // One half has a project, and the other half has none.
  const chosen = [
    ...leaves.filter((id) => busy.has(id)).slice(0, 40),
    ...leaves.filter((id) => !busy.has(id)).slice(0, 40),
  ]
  bank.sets.issues = {
    role: 'issues',
    label: 'Pain points',
    items: [{ name: 'Late data', capabilities: chosen }],
  }
  const model = createAtlas(bank)
  const open = new Set(chosen.filter((id) => !busy.has(id)))
  const part = full.nodes.filter((n) => n.depth === 2 && n.leaves.some((l) => open.has(l.id)))
  const small = says(map(model, 'issues', { width: 1200, height: 800 }))
  assert.ok(
    small.some((t) =>
      t.startsWith(
        `In ${part.length} of the 90 capabilities at level 2, a part with a pain point has no change programme: `,
      ),
    ),
    small.join('\n'),
  )
  const wall = map(model, 'issues', { width: 4494, height: 3179 })
  assert.ok(
    says(wall).some((t) =>
      t.startsWith('80 of the 2,230 capabilities at the lowest level have a pain point.'),
    ),
  )
  assert.ok(
    says(wall).some((t) =>
      t.startsWith(
        '40 of the 2,230 capabilities at the lowest level have a pain point, but no change programme: ',
      ),
    ),
  )
  // Each capability with a mark has the number of the thing, and the legend has it one time more.
  assert.equal(toSvg(wall).match(/<rect[^>]*fill="#C2410C"/g).length, 81)
})

test('goals, assessments and principles of an ArchiMate file become sets', async () => {
  const element = (id, type, name) =>
    `<element identifier="${id}" xsi:type="${type}"><name>${name}</name></element>`
  const relation = (id, type, from, to) =>
    `<relationship identifier="${id}" source="${from}" target="${to}" xsi:type="${type}"/>`
  const xml = `<?xml version="1.0"?><model xmlns="http://www.opengroup.org/xsd/archimate/3.0/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" identifier="m"><name>Shop</name><elements>${[
    element('a', 'Capability', 'Pricing'),
    element('b', 'Capability', 'Payments'),
    element('g', 'Goal', 'Grow'),
    element('s', 'Assessment', 'Late data'),
    element('p', 'Principle', 'Buy before build'),
  ].join('')}</elements><relationships>${[
    relation('1', 'Realization', 'a', 'g'),
    relation('2', 'Association', 's', 'b'),
    relation('3', 'Influence', 'p', 'a'),
  ].join('')}</relationships></model>`
  const model = await fromArchimate(new TextEncoder().encode(xml))
  const sets = [...createAtlas(model).sets.values()].map((s) => [
    s.role,
    s.items[0].name,
    s.items[0].nodes[0].name,
  ])
  assert.deepEqual(sets, [
    ['goals', 'Grow', 'Pricing'],
    ['issues', 'Late data', 'Payments'],
    ['policies', 'Buy before build', 'Pricing'],
  ])
})

test('the map can show the gap to the target', () => {
  const rows = 'Domain,Capability,Maturity,Target\nX,A,2,4\nX,B,3,3\nY,C,4,3.5\nY,D,,3\nY,E,5,\nY,F,1,'
  const model = createAtlas(fromTable(parseTable(rows)))
  assert.equal(map(model).values.shows, 'value')
  const scene = draw(model, 'map', { params: { shows: 'gap' } })
  assert.deepEqual(says(scene).slice(1), [
    'The largest gap to the target is 2: A.',
    '2 of the 3 capabilities with a value are at the target or above it.',
  ])
  const shown = texts(scene)
  // The legend tells which end is bad, and which value is missing.
  const legend = ['Gap: target minus maturity', '0 (at the target or above)', '2 (far below)']
  for (const text of ['2', '0', '-0.5', ...legend, 'No target (2)', 'No maturity (1)'])
    assert.ok(shown.includes(text), text)
  // A group can have both values, but in two parts. Then no value is missing, and there is still no gap.
  const apart = 'Domain,Capability,Maturity,Target\nX,A,2,\nX,B,,4\nY,C,2,4\nZ,D,3,\nV,E,,3'
  const groups = createAtlas(fromTable(parseTable(apart))).with({ level: 1 })
  const words = texts(draw(groups, 'map', { params: { shows: 'gap' } }))
  for (const text of ['No part with both values (1)', 'No target (1)', 'No maturity (1)'])
    assert.ok(words.includes(text), text)
  // A cost has no target, so the map does not offer the choice.
  const cost = fromTable(parseTable('Capability,Cost,Target\nA,2,4\nB,3,4'))
  assert.ok(!('shows' in map(cost).values))
})

test('the gap of a group comes from its parts with a value and a target', () => {
  const rows = [
    'Domain\tGroup\tCapability\tMaturity\tTarget',
    'Cards\tIssue\tNew card\t2\t2\nCards\tIssue\tStop card\t5\t',
    'Loans\tLend\tCheck\t2\t2\nLoans\tLend\tPay out\t4\t4\nLoans\tLend\tCollect\t1\t',
    'Pay\tSend\tAbroad\t3\t4\nPay\tSend\tAt home\t3\t3\nPay\tReceive\tCash\t\t5',
  ]
  const model = createAtlas(fromTable(parseTable(rows.join('\n'))))
  const bank = createAtlas(JSON.parse(readFileSync('models/universal-bank.json', 'utf8')))
  const gap = (level) => says(draw(model.with({ level }), 'map', { params: { shows: 'gap' } })).join(' ')
  assert.match(
    gap(1),
    /the largest gap to the target is 0\.5: Pay\. 2 of the 3 capabilities at level 1 are at/,
  )
  assert.match(gap(2), /the largest gap to the target is 0\.5: Send\./)
  assert.match(gap(3), /largest gap to the target is 1: Abroad\./)
  // With all values, it is the same as the difference of the two means.
  const [now, goal] = ['maturity', 'target'].map((id) => bank.measures.get(id))
  for (const level of [1, 2, 3]) {
    const a = bank.with({ level })
    for (const l of a.leaves)
      assert.ok(Math.abs(a.gap(now, goal, l) - (a.number(goal, l) - a.number(now, l))) < 1e-9)
  }
  // One target for a full group is the target of each part of it.
  const above = createAtlas({
    measures: { maturity: {}, target: {} },
    roots: [
      {
        id: 'g',
        name: 'G',
        target: 4,
        children: [
          { id: 'a', name: 'a', maturity: 1 },
          { id: 'b', name: 'b', maturity: 2 },
          { id: 'c', name: 'c' },
        ],
      },
      { id: 'h', name: 'H' },
    ],
  })
  const [m, t] = ['maturity', 'target'].map((id) => above.measures.get(id))
  assert.deepEqual(
    [above, above.with({ level: 1 })].flatMap((a) => a.leaves.map((l) => a.gap(m, t, l))),
    [3, 2, undefined, undefined, 2.5, undefined],
  )
})

test('a sign without a number means one, also when the row has no room', () => {
  const things = (kind, n) => Array.from({ length: n }, (_, i) => `${kind} ${i + 1}`).join('; ')
  const rows = ['Domain\tCapability\tPain points\tRisks\tProjects\tPolicies\tGoals']
  for (let d = 1; d <= 6; d++)
    for (let i = 1; i <= 6; i++)
      rows.push(
        [
          `Domain ${d}`,
          `Work ${d}.${i}`,
          ...[14, 12, 11, 13, 12].map((n, k) => things('ABCDE'[k], n)),
        ].join('\t'),
      )
  const crowd = createAtlas(fromTable(parseTable(rows.join('\n'))))
  const all = texts(map(crowd, 'all', { width: 900, height: 700 }))
  // Each box still counts all of its 62 marks.
  const row = all.slice(all.indexOf('Work 1.1') + 1, all.indexOf('Work 1.2'))
  assert.equal(
    row.reduce((a, t) => a + Number(t), 0),
    62,
    row.join(),
  )
  assert.ok(row.some((t) => /^\+\d+$/.test(t)))
  assert.ok(all.includes('More marks, without room here'))
  assert.ok(!texts(map(crowd, 'all', { width: 2400, height: 1400 })).some((t) => /^\+/.test(t)))
})

test('two things on the same number of capabilities are both the first', () => {
  const said = (cells) => {
    const rows = cells.map((c, i) => `Work ${i}\t${c}`).join('\n')
    return says(map(createAtlas(fromTable(parseTable('Capability\tRisks\n' + rows))), 'risks')).join('\n')
  }
  assert.match(
    said(['Fraud; Leak', 'Fraud; Leak', 'Fire']),
    /^Fraud and Leak are each on 2 capabilities, more than any other risk\.$/m,
  )
  assert.match(
    said(['Fraud; Leak', 'Fraud', 'Fire']),
    /^Fraud is on 2 capabilities, more than any other risk\.$/m,
  )
  // When all are equal, none of them is the first.
  assert.doesNotMatch(said(['Fraud; Leak', 'Fraud; Leak']), /more than any other/)
})

test('names that differ only in capitals and spaces are one name', () => {
  const rows =
    'Domain\tCapability\tPain points\nA\tOne\tlate data; High cost\nA\tTwo\tLate data; High cost; late  data\nB\tThree\tLate data '
  const model = fromTable(parseTable(rows))
  const [set] = Object.values(model.sets)
  assert.deepEqual(
    set.items.map((i) => [i.name, i.capabilities.length]),
    [
      ['Late data', 3],
      ['High cost', 2],
    ],
  )
  assert.deepEqual(
    createAtlas(model).issues.map((i) => i.message),
    [
      'Pain points: CapViz reads "late data" as "Late data" and 1 more like it. Only the capitals or the spaces are different',
    ],
  )
  assert.match(
    says(map(createAtlas(model))).join(' '),
    /Late data is on 3 capabilities, more than any other pain point\./,
  )
  const same = 'Capability\tRisks\nOne\tFraud; Outage\nTwo\tFraud'
  assert.equal(fromTable(parseTable(same)).issues, undefined)
})
