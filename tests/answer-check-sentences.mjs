import { readFileSync } from 'node:fs'

// Sentences that people and language models write on a slide, and what the data says about them. Each truth is
// computed here from the plain JSON. No code of the library is used. `open` is a sentence that no data here can tell.

export const open = 'open'
const read = (name) => JSON.parse(readFileSync(new URL(`../models/${name}.json`, import.meta.url), 'utf8'))
export const sum = (list) => list.reduce((a, b) => a + b, 0)
export const mean = (list) => sum(list) / list.length
/** A number in a sentence is true when the value rounds to it. A value in the middle can go both ways. */
export const reads = (value, told, digits = 0) => Math.abs(value - told) <= 0.5 * 10 ** -digits + 1e-9

/** A model as a plain list, with all names. */
export function plain(model) {
  const all = []
  const walk = (node, path) => {
    const here = [...path, node]
    all.push({ node, path: here, last: !node.children?.length })
    for (const child of node.children ?? []) walk(child, here)
  }
  for (const root of model.roots) walk(root, [])
  const leaves = all.filter((x) => x.last)
  const named = (name) =>
    all.find((x) => [x.node.name, x.node.short].some((n) => n?.toLowerCase() === name.toLowerCase()))
  const inside = (name) => {
    const top = named(name)?.node
    if (!top) throw new Error('The test has a wrong name: ' + name)
    return leaves.filter((l) => l.path.includes(top)).map((l) => l.node)
  }
  const list = leaves.map((l) => l.node)
  const domains = model.roots.map((r) => r.name)
  const values = (nodes, key) => nodes.map((n) => n[key]).filter((v) => typeof v === 'number')
  return {
    model,
    all,
    list,
    domains,
    inside,
    groups: model.roots.flatMap((r) => (r.children ?? []).map((c) => c.name)),
    one: (name) => named(name).node,
    total: (key) => sum(values(list, key)),
    sum: (name, key) => sum(values(inside(name), key)),
    mean: (name, key) => mean(values(name ? inside(name) : list, key)),
    part: (name, key) => sum(values(inside(name), key)) / sum(values(list, key)),
    count: (test) => list.filter(test).length,
    domainOf: (name) => named(name).path[0].name,
    domainNode: (node) => all.find((x) => x.node === node).path[0],
    leavesOf: (node) => leaves.filter((l) => l.path.includes(node)).map((l) => l.node),
    sizeOf: (node) => all.filter((x) => x.path.includes(node) && x.node !== node).length,
  }
}

const node = (id, name, more = {}) => ({ id, name, ...more })
const scale = { label: 'Maturity', role: 'maturity', domain: [1, 5] }
const goal = { label: 'Target', role: 'target', domain: [1, 5] }
const money = { label: 'Yearly spend', role: 'cost', unit: 'million euro', aggregate: 'sum' }

export const small = {
  digits: {
    id: 'digits',
    name: 'A small shop',
    measures: { maturity: scale, target: goal, spend: money },
    roots: [
      node('t1', 'Tier 1', {
        children: [
          node('iso', 'ISO 27001', { maturity: 3, target: 4, spend: 1.2 }),
          node('d3', '3D design', { maturity: 2, target: 4, spend: 0.6 }),
          node('l2', 'Level 2 support', { maturity: 4, target: 4, spend: 0.6 }),
        ],
      }),
    ],
  },
  equal: {
    id: 'equal',
    name: 'All the same',
    measures: { maturity: scale, spend: money },
    roots: [
      node('a', 'Make', {
        children: [
          node('a1', 'Cutting', { maturity: 3, spend: 2 }),
          node('a2', 'Painting', { maturity: 3, spend: 2 }),
        ],
      }),
      node('b', 'Sell', {
        children: [
          node('b1', 'Shops', { maturity: 3, spend: 2 }),
          node('b2', 'Web shop', { maturity: 3, spend: 2 }),
        ],
      }),
    ],
  },
  gaps: {
    id: 'gaps',
    name: 'Missing values',
    measures: { maturity: scale, target: goal, spend: money },
    roots: [
      node('a', 'Plan, build and run', {
        children: [
          node('a1', 'Order to cash', { maturity: 2, target: 3, spend: 4 }),
          node('a2', 'Hire to retire', { maturity: 4, target: 4 }),
          node('a3', 'Design'),
        ],
      }),
      node('b', 'Research', { children: [node('b1', 'Trials'), node('b2', 'Patents', { spend: 6 })] }),
    ],
  },
  minus: {
    id: 'minus',
    name: 'Profit and loss',
    measures: { result: { label: 'Result', unit: 'million euro', aggregate: 'sum' } },
    roots: [
      node('a', 'Stores', {
        children: [node('a1', 'City stores', { result: -3.2 }), node('a2', 'Outlets', { result: 1.2 })],
      }),
      node('b', 'Online', {
        children: [node('b1', 'Own site', { result: 5 }), node('b2', 'Marketplace', { result: -0.5 })],
      }),
    ],
  },
  bare: {
    id: 'bare',
    name: 'Only names',
    roots: [
      node('a', 'Teach', { children: [node('a1', 'Lectures'), node('a2', 'Exams')] }),
      node('b', 'Study', { children: [node('b1', 'Library'), node('b2', 'Labs')] }),
    ],
  },
}

// The retail bank ------------------------------------------------------------------------------

export const bank = plain(read('retail-bank'))
const gap = (n) => n.target - n.maturity
const all = bank.model.sets
const setItem = (set, name) => all[set].items.find((i) => i.name === name)
const inSet = (set, name) => new Set(setItem(set, name).capabilities.map((c) => c.capability ?? c))
const idOf = (name) => bank.one(name).id
const top = (key, name, nodes = bank.list) => {
  const it = bank.one(name)
  return nodes.every((n) => n === it || n[key] < it[key])
}
const low = (key, name) => {
  const it = bank.one(name)
  return bank.list.every((n) => n === it || n[key] > it[key])
}
/** True when this domain is alone at the end of the row. */
const first = (b, name, value, names = b.domains) =>
  names.every((d) => d === name || value(d) < value(name))
const largest = (key, n) =>
  sum(
    bank.list
      .map((x) => x[key])
      .sort((a, b) => b - a)
      .slice(0, n),
  )
const month = (name, text, key = 'assessed') => bank.one(name)[key].startsWith(text)
const old = (n, months) => {
  const [y, m] = n.assessed.split('-').map(Number)
  return 2026 * 12 + 12 - (y * 12 + m) >= months
}
const needs = (name) => new Set(bank.model.links.filter((l) => l.from === idOf(name)).map((l) => l.to)).size
const rootOf = new Map(bank.all.map((x) => [x.node.id, x.path[0].id]))
const crossing = bank.model.links.filter((l) => rootOf.get(l.from) !== rootOf.get(l.to)).length

