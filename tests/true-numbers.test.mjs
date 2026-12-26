// Numbers that two texts of CapViz give for one thing: links, support, projects and capabilities at their target.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createAtlas, draw, toSvg } from '../dist/capviz.js'
import { endsSoon, supportOf } from '../dist/model/support.js'

const says = (atlas, view, options = {}) =>
  draw(atlas, view, { width: 1200, height: 800, ...options })
    .findings.map((f) => f.text)
    .join(' ')
const legend = (atlas, view) => toSvg(draw(atlas, view, { width: 1200, height: 800 }))

// Compass ------------------------------------------------------------------------------------------

/** Two domains with three groups each, four parts in each group, and links between the groups. */
const groups = (more = []) => ({
  roots: ['a', 'b'].map((d) => ({
    id: d,
    name: 'Domain ' + d,
    children: [1, 2, 3].map((g) => ({
      id: `${d}${g}`,
      name: `Group ${d}${g}`,
      children: [1, 2, 3, 4].map((p) => ({ id: `${d}${g}.${p}`, name: `Part ${d}${g}.${p}` })),
    })),
  })),
  links: [
    { from: 'a1', to: 'a2', delay: 2 },
    { from: 'a1', to: 'b1', delay: 2 },
    { from: 'a1', to: 'b2', delay: 90 },
    { from: 'b3', to: 'a1', delay: 1 },
    ...more,
  ],
})

test('Compass counts the links of the group above a part, as the panel does', () => {
  const atlas = createAtlas(groups())
  const { needs, neededBy } = atlas.partners(atlas.find('a1.2'))
  assert.deepEqual([needs.size, neededBy.size], [1, 3])
  const inside = atlas.with({ focus: 'a1' })
  const text = says(inside, 'compass', { params: { capability: 'a1.2' } })
  assert.match(text, /^Part a1\.2 needs 1 capability at level 2\. 3 capabilities at level 2 need it\./)
  assert.match(text, /All of them are outside Group a1\./)
  assert.match(text, /The model gives the links of Group a1, and not those of its part Part a1\.2\./)
  // One part does not stop the customers of the group. All of the group does.
  assert.match(text, /A failure of all of Group a1 reaches Group a2 and Group b1 in four hours or less\./)
  assert.match(text, /At the lowest level, this is 8 of 24 capabilities\./)
  // The group itself has the same numbers.
  const group = says(atlas.with({ level: 2 }), 'compass', { params: { capability: 'a1' } })
  assert.match(group, /^Group a1 needs 1 capability at level 2\. 3 capabilities at level 2 need it\./)
  assert.doesNotMatch(group, /The model gives the links/)
})

test('Compass tells when only some links are its own', () => {
  const own = [{ from: 'a1.1', to: 'b3.1', delay: 1 }]
  const inside = createAtlas(groups(own)).with({ focus: 'a1' })
  const text = says(inside, 'compass', { params: { capability: 'a1.1' } })
  assert.match(text, /needs 1 capability at level 2\. 4 capabilities on different levels need it\./)
  assert.match(text, /Some of these links are those of all of Group a1, and not of Part a1\.1 alone\./)
  assert.match(text, /A failure reaches Part b3\.1 in four hours or less\./)
})

test('a part counts once when a failure reaches its group and the part itself', () => {
  const both = createAtlas(groups([{ from: 'a1', to: 'b1.2', delay: 1 }])).with({ focus: 'a1' })
  const text = says(both, 'compass', { params: { capability: 'a1.2' } })
  assert.match(text, /reaches Group a2 and Part b1\.2 in Group b1 in four hours or less\./)
  assert.match(text, /At the lowest level, this is 8 of 24 capabilities\./)
})

