import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { views } from '../dist/capviz.js'

// The pages that a program makes count the views themselves. These texts are written by hand.
const told = 49
// The numbers of earlier versions. No text can still have one of them.
const before = [22, 42]
const words = { 22: 'twenty two', 42: 'forty two', 49: 'forty nine' }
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

function text(file) {
  const all = readFileSync(file, 'utf8')
  // Only the newest part of the changelog tells about now. The other parts are history.
  return file === 'CHANGELOG.md'
    ? all
        .split(/^(?=## )/m)
        .slice(0, 2)
        .join('')
    : all
}
/** The lines with one of these numbers. The version of Node.js and a part of a number do not count. */
function places(numbers) {
  const some = numbers.join('|')
  const said = numbers.map((n) => words[n].replace(' ', '(?:-|&#8209;| )')).join('|')
  const says = new RegExp(
    `(?<!Node\\.js |node-version: '?|>=|[\\d.])\\b(?:${some})\\b(?! or newer| of \\d|%|[.,]\\d)|${said}`,
    'i',
  )
  return files.flatMap((file) =>
    text(file)
      .split('\n')
      .flatMap((line, i) => (says.test(line) ? [`${file}:${i + 1}  ${line.trim().slice(0, 90)}`] : [])),
  )
}

test('each text says the correct number of views', () => {
  const now = places([told])
  assert.ok(now.length > 2, 'The test finds the texts')
  assert.equal(
    views.length,
    told,
    `There are ${views.length} views. Change the number here, and then "told" in this test:\n` +
      now.join('\n'),
  )
  const old = places(before)
  assert.equal(old.length, 0, `These texts have an old number of views:\n${old.join('\n')}`)
})
