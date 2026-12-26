import test from 'node:test'
import assert from 'node:assert/strict'
import { changesBelow, compare, createAtlas, draw, overview, toSvg, viewOf, views } from '../dist/capviz.js'
import { flight, inside, windowOn } from '../dist/dom/fly.js'
import { json, universal } from './samples.mjs'

const input = universal()
const bank = createAtlas(input)
const near = (a, b, what) =>
  assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), what + ': ' + a + ' ' + b)

test('a large model says how many capabilities each level shows', () => {
  assert.equal(bank.nodes.length, 3073)
  assert.deepEqual([...bank.levels], [12, 90, 405, 1630, 2230])
  assert.equal(bank.total, 3073)
  assert.equal(bank.with({ level: 1 }).total, 3073)
  bank.levels.forEach((n, i) => assert.equal(bank.with({ level: i + 1 }).leaves.length, n))
  const cards = bank.with({ focus: '5.3' })
  assert.deepEqual(
    cards.trail.map((t) => t.name),
    ['Payments', 'Card payments'],
  )
  assert.equal(cards.total, cards.nodes.length)
  assert.equal(cards.total, 43)
  assert.equal(cards.full, bank.full)
  assert.equal(bank.with({ focus: '5', level: 2 }).options.focus, '5')
  assert.equal(bank.fit(100).leaves.length, 90)
  assert.equal(bank.fit(1).leaves.length, 12)
})

test('a capability that is not visible has one above it that stands for it', () => {
  const top = bank.with({ level: 2 })
  assert.equal(top.find('5.3.5.2'), undefined)
  assert.equal(top.visible('5.3.5.2').id, '5.3')
  assert.equal(top.visible('nothing'), undefined)
  assert.equal(top.below(top.find('5.3')), 43)
  assert.equal(top.below(top.find('5')), 0)
  assert.equal(top.size(top.find('5')), bank.with({ focus: '5' }).nodes.length)
  assert.equal(bank.with({ focus: '1' }).visible('5.3'), undefined)
})

test('the search finds each level, without case and accents, with the path', () => {
  const [hit] = bank.with({ level: 1 }).search('CARD disputes recon')
  assert.equal(hit.level, 4)
  assert.deepEqual(hit.path, ['Payments', 'Card payments', 'Card disputes'])
  assert.equal(hit.node.id, '5')
  assert.equal(bank.search('card', 7).length, 7)
  assert.deepEqual(bank.search('   '), [])
  assert.deepEqual(bank.search('no such name'), [])
  const words = createAtlas({ name: 'x', capabilities: [{ name: 'Résumé' }, { name: 'My resume' }] })
  assert.deepEqual(
    words.search('resume').map((h) => h.name),
    ['Résumé', 'My resume'],
  )
  // A name comes before a path.
  assert.equal(bank.search('payments')[0].name, 'Payments')
})

test('values, links and sets stay correct at a higher level', () => {
  const top = bank.with({ level: 2 })
  const spend = (a, n) => a.number(a.measures.get('spend'), n)
  for (const d of bank.domains) near(spend(top, top.find(d.id)), spend(bank, d), d.name)
  for (const m of bank.measures.values()) {
    const same = top.measures.get(m.id)
    assert.ok(same.coverage >= m.coverage - 1e-9, m.id + ' has a coverage of ' + same.coverage)
  }
  // A link inside one visible capability is not a link of the picture.
  for (const l of top.links) assert.notEqual(l.from, l.to)
  for (const s of top.sets.values())
    for (const it of s.items) for (const n of it.nodes) assert.equal(top.find(n.id), n)
  // Two linked groups do not become all their pairs.
  assert.ok(bank.links.length < 12000, bank.links.length + ' links')
})

