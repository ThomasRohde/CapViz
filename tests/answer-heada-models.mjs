// Models that break sentences. Each one has all the data that the views need, unless its name says that it has not.

let next = 0
const cap = (name, values = {}, children) => ({
  id: 'c' + ++next,
  name,
  ...values,
  ...(children && { children }),
})
const base = {
  cost: 10,
  maturity: 2,
  target: 4,
  importance: 4,
  lead: 30,
  ai: 70,
  assessed: '2025-01-01',
  people: 3,
  process: 2,
  data: 1,
}
const measures = {
  cost: { label: 'Yearly spend', role: 'cost', unit: 'million euro' },
  maturity: { label: 'Maturity', role: 'maturity', domain: [1, 5] },
  target: { label: 'Target', role: 'target', domain: [1, 5] },
  importance: { label: 'Importance', role: 'importance', domain: [1, 5] },
  lead: { label: 'Lead over the market', role: 'advantage', unit: 'points', domain: [0, 100] },
  ai: { label: 'Work that AI can do', role: 'automation', unit: '%', domain: [0, 100] },
  assessed: { label: 'Last assessment', role: 'assessed', type: 'date' },
  people: { label: 'People', role: 'aspect', domain: [1, 5] },
  process: { label: 'Process', role: 'aspect', domain: [1, 5] },
  data: { label: 'Data', role: 'aspect', domain: [1, 5] },
}
/** Give each model links and sets that are about its own capabilities. */
function finish(name, roots, more = {}) {
  const leaves = []
  const walk = (c) => (c.children?.length ? c.children.forEach(walk) : leaves.push(c.id))
  roots.forEach(walk)
  const links = leaves.slice(1).map((id, i) => ({ from: id, to: leaves[i], delay: 2 }))
  const every = (k, of) => leaves.filter((_, i) => i % k === of)
  const set = (label, role, items) => ({ label, role, items: items.filter((i) => i.capabilities.length) })
  return {
    id: name,
    name,
    asOf: '2026-12-01',
    measures,
    roots,
    links,
    sets: {
      units: set('Units', 'units', [
        { name: 'North', capabilities: every(2, 0) },
        { name: 'South', capabilities: leaves.slice(0, Math.ceil(leaves.length / 2)) },
      ]),
      products: set('Products', 'products', [
        { name: 'Loan', capabilities: every(2, 0) },
        { name: 'Card', capabilities: every(3, 0) },
      ]),
      programmes: set('Programmes', 'programmes', [{ name: 'Renew', capabilities: every(2, 1) }]),
    },
    ...more,
  }
}
const some = (n, name, values) => Array.from({ length: n }, (_, i) => cap(name(i), values(i)))

/** One capability, and nothing else. */
const alone = () => finish('alone', [cap('Pricing', base)])
/** One domain that has all the capabilities. */
const oneDomain = () =>
  finish('oneDomain', [
    cap(
      'Sales',
      {},
      some(
        6,
        (i) => 'Task ' + 'ABCDEF'[i],
        (i) => ({ ...base, cost: i + 1, maturity: 1 + (i % 4), lead: i * 17 }),
      ),
    ),
  ])
/** A list without domains. */
const list = () =>
  finish(
    'list',
    some(
      9,
      (i) => 'Step ' + (i + 1),
      (i) => ({ ...base, cost: 9 - i, maturity: 1 + (i % 5), importance: 1 + (i % 5), lead: 10 * i }),
    ),
  )
const domains = (count, inside, values, title = (d) => 'Domain ' + 'ABCDEFGHIJ'[d]) =>
  Array.from({ length: count }, (_, d) =>
    cap(
      title(d),
      {},
      some(
        typeof inside === 'function' ? inside(d) : inside,
        (i) => title(d) + ' work ' + (i + 1),
        (i) => ({ ...base, ...values(d, i) }),
      ),
    ),
  )
/** All values are equal. */
const equal = () =>
  finish(
    'equal',
    domains(3, 4, () => ({})),
  )
/** All are at their target, and nothing is weak. */
const perfect = () =>
  finish(
    'perfect',
    domains(3, 3, (d, i) => ({
      maturity: 5,
      target: 5,
      lead: 90,
      cost: 1 + d + i,
      assessed: '2026-11-01',
    })),
  )
/** The first two of each order are equal. */
const ties = () =>
  finish(
    'ties',
    domains(4, 4, (d, i) => ({
      cost: d < 2 ? 10 : 2 + i,
      maturity: i < 2 ? 1 : 3 + (d % 2),
      lead: i < 2 ? 80 : 20,
      importance: i < 2 ? 5 : 2,
      data: d < 2 ? 1 : 2,
      process: d < 2 ? 1 : 3,
    })),
  )
