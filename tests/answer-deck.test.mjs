import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  checkHeadline,
  deckAnswer,
  deckBytes,
  deckScenes,
  headlines,
  newsOf,
  planDeck,
  planDeckSteps,
  purposes,
  purposesFor,
  refreshDeck,
  reviewDeck,
} from '../dist/answers.js'
import {
  createAtlas,
  draw,
  drawSlide,
  slideSize,
  templateLook,
  toPptxBytes,
  toSvg,
  viewOf,
} from '../dist/capviz.js'
import { difference, patternOf, repeats, successor } from '../dist/answer/deck-same.js'
import { pictureOf } from '../dist/answer/deck-scene.js'
import { readZip } from '../dist/office/zip.js'
import { json } from './samples.mjs'

// The decks of all models are in `answer-deck-models.test.mjs`.
const inputs = Object.fromEntries(
  ['retail-bank', 'universal-bank', 'city-hospital', 'small-city'].map((n) => [n, json(n)]),
)
const atlases = new Map(Object.entries(inputs).map(([n, input]) => [n, createAtlas(input)]))
const bank = atlases.get('retail-bank')
const copy = (v) => JSON.parse(JSON.stringify(v))

const drawn = new WeakMap()
/** Draw a slide without any code of the deck. Many decks have the same picture, so it stays for the next one. */
const picture = (slide, atlas) => {
  const { view, params, focus, detail, encode } = slide
  const pictures = drawn.get(atlas) ?? new Map()
  drawn.set(atlas, pictures)
  const key = JSON.stringify([view, params, focus, detail, encode])
  if (!pictures.has(key)) pictures.set(key, drawSlide(atlas, view, { params, focus, detail, encode }))
  return pictures.get(key)
}
const said = (slide, atlas) => headlines(picture(slide, atlas)).map((h) => h.text)
/** Each capability of the plain model. */
const visit = (input, change) => {
  const walk = (list, above) =>
    list.forEach((n) => {
      change(n, above)
      walk(n.children ?? [], [...above, n])
    })
  walk(input.roots ?? input.capabilities ?? [input.tree], [])
  return input
}
const changed = (name, change) => createAtlas(visit(structuredClone(inputs[name]), change))

test('the purposes are questions, and each one says for whom it is', () => {
  assert.ok(purposes.length >= 6 && purposes.length <= 9)
  assert.equal(new Set(purposes.map((p) => p.id)).size, purposes.length)
  for (const p of purposes) {
    assert.match(p.title, /^[A-Z].*\?$/)
    assert.match(p.about, /^For .*\.$/)
  }
})

test('the same model and question give the same deck', () => {
  for (const about of ['stop', 'first', 'Who owns the most capabilities?']) {
    const [a, b] = [1, 2].map(() => planDeck(createAtlas(json('city-hospital')), { about }))
    assert.deepEqual(a, b)
  }
})

test('odd models give a deck or a clear answer, and no error', () => {
  const leaf = (id, more) => ({ id, name: id, ...more })
  const odd = {
    'one capability': [leaf('Alone')],
    'one domain': [{ id: 'd', name: 'Tier 1', children: [leaf('3D design', { cost: 2 }), leaf('b')] }],
    'equal values': ['a', 'b'].map((d) => ({
      id: d,
      name: d + ', and more',
      children: [1, 2, 3].map((i) => leaf(d + i, { maturity: 2, target: 4, importance: 3, cost: 1 })),
    })),
    'negative values': ['a', 'b'].map((d, k) => ({
      id: d,
      name: 'Same name',
      children: [1, 2].map((i) => leaf(d + i, { maturity: i - 3, target: 160 + k, cost: -i })),
    })),
    'empty sets': {
      roots: [{ id: 'a', name: 'A', children: [leaf('b', { maturity: 1 }), leaf('c')] }],
      links: [],
      sets: { units: { items: [] }, programmes: { items: [{ name: 'Nothing', capabilities: [] }] } },
    },
  }
  for (const [name, input] of Object.entries(odd)) {
    const atlas = createAtlas(input)
    for (const { id: about } of purposes) {
      const deck = planDeck(atlas, { about })
      assert.ok(deck.slides.length >= 1, name)
      assert.deepEqual(
        [...new Set(reviewDeck(deck, atlas).map((r) => r.state))],
        ['same'],
        `${name}, ${about}`,
      )
    }
  }
})

