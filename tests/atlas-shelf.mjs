import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { createAtlas, modelCount } from '../dist/capviz.js'

// The home of the models: the page with all models, a new model, the versions, the file and the backup.
// Two pages in one context are two tabs, and two contexts are two computers.
const server = spawn(process.execPath, ['tools/serve.mjs'], {
  windowsHide: true,
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const folder = '.tmp/atlas-shelf/'
rmSync(folder, { recursive: true, force: true })
mkdirSync(folder, { recursive: true })
let b
try {
  const base =
    String((await once(server.stdout, 'data'))[0])
      .trim()
      .split(' ')[1] + 'atlas/'
  b = await browser()
  const errors = []
  /** A browser on one computer. The files are in its own private folder, because a test has no window to choose one. */
  const computer = async (options = {}, script) => {
    const c = await b.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
      ...options,
    })
    await c.addInitScript(() => {
      const file = async (name, create) =>
        (await navigator.storage.getDirectory()).getFileHandle(name, { create })
      window.showSaveFilePicker = (o) => file(window.fileName ?? o.suggestedName, true)
      window.showOpenFilePicker = async () => [await file(window.fileName)]
    })
    if (script) await c.addInitScript(script)
    return c
  }
  const open = async (context, address = '') => {
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(String(e.stack)))
    await page.goto(base + address)
    await ready(page)
    return page
  }
  const ready = (page) => page.waitForFunction(() => window.atlasApp?.view().scene)
  const saved = (page) =>
    page.waitForFunction(() => {
      const { work } = window.atlasApp
      return work.state === 'saved' && work.card
    })
  const rename = (page, id, name) =>
    page.evaluate(
      ([id, name]) => window.atlasApp.work.edit([{ do: 'set', id, values: { name } }], 'Rename ' + name),
      [id, name],
    )
  const nameOf = (page, id) => page.evaluate((id) => window.atlasApp.work.atlas.find(id)?.name, id)
  const named = (page, id, name) =>
    page.waitForFunction(([id, name]) => window.atlasApp.work.atlas.find(id)?.name === name, [id, name])
  /** The same as `waitForFunction`, for a function that needs time. A promise is always true there. */
  const until = async (page, does, arg) => {
    for (const end = Date.now() + 10_000; ; ) {
      const answer = await page.evaluate(does, arg)
      if (answer) return answer
      if (Date.now() > end) throw new Error('This did not become true: ' + does + JSON.stringify(arg))
      await page.waitForTimeout(100)
    }
  }
  const versions = (page) =>
    page.evaluate(async () => (await window.atlasApp.work.versions()).map((v) => v.name))
  const state = (page) => page.locator('#model-state').innerText()
  const stays = (page, words) =>
    page.waitForFunction((words) => document.querySelector('#model-state').textContent === words, words)
  const shows = (page, text) => page.waitForSelector('text=' + text)
  const shelf = async (page) => {
    await page.click('#shelf-open')
    await page.waitForSelector('#shelf[open] .sh-head')
  }
  const menu = async (page, name, item) => {
    await page.click('[aria-label="More for ' + name + '"]')
    await page.click('.sh-menu >> text=' + item)
  }

  // 1. The first visit, and three ways to start -----------------------------------------------------
  const one = await computer()
  const page = await open(one, '?theme=light')
  await shelf(page)
  await shows(page, 'Make the map of your company')
  assert.equal(await page.locator('.sh-card').count(), 10)
  assert.equal(await page.locator('.sh-safe').innerText(), '')
  // Each picture is a real drawing of the sample.
  await page.waitForFunction(
    () => [...document.querySelectorAll('.sh-card img')].filter((i) => i.naturalWidth).length === 10,
    null,
    { timeout: 30_000 },
  )

  // An example, without two domains and without values.
  await page.click('[data-key="way-example"]')
  await page.selectOption('.st select', 'insurer')
  await page.waitForSelector('.st-domains input')
  const insurer = JSON.parse(readFileSync('models/insurer.json', 'utf8'))
  assert.equal(await page.locator('.st-domains input').count(), insurer.roots.length)
  await page.uncheck('.st-domains label:nth-of-type(1) input')
  await page.uncheck('.st-domains label:nth-of-type(2) input')
  await page.fill('.st-field:last-of-type input', 'Nordic Cover')
  const part = modelCount(createAtlas({ roots: insurer.roots.slice(2) }))
  await page.waitForSelector('.st-says >> text=' + part)
  assert.match(await page.locator('.st-note').first().innerText(), /not the names of your company/)
  await page.click('text=Start with this')
  await page.waitForFunction(() => window.atlasApp.work.name === 'Nordic Cover')
  const made = await page.evaluate(() => ({
    model: window.atlasApp.work.model,
    editing: document.body.classList.contains('editing'),
    own: !!window.atlasApp.work.card,
  }))
  assert.ok(made.editing && made.own)
  assert.deepEqual(
    Object.keys(made.model).sort(),
    ['name', 'roots'],
    'names only: no values, no owners, no links, no earlier version',
  )
  assert.deepEqual(
    made.model.roots.map((r) => r.name),
    insurer.roots.slice(2).map((r) => r.name),
  )

  // With the example values, no link and no set points to a domain that is gone.
  await shelf(page)
  await page.click('text=Start a new model')
  await page.waitForSelector('.st-domains input')
  await page.click('.st-all >> text=None')
  await shows(page, 'Select one domain or more.')
  assert.ok(await page.locator('.st-go button').isDisabled())
  await page.check('.st-domains label:nth-of-type(3) input')
  await page.click('text=The names and the example values')
  await page.waitForFunction(() => !document.querySelector('.st-go button').disabled)
  await page.click('text=Start with this')
  await page.waitForFunction(() => window.atlasApp.work.model.roots.length === 1)
  const issues = await page.evaluate(() =>
    window.atlasApp.work.atlas.issues.filter((i) => /unknown/.test(i.code)),
  )
  assert.deepEqual(issues, [])
  assert.ok(await page.evaluate(() => window.atlasApp.work.atlas.measures.size))

  // A list, with the levels from the spaces, from tabs, from numbers and from columns.
  const lists = await page.evaluate(async () => {
    const { readList } = await import('/atlas/start.js')
    const tree = (list) => list.map((c) => (c.children ? { [c.name]: tree(c.children) } : c.name))
    const read = (text) => {
      const l = readList(text, 'Mine')
      return l && { tree: tree(l.model.roots), notes: l.notes.length }
    }
    return {
      none: read('  \n\n '),
      spaces: read('Sales\n   Pricing\n   Quotes, orders and offers\n      Discounts\nOperations'),
      tabs: read('Sales\n\tPricing\n\t\tDiscounts\n\tQuotes'),
      bullets: read('- Sales\n  - Pricing\n  * Quotes\n- Operations'),
      codes: read('1 Sales\n1.1 Pricing\n1.1.1 Discounts\n1.2 Quotes\n2 Operations\n2.1 5G rollout'),
      outline: read('1.0 Sales\n1.1 Pricing\n2.0 Operations'),
      rows: read('Domain\tCapability\tMaturity\nSales\tPricing\t3\n\tQuotes\t2\nOperations\tPlanning\t4'),
      csv: read('Domain;Capability\nSales;Pricing\nSales;Quotes'),
      flat: read('Pricing\nPlanning\nPlanning'),
      odd: read('    Sales\n        Pricing\n      Quotes\n    Operations'),
    }
  })
  assert.equal(lists.none, null)
  const four = [{ Sales: [{ Pricing: ['Discounts'] }, 'Quotes'] }]
  assert.deepEqual(lists.spaces.tree, [
    { Sales: ['Pricing', { 'Quotes, orders and offers': ['Discounts'] }] },
    'Operations',
  ])
  assert.deepEqual(lists.tabs.tree, four)
  assert.deepEqual(lists.bullets.tree, [{ Sales: ['Pricing', 'Quotes'] }, 'Operations'])
  assert.deepEqual(lists.codes.tree, [...four, { Operations: ['5G rollout'] }])
  assert.deepEqual(lists.outline.tree, [{ Sales: ['Pricing'] }, 'Operations'])
  assert.deepEqual(lists.rows.tree, [{ Sales: ['Pricing', 'Quotes'] }, { Operations: ['Planning'] }])
  assert.deepEqual(lists.csv.tree, [{ Sales: ['Pricing', 'Quotes'] }])
  assert.deepEqual([lists.flat.tree, lists.flat.notes], [['Pricing', 'Planning', 'Planning'], 1])
  assert.deepEqual(lists.odd.tree, [{ Sales: ['Pricing', 'Quotes'] }, 'Operations'])

  // By hand: Tab makes a level, and the map beside the list follows.
  await shelf(page)
  await page.click('text=Start a new model')
  await page.click('[data-way="list"]')
  await page.click('.st textarea')
  await page.keyboard.type('Sales\n')
  await page.keyboard.press('Tab')
  await page.keyboard.type('Pricing')
  await shows(page, '1 capability in 1 domain')
  assert.equal(await page.inputValue('.st textarea'), 'Sales\n  Pricing')
  await page.click('text=Start with this')
  await page.waitForFunction(() => window.atlasApp.work.atlas.full.total === 2)

  // Empty: one domain, and the editor is open.
  await shelf(page)
  await page.click('text=Start a new model')
  await page.click('[data-way="empty"]')
  await page.fill('.st-field:nth-of-type(1) input', 'Customers')
  await page.fill('.st-field:nth-of-type(2) input', 'Harbour')
  await page.click('text=Start with this')
  await page.waitForFunction(() => window.atlasApp.work.name === 'Harbour')
  assert.equal(await page.evaluate(() => window.atlasApp.work.atlas.nodes[0].name), 'Customers')
  await saved(page)

  // 2. The page with all models ---------------------------------------------------------------------
  // The keyboard goes from model to model. The Tab key has one stop for the own models, and one for the samples.
  await shelf(page)
  assert.equal(await page.locator('.sh-mine .sh-card').count(), 4)
  assert.match(
    await page.locator('.sh-mine .sh-card').first().innerText(),
    /Harbour\s+1 capability\s+Open now\. Changed today \d\d:\d\d\s+Started empty/,
  )
  const focus = () => page.evaluate(() => document.activeElement.textContent)
  assert.equal(await focus(), 'Harbour')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  assert.equal(await focus(), 'My insurer')
  await page.keyboard.press('ArrowDown')
  assert.match(await focus(), /Online retailer|Insurer|Manufacturer/)
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Home')
  assert.equal(await focus(), 'Harbour')
  assert.equal(await page.locator('.sh-mine .sh-card [tabindex="0"]').count(), 2)
  assert.equal(await page.locator('.small .sh-card [tabindex="0"]').count(), 1)

  // Rename, copy, the bin, its undo, and the bin after a reload.
  await menu(page, 'Nordic Cover', 'Rename')
  await page.keyboard.type('Nordic Cover 2027')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.sh-open >> text=Nordic Cover 2027')
  assert.match(await focus(), /Nordic Cover 2027/)
  await page.click('.sh-said >> text=Undo')
  await page.waitForSelector('.sh-open >> text="Nordic Cover"')
  await menu(page, 'Nordic Cover', 'Make a copy')
  await page.waitForSelector('.sh-open >> text="Nordic Cover, copy"')
  await menu(page, 'Harbour', 'Put in the bin')
  await page.waitForSelector('.sh-said >> text=Harbour is in the bin')
  // The open model went away, so another one is on the screen.
  assert.notEqual(await page.evaluate(() => window.atlasApp.work.name), 'Harbour')
  await page.click('.sh-said >> text=Undo')
  await page.waitForFunction(() => window.atlasApp.work.name === 'Harbour')
  await menu(page, 'Harbour', 'Put in the bin')
  await page.waitForSelector('.sh-bin >> text=Bin (1)')
  await page.keyboard.press('Escape')
  await page.reload()
  await ready(page)
  await shelf(page)
  await page.click('.sh-bin summary')
  assert.match(
    await page.locator('.sh-bin li').innerText(),
    /Harbour\s+1 capability\. It goes away in 30 days/,
  )
  await page.click('text=Take it back')
  await page.waitForSelector('.sh-mine >> text=Harbour')
  await page.keyboard.press('Escape')

  // 3. Come back: the last model with its last view, and a link always wins --------------------------
  await shelf(page)
  await page.click('.sh-open[data-model^="m-"] >> text=My insurer')
  await page.waitForFunction(() => window.atlasApp.work.name === 'My insurer')
  await page.click('#rail [data-open="territory"]')
  await page.waitForFunction(() => window.atlasApp.view().view.id === 'territory')
  await page.goto(base)
  await ready(page)
  assert.deepEqual(await page.evaluate(() => [window.atlasApp.work.name, window.atlasApp.view().view.id]), [
    'My insurer',
    'territory',
  ])
  await page.goto(base + '?view=map')
  await ready(page)
  assert.equal(await page.evaluate(() => window.atlasApp.work.id), 'retail-bank')
  await page.goto(base + '?model=university')
  await ready(page)
  assert.equal(await page.evaluate(() => window.atlasApp.work.id), 'university')

  // 4. Versions -------------------------------------------------------------------------------------
  await page.goto(base + '?model=retail-bank&view=map')
  await ready(page)
  await page.click('#table-open')
  await page.click('[data-panel="versions"]')
  await shows(page, 'This is a sample.')
  await page.fill('.vs-keep input', 'Board meeting January')
  await page.click('text=Keep this version')
  await page.waitForSelector('.vs-list >> text=Board meeting January')
  await rename(page, 'pricing', 'Price setting')
  await page.evaluate(() =>
    window.atlasApp.work.edit(
      [
        { do: 'move', id: 'pricing', parent: 'accounting' },
        { do: 'add', parent: 'accounting', capability: { id: 'new-one', name: 'New one' } },
      ],
      'Two changes',
    ),
  )
  await shows(page, 'Since “Board meeting January”: 1 new, 1 moved, 1 new name.')
  await page.click('.vs-head >> text=Board meeting January')
  await page.waitForSelector('.vs-lines >> text=Pricing')
  assert.match(await page.locator('.vs-lines').innerText(), /New: New one/)
  // The view draws the difference, also after a reload, and the model itself stays clean.
  await page.click('.vs-does >> text=Compare with now')
  await page.waitForFunction(() => window.atlasApp.view().view.id === 'redline')
  await page.waitForSelector('#line >> text=The views compare your model with “Board meeting January”')
  assert.match(
    await page.evaluate(() =>
      window.atlasApp
        .view()
        .scene.findings.map((f) => f.text)
        .join(' '),
    ),
    /new|added|moved/i,
  )
  const clean = await page.evaluate(
    () => JSON.stringify(window.atlasApp.work.model.baseline ?? null).length,
  )
  await saved(page)
  await page.reload()
  await ready(page)
  await page.waitForSelector('#line >> text=The views compare your model with “Board meeting January”')
  await page.click('#line >> text=Stop comparing')
  await page.waitForSelector('#line', { state: 'hidden' })
  assert.equal(
    await page.evaluate(() => JSON.stringify(window.atlasApp.work.model.baseline ?? null).length),
    clean,
    'the version is not in the model',
  )
  // Look at a version, and come back. The model does not change.
  await page.click('#table-open')
  await page.click('[data-panel="versions"]')
  await page.click('.vs-head >> text=Board meeting January')
  await page.click('.vs-does >> text=Look at it')
  await page.waitForSelector('#line >> text=You look at “Board meeting January”')
  assert.equal(await page.evaluate(() => window.atlasApp.view().atlas.full.find('new-one')), undefined)
  assert.equal(await nameOf(page, 'new-one'), 'New one')
  await page.click('#line >> text=Back to now')
  await page.waitForFunction(() => window.atlasApp.view().atlas.full.find('new-one'))
  // Go back to it. The state before it stays, and there is an undo.
  await page.click('.vs-does >> text=Go back to it')
  await page.waitForFunction(() => !window.atlasApp.work.atlas.find('new-one'))
  assert.ok((await versions(page)).includes('Before I went back to Board meeting January'))
  await page.click('#undo')
  assert.equal(await nameOf(page, 'new-one'), 'New one')
  // Take it as a new model.
  if (!(await page.locator('.vs-does').count()))
    await page.click('.vs-head >> text="Board meeting January"')
  await page.click('.vs-does >> text=Take it as a new model')
  await page.waitForFunction(() => /, Board meeting January$/.test(window.atlasApp.work.name))
  await page.goBack()
  await page.waitForFunction(() => window.atlasApp.work.atlas.find('new-one'))

  // A large change keeps a version first, and the undo does not need it.
  // A state that is a version already does not become one more.
  const number = (await versions(page)).length
  const cut = () =>
    page.evaluate(() => {
      const { work } = window.atlasApp
      work.edit([{ do: 'remove', id: work.atlas.domains[0].id }], 'Remove a domain')
      return work.settled()
    })
  await cut()
  assert.equal((await versions(page)).length, number)
  await page.click('#undo')
  await rename(page, 'pricing', 'Price list')
  await cut()
  assert.ok((await versions(page)).includes('Before: Remove a domain'))

  // Old automatic versions go. Named ones, and one for each day, week and month, stay.
  const kept = await page.evaluate(async () => {
    const { tooMany } = await import('/atlas/store.js')
    const day = 864e5
    const now = new Date(2026, 11, 25, 12).getTime()
    const list = Array.from({ length: 400 * 6 }, (_, i) => ({
      id: 'v' + i,
      at: now - (i * day) / 6,
      why: i % 100 === 99 ? 'named' : 'auto',
    }))
    const gone = new Set(tooMany(list, now))
    const left = list.filter((v) => !gone.has(v.id))
    return {
      named: left.filter((v) => v.why === 'named').length,
      auto: left.filter((v) => v.why === 'auto').length,
      today: left.filter((v) => now - v.at < day).length,
      again: tooMany(left, now).length,
    }
  })
  assert.equal(kept.named, 24)
  assert.deepEqual([kept.today, kept.again], [6, 0])
  assert.ok(kept.auto > 25 && kept.auto < 45, JSON.stringify(kept))

  // Each day of work has a version, from the end of the day.
  const later = await computer()
  const days = await later.newPage()
  days.on('pageerror', (e) => errors.push(String(e.stack)))
  await days.clock.install({ time: new Date('2026-12-21T15:00:00') })
  await days.goto(base + '?view=map')
  await ready(days)
  await rename(days, 'pricing', 'Monday')
  await days.clock.runFor(1000)
  await days.clock.setSystemTime(new Date('2026-12-22T09:00:00'))
  await rename(days, 'pricing', 'Tuesday')
  await days.clock.runFor(1000)
  await days.evaluate(() => window.atlasApp.work.settled())
  const [day] = await days.evaluate(async () => {
    const [v] = (await window.atlasApp.work.versions()).filter((v) => v.why === 'auto')
    const body = await window.atlasApp.work.body(v.id)
    const find = (list) =>
      list.reduce((a, c) => a ?? (c.id === 'pricing' ? c.name : find(c.children ?? [])), null)
    return [{ name: v.name, day: new Date(v.at).getDate(), pricing: find(body.roots) }]
  })
  assert.deepEqual(day, { name: 'End of the day', day: 21, pricing: 'Monday' })
  await later.close()

  // 5. Two tabs -------------------------------------------------------------------------------------
  await saved(page)
  const id = await page.evaluate(() => window.atlasApp.work.id)
  const tab = await open(one, '?model=' + id + '&view=map')
  await rename(page, 'pricing', 'From the first tab')
  await named(tab, 'pricing', 'From the first tab')
  await rename(tab, 'fraud', 'From the second tab')
  await named(page, 'fraud', 'From the second tab')
  assert.equal(await nameOf(page, 'pricing'), 'From the first tab')
  // Both change it at the same moment. No change goes away without a word.
  await Promise.all([rename(page, 'pricing', 'One'), rename(tab, 'pricing', 'Two')])
  const asked = await Promise.race([
    page.waitForSelector('.two[open]').then(() => page),
    tab.waitForSelector('.two[open]').then(() => tab),
  ])
  const quiet = asked === page ? tab : page
  await asked.click('text=Use mine')
  const winner = asked === page ? 'One' : 'Two'
  await named(quiet, 'pricing', winner)
  await named(asked, 'pricing', winner)
  assert.ok((await versions(page)).includes('The state in the other tab'))
  // Each side removes one of two domains. The two do not become a model without a capability.
  const none = await page.evaluate(() => {
    const [a, b] = ['a', 'b'].map((id) => ({ id, name: 'Domain ' + id }))
    return window.atlasApp.work.merge({ roots: [a, b] }, { roots: [a] }, { roots: [b] }).model
  })
  assert.equal(none, null)
  // One tab does not hear the other one in time. It removes a version and learns to read a file, and nothing is lost.
  await saved(tab)
  await tab.evaluate(() => (window.atlasApp.work.hear = async () => {}))
  const gone = await page.evaluate(async () => {
    const { work } = window.atlasApp
    const v = (await work.versions()).at(-1)
    await work.dropVersion(v)
    work.note({ plan: { answers: { cost: 'way' } } })
    await work.flush()
    return v.id
  })
  await rename(tab, 'pricing', 'Without a word')
  await saved(tab)
  await named(page, 'pricing', 'Without a word')
  for (const p of [tab, page])
    assert.deepEqual(
      await p.evaluate(() => {
        const { dropped, plan } = window.atlasApp.work.card
        return [dropped, plan]
      }),
      [[gone], { answers: { cost: 'way' } }],
    )
  await tab.reload()
  await ready(tab)
  // A change just before the page closes is there after a reload.
  await rename(tab, 'pricing', 'In a hurry')
  await tab.reload()
  await ready(tab)
  assert.equal(await nameOf(tab, 'pricing'), 'In a hurry')
  await tab.close()

  // One tab deletes a model for ever, and another tab still shows it. Only a change there makes a new model of it.
  const models = () =>
    page.evaluate(async () => (await window.atlasApp.work.list()).map((c) => [c.id, c.name]))
  const known = await models()
  const fresh = async () => (await models()).filter(([id]) => !known.some(([old]) => old === id))
  for (const way of ['wait', 'close']) {
    const lost = await page.evaluate(async () => {
      const { work } = window.atlasApp
      const { id, name } = await work.copy(work.id)
      return { id, name }
    })
    const late = await open(one, '?view=map&model=' + lost.id)
    await saved(late)
    assert.deepEqual(await fresh(), [[lost.id, lost.name]])
    await page.evaluate((id) => window.atlasApp.work.bin(id, true), lost.id)
    await shelf(page)
    await page.click('.sh-bin summary')
    await page.click('.sh-bin li >> text=Delete')
    await page.click('.sh-bin .risk')
    await page.waitForSelector('.sh-said >> text=is deleted')
    await page.keyboard.press('Escape')
    await shows(late, 'Another tab deleted this model')
    await stays(late, 'Not saved')
    // Another view is no change of the model, so nothing comes back.
    await late.evaluate(() => window.atlasApp.work.memo({ last: 'view=territory' }))
    await late.evaluate(() => window.atlasApp.work.flush())
    assert.deepEqual(await fresh(), [])
    assert.equal(await page.evaluate((id) => window.atlasApp.work.find(id), lost.id), null)
    await rename(late, 'pricing', 'After the deletion')
    if (way === 'wait') {
      await late.waitForFunction((id) => !location.href.includes(id), lost.id)
      await stays(late, 'Saved')
      await late.waitForSelector('text=Another tab deleted this model. It is', { state: 'hidden' })
    }
    await late.reload()
    await ready(late)
    // The first page has the only new model, also when the other page closed too fast.
    await late.evaluate(() => window.atlasApp.work.list())
    const [[id, name], ...more] = await fresh()
    assert.deepEqual([name, more], [lost.name, []])
    assert.notEqual(id, lost.id)
    // The address of a page that closed too fast still names the deleted model. It opens the new one.
    assert.equal(await nameOf(late, 'pricing'), 'After the deletion')
    assert.equal(await late.evaluate(() => window.atlasApp.work.id), id)
    await late.waitForFunction((id) => location.href.includes(id), id)
    await late.goto(base + '?view=map&model=' + id)
    await ready(late)
    assert.equal(await nameOf(late, 'pricing'), 'After the deletion')
    await late.close()
    known.push([id, name])
  }

  // 6. A model in a file, and two computers ---------------------------------------------------------
  const other = await computer()
  /** What OneDrive does: bring the file to the other computer. */
  const carry = async (from, to, name) => {
    const text = await from.evaluate(
      async (name) =>
        (await (await (await navigator.storage.getDirectory()).getFileHandle(name)).getFile()).text(),
      name,
    )
    await put(to, name, text)
    return text
  }
  const put = (page, name, text) =>
    page.evaluate(
      async ([name, text]) => {
        const h = await (await navigator.storage.getDirectory()).getFileHandle(name, { create: true })
        // Atlas can still have the file open for its own write. A sync program waits for that, too.
        const open = async (end = Date.now() + 10_000) => {
          for (;;)
            try {
              return await h.createWritable()
            } catch (error) {
              if (error.name !== 'NoModificationAllowedError' || Date.now() > end) throw error
              await new Promise((done) => setTimeout(done, 50))
            }
        }
        const w = await open()
        await w.write(text)
        await w.close()
      },
      [name, text],
    )
  const look = (page) => page.evaluate(() => void dispatchEvent(new Event('focus')))
  const file = 'shared.capviz.json'
  await page.evaluate((name) => (window.fileName = name), file)
  await named(page, 'pricing', 'In a hurry')
  await saved(page)
  await shelf(page)
  await menu(page, await page.evaluate(() => window.atlasApp.work.name), 'Keep this model in a file')
  await page.waitForSelector('.sh-mine >> text=Lives in the file ' + file)
  await page.keyboard.press('Escape')
  await stays(page, 'Saved in the file')

  const two = await open(other, '?theme=light')
  const text = await carry(page, two, file)
  // Each program that reads CapViz JSON can read the file.
  assert.equal(createAtlas(JSON.parse(text)).find('pricing').name, 'In a hurry')
  await two.evaluate((name) => (window.fileName = name), file)
  await shelf(two)
  await two.click('[data-key="way-file"]')
  await named(two, 'pricing', 'In a hurry')
  assert.equal(await two.evaluate(() => window.atlasApp.work.id), id, 'the same model on both computers')
  assert.ok((await versions(two)).includes('Board meeting January'))
  const inFile = (page, words) =>
    until(
      page,
      async ([name, words]) => {
        const h = await (await navigator.storage.getDirectory()).getFileHandle(name)
        // A file that changes while the browser reads it is an error.
        const text = await (await h.getFile()).text().catch(() => '')
        return text.includes(words)
      },
      [file, words],
    )
  // One side changes it: the other side takes it.
  await rename(two, 'pricing', 'From the second computer')
  await inFile(two, 'From the second computer')
  await carry(two, page, file)
  await look(page)
  await named(page, 'pricing', 'From the second computer')
  await shows(page, 'Another person or computer changed this model: 1 new name.')
  // A version with a name goes along, also without another change.
  await page.evaluate(() => window.atlasApp.work.keep('From computer one'))
  await inFile(page, 'From computer one')
  await carry(page, two, file)
  await look(two)
  await until(two, async () =>
    (await window.atlasApp.work.versions()).some((v) => v.name === 'From computer one'),
  )
  // Both sides change it: nobody loses work, and the user chooses.
  await rename(two, 'fraud', 'Theirs')
  await inFile(two, 'Theirs')
  await page.evaluate(() =>
    window.atlasApp.work.edit([{ do: 'set', id: 'fraud', values: { name: 'Mine' } }], 'Mine'),
  )
  await carry(two, page, file)
  await look(page)
  await page.waitForSelector('.two[open]')
  assert.match(await page.locator('.two').innerText(), /This model changed here and in the file/)
  assert.match(await page.locator('.two').innerText(), /Changes: 1 new name\s+.* is now Mine/)
  await page.click('text=Decide later')
  await page.waitForSelector('#line >> text=This model changed here and in')
  assert.equal(await state(page), 'Two states')
  // Atlas does not write to the file before the user chooses.
  await rename(page, 'pricing', 'Mine too')
  await page.waitForTimeout(1500)
  assert.ok(
    !(
      await page.evaluate(
        async (n) =>
          (await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile()).text(),
        file,
      )
    ).includes('Mine too'),
  )
  await page.click('#line button')
  await page.waitForSelector('.two[open]')
  await page.click('text=Use the one in the file')
  await named(page, 'fraud', 'Theirs')
  const names = await versions(page)
  assert.ok(names.includes('My state, before the file') && names.includes('The state in the file'))
  // Both write in the same second, and the sync program keeps the file of one side. The other side knows that its
  // own write is gone. A better merge puts the two together, and it asks only when both changed the same thing.
  await stays(page, 'Saved in the file')
  await carry(page, two, file)
  await look(two)
  await named(two, 'pricing', await nameOf(page, 'pricing'))
  await two.evaluate(() => {
    // A small merge for the names. The real one is in the library.
    window.atlasApp.work.merge = (base, mine, theirs) => {
      const conflicts = []
      const names = new Map()
      const read = (list, to) => list?.forEach((c) => (to.set(c.id, c.name), read(c.children, to)))
      const [b, t] = [new Map(), new Map()]
      read(base.roots, b)
      read(theirs.roots, t)
      const mix = (c) => {
        const theirs = t.get(c.id)
        if (theirs !== b.get(c.id) && c.name !== b.get(c.id) && c.name !== theirs)
          conflicts.push({ name: b.get(c.id), mine: c.name, theirs })
        else if (c.name === b.get(c.id)) names.set(c.id, theirs)
        const { children, ...rest } = c
        return {
          ...rest,
          name: names.get(c.id) ?? c.name,
          ...(children && { children: children.map(mix) }),
        }
      }
      return { model: { ...mine, roots: mine.roots.map(mix) }, conflicts }
    }
  })
  await rename(page, 'pricing', 'Race of one')
  await rename(two, 'fraud', 'Race of two')
  await inFile(page, 'Race of one')
  await inFile(two, 'Race of two')
  await carry(page, two, file)
  await look(two)
  await named(two, 'pricing', 'Race of one')
  assert.equal(await nameOf(two, 'fraud'), 'Race of two', 'the write that lost is still there')
  await shows(two, 'Atlas put the changes from ' + file + ' into your model: 1 new name')
  await stays(two, 'Saved in the file')
  assert.equal(await two.locator('.two').count(), 0)
  await carry(two, page, file)
  await look(page)
  await named(page, 'fraud', 'Race of two')
  await rename(page, 'pricing', 'Conflict of one')
  await rename(two, 'pricing', 'Conflict of two')
  await rename(two, 'fraud', 'No conflict')
  await inFile(page, 'Conflict of one')
  await inFile(two, 'No conflict')
  await carry(page, two, file)
  await look(two)
  await two.waitForSelector('.two[open]')
  assert.match(
    await two.locator('.two').innerText(),
    /changed 1 thing\. There, your state stays:\s+Race of one: Conflict of two, and not Conflict of one/,
  )
  await two.click('text=Use both together')
  await inFile(two, 'Conflict of two')
  await stays(two, 'Saved in the file')
  assert.equal(await nameOf(two, 'pricing'), 'Conflict of two')
  assert.equal(await nameOf(two, 'fraud'), 'No conflict')
  await carry(two, page, file)
  await look(page)
  await named(page, 'pricing', 'Conflict of two')

  // The page closes just after the write, before Atlas knows that the file has it. That is not another person.
  await page.evaluate(() => {
    const { close } = FileSystemWritableFileStream.prototype
    FileSystemWritableFileStream.prototype.close = async function () {
      await close.call(this)
      await new Promise(() => {})
    }
  })
  await rename(page, 'pricing', 'Just before the end')
  await inFile(page, 'Just before the end')
  await page.reload()
  await ready(page)
  await rename(page, 'pricing', 'After the end')
  await inFile(page, 'After the end')
  assert.equal(await page.locator('.two').count(), 0)

  // After a restart, the file is still the home of the model.
  await saved(page)
  await stays(page, 'Saved in the file')
  await page.reload()
  await ready(page)
  await stays(page, 'Saved in the file')
  // A change that did not reach the file before the page closed gets there later.
  await rename(page, 'pricing', 'Before the reload')
  await page.reload()
  await inFile(page, 'Before the reload')

  // A half file from a sync program: Atlas waits, and does not write over it.
  const whole = await carry(page, two, file)
  await put(page, file, whole.slice(0, whole.length / 2))
  await look(page)
  await page.waitForSelector('#line >> text=Atlas cannot read ' + file)
  await rename(page, 'pricing', 'While it is broken')
  await page.waitForTimeout(1500)
  await put(page, file, whole)
  await look(page)
  await inFile(page, 'While it is broken')
  await page.waitForSelector('#line', { state: 'hidden' })
  // A file from a newer Atlas.
  const next = JSON.parse(whole)
  next.atlas.format = 2
  await put(page, file, JSON.stringify(next))
  await look(page)
  await page.waitForSelector('#line >> text=A newer version of Atlas wrote')
  await rename(page, 'pricing', 'Not for a newer file')
  await page.waitForTimeout(1500)
  assert.equal(
    JSON.parse(await carry(page, two, file)).atlas.format,
    2,
    'Atlas does not write to a file of a newer Atlas',
  )
  // The file is gone.
  await page.evaluate(async (n) => (await navigator.storage.getDirectory()).removeEntry(n), file)
  await look(page)
  await page.waitForSelector('#line >> text=Atlas does not find ' + file)
  await page.click('text=Stop using the file')
  await page.waitForSelector('#line', { state: 'hidden' })
  assert.equal(await state(page), 'Saved')

  // The browser wants a new permission after a restart. The handle of the test tells the same as a real one.
  const asks = await computer({}, () => {
    let may = 'granted'
    window.block = () => (may = 'prompt')
    FileSystemHandle.prototype.queryPermission = async () => (sessionStorage.may ??= may)
    FileSystemHandle.prototype.requestPermission = async () => (sessionStorage.may = 'granted')
  })
  const click = await open(asks, '?view=map')
  await rename(click, 'pricing', 'Day one')
  await saved(click)
  await shelf(click)
  await menu(click, await click.evaluate(() => window.atlasApp.work.name), 'Keep this model in a file')
  await click.waitForSelector('.sh-mine >> text=Lives in the file')
  await click.evaluate(() => (sessionStorage.may = 'prompt'))
  await click.goto(base)
  await ready(click)
  await click.waitForSelector('#line >> text=The browser needs your permission')
  assert.equal(await state(click), 'Not in the file yet')
  await rename(click, 'pricing', 'Day two')
  await click.click('text=Connect the file')
  await stays(click, 'Saved in the file')
  await asks.close()

  // Two models from copies of one file have versions with the same ids. A later copy from another computer still has
  // the old ids, and it must not take the versions of the first model.
  {
    const c = await computer()
    const p = await open(c, '?theme=light')
    const list = (id) =>
      p.evaluate(async (id) => {
        const { work } = window.atlasApp
        return (await work.versions(id)).map((v) => v.name).sort()
      }, id)
    const take = async (name) => {
      const before = await p.evaluate(() => window.atlasApp.work.id)
      await p.evaluate((name) => (window.fileName = name), name)
      await shelf(p)
      await p.locator('[data-key="way-file"]').or(p.locator('.sh-head >> text=Open a file')).first().click()
      await p.waitForFunction((before) => window.atlasApp.work.id !== before, before)
      await stays(p, 'Saved in the file')
      return p.evaluate(() => window.atlasApp.work.id)
    }
    const first = JSON.parse(text)
    const count = first.atlas.versions.length
    assert.ok(count > 1)
    await put(p, 'a.capviz.json', text)
    await put(p, 'b.capviz.json', text)
    const a = await take('a.capviz.json')
    const b = await take('b.capviz.json')
    assert.notEqual(a, b)
    const [ofA, ofB] = [await list(a), await list(b)]
    assert.deepEqual([ofA.length, ofB], [count, ofA])
    // The other computer kept one more version, and it knows only the first ids.
    const more = {
      ...first.atlas.versions[0],
      id: 'v-0a0b0c0d0e0f',
      name: 'From the other computer',
      asOf: '2026-11-30',
    }
    const atlas = {
      ...first.atlas,
      trail: [...first.atlas.trail, 'w-0a0b0c0d0e0f'],
      versions: [...first.atlas.versions, more],
    }
    const later = structuredClone(first)
    const flat = (l) => l.flatMap((x) => [x, ...flat(x.children ?? [])])
    flat(later.roots).find((x) => x.id === 'pricing').name = 'From the other computer'
    await put(p, 'b.capviz.json', JSON.stringify({ ...later, atlas }))
    await look(p)
    await named(p, 'pricing', 'From the other computer')
    await until(p, async (n) => (await window.atlasApp.work.versions()).length === n, count + 1)
    assert.deepEqual(await list(b), [...ofB, more.name].sort())
    assert.deepEqual(await list(a), ofA, 'the first model keeps its versions')
    // The file keeps the first ids, so the other computer does not get a version two times.
    await rename(p, 'pricing', 'One more name')
    await stays(p, 'Saved in the file')
    const wrote = JSON.parse(
      await until(
        p,
        async (n) => {
          const h = await (await navigator.storage.getDirectory()).getFileHandle(n)
          const text = await (await h.getFile()).text().catch(() => '')
          return text.includes('One more name') && text
        },
        'b.capviz.json',
      ),
    )
    const ids = (l) => l.map((v) => v.id).sort()
    assert.deepEqual(ids(wrote.atlas.versions), ids(atlas.versions))
    assert.equal(wrote.atlas.versions.find((v) => v.id === more.id).asOf, more.asOf)
    // The same new version then comes to the first model too, and each model has its own.
    await put(p, 'a.capviz.json', JSON.stringify({ ...later, atlas }))
    assert.equal(await take('a.capviz.json'), a)
    await until(p, async (n) => (await window.atlasApp.work.versions()).length === n, count + 1)
    assert.deepEqual(await list(a), [...ofA, more.name].sort())
    assert.deepEqual(await list(b), [...ofB, more.name].sort(), 'the second model keeps its versions')
    // The other computer removes a version, and changes nothing else. An older file does not bring it back.
    const dropped = atlas.versions[1].id
    const trail = [...atlas.trail, 'w-0a0b0c0d0e10']
    const without = atlas.versions.filter((v) => v.id !== dropped)
    await put(
      p,
      'a.capviz.json',
      JSON.stringify({ ...later, atlas: { ...atlas, trail, versions: without, dropped: [dropped] } }),
    )
    await look(p)
    await until(p, async (n) => (await window.atlasApp.work.versions()).length === n, count)
    await stays(p, 'Saved in the file')
    await p.waitForTimeout(800)
    await p.reload()
    await ready(p)
    await until(p, async (id) => window.atlasApp.work.card?.dropped?.includes(id), dropped)
    await put(
      p,
      'a.capviz.json',
      JSON.stringify({ ...later, atlas: { ...atlas, trail: [...trail, 'w-0a0b0c0d0e11'] } }),
    )
    await look(p)
    await p.waitForTimeout(1500)
    assert.equal((await list(a)).length, count)
    // A new model from the file knows it too.
    const third = (extra) => ({ ...atlas, trail, versions: without, dropped: [dropped], ...extra })
    await put(p, 'c.capviz.json', JSON.stringify({ ...later, atlas: third() }))
    const own = await take('c.capviz.json')
    assert.ok(![a, b].includes(own))
    assert.deepEqual(await p.evaluate(() => window.atlasApp.work.card.dropped), [dropped])
    // Both sides changed. The state that the user takes brings its way to read the next file.
    const from = structuredClone(later)
    for (const [i, answer] of ['Use the one in the file', 'Use both together'].entries()) {
      await rename(p, 'pricing', 'Mine ' + i)
      await stays(p, 'Saved in the file')
      const plan = { answers: { cost: 'way ' + i } }
      trail.push('w-0a0b0c0d0f0' + i)
      flat(from.roots).find((x) => x.id === 'pricing').name = 'Theirs ' + i
      await put(p, 'c.capviz.json', JSON.stringify({ ...from, atlas: third({ plan }) }))
      await look(p)
      await p.waitForSelector('.two[open]')
      await p.click('text=' + answer)
      await named(p, 'pricing', i ? 'Mine 1' : 'Theirs 0')
      await until(p, async (way) => window.atlasApp.work.card.plan?.answers.cost === way, plan.answers.cost)
      await stays(p, 'Saved in the file')
    }
    // Only what stands beside the model is different. Each state is still a version.
    const inside = () =>
      p.evaluate(async () => {
        const h = await (await navigator.storage.getDirectory()).getFileHandle('c.capviz.json')
        return JSON.parse(await (await h.getFile()).text())
      })
    // Atlas writes the file a second after a change, and later on a slow computer.
    const written = async (fits) => {
      for (const end = Date.now() + 10_000; ; await p.waitForTimeout(100)) {
        // A file that changes while the browser reads it is an error.
        const { atlas, ...model } = (await inside().catch(() => null)) ?? {}
        if (atlas && fits(atlas)) return [model, atlas]
        assert.ok(Date.now() < end, 'The file did not get this: ' + fits)
      }
    }
    await p.evaluate(() => window.atlasApp.work.extra.set('ignore', ['mine']))
    const [equal, link] = await written((x) => x.extra?.ignore)
    await stays(p, 'Saved in the file')
    assert.deepEqual(link.extra.ignore, ['mine'])
    link.trail.splice(-1, 1, 'w-0a0b0c0d0f09')
    link.extra.ignore = ['theirs']
    await put(p, 'c.capviz.json', JSON.stringify({ ...equal, atlas: link }))
    await look(p)
    await p.waitForSelector('.two[open]')
    await p.click('text=Use mine')
    const beside = await until(p, async () => {
      const all = (await window.atlasApp.work.versions()).flatMap((v) => v.extra?.ignore ?? [])
      return all.length > 1 && all
    })
    assert.deepEqual(beside.sort(), ['mine', 'theirs'])
    // An undo of a removal is a new version for the other computers, because they know that the old one is gone.
    const back = await p.evaluate(async () => {
      const { work } = window.atlasApp
      const v = (await work.versions())[0]
      window.back = await work.dropVersion(v)
      return { id: v.id.split('.')[0], at: v.at }
    })
    // Atlas can write the file one time between the removal and the news about it.
    await written((x) => x.dropped.includes(back.id) && !x.versions.some((v) => v.id === back.id))
    await stays(p, 'Saved in the file')
    await p.evaluate(() => window.back())
    const [, after] = await written((x) => x.versions.some((v) => v.at === back.at))
    await stays(p, 'Saved in the file')
    assert.ok(after.dropped.includes(back.id))
    assert.ok(!after.versions.some((v) => v.id === back.id))
    // A version of a conflict has all that stood beside its model, so what it does not have goes away too.
    const extra = () => p.evaluate(() => window.atlasApp.work.card.extra)
    const does = (what) => p.evaluate((w) => window.atlasApp.work[w](), what)
    const deck = { slides: ['one'] }
    await p.evaluate(async (deck) => {
      const { work } = window.atlasApp
      work.extra.set('deck', deck)
      const v = (await work.versions()).find((v) => v.extra?.ignore?.[0] === 'theirs')
      await work.restore(v)
    }, deck)
    assert.deepEqual(await extra(), { ignore: ['theirs'] })
    await does('undo')
    assert.deepEqual(await extra(), { ignore: ['mine'], deck })
    await does('redo')
    assert.deepEqual(await extra(), { ignore: ['theirs'] })
    await does('undo')
    // Also from the version that Atlas kept before it.
    const kept = await p.evaluate(async () => (await window.atlasApp.work.versions())[0])
    assert.match(kept.name, /^Before I went back to The state in/)
    assert.deepEqual([kept.extra, !!kept.plan], [{ ignore: ['mine'], deck }, true])
    // The undo of a change from the file also brings back what stood beside the model. What the user did after it stays.
    const [now, facts] = await written((x) => x.extra?.deck)
    await stays(p, 'Saved in the file')
    const sent = structuredClone(now)
    flat(sent.roots).find((x) => x.id === 'pricing').name = 'From the file'
    facts.trail.push('w-0a0b0c0d0f0a')
    facts.extra = { ignore: ['file'] }
    const old = await p.evaluate(() => window.atlasApp.work.card.plan)
    facts.plan = { ...old, answers: { ...old.answers, cost: 'file' } }
    await put(p, 'c.capviz.json', JSON.stringify({ ...sent, atlas: facts }))
    await look(p)
    await named(p, 'pricing', 'From the file')
    assert.deepEqual(await extra(), { ignore: ['file'] })
    await p.evaluate(() => window.atlasApp.work.extra.set('later', 1))
    await does('undo')
    assert.deepEqual(await extra(), { ignore: ['mine'], deck, later: 1 })
    assert.deepEqual(await p.evaluate(() => window.atlasApp.work.card.plan), old)
    await does('redo')
    assert.deepEqual(await extra(), { ignore: ['file'], later: 1 })
    await does('undo')
    await written((x) => x.extra?.later && x.extra.deck && x.extra.ignore[0] === 'mine')
    await stays(p, 'Saved in the file')
    // The user changes something while Atlas makes the text of the file, and then takes it back.
    await p.evaluate(() => {
      const { work } = window.atlasApp
      const Real = window.CompressionStream
      window.CompressionStream = class extends Real {
        constructor(format) {
          super(format)
          window.CompressionStream = Real
          work.extra.set('ignore', ['during'])
        }
      }
      work.extra.set('ignore', ['before'])
    })
    await written((x) => x.extra?.ignore[0] !== 'mine')
    await p.evaluate(() => window.atlasApp.work.extra.set('ignore', ['before']))
    await stays(p, 'Saving')
    await stays(p, 'Saved in the file')
    const [, last] = await written((x) => x.extra.ignore[0] === 'before')
    // The file has no way to read the next file any more, so Atlas forgets it too.
    assert.ok(await p.evaluate(() => window.atlasApp.work.card.plan))
    const { plan: _, ...bare } = last
    bare.trail.push('w-0a0b0c0d0f10')
    await put(p, 'c.capviz.json', JSON.stringify({ ...equal, atlas: bare }))
    await look(p)
    await until(p, async () => !window.atlasApp.work.card.plan)
    await stays(p, 'Saved in the file')
    // Another program writes only the model. The facts beside it stay.
    const only = structuredClone(equal)
    flat(only.roots).find((x) => x.id === 'pricing').name = 'Only the model'
    await put(p, 'c.capviz.json', JSON.stringify(only))
    await look(p)
    await named(p, 'pricing', 'Only the model')
    assert.deepEqual(await p.evaluate(() => window.atlasApp.work.extra.get('ignore')), ['before'])
    await c.close()
  }

  // 7. A browser that cannot write to files: a download and an open -----------------------------------
  const plain = async () =>
    computer({}, () => {
      delete window.showSaveFilePicker
      delete window.showOpenFilePicker
    })
  const [fox, safari] = [await plain(), await plain()]
  const left = await open(fox, '?view=map')
  await rename(left, 'pricing', 'Sent')
  await saved(left)
  await shelf(left)
  assert.match(await left.locator('.sh-safe').innerText(), /This browser cannot write to a file by itself/)
  const name = await left.evaluate(() => window.atlasApp.work.name)
  const download = async (page, does) => {
    const [file] = await Promise.all([page.waitForEvent('download'), does()])
    const path = folder + file.suggestedFilename()
    await file.saveAs(path)
    return path
  }
  const sent = await download(left, () => menu(left, name, 'Download the file for another computer'))
  assert.match(sent, /\.capviz\.json$/)
  const right = await open(safari)
  const choose = async (page, path) => {
    await shelf(page)
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('.sh-head >> text=Open a file'),
    ])
    await chooser.setFiles(path)
  }
  await choose(right, sent)
  await named(right, 'pricing', 'Sent')
  // The answer comes back the same way, and Atlas knows the last common state.
  await rename(right, 'pricing', 'Answered')
  await saved(right)
  await shelf(right)
  const back = await download(right, () => menu(right, name, 'Download the file for another computer'))
  await left.keyboard.press('Escape')
  await choose(left, back)
  await named(left, 'pricing', 'Answered')
  assert.equal(await left.locator('.two').count(), 0)
  await safari.close()

  // 8. The backup -----------------------------------------------------------------------------------
  await shelf(page)
  const all = await page.evaluate(async () => (await (await import('/atlas/store.js')).cards()).length)
  const backup = await download(page, () => page.click('text=Download a backup of all models'))
  await page.waitForSelector('text=The last backup is from today')
  const empty = await computer()
  const home = await open(empty)
  const drop = (page, name, text) =>
    page.evaluate(
      ([name, text]) => {
        const files = new DataTransfer()
        files.items.add(new File([text], name))
        document.body.dispatchEvent(
          new DragEvent('drop', { dataTransfer: files, cancelable: true, bubbles: true }),
        )
      },
      [name, text],
    )
  const saysOf = (page) => page.locator('#toast').innerText()
  await drop(home, 'backup.json', readFileSync(backup, 'utf8'))
  await shows(home, all + ' models came back')
  const count = () => home.evaluate(async () => (await (await import('/atlas/store.js')).cards()).length)
  assert.equal(await count(), all)
  // The versions came too, and a second time changes nothing.
  await home.evaluate((id) => window.atlasApp.work.open(id), id)
  assert.ok((await versions(home)).includes('Board meeting January'))
  await drop(home, 'backup.json', readFileSync(backup, 'utf8'))
  await shows(home, all + ' models are the same as here')
  assert.equal(await count(), all)
  // Only what stands beside a model is different. It is not another model, but the backup has it as a version.
  const had = (await versions(home)).length
  const mine = await home.evaluate(() => {
    window.atlasApp.work.extra.set('ignore', ['here'])
    return window.atlasApp.work.card.extra
  })
  for (const _ of [1, 2]) {
    await drop(home, 'backup.json', readFileSync(backup, 'utf8'))
    await shows(home, 'Where the backup has other settings, they are in the versions of the model')
    await home.evaluate(() => (document.querySelector('#toast').textContent = ''))
    assert.equal(await count(), all)
    assert.equal((await versions(home)).length, had + 1)
    assert.deepEqual(await home.evaluate(() => window.atlasApp.work.card.extra), mine)
  }
  await home.evaluate(async () => {
    const { work } = window.atlasApp
    await work.restore((await work.versions()).find((v) => v.name.startsWith('Backup of ')))
  })
  assert.notDeepEqual(await home.evaluate(() => window.atlasApp.work.extra.get('ignore')), ['here'])
  // A model that changed after the backup stays, and the old state comes beside it.
  await home.evaluate((id) => window.atlasApp.work.open(id), id)
  await rename(home, 'pricing', 'After the backup')
  await saved(home)
  await drop(home, 'backup.json', readFileSync(backup, 'utf8'))
  await shows(home, 'different from here')
  assert.equal(await count(), all + 1)
  assert.equal(await nameOf(home, 'pricing'), 'After the backup')

  // A broken file changes nothing, and a good model beside a bad one still comes back.
  const good = readFileSync(backup, 'utf8')
  // The sentence stays until the user closes it.
  const fails = async (name, text, says) => {
    await drop(home, name, text)
    await home.waitForSelector('#update .fault >> text=' + says)
    await home.keyboard.press('Escape')
  }
  await fails('capviz-atlas-backup-1.json', good.slice(0, 5000), 'The file is not complete')
  await fails(
    'capviz-atlas-backup-2.json',
    good.replace('"version":1', '"version":9'),
    'A newer version of Atlas made this file',
  )
  await fails('nothing.capviz.json', '', 'The file is empty')
  await drop(
    home,
    'half.json',
    JSON.stringify({
      format: 'capviz-atlas-backup',
      version: 1,
      models: [
        {
          name: 'Good',
          roots: [{ name: 'A' }],
          atlas: { format: 1, versions: [{ id: 'v-x', at: 'never', body: 5 }, 7] },
        },
        {
          name: 'Twins',
          roots: [
            { id: 'a', name: 'A' },
            { id: 'a', name: 'B' },
          ],
        },
        5,
      ],
    }),
  )
  await shows(home, 'Atlas cannot read Twins, A model without a name')
  assert.match(await saysOf(home), /^1 model came back/)
  assert.equal(await count(), all + 2)
  // The page with all models is above the page, so it says the same itself.
  await home.evaluate(() => {
    window.showOpenFilePicker = async () => [
      {
        getFile: async () => new File(['{"name":"Half","ro'], 'half.capviz.json'),
        name: 'half.capviz.json',
      },
    ]
  })
  assert.equal(await home.locator('#own[open]').count(), 0)
  await shelf(home)
  await home.click('.sh-head >> text=Open a file')
  await home.waitForSelector('.sh-said >> text=The file is not complete')
  await home.keyboard.press('Escape')
  // A normal model goes to the same place as each other file: first the question if it is a newer version.
  await drop(home, 'names.json', '{"name":"Names","roots":[{"name":"A"},{"name":"B"}]}')
  await home.click('#update [data-way="new"]')
  await home.waitForSelector('#own[open] >> text=2 capabilities')
  await empty.close()

  // 9. A store that refuses, and a full store --------------------------------------------------------
  const private_ = await computer({}, () => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('No', 'SecurityError')
    }
  })
  const secret = await open(private_, '?view=map')
  await rename(secret, 'pricing', 'Only here')
  assert.equal(await secret.locator('#toast').innerText(), 'This is now your own copy of the sample')
  await secret.waitForSelector('#line >> text=This browser does not let Atlas store data')
  assert.equal(await state(secret), 'Not saved')
  await download(secret, () => secret.click('text=Save it as a file'))
  await shelf(secret)
  assert.match(await secret.locator('.sh-safe').innerText(), /What you see here goes away with this page/)
  await private_.close()

  const full = await open(await computer(), '?view=map')
  await rename(full, 'pricing', 'First')
  await saved(full)
  await full.evaluate(() => {
    window.realPut = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('Full', 'QuotaExceededError')
    }
  })
  await rename(full, 'pricing', 'Second')
  await full.waitForSelector('#line >> text=The browser did not store your last change')
  assert.equal(await state(full), 'Not saved')
  const rescued = await download(full, () => full.click('text=Save it as a file'))
  assert.equal(createAtlas(JSON.parse(readFileSync(rescued, 'utf8'))).find('pricing').name, 'Second')
  await full.evaluate(() => (IDBObjectStore.prototype.put = window.realPut))
  await full.click('text=Try again')
  await full.waitForSelector('#line', { state: 'hidden' })
  assert.equal(await state(full), 'Saved')
  await full.reload()
  await ready(full)
  assert.equal(await nameOf(full, 'pricing'), 'Second')

  // 10. Forty models, a large one, and their time ----------------------------------------------------
  const busy = await open(await computer(), '?model=universal-bank&view=map')
  const time = await busy.evaluate(async () => {
    const { work } = window.atlasApp
    for (let i = 0; i < 39; i++)
      await work.add({
        name: 'Model ' + (i + 1),
        roots: [{ name: 'Sales', children: [{ name: 'Pricing' }] }],
      })
    const clock = async (f) => {
      const begin = performance.now()
      await f()
      return Math.round(performance.now() - begin)
    }
    const { baseline: _, ...model } = work.model
    const out = { create: await clock(() => work.create(model)) }
    out.edit = await clock(() => work.edit([{ do: 'set', id: '5.3', values: { name: 'Cards' } }], 'Rename'))
    out.flush = await clock(() => work.flush())
    out.keep = await clock(() => work.keep('January'))
    const { store } = await import('/atlas/store.js')
    const [v] = await work.versions()
    out.bytes = (await store.get('bodies', v.id)).length
    out.json = JSON.stringify(work.model).length
    out.read = await clock(() => work.body(v.id))
    return out
  })
  console.log('Universal bank: ' + JSON.stringify(time))
  assert.ok(time.bytes < time.json / 5, 'a version is compressed')
  // Most of the time of an edit is the new drawing of the view. These limits only find a large mistake.
  assert.ok(time.edit < 1500 && time.keep < 1500, JSON.stringify(time))
  await busy.goto(base + '?view=map')
  await ready(busy)
  const shown = await busy.evaluate(async () => {
    const begin = performance.now()
    document.querySelector('#shelf-open').click()
    while (document.querySelectorAll('.sh-mine .sh-card').length < 40)
      await new Promise((r) => setTimeout(r, 5))
    return performance.now() - begin
  })
  assert.ok(shown < 500, 'the page with 40 models took ' + Math.round(shown) + ' ms')
  await busy.fill('.sh-find', 'model 3')
  assert.equal(await busy.locator('.sh-mine .sh-card').count(), 11)
  await busy.press('.sh-find', 'ArrowDown')
  await busy.keyboard.press('Enter')
  await busy.waitForFunction(() => /^Model 3/.test(window.atlasApp.work.name))

  // A phone.
  const phone = await open(
    await computer({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }),
    '?view=map',
  )
  await phone.tap('#shelf-open')
  await phone.waitForSelector('.sh-first')
  assert.ok(await phone.evaluate(() => document.querySelector('#shelf').scrollWidth <= innerWidth))
  await phone.tap('text=Start a new model')
  assert.ok(await phone.evaluate(() => document.querySelector('#shelf').scrollWidth <= innerWidth))

  assert.deepEqual(errors, [])
  console.log(
    'Atlas keeps models, versions, files and backups: two tabs, two computers and a full store pass',
  )
} catch (error) {
  // What was on the screens tells more than the line of the error.
  for (const [i, page] of (b?.contexts() ?? []).flatMap((c) => c.pages()).entries()) {
    const path = folder + 'fault-' + i + '.png'
    await page.screenshot({ path }).catch(() => {})
    const says = () =>
      ['model-state', 'line', 'toast']
        .map((id) => document.getElementById(id))
        .map((e) => (e?.hidden ? '' : e?.innerText))
        .join(' | ')
    console.error(path + ': ' + (await page.evaluate(says).catch(String)))
  }
  throw error
} finally {
  await b?.close()
  server.kill()
}
