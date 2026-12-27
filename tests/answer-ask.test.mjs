import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { ask, checkHeadline, find, filterOf, suggest } from '../dist/answers.js'
import { createAtlas, draw, openFile, overview, viewOf } from '../dist/capviz.js'
import { current } from '../tools/words.mjs'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const files = readdirSync('models').filter((f) => /\.(json|tsv)$/.test(f))
const made = new Map()
async function model(id = 'retail-bank') {
  if (!made.has(id)) {
    const file = files.find((f) => f.startsWith(id + '.'))
    const bytes = readFileSync('models/' + file)
    made.set(id, createAtlas(file.endsWith('.json') ? JSON.parse(bytes) : (await openFile(bytes)).model))
  }
  return made.get(id)
}
const bank = await model()

// The questions of people, with all views that are a good answer. The file tells which ones CapViz used for its words.
const { questions, more, fresh, seven, later, none } = read('tests/files/questions.json')
async function rate(list) {
  let first = 0
  let three = 0
  for (const q of list) {
    const views = ask(q.ask, await model(q.model)).answers.map((a) => a.view)
    if (q.views.includes(views[0])) first++
    if (views.slice(0, 3).some((v) => q.views.includes(v))) three++
  }
  return [first / list.length, three / list.length]
}
// The floors are a little below the numbers of 25 December 2026: 100 and 100, 91 and 98, 95 and 100, 80 and 91.
for (const [name, list, first, three] of [
  ['the half that the words were made with', questions.filter((_, i) => i % 2 === 0), 0.97, 0.99],
  ['the half that nobody looked at', questions.filter((_, i) => i % 2), 0.88, 0.95],
  ['questions in a free language', more, 0.92, 0.98],
  ['new questions', fresh, 0.77, 0.88],
  ['the seven views of December 2026', seven, 0.93, 0.97],
  ['the seven views again, in other words', later, 0.85, 0.95],
])
  test(`a question of a person finds its view: ${name}`, async () => {
    const [one, some] = await rate(list)
    assert.ok(one >= first, `The first answer is correct for ${Math.round(one * 100)}%`)
    assert.ok(some >= three, `One of three answers is correct for ${Math.round(some * 100)}%`)
  })

test('a question that no view can answer has no answer', () => {
  const wrong = none.filter((q) => ask(q.ask ?? q, bank).answers.length)
  // Some have words that are also in the model, such as the sales figures.
  assert.ok(wrong.length <= 4, wrong.join(' | '))
  for (const text of ['', '   ', '???', 'asdf qwer', '🙂', 'the of and'])
    assert.deepEqual(ask(text, bank).answers, [], text)
  assert.deepEqual(ask('Who won the football match?').answers, [])
})

/** Which part of a question does this drawing show? */
const roles = (atlas, { view, encode, params, focus }) => {
  const scene = draw(atlas, view, { encode, params, focus })
  const out = new Set()
  for (const id of Object.values(scene.support.encoding).flat())
    out.add((atlas.measures.get(id) ?? atlas.sets.get(id))?.role)
  if (viewOf(view).channels.some((c) => c.kind === 'links')) out.add('links')
  return out
}

test('for a question with more than one part, a view that shows all parts comes first', () => {
  for (const [question, ...parts] of [
    ['Which expensive capabilities are weak?', 'cost', 'maturity'],
    ['Which weak capabilities cost the most?', 'cost', 'maturity'],
    ['Where do we spend a lot and are still bad?', 'cost', 'maturity'],
    ['Do we spend our money on what is important?', 'cost', 'importance'],
    ['Which owners have weak capabilities?', 'units', 'maturity'],
    ['Which important capabilities are below their target?', 'importance', 'target'],
    ['Which systems carry important capabilities?', 'systems'],
  ]) {
    const [first] = ask(question, bank).answers
    const shown = roles(bank, first)
    for (const p of parts) assert.ok(shown.has(p), `${question} ${first.view} does not show ${p}`)
  }
})

test('when no view shows all parts, it gives the views that do it together', () => {
  const { together, answers } = ask('Which systems carry the most expensive capabilities?', bank)
  assert.ok(together?.length > 1)
  assert.deepEqual(
    answers.slice(0, together.length).map((a) => a.view),
    together,
  )
  const shown = new Set(together.flatMap((view) => [...roles(bank, { view })]))
  for (const p of ['systems', 'cost']) assert.ok(shown.has(p), p)
  // One view shows importance, maturity and cost.
  assert.equal(ask('Which important capabilities are weak and expensive?', bank).together, undefined)
})