const iris = [
  ['The mean maturity is 2.8', () => reads(bank.mean('', 'maturity'), 2.8, 1)],
  ['The average maturity is 3.8', () => reads(bank.mean('', 'maturity'), 3.8, 1)],
  ['Our capabilities are 2.8 points below target', () => reads(mean(bank.list.map(gap)), 2.8, 1)],
  [
    'On average, our capabilities are 1.1 points below target',
    () => reads(mean(bank.list.map(gap)), 1.1, 1),
  ],
  ['The mean target is 4', () => reads(bank.mean('', 'target'), 4)],
  ['The mean target is 2.8', () => reads(bank.mean('', 'target'), 2.8, 1)],
  ['Data management is 2 points below target, with a maturity of 2.3', () => false],
  ['Data management has a mean maturity of 2', () => bank.mean('Data management', 'maturity') === 2],
  [
    'Data management is 2.3 points below target on average',
    () => reads(mean(bank.inside('Data management').map(gap)), 2.3, 1),
  ],
  [
    'Data management is 1.3 points below target',
    () => reads(mean(bank.inside('Data management').map(gap)), 1.3, 1),
  ],
  ['Data quality is 2.5 points below target', () => gap(bank.one('Data quality')) === 2.5],
  ['Data quality has a maturity of 2.5', () => bank.one('Data quality').maturity === 2.5],
  ['data quality is at 1.5', () => bank.one('Data quality').maturity === 1.5],
  ['Data quality is 1.5 points below target', () => gap(bank.one('Data quality')) === 1.5],
  [
    'Know your customer has a maturity of 2 and a target of 4.5',
    () => bank.one('Know your customer').maturity === 2 && bank.one('Know your customer').target === 4.5,
  ],
  [
    'Know your customer has a maturity of 4.5 and a target of 2',
    () => bank.one('Know your customer').maturity === 4.5,
  ],
  ['Four capabilities are 2.5 points below target', () => bank.count((n) => gap(n) === 2.5) === 4],
  ['Four capabilities are 2 points or more below target', () => bank.count((n) => gap(n) >= 2) === 4],
  ['76 of 87 capabilities are below target', () => bank.count((n) => gap(n) > 0) === 76],
  ['67 of 87 capabilities are below target', () => bank.count((n) => gap(n) > 0) === 67],
  ['76 of 78 capabilities are below target', () => bank.list.length === 78],
  [
    '76% of capabilities are below target',
    () => reads((bank.count((n) => gap(n) > 0) / bank.list.length) * 100, 76),
  ],
  [
    '87% of our capabilities are below target',
    () => reads((bank.count((n) => gap(n) > 0) / bank.list.length) * 100, 87),
  ],
  ['All capabilities are below target', () => bank.list.every((n) => gap(n) > 0)],
  ['Every capability is below its target', () => bank.list.every((n) => gap(n) > 0)],
  ['Not all capabilities are below target', () => !bank.list.every((n) => gap(n) > 0)],
  ['Most capabilities are below target', () => bank.count((n) => gap(n) > 0) > 43.5],
  ['Most capabilities are above target', () => bank.count((n) => gap(n) < 0) > 43.5],
  ['No capability is above its target', () => bank.count((n) => gap(n) < 0) === 0],
  ['Only one capability is above its target', () => bank.count((n) => gap(n) < 0) === 1],
  ['Workplace management is above its target', () => gap(bank.one('Workplace management')) < 0],
  ['Fraud prevention is above its target', () => gap(bank.one('Fraud prevention and detection')) < 0],
  ['Fraud prevention has reached its target', () => gap(bank.one('Fraud prevention and detection')) <= 0],
  [
    'Fraud prevention has the highest target: 5',
    () =>
      top('target', 'Fraud prevention and detection') &&
      bank.one('Fraud prevention and detection').target === 5,
  ],
  [
    'Technology and data is the furthest below target of all domains',
    () => first(bank, 'Technology and data', (d) => mean(bank.inside(d).map(gap))),
  ],
  [
    'Corporate services is the furthest below target of all domains',
    () => first(bank, 'Corporate services', (d) => mean(bank.inside(d).map(gap))),
  ],
  [
    'Technology and data is 1.7 points below target',
    () => reads(mean(bank.inside('Technology and data').map(gap)), 1.7, 1),
  ],
  [
    'Technology and data is 2.6 points below target',
    () => reads(mean(bank.inside('Technology and data').map(gap)), 2.6, 1),
  ],
  ['Technology and data is 17% below target', open],
  ['11 of 87 capabilities have reached their target', () => bank.count((n) => gap(n) <= 0) === 11],
  ['Eleven capabilities are at or above their target', () => bank.count((n) => gap(n) <= 0) === 11],
  ['Twelve capabilities are at or above their target', () => bank.count((n) => gap(n) <= 0) === 12],
]

const map = [
  [
    'The model has 87 capabilities in 8 domains',
    () => bank.list.length === 87 && bank.domains.length === 8,
  ],
  ['The model has 87 capabilities in 9 domains', () => bank.domains.length === 9],
  ['We have 87 domains', () => bank.domains.length === 87],
  [
    'The bank has eight domains and 24 groups',
    () => bank.domains.length === 8 && bank.groups.length === 24,
  ],
  ['The bank has 24 domains and eight groups', () => bank.domains.length === 24],
  ['Risk and compliance has 13 capabilities', () => bank.inside('Risk and compliance').length === 13],
  [
    'Risk and compliance has 13% of the capabilities',
    () => reads((bank.inside('Risk and compliance').length / 87) * 100, 13),
  ],
  [
    'Risk and compliance has 15% of the capabilities',
    () => reads((bank.inside('Risk and compliance').length / 87) * 100, 15),
  ],
  ['Finance and treasury has 13 capabilities', () => bank.inside('Finance and treasury').length === 13],
  [
    'Risk and compliance has the most capabilities',
    () => first(bank, 'Risk and compliance', (d) => bank.inside(d).length),
  ],
  [
    'Technology and data has the most capabilities',
    () => first(bank, 'Technology and data', (d) => bank.inside(d).length),
  ],
  ['Product retirement has the lowest maturity', () => low('maturity', 'Product retirement')],
  [
    'Product retirement has the lowest maturity of all capabilities: 1.5',
    () => low('maturity', 'Product retirement'),
  ],
  [
    'Product retirement, Offboarding and Data quality have the lowest maturity: 1.5',
    () =>
      ['Product retirement', 'Offboarding', 'Data quality'].every((n) => bank.one(n).maturity === 1.5) &&
      bank.count((n) => n.maturity <= 1.5) === 3,
  ],
  [
    'Product retirement, Offboarding and Data governance have the lowest maturity',
    () => bank.one('Data governance').maturity === 1.5,
  ],
  [
    'Product retirement is one of the capabilities with the lowest maturity',
    () => bank.count((n) => n.maturity < bank.one('Product retirement').maturity) === 0,
  ],
  [
    'Product management is the weakest domain',
    () => first(bank, 'Product management', (d) => -bank.mean(d, 'maturity')),
  ],
  [
    'Product management has the lowest mean maturity of the 8 domains',
    () => first(bank, 'Product management', (d) => -bank.mean(d, 'maturity')),
  ],
  [
    'Technology and data has the lowest mean maturity of the 8 domains',
    () => first(bank, 'Technology and data', (d) => -bank.mean(d, 'maturity')),
  ],
  [
    'Finance and treasury has the highest mean maturity of the 8 domains',
    () => first(bank, 'Finance and treasury', (d) => bank.mean(d, 'maturity')),
  ],
  [
    'Risk and compliance has a higher maturity than Finance and treasury',
    () => bank.mean('Risk and compliance', 'maturity') > bank.mean('Finance and treasury', 'maturity'),
  ],
  [
    'Finance and treasury has a higher maturity than Risk and compliance',
    () => bank.mean('Risk and compliance', 'maturity') < bank.mean('Finance and treasury', 'maturity'),
  ],
  [
    'Finance is less mature than Technology and data',
    () => bank.mean('Finance and treasury', 'maturity') < bank.mean('Technology and data', 'maturity'),
  ],
  ['The lowest maturity is 1.5', () => Math.min(...bank.list.map((n) => n.maturity)) === 1.5],
  ['The lowest maturity is 1', () => Math.min(...bank.list.map((n) => n.maturity)) === 1],
  ['The highest maturity is 4', () => Math.max(...bank.list.map((n) => n.maturity)) === 4],
  ['The highest maturity is 5', () => Math.max(...bank.list.map((n) => n.maturity)) === 5],
  ['No capability has a maturity of 5', () => bank.count((n) => n.maturity === 5) === 0],
  ['No capability has a maturity below 2', () => bank.count((n) => n.maturity < 2) === 0],
  ['None of our capabilities has a maturity below 2', () => bank.count((n) => n.maturity < 2) === 0],
  ['Three capabilities have a maturity below 2', () => bank.count((n) => n.maturity < 2) === 3],
  ['Two capabilities have a maturity below 2', () => bank.count((n) => n.maturity < 2) === 2],
  ['Three capabilities have a maturity of 2', () => bank.count((n) => n.maturity === 2) === 3],
  ['Every capability has a maturity of at least 1.5', () => bank.list.every((n) => n.maturity >= 1.5)],
  ['Every capability has a maturity of at least 2', () => bank.list.every((n) => n.maturity >= 2)],
  [
    'More than half of the capabilities have a maturity below 3',
    () => bank.count((n) => n.maturity < 3) > 43.5,
  ],
  [
    '40% of the capabilities have a maturity below 3',
    () => reads((bank.count((n) => n.maturity < 3) / 87) * 100, 40),
  ],
  [
    'Technology and data is not the weakest domain',
    () => !first(bank, 'Technology and data', (d) => -bank.mean(d, 'maturity')),
  ],
  [
    'Product management is not the weakest domain',
    () => !first(bank, 'Product management', (d) => -bank.mean(d, 'maturity')),
  ],
  ['It is not true that no capability has a maturity below 2', () => bank.count((n) => n.maturity < 2) > 0],
  [
    'There is no domain without a capability below 3',
    () => bank.domains.every((d) => bank.inside(d).some((n) => n.maturity < 3)),
  ],
  ['17 capabilities have an importance of 5', () => bank.count((n) => n.importance === 5) === 17],
  ['17 capabilities have an importance of 4 or more', () => bank.count((n) => n.importance >= 4) === 17],
  [
    '41 of 87 capabilities have a strategic importance of 4 or more',
    () => bank.count((n) => n.importance >= 4) === 41,
  ],
  [
    'Anti-money laundering has a strategic importance of 5 and a maturity of 2.5',
    () =>
      bank.one('Anti-money laundering').importance === 5 &&
      bank.one('Anti-money laundering').maturity === 2.5,
  ],
  [
    'Anti-money laundering has a strategic importance of 5 and a maturity of 3.5',
    () => bank.one('Anti-money laundering').maturity === 3.5,
  ],
  [
    'Fraud prevention is in Risk and compliance',
    () => bank.domainOf('Fraud prevention and detection') === 'Risk and compliance',
  ],
  [
    'Fraud prevention is in Banking operations',
    () => bank.domainOf('Fraud prevention and detection') === 'Banking operations',
  ],
  ['Payments has 4 capabilities', () => bank.inside('Payments').length === 4],
  ['Payments has 12 capabilities', () => bank.inside('Payments').length === 12],
  [
    'Sales and service, and Banking operations have 12 capabilities each',
    () => bank.inside('Sales and service').length === 12 && bank.inside('Banking operations').length === 12,
  ],
  ['The model has 164 links', () => bank.model.links.length === 164],
  ['The model has 146 dependencies', () => bank.model.links.length === 146],
  [
    'General ledger is in all 5 products',
    () => all.products.items.every((i) => i.capabilities.includes(idOf('General ledger'))),
  ],
  [
    'Payment processing is in all 5 products',
    () => all.products.items.every((i) => i.capabilities.includes(idOf('Payment processing'))),
  ],
  ['Home loan uses 10 capabilities', () => inSet('products', 'Home loan').size === 10],
  ['Home loan uses 12 capabilities', () => inSet('products', 'Home loan').size === 12],
]

