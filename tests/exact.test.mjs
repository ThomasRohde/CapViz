/** Facts, states, colours and small numbers: each picture and each sentence must be exactly what the model says. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, draw, fromTable, overview, parseTable, toSvg } from '../dist/capviz.js'
import { allOf, eachOf, groupShare, shareOf } from '../dist/model/count.js'
import { supportOf } from '../dist/model/support.js'

const read = (name) =>
  JSON.parse(readFileSync(new URL('../models/' + name + '.json', import.meta.url), 'utf8'))
const table = (rows) => createAtlas(fromTable(parseTable(rows)))
const size = { width: 1200, height: 800 }
const says = (atlas, view, options = {}) =>
  draw(atlas, view, { ...size, ...options })
    .findings.map((f) => f.text)
    .join(' ')

// Jigsaw

const remarks = `ID,Domain,Capability,Owner,Maturity,Vendor,Comments
1,Sales,,Ann,3,,Ask Ann first
1.1,Sales,Offers,,,Acme,
1.2,Sales,Orders,Bo,2,,Old text
1.3,Sales,Prices,Cy,4,Bcme,
2,Service,,,,Dcme,Nobody knows
2.1,Service,Claims,Di,,,
2.2,Service,Help desk,Ed,1,Ecme,`

test('a comment is not a fact that must be full', () => {
  const atlas = table(remarks)
  const scene = draw(atlas, 'jigsaw', size)
  assert.doesNotMatch(toSvg(scene), /comment/i)
  // Owner, maturity and vendor. Offers gets the owner and the maturity of Sales. A vendor of a group is a text,
  // so it says nothing about its parts: Orders and Claims have none. Claims has no maturity either.
  assert.match(says(atlas, 'jigsaw'), /only 3 of 5 capabilities have all 3 kinds of facts/)
  assert.match(says(atlas, 'jigsaw'), /These have no vendor: Orders and Claims/)
  for (const options of [{ level: 1 }, { focus: '2' }])
    assert.doesNotMatch(says(atlas.with(options), 'jigsaw'), /comment/i)
  assert.match(says(atlas.with({ level: 1 }), 'jigsaw'), /only 3 of 5 capabilities at the lowest level/)
  assert.match(says(atlas.with({ focus: '2' }), 'jigsaw'), /only 1 of 2 capabilities has all 3/)
})

test('each name for a column of remarks is known, also with a few different values', () => {
  for (const name of ['Comments', 'Notes', 'Remarks', 'Description', 'Maturity comment', 'Bemærkninger']) {
    const rows = ['ID,Domain,Capability,Maturity,Status,' + name]
    for (let i = 1; i <= 8; i++)
      rows.push(`1.${i},Sales,Part ${i},${1 + (i % 4)},Live,${i % 2 ? 'Ask' : ''}`)
    const text = says(table(rows.join('\n')), 'jigsaw')
    assert.match(text, /8 capabilities has both kinds of facts/, name)
  }
  // A model with only names and remarks has no facts yet.
  const bare = table('ID,Domain,Capability,Notes\n1.1,Sales,Offers,Old\n1.2,Sales,Orders,')
  assert.match(says(bare, 'jigsaw'), /has only names and texts for its 2 capabilities/)
})

test('a link of a group is a link for each of its parts', () => {
  const model = read('universal-bank')
  const linked = new Set(model.links.flatMap((l) => [l.from, l.to]))
  let [all, none] = [0, 0]
  const walk = (node, above) => {
    const here = above || linked.has(node.id)
    if (node.children?.length) return node.children.forEach((n) => walk(n, here))
    all++
    if (!here) none++
  }
  model.roots.forEach((r) => walk(r, false))
  const text = says(createAtlas(model), 'jigsaw', { params: { fact: 'links' } })
  assert.match(text, new RegExp(`^${none} of ${all.toLocaleString('en-GB')} capabilities.* have no link`))
})

// Support

const supported = (state, more = {}, model = {}) => {
  const atlas = createAtlas({
    asOf: '2026-06',
    roots: [{ id: 'a', name: 'Alpha', children: [{ id: 'b', name: 'Beta' }] }],
    sets: {
      systems: {
        role: 'systems',
        items: [{ id: 's', name: 'Old one', layer: 'Apps', capabilities: ['b'], state, ...more }],
      },
    },
    ...model,
  })
  const set = [...atlas.sets.values()][0]
  return { atlas, state: supportOf(atlas, set, set.items[0]) }
}

test('a state with a year to come is a plan, and not the end of support', () => {
  for (const [state, expected] of [
    ['Retire 2030', 1],
    ['Eliminate 2027', 1],
    ['End of support (2031)', 1],
    ['Retire 2026', 2],
    ['Retire 2024', 2],
    ['Retired 2019', 2],
    ['Retire', 2],
    ['Migrate 2030', 1],
    ['Supported 2030', 0],
    ['Something', undefined],
  ])
    assert.equal(supported(state).state, expected, state)
  // Without a date of the model, only a word that says that it is over is the end.
  assert.equal(supported('Retire 2030', {}, { asOf: undefined }).state, 1)
  assert.equal(supported('Retired 2019', {}, { asOf: undefined }).state, 2)
})

test('the date of the end is stronger than a plan in words', () => {
  assert.equal(supported('Retire', { end: '2028-01' }).state, 1)
  assert.equal(supported('Retire', { end: '2025-01' }).state, 2)
  assert.equal(supported('Supported', { end: '2025-01' }).state, 2)
  assert.equal(supported('Retired', { end: '2028-01' }).state, 2)
})

test('no view says that a planned end is there already', () => {
  for (const [state, ended] of [
    ['Retire 2030', false],
    ['Retire 2025', true],
  ]) {
    const { atlas } = supported(state)
    assert.equal(/at the end of support/.test(says(atlas, 'bedrock')), ended, state)
  }
  // It must still leave its house one day.
  assert.match(says(supported('Retire 2030').atlas, 'tenants'), /must leave/)
})

// Own colours

const own = ['#FDD835', '#BBDEFB', '#0A2A5E', '#8A8A8A', '#F5F5F5', '#111111', '#E36C37', '#CDDC39']
const colored = (name) => {
  const model = read(name)
  model.roots.forEach((r, i) => (r.color = own[i % own.length]))
  return createAtlas(model)
}
const contrast = (a, b) => {
  const light = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [x, y] = [light(a), light(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const fills = (svg) => new Set([...svg.matchAll(/ fill="(#[0-9a-f]{6})"/gi)].map((m) => m[1].toUpperCase()))

const small = colored('retail-bank')
const exact = ['map', 'deep', 'jigsaw', 'iris', 'circuit', 'mobile', 'spread', 'territory']
const more = ['periodic', 'bedrock', 'compass', 'tenants', 'spectrum', 'division', 'receipt', 'pinball']

test('an own colour of a domain is exact on each theme', () => {
  for (const view of [...exact, ...more])
    for (const theme of ['light', 'dark', 'print']) {
      const all = fills(toSvg(draw(small, view, { ...size, theme })))
      // Some views show only the domains that their picture needs.
      const least = more.includes(view) ? 1 : own.length
      const found = own.filter((color) => all.has(color))
      assert.ok(found.length >= least, `${view} on ${theme} has only ${found}`)
      // These are what became of the yellow and of the dark blue before.
      for (const wrong of ['#B0A035', '#C4AB35']) assert.ok(!all.has(wrong), view + ' on ' + theme)
    }
})

test('the wall map has the exact colours, and a name on each of them is easy to read', () => {
  const wall = colored('universal-bank')
  for (const [atlas, options] of [
    [small, size],
    [wall, { width: 4494, height: 3179, detail: 6 }],
  ])
    for (const theme of ['light', 'dark', 'print'])
      for (const view of atlas === small ? ['map', 'deep'] : ['map']) {
        const svg = toSvg(draw(atlas, view, { ...options, theme }))
        const all = fills(svg)
        assert.deepEqual(
          own.filter((color) => !all.has(color)),
          [],
          view + ' on ' + theme,
        )
        // The bar of a domain comes first in its group, and its name comes next.
        let bars = 0
        for (const [, fill, rest] of svg.matchAll(
          /<path[^>]* fill="(#[0-9A-F]{6})"[^>]*\/>(<text[^>]*>)/g,
        )) {
          if (!own.includes(fill)) continue
          const ink = / fill="(#[0-9a-f]{6})"/i.exec(rest)?.[1]
          assert.ok(ink && contrast(ink, fill) >= 4.5, `${view} on ${theme}: ${ink} on ${fill}`)
          bars++
        }
        assert.ok(bars >= atlas.domains.length, `${view} on ${theme}: ${bars} bars`)
      }
})

test('a pale colour on white and a dark colour on a dark ground have an edge', () => {
  for (const [theme, color, ground] of [
    ['light', '#FDD835', '#FFFFFF'],
    ['light', '#F5F5F5', '#FFFFFF'],
    ['dark', '#0A2A5E', '#0C1C24'],
  ])
    for (const view of ['iris', 'spread']) {
      const svg = toSvg(draw(small, view, { ...size, theme }))
      const shapes = [...svg.matchAll(/<(?:path|circle|rect)[^>]*>/g)].map((m) => m[0])
      const own = shapes.filter((s) => s.includes(`fill="${color}"`))
      assert.ok(own.length > 5)
      for (const s of own) {
        const edge = / stroke="(#[0-9a-f]{6})"/i.exec(s)?.[1]
        assert.ok(edge && contrast(edge, ground) >= 3, `${view} on ${theme}: ${edge} around ${color}`)
      }
    }
  // A colour of the theme needs no edge, so a model without own colours has the same picture as before.
  const plain = toSvg(draw(createAtlas(read('retail-bank')), 'iris', size))
  assert.doesNotMatch(plain, /<path[^>]* fill="#D99A00"[^>]* stroke=/)
})

// Words

/** A model with the given number of capabilities in each domain. 0 is a domain that is a capability itself. */
function tiny(shape) {
  let k = 0
  const ids = []
  const facts = (id) => {
    const i = k++
    ids.push(id)
    return {
      id,
      name: ['Alpha', 'Bravo', 'Charlie', 'Delta'][i],
      maturity: [2, 3, 2, 4][i],
      target: [4, 4, 3, 5][i],
      importance: [5, 4, 3, 5][i],
      cost: [10, 20, 5, 8][i],
      automation: [70, 80, 20, 65][i],
    }
  }
  const roots = shape.map((n, d) =>
    n
      ? {
          id: 'd' + d,
          name: 'Domain ' + (d + 1),
          children: Array.from({ length: n }, () => facts('c' + k)),
        }
      : facts('d' + d),
  )
  const some = (...i) => [...new Set(i.map((x) => ids[x % ids.length]))]
  const links = [
    [0, 1],
    [1, 2],
    [0, 2],
    [2, 3],
  ]
  return createAtlas({
    name: 'Tiny',
    asOf: '2026-12',
    roots,
    links: links
      .filter((l) => l.every((i) => ids[i]))
      .map(([from, to]) => ({ from: ids[from], to: ids[to] })),
    sets: {
      units: {
        role: 'units',
        items: [
          { id: 'u1', name: 'North', capabilities: some(0, 1) },
          { id: 'u2', name: 'South', capabilities: some(0, 1, 2) },
          { id: 'u3', name: 'West', capabilities: some(0, 1, 3) },
        ],
      },
      systems: {
        role: 'systems',
        items: [
          { id: 's1', name: 'Core', layer: 'Apps', state: 'retire', capabilities: some(0, 1) },
          { id: 's2', name: 'Web', layer: 'Apps', state: 'ok', capabilities: some(0, 2) },
          { id: 's3', name: 'Cloud', layer: 'Base', state: 'old', capabilities: some(0, 1, 2, 3) },
        ],
      },
      products: {
        role: 'products',
        items: [
          { id: 'p1', name: 'Loan', capabilities: some(0, 1) },
          { id: 'p2', name: 'Card', capabilities: some(0, 2) },
        ],
      },
      goals: { role: 'goals', items: [{ id: 'g1', name: 'Grow', capabilities: some(0, 1) }] },
    },
  })
}

