import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { createAtlas, fromTable, fromWorkbook, openFile, planOf, toWorkbookBytes } from '../dist/capviz.js'
import { nameGroups } from '../dist/model/alike.js'
import { readZip, writeZip } from '../dist/office/zip.js'

const file = async (name) => new Uint8Array(await readFile(new URL('./files/' + name, import.meta.url)))
const truth = JSON.parse(await readFile(new URL('./files/bank-truth.json', import.meta.url), 'utf8'))
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.006, `${what ?? 'value'}: ${a}, expected ${b}`)

/** All capabilities of a model, with their level. */
const flat = (model) => {
  const out = []
  const visit = (n, depth, top) => {
    out.push({ ...n, depth, top })
    n.children?.forEach((c) => visit(c, depth + 1, top))
  }
  model.roots.forEach((r) => visit(r, 1, r.name))
  return out
}
const leaves = (model) => flat(model).filter((n) => !n.children?.length)
const keyOf = (model, role) =>
  Object.keys(model.measures ?? {}).find((k) => model.measures[k].role === role)
const sum = (list, key) => list.reduce((a, n) => a + (n[key] ?? 0), 0)
const paths = (model) => {
  const out = []
  const visit = (n, above) => {
    out.push([...above, n.name].join(' / '))
    n.children?.forEach((c) => visit(c, [...above, n.name]))
  }
  model.roots.forEach((r) => visit(r, []))
  return out
}

/** A sheet as `readWorkbook` gives it. A number is a number of Excel, and a text with digits is a text. */
const sheet = (name, rows, more = {}) => {
  const texts = {}
  rows.forEach((r, y) =>
    r.forEach((v, x) => {
      if (typeof v === 'string' && /^\D?[\d]/.test(v)) (texts[y] ??= []).push(x)
    }),
  )
  return { name, rows: rows.map((r) => r.map((v) => (v == null ? '' : String(v)))), texts, ...more }
}
/** Read sheets, and give the model, the reading and the questions by id. */
const read = async (sheets, options = {}) => {
  let reading
  const list = Array.isArray(sheets) ? sheets : [sheets]
  const model = await fromWorkbook(list, { ...options, reading: (r) => (reading = r) })
  return { model, reading, asked: Object.fromEntries(reading.questions.map((q) => [q.id, q])) }
}
const asks = (reading) => reading.questions.filter((q) => q.weight === 'ask').map((q) => q.id)

const november = await openFile(await file('bank-november.xlsx'))
const december = await openFile(await file('bank-december.xlsx'))

test('the untidy workbook of a bank reads as it is: capabilities, levels, cost and owners', () => {
  for (const [name, { model }] of Object.entries({ november, december })) {
    const want = truth[name]
    const all = flat(model)
    assert.equal(all.length, want.capabilities)
    assert.equal(leaves(model).length, want.leaves)
    if (want.levels)
      assert.deepEqual(
        [1, 2, 3, 4, 5].map((d) => all.filter((n) => n.depth === d).length),
        want.levels,
      )
    near(sum(leaves(model), 'Run cost 2026'), want.cost, name)
    for (const [top, cost] of Object.entries(want.cost_by_l1 ?? {}))
      near(
        sum(
          leaves(model).filter((n) => n.top === top),
          'Run cost 2026',
        ),
        cost,
        top,
      )
    assert.ok(all.every((n) => n.name === n.name.trim() && !/^total/i.test(n.name)))
    const owners = Object.values(model.sets).find((s) => s.role === 'units')
    assert.deepEqual(owners.items.map((i) => i.name).sort(), Object.keys(want.by_owner))
  }
})

test('the applications, projects and links on the other sheets connect, and the rest is skipped aloud', () => {
  const { model, reading } = november
  assert.deepEqual(
    reading.sheets.map((s) => [s.name, s.use]),
    [
      ['Read me', 'skip'],
      ['Capability model', 'capabilities'],
      ['Applications', 'items'],
      ['Projects', 'items'],
      ['Dependencies', 'links'],
      ['Lists', 'skip'],
    ],
  )
  assert.equal(reading.sheets[2].says, '140 applications, on 273 capabilities')
  assert.equal(reading.sheets[5].says, 'a list of choices, and not a part of the map')
  const { applications, projects } = model.sets
  assert.deepEqual([applications.role, projects.role], ['systems', 'programmes'])
  assert.equal(applications.items.length, truth.applications.count)
  const [name, count] = truth.applications.widest
  const widest = applications.items.find((i) => i.name === name)
  assert.equal(widest.capabilities.length, count)
  assert.deepEqual(
    [widest.Vendor, widest['Yearly cost (EUR m)'], widest.state, widest.end],
    ['In-house', 1.79, 'Eliminate', '2028-07-28'],
  )
  // One half of the rows has IDs with a comma, and the other half has names with a semicolon.
  const used = new Set(applications.items.flatMap((i) => i.capabilities))
  const level3 = flat(model).filter((n) => n.depth === 3)
  assert.equal(level3.length, truth.applications.level3)
  assert.equal(level3.filter((n) => !used.has(n.id)).length, truth.applications.level3_without)
  assert.equal(projects.items.length, truth.projects.count)
  near(sum(projects.items, 'Budget (EUR m)'), truth.projects.budget)
  assert.ok(projects.items.every((p) => p.start < p.end))
  assert.equal(model.links.length, 845)
  assert.ok(model.links.every((l) => l.delay >= 0))
  const atlas = createAtlas(model)
  assert.equal(atlas.issues.filter((i) => i.severity === 'error').length, 0)
})

test('CapViz asks about the owners and the size of the cost, and tells what the other choice gives', () => {
  const { reading } = november
  assert.deepEqual(asks(reading), ['capability-owner:same', 'run-cost:size'])
  assert.ok(reading.questions.length <= 10)
  const [owner, cost] = reading.questions
  assert.match(owner.text, /^48 names in Capability owner look like 12 names/)
  assert.ok(owner.examples.some((e) => e.from === 'Clarke, Emma' && e.to === 'Emma Clarke'))
  assert.match(cost.text, /^216 values in Run cost 2026 are about a million times larger than the others/)
  assert.match(cost.choices.find((c) => c.id === cost.chosen).gives, /^Total 1,457\.68 EUR m\. All 11 rows/)
  assert.match(
    cost.choices.find((c) => c.id === 'as-is').gives,
    /^Total 131,551,326\.13 EUR m\. 0 of 11 rows/,
  )
  const by = Object.fromEntries(reading.columns.map((c) => [c.sheet + '|' + c.name, c]))
  assert.equal(by['Capability model|Maturity (as-is, 1-5)'].role, 'maturity')
  assert.equal(by['Capability model|Maturity (to-be)'].role, 'target')
  assert.equal(by['Capability model|Strategic importance'].use, 'number')
  assert.equal(by['Capability model|Last reviewed'].use, 'date')
  assert.equal(by['Capability model|Comments'].use, 'text')
  // All rows have the same status, so it is no category for a view.
  assert.equal(by['Capability model|Status'].use, 'text')
  assert.equal(createAtlas(november.model).measures.get('Status').type, 'text')
  assert.equal(reading.rows['Capability model']['1.1.1'], 7)
})

test('maturity, importance and dates of the bank are numbers and dates', () => {
  const all = leaves(november.model)
  assert.ok(all.every((n) => n.Maturity === undefined || (n.Maturity >= 1 && n.Maturity <= 5)))
  assert.ok(all.filter((n) => n.Maturity === undefined).length < 230)
  const levels = new Set(all.flatMap((n) => n['Strategic importance'] ?? []))
  assert.deepEqual([...levels].sort(), [1, 2, 3, 4])
  assert.ok(
    all.every((n) => n['Last reviewed'] === undefined || /^\d{4}-\d\d(-\d\d)?$/.test(n['Last reviewed'])),
  )
})

const bare = ({ issues: _, ...model }) => model

test('a plan with all defaults gives the same model, and the plan of November reads December', async () => {
  const bytes = await file('bank-november.xlsx')
  const plan = JSON.parse(JSON.stringify(planOf(november.reading)))
  const again = await openFile(bytes, { plan })
  assert.deepEqual(bare(again.model), bare(november.model))
  assert.ok(again.reading.questions.every((q) => q.answered || q.choices.length === 1))
  assert.equal((again.model.issues ?? []).filter((i) => i.code === 'reading').length, 0)
  const next = await openFile(await file('bank-december.xlsx'), { plan })
  near(sum(leaves(next.model), 'Run cost 2026'), truth.december.cost)
  assert.deepEqual(asks(next.reading), asks(december.reading))
})

test('a person can change what a sheet, a column and a question mean', async () => {
  const plan = {
    sheets: { Projects: 'skip' },
    columns: {
      'Capability model': { Comments: { use: 'skip' }, 'Maturity (to-be)': { use: 'number', role: '' } },
    },
    answers: {
      'run-cost:size': 'as-is',
      'capability-owner:same': 'keep',
      'strategic-importance:order': 'words',
    },
  }
  // The sheets are enough to read the file again.
  const { model, reading } = await read(november.sheets, { plan })
  assert.equal(model.sets.projects, undefined)
  assert.ok(sum(leaves(model), 'Run cost 2026') > 1e8)
  // Forms that differ only in capitals are always one name.
  assert.equal(Object.values(model.sets).find((s) => s.role === 'units').items.length, 36)
  assert.ok(leaves(model).some((n) => n['Strategic importance'] === 'Very high'))
  assert.ok(flat(model).every((n) => n.Comments === undefined))
  assert.equal(createAtlas(model).measures.get('Maturity (to-be)').role, '')
  assert.ok(reading.questions.find((q) => q.id === 'run-cost:size').answered)
})

test('the workbook of November opens in less than 1.5 seconds', async () => {
  const bytes = await file('bank-november.xlsx')
  // Other programs can keep the computer busy, so the best of three counts.
  let best = Infinity
  for (let i = 0; i < 3; i++) {
    const start = performance.now()
    await openFile(bytes)
    best = Math.min(best, performance.now() - start)
  }
  assert.ok(best < 1500, 'it takes ' + Math.round(best) + ' ms')
})

// Small tables, each with one thing that goes wrong in real files.

const tidy = [
  ['ID', 'Level 1', 'Level 2', 'Maturity', 'Cost (EUR m)', 'Owner'],
  ['1', 'Payments', null, null, null, null],
  ['1.1', null, 'Cards', 2, 1.5, 'Ann Lee'],
  ['1.2', null, 'Transfers', 3, 2, 'Bo Kim'],
  ['2', 'Lending', null, null, null, null],
  ['2.1', null, 'Mortgages', 4, 5.25, 'Ann Lee'],
  ['2.2', null, 'Leasing', 1, 1, 'Bo Kim'],
  ['3', 'Risk', null, null, null, null],
  ['3.1', null, 'Credit risk', 3, 2, 'Cy Fox'],
  ['3.2', null, 'Fraud', 2, 1, 'Cy Fox'],
]
const map = sheet('Capabilities', tidy)

test('a tidy file gives no question', async () => {
  const { model, reading } = await read(map)
  assert.deepEqual(reading.questions, [])
  assert.equal(model.issues, undefined)
  assert.equal(flat(model).length, 9)
})

test('headings in two rows, with merged cells', async () => {
  const { model, asked } = await read(
    sheet(
      'Map',
      [
        ['Domain', 'Capability', 'Maturity', null, 'Cost (EUR m)', null],
        [null, null, 'Now', 'Target', '2025', '2026'],
        ['Payments', 'Cards', 2, 4, 1.5, 1.7],
        [null, 'Transfers', 3, 4, 2.5, 2.2],
        ['Lending', 'Mortgages', 1, 3, 4, 4.5],
      ],
      {
        merges: [
          { top: 0, left: 2, bottom: 0, right: 3 },
          { top: 0, left: 4, bottom: 0, right: 5 },
        ],
      },
    ),
  )
  const atlas = createAtlas(model)
  assert.equal(atlas.measures.get('Maturity').role, 'maturity')
  assert.equal(atlas.measures.get('Maturity (Target)').role, 'target')
  assert.deepEqual(
    [atlas.measures.get('Cost 2026').role, atlas.measures.get('Cost 2026').unit],
    ['cost', 'EUR m'],
  )
  // The other year stays an amount, but a view does not take it for the cost.
  assert.deepEqual(
    [atlas.measures.get('Cost 2025').role, atlas.measures.get('Cost 2025').aggregate],
    ['', 'sum'],
  )
  assert.equal(asked['role:cost'].choices[0].gives, 'Total 8 EUR m')
})

test('two columns that ask the same question have two names, and a later year is a target', async () => {
  const later = new Date().getFullYear() + 2
  const rows = (...heads) =>
    sheet('Map', [
      ['Area', 'Ability', ...heads],
      ['Fleet', 'Planning', ...heads.map((_, i) => 2 + i)],
      ['Fleet', 'Pricing', ...heads.map((_, i) => 1 + i)],
      ['Crew', 'Training', ...heads.map((_, i) => 3 + i)],
    ])
  const named = (model) =>
    Object.fromEntries([...createAtlas(model).measures.values()].map((m) => [m.label, m.role]))
  const facts = async (...heads) => named((await read(rows(...heads))).model)
  const both = { Maturity: 'maturity', Target: 'target' }
  assert.deepEqual(await facts('How good today (1-5)', `How good in ${later} (1-5)`), both)
  assert.deepEqual(await facts('Maturity', `Maturity ${later}`), {
    Maturity: 'maturity',
    [`Maturity ${later}`]: 'target',
  })
  // Both years are over, so the views use the newest one. The other one keeps its own name.
  assert.deepEqual(await facts('How good in 2023 (1-5)', 'How good in 2024 (1-5)'), {
    'How good in 2023': '',
    Maturity: 'maturity',
  })
  const pasted = [
    { name: 'Planning', 'How good today': 2, [`How good in ${later}`]: 4 },
    { name: 'Pricing', 'How good today': 3, [`How good in ${later}`]: 5 },
  ]
  assert.deepEqual(named(fromTable(pasted)), both)
})

test('merged cells of a level, and a level only in the first row of a block', async () => {
  const rows = [
    ['Level 1', 'Level 2', 'Cost', 'Owner'],
    ['Payments', 'Cards', 2, 'Ann Lee'],
    [null, 'Transfers', 3, null],
    ['Lending', 'Mortgages', 5, 'Bo Kim'],
    [null, 'Leasing', 1, null],
  ]
  const want = [
    'Payments',
    'Payments / Cards',
    'Payments / Transfers',
    'Lending',
    'Lending / Mortgages',
    'Lending / Leasing',
  ]
  const merges = [
    { top: 1, left: 0, bottom: 2, right: 0 },
    { top: 1, left: 3, bottom: 2, right: 3 },
  ]
  const merged = await read(sheet('Map', rows, { merges }))
  assert.deepEqual(paths(merged.model), want)
  assert.deepEqual(merged.model.sets.owner.items[0].capabilities, ['cards', 'transfers'])
  const plain = await read(sheet('Map', rows))
  assert.deepEqual(paths(plain.model), want)
  // Without the merged cell, nobody knows who owns Transfers.
  assert.deepEqual(plain.model.sets.owner.items[0].capabilities, ['cards'])
})

