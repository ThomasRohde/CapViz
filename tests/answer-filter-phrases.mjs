import { readFileSync } from 'node:fs'

// Phrases that people type to choose capabilities, and what they mean. The meaning is a test on the plain JSON.

const read = (name) => JSON.parse(readFileSync(new URL(`../models/${name}.json`, import.meta.url), 'utf8'))
const bank = read('retail-bank')
const idsOf = (item) => item.capabilities.map((c) => c.capability ?? c)

/** The capabilities of the last level, each with its path and the items of the sets that it is in. */
export function rowsOf(model) {
  const rows = []
  const walk = (node, path) => {
    const here = [...path, node]
    if (node.children?.length) for (const child of node.children) walk(child, here)
    else rows.push({ ...node, path: here, in: {} })
  }
  for (const root of model.roots) walk(root, [])
  for (const [id, set] of Object.entries(model.sets ?? {}))
    for (const row of rows)
      row.in[id] = set.items
        .filter((item) => idsOf(item).some((c) => row.path.some((p) => p.id === c)))
        .map((item) => item.name)
  return rows
}
export const inside = (r, name) => r.path.some((p) => p.name === name || p.short === name)
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
const gap = (r) => r.target - r.maturity

// The same bank with people as owners, and some names that look like words of a filter.
const people = ['Anna Berg', 'Jonas Holm', 'Chen Wei', 'Anne Dahl']
const withPeople = structuredClone(bank)
{
  const all = rowsOf(bank)
  withPeople.sets = {
    ...bank.sets,
    units: {
      label: 'Owners',
      role: 'units',
      items: people.map((name, i) => ({
        id: name.toLowerCase().replace(' ', '-'),
        name,
        // Each tenth capability has no owner.
        capabilities: all.filter((_, k) => k % 10 !== 9 && k % people.length === i).map((r) => r.id),
      })),
    },
  }
}
const leaf = (id, name, maturity, importance, spend) => ({
  id,
  name,
  maturity,
  target: 4,
  importance,
  spend,
})
const tricky = {
  id: 'tricky',
  name: 'Names like words',
  measures: bank.measures,
  roots: [
    {
      id: 'a',
      name: 'Signals',
      children: [
        leaf('a1', 'Weak signals', 4, 2, 3),
        leaf('a2', 'Gap analysis', 2, 5, 1),
        leaf('a3', 'Important customers', 3, 1, 12),
      ],
    },
    {
      id: 'b',
      name: 'Cost control',
      children: [
        leaf('b1', 'High value payments', 2, 4, 2),
        leaf('b2', 'Target setting', 1, 1, 1),
        leaf('b3', 'Expensive goods', 5, 5, 4),
      ],
    },
  ],
}
export const models = { bank, people: withPeople, tricky, hospital: read('city-hospital') }

const weak = (r) => r.maturity < 3
const key = (r) => r.importance >= 4
const owner = (r, name) => r.in.units.includes(name)
/** The first ones of a list, with a test that there is no tie at the end. */
const top = (n, value) => (r, all) => {
  const row = [...all].sort((a, b) => value(b) - value(a))
  if (value(row[n - 1]) === value(row[n])) throw new Error('The test needs a list without a tie')
  return row.indexOf(all.find((x) => x.id === r.id)) < n
}