test('the shared words for one, two and many', () => {
  assert.deepEqual(
    [1, 2, 3, 1200].map((n) => allOf(n, 'capability', 'capabilities')),
    ['the only capability', 'both capabilities', 'all 3 capabilities', 'all 1,200 capabilities'],
  )
  assert.equal(eachOf('1 domain'), '1 domain')
  assert.equal(eachOf('12 domains'), 'each of 12 domains')
  const [one, two, three] = [tiny([1]), tiny([2]), tiny([1, 2])]
  assert.equal(shareOf(one, 1), 'the only capability')
  assert.equal(shareOf(one, 0), '0 of 1 capability')
  assert.equal(shareOf(two, 2), 'both capabilities')
  assert.equal(shareOf(two, 1), '1 of 2 capabilities')
  assert.equal(shareOf(three, 3), 'all 3 capabilities')
  assert.equal(shareOf(three, 2, 2), 'both capabilities with a value')
  assert.equal(shareOf(three, 1, 2), '1 of the 2 capabilities with a value')
  assert.equal(shareOf(three.with({ level: 1 }), 2), 'both capabilities at level 1')
  assert.equal(groupShare(three, 2), 'both domains')
  assert.equal(groupShare(three, 1), '1 of 2 domains')
  assert.equal(groupShare(tiny([1, 1, 1]), 3), 'all 3 domains')
})

