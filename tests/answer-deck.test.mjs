import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  checkHeadline,
  deckBytes,
  deckScenes,
  doubts,
  headlines,
  planDeck,
  planDeckSteps,
  purposes,
  refreshDeck,
  reviewDeck,
} from '../dist/answers.js'
import { createAtlas, draw, slideSize, support, toPptxBytes, viewOf } from '../dist/capviz.js'
import { difference, patternOf, repeats, successor } from '../dist/answer/deck-same.js'
import { readZip } from '../dist/office/zip.js'
import { airline, json, tiny } from './samples.mjs'

const all = [
  'retail-bank',
  'universal-bank',
  'city-hospital',
  'electricity-grid',
  'insurer',
  'manufacturer',
  'online-retailer',
  'telecom-operator',
  'university',
  'small-city',
]
const inputs = { ...Object.fromEntries(all.map((n) => [n, json(n)])), airline: airline(), tiny }
const atlases = new Map(Object.entries(inputs).map(([n, input]) => [n, createAtlas(input)]))
const bank = atlases.get('retail-bank')
const copy = (v) => JSON.parse(JSON.stringify(v))

/** Draw a slide without any code of the deck. */
const picture = (slide, atlas) => {
  const { view, params, focus, detail, encode } = slide
  return draw(atlas, view, { ...slideSize, params, focus, detail, encode })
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

/** The numbers of a sentence, without the names. This is a different way than the code of the deck. */
const numbersOf = (text, atlas) => {
  let rest = text
  const names = atlas.full.nodes.map((n) => n.name)
  for (const set of atlas.full.sets.values()) names.push(...set.items.map((i) => i.name))
  for (const n of names.sort((a, b) => b.length - a.length)) rest = rest.split(n).join('*')
  return [...new Set(rest.match(/\d[\d,.]*\d%?|\d%?/g) ?? [])].sort()
}

test('the purposes are questions, and each one says for whom it is', () => {
  assert.ok(purposes.length >= 6 && purposes.length <= 8)
  assert.equal(new Set(purposes.map((p) => p.id)).size, purposes.length)
  for (const p of purposes) {
    assert.match(p.title, /^[A-Z].*\?$/)
    assert.match(p.about, /^For .*\.$/)
  }
})

for (const [name, atlas] of atlases)
  test(`each purpose gives a deck: ${name}`, () => {
    for (const { id: about } of purposes) {
      const where = `${name}, ${about}`
      const deck = planDeck(atlas, { about })
      assert.equal(deck.version, 1)
      assert.ok(deck.title && deck.subtitle, where)
      assert.ok(deck.slides.length >= 1 && deck.slides.length <= 6, where)
      assert.equal(new Set(deck.slides.map((s) => s.id)).size, deck.slides.length, where)
      const texts = deck.slides.map((s) => s.headline)
      assert.equal(new Set(texts).size, texts.length, where + ' repeats a headline')
      const numbers = texts.map((t) => numbersOf(t, atlas)).filter((n) => n.length > 1)
      assert.equal(
        new Set(numbers.map(String)).size,
        numbers.length,
        `${where} has the same numbers two times:\n${texts.join('\n')}`,
      )
      for (const slide of deck.slides) {
        const scene = picture(slide, atlas)
        assert.ok(
          headlines(scene).some((h) => h.text === slide.headline) || deck.slides.length === 1,
          where,
        )
        assert.ok(support(scene.atlas, scene.view, slide.encode).ready, where)
        assert.deepEqual(doubts(scene.atlas, scene.view, scene.support), [], where)
      }
      assert.deepEqual(copy(deck), deck, where + ' is not plain JSON')
      const reviews = reviewDeck(copy(deck), atlas)
      assert.deepEqual(
        reviews.map((r) => [r.id, r.state]),
        deck.slides.map((s) => [s.id, 'same']),
        where,
      )
      assert.deepEqual(refreshDeck(deck, atlas), deck, where)
    }
  })

test('the same model and question give the same deck', () => {
  for (const { id: about } of purposes)
    assert.deepEqual(planDeck(createAtlas(json('retail-bank')), { about }), planDeck(bank, { about }))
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
  const times = purposes.map(({ id: about }) => {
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
      fresh.slides.map(({ headline: _, nth: __, ...s }) => s),
      deck.slides.map(({ headline: _, nth: __, ...s }) => s),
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
    assert.deepEqual([s.scene.width, s.scene.height], [slideSize.width, slideSize.height])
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
  const list = ['The mean is 3', 'Data takes 12% of the money', 'Tier 1 takes 40% of the money'].map(
    (text) => ({
      text,
    }),
  )
  assert.equal(successor('Data takes 11% of the money', list, atlas), list[1])
  assert.equal(successor('Data takes 11% of the money', list, atlas, 2), list[2])
  assert.equal(successor('Nobody owns the river', list, atlas), undefined)
})