test('a model with little data gives a short deck that says what is missing', () => {
  const city = atlases.get('small-city')
  for (const about of ['invest', 'save', 'stop', 'target', 'changed', 'first']) {
    const deck = planDeck(city, { about })
    assert.equal(deck.slides.length, 1)
    assert.match(deck.subtitle, /cannot answer this question yet\. Add /)
  }
  assert.doesNotMatch(planDeck(city, { about: 'what' }).subtitle, /cannot/)
  // A hospital without an earlier version cannot tell what changed, and the deck must not hide it.
  assert.match(planDeck(atlases.get('city-hospital'), { about: 'changed' }).subtitle, /earlier version/)
  assert.doesNotMatch(planDeck(bank, { about: 'changed' }).subtitle, /cannot/)
})

test('a deck with fewer slides keeps the answer of the story', () => {
  const six = planDeck(bank, { about: 'invest' })
  const two = planDeck(bank, { about: 'invest', slides: 2 })
  assert.equal(two.slides.length, 2)
  assert.ok(two.slides.some((s) => s.view === 'orchard'))
  const order = (deck) => deck.slides.map((s) => s.view)
  assert.deepEqual(
    order(six).filter((v) => order(two).includes(v)),
    order(two),
  )
  assert.equal(planDeck(bank, { about: 'invest', slides: 1 }).slides.length, 1)
})

test('a deck about one part stays in this part', () => {
  const focus = 'technology-data'
  const name = bank.find(focus).name
  const deck = planDeck(bank, { about: 'domain', focus })
  assert.ok(deck.slides.length === 5 && deck.slides.every((s) => s.focus === focus))
  assert.ok(deck.title.includes(name))
  assert.ok(deck.subtitle.includes(name) && deck.subtitle.includes(bank.name))
  // An atlas with an opened part gives the same deck, because an app has only this atlas.
  assert.deepEqual(planDeck(bank.with({ focus }), { about: 'domain' }), deck)
  assert.ok(planDeck(bank, { about: 'save', focus }).slides.every((s) => s.focus === focus))
  assert.throws(() => planDeck(bank, { about: 'save', focus: 'nowhere' }), { code: 'unknown-focus' })
  // Without a part, the deck takes one domain and says which one.
  const own = planDeck(bank, { about: 'domain' })
  assert.ok(own.title.includes(bank.find(own.slides[0].focus).name))
})

test('a question gets its answer on the first slide, and then the reasons', () => {
  const question = 'where can AI help, and are we ready for it'
  const deck = planDeck(bank, { about: question })
  assert.equal(deck.title, 'Where can AI help, and are we ready for it?')
  assert.equal(deck.slides[0].view, 'circuit')
  assert.ok(deck.slides.length > 3 && deck.slides.length <= 6)
  assert.match(deck.subtitle, /the answer/)
  // The question of a purpose in the words of a person is the purpose.
  assert.deepEqual(planDeck(bank, { about: 'where can we SAVE money' }), planDeck(bank, { about: 'save' }))
  const help = (error) =>
    error.code === 'no-answer' && purposes.every((p) => error.message.includes(p.id + ' ('))
  for (const about of ['xyzzy plugh', '', '  ', '?']) assert.throws(() => planDeck(bank, { about }), help)
})

test('a plan stops before each picture, and tells how far it is', () => {
  const steps = planDeckSteps(createAtlas(json('retail-bank')), { about: 'stop' })
  const seen = []
  let step = steps.next()
  for (; !step.done; step = steps.next()) seen.push(step.value)
  assert.deepEqual(step.value, planDeck(bank, { about: 'stop' }))
  assert.ok(seen.length >= step.value.slides.length)
  assert.equal(seen[0].slides.length, 0)
  for (const s of seen) assert.ok(s.of > s.slides.length && /\?$/.test(s.next))
})

test('the plan of a large model is fast', () => {
  planDeck(bank, { about: 'invest' })
  const model = json('universal-bank')
  // These three have the pictures that take the longest.
  const times = ['invest', 'stop', 'changed'].map((about) => {
    const atlas = createAtlas(model)
    const start = performance.now()
    planDeck(atlas, { about })
    return performance.now() - start
  })
  // Other tests use the same computer at the same time, so the limit here is twice the promise.
  assert.ok(Math.max(...times) < 4000, times.map(Math.round).join(', '))
})