test('a question about data that is not there gets that sentence first', () => {
  const lacks = (question, atlas = bank) => ask(question, atlas).lacks
  assert.match(lacks('Which partner is our largest risk?'), /nothing about partners or risks,/)
  assert.ok(ask('Which partner is our largest risk?', bank).answers.length)
  for (const [question, what] of [
    ['Which owner has the largest risk?', 'risks'],
    ['What is our revenue by product?', 'revenue'],
    ['Which country has the highest cost?', 'countries'],
    ['Which vendor costs the most?', 'vendors'],
  ])
    assert.match(lacks(question), new RegExp(`nothing about ${what},`), question)
  // The word is a name, another meaning, or in the data.
  for (const question of [
    'Is Risk and compliance weak?',
    'Which goal is at risk?',
    'What is the risk if Payment processing stops?',
    'Which systems are at the end of support?',
    'Who owns the most?',
    'Where does the money go?',
  ])
    assert.equal(lacks(question), undefined, question)
  // With the data, the same question has an answer.
  const nodes = ['a', 'b', 'c'].map((name, i) => ({ id: name, name, Risk: i + 1, Cost: i }))
  const own = createAtlas({
    roots: nodes,
    sets: { Vendors: { items: [{ name: 'V', capabilities: ['a'] }] } },
  })
  assert.equal(lacks('Which vendor is the largest risk?', own), undefined)
  assert.match(
    lacks('Which partner has the most projects?', createAtlas({ roots: nodes })),
    /partners or projects/,
  )
})

test('a question for one number gets this number first, and it is the true one', () => {
  // The numbers of the test come from the file, and not from CapViz.
  const file = read('models/retail-bank.json')
  const last = (list) => list.flatMap((n) => (n.children ? last(n.children) : [n]))
  const all = last(file.roots)
  const payments = file.roots.flatMap((d) => [d, ...d.children]).find((n) => n.name === 'Payments')
  const total = (list, id) => list.reduce((a, n) => a + (n[id] ?? 0), 0)
  const mean = (list, id) => total(list, id) / list.filter((n) => n[id] !== undefined).length
  const by = (o) => all.filter((n) => o.capabilities?.includes(n.id))
  for (const [question, value] of [
    ['What is our total spend?', total(all, 'spend')],
    ['How much does Payments cost?', total(last([payments]), 'spend')],
    ['What is our average maturity?', mean(all, 'maturity')],
    ['What is our maturity?', mean(all, 'maturity')],
    ['What is the average importance?', mean(all, 'importance')],
    ['What is the mean target of Payments?', mean(last([payments]), 'target')],
    ['How many capabilities do we have?', all.length],
    ['How many domains do we have?', file.roots.length],
    ['How many links are there?', file.links.length],
    ['How many teams do we have?', file.sets.units.items.length],
    ['How many systems do we have?', file.sets.systems.items.length],
    ['How many products are there?', file.sets.products.items.length],
  ]) {
    const { fact } = ask(question, bank)
    assert.ok(fact, question)
    const said = Number(/ (-?[\d,]*\d(?:\.\d+)?)/.exec(fact.text)[1].replaceAll(',', ''))
    assert.ok(Math.abs(said - value) <= 0.051, `${question}: ${fact.text}, and not ${value}`)
    assert.ok(fact.proof.how.length > 20, question)
    assert.equal(checkHeadline(fact.text, draw(bank, 'map')).verdict, 'true', fact.text)
  }
  const unit = file.sets.units.items[0]
  if (by(unit).length)
    assert.match(ask(`What does ${unit.name} cost?`, bank).fact.text, new RegExp(`^${unit.name} has `))
  const old = file.sets.systems.items.filter((s) => s.state === 'ageing').length
  assert.match(
    ask('How many old systems do we have?', bank).fact.text,
    new RegExp(`^${old} of the .* ageing$`),
  )
  // These want a name, a list, a picture or something that the data does not have.
  for (const question of [
    'How many capabilities are below their target?',
    'What is our total revenue?',
    'What is the total cost of Atlantis?',
    'What does Payments need?',
    'Where does the money go?',
    'What is our plan?',
    'How many systems must leave?',
    'How many expensive capabilities do we have?',
    'What are we spending all this money on?',
    'What is the cheapest way to become better?',
  ])
    assert.equal(ask(question, bank).fact, undefined, question)
})

