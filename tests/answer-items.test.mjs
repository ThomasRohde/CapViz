import test from 'node:test'
import assert from 'node:assert/strict'
import { ask, checkHeadline, notUsed, pictureOf, reviewDeck } from '../dist/answers.js'
import { createAtlas, draw } from '../dist/capviz.js'

// The lists of an airport, small enough to work out each answer by hand. One system, one risk and one objective have no
// capability, and one system has no date.
const c = (id, name, Maturity, Cost, Boss) => ({ id, name, Maturity, Cost, 'Accountable person': Boss })
const input = {
  name: 'Airport',
  asOf: '2026-12-26',
  measures: { Cost: { label: 'Run cost', unit: 'EUR m', role: 'cost', aggregate: 'sum' } },
  roots: [
    {
      id: 'A',
      name: 'Airside',
      children: [c('a1', 'Runway care', 2, 10, 'Ida Holm'), c('a2', 'Stand planning', 4, 20, 'Ida Holm')],
    },
    {
      id: 'B',
      name: 'Baggage',
      children: [c('b1', 'Sorting', 3, 30, 'Per Lind'), c('b2', 'Tracing', 1, 40, 'Per Lind')],
    },
    { id: 'C', name: 'Third-party risk', children: [c('c1', 'Supplier checks', 5, 5, 'Eva Kjær')] },
    { id: 'D', name: 'Digital', children: [c('d1', 'Service desk', 2, 50, 'Eva Kjær')] },
  ],
  sets: {
    applications: {
      label: 'Applications',
      role: 'systems',
      items: [
        {
          name: 'BagTrace',
          Vendor: 'Norrland',
          state: 'Invest',
          end: '2030-12-31',
          capabilities: ['b1', 'b2'],
        },
        {
          name: 'SortMaster',
          Vendor: 'Pellucid',
          state: 'Eliminate',
          end: '2026-12-10',
          capabilities: ['b1'],
        },
        { name: 'ChargeCalc', Vendor: 'Norrland', state: 'Migrate', capabilities: ['c1'] },
        {
          name: 'Old Fax Gateway',
          Vendor: 'In-house',
          state: 'Eliminate',
          end: '2024-12-31',
          capabilities: [],
        },
      ],
    },
    projects: {
      label: 'Projects',
      role: 'programmes',
      items: [
        {
          name: 'New baggage hall',
          Sponsor: 'Oskar Dam',
          start: '2025-03-01',
          end: '2028-05-31',
          capabilities: ['b1'],
        },
        {
          name: 'Winter ready',
          Sponsor: 'Ida Holm',
          start: '2025-05-01',
          end: '2026-12-10',
          capabilities: ['a1'],
        },
        {
          name: 'Clear signs',
          Sponsor: 'Ida Holm',
          start: '2026-12-26',
          end: '2026-12',
          capabilities: ['a2'],
        },
        {
          name: 'Cyber lift',
          Sponsor: 'Eva Kjær',
          start: '2026-12-27',
          end: '2027-05-31',
          capabilities: ['d1'],
        },
      ],
    },
    risks: {
      label: 'Risks',
      items: [
        { name: 'Ransomware attack', Category: 'Security', Severity: 'High', capabilities: ['d1', 'c1'] },
        { name: 'Sorter breakdown', Category: 'Operations', Severity: 'High', capabilities: ['b1'] },
        { name: 'Bird strike', Category: 'Operations', Severity: 'Low', capabilities: ['a1'] },
        { name: 'Pandemic', Category: 'Security', Severity: 'Low', capabilities: [] },
      ],
    },
    objectives: {
      label: 'Objectives',
      role: 'goals',
      items: [
        {
          name: 'No bag left behind',
          Owner: 'Per Lind',
          Measure: 'Bags lost per 1,000',
          capabilities: ['b2'],
        },
        {
          name: 'Be a good neighbour',
          Owner: 'Ida Holm',
          Measure: 'Complaints in a year',
          capabilities: [],
        },
      ],
    },
  },
}
const atlas = createAtlas(input)
const says = (question, on = atlas) => ask(question, on).fact?.text