test('spaces before the names, and a pivot table with subtotals', async () => {
  const text = await openFile(
    'Capability,Maturity\nPayments,\n  Cards,2\n    Issuing,3\n    Disputes,1\n  Transfers,4\nLending,\n  Mortgages,3\n',
  )
  assert.deepEqual(paths(text.model).slice(0, 5), [
    'Payments',
    'Payments / Cards',
    'Payments / Cards / Issuing',
    'Payments / Cards / Disputes',
    'Payments / Transfers',
  ])
  assert.deepEqual([text.kind, text.reading.questions.map((q) => q.id)], ['table', ['tree:indents']])
  const pivot = await read(
    sheet(
      'Sheet1',
      [
        ['Row Labels', 'Sum of Cost'],
        ['Payments', 5],
        ['Cards', 2],
        ['Transfers', 3],
        ['Lending', 6],
        ['Mortgages', 5],
        ['Leasing', 1],
        ['Grand Total', 11],
      ],
      { indents: { 2: 2, 3: 2, 5: 2, 6: 2 } },
    ),
  )
  assert.equal(flat(pivot.model).length, 6)
  assert.equal(sum(flat(pivot.model), 'Cost'), 11)
  assert.match(pivot.asked['rows:total'].text, /same totals/)
  const blocks = await read(
    sheet('Sheet1', [
      ['Domain', 'Capability', 'Sum of Cost'],
      ['Payments', 'Cards', 2],
      [null, 'Transfers', 3],
      ['Payments Total', null, 5],
      ['Lending', 'Mortgages', 5],
      ['Lending Total', null, 6],
      ['Grand Total', null, 10],
    ]),
  )
  assert.equal(flat(blocks.model).length, 5)
  // A total that does not agree with its rows is a question.
  assert.equal(blocks.asked['rows:total'].weight, 'ask')
  assert.deepEqual(blocks.asked['rows:total'].examples[0], {
    from: 'Lending Total: 6',
    to: '5 from the rows',
    where: 'Row 6',
  })
})

test('a number in the name, a column with the level, and IDs that Excel changed', async () => {
  const coded = await read(
    sheet('Model', [
      ['Capability', 'Cost'],
      ['1 Payments', null],
      ['1.1 Cards', 2],
      ['1.2 Transfers', 3],
      ['2 Lending', null],
      ['2.1 Mortgages', 5],
    ]),
  )
  assert.deepEqual(
    flat(coded.model)
      .map((n) => [n.id, n.name])
      .slice(0, 2),
    [
      ['1', 'Payments'],
      ['1.1', 'Cards'],
    ],
  )
  const level = await read(
    sheet('Map', [
      ['Level', 'Capability', 'Cost'],
      [1, 'Payments', null],
      [2, 'Cards', null],
      [3, 'Issuing', 1],
      [3, 'Disputes', 1],
      [2, 'Transfers', 3],
      [1, 'Lending', null],
      [3, 'Mortgages', 5],
    ]),
  )
  assert.deepEqual(paths(level.model).at(-1), 'Lending / Mortgages')
  assert.deepEqual(asks(level.reading), ['level:use', 'level:step'])
  const rating = await read(
    level.reading &&
      sheet('Map', [
        ['Capability', 'Rating'],
        ['Cards', 3],
        ['Transfers', 2],
        ['Mortgages', 5],
        ['Fraud', 1],
        ['Audit', 3],
        ['Tax', 2],
      ]),
  )
  assert.equal(rating.model.roots.length, 6)
  assert.deepEqual(
    rating.reading.questions.map((q) => q.id),
    ['tree:flat'],
  )
  const lost = await read(
    sheet('Map', [
      ['ID', 'Capability', 'Cost'],
      [1, 'Payments', null],
      ...Array.from({ length: 11 }, (_, i) => [Number('1.' + (i + 1)), 'Part ' + 'abcdefghijk'[i], 1]),
      [2, 'Lending', null],
      [2.1, 'Mortgages', 4],
    ]),
  )
  assert.deepEqual(
    flat(lost.model)
      .slice(9, 12)
      .map((n) => n.id),
    ['1.9', '1.10', '1.11'],
  )
  assert.equal(lost.asked['id:zero'].count, 1)
})

test('percent, thousands in German and Danish, and currency signs', async () => {
  const percent = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Automation'],
      ['Payments', 'Cards', '45%'],
      ['Payments', 'Transfers', 0.3],
      ['Lending', 'Mortgages', '60 %'],
      ['Lending', 'Leasing', '10%'],
    ]),
  )
  assert.deepEqual(
    leaves(percent.model).map((n) => n.Automation),
    [45, 30, 60, 10],
  )
  assert.deepEqual(asks(percent.reading), ['automation:percent'])
  const german = await openFile(
    'Nr.;Domäne;Fähigkeit;Verantwortlicher;Kosten (EUR);Reifegrad Ist;Reifegrad Soll;Bedeutung\n1;Zahlungen;;;;;;\n1.1;;Karten;Müller, Eva;1.200.000,50;2,5;4;Hoch\n1.2;;Überweisung;Eva Müller;850.000;3;4;Mittel\n2;Kredit;;;;;;\n2.1;;Hypothek;Jan Koch;1.500;4;5;Niedrig\n;Summe;;;2.051.500,50;;;\n',
  )
  assert.deepEqual(
    leaves(german.model).map((n) => [n.id, n.Kosten, n['Reifegrad Ist']]),
    [
      ['1.1', 1200000.5, 2.5],
      ['1.2', 850000, 3],
      ['2.1', 1500, 4],
    ],
  )
  assert.equal(german.model.sets.verantwortlicher.items[0].name, 'Eva Müller')
  assert.equal(createAtlas(german.model).measures.get('Bedeutung').role, 'importance')
  const danish = await openFile(
    'Niveau 1;Niveau 2;Omkostninger (DKK);Modenhed;Ansvarlig\nBetaling;Kort;1.200;2;Jens Møller\nBetaling;Overførsel;950;3;Mette Holm\nUdlån;Boliglån;12.500;4;Jens Møller\n',
  )
  assert.deepEqual(
    leaves(danish.model).map((n) => n.Omkostninger),
    [1200, 950, 12500],
  )
  // Nothing in the file tells what 1,200 is.
  const unsure = await openFile(
    'Domain,Capability,Cost\nPay,Cards,"1,200"\nPay,Transfers,"2,350"\nLend,Mortgages,"3,100"\n',
  )
  assert.deepEqual(asks(unsure.reading), ['cost:thousands'])
  const signs = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Run cost'],
      ['Pay', 'Cards', '€ 1.2m'],
      ['Pay', 'Transfers', '€ 800k'],
      ['Lend', 'Mortgages', '$ 2m'],
      ['Lend', 'Leasing', '€ 3m'],
    ]),
  )
  assert.deepEqual(
    leaves(signs.model).map((n) => n['Run cost']),
    [1200, 800, undefined, 3000],
  )
  assert.equal(signs.model.measures['Run cost'].unit, 'thousand EUR')
  assert.deepEqual(asks(signs.reading), ['run-cost:currency'])
})

test('kEUR beside EUR, in two columns and in one', async () => {
  const two = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Cost 2025 (EUR)', 'Cost 2026 (kEUR)'],
      ['Pay', 'Cards', 1200000, 1300],
      ['Pay', 'Transfers', 800000, 900],
      ['Lend', 'Mortgages', 2500000, 2400],
    ]),
  )
  assert.deepEqual(asks(two.reading), ['role:cost'])
  assert.equal(two.asked['role:cost'].choices[1].gives, 'Total 4,600 kEUR')
  const one = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Cost'],
      ['Pay', 'Cards', '1200 kEUR'],
      ['Pay', 'Transfers', '800 kEUR'],
      ['Lend', 'Mortgages', '2500000 EUR'],
      ['Lend', 'Leasing', '900 kEUR'],
    ]),
  )
  assert.deepEqual(
    leaves(one.model).map((n) => n.Cost),
    [1200000, 800000, 2500000, 900000],
  )
})

/** One column with costs. `ways` are functions that write a number, and the rows take them in turn. */
const costs = async (
  heading,
  ways,
  values = [1959, 6549, 2220, 183, 7092, 1518, 610, 8039, 27, 5800, 933, 3184],
) => {
  const { model, asked, reading } = await read(
    sheet('Map', [
      ['Domain', 'Capability', heading],
      ...values.map((v, i) => [i % 2 ? 'Pay' : 'Lend', 'Part ' + (i + 1), ways[i % ways.length](v)]),
    ]),
  )
  const found = new Map(leaves(model).map((n) => [n.name, n]))
  const { key } = reading.columns.find((c) => c.name === heading)
  // The values are in thousands.
  return {
    got: values.map((_, i) => found.get('Part ' + (i + 1))[key]),
    values,
    asked,
    asks: asks(reading),
  }
}
const grouped = (n, sign) => String(n).replace(/\B(?=(\d{3})+$)/g, sign)
const millions = (v, sign, digits = 3) => (v / 1000).toFixed(digits).replace('.', sign)

test('each way to write a cost in one column has its own sign before the decimals', async () => {
  const full = (sign, before, after) => (v) => before + grouped(v * 1000, sign) + after
  for (const [heading, size, ways] of [
    ['Cost (EUR)', 1000, [(v) => `€${millions(v, '.')}M`, full(',', '€', '')]],
    // The same sign has two meanings.
    ['Cost (EUR)', 1000, [(v) => `€${millions(v, '.')}M`, full('.', '', '')]],
    [
      'Cost (EUR k)',
      1,
      [(v) => grouped(v, ','), (v) => `€${millions(v, '.')}M`, (v) => grouped(v, ',') + '.0'],
    ],
    [
      'Omkostning (kr.)',
      1000,
      [
        full('.', '', ' kr.'),
        (v) =>
          `${Number(v / 1000)
            .toString()
            .replace('.', ',')} mio. kr.`,
        (v) => grouped(v, '.') + ' t.kr.',
        (v) => v * 1000,
      ],
    ],
    ['Kosten', 0.001, [(v) => `${millions(v, ',')} Mio. €`, (v) => `EUR ${millions(v, '.')}m`]],
  ]) {
    const { got, values, asks } = await costs(heading, ways)
    values.forEach((v, i) => near(got[i], v * size, `${heading}: ${ways[i % ways.length](v)}`))
    assert.deepEqual(asks, [], heading)
  }
})

test('a way to write a cost that is not clear is a question, and one choice is the true number', async () => {
  // `1.959` beside `6,549.0`: the size says 1,959, and the point says 1.959.
  const unsure = await costs('Cost (EUR k)', [(v) => grouped(v, '.'), (v) => grouped(v, ',') + '.0'])
  assert.deepEqual(unsure.asks, ['cost:thousands-point'])
  assert.deepEqual(unsure.got, unsure.values)
  assert.match(unsure.asked['cost:thousands-point'].choices[1].label, /: 1\.959 is 1\.959$/)
  // `€183,000` below a heading in thousands follows the heading, or it is in full euros.
  const heading = await costs('Cost (EUR k)', [
    (v) => `€${grouped(v * 1000, ',')}`,
    (v) => `€${millions(v, '.', 2)}M`,
  ])
  assert.deepEqual(heading.asks, ['cost:size'])
  assert.equal(heading.asked['cost:size'].text.includes('have only a currency, such as €1,959,000'), true)
  assert.equal(heading.got[0], 1959)
  // `1.96` beside `€6.5M` is in millions too.
  const bare = await costs('Cost (EUR)', [(v) => millions(v, '.', 2), (v) => `€${millions(v, '.', 2)}M`])
  assert.deepEqual(bare.asks, ['cost:size'])
  assert.equal(bare.got[0], 1960000)
})

test('a column with one way to write a cost gives no question', async () => {
  for (const [heading, cells, want] of [
    ['Cost', ['1.5', '2.75', '1.200', '0.8'], [1.5, 2.75, 1.2, 0.8]],
    ['Cost (EUR)', ['1234.25', '9850.5', '2023.75', '23.125'], [1234.25, 9850.5, 2023.75, 23.125]],
    ['Cost (EUR k)', ['€1,200', '€850', '€2,400', '€640'], [1200, 850, 2400, 640]],
    ['Cost (EUR)', ['€597,000', '€645,000', '€415,000', '€27,000'], [597000, 645000, 415000, 27000]],
    ['FTE', [5, 12, '1,5', '2,250'], [5, 12, 1.5, 2.25]],
  ]) {
    const { got, asks } = await costs(heading, [(i) => cells[i]], [0, 1, 2, 3])
    assert.deepEqual(got, want, heading)
    assert.deepEqual(asks, [], heading)
  }
})

test('a value that is not on the scale, a value between two grades, and one amount in another size', async () => {
  const { model, asked, reading } = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Cost (EUR m)', 'Maturity'],
      ['Pay', 'Cards', 0.28, 2],
      ['Pay', 'Transfers', 0.4, 44],
      ['Lend', 'Mortgages', 'approx 0.3', 3],
      ['Lend', 'Leasing', '0.1-0.2', '2-3'],
      ['Risk', 'Fraud', null, 'soon'],
      ['Risk', 'Audit', 280000, 4],
      ['Risk', 'Tax', 0.2, 3],
    ]),
  )
  assert.deepEqual(
    leaves(model).map((n) => n.Maturity),
    [2, undefined, 3, 2.5, undefined, 4, 3],
  )
  assert.deepEqual(
    leaves(model).map((n) => n.Cost),
    [0.28, 0.4, 0.3, undefined, undefined, 0.28, 0.2],
  )
  assert.deepEqual(asks(reading), ['cost:size', 'maturity:between', 'maturity:outside', 'cells:empty'])
  assert.equal(asked['cells:empty'].count, 2)
})

test('duplicate headings, empty rows, a note below the list and a hidden sheet', async () => {
  const twice = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Owner', 'Owner', 'Maturity', 'Maturity'],
      ['Pay', 'Cards', 'Ann Lee', 'Bo Kim', 2, 3],
      ['Pay', 'Transfers', 'Ann Lee', 'Cy Fox', 3, 5],
    ]),
  )
  assert.deepEqual(asks(twice.reading), ['role:units', 'role:maturity'])
  const atlas = createAtlas(twice.model)
  assert.deepEqual(
    [...atlas.sets.values()].map((s) => s.role),
    ['units', ''],
  )
  const other = await read(
    twice.reading &&
      sheet('Map', [
        ['Domain', 'Capability', 'Owner', 'Owner'],
        ['Pay', 'Cards', 'Ann Lee', 'Bo Kim'],
        ['Pay', 'Transfers', 'Ann Lee', 'Cy Fox'],
      ]),
    {
      plan: { answers: { 'role:units': 'owner-2' } },
    },
  )
  assert.deepEqual(
    [...createAtlas(other.model).sets.values()].map((s) => s.role),
    ['', 'units'],
  )
  const gaps = await read(
    sheet('Map', [
      [],
      ['Domain', 'Capability', 'Cost'],
      [],
      ['Pay', 'Cards', 2],
      [],
      [null, 'Transfers', 3],
      [],
      ['Lend', 'Mortgages', 5],
      [],
      ['Note: draft'],
    ]),
  )
  assert.equal(flat(gaps.model).length, 5)
  assert.deepEqual(gaps.asked['rows:notes'].examples, [{ from: 'Note: draft', where: 'Row 10' }])
})

