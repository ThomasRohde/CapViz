// A filter that finds a few capabilities: the picture has only these, with the values and the colours of the
// complete model, and each way out of CapViz gives the same picture.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { deckPage, filterOf, find, isOnly, onlyScene, pictureOf, ringed } from '../dist/answers.js'
import { onlyModel } from '../dist/answer/only.js'
import { createAtlas, draw, toSvg } from '../dist/capviz.js'

const box = (name, maturity, owner) => ({ id: name.toLowerCase(), name, maturity, owner })
// The weak ones of Anna are Quotes and Load. Orders is weak and has another owner, and Sail is not weak.
const model = {
  name: 'Harbour',
  measures: { maturity: { type: 'number', role: 'maturity', domain: [1, 5] } },
  roots: [
    { id: 'sell', name: 'Sell', children: [box('Quotes', 2, 'Anna'), box('Orders', 1, 'Nora')] },
    { id: 'ship', name: 'Ship', children: [box('Load', 2, 'Anna'), box('Sail', 5, 'Anna')] },
    { id: 'pay', name: 'Pay', children: [box('Invoice', 4, 'Nora')] },
  ],
}
const where = 'maturity < 3 and owner = Anna'
const atlas = createAtlas(model)
const found = find(filterOf(where, atlas), atlas)
const texts = (scene) => JSON.stringify(scene.marks)
/** The fill of the box of a capability, and not the one of its text. */
const fillOf = (scene, id) => {
  const inside = (marks) =>
    marks.flatMap((m) => (typeof m === 'string' ? [] : [m, ...inside(m.children ?? [])]))
  const own = inside(scene.marks).find((m) => m.attrs?.['data-cap'] === id)
  return inside([own]).find((m) => m.attrs?.fill && m.tag !== 'text')?.attrs.fill
}

test('the picture has the found capabilities only, with the colours of the complete model', () => {
  assert.deepEqual([...found.ids].sort(), ['load', 'quotes'])
  const scene = onlyScene(atlas, found, { width: 900, height: 500 })
  for (const name of ['Quotes', 'Load', 'Sell', 'Ship']) assert.ok(texts(scene).includes(name), name)
  for (const name of ['Orders', 'Sail', 'Invoice', 'Pay"']) assert.ok(!texts(scene).includes(name), name)
  const all = draw(atlas, 'map', { width: 900, height: 500 })
  assert.ok(fillOf(all, 'load'))
  assert.equal(fillOf(scene, 'load'), fillOf(all, 'load'))
  assert.deepEqual(
    scene.findings.map((f) => f.text),
    ['The picture shows only the 2 capabilities that fit, of 5 capabilities: in Sell and Ship.'],
  )
})

test('a short list is the picture without a choice, and a person can choose the other one', () => {
  const look = { view: 'map', where }
  assert.equal(isOnly(look, found), true)
  assert.equal(isOnly({ ...look, only: false }, found), false)
  assert.equal(isOnly({ ...look, view: 'territory' }, found), false)
  assert.equal(isOnly(look, { ids: [] }), false)
  const long = { ids: Array.from({ length: 61 }, (_, i) => `c${i}`) }
  assert.equal(isOnly(look, long), false)
  assert.equal(isOnly({ ...look, only: true }, long), true)
})

test('the slide has only the found ones, its headline counts in the complete model, and the choice stays', () => {
  const few = pictureOf(atlas, { view: 'map', where })
  assert.match(few.headlines[0].text, /^2 of 5 capabilities fit/)
  assert.ok(!texts(few.scene).includes('Sail'))
  const all = pictureOf(atlas, { view: 'map', where, only: false })
  assert.equal(all.headlines[0].text, few.headlines[0].text)
  assert.ok(texts(all.scene).includes('Sail'))
  // With all boxes, each found one has its own ring, so no box has a number.
  assert.equal(ringed(found.ids, all.scene), 1)
})

test('the picture of the command answer has only the found ones too', () => {
  const folder = mkdtempSync(join(tmpdir(), 'capviz-only-'))
  const file = join(folder, 'harbour.json')
  const out = join(folder, 'out.svg')
  writeFileSync(file, JSON.stringify(model))
  const args = ['answer', file, 'Which capabilities of Anna have a maturity below 3?', '--out', out]
  execFileSync(process.execPath, ['dist/bin/capviz.mjs', ...args])
  // The letters of a font can make a word too.
  const svg = readFileSync(out, 'utf8').replace(/<style[\s\S]*?<\/style>/g, '')
  assert.ok(svg.includes('Quotes') && svg.includes('Load'))
  assert.ok(!svg.includes('Sail') && !svg.includes('Invoice'))
})

