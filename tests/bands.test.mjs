import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createAtlas,
  dark,
  draw,
  fromTable,
  fromWorkbook,
  light,
  ModelError,
  parseTable,
  toSvg,
  toWorkbookBytes,
} from '../dist/capviz.js'
import { contrast, readable } from '../dist/scene/color.js'
import { json, universal } from './samples.mjs'
import { check, schema } from './schema.mjs'

const code = (want) => (e) => e instanceof ModelError && e.code === want
/** Two domains. The first one has the values of the test, and the second one has 1 and 4. */
const model = (values, measures = {}, key = 'maturity') => ({
  measures,
  roots: [
    {
      id: 'a',
      name: 'Sales',
      children: values.map((v, i) => ({ id: 'a' + i, name: 'Part ' + i, [key]: v })),
    },
    { id: 'b', name: 'Work', children: [1, 4].map((v) => ({ id: 'b' + v, name: 'Job ' + v, [key]: v })) },
  ],
})
const legend = (scene) =>
  toSvg(scene)
    .split('class="cv-legend"')[1]
    .replace(/<[^>]*>/g, '|')
    .split('|')
    .filter((s) => /[a-z]/.test(s) && !s.includes('='))
const fill = (scene, id) =>
  new RegExp('data-cap="' + id + '".*?<rect[^>]*? fill="([^"]+)"').exec(toSvg(scene))[1]
const text = (scene) => scene.findings.map((f) => f.text).join(' ')

// The two forms -----------------------------------------------------------------------------------

test('limits alone give red, amber and green, and a value on a limit is in the higher band', () => {
  const atlas = createAtlas(model([2, 3.5, 1.99, 3.49, undefined], { maturity: { bands: [2, 3.5] } }))
  assert.deepEqual(atlas.issues, [])
  const scene = draw(atlas, 'map')
  assert.deepEqual(legend(scene), [
    'Maturity',
    'Red: below 2 (2)',
    'Amber: 2 to 3.5 (2)',
    'Green: 3.5 and more (2)',
    'No value (1)',
  ])
  assert.equal(fill(scene, 'a2'), light.grades[1])
  assert.equal(fill(scene, 'a0'), fill(scene, 'a3'))
  assert.equal(fill(scene, 'a1'), fill(scene, 'b4'))
  assert.equal(new Set(['a0', 'a1', 'a2', 'a4'].map((id) => fill(scene, id))).size, 4)
  assert.equal(scene.findings[0].text, '2 of 6 capabilities are red (maturity below 2).')
  assert.deepEqual(scene.findings[0].nodes, ['a2', 'b1'])
  // The number in a box has the digits that show its band.
  assert.ok(toSvg(scene).includes('>1.99<') && toSvg(scene).includes('>3.49<'))
})