test('a review finds exactly the slides that the new data changes', () => {
  const next = changed('retail-bank', (n, above) => {
    if (above[0]?.id === 'technology-data' && n.spend) n.spend *= 2
    if (n.name === 'Know your customer') n.maturity = 4.5
  })
  let news = 0
  for (const { id: about } of purposes) {
    const deck = planDeck(bank, { about })
    const reviews = reviewDeck(deck, next)
    deck.slides.forEach((slide, i) => {
      const { state, now, because } = reviews[i]
      const still = said(slide, next).includes(slide.headline)
      assert.equal(state, still ? 'same' : 'changed', `${about}: ${slide.headline}`)
      if (still) return
      news++
      assert.ok(said(slide, next).includes(now.text))
      assert.match(because, /^[^a-z].*\.$/)
    })
    const fresh = refreshDeck(deck, next, reviews)
    assert.deepEqual([...new Set(reviewDeck(fresh, next).map((r) => r.state))], ['same'], about)
    assert.equal(new Set(fresh.slides.map((s) => s.headline)).size, fresh.slides.length)
    assert.deepEqual(
      fresh.slides.map(({ headline: _, nth: __, names: ___, ...s }) => s),
      deck.slides.map(({ headline: _, nth: __, names: ___, ...s }) => s),
    )
  }
  assert.ok(news > 2)
})

test('the new number is the number of the plain model', () => {
  const share = (input) => {
    let part = 0
    let total = 0
    visit(structuredClone(input), (n, above) => {
      if (n.children?.length) return
      total += n.spend
      if (above[0]?.id === 'technology-data') part += n.spend
    })
    return Math.round((100 * part) / total) + '%'
  }
  const double = (n, above) => above[0]?.id === 'technology-data' && n.spend && (n.spend *= 2)
  const [before, after] = [
    share(inputs['retail-bank']),
    share(visit(structuredClone(inputs['retail-bank']), double)),
  ]
  assert.notEqual(before, after)
  const deck = planDeck(bank, { about: 'invest' })
  const at = deck.slides.findIndex((s) => s.view === 'mobile')
  assert.ok(deck.slides[at].headline.includes(before), deck.slides[at].headline)
  const review = reviewDeck(deck, changed('retail-bank', double))[at]
  assert.equal(review.state, 'changed')
  assert.ok(review.now.text.includes(after))
  assert.ok(review.because.includes(before) && review.because.includes(after), review.because)
})

test('a review tells each name that is new behind a headline, also when the sentence does not have it', () => {
  const deck = planDeck(bank, { about: 'invest' })
  const at = deck.slides.findIndex((s) => s.view === 'orchard')
  const { headline, names } = deck.slides[at]
  const hidden = names.filter((n) => !headline.includes(n.split(' ')[0]))
  assert.ok(names.length > 3 && hidden.length > 1, headline)
  // The first two that the sentence does not name have no gap now.
  const gone = hidden.slice(0, 2)
  const next = changed('retail-bank', (n) => {
    if (gone.includes(n.name)) n.maturity = n.target
  })
  const reviews = reviewDeck(deck, next)
  const fresh = refreshDeck(deck, next, reviews).slides[at]
  const come = fresh.names.filter((n) => !names.includes(n))
  assert.ok(come.length > 0)
  for (const n of [...gone, ...come])
    assert.ok(reviews[at].because.includes(n), `${n}: ${reviews[at].because}`)
  assert.match(reviews[at].because, /new among the \d+ behind this headline\. .* not among them now\.$/)
  // The same sentence with other names behind it is news too.
  const old = { ...deck.slides[at], names: [...names.slice(1), 'Old work'] }
  const [same] = reviewDeck({ ...deck, slides: [old] }, bank)
  assert.equal(same.state, 'same')
  assert.equal(
    same.because,
    `${names[0]} is new among the ${names.length} behind this headline. Old work is not among them now.`,
  )
  const [taken] = refreshDeck({ ...deck, slides: [old] }, bank, [same]).slides
  assert.deepEqual(taken.names, names)
  // A deck of an earlier version has no names.
  const { names: _, ...bare } = deck.slides[at]
  assert.equal(reviewDeck({ ...deck, slides: [bare] }, bank)[0].because, undefined)
})

