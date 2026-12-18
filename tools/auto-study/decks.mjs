import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { frames, layout, renderSvg } from '../../dist/index.js'
import { fingerprint } from '../../dist/experiments/hash.js'
import { models } from './families.mjs'
import { dir, readJson, save, lock } from './lock.mjs'
import { more } from './rule.mjs'
import { browser } from '../browser.mjs'
import { sheet } from '../plates.mjs'

let state = 2241063
function shuffle(values) {
  const out = [...values]
  for (let j = out.length - 1; j > 0; j--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const i = Math.floor((state / 2 ** 32) * (j + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
const { records } = readJson(dir + 'predictions.json')
const byDrawing = Object.groupBy(
  records.filter((r) => r.flush.svg !== r.adaptive.svg),
  (r) => [r.id, r.flush.svg, r.adaptive.svg].join('/'),
)
const all = Object.values(byDrawing).map((rows) => {
  const row = rows.find((r) => r.auto === 'adaptive') ?? rows[0]
  const kind = row.auto === 'adaptive' ? 'switch' : more(row) ? 'extra' : 'other'
  return { id: row.id, archetype: row.archetype, frame: row.frame, frames: rows.map((r) => r.frame), kind }
})
const other = Object.values(
  Object.groupBy(
    all.filter((p) => p.kind === 'other'),
    (p) => p.archetype,
  ),
).flatMap((group) => shuffle(group).slice(0, 2))
const pairs = shuffle([...all.filter((p) => p.kind !== 'other'), ...other])
const flips = shuffle(Array.from({ length: pairs.length }, (_, i) => i % 6))
const decks = [0, 1, 2].map((j) => {
  const list = shuffle(
    pairs.map((_, pair) => ({
      pair,
      left: (flips[pair] + 1) & (1 << j) ? 'adaptive' : 'flush',
      repeat: false,
    })),
  )
  const count = Math.min(4, Math.floor(list.length / 3))
  const repeats = shuffle(
    list
      .slice(0, count)
      .map((p) => ({ ...p, repeat: true, left: p.left === 'adaptive' ? 'flush' : 'adaptive' })),
  )
  for (const [i, p] of repeats.entries()) list.splice(list.length - 2 * (count - i - 1), 0, p)
  return list
})
for (const i of pairs.keys())
  assert.equal(new Set(decks.map((d) => d.find((p) => p.pair === i && !p.repeat).left)).size, 2)
save(dir + 'key.json', { pairs, decks })
lock('panel', [
  dir + 'families-lock.json',
  dir + 'predictions.json',
  dir + 'key.json',
  'tools/auto-study/measure.mjs',
  'tools/auto-study/decks.mjs',
])
console.log(
  'distinct nonidentical',
  all.length,
  'primary',
  pairs.filter((p) => p.kind === 'switch').length,
  'audit',
  pairs.filter((p) => p.kind !== 'switch').length,
  'pages',
  decks[0].length,
)
const b = await browser()
try {
  const page = await b.newPage()
  const cache = pairs.map((p) => {
    const model = models.find((m) => m.id === p.id)
    const record = records.find((r) => r.id === p.id && r.frame === p.frame)
    return Object.fromEntries(
      ['flush', 'adaptive'].map((revision) => {
        const map = layout(model, { revision, frame: frames[p.frame] })
        assert.equal(fingerprint(renderSvg(map)), record[revision].svg)
        return [revision, map]
      }),
    )
  })
  for (const [i, deck] of decks.entries()) {
    const folder = '.tmp/pair-study/p' + (i + 1) + '/'
    mkdirSync(folder, { recursive: true })
    for (const [j, { pair, left }] of deck.entries()) {
      const maps = cache[pair]
      const w = 812
      const scale = Math.min(
        (w - 26) / Math.max(maps.flush.width, maps.adaptive.width),
        740 / Math.max(maps.flush.height, maps.adaptive.height),
      )
      const h = Math.ceil(scale * Math.max(maps.flush.height, maps.adaptive.height)) + 60
      const path = folder + String(j + 1).padStart(2, '0') + '.png'
      await sheet(
        page,
        path,
        [left, left === 'flush' ? 'adaptive' : 'flush'].map((r) => ({ map: maps[r] })),
        { w, h, sameScale: true, blind: true },
      )
    }
  }
} finally {
  await b.close()
}
