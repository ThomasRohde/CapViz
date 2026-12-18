import { readFileSync } from 'node:fs'
const [before, after, alg = 'capviz'] = process.argv.slice(2)
function read(id) {
  return JSON.parse(readFileSync('research/results/' + id + '.json', 'utf8'))
}
const a = read(before),
  b = read(after)
const baseline = a.cells.filter((x) => x.algorithm === alg && !x.stats.fallback)
const pairs = b.cells
  .filter((x) => x.algorithm === 'capviz')
  .flatMap((x) => {
    const y = baseline.find((y) => y.fixture === x.fixture && y.frame === x.frame)
    return y ? [[y, x]] : []
  })
console.log(pairs.length + ' paired cases, ' + pairs.filter(([a, b]) => a.id !== b.id).length + ' changed')
console.log('metric, lower, higher, mean before, mean after')
for (const k of [
  'rootMismatch',
  'worstMismatch',
  'mismatchSum',
  'singletons',
  'raggedness',
  'guides',
  'crossLevel',
  'empty',
  'fragmentation',
  'largestHole',
  'worstHoleFraction',
  'silhouette',
  'coverage',
  'frameFill',
  'displayType',
]) {
  const v = pairs.map(([a, b]) => [a.metrics[k], b.metrics[k]]).filter((x) => x.every(Number.isFinite))
  const avg = (i) => (v.reduce((sum, p) => sum + p[i], 0) / v.length).toFixed(4)
  console.log(
    k,
    v.filter((x) => x[0] > x[1] + 1e-8).length,
    v.filter((x) => x[1] > x[0] + 1e-8).length,
    avg(0),
    avg(1),
  )
}
for (const mode of ['fresh', 'update'])
  console.log(
    mode,
    'mean step motion',
    ...[a, b].map((x) => {
      const steps = x.sequences.filter((s) => s.mode === mode).flatMap((s) => s.trajectory.slice(1))
      return (steps.reduce((s, t) => s + t.stepMovement, 0) / steps.length).toFixed(2)
    }),
  )
for (const frame of ['16:9', '4:3', '1:1', 'A4'])
  console.log(
    frame,
    pairs
      .filter(([a, b]) => a.frame === frame && a.id !== b.id)
      .map(([a]) => a.fixture)
      .join(' '),
  )