test('a slide that has lost its data is gone, with the reason', () => {
  const deck = planDeck(bank, { about: 'stop' })
  const input = structuredClone(inputs['retail-bank'])
  input.links = []
  const reviews = reviewDeck(deck, createAtlas(input))
  for (const [i, slide] of deck.slides.entries()) {
    const needs = viewOf(slide.view).channels.some((c) => c.kind === 'links' && !c.optional)
    assert.equal(reviews[i].state === 'gone', needs, slide.view)
  }
  const one = (slide) =>
    reviewDeck({ version: 1, title: 'x', slides: [{ id: 'x', headline: 'x', ...slide }] }, bank)[0]
  for (const [slide, reason] of [
    [{ view: 'nothing' }, /no view has the id nothing/i],
    [{ view: 'map', focus: 'nowhere' }, /nowhere is not in the model/],
    [{ view: 'outage', params: { capability: 'nowhere' } }, /nowhere is not in the model/],
    [{ view: 'score', params: { journey: 'nowhere' } }, /Journey has no nowhere/],
    [{ view: 'map', params: { journey: 'nowhere' } }, /journey is not in this picture/],
    [{ view: 'territory', encode: { size: 'nowhere' } }, /no attribute with the name nowhere/],
  ]) {
    const review = one(slide)
    assert.equal(review.state, 'gone', JSON.stringify(slide))
    assert.match(review.because, reason)
    assert.match(review.because, /\.$/)
  }
})

test('CapViz checks the headline of a person, and does not change it', () => {
  const deck = planDeck(bank, { about: 'invest' })
  const at = deck.slides.findIndex((s) => s.view === 'mobile')
  const mine = 'Technology and data gets 28% of the yearly spend'
  const slides = deck.slides.map((s, i) => (i === at ? { ...s, own: true, headline: mine } : s))
  const next = changed(
    'retail-bank',
    (n, above) => above[0]?.id === 'technology-data' && n.spend && (n.spend *= 2),
  )
  const own = copy({ ...deck, slides })
  for (const atlas of [bank, next]) {
    // The checker is another part. The review must agree with it, in each of its versions.
    const { verdict } = checkHeadline(mine, picture(slides[at], atlas))
    const review = reviewDeck(own, atlas)[at]
    assert.equal(review.state, verdict === 'false' ? 'false' : 'same')
    assert.equal(review.checked.verdict, verdict)
    assert.ok(verdict !== 'false' || review.because)
    assert.equal(refreshDeck(own, atlas).slides[at].headline, mine)
    if (atlas === bank) assert.notEqual(verdict, 'false')
  }
})

test('the slides have the headline, the level, the findings and the notes', async () => {
  const atlas = atlases.get('universal-bank')
  const deck = planDeck(atlas, { about: 'invest' })
  deck.slides[0] = { ...deck.slides[0], notes: 'Say hello first.', texts: ['My own sentence.'] }
  const { cover, slides, gone } = await deckScenes(deck, atlas)
  assert.deepEqual([cover.title, cover.subtitle, gone], [deck.title, deck.subtitle, []])
  const [first, ...rest] = slides
  assert.deepEqual(
    first.points.map((p) => [p.text, p.to]),
    deck.slides.map((s) => [s.headline, s.id]),
  )
  assert.deepEqual(
    rest.map((s) => [s.id, s.title]),
    deck.slides.map((s) => [s.id, s.headline]),
  )
  for (const s of rest) {
    assert.ok(s.label.startsWith(s.scene.view.question))
    const { level } = s.scene.atlas.options
    assert.equal(s.label.includes(`Level ${level} of 5`), level !== undefined)
    assert.ok(!s.findings.some((f) => f.replace(/\.$/, '') === s.title))
    assert.ok(!s.findings.some((f) => /Zoom in/.test(f)))
    assert.ok(
      s.notes.indexOf('Where the number comes from: ') < s.notes.indexOf('How to read the picture: '),
    )
    // The drawing has the shape of one of the two places: beside the sentences, or above them.
    const shape = s.scene.width / s.scene.height
    const near = (place) => Math.abs(shape - place.width / place.height) < 0.02
    assert.ok(near(slideSize) || near(slideSize.wide), `${s.scene.view.id} ${shape}`)
  }
  assert.deepEqual(rest[0].findings, ['My own sentence.'])
  assert.match(rest[0].notes, /^Say hello first\.\nWhere the number comes from: /)
  assert.equal(
    (await deckScenes(deck, atlas, { cover: false, summary: false })).slides.length,
    deck.slides.length,
  )
})

