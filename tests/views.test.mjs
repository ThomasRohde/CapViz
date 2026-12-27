import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createAtlas,
  outline,
  defineView,
  draw,
  MissingDataError,
  overview,
  shapes,
  support,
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

test('each view tells what it is for', () => {
  assert.ok(views.length >= 42)
  assert.equal(new Set(views.map((v) => v.id)).size, views.length)
  for (const v of views) {
    assert.match(v.question, /\?$/, v.id)
    assert.ok(v.guide.length > 40 && v.channels.every((c) => c.label), v.id)
  }
})

test('the data decides which views are ready', () => {
  assert.equal(ready(all['retail-bank']).length, views.length)
  assert.equal(ready(all['city-hospital']).length, views.length - 3)
  assert.equal(ready(all.airline).length, views.length - 10)
  assert.equal(ready(all.tiny).length, views.length)
  assert.deepEqual(ready(all['small-city']), ['map', 'deep', 'wordmap', 'periodic', 'jigsaw'])
  for (const s of overview(all['small-city']))
    if (!s.ready) assert.ok(s.missing.length && s.missing.every((m) => m.hint.length > 10), s.view)
  assert.throws(() => draw(all['small-city'], 'territory'), MissingDataError)
  assert.throws(() => viewOf('pie'), /pie/)
})

const texts = (scene) => {
  const out = []
  const visit = (mark, scale, leaf) => {
    const k = scale * Number(/scale\(([\d.]+)/.exec(mark.attrs.transform ?? '')?.[1] ?? 1)
    const inside = leaf || (mark.attrs['data-cap'] !== undefined && !mark.attrs['data-group'])
    if (mark.tag === 'text')
      out.push({
        leaf: inside,
        size: mark.attrs['font-size'] * k,
        text: mark.children.map((c) => (typeof c === 'string' ? c : c.children[0])).join(' '),
      })
    else for (const c of mark.children) if (typeof c !== 'string') visit(c, k, inside)
  }
  for (const mark of scene.marks) visit(mark, 1, false)
  return out
}

test('the host sets the smallest name, short names, or no names', () => {
  const bank = all['retail-bank']
  const size = { width: 860, height: 600 }
  for (const view of ready(bank)) {
    const scene = draw(bank, view, { ...size, minText: 12 })
    for (const t of texts(scene).filter((t) => t.leaf)) assert.ok(t.size > 11.9, view + ' ' + t.text)
    const none = texts(draw(bank, view, { ...size, names: 'none' }))
    assert.deepEqual(
      none.filter((t) => t.leaf),
      [],
      view,
    )
    assert.ok(!none.some((t) => t.text === 'Payment processing'), view)
  }
  const short = texts(draw(bank, 'map', { names: 'short' })).map((t) => t.text)
  assert.ok(short.includes('Next best action') && !short.includes('Customer and market'))
  const plain = texts(draw(bank, 'map', size)).filter((t) => t.leaf && /[a-z]/.test(t.text))
  assert.ok(plain.filter((t) => t.size > 7.4).length > plain.length * 0.9, 'names on a small map')
})

test('a host can put its own marks on a view', () => {
  const bank = all['retail-bank']
  let seen
  const scene = draw(bank, 'map', {
    over: (s) => {
      seen = s
      return [
        outline(s, 'pricing', { fill: 'none', stroke: 'red' }),
        shapes.circle(5, 5, 2, { id: 'mine' }),
      ]
    },
  })
  assert.equal(seen, scene)
  assert.match(
    toSvg(scene),
    /class="cv-over"[^>]*><rect[^>]+transform="translate[^>]+stroke="red"\/><circle/,
  )
  for (const view of ready(bank)) {
    const s = draw(bank, view)
    const id = [...s.places.keys()].find((x) => outline(s, x))
    assert.ok(id, view + ' has no outline')
  }
  assert.equal(outline(scene, 'nobody'), undefined)
})

test('a ground of the host replaces the ground of the view', () => {
  const bank = all['retail-bank']
  for (const view of ['territory', 'relief', 'mobile', 'bedrock', 'map'])
    assert.equal(draw(bank, view, { theme: { ground: '#F6EFE2' } }).ground, '#F6EFE2', view)
  assert.equal(draw(bank, 'territory').ground, '#CFE2E8')
  assert.equal(draw(bank, 'territory', { theme: 'dark' }).ground, '#0B2733')
})

test('the countries of the territory map stay in place when the height changes a little', () => {
  const at = (height) => draw(all['retail-bank'], 'territory', { width: 1200, height }).places
  const a = at(760),
    b = at(775)
  for (const l of all['retail-bank'].leaves)
    assert.ok(Math.hypot(a.get(l.id).x - b.get(l.id).x, a.get(l.id).y - b.get(l.id).y) < 30, l.id)
})

test('each view draws in a very tall box', () => {
  for (const view of ready(all['retail-bank']))
    assert.doesNotMatch(
      toSvg(draw(all['retail-bank'], view, { width: 680, height: 2300 })),
      /NaN|undefined|Infinity/,
      view,
    )
})

test('each view draws the model of a large company', () => {
  const atlas = createAtlas(large(4))
  assert.equal(atlas.leaves.length, 348)
  assert.equal(ready(atlas).length, views.length)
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
    const atlas = createAtlas(json('city-hospital'))
    const first = draw(atlas, view)
    const one = toSvg(first)
    assert.equal(one, toSvg(draw(createAtlas(json('city-hospital')), view)), view)
    // A view keeps some of its work for the next drawing. This must not change the picture.
    const again = draw(atlas, view)
    assert.equal(one, toSvg(again), view + ', the second time')
    assert.equal(first.places.size, again.places.size, view)
  }
})