const ours =
  'bedrock,chains,circuit,compass,deep,division,freight,iris,jigsaw,map,mobile,periodic,pinball,receipt,score,spectrum,spread,stadium,tenants,territory'.split(
    ',',
  )

test('the sentences are correct for a model with one, two or three domains and capabilities', () => {
  const wrong =
    /\b(?:all|none of the|each of the) [12]\b|\b(\d+) of (?:the )?\1\b|\bfor each of 1\b|\b[Aa]ll of them is\b|\b1 (?:capabilities|domains|parts|levels|links)\b|\b1 of them are\b|at most 100%|100% of the total/i
  const drawn = new Set()
  for (const shape of [[1], [2], [3], [1, 1], [1, 2], [1, 1, 1], [2, 1, 1], [0], [0, 0], [0, 0, 0]]) {
    const atlas = tiny(shape)
    const parts = [atlas]
    if (shape.length > 1 && shape[0]) parts.push(atlas.with({ level: 1 }), atlas.with({ focus: 'd1' }))
    for (const part of parts)
      for (const { view, ready } of overview(part)) {
        if (!ready || !ours.includes(view)) continue
        const scene = draw(part, view, size)
        drawn.add(view)
        for (const text of [scene.description, ...scene.findings.map((f) => f.text)]) {
          assert.doesNotMatch(text, wrong, `${view}, domains with ${shape} capabilities`)
          assert.match(text, /^[^a-z]/, view)
        }
      }
  }
  // Pinball and Score need measures that these models do not have.
  for (const view of ours.filter((v) => !['pinball', 'score'].includes(v))) assert.ok(drawn.has(view), view)
})

