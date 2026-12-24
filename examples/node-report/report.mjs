// Make a report of a capability model: node report.mjs [model] [folder]
// The model is a JSON file, or a CSV or TSV file from a spreadsheet. The folder gets one SVG file for each
// view and a page with all findings. The exit code is 1 when the data has a problem, for example a link to a
// capability that is not in the model. So a CI job stops.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createAtlas, draw, families, fromTable, overview, parseTable, toSvg, viewOf } from '@trohde/capviz'

const sample = new URL(import.meta.resolve('@trohde/capviz/models/city-hospital.json'))
const [file = sample, folder = 'report'] = process.argv.slice(2)
const text = readFileSync(file, 'utf8')
const atlas = createAtlas(String(file).endsWith('.json') ? JSON.parse(text) : fromTable(parseTable(text)))

// An absent id is not a problem here: nothing in this report has to stay the same after a move.
const problems = atlas.issues.filter((issue) => issue.code !== 'missing-id')

// Put the fonts inside each SVG file. Then a file looks the same on each computer.
const sheet = new URL(import.meta.resolve('@trohde/capviz/fonts.css'))
const css = readFileSync(sheet, 'utf8').replace(/url\(['"]?([^'")]+)['"]?\)/g, (_, font) => {
  const data = readFileSync(new URL(font, sheet)).toString('base64')
  return `url(data:font/woff2;base64,${data})`
})

mkdirSync(folder, { recursive: true })
const views = overview(atlas).map((state) => ({ ...state, ...viewOf(state.view) }))
const ready = views.filter((v) => v.ready)
const missing = views.filter((v) => !v.ready)
const page = [
  `# ${atlas.name || 'Capability model'}`,
  `${atlas.leaves.length} capabilities in ${atlas.domains.length} domains. ${ready.length} of ${views.length} views have sufficient data.`,
]

if (problems.length)
  page.push('## Problems in the data', problems.map((issue) => `- ${issue.message}`).join('\n'))

for (const [family, title] of Object.entries(families)) {
  const group = ready.filter((v) => v.family === family)
  if (group.length) page.push(`## ${title}`)
  for (const view of group) {
    const scene = draw(atlas, view.id, { width: 1440, height: 960, frame: 'poster', fonts: 'atlas' })
    writeFileSync(join(folder, view.id + '.svg'), toSvg(scene, { css }))
    page.push(
      `### ${view.question}`,
      scene.findings.map((finding) => `- ${finding.text}`).join('\n'),
      `![${view.title}. ${scene.description}](${view.id}.svg)`,
    )
  }
}
if (missing.length)
  page.push(
    '## Views that need more data',
    missing.map((v) => `- **${v.title}.** ${v.missing.map((m) => m.hint).join(' ')}`).join('\n'),
  )

writeFileSync(join(folder, 'report.md'), page.filter(Boolean).join('\n\n') + '\n')
console.log(
  `${ready.length} views, ${problems.length} problems in the data. See ${join(folder, 'report.md')}`,
)
if (problems.length) process.exitCode = 1
