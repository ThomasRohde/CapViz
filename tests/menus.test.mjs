import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAtlas, draw, support, toSvg, views } from '../dist/capviz.js'

// All choices of all menus take some minutes: CAPVIZ_MENUS=all node --test tests/menus.test.mjs
const all = process.env.CAPVIZ_MENUS === 'all'
const size = { width: 900, height: 640, uid: 'u' }
const modelOf = (file) => JSON.parse(readFileSync('models/' + file + '.json', 'utf8'))

function* menus(atlas) {
  for (const view of views)
    for (const ch of view.channels) {
      if (!['measure', 'set'].includes(ch.kind) || !support(atlas, view).ready) continue
      const choices =
        ch.kind === 'set'
          ? [...atlas.sets.values()].filter((s) => s.items.length && (ch.accept?.(s) ?? true))
          : [...atlas.measures.values()].filter(
              (m) => m.coverage && (ch.types ?? ['number']).includes(m.type),
            )
      yield { view, key: ch.key, ids: choices.map((c) => c.id) }
    }
}

test('each choice in the menus of a view gives a picture or says what is missing', () => {
  for (const file of ['insurer', 'university']) {
    const atlas = createAtlas(modelOf(file))
    for (const { view, key, ids } of menus(atlas))
      ids.forEach((id, i) => {
        const name = [file, view.id, key, id].join(' ')
        assert.ok(support(atlas, view, { [key]: id }).ready, name + ' keeps its menus')
        // The first choices are often what the view takes itself, so the test draws the last one.
        if (!all && i < ids.length - 1) return
        const svg = toSvg(draw(atlas, view, { ...size, encode: { [key]: id } }))
        assert.ok(!/NaN|undefined|Infinity/.test(svg), name)
      })
  }
})

test('a new choice in a menu gives the same picture as a new atlas with that choice', () => {
  const model = modelOf('retail-bank')
  const used = createAtlas(model)
  const same = (view, options, name) => {
    const svg = toSvg(draw(used, view, { ...size, ...options }))
    assert.ok(!/NaN|undefined|Infinity/.test(svg), name)
    assert.ok(svg === toSvg(draw(createAtlas(model), view, { ...size, ...options })), name + ' is not old')
  }
  for (const view of views) {
    draw(used, view, size)
    same(view, {}, view.id + ' again')
  }
  for (const { view, key, ids } of menus(used))
    for (const id of all ? ids : ids.slice(-1))
      same(view, { encode: { [key]: id } }, [view.id, key, id].join(' '))
})
