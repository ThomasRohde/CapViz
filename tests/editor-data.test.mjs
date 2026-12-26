import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyEdits, createAtlas } from '../dist/capviz.js'
import * as data from '../dist/atlas/editor-data.js'

// The part of the editor that needs no page: what a text means, which rows an action takes, and what it says.
const { Sheet } = data
const open = (name) => new Sheet(createAtlas(JSON.parse(readFileSync('models/' + name + '.json', 'utf8'))))
const after = (sheet, edits) => new Sheet(createAtlas(applyEdits(sheet.atlas.input, edits)))
const cost = (sheet) => Number(sheet.atlas.overall('spend').toFixed(6))

test('a move and a merge keep the total, and say which value is another one', () => {
  const sheet = open('retail-bank')
  const moved = after(sheet, data.moveTo(sheet, ['market-research'], 'brand-management'))
  assert.equal(cost(moved), 388.3)
  assert.equal(
    data.amounts(sheet, moved),
    'Yearly spend of Brand management goes from 3.9 to 5.1 million euro, and the total stays 388.3',
  )
  const back = after(moved, data.outdent(moved, ['market-research']))
  assert.equal(back.node('brand-management').data.spend, 3.9)
  const down = after(sheet, data.indent(sheet, ['competitor-intelligence']).edits)
  assert.equal(down.node('market-research').data.spend, 1.8)
  const merged = after(sheet, data.mergeInto(sheet, ['market-research'], 'customer-strategy'))
  assert.equal(cost(merged), 388.3)
  assert.match(data.amounts(sheet, merged), /Customer strategy goes from 6.1 to 7.3 million euro/)
  // In a tree without own values of the groups, a move changes no value.
  assert.equal(data.amounts(sheet, after(sheet, data.moveTo(sheet, ['market-research'], 'payments'))), '')
  // An own value that is too small for its part: the total changes, and the sentence says so.
  const odd = after(sheet, [{ do: 'set', id: 'market-insight', values: { spend: 1 } }])
  assert.match(
    data.amounts(odd, after(odd, data.moveTo(odd, ['market-research'], 'payments'))),
    /^The total of Yearly spend goes from 382.7 to 383.9 million euro$/,
  )
})