const territory = [
  [
    'Technology and data takes 28% of the yearly spend',
    () => reads(bank.part('Technology and data', 'spend') * 100, 28),
  ],
  [
    'Technology and data takes 28 % of the spend',
    () => reads(bank.part('Technology and data', 'spend') * 100, 28),
  ],
  [
    'Technology and data takes 82% of the yearly spend',
    () => reads(bank.part('Technology and data', 'spend') * 100, 82),
  ],
  [
    '28% of our money goes to Technology and data',
    () => reads(bank.part('Technology and data', 'spend') * 100, 28),
  ],
  [
    '28% of our money goes to Banking operations',
    () => reads(bank.part('Banking operations', 'spend') * 100, 28),
  ],
  ['Technology and data costs 28 million euro', () => reads(bank.sum('Technology and data', 'spend'), 28)],
  ['Technology and data costs EUR 107m', () => reads(bank.sum('Technology and data', 'spend'), 107)],
  [
    'Technology and data costs EUR 107.1 million a year',
    () => reads(bank.sum('Technology and data', 'spend'), 107.1, 1),
  ],
  ['Technology and data costs €107m', () => reads(bank.sum('Technology and data', 'spend'), 107)],
  ['Technology and data costs $107m', () => false],
  ['The total yearly spend is EUR 388.3m', () => reads(bank.total('spend'), 388.3, 1)],
  ['The total yearly spend is 338 million euro', () => reads(bank.total('spend'), 338)],
  ['We spend 388 million euro a year', () => reads(bank.total('spend'), 388)],
  ['We spend 388 billion euro a year', () => false],
  [
    'Technology and data takes more than a quarter of the yearly spend',
    () => bank.part('Technology and data', 'spend') > 0.25,
  ],
  [
    'Technology and data takes nearly half of the yearly spend',
    () => bank.part('Technology and data', 'spend') > 0.45,
  ],
  [
    'Technology and data takes a third of the yearly spend',
    () => reads(bank.part('Technology and data', 'spend') * 100, 33, 0),
  ],
  [
    'Technology and data takes less than a quarter of the spend',
    () => bank.part('Technology and data', 'spend') < 0.25,
  ],
  [
    'Technology and data, and Banking operations take 46% of the yearly spend',
    () =>
      reads(
        (bank.part('Technology and data', 'spend') + bank.part('Banking operations', 'spend')) * 100,
        46,
      ),
  ],
  [
    'Three domains take 61% of the yearly spend',
    () =>
      reads(
        ((bank.sum('Technology and data', 'spend') +
          bank.sum('Banking operations', 'spend') +
          bank.sum('Sales and service', 'spend')) /
          bank.total('spend')) *
          100,
        61,
      ),
  ],
  ['Three domains take 80% of the yearly spend', () => false],
  ['Software engineering is the most expensive capability', () => top('spend', 'Software engineering')],
  ['Technology platforms is the most expensive capability', () => top('spend', 'Technology platforms')],
  ['software engineering costs 21.4m', () => bank.one('Software engineering').spend === 21.4],
  ['Software engineering costs 21.4 million euro', () => bank.one('Software engineering').spend === 21.4],
  ['Software engineering costs EUR 21.4 thousand', () => false],
  ['Software engineering costs EUR 214m', () => bank.one('Software engineering').spend === 214],
  [
    'Software engineering costs more than Technology operations',
    () => bank.one('Software engineering').spend > bank.one('Technology operations').spend,
  ],
  [
    'Technology operations costs more than Software engineering',
    () => bank.one('Software engineering').spend < bank.one('Technology operations').spend,
  ],
  [
    'Software engineering costs twice as much as Technology operations',
    () => reads(bank.one('Software engineering').spend / bank.one('Technology operations').spend, 2, 1),
  ],
  [
    'Technology and data costs almost twice as much as Risk and compliance',
    () => {
      const r = bank.sum('Technology and data', 'spend') / bank.sum('Risk and compliance', 'spend')
      return r > 1.8 && r < 2
    },
  ],
  [
    'Risk and compliance costs twice as much as Technology and data',
    () => bank.sum('Risk and compliance', 'spend') / bank.sum('Technology and data', 'spend') >= 1.9,
  ],
  [
    'Banking operations costs half as much as Technology and data',
    () => reads(bank.sum('Banking operations', 'spend') / bank.sum('Technology and data', 'spend'), 0.5, 1),
  ],
  [
    'Five capabilities take 21% of the spend',
    () => reads((largest('spend', 5) / bank.total('spend')) * 100, 21),
  ],
  ['Five capabilities take half of the spend', () => largest('spend', 5) / bank.total('spend') > 0.49],
  [
    'Software engineering takes 21% of the spend',
    () => reads(bank.part('Software engineering', 'spend') * 100, 21),
  ],
  [
    'Software engineering takes 6% of the yearly spend',
    () => reads(bank.part('Software engineering', 'spend') * 100, 6),
  ],
  [
    'Product management has the lowest yearly spend of all domains',
    () => first(bank, 'Product management', (d) => -bank.sum(d, 'spend')),
  ],
  [
    'Customer and market has the lowest yearly spend of all domains',
    () => first(bank, 'Customer and market', (d) => -bank.sum(d, 'spend')),
  ],
  [
    'All domains spend more than 20 million euro',
    () => bank.domains.every((d) => bank.sum(d, 'spend') > 20),
  ],
  [
    'All domains spend more than 18 million euro',
    () => bank.domains.every((d) => bank.sum(d, 'spend') > 18),
  ],
  [
    'No domain spends more than 100 million euro',
    () => bank.domains.every((d) => bank.sum(d, 'spend') <= 100),
  ],
  [
    'Only one domain spends more than 100 million euro',
    () => bank.domains.filter((d) => bank.sum(d, 'spend') > 100).length === 1,
  ],
  [
    'Know your customer costs EUR 11.6m, more than Anti-money laundering',
    () => bank.one('Know your customer').spend === 11.6 && bank.one('Anti-money laundering').spend < 11.6,
  ],
  [
    'Anti-money laundering costs EUR 10.2m and Fraud prevention costs EUR 9.7m',
    () => bank.one('Fraud prevention and detection').spend === 9.7,
  ],
  [
    'Fraud prevention costs EUR 7.9m, and its target is 5',
    () =>
      bank.one('Fraud prevention and detection').spend === 7.9 &&
      bank.one('Fraud prevention and detection').target === 5,
  ],
  [
    'Technology and data has 12 capabilities and takes 28% of the spend',
    () =>
      bank.inside('Technology and data').length === 12 &&
      reads(bank.part('Technology and data', 'spend') * 100, 28),
  ],
  [
    'Technology and data has 24 capabilities and takes 28% of the spend',
    () => bank.inside('Technology and data').length === 24,
  ],
  ['Technology and data takes 28% of the revenue', open],
  ['Technology and data takes 28% of the staff', open],
]

