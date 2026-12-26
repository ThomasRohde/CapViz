import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { deckBytes, pictureOf } from '../dist/answers.js'
import { createAtlas, draw, support, toDeckBytes, toSvg, viewOf, views } from '../dist/capviz.js'
import { cutAtWord } from '../dist/office/measure.js'
import { clashesIn, pointsOf, readingOf, slideScene } from '../dist/scene/slide.js'
import { slideSize } from '../dist/office/size.js'
import { xmlText } from '../dist/office/xml.js'
import { readZip } from '../dist/office/zip.js'
import { json } from './samples.mjs'

const folder = new URL('files/templates/', import.meta.url)
const template = (name) =>
  new Uint8Array(
    readFileSync(
      new URL(
        readdirSync(folder).find((f) => f.startsWith(name + '.')),
        folder,
      ),
    ),
  )
const plain = (s) => s.replace(/&amp;/g, '&').replace(/&#10;/g, ' ')

/** The slides of a file: each text with its name and its size in points, and the notes. */
async function slidesOf(bytes) {
  const zip = readZip(bytes)
  const part = async (name) => xmlText(await zip.get(name).read())
  const names = [...zip.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
  names.sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0])
  return Promise.all(
    names.map(async (name) => {
      const xml = await part(name)
      const shapes = [...xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)].map(([s]) => ({
        name: plain(/<p:cNvPr id="\d+" name="([^"]*)"/.exec(s)[1]),
        text: plain([...s.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(' ')),
        sizes: [...s.matchAll(/<a:rPr[^>]* sz="(\d+)"[^>]*>(?:(?!<\/a:r>).)*<a:t>([^<]*)/gs)]
          .filter((m) => m[2].trim())
          .map((m) => m[1] / 100),
      }))
      const own = name.replace('slides/slide', 'notesSlides/notesSlide')
      const notes = zip.has(own) ? plain((await part(own)).replace(/<[^>]+>/g, ' ')) : ''
      return { shapes, notes, find: (n) => shapes.find((s) => s.name === n)?.text }
    }),
  )
}

/** Each text of a drawing, with its lines as one text. */
function textsOf(scene) {
  const words = (m) => m.children.map((c) => (typeof c === 'string' ? c : words(c))).join(' ')
  const out = []
  const visit = (m) => {
    if (m.tag === 'text') out.push(words(m).replace(/\s+/g, ' ').trim())
    else for (const c of m.children) if (typeof c !== 'string') visit(c)
  }
  scene.marks.forEach(visit)
  return out.filter(Boolean)
}
const slide = (atlas, look, paper = slideSize) => pictureOf(atlas, look, paper).scene
/** The letters as a word: `Aa`, `Ab`, and so on. No two names begin with the same word. */
const word = (i) => String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26))
const flat = (n, more = () => ({})) =>
  Array.from({ length: n }, (_, i) => ({ id: 'c' + i, name: `${word(i)}ro planning unit`, ...more(i) }))
/** The place for a picture on a slide of 10 by 7.5 inches. */
const small = { width: 564, height: 432, wide: { width: 757, height: 386 } }

test('no picture of a slide has a text below 10 points, also in a template of 4:3', async () => {
  const bank = json('retail-bank')
  for (const options of [
    {},
    ...['plain', 'company', 'one'].map((name) => ({ template: template(name) })),
  ]) {
    const slides = await slidesOf(await toDeckBytes(bank, { parts: false, ...options }))
    assert.ok(slides.length > 40)
    const low = slides.flatMap((s) =>
      s.shapes.flatMap((x) => x.sizes.filter((size) => size < 10).map((size) => `${size} ${x.text}`)),
    )
    assert.deepEqual(low, [])
  }
})

test('a goods yard without room for each train has names on all trains that stay, and tells the others', () => {
  // Capability i needs the i before it, so the trains have 0 to 39 wagons.
  const links = Array.from({ length: 40 }, (_, i) =>
    Array.from({ length: i }, (_, j) => ({ from: 'c' + j, to: 'c' + i })),
  ).flat()
  const atlas = createAtlas({ name: 'Yard', capabilities: flat(40), links })
  const texts = textsOf(slide(atlas, { view: 'freight' }))
  const says = texts
    .map((t) => /^The (\d+) longest of 40 trains\. (\d+) more trains? ha/.exec(t))
    .find(Boolean)
  assert.ok(says, 'the slide tells that some trains are not there')
  const [here, left] = [Number(says[1]), Number(says[2])]
  assert.equal(here + left, 40)
  assert.ok(here >= 2)
  // The longest train belongs to the last capability, and its number of wagons stands on it.
  assert.ok(texts.includes('39'))
  assert.ok(texts.some((t) => t.startsWith(word(39) + 'ro')))
  // The longest one that stays away has as many wagons as there are shorter ones: 40 - here - 1.
  assert.match(says.input, new RegExp(`${left - 1} wagons? or fewer`))
})