test('the forms of a name, and two owners in one cell', async () => {
  const last = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Owner'],
      ['Pay', 'Cards', 'Berg, Anna'],
      ['Pay', 'Transfers', 'Holm, Jonas'],
      ['Lend', 'Mortgages', 'Berg, Anna'],
      ['Lend', 'Leasing', 'Nair, Priya'],
    ]),
  )
  assert.deepEqual(
    last.model.sets.owner.items.map((i) => i.name),
    ['Berg, Anna', 'Holm, Jonas', 'Nair, Priya'],
  )
  assert.deepEqual(last.reading.questions, [])
  const two = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Owner'],
      ['Pay', 'Cards', 'Anna Berg / Jonas Holm'],
      ['Pay', 'Transfers', 'Jonas Holm'],
      ['Lend', 'Mortgages', 'Anna Berg & Priya Nair'],
      ['Lend', 'Leasing', 'Sales & Marketing'],
      ['Lend', 'Loans', 'Priya Nair'],
    ]),
  )
  assert.deepEqual(
    two.model.sets.owner.items.map((i) => i.name),
    ['Anna Berg', 'Jonas Holm', 'Priya Nair', 'Sales & Marketing'],
  )
  assert.deepEqual(asks(two.reading), ['owner:two'])
  // A. Berg can be Anna or Adam, so CapViz does not choose.
  const unclear = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Owner'],
      ['Pay', 'Cards', 'Anna Berg'],
      ['Pay', 'Transfers', 'Adam Berg'],
      ['Lend', 'Mortgages', 'A. Berg'],
    ]),
  )
  assert.equal(unclear.model.sets.owner.items.length, 3)
  assert.deepEqual(
    unclear.asked['owner:who-a-berg'].choices.map((c) => c.id),
    ['own', 'anna-berg', 'adam-berg'],
  )
})

test('one capability in more rows: the amounts are added, and CapViz asks', async () => {
  const rows = [
    ['Domain', 'Capability', 'Application', 'Cost', 'Maturity'],
    ['Pay', 'Cards', 'CoreX', 5, 3],
    ['Pay', 'Cards', 'LoanY', 3, 3],
    ['Pay', 'Transfers', 'CoreX', 2, 4],
  ]
  const { model, asked } = await read(sheet('Export', rows))
  assert.deepEqual(
    leaves(model).map((n) => n.Cost),
    [8, 2],
  )
  assert.deepEqual(
    asked['rows:twice'].choices.map((c) => c.gives),
    ['Total 10 in Cost', 'Total 5 in Cost', 'Total 7 in Cost'],
  )
  // The same amount in each row is one amount.
  rows[2][3] = 5
  const same = await read(sheet('Export', rows))
  assert.deepEqual([leaves(same.model)[0].Cost, same.reading.questions.length], [5, 0])
})

test('an amount on an upper level that is not the sum of the values below', async () => {
  const { model, asked } = await read(
    sheet('Map', [
      ['L1', 'L2', 'Cost'],
      ['Pay', null, 20],
      [null, 'Cards', 12],
      [null, 'Transfers', 5],
      ['Lend', null, 7],
      [null, 'Mortgages', null],
    ]),
  )
  assert.equal(sum(flat(model), 'Cost'), 24)
  assert.deepEqual(
    asked['cost:levels'].choices.map((c) => c.gives),
    ['Total 24', 'Total 27'],
  )
})

const names = (set) => set.items.map((i) => [i.name, i.capabilities.map((c) => c.capability ?? c)])

test('a matrix with marks, with the capabilities at the top or at the side', async () => {
  const want = [
    ['CoreX', ['1.1', '1.2']],
    ['LoanY', ['2.1']],
    ['Guard', ['1.1', '3.2']],
  ]
  const top = await read([
    map,
    sheet('App matrix', [
      ['Application', 'Vendor', 'Cards', 'Transfers', 'Mortgages', 'Fraud'],
      ['CoreX', 'Acme', 'x', 'x', null, null],
      ['LoanY', 'Bolt', null, null, 'X', '-'],
      ['Guard', 'Acme', 'x', null, null, '✓'],
    ]),
  ])
  assert.deepEqual(names(top.model.sets.applications), want)
  assert.equal(top.model.sets.applications.items[0].Vendor, 'Acme')
  const side = await read([
    map,
    sheet('Systems', [
      ['Capability', 'CoreX', 'LoanY', 'Guard'],
      ['Cards', 'x', null, 'x'],
      ['Transfers', 'x', null, null],
      ['Mortgages', null, 'x', null],
      ['Fraud', null, null, 'x'],
      ['Crypto custody', null, 'x', null],
    ]),
  ])
  assert.deepEqual(names(side.model.sets.systems), want)
  assert.match(
    side.asked['systems.names:unknown'].text,
    /^1 name on Systems is not in the map: Crypto custody/,
  )
})

test('a matrix with the names of the levels is not the list of the capabilities', async () => {
  const places = [
    ['Retail', 'Planning'],
    ['Retail', 'Pricing'],
    ['Wholesale', 'Planning'],
    ['Wholesale', 'Contracts'],
    ['Shared', 'Payroll'],
  ]
  const marks = (sign) => [
    [sign, null, null, sign],
    [null, sign, null, null],
    [sign, null, null, null],
    [null, sign, sign, null],
    [null, null, null, sign],
  ]
  const apps = ['Heron', 'Falcon', 'Plover', 'Raven']
  const matrix = (name, heads, sign) =>
    sheet(name, [[...heads, ...apps], ...places.map((p, i) => [...p, ...marks(sign)[i]])])
  const list = (heads, more) => sheet('Overview', [heads, ...places.map((p, i) => [...p, more[i]])])
  const items = (model) => {
    const [set] = Object.values(model.sets).filter((s) => s.role !== 'units')
    return names(set)
      .map(([name, on]) => [name, on.length])
      .sort()
  }
  const want = [
    ['Falcon', 2],
    ['Heron', 2],
    ['Plover', 1],
    ['Raven', 2],
  ]
  const [apart, land] = [
    matrix('App matrix', ['Domain', 'Capability'], 'X'),
    ['Ann Lee', 'Bo Kim', 'Cy Fox'],
  ]
  for (const sheets of [
    [list(['L1', 'L2', 'Maturity'], [2, 3, 1, 4, 2]), apart],
    [matrix('Landscape', ['Domain', 'Capability'], '●'), list(['L1', 'L2', 'Owner'], [...land, ...land])],
    [
      matrix('Ark2', ['Omr\u00e5de', 'Evne'], 1),
      list(['Omr\u00e5de', 'Evne', 'Modenhed'], [2, 3, 1, 4, 2]),
    ],
  ]) {
    const { model, reading } = await read(sheets)
    assert.deepEqual(items(model), want)
    assert.equal(leaves(model).length, 5)
    assert.equal(reading.sheets.find((s) => s.use === 'capabilities').name, 'Overview')
    assert.deepEqual(asks(reading), [])
    // The same result when a person says it.
    const plan = { sheets: { [sheets.find((s) => s.name !== 'Overview').name]: 'items' } }
    assert.deepEqual(items((await read(sheets, { plan })).model), want)
  }
  // The matrix is all that there is.
  const alone = await read(apart)
  assert.deepEqual(asks(alone.reading), ['marks:use'])
  assert.deepEqual([items(alone.model), alone.model.sets['app-matrix'].role], [want, 'systems'])
  assert.equal(alone.reading.columns.find((c) => c.name === 'Heron').use, 'mark')
  const answers = { 'marks:use': 'values' }
  const flags = await read(apart, { plan: { ...planOf(alone.reading), answers } })
  assert.deepEqual([flags.model.sets, leaves(flags.model)[0].Heron], [undefined, 'X'])
  assert.deepEqual(items((await read(apart, { plan: planOf(alone.reading) })).model), want)
})

test('a list of applications with marks about each of them is no matrix', async () => {
  const { model } = await read([
    map,
    sheet('Applications', [
      ['Application', 'Supports', 'Cloud', 'Critical', 'Personal data'],
      ['CoreX', 'Cards; Transfers', 'x', null, 'x'],
      ['LoanY', 'Mortgages', null, 'x', null],
      ['Guard', 'Cards; Fraud', 'x', null, null],
    ]),
  ])
  assert.deepEqual(names(model.sets.applications), [
    ['CoreX', ['1.1', '1.2']],
    ['LoanY', ['2.1']],
    ['Guard', ['1.1', '3.2']],
  ])
  assert.equal(model.sets.applications.items[1].Critical, 'x')
})

test('one row for each pair, with the names of the applications on another sheet', async () => {
  const { model, reading } = await read([
    map,
    sheet('App list', [
      ['App ID', 'Name', 'Vendor', 'Lifecycle', 'Cost (kEUR)'],
      ['A1', 'CoreX', 'Acme', 'Retire', 300],
      ['A2', 'LoanY', 'Bolt', 'Live', 120],
      ['A3', 'Alone', 'Bolt', 'Live', 10],
    ]),
    sheet('App to capability', [
      ['App ID', 'Capability ID', 'Use'],
      ['A1', 1.1, 'High'],
      ['A1', 1.2, 'Low'],
      ['A2', 2.1, 'High'],
      ['A2', 2.2, 'High'],
    ]),
  ])
  const [set] = Object.values(model.sets).filter((s) => s.role === 'systems')
  assert.deepEqual(names(set), [
    ['CoreX', ['1.1', '1.2']],
    ['LoanY', ['2.1', '2.2']],
    ['Alone', []],
  ])
  assert.deepEqual([set.items[0].state, set.items[0]['Cost (kEUR)']], ['Retire', 300])
  // The use differs for each pair, so it is a part of the pair.
  assert.deepEqual(set.items[0].capabilities[1], { Use: 'Low', capability: '1.2' })
  assert.match(reading.sheets[1].says, /1 of them has no capability$/)
})

test('links with other headings, in a matrix, and with names that are not clear', async () => {
  const pairs = (model) => (model.links ?? []).map((l) => [l.from, l.to, ...(l.delay ? [l.delay] : [])])
  const needs = await read([
    map,
    sheet('Deps', [
      ['Capability', 'Depends on', 'Delay'],
      ['Cards', 'Fraud; Credit risk', '4 h'],
      ['Mortgages', '3.1', '2 days'],
    ]),
  ])
  assert.deepEqual(pairs(needs.model), [
    ['3.2', '1.1', 4],
    ['3.1', '1.1', 4],
    ['3.1', '2.1', 48],
  ])
  assert.deepEqual(needs.reading.questions, [])
  const sides = [
    map,
    sheet('Interfaces', [
      ['Capability A', 'Capability B'],
      ['Cards', 'Fraud'],
      ['Transfers', 'Fraud'],
    ]),
  ]
  const open = await read(sides)
  assert.deepEqual(asks(open.reading), ['interfaces.links:direction'])
  assert.deepEqual(pairs(open.model)[0], ['1.1', '3.2'])
  const turned = await read(sides, {
    plan: { ...planOf(open.reading), answers: { 'interfaces.links:direction': 'second' } },
  })
  assert.deepEqual(pairs(turned.model)[0], ['3.2', '1.1'])
  const matrix = await read([
    map,
    sheet('DSM', [
      [null, 'Cards', 'Transfers', 'Mortgages', 'Fraud'],
      ['Cards', null, 'x', null, 'x'],
      ['Transfers', null, null, null, 'x'],
      ['Mortgages', null, null, null, null],
      ['Fraud', null, null, null, null],
    ]),
  ])
  assert.deepEqual(pairs(matrix.model), [
    ['1.2', '1.1'],
    ['3.2', '1.1'],
    ['3.2', '1.2'],
  ])
  assert.deepEqual(asks(matrix.reading), ['dsm.links:direction'])
})

test('a sheet with more values for the capabilities, and a second maturity', async () => {
  const { model, reading, asked } = await read([
    map,
    sheet('Workshop', [
      ['Ref', 'Capability', 'Maturity', 'FTE', 'Regulated'],
      ['1.1', 'Cards', '3 - Defined', 12, 'Yes'],
      ['1.2', 'Transfers', '2 - Repeatable', 5, 'No'],
      ['2.1', 'Mortgages', 5, 3.5, 'Yes'],
    ]),
  ])
  assert.equal(reading.sheets[1].use, 'values')
  const cards = flat(model).find((n) => n.id === '1.1')
  assert.deepEqual([cards.Maturity, cards['Maturity 2'], cards.FTE, cards.Regulated], [2, 3, 12, 'Yes'])
  assert.equal(asked['workshop.role:maturity'].chosen, 'main')
  assert.equal(createAtlas(model).measures.get('Maturity 2').role, '')
  assert.equal(reading.rows.Workshop['1.2'], 3)
})

test('numbers that look like IDs do not connect a sheet, and an ID without its zero is a question', async () => {
  const budget = await read([
    map,
    sheet('Budget', [
      ['Department', 'Budget (EUR m)', 'Rank'],
      ['Operations', 1.1, 1],
      ['Technology', 2.1, 2],
      ['Legal', 1.2, 3],
    ]),
  ])
  assert.equal(budget.reading.sheets[1].use, 'skip')
  assert.match(budget.reading.sheets[1].says, /cannot connect it$/)
  assert.deepEqual(budget.reading.questions, [])
  const ten = sheet('Map', [
    ['ID', 'Capability'],
    ['1', 'Payments'],
    ...Array.from({ length: 11 }, (_, i) => ['1.' + (i + 1), 'Part ' + 'abcdefghijk'[i]]),
  ])
  const lost = await read([
    ten,
    sheet('Applications', [
      ['Application', 'Capability ID'],
      ['CoreX', 1.1],
      ['LoanY', 1.2],
      ['Zed', 1.3],
    ]),
  ])
  assert.deepEqual(names(lost.model.sets.applications)[0], ['CoreX', []])
  assert.deepEqual(asks(lost.reading), ['applications.names:twice'])
})

test('two versions of a list, and a list in parts', async () => {
  const old = sheet(
    'Capabilities 2025',
    tidy.map((r, y) => (y ? [...r.slice(0, 4), r[4] && r[4] * 2, r[5]] : r)),
  )
  const both = await read([map, old])
  near(sum(flat(both.model), 'Cost'), 12.75)
  assert.deepEqual(asks(both.reading), ['sheets:versions'])
  const other = await read([map, old], {
    plan: { ...planOf(both.reading), answers: { 'sheets:versions': 'capabilities-2025' } },
  })
  near(sum(flat(other.model), 'Cost'), 25.5)
  // What a person said about the columns of the other version stays, also when the question chooses that version.
  const things = (name, cost) =>
    sheet(name, [
      ['Thing', 'Container', 'Cost'],
      ['Payments', '', ''],
      ['Lending', '', ''],
      ['Cards', 'Payments', cost],
      ['Transfers', 'Payments', cost],
      ['Mortgages', 'Lending', cost],
    ])
  const columns = { Thing: { use: 'name' }, Container: { use: 'parent' } }
  for (const [chosen, cost] of [
    ['things-2025', 3],
    ['things-2026', 6],
  ]) {
    const { model } = await read([things('Things 2025', 1), things('Things 2026', 2)], {
      plan: {
        columns: { 'Things 2025': columns, 'Things 2026': columns },
        answers: { 'sheets:versions': chosen },
      },
    })
    assert.deepEqual(paths(model), [
      'Payments',
      'Payments / Cards',
      'Payments / Transfers',
      'Lending',
      'Lending / Mortgages',
    ])
    assert.equal(sum(leaves(model), 'Cost'), cost)
  }
  const part = (name, rows) => sheet(name, [['Level 2', 'Level 3', 'Cost'], ...rows])
  const parts = await read([
    part('Payments', [
      ['Cards', 'Issuing', 2],
      ['Transfers', 'Domestic', 1],
    ]),
    part('Lending', [['Mortgages', 'Advice', 2]]),
  ])
  assert.deepEqual(paths(parts.model).at(-1), 'Lending / Mortgages / Advice')
  assert.deepEqual(asks(parts.reading), ['sheets:parts'])
})

