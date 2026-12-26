import test from 'node:test'
import assert from 'node:assert/strict'
import { createAtlas, draw, light, simulate, toSvg } from '../dist/capviz.js'
import { json, large, tiny } from './samples.mjs'

const bank = createAtlas(json('retail-bank'))
const id = 'payment-processing'
const fail = { capability: id }
const size = { width: 1200, height: 900 }

const texts = (scene) => {
  const out = []
  const visit = (mark) => {
    if (typeof mark === 'string') return
    if (mark.tag === 'text')
      out.push(mark.children.map((c) => (typeof c === 'string' ? c : c.children[0])).join(' '))
    else mark.children.forEach(visit)
  }
  scene.marks.forEach(visit)
  return out
}
/** The rows of the picture: the ids of the capabilities, from the top. */
const rows = (scene) =>
  [...scene.places].sort((a, b) => a[1].y - b[1].y || a[1].x - b[1].x).map(([id]) => id)
/** All fills and strokes in the drawing, without the legend and the chips of the domains. */
const colors = (scene) => toSvg(scene)

test('each capability that stops has a row, in the order in which they stop', () => {
  const s = simulate(bank, { fail: { id, hours: 8 }, coldStart: 4 })
  const scene = draw(bank, 'outage', { ...size, params: fail })
  const stop = s.outages.map((o) => o.id)
  assert.deepEqual(rows(scene).slice(0, stop.length), stop)
  // The other rows are those that a buffer saves, the closest call first.
  const spared = rows(scene).slice(stop.length)
  assert.ok(spared.length > 2)
  assert.deepEqual(
    spared,
    s.saved.slice(0, spared.length).map((x) => x.id),
  )
  assert.ok(texts(scene).some((t) => t === 'The ' + spared.length + ' closest calls of ' + s.saved.length))
  // A bar begins and ends at the correct place on the line of time.
  const box = (o) => scene.places.get(o)
  const [first] = s.outages
  const scale = box(id).width / first.hours
  for (const o of s.outages) {
    assert.ok(Math.abs(box(o.id).x - box(id).x - o.stops[0].from * scale) < 0.01, o.id)
    assert.ok(Math.abs(box(o.id).width - (o.stops.at(-1).to - o.stops[0].from) * scale) < 0.01, o.id)
  }
})

test('the large number tells how many are down at the hour that the reader looks at', () => {
  const s = simulate(bank, { fail: { id, hours: 8 }, coldStart: 4 })
  for (const now of [0, 3, 8.5, 12]) {
    const all = texts(draw(bank, 'outage', { ...size, params: { ...fail, now } }))
    assert.ok(all.includes(String(s.at(now).down.length)), String(now))
    assert.ok(all.includes('Hour ' + now))
  }
  const all = texts(draw(bank, 'outage', { ...size, params: fail }))
  assert.ok(all.includes(String(s.peak.down)))
  assert.ok(!all.some((t) => t.startsWith('Hour ')))
})

test('the parameters change what stops, for how long, and who helps', () => {
  const said = (params, model = bank) =>
    draw(model, 'outage', { ...size, params })
      .findings.map((f) => f.text)
      .join(' ')
  assert.match(said({ system: 'systems/payment-hub' }), /^If Payment hub stops for 8 hours, /)
  assert.match(said({ ...fail, hours: 20 }), /^If Payment processing stops for 20 hours, /)
  assert.match(said({ capability: 'iam', help: '' }), /They cannot start again without help\./)
  assert.match(said({ capability: 'iam' }), /A cold start brings them back/)
  // A wrong value from an address is not an error.
  assert.match(said({ capability: 'nobody', system: '<b>', hours: 'x', now: 1e9 }), /^If /)
  // A model without a loop and without systems does not ask about them.
  const keys = draw(tiny, 'outage').params.map((p) => p.key)
  assert.ok(keys.includes('capability') && keys.includes('now'))
  const plain = {
    roots: ['a', 'b'].map((id) => ({ id, name: id.toUpperCase() })),
    links: [{ from: 'a', to: 'b', delay: 2 }],
  }
  assert.deepEqual(
    draw(plain, 'outage').params.map((p) => p.key),
    ['capability', 'hours', 'start', 'now'],
  )
})

