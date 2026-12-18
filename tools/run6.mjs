import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { read } from '../cli/data.mjs'
import { frames, layout, renderSvg } from '../dist/index.js'
import { evaluate } from '../dist/evaluation/index.js'
import { steps } from '../dist/experiments/sequence.js'
import { geometryId, fingerprint } from '../dist/experiments/hash.js'
import { browser } from './browser.mjs'

const revisions = ['stable', 'flush', 'adaptive']
const fresh = [],
  edits = []
const repetitions = 3
const round = (x) => Number(x.toFixed(5))
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length
const percentile = (xs, p) => xs.slice().sort((a, b) => a - b)[Math.ceil(p * xs.length) - 1]
const median = (xs) => percentile(xs, 0.5)
const measures = [
  'worstMismatch',
  'rootMismatch',
  'largestHole',
  'holeShare',
  'empty',
  'fragmentation',
  'guides',
  'frameFill',
  'displayType',
  'coverage',
  'orphanRows',
  'stretchedGroups',
  'maxAddedHeight',
  'maxAddedWidth',
  'maxAreaRatio',
]
const motion = ['motion', 'p95Movement', 'bandChanges', 'neighbourRetention', 'relativeMotion']
const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k] === null ? null : round(obj[k])]))
function summary(cells, keys) {
  return Object.fromEntries(
    revisions.map((key) => {
      const rows = cells.map((c) => c[key])
      const list = (k) => rows.map((r) => r[k]).filter((x) => x != null)
      const times = list('ms')
      return [
        key,
        {
          count: rows.length,
          browserBoxes: list('boxes').reduce((a, b) => a + b, 0),
          mean: Object.fromEntries(keys.map((k) => [k, list(k).length ? round(mean(list(k))) : null])),
          median: Object.fromEntries(keys.map((k) => [k, list(k).length ? median(list(k)) : null])),
          timeMs: { median: median(times), p95: percentile(times, 0.95) },
          below13: rows.filter((r) => r.displayType < 13).length,
          doubled: rows.filter((r) => r.maxAreaRatio >= 2).length,
          overPitch: rows.filter((r) => r.maxAddedHeight > 72).length,
          worstAreaRatio: Math.max(...list('maxAreaRatio')),
          worstAddedHeight: Math.max(...list('maxAddedHeight')),
        },
      ]
    }),
  )
}
function paired(cells, keys) {
  return Object.fromEntries(
    ['stable', 'flush'].map((key) => [
      key,
      Object.fromEntries(
        keys.map((k) => {
          const pairs = cells.filter((c) => c[key][k] != null && c.adaptive[k] != null)
          const delta = pairs.map((c) => c.adaptive[k] - c[key][k])
          return [
            k,
            {
              lower: delta.filter((x) => x < 0).length,
              equal: delta.filter((x) => x === 0).length,
              higher: delta.filter((x) => x > 0).length,
            },
          ]
        }),
      ),
    ]),
  )
}

const b = await browser()
try {
  const page = await b.newPage()
  // Every visible label, including all controls and edit states. Coordinates
  // returned by getBBox are local to the translated SVG node.
  async function checkInk(map, svg) {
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
      assert.equal(id, n.id)
      const excess = Math.max(
        -x,
        -y,
        right - n.width,
        bottom - (n.leaf ? n.height : map.options.titleHeight),
      )
      assert.ok(excess <= 0.01, 'Browser text exceeds ' + id + ' by ' + excess + 'px')
    }
    return boxes.length
  }
  async function compare(m, cell, prior) {
    const maps = {}
    const target = prior ? edits : fresh
    const order = target.length % revisions.length
    const variants = [...revisions.slice(order), ...revisions.slice(0, order)]
    const times = { stable: [], flush: [], adaptive: [] }
    for (let i = 0; i <= repetitions; i++) {
      for (const revision of variants) {
        const options = { revision, frame: frames[cell.frame], previous: prior?.[revision] }
        const start = performance.now()
        const map = layout(m, options)
        const elapsed = performance.now() - start
        if (!i) maps[revision] = map
        else {
          times[revision].push(elapsed)
          assert.deepEqual(map, maps[revision])
        }
      }
    }
    for (const revision of revisions) {
      const map = maps[revision]
      assert.equal(map.stats.fallback, false)
      const { analysis, violations } = evaluate(m, map, prior?.[revision])
      assert.deepEqual(violations, [])
      const svg = renderSvg(map)
      const boxes = await checkInk(map, svg)
      const values = {
        ...analysis.metrics,
        holeShare: analysis.metrics.largestHole / (map.width * map.height),
      }
      cell[revision] = {
        width: map.width,
        height: map.height,
        geometry: geometryId(map),
        svg: fingerprint(svg),
        boxes,
        ms: round(median(times[revision])),
        samplesMs: times[revision].map(round),
        finalists: map.stats.finalists,
        ...pick(values, prior ? [...measures, ...motion] : measures),
      }
    }
    cell.rowChanges = maps.adaptive.nodes.filter((n, i) => n.row !== maps.stable.nodes[i].row).length
    target.push(cell)
    return maps
  }
  for (const { id, split } of read('catalog')) {
    const model = read(id)
    for (const frame of Object.keys(frames)) {
      const start = await compare(model, { id, split, frame })
      for (const sequence of model.editSequences ?? []) {
        let prior = start
        const series = steps(model, sequence)
        for (const [i, edit] of sequence.steps.entries())
          prior = await compare(
            series[i + 1],
            { id, split, frame, sequence: sequence.id, step: edit.id },
            prior,
          )
      }
    }
    console.log(id, fresh.length, edits.length)
  }
  const results = {
    revisions,
    frames,
    node: process.version,
    browser: b.version(),
    platform: process.platform,
    protocol:
      'One warmup, then three timed full-layout repeats per cell. Rotate revision order by cell. Each edit continues its own revision. Times in ms. Browser ink threshold 0.01 px. Historical splits are replays.',
    checks: { identicalRepeats: true, violations: 0, fallbacks: 0, inkOverflow: 0 },
    summary: {
      fresh: summary(fresh, measures),
      development: summary(
        fresh.filter((r) => r.split === 'development'),
        measures,
      ),
      historicalHeldOut: summary(
        fresh.filter((r) => r.split === 'held-out'),
        measures,
      ),
      edits: summary(edits, [...measures, ...motion]),
      pairs: paired(fresh, measures),
      editPairs: paired(edits, motion),
      recomposed: fresh.filter((r) => r.rowChanges > 0).length,
      identicalSvg: Object.fromEntries(
        ['stable', 'flush'].map((v) => [v, fresh.filter((r) => r[v].svg === r.adaptive.svg).length]),
      ),
    },
    fresh,
    edits,
  }
  writeFileSync('research/results/r6.json', JSON.stringify(results, null, 2) + '\n')
  console.log(results.summary.recomposed, 'recompositions. All checks passed.')
} finally {
  await b.close()
}