/** Only names. */
const names = () => ({
  id: 'names',
  name: 'names',
  roots: [cap('Sales', {}, [cap('Offers'), cap('Prices')]), cap('Service', {}, [cap('Repairs')])],
})
/** Half of the values are missing, a different half for each measure. */
const holes = () =>
  finish(
    'holes',
    domains(4, 5, (d, i) => ({
      cost: (d + i) % 3 ? 5 + d + i : undefined,
      maturity: (d + i) % 2 ? 1 + ((d * i) % 4) : undefined,
      target: (d * i) % 3 ? 4 : undefined,
      importance: i % 4 ? 1 + ((d + 2 * i) % 5) : undefined,
      lead: (d + 2 * i) % 3 ? 11 * i + d : undefined,
      ai: i % 2 ? 40 + 10 * d : undefined,
      assessed: (d + i) % 4 ? '2026-0' + (1 + i) + '-01' : undefined,
      data: d % 2 ? 1 + i / 2 : undefined,
    })),
  )
const long =
  'The planning and the control of all the physical and digital places where people and machines work '
/** Names of more than 90 letters. */
const longNames = () =>
  finish(
    'longNames',
    domains(
      3,
      4,
      (d, i) => ({ cost: 1 + d * 3 + i, maturity: 1 + ((d + i) % 4), lead: 13 * i + d }),
      (d) => long + 'ABC'[d],
    ),
  )
/** Names with commas, numbers, "and", and the words of a sentence. */
const strange = () => {
  const list = [
    ['Plan, build and run', ['Tier 1', '3D design', 'R&D, tests', '24/7 help']],
    ['Research and development', ['All', 'None', 'The rest', 'e-Sales']],
    ['no name', ['50% rebates', 'Buy; sell', 'A "B" C', 'Ledger (old)']],
  ]
  return finish(
    'strange',
    list.map(([name, children], d) =>
      cap(
        name,
        {},
        children.map((n, i) =>
          cap(n, { ...base, cost: 2 + d + i * i, maturity: 1 + ((d + i) % 4), lead: 9 * d + 17 * i }),
        ),
      ),
    ),
  )
}
/** Two capabilities with one name, in different domains, in one domain, and as a parent and its child. */
const twins = () =>
  finish('twins', [
    cap('Finance', {}, [
      cap('Reporting', { ...base, cost: 40, maturity: 1, lead: 95 }),
      cap('Finance', { ...base, cost: 5, maturity: 3 }),
      cap('Ledger', { ...base, cost: 2, maturity: 4 }),
    ]),
    cap('Risk', {}, [
      cap('Reporting', { ...base, cost: 30, maturity: 2, lead: 80 }),
      cap('Limits', { ...base, cost: 3, maturity: 3, lead: 5 }),
      cap('Limits', { ...base, cost: 4, maturity: 4, lead: 6 }),
    ]),
  ])
/** A credit is a negative amount, and it can make the total small. */
const negative = () =>
  finish(
    'negative',
    domains(3, 4, (d, i) => ({ cost: d === 0 ? -5 - i : 4 + i, lead: d * 10 - 20 + i, maturity: 1 + i })),
    {
      measures: {
        ...measures,
        lead: { label: 'Lead', role: 'advantage', unit: 'points', domain: [-50, 50] },
      },
    },
  )
/** The money is known for the groups only, and the scores for the capabilities. */
const highMoney = () =>
  finish(
    'highMoney',
    Array.from({ length: 4 }, (_, d) =>
      cap(
        'Domain ' + 'ABCD'[d],
        {},
        Array.from({ length: 3 }, (_, g) =>
          cap(
            'Group ' + 'ABCD'[d] + (g + 1),
            { cost: 5 + d * 7 + g },
            some(
              3 + g,
              (i) => 'Task ' + 'ABCD'[d] + (g + 1) + (i + 1),
              (i) => ({ ...base, cost: undefined, maturity: 1 + ((d + g + i) % 4), lead: 7 * i + d * 9 }),
            ),
          ),
        ),
      ),
    ),
  )
/** Very small and very large amounts. */
const sizes = () =>
  finish(
    'sizes',
    domains(3, 6, (d, i) => ({
      cost: d === 0 ? 1234567 * (i + 1) : 0.004 * (i + 1),
      maturity: 1 + 0.37 * i,
    })),
  )
/** Five levels, and only some branches go down to the last one. */
const deep = () => {
  let k = 0
  const grow = (name, level) =>
    level === 5 || (level > 2 && k % 5 === 0)
      ? cap(name, {
          ...base,
          cost: 1 + (++k % 7),
          maturity: 1 + (k % 5),
          target: 3 + (k % 3),
          importance: 1 + (k % 5),
          lead: (k * 37) % 100,
          ai: (k * 53) % 100,
          assessed: '202' + (4 + (k % 3)) + '-0' + (1 + (k % 9)) + '-01',
        })
      : cap(
          name,
          {},
          Array.from({ length: 3 + (k++ % 2) }, (_, i) => grow(name + '.' + (i + 1), level + 1)),
        )
  return finish(
    'deep',
    ['P', 'Q', 'R', 'S', 'T'].map((n) => grow(n, 1)),
  )
}
export const odd = {
  alone,
  oneDomain,
  list,
  equal,
  perfect,
  ties,
  names,
  holes,
  longNames,
  strange,
  twins,
  negative,
  highMoney,
  sizes,
  deep,
}
