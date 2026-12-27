import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ask,
  checkHeadline,
  factOf,
  find,
  filterOf,
  planDeck,
  refreshDeck,
  reviewDeck,
  deckScenes,
} from '../dist/answers.js'
import { createAtlas, draw, viewOf, support } from '../dist/capviz.js'

// A model that is small enough to work out each number by hand.
const c = (id, Maturity, Target, Cost, Importance) => ({ id, name: id, Maturity, Target, Cost, Importance })
const input = {
  name: 'Small',
  asOf: '2026-11-01',
  measures: { Cost: { label: 'Run cost', unit: 'EUR m', role: 'cost', aggregate: 'sum' } },
  roots: [
    { id: 'A', name: 'Alpha', children: [c('a1', 2, 4, 10, 5), c('a2', 4, 4, 20, 1)] },
    { id: 'B', name: 'Beta', children: [c('b1', 3, 3, 30, 3), c('b2', undefined, 3, 40, 3)] },
    { id: 'C', name: 'Gamma', children: [c('c1', 1, 5, 5, 4)] },
  ],
  sets: {
    owners: {
      label: 'Owners',
      role: 'units',
      items: [
        { name: 'Ann Hill', capabilities: ['a1', 'b1'] },
        { name: 'Bob Dale', capabilities: ['a2', 'b1', 'b2'] },
        // The owner of a group: nobody wrote a name beside c1.
        { name: 'Cat Moor', capabilities: ['C'] },
      ],
    },
    applications: {
      label: 'Applications',
      role: 'systems',
      items: [
        app('Orbit', 3, 'Xeno', ['a1', 'a2', 'b1'], '2027-05-01'),
        app('Quill', 5, 'Yard', ['b1'], '2028-01-15'),
        app('Tango', 5, 'Xeno', ['c1']),
      ],
    },
    projects: {
      label: 'Projects',
      role: 'programmes',
      items: [
        {
          name: 'Renew alpha',
          start: '2026-03-01',
          end: '2027-06-10',
          'Budget (EUR m)': 7,
          capabilities: ['a1'],
        },
        {
          name: 'Move beta',
          start: '2028-01-05',
          end: '2028-12-20',
          'Budget (EUR m)': 2,
          capabilities: ['b1'],
        },
      ],
    },
  },
  links: [
    { from: 'a1', to: 'b1', delay: 1 },
    { from: 'b1', to: 'b2', delay: 1 },
    { from: 'c1', to: 'a2', delay: 1 },
  ],
}
function app(name, cost, Vendor, capabilities, end) {
  return { name, 'Yearly cost (EUR m)': cost, Vendor, capabilities, ...(end && { end }) }
}
const atlas = createAtlas(input)
const says = (question, model = atlas) => ask(question, model).fact?.text
const rows = (question) => ask(question, atlas).fact.proof.rows.map((r) => [r.name, r.values[0]])

test('a question for the largest or the smallest gets it, and the rows are the complete ranking', () => {
  // Alpha (2 + 4) / 2 = 3, Beta 3 (b2 has no value), Gamma 1.
  assert.equal(
    says('Which domain has the lowest maturity?'),
    'Gamma has the lowest mean maturity of the 3 domains: 1',
  )
  const highest = 'Alpha and Beta have the highest mean maturity of the 3 domains: 3 each'
  assert.equal(says('Which domain is the most mature?'), highest)
  assert.equal(says('What is the least immature domain?'), highest)
  for (const question of [
    'Wich domain has the lowset maturity?',
    'Lowest maturity by domain',
    'Which level 1 domain has the lowest maturity?',
    'Which domain is the weakest?',
    'Which domain is the least mature?',
    'What is the most immature domain?',
  ])
    assert.match(says(question) ?? '', /^Gamma has the lowest mean maturity/, question)
  // Alpha 30, Beta 70, Gamma 5.
  assert.equal(
    says('What is the cheapest domain?'),
    'Gamma has the lowest run cost of the 3 domains: 5 EUR m',
  )
  assert.equal(
    says('Which domain is the most expensive?'),
    'Beta has the highest run cost of the 3 domains: 70 EUR m',
  )
  assert.deepEqual(rows('Which domain costs the most?'), [
    ['Beta', 70],
    ['Alpha', 30],
    ['Gamma', 5],
  ])
  assert.equal(
    says('Which application supports the most capabilities?'),
    'Orbit has the most capabilities of the 3 applications: 3',
  )
  assert.equal(
    says('Who owns the fewest capabilities?'),
    'Cat Moor has the fewest capabilities of the 3 owners: 1',
  )
  // Gamma 4, Alpha (2 + 0) / 2 = 1, Beta 0: b2 has no maturity.
  assert.equal(
    says('Which domain has the biggest gap to its target?'),
    'Gamma has the highest mean gap to the target of the 3 domains: 4',
  )
  assert.equal(
    says('Which owner has the most capabilities below target?'),
    'Ann Hill and Cat Moor have the most capabilities with a gap above 0 of the 3 owners: 1 each',
  )
})

