import { read } from '../cli/data.mjs'
import { layout, frames } from '../dist/index.js'
import { validate } from '../dist/evaluation/index.js'
import { steps } from '../dist/experiments/sequence.js'
import { sheet } from './plates.mjs'
import { browser } from './browser.mjs'
import { gallery } from './render.mjs'
import assert from 'node:assert/strict'

// Fixed positive, neutral and difficult examples. One pixels-per-unit scale
// across all panels of a plate, including both time points in the edit replay.
const cases = [
  ['grid', '4:3'],
  ['telecom', '1:1'],
  ['telecom', '16:9'],
  ['care', '1:1'],
  ['retail-bank-reference', '16:9'],
  ['airline', '16:9'],
  ['mixed-shape-pressure', '16:9'],
  ['enterprise-1700', '16:9'],
  ['factory', '1:1'],
  ['care', '1:1', 5],
  ['care', 'A4', 5],
]
const names = { stable: 'Stable', flush: 'Flush', adaptive: 'Adaptive Flush' }
const b = await browser()
try {
  const page = await b.newPage()
  for (const [id, f, edit] of cases) {
    const model = read(id),
      history = edit ? steps(model, model.editSequences[0]) : [model]
    const columns = Object.entries(names).map(([revision, name]) => {
      let previous
      const entries = []
      for (const [i, m] of history.entries()) {
        const map = layout(m, { revision, frame: frames[f], previous })
        assert.deepEqual(validate(m, map), [])
        previous = map
        const title =
          name + ' · ' + model.name + ' · ' + f + (edit ? ' · ' + (i === edit ? 'After' : 'Before') : '')
        if (!edit || i === edit - 1 || i === edit) entries.push({ map, title })
      }
      return entries
    })
    const entries = columns[0].flatMap((_, i) => columns.map((col) => col[i]))
    const w = id === 'enterprise-1700' ? 1280 : 880
    const h =
      64 +
      Math.ceil(
        ((w - 26) * Math.max(...entries.map((e) => e.map.height))) /
          Math.max(...entries.map((e) => e.map.width)),
      )
    const file = gallery + 'r6-' + id + '-' + f.replace(':', 'x') + (edit ? '-edit' : '') + '.png'
    await sheet(page, file, entries, { cols: 3, w, h, sameScale: true })
    console.log(file)
  }
} finally {
  await b.close()
}
