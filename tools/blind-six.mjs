import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { frames, layout, renderSvg } from '../dist/index.js'
import { validate } from '../dist/evaluation/index.js'
import { fingerprint } from '../dist/experiments/hash.js'
import { read } from '../cli/data.mjs'
import { browser } from './browser.mjs'
import { picture } from './render.mjs'
import { sheet } from './plates.mjs'

const probe = process.argv.includes('--new')
const lab = probe ? 'research/reviews/r6-new' : 'research/reviews/r6'
const models = probe ? JSON.parse(readFileSync('research/results/r6-new-models.json', 'utf8')) : null
const path = lab + '/manifest.json'
const { fresh, revisions } = JSON.parse(
  readFileSync(probe ? 'research/results/r6-new.json' : 'research/results/r6.json', 'utf8'),
)
const unique = new Map(),
  identical = []
for (const cell of fresh) {
  const ids = [...new Set(revisions.map((key) => cell[key].svg))].sort()
  const spec = cell.id + '@' + cell.frame
  if (ids.length === 1) {
    identical.push(spec)
    continue
  }
  const key = ids.join(',')
  if (!unique.has(key))
    unique.set(key, {
      specs: [],
      options: ids.map((svg) => ({ svg, revisions: revisions.filter((k) => cell[k].svg === svg) })),
    })
  const item = unique.get(key)
  for (const option of item.options)
    assert.deepEqual(
      option.revisions,
      revisions.filter((k) => cell[k].svg === option.svg),
    )
  item.specs.push(spec)
}
const cases = [...unique.values()]
let seed = probe ? 618024 : 618023
function shuffle(items) {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const j = Math.floor((seed / 2 ** 32) * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
const rotate = (a, i) => [...a.slice(i % a.length), ...a.slice(0, i % a.length)]
const orders = cases.map((c) => shuffle(c.options.map((_, i) => i)))
const panels = [0, 1, 2].map((r) => {
  const sequence = shuffle(cases.map((_, i) => i)).map((index) => ({
    index,
    order: rotate(orders[index], r),
  }))
  // Include two pairs and two triples twice. Leave at least 20 other plates between viewings.
  for (const n of probe ? [] : [2, 3]) {
    const picks = shuffle(sequence.slice(0, 30).filter((q) => q.order.length === n)).slice(0, 2)
    for (const entry of picks)
      sequence.splice(52 + Math.floor(shuffle([0, 2, 4, 6, 8])[0]), 0, {
        index: entry.index,
        order: rotate(entry.order, 1),
        repeat: true,
      })
  }
  return sequence
})
const manifest = {
  protocol:
    'Rank the visible alternatives on hierarchy, spacing, readability, alignment and balance. Ties allowed. Equal SVGs share a rank. Primary score is mean pairwise preference, ties half, averaged by frame, model then family. Repeats excluded. All-identical frames are automatic ties.',
  identical,
  cases,
  panels,
}
mkdirSync(lab, { recursive: true })
if (existsSync(path)) assert.deepEqual(manifest, JSON.parse(readFileSync(path, 'utf8')))
else writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n')
console.log(identical.length, 'automatic ties,', cases.length, 'distinct comparisons')
const b = await browser()
try {
  const page = await b.newPage()
  const cache = new Map()
  for (const [r, deck] of panels.entries()) {
    const dir = (probe ? '.tmp/blind-new/r' : '.tmp/blind-six/r') + (r + 1)
    mkdirSync(dir, { recursive: true })
    for (const [i, { index, order }] of deck.entries()) {
      const { options, specs } = cases[index]
      const [id, f] = specs[0].split('@')
      const images = order.map((j) => {
        const { svg, revisions } = options[j]
        if (!cache.has(svg)) {
          const input = probe ? models.find((m) => m.id === id) : read(id),
            map = layout(input, { frame: frames[f], revision: revisions[0] })
          assert.deepEqual(validate(input, map), [])
          const source = renderSvg(map)
          assert.equal(fingerprint(source), svg)
          cache.set(svg, { width: map.width, height: map.height, source })
        }
        return cache.get(svg)
      })
      const w = order.length === 2 ? 720 : 608
      const scale = Math.min(
        (w - 24) / Math.max(...images.map((m) => m.width)),
        730 / Math.max(...images.map((m) => m.height)),
      )
      const height = Math.ceil(Math.max(...images.map((m) => m.height)) * scale)
      const css =
        '<style>body{display:flex;gap:10px;padding:10px;background:#dfe7ed;color:#17384b}article{background:white;text-align:center;width:' +
        w +
        'px}b{display:block;font:700 19px/34px Arial}section{display:grid;place-items:center;height:' +
        height +
        'px;margin-bottom:12px}</style>'
      const content = images
        .map(
          ({ source, width, height }, k) =>
            '<article><b>' +
            'ABC'[k] +
            '</b><section>' +
            source.replace(
              '<svg ',
              '<svg style="width:' + width * scale + 'px;height:' + height * scale + 'px" ',
            ) +
            '</section></article>',
        )
        .join('')
      await picture(
        page,
        dir + '/' + String(i + 1).padStart(2, '0') + '.png',
        css + content,
        10 + (w + 10) * images.length,
        66 + height,
      )
    }
    console.log('Rendered', dir, deck.length)
  }
  if (probe) {
    const model = models.find((m) => m.id === 'bakery')
    const titles = { stable: 'Stable', flush: 'Flush', adaptive: 'Adaptive Flush' }
    const entries = ['4:3', '1:1'].flatMap((frame) =>
      revisions.map((revision) => ({
        map: layout(model, { frame: frames[frame], revision }),
        title: titles[revision] + ' · Bakery · ' + frame,
      })),
    )
    const w = 736
    const h =
      64 +
      Math.ceil(
        ((w - 26) * Math.max(...entries.map((e) => e.map.height))) /
          Math.max(...entries.map((e) => e.map.width)),
      )
    await sheet(page, 'research/gallery/r6-bakery.png', entries, { cols: 3, w, h, sameScale: true })
  }
} finally {
  await b.close()
}