test('a cost of a shared capability is in equal parts, in the ranking and in the single answer', () => {
  // b1 costs 30 and has two owners: Ann 10 + 15, Bob 20 + 15 + 40, Cat 5. Together it is the total of 105.
  assert.equal(
    says('Which owner has the highest cost?'),
    'Bob Dale has the highest run cost of the 3 owners: 75 EUR m',
  )
  assert.deepEqual(rows('Which owner has the highest cost?'), [
    ['Bob Dale', 75],
    ['Ann Hill', 25],
    ['Cat Moor', 5],
  ])
  const { fact } = ask('What does Ann Hill cost?', atlas)
  assert.equal(fact.text, 'Ann Hill has 25 EUR m of run cost, 24% of the total')
  assert.match(
    fact.proof.how,
    /1 shared capability counts with an equal part for each of its owners\. In full it is 40 EUR m\./,
  )
  assert.deepEqual(
    fact.proof.rows.map((r) => [r.name, ...r.values]),
    [
      ['b1', 15, 2],
      ['a1', 10, 1],
    ],
  )
  assert.match(
    says('What is Ann Hill responsible for, and what does it cost?'),
    /^Ann Hill has 2 of the 5 capabilities, and 25 EUR m/,
  )
})

test('the columns of the other sheets are amounts and dates', () => {
  assert.equal(
    says('What is the total budget of our projects?'),
    'The total budget of the 2 projects is 9 EUR m',
  )
  assert.equal(
    says('What is the budget of Renew alpha?'),
    'Renew alpha has a budget of 7 EUR m, 78% of the total of the 2 projects',
  )
  assert.equal(
    says('Which applications cost the most?'),
    'Quill and Tango have the highest yearly cost of the 3 applications: 5 EUR m each',
  )
  assert.equal(
    says('Which vendor do we pay the most?'),
    'Xeno has the highest yearly cost of the 2 vendors: 8 EUR m',
  )
  assert.equal(says('How many vendors do we have?'), 'The 3 applications have 2 vendors: Xeno and Yard')
  // Tango has no date, so nobody can say that its support ends later.
  const ends = ask('Which applications run out of support before the end of 2027?', atlas).fact
  assert.equal(
    ends.text,
    '1 of the 2 applications with a date has its end of support before the end of 2027: Orbit',
  )
  assert.match(ends.proof.how, /1 application has no date/)
  assert.deepEqual(ends.proof.rows, [{ name: 'Orbit', values: ['1 May 2027', 3] }])
  assert.equal(
    says('Which applications run out of support before 2027?'),
    'None of the 2 applications with a date has its end of support before 2027',
  )
  assert.equal(
    says('Which projects run in 2027 and what do they touch?'),
    '1 of the 2 projects runs in 2027: Renew alpha',
  )
  assert.equal(says('How many projects start in 2028?'), '1 of the 2 projects starts in 2028: Move beta')
  assert.equal(says('When does Renew alpha end?'), 'Renew alpha ends on 10 June 2027')
})