test('the sentences for two say "both" and "neither"', () => {
  const two = tiny([2])
  assert.match(says(two, 'circuit'), /60% or more of the work in both capabilities\. 1 of them is ready/)
  assert.match(says(two, 'jigsaw'), /Nothing is missing\. Both capabilities have all \d kinds of facts/)
  assert.match(says(two, 'spectrum'), /have the same lines/)
  // Two layers are equally wide, so none is the widest.
  assert.doesNotMatch(says(two, 'bedrock'), /widest/)
  assert.doesNotMatch(says(two, 'spectrum'), /most different/)
  assert.match(says(tiny([1, 2]), 'receipt'), /Alpha is on both receipts/)
  assert.match(
    says(tiny([1, 2]).with({ focus: 'd1' }), 'tenants'),
    /Cloud supports both capabilities at level 2/,
  )
  const one = tiny([1])
  assert.match(says(one, 'circuit'), /in the only capability\. It is not ready/)
  assert.match(says(one, 'territory'), /^Alpha has all of the land\.$/)
  assert.match(says(two, 'compass'), /^Alpha needs no capability\. 1 capability needs it\./)
  assert.match(says(one, 'iris'), /Close this gap first: Alpha\./)
  const part = tiny([1, 2]).with({ focus: 'd1' })
  assert.match(
    says(part, 'freight'),
    /2 of 3 dependencies are with another part of the model, most often with Alpha/,
  )
  assert.match(
    says(tiny([1, 1, 1]).with({ focus: 'd1' }), 'freight'),
    /Both dependencies are with another part of the model/,
  )
  assert.match(
    says(tiny([1, 1]).with({ focus: 'd1' }), 'freight'),
    /The only dependency is with another part of the model, with Alpha\./,
  )
  assert.match(says(part, 'stadium'), /Neither capability has an importance of 4 or more/)
  assert.match(says(part, 'deep'), /has 2 capabilities\. You see both of them\./)
})

