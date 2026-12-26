import test from 'node:test'
import assert from 'node:assert/strict'
import { ask, notUsed, pictureOf } from '../dist/answers.js'
import { createAtlas } from '../dist/capviz.js'

// Short lists with colours, a score and priorities, as in a sheet that a person keeps by hand.
const leaf = (id, name, Maturity) => ({ id, name, Maturity })
const input = {
  name: 'Food company',
  roots: [
    { id: 'S', name: 'Selling', children: [leaf('s1', 'Orders', 1), leaf('s2', 'Prices', 3)] },
    { id: 'M', name: 'Making', children: [leaf('m1', 'Farming', 2), leaf('m2', 'Packing', 4)] },
  ],
  sets: {
    risks: {
      label: 'Risks',
      items: [
        { name: 'Drought', state: 'Red', Score: 20, Priority: 1, capabilities: ['m1'] },
        { name: 'Fraud', state: 'Green', Score: 4, Priority: 1, capabilities: ['s1'] },
        { name: 'Flood', state: 'Amber', Score: 12, Priority: 2, capabilities: ['m1'] },
        { name: 'Price war', state: 'Amber', Score: 9, Priority: 3, capabilities: ['s2'] },
        { name: 'Injury', state: 'Red', Score: 15, Priority: 4, capabilities: ['m2'] },
      ],
    },
    projects: {
      label: 'Projects',
      role: 'programmes',
      items: [
        { name: 'New pumps', state: 'Green', Budget: 300, Priority: 'P1', capabilities: ['m1'] },
        { name: 'Web shop', state: 'Red', Budget: 500, Priority: 'P2', capabilities: ['s1'] },
        { name: 'Safe farm', state: 'Amber', Budget: 100, Priority: 'P1', capabilities: ['m1', 'm2'] },
        { name: 'Robots', state: 'Red', Budget: 900, Priority: 'P3', capabilities: ['m2'] },
      ],
    },
  },
}
const atlas = createAtlas(input)
const text = (question) => ask(question, atlas).fact?.text
const note = (question) => {
  const { fact, lacks, answers } = ask(question, atlas)
  assert.equal(fact, undefined, question)
  const answer = answers.find((a) => a.ready)
  return lacks ?? notUsed(question, pictureOf(atlas, answer).headlines[0], answer, atlas)
}

test('a priority in numbers begins with 1', () => {
  const highest = '2 of the 5 risks have the highest priority, 1: Drought and Fraud'
  for (const q of [
    'Which risk has the highest priority?',
    'the most urgent risk',
    'top 2 risks by priority',
  ])
    assert.equal(text(q), highest, q)
  assert.equal(
    text('Which risk has the lowest priority?'),
    'Injury has the lowest priority of the 5 risks: 4',
  )
  assert.match(ask('Which risk has the highest priority?', atlas).lacks, /1 comes before 2/)
  // A file can have the same numbers as text.
  const written = structuredClone(input)
  for (const item of written.sets.risks.items) item.Priority = String(item.Priority)
  const asked = ask('Which risk has the highest priority?', createAtlas(written))
  assert.equal(asked.fact.text, highest)
  assert.match(asked.lacks, /1 comes before 2/)
  assert.deepEqual(asked.fact.proof.rows.at(-1), { name: 'Injury', values: ['4', 1] })
  // A score is no place in a row, so 20 is the highest one.
  assert.match(text('Which risk has the highest score?'), /^Drought .*: 20$/)
})

test('a list in a question is the list, also with a word of one of its columns', () => {
  const red = '2 of the 5 risks have state Red: Drought and Injury'
  for (const q of [
    'the red risks',
    'Which risks are red?',
    'How many red risks do we have?',
    'show me the red risks',
  ])
    assert.equal(text(q), red, q)
  assert.equal(text('list all red projects'), '2 of the 4 projects have state Red: Web shop and Robots')
  assert.equal(
    text('Which risks are red or amber?'),
    '4 of the 5 risks have state Red or Amber: Drought, Flood, Price war and Injury',
  )
  const all = 'The model has 4 projects: New pumps, Web shop, Safe farm and Robots'
  for (const q of ['Which projects do we have?', 'our projects', 'List the projects'])
    assert.equal(text(q), all, q)
  assert.deepEqual(
    ask('the red risks', atlas).fact.proof.rows.map((r) => r.name),
    ['Drought', 'Injury'],
  )
})

test('a question for a column gives all its words', () => {
  assert.equal(
    text('Which status do our risks have?'),
    '1 of the 5 risks has status Green, 2 Amber and 2 Red',
  )
  assert.equal(text('What is the status of our projects?'), text('Which status do our projects have?'))
  assert.match(text('What is the priority of our projects?'), /^2 of the 4 projects have priority P1/)
})

test('a picture without the list of the question says so', () => {
  for (const [q, word] of [
    ['risk score', /risk/],
    ['Which risks are not red?', /not red/],
    ['Which capabilities have red risks?', /red risks/],
  ])
    assert.match(note(q) ?? '', word, q)
})

test('a short word in the file and its label are one owner, with the name that a person reads', () => {
  const own = (id, name, owner, Cost) => ({ id, name, owner, Cost })
  const labels = createAtlas({
    measures: {
      owner: {
        label: 'Owner',
        type: 'category',
        categories: { ann: { label: 'Ann Hill' }, bob: { label: 'Bob Lee' } },
      },
      Cost: { role: 'cost', unit: 'EUR m', aggregate: 'sum' },
    },
    roots: [
      { id: 'a', name: 'Sales', children: [own('a1', 'Orders', 'ann', 5), own('a2', 'Prices', 'ann', 7)] },
      { id: 'b', name: 'Making', children: [own('b1', 'Farming', 'bob', 11)] },
    ],
  })
  for (const [question, answer] of [
    ['How many owners do we have?', 'The model has 2 owners: Ann Hill and Bob Lee'],
    ['Which owners do we have?', 'The model has 2 owners: Ann Hill and Bob Lee'],
    ['Who owns Orders?', 'The owner of Orders is Ann Hill'],
    ['Which owner has the highest cost?', 'Ann Hill has the highest cost of the 2 owners: 12 EUR m'],
  ])
    assert.equal(ask(question, labels).fact.text, answer)
  assert.equal(ask('How many owners do we have?', labels).fact.proof.rows.length, 2)
})
