import assert from 'node:assert/strict'
import test from 'node:test'
import { dateIn, inFull, isoDay, today } from '../dist/atlas/dates.js'

test('a month is its last day, and a text without a date gives nothing', () => {
  assert.equal(isoDay('2026-11'), '2026-11-30')
  assert.equal(isoDay('2024-02'), '2024-02-29')
  assert.equal(isoDay('2026-11-05T10:00:00Z'), '2026-11-05')
  for (const v of ['2026-06-31', '2026-13', '2026-00-10', 'Q3 2026', '', undefined, 7])
    assert.equal(isoDay(v), undefined, String(v))
  assert.equal(inFull('2026-12-26'), '26 December 2026')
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
