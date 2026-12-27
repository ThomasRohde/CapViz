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
  const said = (from, edits) => data.amounts(from, after(from, edits), edits)
  const move = data.moveTo(sheet, ['market-research'], 'brand-management')
  const moved = after(sheet, move)
  assert.equal(cost(moved), 388.3)
  assert.equal(
    said(sheet, move),
    'Yearly spend of Brand management goes from 3.9 to 5.1 million euro, and the total stays 388.3',
  )
  const back = after(moved, data.outdent(moved, ['market-research']))
  assert.equal(back.node('brand-management').data.spend, 3.9)
  const down = after(sheet, data.indent(sheet, ['competitor-intelligence']).edits)
  assert.equal(down.node('market-research').data.spend, 1.8)
  const merge = data.mergeInto(sheet, ['market-research'], 'customer-strategy')
  const merged = after(sheet, merge)
  assert.equal(cost(merged), 388.3)
  assert.match(said(sheet, merge), /Customer strategy goes from 6.1 to 7.3 million euro/)
  // In a tree without own values of the groups, a move changes no value.
  assert.equal(said(sheet, data.moveTo(sheet, ['market-research'], 'payments')), '')
  // An own value that is too small for its part: the total changes, and the sentence says so.
  const odd = after(sheet, [{ do: 'set', id: 'market-insight', values: { spend: 1 } }])
  assert.match(
    said(odd, data.moveTo(odd, ['market-research'], 'payments')),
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
    return after(sheet, [...data.keepType(sheet, [c]), ...data.put(sheet, c, id, to.value)])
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

const tree = (...names) => names.map(([id, name, ...kids]) => ({ id, name, children: tree(...kids) }))
const column = (sheet, key) => data.columnsOf(sheet.atlas).find((c) => c.key === key)

test('Needs and Supplies show the links as names, with their delays, and a text changes only what is new', () => {
  const sheet = new Sheet(
    createAtlas({
      roots: tree(
        ['sales', 'Sales', ['book', 'Booking'], ['offer', 'Offers'], ['s-care', 'Care, after sales']],
        ['ops', 'Operations', ['pay', 'Payments'], ['o-book', 'Booking'], ['ship', 'Shipping']],
      ),
      links: [
        { from: 'pay', to: 'book', delay: 4, kind: 'data' },
        { from: 'ship', to: 'book' },
        { from: 'book', to: 'offer', delay: 0.5 },
        { from: 'old', to: 'offer' },
      ],
    }),
  )
  const [needs, feeds] = [column(sheet, 'l:needs'), column(sheet, 'l:feeds')]
  const show = (s, c, id) => s.plain(c, s.node(id))
  assert.equal(show(sheet, needs, 'book'), 'Payments (4 h); Shipping')
  // Two capabilities have the name Booking, so the one above it stands before it.
  assert.equal(show(sheet, needs, 'offer'), 'Sales / Booking (30 min); old')
  assert.equal(show(sheet, feeds, 'pay'), 'Sales / Booking (4 h)')
  // A group shows what its parts need from others, and it is not its own value.
  assert.deepEqual(
    [sheet.shown(needs, sheet.node('sales'))].map((s) => [s.text, s.own, s.from]),
    [['Payments; Shipping; old', false, 'below']],
  )
  const write = (s, c, id, text) => {
    const to = data.read(s, c, text, undefined, id)
    assert.ok(to.ok, to.why)
    return data.put(s, c, id, to.value)
  }
  // The same text is no change, and a new delay keeps the other values of the link.
  assert.deepEqual(write(sheet, needs, 'book', 'payments (4h) ; SHIPPING'), [])
  assert.deepEqual(write(sheet, needs, 'offer', show(sheet, needs, 'offer')), [])
  assert.deepEqual(after(sheet, write(sheet, needs, 'book', 'Payments (1 d)')).atlas.input.links[0], {
    from: 'pay',
    to: 'book',
    delay: 24,
    kind: 'data',
  })
  assert.deepEqual(write(sheet, feeds, 'pay', 'Shipping, Care, after sales (2 h), Operations / Booking'), [
    { do: 'link', from: 'pay', to: 'ship' },
    { do: 'link', from: 'pay', to: 's-care', values: { delay: 2 } },
    { do: 'link', from: 'pay', to: 'o-book' },
    { do: 'unlink', from: 'pay', to: 'book' },
  ])
  assert.equal(after(sheet, data.put(sheet, needs, 'offer', null)).atlas.input.links.length, 2)
  const why = (c, text, id) => data.read(sheet, c, text, undefined, id).why
  assert.equal(why(needs, 'Bookng (4 h)', 'pay'), 'No capability has the name “Bookng”')
  assert.equal(
    why(needs, 'Booking', 'pay'),
    '2 capabilities have the name “Booking”. Write the one above it too, such as Sales / Booking',
  )
  assert.equal(why(needs, 'Payments', 'pay'), 'A capability cannot need itself')
  // Some rows at the same time.
  const own = sheet.own(needs, sheet.node('book'))
  assert.deepEqual(data.namesWith(sheet, needs, own, ['Shipping (2 h)', 'Payments', 'Offers'], true), [
    'Payments (4 h)',
    'Shipping (2 h)',
    'Offers',
  ])
  assert.deepEqual(data.namesWith(sheet, needs, own, ['Payments'], false), ['Shipping'])
  // A filter for the name also finds one with a delay.
  const hits = (test, value) => [
    ...data.hitsOf(
      sheet,
      { text: '', only: null, conditions: [{ column: needs.key, test, value }] },
      data.columnsOf(sheet.atlas),
    ),
  ]
  assert.deepEqual(hits('is', 'payments'), ['book'])
  // An undo shows the side where the user worked.
  const now = after(sheet, write(sheet, feeds, 'ship', 'Offers; Payments'))
  assert.deepEqual(data.changed(sheet, now), ['ship'])
  assert.deepEqual(data.changed(now, after(now, data.put(now, needs, 'offer', null))), ['offer'])
})

test('a pasted sheet with links, also with the names of new capabilities', () => {
  const sheet = open('small-city')
  const all = data.columnsOf(sheet.atlas)
  const p = paste.readLines('Name\tDepends on\tSupplies\nA\tB (2 h)\t\nB\t\tC', all, [])
  assert.deepEqual(
    p.columns.map((c) => c?.key),
    ['l:needs', 'l:feeds'],
  )
  const t = paste.readTree(
    'Domain\tCapability\tNeeds\nSales\tOffers\tBooking (4 h)\nSales\tBooking\t\nCare\tCalls\tOffers; Roads',
    sheet,
    all,
    [],
  )
  assert.equal(t.columns[0].key, 'l:needs')
  assert.deepEqual(
    t.lines.map((l) => [l.name, l.cells[0]]),
    [
      ['Sales', ''],
      ['Offers', 'Booking (4 h)'],
      ['Booking', ''],
      ['Care', ''],
      ['Calls', 'Offers; Roads'],
    ],
  )
})

test('a pasted tree with equal names keeps its links, with the new ids of the model', () => {
  const sheet = open('small-city')
  const t = paste.readTree(
    [
      ...[
        'Domain\tCapability\tNeeds',
        'Sales\tOffers\tCare / Booking (4 h); Roads (1 h)',
        'Sales\tBooking\t',
      ],
      ...['Care\tBooking\t', 'Care\tCare\tSales / Booking'],
    ].join('\n'),
    sheet,
    data.columnsOf(sheet.atlas),
    [],
  )
  const { edits, ids } = paste.addLines(sheet, t.lines, null, 0)
  const net = sheet.links.and(t.lines.map((l, i) => ({ id: ids[i], name: l.name })))
  const own = new Map(t.lines.map((l, i) => [l.at, ids[i]]))
  const at = (name, n = 0) => t.lines.flatMap((l, i) => (l.name === name ? [i] : []))[n]
  const needs = (i) => paste.linkText(t, t.lines[i], t.links, net, own)
  // A person reads the names. The reader of the cell gets exactly the right one.
  assert.equal(t.lines[at('Offers')].cells[t.links], 'Care / Booking (4 h); Roads (1 h)')
  const offers = net.read(needs(at('Offers')).split('; ')[0], 'needs', ids[at('Offers')])
  assert.deepEqual(net.edits('needs', ids[at('Offers')], offers.value), [
    { do: 'link', from: ids[at('Booking', 1)], to: ids[at('Offers')], values: { delay: 4 } },
  ])
  const care = net.read(needs(at('Care', 1)), 'needs', ids[at('Care', 1)])
  assert.deepEqual(net.edits('needs', ids[at('Care', 1)], care.value), [
    { do: 'link', from: ids[at('Booking')], to: ids[at('Care', 1)] },
  ])
  assert.equal(edits.length, 2)
  // Roads is not in the clipboard, so its name finds it in the model.
  assert.match(needs(at('Offers')), /; Roads \(1 h\)$/)
})

test('the links of each sample come back as the same links from their text', () => {
  for (const name of ['retail-bank', 'electricity-grid', 'universal-bank']) {
    const sheet = open(name)
    for (const key of ['l:needs', 'l:feeds']) {
      const c = column(sheet, key)
      for (const n of sheet.nodes) {
        const text = sheet.plain(c, n, true)
        const to = data.read(sheet, c, text, undefined, n.id)
        assert.ok(to.ok, name + ' ' + n.name + ' ' + to.why)
        assert.deepEqual(data.put(sheet, c, n.id, to.value), [], text)
      }
    }
  }
})

test('a copy of rows keeps their links, and a link between two of the copies is between the copies', () => {
  const sheet = new Sheet(
    createAtlas({
      roots: [
        { id: 'a', name: 'Alpha', children: [{ id: 'a1', name: 'Alpha one' }] },
        { id: 'b', name: 'Beta' },
        { id: 'c', name: 'Gamma' },
      ],
      links: [
        { from: 'b', to: 'a', delay: 4 },
        { from: 'a1', to: 'b', delay: 8, label: 'orders' },
        { from: 'c', to: 'b' },
        // The model opens with these two, and they must not stop the copy.
        { from: 'gone', to: 'a', delay: 4 },
        { from: 'a', to: 'a' },
      ],
    }),
  )
  const all = (s) =>
    s.atlas.input.links.map((l) => [l.from, l.to, l.delay, l.label].filter(Boolean).join(' '))
  const own = all(sheet)
  const copy = (...ids) => {
    const made = data.copies(sheet, ids, null, 3)
    const now = after(sheet, made.edits)
    assert.deepEqual(all(now).slice(0, own.length), own)
    return all(now).slice(own.length)
  }
  // One end is in the copy: the other end stays. A part inside the copied row brings its links too.
  assert.deepEqual(copy('a'), ['b a-copy 4', 'a1-copy b 8 orders'])
  // Both ends are in the copy. Gamma is not, so it supplies the copy of Beta too.
  assert.deepEqual(copy('a', 'b'), ['b-copy a-copy 4', 'a1-copy b-copy 8 orders', 'c b-copy'])
  // The cells have the same text as the row that the person copied, without the two links that lead nowhere.
  const now = after(sheet, data.copies(sheet, ['a'], null, 3).edits)
  assert.deepEqual(sheet.links.texts('needs', 'a'), ['Beta (4 h)', 'gone (4 h)', 'Alpha'])
  assert.deepEqual(now.links.texts('needs', 'a-copy'), ['Beta (4 h)'])
})

test('a copy of a row goes to the same items, also when two of them have one name', () => {
  const sheet = new Sheet(
    createAtlas({
      sets: {
        systems: {
          items: [
            { id: 'x', name: 'CRM', vendor: 'Lindgren', capabilities: ['a'] },
            { id: 'y', name: 'CRM', vendor: 'Own build', capabilities: ['b', 'b1'] },
          ],
        },
        journeys: {
          items: [{ id: 'j', name: 'Buy', capabilities: ['a', { capability: 'b1', stage: 'Pay' }] }],
        },
      },
      roots: [
        { id: 'a', name: 'Alpha' },
        { id: 'b', name: 'Beta', children: [{ id: 'b1', name: 'Beta one' }] },
      ],
    }),
  )
  const { sets } = after(sheet, data.copies(sheet, ['b'], null, 2).edits).atlas.input
  const [x, y] = sets.systems.items
  assert.deepEqual([x.capabilities, y.capabilities], [['a'], ['b', 'b1', 'b-copy', 'b1-copy']])
  assert.deepEqual(sets.journeys.items[0].capabilities, [
    'a',
    { capability: 'b1', stage: 'Pay' },
    { capability: 'b1-copy', stage: 'Pay' },
  ])
})

test('a copy has the state from the moment of the copy, also when the row changed or went away after it', () => {
  const then = new Sheet(
    createAtlas({
      measures: { cost: { type: 'number', unit: 'EUR m' }, risk: { type: 'number' } },
      sets: {
        owners: {
          items: [
            { id: 'o1', name: 'Anna', capabilities: ['a'] },
            { id: 'o2', name: 'Bo', capabilities: ['b'] },
          ],
        },
        journeys: { items: [{ id: 'j', name: 'Buy', capabilities: ['b', { capability: 'a', cost: 10 }] }] },
        // Two systems have one name.
        systems: {
          items: [
            { id: 's1', name: 'CRM', capabilities: ['b'] },
            { id: 's2', name: 'CRM', capabilities: ['a', 'a1'] },
          ],
        },
      },
      roots: [
        {
          id: 'a',
          name: 'Alpha',
          cost: 10,
          risk: 2,
          phase: 'One',
          children: [{ id: 'a1', name: 'Alpha one', cost: 4 }],
        },
        { id: 'b', name: 'Beta' },
      ],
      links: [{ from: 'b', to: 'a', delay: 4 }],
    }),
  )
  const paste = (...edits) => {
    const sheet = edits.reduce((s, e) => after(s, [typeof e === 'function' ? e(s) : e]), then)
    const { edits: made, ids } = data.copies(sheet, ['a'], null, sheet.kids(null).length, then)
    const now = after(sheet, made)
    const n = now.node(ids[0])
    const { id: _, name, children, ...values } = n.data
    return {
      name,
      values,
      inside: n.children.map((c) => [c.id, c.name, c.data.cost]),
      owners: now.names('owners', n.id),
      needs: now.links.texts('needs', n.id),
      now,
    }
  }
  const first = { cost: 10, risk: 2, phase: 'One' }
  // Each part of the row changes: the values, the name, a part inside it, the owner and the link.
  const all = paste(
    { do: 'remove', id: 'a1' },
    { do: 'set', id: 'a', values: { name: 'Omega', cost: 20, phase: 'Two' } },
    { do: 'list', set: 'owners', id: 'a', names: ['Bo'] },
    { do: 'unlink', from: 'b', to: 'a' },
  )
  assert.equal(all.name, 'Alpha')
  assert.deepEqual(all.values, first)
  assert.deepEqual(all.inside, [['a1-copy', 'Alpha one', 4]])
  assert.deepEqual(all.owners, ['Anna'])
  assert.deepEqual(all.needs, ['Beta (4 h)'])
  // The row itself keeps its new state.
  assert.equal(all.now.node('a').data.cost, 20)
  assert.deepEqual(all.now.names('owners', 'a'), ['Bo'])
  // The row went away.
  const gone = paste({ do: 'remove', id: 'a' })
  assert.deepEqual([gone.values, gone.owners, gone.needs], [first, ['Anna'], ['Beta (4 h)']])
  // Also when no set has it.
  const plain = new Sheet(
    createAtlas({
      sets: { owners: { items: [{ name: 'Bo', capabilities: ['y'] }] } },
      roots: [
        { id: 'x', name: 'Xenon', cost: 3 },
        { id: 'y', name: 'Yttrium' },
      ],
    }),
  )
  const without = after(plain, [{ do: 'remove', id: 'x' }])
  const made = data.copies(without, ['x'], null, 1, plain)
  assert.equal(after(without, made.edits).node(made.ids[0]).data.cost, 3)
  // The other end of its link went away, so the link has no place.
  assert.deepEqual(paste({ do: 'remove', id: 'b' }).needs, [])
  // An owner with a new name is the same owner.
  const renamed = paste({ do: 'item', set: 'owners', item: 'o1', values: { name: 'Anna Berg' } })
  assert.deepEqual(renamed.owners, ['Anna Berg'])
  assert.equal(renamed.now.atlas.input.sets.owners.items.length, 2)
  // The values of a place come from the moment of the copy, and each system is the correct one.
  const places = (made, set) => made.now.atlas.input.sets[set].items.map((x) => x.capabilities)
  const other = paste(
    {
      do: 'define',
      set: 'journeys',
      values: { items: [{ id: 'j', name: 'Buy', capabilities: ['b', { capability: 'a', cost: 20 }] }] },
    },
    { do: 'list', set: 'systems', id: 'a1', names: [] },
  )
  assert.deepEqual(places(other, 'journeys'), [
    ['b', { capability: 'a', cost: 20 }, { capability: 'a-copy', cost: 10 }],
  ])
  assert.deepEqual(places(other, 'systems'), [['b'], ['a', 'a-copy', 'a1-copy']])
  // An owner that nobody has any more comes back with the copy.
  const alone = paste({ do: 'list', set: 'owners', id: 'a', names: [] })
  assert.deepEqual(places(alone, 'owners'), [['b'], ['a-copy']])
  // A system that went away comes back as it was. The other one with its name is not in its place.
  const lost = { do: 'item', set: 'systems', item: 's2', values: null }
  assert.deepEqual(places(paste(lost), 'systems'), [['b'], ['a-copy', 'a1-copy']])
  // A new one with the same name is in its place.
  const again = paste(lost, { do: 'list', set: 'owners', id: 'a', names: [] }, (sheet) => ({
    do: 'define',
    set: 'owners',
    values: {
      items: [...sheet.atlas.input.sets.owners.items, { id: 'o9', name: 'Anna', capabilities: ['a1'] }],
    },
  }))
  assert.deepEqual(places(again, 'owners'), [['b'], ['a1', 'a-copy']])
  // A column with another unit has other numbers now, and a column that went away does not come back.
  const unit = paste(
    { do: 'measure', id: 'cost', values: { unit: 'EUR k' } },
    { do: 'set', id: 'a', values: { cost: 10_000 } },
    { do: 'measure', id: 'risk', values: null },
  )
  assert.deepEqual(unit.values, { phase: 'One', cost: 10_000 })
})

test('a group keeps an amount that nobody divided, and a sentence says which part of it the others get', () => {
  const sheet = new Sheet(
    createAtlas({
      measures: { cost: { type: 'number', aggregate: 'sum', unit: 'EUR m', label: 'Cost' } },
      roots: [
        {
          id: 'c',
          name: 'Corporate',
          cost: 100,
          children: [
            { id: 'x', name: 'Legal' },
            { id: 'y', name: 'Tax' },
            { id: 'z', name: 'Audit', cost: 30 },
          ],
        },
        { id: 'o', name: 'Operations', children: [{ id: 'o1', name: 'Planning', cost: 5 }] },
      ],
    }),
  )
  const said = (edits) => data.amounts(sheet, after(sheet, edits), edits)
  const cost = (edits, id) => after(sheet, edits).atlas.value('cost', after(sheet, edits).node(id))
  const remove = (...ids) => data.removeAll(sheet, ids).edits
  const one =
    'Legal had no value of its own for Cost. Its share of 33.33 EUR m stays in Corporate, and goes to the other parts there'
  assert.equal(cost(remove('x'), 'c'), 100)
  assert.equal(cost(remove('x'), 'y'), 50)
  assert.equal(said(remove('x')), one)
  assert.equal(said(data.moveTo(sheet, ['x'], 'o')), one)
  assert.equal(said(data.mergeInto(sheet, ['x'], 'o1')), one)
  // No other part without a value is there to get it.
  assert.equal(
    said(remove('x', 'y')),
    '2 capabilities had no value of their own for Cost. Their share of 66.67 EUR m stays in Corporate',
  )
  // One with a value takes it along, and one without does not.
  assert.equal(
    said(remove('x', 'z')),
    'Cost of Corporate goes from 100 to 70 EUR m. The total of Cost goes from 105 to 75 EUR m. ' + one,
  )
  // Inside the group, no share leaves it. A group without an amount has nothing to keep.
  assert.equal(said(data.mergeInto(sheet, ['x'], 'y')), '')
  assert.equal(said(data.moveTo(sheet, ['x'], 'z')), '')
  assert.equal(said(remove('c')), 'The total of Cost goes from 105 to 5 EUR m')
})

test('the text of a link leads back to the same capability, also when an id is the name of another one', () => {
  const sheet = new Sheet(
    createAtlas({
      roots: [
        { id: 'a', name: 'Payments' },
        { id: 'b', name: 'Payments' },
        { id: 'c', name: 'a' },
        { id: 'd', name: 'Sales' },
        { id: 's', name: 'Support' },
        { id: 't', name: 'Support (24 h)' },
        { id: 'g', name: 'Gone', children: [{ id: 'e', name: 'Fees' }] },
        { id: 'f', name: 'Gone / Fees', children: [{ id: 'h', name: 'Fees' }] },
      ],
      links: [
        { from: 'a', to: 'd', delay: 4 },
        { from: 'b', to: 'd' },
        { from: 'e', to: 'd' },
        // No capability has this id, but one has this name.
        { from: 'gone', to: 'd' },
        // With its delay, the name of the first one is the name of the second one.
        { from: 's', to: 'd', delay: 24 },
        { from: 't', to: 'd', delay: 24 },
      ],
    }),
  )
  const c = column(sheet, 'l:needs')
  const text = sheet.plain(c, sheet.node('d'), true)
  assert.equal(text, '#a (4 h); b; e; #gone; #s (24 h); Support (24 h) (24 h)')
  const same = data.read(sheet, c, text, undefined, 'd')
  assert.deepEqual(data.put(sheet, c, 'd', same.value), [])
  // One end less is one edit, and it is the right one.
  const less = data.read(sheet, c, text.replace('#a (4 h); ', ''), undefined, 'd')
  assert.deepEqual(data.put(sheet, c, 'd', less.value), [{ do: 'unlink', from: 'a', to: 'd' }])
  // The name of a capability is still the name.
  const other = data.read(sheet, c, 'a', undefined, 'd')
  assert.deepEqual(other.value, ['a'])
  assert.equal(data.put(sheet, c, 'd', other.value)[0].from, 'c')
})

test('the text of the links comes back as the same links in models with confusing names', () => {
  let seed = 7
  const pick = (list) => list[(seed = (seed * 48271) % 2147483647) % list.length]
  // An id with a delay at its end, such as `Support (24 h)`, has no clear text. No file gives such ids.
  const ids = ['a', 'b', 'c', 'd', '1', 'Fees', '#a', 'Support', 'a / b', 'Loans']
  const words = [...'aAb', 'Fees', 'Fees, Loans', 'Loans', 'a, b', 'Support', 'Support (24 h)', '#a']
  words.push('Fees / Loans', 'a / b', 'x; y', '(4 h)', 'gone', 'Fees (2 d)')
  for (let run = 0; run < 1000; run++) {
    const roots = []
    const nodes = [...new Set(Array.from({ length: 7 }, () => pick(ids)))].map((id) => {
      return { id, name: pick(words), children: [] }
    })
    nodes.forEach((n, i) => (i && pick([0, 1]) ? pick(nodes.slice(0, i)).children : roots).push(n))
    const links = Array.from({ length: 4 }, () => ({
      from: pick([...nodes, { id: 'gone' }]).id,
      to: pick(nodes).id,
      delay: pick([undefined, 0.5, 4, 24, 48]),
    })).filter(
      (l, i, all) => l.from !== l.to && i === all.findIndex((o) => o.from === l.from && o.to === l.to),
    )
    const sheet = new Sheet(createAtlas({ roots, links }))
    for (const c of ['l:needs', 'l:feeds'].flatMap((key) => column(sheet, key) ?? []))
      for (const n of sheet.nodes) {
        const text = sheet.plain(c, n, true)
        const to = data.read(sheet, c, text, undefined, n.id)
        const about = text + ' ' + JSON.stringify({ roots, links })
        assert.ok(to.ok, about)
        assert.deepEqual(data.put(sheet, c, n.id, to.value), [], about)
      }
  }
})