test('a word of another place is not the name of a capability', () => {
  assert.deepEqual(ask('What is the capital of France?', bank).answers, [])
  assert.deepEqual(ask('What is the capital of France?', bank).unknown, ['capital', 'France'])
  assert.equal(ask('What does Capital management need?', bank).about[0].text, 'Capital management')
})

const first = (question, atlas = bank) => ask(question, atlas).answers[0]
const answer = (view, question, atlas = bank) => {
  const found = ask(question, atlas).answers.find((a) => a.view === view)
  assert.ok(found, `${question}: ${view} is not there`)
  return found
}

test('a capability in the question goes into the correct setting', () => {
  const id = bank.nodes.find((n) => n.name === 'Payment processing').id
  const stops = 'What happens if Payment processing stops for 8 hours?'
  for (const view of ['outage', 'shockwave'])
    assert.deepEqual(answer(view, stops).params, { capability: id, hours: 8 })
  assert.equal(first(stops).view, 'outage')
  const needs = first('What does Payment processing need?')
  assert.deepEqual([needs.view, needs.params.capability], ['compass', id])
  // The picture starts from this capability too, and not from the group round it.
  for (const a of [answer('outage', stops), answer('shockwave', stops), needs])
    assert.equal(draw(bank, a.view, a).values.capability, id, a.view)
  assert.deepEqual(
    ask(stops, bank).about.map((x) => [x.kind, x.id]),
    [
      ['capability', id],
      ['hours', undefined],
    ],
  )
})

test('a time, a time of day and a month go into their settings', () => {
  const hours = (text) => answer('outage', `What if Payment processing fails ${text}?`).params.hours
  for (const [text, n] of [
    ['for 8 hours', 8],
    ['for half a day', 12],
    ['for two days', 48],
    ['for a day', 24],
    ['for 90 minutes', 1.5],
  ])
    assert.equal(hours(text), n, text)
  const long = answer('outage', 'What if Payment processing fails for 3 days?')
  assert.equal(long.params.hours, 48)
  assert.match(long.doubts.join(), /48 hours at most.*72 hours/)
  assert.equal(answer('outage', 'What stops when Payment processing fails at 9 am?').params.start, '9')
  assert.equal(answer('forecast', 'How busy are we in March?').params.month, 3)
})

test('a domain is the part that the picture opens, and an outage stays in the complete model', () => {
  const { id } = bank.domains.find((d) => d.name === 'Risk and compliance')
  for (const question of [
    'Where is Risk and compliance weak?',
    'What do we spend on risk and compliance?',
    'Which gaps are in Risk and compliance?',
  ])
    assert.equal(first(question).focus, id, question)
  assert.equal(answer('outage', 'What stops when Risk and compliance fails?').focus, undefined)
})

test('a system, a product, a project and an owner are not capabilities', () => {
  const system = first('What happens if the payment hub goes down for 4 hours?')
  assert.deepEqual(system.params, { system: 'systems/payment-hub', hours: 4 })
  assert.equal(draw(bank, 'outage', system).values.system, 'systems/payment-hub')
  assert.deepEqual(first('What does the Home loan product use?').params, { product: 'home-loan' })
  const project = answer('table', 'Who must be in the room for Instant payments?')
  assert.deepEqual(project.params, { programme: 'instant-payments' })
  // `Risk` is a group of the model, but a team owns, and not a group.
  const units = read('models/retail-bank.json').sets.units.items
  for (const [question, name] of [
    ['What does the Risk team own?', 'Group risk'],
    ['Which weak capabilities does Operations own?', 'Group operations'],
    ['Which weak capabilities are owned by the finance team?', 'Group finance'],
  ]) {
    const asked = ask(question, bank)
    assert.ok(
      asked.about.some((x) => x.kind === 'item' && x.text.startsWith(name)),
      question,
    )
    const { ids } = find(filterOf(asked.answers[0].where, bank), bank)
    const own = units.find((u) => u.name === name).capabilities
    assert.ok(ids.length && ids.every((i) => own.includes(i)), question)
  }
})

test('a question that chooses capabilities has a filter with exactly these', () => {
  const value = (l, role) => bank.number([...bank.measures.values()].find((m) => m.role === role).id, l)
  for (const [question, fits] of [
    ['Which capabilities have a maturity below 2?', (l) => value(l, 'maturity') < 2],
    [
      'Which important capabilities have a maturity below 3?',
      (l) => value(l, 'maturity') < 3 && value(l, 'importance') >= 4,
    ],
  ]) {
    const { where, answers } = ask(question, bank)
    const own = bank.leaves.filter(fits).map((l) => l.id)
    assert.deepEqual([...find(filterOf(where, bank), bank).ids].sort(), own.sort(), question)
    assert.equal(answers[0].where, where)
  }
})