test('a file never has an old headline of CapViz, and leaves out a slide without data', async () => {
  const deck = planDeck(bank, { about: 'stop' })
  const input = structuredClone(inputs['retail-bank'])
  input.links = []
  const next = createAtlas(input)
  const { slides, gone } = await deckScenes(deck, next)
  const states = reviewDeck(deck, next).map((r) => r.state)
  assert.ok(states.includes('gone'))
  assert.equal(gone.length, states.filter((s) => s === 'gone').length)
  const ids = new Set(slides.map((s) => s.id))
  for (const s of slides.filter((s) => s.points)) for (const p of s.points) assert.ok(ids.has(p.to))
  const more = changed('retail-bank', (n) => n.spend && (n.spend = 1))
  const invest = planDeck(bank, { about: 'invest' })
  const views = (await deckScenes(invest, more)).slides.filter((s) => s.scene)
  for (const s of views) assert.ok(headlines(s.scene).some((h) => h.text === s.title))
  assert.ok(views.some((s, i) => s.title !== invest.slides[i].headline))
})

test('the file has one slide for each picture, and the notes', async () => {
  const deck = planDeck(bank, { about: 'save' })
  const seen = []
  const date = new Date('2026-12-01T00:00:00Z')
  const read = async (options) => {
    const zip = readZip(await deckBytes(deck, bank, { date, ...options }))
    const names = [...zip.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    return {
      zip,
      names,
      xml: (n) =>
        zip
          .get(n)
          .read()
          .then((b) => new TextDecoder().decode(b)),
    }
  }
  const plain = await read({ summary: false, onProgress: (done, total) => seen.push(done / total) })
  assert.equal(plain.names.length, deck.slides.length + 1)
  const notes = await plain.xml('ppt/notesSlides/notesSlide2.xml')
  assert.match(notes, /Where the number comes from: /)
  assert.deepEqual(
    seen,
    [...seen].sort((a, b) => a - b),
  )
  assert.ok(seen[0] === 0 && seen.at(-1) === 1)
  // The slide with sentences only is a different part of CapViz.
  const texts = await toPptxBytes([{ title: 'A', points: [{ text: 'B' }] }], { date }).then(
    () => true,
    () => false,
  )
  if (!texts) return
  const { names, xml } = await read({})
  assert.equal(names.length, deck.slides.length + 2)
  const page = await xml('ppt/slides/slide2.xml')
  for (const s of deck.slides) assert.ok(page.includes(s.headline.split(':')[0].replaceAll('&', '&amp;')))
  assert.equal((page.match(/hlinksldjump/g) ?? []).length >= deck.slides.length, true)
})

test('a board can read each name and each number on the slides of the stories', async () => {
  for (const name of ['retail-bank', 'universal-bank']) {
    const atlas = atlases.get(name)
    const known = new Set(atlas.full.nodes.flatMap((n) => [n.name, n.short]))
    for (const { id } of purposesFor(atlas)) {
      const deck = planDeck(atlas, { about: id })
      const plain = { date: new Date(0), cover: false, summary: false }
      const zip = readZip(await deckBytes(deck, atlas, plain))
      for (const [i, { view }] of deck.slides.entries()) {
        const xml = new TextDecoder().decode(await zip.get(`ppt/slides/slide${i + 1}.xml`).read())
        for (const [shape] of xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)) {
          const text = [...shape.matchAll(/<a:t>([^<]*)/g)].map((m) => m[1]).join(' ')
          const sizes = [...shape.matchAll(/<a:rPr[^>]* sz="(\d+)"/g)].map((m) => Number(m[1]) / 100)
          if (!text.trim() || !sizes.length) continue
          // The wall around the stadium has each word of a domain as a text of its own, bold and a little smaller.
          const name = known.has(text) && view !== 'stadium'
          const least = name ? 9.9 : /\p{L}{2}/u.test(text) ? 8.9 : 8.3
          assert.ok(Math.min(...sizes) >= least, `${id}, ${view}: ${text} has ${Math.min(...sizes)} pt`)
        }
      }
    }
  }
})

