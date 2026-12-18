import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { defaults, frames } from '../dist/index.js'
const file = 'research/results/freeze.json'
const dirs = ['src/algorithms', 'src/core', 'src/render', 'src/evaluation', 'src/experiments', 'data']
const paths = [
  'src/index.ts',
  'cli/benchmark.mjs',
  'cli/data.mjs',
  ...dirs.flatMap((dir) =>
    readdirSync(dir, { withFileTypes: true })
      .filter((x) => x.isFile() && /\.(ts|json)$/.test(x.name))
      .map((x) => dir + '/' + x.name),
  ),
]
const hashes = Object.fromEntries(
  paths
    .sort()
    .map((path) => [
      path,
      createHash('sha256').update(readFileSync(path, 'utf8').replace(/\r\n/g, '\n')).digest('hex'),
    ]),
)
const plan = {
  version: 1,
  revision: defaults.revision,
  defaults,
  frames,
  hashes,
  protocol: [
    'One candidate after four development cycles. Evaluate 8 held-out families on all four target frames. Run all four algorithms three times per cell. Require deterministic geometry and no hard failures.',
    'Exclude fallback and invalid results from paired preference and algorithm-quality aggregates. Keep failures and timings in the report.',
    'Compare ordered and CapViz at identical scale and label profile. Use the first different frame per family in 16:9, 4:3, 1:1, A4 order. Preserve identical cases as such. Randomize sides. Collect independent visual judgments without scores. Report relative to the sampled pairs only.',
    'Separate candidate scaling and budget experiments from the benchmark. No aesthetic tuning on the held-out split. Record corrections if required.',
  ],
}
if (process.argv.includes('--create')) {
  if (existsSync(file)) throw Error('Freeze already recorded')
  writeFileSync(file, JSON.stringify({ ...plan, recordedAt: new Date().toISOString() }, null, 2) + '\n')
}
const frozen = JSON.parse(readFileSync(file, 'utf8'))
const changed = [...new Set([...Object.keys(hashes), ...Object.keys(frozen.hashes)])].filter(
  (k) => hashes[k] !== frozen.hashes[k],
)
if (changed.length || JSON.stringify(frozen.defaults) !== JSON.stringify(defaults))
  throw Error('Frozen sources changed: ' + changed.join(', '))
console.log(
  'Verified ' + paths.length + ' normalized source and data fingerprints for revision ' + frozen.revision,
)