test('a group with a link of its own can be the centre of Compass', () => {
  // Almost all links are between parts, so the picture shows the parts.
  const model = groups()
  model.links = [
    ...[1, 2, 3, 4].flatMap((p) => ['a1', 'a2', 'a3'].map((g) => ({ from: `${g}.${p}`, to: `b3.${p}` }))),
    { from: 'a1', to: 'b1' },
  ]
  const at = (capability) => says(createAtlas(model), 'compass', { params: { capability } })
  assert.match(at('b1'), /^Group b1 needs 1 capability at level 2\. No capability needs it\./)
  assert.match(
    at('b1.2'),
    /^Part b1\.2 needs 1 capability at level 2\. .*The model gives the links of Group b1/,
  )
  assert.match(at('b3.1'), /^Part b3\.1 needs 3 capabilities\. No capability needs it\./)
  // A group without one gives its first part.
  assert.match(at('b3'), /^Part b3\.1 needs 3 capabilities\./)
})

// Support ------------------------------------------------------------------------------------------

const systems = (items, model = {}) => {
  const atlas = createAtlas({
    asOf: '2026-11-15',
    roots: [{ id: 'a', name: 'Alpha', children: ['b', 'c'].map((id) => ({ id, name: 'Beta ' + id })) }],
    links: [{ from: 'b', to: 'c' }],
    sets: {
      systems: {
        role: 'systems',
        items: items.map(([name, state, end, capabilities = ['b']]) => ({
          id: name,
          name,
          state,
          end,
          capabilities,
        })),
      },
    },
    ...model,
  })
  const set = atlas.sets.get('systems')
  return { atlas, states: set.items.map((i) => supportOf(atlas, set, i)), set }
}

test('support that ends within a year ends soon, also when the state is a good word', () => {
  const { states, atlas, set } = systems([
    ['Willow', 'Tolerate', '2027-01-28'],
    ['Beacon', 'Invest', '2027-11-14'],
    ['Quill', 'Invest', '2027-12-01'],
    ['Ledger', undefined, '2027-02-01'],
    ['Pillar', 'none', '2027-02-01'],
    ['Orbit', 'Supported', '2026-11-14'],
    // A month without a day lasts to its end.
    ['Tide', 'Supported', '2026-11'],
    ['Relay', 'Supported', '2026-10'],
  ])
  assert.deepEqual(states, [1, 1, 0, 1, 3, 2, 1, 2])
  assert.deepEqual(
    set.items.filter((i) => endsSoon(atlas, set, i)).map((i) => i.name),
    ['Willow', 'Beacon', 'Ledger', 'Pillar', 'Tide'],
  )
})

test('Bedrock and Compass name the limit, and the systems that lose support first', () => {
  const two = systems([
    ['Willow', 'Tolerate', '2027-01-28'],
    ['Beacon', 'Invest', '2027-01-02'],
    ['Quill', 'Migrate', '2027-06-01'],
    ['Core', 'Invest', '2029-06-01'],
  ])
  const text =
    /The support of 3 systems ends within 12 months\. The first ones are Beacon and Willow, in January 2027\./
  for (const view of ['bedrock', 'compass']) {
    assert.match(says(two.atlas, view), text)
    assert.match(legend(two.atlas, view), /Ageing, or support ends within 12 months/)
  }
  const one = systems([['Willow', 'Tolerate', '2027-01-28']])
  assert.match(says(one.atlas, 'bedrock'), /The support of Willow ends in January 2027\./)
  // Without a date there is no limit to name.
  const none = systems([['Willow', 'Ageing']])
  assert.match(legend(none.atlas, 'bedrock'), /Ageing, or support ends soon/)
  assert.doesNotMatch(says(none.atlas, 'bedrock'), /The support of/)
})

test('a decision to remove a system is not the end of its support', () => {
  const { atlas } = systems([
    ['Old', 'Eliminate'],
    ['Core', 'End of support', undefined, ['c']],
  ])
  const text = says(atlas, 'bedrock')
  assert.match(text, /^Core is at the end of support\. The decision is to remove Old\./)
  assert.match(legend(atlas, 'bedrock'), /End of support, or must go/)
  const compass = says(atlas, 'compass', { params: { capability: 'b' } })
  assert.match(compass, /It stands on Old\. The decision is to remove it\./)
  assert.doesNotMatch(compass, /at the end of support/)
  // A date that is over says that the support has ended.
  assert.match(
    says(systems([['Old', 'Eliminate', '2026-01-31']]).atlas, 'bedrock'),
    /^Old is at the end of support\./,
  )
})