const elsewhere = [
  [
    'relief',
    '42% of the yearly spend is in capabilities with a maturity below 3',
    () =>
      reads(
        (sum(bank.list.filter((n) => n.maturity < 3).map((n) => n.spend)) / bank.total('spend')) * 100,
        42,
      ),
  ],
  [
    'relief',
    '42% of the capabilities have a maturity below 3',
    () => reads((bank.count((n) => n.maturity < 3) / 87) * 100, 42),
  ],
  [
    'relief',
    '58% of the yearly spend is in capabilities with a maturity below 3',
    () =>
      reads(
        (sum(bank.list.filter((n) => n.maturity < 3).map((n) => n.spend)) / bank.total('spend')) * 100,
        58,
      ),
  ],
  ['outage', 'If Technology platforms stops for 8 hours, 92 other capabilities stop too', () => false],
  ['outage', 'If Technology platforms stops for 8 hours, 30 other capabilities stop too', () => false],
  [
    'outage',
    'Payment processing has an impact tolerance of 4 hours',
    () => bank.one('Payment processing').tolerance === 4,
  ],
  [
    'outage',
    'Payment processing has an impact tolerance of 4 days',
    () => bank.one('Payment processing').tolerance === 96,
  ],
  [
    'outage',
    'Payment processing has an impact tolerance of 8 hours',
    () => bank.one('Payment processing').tolerance === 8,
  ],
  [
    'outage',
    'Identity verification has an impact tolerance of 8 hours',
    () => bank.one('Identity verification').tolerance === 8,
  ],
  [
    'outage',
    'Identity and access management has the lowest impact tolerance of all capabilities',
    () => low('tolerance', 'Identity and access management'),
  ],
  [
    'outage',
    'Product strategy has an impact tolerance of 10 days',
    () => bank.one('Product strategy').tolerance === 240,
  ],
  [
    'outage',
    'Payment processing needs 4 hours to restart',
    () => bank.one('Payment processing').restart === 4,
  ],
  [
    'fog',
    'Product retirement was last assessed in September 2024',
    () => month('Product retirement', '2024-09'),
  ],
  [
    'fog',
    'Product retirement was last assessed in September 2025',
    () => month('Product retirement', '2025-09'),
  ],
  [
    'fog',
    'Fraud prevention was last assessed in November 2026',
    () => month('Fraud prevention and detection', '2026-11'),
  ],
  [
    'fog',
    'Fraud prevention was last assessed in October 2026',
    () => month('Fraud prevention and detection', '2026-10'),
  ],
  [
    'fog',
    'The oldest maturity value is from September 2024',
    () =>
      bank.list
        .map((n) => n.assessed)
        .sort()[0]
        .startsWith('2024-09'),
  ],
  [
    'fog',
    'The oldest maturity value is from March 2025',
    () =>
      bank.list
        .map((n) => n.assessed)
        .sort()[0]
        .startsWith('2025-03'),
  ],
  ['fog', '19 of 87 maturity values are 12 months old or more', () => bank.count((n) => old(n, 12)) === 19],
  ['fog', '19 of 87 maturity values are 24 months old or more', () => bank.count((n) => old(n, 24)) === 19],
  ['fog', '68 of 87 maturity values are 12 months old or more', () => bank.count((n) => old(n, 12)) === 68],
  ['compass', '11 other capabilities need Payment processing', () => needs('Payment processing') === 11],
  [
    'compass',
    'Payment processing needs 11 other capabilities',
    () =>
      new Set(bank.model.links.filter((l) => l.to === idOf('Payment processing')).map((l) => l.from))
        .size === 11,
  ],
  ['contact', '93 of the 164 links go from one domain to another', () => crossing === 93],
  ['contact', '93% of the links go from one domain to another', () => reads((crossing / 164) * 100, 93)],
  ['contact', '57% of the links go from one domain to another', () => reads((crossing / 164) * 100, 57)],
  [
    'circuit',
    'AI can do 80% of the work in Account opening',
    () => bank.one('Account and relationship opening').ai === 80,
  ],
  [
    'circuit',
    'AI can do 80% of the work in Financial advice',
    () => bank.one('Financial advice').ai === 80,
  ],
  [
    'circuit',
    'AI can do 60% or more of the work in 46 of 87 capabilities',
    () => bank.count((n) => n.ai >= 60) === 46,
  ],
  [
    'circuit',
    'AI can do 60% or more of the work in 46% of the capabilities',
    () => reads((bank.count((n) => n.ai >= 60) / 87) * 100, 46),
  ],
  ['circuit', 'AI can replace 60% of our people', open],
  [
    'sealevel',
    'Financial advice has the highest lead over the market: 88 points',
    () => top('lead', 'Financial advice') && bank.one('Financial advice').lead === 88,
  ],
  [
    'sealevel',
    'Software engineering has the highest lead over the market',
    () => top('lead', 'Software engineering'),
  ],
  [
    'receipt',
    '60 of 87 capabilities are in none of the 5 products',
    () => bank.count((n) => all.products.items.every((i) => !i.capabilities.includes(n.id))) === 60,
  ],
  [
    'receipt',
    '27 of 87 capabilities are in none of the 5 products',
    () => bank.count((n) => all.products.items.every((i) => !i.capabilities.includes(n.id))) === 27,
  ],
  ['map', 'We must invest in data now', open],
  ['map', 'Data is our biggest problem', open],
  ['map', 'Our bank is better than the competition', open],
  ['map', 'Revenue grows by 10% next year', open],
  ['map', 'Customers are unhappy because Payments is slow', open],
  ['map', 'Maturity rose from 2.5 to 2.8 since last year', open],
  ['territory', 'Cost fell by 12% since 2025', open],
  ['territory', 'We can save 5 million euro in Payments', open],
  ['territory', 'Software engineering costs 21.4 million euro because it has too many managers', open],
  ['map', 'Time to act', open],
  ['map', '', open],
  ['iris', 'We will close all gaps by 2028', open],
]

// The hospital ---------------------------------------------------------------------------------

