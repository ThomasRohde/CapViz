import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ask, factOf, find, filterOf } from '../dist/answers.js'
import { createAtlas } from '../dist/capviz.js'

// A question about a part gets the number of this part, or no number. The number of the complete model is the worst
// answer to it, because it looks right. All numbers come from the file itself, and not from CapViz.

const file = JSON.parse(readFileSync('models/retail-bank.json', 'utf8'))
const bank = createAtlas(file)
const { sets } = file
/** Two units can have one capability, and a capability without a unit takes those of its group. */
const ownersOf = new Map()
for (const u of sets.units.items)
  for (const id of u.capabilities) ownersOf.set(id, [...(ownersOf.get(id) ?? []), u.name])
const leaves = []
const walk = (n, domain, owners) => {
  const own = ownersOf.get(n.id) ?? owners
  if (n.children?.length) for (const c of n.children) walk(c, domain, own)
  else leaves.push({ ...n, domain, owners: own ?? [] })
}
for (const root of file.roots) walk(root, root.name)
const sum = (list) => list.reduce((a, n) => a + n.spend, 0)
const mean = (list, key) => list.reduce((a, n) => a + n[key], 0) / list.length
const near = (a, b) => Math.abs(a - b) < 0.0051
const text = (question, atlas = bank) => ask(question, atlas).fact?.text
/** Numbers in a sentence, such as `1,457.68`. */
const numbers = (s) => (s.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []).map((x) => Number(x.replace(/,/g, '')))

/** The same numbers each time. */
function random(seed) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const conditions = [
  ['with a maturity below 3', (n) => n.maturity < 3],
  ['that are weak', (n) => n.maturity < 3],
  ['with maturity 2', (n) => n.maturity === 2],
  ['that have a maturity above 3', (n) => n.maturity > 3],
  ['with importance 4 or more', (n) => n.importance >= 4],
  ['that are important', (n) => n.importance >= 4],
  ['below target', (n) => n.maturity < n.target],
  ['that cost more than 5 million', (n) => n.spend > 5],
  ['with a target of 4', (n) => n.target === 4],
  ...['Technology and data', 'Risk and compliance', 'Banking operations'].map((d) => [
    'in ' + d,
    (n) => n.domain === d,
  ]),
  ...['Business customers', 'Group risk'].map((u) => ['of ' + u, (n) => n.owners.includes(u), u]),
]
/** A person can ask for these, and the data has nothing about them. */
const strange = [
  'that are blue',
  'that we outsource',
  'in Germany',
  'that nobody likes',
  'that start with a B',
  'with a purple label',
  'that robots from Mars run',
  'that we bought in 1999',
  'under regulation 17',
  'that Mister Holiday wants to sell',
  'with more than 40 meetings',
  'that are secret',
  'which the board discussed',
]
const amounts = [
  ['What is the total cost of the capabilities', sum],
  ['How much do we spend on capabilities', sum],
  ['What do the capabilities % cost', sum],
  ['What is the average maturity of the capabilities', (list) => mean(list, 'maturity')],
  ['How mature are the capabilities', (list) => mean(list, 'maturity')],
  ['What is the mean target of the capabilities', (list) => mean(list, 'target')],
]
const put = (start, words) => (start.includes('%') ? start.replace('%', words) : `${start} ${words}`) + '?'