test('a receipt on a slide has fewer products, and says what the others cost', () => {
  // Five products with 9 capabilities each. A product k has lines of k + 1, so it costs 9, 18, 27, 36 and 45 of 135.
  const capabilities = flat(45, (i) => ({ spend: Math.floor(i / 9) + 1 }))
  const items = Array.from({ length: 5 }, (_, k) => ({
    id: 'p' + k,
    name: 'Product ' + word(k),
    capabilities: capabilities.slice(k * 9, k * 9 + 9).map((c) => c.id),
  }))
  const atlas = createAtlas({
    name: 'Shop',
    attributes: [{ id: 'spend', label: 'Spend', role: 'cost', unit: 'euro' }],
    capabilities,
    sets: { products: { label: 'Products', role: 'products', items } },
  })
  const texts = textsOf(slide(atlas, { view: 'receipt' }, small))
  const says = texts.map((t) =>
    /^The (\d) largest of 5 receipts\. (\d) more receipts? ha\w+ (\d+)% of/.exec(t),
  )
  const [, here, left, part] = says.find(Boolean).map(Number)
  assert.equal(here + left, 5)
  const cheap = [9, 18, 27, 36].slice(0, left).reduce((a, b) => a + b)
  assert.equal(part, Math.round((100 * cheap) / 135))
  // The most expensive ones are there with their full names.
  assert.ok(texts.includes('Product Ae'))
  assert.ok(!texts.includes('Product Aa'))
})

test('a rock with very many old systems has names that fit, and one block for the others', () => {
  const capabilities = Array.from({ length: 12 }, (_, d) => ({
    id: 'd' + d,
    name: 'Domain ' + word(d),
    children: [{ id: 'c' + d, name: 'Part ' + word(d) }],
  }))
  // Each domain stands on 20 ageing systems and on 4 others.
  const items = capabilities.flatMap((d, k) =>
    Array.from({ length: 24 }, (_, i) => ({
      id: `s${k}-${i}`,
      name: `Core ${word(k)}${i}`,
      state: i < 20 ? 'ageing' : 'current',
      capabilities: ['c' + k],
    })),
  )
  const atlas = createAtlas({
    name: 'Rock',
    capabilities,
    sets: { systems: { label: 'Systems', role: 'systems', items } },
  })
  const texts = textsOf(slide(atlas, { view: 'bedrock' }))
  for (let k = 0; k < 12; k++) {
    const named = texts.filter((t) => t.startsWith(`Core ${word(k)}`)).length
    assert.ok(named >= 3, `${named} names`)
    assert.ok(texts.some((t) => [`${20 - named} more ageing`, `${20 - named} more`].includes(t)))
  }
  assert.equal(texts.filter((t) => t === '4 supported').length, 12)
  assert.ok(!texts.some((t) => t.includes('…')))
})

test('the periodic table has a symbol in each cell, and asks about owners when it shows owners', () => {
  const capabilities = Array.from({ length: 12 }, (_, d) => ({
    id: 'd' + d,
    name: 'Domain ' + word(d),
    children: flat(9).map((c, i) => ({
      id: `c${d}-${i}`,
      name: `${word(d * 9 + i)}ro planning`,
      owner: 'Ann',
    })),
  }))
  const input = {
    name: 'Table',
    capabilities,
    sets: {
      owner: {
        label: 'Capability owners',
        role: 'units',
        items: [{ id: 'ann', name: 'Ann', capabilities: capabilities.map((d) => d.children[0].id) }],
      },
    },
  }
  // 108 small cells. The drawing of the lowest level has a symbol in each one.
  const look = { view: 'periodic', detail: 'all' }
  const scene = slideScene(createAtlas(input), viewOf('periodic'), slideSize, { detail: 'all' })
  const symbols = (s) =>
    new Set(textsOf(s).filter((t) => /^\p{Lu}[\p{Ll}\d]+$/u.test(t) && t.length <= 3 && t !== 'Ann')).size
  assert.equal(symbols(scene), 108)
  // A board cannot read 108 names there. So the slide takes the 12 domains, each with its name, and tells it.
  const drawn = pictureOf(createAtlas(input), look, slideSize)
  assert.equal(symbols(drawn.scene), 12)
  assert.equal(drawn.hard, false)
  assert.equal(drawn.from, 2)
  const texts = textsOf(drawn.scene).join(' ')
  for (const d of capabilities) assert.ok(texts.includes(d.name), d.name)
  assert.equal(scene.question, 'Which capabilities belong to each of the capability owners?')
})