test('a question for a column of a list gets the value of this item', () => {
  for (const [question, answer] of [
    ['Who sponsors the New baggage hall?', 'The sponsor of New baggage hall is Oskar Dam'],
    [
      'Who sponsors the baggage hall project and when is it done?',
      'The sponsor of New baggage hall is Oskar Dam, and it ends on 31 May 2028',
    ],
    ['Which vendor makes BagTrace?', 'The vendor of BagTrace is Norrland'],
    ['Who makes BagTrace?', 'The vendor of BagTrace is Norrland'],
    ['Which vendor is behind BagTrace?', 'The vendor of BagTrace is Norrland'],
    [
      'Which projects does Ida Holm sponsor?',
      'Ida Holm is the sponsor of 2 of the 4 projects: Winter ready and Clear signs',
    ],
    ['When did Winter ready start?', 'Winter ready started on 1 May 2025'],
    ['What is the severity of Ransomware attack?', 'The severity of Ransomware attack is High'],
    ['Who owns the objective No bag left behind?', 'The owner of No bag left behind is Per Lind'],
    ['When does the support of BagTrace end?', 'BagTrace has its end of support on 31 December 2030'],
    // It is in no capability, and it is in the list.
    ['What is the state of Old Fax Gateway?', 'The state of Old Fax Gateway is Eliminate'],
  ])
    assert.equal(says(question), answer)
  // `Severity` is a column here, and no wrong spelling of the category `Security`.
  assert.equal(
    says('Which risks have a high severity?'),
    '2 of the 4 risks have severity High: Ransomware attack and Sorter breakdown',
  )
})

test('a list counts all that is in it, also what has no capability', () => {
  assert.equal(
    says('How many applications do we have?'),
    'The model has 4 applications: BagTrace, SortMaster, ChargeCalc and Old Fax Gateway',
  )
  assert.match(
    ask('How many applications do we have?', atlas).fact.proof.how,
    /1 of them has no capability/,
  )
  assert.match(says('How many objectives do we have?'), /^The model has 2 objectives/)
})

test('what is over, what runs and what starts later goes to the day of the data', () => {
  for (const [question, answer] of [
    ['Which projects are finished already?', '1 of the 4 projects ended by 26 December 2026: Winter ready'],
    ['Which projects have ended?', '1 of the 4 projects ended by 26 December 2026: Winter ready'],
    // A project that starts today has started, and one that ends in December runs to its last day.
    [
      'Which projects have started?',
      '3 of the 4 projects started by 26 December 2026: New baggage hall, Winter ready and Clear signs',
    ],
    ['Which projects have not started?', '1 of the 4 projects starts after 26 December 2026: Cyber lift'],
    [
      'Which projects are running now?',
      '2 of the 4 projects run on 26 December 2026: Clear signs and New baggage hall',
    ],
    [
      'Which systems are already out of support?',
      '2 of the 3 applications with a date have their end of support by 26 December 2026: Old Fax Gateway and SortMaster',
    ],
    [
      'Which projects end before 11 December 2026?',
      '1 of the 4 projects ended before 11 December 2026: Winter ready',
    ],
    [
      'Which projects end after the 1st of June 2027?',
      '1 of the 4 projects ends after 1 June 2027: New baggage hall',
    ],
  ])
    assert.equal(says(question), answer)
  // On the day of its end, a project is over and does not run any more. A month is its last day.
  const later = createAtlas({ ...input, asOf: '2026-12' })
  assert.equal(
    says('Which projects have ended?', later),
    '2 of the 4 projects ended by 31 December 2026: Winter ready and Clear signs',
  )
  assert.equal(
    says('Which projects are running now?', later),
    '2 of the 4 projects run on 31 December 2026: Cyber lift and New baggage hall',
  )
  // Without a date of the data, nobody can say what is over.
  const { asOf: _, ...undated } = input
  const { fact, lacks } = ask('Which projects are finished already?', createAtlas(undated))
  assert.equal(fact, undefined)
  assert.match(lacks, /does not say from which date it is, so CapViz cannot read “are finished already”/)
})

