import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { guide } from '../tools/guide.mjs'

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