test('an amount and one or two conditions give the number of the part, and all its rows', () => {
  const next = random(7)
  const pick = (list) => list[Math.floor(next() * list.length)]
  let given = 0
  const all = 400
  for (let i = 0; i < all; i++) {
    const [start, of] = pick(amounts)
    const [a, b] = [pick(conditions), pick(conditions)]
    // `In A and in B` is about both, and not about what is in the two of them.
    const place = ([words]) => /^(?:in|of) /.test(words)
    const two = i % 2 && a !== b && !(place(a) && place(b))
    const question = put(start, two ? `${a[0]} and ${b[0]}` : a[0])
    const part = leaves.filter((n) => a[1](n) && (!two || b[1](n)))
    const { fact } = ask(question, bank)
    if (!fact) continue
    given++
    if (!part.length) {
      assert.match(fact.text, /^No capability fits/, question)
      continue
    }
    // A unit alone has an equal part of a cost that it shares, and the proof has the number in full.
    const share = !two && a[2] && of === sum && sum(part.map((n) => ({ spend: n.spend / n.owners.length })))
    assert.ok(
      numbers(fact.text).some((x) => near(x, of(part)) || (share && near(x, share))),
      `${question} is ${of(part)}, and CapViz says: ${fact.text}`,
    )
    if (part.length === leaves.length) continue
    // The sentence tells what it counts, and the rows add up to it.
    assert.ok(!numbers(fact.text).some((x) => x > 10 && near(x, sum(leaves))), question + ' ' + fact.text)
    const ids = new Set(fact.proof.rows.map((r) => r.id))
    if (ids.has(part[0].id)) assert.equal(ids.size, part.length, question)
  }
  assert.ok(given >= all * 0.9, `Only ${given} of ${all} questions have a number`)
})

test('a condition that CapViz does not know never gives a number, and CapViz says so', () => {
  const next = random(11)
  const pick = (list) => list[Math.floor(next() * list.length)]
  const counts = [
    'How many capabilities do we have',
    'How many systems do we have',
    'How many units are there',
  ]
  const starts = [
    ...amounts.map((a) => a[0]),
    ...counts,
    'What is our total spend on things',
    'What does Technology and data cost for the ones',
    'Which domain has the highest cost of capabilities',
  ]
  for (const start of starts)
    for (const words of strange) {
      const question = put(start, words)
      const asked = ask(question, bank)
      assert.equal(asked.fact, undefined, `${question} ${asked.fact?.text}`)
      assert.equal(factOf(question, bank), undefined, question)
      // A ranking has its picture, and that is no number.
      const ranking = start.startsWith('Which')
      assert.ok(
        ranking || asked.lacks || asked.unknown?.length || !asked.answers.length,
        `${question} has no note`,
      )
    }
  // One condition that CapViz knows does not hide the other one.
  for (let i = 0; i < 150; i++) {
    const [known] = pick(conditions)
    const other = pick(strange)
    const words = next() < 0.5 ? `${known} and ${other}` : `${other} and ${known}`
    const question = put(pick(starts), words)
    assert.equal(ask(question, bank).fact, undefined, `${question} ${text(question)}`)
  }
})

test('one word before the capabilities chooses too', () => {
  const total = sum(leaves)
  for (const word of 'blue secret outsourced German regulated manual seasonal duplicate critical weak new'.split(
    ' ',
  )) {
    const found = text(`What is the total cost of our ${word} capabilities?`)
    if (found) assert.ok(!numbers(found).some((x) => near(x, total)), `${word}: ${found}`)
  }
  assert.match(text('How many capabilities do we have?'), new RegExp(`\\b${leaves.length}\\b`))
  // These words say how a person wants the number, and not which part.
  for (const words of ['in total', 'altogether', 'per year', 'right now', 'please'])
    assert.ok(
      numbers(text(`How much do we spend ${words}?`)).some((x) => near(x, total)),
      words,
    )
})

test('a note names the words that no number can use', () => {
  assert.match(
    ask('How many systems do we sell?', bank).lacks,
    /^CapViz has no number for this question\. It cannot use these words with the number: “sell”\.$/,
  )
  // An average is no ranking, and `support` can be a noun.
  const list = file.roots.map((r) => sum(leaves.filter((n) => n.domain === r.name)))
  const each = sum(leaves) / list.length
  assert.ok(numbers(text('What is the average cost per domain?')).some((x) => near(x, each)))
  assert.equal(text('How many systems have support?'), undefined)
})