test('a spelling mistake does not lose the answer', () => {
  for (const [good, bad] of [
    ['Which capabilities are the most expensive?', 'Whcih capabilites are the most expnsive?'],
    ['Which gaps does nobody work on?', 'Wich gaps does nobdy work on?'],
    ['Where is our maturity too low?', 'Where is our matuirty too low?'],
    ['Which systems are at the end of support?', 'Which sytems are at the end of suport?'],
    ['What happens if Payment processing stops?', 'What happens if Payment procesing stops?'],
  ]) {
    const [a, b] = [ask(good, bank), ask(bad, bank)]
    assert.equal(b.answers[0]?.view, a.answers[0].view, bad)
    assert.deepEqual(b.answers[0].params, a.answers[0].params, bad)
    assert.equal(b.unknown, undefined, bad)
  }
  // A name that is not in the model is no mistake, and the person must know it.
  assert.deepEqual(ask('What happens if SAP stops?', bank).unknown, ['SAP'])
})

test('without a model it looks at the words only, and the same question gives the same answer', () => {
  assert.equal(ask('Where does the money go?').answers[0].view, 'territory')
  const question = 'Which important capabilities are weak and expensive?'
  assert.deepEqual(ask(question, bank), ask(question, bank))
  assert.equal(ask('Where are we weak?', bank, { limit: 2 }).answers.length, 2)
  for (const a of ask('Where are we weak?', bank, { family: 'quality' }).answers)
    assert.equal(a.family, 'quality')
})

test('an answer can be drawn with its settings, for each sample and each kind of question', async () => {
  for (const file of files.filter((f) => !f.startsWith('universal'))) {
    const atlas = await model(file.split('.')[0])
    const d = atlas.domains[0].name
    const l = atlas.leaves.at(-1).name
    for (const question of [
      `What happens if ${l} stops for 6 hours?`,
      `Where is ${d} weak?`,
      `Which expensive capabilities are weak?`,
      `What does ${l} need?`,
    ])
      for (const a of ask(question, atlas).answers) {
        if (a.ready) draw(atlas, a.view, a)
        else assert.ok(a.missing.length, `${file} ${question} ${a.view}`)
      }
  }
})

for (const file of files)
  test(`the questions that ${file} can answer have a true and different answer`, async () => {
    const atlas = await model(file.split('.')[0])
    const list = [...suggest(atlas)]
    assert.ok(list.length >= 2 && list.length <= 8, `${list.length} questions`)
    assert.equal(new Set(list.map((s) => s.question)).size, list.length)
    assert.equal(new Set(list.map((s) => s.headline.text)).size, list.length)
    const ready = new Set(overview(atlas).flatMap((s) => (s.ready ? [s.view] : [])))
    for (const s of list) {
      assert.ok(ready.has(s.view), s.view)
      assert.match(s.question, /^\p{Lu}.*\?$/u)
      // The word Finance has the letters of NaN, so the case counts for it.
      assert.doesNotMatch(s.headline.text, /^(none|no|nothing|0)\b|undefined/i)
      assert.doesNotMatch(s.headline.text, /NaN/)
      assert.ok(s.headline.proof.how, `${s.view} does not tell where its number comes from`)
      // The same question, typed by a person, gives the same picture first.
      const typed = ask(s.question, atlas)
      assert.equal(typed.answers[0]?.view, s.view, s.question)
      assert.equal(typed.unknown, undefined, s.question)
      // A question with a name in it has the setting, so the picture is about the same thing.
      const scene = draw(atlas, s.view, { params: s.params })
      const named = scene.params.find((p) => p.type === 'capability' && s.params?.[p.key])
      if (named && s.view === 'outage')
        assert.ok(s.question.includes(atlas.find(s.params[named.key]).name), s.question)
    }
  })

test('a question about a model with 3,073 capabilities is fast', async () => {
  const atlas = await model('universal-bank')
  ask('Where are we weak?', atlas)
  const list = questions.slice(0, 40)
  const from = performance.now()
  for (const q of list) ask(q.ask, atlas)
  const each = (performance.now() - from) / list.length
  assert.ok(each < 150, `${Math.round(each)} ms for each question`)
})

test('the words of the views are those of the website', () => {
  assert.ok(current(), 'Run node tools/words.mjs')
})
