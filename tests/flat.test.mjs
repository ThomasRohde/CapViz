import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAtlas, draw, support, toSvg, views } from '../dist/capviz.js'

// A list of names without levels: each capability is a domain. People paste such lists, and a layout that is good
// for ten domains can then need minutes. The limit of time is wide, because the slowest machine must pass too.
const limit = 10_000

/** Capabilities on one level with all kinds of facts. No link goes back, so there is no loop. */
function flat(count) {
  const roots = Array.from({ length: count }, (_, i) => ({
    id: 'c' + i,
    name: 'Capability number ' + i,
    ...{ maturity: 1 + (i % 5), target: 2 + (i % 4), importance: 1 + ((i * 7) % 5) },
    ...{ cost: 1 + ((i * 13) % 90), lead: (i * 3) % 100, visibility: (i * 11) % 100 },
    ...{ automation: (i * 17) % 100, assessed: '2026-0' + (1 + (i % 9)) + '-01' },
    ...{ restart: 1 + (i % 20), tolerance: 4 + (i % 40), load: [60 + (i % 80), 90, 70, 100 + (i % 20)] },
  }))
  const set = (items, every) => ({
    items: Array.from({ length: items }, (_, k) => ({
      id: 's' + every + '-' + k,
      name: 'Item ' + every + '-' + k,
      capabilities: roots.filter((_, i) => i % every === k).map((r) => r.id),
      ...{ start: '2026-0' + (1 + (k % 6)), end: '2027-0' + (1 + (k % 8)) },
    })),
  })
  const score = { type: 'number', domain: [1, 5] }
  return {
    asOf: '2026-12',
    measures: {
      maturity: { role: 'maturity', ...score },
      target: { role: 'target', ...score },
      importance: { role: 'importance', ...score },
      cost: { role: 'cost', aggregate: 'sum' },
      ...Object.fromEntries(
        ['lead', 'visibility', 'automation', 'restart', 'tolerance'].map((role) => [role, { role }]),
      ),
      assessed: { role: 'assessed', type: 'date' },
      load: { role: 'load', type: 'series', limit: 100 },
    },
    roots,
    links: roots.flatMap((_, i) =>
      [i + 1 + ((i * 31) % 97), i + 2 + ((i * 17) % 61)]
        .filter((to) => to < count)
        .map((to) => ({ from: 'c' + i, to: 'c' + to, delay: 1 + (i % 9) })),
    ),
    sets: {
      units: { role: 'units', ...set(8, 8) },
      programmes: { role: 'programmes', ...set(6, 50) },
      systems: { role: 'systems', ...set(12, 60) },
      products: { role: 'products', ...set(6, 9) },
      goals: { role: 'goals', ...set(5, 40) },
      risks: { role: 'risks', ...set(6, 30) },
    },
  }
}

/** Draw a view, and give the scene with the time that it needs. */
function timed(atlas, view, size) {
  const start = performance.now()
  const scene = draw(atlas, view, { ...size, fonts: 'atlas', uid: 'x' })
  const time = performance.now() - start
  assert.ok(time < limit, view + ' needs ' + Math.round(time) + ' ms for ' + atlas.leaves.length + ' names')
  return scene
}
const page = { width: 1200, height: 800 }

test('each view draws a list of 600 names without levels', () => {
  const atlas = createAtlas(flat(600))
  const drawn = views.filter((v) => support(atlas, v).ready)
  assert.ok(drawn.length > 40, 'The model has the facts for ' + drawn.length + ' views')
  for (const view of drawn) {
    const scene = timed(atlas, view.id, page)
    assert.doesNotMatch(toSvg(scene), /NaN|Infinity|undefined/, view.id)
  }
})

test('the views with a place for each name also draw 3,000 names without levels', () => {
  const { measures, roots } = flat(3000)
  const atlas = createAtlas({
    measures,
    roots: roots.map(({ id, name, maturity, cost }) => ({ id, name, maturity, cost })),
  })
  for (const view of ['map', 'territory', 'jigsaw']) {
    const scene = timed(atlas, view, page)
    assert.equal(scene.places.size, 3000, view)
  }
})
