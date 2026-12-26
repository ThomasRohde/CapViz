import assert from 'node:assert/strict'
import test from 'node:test'
import { headlines } from '../dist/answers.js'
import { createAtlas, draw } from '../dist/capviz.js'

test('a sentence that counts the ageing systems has these systems as its rows', () => {
  const model = {
    name: 'Harbour',
    roots: [
      { id: 'sell', name: 'Sell', children: ['Quotes', 'Orders'].map((name) => ({ id: name, name })) },
      { id: 'ship', name: 'Ship', children: ['Load', 'Sail'].map((name) => ({ id: name, name })) },
    ],
    sets: {
      systems: {
        role: 'systems',
        layers: ['Apps'],
        items: [
          { id: 'crm', name: 'CRM', state: 'ageing', layer: 'Apps' },
          { id: 'dock', name: 'Dock', state: 'good', layer: 'Apps' },
          { id: 'erp', name: 'ERP', state: 'ageing', layer: 'Apps' },
        ],
      },
    },
  }
  for (const [name, systems] of [
    ['Quotes', ['crm']],
    ['Orders', ['crm', 'erp']],
    ['Load', ['erp']],
    ['Sail', ['dock']],
  ])
    for (const r of model.roots) for (const c of r.children) if (c.name === name) c.systems = systems
  const [first] = headlines(draw(createAtlas(model), 'bedrock'))
  assert.match(first.text, /2 of 3 /)
  // CRM stands below Sell only. ERP stands below both.
  assert.deepEqual(
    first.proof.rows.map((r) => [r.name, r.values[0], r.values[1], r.values[2]]),
    [
      ['ERP', 'ageing', 2, 'Sell; Ship'],
      ['CRM', 'ageing', 1, 'Sell'],
    ],
  )
})