test('a part has a mark in the picture for the same capabilities', () => {
  const part = leaves.filter((n) => n.maturity < 3 && n.domain === 'Technology and data')
  const fact = factOf('How much do we spend on the weak capabilities in Technology and data?', bank)
  assert.ok(numbers(fact.text).some((x) => near(x, sum(part))))
  assert.match(fact.text, /^The \d+ capabilities in Technology and data with maturity below 3 have /)
  assert.deepEqual([...fact.nodes].sort(), part.map((n) => n.id).sort())
  const { where } = fact.look
  assert.deepEqual([...find(filterOf(where, bank), bank).ids].sort(), part.map((n) => n.id).sort())
})

test('who owns something has names with their numbers', () => {
  const inside = leaves.filter((n) => n.domain === 'Banking operations')
  const count = new Map()
  for (const n of inside) for (const o of n.owners) count.set(o, (count.get(o) ?? 0) + 1)
  const [[first, most]] = [...count].sort((a, b) => b[1] - a[1])
  for (const question of [
    'Who owns Banking operations?',
    'Who is responsible for Banking operations?',
    'who do i call about Banking operations',
    'who looks after Banking operations',
  ]) {
    const { fact } = ask(question, bank)
    assert.ok(fact.text.includes(first) && numbers(fact.text).includes(most), `${question} ${fact.text}`)
    assert.equal(fact.proof.rows.length, count.size, question)
  }
  const one = leaves.find((n) => n.owners.length === 1)
  assert.ok(text(`Who owns ${one.name}?`).endsWith(one.owners[0]), text(`Who owns ${one.name}?`))
})

test('a system without a cost of its own says so first, and the sentence names what the number is', () => {
  for (const question of [
    'What does Core banking cost?',
    'Which system costs the most?',
    'What do our systems cost?',
  ]) {
    const { fact, lacks } = ask(question, bank)
    assert.match(lacks, /^Your data has no cost of the systems themselves\. The number is /, question)
    assert.match(fact.text, /capabilities/, question)
  }
  // The maturity of the work is what a question about the maturity of a system wants.
  assert.equal(ask('What is the maturity of Core banking?', bank).lacks, undefined)
  assert.match(text('What is the maturity of Core banking?'), /of the capabilities of Core banking is /)
})

test('a column and a date of a list choose its items', () => {
  const ageing = sets.systems.items.filter((s) => s.state === 'ageing')
  for (const question of ['How many old systems do we have?', 'Which systems are ageing?'])
    assert.match(
      text(question),
      new RegExp(`^${ageing.length} of the ${sets.systems.items.length} systems`),
    )
  const { items } = sets.programmes
  const by = (test) => items.filter(test).length || 'None'
  const [all, now] = [items.length, '2026-12']
  for (const [question, n] of [
    ['How many programmes finish next year?', by((p) => p.end.startsWith('2027'))],
    ['How many programmes start in 2027?', by((p) => p.start.startsWith('2027'))],
    ['How many programmes are running right now?', by((p) => p.start.slice(0, 7) <= now && p.end >= now)],
    ['How many programmes have not started yet?', by((p) => p.start.slice(0, 7) > now)],
    ['How many programmes have we finished?', by((p) => p.end.slice(0, 7) < now)],
  ])
    assert.match(text(question), new RegExp(`^${n} of the ${all} `), question)
})

test('the data does not know a cost or a maturity of an earlier date, and CapViz says so', () => {
  for (const question of [
    'Are we getting better or worse?',
    'Has our maturity improved since last year?',
    'Are we spending more on Technology and data than last year?',
    'Which programmes are over budget?',
    'What would it cost to fix our gaps?',
  ]) {
    const { fact, lacks } = ask(question, bank)
    assert.equal(fact, undefined, question)
    assert.match(lacks ?? '', /^Your data says nothing about /, question)
  }
})