test('the full form has its own labels and colours, and the texts use the label', () => {
  const bands = [
    { below: 2, label: 'Weak', color: '#C8372D' },
    { below: 3.5, label: 'On the way', color: 'orange' },
    { label: 'Good', color: '#2E8B57' },
  ]
  const scene = draw(model([1, 3, 5], { maturity: { bands } }), 'map')
  assert.deepEqual(legend(scene).slice(1), [
    'Weak: below 2 (2)',
    'On the way: 2 to 3.5 (1)',
    'Good: 3.5 and more (2)',
  ])
  assert.match(fill(scene, 'a0'), /#c8372d/i)
  assert.notEqual(fill(scene, 'a2'), fill(scene, 'a1'))
  assert.match(text(scene), /2 of 5 capabilities are in the band “Weak” \(maturity below 2\)\./)
  assert.ok(!/\bred\b/.test(text(scene)))
})

test('two to six bands have different colours', () => {
  for (let n = 1; n <= 5; n++) {
    const limits = Array.from({ length: n }, (_, i) => i + 0.5)
    const values = [...limits.map((v) => v - 0.1), 9]
    const scene = draw(model(values, { maturity: { bands: limits } }), 'map')
    const fills = values.map((_, i) => fill(scene, 'a' + i))
    assert.equal(new Set(fills).size, n + 1)
    assert.equal(
      fills[n],
      fill(draw(model([5], { maturity: { bands: [2] } }), 'map'), 'a0'),
      'The best is green',
    )
  }
})

// The direction -----------------------------------------------------------------------------------

test('a high risk is red, a high maturity is green, and `high` turns the direction', () => {
  const words = (scene) =>
    legend(scene)
      .slice(1)
      .map((s) => s.split(':')[0])
  const up = ['Red', 'Amber', 'Green'],
    down = ['Green', 'Amber', 'Red']
  for (const key of ['maturity', 'importance'])
    assert.deepEqual(words(draw(model([1, 3, 5], { [key]: { bands: [2, 4] } }, key), 'map')), up, key)
  for (const key of ['risk', 'cost'])
    assert.deepEqual(
      words(draw(model([1, 3, 5], { [key]: { bands: [2, 4] } }, key), 'map', { encode: { color: key } })),
      down,
      key,
    )
  assert.deepEqual(words(draw(model([3], { maturity: { bands: [2, 4], high: 'bad' } }), 'map')), down)
  assert.deepEqual(words(draw(model([3], { risk: { bands: [2, 4], high: 'good' } }, 'risk'), 'map')), up)
  assert.deepEqual(
    words(draw(model([3]), 'map', { bands: { maturity: { limits: [2, 4], high: 'bad' } } })),
    down,
  )
  // Then the worst band is the last one, and the map names the highest value.
  const said = text(draw(model([1, 2, 4.5], { risk: { bands: [2, 4] } }, 'risk'), 'map'))
  assert.match(said, /2 of 5 capabilities are red \(risk 4 and more\)\./)
  assert.match(said, /The highest risk is 4\.5: Part 2\./)
})

// The option --------------------------------------------------------------------------------------

test('the bands of a drawing are stronger than those of the model, and do not change it', () => {
  const atlas = createAtlas(model([1, 2.5, 3], { maturity: { bands: [2] } }))
  const before = toSvg(draw(atlas, 'map', { uid: 'x' }))
  assert.equal(legend(draw(atlas, 'map', { bands: { maturity: [2, 3] } })).length, 4)
  assert.equal(toSvg(draw(atlas, 'map', { uid: 'x' })), before)
  // Nothing in the option means the bands of the model.
  assert.equal(toSvg(draw(atlas, 'map', { uid: 'x', bands: { maturity: undefined } })), before)
})

test('wrong limits stop a drawing, and give an issue in a model', () => {
  const atlas = createAtlas(model([1, 2]))
  assert.throws(() => draw(atlas, 'map', { bands: { maturity: [3, 2] } }), code('invalid-bands'))
  assert.throws(() => draw(atlas, 'map', { bands: { nothing: [3] } }), code('unknown-measure'))
  for (const [bands, says] of [
    [[4, 2], /limits that go up/],
    [[2, 2], /limits that go up/],
    [[], /a list of limits/],
    ['red', /a list of limits/],
    [[2, 'a'], /mixes limits and other values/],
    [[{ label: 'Weak' }, { below: 2 }], /a number in `below`/],
    [[1, 2, 3, 4, 5, 6], /more than 5 limits/],
    [{ limits: [2], high: 'up' }, /"good" or "bad"/],
  ]) {
    const a = createAtlas(model([1, 2], { maturity: { bands } }))
    assert.deepEqual(
      a.issues.map((i) => [i.code, i.severity, i.id]),
      [['invalid-bands', 'warning', 'maturity']],
    )
    assert.match(a.issues[0].message, says)
    // The measure keeps its normal scale.
    assert.equal(a.measures.get('maturity').bands, undefined)
    assert.deepEqual(legend(draw(a, 'map')), ['Maturity'])
  }
  const colour = createAtlas(model([1], { maturity: { bands: [{ below: 2, color: 'nice' }, {}] } }))
  assert.match(colour.issues[0].message, /a colour that CapViz does not know: "nice"/)
  assert.equal(colour.measures.get('maturity').bands.length, 2)
  const words = createAtlas({
    roots: [{ id: 'a', name: 'A', kind: 'x' }],
    measures: { kind: { bands: [2] } },
  })
  assert.match(words.issues.find((i) => i.code === 'invalid-bands').message, /not a number/)
})

test('the schema knows each form', () => {
  const problems = (bands, more = {}) => check(schema, model([1], { maturity: { bands, ...more } })).length
  for (const bands of [
    [2, 3.5],
    [{ below: 2, label: 'Weak', color: 'red' }, { label: 'Good' }],
    { limits: [2] },
  ])
    assert.equal(problems(bands), 0, JSON.stringify(bands))
  assert.equal(problems([2], { high: 'bad' }), 0)
  assert.ok(problems([2], { high: 'up' }))
  assert.ok(problems('red') && problems([]) && problems({ limits: ['a'] }))
})

// Large models ------------------------------------------------------------------------------------

test('each view that colours by a measure counts at the lowest level too', () => {
  const atlas = createAtlas(universal())
  const maturity = atlas.measures.get('maturity')
  const weak = atlas.leaves.filter((l) => atlas.number(maturity, l) < 2)
  assert.equal(weak.length, 61)
  const encode = { color: 'maturity', value: 'maturity' }
  for (const view of ['map', 'territory', 'relief', 'spread', 'fog', 'deep', 'ladders']) {
    const channels = Object.fromEntries(Object.entries(encode).filter(([k]) => draws(view).includes(k)))
    const scene = draw(atlas, view, { encode: channels, bands: { maturity: [2, 3.5] } })
    const names = legend(scene).filter((s) => /^(Red|Amber|Green): /.test(s))
    assert.equal(names.length, 3, view)
    const seen = scene.atlas.leaves.filter((l) => scene.atlas.number(maturity, l) !== undefined).length
    const sum = names.reduce((a, s) => a + Number(/\(([\d,]+)\)/.exec(s)[1].replaceAll(',', '')), 0)
    assert.equal(sum, seen, view + ' counts each visible capability one time')
    const found = scene.findings.filter((f) => /\bred\b/.test(f.text))
    assert.equal(found.length, 1, view)
    assert.match(
      found[0].text,
      scene.atlas.leaves.length === 2230
        ? /^61 of 2,230 capabilities at the lowest level are red \(maturity below 2\)\.$/
        : /\(maturity below 2\)\. At the lowest level, 61 of 2,230 are\./,
      view,
    )
    // The tooltip of a visible capability tells how many there are inside.
    for (const node of scene.atlas.leaves) {
      const inside = weak.filter((l) => l.id.startsWith(node.id + '.')).length
      const note = scene.notes.get(node.id)?.find(([k]) => k === 'Inside')?.[1]
      if (!inside) assert.equal(note, undefined)
      else assert.ok(note.startsWith(inside + ' of '), node.name + ' ' + note)
    }
  }
})
const draws = (view) => (['spread', 'fog'].includes(view) ? ['value'] : view === 'ladders' ? [] : ['color'])

// Colours -----------------------------------------------------------------------------------------

test('red, amber and green stay different for a reader who does not see red and green', () => {
  const linear = (h) =>
    [1, 3, 5]
      .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  // The full loss of one kind of cone, from Machado, Oliveira and Fernandes (2009).
  const eyes = {
    protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
    deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  }
  const lab = ([r, g, b]) => {
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047),
      y = f(0.2126 * r + 0.7152 * g + 0.0722 * b),
      z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
  }
  const see = (color, m) => {
    const c = linear(color)
    return lab(
      [0, 3, 6].map((i) => Math.min(1, Math.max(0, m[i] * c[0] + m[i + 1] * c[1] + m[i + 2] * c[2]))),
    )
  }
  for (const theme of [light, dark]) {
    const three = [1, 3, 5].map((i) => theme.grades[i])
    for (const m of Object.values(eyes))
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [0, 2],
      ]) {
        const p = see(three[a], m),
          q = see(three[b], m)
        assert.ok(Math.hypot(...p.map((v, i) => v - q[i])) > 20, three[a] + ' and ' + three[b])
        assert.ok(Math.abs(p[0] - q[0]) > 5, 'The lightness of ' + three[a] + ' and ' + three[b])
      }
    for (const color of theme.grades)
      assert.ok(contrast(color, readable(color, light.ink)) >= 4.5, 'A text on ' + color)
  }
})

