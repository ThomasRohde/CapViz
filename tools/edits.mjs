import { browser } from './browser.mjs'
import { read, gallery } from './render.mjs'
import { sheet } from './plates.mjs'
import { steps } from '../dist/experiments/sequence.js'
import { layout, frames } from '../dist/index.js'
import { geometry, validate } from '../dist/evaluation/index.js'
import { geometryId } from '../dist/experiments/hash.js'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { randomInt } from 'node:crypto'

const b = await browser()
const dir = 'research/reviews/c4/'
mkdirSync(dir, { recursive: true })
const saved = existsSync(dir + 'manifest.json') ? JSON.parse(readFileSync(dir + 'manifest.json')) : []
const manifest = []
try {
  const page = await b.newPage()
  const specs = [
    ['retail-bank-reference', '1:1', 1],
    ['care', '16:9', 3],
    ['care', '1:1', 5],
    ['care', '4:3', 5],
    ['care', '16:9', 5],
    ['care', 'A4', 5],
  ]
  for (const [index, [id, target, step]] of specs.entries()) {
    const m = read(id),
      seq = m.editSequences[0]
    const models = steps(m, seq)
    const spec = id + '@' + target + '#' + step
    const series = ['hierarchy', 'stable'].map((revision) => {
      let previous
      return models
        .slice(0, step + 1)
        .map((model, i) => {
          const map = layout(model, { revision, previous, frame: frames[target] })
          const name = i ? seq.steps[i - 1].name : 'Initial map'
          if (validate(model, map).length) throw Error('Invalid map')
          const { metrics } = geometry(map, previous)
          previous = map
          return {
            title: (revision === 'stable' ? 'Local repair' : 'Previous method') + '  /  ' + name,
            map,
            metrics,
            revision,
            hash: geometryId(map),
          }
        })
        .slice(-2)
    })
    const num = String(index + 1).padStart(2, '0')
    const flipped = saved[index]?.spec === spec ? saved[index].flipped : !!randomInt(2)
    const rows = (list) => [list[0][0], list[1][0], list[0][1], list[1][1]]
    const columns = flipped ? series.slice().reverse() : series
    const filename = dir + 'pair-' + num + '.png'
    const style = {
      w: id === 'retail-bank-reference' ? 1000 : 800,
      h: id === 'retail-bank-reference' ? 984 : 600,
      sameScale: true,
    }
    await sheet(page, gallery + 'c4-' + num + '.png', rows(series), style)
    await sheet(
      page,
      filename,
      rows(columns).map((e, i) => ({
        ...e,
        title: (i % 2 ? 'B' : 'A') + '  /  ' + (i < 2 ? 'Before' : 'After'),
      })),
      style,
    )
    const sides = columns.map(([prev, { metrics, hash, revision }]) => ({
      metrics,
      hash,
      revision,
      before: prev.hash,
    }))
    manifest.push({ spec, filename, flipped, options: { frame: frames[target], step }, sides })
    console.log(
      spec,
      series.map((s) => [
        s[1].metrics.motion.toFixed(1),
        s[1].metrics.displayType.toFixed(1),
        s[1].metrics.largestHole,
      ]),
    )
  }
  writeFileSync(dir + 'manifest.json', JSON.stringify(manifest, null, 2) + '\n')
} finally {
  await b.close()
}