/** A map of three domains, each with six capabilities, and facts about them on another sheet. */
const areas = ['Sales', 'Service', 'Finance']
const works = areas.flatMap((d) =>
  [1, 2].flatMap((g) => ['plan', 'run', 'learn'].map((c) => [d, d + ' group ' + g, `${d} ${c} ${g}`])),
)
const deepMap = sheet('Map', [['Domain', 'Group', 'Capability'], ...works])
const flatMap = sheet('Map', [['Domain', 'Capability'], ...works.map(([d, , c]) => [d, c])])
const factsOf = (names) =>
  sheet('Facts', [
    ['Domain', 'Capability', 'Maturity', 'Cost'],
    ...works.map((w, i) => [...names(w, i), (i % 5) + 1, i + 1]),
  ])

test('facts with other names for the domains stay facts, and CapViz asks which sheet is the map', async () => {
  const other = { Sales: 'Commercial', Service: 'Care', Finance: 'Money' }
  for (const map of [deepMap, flatMap]) {
    const sheets = [map, factsOf(([d, , c]) => [other[d], c])]
    const { model, reading, asked } = await read(sheets)
    assert.deepEqual(asks(reading), ['sheets:map'])
    assert.equal(
      asked['sheets:map'].text,
      'Map and Facts have the same capabilities below other names: Sales, Service and Finance on Map, and Commercial, Care and Money on Facts',
    )
    assert.deepEqual(tops(model), areas)
    // No fact is lost, and the domains of the facts are no list of items.
    assert.equal(sum(leaves(model), 'Cost'), 171)
    assert.equal(leaves(model).filter((n) => n.Maturity).length, 18)
    assert.equal(model.sets, undefined)
    assert.ok(model.issues.some((i) => /CapViz chose: Map is the map$/.test(i.message)))

    const turned = await read(sheets, { plan: { answers: { 'sheets:map': 'facts' } } })
    assert.deepEqual(tops(turned.model), Object.values(other))
    assert.equal(sum(leaves(turned.model), 'Cost'), 171)
    assert.equal(turned.model.sets, undefined)
    // The plan of a reading decides the same for the next file.
    const again = await read(sheets, { plan: planOf(turned.reading) })
    assert.deepEqual(paths(again.model), paths(turned.model))
    // The person changes the answer, and the plan has the columns of the other choice.
    const back = await read(sheets, {
      plan: { ...planOf(turned.reading), answers: { 'sheets:map': 'map' } },
    })
    assert.deepEqual(paths(back.model), paths(model))
    assert.equal(sum(leaves(back.model), 'Cost'), 171)
    // A person who says what a sheet is for gets no question.
    const told = await read(sheets, { plan: { sheets: { Map: 'capabilities' } } })
    assert.deepEqual(asks(told.reading), [])
    assert.deepEqual(tops(told.model), areas)
  }
})

test('a plan keeps what it says about the values when another sheet becomes the map', async () => {
  // The facts become the map. Their cost stays out, as the person said.
  const facts = factsOf(([d, , c]) => ['Group ' + d, c])
  const skip = { Domain: { use: 'text' }, Capability: { use: 'capability' }, Cost: { use: 'skip' } }
  const up = await read([deepMap, facts], {
    plan: { columns: { Facts: skip }, answers: { 'sheets:map': 'facts' } },
  })
  assert.deepEqual(
    tops(up.model),
    areas.map((d) => 'Group ' + d),
  )
  assert.equal(sum(flat(up.model), 'Cost'), 0)
  assert.equal(leaves(up.model).filter((n) => n.Maturity).length, 18)

  // The map becomes facts, with a tree from a name and a parent, or from levels. Its names are now capabilities.
  const list = sheet('List', [
    ['Name', 'Parent', 'Cost'],
    ...areas.map((d) => ['Group ' + d, '', '']),
    ...works.map(([d, , c], i) => [c, 'Group ' + d, i + 1]),
  ])
  const named = { Name: { use: 'name' }, Parent: { use: 'parent' }, Cost: { use: 'number', role: 'cost' } }
  const levels = {
    Domain: { use: 'level', level: 1 },
    Capability: { use: 'level', level: 2 },
    Cost: { use: 'number', role: 'cost' },
  }
  for (const [other, columns] of [
    [list, named],
    [facts, levels],
  ]) {
    const down = await read([other, flatMap], {
      plan: { columns: { [other.name]: columns }, answers: { 'sheets:map': 'map' } },
    })
    assert.deepEqual(tops(down.model), areas, other.name)
    assert.equal(sum(leaves(down.model), 'Cost'), 171, other.name)
    assert.equal(down.model.sets, undefined, other.name)
  }
})

test('a plan for a part of the columns does not change what the other columns are', async () => {
  // `Area` has the teams. This sheet was never the map, so the teams stay items.
  const plan = { columns: { Details: { Area: { use: 'name' } } } }
  for (const more of [[], ['Location']]) {
    const teams = sheet('Details', [
      ['Area', 'Capability', 'Cost', ...more],
      ...works.map(([, , c], i) => ['Team ' + (i % 4), c, i + 1, ...more.map(() => 'Site ' + (i % 3))]),
    ])
    const { model } = await read([flatMap, teams], { sheet: 'Map', plan })
    const [{ items }] = Object.values(model.sets ?? { none: { items: [] } })
    assert.deepEqual(
      items.map((i) => [i.name, i.capabilities.length]),
      [0, 1, 2, 3].map((i) => ['Team ' + i, i < 2 ? 5 : 4]),
    )
  }
})

test('a list of items below the heading Name stays a list, and does not become the map', async () => {
  const list = (head, item) =>
    sheet('Sheet2', [
      head,
      ...works.map(([d, , c], i) => {
        const row = { Capability: c, Domain: d, Cost: i + 1, Owner: 'Unit ' + (i % 2) }
        return head.map((h) => row[h] ?? item + ' ' + (i % 7))
      }),
    ])
  const rows = works.map(([d, , c], i) => [d, c, (i % 5) + 1, 'Note ' + i])
  const map = (n) =>
    sheet(
      'Map',
      [['Domain', 'Capability', 'Maturity', 'Notes'], ...rows].map((r) => r.slice(0, n)),
    )
  for (const [columns, head, question] of [
    [4, ['Name', 'Capability', 'Cost'], []],
    [4, ['Name', 'Domain', 'Cost'], []],
    [4, ['Function', 'Domain', 'Cost'], []],
    // This sheet has more names and more columns than the map.
    [2, ['Name', 'Capability', 'Cost'], ['sheets:map']],
    [3, ['Name', 'Capability', 'Cost', 'Owner'], ['sheets:map']],
  ])
    for (const turned of [false, true]) {
      const sheets = [map(columns), list(head, 'Thing')]
      const { model, reading } = await read(turned ? sheets.reverse() : sheets)
      const told = [columns, ...head, turned].join(' ')
      assert.deepEqual(tops(model), areas, told)
      assert.deepEqual(asks(reading), question, told)
      assert.equal(sum(flat(model), 'Cost'), 0, told)
      const { items } = Object.values(model.sets).find((s) => s.items.length === 7)
      assert.equal(items[0].name, 'Thing 0', told)
    }

  // The capability stands before the name.
  for (const [head, question] of [
    [['Capability', 'Name', 'Cost', 'Owner'], ['sheets:map']],
    [['Capability', 'Title', 'Cost', 'Owner'], []],
  ])
    for (const turned of [false, true]) {
      const sheets = [flatMap, list(head, 'Thing')]
      const { model, reading } = await read(turned ? sheets.reverse() : sheets)
      assert.deepEqual(tops(model), areas, head.join())
      assert.equal(flat(model).length, areas.length + 18, head.join())
      assert.deepEqual(asks(reading), question, head.join())
    }

  // A person can say that a sheet has items, with their name or their ID.
  const facts = factsOf(([d, , c]) => ['Group ' + d, c])
  const items = async (columns) => {
    const { model } = await read([flatMap, facts], { sheet: 'Map', plan: { columns: { Facts: columns } } })
    return Object.values(model.sets ?? {}).flatMap((s) => s.items).length
  }
  assert.equal(await items(undefined), 0)
  assert.equal(await items({ Domain: { use: 'name' } }), areas.length)
  assert.equal(await items({ Cost: { use: 'id' } }), 18)
})

test('a cell with more than one capability shows that a sheet is a list, and not the map', async () => {
  const names = works.map((w) => w[2])
  const list = (item, between, more = 1) =>
    sheet('Sheet2', [
      [item, 'Capability', 'Cost', 'Owner', 'Notes'],
      ...names
        .slice(0, 9)
        .map((c, i) => [
          'Thing ' + i,
          i < 9 * more ? c + between + names[i + 9] : c,
          i + 1,
          'Unit ' + (i % 2),
          'Note ' + i,
        ]),
    ])
  for (const item of ['Name', 'System', 'Application name', 'Vendor', 'Function'])
    for (const [between, more] of [
      ['; ', 1],
      [', ', 1],
      ['\n', 1],
      ['; ', 0.5],
    ])
      for (const turned of [false, true]) {
        // A function can also be a level, and a comma can be a part of one name.
        if (item === 'Function' && between === ', ') continue
        const told = [item, JSON.stringify(between), more, turned].join(' ')
        const sheets = [flatMap, list(item, between, more)]
        const { model, reading } = await read(turned ? sheets.reverse() : sheets)
        assert.deepEqual(tops(model), areas, told)
        assert.deepEqual(asks(reading), [], told)
        const { items } = Object.values(model.sets).find((s) => s.items.length === 9)
        assert.equal(items[0].capabilities.length, 2, told)
      }

  // A real map can have such cells too: other capabilities in a column, or new names that join two old ones.
  const needs = sheet('Sheet2', [
    ['Domain', 'Capability', 'Needs', 'Cost'],
    ...works.map(([d, , c], i) => [d, c, names[(i + 1) % 18] + '; ' + names[(i + 5) % 18], i + 1]),
  ])
  const joined = sheet('Sheet2', [
    ['Domain', 'Capability', 'Cost', 'Owner'],
    ...works.map(([d, , c], i) => [
      d,
      i < 2 ? c + ', ' + names[i + 9] : 'New ' + c,
      i + 1,
      'Unit ' + (i % 2),
    ]),
  ])
  const facts = sheet('Facts', [['Capability', 'Maturity'], ...names.map((c, i) => [c, (i % 5) + 1])])
  // The names of the map have a comma, or its rows are groups, and another sheet has each part as a capability.
  const pairs = (between, area = (d) => d) =>
    sheet('Sheet2', [
      ['Domain', 'Capability', 'Maturity', 'Owner'],
      ...works
        .filter((_, i) => i % 2 === 0)
        .map(([d, , c], i) => [area(d), c + between + names[i * 2 + 1], (i % 5) + 1, 'Unit ' + (i % 2)]),
    ])
  // A key, a text or a place in front of the domain does not make a list of the map.
  const front = (heading, text) =>
    sheet('Sheet2', [
      [heading, 'Domain', 'Capability', 'Cost', 'Owner'],
      ...works.map(([d, , c], i) => [
        text(i, c),
        d,
        i < 16 ? c : c + '; ' + names[i - 9],
        i + 1,
        'Unit ' + (i % 2),
      ]),
    ])
  // A process, a project or a system in front can be the row of a list. With a maturity, CapViz asks, as for a name.
  for (const [heading, asked] of [
    ['Maturity', true],
    ['Importance', true],
    ['Criticality', false],
    ['Cost', false],
  ])
    for (const item of ['Process', 'Main system', 'Name'])
      for (const domain of asked ? [true] : [true, false]) {
        const rows = [
          [item, ...(domain ? ['Domain'] : []), 'Capability', heading],
          ...works.map(([d, , c], i) => [
            'Thing ' + i,
            ...(domain ? [d] : []),
            i % 6 ? c : c + '; ' + names[i + 1],
            (i % 5) + 1,
          ]),
        ]
        const { reading } = await read([sheet('Sheet2', rows), flatMap])
        assert.equal(asks(reading).length > 0, asked, [item, domain, heading].join(' '))
      }
  for (const [map, other] of [
    [front('Key', (i) => 'CAP-' + (i + 101)), flatMap],
    [front('Description', (_, c) => 'All the work that we do for ' + c), flatMap],
    [front('Purpose', (_, c) => 'Have good ' + c), flatMap],
    [front('Location', (i) => 'Place ' + i), flatMap],
    [needs, facts],
    [joined, flatMap],
    [pairs(', '), flatMap],
    [pairs('; '), flatMap],
    [pairs(', ', (d) => 'Group ' + d), flatMap],
  ])
    for (const sheets of [
      [other, map],
      [map, other],
    ]) {
      const { model, reading } = await read(sheets)
      assert.equal(reading.sheets.find((s) => s.use === 'capabilities').name, 'Sheet2')
      // Each value of the map is there, or a question tells that a sheet has no place.
      assert.equal(leaves(model).length, map.rows.length - 1)
      if (map !== needs) assert.match(asks(reading)[0], /^map\.(sheet:open|names:unknown)$/)
    }
})

test('a former map with other capabilities gives no values to the domains', async () => {
  // The former map has only capabilities that the new map does not have. Their costs do not go to the domains.
  const other = sheet('Facts', [
    ['Domain', 'Capability', 'Cost'],
    ...areas.flatMap((d) => ['Aim', 'Bid', 'Dig'].map((w, i) => [d, w + ' ' + d, i + 1])),
  ])
  const levels = { Domain: { use: 'level', level: 1 }, Capability: { use: 'level', level: 2 } }
  for (const Facts of [undefined, levels]) {
    const { model, asked } = await read([flatMap, other], {
      sheet: 'Map',
      plan: Facts && { columns: { Facts } },
    })
    assert.equal(sum(flat(model), 'Cost'), 0)
    assert.ok(asked['facts.sheet:open'])
  }
})

test('two capabilities with one name do not make a list of items from facts with other domains', async () => {
  const map = sheet('Map', [...flatMap.rows, ['Sales', 'Reporting'], ['Finance', 'Reporting']])
  const facts = factsOf(([d, , c]) => ['Group ' + d, c])
  facts.rows.push(['Group Sales', 'Reporting', '1', '100'], ['Group Finance', 'Reporting', '2', '200'])
  const { model, reading } = await read([map, facts])
  assert.equal(reading.sheets.find((s) => s.name === 'Facts').use, 'values')
  assert.deepEqual(asks(reading), ['sheets:map', 'facts.names:twice'])
  assert.equal(sum(leaves(model), 'Cost'), 171)
  assert.equal(model.sets, undefined)
})

test('two sheets with a part of the same capabilities: CapViz asks, and no value goes to a wrong capability', async () => {
  for (const map of [deepMap, flatMap])
    for (const order of [1, -1]) {
      const facts = factsOf(([d, , c], i) => [d, i % 3 ? c : 'Extra ' + 'abcdefghijklmnopqr'[i]])
      const { model, reading, asked } = await read([map, facts].slice().sort(() => -order))
      assert.deepEqual(asks(reading), ['sheets:map', 'facts.names:unknown'])
      assert.equal(
        asked['sheets:map'].text,
        'Map and Facts can both be the map, but only 12 capabilities are on both sheets',
      )
      assert.equal(asked['sheets:map'].chosen, 'map')
      assert.equal(leaves(model).length, 18)
      const cost = works.reduce((a, _, i) => a + (i % 3 ? i + 1 : 0), 0)
      assert.equal(sum(flat(model), 'Cost'), cost)
      // The domain has no value of its own on the sheet.
      for (const r of model.roots) assert.equal(r.Cost, undefined)
    }
})