test('a title from the data cannot add markup', () => {
  const bad = '<script>alert("1")</script> & co'
  const scene = draw([{ id: '"><x', name: bad, children: [{ name: bad }] }], 'map', { frame: 'poster' })
  const svg = toSvg(scene)
  assert.doesNotMatch(svg, /<script|<x/)
  assert.match(svg, /&lt;script&gt;/)
})

test('a view shows a second value on request: the maturity on the land, and the owners on the map', () => {
  const atlas = all['retail-bank']
  const says = (scene) => scene.findings.map((f) => f.text).join(' ')
  const plain = draw(atlas, 'territory')
  assert.doesNotMatch(toSvg(plain), />Maturity/)
  assert.equal(plain.support.encoding.color, undefined, 'The view does not take the maturity by itself')
  const land = draw(atlas, 'territory', { encode: { color: 'maturity' } })
  assert.match(toSvg(land), /Maturity/)
  assert.match(says(land), /The three largest areas have 14% of yearly spend: .+\(maturity \d/)
  const map = draw(atlas, 'map', { encode: { list: 'units' }, width: 1800, height: 1200 })
  assert.match(toSvg(map), /Group risk/)
  assert.doesNotMatch(toSvg(draw(atlas, 'map', { width: 1800, height: 1200 })), /Group risk/)
})

test('the redline shows the values that changed', () => {
  const at = (cost, maturity) => ({
    roots: [
      {
        name: 'Shop',
        children: [
          { id: 'buy', name: 'Buy', cost, maturity },
          { id: 'sell', name: 'Sell', cost: 4, maturity: 3 },
        ],
      },
    ],
  })
  const scene = draw({ ...at(12, 3), baseline: at(10, 2) }, 'redline')
  assert.match(toSvg(scene), /1 capability with a new value/)
  assert.ok(
    scene.findings.some((f) => /10 to 12/.test(f.text)),
    scene.findings.map((f) => f.text).join(' '),
  )
  assert.equal(scene.support.ready, true)
})

test('the title of a poster is complete, and a picture has no work for a mouse', () => {
  const title = 'Half of the money goes to three areas, and the warehouse is weak'
  const svg = toSvg(draw(all['retail-bank'], 'compass', { frame: 'poster', title }))
  // A long title goes on in a second line.
  const lines = [...svg.matchAll(/<text[^>]*font-weight="700"[^>]*>([^<]+)</g)].map((m) => m[1])
  assert.ok(lines.join(' ').includes(title), lines.join(' '))
  assert.doesNotMatch(svg, /Select a/)
  assert.match(viewOf('compass').guide, /Select a/)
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

test('a view does not take a measure that means something else', () => {
  const opened = (roots, extra = {}) => ready(createAtlas({ name: 'A', roots, ...extra }))
  const roots = (values) =>
    ['A', 'B', 'C'].map((id, i) => ({
      id,
      name: 'Domain ' + id,
      children: [1, 2, 3].map((k) => ({ id: id + k, name: 'Capability ' + id + k, ...values(i, k) })),
    }))
  // A condition score is not money, and a maturity is not an importance.
  const score = opened(roots((i, k) => ({ condition: 1 + ((i + k) % 5), maturity: 1 + (k % 4) })))
  for (const view of ['territory', 'relief', 'mobile', 'balance', 'receipt'])
    assert.ok(!score.includes(view), view)
  for (const view of ['map', 'spread', 'wordmap']) assert.ok(score.includes(view), view)
  // Countries are not journeys. The model can still say so, with a role or with `encode`.
  const ids = ['A1', 'B2', 'C3']
  const sets = {
    countries: { label: 'Countries', items: [{ id: 'dk', name: 'Denmark', capabilities: ids }] },
  }
  assert.ok(
    !opened(
      roots(() => ({})),
      { sets },
    ).includes('transit'),
  )
  assert.match(
    toSvg(
      draw({ name: 'A', roots: roots(() => ({})), sets }, 'transit', { encode: { journeys: 'countries' } }),
    ),
    /Denmark/,
  )
})

test('an amount that is 0 everywhere opens no view that shares it out', () => {
  const model = (cost) => ({
    name: 'A',
    roots: [
      {
        id: 'a',
        name: 'A',
        children: [1, 2, 3].map((k) => ({ id: 'a' + k, name: 'Part ' + k, cost, importance: k })),
      },
    ],
  })
  assert.ok(ready(createAtlas(model(4))).includes('territory'))
  const atlas = createAtlas(model(0))
  for (const view of ['territory', 'mobile', 'balance']) assert.ok(!ready(atlas).includes(view), view)
  assert.throws(() => draw(atlas, 'territory', { encode: { size: 'cost' } }), MissingDataError)
  for (const view of ready(atlas)) {
    const scene = draw(atlas, view)
    assert.doesNotMatch(
      toSvg(scene) + scene.findings.map((f) => f.text).join(),
      /NaN|undefined|Infinity/,
      view,
    )
  }
})

test('links that are not a list give a message', () => {
  const atlas = createAtlas({ name: 'A', roots: [{ id: 'a', name: 'A' }], links: {} })
  assert.match(atlas.issues[0].message, /links must be a list/)
})

test('the mean of an amount is a mean, and a cost is not a lead', () => {
  const roots = [
    {
      id: 'a',
      name: 'A',
      children: [1.2, 0.6, 4.8].map((cost, i) => ({ id: 'a' + i, name: 'A' + i, cost })),
    },
    { id: 'b', name: 'B', children: [2, 3].map((cost, i) => ({ id: 'b' + i, name: 'B' + i, cost })) },
  ]
  const atlas = createAtlas({ roots })
  assert.match(toSvg(draw(atlas, 'spread', { width: 900, height: 600 })), />2\.2</)
  assert.equal(support(atlas, viewOf('sealevel')).ready, false)
  assert.equal(support(atlas, viewOf('sealevel'), { value: 'cost' }).ready, true)
})

test('a domain without capabilities below it has its place among the domains', () => {
  // Mental health is a group and a capability here. It is the fifth domain, and the fourteenth capability.
  const care = createAtlas(json('city-hospital')).with({ focus: 'clinical-care' })
  assert.ok(care.domains.some((d) => !d.children.length))
  assert.ok(draw(care, 'fortress', { width: 1200, height: 760 }).places.size >= care.leaves.length)
  const parts = (id) => ({
    id,
    name: id,
    children: [1, 2, 3, 4].map((n) => ({ id: id + n, name: id + n })),
  })
  const atlas = createAtlas({
    roots: [parts('a'), parts('b'), { id: 'c', name: 'c' }],
    sets: { units: { items: ['x', 'y'].map((name) => ({ name, capabilities: ['a1', 'b1', 'c'] })) } },
  })
  const { places } = draw(atlas, 'spectrum', { width: 1200, height: 760 })
  const step = (from, to) => places.get(to).x - places.get(from).x
  assert.ok(Math.abs(step('a4', 'b1') - step('b4', 'c')) < 0.01)
})

test('a model with one domain has no sentence about its domains', () => {
  const bank = json('retail-bank')
  const ids = new Set()
  const flat = (n) => (n.children ? n.children.flatMap(flat) : [n])
  const [, one] = bank.roots
  const children = flat(one)
  for (const c of children) ids.add(c.id)
  const atlas = createAtlas({
    ...bank,
    baseline: undefined,
    roots: [{ ...one, children }],
    links: bank.links.filter((l) => ids.has(l.from) && ids.has(l.to)),
    sets: {},
  })
  for (const { view, ready } of overview(atlas)) {
    if (!ready) continue
    const scene = draw(atlas, view, { width: 1200, height: 760 })
    for (const said of [scene.description, ...scene.findings.map((f) => f.text)])
      assert.doesNotMatch(said, /domain/, view)
  }
})

test('in a narrow territory map, the names of the domains do not cover each other', () => {
  for (const name of ['retail-bank', 'city-hospital', 'insurer', 'university'])
    for (const width of [300, 390]) {
      const scene = draw(createAtlas(json(name)), 'territory', { width, height: 420 })
      const names = createAtlas(json(name))
        .domains.map((d) => scene.places.get(d.id))
        .filter(Boolean)
      for (const [i, a] of names.entries())
        for (const b of names.slice(i + 1))
          assert.ok(
            a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height,
            name + ' ' + width,
          )
    }
})

test('the largest country is the one with the most land, also when a domain has a cost of its own', () => {
  const part = (name, cost, own) => ({
    id: name,
    name,
    ...(own && { cost: own }),
    children: [1, 2].map((i) => ({ id: name + i, name: name + ' ' + i, cost: cost / 2 })),
  })
  const scene = draw(
    { roots: [part('Traffic', 30, 500), part('Support', 110), part('Port', 70)] },
    'territory',
  )
  assert.ok(
    scene.findings.some((f) => /^Support is the largest country, with 52% of the land/.test(f.text)),
    JSON.stringify(scene.findings),
  )
})