test('Bedrock names a system that no capability uses', () => {
  const { atlas } = systems([
    ['Core', 'Supported'],
    ['Lost', 'Supported', undefined, []],
  ])
  assert.match(says(atlas, 'bedrock'), /1 system carries no capability: Lost\./)
})

// Projects -----------------------------------------------------------------------------------------

const box = (id, maturity, target) => ({ id, name: id.toUpperCase(), maturity, target })
const work = {
  asOf: '2026-11-01',
  measures: {
    maturity: { type: 'number', role: 'maturity', domain: [1, 5] },
    target: { type: 'number', role: 'target', domain: [1, 5] },
  },
  roots: [
    { id: 'x', name: 'X', children: [box('b', 2, 4), box('c', 2, 4), box('d', 3, 3), box('e', 1, 2)] },
  ],
  sets: {
    projects: {
      role: 'programmes',
      label: 'Projects',
      items: [
        { id: 'p1', name: 'Short', start: '2026-11-01', end: '2026-12-31', capabilities: ['b'] },
        { id: 'p2', name: 'Long', start: '2026-11-01', end: '2027-10-31', capabilities: ['c'] },
        { id: 'p3', name: 'Free', start: '2026-11-01', end: '2026-12-31', capabilities: ['d'] },
        { id: 'p4', name: 'Past', start: '2025-01-01', end: '2026-06-30', capabilities: ['e'] },
        { id: 'p5', name: 'Good', start: '2025-01-01', end: '2026-06-30', capabilities: ['d'] },
      ],
    },
  },
}

test('Regatta tells what the mean is without the projects that are not ready', () => {
  const atlas = createAtlas(work)
  const scene = draw(atlas, 'regatta', { width: 1200, height: 800 })
  const [time] = scene.params
  const month = time.labels.indexOf('April 2027')
  assert.ok(month > 0, time.labels.join())
  const text = says(atlas, 'regatta', { params: { month } })
  // B is at 4, and half of the way of C is done: the mean of 4, 3, 3 and 1, and not of 4, 2, 3 and 1.
  assert.match(text, /^In April 2027, the mean maturity is 2\.8\. Now, it is 2\./)
  assert.match(text, /The mean counts the part of their work that is done\. Without it, the mean is 2\.5\./)
  // At the end nothing is half done.
  const end = says(atlas, 'regatta', { params: { month: time.max } })
  assert.doesNotMatch(end, /Without it/)
  assert.match(end, /No project is left\./)
})

test('Regatta, Loom and the map count the same projects', () => {
  const atlas = createAtlas(work)
  assert.match(says(atlas, 'loom'), /2 of 5 programmes have ended: Past and Good\./)
  assert.match(
    says(atlas, 'regatta'),
    /2 projects are over\. One of them left 1 capability below the target/,
  )
  // A project that closes no gap also ends.
  const { params } = draw(atlas, 'regatta', { width: 1200, height: 800 })
  const month = params[0].labels.indexOf('January 2027')
  assert.match(
    says(atlas, 'regatta', { params: { month } }),
    /2 more projects have ended by then.* 1 project still works or starts later\./,
  )
  // A project that has ended works on nothing, so it has no sign.
  const map = says(atlas, 'map', { params: { marks: 'projects' } })
  assert.match(map, /3 of 4 capabilities have a project\./)
  assert.match(map, /2 projects have ended, and have no sign here\./)
})

// The date -----------------------------------------------------------------------------------------