test('the words of a tired person give the same answer as plain words', () => {
  for (const [tired, plain] of [
    ['whats our total spend', 'What is our total spend?'],
    ['how much do we burn on the weak bits', 'How much do we spend on the weak capabilities?'],
    ['how mature is the stuff Group risk looks after', 'How mature are the capabilities of Group risk?'],
    [
      'is Technology and data in better shape than Risk and compliance',
      'Is Technology and data more mature than Risk and compliance?',
    ],
    ["who's got the most stuff", 'Who has the most capabilities?'],
    ['which domain has most of our systems', 'Which domain has the most systems?'],
    ['wheres most of our money going', 'Which domain has the highest cost?'],
  ]) {
    assert.ok(text(plain), plain)
    assert.equal(text(tired), text(plain), tired)
  }
  for (const [tired, plain] of [
    ["what's on Group risk's plate", 'Which capabilities does Group risk own?'],
    ['which bits are worse than 2.5', 'Which capabilities have a maturity below 2.5?'],
    [
      'do we have anything that costs more than 10 million',
      'Which capabilities cost more than 10 million?',
    ],
  ]) {
    assert.ok(ask(plain, bank).where, plain)
    assert.equal(ask(tired, bank).where, ask(plain, bank).where, tired)
  }
})

test('is this the first one of its kind? yes or no', () => {
  const [low, ...rest] = file.roots
    .map((r) => ({
      name: r.name,
      v: mean(
        leaves.filter((n) => n.domain === r.name),
        'maturity',
      ),
    }))
    .sort((a, b) => a.v - b.v)
  assert.match(text(`Is ${low.name} our weakest domain?`), new RegExp(`^Yes: ${low.name} has `))
  assert.match(text(`Is ${rest.at(-1).name} our weakest domain?`), new RegExp(`^No: ${low.name} has `))
})

test('a number of best or worst things gets this number of names, and a total of them is their sum', () => {
  const domains = file.roots
    .map((r) => ({ name: r.name, spend: sum(leaves.filter((l) => l.domain === r.name)) }))
    .sort((a, b) => b.spend - a.spend)
  for (const [question, n] of [
    ['What are the top 3 domains by cost?', 3],
    ['Which 4 domains cost the most?', 4],
    ['Top 5 domains by yearly spend', 5],
  ]) {
    const said = text(question)
    assert.ok(said, question)
    domains.forEach((d, i) => assert.equal(said.includes(d.name), i < n, `${question} ${d.name}`))
  }
  const cheapest = text('What is the total cost of the 3 cheapest domains?')
  assert.ok(near(numbers(cheapest)[1], sum(domains.slice(-3))), cheapest)
  const top = [...leaves].sort((a, b) => b.spend - a.spend).slice(0, 10)
  const ten = text('How much do we spend on the ten most expensive capabilities?')
  assert.equal(numbers(ten)[0], 10)
  assert.ok(near(numbers(ten)[1], sum(top)), ten)
  // A number that chooses something else does not go away.
  const weak = text('How many of the top 5 domains are weak?')
  assert.equal(weak, undefined)
})

test('a domain with an amount of its own keeps it in the total, and the proof tells what its capabilities have', () => {
  const kid = (name, cost, maturity) => ({ name, cost, maturity })
  const own = createAtlas({
    measures: {
      cost: { type: 'number', unit: 'MDKK', aggregate: 'sum', role: 'cost' },
      maturity: { type: 'number', aggregate: 'mean', role: 'maturity', domain: [1, 5] },
    },
    roots: [
      {
        name: 'Payments',
        cost: 100,
        maturity: 2,
        children: [kid('Cards', 30, 4), kid('Transfers', 10, 4)],
      },
      { name: 'Risk', cost: 50, children: [kid('Fraud', 5, 3), kid('Audit', 0, 3)] },
    ],
  })
  const { fact } = ask('What is our total cost?', own)
  assert.equal(fact.text, 'The total cost is 150 MDKK')
  assert.match(fact.proof.how, /Some groups have a cost of their own.* add up to 45 MDKK/)
  assert.deepEqual(
    fact.proof.rows.map((r) => r.values),
    [
      [100, 66.7],
      [50, 33.3],
    ],
  )
  const one = ask('What does Payments cost?', own).fact
  assert.match(one.text, /^Payments has 100 MDKK of cost, 67% of the total/)
  assert.match(one.proof.how, /gives 100 MDKK to Payments itself.* add up to 40 MDKK/)
  const mean = ask('What is our average maturity?', own).fact
  assert.equal(mean.text, 'The mean maturity is 2.5')
  assert.match(mean.proof.how, /have a mean of 3.5/)
  assert.match(
    ask('Which domain costs the most?', own).fact.proof.how,
    /A group with a cost of its own keeps it/,
  )
})

