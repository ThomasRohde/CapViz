import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, fromTable, parseTable } from '../dist/capviz.js'
import { createWorld, failures } from '../site/play/outage-engine.js'
import { MOST, parts, take, whole } from '../site/play/parts.js'

// A game shows one part of a large model. The part must say the same as the full model.

const load = (file) =>
  createAtlas(JSON.parse(readFileSync(new URL('../models/' + file, import.meta.url), 'utf8')))
const large = load('universal-bank.json'),
  small = load('retail-bank.json')
const cut = (part) => take(large, part, createAtlas)
const total = (atlas, id) => atlas.leaves.reduce((n, c) => n + (atlas.number(id, c) ?? 0), 0)

test('a game shows a small model as it is', () => {
  assert.deepEqual(parts(small), [])
  assert.deepEqual(whole(small), { focus: undefined, level: undefined })
  assert.equal(take(small, whole(small), createAtlas), small)
})

test('a large model starts at the deepest level that a person can read', () => {
  assert.equal(whole(large).level, 2)
  const atlas = cut(whole(large))
  assert.equal(atlas.leaves.length, 90)
  assert.equal(atlas.domains.length, large.domains.length)
  assert.deepEqual(atlas.issues, [])
  assert.ok(Math.abs(total(atlas, 'spend') - total(large, 'spend')) < 1, 'the cost stays the same')
  for (const c of atlas.leaves)
    assert.ok(
      Math.abs(atlas.number('maturity', c) - large.number('maturity', large.find(c.id))) <= 0.051,
      `${c.name} has the mean of what is below it`,
    )
  assert.equal(atlas.baseline.leaves.length, 90, 'the older version has the same level')
  assert.equal(atlas.baseline.name, large.baseline.name)
})

test('one level with too few capabilities gives a dull game, so the next level can be larger', () => {
  const rows = Array.from({ length: 12 }, (_, d) =>
    Array.from({ length: 20 }, (_, c) => `Domain ${d + 1}\tWork ${d + 1}.${c + 1}`),
  ).flat()
  const atlas = createAtlas(fromTable(parseTable('Domain\tCapability\n' + rows.join('\n'))))
  assert.equal(whole(atlas).level, undefined, 'all 240, and not only 12')
  assert.equal(parts(atlas).length, 13, 'the player can also choose one domain')
})

test('each part of a large model has the number of capabilities that the list says, and its own links', () => {
  const all = parts(large)
  assert.ok(all.length > 90)
  const ids = new Set(all.map((p) => p.focus))
  assert.equal(ids.size, all.length, 'no part is there twice')
  for (const p of all) {
    const atlas = cut(p)
    assert.equal(atlas.leaves.length, p.count, p.name)
    assert.ok(p.count >= 2 && p.count <= MOST * 2, `${p.name}: ${p.count}`)
    assert.equal(atlas.name, p.name)
    const own = new Set(atlas.leaves)
    assert.ok(atlas.links.every((l) => own.has(l.from) && own.has(l.to)))
    for (const s of atlas.sets.values()) assert.ok(s.items.every((i) => i.nodes.length))
  }
})

test('the failures of a part are quick to find', () => {
  const atlas = cut(whole(large)),
    start = performance.now()
  assert.ok(failures(createWorld(atlas, { teams: 3, repair: 6, length: 16 })).length > 5)
  assert.ok(performance.now() - start < 1500)
})
