import { read } from '../cli/data.mjs'
import { runCell } from '../cli/benchmark.mjs'
import { layout as compute, frames, renderSvg } from '../dist/index.js'
import { evaluate, trajectory } from '../dist/evaluation/index.js'
import { geometryId } from '../dist/experiments/hash.js'
import { writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
// Keep the archived scaling and neighbour studies on their original revision.
const layout = (model, options) => compute(model, { ...options, revision: 'stable' })
const save = (name, data) =>
  writeFileSync('research/results/' + name + '.json', JSON.stringify(data, null, 2) + '\n')
const env = { node: process.version, cpu: cpus()[0]?.model, platform: process.platform }
const big = read('enterprise-1700')
function prefix(limit) {
  let count = 0
  function take(n) {
    if (count === limit) return []
    if (!n.children?.length) {
      count++
      return [n]
    }
    return [{ ...n, children: n.children.flatMap(take) }]
  }
  return { ...big, roots: big.roots.flatMap(take) }
}
function timing(fn, n) {
  let result
  const ms = []
  for (let k = 0; k <= n; k++) {
    const t = performance.now()
    result = fn()
    if (k) ms.push(performance.now() - t)
  }
  ms.sort((a, b) => a - b)
  return {
    result,
    stats: {
      median: ms[Math.floor(n / 2)],
      p95: ms[Math.ceil(n * 0.95) - 1],
      min: ms[0],
      max: ms.at(-1),
      ms,
    },
  }
}
const scales = []
for (const size of [100, 250, 500, 1000, 1700]) {
  const input = prefix(size)
  const fresh = timing(() => layout(input), size === 1700 ? 21 : 7)
  const map = fresh.result
  const prior = timing(() => layout(input, { previous: map }), 7)
  const analysis = timing(() => evaluate(input, map), 7)
  const svg = timing(() => renderSvg(map), 7)
  const audit = analysis.result
  if (
    audit.violations.length ||
    audit.analysis.metrics.leaves !== size ||
    geometryId(map) !== geometryId(prior.result)
  )
    throw Error('Scale check ' + size)
  const { decisions, ...stats } = map.stats
  console.log(
    size,
    map.nodes.length,
    stats.attempts,
    stats.fallback,
    Math.round(fresh.stats.median),
    Math.round(fresh.stats.p95),
  )
  scales.push({
    size,
    nodes: map.nodes.length,
    frame: map.options.frame,
    width: map.width,
    height: map.height,
    stats,
    metrics: audit.analysis.metrics,
    fresh: fresh.stats,
    unchangedUpdate: prior.stats,
    evaluate: analysis.stats,
    render: svg.stats,
    svgBytes: Buffer.byteLength(svg.result),
  })
}
const stressBudget = []
for (const budget of [0, 5000, 100000, 500000, 800000]) {
  const l = layout(big, { budget })
  const a = evaluate(big, l)
  if (a.violations.length) throw Error('Invalid budget fallback')
  stressBudget.push({
    budget,
    attempts: l.stats.attempts,
    exhausted: l.stats.exhausted,
    fallback: l.stats.fallback,
    hash: geometryId(l),
    width: l.width,
    height: l.height,
  })
}
save('scaling', {
  env,
  description:
    'Depth-first leaf prefixes of the stress tree. Warm-up excluded from each operation. Times in milliseconds.',
  scales,
  stressBudget,
})
const observations = []
for (const { id, family } of read('catalog').filter((x) => x.split === 'development')) {
  const model = read(id)
  for (const [name, frame] of Object.entries(frames)) {
    for (const frontier of [6, 24]) {
      const [control, reserved] = [false, true].map((neighbourRetention) => {
        const run = runCell(model, { frame, frontier, neighbourRetention, revision: 'stable' })
        if (run.violations.length) throw Error('Ablation correctness ' + id)
        const { id: hash, metrics, stats } = run
        return {
          hash,
          metrics,
          matches: stats.heightMatches,
          attempts: stats.attempts,
          fallback: stats.fallback,
        }
      })
      observations.push({
        id,
        family,
        frame: name,
        frontier,
        identical: control.hash === reserved.hash,
        control,
        reserved,
      })
    }
  }
}
save('neighbours', { observations })
for (const frontier of [6, 24]) {
  const same = observations.filter((r) => r.frontier === frontier)
  console.log(
    frontier,
    same.length,
    same.filter((r) => !r.identical).map((r) => r.id + '@' + r.frame),
  )
}
const widths = []
for (const id of [
  'care',
  'retail-bank-reference',
  'deep-and-mixed',
  'gallery-36',
  'mixed-shape-pressure',
]) {
  const model = read(id)
  for (const start of [800, 1200]) {
    const sweep = Array.from({ length: 21 }, (_, i) => start - 10 + i)
    const independent = [],
      updates = []
    for (const maxWidth of sweep) {
      for (const maps of [independent, updates]) {
        const map = layout(model, { maxWidth, previous: maps === updates ? updates.at(-1) : undefined })
        if (evaluate(model, map).violations.length) throw Error('Width check ' + id)
        maps.push(map)
      }
    }
    const pack = (seq) => ({ hashes: seq.map(geometryId), trajectory: trajectory(seq) })
    widths.push({ id, start, widths: sweep, independent: pack(independent), updates: pack(updates) })
  }
}
save('widths', { widths })
