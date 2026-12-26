import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createAtlas, draw, overview, parseTable, fromTable } from '../dist/capviz.js'

// What a picture may say about links, owners and opened parts, when the model has them at different levels.

const bank = createAtlas(JSON.parse(readFileSync('models/universal-bank.json', 'utf8')))
const words = (scene) => scene.findings.map((f) => f.text).join(' ')
const parts = (name, n) => Array.from({ length: n }, (_, i) => ({ id: name + i, name: `${name} ${i}` }))
const group = (id, n) => ({ id, name: id.toUpperCase(), children: parts(id, n) })

test('a link between two large groups is not a link between their parts', () => {
  const model = { roots: [group('a', 5), group('b', 5)], links: [{ from: 'a', to: 'b', delay: 2 }] }
  const atlas = createAtlas(model)
  assert.equal(atlas.links.length, 0)
  assert.deepEqual(
    atlas.broad.map((l) => [l.from.id, l.to.id]),
    [['a', 'b']],
  )
  // Each part knows its partner at the level where the link stands.
  const { needs, neededBy } = atlas.partners(atlas.find('b3'))
  assert.deepEqual([[...needs].map(([n, delay]) => [n.id, delay]), neededBy.size], [[['a', 2]], 0])
  assert.deepEqual(atlas.degree(atlas.find('a1')), { in: 0, out: 1 })
  assert.deepEqual(atlas.degree(atlas.find('a')), { in: 0, out: 1 })
  assert.equal(atlas.linksBetween('domain')[0].count, 1)
  // At the level of the link, it is a link of the picture.
  assert.equal(atlas.with({ level: 1 }).links.length, 1)
})

test('a picture of links stops at the level where the model has them', () => {
  assert.equal(bank.lastLinked, 3)
  assert.equal(bank.with({ focus: '11' }).lastLinked, 2)
  for (const view of ['freight', 'constellations', 'iceberg']) {
    const scene = draw(bank.with({ focus: '11', level: 3 }), view)
    assert.equal(scene.atlas.options.level, 2, view)
    assert.match(words(scene), /gives its links at level 3, so this picture stops there/, view)
  }
  assert.doesNotMatch(words(draw(bank, 'freight')), /stops there/)
  // These two follow each link where the model gives it, so they are true below that level too.
  for (const view of ['outage', 'shockwave'])
    assert.equal(draw(bank.with({ focus: '11', level: 3 }), view).atlas.options.level, 3, view)
  assert.match(words(draw(bank.with({ focus: '11' }), 'freight', { detail: 'all' })), /213 of 270/)
  // A few links at a group do not stop a picture. It tells which ones it does not have.
  const roots = [group('a', 12), group('b', 12)]
  const links = parts('a', 12).map((p, i) => ({ from: p.id, to: 'b' + i }))
  const mixed = createAtlas({ roots, links: [...links, { from: 'b', to: 'a' }] })
  assert.equal(mixed.lastLinked, 2)
  assert.match(words(draw(mixed, 'freight')), /1 link is between large groups/)
})

test('the nearest owner wins, and a group has all owners of its lowest parts', () => {
  const sheet = (rows) => createAtlas(fromTable(parseTable('ID,Domain,Group,Capability,Owner\n' + rows)))
  const atlas = sheet('1,A,,,Ann\n2,A,B,,Bo\n3,A,B,C,Cy\n4,A,B,D,\n5,A,E,,\n6,A,E,F,\n7,G,,,Gil')
  const owners = (a) => {
    const [set] = [...a.sets.values()].filter((s) => s.role === 'units')
    return Object.fromEntries(
      a.leaves.map((l) => [
        l.name,
        set.items
          .filter((i) => i.nodes.includes(l))
          .map((i) => i.name)
          .join(),
      ]),
    )
  }
  assert.deepEqual(owners(atlas), { C: 'Cy', D: 'Bo', F: 'Ann', G: 'Gil' })
  assert.deepEqual(owners(atlas.with({ level: 2 })), { B: 'Bo,Cy', E: 'Ann', G: 'Gil' })
  assert.deepEqual(owners(atlas.with({ level: 1 })), { A: 'Ann,Bo,Cy', G: 'Gil' })
  assert.deepEqual(owners(atlas.with({ focus: '2' })), { C: 'Cy', D: 'Bo' })
  // A group has the owners of its lowest parts, and an owner of nothing at the lowest level is not one of them.
  const below = sheet('1,A,,,\n2,A,B,,Bo\n3,A,B,C,Cy\n4,A,E,,Eve\n5,G,,,Gil')
  assert.deepEqual(owners(below.with({ level: 1 })), { A: 'Cy,Eve', G: 'Gil' })
  const none = sheet('1,A,,,Ann\n2,A,B,,Bo\n3,A,E,,Eve\n4,G,,,Gil')
  assert.deepEqual(owners(none.with({ level: 1 })), { A: 'Bo,Eve', G: 'Gil' })
})

test('an opened part tells that nothing of the model is there', () => {
  const part = bank.with({ focus: '2' })
  const lost = overview(part).filter((s) => !s.ready)
  assert.ok(lost.length)
  for (const { view, missing } of lost)
    for (const m of missing) {
      assert.equal(m.elsewhere, true, view)
      assert.doesNotMatch(m.hint, /^Add /, view)
    }
  assert.throws(
    () => draw(part, 'loom'),
    /nothing to show here\. No programme works in Product management\./,
  )
  assert.throws(() => draw(createAtlas({ roots: [group('a', 2)] }), 'loom'), /needs more data\. Add a set/)
})
