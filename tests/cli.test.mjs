import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { read } from '../cli/data.mjs'
import { geometryId } from '../dist/experiments/hash.js'
import { layout, renderSvg } from '@trohde/capviz'
import { validate } from '@trohde/capviz/evaluation'
import { steps } from '@trohde/capviz/experiments'

mkdirSync('.tmp', { recursive: true })
const tmp = mkdtempSync('.tmp/capviz-cli-')
function call(args, code = 0, input) {
  const result = spawnSync(process.execPath, ['cli/capviz.mjs', ...args], {
    windowsHide: true,
    encoding: 'utf8',
    input,
    maxBuffer: 16000000,
  })
  assert.equal(result.status, code, result.stderr + ' ' + result.stdout.slice(0, 200))
  return result
}
function output(args, code = 0, input) {
  return JSON.parse(call(args, code, input).stdout)
}
test('catalog, stdin model, external configuration, output path and independent validation', () => {
  const list = output(['list'])
  assert.equal(list.length, 26)
  const families = new Map()
  for (const c of list) {
    assert.ok(!families.has(c.family) || families.get(c.family) === c.split)
    families.set(c.family, c.split)
  }
  const path = join(tmp, 'bank-layout.json')
  const m = read('matched-bank')
  const config = { leafWidth: 96, leafHeight: 48, gap: 8, padding: 8, titleHeight: 30, fontSize: 10 }
  writeFileSync(join(tmp, 'settings.json'), JSON.stringify(config))
  call(
    ['layout', '-', '--width', '498', '--config', join(tmp, 'settings.json'), '--out', path],
    0,
    JSON.stringify(m),
  )
  const l = JSON.parse(readFileSync(path))
  assert.equal(l.options.revision, 'flush')
  assert.equal(l.width, 488)
  assert.equal(l.height, 568)
  assert.equal(output(['validate', 'data/matched-bank.json', '--layout', path]).ok, true)
  l.nodes.at(-1).x += 500
  writeFileSync(path, JSON.stringify(l))
  assert.equal(output(['validate', '--fixture', 'matched-bank', '--layout', path], 1).ok, false)
})
test('SVG, escaped content, manual reference and tested package exports', () => {
  const m = { id: 'a', name: 'A & B' }
  assert.equal(call(['render', '-'], 0, JSON.stringify(m)).stdout.trim(), renderSvg(layout(m)))
  assert.equal(output(['validate', '--manual']).ok, true)
  assert.match(call(['render', '--manual']).stdout, /Hand composition/)
  assert.deepEqual(validate(m, layout(m)), [])
})
test('adaptive CLI output validates and corrupt fit metadata cannot seed another run', () => {
  const path = join(tmp, 'adaptive.json')
  const args = ['--fixture', 'telecom', '--revision', 'adaptive', '--frame', '1:1']
  const l = output(['layout', ...args])
  assert.equal(l.options.revision, 'adaptive')
  writeFileSync(path, JSON.stringify(l))
  const check = ['validate', '--fixture', 'telecom', '--layout', path]
  assert.equal(output(check).ok, true)
  l.nodes.find((n) => n.fit).fit.height++
  writeFileSync(path, JSON.stringify(l))
  assert.equal(output(check, 1).ok, false)
  assert.match(call(['layout', ...args, '--previous', path], 2).stderr, /invalid-previous/)
})
test('previous geometry works across CLI calls', () => {
  const m = read('care'),
    series = steps(m, m.editSequences[0])
  const previous = output(['layout', '--fixture', 'care'])
  const path = join(tmp, 'prior.json')
  writeFileSync(path, JSON.stringify(previous))
  const next = output(['layout', '-', '--previous', path], 0, JSON.stringify(series[1]))
  assert.equal(geometryId(next), geometryId(layout(series[1], { previous })))
  assert.ok(next.stats.priorCandidates > 0)
})
test('flags distinguish invalid input, infeasibility, overflow and successful fallback', () => {
  for (const [args, msg] of [
    [['layout', '--fixture', 'port', '--width', '80'], 'width-infeasible'],
    [['layout', '--fixture', 'port', '--frame', 'wide'], 'Unknown frame'],
    [['layout', '--fixture', 'port', '--algorithm', 'unknown'], 'invalid-algorithm'],
    [['benchmark', '--repeat', '0'], '1 to 100'],
  ])
    assert.ok(call(args, 2).stderr.includes(msg))
  const bad = join(tmp, 'overflow.json')
  writeFileSync(bad, '{"leafHeight":5}')
  const failed = call(['render', '--config', bad, '--fixture', 'care'], 1)
  assert.equal(failed.stdout, '')
  assert.match(failed.stderr, /label-overflow/)
  const fallback = output(['validate', '--fixture', 'care', '--budget', '1'])
  assert.equal(fallback.ok, true)
  assert.equal(fallback.quality.comparable, false)
  assert.ok(fallback.diagnostics.some((x) => x.code === 'fallback'))
})
test('fixed drawings and benchmark runs reject settings that would otherwise be ignored', () => {
  const path = join(tmp, 'saved-layout.json')
  writeFileSync(path, JSON.stringify(layout(read('port'))))
  const saved = ['validate', '--fixture', 'port', '--layout', path]
  assert.equal(output(saved).ok, true)
  for (const [args, msg] of [
    [[...saved, '--width', '50'], 'uses fixed settings'],
    [['render', '--manual', '--budget', '1'], 'uses fixed settings'],
    [['layout', '--manual', '--fixture', 'port'], 'fixed to the gallery-36 model'],
    [['benchmark', 'data/port.json'], 'takes catalog fixtures'],
    [['benchmark', '--previous', path], 'previous geometry'],
    [['layout', '--fixture', 'port', '--repeat', '2'], 'for benchmark only'],
  ])
    assert.ok(call(args, 2).stderr.includes(msg))
})
test('experimental Auto works through the CLI for fresh, saved, incremental and benchmark layouts', () => {
  const args = ['--fixture', 'telecom', '--revision', 'auto', '--frame', '1:1']
  const first = output(['layout', ...args])
  assert.equal(first.options.revision, 'auto')
  assert.equal(first.auto.selected, 'adaptive')
  assert.equal(call(['render', ...args]).stdout.trim(), renderSvg(first))
  const saved = join(tmp, 'auto.json')
  writeFileSync(saved, JSON.stringify(first))
  assert.deepEqual(output(['validate', '--fixture', 'telecom', '--layout', saved]).auto, first.auto)
  const next = output(['layout', ...args, '--previous', saved])
  assert.equal(next.auto.selected, 'adaptive')
  assert.match(next.auto.reason, /previous revision/)
  const report = output(['benchmark', ...args])
  assert.equal(report.cells.length, 1)
  assert.deepEqual(report.cells[0].auto, first.auto)
  assert.match(call(['layout', ...args, '--algorithm', 'balanced'], 2).stderr, /Auto requires/)
})
test('benchmark reports per-run quality and deterministic identity', () => {
  const small = output([
    'benchmark',
    '--fixture',
    'port',
    '--frame',
    '16:9,A4',
    '--algorithm',
    'capviz,ordered',
    '--repeat',
    '2',
  ])
  assert.equal(small.summary.cells, 4)
  assert.equal(small.summary.strictFailures, 0)
  for (const c of small.cells) {
    assert.equal(c.samples.length, 2)
    assert.equal(c.medianMs, (c.samples[0] + c.samples[1]) / 2)
    assert.equal(c.quality.comparable, true)
  }
})
