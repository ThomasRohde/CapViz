import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyEdits, createAtlas } from '../dist/capviz.js'
import * as data from '../dist/atlas/editor-data.js'
import * as paste from '../dist/atlas/editor-paste.js'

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

test('a text is one number, or none, and the column tells which one of two', () => {
  const { readNumber, usesComma, otherNumber, twoWays } = data
  for (const [text, value] of [
    ['12', 12],
    ['-3', -3],
    ['0,250', 0.25],
    ['0.250', 0.25],
    ['-0,125', -0.125],
    [',5', 0.5],
    ['3,5', 3.5],
    ['1234,567', 1234.567],
    ['1.234,5', 1234.5],
    ['1,234.5', 1234.5],
    ['1,250,000', 1250000],
    ['1.250.000', 1250000],
    ['1 234,56', 1234.56],
    ['1\u00a0234', 1234],
    ["1'234.5", 1234.5],
    ['€ 12', 12],
    ['45%', 45],
    ['1,250', 1250],
    ['1.250', 1.25],
  ])
    assert.equal(readNumber(text), value, text)
  for (const text of [
    '12..5',
    '1,2,3',
    '1.2.3',
    '4 5',
    '31.12.2025',
    '1,25,000',
    '3-4',
    '12 m',
    ',',
    '-',
    '0,250,000',
  ])
    assert.equal(readNumber(text), null, text)
  assert.equal(readNumber('1,250', true), 1.25)
  assert.equal(readNumber('1.250', true), 1250)

  // One clear number tells it for the others. Two that do not agree tell nothing.
  assert.equal(usesComma(['1,250', '0,5']), true)
  assert.equal(usesComma(['1,250', '0.5']), false)
  assert.equal(usesComma(['1,250', '900,000']), undefined)
  assert.equal(usesComma(['31.12.2025', '1,250']), undefined)
  assert.equal(usesComma(['0,5', '0.5']), undefined)
  // Between costs of 2 or 3, 1,250 is 1.25. Between costs of some thousands, it is 1250.
  assert.equal(usesComma(['1,250'], 3), true)
  assert.equal(usesComma(['1,250'], 4000), false)
  assert.equal(usesComma(['1.125'], 100), false)
  assert.equal(usesComma(['1.125'], 4000), true)
  assert.equal(otherNumber('1,250', 1.25), 1250)
  assert.equal(otherNumber('0,250', 0.25), undefined)
  assert.equal(twoWays('1,125', 1125), 'Atlas reads “1,125” as 1125. If it is 1.125, write 1.1250')

  const sheet = open('retail-bank')
  const [spend, maturity] = ['spend', 'maturity'].map((id) =>
    data.columnsOf(sheet.atlas).find((c) => c.id === id),
  )
  const value = (c, text) => data.read(sheet, c, text)
  assert.deepEqual(value(spend, '1,250'), { ok: true, value: 1.25 })
  assert.deepEqual(value(spend, '0,250'), { ok: true, value: 0.25 })
  assert.deepEqual(value(maturity, '2,125'), { ok: true, value: 2.125 })
  assert.deepEqual(value(spend, '12..5'), { ok: false, why: '“12..5” is not a number' })
  const large = after(
    sheet,
    sheet.nodes.map((n) => ({ do: 'set', id: n.id, values: { spend: 4000 } })),
  )
  assert.deepEqual(data.read(large, spend, '1,250'), { ok: true, value: 1250 })
})

test('one text does not make a text of a column with numbers, and a column can change its type', () => {
  const make = (values, measure) =>
    new Sheet(
      createAtlas({
        measures: { maturity: { label: 'Maturity', ...measure } },
        roots: values.map((maturity, i) => ({ id: 'c' + i, name: 'Part ' + i, maturity })),
      }),
    )
  const column = (sheet) => data.columnsOf(sheet.atlas).find((c) => c.id === 'maturity')
  const type = (sheet, id, text) => {
    const c = column(sheet)
    const to = data.read(sheet, c, text)
    return after(sheet, [...data.keepType(sheet, [c]), data.put(c, id, to.value)])
  }
  const mix = make([3, 4, 2, 'TBD', 'n/a'])
  assert.equal(column(mix).type, 'text')
  const one = type(mix, 'c3', '3')
  assert.equal(one.node('c3').data.maturity, 3)
  assert.equal(type(mix, 'c3', 'ask Anna').node('c3').data.maturity, 'ask Anna')
  const all = type(one, 'c4', '')
  assert.equal(column(all).type, 'number')
  assert.equal(all.atlas.measures.get('maturity').role, 'maturity')
  // A column with words stays a column with words.
  const words = make(['low', 'high', 'low', 'high', 'low', 'high'])
  assert.deepEqual(data.read(words, column(words), '3'), { ok: true, value: '3' })

  const texts = make(['3', '2,5', '4'], { type: 'text' })
  const numbers = after(texts, data.retype(texts, column(texts), 'number'))
  assert.deepEqual(
    numbers.nodes.map((n) => n.data.maturity),
    [3, 2.5, 4],
  )
  assert.equal(column(numbers).type, 'number')
  assert.equal(data.retype(texts, column(texts), 'date'), 3)
  assert.equal(data.retype(mix, column(mix), 'number'), 2)
  const back = after(numbers, data.retype(numbers, column(numbers), 'text'))
  assert.deepEqual(
    back.nodes.map((n) => n.data.maturity),
    ['3', '2.5', '4'],
  )
  const dates = make(['2026-01', '12/2026', '1 Mar 2025'], { type: 'text' })
  assert.equal(data.retype(dates, column(dates), 'date'), 1)
})

