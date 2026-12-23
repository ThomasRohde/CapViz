import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createAtlas, views as library } from '../dist/capviz.js'
import { filmLines, parts } from '../site/voice/build.mjs'
import { cast, film, story, views } from '../site/voice/script.mjs'

const book = JSON.parse(readFileSync('site/voice/voice.json'))
const atlas = createAtlas(JSON.parse(readFileSync('models/retail-bank.json')))
const value = (key, node) => atlas.number(atlas.measures.get(key), node)
const sum = (list) => list.reduce((a, v) => a + v, 0)

// What the voice says, from the model itself.
function after(hours) {
  const reached = new Map([['payment-processing', 0]])
  const open = ['payment-processing']
  while (open.length) {
    open.sort((a, b) => reached.get(a) - reached.get(b))
    const at = open.shift()
    for (const link of atlas.links) {
      const time = reached.get(at) + (link.delay ?? 1)
      if (link.from.id !== at || time >= (reached.get(link.to.id) ?? Infinity)) continue
      reached.set(link.to.id, time)
      open.push(link.to.id)
    }
  }
  return [...reached.values()].filter((t) => t > 0 && t <= hours).length
}
const mean = (key) => sum(atlas.leaves.map((l) => value(key, l))) / atlas.leaves.length
const spend = (list) => sum(list.map((l) => value('spend', l)))
const domains = Map.groupBy(atlas.leaves, (l) => {
  while (l.parent?.parent) l = l.parent
  return (l.parent ?? l).name
})
const facts = {
  capabilities: () => atlas.leaves.length,
  spend: () => Math.round(spend(atlas.leaves)),
  techSpend: () => Math.round(Math.max(...[...domains.values()].map(spend))),
  now: () => mean('maturity').toFixed(1),
  target: () => Number(mean('target').toFixed(1)),
  'shock:1': () => after(1),
  'shock:24': () => after(24),
  'shock:168': () => after(168),
  'fog:0': () => atlas.leaves.filter((l) => 12 - value('assessed', l) > 0).length,
}
const words = {
  'Eighty-seven': 87,
  'one hundred and seven': 107,
  'three hundred and eighty-eight': 388,
  'two point eight': '2.8',
  four: 4,
  'one capability': 1,
  twelve: 12,
  thirty: 30,
  'sixty-eight': 68,
}

test('each number that the voice says is the number of the model', () => {
  const said = [
    ...story.flatMap((s) => s.lines.map(([, text, more]) => [text, more])),
    ...film.map((l) => l.slice(3)),
  ]
  for (const [text, more] of said) {
    for (const [word, fact] of Object.entries(more?.facts ?? {})) {
      assert.ok(text.includes(word), text)
      if (fact === 'techShare')
        assert.ok(facts.techSpend() / facts.spend() > 0.25 && facts.techSpend() / facts.spend() < 1 / 3)
      else assert.equal(facts[fact](), words[word], text)
    }
    assert.doesNotMatch(text, /\d/, 'Write a number as words, so that each voice says it the same way')
  }
})

test('a view has a person who asks and an answer without the numbers of a sample', () => {
  const known = new Set(library.map((v) => v.id))
  for (const [id, [who, answer]] of Object.entries(views)) {
    assert.ok(known.has(id), id)
    assert.ok(cast[who] && who !== 'narrator', id)
    assert.ok(answer.split(' ').length <= 50 && !/\d/.test(answer), id)
  }
})

test('the captions are the script, in order, and inside the recording', () => {
  assert.deepEqual(
    Object.keys(book),
    parts.map((p) => p.id),
    'Run node site/voice/build.mjs',
  )
  for (const { id, lines } of parts) {
    const { file, seconds, lines: said } = book[id]
    assert.ok(existsSync('site/voice/' + file), file)
    assert.equal(said.map((l) => l.text).join(' '), lines.map((l) => l.text).join(' '), id)
    let end = 0
    for (const l of said) {
      assert.ok(l.from >= end && l.to > l.from && l.to <= seconds, id + ': ' + l.text)
      end = l.to
    }
  }
  const files = readdirSync('site/voice').filter((f) => f.endsWith('.mp3'))
  assert.equal(files.length, parts.length)
})

test('the film has one voice at a time, and its captions have each word', () => {
  for (const [i, l] of filmLines.entries())
    assert.ok(l.end > l.at && l.at >= (filmLines[i - 1]?.end ?? 0), l.text)
  const captions = readFileSync('site/media/capviz-film.vtt', 'utf8')
    .split('\n')
    .filter((l) => l && !/-->|^WEBVTT|^\[/.test(l))
    .map((l) => l.replace(/^<v [^>]+>/, ''))
  assert.equal(captions.join(' '), filmLines.map((l) => l.text).join(' '))
})