test('a model with only a month has the last day of that month, for projects, support and ages', () => {
  const model = {
    ...work,
    asOf: '2026-11',
    sets: {
      projects: {
        role: 'programmes',
        items: [
          { id: 'p1', name: 'Early', start: '2026-01-10', end: '2026-10-31', capabilities: ['b'] },
          { id: 'p2', name: 'Inside', start: '2026-01-10', end: '2026-11-23', capabilities: ['c'] },
          { id: 'p3', name: 'Month', start: '2026-01', end: '2026-11', capabilities: ['e'] },
          { id: 'p4', name: 'Day', start: '2026-01', end: '2026-11-30', capabilities: ['e'] },
          { id: 'p5', name: 'Later', start: '2026-01-10', end: '2026-12-01', capabilities: ['e'] },
        ],
      },
      systems: {
        role: 'systems',
        items: [
          { id: 's1', name: 'Gone', state: 'Invest', end: '2026-11-20', capabilities: ['b'] },
          { id: 's2', name: 'Soon', state: 'Invest', end: '2027-11-30', capabilities: ['b'] },
          { id: 's3', name: 'Good', state: 'Invest', end: '2027-12-01', capabilities: ['b'] },
          { id: 's4', name: 'Day', state: 'Invest', end: '2026-11-30', capabilities: ['b'] },
          { id: 's5', name: 'Month', state: 'Invest', end: '2026-11', capabilities: ['b'] },
        ],
      },
    },
  }
  for (const asOf of ['2026-11', '2026-11-30']) {
    const atlas = createAtlas({ ...model, asOf })
    assert.match(
      says(atlas, 'loom'),
      /4 of 5 programmes have ended: Early, Inside, Month and 1 more\./,
      asOf,
    )
    assert.match(says(atlas, 'regatta'), /4 projects are over/, asOf)
    const set = atlas.sets.get('systems')
    assert.deepEqual(
      set.items.map((i) => supportOf(atlas, set, i)),
      [2, 1, 0, 2, 2],
      asOf,
    )
  }
  assert.equal(
    createAtlas({ ...model, asOf: '2028-02' }).today(),
    createAtlas({ ...model, asOf: '2028-02-29' }).today(),
  )
})

test('between two months without a day, an age has only full months', () => {
  const ages = (asOf, dates) => {
    const atlas = createAtlas({
      asOf,
      measures: { seen: { type: 'date' } },
      roots: [
        { id: 'a', name: 'A', children: dates.map((seen, i) => ({ id: 'a' + i, name: 'A' + i, seen })) },
        { id: 'z', name: 'Z', children: [{ id: 'z1', name: 'Z1' }] },
      ],
    })
    return ['a', ...dates.map((_, i) => 'a' + i)].map((id) => atlas.number('seen', atlas.find(id)))
  }
  // The first number is the mean of the group.
  assert.deepEqual(ages('2026-11', ['2025-11', '2026-05', '2026-11']), [6, 12, 6, 0])
  assert.deepEqual(ages('2026-12-01', ['2025-12', '2026-06', '2026-12']), [6, 12, 6, 0])
  // A date with a day counts to the last day of the month.
  const [, year, week] = ages('2026-11', ['2025-11-30', '2026-11-23'])
  assert.equal(year, 12)
  assert.ok(week > 0 && week < 0.3)
})

// The target ---------------------------------------------------------------------------------------

test('Iris and the map count the same capabilities at the target', () => {
  const part = (id, gaps) => ({
    id,
    name: 'Group ' + id,
    children: gaps.map((gap, i) => box(id + i, 3, 3 + gap)),
  })
  const almost = Array.from({ length: 40 }, (_, i) => (i ? 0 : 1))
  const atlas = createAtlas({
    measures: work.measures,
    roots: ['p', 'q'].map((d) => ({
      id: d,
      name: 'Domain ' + d,
      children: [part(d + 'a', almost), part(d + 'b', [0, 0]), part(d + 'c', [1, 1])],
    })),
  }).with({ level: 2 })
  // The mean gap of the first group is 0.025. A box with a 0 would say that it is at its target.
  const map = draw(atlas, 'map', { width: 1200, height: 800, params: { shows: 'gap' } })
  assert.match(
    map.findings.map((f) => f.text).join(' '),
    /2 of the 6 capabilities at level 2 are at the target or above it\./,
  )
  assert.match(toSvg(map), />0\.0[23]</)
  assert.match(says(atlas, 'iris'), /2 of the 6 capabilities at level 2 are at the target now\./)
})