/** Phrases with a filter: the model, the words, and the test for one capability. */
export const filters = [
  ['bank', 'Only the weak and important ones', (r) => weak(r) && key(r)],
  ['bank', 'weak and important', (r) => weak(r) && key(r)],
  ['bank', 'WEAK AND IMPORTANT', (r) => weak(r) && key(r)],
  ['bank', 'important but weak', (r) => weak(r) && key(r)],
  ['bank', 'Show me the weak capabilities', weak],
  ['bank', 'the important ones', key],
  ['bank', 'Mark the weak ones', weak],
  ['bank', 'I only want the important ones', key],
  ['bank', 'Which capabilities are weak and important?', (r) => weak(r) && key(r)],
  [
    'bank',
    'Please give me the list of weak capabilities in Sales and service',
    (r) => weak(r) && inside(r, 'Sales and service'),
  ],
  ['bank', 'weak but not important', (r) => weak(r) && !key(r)],
  ['bank', 'not weak', (r) => !weak(r)],
  ['bank', 'maturity below 3', weak],
  ['bank', 'maturity under 2.5', (r) => r.maturity < 2.5],
  ['bank', 'maturity less than 2', (r) => r.maturity < 2],
  ['bank', 'maturity of 2', (r) => r.maturity === 2],
  ['bank', 'maturity 2 or less', (r) => r.maturity <= 2],
  ['bank', 'maturity at least 4', (r) => r.maturity >= 4],
  ['bank', 'maturity between 2 and 3', (r) => r.maturity >= 2 && r.maturity <= 3],
  ['bank', 'maturity > 3', (r) => r.maturity > 3],
  ['bank', 'maturity<3 and importance>=4', (r) => weak(r) && key(r)],
  ['bank', 'maturity 1.5', (r) => r.maturity === 1.5],
  ['bank', 'maturity 1,5', (r) => r.maturity === 1.5],
  ['bank', 'maturity 1.5 or 2', (r) => r.maturity === 1.5 || r.maturity === 2],
  ['bank', 'a maturity of 3 or more', (r) => r.maturity >= 3],
  ['bank', 'What capabilities have a maturity below 2?', (r) => r.maturity < 2],
  ['bank', 'List all capabilities with maturity 4', (r) => r.maturity === 4],
  ['bank', 'importance 5', (r) => r.importance === 5],
  ['bank', 'strategic importance of 5', (r) => r.importance === 5],
  ['bank', 'strategic importance 4 or higher and yearly spend above 5', (r) => key(r) && r.spend > 5],
  ['bank', 'spend above 10', (r) => r.spend > 10],
  ['bank', 'costs more than 10 million', (r) => r.spend > 10],
  ['bank', 'cost over EUR 10m', (r) => r.spend > 10],
  ['bank', 'more than 10 million euro', (r) => r.spend > 10],
  ['bank', 'Which ones cost more than 10 million?', (r) => r.spend > 10],
  ['bank', 'cost between 5 and 10 million', (r) => r.spend >= 5 && r.spend <= 10],
  ['bank', 'the 10 most expensive', top(10, (r) => r.spend)],
  ['bank', 'the ten most expensive capabilities', top(10, (r) => r.spend)],
  ['bank', 'top 10 by cost', top(10, (r) => r.spend)],
  ['bank', 'the 3 weakest', top(3, (r) => -r.maturity)],
  ['bank', 'the three least mature ones', top(3, (r) => -r.maturity)],
  ['bank', 'everything in Payments', (r) => inside(r, 'Payments')],
  ['bank', 'capabilities in Risk and compliance', (r) => inside(r, 'Risk and compliance')],
  ['bank', 'weak ones in Technology and data', (r) => weak(r) && inside(r, 'Technology and data')],
  [
    'bank',
    'important and weak, in Banking operations',
    (r) => weak(r) && key(r) && inside(r, 'Banking operations'),
  ],
  [
    'bank',
    'weak capabilities in Payments or Lending',
    (r) => weak(r) && (inside(r, 'Payments') || inside(r, 'Lending')),
  ],
  ['bank', 'not in Technology and data', (r) => !inside(r, 'Technology and data')],
  ['bank', 'weak, but not in Technology and data', (r) => weak(r) && !inside(r, 'Technology and data')],
  ['bank', 'below target', (r) => gap(r) > 0],
  ['bank', 'more than 2 points below target', (r) => gap(r) > 2],
  ['bank', '2 points or more below target', (r) => gap(r) >= 2],
  ['bank', 'a gap of 2 or more', (r) => gap(r) >= 2],
  ['bank', 'used by Home loan', (r) => r.in.products.includes('Home loan')],
  ['bank', 'in the product Card payment', (r) => r.in.products.includes('Card payment')],
  ['bank', 'without a product', (r) => !r.in.products.length],
  ['bank', 'in no product', (r) => !r.in.products.length],
  ['bank', 'owned by Group risk', (r) => owner(r, 'Group risk')],
  ['bank', 'weak and owned by Personal customers', (r) => weak(r) && owner(r, 'Personal customers')],
  ['bank', 'Group risk or Group finance', (r) => owner(r, 'Group risk') || owner(r, 'Group finance')],
  ['bank', 'the weak ones of Group risk', (r) => weak(r) && owner(r, 'Group risk')],
  ['bank', 'on Core banking', (r) => r.in.systems.includes('Core banking')],
  ['bank', 'weak capabilities on Core banking', (r) => weak(r) && r.in.systems.includes('Core banking')],
  ['bank', 'an impact tolerance of 4 hours or less', (r) => r.tolerance <= 4],
  ['bank', 'tolerance below 1 day', (r) => r.tolerance < 24],
  ['bank', 'last assessed before 2026', (r) => r.assessed < '2026'],
  ['bank', 'assessed in 2024', (r) => r.assessed.startsWith('2024')],
  ['bank', 'with risk in the name', (r) => /risk/i.test(r.name + (r.short ?? ''))],
  ['people', 'Only the weak and important ones of Anna', (r) => weak(r) && key(r) && owner(r, 'Anna Berg')],
  [
    'people',
    'Only the weak and important ones of Anna Berg.',
    (r) => weak(r) && key(r) && owner(r, 'Anna Berg'),
  ],
  ['people', 'the weak ones of anna berg', (r) => weak(r) && owner(r, 'Anna Berg')],
  ['people', "Anna's weak capabilities", (r) => weak(r) && owner(r, 'Anna Berg')],
  ['people', 'owner Anna Berg', (r) => owner(r, 'Anna Berg')],
  ['people', 'owned by Anna or Jonas', (r) => owner(r, 'Anna Berg') || owner(r, 'Jonas Holm')],
  ['people', 'Anna and Jonas', (r) => owner(r, 'Anna Berg') || owner(r, 'Jonas Holm')],
  ['people', 'everything that Jonas owns', (r) => owner(r, 'Jonas Holm')],
  ['people', 'weak and important, owner Chen', (r) => weak(r) && key(r) && owner(r, 'Chen Wei')],
  ['people', 'without an owner', (r) => !r.in.units.length],
  ['people', 'weak and without an owner', (r) => weak(r) && !r.in.units.length],
  ['people', 'not Anna Berg', (r) => !owner(r, 'Anna Berg')],
  [
    'people',
    'the important ones of Anna in Payments',
    (r) => key(r) && owner(r, 'Anna Berg') && inside(r, 'Payments'),
  ],
  ['tricky', 'everything in Cost control', (r) => inside(r, 'Cost control')],
  ['tricky', 'the weak ones in Cost control', (r) => weak(r) && inside(r, 'Cost control')],
  ['tricky', 'the weak and important ones in Signals', (r) => weak(r) && key(r) && inside(r, 'Signals')],
  ['hospital', 'performance below 50%', (r) => r.performance < 50],
  ['hospital', 'high risk', (r) => r.risk === 'High'],
  ['hospital', 'priority 5 and performance under 50', (r) => r.priority === 5 && r.performance < 50],
  ['hospital', 'more than 100 staff', (r) => r.staff > 100],
  ['hospital', 'in the project Flow first', (r) => r.in.projects.includes('Flow first')],
  // The list has the count, so it is an answer to this question.
  ['bank', 'How many capabilities are weak?', weak],
  ['bank', 'weak Payments', (r) => weak(r) && inside(r, 'Payments')],
  [
    'bank',
    'weak and important, not owned by Group risk',
    (r) => weak(r) && key(r) && !owner(r, 'Group risk'),
  ],
  ['bank', 'cost less than EUR 700k', (r) => r.spend < 0.7],
  ['bank', 'cost above €5m', (r) => r.spend > 5],
  ['bank', 'cost above 10,000,000', (r) => r.spend > 10],
  ['bank', 'maturity not below 3', (r) => !weak(r)],
  ['bank', 'maturity 1.5, 2 or 2.5', (r) => [1.5, 2, 2.5].includes(r.maturity)],
  ['bank', 'maturity below average', (r, all) => r.maturity < mean(all.map((x) => x.maturity))],
  ['bank', 'above average cost', (r, all) => r.spend > mean(all.map((x) => x.spend))],
  ['bank', 'maturity below target', (r) => gap(r) > 0],
  ['bank', 'all but the weak ones', (r) => !weak(r)],
  [
    'bank',
    'in the product Card payment and weak',
    (r) => r.in.products.includes('Card payment') && weak(r),
  ],
  ['bank', 'not weak and important', (r) => !weak(r) && key(r)],
  [
    'people',
    'weak ones of Anna and Jonas',
    (r) => weak(r) && !r.in.units.every((u) => !/^(Anna|Jonas)/.test(u)),
  ],
  ['people', 'without Anna', (r) => !owner(r, 'Anna Berg')],
  ['bank', 'with two systems', (r) => r.in.systems.length === 2],
  ['bank', 'more than one owner', (r) => r.in.units.length > 1],
  ['bank', 'weak and with at least two systems', (r) => weak(r) && r.in.systems.length >= 2],
  ['bank', 'that use three or more systems', (r) => r.in.systems.length >= 3],
  ['bank', 'supported by several systems', (r) => r.in.systems.length > 1],
  ['bank', 'with fewer than two systems', (r) => r.in.systems.length < 2],
  ['hospital', 'risk high or medium', (r) => r.risk !== 'Low'],
  ['hospital', 'performance between 50% and 70%', (r) => r.performance >= 50 && r.performance <= 70],
]