test('the marks of a filter and of a sentence are in the slide, its picture and the review', async () => {
  const sentence = picture({ view: 'relief', detail: 'all' }, bank).findings[1]
  assert.ok(sentence.nodes.length > 1)
  const deck = {
    version: 1,
    title: 'Marks',
    slides: [
      { id: 'filter', view: 'map', headline: '', where: 'maturity < 2', only: false },
      { id: 'sentence', view: 'relief', headline: '', finding: 2 },
    ],
  }
  const { slides } = await deckScenes(deck, bank, { cover: false, summary: false })
  const pink = (text) => text.split(/#?D6006C/i).length - 1
  assert.match(slides[0].title, /^3 of 87 capabilities fit: maturity below 2$/)
  // The slide shows a higher level, and its title is the sentence that the person selected on the screen.
  assert.equal(slides[1].scene.atlas.options.level, 2)
  assert.equal(slides[1].title + '.', sentence.text)
  for (const s of slides) assert.ok(pink(toSvg(s.scene)) >= 3, s.id)
  const drawings = []
  const png = (svg) => (drawings.push(svg), new Uint8Array([137, 80, 78, 71]))
  const plain = { date: new Date(0), cover: false, summary: false }
  await deckBytes(deck, bank, { ...plain, picture: 'svg', png })
  assert.equal(drawings.length, 2)
  for (const svg of drawings) assert.ok(pink(svg) >= 3)
  const zip = readZip(await deckBytes(deck, bank, plain))
  for (const n of [1, 2]) {
    const xml = new TextDecoder().decode(await zip.get(`ppt/slides/slide${n}.xml`).read())
    assert.ok(pink(xml) >= 3, `slide ${n}`)
    // The number of capabilities inside a marked group is large enough.
    const counts = [...xml.matchAll(/sz="(\d+)" b="1"[^>]*>(?:(?!<a:t>).)*<a:t>1<\/a:t>/g)]
    assert.ok(counts.length >= 3 && counts.every((m) => Number(m[1]) >= 990), `slide ${n}`)
  }
  const same = reviewDeck(deck, bank)
  assert.deepEqual(
    same.map((r) => r.now.text),
    slides.map((s) => s.title),
  )
  const saved = { ...deck, slides: deck.slides.map((s, i) => ({ ...s, headline: slides[i].title })) }
  assert.deepEqual(
    reviewDeck(saved, bank).map((r) => r.state),
    ['same', 'same'],
  )
  const [marked] = sentence.nodes
  const next = changed('retail-bank', (n) => n.id === marked && Object.assign(n, { maturity: 5 }))
  const [, review] = reviewDeck(saved, next)
  assert.equal(review.state, 'changed')
  assert.ok(!review.now.nodes.includes(marked))
})

test('a deck goes into the template of a company', async () => {
  const template = new Uint8Array(readFileSync(new URL('files/templates/company.potx', import.meta.url)))
  const deck = planDeck(bank, { about: 'invest' })
  const { cover, slides } = await deckScenes(deck, bank, { template })
  assert.equal(cover.title, 'Where should we invest?')
  const scenes = slides.flatMap((s) => s.scene ?? [])
  assert.equal(cover.blocks[0].color.toUpperCase(), '#00395D')
  assert.ok(toSvg(scenes[0]).toUpperCase().includes('#0089C4'))
  // The picture is as wide and as high as its place in the template, and not as the one of CapViz.
  assert.notEqual(scenes[0].height, slideSize.height)
  const zip = readZip(await deckBytes(deck, bank, { template }))
  assert.equal([...zip.keys()].filter((n) => /^ppt\/slides\/[^/]+$/.test(n)).length, 8)
  assert.ok(zip.has('ppt/media/logo-1.PNG'))
})

test('a deck for the smaller place of a company has only pictures that a board can read there', async () => {
  const template = new Uint8Array(readFileSync(new URL('files/templates/company.potx', import.meta.url)))
  const { picture: paper } = await templateLook(template)
  for (const name of ['retail-bank', 'universal-bank']) {
    const atlas = atlases.get(name)
    for (const { id } of purposesFor(atlas).slice(0, 4)) {
      const { slides } = planDeck(atlas, { about: id, paper })
      assert.ok(slides.length >= 3, `${name}, ${id}: ${slides.length} slides`)
      for (const slide of slides) {
        const drawn = pictureOf(atlas, slide, paper)
        assert.equal(drawn.hard, false, `${name}, ${id}: ${slide.view}`)
        // The picture has the level of its headline.
        assert.equal(drawn.scene.atlas.options.level ?? 'all', slide.detail)
      }
    }
  }
})

test('two sentences with one fact are the same news', () => {
  const headline = (text, nodes = []) => ({ text, nodes, proof: { how: '', columns: [], rows: [] } })
  const same = (a, b, x, y) => repeats(headline(a, x), headline(b, y), bank)
  assert.ok(same('The model has 87 capabilities in 8 domains', '8 domains have 87 capabilities'))
  assert.ok(
    same(
      'Technology and data gets 28% of the spend for 17% of the importance',
      'Technology and data is the largest domain, with 28% of the spend',
    ),
  )
  assert.ok(!same('19 of 87 capabilities take 51% of the money', '11 of 87 capabilities are at the target'))
  assert.ok(!same('Payments waits for 3 programmes', 'Payments has 3 owners'))
  assert.ok(!same('28% of the spend is weak', '28% of the owners are new'))
})

test('a new headline finds its old one, and tells the difference', () => {
  const input = [
    { id: '1', name: 'Tier 1', maturity: 1 },
    { id: '2', name: 'Data', maturity: 2 },
    { id: '3', name: 'Data and risk, group 7', maturity: 3 },
  ]
  const atlas = createAtlas(input)
  const pattern = patternOf('Data and risk, group 7 is weaker than Tier 1: 1.5 of 1,200, or -3.2%', atlas)
  assert.deepEqual(pattern.names, ['Data and risk, group 7', 'Tier 1'])
  assert.deepEqual(pattern.numbers, ['1.5', '1,200', '-3.2%'])
  assert.equal(
    difference('Tier 1 gets 28% of the money', 'Tier 1 gets 30% of the money', atlas),
    'It was 28%, and now it is 30%.',
  )
  assert.equal(
    difference('Tier 1 is the weakest, at 2', 'Data is the weakest, at 3', atlas),
    'It was Tier 1 and 2, and now it is Data and 3.',
  )
  assert.equal(
    difference('Start with Tier 1 and Data', 'Start with Tier 1 and Data and risk, group 7', atlas),
    'Data and risk, group 7 is new in it. Data is not in it now.',
  )
  // A small number can be a word, and a word is also a number.
  assert.equal(
    difference(
      '76 of 87 are below 4, and four are 2.5 below',
      '65 of 87 are below 4, and two are 2.5 below',
      atlas,
    ),
    'It was 76 and four, and now it is 65 and two.',
  )
  // Two sentences about different things have no numbers to compare, so the old one stands there completely.
  assert.equal(
    difference(
      'Improve Tier 1 first: 55 others wait for it',
      'Improve 14 capabilities together first: 15 others wait for them',
      atlas,
    ),
    'The data says it in another way now. Before, it was: Improve Tier 1 first: 55 others wait for it.',
  )
  const list = ['The mean is 3', 'Data takes 12% of the money', 'Tier 1 takes 40% of the money'].map(
    (text) => ({
      text,
    }),
  )
  assert.equal(successor('Data takes 11% of the money', list, atlas), list[1])
  assert.equal(successor('Data takes 11% of the money', list, atlas, 2), list[2])
  assert.equal(successor('Nobody owns the river', list, atlas), undefined)
})

test('a slide that a person adds does not take the place of the answer of the deck', () => {
  const added = { ...planDeck(bank, { about: 'How many old systems do we have?' }).slides[0], id: 'added' }
  for (const about of ['invest', 'Which systems lose support in 2027?']) {
    const deck = planDeck(bank, { about })
    const answer = deckAnswer(deck, bank)
    if (about === 'invest') assert.match(answer, /^Invest first in /)
    assert.equal(deckAnswer({ ...deck, slides: [...deck.slides, added] }, bank), answer)
    assert.equal(deckAnswer({ ...deck, slides: [added, ...deck.slides] }, bank), answer)
  }
})

test('a person hears about new data behind own words', () => {
  const list = headlines(draw(bank, 'territory'))
  assert.equal(newsOf(list[0].text, list, bank), undefined)
  const old = list[0].text.replace(/\d+%/, '11%')
  assert.match(newsOf(old, list, bank), /11%/)
})
