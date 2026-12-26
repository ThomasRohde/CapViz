import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createAtlas, draw, readWorkbook } from '../dist/capviz.js'
import { allRows, headlines, rowsBytes, rowsText, wordsToFilter } from '../dist/answers.js'

const model = JSON.parse(readFileSync(new URL('../models/retail-bank.json', import.meta.url), 'utf8'))
const atlas = createAtlas(model)

const proof = {
  how: 'Two capabilities.',
  columns: ['Cost', 'Owner'],
  rows: [
    { id: 'a', name: '=1+1 "quoted"', values: [1234.5, '-Anna'] },
    { id: 'b', name: 'Tab\tand line\nend', values: [undefined, '@Bo'] },
  ],
}

test('the rows as text keep one line for each row, and no cell becomes a formula', () => {
  const lines = rowsText(proof).split('\n')
  assert.equal(lines[0], 'Name\tCost\tOwner')
  assert.equal(lines.filter(Boolean).length, 3)
  assert.ok(!lines[1].startsWith('='), lines[1])
  assert.ok(lines[1].endsWith("\t1234.5\t'-Anna"))
  assert.ok(rowsText(proof, ',').split('\n')[1].endsWith("\t1234,5\t'-Anna"))
})

test('the workbook of the rows opens, with the numbers as numbers and with its source', async () => {
  const sheets = await readWorkbook(
    await rowsBytes(proof, [
      ['Model', 'Retail'],
      ['Headline', 'Two of them'],
    ]),
  )
  const text = JSON.stringify(sheets)
  assert.match(text, /1234\.5/)
  assert.match(text, /Two of them/)
  assert.match(text, /=1\+1/)
})

test('a proof tells how many rows there are, and `allRows` gives each of them with its cells', () => {
  const [said] = headlines(draw(atlas, 'table', { width: 1000, height: 592 }))
  const all = allRows(said.proof)
  assert.ok(said.proof.more)
  assert.equal(all.length, said.proof.rows.length + (said.proof.more ?? 0))
  assert.ok(all.every((r) => r.name && r.values.length <= said.proof.columns.length))
})

test('a question for the capabilities of one person gives the same filter as the order', () => {
  const owner = [...atlas.sets.values()].find((s) => s.role === 'units').items[0].name
  const list = wordsToFilter(`capabilities that ${owner} owns`, atlas)
  assert.ok(list)
  assert.equal(wordsToFilter(`Which capabilities does ${owner} own?`, atlas)?.text, list.text)
  for (const q of ['What do we do?', 'What does it cost?', 'What do our averages hide?'])
    assert.equal(wordsToFilter(q, atlas), undefined, q)
})