export const clinic = plain(read('city-hospital'))
const short = (n) => n.ambition - n.performance
const hospital = [
  [
    'iris',
    'Image reporting has a performance of 47%',
    () => clinic.one('Image reporting').performance === 47,
  ],
  [
    'iris',
    'Image reporting has a performance of 74%',
    () => clinic.one('Image reporting').performance === 74,
  ],
  [
    'territory',
    'Image reporting takes 47% of the budget',
    () => reads(clinic.part('Image reporting', 'budget') * 100, 47),
  ],
  [
    'territory',
    'Clinical care takes 53% of the yearly budget',
    () => reads(clinic.part('Clinical care', 'budget') * 100, 53),
  ],
  [
    'territory',
    'Clinical care takes 53% of the staff',
    () => reads(clinic.part('Clinical care', 'staff') * 100, 53),
  ],
  [
    'territory',
    'Clinical care takes more than half of the yearly budget',
    () => clinic.part('Clinical care', 'budget') > 0.5,
  ],
  [
    'territory',
    'Clinical care takes less than half of the yearly budget',
    () => clinic.part('Clinical care', 'budget') < 0.5,
  ],
  ['map', 'Clinical care has 2,686 staff', () => clinic.sum('Clinical care', 'staff') === 2686],
  ['map', 'Clinical care has 2,868 staff', () => clinic.sum('Clinical care', 'staff') === 2868],
  ['map', 'Ward nursing has a staff of 890 people', () => clinic.one('Ward nursing').staff === 890],
  ['map', 'Ward nursing has 20% of the staff', () => reads(clinic.part('Ward nursing', 'staff') * 100, 20)],
  [
    'map',
    'Ward nursing takes 20% of the budget',
    () => reads(clinic.part('Ward nursing', 'budget') * 100, 20),
  ],
  [
    'iris',
    'Community handover has the lowest performance: 36%',
    () =>
      clinic.list.every((n) => n.id === 'community-handover' || n.performance > 36) &&
      clinic.one('Community handover').performance === 36,
  ],
  [
    'iris',
    'Flow coordination has the lowest performance',
    () => clinic.list.every((n) => n.id === 'flow-coordination' || n.performance > 39),
  ],
  [
    'iris',
    'Resuscitation has the highest performance of all capabilities',
    () => clinic.list.every((n) => n.id === 'resuscitation' || n.performance < 88),
  ],
  ['iris', 'The mean performance is 63%', () => reads(clinic.mean('', 'performance'), 63)],
  ['iris', 'The mean ambition is 63%', () => reads(clinic.mean('', 'ambition'), 63)],
  [
    'iris',
    'On average, performance is 63 points below the ambition',
    () => reads(mean(clinic.list.map(short)), 63),
  ],
  [
    'iris',
    'Patient flow and discharge is 34 points below its ambition',
    () => reads(mean(clinic.inside('Patient flow and discharge').map(short)), 34),
  ],
  [
    'iris',
    'Patient flow and discharge is 47 points below its ambition',
    () => reads(mean(clinic.inside('Patient flow and discharge').map(short)), 47),
  ],
  ['map', '9 capabilities have a high risk', () => clinic.count((n) => n.risk === 'High') === 9],
  ['map', '10 capabilities have a high risk', () => clinic.count((n) => n.risk === 'High') === 10],
  ['map', 'Theatre scheduling has a high risk', () => clinic.one('Theatre scheduling').risk === 'High'],
  ['map', 'Payroll has a high risk', () => clinic.one('Payroll').risk === 'High'],
  [
    'territory',
    'Medicine supply has a budget of 58.6 million',
    () => clinic.one('Medicine supply').budget === 58.6,
  ],
  ['territory', 'Medicines has a budget of 68 million', () => reads(clinic.sum('Medicines', 'budget'), 68)],
  ['territory', 'Medicines has a budget of 17 million', () => reads(clinic.sum('Medicines', 'budget'), 17)],
  [
    'territory',
    'The hospital has a yearly budget of 572 million',
    () => reads(clinic.total('budget'), 572),
  ],
  [
    'territory',
    'The hospital has a yearly budget of 8.9 million',
    () => reads(clinic.total('budget'), 8.9, 1),
  ],
  ['map', 'The hospital has 4,407 staff', () => clinic.total('staff') === 4407],
  ['map', 'The hospital has 64 staff', () => clinic.total('staff') === 64],
  ['map', 'The hospital has 4,407 nurses', open],
  [
    'fog',
    'Waiting list management was last reviewed in June 2025',
    () => clinic.one('Waiting list management').reviewed.startsWith('2025-06'),
  ],
  [
    'fog',
    'Waiting list management was last reviewed on 9 June 2024',
    () => clinic.one('Waiting list management').reviewed === '2024-06-09',
  ],
  [
    'fog',
    'Image acquisition has the oldest review',
    () => clinic.list.map((n) => n.reviewed).sort()[0] === clinic.one('Image acquisition').reviewed,
  ],
  [
    'fog',
    'Ward nursing has the oldest review',
    () => clinic.list.map((n) => n.reviewed).sort()[0] === clinic.one('Ward nursing').reviewed,
  ],
  [
    'iris',
    'Discharge planning is at 43% and the ambition is 85%',
    () =>
      clinic.one('Discharge planning').performance === 43 &&
      clinic.one('Discharge planning').ambition === 85,
  ],
  [
    'iris',
    'Discharge planning is at 85% and the ambition is 43%',
    () => clinic.one('Discharge planning').performance === 85,
  ],
  ['iris', 'No capability has reached its ambition', () => clinic.list.every((n) => short(n) > 0)],
  [
    'iris',
    'All 64 capabilities are below their ambition',
    () => clinic.list.length === 64 && clinic.list.every((n) => short(n) > 0),
  ],
  [
    'iris',
    'All 64 capabilities are 20 points or more below their ambition',
    () => clinic.list.every((n) => short(n) >= 20),
  ],
  ['map', 'Patients wait for two hours in Emergency care', open],
]

// The large bank -------------------------------------------------------------------------------

export const large = plain(read('universal-bank'))
const big = (b, name, key, names = b.domains) => first(b, name, (d) => b.sum(d, key), names)
const universal = [
  ['map', 'The model has 3,073 capabilities', () => large.all.length === 3073],
  ['map', 'The model has 3,073 capabilities on the last level', () => large.list.length === 3073],
  ['map', 'The model has 2,230 capabilities on the last level', () => large.list.length === 2230],
  ['map', 'The model has more than 3,000 capabilities', () => large.all.length > 3000],
  ['map', 'The model has less than 3,000 capabilities on all levels', () => large.all.length < 3000],
  ['map', 'The bank has 12 domains', () => large.domains.length === 12],
  ['map', 'The bank has 90 domains', () => large.domains.length === 90],
  ['territory', 'Payments costs 188 million euro', () => reads(large.sum('Payments', 'spend'), 188)],
  ['territory', 'Payments costs 88 million euro', () => reads(large.sum('Payments', 'spend'), 88)],
  [
    'territory',
    'Payments takes 13% of the yearly spend',
    () => reads(large.part('Payments', 'spend') * 100, 13),
  ],
  [
    'territory',
    'Payments takes 19% of the yearly spend',
    () => reads(large.part('Payments', 'spend') * 100, 19),
  ],
  [
    'territory',
    'Technology and data takes 19% of the yearly spend',
    () => reads(large.part('Technology and data', 'spend') * 100, 19),
  ],
  [
    'territory',
    'Technology and data takes 28% of the yearly spend',
    () => reads(large.part('Technology and data', 'spend') * 100, 28),
  ],
  [
    'territory',
    'Payments has the highest yearly spend of all domains',
    () => big(large, 'Payments', 'spend'),
  ],
  [
    'territory',
    'Technology and data has the highest yearly spend of all domains',
    () => big(large, 'Technology and data', 'spend'),
  ],
  [
    'territory',
    'The total yearly spend is EUR 1.46 billion',
    () => reads(large.total('spend') / 1000, 1.46, 2),
  ],
  ['territory', 'The total yearly spend is EUR 1.5bn', () => reads(large.total('spend') / 1000, 1.5, 1)],
  ['territory', 'The total yearly spend is EUR 1.2m', () => reads(large.total('spend'), 1.2, 1)],
  ['territory', 'The total yearly spend is EUR 1,458m', () => reads(large.total('spend'), 1458)],
  ['map', 'The lowest maturity is 1.5', () => Math.min(...large.list.map((n) => n.maturity)) === 1.5],
  ['iris', 'The mean maturity is 2.9', () => reads(large.mean('', 'maturity'), 2.9, 1)],
  ['iris', 'The mean maturity is 3.6', () => reads(large.mean('', 'maturity'), 3.6, 1)],
  [
    'map',
    '228 capabilities have a maturity below 3 and an importance of 4 or more',
    () => large.count((n) => n.maturity < 3 && n.importance >= 4) === 228,
  ],
  [
    'map',
    '322 capabilities have a maturity below 3 and an importance of 4 or more',
    () => large.count((n) => n.maturity < 3 && n.importance >= 4) === 322,
  ],
  ['map', '228 capabilities have a maturity below 3', () => large.count((n) => n.maturity < 3) === 228],
  ['iris', 'All capabilities are below target', () => large.list.every((n) => n.maturity < n.target)],
  [
    'iris',
    'All 12 domains are below target',
    () => large.domains.every((d) => large.mean(d, 'maturity') < large.mean(d, 'target')),
  ],
  [
    'territory',
    'Technology and data costs EUR 86m more than Payments',
    () => reads(large.sum('Technology and data', 'spend') - large.sum('Payments', 'spend'), 86),
  ],
  [
    'territory',
    'Payments costs more than Technology and data',
    () => large.sum('Technology and data', 'spend') < large.sum('Payments', 'spend'),
  ],
  [
    'territory',
    'Payments and Technology and data take 32% of the yearly spend',
    () => reads((large.part('Payments', 'spend') + large.part('Technology and data', 'spend')) * 100, 32),
  ],
]

