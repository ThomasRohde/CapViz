import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { layout, frames, renderSvg } from '@trohde/capviz'
import { evaluate, assess } from '@trohde/capviz/evaluation'
import { edit } from '@trohde/capviz/experiments'

const model = JSON.parse(readFileSync(new URL('./fulfilment.json', import.meta.url)))
// Omit revision to use Flush. Dispatch shares its lower edge with Order management.
const options = { frame: frames['16:9'] }
const first = layout(model, options)
mkdirSync('.tmp/example', { recursive: true })
// Compare the same original model at the same scale before applying an edit.
for (const map of [
  first,
  layout(model, { ...options, revision: 'stable' }),
  layout(model, { ...options, revision: 'adaptive' }),
]) {
  const { violations } = evaluate(model, map)
  if (violations.length) throw Error(JSON.stringify(violations))
  writeFileSync('.tmp/example/' + map.options.revision + '.svg', renderSvg(map))
}
const revised = edit(model, [
  { type: 'add', parentId: 'delivery', node: { id: 'returns', name: 'Returns handling' } },
])
const next = layout(revised, { ...options, previous: first })
const { violations, analysis } = evaluate(revised, next, first)
const quality = assess(next, analysis, violations)
if (violations.length) throw Error(JSON.stringify(violations))
writeFileSync('.tmp/example/map.svg', renderSvg(next))
writeFileSync('.tmp/example/layout.json', JSON.stringify(next, null, 2))
writeFileSync('.tmp/example/model.json', JSON.stringify(revised, null, 2))
console.log({
  revision: next.options.revision,
  stretchedGroups: analysis.metrics.stretchedGroups,
  nodes: next.nodes.length,
  averageMovement: analysis.metrics.motion,
  reviewFirst: quality.first,
})