test('each view picks a level with readable names, and draws it fast', () => {
  for (const focus of [null, '5', '5.3', '11'])
    for (const [width, height] of [
      [1200, 800],
      [860, 540],
    ]) {
      const part = focus ? bank.with({ focus }) : bank
      const ready = overview(part).filter((q) => q.ready)
      assert.ok(ready.length >= (focus ? 15 : views.length), focus + ' opens ' + ready.length)
      const scenes = ready.map(({ view: id }) => {
        const view = viewOf(id)
        const begin = performance.now()
        const scene = draw(bank, view, { focus, width, height })
        return { view, scene, time: performance.now() - begin }
      })
      for (const { view, scene, time } of scenes) {
        const at = [view.id, focus, width].join(' ')
        assert.doesNotMatch(toSvg(scene), /NaN|undefined|Infinity|\[object/, at)
        assert.ok(scene.findings.length > 0, at)
        // The limit leaves room for a slow computer that runs many tests.
        assert.ok(time < 4000, at + ' took ' + Math.round(time) + ' ms')
        for (const f of scene.findings)
          for (const id of f.nodes) assert.ok(bank.find(id) || scene.atlas.find(id), at + ' ' + id)
        if (view.counts === undefined && Number.isFinite(view.limit ?? 200))
          assert.ok(scene.atlas.leaves.length <= (view.limit ?? 200), at + ' ' + scene.atlas.leaves.length)
      }
    }
})

test('the host can choose the level, and a small model keeps all its levels', () => {
  assert.equal(draw(bank, 'map', { detail: 1 }).atlas.leaves.length, 12)
  assert.equal(draw(bank, 'wordmap', { detail: 3 }).atlas.leaves.length, 405)
  assert.equal(draw(bank, 'map', { detail: 'all' }).atlas.leaves.length, 2230)
  // A view that needs a long time for each capability stops at a level that it can draw.
  for (const detail of ['all', 5, 4, 3])
    assert.equal(draw(bank, 'clockwork', { detail }).atlas.leaves.length, 405, String(detail))
  // The links are given at level 3, so a view of links does not go below it, and says so.
  const loops = draw(bank, 'clockwork', { detail: 'all', focus: '5' })
  assert.equal(loops.atlas.leaves.length, 31)
  assert.match(loops.findings.at(-1).text, /gives its links at level 3, so this picture stops there/)
  assert.equal(draw(bank.with({ level: 3 }), 'map').atlas.leaves.length, 405)
  for (const name of ['retail-bank', 'city-hospital', 'small-city']) {
    const atlas = createAtlas(json(name))
    for (const view of ['map', 'iris', 'territory', 'redline', 'wordmap'])
      try {
        assert.equal(draw(atlas, view, { width: 960, height: 600 }).atlas, atlas, name + ' ' + view)
      } catch (error) {
        assert.equal(error.name, 'MissingDataError', name + ' ' + view + ' ' + error)
      }
  }
})

test('the map tells the size of the full model, also when it shows a part', () => {
  const text = (scene) => scene.findings.map((f) => f.text).join(' ')
  assert.match(
    text(draw(bank, 'map')),
    /has 3,073 capabilities on 5 levels\. This picture shows 90 capabilities at level 2\./,
  )
  assert.match(text(draw(bank, 'map', { focus: '5.3' })), /^Card payments has 34 capabilities in 5 parts/)
  const equal = createAtlas({
    name: 'x',
    capabilities: ['a', 'b'].map((n) => ({ name: n, children: [{ name: n + 1 }] })),
  })
  assert.doesNotMatch(text(draw(equal, 'map')), /largest/)
})

test('changes that are not visible are counted on the capability above them', () => {
  const top = bank.with({ level: 2 })
  const old = createAtlas(input.baseline).with({ level: 2 })
  const counts = [...changesBelow(old, top).values()]
  const all = compare(createAtlas(input.baseline), bank).length
  assert.ok(counts.length > 5 && counts.every((n) => n > 0))
  assert.ok(counts.reduce((a, b) => a + b, 0) <= all)
  // A group that moved, and that also lost a child, is in the drawing one time.
  const before = [
    {
      id: 'a',
      name: 'A',
      children: [
        {
          id: 'g',
          name: 'G',
          children: [
            { id: 'x', name: 'X' },
            { id: 'y', name: 'Y' },
          ],
        },
        { id: 'p', name: 'P' },
      ],
    },
    { id: 'b', name: 'B', children: [{ id: 'q', name: 'Q' }] },
  ]
  const after = [
    { id: 'a', name: 'A', children: [{ id: 'p', name: 'P' }] },
    {
      id: 'b',
      name: 'B',
      children: [
        { id: 'q', name: 'Q' },
        { id: 'g', name: 'G', children: [{ id: 'x', name: 'X' }] },
      ],
    },
  ]
  assert.doesNotThrow(() => draw({ roots: after, baseline: before }, 'redline'))
})

test('a model whose domains have different depths keeps one colour for each domain', () => {
  const mixed = createAtlas({
    name: 'x',
    capabilities: [
      { name: 'A' },
      {
        name: 'B',
        children: [{ name: 'B1' }, { name: 'B2', children: [{ name: 'B21' }, { name: 'B22' }] }],
      },
      { name: 'C' },
      { name: 'D', children: [{ name: 'D1' }] },
    ],
  })
  assert.deepEqual(
    mixed.nodes.map((n) => n.name[0] + n.tone),
    ['A0', 'B1', 'B1', 'B1', 'B1', 'B1', 'C2', 'D3', 'D3'],
  )
  for (const view of ['map', 'deep', 'wordmap']) assert.ok(draw(mixed, view).findings.length)
})

test('the deep map gives each capability a place, and shows more of it in a window', () => {
  const { sheet } = viewOf('deep')
  const full = draw(bank, 'deep', { width: 1200, height: 800 })
  const { width, height } = full.figure
  const places = sheet(bank, width, height)
  assert.equal(places.size, 3073)
  for (const n of bank.nodes) {
    const b = places.get(n.id),
      p = n.parent ? places.get(n.parent.id) : { x: 0, y: 0, width, height }
    assert.ok(b.width > 0 && b.height > 0, n.id)
    assert.ok(
      b.x >= p.x - 1e-6 &&
        b.y >= p.y - 1e-6 &&
        b.x + b.width <= p.x + p.width + 1e-6 &&
        b.y + b.height <= p.y + p.height + 1e-6,
      n.id + ' is outside ' + n.parent?.id,
    )
  }
  assert.ok(full.places.size < 200, full.places.size + ' boxes')
  const part = draw(bank, 'deep', {
    width: 1200,
    height: 800,
    window: windowOn(places.get('5.3'), width, height),
  })
  for (const l of bank.find('5.3').children) assert.ok(part.places.has(l.id), l.id)
  assert.ok(!part.places.has('1.1'))
  // Each capability shows its name when a reader opens the one above it.
  for (const n of bank.nodes.filter((q, i) => q.children.length && i % 11 === 0)) {
    const scene = draw(bank, 'deep', {
      width: 1200,
      height: 800,
      window: windowOn(places.get(n.id), width, height),
    })
    for (const l of n.children) assert.ok(scene.places.has(l.id), 'open ' + n.id + ' shows ' + l.id)
  }
})

test('a flight over a sheet begins and ends at its windows, and does not leave the sheet', () => {
  const all = { x: 0, y: 0, width: 1200, height: 800 }
  const a = windowOn({ x: 100, y: 90, width: 40, height: 20 }, 1200, 800),
    b = windowOn({ x: 900, y: 600, width: 90, height: 70 }, 1200, 800)
  near(a.width / a.height, 1.5, 'shape')
  for (const [from, to] of [
    [a, b],
    [all, a],
    [b, all],
    [a, { ...a, width: a.width * 2, height: a.height * 2, x: a.x - a.width / 2, y: a.y - a.height / 2 }],
  ]) {
    const way = flight(from, to)
    assert.ok(way.length > 0)
    for (const k of ['x', 'y', 'width', 'height']) {
      near(way.at(0)[k], from[k], 'begin ' + k)
      near(way.at(1)[k], to[k], 'end ' + k)
    }
    for (let t = 0; t <= 1; t += 0.1) {
      const w = inside(way.at(t), 1200, 800)
      assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.width <= 1200.001 && w.y + w.height <= 800.001)
    }
  }
  // Between two far places the reader first goes up.
  assert.ok(flight(a, b).at(0.5).width > 3 * b.width)
  assert.deepEqual(windowOn({ x: 0, y: 0, width: 1190, height: 10 }, 1200, 800), all)
})
