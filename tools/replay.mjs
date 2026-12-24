import { readFileSync } from 'node:fs'
import { layout, renderSvg } from '@trohde/capviz'
import { evaluate } from '@trohde/capviz/evaluation'
import { fingerprint, geometryId } from '../dist/experiments/hash.js'
import { manualReference } from '../dist/experiments/manual.js'
import { read } from '../cli/data.mjs'

try {
  const file = JSON.parse(readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''))
  if (file.kind !== 'capviz.experiment' || file.version !== 1 || !file.sides?.length)
    throw Error('Expected a workbench experiment JSON file')
  const report = file.sides.map((r, i) => {
    const previous = r.method === 'update' ? r.previous : undefined
    const manual = r.method === 'manual'
    const map = manual
      ? manualReference(r.model, read('manual-gallery'))
      : layout(r.model, { ...r.map.options, previous })
    if (manual) map.options.frame = r.map.options.frame
    const checks = evaluate(r.model, map, r.previous, { looseInsets: manual })
    const result = {
      side: i ? 'B' : 'A',
      variant: r.variant,
      model: fingerprint(r.model.roots) === r.modelId,
      geometry: geometryId(map) === r.geometryId,
      auto: fingerprint(map.auto ?? null) === fingerprint(r.map.auto ?? null),
      svg: fingerprint(renderSvg(map)) === r.drawingId,
      recordedGeometry: geometryId(r.map) === r.geometryId,
      failures: checks.violations.length,
    }
    if (
      !result.model ||
      !result.geometry ||
      !result.auto ||
      !result.svg ||
      !result.recordedGeometry ||
      result.failures
    )
      process.exitCode = 1
    return result
  })
  console.log(JSON.stringify(report, null, 2))
} catch (e) {
  console.error(e.message)
  process.exitCode = 2
}