test('two sides of a comparison, a limit that is a name, and the average', () => {
  const part = (name) => leaves.filter((l) => l.domain === name)
  const domains = file.roots
    .map((r) => ({ name: r.name, spend: sum(part(r.name)), maturity: mean(part(r.name), 'maturity') }))
    .sort((a, b) => b.spend - a.spend)
  const [first, second, third, fourth] = domains
  // `Together` adds up the side that has more names, and the answer has both sums.
  const both = text(`Does ${first.name} cost more than ${third.name} and ${fourth.name} together?`)
  assert.ok(both.startsWith(first.spend > third.spend + fourth.spend ? 'Yes: ' : 'No: '), both)
  assert.ok(
    near(numbers(both)[0], first.spend) && near(numbers(both).at(-1), third.spend + fourth.spend),
    both,
  )
  const left = text(`Do ${second.name} and ${third.name} cost more than ${first.name}?`)
  assert.ok(left.startsWith(second.spend + third.spend > first.spend ? 'Yes: ' : 'No: '), left)
  assert.match(left, / together, and /)
  // Another domain can be the limit.
  const more = text(`Which domains cost more than ${third.name}?`)
  assert.match(
    more,
    new RegExp(`^2 of the ${domains.length - 1} other domains have a higher yearly spend than`),
  )
  assert.ok(more.includes(first.name) && more.includes(second.name) && !more.includes(fourth.name), more)
  const weaker = text(`Which domains are weaker than ${first.name}?`)
  const low = domains.filter((d) => d.maturity.toFixed(2) < first.maturity.toFixed(2))
  assert.ok(weaker.startsWith(`${low.length || 'None'} of the ${domains.length - 1} other`), weaker)
  // The average of a scale is that of the model, and the average of an amount is that of the domains.
  const all = mean(leaves, 'maturity')
  const average = text(`Is ${first.name} weaker than average?`)
  assert.ok(average.startsWith(first.maturity.toFixed(2) < all.toFixed(2) ? 'Yes: ' : 'No: '), average)
  assert.ok(near(numbers(average).at(-1), all), average)
  const costly = text(`Is ${first.name} more expensive than the average domain?`)
  assert.ok(near(numbers(costly).at(-1), sum(leaves) / domains.length), costly)
  const apart = text(`What is the difference in yearly spend between ${first.name} and ${second.name}?`)
  assert.ok(near(numbers(apart).at(-1), Number((first.spend - second.spend).toFixed(2))), apart)
})

