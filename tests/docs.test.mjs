import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { measureRoles, setRoles, views } from '../dist/capviz.js'
import { commandGuide, guide } from '../tools/guide.mjs'

const site = 'https://thomasrohde.github.io/CapViz/'
const roles = [...Object.keys(measureRoles), ...Object.keys(setRoles)]
const pages = [
  'README.md',
  ...readdirSync('docs')
    .filter((f) => f.endsWith('.md'))
    .map((f) => 'docs/' + f),
]
const read = (f) => readFileSync(f, 'utf8')
const anchors = (text) =>
  [...text.replace(/```[\s\S]*?```/g, '').matchAll(/^#+ (.+)$/gm)].map((m) =>
    m[1]
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .replace(/ /g, '-'),
  )

test('the page about the views agrees with the code', () => {
  assert.equal(read('docs/views.md'), guide(), 'Run node tools/guide.mjs')
})

test('the guide to the command line has each command', () => {
  assert.equal(read('docs/cli.md'), commandGuide(), 'Run node tools/guide.mjs')
})

test('the README names each view, and the guide to the model each role', () => {
  const start = read('README.md')
  for (const v of views)
    assert.ok(start.includes(`[${v.title}](${site}views/${v.id}/)`), 'README.md: ' + v.title)
  const model = read('docs/model.md')
  for (const role of roles) assert.ok(model.includes('`' + role + '`'), 'docs/model.md: ' + role)
})

test('each link in the guides goes to a file and a heading that exist', () => {
  for (const page of pages)
    for (const [, link] of read(page).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?|mailto):/.test(link)) continue
      const [path, anchor] = link.split('#')
      const file = path ? join(dirname(page), path) : page
      assert.ok(existsSync(file), page + ' links to ' + link)
      if (anchor && file.endsWith('.md'))
        assert.ok(anchors(read(file)).includes(anchor), page + ' links to ' + link)
    }
})

test('each JSON example in the guide to the model is correct JSON', () => {
  for (const [, code] of read('docs/model.md').matchAll(/```json\n([\s\S]*?)```/g))
    assert.doesNotThrow(() => JSON.parse(/^\s*"/.test(code) ? '{' + code + '}' : code), code)
})

test('GitHub runs each check of the website', () => {
  const code = read('tests/pages.mjs')
  const own = /const checks = \{([\s\S]*?)\n  \}/.exec(code)[1].matchAll(/^ {4}(\w+):/gm)
  const parts = /const parts = \{(.*)\}/.exec(code)[1].matchAll(/(\w+)(: \w+)?/g)
  const all = [...own, ...parts].map((m) => m[1])
  assert.ok(all.length > 10)
  const jobs = [...read('.github/workflows/ci.yml').matchAll(/^ +checks: (.+)$/gm)]
  assert.deepEqual(jobs.flatMap((m) => m[1].split(' ')).sort(), all.sort())
})