test('a sheet with other capabilities in the same domains says nothing about these domains', async () => {
  const words = ['Aim', 'Bid', 'Buy', 'Dig', 'Eat', 'Fix']
  const rows = areas.flatMap((d, i) =>
    words.map((w, j) => [d, w + ' ' + d.slice(1), (j % 5) + 1, i + j + 1]),
  )
  const facts = sheet('Facts', [['Domain', 'Capability', 'Maturity', 'Cost'], ...rows])
  for (const sheets of [
    [flatMap, facts],
    [facts, flatMap],
    [deepMap, facts],
  ]) {
    const { model, reading, asked } = await read(sheets)
    const [main, other] = ['capabilities', 'skip'].map(
      (use) => reading.sheets.find((s) => s.use === use).name,
    )
    const id = other.toLowerCase() + '.sheet:open'
    assert.deepEqual(asks(reading), [id])
    assert.equal(
      asked[id].text,
      `CapViz cannot connect the sheet ${other}. The names in Capability are not in the map`,
    )
    // The cost is on the capabilities of the facts, or nowhere.
    assert.equal(sum(flat(model), 'Cost'), main === 'Facts' ? sum(leaves(model), 'Cost') : 0)
  }
})

test('a tidy workbook with a map and facts gets no question about the map', async () => {
  const same = factsOf(([d, , c]) => [d, c])
  assert.deepEqual(asks((await read([deepMap, same])).reading), [])
  const { model, reading } = await read([flatMap, same])
  assert.deepEqual(asks(reading), [])
  assert.equal(sum(leaves(model), 'Cost'), 171)
  assert.equal(
    reading.sheets.find((s) => s.name === 'Map').says,
    'names capabilities, and tells nothing more about them',
  )
  // A name that only the map has does not go away without a word.
  const last = sheet('Map', [...flatMap.rows.slice(0, -1), ['Finance', 'Forecasts']])
  assert.deepEqual(asks((await read([last, same])).reading), ['map.names:unknown'])
  const longer = await read([sheet('Map', [...flatMap.rows, ['Finance', 'Forecasts']]), same])
  assert.deepEqual([asks(longer.reading), leaves(longer.model).length], [[], 19])
  // Facts about a part of the map, and an area that stands on a deeper level of the map.
  const few = sheet('Facts', same.rows.slice(0, 7))
  assert.deepEqual(asks((await read([deepMap, few])).reading), [])
  const area = sheet('Facts', [
    ['Area', 'Capability', 'Cost'],
    ...works.map(([, g, c], i) => [g, c, i + 1]),
  ])
  assert.deepEqual(asks((await read([deepMap, area])).reading), [])
  // Applications and projects name a domain too, and they are no map.
  const apps = sheet('Tools', [
    ['Domain', 'Capability', 'Application', 'Cost'],
    ...works.map(([d, , c], i) => ['IT ' + d, c, 'App ' + 'abcdefghijklmnopqr'[i], i + 1]),
  ])
  const tools = await read([deepMap, apps])
  assert.ok(!asks(tools.reading).includes('sheets:map'))
  assert.equal(Object.values(tools.model.sets)[0].items.length, 18)
})

const domains = ['Sales', 'Service', 'Logistics', 'Quality']
/** One sheet for each name. All have three groups, and `row` gives the row of a group or of a capability. */
const perSheet = (names, heads, group, row) =>
  names.map((d, k) =>
    sheet(d, [
      heads,
      ...['Plan', 'Run', 'Improve'].flatMap((g, i) => [
        ...(group ? [group(g, i, d)] : []),
        // `Reporting` is on each sheet, and the other capabilities are different.
        ...[0, 1, 2].map((j) =>
          row(i + j ? `Item ${d} ${i}${j}` : 'Reporting', 10 * k + i + j, i, j, g, d),
        ),
      ]),
    ]),
  )
const tops = (model) => model.roots.map((r) => r.name)

test('one sheet for each domain gives the domains, and a person sees it', async () => {
  // The name of the group stands only in its first row, and each sheet has a title.
  const sheets = [
    sheet('Capability overview', [
      ['Domain', 'Capabilities', 'Total cost'],
      ...domains.map((d, k) => [d, 9, 90 * k + 18]),
    ]),
    ...perSheet(domains, ['Capability group', 'Capability', 'Cost'], undefined, (c, cost, i, j, g) => [
      j ? '' : g,
      c,
      cost,
    ]).map((s) => ({ ...s, rows: [[s.name + ' list'], [], ...s.rows] })),
  ]
  const { model, reading, asked } = await read(sheets)
  assert.deepEqual(tops(model), domains)
  assert.equal(model.name, undefined, 'the title of one sheet is not the name of the map')
  assert.equal(leaves(model).length, 36)
  assert.ok(paths(model).includes('Service / Run / Item Service 11'))
  assert.equal(paths(model).filter((p) => p.endsWith('/ Reporting')).length, 4)
  near(sum(leaves(model), 'Cost'), 612)
  // The overview has the same totals again, so nobody needs a question about them.
  assert.deepEqual(asks(reading), ['sheets:parts'])
  assert.equal(asked['sheets:parts'].chosen, 'each')
  assert.deepEqual(
    asked['sheets:parts'].choices.map((c) => [c.label, c.gives]),
    [
      ['Each sheet is a domain', '4 domains, 36 rows'],
      ['Read them as one list', '36 rows'],
      ['Read only Sales', '9 rows'],
    ],
  )
  assert.deepEqual((await read(sheets, { plan: planOf(reading) })).model.roots, model.roots)
  const list = await read(sheets, { plan: { answers: { 'sheets:parts': 'all' } } })
  assert.deepEqual(tops(list.model), ['Plan', 'Run', 'Improve'])
})

test('each sheet is a domain, also when a code, a level or a parent gives the tree', async () => {
  const ways = {
    'codes that start again on each sheet': perSheet(
      domains,
      ['No.', 'Capability', 'Cost'],
      (g, i) => [`${i + 1}`, g, ''],
      (c, cost, i, j) => [`${i + 1}.${j + 1}`, c, cost],
    ),
    'levels that start at 2': perSheet(
      domains,
      ['Level', 'Capability', 'Cost'],
      (g) => [2, g, ''],
      (c, cost) => [3, c, cost],
    ),
    'the name of the parent': perSheet(
      domains,
      ['Name', 'Parent', 'Cost'],
      (g, i, d) => [g + ' ' + d, '', ''],
      (c, cost, i, j, g, d) => [c, g + ' ' + d, cost],
    ),
  }
  for (const [what, sheets] of Object.entries(ways)) {
    const { model, reading } = await read(sheets)
    assert.deepEqual(tops(model), domains, what)
    for (const r of model.roots)
      assert.deepEqual(
        r.children.map((g) => g.children.length),
        [3, 3, 3],
        what,
      )
    assert.deepEqual(asks(reading), ['sheets:parts'], what)
    assert.deepEqual((await read(sheets, { plan: planOf(reading) })).model.roots, model.roots, what)
  }
})

test('the sheets are no domains when a column says the domain, or when they are versions', async () => {
  const heads = ['Domain', 'Capability', 'Cost']
  const own = (sheets) => sheets.map((s) => sheet(s.name, s.rows))
  // The column has the domain.
  const said = await read(perSheet(domains, heads, undefined, (c, cost, i, j, g, d) => [d, c, cost]))
  assert.deepEqual(tops(said.model), domains)
  assert.equal(said.asked['sheets:parts'].chosen, 'all')
  // The names of the sheets say nothing.
  const parts = perSheet(
    ['Part 1', 'Part 2'],
    ['Group', 'Capability', 'Cost'],
    undefined,
    (c, cost, i, j, g, d) => [g + d.at(-1), c, cost],
  )
  const pages = await read(parts)
  assert.deepEqual(tops(pages.model), ['Plan1', 'Run1', 'Improve1', 'Plan2', 'Run2', 'Improve2'])
  // A new version has many new names, and the same sheet can have a copy.
  const row = (c, cost, i, j, g) => [g, c, cost]
  const [first, second, third] = perSheet(domains, ['Group', 'Capability', 'Cost'], undefined, row)
  const next = first.rows.map((r, y) => (y % 2 ? r : [r[0], r[1].replace('Item', 'New'), r[2]]))
  const versions = await read(
    own([
      { ...first, name: 'Sales 2025' },
      { name: 'Sales 2026', rows: next },
    ]),
  )
  assert.deepEqual(asks(versions.reading), ['sheets:versions'])
  assert.equal(leaves(versions.model).length, 9)
  const copy = await read(own([first, { ...second, name: 'Copy of Service' }, second, third]))
  assert.deepEqual(asks(copy.reading), ['sheets:versions', 'sheets:parts'])
  assert.deepEqual(tops(copy.model), ['Sales', 'Service', 'Logistics'])
  assert.equal(copy.reading.sheets.find((s) => s.name === 'Copy of Service').use, 'skip')
  // Two countries with the same capabilities: CapViz reads one, and a person can choose both.
  const two = own([
    { ...first, name: 'Denmark' },
    { ...first, name: 'Sweden' },
  ])
  const one = await read(two)
  assert.equal(leaves(one.model).length, 9)
  assert.equal(one.asked['sheets:versions'].choices.at(-1).label, 'Each sheet is a domain')
  const both = await read(two, { plan: { answers: { 'sheets:versions': 'each-sheet' } } })
  assert.deepEqual(tops(both.model), ['Denmark', 'Sweden'])
  assert.equal(leaves(both.model).length, 18)
})

test('each plan of a reading gives the same model again', async () => {
  // The tables above are all small, so one more way to read each of them costs nothing.
  for (const sheets of [
    [
      map,
      sheet('Links', [
        ['From', 'To'],
        ['Cards', 'Fraud'],
        ['Transfer', 'Fraud'],
      ]),
    ],
    [
      map,
      sheet('RACI', [
        ['Capability', 'Finance', 'IT', 'Legal'],
        ['1.1', 'A', 'R', 'C'],
        ['1.2', 'R', 'A', null],
      ]),
    ],
    [
      map,
      sheet('Costs', [
        ['Capability', 'Cost type', 'Amount (EUR)'],
        ['Cards', 'Licence', 100],
        ['Cards', 'People', 250],
        ['Fraud', 'People', 70],
      ]),
    ],
    [
      map,
      sheet('Projects', [
        ['Project', 'Start', 'Finish', 'Changes'],
        ['Alpha', '2026-01', '2026-09', 'Cards, Transfer'],
        ['Beta', 'Q2 2026', 'Q1 2027', 'Mortgages; Crypto custody'],
      ]),
    ],
  ]) {
    const first = await read(sheets)
    const again = await read(sheets, { plan: JSON.parse(JSON.stringify(planOf(first.reading))) })
    assert.deepEqual(bare(again.model), bare(first.model))
    assert.deepEqual(
      again.reading.questions.map((q) => q.id),
      first.reading.questions.map((q) => q.id),
    )
  }
})

test('the headings From and To, Fra and Til, and a question when no heading tells the end', async () => {
  const projects = (heads) => [
    map,
    sheet('Projects', [
      ['Project', ...heads, 'Changes'],
      ['Alpha', '2026-01-15', '2026-09-30', 'Cards, Transfers'],
      ['Beta', '2026-03-01', '2027-02-28', 'Mortgages'],
    ]),
  ]
  const dates = ({ model }) => model.sets.projects.items.map((i) => [i.start, i.end])
  const right = [
    ['2026-01-15', '2026-09-30'],
    ['2026-03-01', '2027-02-28'],
  ]
  for (const heads of [
    ['From', 'To'],
    ['Fra', 'Til'],
    ['Von', 'Bis'],
    ['From date', 'To date'],
    ['Valid from', 'Valid to'],
    ['From month', 'To month'],
  ]) {
    const got = await read(projects(heads))
    assert.deepEqual([dates(got), asks(got.reading)], [right, []], heads.join())
  }
  // `Delivery` is probably the end, and `Steering group` is not. Both are one question, and the answer counts.
  for (const [head, guess] of [
    ['Delivery', 'delivery'],
    ['Steering group', 'none'],
  ]) {
    const first = await read(projects(['Start', head]))
    const q = first.asked['projects.role:end']
    assert.deepEqual([q.weight, q.chosen, asks(first.reading)], ['ask', guess, ['projects.role:end']])
    assert.deepEqual(
      q.choices.map((c) => c.id),
      [head.toLowerCase().replace(' ', '-'), 'none'],
    )
    assert.deepEqual(
      dates(first).map(([, end]) => end),
      guess === 'none' ? [undefined, undefined] : right.map(([, end]) => end),
    )
    const plan = JSON.parse(JSON.stringify(planOf(first.reading)))
    for (const c of q.choices) {
      const next = await read(projects(['Start', head]), {
        plan: { ...plan, columns: {}, answers: { [q.id]: c.id } },
      })
      assert.equal(dates(next)[0][1], c.id === 'none' ? undefined : '2026-09-30')
      assert.equal(next.asked[q.id].answered, true)
      const again = await read(projects(['Start', head]), { plan: planOf(next.reading) })
      assert.deepEqual([bare(again.model), again.asked[q.id].chosen], [bare(next.model), c.id])
    }
    // The person can also give the column this use, or say that it is another date.
    const as = (role) =>
      read(projects(['Start', head]), {
        plan: { ...plan, columns: { Projects: { [head]: { use: 'date', role } } } },
      })
    assert.deepEqual(dates(await as('end')), right)
    assert.deepEqual(
      dates(await as('')).map(([, end]) => end),
      [undefined, undefined],
    )
  }
  const kickoff = await read(projects(['Kickoff', 'Rollout']))
  assert.deepEqual([dates(kickoff), asks(kickoff.reading)], [right, ['projects.role:end']])
  // A date about the row is not the end. The reading says that the projects have none.
  const open = await read(projects(['Start', 'Last review']))
  assert.deepEqual([asks(open.reading), open.asked['projects.dates:open'].weight], [[], 'tell'])
})

test('two rows with one ID, and an error of Excel', async () => {
  const { model, asked } = await read(
    sheet(
      'Map',
      [
        ['ID', 'Level 1', 'Level 2', 'Cost'],
        ['1', 'Payments', null, null],
        ['1.1', null, 'Cards', 2],
        ['1.1', null, 'Transfers', 3],
        ['1.2', null, 'Fraud', null],
      ],
      { errors: [{ row: 4, column: 3, text: '#REF!' }] },
    ),
  )
  assert.equal(new Set(flat(model).map((n) => n.id)).size, 4)
  assert.deepEqual(asked['id:twice'].examples, [{ from: 'Transfers', to: flat(model)[2].id }])
  assert.deepEqual(asked['cells:error'].examples, [{ from: '#REF!', where: 'Row 5' }])
})

test('a first row that can be a capability is a question', async () => {
  const { model, reading } = await openFile('Payments\nLending\nRisk\n')
  assert.deepEqual([model.roots.length, asks(reading)], [3, ['rows:heading']])
})

test('a sheet with applications that names no capability of the map is a question', async () => {
  const { reading } = await read([
    map,
    sheet('Applications', [
      ['Application', 'Supports'],
      ['CoreX', 'Customs'],
      ['LoanY', 'Harvest'],
    ]),
  ])
  assert.equal(reading.sheets[1].use, 'skip')
  assert.deepEqual(asks(reading), ['applications.sheet:open'])
})

