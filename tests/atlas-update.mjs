import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { applyEdits, fromTable, parseTable, withIds } from '../dist/capviz.js'

// The review of a newer file, in a real browser: "What changed? Take it, and keep my own changes."
const server = spawn(process.execPath, ['tools/serve.mjs'], {
  windowsHide: true,
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let b
try {
  const base = String((await once(server.stdout, 'data'))[0])
    .trim()
    .split(' ')[1]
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

  // A month of a bank with 3,073 capabilities. The list of the changes is not from CapViz.
  const { renamed, rated, removed, moved, added } = JSON.parse(
    readFileSync('tests/files/bank-december.json', 'utf8'),
  )
  const { roots, measures } = JSON.parse(readFileSync('models/universal-bank.json', 'utf8'))
  const keep = ({ id, name, maturity, spend, children }) => ({
    ...{ id, name, maturity, spend },
    ...(children && { children: children.map(keep) }),
  })
  const november = {
    name: 'Bank',
    measures: { maturity: measures.maturity, spend: measures.spend },
    roots: roots.map(keep),
  }
  const at = new Map()
  const note = (n, path) => {
    at.set([...path, n.name].join(' / '), n.id)
    n.children?.forEach((c) => note(c, [...path, n.name]))
  }
  november.roots.forEach((r) => note(r, []))
  const cut = (path) => [path.slice(0, path.lastIndexOf(' / ')), path.slice(path.lastIndexOf(' / ') + 3)]
  const december = applyEdits(november, [
    ...renamed.map(([id, , name]) => ({ do: 'set', id, values: { name } })),
    ...rated.map(([id, , maturity]) => ({ do: 'set', id, values: { maturity } })),
    ...removed.map(([id]) => ({ do: 'remove', id })),
    ...moved.map(([id, , to]) => ({ do: 'move', id, parent: at.get(to), at: 0 })),
    ...added.map(([id, path]) => ({
      do: 'add',
      capability: { id, name: cut(path)[1], maturity: 1, spend: 0.1 },
      parent: at.get(cut(path)[0]),
      at: 0,
    })),
  ])
  const json = (name, model) => ({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(model)),
  })
  const create = async (page, model) => {
    const id = await page.evaluate(
      (m) => window.atlasApp.work.create(m, { origin: { file: 'november.json' } }),
      model,
    )
    await page.goto(new URL('?model=' + id, page.url()).href)
    await page.waitForFunction((id) => window.atlasApp?.work.id === id, id)
  }
  const edit = (page, edits) =>
    page.evaluate((all) => all.forEach((e) => window.atlasApp.work.edit([e], 'My edit')), edits)
  const maturity = (page, id) =>
    page.evaluate((id) => window.atlasApp.work.atlas.full.find(id)?.data.maturity, id)
  const total = (page) => page.evaluate(() => window.atlasApp.work.atlas.full.total)
  const text = (page, q) =>
    page
      .locator('#update ' + q)
      .first()
      .textContent()
  // On a phone, the list is in front of the map.
  const review = (page) => page.waitForSelector('#update .up-map svg', { state: 'attached' })
  const file = async (page, f) => {
    await page.click('#own-open')
    await page.setInputFiles('#update input[type=file]', f)
  }
  /** A file that a person drops, without a word about what it is. */
  const dropped = async (page, name, model) => {
    await page.evaluate(
      ([name, content]) => {
        const dataTransfer = new DataTransfer()
        dataTransfer.items.add(new File([content], name))
        document.body.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true }))
      },
      [name, JSON.stringify(model)],
    )
    await page.waitForSelector('#update .up-way.first')
  }

  // With a sample, the button opens a model. With an own model, it updates it.
  const page = await open()
  assert.equal(await page.locator('#own-open').textContent(), 'Use your data')
  await create(page, november)
  assert.equal(await page.locator('#own-open').textContent(), 'Update')
  await edit(page, [
    { do: 'set', id: '1.1.1.1', values: { maturity: 5 } },
    { do: 'set', id: rated[0][0], values: { maturity: 1 } },
    { do: 'set', id: renamed[0][0], values: { name: 'My own name' } },
    { do: 'set', id: removed[0][0], values: { maturity: 5 } },
    { do: 'add', capability: { id: 'mine', name: 'My new one' }, parent: '1.1.1' },
  ])

  // The file is probably the next version of this model, so that is the first choice.
  await dropped(page, 'december.json', december)
  assert.equal(await page.locator('.up-way.first').getAttribute('data-way'), 'file')
  assert.match(
    await text(page, '.up-choose p'),
    /a newer version of Bank: 3,018 of 3,088 names are the same/,
  )
  await page.click('.up-way.first')
  await review(page)

  // One sentence, and all other places have the same numbers.
  const lead =
    '30 new, 14 gone, 39 renamed, 25 moved, 199 changed values and 3 decisions for you in december.json'
  assert.equal(await text(page, '.up-lead'), lead)
  assert.equal(await text(page, '#up-take'), 'Take 307 changes')
  assert.deepEqual(await page.locator('.up-key li').allTextContents(), [
    '30 new',
    '14 gone',
    '39 renamed',
    '25 moved',
    '199 changed values',
    'Changes inside',
  ])
  const groups = await page.locator('.up-group .up-open').allTextContents()
  assert.deepEqual(groups, ['New30', 'Gone14', 'Renamed39', 'Moved25', 'Maturity199', 'Your own changes2'])
  assert.match(await text(page, '[data-total=count]'), /^Capabilities3,0743,090\+16$/)

  // The decisions, with the keys. The first one is about a capability that the file removed.
  const asks = await page.locator('.up-ask').evaluateAll((all) => all.map((e) => e.innerText))
  assert.equal(asks.length, 3)
  assert.match(
    asks.find((t) => t.startsWith('Domestic')),
    /You changed it\. Maturity: 4 to 5[\s\S]*It is gone/,
  )
  assert.match(
    asks.find((t) => t.startsWith('Automated')),
    /Before: 3[\s\S]*Your change\s*1[\s\S]*3\.5/,
  )
  const order = await page
    .locator('.up-ask')
    .evaluateAll((all) => all.map((e) => e.dataset.ask.split('\n')[0]))
  for (const kind of order) await page.keyboard.press(kind === 'value' ? '2' : '1')
  assert.equal(await text(page, '.up-decisions h3'), 'All decisions are made')
  assert.equal(await text(page, '#up-take'), 'Take 308 changes')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'up-take')

  // A tick is fast, a group opens to its changes, and one change can stay out.
  const wait = await page.evaluate(async () => {
    const start = performance.now()
    document.querySelector('[data-group=renamed] .up-head input').click()
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
    return performance.now() - start
  })
  assert.ok(wait < 400, 'A tick took ' + Math.round(wait) + ' ms')
  assert.equal(await text(page, '#up-take'), 'Take 269 changes')
  await page.click('[data-group=renamed] .up-head input')
  await page.click('[data-group=moved] .up-open')
  assert.equal(await page.locator('[data-group=moved] li').count(), 25)
  await page.locator('[data-group=moved] li input').first().click()
  assert.equal(await text(page, '#up-take'), 'Take 307 changes')
  await page.click('[data-group="value:maturity"] .up-open')
  await page.click('[data-group="value:maturity"] .up-more')
  assert.equal(await page.locator('[data-group="value:maturity"] li').count(), 199)

  // A name goes to its place on the map, and the list stays. A part of the map filters the list.
  await page.locator('[data-group=moved] li .up-name').nth(1).click()
  assert.equal(await page.locator('.up-within').count(), 0)
  await page.evaluate(() => window.atlasApp.update['view'].open('5'))
  await page.waitForSelector('.up-within')
  assert.match(await text(page, '.up-within'), /Only the changes in Payments/)
  assert.ok((await page.locator('[data-group="value:maturity"] li').count()) < 40)
  await page.click('.up-within button')

  // Take it. The own changes are still here, and each step has a way back.
  await page.click('#up-take')
  await page.waitForSelector('#update pre')
  const mail = await text(page, 'pre')
  assert.match(
    mail,
    /^Bank, update of .+\nFrom: december\.json, values of \d+ \w+ \d{4}\n30 new, 14 gone, 39 renamed, 24 moved\. Maturity: 200 changed\./,
  )
  assert.match(mail, /\nCapabilities: 3,074 to 3,090\n/)
  assert.match(mail, /\nNew \(30\)\n- /)
  await page.keyboard.press('Escape')
  assert.equal(await total(page), 3090)
  assert.equal(await maturity(page, '1.1.1.1'), 5)
  assert.equal(await maturity(page, rated[0][0]), rated[0][2])
  assert.equal(await maturity(page, rated[1][0]), rated[1][2])
  assert.equal(await maturity(page, removed[0][0]), 5)
  const after = await page.evaluate(async (id) => {
    const { work } = window.atlasApp
    return {
      name: work.atlas.full.find(id).name,
      mine: !!work.atlas.full.find('mine'),
      before: work.model.baseline.roots.length,
      nested: 'baseline' in work.model.baseline,
      versions: (await work.versions()).map((v) => [v.why, v.count]),
      undo: work.undoes,
    }
  }, renamed[0][0])
  assert.deepEqual(after, {
    name: 'My own name',
    mine: true,
    before: 12,
    nested: false,
    versions: [
      ['update', 3090],
      ['import', 3088],
      ['update', 3074],
      ['import', 3073],
    ],
    undo: 'Update from december.json',
  })

  // The same file again has nothing new, also after the page opens again. A closed review can go on.
  await page.evaluate(() => window.atlasApp.work.flush())
  await page.reload()
  await page.waitForFunction(() => window.atlasApp?.work.card)
  // With "Open a newer file of this model", there is no second question.
  await file(page, json('december.json', december))
  await review(page)
  assert.equal(await text(page, '.up-lead'), 'Nothing new in december.json')
  assert.equal(await page.locator('#up-take').isDisabled(), true)
  assert.deepEqual(await page.locator('.up-group .up-open').allTextContents(), ['Your own changes5'])
  await page.click('.up-close')
  await page.click('#own-open')
  assert.equal(await page.locator('.up-way').first().getAttribute('data-way'), 'go-on')
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.atlasApp.work.undo())
  assert.equal(await total(page), 3090)
  await page.close()

  // A file in another unit, without one domain: two questions, and never a wrong total without a word.
  const small = await open()
  await create(small, november)
  const euro = ({ spend, children, ...n }) => ({
    ...n,
    ...(spend !== undefined && { spend: Math.round(spend * 1e6) }),
    ...(children && { children: children.map(euro) }),
  })
  const other = { ...december, roots: december.roots.filter((r) => r.id !== '5').map(euro) }
  await file(small, json('euro.json', other))
  await review(small)
  const spend = async () =>
    Number((await small.locator('[data-total=spend] td').nth(1).textContent()).replaceAll(',', ''))
  assert.match(await text(small, '.up-lead'), /2 decisions for you/)
  assert.ok((await spend()) < 1500)
  await small.locator('.up-pick', { hasText: 'Divide by 1,000,000' }).click()
  assert.match(await text(small, '.up-answers'), /Yearly spend is divided by 1,000,000/)
  await small.waitForFunction(() => /1,44\d/.test(document.querySelector('[data-total=spend]').textContent))
  await small.locator('.up-pick', { hasText: 'Remove it' }).click()
  await small.waitForFunction(() => /2,83\d/.test(document.querySelector('[data-total=count]').textContent))
  await small.click('.up-close')

  // Pasted values: a new name for the column, a name with a mistake, and a name that is not in the model.
  await small.click('#own-open')
  await small.click('[data-way=paste]')
  await small.click('#update .solid')
  assert.match(await text(small, '.fault'), /There are no rows yet/)
  await small.fill(
    '#up-rows',
    'Capability\tRating\nMarket research analysis\t1.5\nMarket research improvment\t2\nNo such thing\t4',
  )
  await small.click('#update .solid')
  await review(small)
  assert.equal(await text(small, '.up-lead'), '1 changed value and 1 decision for you in the pasted rows')
  assert.equal(
    await small.locator('.up-columns select').evaluate((s) => s.selectedOptions[0].text),
    'Maturity',
  )
  await small.locator('.up-pick').first().click()
  await small.fill('.up-unknown input', 'market research measurement')
  await small.locator('.up-hits button').first().click()
  assert.equal(await text(small, '#up-take'), 'Take 3 changes')
  await small.click('#up-take')
  await small.waitForSelector('#update pre')
  await small.keyboard.press('Escape')
  assert.equal(await total(small), 3073)
  assert.deepEqual(
    [await maturity(small, '1.1.1.1'), await maturity(small, '1.1.1.5'), await maturity(small, '1.1.1.4')],
    [1.5, 2, 4],
  )

  // A dropped file with another model is a new model first.
  const drop = (name, content) =>
    small.evaluate(
      ([name, content]) => {
        const dataTransfer = new DataTransfer()
        dataTransfer.items.add(new File([content], name))
        document.body.dispatchEvent(
          new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }),
        )
      },
      [name, content],
    )
  await drop(
    'city.csv',
    'Domain,Capability\nStreets,Street lights\nStreets,Snow clearing\nWater,Water supply\n',
  )
  await small.waitForSelector('.up-way.first')
  assert.equal(await small.locator('.up-way.first').getAttribute('data-way'), 'new')
  await drop('broken.json', '{"roots": [')
  await small.waitForSelector('#update .fault')
  assert.match(await text(small, 'h2'), /Atlas cannot read broken\.json/)
  assert.match(await text(small, '.up-choose'), /Bank is as it was/)
  await small.keyboard.press('Escape')
  await small.close()

  // Month after month with a small model. The version of the file has the rows of the file, and not the open decisions.
  const months = await open()
  const shop = (values, less = []) => ({
    name: 'Shop',
    measures: { x: { label: 'Cost' } },
    roots: ['Sales', 'Risk'].map((name, i) => ({
      id: 'r' + i,
      name,
      children: ['Quotes', 'Orders', 'Limits', 'Audit']
        .map((n, k) => ({
          id: 'c' + i + k,
          name: name + ' ' + n.toLowerCase(),
          x: values['c' + i + k] ?? 1,
        }))
        .filter((c) => !less.includes(c.id)),
    })),
  })
  const update = async (f) => {
    await file(months, f)
    await review(months)
  }
  const counts = () =>
    months.evaluate(async () => (await window.atlasApp.work.versions()).map((v) => v.name + ': ' + v.count))
  await create(months, shop({}))
  await edit(months, [
    { do: 'set', id: 'c00', values: { x: 7 } },
    { do: 'set', id: 'c13', values: { x: 7 } },
  ])
  const second = shop({ c00: 2, c01: 3 }, ['c13'])
  await update(json('second.json', second))
  assert.equal(await text(months, '.up-lead'), '1 changed value and 2 decisions for you in second.json')
  await months.click('#up-take')
  await months.waitForSelector('#update pre')
  await months.keyboard.press('Escape')
  assert.deepEqual((await counts()).slice(0, 2), ['second.json: 10', 'second.json, as it came: 9'])
  await update(json('second.json', second))
  assert.equal(await text(months, '.up-lead'), '2 decisions for you in second.json')

  // The model remembers from when its values are. A newer date is a reason to take a file without a change.
  const from = months.locator('#update .as-of input')
  const now = await from.inputValue()
  assert.equal(now, await months.evaluate(() => new Date().toLocaleDateString('sv')))
  assert.equal(await months.evaluate(() => window.atlasApp.work.model.asOf), now)
  await from.fill('2020-02-29')
  assert.equal(await text(months, '#up-take'), 'Take the new date')
  await from.fill(now)

  // Only "Your change" is also an answer. The next file does not ask the same again.
  const mine = months.locator('.up-pick', { hasText: /Your change|Keep/ })
  assert.equal(await text(months, '#up-take'), 'Nothing to take')
  for (const i of [0, 1]) await mine.nth(i).click()
  assert.equal(await text(months, '#up-take'), 'Keep my choices')
  await months.click('#up-take')
  await months.waitForFunction(() =>
    /kept your choices/.test(document.querySelector('#update h2').textContent),
  )
  await months.keyboard.press('Escape')
  assert.deepEqual((await counts()).slice(0, 2), ['second.json, as it came: 9', 'second.json: 10'])
  await update(json('third.json', shop({ c00: 2, c01: 4 }, ['c13'])))
  assert.equal(await text(months, '.up-lead'), '1 changed value in third.json')

  // Escape closes the review, and not the decisions. The same file goes on with them, and another file does not.
  const focus = () => months.evaluate(() => document.activeElement.id)
  const fourth = shop({ c00: 3, c01: 5, c02: 6 }, ['c13'])
  await months.click('.up-close')
  await update(json('fourth.json', fourth))
  assert.equal(await text(months, '.up-lead'), '2 changed values and 1 decision for you in fourth.json')
  await months.locator('.up-pick', { hasText: 'The file' }).click()
  await months.click('[data-group="value:x"] .up-open')
  await months.locator('[data-group="value:x"] li input').first().click()
  assert.equal(await text(months, '#up-take'), 'Take 2 changes')
  await months.keyboard.press('Escape')
  await months.waitForSelector('#update:not([open])', { state: 'attached' })
  assert.match(await months.locator('#toast').textContent(), /Atlas keeps your decisions/)
  assert.equal(await focus(), 'own-open')
  await file(months, json('fourth (1).json', fourth))
  assert.equal(await months.locator('.up-way.first').getAttribute('data-way'), 'go-on')
  await months.click('.up-way.first')
  await review(months)
  assert.equal(await text(months, '#up-take'), 'Take 2 changes')
  await months.keyboard.press('Escape')
  await dropped(months, 'fifth.json', shop({ c00: 4 }, ['c13']))
  assert.equal(await months.locator('.up-way.first').getAttribute('data-way'), 'file')
  await months.keyboard.press('Escape')

  // When two files come at almost the same time, the last one is the one that the user sees.
  const rows = 'Capability,Cost\nSales quotes,4\nSales orders,4\n'
  await months.evaluate(
    ([large, rows]) => {
      for (const [name, content] of [
        ['old.json', large],
        ['new.csv', rows],
      ]) {
        const dataTransfer = new DataTransfer()
        dataTransfer.items.add(new File([content], name))
        document.body.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true }))
      }
    },
    [JSON.stringify(december), rows],
  )
  await months.waitForSelector('#update .up-way.first')
  await months.waitForTimeout(2500)
  assert.equal(await text(months, 'h2'), 'new.csv')
  await months.keyboard.press('Escape')

  // A table in another unit is one question, and the answer stays for the next month. The user can read a column in
  // another way, and nothing goes by itself when a row has no name.
  const table = (times, first, audit) =>
    [
      ['ID', 'Name', 'Parent ID', 'Cost', 'Remark'],
      ...shop({}).roots.flatMap((r, i) => [
        [r.id, r.name, '', '', ''],
        ...r.children.map((c, k) => [
          ...[c.id, c.id === 'c13' ? audit : c.name, r.id],
          ...[(i + k ? k + 2 : first) * times, 'R' + k],
        ]),
      ]),
    ].join('\n')
  const csv = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
  const costs = { c00: 2, c01: 3, c02: 4, c03: 5, c10: 2, c11: 3, c12: 4, c13: 5 }
  await create(months, shop(costs))
  await update(csv('january.csv', table(1000, 2, 'Risk audit')))
  assert.match(await text(months, '.up-ask'), /Cost/)
  await months.locator('.up-pick', { hasText: 'Divide by 1,000' }).click()
  await months.click('.up-reading summary')
  assert.equal(await months.locator('.up-fields select').count(), 5)
  await months.locator('.up-fields label', { hasText: 'Remark' }).locator('select').selectOption('skip')
  await months.waitForFunction(() => !/Remark, a new/.test(document.querySelector('.up-list').textContent))
  assert.match(await text(months, '.up-answers'), /Cost is divided by 1,000/)
  // No change comes in, and the next month still knows the unit and the column.
  assert.equal(await text(months, '#up-take'), 'Keep my choices')
  await months.click('#up-take')
  await months.waitForFunction(() =>
    /kept your choices/.test(document.querySelector('#update h2').textContent),
  )
  await months.keyboard.press('Escape')
  const cost = () => months.evaluate(() => window.atlasApp.work.atlas.full.find('c03').data.x)
  assert.equal(await cost(), 5)
  await update(csv('february.csv', table(1000, 9, '')))
  assert.equal(await text(months, '.up-lead'), '1 changed value in february.csv')
  assert.match(await text(months, '.up-answers'), /Cost is divided by 1,000, as for january\.csv/)
  await months.keyboard.press('Escape')

  // A part of the model in another currency and on another scale: two questions, and the keyboard answers them. The
  // units are true after each answer, also for the values that the file does not have.
  const water = (scale, unit, domains, value, grade, more = []) =>
    [
      `Domain;Capability;Maturity (1-${scale});Cost (${unit} m)`,
      ...Array.from({ length: 24 }, (_, i) => [`Area ${i % 4}`, `Part ${i}`, grade(i), value(i)])
        .filter((_, i) => i % 4 < domains)
        .map((r) => r.join(';')),
      ...more,
    ].join('\n')
  const [cost0, grade0] = [(i) => i / 4 + 1, (i) => 1 + (i % 5)]
  const crowns = (i) => Math.round(cost0(i) * 746) / 100
  const first = withIds(fromTable(parseTable(water(5, 'EUR', 4, cost0, grade0))))
  await create(months, { ...first, name: 'Water' })
  await edit(months, [
    { do: 'add', capability: { id: 'own', name: 'Own', Maturity: 4 }, parent: first.roots[3].id },
  ])
  const state = () =>
    months.evaluate(() => {
      const { measures, roots } = window.atlasApp.work.model
      const all = roots.flatMap((r) => r.children)
      const of = (name) => all.find((n) => n.name === name) ?? {}
      return {
        units: [measures.Maturity.domain[1], measures.Cost.unit],
        own: of('Own').Maturity,
        part3: [of('Part 3').Maturity, of('Part 3').Cost],
        part4: [of('Part 4').Maturity, of('Part 4').Cost],
        fresh: [of('Fresh').Maturity, of('Fresh').Cost],
        cost: Math.round(all.reduce((a, n) => a + (n.Cost ?? 0), 0) * 100) / 100,
      }
    })
  const start = await state()
  assert.deepEqual(start.units, [5, 'EUR m'])
  await update(
    csv(
      'part.csv',
      water(10, 'DKK', 2, crowns, (i) => 2 * grade0(i)),
    ),
  )
  assert.equal(await text(months, '.up-lead'), '2 decisions for you in part.csv')
  assert.match(
    await text(months, '.up-ask'),
    /Maturity has the scale 1 to 10 in the file, and 1 to 5 in the model\.Part 0 has 1 in the model, and 2 in/,
  )
  await months.keyboard.press('1')
  assert.match(await text(months, '.up-ask'), /Cost is in DKK m in the file, and in EUR m in the model/)
  const rate = months.locator('.up-rate input')
  assert.equal(await rate.inputValue(), '7.46')
  await rate.fill('')
  await rate.press('Enter')
  assert.equal(await rate.getAttribute('aria-invalid'), 'true')
  await rate.pressSequentially('7,46')
  assert.match(await text(months, '.up-pick'), /Part 0: 7\.46 DKK m becomes 1 EUR m/)
  await rate.press('Enter')
  assert.equal(await text(months, '.up-lead'), 'Nothing new in part.csv')
  assert.match(
    await text(months, '.up-answers'),
    /Maturity is divided by 2, from the scale 1 to 10 to the scale 1 to 5\..*Cost is divided by 7\.46, from DKK m to EUR m\./,
  )
  await months.click('#up-take')
  await months.waitForFunction(() =>
    /kept your choices/.test(document.querySelector('#update h2').textContent),
  )
  await months.keyboard.press('Escape')
  assert.deepEqual(await state(), start)

  // The next month knows both answers. The user can still take the other one: the full model gets the unit.
  const later = water(10, 'DKK', 2, crowns, (i) => (i === 4 ? 6 : 2 * grade0(i)), ['Area 0;Fresh;8;14.92'])
  await update(csv('later.csv', later))
  assert.equal(await text(months, '.up-lead'), '1 new and 1 changed value in later.csv')
  assert.match(await text(months, '.up-answers'), /as for part\.csv\..*as for part\.csv\./)
  await months.locator('.up-answers li', { hasText: 'Cost' }).locator('button').click()
  assert.match(await text(months, '.up-ask'), /18 other values|12 other values/)
  await months.keyboard.press('3')
  assert.match(await text(months, '.up-answers'), /Cost is in DKK m now, in the full model/)
  await months.waitForFunction(() =>
    /EUR m.*DKK m.*another unit/.test(document.querySelector('[data-total=Cost]').textContent),
  )
  await months.click('#up-take')
  assert.match(await text(months, 'pre'), /Cost: [\d,.]+ EUR m, now [\d,.]+ DKK m/)
  await months.keyboard.press('Escape')
  const crown = await state()
  assert.deepEqual(
    [crown.units, crown.own, crown.part4, crown.fresh],
    [[5, 'DKK m'], 4, [3, 14.92], [4, 14.92]],
  )
  assert.deepEqual(crown.part3, [start.part3[0], 13.055])
  assert.ok(Math.abs(crown.cost - start.cost * 7.46 - 14.92) < 0.1, crown.cost + ' DKK m')

  // An empty cell keeps the owner. The page tells it when the group above gets another one, or when the capability moves
  // to another group, and one tick gives them the owner of the group.
  const owned = (lists) => ({
    ...shop({}),
    sets: {
      owners: {
        label: 'Owners',
        role: 'units',
        items: Object.entries(lists).map(([name, capabilities]) => ({ name, capabilities })),
      },
    },
  })
  await create(months, owned({ Ann: ['r0', 'c00', 'c01'], Bo: ['r1', 'c10', 'c12'] }))
  const next = applyEdits(owned({ Cy: ['r0', 'c01'], Bo: ['r1'] }), [
    { do: 'move', id: 'c12', parent: 'r0' },
  ])
  await update(json('owners.json', next))
  assert.deepEqual((await months.locator('.up-group .up-open').allTextContents()).slice(-2), [
    'Owners, not the same as their group any more2',
    'Owners, empty in the file1',
  ])
  assert.match(await text(months, '.up-list'), /2 of them had the same owner as the group above/)
  const behind = months.locator('.up-group[data-group^=above]')
  await behind.locator('.up-open').click()
  assert.deepEqual(await behind.locator('li .up-step').allTextContents(), ['AnnCy', 'BoCy'])
  await behind.locator('.up-head input').check()
  await months.click('#up-take')
  await months.waitForSelector('#update pre')
  await months.keyboard.press('Escape')
  assert.deepEqual(
    await months.evaluate(() =>
      [...window.atlasApp.work.atlas.full.sets.get('owners').items].map(
        (x) => x.name + ': ' + x.nodes.map((n) => n.id).join(' '),
      ),
    ),
    ['Bo: c10 c11 c13', 'Cy: c00 c01 c02 c03 c12'],
  )

  // A model that never had a file does not talk about one.
  await months.evaluate(
    (m) => window.atlasApp.work.create(m, { origin: { kind: 'empty', at: 1 } }),
    shop({}),
  )
  await update(json('second.json', second))
  assert.match(await text(months, '.up-list'), /with the model and with its first version of \d+ \w+ \d+\./)
  await months.close()

  // A group and its parts have new names. That is one question. While an old group stays beside a new one, the
  // review says how much counts two times.
  const names = await open()
  const parts = (group, count, spend) =>
    [
      'planning',
      'records',
      'reporting',
      'approval',
      'control',
      'archive',
      'support',
      'audit',
      'follow-up',
      'data',
    ]
      .slice(0, count)
      .map((w, i) => [group + ' ' + w, spend + i, 1 + (i % 5)])
  const money = (fees, sales) =>
    fromTable(
      [
        ...parts(fees, 4, 100).map((r) => ['Invoicing', fees, ...r]),
        ...[...'ABCD'].map((n, i) => ['Invoicing', 'Letters', 'Letter ' + n, 50 + i, 3]),
        ...sales.map((r) => ['Sales', ...r]),
        ...[...'ABCDEFGHIJKLMNOP'].map((n, i) => ['Safety', 'Rules', 'Rule ' + n, 20 + i, 2]),
      ].map(([l1, l2, l3, spend, maturity]) => ({
        L1: l1,
        L2: l2,
        L3: l3,
        Cost: spend,
        Maturity: maturity,
      })),
      { name: 'Ships' },
    )
  const old = parts('Offers', 10, 7).map((r) => ['Offers', ...r])
  const fresh = 'Ask Win Lose Call Meet Plan Send Sign'
    .split(' ')
    .map((n, i) => ['Deals', n + ' a client', 4, 1 + i])
  const ships = withIds(money('Demurrage', old))
  await create(names, ships)
  const newer = json('newer.json', money('Late return fees', fresh))
  await file(names, newer)
  await names.click('.up-way.first')
  await review(names)
  const asked = names.locator('.up-question')
  assert.deepEqual((await asked.locator('.up-asked p').allTextContents()).sort(), [
    'Is Late return fees in the file the same as Demurrage?',
    'Offers is not in the file, with all that is in it.',
  ])
  const fees = asked.filter({ hasText: 'Late return fees' })
  assert.match(await fees.textContent(), /apart from the name of the group: 4 of 4/)
  assert.match(await fees.textContent(), /Yes, the sameIt has a new name, and 4 parts too/)
  const twice = names.locator('.up-twice')
  await names.waitForFunction(() => document.querySelector('.up-twice').textContent)
  assert.equal(
    await twice.textContent(),
    'Offers is not in the file and stays, and Deals comes in beside it. If they are the same, up to 32 of Cost counts two times.',
  )
  await fees.locator('.up-pick').first().click()
  assert.equal(await names.locator('.up-question').count(), 1)
  await asked.locator('.up-pick').nth(1).click()
  await names.waitForFunction(() => !document.querySelector('.up-twice').textContent)
  assert.equal(await twice.isVisible(), false)
  await names.click('#up-take')
  await names.waitForSelector('#update pre')
  assert.deepEqual(
    await names.evaluate(() => {
      const { full } = window.atlasApp.work.atlas
      const cost = [...full.measures.values()].find((m) => m.role === 'cost')
      return [
        full.find('demurrage').name,
        full.find('demurrage-records').name,
        full.number(cost, full.find('sales')),
      ]
    }),
    ['Late return fees', 'Late return fees records', 32],
  )
  await names.close()

  // The copy of another person. What it does not have is gone, and the answer tells if the user took it.
  const phone = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const both = {
    name: 'Two',
    roots: [
      { id: 'a', name: 'A', children: [{ id: 'b', name: 'B' }] },
      { id: 'c', name: 'C' },
      { id: 'e', name: 'E' },
    ],
  }
  await create(phone, both)
  await edit(phone, [{ do: 'set', id: 'a', values: { name: 'Mine' } }])
  const theirs = {
    name: 'Two',
    roots: [
      {
        id: 'a',
        name: 'Theirs',
        children: [
          { id: 'b', name: 'B' },
          { id: 'd', name: 'D' },
        ],
      },
      { id: 'e', name: 'E' },
    ],
  }
  const merge = () =>
    phone.evaluate(
      ([theirs, base]) => {
        window.answer = 'open'
        void window.atlasApp.update
          .review(theirs, { origin: 'Copy of Anna', base })
          .then((x) => (window.answer = x))
      },
      [theirs, both],
    )
  await merge()
  await review(phone)
  assert.equal(await text(phone, '.up-lead'), '1 new, 1 gone and 1 decision for you in Copy of Anna')
  assert.match(await text(phone, '.up-picks'), /Your changeMine.*The other copyTheirs/)
  assert.equal(
    await phone.evaluate(() => document.querySelector('.up-list').scrollWidth <= innerWidth),
    true,
  )
  await phone.click('.up-swap')
  assert.equal(await phone.locator('.up-map').isVisible(), true)
  await phone.click('.up-close')
  // The browser tells a moment later that the dialog is closed.
  await phone.waitForFunction(() => window.answer !== 'open')
  assert.equal(await phone.evaluate(() => window.answer), false)
  await merge()
  await review(phone)
  await phone.click('#up-take')
  await phone.waitForSelector('#update pre')
  assert.equal(await phone.evaluate(() => window.answer), true)
  assert.deepEqual(await phone.evaluate(() => window.atlasApp.work.atlas.full.nodes.map((n) => n.name)), [
    'Mine',
    'B',
    'D',
    'E',
  ])
  assert.equal(await phone.evaluate(() => 'lastFile' in window.atlasApp.work.model), false)

  assert.deepEqual(errors, [])
  console.log('The review of an update works')
} finally {
  await b?.close()
  server.kill()
}
