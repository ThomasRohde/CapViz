// The names in a picture of a slide: each one is complete, none stands on another one, and no block hides one.
import test from 'node:test'
import assert from 'node:assert/strict'

const dist = process.env.CAPVIZ_DIST ?? new URL('../dist', import.meta.url).pathname
const { createAtlas, toSvg } = await import(dist + '/capviz.js')
const { pictureOf } = await import(dist + '/answer/deck-scene.js')

const domains = {
  'Customer and market': [86, 3],
  'Product management': [65, 2.9],
  'Sales and advice': [81, 3],
  'Customer service': [97, 2.9],
  Payments: [188, 2.9],
  'Lending operations': [136, 2.6],
  'Markets and investments': [126, 3.1],
  'Risk management': [128, 3.2],
  'Compliance and financial crime': [115, 2.5],
  'Finance and treasury': [73, 3.5],
  'Technology and data': [275, 2.7],
  'Corporate services': [90, 3.1],
}
const aspects = ['people', 'process', 'data']
/** The number of parts of each domain in a real workbook. Its two longest names meet at the bottom of the circle. */
const real = [7, 7, 8, 7, 7, 7, 7, 8, 7, 7, 9, 9]
const model = (names, parts) => ({
  measures: Object.fromEntries(aspects.map((id) => [id, { role: 'aspect', domain: [1, 5] }])),
  capabilities: names.map((name, i) => ({
    id: `d${i}`,
    name,
    children: Array.from({ length: parts || real[i] }, (_, k) => ({
      id: `d${i}-${k}`,
      name: `Work ${i}.${k}`,
      cost: (domains[name][0] * (k + 1)) / (((parts || real[i]) * ((parts || real[i]) + 1)) / 2),
      maturity: domains[name][1],
      target: 4,
      importance: 1 + ((i + k) % 5),
      people: 2 + (i % 3),
      process: 3,
      data: 1 + (k % 4),
    })),
  })),
})
const picture = (view, names, parts, look = {}) =>
  toSvg(pictureOf(createAtlas(model(names, parts)), { view, ...look }).scene)
/** The lines of text of a picture: the words, the place and the smallest width that they can have. */
const lines = (svg) =>
  [...svg.matchAll(/<text([^>]*)>([^]*?)<\/text>/g)].flatMap(([, attrs, inside]) => {
    const of = (from, key) => new RegExp(` ${key}="([^"]*)"`).exec(from)?.[1]
    const parts = [...inside.matchAll(/<tspan([^>]*)>([^<]*)/g)].map(([, a, text]) => [a, text])
    return (parts.length ? parts : [['', inside]]).map(([own, text]) => {
      const [x, y, size] = ['x', 'y', 'font-size'].map((k) => Number(of(own, k) ?? of(attrs, k)))
      const width = text.length * size * 0.5
      const anchor = of(attrs, 'text-anchor')
      return {
        text,
        y,
        size,
        width,
        left: x - (anchor === 'middle' ? width / 2 : anchor === 'end' ? width : 0),
      }
    })
  })
const all = Object.keys(domains)

// With fewer parts, the iris names each part, and its legend has the domains.
for (const [view, sizes] of [
  ['territory', [0, 3, 5, 7]],
  ['iris', [0, 7, 8]],
])
  test(`the names of the domains around a picture stand free of each other: ${view}`, () => {
    for (const parts of sizes) {
      const words = new Set(
        all.flatMap((n) => [n, ...n.split(' ').map((_, i, w) => w.slice(0, i + 1).join(' '))]),
      )
      const names = lines(picture(view, all, parts, { detail: 2 })).filter((l) => words.has(l.text))
      assert.ok(names.length >= 10, `${names.length} names`)
      for (const [i, a] of names.entries())
        for (const b of names.slice(i + 1))
          assert.ok(
            Math.abs(a.y - b.y) >= Math.min(a.size, b.size) * 0.8 ||
              a.left + a.width <= b.left ||
              b.left + b.width <= a.left,
            `${parts} parts: ${a.text} is on ${b.text}`,
          )
    }
  })

for (const [view, names] of [
  ['orchard', all],
  ['garden', all.slice(0, 9)],
])
  test(`each domain has its complete name in the ${view}`, () => {
    const said = lines(picture(view, names, 4, view === 'garden' ? { detail: 1 } : {}))
    const text = said.map((l) => l.text).join(' ')
    for (const name of names) assert.ok(text.includes(name), `${name}: ${text.slice(0, 900)}`)
  })

test('no high block stands in front of the name of the block behind it', () => {
  const svg = picture('relief', all, 2, { detail: 1 })
  // The numbers of a block are the last line on its roof. The roof of the block in front starts below them.
  const roofs = lines(svg).filter((l) => /^[\d.]+ · [\d.]+$/.test(l.text))
  assert.equal(roofs.length, 12)
  const names = lines(svg).filter((l) => all.some((n) => n.startsWith(l.text)))
  for (const a of roofs)
    for (const b of names)
      if (b.y > a.y && Math.abs(a.left + a.width / 2 - b.left - b.width / 2) < 80)
        assert.ok(b.y - a.y > b.size + 8, `${b.text} at ${b.y} hides ${a.text} at ${a.y}`)
})
