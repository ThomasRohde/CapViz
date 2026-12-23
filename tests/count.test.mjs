import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { views } from '../dist/capviz.js'

// The pages that a program makes count the views themselves. These texts are written by hand.
const told = 22
const files = [
  'README.md',
  'CHANGELOG.md',
  'CITATION.cff',
  'CONTRIBUTING.md',
  'package.json',
  'app/index.html',
  'site/index.html',
  'site/content/llms.md',
  '.github/ISSUE_TEMPLATE/3-new-view.yml',
  ...readdirSync('docs')
    .filter((f) => f.endsWith('.md') && f !== 'views.md')
    .map((f) => 'docs/' + f),
]
const says = /(?<!Node\.js )\b22\b(?! or newer|\.\d)|twenty(-|&#8209;)two/

test('each text says the correct number of views', () => {
  const places = files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, i) => (says.test(line) ? [`${file}:${i + 1}  ${line.trim().slice(0, 90)}`] : [])),
  )
  assert.ok(places.length > 5)
  assert.equal(
    views.length,
    told,
    `There are ${views.length} views. Change the number here, and then "told" in this test:\n` +
      places.join('\n'),
  )
})
