import { browser } from './browser.mjs'
import { sheet } from './plates.mjs'
import { read, gallery } from './render.mjs'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { geometryId } from '../dist/experiments/hash.js'
import { evaluate } from '../dist/evaluation/index.js'
import { layout, frames } from '../dist/index.js'

export const bank = {
  maxWidth: 498,
  fontSize: 10,
  leafWidth: 96,
  leafHeight: 48,
  gap: 8,
  padding: 8,
  titleHeight: 30,
}
const [id, control, change, ...pairs] = process.argv.slice(2)
const option = (key) =>
  ['ordered', 'matched', 'balanced'].includes(key)
    ? { algorithm: key }
    : { algorithm: 'capviz', revision: key }
const dir = 'research/reviews/' + id
mkdirSync(dir, { recursive: true })
const saved = (() => {
  try {
    return JSON.parse(readFileSync(dir + '/manifest.json', 'utf8'))
  } catch {
    return []
  }
})()
const record = []
const b = await browser()
try {
  const page = await b.newPage()
  for (const [index, spec] of pairs.entries()) {
    const [name, target = '16:9'] = spec.split('@')
    const m = read(name)
    const opts = target === '498' ? bank : { frame: frames[target] }
    if (target !== '498' && !opts.frame) throw Error('Unknown target')
    const entries = [control, change].map((revision, i) => {
      const map = layout(m, { ...option(revision), ...opts })
      const { violations, analysis } = evaluate(m, map)
      if (violations.length || map.stats.fallback)
        throw Error(JSON.stringify(violations) + ' or fallback on ' + spec)
      const label =
        {
          ordered: 'Ordered frontier',
          stable: 'Stable',
          flush: 'Flush',
          adaptive: 'Adaptive Flush',
          balanced: 'Balanced rows',
          matched: 'Matched rows',
        }[revision] ?? revision
      return {
        title: (i ? 'B' : 'A') + '  /  ' + label,
        map,
        metrics: analysis.metrics,
        hash: geometryId(map),
        revision,
      }
    })
    const num = String(index + 1).padStart(2, '0')
    const w = Math.min(1160, Math.max(...entries.map((e) => e.map.width)) + 32)
    const h = Math.min(990, Math.max(...entries.map((e) => e.map.height)) + 70)
    const filename = dir + '/pair-' + num + '.png'
    const flipped = saved[index]?.spec === spec ? saved[index].flipped : !!randomInt(2)
    await sheet(page, gallery + id + '-' + num + '.png', entries, { w, h, sameScale: true })
    const sides = flipped ? entries.slice().reverse() : entries
    await sheet(page, filename, sides, { w, h, sameScale: true, blind: true })
    record.push({
      spec,
      filename,
      flipped,
      options: opts,
      identical: entries[0].hash === entries[1].hash,
      sides: sides.map(({ metrics, hash, revision }) => ({ metrics, hash, revision })),
    })
    console.log(
      num,
      spec,
      record.at(-1).identical ? 'same' : 'changed',
      entries.map((e) => [e.metrics.rootMismatch, e.metrics.singletons, e.metrics.largestHole]),
    )
  }
  writeFileSync(dir + '/manifest.json', JSON.stringify(record, null, 2) + '\n')
} finally {
  await b.close()
}
