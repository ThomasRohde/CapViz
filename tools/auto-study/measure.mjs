import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { models } from './families.mjs'
import { dir, save, readJson } from './lock.mjs'
import { measure, compare, choose } from './rule.mjs'
import { frames, layout, renderSvg } from '../../dist/index.js'
import { fingerprint } from '../../dist/experiments/hash.js'
import { browser } from '../browser.mjs'

const families = readJson(dir + 'families.json')
const records = [],
  failures = []
let labels = 0
const b = await browser()
try {
  const page = await b.newPage()
  for (const [index, model] of models.entries()) {
    for (const [frame, target] of Object.entries(frames)) {
      try {
        const row = { id: model.id, archetype: families[index].archetype, frame }
        const pair = []
        for (const revision of ['flush', 'adaptive']) {
          const result = measure(model, target, revision)
          const map = result.map
          assert.deepEqual(map, layout(model, { frame: target, revision }))
          const svg = renderSvg(map)
          await page.setContent('<!doctype html><meta charset="utf-8">' + svg)
          const boxes = await page.evaluate(async () => {
            await document.fonts.ready
            return Array.from(document.querySelectorAll('g[data-id] text'), (e) => {
              const { x, y, width, height } = e.getBBox()
              return [e.closest('[data-id]').getAttribute('data-id'), x, y, x + width, y + height]
            })
          })
          assert.equal(boxes.length, map.nodes.length)
          for (const [i, [id, x, y, right, bottom]] of boxes.entries()) {
            const n = map.nodes[i]
            assert.equal(n.id, id)
            assert.ok(
              Math.max(-x, -y, right - n.width, bottom - (n.leaf ? n.height : map.options.titleHeight)) <=
                0.01,
              n.name,
            )
          }
          labels += boxes.length
          row[revision] = { svg: fingerprint(svg), width: map.width, height: map.height, free: result.free }
          pair.push(result)
        }
        const signals = compare(...pair)
        records.push({ ...row, ...signals, auto: choose(signals) })
      } catch (e) {
        failures.push({ id: model.id, frame, reason: e.message.slice(0, 320) })
      }
    }
    if ((index + 1) % 12 === 0) console.log(families[index].archetype, records.length, failures.length)
  }
} finally {
  await b.close()
}
if (failures.length) writeFileSync(dir + 'failures.json', JSON.stringify(failures, null, 2))
assert.deepEqual(failures, [])
assert.equal(records.length, 288)
const report = {
  checks: {
    layouts: records.length * 2,
    repeatMismatches: 0,
    fallback: 0,
    violations: 0,
    inkOverflow: 0,
    labels,
  },
  records,
}
save(dir + 'predictions.json', report)
console.log(report.checks)
for (const [type, rows] of Object.entries(Object.groupBy(records, (r) => r.archetype))) {
  console.log(
    type,
    rows.length,
    'different',
    rows.filter((r) => r.flush.svg !== r.adaptive.svg).length,
    'switches',
    rows.filter((r) => r.auto === 'adaptive').length,
    'more rows',
    rows.filter((r) => r.rows[1] > r.rows[0]).length,
  )
}