/** One name alone is a search. The app finds the capability or the owner, and does not make a filter. */
export const searches = [
  ['bank', 'Payments'],
  ['bank', 'Risk and compliance'],
  ['people', 'Anna Berg'],
  ['people', 'Anna'],
  ['tricky', 'Weak signals'],
  ['tricky', 'weak signals'],
  ['tricky', 'Gap analysis'],
  ['tricky', 'High value payments'],
  ['tricky', 'Important customers'],
  ['tricky', 'Target setting'],
]
/** A person can mean a choice with these, but the reader does not know it. No filter is better than a wrong one. */
export const open = [
  ['bank', 'that need Payment processing'],
  ['bank', 'weak or important'],
  ['bank', 'neither weak nor important'],
  ['bank', 'the weak ones and the important ones'],
  ['bank', 'the weakest in every domain'],
  ['bank', 'top 3 per domain'],
  ['bank', 'maturity below the average of Payments'],
  ['bank', 'maturity -1'],
  ['bank', 'cost more than last year'],
  ['bank', 'cheaper than Payments'],
  ['bank', "don't show the weak ones"],
  ['bank', 'hide the weak ones'],
  ['bank', 'half of the weak ones'],
  ['bank', 'weak domains'],
  ['bank', 'weak owners'],
  ['bank', 'below 3'],
  ['bank', 'weak in 2024'],
]