test('a workbook from CapViz has a reading without questions, and a plan can change its columns', async () => {
  const model = JSON.parse(await readFile(new URL('../models/retail-bank.json', import.meta.url), 'utf8'))
  const bytes = await toWorkbookBytes(model)
  const first = await openFile(bytes)
  assert.deepEqual(first.reading.questions, [])
  assert.equal(first.reading.sheets[0].use, 'capabilities')
  assert.deepEqual(
    [...createAtlas(first.model).measures.values()].map((m) => [m.id, m.type, m.role, m.unit]),
    [...createAtlas(model).measures.values()].map((m) => [m.id, m.type, m.role, m.unit]),
  )
  const again = await openFile(bytes, { plan: planOf(first.reading) })
  assert.deepEqual(again.model, first.model)
  const column = first.reading.columns.find((c) => c.role === 'maturity')
  const plan = { columns: { [column.sheet]: { [column.name]: { use: 'skip' } } } }
  const less = await openFile(bytes, { plan })
  assert.equal(createAtlas(less.model).measures.has(column.key), false)
})

test('a hidden sheet is named, and a plan opens it', async () => {
  const hidden = await openFile(await file('hidden.xlsx'))
  assert.deepEqual(
    hidden.reading.sheets.map((s) => [s.name, s.use, !!s.hidden]),
    [
      ['Map', 'capabilities', false],
      ['Applications', 'skip', true],
    ],
  )
  assert.equal(hidden.model.sets, undefined)
  const open = await openFile(await file('hidden.xlsx'), { plan: { sheets: { Applications: 'items' } } })
  assert.equal(open.model.sets.applications.items.length, 2)
})

test('a column of paths, two words for the highest step, and a word for no person', async () => {
  const table = [
    ['Capability', 'Criticality', 'Owner', 'Last review'],
    ['Payments / Cards', 'Very high', 'Ada Holm', 45900],
    ['Payments / Transfers', 'Critical', 'Vacant', 45910],
    ['Lending / Mortgages', 'Low', 'Bo Lind', 45700],
    ['Lending / Car loans', 'High', 'Ada Holm', 45600],
  ]
  const { model, reading } = await read([sheet('Map', table)])
  assert.deepEqual(paths(model), [
    'Payments',
    'Payments / Cards',
    'Payments / Transfers',
    'Lending',
    'Lending / Mortgages',
    'Lending / Car loans',
  ])
  const [cards, transfers, loans] = leaves(model)
  assert.ok(transfers.Criticality > cards.Criticality && cards.Criticality > loans.Criticality)
  assert.equal(cards['Last review'], '2025-08-31')
  assert.deepEqual(
    names(Object.values(model.sets)[0]).map(([n]) => n),
    ['Ada Holm', 'Bo Lind'],
  )
  assert.deepEqual(asks(reading), [])
  const ids = reading.questions.map((q) => q.id)
  assert.ok(ids.includes('name:path') && ids.includes('owner:nobody'), ids.join())
  const kept = await read([sheet('Map', table)], {
    plan: { answers: { 'name:path': 'name', 'owner:nobody': 'keep' } },
  })
  assert.equal(leaves(kept.model).length, 4)
  assert.equal(Object.values(kept.model.sets)[0].items.length, 3)
})

test('a column in millions with only large values, a total beside its parts, and a name with a comma', async () => {
  const { model, reading } = await read([
    sheet('Map', [
      ['Domain', 'Capability', 'Opex (EUR m)', 'Total cost (EUR m)', 'Systems'],
      ['Payments', 'Cards', 1, 280000, 'SAP, Visa Debit'],
      ['Payments', 'Transfers', 2, 310000, 'SAP'],
      ['Lending', 'Mortgages', 1, 1200000, 'Oracle, Inc.'],
      ['Lending', 'Car loans', 3, 90000, 'SAP, Visa Debit'],
    ]),
  ])
  near(sum(leaves(model), 'Total cost'), 1.88, 'cost')
  assert.deepEqual(asks(reading), ['total-cost:size', 'role:cost'])
  assert.deepEqual(
    names(model.sets.systems).map(([n]) => n),
    ['SAP', 'Visa Debit', 'Oracle, Inc.'],
  )
})

test('a group with a new name or place in its own row only does not become two groups', async () => {
  const input = JSON.parse(await readFile(new URL('../models/retail-bank.json', import.meta.url), 'utf8'))
  const { readWorkbook } = await import('../dist/capviz.js')
  const before = createAtlas(input)
  const sheets = await readWorkbook(await toWorkbookBytes(input))
  const main = sheets.find((s) => s.rows[0].includes('ID'))
  const [id, one, two] = ['ID', 'L1', 'L2'].map((n) => main.rows[0].indexOf(n))
  const group = before.nodes.find((n) => n.depth === 2 && n.children.length > 1)
  const other = before.domains.at(-1)
  const kids = (model, of = group.id) =>
    createAtlas(model)
      .find(of)
      .children.map((c) => c.id)
  const want = group.children.map((c) => c.id)
  // The same in a file that CapViz made, and in one without the sheets that tell what all is.
  for (const own of [true, false]) {
    const changed = (change) => {
      const rows = main.rows.map((r) => [...r])
      rows.forEach((r, y) => y && change(r))
      return own ? sheets.map((s) => (s === main ? { ...s, rows } : s)) : [{ ...main, rows }]
    }
    const renamed = changed((r) => r[id] === group.id && (r[two] = 'Another name'))
    const { model, asked } = await read(renamed)
    assert.equal(createAtlas(model).full.total, before.full.total)
    assert.equal(createAtlas(model).find(group.id).name, 'Another name')
    assert.deepEqual(kids(model), want)
    assert.equal(asked['tree:stray'].count, 1)
    assert.match(asked['tree:stray'].examples[0].to, /Another name$/)
    const back = await read(renamed, { plan: { answers: { 'tree:stray': 'below' } } })
    assert.equal(createAtlas(back.model).find(group.id).name, group.name)
    assert.deepEqual(kids(back.model), want)

    const moved = await read(changed((r) => r[id] === group.id && (r[one] = other.name)))
    assert.equal(createAtlas(moved.model).find(group.id).parent.id, other.id)
    assert.deepEqual(kids(moved.model), want)

    // All rows say the same, so there is no question.
    const all = await read(changed((r) => r[two] === group.name && (r[two] = 'Another name')))
    assert.equal(createAtlas(all.model).find(group.id).name, 'Another name')
    assert.equal(all.asked['tree:stray'], undefined)

    // A new group without a row of its own is new, and CapViz says so.
    const last = group.children.at(-1).id
    const fresh = await read(changed((r) => r[id] === last && (r[two] = 'A new group')))
    assert.equal(createAtlas(fresh.model).full.total, before.full.total + 1)
    assert.equal(fresh.asked['tree:alone'].examples[0].from, 'A new group')
  }
})

test('`Total Plan` on the first level is a total, and `Total rewards` with capabilities below it is not', async () => {
  const head = ['Level 1', 'Level 2', 'Cost']
  const { model, asked } = await read(
    sheet('Map', [
      head,
      ['Sales', 'Pricing', 4],
      ['Sales', 'Quotes', 3],
      ['Service', 'Claims', 2],
      ['Total Plan', '', 9],
    ]),
  )
  assert.deepEqual(
    model.roots.map((r) => r.name),
    ['Sales', 'Service'],
  )
  assert.equal(asked['rows:total'].count, 1)
  const kept = await read(
    sheet('Map', [
      head,
      ['Total rewards', 'Pay', 4],
      ['Total rewards', 'Bonus', 3],
      ['Service', 'Claims', 2],
    ]),
  )
  assert.equal(kept.model.roots[0].name, 'Total rewards')
  assert.equal(kept.model.roots[0].children.length, 2)
})

test('codes such as 1.10.2 make the tree, whatever the heading of their column is', async () => {
  const codes = ['1', '1.1', '1.2', '1.10', '1.10.1', '1.10.2', '2', '2.1', '2.3', '2.3.1']
  const names = [
    'Sales',
    'Plan',
    'Report',
    'Contracts',
    'Offer',
    'Sign',
    'Make',
    'Build',
    'Maintain',
    'Repair',
  ]
  for (const heading of ['No.', 'Nr', '#', 'Number', 'Capability no.', 'Level code', 'ID']) {
    const { model } = await read(
      sheet('Map', [[heading, 'Capability', 'Maturity'], ...codes.map((c, i) => [c, names[i], 3])]),
    )
    const atlas = createAtlas(model)
    assert.deepEqual([atlas.full.total, atlas.full.levels.length], [10, 3], heading)
    assert.equal(atlas.nodes.find((n) => n.name === 'Sign').parent.name, 'Contracts', heading)
  }
})

test('a column with several names in a cell is a list, also when CapViz does not know its name', async () => {
  const { model, reading } = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Pain points', 'Comments', 'Zone'],
      ['Sales', 'Pricing', 'Late data; High cost', 'This is fine; but look again', 'P1'],
      ['Sales', 'Discounts', 'High cost', 'A second look', 'P1'],
      ['Sales', 'Quotes', 'Late data', '', 'P2'],
      ['Service', 'Claims', 'Manual work; Late data', 'One remark; two remarks', 'P2'],
      ['Service', 'Returns', 'Manual work', '', 'P1'],
    ]),
  )
  const use = Object.fromEntries(reading.columns.map((c) => [c.name, c.use]))
  assert.deepEqual([use['Pain points'], use.Comments, use.Zone], ['items', 'text', 'category'])
  assert.deepEqual(
    model.sets['pain-points'].items.map((i) => i.name),
    ['Late data', 'High cost', 'Manual work'],
  )
})

test('a person can read words with an order as a number that no view knows', async () => {
  const plan = { columns: { Map: { Importance: { use: 'number', role: '' } } } }
  const { model } = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Importance'],
      ['Sales', 'Pricing', 'Low'],
      ['Sales', 'Quotes', 'High'],
      ['Service', 'Claims', 'Medium'],
    ]),
    { plan },
  )
  assert.deepEqual(
    leaves(model).map((n) => n.Importance),
    [1, 3, 2],
  )
  assert.ok(!createAtlas(model).measures.get('Importance').role)
})

test('one typing mistake in a cost does not change the other costs, and a wide range is no mistake', async () => {
  const table = (heading, values) =>
    `ID,Capability,Parent ID,${heading}\na,Sales,,\n` +
    values.map((v, i) => `a${i},Cap ${i}x,a,${v}`).join('\n')
  const wide = [1200, 3500000, 8000, 4100000, 2500, 3900000, 1500, 3300000, 4000, 2900000, 900, 5000000]
  const typo = [100000, 200000, 250000000, 300000, 150000, 170000]
  for (const [heading, values] of [
    ...['Cost EUR', 'Cost', 'Cost (EUR)', 'Budget'].flatMap((h) => [
      [h, typo],
      [h, wide],
    ]),
    ['Cost (kEUR)', wide],
    // The heading names euro, and only one of the values can be in euro.
    ['Cost EUR', [0.28, 0.3, 0.4, 280000, 0.2, 0.5, 0.6]],
  ]) {
    const { model, reading } = await openFile(table(heading, values))
    const key = heading === 'Budget' ? heading : 'Cost'
    assert.deepEqual(
      leaves(model).map((n) => n[key]),
      values,
      heading,
    )
    const [size] = reading.questions.filter((q) => q.id.endsWith(':size'))
    assert.equal(size.weight + ' ' + size.chosen, 'ask as-is')
    assert.match(size.text, /larger than the others, such as/)
  }
  // The unit in the heading proves that one value is in euro. The five other values stay.
  const { model } = await openFile(table('Cost (EUR m)', [0.28, 0.3, 0.4, 280000, 0.2, 0.5, 0.6]))
  assert.deepEqual(
    leaves(model).map((n) => n.Cost),
    [0.28, 0.3, 0.4, 0.28, 0.2, 0.5, 0.6],
  )
  // A total in the file proves it too.
  const total = await openFile(table('Cost EUR', typo) + '\n,Total,,1170000')
  assert.equal(sum(leaves(total.model), 'Cost'), 1170000)
})

/** A map with five levels, where only some branches go down to the last one. `stairs` leaves out the names above. */
const fiveLevels = (last, stairs, more = []) => {
  const rows = [['Domain', 'Group', 'Capability', 'Sub-capability', last, ...more.map(([n]) => n)]]
  let y = 0
  const add = (path) => {
    const cells = Array.from({ length: 5 }, (_, i) =>
      i >= path.length || (stairs && i < path.length - 1) ? '' : path[i],
    )
    const lowest = path.length > 3
    rows.push([...cells, ...more.map(([, values]) => (lowest ? values[y % values.length] : ''))])
    y++
  }
  for (const d of ['Sales', 'Risk']) {
    add([d])
    for (const g of ['Plan', 'Run', 'Learn']) {
      add([d, `${d} ${g}`])
      for (const c of ['Alpha', 'Beta']) {
        const name = `${c} ${g} ${d}`
        add([d, `${d} ${g}`, name])
        for (const s of ['North', 'South']) {
          add([d, `${d} ${g}`, name, `${s} ${name}`])
          if (g === 'Run')
            for (const e of ['one', 'two']) add([d, `${d} ${g}`, name, `${s} ${name}`, `${e} ${s} ${name}`])
        }
      }
    }
  }
  return rows
}

test('the last level can have any heading, and a date, a number or a person is never a level', async () => {
  const more = [
    ['Accountable', ['Bo Lund', 'Ann Berg', 'Kim Voss']],
    ['Assessment date', ['2026-01-10', '2026-03-02', '2026-05-07', '2026-02-11', '2026-02-12']],
    ['Region of use', ['North', 'South', 'East']],
    ['Maturity', [1, 2, 3, 4]],
  ]
  for (const stairs of [false, true])
    for (const last of ['Detail', 'Sub-sub-capability', 'Level 5', 'Activity'])
      for (const extra of [[], more, [...more].reverse(), more.slice(1, 2)]) {
        const what = [last, stairs, extra.length].join(' ')
        const { model, reading } = await read(sheet('Map', fiveLevels(last, stairs, extra)))
        const all = flat(model)
        assert.equal(all.length, 2 + 6 + 12 + 24 + 16, what)
        assert.equal(Math.max(...all.map((n) => n.depth)), 5, what)
        const levels = reading.columns.filter((c) => c.use === 'level').map((c) => c.name)
        assert.deepEqual(levels, ['Domain', 'Group', 'Capability', 'Sub-capability', last], what)
        assert.deepEqual(asks(reading), [], what)
      }
  // The user can see how CapViz read an unknown heading, and change it.
  const rows = sheet('Map', fiveLevels('Detail', false))
  const { asked } = await read(rows)
  assert.equal(
    asked['level:which'].text,
    'CapViz does not know the heading Detail. CapViz reads it as level 5',
  )
  const [five, four] = asked['level:which'].choices
  assert.deepEqual([five.gives, four.gives], ['60 capabilities on 5 levels', '44 capabilities on 4 levels'])
  const other = await read(rows, { plan: { answers: { 'level:which': four.id } } })
  assert.equal(flat(other.model).length, 44)
  // Without `Detail`, the dates are the only column that makes the rows different. They are still no level.
  const without = fiveLevels('Detail', false, more.slice(1, 2)).map((r) => r.filter((_, x) => x !== 4))
  assert.equal(flat((await read(sheet('Map', without))).model).length, 44)
  // Words that come back below other capabilities are a level only when the user says so.
  const places = [
    ['Domain', 'Capability', 'Regio'],
    ...['Fares', 'Pricing', 'Rosters', 'Training'].flatMap((n, i) =>
      ['North', 'South'].map((place) => [i < 2 ? 'Sales' : 'Ops', n, place]),
    ),
  ]
  const maybe = await read(sheet('Map', places))
  assert.equal(maybe.asked['level:next'].chosen, 'value')
  assert.equal(flat(maybe.model).length, 6)
  const deeper = await read(sheet('Map', places), { plan: { answers: { 'level:next': 'level' } } })
  assert.equal(flat(deeper.model).length, 14)
})

