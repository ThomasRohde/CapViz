import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { layout, frames, renderSvg } from 'capviz'
import { evaluate, assess } from 'capviz/evaluation'
import { edit } from 'capviz/experiments'

const model = JSON.parse(readFileSync(new URL('./fulfilment.json', import.meta.url)))
const options = { frame: frames['4:3'], maxWidth: 850 }
const first = layout(model, options)
const revised = edit(model, [
  { type: 'add', parentId: 'delivery', node: { id: 'returns', name: 'Returns handling' } },
])
const next = layout(revised, { ...options, previous: first })
const { violations, analysis } = evaluate(revised, next, first)
const quality = assess(next, analysis, violations)
if (violations.length) throw Error(JSON.stringify(violations))
mkdirSync('.tmp/example', { recursive: true })
writeFileSync('.tmp/example/map.svg', renderSvg(next))
writeFileSync('.tmp/example/layout.json', JSON.stringify(next, null, 2))
writeFileSync('.tmp/example/model.json', JSON.stringify(revised, null, 2))
console.log({
  nodes: next.nodes.length,
  averageMovement: analysis.metrics.motion,
  reviewFirst: quality.first,
})
