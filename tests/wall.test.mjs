import assert from 'node:assert/strict'
import { test } from 'node:test'
import { atlasFonts, createAtlas, draw, toPlainSvg, toPptxBytes, toSvg } from '../dist/capviz.js'
import { TextTools } from '../dist/scene/text.js'
import { json, universal } from './samples.mjs'

const bank = createAtlas(universal())
const text = new TextTools(atlasFonts.label)
const wall = (width, height, options = {}) =>
  draw(bank, 'map', { width, height, frame: 'poster', fonts: 'atlas', uid: 'x', ...options })
const plain = (s) => s.replaceAll('&amp;', '&').replaceAll('&#39;', "'").replaceAll('&quot;', '"')

/** The parts of a drawing: each capability with its own shape and its own lines of text. */
function partsOf(scene) {
  const number = (s, key) => Number(new RegExp(' ' + key + '="(-?[\\d.]+)"').exec(s)?.[1])
  return toSvg(scene)
    .split('<g data-cap="')
    .slice(1)
    .map((all) => {
      const part = all.slice(0, all.indexOf('</g>'))
      const shape = /<rect[^>]*data-mark="1"[^>]*>/.exec(part)?.[0] ?? ''
      const texts = [...part.matchAll(/<text([^>]*)>(.*?)<\/text>/g)].map(([, attrs, inside]) => {
        const size = number(attrs, 'font-size'),
          weight = number(attrs, 'font-weight')
        const lines = [...inside.matchAll(/<tspan([^>]*)>([^<]*)/g)].map(([, at, line]) => ({ at, line }))
        return {
          size,
          name: lines.length > 0,
          lines: (lines.length ? lines : [{ at: attrs, line: inside }]).map(({ at, line }) => {
            const wide = text.width(plain(line), size, weight)
            const x = number(at, 'x') - (attrs.includes('"end"') ? wide : 0)
            const y = number(at, 'y')
            return { text: plain(line), x0: x, x1: x + wide, y0: y - size * 0.72, y1: y + size * 0.2 }
          }),
        }
      })
      return {
        id: plain(part.slice(0, part.indexOf('"'))),
        group: part.slice(0, 200).includes('data-group'),
        x: number(shape, 'x'),
        y: number(shape, 'y'),
        width: number(shape, 'width'),
        height: number(shape, 'height'),
        fill: / fill="([^"]*)"/.exec(shape)?.[1],
        texts,
      }
    })
}

/** A name can break after a hyphen of its own, and a long word gets a new hyphen. */
const whole = (lines) => lines.map((l) => l.text).join('')
const letters = (s) => s.replace(/[\s-]/g, '')

function check(scene, least) {
  const { atlas } = scene
  const parts = partsOf(scene)
  const own = new Map(parts.map((p) => [p.id, p]))
  assert.equal(own.size, atlas.nodes.length, 'Each capability is on the page')
  for (const node of atlas.nodes) {
    const part = own.get(node.id)
    const name = part.texts.find((t) => t.name)
    assert.equal(letters(whole(name.lines)), letters(node.name), 'The name is complete')
    assert.ok(name.size >= least, node.name + ' has the size ' + name.size)
    if (part.group) continue
    for (const line of part.texts.flatMap((t) => t.lines)) {
      const inside =
        line.x0 >= part.x &&
        line.x1 <= part.x + part.width + 0.1 &&
        line.y0 >= part.y &&
        line.y1 <= part.y + part.height + 0.1
      assert.ok(inside, 'The text stays in its box: ' + line.text)
    }
  }
  const lines = parts.flatMap((p) => p.texts.flatMap((t) => t.lines)).sort((a, b) => a.y0 - b.y0)
  lines.forEach((a, i) => {
    for (let j = i + 1; j < lines.length && lines[j].y0 < a.y1; j++)
      assert.ok(lines[j].x0 >= a.x1 - 0.1 || lines[j].x1 <= a.x0 + 0.1, a.text + ' is on ' + lines[j].text)
  })
  return parts
}

test('A0 shows each capability of a large model with its full name, in both directions', () => {
  for (const [width, height, least] of [
    [3370, 2384, 7],
    [2384, 3370, 7],
    [4494, 3179, 9.4],
  ]) {
    const scene = wall(width, height)
    assert.equal(scene.atlas.leaves.length, 2230)
    const parts = check(scene, least)
    assert.match(scene.findings[0].text, /3,073 capabilities on 5 levels\. This picture shows all of them/)
    // The boxes of the lowest names, without the names above them and the gaps, take half of the page.
    const used = parts.filter((p) => !p.group).reduce((a, p) => a + p.width * p.height, 0)
    assert.ok(used / (width * height) > 0.45, 'Used: ' + used / (width * height))
    // Each value has its place beside the name.
    assert.ok(parts.every((p) => p.group || p.texts.length === 2))
  }
})

