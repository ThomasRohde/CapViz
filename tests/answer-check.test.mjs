import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Atlas, draw, views } from '../dist/capviz.js'
import { checkHeadline, headlines } from '../dist/answers.js'
import { namesOf, otherName, otherNumber, random } from './answer-check-changes.mjs'
import { made } from './answer-check-made.mjs'
import { later, modelOf, sentences, small } from './answer-check-sentences.mjs'

// The check of a headline. The worst fault is `true` for a false sentence. The second worst is `false` for a true one.
// The truth comes from the plain JSON, and from sentences that CapViz makes and this test changes.

const viewOf = new Map(views.map((v) => [v.id, v]))
const samples = [
  ...['retail-bank', 'city-hospital', 'electricity-grid', 'insurer', 'manufacturer'],
  ...['online-retailer', 'telecom-operator', 'university', 'small-city', 'universal-bank'],
]
const atlases = new Map()
const atlasOf = (name) => {
  if (!atlases.has(name)) atlases.set(name, new Atlas(modelOf(name)))
  return atlases.get(name)
}
const pictures = new Map()
/** The picture of a view, or undefined when the model does not have its data. */
function picture(name, view, options) {
  const key = name + view + JSON.stringify(options ?? '')
  if (!pictures.has(key)) {
    let scene
    try {
      scene = draw(atlasOf(name), viewOf.get(view), options)
    } catch (e) {
      if (!/needs more data/.test(e.message)) throw e
    }
    pictures.set(key, scene)
  }
  return pictures.get(key)
}
const count = (list) => list.reduce((sum, x) => ({ ...sum, [x]: (sum[x] ?? 0) + 1 }), {})
const told = (c) => c.claims.map((x) => x.verdict + ': ' + x.because).join(' | ')

for (const [name, list, least] of [
  ['sentences of people', sentences, 0.92],
  ['longer sentences and better lies', later, 0.75],
])
  test(`${name}: ${list.length} sentences get no wrong verdict`, (t) => {
    const wrong = []
    const all = list.map((s) => {
      const scene = picture(s.model, s.view) ?? picture(s.model, 'map')
      const checked = checkHeadline(s.text, scene)
      const { verdict } = checked
      if (s.truth === 'open' ? verdict !== 'unknown' : verdict !== 'unknown' && verdict !== String(s.truth))
        wrong.push(`${s.text} (${s.model}, ${s.view}) is ${s.truth}, not ${verdict}. ${told(checked)}`)
      return `${s.truth} -> ${verdict}`
    })
    const sum = count(all)
    t.diagnostic(JSON.stringify(sum))
    assert.deepEqual(wrong, [])
    const closed = list.filter((s) => s.truth !== 'open').length
    const known = (sum['true -> true'] ?? 0) + (sum['false -> false'] ?? 0)
    assert.ok(known >= least * closed, `CapViz knows ${known} of ${closed}`)
  })

test('sentences made from the data of ten models get no wrong verdict', (t) => {
  const wrong = []
  const all = []
  for (const name of samples) {
    const scenes = ['map', 'iris', 'territory'].map((v) => picture(name, v)).filter(Boolean)
    if (!scenes.length) continue
    made(modelOf(name), 11).forEach((s, i) => {
      const scene = scenes[i % scenes.length]
      const checked = checkHeadline(s.text, scene)
      all.push(`${s.truth} -> ${checked.verdict}`)
      if (checked.verdict !== 'unknown' && checked.verdict !== String(s.truth))
        wrong.push(
          `${s.text} (${name}, ${scene.view.id}) is ${s.truth}, not ${checked.verdict}. ${told(checked)}`,
        )
    })
  }
  const sum = count(all)
  t.diagnostic(JSON.stringify(sum))
  assert.deepEqual(wrong, [])
  assert.ok((sum['true -> unknown'] ?? 0) + (sum['false -> unknown'] ?? 0) < 0.03 * all.length)
})

