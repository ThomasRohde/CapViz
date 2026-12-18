import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { defaults, frames } from '../dist/index.js'
const auto = process.argv.includes('--auto')
const published = auto || process.argv.includes('--published')
const run6 = published || process.argv.includes('--run6')
const file = auto
  ? 'research/results/auto-v1-freeze.json'
  : published
    ? 'research/results/flush-default-freeze.json'
    : run6
      ? 'research/results/r6-freeze.json'
      : 'research/results/freeze.json'
const dirs = ['src/algorithms', 'src/core', 'src/render', 'src/evaluation', 'src/experiments', 'data']
const paths = [
  'src/index.ts',
  ...(auto
    ? [
        'tools/verify-auto.mjs',
        'tools/auto-study/archive.mjs',
        'tools/auto-study/score.mjs',
        'research/auto-study/panel-lock.json',
        'research/auto-study/inputs.jsonl',
        'cli/capviz.mjs',
      ]
    : []),
  ...(published
    ? [
        'src/research/archetypes.ts',
        'tools/replay-six.mjs',
        'tools/score-six.mjs',
        'tools/probe-six.mjs',
        'tools/blind-six.mjs',
        'research/results/r6-new-models.json',
      ]
    : []),
  ...(run6 ? ['tools/freeze.mjs'] : []),
  'cli/benchmark.mjs',
  'cli/data.mjs',
  ...(run6
    ? [
        'tools/run6.mjs',
        'tools/run6-plates.mjs',
        'tools/plates.mjs',
        'tools/render.mjs',
        'tools/browser.mjs',
        'package-lock.json',
      ]
    : []),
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
  revision: published ? 'flush' : run6 ? 'adaptive' : defaults.revision,
  defaults,
  frames,
  hashes,
  protocol: auto
    ? [
        'Flush remains the default. Auto v1 is experimental. The original source and study are preserved at c7300737.',
        'Replay the historical drawings and all 288 Auto predictions using the original input hashes and frozen rule.',
      ]
    : published
      ? [
          'Publication snapshot with Flush as the default. The original Run 6 snapshot remains at a1935d9.',
          'Replay every recorded drawing, using the default for Flush. Keep Auto offline.',
        ]
      : run6
        ? [
            'Replay all catalog fixtures at all four frames with Stable, Flush and Adaptive Flush. Both historical splits have been inspected.',
            'Use one warmup, three timed identical layouts and independent validation. Follow each revision through the full edit sequence.',
            'Reject hard violations, fallback and browser ink overflow. Report paired metrics and common-scale renders. No preference votes inferred.',
          ]
        : [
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
if (
  changed.length ||
  JSON.stringify(frozen.defaults) !== JSON.stringify(defaults) ||
  frozen.revision !== plan.revision ||
  JSON.stringify(frozen.frames) !== JSON.stringify(frames)
)
  throw Error('Frozen sources changed: ' + changed.join(', '))
console.log(
  'Verified ' + paths.length + ' normalized source and data fingerprints for revision ' + frozen.revision,
)