test('a limit gives the number, and two names give both values', () => {
  assert.equal(
    says('Which domains cost more than 20 million?'),
    '2 of the 3 domains have a run cost above 20 EUR m: Beta and Alpha',
  )
  assert.equal(
    says('How many owners have more than 1 capabilities?'),
    '2 of the 3 owners have more than 1 capability: Bob Dale and Ann Hill',
  )
  assert.equal(
    says('Which domains have a mean maturity below 3?'),
    '1 of the 3 domains has a mean maturity below 3: Gamma',
  )
  assert.equal(
    says('Is Alpha more mature than Gamma?'),
    'Yes: Alpha has a mean maturity of 3, and Gamma has 1',
  )
  assert.equal(
    says('Is Alpha more expensive than Beta?'),
    'No: Alpha has 30 EUR m of run cost, and Beta has 70 EUR m',
  )
  assert.match(
    says('Compare the cost of Alpha and Beta'),
    /^Alpha has 30 EUR m of run cost, and Beta has 70 EUR m$/,
  )
  const { where } = ask('How many capabilities in Alpha are below maturity 3?', atlas)
  assert.deepEqual(find(filterOf(where, atlas), atlas).ids, ['a1'])
})

test('an owner that comes from the group is not an own owner', () => {
  const { fact, where } = ask('Which capabilities have nobody accountable for them?', atlas)
  assert.equal(fact.text, '1 of the 5 capabilities has no owner of its own and takes the one of its group')
  assert.deepEqual(fact.proof.rows, [{ id: 'c1', name: 'c1', values: ['Gamma', 'Cat Moor'] }])
  assert.equal(where, undefined)
  const none = structuredClone(input)
  none.sets.owners.items.pop()
  assert.equal(
    says('Which capabilities have no owner?', createAtlas(none)),
    '1 of the 5 capabilities has no owner',
  )
})

test('what the data does not have gets an honest no, with what it has', () => {
  const lacks = (question) => ask(question, atlas).lacks ?? ''
  for (const [question, what] of [
    ['How many employees work in Alpha?', 'the number of people'],
    ['How many customers complain each month?', 'complaints'],
    ['What is our return on investment?', 'the return on an investment'],
    ['What was the run cost in 2024?', 'run cost of 2024'],
    ['How many branches do we have?', 'the number of branches'],
    ['What is the interest rate?', 'the interest rate'],
  ]) {
    assert.ok(
      lacks(question).startsWith(`Your data says nothing about ${what}`),
      `${question}: ${lacks(question)}`,
    )
    assert.match(
      lacks(question),
      /It has: run cost, maturity, target, importance, owners, applications and projects\./,
    )
    assert.equal(ask(question, atlas).fact, undefined, question)
  }
  // Without a budget or a date in the lists, the run cost and a state are no answer.
  const bare = structuredClone(input)
  for (const i of bare.sets.projects.items) delete i['Budget (EUR m)']
  for (const i of bare.sets.applications.items) delete i.end
  const plain = createAtlas(bare)
  assert.match(
    ask('What is the total budget of our projects?', plain).lacks,
    /nothing about the cost of a project/,
  )
  assert.match(
    ask('Which applications run out of support before the end of 2027?', plain).lacks,
    /the date when the support/,
  )
})

test('CapViz calls no fact of its own false', () => {
  const scene = draw(atlas, 'map')
  for (const question of [
    'Which owner has the lowest maturity?',
    'Which level 2 capability has the lowest maturity?',
    'Which domain is the most mature?',
    'What does Ann Hill cost?',
  ]) {
    const { claims, text } = checkHeadline(says(question), scene)
    assert.deepEqual(
      claims.filter((x) => x.verdict === 'false'),
      [],
      text,
    )
  }
  // A number that is not on the scale is false as before.
  assert.equal(checkHeadline('The mean maturity of Alpha is 12', scene).verdict, 'false')
})