test('the text on a band has enough contrast in each theme, also on a colour from the model', () => {
  const bands = ['#C8372D', '#E9A23B', '#7F7F7F', '#2E8B57'].map((color, i) => ({
    below: i < 3 ? i + 2 : undefined,
    label: 'B' + i,
    color,
  }))
  for (const theme of ['light', 'dark', 'print'])
    for (const own of [bands, [2, 3, 4]]) {
      const svg = toSvg(draw(model([1.5, 2.5, 3.5, 4.5]), 'map', { theme, bands: { maturity: own } }))
      for (const [, box, ink] of svg.matchAll(
        /data-cap="a\d".*?<rect[^>]*? fill="(#\w+)".*?<text[^>]*? fill="(#\w+)"/g,
      ))
        assert.ok(contrast(box, ink) >= 4.5, theme + ' ' + box + ' ' + ink)
    }
})

test('the colour of a domain is its colour in the drawing and in the legend', () => {
  const input = structuredClone(json('retail-bank'))
  input.roots[0].color = '#0a3d62'
  input.roots[1].color = 'Teal'
  const atlas = createAtlas(input)
  assert.deepEqual(atlas.issues, createAtlas(json('retail-bank')).issues)
  assert.deepEqual(
    atlas.domains.slice(0, 3).map((d) => d.color),
    ['#0A3D62', '#00796B', undefined],
  )
  assert.ok(!atlas.measures.has('color'))
  for (const view of ['mobile', 'periodic', 'spread', 'fog', 'iris', 'ascent']) {
    const svg = toSvg(draw(atlas, view)).toLowerCase()
    assert.ok(svg.includes('#0a3d62') && svg.includes('#00796b'), view)
    assert.notEqual(svg, toSvg(draw(json('retail-bank'), view)).toLowerCase(), view)
  }
})

