import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Atlas, draw, views } from '../dist/capviz.js'
import { checkHeadline, filterOf, find, foundLine, headlines } from '../dist/answers.js'
import { share } from '../dist/answer/share.js'
import { isDeep, levelsOf } from '../dist/model/count.js'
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

/** The capabilities of a plain model, without CapViz. */
const plainOf = (name) => {
  const all = (n) => (n.children?.length ? n.children.flatMap(all) : [n])
  return modelOf(name).roots.flatMap(all)
}

test('the mistakes that started this work are false on each view, with the true number', () => {
  const list = plainOf('retail-bank')
  const sum = (of, from = list) => from.reduce((a, n) => a + (of(n) ?? 0), 0)
  const weak = list.filter((n) => n.maturity < 3)
  const below = list.filter((n) => n.maturity < n.target).length
  const gap = sum((n) => n.target - n.maturity) / list.length
  const spend = sum((n) => n.spend)
  const wrong = [
    ['Our maturity is 2.5 points below the target', gap.toFixed(1)],
    [
      '40% of our run cost is in weak capabilities',
      Math.round((100 * sum((n) => n.spend, weak)) / spend) + '%',
    ],
    [`11 of ${list.length} capabilities are weak`, String(weak.length)],
    ['50% of the capabilities are below their target of 4', Math.round((100 * below) / list.length) + '%'],
    ['Maturity is 9 in Pricing', undefined],
    ['Maturity is 9 in a place that nobody knows', undefined],
  ]
  for (const view of views) {
    const scene = picture('retail-bank', view.id)
    if (!scene) continue
    for (const [text, instead] of wrong) {
      const { verdict, claims } = checkHeadline(text, scene)
      assert.equal(verdict, 'false', `${text} (${view.id})`)
      const bad = claims.find((c) => c.verdict === 'false')
      if (instead) assert.equal(bad.instead, instead, `${text} (${view.id})`)
      else assert.match(bad.because, /from 1 to 5/)
    }
    const good = checkHeadline(`${weak.length} of ${list.length} capabilities are weak`, scene)
    assert.equal(good.verdict, 'true', view.id)
    assert.match(good.claims[0].because, /maturity below 3 \(“weak” in CapViz\)/)
  }
})

test('weak and important have the limits of the filter, or those of the person', () => {
  const list = plainOf('retail-bank')
  const say = (text, model = modelOf('retail-bank')) =>
    checkHeadline(text, draw(new Atlas(model), 'map')).verdict
  const important = list.filter((n) => n.importance >= 4)
  const both = important.filter((n) => n.maturity < 3).length
  const cost = list.filter((n) => n.maturity < 3).reduce((a, n) => a + n.spend, 0)
  for (const [text, right] of [
    [`We have ${important.length} important capabilities`, true],
    [`We have ${important.length + 1} important capabilities`, false],
    [`${both} of the ${important.length} important capabilities are weak`, true],
    [`${both + 2} of the ${important.length} important capabilities are weak`, false],
    [`${both} important capabilities are weak`, true],
    ['All important capabilities are weak', false],
    ['No important capability is weak', false],
    [`Weak capabilities cost ${Math.round(cost)} million euro`, true],
    [`Weak capabilities cost ${Math.round(cost * 2)} million euro`, false],
    ['Most capabilities have a low maturity', list.filter((n) => n.maturity < 3).length * 2 > list.length],
  ])
    assert.equal(say(text), String(right), text)
  // Nobody knows from which amount on a capability is expensive.
  assert.equal(say('12 capabilities are expensive'), 'unknown')
  const own = structuredClone(modelOf('retail-bank'))
  own.measures.maturity.bands = [2, 3.5]
  assert.equal(say(`${list.filter((n) => n.maturity < 2).length} capabilities are weak`, own), 'true')
  assert.equal(say(`${list.filter((n) => n.maturity < 3).length} capabilities are weak`, own), 'false')
  assert.equal(say(`${list.filter((n) => n.maturity >= 3.5).length} capabilities are strong`, own), 'true')
})