test('without a tolerance or a restart time, the view does not show one', () => {
  const alert = new RegExp(light.alert, 'i')
  assert.match(colors(draw(bank, 'outage', { ...size, params: fail })), alert)
  const scene = draw(bank, 'outage', { ...size, params: fail, encode: { limit: false, restart: false } })
  assert.doesNotMatch(colors(scene), alert)
  assert.ok(!texts(scene).some((t) => /Starts again|tolerance/.test(t)))
  assert.doesNotMatch(scene.findings.map((f) => f.text).join(' '), /tolerance/)
})

test('when there is no room for all rows, the most important ones stay, and the view tells it', () => {
  const s = simulate(bank, { fail: { id: 'iam', hours: 8 }, coldStart: 4 })
  const scene = draw(bank, 'outage', { width: 900, height: 420, params: { capability: 'iam' } })
  const shown = rows(scene)
  assert.ok(shown.length >= 8 && shown.length < s.outages.length && shown[0] === 'iam')
  const more = texts(scene).find((t) => /more stop and are not here/.test(t))
  assert.equal(Number(more.split(' ')[0]), s.outages.length - shown.length)
  const late = new Set(s.breaches.map((b) => b.id))
  assert.ok(shown.filter((x) => late.has(x)).length >= Math.min(late.size, shown.length - 1))
})

test('with some levels only, each row tells which part of a capability is down', () => {
  const child = (id) => ({ id, name: id.toUpperCase() })
  const model = {
    roots: ['a', 'b', 'c'].map((g) => ({
      ...child(g),
      children: [1, 2, 3].map((k) => ({
        ...child(g + k),
        children: [child(g + k + 'x'), child(g + k + 'y')],
      })),
    })),
    links: [
      { from: 'a1', to: 'b2', delay: 2 },
      { from: 'b2x', to: 'c3y', delay: 1 },
      { from: 'b2x', to: 'b1x', delay: 1 },
    ],
  }
  const top = createAtlas(model).with({ level: 1 })
  const scene = draw(top, 'outage', { params: { capability: 'a' } })
  assert.deepEqual(rows(scene), ['a', 'b', 'c'])
  const all = texts(scene)
  for (const t of ['all 6, 8 h', '3 of 6, 6 h', '1 of 6, 5 h', 'of 18 are down at hour 3, the worst time'])
    assert.ok(all.includes(t), t + ' is not in ' + all.join('; '))
  // An open part shows its own rows, and tells about the others.
  const part = createAtlas(model).with({ focus: 'b' })
  const inside = draw(part, 'outage', { params: { capability: 'b2x' } })
  assert.deepEqual(rows(inside), ['b2x', 'b1x'])
  assert.ok(texts(inside).some((t) => t === '1 more stops outside this part of the map.'))
})

test('a model of 3,000 capabilities is fast enough for a slider', () => {
  const atlas = createAtlas(large(35))
  draw(atlas, 'outage')
  const start = performance.now()
  for (let hours = 10; hours < 20; hours++) draw(atlas, 'outage', { params: { hours } })
  const time = (performance.now() - start) / 10
  assert.ok(time < 100, 'One picture needs ' + time.toFixed(0) + ' ms')
})

test('the first drawing of a very large bank is fast, also with the ranking of all failures in it', () => {
  // Other tests run beside this one, and one of them can take the time of a single drawing. So the best of three
  // counts, each with a new model that remembers nothing.
  const times = [1, 2, 3].map(() => {
    const atlas = createAtlas(json('universal-bank')).with({ level: 3 })
    const start = performance.now()
    draw(atlas, 'outage', size)
    return performance.now() - start
  })
  const time = Math.min(...times)
  assert.ok(time < 600, 'The first drawing needs ' + times.map((t) => t.toFixed(0)).join(', ') + ' ms')
})