test('a vendor chooses applications, and one name can stand two times in a list', () => {
  assert.equal(
    says('How many applications come from Xeno?'),
    '2 of the 3 applications have vendor Xeno: Orbit and Tango',
  )
  assert.equal(
    says('What do we pay Xeno per year?'),
    'The total yearly cost of the 2 applications with vendor Xeno is 8 EUR m',
  )
  assert.equal(says('When does the support of Orbit end?'), 'Orbit has its end of support on 1 May 2027')
  assert.equal(says('What is the gap to target of Alpha?'), 'The mean gap to the target of Alpha is 1')
  const two = structuredClone(input)
  two.sets.projects.items.push({ ...two.sets.projects.items[0], 'Budget (EUR m)': 1, capabilities: ['a2'] })
  assert.match(
    says('What is the budget of Renew alpha?', createAtlas(two)),
    /^Renew alpha \(2 projects\) has a budget of 8 EUR m/,
  )
})

test('two names give one total, and the last date has its project', () => {
  // Alpha 30 and Gamma 5 of 105.
  assert.equal(
    says('What is our total spend on Alpha and Gamma?'),
    'Alpha and Gamma have 35 EUR m of run cost together, 33% of the total',
  )
  assert.equal(
    says('Which project finishes last?'),
    'Move beta ends last of the 2 projects: 20 December 2028',
  )
  assert.equal(
    says('Which project starts first?'),
    'Renew alpha starts first of the 2 projects: 1 March 2026',
  )
  assert.equal(
    says('What percentage of our spend goes to Beta?'),
    'Beta has 70 EUR m of run cost, 67% of the total',
  )
  assert.equal(
    says('Which two domains have the biggest gap to target?'),
    'Gamma and Alpha have the highest mean gap to the target of the 3 domains: 4 and 1',
  )
})

test('a word of a question that CapViz understands is not unknown', () => {
  for (const question of ['Where do we burn most of our money?', 'What falls over if a1 goes down?'])
    assert.equal(ask(question, atlas).unknown, undefined, question)
})

test('the single points of failure are the ranking of all failures', () => {
  // b1 needs a1 and b2 needs b1, so a1 stops two others, and b1 and c1 stop one.
  const { fact } = ask('What are our single points of failure?', atlas)
  assert.match(fact.text, /^a1 is the worst single point of failure: 2 other capabilities stop too/)
  assert.deepEqual(new Set(fact.proof.rows.map((r) => r.name)), new Set(['a1', 'b1', 'c1']))
})

test('a fact is the headline of a slide, with its proof, and it has the number of the new data', async () => {
  for (const question of [
    'What does Beta cost?',
    'Which domain has the lowest maturity?',
    'Which owner has the highest cost?',
    'Which applications run out of support before the end of 2027?',
    'What is the total budget of our projects?',
  ]) {
    const { fact } = ask(question, atlas)
    assert.equal(fact.look.asked, question)
    assert.ok(support(atlas, viewOf(fact.look.view), fact.look.encode).ready, question)
    const deck = { version: 1, title: 'T', slides: [{ id: 's', headline: fact.text, ...fact.look }] }
    const [review] = reviewDeck(deck, atlas)
    assert.equal(review.state, 'same', question)
    const { slides, gone } = await deckScenes(deck, atlas, { cover: false })
    assert.deepEqual(gone, [])
    assert.equal(slides[0].title, fact.text)
    assert.ok(slides[0].notes.includes(fact.proof.how.slice(0, 60)), slides[0].notes)
  }
  const { fact } = ask('What does Beta cost?', atlas)
  assert.equal(fact.look.focus, 'B')
  // The deck of this question begins with its answer.
  const [first] = planDeck(atlas, { about: 'What does Beta cost?' }).slides
  assert.equal(first.headline, fact.text)
  assert.equal(first.asked, 'What does Beta cost?')
  const deck = { version: 1, title: 'T', slides: [{ id: 's', headline: fact.text, ...fact.look }] }
  const later = structuredClone(input)
  later.roots[1].children[0].Cost = 50
  const next = createAtlas(later)
  // Beta 90 of 125.
  assert.equal(
    refreshDeck(deck, next).slides[0].headline,
    'Beta has 90 EUR m of run cost, 72% of the total',
  )
  assert.equal(factOf('What does Beta cost?', next).text, 'Beta has 90 EUR m of run cost, 72% of the total')
})
