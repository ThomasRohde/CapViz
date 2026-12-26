/** Facts, states, colours and small numbers: each picture and each sentence must be exactly what the model says. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, draw, fromTable, overview, parseTable, toSvg } from '../dist/capviz.js'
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