test('the shock wave names each part, the capability that stops, and the time of the question', () => {
  const capabilities = [
    'Customer relations',
    'Risk and compliance',
    'Technology and data',
    'Corporate services',
  ].map((name, d) => ({
    id: 'd' + d,
    name,
    // The last part is very small, and has almost no room at the ring.
    children: flat(d === 3 ? 1 : 24).map((c, i) => ({ id: `c${d}-${i}`, name: `${word(d * 24 + i)}ro` })),
  }))
  const links = [
    { from: 'c0-0', to: 'c1-0', delay: 2 },
    { from: 'c0-0', to: 'c2-0', delay: 6 },
    { from: 'c0-0', to: 'c2-1', delay: 40 },
  ]
  const atlas = createAtlas({ name: 'Wave', capabilities, links })
  const texts = textsOf(slide(atlas, { view: 'shockwave', params: { capability: 'c0-0', hours: 8 } }))
  for (const d of capabilities) assert.ok(texts.includes(d.name), d.name)
  assert.ok(
    texts.some((t) => t === 'Aaro'),
    'the centre',
  )
  assert.ok(texts.includes('8 hours'))
  // The two that feel it within 8 hours have a name in the ring or below it. Two days are too late.
  const all = texts.join(' | ')
  assert.match(all, new RegExp(word(24) + 'ro'))
  assert.match(all, new RegExp(word(48) + 'ro'))
})

test('the arrivals have rows with their programme and their status on the slide of a company', () => {
  const capabilities = Array.from({ length: 12 }, (_, d) => ({
    id: 'd' + d,
    name: 'Domain with a name ' + word(d),
    children: [
      { id: 'a' + d, name: `${word(d)}ro planning`, maturity: 2, target: 4 },
      { id: 'b' + d, name: `${word(d + 12)}ro planning`, maturity: 2, target: 3 },
    ],
  }))
  const atlas = createAtlas({
    name: 'Board',
    asOf: '2026-11-01',
    attributes: [
      { id: 'maturity', label: 'Maturity', role: 'maturity', min: 1, max: 5 },
      { id: 'target', label: 'Target', role: 'target', min: 1, max: 5 },
    ],
    capabilities,
    sets: {
      projects: {
        label: 'Projects',
        role: 'programmes',
        items: capabilities.map((d, i) => ({
          id: 'p' + i,
          name: 'Renew ' + word(i),
          start: '2026-01',
          end: `2027-${String(i + 1).padStart(2, '0')}`,
          capabilities: ['a' + i],
        })),
      },
    },
  })
  const texts = textsOf(slide(atlas, { view: 'arrivals', detail: 'all' }, small))
  const rows = texts.filter((t) => /^Renew A\w$/.test(t))
  assert.ok(rows.length >= 6, `${rows.length} rows`)
  assert.equal(texts.filter((t) => t === 'On time').length, rows.length + 1)
  // The legend of 12 gates took the place of the rows.
  assert.ok(!texts.some((t) => t.startsWith('Domain with')))
})

test('a long title keeps its beginning, and the notes have it in full', async () => {
  const title = Array.from({ length: 60 }, (_, i) => 'word' + i).join(' ')
  const bank = createAtlas(json('retail-bank'))
  const deck = { title: 'T', slides: [{ id: 'a', view: 'map', headline: title, own: true }] }
  for (const options of [{}, { template: template('plain') }, { template: template('one') }]) {
    const bytes = await deckBytes(deck, bank, { cover: false, ...options })
    const [s] = await slidesOf(bytes)
    const shown = s.find('Title')
    assert.ok(shown.endsWith('…') && shown.length > 60, shown)
    assert.ok(title.startsWith(shown.slice(0, -1) + ' '), 'the cut is at the end of a word')
    assert.ok(s.notes.includes(title))
  }
  assert.equal(
    cutAtWord('one two, three', (s) => s.length <= 9),
    'one two…',
  )
  assert.equal(
    cutAtWord('abcdefghij', (s) => s.length <= 5),
    'abcd…',
  )
})