test('a word that nobody read stands beside the list of a name', () => {
  const { where, lacks } = ask('Should we keep BagTrace?', atlas)
  assert.match(where, /BagTrace/)
  assert.match(lacks, /No answer uses “Should/)
  const open = structuredClone(input)
  for (const p of open.sets.projects.items) delete p.end
  assert.match(
    ask('Which projects are finished?', createAtlas(open)).lacks,
    /^The list Projects has no date for the end, so CapViz cannot read “are finished”/,
  )
})

test('the second and the third one have their place, and the ones before them', () => {
  assert.equal(
    says('What is the third most expensive domain?'),
    'Airside has the third highest run cost of the 4 domains: 30 EUR m, behind Baggage with 70 EUR m and Digital with 50 EUR m',
  )
  assert.equal(
    says('Which domain has the 2nd lowest cost?'),
    'Airside has the second lowest run cost of the 4 domains: 30 EUR m, behind Third-party risk with 5 EUR m',
  )
  assert.match(ask('Which domain has the seventh highest cost?', atlas).lacks, /“seventh highest”/)
  // The name of a domain stays a name.
  assert.match(says('What does Third-party risk cost?'), /^Third-party risk has 5 EUR m/)
})

test('a word for its list tells which capabilities a question wants', () => {
  const ids = (question) => ask(question, atlas).where
  assert.match(ids('Which capabilities have the risk Ransomware attack?'), /Ransomware attack/)
  assert.match(ids('Which capabilities support the objective No bag left behind?'), /No bag left behind/)
  assert.match(
    ids('Which weak capabilities have the risk Ransomware attack?'),
    /aturity.*Ransomware attack/,
  )
})

test('a column with the names of the owners answers who, as a list of owners does', () => {
  for (const [question, answer] of [
    ['Who looks after the runway?', 'The owner of Runway care is Ida Holm'],
    ['Who owns Baggage?', 'The owner of all 2 capabilities in Baggage is Per Lind'],
    ['Who has the most cost?', 'Per Lind has the highest run cost of the 3 owners: 70 EUR m'],
    ['Who owns the least cost?', 'Ida Holm has the lowest run cost of the 3 owners: 30 EUR m'],
  ])
    assert.equal(says(question), answer)
  assert.equal(pictureOf(atlas, ask('Who owns Baggage?', atlas).fact.look).scene.width > 0, true)
})

test('a column with more than 12 owners still tells who owns what', () => {
  // The names of 26 persons, one for each capability, and Ann01 has the first two.
  const many = (label, name) =>
    createAtlas({
      name: 'Large',
      roots: ['Sales', 'Payments'].map((domain, d) => ({
        name: domain,
        children: Array.from({ length: 13 }, (_, i) => ({
          name: `${domain} step ${'ABCDEFGHIJKLM'[i]}`,
          Maturity: 1 + (i % 5),
          [label]: name(Math.max(1, d * 13 + i)),
        })),
      })),
    })
  const person = (i) => `Ann${String(i).padStart(2, '0')} Holm`
  const large = many('Owner', person)
  assert.equal(large.measures.get('Owner').type, 'text')
  for (const [question, answer] of [
    ['Who owns Payments step C?', 'The owner of Payments step C is Ann15 Holm'],
    ['Which owner has the most capabilities?', 'Ann01 Holm has the most capabilities of the 25 owners: 2'],
    ['How many owners do we have?', 'The model has 25 owners'],
  ]) {
    const { fact } = ask(question, large)
    assert.equal(fact?.text, answer)
    assert.ok(pictureOf(large, fact.look).scene.width > 0)
  }
  // Notes about an owner, and sentences, are no names.
  for (const notes of [
    many('Owner notes', person),
    many('Owner', (i) => `${person(i)} is new. Ask the head of sales first.`),
  ]) {
    const question = 'Which owner has the most capabilities?'
    const { answers, fact } = ask(question, notes)
    assert.doesNotMatch(fact?.text ?? '', /Ann/)
    const answer = answers.find((x) => x.ready)
    if (!answer) continue
    const [headline] = pictureOf(notes, answer).headlines
    assert.match(notUsed(question, headline, answer, notes) ?? '', /owner/, headline.text)
  }
})

