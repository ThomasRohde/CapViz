import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAtlas, defineView, draw, shapes, systemFonts, toSvg, views } from '../dist/capviz.js'
import { paint } from '../dist/office/paint.js'

const atlas = (name) =>
  createAtlas(JSON.parse(readFileSync(new URL('../models/' + name + '.json', import.meta.url), 'utf8')))

/** The place of each line of text that a reader can see. Words that turn are not in the list. */
function wordsOf(scene) {
  const out = []
  const visit = (item) => {
    if (item.kind === 'group') return item.items.forEach(visit)
    if (item.kind !== 'label' || item.turn) return
    for (const { x, y, runs, places } of item.lines) {
      const text = runs.map((r) => r.text).join('')
      if (places || !text.trim() || runs.every((r) => r.alpha < 0.1)) continue
      const width = runs.reduce(
        (sum, r) => sum + systemFonts.label.width(r.text, item.size, r.bold ? 700 : 500),
        0,
      )
      const left = x - (item.anchor === 'middle' ? width / 2 : item.anchor === 'end' ? width : 0)
      // The height of small letters, because two names can stand close together.
      out.push({ text, x: left, y: y - item.size * 0.5, width, height: item.size * 0.5 })
    }
  }
  paint(scene).forEach(visit)
  return out
}
const common = (a, b) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

test('in a small drawing, the words stay inside and do not cover each other', () => {
  for (const name of ['retail-bank', 'city-hospital']) {
    const model = atlas(name)
    for (const view of views)
      for (const [width, height] of [
        [400, 560],
        [640, 366],
        [640, 640],
      ]) {
        let scene
        try {
          scene = draw(model, view, { width, height, fonts: systemFonts })
        } catch (error) {
          if (error.code === 'missing-data') continue
          throw error
        }
        const words = wordsOf(scene)
        const where = [name, view.id, width + 'x' + height].join(' ')
        const out = words.filter(
          (w) => w.x < -3 || w.x + w.width > width + 3 || w.y < -3 || w.y + w.height > height + 3,
        )
        assert.deepEqual(
          out.map((w) => w.text),
          [],
          where + ': outside',
        )
        const pairs = words.flatMap((a, i) =>
          words
            .slice(i + 1)
            .filter((b) => common(a, b) > 0.2 * Math.min(a.width * a.height, b.width * b.height))
            .map((b) => a.text + ' / ' + b.text),
        )
        assert.ok(pairs.length < 3, where + ': ' + pairs.join(', '))
      }
  }
})

test('a view that needs more room is made larger, and shown smaller', () => {
  const seen = []
  const view = defineView({
    id: 'wide',
    title: 'Wide',
    question: 'How wide is it?',
    family: 'structure',
    guide: 'One field for all.',
    least: 500,
    channels: [],
    draw(c) {
      seen.push([Math.round(c.width), Math.round(c.height)])
      if (c.height < 420) c.enlarge = 420 / c.height
      const [first] = c.atlas.leaves
      const box = { x: 0, y: 0, width: c.width, height: c.height }
      c.add(c.cap(first, box, {}, shapes.rect(0, 0, c.width, c.height, { fill: '#123456' })))
    },
  })
  const model = { roots: [{ id: 'a', name: 'A' }] }
  const scene = draw(model, view, { width: 274, height: 174 })
  const [width, height] = seen.at(-1)
  // First, the area of a square of 500. Then, as high as the view asks for.
  assert.ok(Math.abs(seen[0][0] * seen[0][1] - 500 * 500) < 1000)
  assert.ok(Math.abs(height - 420) <= 1 && Math.abs(width / height - 250 / 150) < 0.02)
  assert.match(toSvg(scene), /translate\(12 12\) scale\(0\.35\d*\)/)
  // The place of a capability is in the units of the drawing that the host gets.
  assert.deepEqual(Object.values(scene.places.get('a')).map(Math.round), [12, 12, 250, 150])
  assert.deepEqual(scene.figure, { x: 12, y: 12, width: 250, height: 150 })
  seen.length = 0
  draw(model, view, { width: 1000, height: 700 })
  assert.deepEqual(seen, [[976, 642]].concat(seen.slice(1)))
})

test('the views with a fixed part beside the figure also draw in a very small space', () => {
  const bank = atlas('retail-bank')
  for (const view of ['jigsaw', 'clockwork'])
    for (const [width, height] of [
      [420, 180],
      [240, 160],
      [200, 150],
    ]) {
      const svg = toSvg(draw(bank, view, { width, height }))
      assert.doesNotMatch(svg, /NaN|Infinity|undefined/, view + ' at ' + width)
    }
})
