import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { frames, layout, renderSvg } from '@trohde/capviz'
import { evaluate } from '@trohde/capviz/evaluation'

// Same model, two independent fresh decisions. Omit revision to always use Flush.
const model = JSON.parse(readFileSync(new URL('../data/telecom.json', import.meta.url), 'utf8'))
mkdirSync('.tmp/example', { recursive: true })
for (const target of ['16:9', '1:1']) {
  const map = layout(model, { revision: 'auto', frame: frames[target] })
  const { violations } = evaluate(model, map)
  if (violations.length || map.stats.fallback)
    throw Error(JSON.stringify({ violations, diagnostics: map.diagnostics }))
  const file = '.tmp/example/auto-' + target.replace(':', 'x')
  writeFileSync(file + '.svg', renderSvg(map))
  writeFileSync(file + '.json', JSON.stringify(map, null, 2))
  console.log(target, map.auto.selected, map.auto.reason)
}