// Small and odd models ----------------------------------------------------------------------------

const odd = [
  ['digits', 'map', 'Tier 1 has 3 capabilities', () => true],
  ['digits', 'map', 'Tier 1 has 1 capability', () => false],
  ['digits', 'map', 'ISO 27001 has a maturity of 3', () => true],
  ['digits', 'map', 'ISO 27001 has a maturity of 4', () => false],
  ['digits', 'map', '3D design has a maturity of 2', () => true],
  ['digits', 'map', '3D design has a maturity of 3', () => false],
  ['digits', 'territory', 'ISO 27001 costs EUR 1.2m', () => true],
  ['digits', 'territory', 'ISO 27001 costs EUR 27m', () => false],
  ['digits', 'territory', 'ISO 27001 takes half of the yearly spend', () => true],
  ['digits', 'territory', '3D design takes half of the yearly spend', () => false],
  ['digits', 'territory', 'ISO 27001 costs twice as much as 3D design', () => true],
  ['digits', 'territory', '3D design costs twice as much as ISO 27001', () => false],
  ['digits', 'territory', 'ISO 27001 is the most expensive capability', () => true],
  ['digits', 'iris', '3D design is 2 points below target', () => true],
  ['digits', 'iris', 'Level 2 support is 2 points below target', () => false],
  ['digits', 'iris', 'Level 2 support is at its target', () => true],
  ['digits', 'iris', 'All 3 capabilities are below target', () => false],
  ['digits', 'iris', 'Two of three capabilities are below target', () => true],
  ['equal', 'map', 'All capabilities have a maturity of 3', () => true],
  ['equal', 'map', 'Cutting has the highest maturity', () => false],
  ['equal', 'map', 'Shops has the lowest maturity', () => false],
  ['equal', 'territory', 'Make takes half of the yearly spend', () => true],
  ['equal', 'territory', 'Cutting takes a quarter of the yearly spend', () => true],
  ['equal', 'territory', 'Cutting takes half of the yearly spend', () => false],
  ['equal', 'territory', 'Cutting costs more than Painting', () => false],
  ['equal', 'territory', 'Make costs 4 million euro, more than Sell', () => false],
  ['gaps', 'map', 'Order to cash has a maturity of 2', () => true],
  ['gaps', 'map', 'Hire to retire has a maturity of 2', () => false],
  ['gaps', 'map', 'Design has a maturity of 0', open],
  ['gaps', 'map', 'All capabilities have a maturity of 2 or more', open],
  ['gaps', 'map', 'Plan, build and run has 3 capabilities', () => true],
  ['gaps', 'map', 'Plan, build and run has 5 capabilities', () => false],
  ['gaps', 'territory', 'Patents costs 6 million euro', () => true],
  ['gaps', 'territory', 'Trials costs 6 million euro', open],
  ['gaps', 'territory', 'Trials has the lowest yearly spend', open],
  ['gaps', 'territory', 'Research takes 60% of the yearly spend', () => true],
  ['minus', 'map', 'City stores has a result of -3.2 million euro', () => true],
  ['minus', 'map', 'City stores has a result of 3.2 million euro', () => false],
  ['minus', 'map', 'Stores has a result of -2 million euro', () => true],
  ['minus', 'map', 'Own site has the highest result: 5 million euro', () => true],
  ['bare', 'map', 'The model has 4 capabilities in 2 domains', () => true],
  ['bare', 'map', 'The model has 2 capabilities in 4 domains', () => false],
  ['bare', 'map', 'Lectures costs 3 million euro', open],
  ['bare', 'map', 'Library is the weakest capability', open],
]

// A second list, written after the first repair and before the check saw it: longer sentences, as a language model
// writes them, and lies that sound correct.

