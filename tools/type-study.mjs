import { browser } from './browser.mjs'
import { read } from './render.mjs'
import { layout, renderSvg, frames } from '../dist/index.js'
import { writeFileSync } from 'node:fs'

const [split = 'development', revision = 'hierarchy', file = 'research/results/c3-type.json'] =
  process.argv.slice(2)
const b = await browser()
try {
  const page = await b.newPage()
  const results = []
  for (const info of read('catalog').filter((x) => x.split === split)) {
    const model = read(info.id)
    for (const [name, frame] of Object.entries(frames)) {
      const l = layout(model, { revision, frame })
      const before = layout(model, { revision: 'guides', frame })
      const row = {
        fixture: info.id,
        frame: name,
        nodes: l.nodes.length,
        multiline: 0,
        rewrapped: 0,
        lineCountChanges: 0,
        geometryChanges: 0,
        boxes: 0,
        overflow: [],
        lineImbalance: [0, 0],
      }
      for (const [i, n] of l.nodes.entries()) {
        const prior = before.nodes[i]
        if (['x', 'y', 'width', 'height'].some((k) => n[k] !== prior[k])) row.geometryChanges++
        if (n.label.lines.length !== prior.label.lines.length) row.lineCountChanges++
        if (n.label.lines.length <= 1) continue
        row.multiline++
        if (n.label.lines.join('|') !== prior.label.lines.join('|')) row.rewrapped++
        for (const [j, alt] of [prior, n].entries()) {
          const w = alt.label.widths
          row.lineImbalance[j] += 1 - Math.min(...w) / Math.max(...w, 1)
        }
      }
      await page.setContent('<!doctype html><meta charset="utf-8">' + renderSvg(l))
      const boxes = await page.evaluate(async () => {
        await document.fonts.ready
        return Array.from(document.querySelectorAll('g[data-id] text'), (e) => {
          const { x, y, width, height } = e.getBBox()
          return { x, y, width, height }
        })
      })
      if (boxes.length !== l.nodes.length) throw Error('Missing SVG text')
      for (const [i, { x, y, width, height }] of boxes.entries()) {
        row.boxes++
        const n = l.nodes[i]
        const right = x + width,
          base = y + height,
          ceiling = n.leaf ? n.height : l.options.titleHeight
        const excess = Math.max(-x, -y, right - n.width, base - ceiling)
        if (excess > 0.01) row.overflow.push({ id: n.id, excess, x, y, right, base })
      }
      results.push(row)
    }
  }
  const sum = (fn) => results.reduce((a, x) => a + fn(x), 0)
  const totals = Object.fromEntries(
    ['nodes', 'multiline', 'rewrapped', 'lineCountChanges', 'geometryChanges', 'boxes'].map((key) => [
      key,
      sum((r) => r[key]),
    ]),
  )
  totals.inkOverflow = sum((r) => r.overflow.length)
  totals.lineImbalance = [0, 1].map((i) => sum((r) => r.lineImbalance[i]) / Math.max(1, totals.multiline))
  console.log(totals, results.flatMap((r) => r.overflow).slice(0, 3))
  writeFileSync(
    file,
    JSON.stringify({ split, revision, chrome: b.version(), totals, results }, null, 2) + '\n',
  )
  if (totals.inkOverflow) process.exitCode = 1
} finally {
  await b.close()
}
