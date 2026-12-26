import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { doubts, headlines, planDeck, purposes, refreshDeck, reviewDeck } from '../dist/answers.js'
import { createAtlas, drawSlide, support } from '../dist/capviz.js'
import { airline, json, tiny } from './samples.mjs'

// A deck for each purpose and each model draws some hundreds of pictures. Each model has its own thread, so that all
// of them together take seconds, and not a minute.

const models = [
  'universal-bank',
  'retail-bank',
  'manufacturer',
  'telecom-operator',
  'university',
  'electricity-grid',
  'city-hospital',
  'insurer',
  'online-retailer',
  'small-city',
  'airline',
  'tiny',
]
const inputOf = (name) => (name === 'airline' ? airline() : name === 'tiny' ? tiny : json(name))
const copy = (v) => JSON.parse(JSON.stringify(v))

const pictures = new Map()
/** Draw a slide without any code of the deck. Many decks have the same picture, so it stays for the next one. */
const picture = (slide, atlas) => {
  const { view, params, focus, detail, encode } = slide
  const key = JSON.stringify([view, params, focus, detail, encode])
  if (!pictures.has(key)) pictures.set(key, drawSlide(atlas, view, { params, focus, detail, encode }))
  return pictures.get(key)
}

/** The numbers of a sentence, without the names. This is a different way than the code of the deck. */
const numbersOf = (text, atlas) => {
  let rest = text
  const names = atlas.full.nodes.map((n) => n.name)
  for (const set of atlas.full.sets.values()) names.push(...set.items.map((i) => i.name))
  for (const n of names.sort((a, b) => b.length - a.length)) rest = rest.split(n).join('*')
  return [...new Set(rest.match(/\d[\d,.]*\d%?|\d%?/g) ?? [])].sort()
}

/** The views that end in something that a board can decide: what to improve, to stop, to plan or to cut. */
const action = [
  'orchard',
  'ascent',
  'autumn',
  'clockwork',
  'chains',
  'eyes',
  'arrivals',
  'ladders',
  'bedrock',
]

function check(name) {
  const atlas = createAtlas(inputOf(name))
  let long = 0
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
    // A deck that answers its question ends with what to do. A deck about what we have has no such end.
    const answers = !/cannot answer/.test(deck.subtitle)
    if (answers && deck.slides.length > 4 && !['what', 'domain'].includes(about)) {
      long++
      assert.ok(action.includes(deck.slides.at(-1).view), `${where} ends with ${texts.at(-1)}`)
    }
    for (const slide of deck.slides) {
      const scene = picture(slide, atlas)
      assert.ok(headlines(scene).some((h) => h.text === slide.headline) || deck.slides.length === 1, where)
      assert.ok(support(scene.atlas, scene.view, slide.encode).ready, where)
      // The story chose other data for this view, such as the goals in place of the units.
      const care = doubts(scene.atlas, scene.view, scene.support).filter(
        (d) => !slide.encode || !/its question is about/.test(d),
      )
      assert.deepEqual(care, [], where)
    }
    assert.deepEqual(copy(deck), deck, where + ' is not plain JSON')
    const reviews = reviewDeck(copy(deck), atlas)
    assert.deepEqual(
      reviews.map((r) => [r.id, r.state]),
      deck.slides.map((s) => [s.id, 'same']),
      where,
    )
    assert.deepEqual(refreshDeck(deck, atlas, reviews), deck, where)
  }
  return long
}

/** Run the check in a thread. The message is the fault, or the number of decks with an action at the end. */
const inThread = (name) =>
  new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: name })
    worker.once('message', ({ fault, long }) => (fault ? fail(new Error(fault)) : done(long)))
    worker.once('error', fail)
  })

if (isMainThread)
  test('each purpose gives a deck, for each model', { concurrency: 4 }, async (t) => {
    const long = new Map()
    await Promise.all(models.map((name) => t.test(name, async () => long.set(name, await inThread(name)))))
    assert.ok(long.get('retail-bank') >= 6)
    assert.ok(long.get('universal-bank') >= 6)
  })
else
  try {
    parentPort.postMessage({ long: check(workerData) })
  } catch (error) {
    parentPort.postMessage({ fault: error.stack })
  }