test('a role in the plan goes to a column on another sheet', async () => {
  const sheets = [
    sheet('Map', [
      ['Domain', 'Capability', 'Maturity'],
      ['Sales', 'Fares', 1],
      ['Ops', 'Crew', 2],
    ]),
    sheet('Review', [
      ['Capability', 'Score'],
      ['Fares', 4],
      ['Crew', 3],
    ]),
  ]
  const uses = ({ reading }) => reading.columns.filter((c) => c.role === 'maturity').map((c) => c.name)
  assert.deepEqual(uses(await read(sheets)), ['Maturity'])
  const plan = { columns: { Review: { Score: { use: 'number', role: 'maturity' } } } }
  const { model, reading, asked } = await read(sheets, { plan })
  assert.deepEqual(uses({ reading }), ['Score'])
  assert.equal(asked['review.role:maturity'].answered, true)
  assert.equal(flat(model).find((n) => n.name === 'Fares').Score, 4)
  // The next month is read in the same way.
  assert.deepEqual(uses(await read(sheets, { plan: planOf(reading) })), ['Score'])
  // The heading of this column tells another role.
  const rows = sheet('Map', [
    ['Domain', 'Capability', 'Maturity (as-is)', 'Maturity (to-be)'],
    ['Sales', 'Fares', 1, 3],
    ['Ops', 'Crew', 2, 4],
  ])
  const wish = { columns: { Map: { 'Maturity (to-be)': { use: 'number', role: 'maturity' } } } }
  const chosen = await read(rows, { plan: wish })
  assert.deepEqual(uses(chosen), ['Maturity (to-be)'])
  assert.deepEqual(uses(await read(rows, { plan: planOf(chosen.reading) })), ['Maturity (to-be)'])
})

test('persons are no level, also below headings that CapViz does not know', async () => {
  const rows = [
    ['Alfa', 'Pris', 3, 120, 'Eva'],
    ['Alfa', 'Tilbud', 2, 80, 'Ib'],
    ['Alfa', 'Ordre', 2, 80, 'Eva'],
    ['Beta', 'Plan', 4, 200, 'Eva'],
    ['Beta', 'Lager', 4, 100, 'Ib'],
    ['Beta', 'Fragt', 1, 20, 'Eva'],
  ]
  const known = {
    swedish: ['Domän', 'Förmåga', 'Mognad', 'Kostnad', 'Ansvarig'],
    norwegian: ['Domene', 'Kapabilitet', 'Modenhet', 'Kostnad', 'Eier'],
    dutch: ['Domein', 'Capaciteit', 'Volwassenheid', 'Kosten', 'Eigenaar'],
    french: ['Domaine', 'Capacité', 'Maturité', 'Coût', 'Responsable'],
    spanish: ['Dominio', 'Capacidad', 'Madurez', 'Costo', 'Responsable'],
  }
  const unknown = {
    finnish: ['Alue', 'Kyvykkyys', 'Kypsyys', 'Kustannus', 'Omistaja'],
    polish: ['Obszar', 'Zdolność', 'Dojrzałość', 'Koszt', 'Właściciel'],
    chinese: ['领域', '能力', '成熟度', '成本', '负责人'],
    letters: ['D', 'C', 'M', 'K', 'O'],
  }
  const places = ['Alfa', 'Alfa / Pris', 'Alfa / Tilbud', 'Alfa / Ordre']
  for (const [name, heads] of Object.entries({ ...known, ...unknown })) {
    const { model, reading } = await read(sheet('Map', [heads, ...rows]))
    assert.deepEqual(paths(model).slice(0, 4), places, name)
    assert.equal(flat(model).length, 8, name)
    const roles = reading.columns.map((c) => c.role).filter(Boolean)
    assert.deepEqual(roles, name in known ? ['maturity', 'cost', 'units'] : [], name)
    // With unknown headings, a person must tell if this is correct.
    assert.deepEqual(asks(reading), name in known ? [] : ['level:which'], name)
  }
  // The persons can also stand at the left side, and the first row is not the only sign.
  const left = await read(
    sheet(
      'Map',
      [unknown.finnish, ...rows].map((r) => [r[4], ...r.slice(0, 4)]),
    ),
  )
  assert.deepEqual(paths(left.model).slice(0, 4), places)
  // `Theme` is not a usual heading, and it stands at the left of `Capability`.
  const theme = await read(sheet('Map', [['Theme', 'Capability', 'Maturity', 'Cost', 'Owner'], ...rows]))
  assert.deepEqual(paths(theme.model).slice(0, 4), places)
  assert.deepEqual(asks(theme.reading), ['level:which'])
})

test('a pasted outline keeps all names, also names such as Risk, Cost and People', async () => {
  const of = async (text) => {
    const { model, reading } = await openFile(text)
    return { names: flat(model).map((n) => n.depth + n.name), reading }
  }
  const outline =
    'Sales\n  Pricing\n  Quotes\nFinance\n  Accounting\n  Risk\nOperations\n  Planning\n  Delivery'
  const want = ['1Sales', '2Pricing', '2Quotes', '1Finance', '2Accounting', '2Risk', '1Operations']
  assert.deepEqual((await of(outline)).names, [...want, '2Planning', '2Delivery'])
  assert.deepEqual((await of(outline.replaceAll('  ', '\t'))).names, [...want, '2Planning', '2Delivery'])
  for (const word of ['Risk', 'Cost', 'People', 'Systems', 'Budget', 'Goals', 'Maturity']) {
    // At the start, in the middle and at the end, with and without levels.
    for (const lines of [
      [word, '  Hiring', '  Payroll', 'Finance', '  Tax'],
      ['Finance', '  Tax', word, '  Hiring'],
      ['Finance', '  Tax', 'Sales', `  ${word}`],
      ['Finance', `  ${word}`, '    Tax', '    Audit', 'Sales', '  Quotes'],
    ])
      assert.deepEqual(
        (await of(lines.join('\n'))).names.map((n) => n.slice(1)),
        lines.map((l) => l.trim()),
        lines.join('|'),
      )
    const flatList = await of(['Pricing', 'Quotes', word, 'Planning', 'Delivery'].join('\n'))
    assert.equal(flatList.names.length, 5, word)
    // Two columns without headings, and the first word of the list comes again.
    const two = await of(`${word}\tTax\n${word}\tAudit\nSales\tPricing\nSales\tQuotes`)
    assert.deepEqual(two.names, ['1' + word, '2Tax', '2Audit', '1Sales', '2Pricing', '2Quotes'], word)
  }
  // It can also be headings. Then a person must tell.
  const unclear = await of('Risk\tCost\nSales\tPricing\nFinance\tTax')
  assert.ok(asks(unclear.reading).includes('rows:heading'))
})

test('a title above the headings is no part of the list, and all other rows above them are told', async () => {
  const list = [
    ['Domain', 'Capability', 'Cost'],
    ['Sales', 'Pricing', 3],
    ['Sales', 'Quotes', 4],
  ]
  const titled = await read(sheet('Map', [['Our map'], ['Version 3'], [], ...list]))
  assert.equal(titled.model.name, 'Our map')
  assert.deepEqual(titled.reading.questions, [])
  const single = await read(sheet('Map', [['Our map'], [], ['Capability'], ['Pricing'], ['Quotes']]))
  assert.deepEqual(paths(single.model), ['Pricing', 'Quotes'])
  const more = await read(sheet('Map', [['Finance', 'Tax', 5], ['Finance', 'Audit', 6], ...list]))
  assert.equal(more.asked['rows:notes'].count, 2)
  assert.match(more.asked['rows:notes'].text, /^2 rows are above or below the list/)
  assert.equal(more.asked['rows:notes'].examples[0].from, 'Finance, Tax, 5')
})

test('a model that goes to Excel and back is the same model', async () => {
  /** The attributes as a view gets them, and all the rest as it is in the model. */
  const facts = (model) => {
    const { roots, capabilities, tree, issues, $schema, baseline, measures, sets = {}, ...rest } = model
    const all = createAtlas(model).measures
    // A capability without an ID has its place as the ID, and the workbook writes it.
    const placed = (list, above) =>
      list.map((n, i) => {
        const id = n.id ?? above + (i + 1)
        return { ...n, id, ...(n.children ? { children: placed(n.children, id + '.') } : {}) }
      })
    return {
      ...rest,
      roots: placed(roots ?? capabilities ?? [tree], ''),
      measures: [...all.values()].map(({ coverage, declared, ...m }) => m),
      links: (rest.links ?? []).map((l) => JSON.stringify(Object.entries(l).sort())).sort(),
      sets: Object.fromEntries(
        Object.entries(sets).map(([id, s]) => [
          id,
          {
            label: id,
            ...s,
            items: s.items
              // A sheet has no place for the stages of a journey, and the program says so.
              .map(({ stages, mood, ...i }) => ({
                ...i,
                capabilities: s.role === 'journeys' ? i.capabilities : [...(i.capabilities ?? [])].sort(),
              }))
              .sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1)),
          },
        ]),
      ),
    }
  }
  const folder = new URL('../models/', import.meta.url)
  const samples = (await readdir(folder)).filter((f) => f.endsWith('.json'))
  assert.ok(samples.length > 8)
  const models = [
    ...(await Promise.all(
      samples.map(async (f) => [f, JSON.parse(await readFile(new URL(f, folder), 'utf8'))]),
    )),
    ['November', november.model],
    ['December', december.model],
    ['harbour', (await openFile(await file('harbour.xlsx'))).model],
  ]
  for (const [name, model] of models) {
    const before = createAtlas(model).input
    const back = await openFile(await toWorkbookBytes(model))
    assert.deepEqual(facts(back.model), facts(before), name)
    assert.deepEqual(back.reading.questions, [], name)
  }
  // The two maturities keep their names, and an application keeps its vendor and its cost.
  const back = (await openFile(await toWorkbookBytes(november.model))).model
  assert.deepEqual(
    Object.values(back.measures)
      .map((m) => m.label)
      .filter((l) => l.startsWith('Maturity')),
    ['Maturity', 'Maturity (to-be)'],
  )
  const [app] = back.sets.applications.items
  assert.equal(typeof app.Vendor + ' ' + typeof app['Yearly cost (EUR m)'], 'string number')
})

test('a sheet, a column, an ID or a name can be a word of the programming language', async () => {
  const before = [Object, Object.prototype, Function.prototype].map((o) => Object.getOwnPropertyNames(o))
  for (const word of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    const list = [
      ['ID', 'Domain', 'Capability', 'Maturity', word],
      [word, 'Sales', 'Pricing', 3, 'Ann; Bo'],
      ['a2', 'Sales', 'Quotes', 2, 'Ann'],
      ['a3', word, 'Contracts', 4, 'Bo; Cy'],
      ['a4', word, 'Claims', 4, 'Cy; Ann'],
    ]
    const { model, reading } = await read([
      sheet(word, list),
      sheet('Applications', [
        ['Application', 'Capability ID', word],
        ['SAP', 'a2', 5],
        ['CRM', word, 7],
      ]),
      sheet('constructor' === word ? 'valueOf' : 'constructor', [
        ['Capability ID', 'Risk score'],
        ['a2', 1],
        ['a3', 2],
        ['a4', 2],
      ]),
    ])
    assert.equal(Object.entries(reading.rows).find(([n]) => n === word)?.[1].a4, 5, word)
    assert.equal(Object.entries(reading.rows).find(([n]) => n === word)?.[1][word], 2, word)
    assert.deepEqual(
      leaves(model).map((n) => n.name),
      ['Pricing', 'Quotes', 'Contracts', 'Claims'],
      word,
    )
    assert.deepEqual(model.issues ?? [], [], word)
    if (word !== '__proto__') {
      const people = Object.values(model.sets).find((s) => s.items.some((i) => i.name === 'Ann'))
      assert.equal(people.items.length, 3, word)
      assert.equal(Object.getOwnPropertyDescriptor(model.sets.applications.items[0], word).value, 5, word)
    }
    const again = await openFile(await toWorkbookBytes(model))
    assert.deepEqual(paths(again.model), paths(model), word)
  }
  const after = [Object, Object.prototype, Function.prototype].map((o) => Object.getOwnPropertyNames(o))
  assert.deepEqual(after, before)
})

test('a second sheet gives the same links as the main sheet, with the delay of each one', async () => {
  const names = ['Alpha', 'Beta', 'Cards, wallets', 'Gamma', 'Reporting', 'Delta', 'Omega']
  const map = [
    ['Domain', 'Capability'],
    ...names.map((n) => ['Sales', n]),
    ['Risk', 'Reporting'],
    ...[...'abcdefghijkl'].map((x) => ['Other', 'Part ' + x]),
  ]
  const needs = [
    ['Alpha', 'Beta (4 h)'],
    ['Beta', 'Cards, wallets (1,5 h); Alpha'],
    ['Cards, wallets', 'Alpha, Beta (2 d)'],
    ['Gamma', 'Beta'],
    ['Risk / Reporting', 'Reporting'],
  ]
  const want = [
    'beta alpha 4',
    'cards-wallets beta 1.5',
    'alpha beta',
    'alpha cards-wallets',
    'beta cards-wallets 48',
    'beta gamma',
    'reporting risk-reporting',
  ]
  const links = (model) => model.links.map((l) => [l.from, l.to, l.delay].filter((x) => x !== undefined))
  for (const [heading, turned] of [
    ['Needs', false],
    ['Depends on', false],
    ['Supplies', true],
  ])
    for (const more of [[], ['Cost'], ['Cost', 'Maturity']]) {
      const side = [
        ['Capability', ...more, heading],
        ...needs.map(([a, b], i) => [a, ...more.map((_, k) => i + 1 + k), b]),
      ]
      const { model, asked } = await read([sheet('Map', map), sheet('Facts', side)])
      const what = [heading, ...more].join(' ')
      assert.deepEqual(
        links(model).map(([a, b, d]) => [...(turned ? [b, a] : [a, b]), d ?? []].flat().join(' ')),
        want,
        what,
      )
      // The cost is about the capability, and not about the link.
      assert.equal(flat(model).find((n) => n.name === 'Gamma').Cost, more.length ? 4 : undefined, what)
      assert.deepEqual(
        Object.values(asked)
          .filter((q) => q.weight === 'ask')
          .map((q) => q.id),
        [],
        what,
      )
    }
  // A person tells that a column with a free heading has the capabilities that a row needs.
  const free = [
    ['Capability', 'Cost', 'Waits for'],
    ['Alpha', 1, 'Beta (4 h)'],
    ['Beta', 2, 'Gamma (1 d)'],
  ]
  const plan = { columns: { Facts: { 'Waits for': { use: 'needs' } } } }
  assert.deepEqual(links((await read([sheet('Map', map), sheet('Facts', free)], { plan })).model), [
    ['beta', 'alpha', 4],
    ['gamma', 'beta', 24],
  ])
  // A name that the map does not have gives a question.
  const side = [
    ['Capability', 'Cost', 'Needs'],
    ['Alpha', 1, 'Beta (4 h)'],
    ['Beta', 2, 'Gamma; Nobody (3 h)'],
  ]
  const { model, asked } = await read([sheet('Map', map), sheet('Facts', side)])
  assert.deepEqual(links(model), [
    ['beta', 'alpha', 4],
    ['gamma', 'beta'],
  ])
  assert.equal(asked['facts.needs.names:unknown'].text, '1 name on Facts is not in the map: Nobody')
  // A sheet with a row for each link has its delay in a column, and the capabilities come more than once.
  const pairs = [
    ['Capability', 'Needs', 'Delay (h)', 'Kind'],
    ['Alpha', 'Beta', 4, 'data'],
    ['Alpha', 'Gamma', 8, 'orders'],
    ['Beta', 'Gamma', 2, 'data'],
  ]
  const listed = await read([sheet('Map', map), sheet('Flows', pairs)])
  assert.deepEqual(listed.model.links, [
    { from: 'beta', to: 'alpha', delay: 4, kind: 'data' },
    { from: 'gamma', to: 'alpha', delay: 8, kind: 'orders' },
    { from: 'gamma', to: 'beta', delay: 2, kind: 'data' },
  ])
})

