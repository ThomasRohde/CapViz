import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'

// The import dialog, in a real browser: "This is my file. What did CapViz read, and what is wrong?"
const server = spawn(process.execPath, ['tools/serve.mjs'], {
  windowsHide: true,
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let b
try {
  const base =
    String((await once(server.stdout, 'data'))[0])
      .trim()
      .split(' ')[1] + 'atlas/?view=map'
  b = await browser()
  const errors = []
  const open = async (options) => {
    const page = await b.newPage({ viewport: { width: 1440, height: 900 }, ...options })
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(base)
    await page.waitForFunction(() => window.atlasApp?.work && document.querySelector('#stage-a svg'))
    return page
  }
  const bytes = (name) => readFileSync('tests/files/' + name)
  /** Drop a file on the page, as a person does. */
  const drop = (page, name, data) =>
    page.evaluate(
      ([name, data]) => {
        const files = new DataTransfer()
        files.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name))
        document.body.dispatchEvent(
          new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true }),
        )
      },
      [name, Buffer.from(data).toString('base64')],
    )
  const text = (page, selector) => page.locator(selector).first().innerText()
  const idle = (page) =>
    page.waitForFunction(() => !document.querySelector('#own .own-body').hasAttribute('aria-busy'))
  const reads = async (page, name, data) => {
    await drop(page, name, data)
    await page.waitForFunction((n) => document.querySelector('#own.has h2')?.textContent === n, name)
    return text(page, '#own .count')
  }
  const count = (page) => text(page, '#own .count')
  const column = (page, name) => page.locator('[aria-label="What the column ' + name + ' is"]')
  const sheet = (page, name) => page.locator('[aria-label="What the sheet ' + name + ' is for"]')
  const meaning = (select) => select.evaluate((s) => s.selectedOptions[0].textContent)
  /** Choose something, and wait for the new reading. The answer is the time in ms. */
  const choose = async (page, does) => {
    const start = Date.now()
    await does()
    await page.waitForTimeout(20)
    await idle(page)
    return Date.now() - start
  }
  const asks = (page) =>
    page.evaluate(() => [...document.querySelectorAll('#own .own-asks > .ask')].map((q) => q.dataset.ask))
  const paste = async (page, rows) => {
    if (await page.locator('#own.has').count()) await page.click('text=Start again')
    // The next sentence is then the one about these rows.
    await page.evaluate(() => document.querySelector('#own .own-fault').replaceChildren())
    await page.fill('#own textarea', rows)
    await page.waitForFunction(() => document.querySelector('#own.has, #own .fault'))
    await idle(page)
  }
  const work = (page, f) => page.evaluate(f)
  const keep = async (page) => {
    await page.click('#own >> text=Show my map')
    await page.waitForFunction(() => !document.querySelector('#own').open)
  }

  // 1. The untidy workbook of a month ---------------------------------------------------------------
  const page = await open()
  let start = Date.now()
  assert.equal(
    await reads(page, 'bank-november.xlsx', bytes('bank-november.xlsx')),
    '3,073 capabilities on 5 levels, 12 domains',
  )
  const read = Date.now() - start
  assert.ok(read < 3000, 'the workbook took ' + read + ' ms')
  assert.match(await text(page, '#own .own-levels'), /Level 1 12\s+Level 2 90\s+Level 3 405/)
  assert.match(await text(page, '#own .own-asks h3'), /^2 questions can change a number or a name$/)
  assert.deepEqual(await asks(page), ['capability-owner:same', 'run-cost:size'])
  assert.match(await text(page, '[data-ask="run-cost:size"]'), /60,000 is 0\.06\s+Total 1,457\.68 EUR m/)
  // Each choice is there for a screen reader, and the best guess is chosen.
  await page.getByRole('radio', { name: 'Read the forms of a name as one name', checked: true }).waitFor()
  assert.equal(await meaning(column(page, 'Maturity (to-be)')), 'Target maturity')
  assert.equal(await meaning(column(page, 'Level 1')), 'Level 1')
  assert.equal(await meaning(sheet(page, 'Applications')), 'Items, such as applications')

  // Another answer reads again, with the focus on the same choice.
  const answer = await choose(page, () => page.click('text=Keep each form'))
  assert.ok(answer < 1500, 'an answer took ' + answer + ' ms')
  assert.equal(await work(page, () => document.activeElement.value), 'keep')
  assert.match(await text(page, '#own .own-column:has([aria-label*="Capability owner"])'), /48 names/)
  // A column can be something else. It has a mark, and the views know it.
  const views = () => page.evaluate(() => parseInt(document.querySelector('.own-views h3').textContent))
  const before = await views()
  const words = { label: 'Words, such as a status' }
  await choose(page, () => column(page, 'Strategic importance').selectOption(words))
  assert.equal(await page.locator('#own .own-column.new b').innerText(), 'Strategic importance')
  assert.ok((await views()) < before)
  // The role goes to one column only.
  await choose(page, () => column(page, 'Maturity (to-be)').selectOption({ label: 'Maturity now' }))
  assert.equal(await meaning(column(page, 'Maturity (as-is, 1-5)')), 'Another number')
  // Without a level, the user sees what is not in the map.
  await choose(page, () => column(page, 'Level 3').selectOption({ label: 'Not used' }))
  assert.equal(await count(page), '2,668 capabilities on 4 levels, 12 domains')
  assert.match(await text(page, '#own .own-asks'), /405 rows have no name, and are not in the map/)
  assert.equal(await meaning(column(page, 'Level 4')), 'Level 3')
  await choose(page, () => page.click('text=Undo my changes'))
  assert.equal(await count(page), '3,073 capabilities on 5 levels, 12 domains')
  assert.equal(await page.locator('#own .new').count(), 0)
  assert.equal(await page.locator('text=Undo my changes').isVisible(), false)
  assert.ok(await work(page, () => document.querySelector('#own').contains(document.activeElement)))

  // A choice that is not possible tells why at its place, and the map and the keys stay.
  for (const [name, wish, says] of [
    [
      'Comments',
      'Another number',
      /nothing changed\. Comments has no numbers\. It has values such as "Check/,
    ],
    [
      'Capability owner',
      'Cost',
      /nothing changed\. Capability owner has no numbers\. It has values such as "/,
    ],
  ]) {
    await column(page, name).focus()
    await choose(page, () => column(page, name).selectOption({ label: wish }))
    const row = page.locator('#own .own-column', { has: column(page, name) })
    assert.match(await row.getByRole('alert').innerText(), says)
    assert.equal(await page.locator('#own .own-no').count(), 1)
    assert.equal(await column(page, name).evaluate((e) => e === document.activeElement), true)
    assert.equal(await page.locator('text=Undo my changes').isVisible(), false)
  }
  // The columns with names are the levels, so there is no level that CapViz cannot give.
  const places = await column(page, 'Level 1').locator('optgroup').first().locator('option').allInnerTexts()
  assert.deepEqual(places.slice(0, 6).at(-1), 'ID of the capability')

  // The tree is one stop for Tab, with the arrow keys inside.
  const at = () => work(page, () => document.activeElement.textContent)
  const press = async (...keys) => {
    for (const k of keys) await page.keyboard.press(k)
    return at()
  }
  assert.equal(await page.locator('#own .own-tree [tabindex="0"]').count(), 1)
  await page.locator('#own .own-tree [tabindex="0"]').focus()
  assert.equal(await at(), 'Customer and market249')
  assert.equal(await press('ArrowRight', 'ArrowDown'), 'Market research8')
  assert.equal(await press('ArrowLeft', 'ArrowDown'), 'Competitor intelligence')
  assert.equal(await press('ArrowLeft'), 'Market insight33')
  assert.equal(await press('End', 'ArrowRight', 'ArrowDown'), 'Strategy and transformation40')
  assert.equal(await press('Home', 'ArrowLeft', 'ArrowDown'), 'Product management272')
  // One more Tab leaves the tree, and the way back goes to the same place.
  assert.doesNotMatch(await press('Tab'), /management/)
  assert.equal(await press('Shift+Tab'), 'Product management272')
  assert.equal(await page.getByRole('treeitem', { name: 'Payments, 256 capabilities' }).count(), 1)

  // A file that does not open says why, and the last one stays.
  await drop(page, 'broken.xlsx', 'PK\u0003\u0004 nothing')
  assert.match(
    await text(page, '#own .own-fault .fault'),
    /^broken\.xlsx did not open\. The file is damaged\. .+ You still see bank-november\.xlsx\.$/,
  )
  assert.equal(await count(page), '3,073 capabilities on 5 levels, 12 domains')

  // 2. The model remembers the decisions ------------------------------------------------------------
  await choose(page, () => page.click('text=Keep each form'))
  await choose(page, () => column(page, 'Last reviewed').selectOption({ label: 'Another date' }))
  await page.fill('#own .own-name input', 'My bank')
  // The line below the title says `Version November 2026`.
  const from = page.locator('#own .as-of input')
  assert.equal(await from.inputValue(), '2026-11-30')
  assert.equal(await text(page, '#own .as-of-note'), 'The sheet has this date')
  await from.fill('2026-11-30')
  await page.keyboard.press('Control+Enter')
  await page.waitForFunction(() => !document.querySelector('#own').open)
  await page.waitForFunction(() => window.atlasApp.work.card?.name === 'My bank')
  const card = await work(page, () => window.atlasApp.work.card)
  assert.deepEqual([card.origin.file, card.origin.kind], ['bank-november.xlsx', 'workbook'])
  assert.equal(card.plan.answers['capability-owner:same'], 'keep')
  assert.equal(card.plan.columns['Capability model']['Last reviewed'].role, '')
  assert.equal(await work(page, () => window.atlasApp.work.atlas.full.total), 3073)
  assert.equal(await work(page, () => window.atlasApp.work.model.asOf), '2026-11-30')

  // The next month goes to the update, and it has no question again.
  await drop(page, 'bank-december.xlsx', bytes('bank-december.xlsx'))
  await page.waitForSelector('.up-way.first')
  assert.match(await text(page, '#update'), /This looks like a newer version of My bank/)
  await page.click('.up-way.first')
  await page.waitForSelector('#up-take')
  assert.equal(await page.locator('#update section.up-reading').count(), 0)
  assert.match(await text(page, '.up-list'), /bank-november\.xlsx of 30 November 2026/)
  assert.equal(
    await page.locator('#update .as-of input').inputValue(),
    // `Version December 2026`: the last day of the month, or today when the month has not ended.
    await work(page, () => [new Date().toLocaleDateString('sv'), '2026-12-31'].sort()[0]),
  )
  await page.keyboard.press('Escape')
  // The other way: the file as a new model, with the decisions of the last one.
  await drop(page, 'bank-december.xlsx', bytes('bank-december.xlsx'))
  await page.click('#update [data-way="new"]')
  await page.waitForSelector('#own.has')
  assert.deepEqual(await asks(page), [])
  assert.match(await text(page, '#own .own-asks h3'), /no question/)
  assert.equal(await meaning(column(page, 'Last reviewed')), 'Another date')
  assert.match(await text(page, '#own .own-column:has([aria-label*="Capability owner"])'), /48 names/)
  await page.close()

  // 3. A new question in the update -----------------------------------------------------------------
  const small = await open()
  const rows = (cost) =>
    'Domain,Capability,Cost (EUR m)\n' +
    Array.from({ length: 40 }, (_, i) => `Domain ${i % 4},Part ${i},${cost(i)}`).join('\n')
  const usual = (i) => ((i % 7) + 1) / 10
  assert.equal(await reads(small, 'first.csv', rows(usual)), '44 capabilities on 2 levels, 4 domains')
  await keep(small)
  await drop(
    small,
    'second.csv',
    rows((i) => (i % 8 === 1 ? 2_000_000 : usual(i))),
  )
  await small.click('.up-way.first')
  await small.waitForSelector('#update section.up-reading')
  assert.match(await text(small, '#update .up-reading h3'), /^1 new question about reading the file$/)
  const changes = () => text(small, '#up-take')
  assert.equal(await changes(), 'Take 5 changes')
  await small.click('#update >> text=Leave them empty')
  await small.waitForFunction(
    () => !/Take 5 /.test(document.querySelector('#up-take')?.textContent ?? '5 '),
  )
  assert.equal(await work(small, () => document.activeElement.value), 'empty')
  await small.click('#update .up-reading >> text=Read them in the unit')
  await small.waitForFunction(() => /Take 5 /.test(document.querySelector('#up-take')?.textContent ?? ''))
  await small.click('#up-take')
  await small.waitForFunction(() => window.atlasApp.work.card.plan.answers['cost:size'] === 'same')
  await small.keyboard.press('Escape')
  // A model that is not this one makes a new model, without the plan of the other.
  await drop(small, 'city.csv', 'Domain,Capability\nStreets,Street lights\nWater,Water supply\n')
  await small.click('.up-way.first[data-way="new"]')
  await small.waitForSelector('#own >> text=4 capabilities on 2 levels, 2 domains')
  await small.close()

  // 4. Rows of the user, of each kind ---------------------------------------------------------------
  const odd = await open()
  await odd.click('#own-open')
  const kinds = [
    ['one column', 'Capability\nBooking\nBilling', '2 capabilities, without levels'],
    [
      'no headings',
      'Sales\tFares\t4\nSales\tBooking\t3\nOps\tCrew\t2',
      '5 capabilities on 2 levels, 2 domains',
    ],
    [
      'a title',
      'Model of Harbour Ferries\nVersion 4\n\nDomain\tCapability\tMaturity\nSales\tBooking\t3\nOps\tCrew\t4',
      '4 capabilities on 2 levels, 2 domains',
    ],
    [
      'an outline',
      'Sales\n  Booking\n    Online\n  Fares\nOps\n  Crew',
      '6 capabilities on 3 levels, 2 domains',
    ],
    ['one domain', 'Domain,Capability\nSales,Booking\nSales,Fares', '3 capabilities on 2 levels, 1 domain'],
    [
      'equal names',
      'Domain,Capability\nSales,Reports\nOps,Reports',
      '4 capabilities on 2 levels, 2 domains',
    ],
    ['JSON', '{"roots":[{"id":"a","name":"A"},{"id":"b","name":"B"}]}', '2 capabilities, without levels'],
  ]
  for (const [kind, rows, size] of kinds) {
    await paste(odd, rows)
    assert.equal(await count(odd), size, kind)
    assert.ok(await odd.locator('#own >> text=Show my map').isEnabled(), kind)
  }
  // The only domain can be the company.
  await paste(odd, kinds[4][1])
  await choose(odd, () => odd.click('text=It is the company'))
  assert.equal(await count(odd), '2 capabilities, without levels')
  // The title of the rows is the name of the model.
  await paste(odd, kinds[2][1])
  assert.equal(await odd.locator('.own-name input').inputValue(), 'Model of Harbour Ferries')
  await choose(odd, () => column(odd, 'Maturity').selectOption({ label: 'Not used' }))
  // One more row keeps the decision.
  await odd.fill('#own textarea', kinds[2][1] + '\nOps\tRepair\t1')
  await odd.waitForSelector('#own >> text=5 capabilities on 2 levels, 2 domains')
  assert.equal(await meaning(column(odd, 'Maturity')), 'Not used')
  // Text of the user is never HTML.
  await paste(odd, 'Domain,Capability\nSales,<img src=x onerror=alert(1)>\nOps,Crew')
  assert.equal(await odd.locator('#own img').count(), 0)
  // Without names there is nothing to show.
  for (const [rows, says] of [
    ['1,2\n3,4', /no column with capability names.* Put the names/],
    ['Domain,Capability', /no rows.* Put each capability/],
    ['{"name":"Half","ro', /not complete/],
    ['{"hello":1}', /has no capabilities.* Choose a model/],
  ]) {
    await paste(odd, rows)
    assert.match(await text(odd, '#own .fault'), says)
    assert.equal(await odd.locator('#own.has').count(), 0)
  }
  for (const [name, data, says] of [
    ['empty.csv', '', /empty\.csv did not open\. The file is empty/],
    [
      'old.xls',
      Buffer.from('D0CF11E0A1B11AE1', 'hex'),
      /old Excel file.* or it has a password.*Save it as/,
    ],
    ['notes.pdf', '%PDF-1.4 text', /cannot read this kind of file/],
    ['half.json', '{"roots": [', /not complete/],
  ]) {
    await drop(odd, name, data)
    await odd.waitForSelector('#own .fault >> text=' + name)
    assert.match(await text(odd, '#own .fault'), says)
  }

  // Many rows, and a sheet that Excel hides.
  const many = ['Domain,Group,Capability,Cost']
  for (let i = 0; i < 3073; i++) many.push(`Domain ${i % 12},Group ${i % 120},Part ${i},${i % 9}`)
  start = Date.now()
  await reads(odd, 'many.csv', many.join('\n'))
  assert.equal(await count(odd), '3,205 capabilities on 3 levels, 12 domains')
  assert.ok(Date.now() - start < 3000, 'many rows took ' + (Date.now() - start) + ' ms')
  await reads(odd, 'hidden.xlsx', bytes('hidden.xlsx'))
  assert.match(await text(odd, '#own .own-sheets'), /Hidden in Excel, so CapViz does not read it/)
  await choose(odd, () => sheet(odd, 'Applications').selectOption('items'))
  assert.doesNotMatch(await text(odd, '#own .own-sheets'), /Hidden in Excel/)
  assert.ok(await odd.locator('[data-key="columns Applications"]').count())

  // "Choose a file" takes the same way.
  const [picker] = await Promise.all([
    odd.waitForEvent('filechooser'),
    odd.click('#own >> text=Choose a file'),
  ])
  await picker.setFiles('tests/files/harbour.xlsx')
  await odd.waitForSelector('#own >> text=10 capabilities on 3 levels, 2 domains')
  // A closed dialog keeps its data.
  await odd.keyboard.press('Escape')
  await odd.click('#own-open')
  assert.equal(await count(odd), '10 capabilities on 3 levels, 2 domains')
  // A file of Atlas is not data to read. Its model opens, and no dialog hides it.
  const atlas = { name: 'Team map', roots: [{ id: 'a', name: 'A' }], atlas: { format: 1, versions: [] } }
  await drop(odd, 'team.capviz.json', JSON.stringify(atlas))
  await odd.waitForFunction(() => window.atlasApp.work.name === 'Team map')
  await odd.waitForFunction(() => !document.querySelector('dialog[open]'))
  await odd.close()

  // Ctrl and Enter count the choice of a moment ago too. One that is not possible keeps the dialog open.
  const quick = await open()
  await quick.click('#own-open')
  await paste(quick, kinds[2][1])
  // Both come at one time. On a slow computer, the answer to the choice can come before the keys of the test.
  await column(quick, 'Domain').evaluate((select) => {
    select.value = [...select.options].find((o) => o.textContent === 'Cost').value
    select.dispatchEvent(new Event('change', { bubbles: true }))
    select.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }))
  })
  await quick.waitForSelector('#own .own-no')
  await idle(quick)
  assert.equal(await quick.locator('#own[open]').count(), 1)
  // The last letters are in the map, also before CapViz read them.
  await quick.fill('#own textarea', 'Domain,Capability\nSales,Booking\nSales,Fares\nOps,Crew\nOps,Last')
  await quick.keyboard.press('Control+Enter')
  await quick.waitForFunction(() => !document.querySelector('#own').open)
  assert.equal(await work(quick, () => window.atlasApp.work.atlas.full.total), 6)
  await quick.close()

  // 5. The button is always visible, also on a phone, and nothing is wider than the page ------------
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [390, 844],
  ]) {
    const p = await open({ viewport: { width, height }, colorScheme: 'dark' })
    await reads(p, 'bank-november.xlsx', bytes('bank-november.xlsx'))
    const go = await p.locator('#own >> text=Show my map').boundingBox()
    assert.ok(go.y + go.height <= height && go.x + go.width <= width, 'the button at ' + width)
    const ask = await p.locator('#own .ask').first().boundingBox()
    assert.ok(ask.y < height - 150, 'the first question at ' + width)
    const wide = await p.evaluate(() =>
      ['.own', '.own-body', '.own-left', '.own-right'].filter((s) => {
        const e = document.querySelector(s)
        return e.scrollWidth > e.clientWidth + 1
      }),
    )
    assert.deepEqual(wide, [], 'at ' + width)
    await p.close()
  }

  assert.deepEqual(errors, [])
  console.log('The import dialog works: read ' + read + ' ms, an answer ' + answer + ' ms')
} finally {
  await b?.close()
  server.kill()
}