test('a picture that does not draw the column of the question says so', () => {
  const vendor = (i) => `Vendor ${i % 6}`
  const model = (name) =>
    createAtlas({
      name: 'Columns',
      roots: ['Sales', 'Payments'].map((domain, d) => ({
        name: domain,
        children: Array.from({ length: 13 }, (_, i) => ({
          name: `${domain} step ${'ABCDEFGHIJKLM'[i]}`,
          Maturity: 1 + ((i * (d + 1)) % 5),
          Cost: 2 + i + d,
          Vendor: name(d * 13 + i),
        })),
      })),
    })
  for (const [question, name, note] of [
    ['Cost by vendor', vendor, /vendor/],
    ['Which vendor has the most capabilities?', (i) => `Vendor ${i}`, /vendor/],
    ['Which vendor has the most capabilities?', (i) => vendor(i < 9 ? 0 : i), undefined],
  ]) {
    const atlas = model(name)
    const { answers, fact } = ask(question, atlas)
    assert.equal(fact, undefined)
    const answer = answers.find((x) => x.ready)
    const [headline] = pictureOf(atlas, answer).headlines
    const said = notUsed(question, headline, answer, atlas)
    if (note) assert.match(said ?? '', note, headline.text)
    else assert.equal(said, undefined, headline.text)
  }
})

test('a picture without the name that a question wants is only near to it', () => {
  // Nobody has a name for the capabilities now, so no picture can tell it.
  const { sets, ...rest } = structuredClone(input)
  for (const d of rest.roots) for (const n of d.children) delete n['Accountable person']
  const bare = createAtlas({ ...rest, sets: { applications: sets.applications, risks: sets.risks } })
  for (const question of ['Who looks after Airside?', 'Who has the most capabilities?']) {
    const { answers, fact, lacks, where } = ask(question, bare)
    assert.equal(fact ?? where, undefined, question)
    const answer = answers.find((x) => x.ready)
    if (lacks || !answer) continue
    const [headline] = pictureOf(bare, answer).headlines
    assert.match(
      notUsed(question, headline, answer, bare),
      /^Who (?:looks after|has the most)/,
      headline.text,
    )
  }
  assert.match(ask('Who sponsors Airside?', bare).lacks, /nothing about sponsors/)
})

test('the headline of an item is no false headline, and its slide stays the same', () => {
  for (const question of [
    'Who sponsors the New baggage hall?',
    'Which projects are finished already?',
    'Which systems are already out of support?',
    'What is the third most expensive domain?',
    'How many applications do we have?',
  ]) {
    const { fact } = ask(question, atlas)
    const { claims } = checkHeadline(fact.text, draw(atlas, 'map'))
    assert.ok(!claims.some((x) => x.verdict === 'false'), fact.text)
    const deck = { version: 1, title: 'T', slides: [{ id: 's', headline: fact.text, ...fact.look }] }
    assert.equal(reviewDeck(deck, atlas)[0].state, 'same', question)
  }
})

