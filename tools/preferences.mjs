import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { read } from '../cli/data.mjs'

const file = (path) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
const average = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)
function normalize(path) {
  const data = file(path)
  if (data.kind === 'capviz.preferences' && data.version === 1) {
    const list = []
    for (const type of ['human', 'agent'])
      for (const x of data[type]) {
        if (x.reviewer.type !== type) throw Error('Preference role does not match its provenance')
        list.push(x)
      }
    return list
  }
  if (data.version !== 1 || !data.experiment || data.manifest !== 'manifest.json')
    throw Error('Expected CapViz preference export or archived reviewer record')
  const pairs = file(join(dirname(path), 'manifest.json'))
  const catalog = read('catalog')
  return data.votes.map((vote) => {
    const pair = pairs[vote.pair - 1]
    const source = catalog.find((d) => d.id === pair.spec.split('@')[0])
    if (!source) throw Error('Missing fixture for ' + pair.spec)
    return {
      ...vote,
      reviewer: data.reviewer,
      source,
      pairId: data.experiment + '/' + pair.spec,
      sides: pair.sides.map((s) => ({ ...s, variant: s.revision === 'stable' ? 'capviz' : s.revision })),
    }
  })
}
function counts(votes) {
  const n = (type) => votes.filter((x) => x.result === type).length
  const wins = n('win'),
    losses = n('loss')
  return {
    n: votes.length,
    wins,
    losses,
    ties: n('tie'),
    neither: n('reject both'),
    net: votes.length ? (wins - losses) / votes.length : null,
  }
}
function grouped(rows, key) {
  const groups = new Map()
  for (const row of rows) {
    const id = key(row)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(row)
  }
  return [...groups].map(([id, x]) => ({ id, ...counts(x) }))
}
// Resample whole families so a prolific model or a collection of near-twins
// cannot supply extra independent draws. This interval is exploratory only.
function bootstrap(nets) {
  if (nets.length < 2) return null
  let seed = 182603
  const sample = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return nets[Math.floor((seed / 4294967296) * nets.length)]
  }
  const xs = Array.from({ length: 5000 }, () => average(nets.map(sample))).sort((a, b) => a - b)
  return [xs[124], xs[4874]]
}
const direction = {
  worstMismatch: -1,
  rootMismatch: -1,
  guides: 1,
  crossLevel: 1,
  largestHole: -1,
  empty: -1,
  orphanRows: -1,
  fragmentation: -1,
  silhouette: -1,
  frameFill: 1,
  displayType: 1,
  coverage: 1,
  motion: -1,
  p95Movement: -1,
  neighbourRetention: 1,
}
function predictor(rows) {
  return Object.entries(direction).map(([field, sign]) => {
    const judged = []
    for (const v of rows) {
      if (!['win', 'loss'].includes(v.result)) continue
      const a = v.a.metrics[field],
        b = v.b.metrics[field]
      if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) < 1e-8) continue
      judged.push({
        ok: (a - b) * sign > 0 === (v.result === 'win'),
        id: v.source.family,
        model: v.source.id,
      })
    }
    const byFamily = [...new Set(judged.map((x) => x.id))].map((id) =>
      average(judged.filter((x) => x.id === id).map((x) => Number(x.ok))),
    )
    return {
      field,
      criterion: sign > 0 ? 'higher' : 'lower',
      decisive: judged.length,
      agree: judged.filter((v) => v.ok).length,
      familyMeanAgreement: average(byFamily),
      disagreements: [...new Set(judged.filter((v) => !v.ok).map((v) => v.model))],
    }
  })
}
export function summarize(
  records,
  { candidate = 'capviz', control = 'ordered', role = 'human', split } = {},
) {
  if (!['human', 'agent'].includes(role) || candidate === control)
    throw Error('Use one role and two different variants')
  const rows = [],
    seen = new Map()
  let excluded = 0,
    repeats = 0,
    repeatAgreements = 0
  for (const x of records) {
    if (x.reviewer.type !== role || (split && x.source.split !== split)) {
      excluded++
      continue
    }
    const index = x.sides.findIndex((s) => s.variant === candidate)
    if (index < 0 || x.sides.length !== 2 || x.sides[1 - index].variant !== control) {
      excluded++
      continue
    }
    if (!['A', 'B', 'tie', 'reject both'].includes(x.choice)) throw Error('Unknown preference')
    const result = ['tie', 'reject both'].includes(x.choice)
      ? x.choice
      : (index === 0 ? 'A' : 'B') === x.choice
        ? 'win'
        : 'loss'
    const id = JSON.stringify([x.reviewer.id, x.pairId])
    if (seen.has(id)) {
      repeats++
      if (seen.get(id) === result) repeatAgreements++
      continue
    }
    seen.set(id, result)
    rows.push({ ...x, result, a: x.sides[index], b: x.sides[1 - index] })
  }
  const families = grouped(rows, (x) => x.source.family)
  const nets = families.map((x) => x.net)
  return {
    version: 1,
    role,
    candidate,
    control,
    split: split ?? 'all',
    excluded,
    repeats,
    repeatAgreements,
    total: counts(rows),
    families,
    reviewers: grouped(rows, (x) => x.reviewer.id),
    equalFamilyNet: average(nets),
    familyBootstrap95: bootstrap(nets),
    sideAChoices: rows.filter((x) => x.choice === 'A').length,
    candidateShownOnLeft: rows.filter((x) => x.sides[0].variant === candidate).length,
    predictors: predictor(rows),
  }
}
export function analyze(paths, options) {
  return summarize(paths.flatMap(normalize), options)
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const { values, positionals } = parseArgs({
      options: Object.fromEntries(
        ['candidate', 'control', 'role', 'split', 'out'].map((k) => [k, { type: 'string' }]),
      ),
      allowPositionals: true,
    })
    if (!positionals.length) throw Error('Supply one or more exported preferences files')
    const result = analyze(positionals, values)
    const json = JSON.stringify(result, null, 2) + '\n'
    if (values.out) writeFileSync(values.out, json)
    else process.stdout.write(json)
  } catch (e) {
    console.error(e.message)
    process.exitCode = 2
  }
}
