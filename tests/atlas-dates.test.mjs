import assert from 'node:assert/strict'
import test from 'node:test'
import { createAtlas, dateIn, draw, fromWorkbook, isoDay, today } from '../dist/capviz.js'
import { deckPage, headlines } from '../dist/answers.js'
import { readFileSync } from 'node:fs'

test('a month is its last day, and a text without a date gives nothing', () => {
  assert.equal(isoDay('2026-11'), '2026-11-30')
  assert.equal(isoDay('2024-02'), '2024-02-29')
  assert.equal(isoDay('2026-11-05T10:00:00Z'), '2026-11-05')
  for (const v of ['2026-06-31', '2026-13', '2026-00-10', 'Q3 2026', '', undefined, 7])
    assert.equal(isoDay(v), undefined, String(v))
})

test('the name of a file can tell the date of its values', () => {
  const dates = {
    'Capability map 2024-11.xlsx': '2024-11-30',
    'capabilities_20241105.csv': '2024-11-05',
    'map 2024.03.31 final.xlsx': '2024-03-31',
    'Model November 2024.xlsx': '2024-11-30',
    'model-sept-2024.xlsx': '2024-09-30',
    // The month of a plan that is not there yet.
    'Target 2099-01.xlsx': today(),
  }
  for (const [name, date] of Object.entries(dates)) assert.equal(dateIn(name), date, name)
  for (const name of [
    'capability-model-november.xlsx',
    'Marketing 2024.xlsx',
    'Decision 2024.xlsx',
    'Strategy 2024-2027.xlsx',
    'BCM v2024.xlsx',
    'export-1720240399.csv',
  ])
    assert.equal(dateIn(name), undefined, name)
})

test('a line above the list tells the date of the values', async () => {
  const read = async (...lines) => {
    const list = [['Name', 'Parent', 'Maturity', 'Reviewed']]
    list.push(
      ['Sales', '', '', ''],
      ['Quotes', 'Sales', '2', '2025-10-10'],
      ['Orders', 'Sales', '3', '2026-02-01'],
    )
    const { asOf } = await fromWorkbook([{ name: 'Capabilities', rows: [...lines, [], ...list] }])
    return asOf
  }
  const title = ['Capability map of Harbour']
  assert.equal(await read(title, ['Version November 2025. Owner: Business architecture']), '2025-11')
  assert.equal(await read(title, ['As of 14.11.2025']), '2025-11-14')
  assert.equal(await read(title, ['Owner: Finance. Status: 2025-06']), '2025-06')
  assert.equal(await read(title, ['Version', '3 March 2025']), '2025-03-03')
  // These dates are not about the values.
  assert.equal(await read(title, ['Target for 2025-06']), undefined)
  assert.equal(await read(title, ['Version 4. The programme ends in June 2025']), undefined)
  assert.equal(await read(title, ['Statement 2025-06']), undefined)
  assert.equal(await read(title), undefined)
})

test('a page calls the date of the import by its name', async () => {
  const kit = JSON.parse(readFileSync('dist/page-kit.json', 'utf8'))
  const model = { name: 'Small', asOf: '2025-11-30', roots: [{ id: 'a', name: 'Sales', maturity: 2 }] }
  const deck = { version: 1, title: 'Small', slides: [{ id: 'm', view: 'map', headline: 'Sales is at 2' }] }
  const html = async (more) => (await deckPage(kit, createAtlas({ ...model, ...more }), deck)).html
  assert.match(await html({}), /Data of 30 November 2025/)
  const imported = await html({ asOfKind: 'import' })
  assert.match(imported, /Imported on 30 November 2025/)
  assert.doesNotMatch(imported, /Data of 30 November 2025/)
})

test('the version in the sheet is the day from which CapViz counts the age of a value', async () => {
  const rows = [
    ['Harbour'],
    ['Version November 2025'],
    [],
    ['Name', 'Parent', 'Maturity', 'Last review'],
    ['Sales', '', '', ''],
    // The ages count from the last day of November, so the first two are more than a year old.
    ['Quotes', 'Sales', '2', '2024-11-20'],
    ['Orders', 'Sales', '3', '2024-11-25'],
    ['Claims', 'Sales', '4', '2025-11-21'],
  ]
  const model = await fromWorkbook([{ name: 'Capabilities', rows }])
  // The day of the computer is much later, and it changes nothing.
  const atlas = createAtlas(model, { now: '2026-12-26' })
  assert.match(headlines(draw(atlas, 'fog'))[0].text, /2 of (the )?3 /)
})
