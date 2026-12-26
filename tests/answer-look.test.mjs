// The title that a person wrote last month, and the number of CapViz that is different now.
import assert from 'node:assert/strict'
import test from 'node:test'
import { deckScenes, headlines, refreshDeck, reviewDeck } from '../dist/answers.js'
import { createAtlas, draw } from '../dist/capviz.js'

/** Three of the four are below their target. With `closed`, Load is at its target, so two are. */
const harbour = (closed = false) =>
  createAtlas({
    name: 'Harbour',
    measures: {
      maturity: { type: 'number', role: 'maturity', domain: [1, 5] },
      target: { type: 'number', role: 'target', domain: [1, 5] },
    },
    roots: [
      {
        id: 'sell',
        name: 'Sell',
        children: [
          { id: 'quotes', name: 'Quotes', maturity: 2, target: 4 },
          { id: 'orders', name: 'Orders', maturity: 3, target: 3 },
        ],
      },
      {
        id: 'ship',
        name: 'Ship',
        children: [
          { id: 'load', name: 'Load', maturity: closed ? 4 : 1, target: 4 },
          { id: 'sail', name: 'Sail', maturity: 2, target: 3 },
        ],
      },
    ],
  })
const [first] = headlines(draw(harbour(), 'iris'))
const deck = (slide) => ({
  version: 1,
  title: 'Board',
  slides: [{ id: 'a', view: 'iris', headline: 'We must act now', own: true, ...slide }],
})

test('the deck keeps the headline that CapViz had at the time of an own title', () => {
  assert.match(first.text, /3 of (the )?4/)
  const [slide] = refreshDeck(deck(), harbour()).slides
  assert.equal(slide.headline, 'We must act now')
  assert.equal(slide.said, first.text)
  // The next data does not change it, because the person did not write a new title.
  assert.equal(refreshDeck(deck({ said: slide.said }), harbour(true)).slides[0].said, first.text)
})

test('an own title gets a mark when CapViz has a different number now', async () => {
  const kept = deck({ said: first.text })
  const [same] = reviewDeck(kept, harbour())
  assert.equal(same.state, 'same')
  const [review] = reviewDeck(kept, harbour(true))
  assert.equal(review.checked.verdict, 'unknown')
  assert.equal(review.state, 'look')
  assert.match(review.because, /^Look: /)
  assert.match(review.because, /3.*2/)
  const { slides } = await deckScenes(kept, harbour(true), { cover: false, summary: false })
  assert.equal(slides[0].title, 'We must act now')
  assert.ok(JSON.stringify(slides[0].notes).includes(review.because.slice(0, 40)), slides[0].notes)
  // Without the headline of that time, CapViz cannot tell a difference.
  assert.equal(reviewDeck(deck(), harbour(true))[0].state, 'same')
})

test('one number that moved is told with both values', () => {
  const atlas = harbour()
  const review = reviewDeck(deck({ said: first.text.replace('3', '4') }), atlas)[0]
  assert.equal(review.because, 'Look: the number of CapViz for this picture was 4 and is 3 now.')
})