test('the line at the bottom of a template says the model one time', async () => {
  const deck = { title: 'T', slides: [{ id: 'a', view: 'map', headline: 'A title', own: true }] }
  const names = readdirSync(folder).map((f) => f.split('.')[0])
  for (const source of ['Harbour bank', 'Harbour Bank Reference Model. All values are samples.'])
    for (const name of names) {
      const atlas = createAtlas({ ...json('retail-bank'), name: 'Harbour bank', source })
      const bytes = await deckBytes(deck, atlas, { cover: false, template: template(name) })
      const [s] = await slidesOf(bytes)
      const small = s.shapes.filter((x) => /^(Label|Source|Label and source)$/.test(x.name))
      assert.equal(
        small
          .map((x) => x.text)
          .join(' ')
          .split(/harbour bank/i).length - 1,
        1,
        name,
      )
      for (const x of small)
        assert.ok(
          x.sizes.every((size) => size >= 10),
          name,
        )
    }
})

test('a ranking as the title has its rows beside the picture', async () => {
  // Ann has 3 capabilities, Bo has 2 and Cy has 1.
  const owners = ['Ann', 'Ann', 'Ann', 'Bo', 'Bo', 'Cy']
  const atlas = createAtlas({
    name: 'Owners',
    capabilities: flat(6),
    sets: {
      owner: {
        label: 'Capability owners',
        role: 'units',
        items: ['Ann', 'Bo', 'Cy'].map((name) => ({
          id: name,
          name,
          capabilities: owners.flatMap((o, i) => (o === name ? ['c' + i] : [])),
        })),
      },
    },
  })
  const { factOf } = await import('../dist/answer/ask.js')
  const fact = factOf('Which owner has the most capabilities?', atlas)
  assert.match(fact.text, /^Ann .*: 3$/)
  const bytes = await deckBytes(
    { title: 'T', slides: [{ id: 'a', headline: fact.text, ...fact.look }] },
    atlas,
    { cover: false },
  )
  const [s] = await slidesOf(bytes)
  assert.equal(s.find('Title'), fact.text)
  assert.match(s.find('Findings'), /^Ann: 3 Bo: 2 Cy: 1/)
})

test('each row of an outage has its name on a slide', () => {
  const bank = createAtlas(json('retail-bank'))
  // Technology operations stops 28 others, so 29 are down. A row has a name, or the last line counts it.
  const texts = textsOf(slide(bank, { view: 'outage' }))
  const rows = bank.nodes.filter(
    (n) => !n.children.length && (texts.includes(n.short) || texts.includes(n.name)),
  )
  const more = Number(texts.map((s) => /^(\d+) more stop/.exec(s)?.[1]).find(Boolean) ?? 0)
  assert.equal(rows.length + more, 29, texts.join(' | '))
})

test('a slide takes the level where each square of the board has a name', () => {
  // The bank has 87 capabilities in 24 groups. 87 squares have no room for names, and 24 squares have it.
  const bank = createAtlas(json('retail-bank'))
  const groups = bank.nodes.filter((n) => n.depth === 2)
  assert.equal(groups.length, 24)
  const texts = textsOf(slide(bank, { view: 'ladders' }))
  assert.deepEqual(
    groups.map((n) => n.short).filter((name) => !texts.includes(name)),
    [],
  )
})

test('the round table has the names of the people outside, and says when its own cards have no room', () => {
  const texts = textsOf(slide(createAtlas(json('retail-bank')), { view: 'table' }))
  for (const name of ['Fraud prevention', 'Identity and access', 'Tax reporting', 'Technology'])
    assert.ok(texts.includes(name), name)
  assert.ok(texts.includes('The table has no room for the names of its 19 capabilities'), texts.join(' | '))
})