test('the largest domain needs a word for what it compares', () => {
  const all = (n) => (n.children?.length ? n.children.flatMap(all) : [n])
  const rows = modelOf('retail-bank').roots.map((r) => ({
    name: r.name,
    count: all(r).length,
    spend: all(r).reduce((a, n) => a + n.spend, 0),
  }))
  const top = (key) => rows.toSorted((a, b) => b[key] - a[key])[0]
  assert.notEqual(top('count').name, top('spend').name)
  const scene = picture('retail-bank', 'iris')
  const { verdict, claims } = checkHeadline(`${top('spend').name} is the largest domain`, scene)
  assert.equal(verdict, 'unknown')
  assert.match(claims[0].because, /highest yearly spend.*highest number of capabilities/)
  assert.ok(claims[0].because.includes(top('count').name))
  assert.equal(
    checkHeadline(`${top('spend').name} is the largest domain by yearly spend`, scene).verdict,
    'true',
  )
  assert.equal(
    checkHeadline(`${top('count').name} is the largest domain by yearly spend`, scene).verdict,
    'false',
  )
  const third = rows.find((r) => r.name !== top('count').name && r.name !== top('spend').name)
  assert.equal(checkHeadline(`${third.name} is the largest domain`, scene).verdict, 'false')
})

test('the words for a level choose the capabilities that a sentence counts', () => {
  const scene = picture('universal-bank', 'map')
  const list = plainOf('universal-bank')
  const weak = list.filter((n) => n.maturity < 3).length
  const n = (v) => v.toLocaleString('en-GB')
  for (const [text, right] of [
    [`${n(list.length)} capabilities are at the lowest level`, true],
    [`${n(list.length + 7)} capabilities are at the lowest level`, false],
    [`${n(weak)} of the ${n(list.length)} capabilities at the lowest level are weak`, true],
    [`${n(weak - 5)} of the ${n(list.length)} capabilities at the lowest level are weak`, false],
    [`${n(weak)} of the 90 capabilities at level 2 are weak`, false],
  ])
    assert.equal(checkHeadline(text, scene).verdict, String(right), text)
})

test('the line of a filter can be read, and one capability more is false', () => {
  for (const [name, filters] of [
    [
      'retail-bank',
      [
        'maturity<3 and importance>=4',
        'spend>=5.7 million euro',
        'units=Group risk and maturity=2 or 3',
        'spend=highest 10',
        'gap>=2 and domain!=Technology and data',
        'in=Payments',
        'programmes=',
        'assessed<2025',
        'spend>average',
      ],
    ],
    ['universal-bank', ['maturity<3 and importance>=4', 'spend=highest 5%']],
  ]) {
    const atlas = atlasOf(name)
    const scene = picture(name, 'map')
    for (const text of filters) {
      const found = find(filterOf(text, atlas), atlas)
      const line = foundLine(found, atlas).text
      assert.equal(checkHeadline(line, scene).verdict, 'true', line)
      const other = line.replace(/^(None|[\d,]+)/, (found.ids.length + 1).toLocaleString('en-GB'))
      const checked = checkHeadline(other, scene)
      assert.equal(checked.verdict, 'false', other)
      assert.equal(
        checked.claims[0].instead,
        found.ids.length ? found.ids.length.toLocaleString('en-GB') : '0',
      )
    }
  }
})

test('a file that keeps the opened capability as its top level has the words of the complete model', () => {
  for (const [name, deep] of [
    ['retail-bank', false],
    ['universal-bank', true],
  ]) {
    const own = atlasOf(name)
    const part = own.domains[1].id
    const whole = own.with({ focus: part })
    const input = share(own, undefined, part)
    for (const options of [{}, { root: true, focus: part }]) {
      const file = new Atlas(input, options)
      assert.equal(isDeep(file), deep, `${name} ${JSON.stringify(options)}`)
      assert.deepEqual(levelsOf(file), levelsOf(whole), name)
    }
  }
})

test('a setting is no answer, and a result after a colon or in a part of the whole is one', () => {
  const nth = (text) => text.replace(/(\d+)(?= of | others)/, (n) => String(Number(n) + 7))
  for (const [model, view, start] of [
    ['retail-bank', 'jugglers', /has the most: \d+ of/],
    ['retail-bank', 'freight', /needs the most: \d+ others/],
    ['universal-bank', 'balance', /^\d+ of .* take half/],
  ]) {
    const scene = picture(model, view)
    const text = headlines(scene)
      .map((h) => h.text)
      .find((t) => start.test(t))
    assert.ok(text, view)
    assert.equal(checkHeadline(text, scene).verdict, 'true', text)
    assert.equal(checkHeadline(nth(text), scene).verdict, 'false', nth(text))
  }
  // Another number of hours is another question, and the picture has no answer for it.
  const outage = picture('retail-bank', 'outage')
  const stops = headlines(outage)[0].text
  assert.equal(checkHeadline(stops.replace(/for \d+ hours/, 'for 13 hours'), outage).verdict, 'unknown')
})
