import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createAtlas,
  defineView,
  draw,
  MissingDataError,
  overview,
  shapes,
  toSvg,
  viewOf,
  views,
} from '../dist/capviz.js'
import { atlases, json, large } from './samples.mjs'

const all = atlases()
const ready = (atlas) =>
  overview(atlas)
    .filter((s) => s.ready)
    .map((s) => s.view)

test('there are 22 views, and each one tells what it is for', () => {
  assert.equal(views.length, 22)
  assert.equal(new Set(views.map((v) => v.id)).size, 22)
  for (const v of views) {
    assert.match(v.question, /\?$/, v.id)
    assert.ok(v.guide.length > 40 && v.channels.every((c) => c.label), v.id)
  }
})

test('the data decides which views are ready', () => {
  assert.equal(ready(all['retail-bank']).length, 22)
  assert.equal(ready(all['city-hospital']).length, 19)
  assert.equal(ready(all.airline).length, 17)
  assert.equal(ready(all.tiny).length, 22)
  assert.deepEqual(ready(all['small-city']), ['map', 'wordmap', 'periodic'])
  for (const s of overview(all['small-city']))
    if (!s.ready) assert.ok(s.missing.length && s.missing.every((m) => m.hint.length > 10), s.view)
  assert.throws(() => draw(all['small-city'], 'territory'), MissingDataError)
  assert.throws(() => viewOf('pie'), /pie/)
})

test('each view draws the model of a large company', () => {
  const atlas = createAtlas(large(4))
  assert.equal(atlas.leaves.length, 348)
  assert.equal(ready(atlas).length, 22)
  for (const view of ready(atlas)) {
    const svg = toSvg(draw(atlas, view))
    assert.doesNotMatch(svg, /NaN|undefined|Infinity|\[object/, view)
  }
})

test('each view draws each model that it can show, at each size, in each theme', () => {
  for (const [name, atlas] of Object.entries(all))
    for (const view of ready(atlas))
      for (const [width, height, theme] of [
        [1440, 900, 'light'],
        [860, 480, 'dark'],
        [680, 1100, 'print'],
        [2400, 1000, 'dark'],
      ]) {
        const at = [name, view, width, theme].join(' ')
        const scene = draw(atlas, view, { width, height, theme })
        const svg = toSvg(scene)
        assert.doesNotMatch(svg, /NaN|undefined|Infinity|\[object/, at)
        assert.equal(scene.width, width, at)
        assert.ok(scene.findings.length > 0, at + ' has no finding')
        assert.ok(scene.description.length > 20, at)
        for (const f of scene.findings) {
          assert.match(f.text, /\.$/, at)
          assert.doesNotMatch(
            f.text,
            /(?<!of )\b1 (capabilities|domains|groups|elements|changes)\b|undefined|  /,
            at,
          )
          for (const id of f.nodes) assert.ok(atlas.find(id), at + ' points to ' + id)
        }
        for (const [id, b] of scene.places)
          assert.ok([b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width >= 0, at + ' ' + id)
      }
})

test('a drawing is the same each time', () => {
  for (const view of ready(all['city-hospital'])) {
    const one = toSvg(draw(createAtlas(json('city-hospital')), view))
    const two = toSvg(draw(createAtlas(json('city-hospital')), view))
    assert.equal(one, two, view)
  }
})

test('a title from the data cannot add markup', () => {
  const bad = '<script>alert("1")</script> & co'
  const scene = draw([{ id: '"><x', name: bad, children: [{ name: bad }] }], 'map', { frame: 'poster' })
  const svg = toSvg(scene)
  assert.doesNotMatch(svg, /<script|<x/)
  assert.match(svg, /&lt;script&gt;/)
})

test('the land of a capability is in proportion to its value', () => {
  const atlas = all['retail-bank']
  const svg = toSvg(draw(atlas, 'territory', { width: 1440, height: 900 }))
  const area = new Map()
  for (const [, id, d] of svg.matchAll(/<g data-cap="([^"]+)"[^>]*><path d="M([^"]+)Z?"/gi)) {
    const p = d
      .replace(/z/i, '')
      .split('L')
      .map((q) => q.split(' ').map(Number))
    let a = 0
    p.forEach(([x, y], i) => {
      const [u, v] = p[(i + 1) % p.length]
      a += x * v - u * y
    })
    area.set(id, Math.abs(a / 2))
  }
  const total = atlas.leaves.reduce((a, l) => a + area.get(l.id), 0)
  const money = atlas.leaves.reduce((a, l) => a + atlas.number('spend', l), 0)
  const wrong = atlas.leaves.map((l) => Math.abs(area.get(l.id) / total - atlas.number('spend', l) / money))
  // The coast moves a border a little. The sum of all errors stays small.
  assert.ok(wrong.reduce((a, b) => a + b, 0) / 2 < 0.05, 'error ' + wrong.reduce((a, b) => a + b, 0) / 2)
})

test('a change in the data moves only what it must', () => {
  const model = json('retail-bank')
  const before = draw(model, 'relief').places
  const next = structuredClone(model)
  next.roots[0].children[0].children[0].maturity = 5
  const after = draw(next, 'relief').places
  assert.deepEqual([...after], [...before])
})

test('the shock wave follows the links, and stays inside its limits', () => {
  const model = {
    roots: ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() })),
    links: [
      { from: 'a', to: 'b', delay: 2 },
      { from: 'b', to: 'c', delay: 30 },
    ],
  }
  const scene = draw(model, 'shockwave', { params: { source: 'a', hours: 1e9 } })
  const hours = scene.params.find((p) => p.type === 'range')
  assert.equal(scene.values[hours.key], hours.max)
  assert.match(scene.findings[0].text, /^If A stops/)
})

test('a view of your own has the same tools as the built-in views', () => {
  const bars = defineView({
    id: 'bars',
    title: 'Bars',
    question: 'Which domain costs most?',
    family: 'strategy',
    guide: 'Each bar is a domain. Its length shows the cost.',
    channels: [{ key: 'size', label: 'Length', kind: 'measure', roles: ['cost'], hint: 'Add a cost.' }],
    draw(c) {
      const size = c.measure('size')
      const most = Math.max(...c.atlas.domains.map((d) => size.of(d) ?? 0))
      c.atlas.domains.forEach((d, i) => {
        const box = { x: 0, y: i * 40, width: ((size.of(d) ?? 0) / most) * c.width, height: 30 }
        c.add(c.cap(d, box, {}, shapes.rect(box.x, box.y, box.width, box.height, { fill: c.color(d) })))
      })
      c.find('The bars show ' + c.atlas.domains.length + ' domains.')
      c.description = 'Bars that show the cost of each domain.'
    },
  })
  const scene = draw(json('retail-bank'), bars, { theme: 'dark' })
  assert.equal(scene.places.size, 8)
  assert.equal(overview(json('small-city'), [bars])[0].missing[0].hint, 'Add a cost.')
})

test('the host can choose the attribute for each channel', () => {
  const by = (size) =>
    draw(json('retail-bank'), 'territory', { encode: { size } })
      .findings.map((f) => f.text)
      .join(' ')
  assert.notEqual(by('importance'), by('spend'))
})