test('the sheet with the levels is the map, also when a sheet with facts has more columns', async () => {
  const names = [...'abcdefghijklmnopqrst'].map((x) => 'Work ' + x)
  const facts = (n) => [
    ['Capability', 'Cost', 'Maturity', 'Owner'],
    ...names.slice(0, n).map((x, i) => [x, i + 1, (i % 5) + 1, ['Bo', 'Ann'][i % 2]]),
  ]
  const levels = names.map((x, i) => [['Sales', 'Risk', 'People'][i % 3], x])
  // Facts for all capabilities, for some, and for few.
  for (const n of [20, 12, 6])
    for (const map of [
      [['Domain', 'Capability'], ...levels],
      [['Level 1', 'Level 2'], ...levels],
    ]) {
      const { model, reading } = await read([sheet('Map', map), sheet('Facts', facts(n))])
      assert.equal(reading.sheets.map((s) => s.name + ' ' + s.use).join(), 'Map capabilities,Facts values')
      assert.deepEqual([model.roots.length, leaves(model).length], [3, 20])
      assert.equal(sum(leaves(model), 'Cost'), (n * (n + 1)) / 2)
      assert.deepEqual(
        Object.values(model.sets).map((s) => [s.role, s.items.length]),
        [['units', 2]],
      )
    }
  // Without levels, the longer list is the map. A list of the systems is not.
  const flatMap = [['Capability'], ...names.map((x) => [x])]
  const more = await read([sheet('All', flatMap), sheet('Facts', facts(6))])
  assert.equal(leaves(more.model).length, 20)
  assert.equal(sum(leaves(more.model), 'Cost'), 21)
  // Facts with levels of their own are the map.
  const own = facts(20).map((r, i) => [i ? levels[i - 1][0] : 'Domain', ...r])
  const both = await read([sheet('Map', [['Domain', 'Capability'], ...levels]), sheet('Facts', own)])
  assert.equal(both.reading.sheets.find((s) => s.use === 'capabilities').name, 'Facts')
})

test('the full map wins over facts with the same levels, with IDs and with equal names', async () => {
  const people = ['Bo', 'Ann', 'Kim', 'Lea']
  // Two domains have a capability with the name Reporting.
  const rows = [...'abcdefghijklmnop'].map((x, i) => ({
    id: ((i % 3) + 1).toString() + '.' + (Math.floor(i / 3) + 1),
    domain: ['Sales', 'Risk', 'People'][i % 3],
    area: ['Sales', 'Risk', 'People'][i % 3] + (i < 9 ? ' core' : ' support'),
    name: i === 4 || i === 14 ? 'Reporting' : 'Work ' + x,
  }))
  rows.sort((a, b) => a.id.localeCompare(b.id))
  const maps = {
    levels: [['Domain', 'Capability'], ...rows.map((r) => [r.domain, r.name])],
    ids: [['ID', 'Domain', 'Capability'], ...rows.map((r) => [r.id, r.domain, r.name])],
    three: [['Level 1', 'Level 2', 'Level 3'], ...rows.map((r) => [r.domain, r.area, r.name])],
    empty: [
      ['Domain', 'Capability'],
      ...rows.map((r, i) => [rows[i - 1]?.domain === r.domain ? '' : r.domain, r.name]),
    ],
  }
  const about = {
    'domain and name': [['Domain', 'Capability'], (r) => [r.domain, r.name]],
    'ID and name': [['ID', 'Capability'], (r) => [r.id, r.name]],
  }
  for (const [form, map] of Object.entries(maps))
    for (const [by, [heads, key]] of Object.entries(about)) {
      if (by === 'ID and name' && form !== 'ids') continue
      // With all capabilities, and without the second Reporting and two others.
      for (const left of [[], ['1.1', '3.5', '2.3']]) {
        const known = rows.filter((r) => !left.includes(r.id)).reverse()
        const facts = [
          [...heads, 'Owner', 'Maturity (1-5)', 'Run cost (EUR k)', 'Comment'],
          ...known.map((r, i) => [...key(r), people[i % 4], (i % 5) + 1, 10 + i, 'ok']),
        ]
        for (const sheets of [
          [sheet('Map', map), sheet('Facts', facts)],
          [sheet('Facts', facts), sheet('Map', map)],
        ]) {
          const what = [form, by, left.length, sheets[0].name].join(', ')
          const { model } = await read(sheets)
          const [cost, maturity] = ['cost', 'maturity'].map(
            (role) => [...createAtlas(model).measures.values()].find((m) => m.role === role).id,
          )
          assert.equal(model.roots.length, 3, what)
          assert.equal(leaves(model).length, 16, what)
          for (const [i, r] of known.entries()) {
            const n = leaves(model).find((x) => x.name === r.name && x.top === r.domain)
            assert.deepEqual([n[maturity], n[cost]], [(i % 5) + 1, 10 + i], what + ', ' + r.name)
          }
          assert.equal(leaves(model).filter((n) => n[cost] !== undefined).length, known.length, what)
          const units = Object.values(model.sets).find((s) => s.role === 'units')
          assert.equal(units.items.flatMap((x) => x.capabilities).length, known.length, what)
        }
      }
    }
})

test('the number of a row on a second sheet is no item', async () => {
  const main = [
    ['Domain', 'Capability', 'Maturity'],
    ['Sales', 'Pricing', 3],
    ['Sales', 'Quotes', 2],
    ['Legal', 'Contracts', 4],
    ['Legal', 'Claims', 1],
  ]
  const budget = [
    ['No', 'Name', 'Budget'],
    [1, 'Pricing', 100],
    [2, 'Quotes', 50],
    [3, 'Contracts', 20],
    [4, 'Claims', 10],
  ]
  for (const rows of [budget, budget.map(([n, ...r]) => [n === 'No' ? 'Code' : 'HR' + n, ...r])]) {
    const { model, reading } = await read([sheet('Capabilities', main), sheet('Data', rows)])
    assert.equal(reading.sheets[1].use, 'values')
    assert.equal(model.sets, undefined)
    assert.deepEqual(
      leaves(model).map((n) => n.Budget),
      [100, 50, 20, 10],
    )
  }
  // The name of the sheet tells that these are applications.
  const apps = await read([
    sheet('Capabilities', main),
    sheet('Applications', [
      ['App ID', 'Capability'],
      ['A1', 'Pricing'],
      ['A2', 'Quotes'],
    ]),
  ])
  assert.equal(apps.reading.sheets[1].use, 'items')
})

test('a hidden sheet with the capabilities is the first question', async () => {
  const names = ['Sales', 'Legal', 'Finance', 'People']
  const list = [
    ['ID', 'Domain', 'Capability', 'Owner', 'Cost'],
    ...Array.from({ length: 24 }, (_, i) => [
      'C' + i,
      names[(i >> 3) & 3],
      `Do ${i}`,
      ['Ann', 'Bo', 'Cy'][i % 3],
      100 + i,
    ]),
  ]
  const projects = [
    ['Project', 'Start', 'End', 'Capability ID'],
    ...Array.from({ length: 9 }, (_, i) => [
      'Plan ' + i,
      `2026-0${i + 1}-01`,
      `2027-0${i + 1}-15`,
      'C' + i,
    ]),
  ]
  const sheets = [sheet('Projects', projects), sheet('Our model', list, { concealed: true })]
  const { model, reading } = await read(sheets)
  assert.equal(leaves(model).length, 24)
  assert.equal(reading.questions[0].id, 'sheets:hidden')
  assert.match(reading.questions[0].text, /^Excel hides the sheet Our model/)
  assert.equal(model.sets.projects.items.length, 9)
  // The next month reads it too, and a person can say no. Then a date is still no level.
  const next = await read(sheets, { plan: planOf(reading) })
  assert.equal(leaves(next.model).length, 24)
  const no = await read(sheets, { plan: { answers: { 'sheets:hidden': 'visible' } } })
  assert.deepEqual(paths(no.model).slice(0, 2), ['Plan 0', 'Plan 1'])
  assert.equal(flat(no.model).length, 9)
  assert.deepEqual(
    no.reading.sheets.map((s) => [s.name, !!s.hidden]),
    [
      ['Projects', false],
      ['Our model', true],
    ],
  )
  // The same in a file of Excel.
  const zip = readZip(await file('bank-november.xlsx'))
  const parts = await Promise.all(
    [...zip].map(async ([name, part]) => ({
      name,
      data:
        name === 'xl/workbook.xml'
          ? new TextDecoder()
              .decode(await part.read())
              .replace(/<sheet [^>]*name="Capability model"[^>]*>/, (tag) =>
                tag.replace(/ state="\w*"/, '').replace('<sheet', '<sheet state="hidden"'),
              )
          : await part.read(),
    })),
  )
  const book = await openFile(await writeZip(parts))
  assert.equal(book.reading.questions[0].id, 'sheets:hidden')
  assert.equal(flat(book.model).length, 3073)
})

test('a long list of persons is fast, and gives the same persons', () => {
  const first = ['Anna', 'Bo', 'Cy', 'Dina']
  const last = ['Berg', 'Lund', 'Dam']
  const names = Array.from({ length: 20000 }, (_, i) => `${first[i % 4]}${i % 1601} ${last[i % 3]}`)
  const start = performance.now()
  const groups = nameGroups([...names, 'berg, anna4', 'BO1  Lund'], true)
  // To compare each name with each other name took 18 s.
  assert.ok(performance.now() - start < 3000, 'took ' + Math.round(performance.now() - start) + ' ms')
  assert.equal(groups.length, new Set(names).size)
  assert.deepEqual(
    groups.filter((g) => g.length > 1).map((g) => g.sort()),
    [
      ['BO1  Lund', 'Bo1 Lund'],
      ['Anna4 Berg', 'berg, anna4'],
    ],
  )
  // A name that fits two persons stays alone.
  assert.deepEqual(
    nameGroups(['Anna Berg', 'Adam Berg', 'A. Berg', 'Bo Berg', 'B. Berg', 'Berg, Bo'], true),
    [['Anna Berg'], ['Adam Berg'], ['Bo Berg', 'Berg, Bo', 'B. Berg'], ['A. Berg']],
  )
})

test('a column with one number says so, and JSON without capabilities says what is wrong', async () => {
  const says = async (values) => {
    const rows = values.map((v, i) => ['Sales', 'Part ' + i, v])
    const { reading } = await read(sheet('Map', [['Domain', 'Capability', 'Maturity'], ...rows]))
    return reading.columns.at(-1).says
  }
  assert.equal(await says([3, 3, 3]), 'always the number 3, as maturity')
  assert.equal(await says([3, null, null]), 'only one number, 3, as maturity')
  assert.equal(await says([2, 3, 4]), 'number from 2 to 4, as maturity')
  const date = await read(
    sheet('Map', [
      ['Domain', 'Capability', 'Assessed'],
      ['Sales', 'Fares', '2026-05-07'],
      ['Ops', 'Crew', '2026-05-07'],
    ]),
  )
  assert.equal(date.reading.columns.at(-1).says, 'always the date 2026-05-07')
  for (const text of ['[1,2,3]', '["Booking"]', '{"roots":[1]}', '[[1,2]]'])
    await assert.rejects(openFile(text), { code: 'invalid-model', message: /no capability is in it/ })
  assert.equal((await openFile('[{"name":"Booking"}]')).model.roots.length, 1)
})

test('a target with a scale is one column, and the maturity of today stays the maturity', async () => {
  const headings = [
    ...['Maturity target 2028 (1-5)', 'Target maturity (1-5)', 'Desired maturity (1-5)', 'Target (1-5)'],
    ...['Maturity (to-be) (1-5)', 'Maturity (target, 1-5)', 'Maturity (target)', 'Maturity goal (1-5)'],
    ...[
      'Wanted level (1-5)',
      'Wanted in 2028 (1-5)',
      'Mål (1-5)',
      'How good in 2030 (1-5)',
      'Maturity 2030 (0-4)',
    ],
  ]
  for (const now of ['Maturity (1-5)', 'Maturity'])
    for (const heading of headings) {
      const rows = [
        ['Domain', 'Capability', now, heading],
        ...[...'ABCDEF'].map((n, i) => [i < 3 ? 'X' : 'Y', n, String(1 + (i % 3)), '4']),
      ]
      const atlas = createAtlas(await fromWorkbook([sheet('Map', rows)]))
      const measures = [...atlas.measures.values()]
      assert.deepEqual(measures.map((m) => m.role).sort(), ['maturity', 'target'], heading)
      const [maturity, target] = ['maturity', 'target'].map((r) => measures.find((m) => m.role === r))
      assert.equal(atlas.full.number(maturity, atlas.full.leaves[0]), 1, heading)
      assert.equal(atlas.full.number(target, atlas.full.leaves[0]), 4, heading)
    }
})

test('a heading with more words can tell who the owner is, and a heading that is not clear gives a question', async () => {
  const persons = ['Anna Berg', 'Bo Lind', 'Anna Berg', 'Carla Diaz', 'Bo Lind', 'Dan Eck']
  const read = async (heading, plan, more = []) => {
    const rows = [
      ['Domain', 'Capability', 'Maturity', heading, ...more],
      ...persons.map((p, i) => [
        i < 3 ? 'X' : 'Y',
        'Part ' + i,
        String(1 + (i % 3)),
        p,
        ...more.map(() => p),
      ]),
    ]
    return openFile(new TextEncoder().encode(rows.map((r) => r.join(';')).join('\n')), {
      name: 'a.csv',
      plan,
    })
  }
  const owners = ({ model }) =>
    Object.values(model.sets ?? {}).find((s) => s.role === 'units')?.items.length
  for (const heading of [
    ...[
      'Accountable person',
      'Accountable executive',
      'Who answers for it',
      'Who owns it?',
      "Owner's name",
    ],
    ...['Responsible department', 'Who is responsible', 'Hvem har ansvaret', 'Wer ist verantwortlich'],
  ]) {
    const opened = await read(heading)
    assert.equal(owners(opened), 4, heading)
    assert.deepEqual(opened.reading.questions, [], heading)
  }
  for (const heading of ['Executive', 'Contact person', 'Named person', 'Director']) {
    const opened = await read(heading)
    const [question, ...others] = opened.reading.questions
    assert.equal(others.length, 0, heading)
    assert.equal(question.weight, 'ask')
    assert.equal(question.text, heading + ' has 4 names of persons, and no column has the owner')
    assert.equal(owners(opened), 4, heading)
    const words = await read(heading, { answers: { [question.id]: 'words' } })
    assert.equal(owners(words), undefined, heading)
    // With an owner in another column, there is nothing to ask.
    assert.deepEqual((await read(heading, undefined, ['Owner'])).reading.questions, [], heading)
  }
  for (const heading of ['Who uses it', 'Assessed by', 'Person interviewed', 'Vendor', 'Main customer']) {
    const opened = await read(heading)
    assert.equal(owners(opened), undefined, heading)
    assert.deepEqual(opened.reading.questions, [], heading)
  }
})