test('the first text of the ascent is one line on a narrow slide, above the name of the highest camp', () => {
  // Six steps, each one needs the one before. 40 more capabilities make the text long.
  const gap = { maturity: 1, target: 4 }
  const steps = flat(6, () => gap)
  const atlas = createAtlas({
    capabilities: [
      { id: 'a', name: 'Operations', children: steps },
      { id: 'b', name: 'Sales', children: flat(46, () => gap).slice(6) },
    ],
    links: steps.slice(1).map((s, i) => ({ from: 'c' + i, to: s.id })),
  })
  const texts = []
  const visit = (m, y) => {
    y += Number(/translate\([^,]+,\s*([\d.-]+)/.exec(m.attrs.transform ?? '')?.[1] ?? 0)
    if (m.tag === 'text')
      texts.push({ text: textsOf({ marks: [m] })[0], y: y + Number(m.attrs.y ?? 0), mark: m })
    else for (const c of m.children) if (typeof c !== 'string') visit(c, y)
  }
  slide(atlas, { view: 'ascent' }, small).marks.forEach((m) => visit(m, 0))
  const first = texts.find((t) => /gap of/.test(t.text ?? ''))
  const camp = texts.find((t) => t.text === 'Camp 6')
  assert.ok(first && camp, texts.map((t) => t.text).join(' | '))
  assert.equal(first.mark.children.length, 1, first.text)
  assert.ok(camp.y - first.y >= 12, `${first.y} ${camp.y}`)
})

/** A wide slide of a company with a line below its title. The place for a picture is low. */
const low = { width: 782, height: 389, wide: { width: 1043, height: 308 } }

test('each view has names in the low place and in the narrow place of a template, and they do not stand on each other', () => {
  const bank = createAtlas(json('retail-bank'))
  const list = views.filter((v) => support(bank, v).ready)
  assert.ok(list.length > 40)
  for (const place of [low, small])
    for (const view of list) {
      const scene = slideScene(bank, view, place)
      const { names } = readingOf(scene, pointsOf(scene, place))
      assert.ok(names >= 4, `${view.id} has ${names} names at ${place.width}`)
      assert.ok(
        clashesIn(scene) <= 3,
        `${view.id} has ${clashesIn(scene)} texts on others at ${place.width}`,
      )
    }
})

test('the houses of the tenants stay on a low slide when each house has very many floors', () => {
  // 12 houses with 90 systems each, so 1,080 floors.
  const homes = flat(12)
  const atlas = createAtlas({
    capabilities: homes,
    sets: [
      {
        id: 'systems',
        label: 'Systems',
        role: 'systems',
        items: Array.from({ length: 1080 }, (_, i) => ({
          id: 's' + i,
          name: 'System ' + (i + 1),
          capabilities: ['c' + (i % 12)],
        })),
      },
    ],
  })
  const texts = textsOf(slideScene(atlas, viewOf('tenants'), low))
  for (const { name } of homes) assert.ok(texts.includes(name), name + ': ' + texts.join(' | '))
})

test('a drawing in a larger space keeps its names at 10 points', () => {
  // The iceberg of the bank draws in more units than the place has. Its names went away, and only their lines stayed.
  const scene = slideScene(createAtlas(json('retail-bank')), viewOf('iceberg'), small)
  const shown = textsOf(scene)
  const sight = scene.atlas.leaves.filter((l) => shown.includes(l.short) || shown.includes(l.name))
  assert.ok(sight.length >= 3, shown.join(' | '))
})

test('the autumn stops its search for names when a low place has only a few leaves', () => {
  // With fewer than 20 leaves, the search between two numbers side by side never came to its end.
  for (const name of ['retail-bank', 'insurer']) {
    const few = createAtlas(json(name)).with({ level: 1 })
    assert.ok(few.leaves.length < 20)
    for (const [width, height] of [
      [620, 257],
      [800, 331],
    ])
      assert.ok(draw(few, 'autumn', { width, height, minText: 9 }).marks.length > 0)
  }
})

test('a second drawing of the same model says the same', () => {
  // Atlas draws again after a change of the theme. The night then said 61 other capabilities, and it is 12.
  const size = { width: 976, height: 544, uid: 'same' }
  for (const name of ['retail-bank', 'insurer', 'manufacturer', 'universal-bank']) {
    const model = createAtlas(json(name))
    for (const at of [model, model.with({ level: 1 })])
      for (const view of views.filter((v) => support(at, v).ready))
        assert.equal(toSvg(draw(at, view, size)), toSvg(draw(at, view, size)), `${view.id} ${name}`)
  }
  // A clearing without room for all fires.
  const many = json('retail-bank')
  const { items } = many.sets.programmes
  const extra = Array.from({ length: 40 }, (_, i) => ({
    ...items[i % items.length],
    id: 'p' + i,
    name: 'P ' + i,
  }))
  many.sets.programmes.items = [...items, ...extra]
  const full = createAtlas(many)
  const small = { width: 620, height: 380, uid: 'same' }
  assert.match(toSvg(draw(full, 'eyes', small)), /more programme/)
  assert.equal(toSvg(draw(full, 'eyes', small)), toSvg(draw(full, 'eyes', small)))
})