test('the worst risk is the one with the highest severity, and many can have it', () => {
  const risk = (name, Severity, score, on, more = {}) => ({
    name,
    ...(Severity && { Severity }),
    ...(score && { 'Risk score': score }),
    Category: 'Operations',
    ...more,
    capabilities: on,
  })
  const graded = (items, label = 'Risks') =>
    createAtlas({ ...input, sets: { risks: { label, role: 'risks', items } } })
  const words = graded([
    risk('Power cut', 'High', 0, ['b1', 'd1']),
    risk('Ice', 'Medium', 0, ['a1']),
    risk('Bird strike', 'Low', 0, ['a1', 'a2']),
    risk('Sorter stop', 'High', 0, ['b1']),
    risk('Pandemic', 'Low', 0, []),
  ])
  const says = (question, atlas = words) => ask(question, atlas).fact?.text
  const high = '2 of the 5 risks have the highest severity, High: Power cut and Sorter stop'
  for (const question of [
    'Which risk has the highest severity?',
    'What are the most severe risks?',
    'What is our worst risk?',
    'What are our top risks?',
    'What is the biggest risk?',
  ])
    assert.equal(says(question), high, question)
  assert.equal(
    says('Which risk is the least severe?'),
    '2 of the 5 risks have the lowest severity, Low: Bird strike and Pandemic',
  )
  for (const question of ['Show the risks by severity', 'How many risks do we have by severity?'])
    assert.equal(says(question), '2 of the 5 risks have severity High, 1 Medium and 2 Low', question)
  assert.equal(
    says('What is the worst risk in Airside?'),
    'Ice has the highest severity of the 2 risks in Airside: Medium',
  )
  assert.equal(
    says('What is the worst risk in Digital?'),
    'Power cut has the highest severity in Digital, High: it is the only risk there',
  )
  // One severity for each risk is nothing to count, and the maturity of its capabilities is not the risk.
  for (const question of ['Which risk has the most categories?', 'What is our best risk?'])
    assert.equal(says(question), undefined, question)
  assert.match(
    says('Which risk touches the most capabilities?'),
    /have the most capabilities of the 5 risks/,
  )

  // Three of them have the second place, so there is no top 3.
  const top = ask('What are our top 3 risks?', words)
  assert.match(top.fact.text, /^3 of the 5 risks have the highest severity, 2 High and 1 Medium: /)
  assert.equal(top.lacks, undefined)
  const one = ask('What is our top 1 risk?', words)
  assert.equal(one.fact.text, high)
  assert.match(one.lacks, /^2 risks have the same severity, so your data does not give a top 1/)

  // A score is better than the severity, and a risk without a score is not in the answer.
  const scores = graded([
    risk('Storm', 'High', 20, ['a1'], { state: 'Red' }),
    risk('Fraud', 'High', 15, ['c1'], { state: 'Amber' }),
    risk('Leak', 'Low', 12, ['b1'], { state: 'Green' }),
    risk('Fire', 'Low', 0, ['b1']),
  ])
  assert.equal(
    says('What is our worst risk?', scores),
    'Storm has the highest risk score of the 3 risks with a value: 20',
  )
  assert.equal(
    says('What are our top 2 risks?', scores),
    'Storm and Fraud have the highest risk score of the 3 risks with a value: 20 and 15',
  )
  assert.equal(
    says('Which risk has the worst status?', scores),
    'Storm has the worst status of the 3 risks with a value: Red',
  )
  // Without a column for it, CapViz does not know the worst one.
  const bare = graded([risk('Storm', '', 0, ['a1']), risk('Fraud', '', 0, ['c1'])])
  assert.equal(says('What is our worst risk?', bare), undefined)
})

test('a word that chooses is no name, also when a name in the lists has this word', () => {
  const slogans = [
    'Grow income outside aviation',
    'Work without paper',
    'Nothing except care',
    'Excluding travel days',
    'Besides the road',
    'More than money',
    'At least one friend',
    'Fewer steps',
    'Until dawn',
    'Do not print forms',
  ].map((name) => ({ name, capabilities: ['a1'] }))
  const plain = createAtlas(input)
  const told = (question, atlas) => {
    const r = ask(question, atlas)
    if (r.fact) return r.fact.text
    const d = pictureOf(
      atlas,
      r.answers.find((a) => a.ready),
    )
    return [r.where, d.headlines[0].text].join(' ')
  }
  for (const role of ['goals', 'programmes', undefined]) {
    const other = createAtlas({
      ...input,
      sets: { ...input.sets, slogans: { label: 'Slogans', role, items: slogans } },
    })
    for (const question of [
      'How many capabilities outside Baggage do we have?',
      'How many capabilities except Baggage do we have?',
      'How many capabilities do we have excluding Baggage?',
      'How many capabilities besides Baggage do we have?',
      'How many capabilities are not in Baggage?',
      'Which owners have at least 2 capabilities?',
      'Which owners have fewer than 2 capabilities?',
      'Which owner has more than 1 capability?',
    ])
      assert.equal(told(question, other), told(question, plain), question)
    assert.match(
      told('How many capabilities outside Baggage do we have?', other),
      /4 of 6 capabilities fit/,
    )
    // The complete name is still a name.
    const [name] = ask('Which capabilities have Grow income outside aviation?', other).about
    assert.equal(name.text, 'Grow income outside aviation')
  }
})