test('the sentences of all views are never false, and one other number or name is not true', (t) => {
  const original = [],
    number = [],
    name = [],
    faults = []
  for (const sample of samples) {
    const model = modelOf(sample)
    const same = namesOf(model)
    const names = [...same.keys()]
    for (const view of views) {
      const scene = picture(sample, view.id)
      if (!scene) continue
      const next = random(7)
      for (const text of new Set([
        ...headlines(scene).map((h) => h.text),
        ...scene.findings.map((f) => f.text),
      ])) {
        const checked = checkHeadline(text, scene)
        original.push(checked.verdict)
        if (checked.verdict === 'false') faults.push(`${text} (${sample}, ${view.id}): ${told(checked)}`)
        const other = otherNumber(text, names, next)
        if (other) number.push(checkHeadline(other, scene).verdict)
        const swapped = otherName(text, same, next)
        if (swapped) name.push(checkHeadline(swapped, scene).verdict)
      }
    }
  }
  const part = (list, v) => list.filter((x) => x === v).length / list.length
  t.diagnostic('not changed ' + JSON.stringify(count(original)))
  t.diagnostic('other number ' + JSON.stringify(count(number)))
  t.diagnostic('other name ' + JSON.stringify(count(name)))
  assert.deepEqual(faults, [])
  assert.ok(part(original, 'true') > 0.98)
  assert.ok(part(number, 'true') < 0.01)
  assert.ok(part(name, 'true') < 0.01)
  assert.ok(part(number, 'false') > 0.8)
})

test('odd models do not call their own headlines false', () => {
  for (const [name, model] of Object.entries(small)) {
    atlases.set(name, new Atlas(model))
    for (const view of views) {
      const scene = picture(name, view.id)
      if (!scene) continue
      for (const text of [...headlines(scene).map((h) => h.text), ...scene.findings.map((f) => f.text)]) {
        const checked = checkHeadline(text, scene)
        assert.notEqual(checked.verdict, 'false', `${text} (${name}, ${view.id}): ${told(checked)}`)
      }
    }
  }
})

test('each reason is a sentence, and each correction is true', () => {
  let corrections = 0
  for (const s of [...sentences, ...later]) {
    const scene = picture(s.model, s.view) ?? picture(s.model, 'map')
    const checked = checkHeadline(s.text, scene)
    assert.equal(checked.text, s.text)
    for (const c of checked.claims) {
      assert.equal(c.text, s.text.slice(...c.at))
      assert.match(c.because, /^[\p{Lu}\p{N}].*\.$/su, c.because)
      assert.doesNotMatch(c.because, /undefined|NaN|Infinity|\[object|~/)
      if (c.instead) assert.notEqual(c.instead, c.text)
    }
    if (!checked.corrected) continue
    corrections++
    assert.equal(checked.verdict, 'false')
    assert.notEqual(checked.corrected, s.text)
    assert.equal(checkHeadline(checked.corrected, scene).verdict, 'true', checked.corrected)
  }
  assert.ok(corrections > 100, String(corrections))
})

test('the correction of a changed number is the first sentence again', () => {
  const scene = picture('retail-bank', 'iris')
  for (const h of headlines(scene)) {
    const other = otherNumber(h.text, [], random(3))
    const { corrected } = checkHeadline(other, scene)
    if (corrected) assert.equal(corrected, h.text)
  }
})

test('strange texts do not stop the check', () => {
  const scene = picture('retail-bank', 'map')
  for (const text of [
    ...[
      '',
      ' ',
      '.',
      '?',
      '%',
      '28',
      '28%',
      '-',
      '…',
      '🙂',
      '<b>28%</b>',
      '((((',
      'a'.repeat(5000),
      '1'.repeat(400),
    ],
    ...[
      'EUR',
      'is is is',
      'of of of 5 of 5 of',
      'the the',
      '\n\n',
      'null',
      'Payments '.repeat(300),
      '5 '.repeat(300),
    ],
    ...['Is Payments the weakest group?', 'What costs 5 million euro?'],
  ]) {
    const t = performance.now()
    assert.equal(checkHeadline(text, scene).verdict, 'unknown', text.slice(0, 40))
    assert.ok(performance.now() - t < 1500, text.slice(0, 40))
  }
})

test('a sentence in a large model takes a few milliseconds', (t) => {
  const model = JSON.parse(readFileSync(new URL('../models/universal-bank.json', import.meta.url), 'utf8'))
  const scene = draw(new Atlas(model), viewOf.get('iris'))
  checkHeadline('The model has 12 domains', scene)
  const times = made(model, 5)
    .map((s) => {
      // The time of this process, because other programs can use the computer at the same moment.
      const start = process.cpuUsage()
      checkHeadline(s.text, scene)
      const { user, system } = process.cpuUsage(start)
      return (user + system) / 1000
    })
    .sort((a, b) => a - b)
  const at = (part) => times[Math.floor((times.length - 1) * part)]
  t.diagnostic(
    `half of them in ${at(0.5).toFixed(1)} ms, 95% in ${at(0.95).toFixed(1)} ms, all in ${at(1).toFixed(1)} ms`,
  )
  assert.ok(at(0.95) < 15)
})
