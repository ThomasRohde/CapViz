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
  [
    'bank',
    'that need Payment processing',
    (r) => bank.links.some((l) => l.from === 'payment-processing' && l.to === r.id),
  ],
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
  ['people', 'Anna Berg', (r) => owner(r, 'Anna Berg')],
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
  ['tricky', 'Weak signals', (r) => r.id === 'a1'],
  ['tricky', 'Gap analysis', (r) => r.id === 'a2'],
  ['tricky', 'High value payments', (r) => r.id === 'b1'],
  ['tricky', 'everything in Cost control', (r) => inside(r, 'Cost control')],
  ['tricky', 'the weak ones in Cost control', (r) => weak(r) && inside(r, 'Cost control')],
  ['tricky', 'the weak and important ones in Signals', (r) => weak(r) && key(r) && inside(r, 'Signals')],
  ['hospital', 'performance below 50%', (r) => r.performance < 50],
  ['hospital', 'high risk', (r) => r.risk === 'High'],
  ['hospital', 'priority 5 and performance under 50', (r) => r.priority === 5 && r.performance < 50],
  ['hospital', 'more than 100 staff', (r) => r.staff > 100],
  ['hospital', 'in the project Flow first', (r) => r.in.projects.includes('Flow first')],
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
  ['bank', 'How many capabilities are weak?'],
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