test('a jigsaw with a hole does not say "none of the 1"', () => {
  const [a, b] = [
    { id: 'a', name: 'Alpha', maturity: 2 },
    { id: 'b', name: 'Bravo', cost: 3 },
  ]
  const text = (roots, more) =>
    says(
      createAtlas({
        roots,
        measures: { cost: { aggregate: 'sum' }, maturity: { role: 'maturity' } },
        ...more,
      }),
      'jigsaw',
    )
  assert.match(
    text([a, b]),
    /^The model knows 50% of its facts, but neither capability has both kinds of facts\./,
  )
  assert.match(
    text([{ ...a, cost: 1 }, b]),
    /^The model knows 75% of its facts, but only 1 of 2 capabilities has both kinds of facts\./,
  )
  assert.match(
    text([
      { ...a, cost: 1 },
      { ...b, maturity: 4 },
    ]),
    /^Both capabilities have both kinds of facts that the model uses\./,
  )
  // The part with one capability has a hole, because the rest of the model has costs.
  const roots = [
    { id: 'x', name: 'North', children: [a] },
    { id: 'y', name: 'South', children: [{ ...b, maturity: 4 }] },
  ]
  const north = createAtlas({ roots, measures: { cost: { aggregate: 'sum' } } }).with({ focus: 'x' })
  assert.match(says(north, 'jigsaw'), /^This part knows 50% of its facts\. Alpha has no cost\. /)
})

test('a strip is the most different only when no strip is equal to it', () => {
  const same = says(tiny([2]), 'spectrum')
  assert.match(same, /North, South and West have the same lines/)
  assert.doesNotMatch(same, /different/)
  const strips = (lines) =>
    createAtlas({
      roots: ['Alpha', 'Bravo', 'Charlie', 'Delta'].map((name) => ({ id: name, name })),
      sets: {
        units: {
          role: 'units',
          items: lines.map((capabilities, i) => ({ id: 'u' + i, name: 'Unit ' + (i + 1), capabilities })),
        },
      },
    })
  const [a, b, c, d] = ['Alpha', 'Bravo', 'Charlie', 'Delta']
  assert.match(
    says(
      strips([
        [a, b],
        [a, b, d],
        [a, c],
      ]),
      'spectrum',
    ),
    /Unit 3 is the most different\. It shares at most 33% with another strip\./,
  )
  // Two strips that are equally different are both in the sentence.
  assert.match(
    says(strips([[a, b], [a, b], [c], [d]]), 'spectrum'),
    /Unit 3 and Unit 4 are the most different\. Each of them has no capability in common with another strip\./,
  )
})
