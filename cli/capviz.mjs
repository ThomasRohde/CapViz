#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { layout, renderSvg, frames } from '../dist/index.js'
import { assess, evaluate } from '../dist/evaluation/index.js'
import { manualReference } from '../dist/experiments/manual.js'
import { read } from './data.mjs'
import { benchmark } from './benchmark.mjs'
const help = `CapViz · local capability layout
  capviz list
  capviz layout   [model.json | --fixture ID] [--out layout.json]
  capviz render   [model.json | --fixture ID] [--out map.svg]
  capviz validate [model.json | --fixture ID] [--layout layout.json]
  capviz benchmark [--split development|held-out|all] [--repeat 3] [--out results.json]

Use - to read the model from stdin. Output defaults to stdout.
  --algorithm capviz|balanced|ordered|matched   --frame 16:9|4:3|1:1|A4
  --width PX  --depth N  --config options.json  --previous previous-layout.json
  --budget N  --frontier N  --revision ID
  CapViz revisions include flush (default), stable, adaptive and auto (experimental).
  --revision auto compares Flush and Adaptive Flush on fresh maps. Edits keep the prior choice.
  Auto uses a separate search budget per candidate with the default capviz algorithm.
  --manual uses the September gallery coordinate sheet and fixed settings.
  validate --layout uses the settings saved in that layout.
Benchmark accepts --fixture ID and comma-separated --algorithm and --frame lists.`
const json = (path) => JSON.parse(readFileSync(path === '-' ? 0 : path, 'utf8').replace(/^\uFEFF/, ''))
function main() {
  const options = Object.fromEntries(
    [
      'out',
      'fixture',
      'algorithm',
      'frame',
      'width',
      'depth',
      'config',
      'previous',
      'budget',
      'frontier',
      'layout',
      'split',
      'repeat',
      'revision',
    ].map((k) => [k, { type: 'string' }]),
  )
  const {
    values: v,
    positionals: [cmd, path, ...rest],
  } = parseArgs({
    options: { ...options, manual: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
    allowPositionals: true,
  })
  if (v.help || !cmd || cmd === 'help') return console.log(help)
  if (rest.length) throw new Error('Too many arguments')
  function emit(value) {
    const data = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
    if (v.out) {
      mkdirSync(dirname(v.out), { recursive: true })
      writeFileSync(v.out, data + '\n')
    } else process.stdout.write(data + '\n')
  }
  if (cmd === 'list') {
    if (path || Object.keys(v).some((key) => key !== 'out')) throw new Error('list accepts only --out')
    return emit(read('catalog'))
  }
  if (cmd !== 'benchmark' && (v.split !== undefined || v.repeat !== undefined))
    throw new Error('--split and --repeat are for benchmark only')
  if (v.layout && cmd !== 'validate') throw new Error('--layout is for validation')
  if (v.manual && (path || (v.fixture && v.fixture !== 'gallery-36')))
    throw new Error('--manual is fixed to the gallery-36 model')
  if (v.manual || v.layout) {
    const key = ['config', 'width', 'frame', 'depth', 'budget', 'frontier', 'revision', 'algorithm'].find(
      (k) => v[k] !== undefined,
    )
    if (key) throw new Error((v.layout ? '--layout' : '--manual') + ' uses fixed settings. Remove --' + key)
  }
  const o = v.config ? json(v.config) : {}
  if (!o || Array.isArray(o) || typeof o !== 'object')
    throw new Error('Expected an options object in --config')
  if (v.revision) o.revision = v.revision
  for (const [key, dest] of [
    ['width', 'maxWidth'],
    ['depth', 'depth'],
    ['frontier', 'frontier'],
    ['budget', 'budget'],
  ])
    if (v[key] !== undefined) o[dest] = Number(v[key])
  if (cmd === 'benchmark') {
    if (path || v.manual || v.previous || o.previous !== undefined)
      throw new Error('benchmark takes catalog fixtures and manages its own previous geometry')
    if (o.frame !== undefined || o.algorithm !== undefined)
      throw new Error('For benchmark, choose algorithms and frames with --algorithm and --frame')
    const result = benchmark({
      split: v.split,
      fixture: v.fixture,
      repeat: Number(v.repeat ?? 1),
      algorithms: v.algorithm?.split(',') ?? (o.revision === 'auto' ? ['capviz'] : undefined),
      targets: v.frame?.split(','),
      options: o,
    })
    emit(result)
    if (v.out) console.error(JSON.stringify(result.summary))
    if (result.summary.strictFailures || result.summary.sequenceFailures) process.exitCode = 1
    return
  }
  if (!['layout', 'render', 'validate'].includes(cmd))
    throw new Error('Unknown command. Run capviz --help.')
  if (v.frame) {
    if (!Object.hasOwn(frames, v.frame)) throw new Error('Unknown frame')
    o.frame = frames[v.frame]
  }
  if (v.algorithm) o.algorithm = v.algorithm
  if (v.previous) o.previous = json(v.previous)
  if (!v.fixture && !path && !v.manual) throw new Error('Provide a JSON model or --fixture ID')
  if (v.fixture && path) throw new Error('Choose a file or a fixture')
  const model = v.manual ? read('gallery-36') : v.fixture ? read(v.fixture) : json(path)
  const result = v.layout
    ? json(v.layout)
    : v.manual
      ? manualReference(model, read('manual-gallery'))
      : layout(model, o)
  const { violations, analysis } = evaluate(model, result, o.previous, { looseInsets: !!v.manual })
  if (cmd === 'validate')
    emit({
      ok: !violations.length,
      auto: result?.auto,
      violations,
      metrics: analysis?.metrics,
      quality: result ? assess(result, analysis, violations) : undefined,
      diagnostics: result?.diagnostics,
    })
  else if (cmd === 'layout') emit(result)
  else if (!violations.length) {
    emit(renderSvg(result))
    if (result.auto && v.out)
      console.error('Auto selected ' + result.auto.selected + '. ' + result.auto.reason)
  }
  if (violations.length) {
    console.error(JSON.stringify(violations))
    process.exitCode = 1
  } else if (result.stats?.fallback)
    console.error(result.diagnostics.find((d) => d.code === 'fallback')?.message ?? 'Used balanced rows.')
}
try {
  main()
} catch (e) {
  console.error(JSON.stringify({ code: e.code ?? 'invalid-request', message: e.message, id: e.id }))
  process.exitCode = 2
}
