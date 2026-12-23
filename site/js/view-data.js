// The data that a reader can have beside the names of the capabilities. The list on /views/ and the
// tool that writes the page both use it. The library decides which views the data opens.

/** One box in the list for each kind of data. */
export const kinds = [
  ['maturity', 'Maturity'],
  ['target', 'Target'],
  ['importance', 'Importance'],
  ['cost', 'Cost'],
  ['lead', 'Lead over the market'],
  ['assessed', 'Assessment date'],
  ['units', 'Units that do the work'],
  ['products', 'Products'],
  ['systems', 'Systems'],
  ['journeys', 'Journeys'],
  ['needs', 'Dependencies'],
  ['projects', 'Projects'],
  ['aspects', 'People, process, data'],
  ['automation', 'Work that AI can do'],
  ['visibility', 'Work that a customer sees'],
  ['tolerance', 'Hours that it can be down'],
  ['times', 'Times of each step'],
  ['load', 'Load by week'],
  ['partner', 'Scores of a partner'],
  ['earlier', 'An earlier version'],
]

/** A very small model with the data that the reader has. */
export function sample(have) {
  const leaf = (id, n) => ({
    id,
    name: id,
    ...(have.has('maturity') && { maturity: n }),
    ...(have.has('target') && { target: 5 }),
    ...(have.has('importance') && { importance: n }),
    ...(have.has('cost') && { cost: n * 10 }),
    ...(have.has('lead') && { lead: n * 20 }),
    ...(have.has('assessed') && { assessed: '2026-0' + n + '-01' }),
    ...(have.has('partner') && { partner: n }),
    ...(have.has('automation') && { automation: n * 20 }),
    ...(have.has('visibility') && { visibility: n * 20 }),
    ...(have.has('tolerance') && { tolerance: n * 4 }),
    ...(have.has('load') && { load: [n, 2, 3] }),
    ...(have.has('aspects') && { skills: n, process: 2, data: 4 }),
  })
  // Some views compare two items, so each list has two.
  const items = (x = ['a', 'b'], y = ['b', 'c']) => ({
    items: [
      { id: 'x', name: 'x', capabilities: x },
      { id: 'y', name: 'y', capabilities: y },
    ],
  })
  const roots = [
    { id: 'one', name: 'one', children: [leaf('a', 1), leaf('b', 3)] },
    { id: 'two', name: 'two', children: [leaf('c', 2), leaf('d', 4)] },
  ]
  const steps = [
    { capability: 'a', start: 0, end: 1 },
    { capability: 'b', start: 1, end: 2 },
  ]
  return {
    roots,
    ...(have.has('aspects') && {
      measures: Object.fromEntries(
        ['skills', 'process', 'data'].map((k) => [k, { role: 'aspect', domain: [1, 5] }]),
      ),
    }),
    sets: {
      ...(have.has('units') && { units: items() }),
      ...(have.has('products') && { products: items() }),
      ...(have.has('systems') && { systems: items() }),
      ...(have.has('projects') && { projects: items() }),
      ...((have.has('journeys') || have.has('times')) && {
        journeys: have.has('times') ? items(steps, steps) : items(),
      }),
    },
    ...(have.has('needs') && { links: [{ from: 'a', to: 'b' }] }),
    ...(have.has('earlier') && { baseline: { roots } }),
  }
}

/**
 * What a view still needs. A new view can use a kind of data that the small model above does not hold.
 * Such a kind has its own box, and the value of the box is a plus and the name of the channel.
 */
export const lacks = (support, have) =>
  support.ready ? [] : support.missing.filter((m) => !have.has('+' + m.label))
