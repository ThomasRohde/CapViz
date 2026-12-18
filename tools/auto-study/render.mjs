import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { frames, layout, renderSvg } from '../../dist/index.js'
import { fingerprint } from '../../dist/experiments/hash.js'
import { models } from './families.mjs'
import { dir, readJson } from './lock.mjs'
import { sheet } from '../plates.mjs'
import { browser } from '../browser.mjs'

const { cases } = readJson(dir + 'scores.json')
const { records } = readJson(dir + 'predictions.json')
const b = await browser()
try {
  const page = await b.newPage()
  const output = dir + 'plates/'
  mkdirSync(output, { recursive: true })
  for (const c of cases) {
    const m = models.find((m) => m.id === c.id)
    const row = records.find((r) => r.id === c.id && r.frame === c.frame)
    const primary = c.kind === 'switch'
    const entries = ['flush', 'adaptive'].map((revision, i) => {
      const map = layout(m, { revision, frame: frames[c.frame] })
      assert.equal(fingerprint(renderSvg(map)), row[revision].svg)
      const label = i
        ? primary
          ? 'Auto (Adaptive Flush)'
          : 'Adaptive Flush (declined)'
        : primary
          ? 'Flush'
          : 'Auto (kept Flush)'
      return { map, title: label + ' · ' + m.name + ' · ' + c.frames.join(' and ') }
    })
    const width = Math.max(...entries.map((e) => e.map.width))
    const height = Math.max(...entries.map((e) => e.map.height))
    const w = Math.min(1700, Math.max(950, width + 26))
    const h = 64 + Math.ceil((height * (w - 26)) / width)
    const filename = (primary ? '' : 'audit-') + c.id + '-' + c.frame.replace(':', 'x') + '.png'
    await sheet(page, output + filename, entries, { w, h, sameScale: true })
  }
  console.log('Verified and rendered', cases.length, 'pairs')
} finally {
  await b.close()
}