test('a choice of capabilities stays in a count, in a comparison and in a part of a part', () => {
  const weak = (l) => l.maturity < 3
  const part = (name) => leaves.filter((l) => l.domain === name)
  const counts = file.roots
    .map((r) => ({ name: r.name, n: part(r.name).filter(weak).length }))
    .sort((a, b) => b.n - a.n)
  const [first, second] = counts
  const more = text(`Does ${first.name} have more weak capabilities than ${second.name}?`)
  assert.deepEqual(
    numbers(more).filter((n) => n !== 3),
    [first.n, second.n].filter((n) => n !== 3),
    more,
  )
  assert.ok(more.startsWith(first.n > second.n ? 'Yes: ' : 'No: '), more)
  assert.match(more, /capabilit(?:y|ies) with maturity below 3/)
  // `How much of the cost of X` is a part of X, and not of the model.
  const cost = part(first.name)
  const of = text(`What percentage of the yearly spend of ${first.name} is in weak capabilities?`)
  assert.ok(
    near(
      numbers(of).find((n) => near(n, sum(cost.filter(weak)))),
      sum(cost.filter(weak)),
    ),
    of,
  )
  assert.match(of, new RegExp(`${Math.round((100 * sum(cost.filter(weak))) / sum(cost))}%$`), of)
  // The most expensive capability is in one domain, and this is not the most expensive domain by itself.
  const top = [...leaves].sort((a, b) => b.spend - a.spend)[0]
  const holder = text('Which domain has the most expensive capability?')
  assert.ok(holder.startsWith(top.domain) && holder.includes(top.name), holder)
  // Among the first ten.
  const ten = [...leaves].sort((a, b) => b.spend - a.spend).slice(0, 10)
  const among = text('How many of the 10 most expensive capabilities are weak?')
  assert.ok(among.startsWith(`${ten.filter(weak).length || 'None'} of the 10 capabilities`), among)
  const some = text('Which domains have no weak capabilities?')
  const none = counts.filter((c) => !c.n)
  assert.ok(none.length ? none.every((c) => some.includes(c.name)) : some.startsWith('All '), some)
})

test('one name in two domains needs its domain', () => {
  const twins = createAtlas({
    measures: { cost: { label: 'Cost', type: 'number', unit: 'MDKK', aggregate: 'sum', role: 'cost' } },
    roots: [
      {
        name: 'School',
        children: [
          { name: 'Cleaning', cost: 5 },
          { name: 'Teaching', cost: 20 },
        ],
      },
      {
        name: 'Roads',
        children: [
          { name: 'Cleaning', cost: 3 },
          { name: 'Repair', cost: 9 },
        ],
      },
    ],
  })
  const asked = ask('How much does Cleaning cost?', twins)
  assert.equal(asked.fact, undefined)
  assert.match(asked.lacks, /^2 capabilities have the name Cleaning: in School and Roads\./)
  assert.match(text('How much does Cleaning in Roads cost?', twins), /^Cleaning in Roads has 3 MDKK/)
  assert.match(text('How much does Teaching cost?', twins), /^Teaching has 20 MDKK/)
})

test('a word that no answer uses is in the answer of CapViz', () => {
  for (const [question, word] of [
    ['Which domain has the most expensive weak capabilities?', 'weak'],
    ['Which owners work in Payments and Risk and compliance?', 'Payments'],
    ['Is Payments the second most expensive domain?', 'second'],
  ]) {
    const { fact, where, lacks = '', unknown = [] } = ask(question, bank)
    assert.equal(fact ?? where, undefined, question)
    assert.ok(lacks.includes(word) || unknown.includes(word), `${question} ${lacks} ${unknown}`)
  }
})

test('a domain with the name of a measure is a place, and the question wants a number of capabilities', () => {
  const twin = createAtlas({
    name: 'Twin',
    measures: { Governance: { label: 'Governance', aggregate: 'mean', domain: [1, 5] } },
    roots: ['Governance', 'Teaching'].map((name, i) => ({
      id: 'r' + i,
      name,
      children: [1, 2].map((n) => ({ id: `r${i}-${n}`, name: `${name} work ${n}`, Governance: n + i })),
    })),
    sets: {
      units: {
        label: 'Owners',
        role: 'units',
        items: [{ name: 'Central office', capabilities: ['r0-1', 'r1-1'] }],
      },
    },
  })
  const asked = ask('How many capabilities in Governance are not owned by Central office?', twin)
  assert.equal(asked.fact, undefined)
  assert.deepEqual([...find(filterOf(asked.where, twin), twin).ids], ['r0-2'])
})
