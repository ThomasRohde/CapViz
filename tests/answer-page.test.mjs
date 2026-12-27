// A page that a person sends to ten others: what is in the file, what is not, and that it tells the same as before.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAtlas, draw, openFile, overview, toSvg, viewOf, views } from '../dist/capviz.js'
import { dateText, deckPage, find, filterOf, headlines, onlyScene } from '../dist/answers.js'
import { ageText, phoneForms } from '../dist/answer/reader.js'

const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const kit = json('dist/page-kit.json')
const bank = json('models/retail-bank.json')
const slide = (view, more = {}) => ({ id: view, view, headline: `About ${view}`, ...more })
const deck = (...slides) => ({ version: 1, title: 'Our plan', slides })
/** The data in a page, as its own script gets it. */
const inside = ({ html }) => JSON.parse(/^load\('answer\/reader\.js'\)\.read\((.*), load\)$/m.exec(html)[1])
const walk = (list, see) => list.forEach((c) => (see(c), walk(c.children ?? [], see)))
const names = (list) => {
  const all = []
  walk(list, (c) => all.push(c.name))
  return all
}

test('the headlines are in the file as text, in their order, and the notes of the speaker are not', () => {
  const page = deckPage(
    kit,
    bank,
    deck(
      slide('map', { headline: 'We do <b>87</b> things & more', notes: 'Say this in a low voice' }),
      slide('iris', { headline: 'Six gaps are large', texts: ['Look at the red ones'], own: true }),
    ),
  )
  const said = [...page.html.matchAll(/<span class="say">(.*?)<\/span>/g)].map((m) => m[1])
  assert.deepEqual(said, ['We do &lt;b&gt;87&lt;/b&gt; things &amp; more', 'Six gaps are large'])
  assert.match(page.html, /<h1>Our plan<\/h1>/)
  assert.match(page.html, /Data of 1 December 2026/)
  assert.ok(!page.html.includes('low voice'))
  assert.deepEqual(inside(page).slides[1].texts, ['Look at the red ones'])
  assert.deepEqual(page.left, [])
  // The page cannot ask for a file, also when a part of it wants to.
  assert.match(page.html, /Content-Security-Policy" content="default-src 'none'/)
  assert.doesNotMatch(page.html.replace(/xmlns|www\.w3\.org/g, ''), /(src|href)="https?:/)
})

test('each picture from the file is the same as the picture of the sender', () => {
  const { asOf: _, ...undated } = structuredClone(bank)
  // Without a date of the model, an age counts from the latest date in any column, also in one that is not there.
  walk(undated.roots.slice(0, 1), (c) => (c.reviewed = '2027-03-01'))
  for (const model of [bank, undated]) {
    const which = model === bank ? 'the bank' : 'the bank without a date'
    const atlas = createAtlas(model)
    const ready = overview(atlas)
      .filter((s) => s.ready)
      .map((s) => s.view)
      .filter((v) => model === bank || ['fog', 'garden', 'autumn', 'arrivals', 'forecast'].includes(v))
    assert.ok(ready.length > (model === bank ? 40 : 4))
    const size = { width: 1000, height: 592, uid: 'x' }
    // Alone, a view gets only its own columns. That is the hard case.
    for (const view of ready) {
      const { model: small, options, slides } = inside(deckPage(kit, atlas, deck(slide(view))))
      const [{ look, about }] = slides
      const file = draw(createAtlas(small, options), viewOf(view), { ...size, ...look })
      // The description of the jigsaw counts the kinds of facts that the file does not have, so the slide has it.
      const again = { ...file, description: about ?? file.description }
      assert.equal(about !== undefined, view === 'jigsaw', view)
      assert.equal(toSvg(again), toSvg(draw(atlas, view, size)), `${which}, ${view}`)
    }
  }
})

test('each choice of the map and of the puzzle is the same from the file', () => {
  const leaf = (id, name, now, target, Staff) => ({ id, name, now, target, Staff })
  const model = {
    asOf: '2026-12-26',
    measures: {
      now: { label: 'Maturity', role: 'maturity', domain: [1, 5] },
      target: { label: 'Target', role: 'target', domain: [1, 5] },
    },
    roots: [
      { id: 'A', name: 'Sales', children: [leaf('a1', 'Orders', 1, 5, 4), leaf('a2', 'Prices', 3, 4, 2)] },
      { id: 'B', name: 'Making', children: [leaf('b1', 'Farming', 2, 3, 9), leaf('b2', 'Packing', 4, 4)] },
    ],
    sets: {
      risks: {
        label: 'Risks',
        role: 'risks',
        items: [
          { name: 'Drought', capabilities: ['b1'] },
          { name: 'Fraud', capabilities: ['a1', 'a2'] },
        ],
      },
      projects: {
        label: 'Projects',
        role: 'programmes',
        items: [
          { name: 'New pumps', start: '2025-01-01', end: '2025-12-31', capabilities: ['b1'] },
          { name: 'Web shop', start: '2026-01-01', end: '2027-12-31', capabilities: ['a1'] },
        ],
      },
    },
  }
  const atlas = createAtlas(model)
  const size = { width: 1000, height: 592, uid: 'x' }
  const told = (scene) => scene.findings.map((f) => f.text)
  let seen = ''
  for (const view of ['map', 'jigsaw'])
    for (const p of draw(atlas, view, size).params)
      for (const { value } of p.options ?? []) {
        const params = { [p.key]: value }
        const own = draw(atlas, view, { ...size, params })
        const {
          model: small,
          options,
          slides,
        } = inside(deckPage(kit, atlas, deck(slide(view, { params }))))
        const file = draw(createAtlas(small, options), view, { ...size, ...slides[0].look })
        assert.deepEqual(told(file), told(own), `${view}, ${p.key} ${value}`)
        seen += told(own).join('\n')
      }
  assert.match(seen, /The largest gap to the target is 4: Orders/)
  assert.match(seen, /a risk, but no active project/)
})

test('a page counts from the day of the sender when the model has no date', () => {
  const { asOf: _, ...undated } = structuredClone(bank)
  const size = { width: 1000, height: 592, uid: 'x' }
  // An app gives the day of today. A month is the last day of it, and a text that is no date counts not.
  const cases = [
    [undated, '2028-01-01'],
    [undated, '2026-06-15'],
    [undated, '2026-10'],
    [{ ...undated, asOf: 'last spring' }, '2028-01-01'],
    [{ ...undated, asOf: 'last spring' }, undefined],
  ]
  for (const [model, now] of cases)
    for (const share of ['shown', 'all', 'only'])
      // Only a map can leave all others out.
      for (const view of share === 'only' ? ['map'] : ['fog', 'garden', 'autumn', 'arrivals', 'forecast']) {
        const atlas = createAtlas(model, { now })
        const one = slide(view, share === 'only' ? { where: 'maturity<2' } : {})
        const { model: small, options, slides } = inside(deckPage(kit, atlas, deck(one), { share }))
        if (share === 'only') {
          assert.equal(createAtlas(small, options).today(), atlas.today(), `${view}, ${now}, ${share}`)
          continue
        }
        const [{ look }] = slides
        const file = draw(createAtlas(small, options), viewOf(view), { ...size, ...look })
        const mine = draw(atlas, view, size)
        assert.equal(toSvg(file), toSvg(mine), `${view}, ${now}, ${share}`)
        assert.deepEqual(file.findings, mine.findings, `${view}, ${now}, ${share}`)
      }
})

test('an opened part has the numbers of the sender in the page, or its picture is not there', () => {
  const atlas = createAtlas(bank)
  const size = { width: 1000, height: 592, uid: 'x' }
  const written = (scene) => [...toSvg(scene).matchAll(/<(?:text|tspan)[^>]*>([^<]+)/g)].map((m) => m[1])
  // The page shows the sentence of the sender about the new columns, and not the one of its file.
  const own = (f, slide) => !(slide?.beyond?.startsWith('Only in') && f.text.startsWith('Only in'))
  const told = (scene, slide) =>
    [scene.findings.filter((f) => own(f, slide)).map((f) => f.text), slide?.beyond ?? []].flat().sort()
  const owners = new Set([...atlas.sets.values()].flatMap((s) => s.items.map((i) => i.name)))
  // The numbers of these pictures follow links out of the part. The others have the same numbers without them.
  const follows = ['shockwave', 'outage', 'compass', 'iceberg', 'clockwork', 'autumn', 'arrivals', 'ascent']
  follows.push('jigsaw', 'freight')
  let [seen, shorter] = [0, 0]
  for (const focus of [undefined, 'operations', 'customer-market'])
    for (const share of ['shown', 'all']) {
      const pictures = new Map()
      for (const { id } of views)
        try {
          pictures.set(id, draw(atlas, id, { ...size, focus }))
        } catch {
          // A part can lack the data of a view.
        }
      const slides = [...pictures.keys()].map((id) => slide(id, { focus }))
      const page = deckPage(kit, atlas, deck(...slides), { share })
      const { model, options, slides: got } = inside(page)
      for (const l of page.left) {
        assert.ok(focus && share === 'shown' && follows.includes(l.id), `${focus} ${share} ${l.id}`)
        assert.match(l.because, /^It needs the rest of the model, and the file has only /)
      }
      const small = createAtlas(model, options)
      for (const s of got) {
        const where = `${focus} ${share} ${s.id}`
        const mine = pictures.get(s.view)
        const file = draw(small, viewOf(s.view), { ...size, ...s.look })
        assert.deepEqual(told(file, s), told(mine), where)
        assert.equal(s.about ?? file.description, mine.description, where)
        const [a, b] = [written(file), written(mine)]
        // The legend of a part does not name the owners that have nothing in it.
        const lost = b.filter((t) => !a.includes(t))
        if (focus && share === 'shown' && lost.length) shorter++
        else assert.deepEqual(a, b, where)
        assert.ok(
          lost.every((t) => owners.has(t) || t === 'No support'),
          `${where}: ${lost}`,
        )
        assert.deepEqual(
          a.filter((t) => !b.includes(t)),
          [],
          where,
        )
        seen++
      }
    }
  assert.ok(seen > 240 && shorter < 6, `${seen} pictures, ${shorter} with a shorter legend`)
})

test('the page of a redline names the new columns of the sender, and not only the ones in its file', () => {
  const box = (id, more = {}) => ({ id, name: `Box ${id}`, ...more })
  const model = {
    capabilities: [box('a', { cost: 1, risk: 2, size: 3, age: 4, score: 5 }), box('b')],
    baseline: { capabilities: [box('a')] },
  }
  const page = deckPage(kit, model, deck(slide('redline')))
  const { slides, model: file } = inside(page)
  assert.equal(slides[0].beyond, 'Only in this version: Cost, Risk, Size and 2 more.')
  assert.ok(!JSON.stringify(file).includes('score'))
})

test('a column that no slide uses is not in the file, and what is in it has a name', () => {
  const secret = (id, more) => ({
    id,
    name: 'Capability ' + id,
    maturity: 2,
    cost: 7,
    salary: 'SECRET-value',
    description: 'SECRET-description',
    ...more,
  })
  const model = {
    name: 'A shop',
    asOf: '2026-11',
    description: 'SECRET-model',
    owner: 'SECRET-key',
    issues: [{ code: 'x', message: 'SECRET-issue', severity: 'warning' }],
    measures: {
      maturity: { label: 'Maturity', role: 'maturity', description: 'SECRET-about', domain: [1, 5] },
      cost: { label: 'Run cost', role: 'cost' },
      salary: { label: 'SECRET-label' },
    },
    roots: [
      { id: 'a', name: 'Sell', children: [secret('a1'), secret('a2', { maturity: 4 })] },
      { id: 'b', name: 'Buy', children: [secret('b1'), secret('b2', { short: 'B2' })] },
    ],
    links: [{ from: 'a1', to: 'b1', delay: 2, contract: 'SECRET-link' }],
    sets: {
      units: {
        label: 'Teams',
        note: 'SECRET-set',
        items: [{ name: 'Ann', capabilities: ['a1', 'b1'], phone: 'SECRET-item' }],
      },
      systems: { items: [{ name: 'SECRET-system', capabilities: ['a1'] }] },
    },
    baseline: { roots: [{ id: 'a', name: 'SECRET-old', children: [secret('a1')] }] },
  }
  const of = (options, ...slides) => deckPage(kit, model, deck(...slides), options)
  const small = of({}, slide('map'), slide('territory'))
  assert.doesNotMatch(small.html, /SECRET/)
  assert.deepEqual(small.holds.measures, ['Maturity', 'Run cost'])
  assert.deepEqual(small.holds.sets, [])
  assert.equal(small.holds.names, 6)
  assert.deepEqual(small.holds.left, ['SECRET-label', 'Teams', 'Systems'])
  assert.equal(small.holds.says, 'This file has 6 names with their ids, the maturity and the run cost.')
  assert.ok(small.html.includes(small.holds.says))

  // A set comes with its names, and with nothing else about them.
  const owners = of({}, slide('patchwork'))
  assert.doesNotMatch(owners.html, /SECRET/)
  assert.deepEqual(owners.holds.sets, ['Teams'])
  assert.deepEqual(inside(owners).model.sets.units.items, [
    { id: '1', name: 'Ann', capabilities: ['a1', 'b1'] },
  ])
  // The names of an earlier version are there when a slide shows them, and its other columns are not.
  const changes = of({}, slide('redline'))
  assert.equal(changes.holds.before, 2)
  assert.deepEqual(
    [...new Set(changes.html.match(/SECRET[\w-]*/g))],
    ['SECRET-old'],
    'Only the old name is in the picture',
  )

  // With `all`, the sender wants all of it. Only the notes of the import are for the sender alone.
  const all = of({ share: 'all' }, slide('map'))
  for (const word of ['value', 'description', 'label', 'link', 'item', 'system', 'old'])
    assert.ok(all.html.includes('SECRET-' + word), word)
  assert.ok(!all.html.includes('SECRET-issue'))
  assert.deepEqual(all.holds.left, [])
  assert.match(all.holds.says, /the descriptions/)
})

test('what no picture shows is in no page, wherever the sender had it', () => {
  const model = structuredClone(bank)
  const [first] = createAtlas(bank).leaves
  // One secret in each place that a model has. Its name says where it was.
  const put = (roots, old) =>
    walk(roots, (c) => {
      c.description = `SECRET-${old}description`
      c.salaries = `SECRET-${old}value ${c.name.length}`
      c.reorganise = { note: `SECRET-${old}object` }
    })
  put(model.roots, '')
  Object.assign(model, { id: 'SECRET-model-id', description: 'SECRET-model', leak: 'SECRET-attribute' })
  model.issues = [{ code: 'SECRET-code', message: 'SECRET-issue', severity: 'warning', id: 'SECRET-place' }]
  model.measures.salaries = { label: 'SECRET-label', description: 'SECRET-about' }
  for (const m of Object.values(model.measures)) m.description = 'SECRET-measure'
  for (const s of Object.values(model.sets)) {
    s.note = 'SECRET-set'
    for (const i of s.items) Object.assign(i, { phone: 'SECRET-phone', description: 'SECRET-item' })
  }
  model.sets.people = {
    label: 'SECRET-people',
    items: [{ name: 'SECRET-person', capabilities: [first.id] }],
  }
  for (const l of model.links) l.contract = 'SECRET-contract'
  put(model.baseline.roots, 'old-')
  model.baseline.measures = { ...model.baseline.measures, salaries: { label: 'SECRET-old-label' } }
  const atlas = createAtlas(model)
  let seen = 0
  for (const { view, ready } of overview(atlas)) {
    if (!ready) continue
    // This picture is about each value that is not the same as before, so it needs all of them.
    if (view === 'redline') continue
    const { html, holds } = deckPage(kit, atlas, deck(slide(view)))
    const found = new Set(html.match(/SECRET[\w-]*/g))
    // The pattern of two pictures starts from the id of the model.
    if (['ladders', 'jigsaw'].includes(view)) found.delete('SECRET-model-id')
    assert.deepEqual([...found], [], view)
    assert.ok(holds.left.includes('SECRET-label') && holds.left.includes('SECRET-people'), view)
    seen++
  }
  assert.ok(seen > 38, `${seen} views`)
})

test('the end of a system is in the file only when a picture shows it', () => {
  const model = structuredClone(bank)
  const { items } = model.sets.systems
  items.forEach((i, k) => Object.assign(i, { state: k % 3 ? 'invest' : 'retire', end: 'SECRET-end' }))
  const systems = (view, more) =>
    inside(deckPage(kit, model, deck(slide(view, more)))).model.sets?.systems?.items ?? []
  // This picture has layers and states.
  const deep = systems('bedrock')
  assert.equal(deep.length, items.length)
  assert.ok(deep.every((i) => i.state && i.layer && !i.end))
  const says = (view) => deckPage(kit, model, deck(slide(view))).holds.says
  assert.match(says('bedrock'), /the technology with layers and states\.$/)
  assert.match(says('loom'), /the change programmes with dates/)
  // This one has only the names of the systems.
  const names = systems('patchwork', { encode: { units: 'systems' } })
  assert.equal(names.length, items.length)
  assert.deepEqual([...new Set(names.flatMap(Object.keys))].sort(), ['capabilities', 'id', 'name'])
})

test('a deck about one part has nothing of the rest of the model', () => {
  const focus = 'operations-domain'
  const atlas = createAtlas(bank)
  const part = atlas.domains.find((d) => d.children.length > 1)
  const own = new Set()
  walk([part.data], (c) => own.add(c.name))
  const rest = names(bank.roots).filter((n) => ![...own].some((o) => o.includes(n)))
  assert.ok(rest.length > 60, focus)
  const page = deckPage(
    kit,
    bank,
    deck(...['map', 'iris', 'territory', 'patchwork'].map((v) => slide(v, { focus: part.id }))),
  )
  const { model } = inside(page)
  assert.deepEqual(names(model.roots), [...own])
  assert.equal(page.holds.names, own.size)
  assert.equal(page.holds.part, part.name)
  for (const name of rest) assert.ok(!page.html.includes(`"${name}"`), name)
  // A group inside the part does not open the rest, and a slide of the full model does.
  const group = part.children[0].id
  const two = deckPage(
    kit,
    bank,
    deck(slide('map', { focus: part.id }), slide('iris', { id: 'x', focus: group })),
  )
  assert.equal(two.holds.names, own.size)
  const wide = deckPage(kit, bank, deck(slide('map', { focus: part.id }), slide('iris')))
  assert.equal(wide.holds.names, names(bank.roots).length)
})

test('a picture that needs the rest of the model is not in a page about one part', () => {
  const model = {
    roots: [
      { id: 'a', name: 'A', children: ['a1', 'a2', 'a3'].map((id) => ({ id, name: id, maturity: 3 })) },
      {
        id: 'b',
        name: 'B',
        children: ['b1', 'b2'].map((id) => ({ id, name: 'Other ' + id, maturity: 3 })),
      },
    ],
    // a1 stops a2 only through another domain.
    links: [
      { from: 'a1', to: 'b1', delay: 1 },
      { from: 'b1', to: 'a2', delay: 1 },
      { from: 'a2', to: 'a3', delay: 1 },
    ],
  }
  const slides = [
    slide('map', { focus: 'a' }),
    slide('outage', { focus: 'a', params: { capability: 'a1' } }),
  ]
  const page = deckPage(kit, model, deck(...slides))
  assert.deepEqual(
    page.left.map((l) => l.id),
    ['outage'],
  )
  assert.match(page.left[0].because, /needs the rest of the model/)
  assert.ok(!page.html.includes('Other b1'))
  assert.equal(page.holds.links, 0, 'The links went with the slide')
  assert.throws(() => deckPage(kit, model, deck(slides[1])), /needs the rest of the model/)
  const all = deckPage(kit, model, { ...deck(...slides) }, { share: 'all' })
  assert.deepEqual(all.left, [])
  assert.ok(all.html.includes('Other b1'))
})

test('a value and an owner from above the part stay, and have the same result', () => {
  const model = {
    roots: [
      {
        id: 'a',
        name: 'A',
        maturity: 2,
        children: [
          { id: 'g', name: 'G', children: ['x', 'y', 'z'].map((id) => ({ id, name: id })) },
          { id: 'h', name: 'H', children: [{ id: 'q', name: 'Hidden one', maturity: 5 }] },
        ],
      },
    ],
    sets: {
      units: {
        items: [
          { name: 'Ann', capabilities: ['a'] },
          { name: 'Bo', capabilities: ['q', 'y'] },
        ],
      },
    },
  }
  const slides = ['map', 'patchwork'].map((v) => slide(v, { focus: 'g' }))
  const page = deckPage(kit, model, deck(...slides))
  assert.ok(!page.html.includes('Hidden one'))
  const file = inside(page)
  const [before, after] = [createAtlas(model, { focus: 'g' }), createAtlas(file.model, file.options)].map(
    (atlas) => [
      atlas.leaves.map((l) => atlas.value('maturity', l)),
      atlas.sets.get('units').items.map((i) => [i.name, i.nodes.map((n) => n.name)]),
    ],
  )
  assert.deepEqual(after, before)
  assert.deepEqual(before[0], [2, 2, 2])
})

test('the count of names, columns and links is what a person finds in the file', () => {
  const model = json('models/insurer.json')
  const page = deckPage(kit, model, deck(...['map', 'spread', 'shockwave', 'redline'].map((v) => slide(v))))
  const file = inside(page).model
  assert.equal(page.holds.names, names(file.roots).length)
  assert.equal(page.holds.names, names(model.roots).length)
  assert.equal(page.holds.links, file.links.length)
  assert.equal(page.holds.before, names(file.baseline.roots).length)
  // No key on a capability that the page does not declare.
  const keys = new Set()
  walk(file.roots, (c) => Object.keys(c).forEach((k) => keys.add(k)))
  walk(file.baseline.roots, (c) => Object.keys(c).forEach((k) => keys.add(k)))
  for (const key of ['id', 'name', 'short', 'children']) keys.delete(key)
  for (const key of keys) assert.ok(file.measures[key], key)
  const labels = Object.values(file.measures).map((m) => m.label)
  assert.deepEqual([...page.holds.measures].sort(), labels.sort())
})

test('the sentence, the picture and the rows are at one level', () => {
  const model = json('models/universal-bank.json')
  const atlas = createAtlas(model)
  const views = ['territory', 'iris', 'relief', 'outage', 'map', 'patchwork']
  const slides = views.map((view) => {
    const scene = draw(atlas, view, { width: 1000, height: 592 })
    return { ...slide(view), headline: headlines(scene)[0].text, level: scene.atlas.options.level }
  })
  const start = performance.now()
  const page = deckPage(kit, atlas, deck(...slides))
  const time = performance.now() - start
  const { slides: made } = inside(page)
  made.forEach((s, i) => {
    assert.equal(s.look.detail, slides[i].level ?? 'all', s.view)
    // The headline has a proof of its own, so the page does not need a different sentence.
    assert.ok(s.proof && s.proof.text === undefined, s.view)
  })
  assert.equal(page.holds.names, 3073)
  assert.ok(page.html.length < 1.4e6, `${page.html.length} letters`)
  assert.ok(time < 4000, `${Math.round(time)} ms`)
  // The words of a person have no rows. Then the page names the sentence that the rows are about.
  const own = inside(deckPage(kit, atlas, deck(slide('iris', { headline: 'Act now', own: true }))))
    .slides[0]
  assert.equal(own.proof.text, slides[1].headline)
})

test('new data can lack a slide, and the page tells which one', () => {
  const small = {
    name: 'B',
    roots: [{ id: 'a', name: 'A', children: [{ id: 'x', name: 'X', maturity: 2 }] }],
  }
  const page = deckPage(
    kit,
    small,
    deck(
      slide('map'),
      slide('territory'),
      slide('iris', { focus: 'gone' }),
      slide('spread', { encode: { value: 'risk' } }),
      slide('nothing'),
    ),
  )
  assert.deepEqual(
    page.left.map((l) => l.id),
    ['territory', 'iris', 'spread', 'nothing'],
  )
  for (const { because } of page.left) assert.ok(because.length > 20, because)
  // One slide needs no list of headlines.
  assert.equal(inside(page).kind, 'one')
  assert.match(page.html, /<h1 id="headline">About map<\/h1>/)
  assert.throws(() => deckPage(kit, small, deck(slide('territory'))), /has the data for no slide/)
  assert.throws(() => deckPage(kit, small, deck()), /has no slides/)
})

test('odd names stay text', () => {
  const evil = '</script><script>alert(1)</script><!-- "&\u2028'
  const model = {
    name: evil,
    source: evil,
    roots: [
      { name: evil, children: [{ name: evil }, { name: evil, short: evil }, { id: 7, name: 'Tier 1' }] },
    ],
    sets: { units: { label: evil, items: [{ name: evil, capabilities: ['1.1', '7'] }] } },
  }
  const plan = { ...deck(slide('map', { id: evil, headline: evil }), slide('patchwork')), title: evil }
  const page = deckPage(kit, model, plan, { date: evil })
  assert.equal(page.html.match(/<\/script/g).length, 1)
  assert.equal(page.html.match(/<script/g).length, 1)
  assert.ok(!page.html.includes('<!--'))
  assert.equal(inside(page).slides[0].headline, evil.trim())
  // Two slides with one id, or without an id, have an address of their own.
  const same = deckPage(kit, bank, deck(slide('map'), slide('map'), slide('iris', { id: '' })))
  assert.equal(new Set(inside(same).slides.map((s) => s.id)).size, 3)
})

test('a filter marks what it finds, also when its column is not in the file', () => {
  const where = 'maturity<2.5 and importance>=4'
  const page = deckPage(kit, bank, deck(slide('territory', { where })))
  const atlas = createAtlas(bank)
  const found = find(filterOf(where, atlas), atlas)
  const { marked } = inside(page).slides[0]
  assert.deepEqual([...marked.ids].sort(), [...found.ids].sort())
  assert.equal(marked.of, found.of)
  assert.deepEqual(page.holds.measures, ['Yearly spend'])
  // The sender sees that the list of the marked ones has two more columns, and it has nothing else. In the app the
  // same list also names the owner, and no slide shows an owner.
  assert.ok(found.proof.columns.includes('Organisation units'))
  assert.deepEqual(marked.columns, ['Maturity', 'Strategic importance', 'Domain'])
  assert.deepEqual(page.holds.marked, ['Maturity', 'Strategic importance'])
  assert.ok(!page.holds.left.includes('Maturity') && page.holds.left.includes('Organisation units'))
  assert.match(
    page.holds.says,
    /The list of the marked capabilities also has the maturity and the strategic/,
  )
  const { units } = bank.sets
  for (const { id } of units.items) assert.ok(!page.html.includes(`"${id}"`), id)
  // The columns of a filter on a gap or on an owner.
  const gap = deckPage(
    kit,
    bank,
    deck(slide('territory', { where: 'gap>=2 and owner=' + bank.sets.units.items[0].name })),
  )
  assert.deepEqual(gap.holds.marked, ['Gap (Target - Maturity)', 'Organisation units'])
  const all = deckPage(kit, bank, deck(slide('territory', { where })), { share: 'all' })
  assert.deepEqual(all.holds.marked, [])
})

test('the sentence about the file says when the ids tell more than the names', () => {
  const says = (id) =>
    deckPage(
      kit,
      { roots: [{ name: 'Sell', children: [{ id, name: 'Take an order', maturity: 2 }] }] },
      deck(slide('map')),
      {},
    ).holds
  assert.equal(says('take-order').ids, false)
  assert.equal(says(undefined).ids, false)
  const own = says('CC-4711')
  assert.equal(own.ids, true)
  assert.match(own.says, /^This file has 2 names with their ids/)
})

test('each kind of page says how old its data is', () => {
  const at = (day, today) => ageText(day, new Date(`${today}T12:00:00`))
  assert.equal(at('2026-12-01', '2027-02-28'), undefined)
  assert.equal(at('2026-12-01', '2027-03-01'), '3 months old')
  assert.equal(at('2026-12-15', '2027-03-14'), undefined)
  assert.equal(at('2026-12', '2028-02-10'), '14 months old')
  assert.equal(at('2026-12-01', '2029-01-01'), '2 years old')
  assert.equal(at('2026-12-01', '2020-01-01'), undefined)
  assert.equal(at('last spring', '2028-02-10'), undefined)
  assert.equal(at(undefined, '2028-02-10'), undefined)
  // The date is above the list of answers, and beside each picture.
  const dates = (html) => [...html.matchAll(/<p class="date">([^<]*)<\/p>/g)].map((m) => m[1])
  const two = deckPage(kit, bank, deck(slide('map'), slide('iris')))
  assert.deepEqual(dates(two.html), ['Data of 1 December 2026', 'Data of 1 December 2026'])
  const one = deckPage(kit, bank, deck(slide('map')), { date: '2027-01' })
  assert.deepEqual(dates(one.html), ['Data of January 2027'])
  assert.equal(inside(one).day, '2027-01')
  const { asOf: _, ...undated } = structuredClone(bank)
  assert.deepEqual(dates(deckPage(kit, undated, deck(slide('map'))).html), ['The data has no date'])
})

test('each view has a form for a phone', () => {
  // Without one, the picture has the width of a computer, and its names are too small to read.
  assert.deepEqual(
    views.map((v) => v.id).filter((id) => !(id in phoneForms)),
    [],
  )
})

test('a clicked sentence and a filter have their marks and their rows in the page', () => {
  const relief = draw(bank, 'relief', { width: 1000, height: 592 })
  const [, sentence] = relief.findings
  const page = deckPage(
    kit,
    bank,
    deck(
      slide('relief', { headline: sentence.text.replace(/\.$/, ''), finding: 2 }),
      slide('map', { headline: '3 of 87 capabilities fit: maturity below 2', where: 'maturity < 2' }),
    ),
  )
  const [clicked, filtered] = inside(page).slides
  assert.deepEqual(clicked.marks, sentence.nodes)
  assert.deepEqual(clicked.nodes, sentence.nodes)
  // The rows are the capabilities of the sentence, with the money and the maturity that it names.
  assert.deepEqual(
    clicked.proof.rows.map((r) => r.id),
    sentence.nodes,
  )
  for (const r of clicked.proof.rows) assert.ok(sentence.text.includes(`${r.values[0]} million euro`))
  // The headline counts the marked ones, so their list is the proof, and no other sentence stands beside it.
  assert.equal(filtered.proof, undefined)
  assert.equal(filtered.marked.ids.length, 3)
  assert.deepEqual(filtered.nodes, filtered.marked.ids)
})

test('the page has all rows of a list, and the rows of a fact are the rows of its sentence', () => {
  // 40 weak ones with 1 each, and 40 good ones with 3 each: 40 of 160 is 25%. Owners: 60, 15 and 5.
  const caps = (n, more) =>
    Array.from({ length: n }, (_, i) => ({ ...more, id: more.name + i, name: more.name + i }))
  const model = {
    capabilities: [
      { id: 'a', name: 'Alpha', children: caps(40, { name: 'w', maturity: 1, cost: 1 }) },
      { id: 'b', name: 'Beta', children: caps(40, { name: 's', maturity: 4, cost: 3 }) },
    ],
  }
  const own = (name, ids) => ({ name, capabilities: ids })
  const [weak, good] = model.capabilities.map((c) => c.children.map((x) => x.id))
  const items = [
    own('Ann Berg', [...weak, ...good.slice(0, 20)]),
    own('Bo Holm', good.slice(20, 35)),
    own('Cleo Dahl', good.slice(35)),
  ]
  model.sets = { owners: { label: 'Owners', role: 'owner', items } }
  const atlas = createAtlas(model)
  const [line] = headlines(draw(atlas, 'relief', { width: 1000, height: 592 }))
  assert.match(line.text, /^25% of the cost/)
  const [{ proof }] = inside(deckPage(kit, atlas, deck(slide('relief', { headline: line.text })))).slides
  assert.equal(proof.rows.length + proof.rest.length, 40)
  assert.equal(proof.rest.length, proof.more)
  const ids = [...proof.rows.map((r) => r.id), ...proof.rest.map(([id]) => id)]
  assert.deepEqual(ids.sort(), [...weak].sort())
  for (const [id, name, cost, maturity] of proof.rest)
    assert.deepEqual([id[0], name, cost, maturity], ['w', '', 1, 1])

  const asked = 'Which owner has the most capabilities?'
  const page = deckPage(kit, atlas, deck(slide('map', { headline: 'Ann has too much', own: true, asked })))
  const [{ proof: fact }] = inside(page).slides
  assert.deepEqual(
    fact.rows.map((r) => [r.name, r.values[0]]),
    [
      ['Ann Berg', 60],
      ['Bo Holm', 15],
      ['Cleo Dahl', 5],
    ],
  )
  assert.match(fact.text, /Ann Berg has the most/)
  assert.match(page.holds.says, /Names of people can be in the owners\.$/)
})

test('the date is in words', () => {
  assert.equal(dateText('2026-12-01'), '1 December 2026')
  assert.equal(dateText('2026-02'), 'February 2026')
  assert.equal(dateText('last spring'), 'last spring')
  assert.match(
    deckPage(kit, bank, deck(slide('map')), { date: '2027-01-31' }).html,
    /Data of 31 January 2027/,
  )
})

test('the kit of the app has the library of this version, as text', () => {
  const code = Object.values(kit.modules).join(',\n')
  const load = new Function(`return (${kit.open})({\n${code}\n})`)()
  const { draw: other, toSvg: svg } = load('base.js')
  const { iris } = load('views/iris.js')
  assert.equal(svg(other(bank, iris, { uid: 'a' })), toSvg(draw(bank, 'iris', { uid: 'a' })))
  assert.equal(kit.version, json('package.json').version)
  assert.equal(typeof load('answer/reader.js').read, 'function')
  // A page has only the modules of its views.
  const { html } = deckPage(kit, bank, deck(slide('iris')))
  assert.ok(html.includes('"views/iris.js"(exports') && !html.includes('"views/map.js"(exports'))
  assert.ok(!html.includes('"office/pptx.js"(exports'))
})

test('a page with only a list has no name and no value of the other capabilities', async () => {
  const { model: november } = await openFile(readFileSync('tests/files/bank-november.xlsx'), {
    name: 'bank-november.xlsx',
  })
  for (const [name, where] of [
    ['november', 'Maturity<3 and Strategic importance>=3 and capability-owner=Anna Berg'],
    ['universal-bank', 'maturity<1.6 and domain=Payments'],
    ['retail-bank', 'maturity<2'],
    ['insurer', 'maturity<3 and domain=Claims'],
  ]) {
    const atlas = createAtlas(name === 'november' ? november : json(`models/${name}.json`))
    const found = find(filterOf(where, atlas), atlas)
    assert.ok(found.ids.length > 1 && found.ids.length <= 60, `${name}: ${found.ids.length}`)
    const list = deck(slide('map', { where }))
    const page = deckPage(kit, atlas, list, { share: 'only' })
    const { model, options, slides } = inside(page)
    const few = new Set(found.ids)
    const around = new Set(found.ids.map((id) => atlas.find(id).domain.name))
    assert.deepEqual(
      new Set(names(model.roots)),
      new Set([...found.ids.map((id) => atlas.find(id).name), ...around]),
      name,
    )
    for (const n of atlas.nodes.filter((n) => !few.has(n.id) && !around.has(n.name) && n.name.length > 12))
      assert.ok(!page.html.includes(`"${n.name}"`), `${name}: ${n.name}`)
    // The number of all capabilities is no secret, because the headline has it. The rows are those of the list.
    assert.equal(slides[0].marked.of, found.of)
    assert.equal(slides[0].marked.rows.length + slides[0].marked.more, found.ids.length)
    assert.match(
      page.holds.says,
      new RegExp(`^This file has only the ${found.ids.length} capabilities of the list`),
    )
    // The picture has the same boxes, values and colours as the one from all of the model.
    const small = createAtlas(model, options)
    const all = onlyScene(atlas, slides[0].marked, { width: 1000, height: 592 })
    const own = onlyScene(small, slides[0].marked, { width: 1000, height: 592 })
    const texts = ({ marks }) =>
      toSvg({ ...own, marks })
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
    assert.equal(texts(own), texts(all), name)
    const colors = ({ marks }) => toSvg({ ...own, marks }).match(/ (?:fill|stroke)="[^"]*"/g)
    assert.deepEqual(colors(own), colors(all), name)
    // Without this choice, the file has all names, as before.
    assert.equal(names(inside(deckPage(kit, atlas, list)).model.roots).length, atlas.total, name)
  }
  // No other page can promise it.
  for (const wrong of [
    deck(slide('iris')),
    deck(slide('map')),
    deck(slide('map', { where: 'maturity<2' }), slide('iris')),
  ])
    assert.throws(() => deckPage(kit, bank, wrong, { share: 'only' }), /one map of a short list/)
})

test('a cost from above the part gives each capability in the page the same as in the model', () => {
  const kids = (...list) =>
    list.map(([id, cost]) => ({ id, name: id, ...(cost !== undefined && { cost }) }))
  const model = (one) => ({
    measures: { cost: { type: 'number', unit: 'DKK', role: 'cost', aggregate: 'sum' } },
    roots: [
      {
        id: 'a',
        name: 'A',
        cost: 100,
        children: [
          {
            id: 'g',
            name: 'G',
            children: [...kids(['x', one], ['y']), { id: 'k', name: 'K', children: kids(['z'], ['v']) }],
          },
          { id: 'h', name: 'H', children: kids(['q']) },
        ],
      },
      { id: 'b', name: 'B', cost: 40, children: kids(['r', 40]) },
    ],
  })
  for (const one of [undefined, 10]) {
    const page = deckPage(kit, model(one), deck(slide('territory', { focus: 'g' })))
    const file = inside(page)
    const [before, after] = [
      createAtlas(model(one), { focus: 'g' }),
      createAtlas(file.model, file.options),
    ].map((atlas) => ['g', 'x', 'y', 'k', 'z'].map((id) => atlas.number('cost', atlas.full.find(id))))
    after.forEach((v, i) => assert.ok(Math.abs(v - before[i]) < 1e-9, `${v} is not ${before[i]}`))
    assert.equal(before[2], 20)
    assert.ok(
      !page.html.includes('"cost":100'),
      'The cost of the complete domain is not in the page of a part',
    )
  }
})

test('a page about one part keeps the colour of a word that only the rest of the model has more of', () => {
  const atlas = createAtlas({
    name: 'Harbour',
    roots: [
      { id: 'sell', name: 'Sell', children: [{ name: 'Quotes', plan: 'Keep', partner: 'Fabrikam' }] },
      { id: 'ship', name: 'Ship', children: [{ name: 'Load', plan: 'Renew', partner: 'Contoso' }] },
    ],
  })
  const look = { focus: 'ship', encode: { color: 'plan' } }
  const { model, options } = inside(deckPage(kit, atlas, deck(slide('map', look))))
  const size = { width: 1000, height: 592, uid: 'p', encode: look.encode }
  const own = toSvg(draw(createAtlas(model, options), 'map', size))
  assert.equal(own, toSvg(draw(atlas.with({ focus: 'ship' }), 'map', size)))
  // A column that no legend shows is not in the file.
  assert.ok(!JSON.stringify(model).includes('Fabrikam'))
})
