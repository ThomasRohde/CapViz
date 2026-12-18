import { layout, frames } from '../dist/index.js'
import { assess, evaluate, trajectory } from '../dist/evaluation/index.js'
import { fingerprint, geometryId } from '../dist/experiments/hash.js'
import { steps } from '../dist/experiments/sequence.js'
import { read } from './data.mjs'
import { cpus } from 'node:os'

export function runCell(model, options, repeat = 1) {
  const samples = []
  let output, id
  for (let run = 0; run < repeat; run++) {
    const t = performance.now()
    output = layout(model, options)
    samples.push(performance.now() - t)
    const hash = geometryId(output)
    if (id && id !== hash) throw new Error('Nondeterministic geometry')
    id = hash
  }
  samples.sort((a, b) => a - b)
  const { analysis, violations } = evaluate(model, output, options.previous)
  const { decisions, ...stats } = output.stats
  return {
    id,
    width: output.width,
    height: output.height,
    diagnostics: output.diagnostics,
    violations,
    metrics: analysis?.metrics,
    quality: assess(output, analysis, violations),
    settings: output.options,
    auto: output.auto,
    stats,
    medianMs: (samples[Math.floor((repeat - 1) / 2)] + samples[Math.floor(repeat / 2)]) / 2,
    p95Ms: samples[Math.ceil(0.95 * repeat) - 1],
    samples,
  }
}
export function benchmark({
  split = 'development',
  fixture,
  algorithms = ['balanced', 'ordered', 'matched', 'capviz'],
  targets = Object.keys(frames),
  options = {},
  repeat = 1,
  edits = true,
} = {}) {
  const models = read('catalog').filter((d) =>
    fixture ? d.id === fixture : split === 'all' || d.split === split,
  )
  if (!models.length) throw new Error('No matching fixtures')
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 100) throw new Error('Expected 1 to 100 repeats')
  const cells = [],
    sequences = []
  for (const d of models) {
    const m = read(d.id)
    for (const frame of targets) {
      if (!Object.hasOwn(frames, frame)) throw new Error('Unknown target frame ' + frame)
      const common = { ...options, frame: frames[frame] }
      for (const algorithm of algorithms) {
        const row = {
          fixture: d.id,
          modelId: fingerprint(m.roots),
          family: d.family,
          split: d.split,
          frame,
          algorithm,
        }
        try {
          cells.push({ ...row, ...runCell(m, { ...common, algorithm }, repeat) })
        } catch (e) {
          cells.push({ ...row, violations: [{ code: e.code ?? 'engine-error', message: e.message }] })
        }
      }
      if (edits)
        for (const seq of m.editSequences ?? []) {
          for (const mode of ['fresh', 'update']) {
            const results = []
            const violations = [],
              warnings = []
            for (const model of steps(m, seq)) {
              try {
                const l = layout(model, {
                  ...common,
                  algorithm: 'capviz',
                  previous: mode === 'update' ? results.at(-1) : undefined,
                })
                results.push(l)
                violations.push(...evaluate(model, l).violations)
                if (l.stats.fallback) warnings.push({ step: results.length - 1, code: 'fallback' })
              } catch (e) {
                violations.push({
                  step: results.length,
                  code: e.code ?? 'engine-error',
                  message: e.message,
                })
                break
              }
            }
            sequences.push({
              fixture: d.id,
              frame,
              mode,
              sequence: seq.id,
              algorithm: 'capviz',
              hashes: results.map(geometryId),
              ...(common.revision === 'auto' ? { auto: results.map((l) => l.auto) } : {}),
              trajectory: results.length ? trajectory(results) : [],
              violations,
              warnings,
            })
          }
        }
    }
  }
  const summary = {
    cells: cells.length,
    strictFailures: cells.filter((c) => c.violations.length).length,
    fallbacks: cells.filter((c) => c.stats?.fallback).length,
    sequences: sequences.length,
    sequenceFailures: sequences.filter((c) => c.violations.length).length,
  }
  return {
    version: 1,
    environment: { node: process.version, cpu: cpus()[0]?.model, platform: process.platform },
    options,
    repeat,
    summary,
    cells,
    sequences,
  }
}