test('no list on the wall map ends far above the end of its box', () => {
  for (const scene of [wall(3370, 2384), wall(2384, 3370)]) {
    const own = new Map(partsOf(scene).map((p) => [p.id, p]))
    const end = (id) => own.get(id).y + own.get(id).height
    for (const card of scene.atlas.nodes.filter((n) => n.depth === 3 && n.children.length)) {
      const last = Math.max(...card.leaves.map((l) => end(l.id)))
      assert.ok(end(card.id) - last < 12, card.name + ' has room below its list')
    }
  }
})

test('the domains and the capabilities keep the order of the model', () => {
  const { places, atlas } = wall(3370, 2384)
  // The reading goes down a column and then to the next column. One row has all domains here.
  const starts = atlas.domains.map((d) => places.get(d.id).x)
  assert.deepEqual(
    starts,
    [...starts].sort((a, b) => a - b),
  )
  for (const parent of atlas.nodes)
    parent.children.forEach((n, i) => {
      if (!i) return
      const a = places.get(parent.children[i - 1].id),
        b = places.get(n.id)
      assert.ok(b.x > a.x + 1 || b.y > a.y, n.name + ' comes after ' + parent.children[i - 1].name)
    })
})

test('a smaller page has a level less, and says how large the page for all levels is', () => {
  for (const [name, width, height, level] of [
    ['A1', 3179, 2245, 4],
    ['A2', 2245, 1587, 3],
    ['A3', 1587, 1123, 3],
  ]) {
    const scene = wall(width, height)
    assert.equal(scene.atlas.options.level, level, name)
    check(scene, 8.5)
    const said = scene.findings.map((f) => f.text).join(' ')
    assert.match(said, new RegExp('This picture shows [\\d,]+ capabilities at level ' + level + '\\.'))
    const times = Number(/A page that is ([\d.]+) times as wide and as high has room for all/.exec(said)[1])
    // The sentence is true: a page of that size shows them all.
    const large = wall(Math.round(width * times), Math.round(height * times))
    assert.equal(large.atlas.leaves.length, 2230, name + ' times ' + times)
  }
  const small = wall(1587, 1123, { detail: 'all' })
  assert.equal(small.atlas.leaves.length, 2230)
  assert.match(small.findings[1].text, /gives the lowest names 8 pixels\. Here they have only \d\.\d\./)
})

test('a wall map with very many domains also has each name in full', () => {
  const names = ['Customer onboarding', 'Payments', 'Regulatory reporting', 'Loan servicing', 'Brand']
  for (const [domains, inside, size, least] of [
    [150, 15, { width: 4000, height: 2800 }, 7],
    [500, 5, { width: 4000, height: 2800 }, 7],
  ]) {
    const roots = Array.from({ length: domains }, (_, i) => ({
      id: 'd' + i,
      name: names[i % 5] + ' ' + i,
      maturity: 1 + (i % 5),
      // One domain in ten has nothing inside.
      children: Array.from({ length: i % 10 ? inside : 0 }, (_, k) => ({
        id: 'c' + i + '-' + k,
        name: names[(i + k) % 5] + ' ' + k,
        maturity: 1 + ((i + k) % 5),
      })),
    }))
    const measures = { maturity: { role: 'maturity', type: 'number', domain: [1, 5] } }
    const scene = draw(createAtlas({ measures, roots }), 'map', { ...size, fonts: 'atlas', uid: 'x' })
    const parts = check(scene, least)
    // A domain with nothing inside has the colour of its value, like all other capabilities.
    const fills = new Set(parts.filter((p) => !p.group || p.id === 'd0').map((p) => p.fill))
    assert.equal(fills.size, 5)
  }
})

test('a small model keeps its normal map, also on a large page', () => {
  const small = json('retail-bank')
  for (const [width, height] of [
    [1200, 800],
    [3370, 2384],
  ]) {
    const scene = draw(small, 'map', { width, height })
    assert.ok(toSvg(scene).includes('scale('), 'The boxes in boxes have one scale')
    assert.equal(scene.places.size, createAtlas(small).nodes.length)
  }
})

test('the wall map also becomes a plain SVG file and a slide', async () => {
  const scene = wall(3370, 2384, { theme: 'print' })
  const svg = await toPlainSvg(scene)
  assert.ok(svg.includes('Cross-border'))
  assert.ok(!/NaN|undefined|Infinity/.test(svg))
  assert.ok((await toPptxBytes([{ scene }])).length > 50_000)
})