test('a wrong colour gives an issue, and the domain keeps the colour of the theme', () => {
  for (const color of ['nice', '#12', 42, 'rgb(300, 0, 0)']) {
    const atlas = createAtlas(
      [{ id: 'a', name: 'A', color, children: ['B'] }].map((r) => ({ ...r, children: [{ name: 'B' }] })),
    )
    assert.equal(atlas.domains[0].color, undefined)
    const [issue] = atlas.issues.filter((i) => i.code === 'invalid-color')
    assert.equal(issue.id, 'a')
    assert.match(issue.message, /Write it as #0A3D62/)
  }
  // On a lower level, `color` is an attribute as all others.
  const low = createAtlas([
    { id: 'a', name: 'A', children: [{ id: 'b', name: 'B', color: 'nice' }] },
    { name: 'C' },
  ])
  assert.equal(low.issues.filter((i) => i.code === 'invalid-color').length, 0)
  assert.ok(low.measures.has('color'))
})

test('a sheet gives the colours of the domains, and a workbook keeps them', async () => {
  const colours = (csv) => {
    const atlas = createAtlas(fromTable(parseTable(csv)))
    assert.ok(![...atlas.measures.keys()].some((k) => /colou?r/i.test(k)))
    return atlas.domains.map((d) => d.color)
  }
  const want = ['#0A3D62', '#AA2211']
  assert.deepEqual(
    colours('Id,Name,Parent,Colour\n1,Sales,,#0A3D62\n1.1,Leads,1,\n2,Work,,#a21\n2.1,Jobs,2,'),
    want,
  )
  assert.deepEqual(colours('L1,L2,Color\nSales,,0A3D62\nSales,Leads,\nWork,,AA2211\nWork,Jobs,'), want)
  // A list with one row for each capability repeats the colour of the domain.
  assert.deepEqual(
    colours('Domain,Capability,Domain colour\nSales,Leads,#0A3D62\nSales,Deals,#0A3D62\nWork,Jobs,#AA2211'),
    want,
  )
  // Different colours in one domain are a fact about the capabilities.
  const mixed = createAtlas(
    fromTable(parseTable('Domain,Capability,Colour\nSales,Leads,red\nSales,Deals,green\nWork,Jobs,blue')),
  )
  assert.equal(mixed.domains[0].color, undefined)
  assert.ok(mixed.measures.has('color'))

  const input = {
    name: 'X',
    roots: [
      { id: 'a', name: 'Sales', color: '#0A3D62', children: [{ id: 'b', name: 'Leads', maturity: 2 }] },
      { id: 'c', name: 'Work' },
    ],
  }
  const again = createAtlas(await fromWorkbook(await toWorkbookBytes(input)))
  assert.deepEqual(
    again.domains.map((d) => d.color),
    ['#0A3D62', undefined],
  )
})

test('a category with the names of a traffic light has their colours, and a hole has its own entry', () => {
  const work = (status) => ({
    roots: [
      {
        id: 'd',
        name: 'Sell',
        children: status.map((s, i) => ({ id: 'w' + i, name: 'Work ' + i, ...(s ? { status: s } : {}) })),
      },
    ],
  })
  /** The colour of the first box with each value, from the drawing. */
  const colours = (status, view = 'map') => {
    const svg = toSvg(draw(work(status), view, { width: 900, height: 400, encode: { color: 'status' } }))
    const box = (i) =>
      svg
        .split(`data-cap="w${i}"`)[1]
        .match(/<rect[^>]* fill="(#\w+)"/)[1]
        .toUpperCase()
    return { svg, ...Object.fromEntries(status.map((s, i) => [s, box(i)]).reverse()) }
  }
  for (const view of ['map', 'deep']) {
    const seen = colours(['Red', 'Amber', 'Green', undefined, 'Red', 'Green'], view)
    assert.deepEqual([seen.Red, seen.Amber, seen.Green], ['#B3261E', '#EFAA3C', '#A6DDB0'], view)
    assert.match(seen.svg, /No value \(1\)/, view)
  }
  const danish = colours(['Rød', 'Gul', 'Grøn', 'Rød', 'Gul', 'Grøn'])
  assert.deepEqual([danish.Rød, danish.Gul, danish.Grøn], ['#B3261E', '#EFAA3C', '#A6DDB0'])
  // One word that is also a colour says nothing about the others.
  assert.notEqual(colours(['Red', 'Blue', 'Red', 'Blue', 'Pink', 'Pink']).Red, '#B3261E')
})