const inBank = (test) => bank.count(test)
const part = (a, b) => (a / b) * 100
const spendOf = (nodes) => sum(nodes.map((n) => n.spend))
const maturityOf = (name) => bank.mean(name, 'maturity')
const second = [
  [
    'iris',
    'With a mean maturity of 2.8 against a target of 4, we are 1.1 points short',
    () => reads(bank.mean('', 'maturity'), 2.8, 1) && reads(bank.mean('', 'target'), 4),
  ],
  ['iris', 'With a mean maturity of 2.8 against a target of 4, we are 2.1 points short', () => false],
  ['iris', 'Maturity averages 2.8, so our capabilities miss their target by 2.8 points', () => false],
  [
    'iris',
    'Only 11 of our 87 capabilities have reached their target',
    () => inBank((n) => gap(n) <= 0) === 11,
  ],
  ['iris', 'Only 11 of our 87 capabilities are below their target', () => inBank((n) => gap(n) > 0) === 11],
  [
    'iris',
    'Three quarters of our capabilities are below target',
    () =>
      reads(
        part(
          inBank((n) => gap(n) > 0),
          87,
        ),
        75,
      ),
  ],
  [
    'iris',
    'Almost nine in ten capabilities are below target',
    () => {
      const p = part(
        inBank((n) => gap(n) > 0),
        87,
      )
      return p > 80 && p < 90
    },
  ],
  ['iris', 'One in ten capabilities is below target', () => false],
  ['iris', 'Seventy-six capabilities are below target', () => inBank((n) => gap(n) > 0) === 76],
  ['iris', 'Sixty-seven capabilities are below target', () => inBank((n) => gap(n) > 0) === 67],
  [
    'iris',
    'Four capabilities have a gap of 2.5 points, and none has a larger one',
    () => inBank((n) => gap(n) === 2.5) === 4 && inBank((n) => gap(n) > 2.5) === 0,
  ],
  ['iris', 'Four capabilities have a gap of 2.5 points, and one has a larger one', () => false],
  ['iris', 'No capability is more than 2.5 points below target', () => inBank((n) => gap(n) > 2.5) === 0],
  ['iris', 'No capability is more than 2 points below target', () => inBank((n) => gap(n) > 2) === 0],
  ['iris', 'The largest gap is 2.5 points', () => Math.max(...bank.list.map(gap)) === 2.5],
  ['iris', 'The largest gap is 4.5 points', () => Math.max(...bank.list.map(gap)) === 4.5],
  [
    'iris',
    'The largest gap is 2.5 points, in Fraud prevention',
    () => gap(bank.one('Fraud prevention and detection')) === 2.5,
  ],
  [
    'iris',
    'Know your customer has the largest gap',
    () => inBank((n) => gap(n) >= gap(bank.one('Know your customer'))) === 1,
  ],
  [
    'iris',
    'Know your customer is among the capabilities with the largest gap',
    () => inBank((n) => gap(n) > gap(bank.one('Know your customer'))) === 0,
  ],
  [
    'iris',
    'Data quality is far below its target: 1.5 against 4',
    () => bank.one('Data quality').maturity === 1.5 && bank.one('Data quality').target === 4,
  ],
  ['iris', 'Data quality is far below its target: 4 against 1.5', () => false],
  [
    'iris',
    'Data quality must rise from 1.5 to 4',
    () => bank.one('Data quality').maturity === 1.5 && bank.one('Data quality').target === 4,
  ],
  ['iris', 'Data quality must rise from 1.5 to 4.5', () => bank.one('Data quality').target === 4.5],
  [
    'iris',
    'Payment processing is half a point below its target',
    () => gap(bank.one('Payment processing')) === 0.5,
  ],
  [
    'iris',
    'Payment processing is one point below its target',
    () => gap(bank.one('Payment processing')) === 1,
  ],
  ['iris', 'Payment processing has a gap of 4', () => gap(bank.one('Payment processing')) === 4],
  ['iris', 'Payment processing is the only capability in Payments that is at its target', () => false],
  [
    'iris',
    'Everything in Technology and data is below target',
    () => bank.inside('Technology and data').every((n) => gap(n) > 0),
  ],
  [
    'iris',
    'All capabilities in Technology and data are below target',
    () => bank.inside('Technology and data').every((n) => gap(n) > 0),
  ],
  [
    'iris',
    'All capabilities in Corporate services are below target',
    () => bank.inside('Corporate services').every((n) => gap(n) > 0),
  ],
  ['iris', 'Except for Workplace management, all capabilities are below target', () => false],
  [
    'iris',
    'Technology and data is 1.7 points below target, twice as far as Finance and treasury',
    () => {
      const r =
        mean(bank.inside('Technology and data').map(gap)) /
        mean(bank.inside('Finance and treasury').map(gap))
      return r > 1.9 && r < 2.1
    },
  ],
  [
    'iris',
    'Technology and data is further below target than Finance and treasury',
    () =>
      mean(bank.inside('Technology and data').map(gap)) >
      mean(bank.inside('Finance and treasury').map(gap)),
  ],
  [
    'iris',
    'Finance and treasury is further below target than Technology and data',
    () =>
      mean(bank.inside('Technology and data').map(gap)) <
      mean(bank.inside('Finance and treasury').map(gap)),
  ],
  [
    'map',
    'Payments is our strongest group, at 3.4',
    () => first(bank, 'Payments', maturityOf, bank.groups) && reads(maturityOf('Payments'), 3.4, 1),
  ],
  [
    'map',
    'Risk management is the group with the highest maturity',
    () => first(bank, 'Risk management', maturityOf, bank.groups),
  ],
  [
    'map',
    'Risk management is the group with the lowest maturity',
    () => first(bank, 'Risk management', (g) => -maturityOf(g), bank.groups),
  ],
  [
    'map',
    'The three strongest domains are Finance and treasury, Risk and compliance, and Banking operations',
    () => {
      const names = [...bank.domains].sort((a, b) => maturityOf(b) - maturityOf(a)).slice(0, 3)
      return ['Finance and treasury', 'Risk and compliance', 'Banking operations'].every((n) =>
        names.includes(n),
      )
    },
  ],
  [
    'map',
    'The three strongest domains are Finance and treasury, Risk and compliance, and Technology and data',
    () => {
      const names = [...bank.domains].sort((a, b) => maturityOf(b) - maturityOf(a)).slice(0, 3)
      return ['Finance and treasury', 'Risk and compliance', 'Technology and data'].every((n) =>
        names.includes(n),
      )
    },
  ],
  [
    'map',
    'Finance and treasury leads with a maturity of 3.3, and Product management is last with 2.4',
    () =>
      reads(maturityOf('Finance and treasury'), 3.3, 1) && reads(maturityOf('Product management'), 2.4, 1),
  ],
  [
    'map',
    'Finance and treasury leads with a maturity of 3.3, and Product management is last with 2.8',
    () => reads(maturityOf('Product management'), 2.8, 1),
  ],
  ['map', 'Product management is last with a maturity of 3.3', () => false],
  [
    'map',
    'Two in five capabilities have a maturity below 3',
    () =>
      reads(
        part(
          inBank((n) => n.maturity < 3),
          87,
        ),
        40,
        0,
      ),
  ],
  ['map', 'Most capabilities have a maturity of 3 or more', () => inBank((n) => n.maturity >= 3) > 43.5],
  ['map', 'Most capabilities have a maturity of 4 or more', () => inBank((n) => n.maturity >= 4) > 43.5],
  ['map', 'No capability scores 5 on maturity', () => inBank((n) => n.maturity === 5) === 0],
  ['map', 'Six capabilities have reached a maturity of 4', () => inBank((n) => n.maturity === 4) === 6],
  ['map', 'Nine capabilities have a maturity of 4', () => inBank((n) => n.maturity === 4) === 9],
  [
    'map',
    'Fraud prevention is weaker than Payment processing',
    () => bank.one('Fraud prevention and detection').maturity < bank.one('Payment processing').maturity,
  ],
  [
    'map',
    'Payment processing is weaker than Fraud prevention',
    () => bank.one('Fraud prevention and detection').maturity > bank.one('Payment processing').maturity,
  ],
  [
    'map',
    'Fraud prevention is as mature as Payment processing',
    () => bank.one('Fraud prevention and detection').maturity === bank.one('Payment processing').maturity,
  ],
  ['map', '13 capabilities are weak and important', open],
  [
    'map',
    '10 capabilities have an importance of 5 and a maturity below 3',
    () => inBank((n) => n.importance === 5 && n.maturity < 3) === 10,
  ],
  [
    'map',
    '17 capabilities have an importance of 5 and a maturity below 3',
    () => inBank((n) => n.importance === 5 && n.maturity < 3) === 17,
  ],
  [
    'map',
    '17 capabilities have an importance of 5, and 10 of them have a maturity below 3',
    () =>
      inBank((n) => n.importance === 5) === 17 &&
      inBank((n) => n.importance === 5 && n.maturity < 3) === 10,
  ],
  ['map', 'Technology and data has 12 capabilities, more than any other domain', () => false],
  [
    'map',
    'Risk and compliance has 13 capabilities, more than any other domain',
    () => first(bank, 'Risk and compliance', (d) => bank.inside(d).length),
  ],
  [
    'map',
    'Fraud prevention, in Risk and compliance, has a maturity of 3',
    () => bank.one('Fraud prevention and detection').maturity === 3,
  ],
  [
    'map',
    'Fraud prevention, in Risk and compliance, has a maturity of 5',
    () => bank.one('Fraud prevention and detection').maturity === 5,
  ],
  ['map', 'AML has a maturity of 2.5', () => bank.one('Anti-money laundering').maturity === 2.5],
  ['map', 'KYC has a maturity of 4.5', () => bank.one('Know your customer').maturity === 4.5],
  ['map', 'Digital twins has a maturity of 2.5', open],
  ['map', 'Quantum computing is our weakest capability', open],
  [
    'territory',
    'We spend EUR 388m a year, and EUR 107m of it goes to Technology and data',
    () => reads(bank.total('spend'), 388) && reads(bank.sum('Technology and data', 'spend'), 107),
  ],
  [
    'territory',
    'We spend EUR 107m a year, and 28% of it goes to Technology and data',
    () => reads(bank.total('spend'), 107),
  ],
  [
    'territory',
    'More than one euro in four goes to Technology and data',
    () => bank.part('Technology and data', 'spend') > 0.25,
  ],
  [
    'territory',
    'Technology and data takes 28% of the spend, more than any other domain',
    () =>
      first(bank, 'Technology and data', (d) => bank.sum(d, 'spend')) &&
      reads(bank.part('Technology and data', 'spend') * 100, 28),
  ],
  [
    'territory',
    'Banking operations takes 18% of the spend, more than any other domain',
    () => first(bank, 'Banking operations', (d) => bank.sum(d, 'spend')),
  ],
  [
    'territory',
    'Banking operations is the second most expensive domain',
    () => {
      const names = [...bank.domains].sort((a, b) => bank.sum(b, 'spend') - bank.sum(a, 'spend'))
      return names[1] === 'Banking operations'
    },
  ],
  [
    'territory',
    'Risk and compliance is the second most expensive domain',
    () => {
      const names = [...bank.domains].sort((a, b) => bank.sum(b, 'spend') - bank.sum(a, 'spend'))
      return names[1] === 'Risk and compliance'
    },
  ],
  [
    'territory',
    'Software engineering costs EUR 21.4m, 20% of the Technology and data budget',
    () => reads(part(21.4, bank.sum('Technology and data', 'spend')), 20),
  ],
  [
    'territory',
    'Software engineering costs EUR 21.4m, 20% of the total budget',
    () => reads(part(21.4, bank.total('spend')), 20),
  ],
  [
    'territory',
    'Software engineering and Technology platforms cost EUR 40m together',
    () => reads(21.4 + 18.6, 40),
  ],
  ['territory', 'Software engineering and Technology platforms cost EUR 21.4m each', () => false],
  ['territory', 'Know your customer costs EUR 11.6 billion', () => false],
  ['territory', 'Know your customer costs 11.6 thousand euro', () => false],
  [
    'territory',
    'Know your customer costs 11600000 euro',
    () => bank.one('Know your customer').spend === 11.6,
  ],
  [
    'territory',
    'Know your customer costs 11,600,000 euro',
    () => bank.one('Know your customer').spend === 11.6,
  ],
  ['territory', 'Know your customer costs 1,160,000 euro', () => false],
  [
    'territory',
    'The five most expensive capabilities take 21% of the spend',
    () => reads(part(largest('spend', 5), bank.total('spend')), 21),
  ],
  [
    'territory',
    'The ten most expensive capabilities take 21% of the spend',
    () => reads(part(largest('spend', 10), bank.total('spend')), 21),
  ],
  ['territory', 'Half of the capabilities take 80% of the spend', open],
  ['territory', 'Three of the eight domains take more than 60% of the spend', () => true],
  ['territory', 'Three of the eight domains take more than 70% of the spend', () => false],
  [
    'territory',
    'Corporate services takes 7% of the spend for 11% of the capabilities',
    () => reads(bank.part('Corporate services', 'spend') * 100, 7) && reads(part(10, 87), 11),
  ],
  ['territory', 'Corporate services takes 11% of the spend for 7% of the capabilities', () => false],
  ['territory', 'A capability costs EUR 4.5m on average', () => reads(bank.mean('', 'spend'), 4.5, 1)],
  ['territory', 'A capability costs EUR 388m on average', () => false],
  ['territory', 'Technology and data spends 5 times as much as Product management', () => false],
  [
    'territory',
    'Technology and data spends almost 6 times as much as Product management',
    () => {
      const r = bank.sum('Technology and data', 'spend') / bank.sum('Product management', 'spend')
      return r > 5.5 && r < 6
    },
  ],
  [
    'territory',
    'Product management spends EUR 89m less than Technology and data',
    () => reads(bank.sum('Technology and data', 'spend') - bank.sum('Product management', 'spend'), 89),
  ],
  ['territory', 'Product management spends EUR 89m more than Technology and data', () => false],
  [
    'relief',
    'EUR 163m, or 42% of the spend, sits in capabilities below maturity 3',
    () => reads(spendOf(bank.list.filter((n) => n.maturity < 3)), 163) && true,
  ],
  [
    'relief',
    'Technology platforms costs EUR 18.6m at a maturity of 2.5',
    () =>
      bank.one('Technology platforms').spend === 18.6 && bank.one('Technology platforms').maturity === 2.5,
  ],
  [
    'relief',
    'Technology platforms costs EUR 18.6m at a maturity of 3.5',
    () => bank.one('Technology platforms').maturity === 3.5,
  ],
  ['relief', 'Technology operations is the most expensive capability with a maturity below 3', () => false],
  [
    'relief',
    'The weakest domain, Product management, takes only 5% of the spend',
    () =>
      first(bank, 'Product management', (d) => -maturityOf(d)) &&
      reads(bank.part('Product management', 'spend') * 100, 5),
  ],
  [
    'relief',
    'The weakest domain, Technology and data, takes 28% of the spend',
    () => first(bank, 'Technology and data', (d) => -maturityOf(d)),
  ],
  ['outage', 'Payment processing can stop for 4 hours before it hurts', open],
  [
    'outage',
    'Payment processing has a tolerance of four hours and a restart time of two',
    () => bank.one('Payment processing').tolerance === 4 && bank.one('Payment processing').restart === 2,
  ],
  [
    'outage',
    'Payment processing has a tolerance of 240 minutes',
    () => bank.one('Payment processing').tolerance === 4,
  ],
  [
    'outage',
    'Payment processing has a tolerance of 24 minutes',
    () => bank.one('Payment processing').tolerance * 60 === 24,
  ],
  ['outage', 'Technology platforms stops for 8 hours', open],
  [
    'outage',
    '13 capabilities have a tolerance of 4 hours or less',
    () => inBank((n) => n.tolerance <= 4) === 13,
  ],
  [
    'outage',
    '9 capabilities have an impact tolerance of 4 hours or less',
    () => inBank((n) => n.tolerance <= 4) === 9,
  ],
]
// Sentences that got a wrong or a careless verdict in some version of the check.
const again = [
  ['map', 'Our 87 capabilities have a mean maturity of 2.8 and cost EUR 388m', () => true],
  [
    'map',
    'Technology and data has 14% of the capabilities and 28% of the spend',
    () => reads(part(12, 87), 14) && reads(bank.part('Technology and data', 'spend') * 100, 28),
  ],
  ['map', 'Technology and data has 28% of the capabilities and 14% of the spend', () => false],
  ['map', 'Risk and compliance has 13 of 24 groups', () => false],
  [
    'map',
    'Customer has the most capabilities',
    () => first(bank, 'Customer and market', (d) => bank.inside(d).length),
  ],
  ['map', 'Only Product retirement has a maturity of 1.5', () => inBank((n) => n.maturity === 1.5) === 1],
  [
    'map',
    'Data is the weakest group',
    () => first(bank, 'Data management', (g) => -maturityOf(g), bank.groups),
  ],
  ['garden', 'People has the highest score, 2.9', open],
  ['territory', 'Know your customer and Anti-money laundering cost EUR 11.6m and EUR 10.2m', () => true],
  ['territory', 'Know your customer and Anti-money laundering cost EUR 10.2m and EUR 11.6m', () => false],
  ['territory', 'Payments accounts for up to 7% of the spend', () => true],
  [
    'territory',
    'Payments accounts for at least 10% of the spend',
    () => bank.part('Payments', 'spend') >= 0.1,
  ],
  ['territory', 'One domain takes 28% of the spend', () => true],
  [
    'territory',
    'Five capabilities take 21% of the total: Software engineering, Employee services, Technology operations, Payment processing and Know your customer',
    () => false,
  ],
  ['territory', 'The weather is bad, and Payments costs EUR 28.2m', open],
  ['territory', 'Payments costs EUR 28.2m, so we are in trouble', open],
  ['territory', 'Payments does not cost EUR 28.2m', () => !reads(bank.sum('Payments', 'spend'), 28.2, 1)],
  ['territory', 'Payments costs EUR 28.2m per month', open],
  ['territory', 'Payments saves EUR 28.2m', open],
  ['territory', 'Payments has cost overruns of EUR 28.2m', open],
  ['territory', 'Payments will cost EUR 28.2m', open],
  ['territory', 'Payments cost EUR 28.2m last year', open],
  [
    'territory',
    'Payments costs EUR 28.2m less than Risk management',
    () => reads(bank.sum('Risk management', 'spend') - bank.sum('Payments', 'spend'), 28.2, 1),
  ],
  [
    'iris',
    'Data governance is two points below target, and so is Data quality',
    () => gap(bank.one('Data governance')) === 2 && gap(bank.one('Data quality')) === 2,
  ],
  ['iris', 'If we do nothing, Payments stays 0.8 points below target', open],
  ['iris', 'Payments has reached 85% of its target', open],
  [
    'iceberg',
    '30 capabilities have no link to work that the customer sees, and take 20% of the money',
    () => true,
  ],
  ['bedrock', 'Core banking carries 3 of 24 groups', () => inSet('systems', 'Core banking').size === 3],
]
export const later = [...second, ...again].map(([view, text, truth]) => ({
  model: 'retail-bank',
  view,
  text,
  truth: typeof truth === 'function' ? truth() : truth,
}))

/** `{ model, view, text, truth }`. The truth is `true`, `false` or `open`. */
export const sentences = [
  ...iris.map(([text, truth]) => ({ model: 'retail-bank', view: 'iris', text, truth })),
  ...map.map(([text, truth]) => ({ model: 'retail-bank', view: 'map', text, truth })),
  ...territory.map(([text, truth]) => ({ model: 'retail-bank', view: 'territory', text, truth })),
  ...elsewhere.map(([view, text, truth]) => ({ model: 'retail-bank', view, text, truth })),
  ...hospital.map(([view, text, truth]) => ({ model: 'city-hospital', view, text, truth })),
  ...universal.map(([view, text, truth]) => ({ model: 'universal-bank', view, text, truth })),
  ...odd.map(([model, view, text, truth]) => ({ model, view, text, truth })),
].map((s) => ({ ...s, truth: typeof s.truth === 'function' ? s.truth() : s.truth }))

export const modelOf = (name) => small[name] ?? read(name)
