/**
 * The answers about owners and projects, checked with an own calculation from the JSON of the model. A picture of a
 * higher level or of an opened part must say the same as the lowest level of the full model.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAtlas, draw, support, toSvg, views } from '../dist/capviz.js'

const load = (name) => JSON.parse(readFileSync(new URL(`../models/${name}.json`, import.meta.url)))
const bank = load('universal-bank'),
  retail = load('retail-bank')
const size = { width: 1200, height: 800 }
const scene = (model, view, options = {}) => {
  const { level, focus, ...more } = options
  const atlas = createAtlas(model).with({ level, focus })
  return draw(atlas, view, { ...size, ...more })
}
const says = (...args) => scene(...args).findings.map((f) => f.text)
const texts = (...args) =>
  [...toSvg(scene(...args)).matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(([, t]) => t.replace(/<[^>]*>/g, ''))

/** The lowest capabilities of a model, each with those above it, read without the library. */
function lowest(model) {
  const out = []
  const walk = (n, above) =>
    n.children?.length ? n.children.forEach((c) => walk(c, [n, ...above])) : out.push({ n, above })
  model.roots.forEach((r) => walk(r, []))
  return out
}
const inside = ({ n, above }, id) => n.id === id || above.some((x) => x.id === id)

/** What each owner has: the nearest owner wins, and two owners of one capability share its money. */
function owned(model, focus) {
  const names = new Map()
  for (const i of model.sets.units.items)
    for (const id of i.capabilities) names.set(id, [...(names.get(id) ?? []), i.name])
  const all = lowest(model).filter((l) => focus === undefined || inside(l, focus))
  const loads = new Map()
  for (const { n, above } of all) {
    const near = [n, ...above].find((x) => names.has(x.id))
    const own = near ? names.get(near.id) : []
    for (const name of own) {
      const l = loads.get(name) ?? { name, count: 0, money: 0 }
      l.count++
      l.money += (n.spend ?? 0) / own.length
      loads.set(name, l)
    }
  }
  const total = all.reduce((a, { n }) => a + (n.spend ?? 0), 0)
  return { all: all.length, total, loads: [...loads.values()] }
}
const short = (v) =>
  (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('en-GB', {
    maximumFractionDigits: 1,
  })

for (const [name, model, levels] of [
  ['universal bank', bank, [1, 2, 3, 5]],
  ['retail bank', retail, [1, 2, 3]],
])
  test(`Jugglers: the money and the number of each owner are the same at each level of the ${name}`, () => {
    const { all, total, loads } = owned(model)
    assert.ok(Math.abs(loads.reduce((a, l) => a + l.money, 0) - total) < 1e-6, 'the parts add up')
    const most = [...loads].sort((a, b) => b.count - a.count)[0]
    const few = []
    for (const l of [...loads].sort((a, b) => b.money - a.money)) {
      if (few.reduce((a, x) => a + x.money, 0) >= total / 2) break
      few.push(l)
    }
    const part = Math.round((100 * few.reduce((a, x) => a + x.money, 0)) / total)
    const first = new Set()
    for (const level of levels) {
      const said = says(model, 'jugglers', { level })
      first.add(said.join(' '))
      assert.match(
        said[0],
        new RegExp(`^${most.name} has the most: ${most.count} of (the )?${short(all)} `),
      )
      assert.ok(
        said.some((s) =>
          s.startsWith(`${few.length} of ${loads.length} owners have ${part}% of the money`),
        ),
        said.join('\n'),
      )
      const shown = texts(model, 'jugglers', { level })
      for (const l of loads) {
        assert.ok(shown.includes(String(l.count)), `${l.name} has ${l.count} at level ${level}`)
        assert.ok(
          shown.includes(short(l.money) + ' million euro'),
          `${l.name}: ${l.money} at level ${level}`,
        )
      }
    }
    assert.equal(first.size, 1, 'one answer for all levels')
  })

test('Jugglers: a ball has only the part of its owner', () => {
  // The first two have 1 and 3 of the 4 capabilities, so the areas of their balls are 1 to 3.
  const model = {
    roots: [
      {
        id: 'a',
        name: 'Alpha',
        children: ['1', '2', '3', '4'].map((k) => ({ id: 'a' + k, name: 'Part ' + k, cost: 5 })),
      },
      {
        id: 'b',
        name: 'Beta',
        children: [
          { id: 'b1', name: 'Part 5' },
          { id: 'b2', name: 'Part 6' },
        ],
      },
    ],
    measures: { cost: { role: 'cost' } },
    sets: {
      units: {
        role: 'units',
        items: [
          { id: 'x', name: 'Ann', capabilities: ['a1'] },
          { id: 'y', name: 'Bo', capabilities: ['a2', 'a3', 'a4', 'b1'] },
        ],
      },
    },
  }
  const radii = [
    ...toSvg(scene(model, 'jugglers', { level: 1 })).matchAll(
      /data-cap="a"[^>]*>.*?<circle[^>]* r="([\d.]+)"/g,
    ),
  ]
    .map((m) => Number(m[1]))
    .sort((p, q) => p - q)
  assert.equal(radii.length, 2)
  assert.ok(Math.abs((radii[1] / radii[0]) ** 2 - 3) < 0.05, radii.join(' '))
  const said = says(model, 'jugglers', { level: 1 }).join(' ')
  assert.match(said, /Bo has the most: 4 of 6 capabilities/)
  assert.match(said, /Nobody owns Part 6\./)
  // Without a cost for the capabilities of Beta, nobody knows their money.
  assert.ok(texts(model, 'jugglers').includes('Cost not known'))
})

test('Jugglers: an opened part counts what is inside it', () => {
  for (const focus of ['2', '11', '9.4']) {
    const { all, loads } = owned(bank, focus)
    const most = [...loads].sort((a, b) => b.count - a.count)[0]
    const [first] = says(bank, 'jugglers', { focus })
    const name = createAtlas(bank).with({ focus }).name
    assert.ok(first.startsWith(most.name), first)
    assert.match(first, new RegExp(loads.length > 1 ? `: ${most.count} of the ${all} ` : ` all ${all} `))
    assert.ok(first.includes(' in ' + name), first)
  }
})