test('an age counts from the latest date of the complete data, also in a picture of one capability', () => {
  const dated = (name, reviewed) => ({ id: name.toLowerCase(), name, reviewed })
  for (const [asOf, months] of [
    [undefined, 83],
    ['2026-12', 84],
    ['2027-01-15', 84],
  ]) {
    const all = createAtlas({
      name: 'Harbour',
      ...(asOf && { asOf }),
      measures: { reviewed: { label: 'Last reviewed', type: 'date' } },
      roots: [
        { id: 'sell', name: 'Sell', children: [dated('Quotes', '2020-01-01')] },
        { id: 'ship', name: 'Ship', children: [dated('Load', '2026-12-01')] },
      ],
    })
    const few = onlyModel(all, ['quotes'])
    const age = (a) => a.number(a.measures.get('reviewed'), a.find('quotes'))
    assert.equal(Math.round(age(all)), months)
    assert.equal(age(few), age(all), String(asOf))
    // Load is new and Quotes is old. Alone, Load has the same colour as beside Quotes.
    const look = { width: 900, height: 500, encode: { color: 'reviewed' } }
    assert.equal(
      fillOf(onlyScene(all, { ids: ['load'], of: 2 }, look), 'load'),
      fillOf(draw(all, 'map', look), 'load'),
    )
  }
})

test('a domain with a colour of its own keeps it in the picture of a few capabilities', () => {
  const [sell, ...rest] = model.roots
  const green = createAtlas({ ...model, roots: [{ ...sell, color: '#0b7a3b' }, ...rest] })
  const size = { width: 900, height: 500, uid: 'x' }
  const colour = (scene) => /#0b7a3b/i.test(toSvg(scene))
  assert.ok(colour(draw(green, 'map', size)))
  assert.ok(colour(onlyScene(green, found, size)))
  assert.equal(onlyModel(green, found.ids).find('sell').color, '#0B7A3B')
})

test('a small map and the page to send keep the marks: all lists, and no project that has ended', () => {
  const marked = {
    ...model,
    asOf: '2026-12-15',
    sets: {
      pains: { label: 'Pain points', role: 'issues', items: [{ name: 'Late', capabilities: ['quotes'] }] },
      risks: { label: 'Risks', role: 'risks', items: [{ name: 'Storm', capabilities: ['load', 'sail'] }] },
      projects: {
        label: 'Projects',
        role: 'programmes',
        items: [
          { name: 'Old gate', end: '2025-12-31', capabilities: ['quotes'] },
          { name: 'New gate', start: '2026-10-01', end: '2027-06-30', capabilities: ['load', 'invoice'] },
        ],
      },
    },
  }
  const atlas = createAtlas(marked)
  /** The colours of the signs in the box of a capability: pain points, risks and projects. */
  const signs = (scene, id) => {
    const inside = (marks) =>
      marks.flatMap((m) => (typeof m === 'string' ? [] : [m, ...inside(m.children ?? [])]))
    const own = inside(scene.marks).filter((m) => m.attrs?.['data-cap'] === id)
    const known = ['#C2410C', '#A11235', '#1D5FA8']
    return [...new Set(inside(own).map((m) => m.attrs?.fill))].filter((x) => known.includes(x)).sort()
  }
  const size = { width: 1200, height: 700 }
  const all = draw(atlas, 'map', size)
  assert.equal(all.values.marks, 'all')
  const few = onlyScene(atlas, { ids: ['quotes', 'load'], of: 5 }, size)
  for (const id of ['quotes', 'load']) {
    assert.equal(signs(all, id).length, id === 'load' ? 2 : 1, id)
    assert.deepEqual(signs(few, id), signs(all, id), id)
  }
  // Only the projects have something here, and they keep their sign.
  const one = onlyScene(atlas, { ids: ['invoice'], of: 5 }, size)
  assert.equal(one.values.marks, 'projects')
  assert.deepEqual(signs(one, 'invoice'), ['#1D5FA8'])

  const kit = JSON.parse(readFileSync('dist/page-kit.json', 'utf8'))
  const slide = (more) => ({ id: 'map', view: 'map', headline: 'The map', ...more })
  for (const more of [{}, { where: 'maturity < 3' }]) {
    const { html } = deckPage(kit, atlas, { version: 1, title: 'Plan', slides: [slide(more)] })
    const {
      model: sent,
      options,
      slides,
    } = JSON.parse(/^load\('answer\/reader\.js'\)\.read\((.*), load\)$/m.exec(html)[1])
    assert.deepEqual(Object.keys(sent.sets ?? {}).sort(), ['pains', 'projects', 'risks'])
    const { params, encode } = slides[0].look
    const scene = draw(createAtlas(sent, options), 'map', { ...size, params, encode })
    for (const id of ['quotes', 'load']) assert.deepEqual(signs(scene, id), signs(all, id), id)
  }
})

test('without a date of the model, a small map counts an age from the latest date, also from a root that is not there', () => {
  for (const reviewed of ['2026-12-01', '2026-11']) {
    const old = (name) => ({ ...box(name, 2, 'Anna'), reviewed: '2020-01-01' })
    const undated = createAtlas({
      name: 'Harbour',
      measures: { reviewed: { type: 'date' } },
      roots: [{ id: 'all', name: 'All', reviewed, children: [old('Quotes'), old('Load')] }],
    })
    const age = (atlas) => {
      const m = atlas.measures.get('reviewed')
      return atlas.age ? atlas.age(m, atlas.find('load')) : atlas.number(m, atlas.find('load'))
    }
    const few = onlyModel(undated, ['load'])
    assert.equal(few.today(), undated.today(), reviewed)
    assert.ok(age(undated) > 80)
    assert.equal(age(few), age(undated), reviewed)
  }
})
