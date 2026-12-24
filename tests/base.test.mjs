import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as full from '../dist/capviz.js'
import * as base from '../dist/base.js'
import { iris } from '../dist/views/iris.js'

const bank = JSON.parse(readFileSync(new URL('../models/retail-bank.json', import.meta.url), 'utf8'))

/** Each file that a file asks for at once, and the files that these ask for. */
function filesOf(start) {
  const seen = new Set()
  const visit = (url) => {
    if (seen.has(url.href)) return
    seen.add(url.href)
    const code = readFileSync(url, 'utf8')
    for (const [, path] of code.matchAll(/^(?:import|export)\b[^'"]*?['"](\.[^'"]+)['"]/gm))
      visit(new URL(path, url))
  }
  visit(new URL('../dist/' + start, import.meta.url))
  return [...seen].map((href) => href.split('/dist/')[1])
}

test('the small entry loads no view, and no layout engine', () => {
  const files = filesOf('base.js')
  const extra = new Set(['views/view.js', 'views/parts.js', 'views/alive.js'])
  assert.deepEqual(
    files.filter((f) => /^(views|office|algorithms)\//.test(f) && !extra.has(f)),
    [],
  )
  assert.ok(!files.includes('dom/all.js') && !files.includes('dom/element.js'))
  // The same search finds all views from the full entry, so it sees what it must see.
  assert.ok(full.views.every((v) => filesOf('capviz.js').includes('views/' + v.id + '.js')))
})

test('each view has a path of its own, with its id as the name', async () => {
  for (const v of full.views) {
    const own = await import('../dist/views/' + v.id + '.js')
    assert.equal(own[v.id], v)
  }
})

test('the small entry has the same functions, and gives the same drawing', () => {
  const other = Object.keys(base).filter((k) => full[k] !== base[k])
  assert.deepEqual(other.sort(), ['Mounted', 'draw', 'mount'])
  assert.equal(base.toSvg(base.draw(bank, iris)), full.toSvg(full.draw(bank, 'iris')))
  assert.ok(full.Mounted.prototype instanceof base.Mounted)
})

test('the small entry tells where to find a view that has only its id', () => {
  assert.throws(
    () => base.Mounted.prototype.find('iris'),
    (e) => e.code === 'unknown-view' && /capviz\/views\/iris/.test(e.message),
  )
  assert.equal(base.Mounted.prototype.find(iris), iris)
  assert.equal(full.Mounted.prototype.find('iris'), iris)
  assert.throws(() => full.Mounted.prototype.find('nothing'), /No view has the id nothing/)
})