/** Phrases that ask for something else. A filter would be a wrong answer. */
export const others = [
  ['bank', 'Where does the money go?'],
  ['bank', 'What happens when payments stops?'],
  ['bank', 'What if Payments stops for 8 hours?'],
  ['bank', 'Show me the map'],
  ['bank', 'Show me the money'],
  ['bank', 'Who owns Payments?'],
  ['bank', 'How mature are we?'],
  ['bank', 'Where should we invest?'],
  ['bank', 'What is the weakest domain?'],
  ['bank', 'Which domain is the weakest?'],
  ['bank', 'Why is Payments weak?'],
  ['bank', 'Is Payments weak?'],
  ['bank', 'Compare Payments and Lending'],
  ['bank', 'Make a slide'],
  ['bank', 'Draw a heat map'],
  ['bank', 'What does Payments cost?'],
  ['bank', 'When do we reach our targets?'],
  ['bank', 'Who must be in the room for this change?'],
  ['bank', 'What changed since last year?'],
  ['bank', 'Which products use Payments?'],
  ['bank', 'hello'],
  ['bank', ''],
  ['bank', '   '],
  ['bank', 'asdf qwerty'],
  ['bank', 'Export to Excel'],
  ['bank', 'Make it blue'],
  ['bank', 'Thank you'],
  ['bank', 'Do we spend on what matters?'],
  ['bank', 'Which teams do the same work?'],
  ['bank', 'What does Home loan need?'],
  ['people', 'How much does Anna spend?'],
  ['people', 'Who is Anna?'],
  ['bank', 'What is our biggest risk?'],
  ['bank', 'Can AI help us?'],
  ['bank', 'Print the map'],
  ['bank', 'colour by maturity'],
  ['bank', 'sort by cost'],
  ['bank', 'the weather tomorrow'],
  ['bank', 'We have a new strategy'],
  ['bank', 'the weak ones of Beatrice'],
  ['bank', 'capabilities that nobody likes'],
]