test('a pasted part of a sheet keeps all names, their levels and their values', () => {
  const sheet = open('retail-bank')
  const all = data.columnsOf(sheet.atlas)
  const tree = (text) => {
    const p = paste.readTree(text, sheet, all, all.slice(1))
    return (
      p && [
        p.columns.map((c) => c?.id ?? null),
        p.lines.map((l) => ' '.repeat(l.level - 1) + [l.name, ...l.cells.filter(Boolean)].join('|')),
      ]
    )
  }
  // A column for each level, with and without headings. The names of the groups repeat.
  const rows = 'Wealth\tAdvice\tPlan\t3\nWealth\tAdvice\tReview\t4\nWealth\tTrade\tExecute\t2,5'
  const wealth = ['Wealth', ' Advice', '  Plan|3', '  Review|4', ' Trade', '  Execute|2.5']
  assert.deepEqual(tree('Level 1\tLevel 2\tLevel 3\tMaturity\n' + rows), [['maturity'], wealth])
  assert.deepEqual(tree(rows), [['maturity'], wealth])
  // The same with empty cells in place of the names that repeat.
  const merged = 'Wealth\tAdvice\tPlan\t3\n\t\tReview\t4\n\tTrade\tExecute\t2,5'
  assert.deepEqual(tree(merged), [['maturity'], wealth])
  // A staircase with the values behind it.
  assert.deepEqual(tree('Alpha\t\t\t2\tx\n\tBeta\t\t3\t\n\t\tGamma\t4\ty\nOmega\t\t\t5\t'), [
    ['maturity', 'target'],
    ['Alpha|2|x', ' Beta|3', '  Gamma|4|y', 'Omega|5'],
  ])
  // The meaning of a column finds its place, when the name does not.
  assert.deepEqual(
    tree('Domain\tCapability\tCost\tOwner\nWealth\tAdvice\t0,250\tAnn\nWealth\tTrade\t1,5\tBo'),
    [
      ['spend', 'units'],
      ['Wealth', ' Advice|0.25|Ann', ' Trade|1.5|Bo'],
    ],
  )
  // Names in one column are not a tree.
  assert.equal(tree('Pricing\t3\nOffers\t4'), null)
  assert.equal(tree('Pricing\t3\nPricing\t4'), null)
  assert.equal(paste.readLines('Pricing\t3\n\t4', all, all.slice(1)).lost, 1)

  // New names go below their own parent, which can be new too.
  const p = paste.readTree(
    'Level 1\tLevel 2\tLevel 3\nCustomer and market\tMarket insight\tPanels\nCustomer and market\tFairs\tBooths\nWealth\tAdvice\tPlan',
    sheet,
    all,
    [],
  )
  assert.deepEqual(
    paste
      .newLines(p.lines, paste.matchLines(sheet, p.lines))
      .map((g) => [g.parent?.name ?? null, ...g.lines.map((l) => l.level + l.name)]),
    [
      ['Market insight', '1Panels'],
      ['Customer and market', '1Fairs', '2Booths'],
      [null, '1Wealth', '2Advice', '3Plan'],
    ],
  )
})

test('a drawing waits only as long as the last one took, and one slow drawing does not slow the others', async () => {
  // A clock that this test moves, in place of the one of the browser.
  let time = 0
  let due = []
  const set = (job, ms) => {
    due.push({ job, at: time + ms })
    return due.at(-1)
  }
  const stop = (it) => (due = due.filter((d) => d !== it))
  const { performance, clearTimeout } = globalThis
  Object.assign(globalThis, {
    window: { setTimeout: set },
    clearTimeout: stop,
    requestAnimationFrame: (job) => set(job, 16),
    cancelAnimationFrame: stop,
  })
  Object.defineProperty(globalThis, 'performance', { value: { now: () => time }, configurable: true })
  try {
    const { Later } = await import('../dist/atlas/editor-later.js')
    let key
    const later = new Later({ addEventListener: (type, job) => type === 'keydown' && (key = job) })
    /** Press a key, ask for a drawing that takes `ms`, and see how long it waited. */
    const wait = (ms) => {
      key()
      const from = time
      let began = -1
      later.run('draw', () => {
        began = time - from
        time += ms
      })
      while (began < 0) {
        due.sort((a, b) => a.at - b.at)
        const next = due.shift()
        time = Math.max(time, next.at)
        next.job()
      }
      time += 5000
      return began
    }
    assert.ok(wait(900) < 50, 'the first one comes at once')
    assert.ok(wait(300) <= 920)
    const after = [wait(300), wait(300), wait(20), wait(20)]
    assert.ok(after[0] <= 320 && after[1] <= 320, `${after}`)
    assert.ok(after[3] < 50, `a fast drawing does not wait: ${after}`)
  } finally {
    globalThis.clearTimeout = clearTimeout
    Object.defineProperty(globalThis, 'performance', { value: performance, configurable: true })
  }
})
