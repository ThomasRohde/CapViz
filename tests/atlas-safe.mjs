import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'

// No work goes away without a word: a quick reload, a full disk, a private window, two tabs, the bin and Back.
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
      .split(' ')[1] + 'atlas/'
  b = await browser()
  const errors = []
  const computer = async (script) => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
    if (script) await c.addInitScript(script)
    return c
  }
  const ready = (page) => page.waitForFunction(() => window.atlasApp?.view().scene)
  const open = async (context, address = '') => {
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(String(e.stack)))
    await page.goto(base + address)
    await ready(page)
    return page
  }
  const again = async (page) => {
    await page.reload()
    await ready(page)
  }
  const saved = (page) =>
    page.waitForFunction(() => window.atlasApp.work.state === 'saved' && window.atlasApp.work.card)
  const rename = (page, id, name) =>
    page.evaluate(
      ([id, name]) => window.atlasApp.work.edit([{ do: 'set', id, values: { name } }], 'Rename ' + name),
      [id, name],
    )
  const nameOf = (page, id) => page.evaluate((id) => window.atlasApp.work.atlas.find(id)?.name, id)
  const named = (page, id, name) =>
    page.waitForFunction(([id, name]) => window.atlasApp.work.atlas.find(id)?.name === name, [id, name])
  const workOf = (page) => page.evaluate(() => [window.atlasApp.work.id, window.atlasApp.work.name])
  const versions = (page) =>
    page.evaluate(async () => (await window.atlasApp.work.versions()).map((v) => v.name))
  const line = (page, text) => page.waitForSelector('#line:not([hidden]) >> text=' + text)
  const shelf = async (page) => {
    await page.click('#shelf-open')
    await page.waitForSelector('#shelf[open] .sh-head')
  }
  const menu = async (page, name, item) => {
    await page.click('[aria-label="More for ' + name + '"]')
    await page.click('.sh-menu >> text=' + item)
  }
  const said = (page, text) => page.waitForSelector('.sh-said >> text=' + text)
  /** Does the browser ask before the page closes? It asks only after the user did something in the page. */
  const asksToClose = async (page) => {
    let asked = false
    page.on('dialog', (d) => ((asked = true), d.dismiss().catch(() => {})))
    await page.keyboard.press('Shift')
    await page.close({ runBeforeUnload: true })
    await new Promise((done) => setTimeout(done, 500))
    return asked
  }

  // 1. The first change of a sample, and a reload at once -----------------------------------------------
  for (const [sample, id] of [
    ['retail-bank', 'pricing'],
    ['universal-bank', '1.1.1'],
  ]) {
    const page = await open(await computer(), '?view=map&model=' + sample)
    await rename(page, id, 'My first word')
    await again(page)
    assert.equal(await nameOf(page, id), 'My first word', sample)
    // The plain address finds it too, and the page with all models has it one time.
    await rename(page, id, 'My second word')
    await page.goto('about:blank')
    await page.goto(base)
    await ready(page)
    assert.equal(await nameOf(page, id), 'My second word', sample)
    await shelf(page)
    assert.equal(await page.locator('.sh-mine .sh-card').count(), 1)
    // Work without a pause goes to the store too.
    await page.keyboard.press('Escape')
    await saved(page)
    const stored = await page.evaluate(async (id) => {
      const { work } = window.atlasApp
      const { store } = await import('/atlas/store.js')
      for (let i = 0; i < 14; i++) {
        work.edit([{ do: 'set', id, values: { name: 'Step ' + i } }], 'Step')
        await new Promise((done) => setTimeout(done, 200))
      }
      const find = (list) =>
        list.reduce((a, c) => a ?? (c.id === id ? c.name : find(c.children ?? [])), null)
      return find((await store.get('models', work.id)).roots)
    }, id)
    assert.match(stored, /^Step ([5-9]|1\d)$/, sample + ': all steps wait')
    await page.context().close()
  }

  // 2. Two tabs, and one closes just after its change -------------------------------------------------------
  const both = await computer()
  const left = await open(both, '?view=map&model=retail-bank')
  await rename(left, 'pricing', 'Start')
  await saved(left)
  const [id] = await workOf(left)
  const tab = await open(both, '?view=map&model=' + id)
  for (const wait of [100, 380]) {
    await rename(tab, 'fraud', 'Right ' + wait)
    await tab.waitForTimeout(150)
    await rename(left, 'pricing', 'Left ' + wait)
    await left.waitForTimeout(wait)
    await again(left)
    for (const page of [left, tab]) {
      await named(page, 'pricing', 'Left ' + wait)
      await named(page, 'fraud', 'Right ' + wait)
    }
  }
  // Both changed the same thing: Atlas asks, also after the reload.
  await saved(left)
  await saved(tab)
  await rename(tab, 'pricing', 'The word of the right tab')
  await tab.waitForTimeout(150)
  await rename(left, 'pricing', 'The word of the left tab')
  await left.waitForTimeout(100)
  await again(left)
  await left.waitForSelector('.two[open] >> text=Two tabs changed this model')
  await left.click('text=Use mine')
  await named(tab, 'pricing', 'The word of the left tab')
  assert.ok((await versions(left)).includes('The state in the other tab'))
  await both.close()

  // 3. A full disk ------------------------------------------------------------------------------------------
  /**
   * `window.fill(n)`: the browser takes a model only after n versions went. `window.fill(Infinity)`: it takes nothing.
   */
  const full = () => {
    let need = 0
    const { put, delete: remove } = IDBObjectStore.prototype
    window.fill = (n) => (need = n)
    IDBObjectStore.prototype.delete = function (id) {
      if (this.name === 'versions' && need > 0) need--
      return remove.call(this, id)
    }
    IDBObjectStore.prototype.put = function (...a) {
      const old = this.name === 'versions' || this.name === 'bodies'
      if (need > 1e6 || (!old && need > 0))
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
      if (this.name === 'versions' && need > 0) need++
      return put.apply(this, a)
    }
  }
  const page = await open(await computer(full), '?view=map&model=retail-bank')
  await rename(page, 'pricing', 'One')
  // Six automatic versions, and one from before the user went back.
  await page.evaluate(async () => {
    const { work } = window.atlasApp
    for (let i = 0; i < 6; i++) {
      const edits = Array.from({ length: 20 }, () => ({
        do: 'set',
        id: 'pricing',
        values: { maturity: 1 + (i % 5) },
      }))
      work.edit(edits, 'Large change ' + i)
      await work.settled()
      work.edit([{ do: 'set', id: 'fraud', values: { name: 'Small ' + i } }], 'Small')
    }
    const [, v] = await work.versions()
    await work.restore(v)
  })
  await saved(page)
  const all = await versions(page)
  assert.equal(all.length, 8)
  // Three versions must go before there is room. The browser lost nothing else, and the user hears it.
  await page.evaluate(() => window.fill(3))
  await rename(page, 'pricing', 'Two')
  await line(page, 'This browser has no more room. To store your work, Atlas removed 3 versions')
  await saved(page)
  const less = await versions(page)
  assert.deepEqual(
    less,
    all.filter((v) => !/^Before: Large change [012]$/.test(v)),
  )
  assert.ok(less.includes('The sample') && less.some((v) => v.startsWith('Before I went back')))
  await page.click('#line >> text=Close')
  await page.waitForSelector('#line', { state: 'hidden' })

  // Nothing helps: no version goes, and the change stays when another model opens.
  await page.evaluate(() => window.fill(Infinity))
  await rename(page, 'pricing', 'Only here')
  await line(page, 'The browser did not store your last change. It has no room for more data.')
  for (const name of ['Only here 2', 'Only here 3']) {
    await rename(page, 'pricing', name)
    await page.waitForFunction(() => window.atlasApp.work.state === 'failed')
  }
  const kept = await versions(page)
  assert.ok(kept.length >= less.length - 1, 'a version went for nothing')
  const mine = (await workOf(page))[0]
  await shelf(page)
  await menu(page, 'Retail bank', 'Put in the bin')
  await said(page, 'The last changes of this model are only in this page, so it cannot go in the bin.')
  await menu(page, 'Retail bank', 'Make a copy')
  await said(page, 'This browser has no more room for data of Atlas.')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.click('.sh-safe >> text=Download a backup of all models'),
  ])
  assert.match(readFileSync(await file.path(), 'utf8'), /Only here 3/)
  await said(page, 'The backup has 1 model with all versions.')
  await page.waitForSelector('.sh-safe >> text=The last backup is from today')
  // A new model has no place, and its text stays.
  await page.click('text=Start a new model')
  await page.click('[data-way="list"]')
  await page.fill('.st textarea', 'Sales\n  Pricing')
  await page.click('text=Start with this')
  await page.waitForSelector('.st-says >> text=This browser has no more room for data of Atlas.')
  assert.equal(await page.inputValue('.st textarea'), 'Sales\n  Pricing')
  await page.click('text=All models')
  await page.click('.sh-open[data-model="insurer"]')
  await page.waitForFunction(() => window.atlasApp.work.id === 'insurer')
  await line(
    page,
    'The browser did not store your last changes of Retail bank. It has no room for more data, so they are',
  )
  await page.evaluate((id) => window.atlasApp.work.open(id), mine)
  assert.equal(await nameOf(page, 'pricing'), 'Only here 3')
  assert.equal(await page.evaluate(() => window.atlasApp.work.undoes), 'Rename Only here 3')
  // There is room again, also for a model that is not open.
  await page.evaluate(() => window.atlasApp.work.open('insurer'))
  await page.evaluate(() => window.fill(0))
  await page.click('#line >> text=Try again')
  await page.waitForSelector('#line', { state: 'hidden' })
  await page.goto(base + '?model=' + mine)
  await ready(page)
  assert.equal(await nameOf(page, 'pricing'), 'Only here 3')
  assert.ok((await versions(page)).length >= less.length, 'all versions are back')
  // A change that found no room is there after a reload, in a smaller place.
  await page.evaluate(() => window.fill(Infinity))
  await rename(page, 'pricing', 'In the small place')
  await page.waitForFunction(() => window.atlasApp.work.state === 'failed')
  await again(page)
  await named(page, 'pricing', 'In the small place')
  await page.context().close()

  // 4. A private window -------------------------------------------------------------------------------------
  const refuse = () => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('No', 'SecurityError')
    }
  }
  const secret = await computer(refuse)
  let hidden = await open(secret, '?view=map')
  await shelf(hidden)
  await hidden.waitForSelector('.sh-first >> text=This browser does not let Atlas store data')
  assert.ok(!/stays in this browser/.test(await hidden.locator('.sh-first').innerText()))
  await hidden.click('[data-key="way-list"]')
  await hidden.fill('.st textarea', 'Sales\n  Pricing')
  await hidden.click('text=Start with this')
  await hidden.waitForFunction(() => window.atlasApp.work.atlas.full.total === 2)
  await line(hidden, 'Your model goes away with this page.')
  assert.equal(await hidden.locator('#model-state').innerText(), 'Not saved')
  await hidden.evaluate(() => window.atlasApp.work.open('insurer'))
  await line(hidden, 'Your models go away with this page.')
  assert.ok(await asksToClose(hidden), 'the browser asks before the model goes away')
  // The one model of an old Atlas is there one time.
  hidden = await secret.newPage()
  await hidden.goto(base + 'mark.svg')
  await hidden.evaluate(() =>
    localStorage.setItem('capviz-atlas-model', '{"name":"Old one","roots":[{"name":"A"},{"name":"B"}]}'),
  )
  await hidden.goto(base)
  await ready(hidden)
  await shelf(hidden)
  assert.deepEqual(await hidden.locator('.sh-mine .sh-card strong').allInnerTexts(), ['Old one'])
  await secret.close()

  // 5. The list of names, the size, and names that are there more than one time -------------------------------
  const home = await computer()
  const p = await open(home, '?view=map')
  await shelf(p)
  await p.click('[data-key="way-list"]')
  await p.click('.st textarea')
  await p.keyboard.type('Sales\n  Planning\nPlanning\n  A\n  Planning\n  planning\n  PLANNING')
  await p.waitForSelector(
    '.st-says >> text=Planning is 3 times in the same place. Atlas keeps all of them.',
  )
  await again(p)
  await shelf(p)
  await p.click('text=Start a new model')
  assert.match(await p.inputValue('.st textarea'), /^Sales\n {2}Planning\n/)
  await p.fill('.st textarea', 'Sales\n  Orders\n    Quotes\n    Returns\n  Pricing\nLegal')
  // One model has one size in all texts.
  const size = '4 capabilities in 2 domains and 1 group'
  await p.waitForSelector('.st-says >> text=' + size)
  await p.click('text=Start with this')
  await saved(p)
  assert.equal(await p.evaluate(() => localStorage.getItem('capviz-atlas-list')), null)
  await shelf(p)
  assert.equal(await p.locator('.sh-mine .sh-card > span').first().innerText(), size)

  // 6. The bin, and Back to a model that is in it -------------------------------------------------------------
  await p.keyboard.press('Escape')
  await p.click('#table-open')
  await p.click('#rail [data-open="wordmap"]')
  await shelf(p)
  await menu(p, 'My capability map', 'Put in the bin')
  await said(p, 'My capability map is in the bin')
  await p.keyboard.press('Escape')
  await p.goBack()
  await line(p, 'My capability map is in the bin. You see Retail bank.')
  assert.ok(!(await p.evaluate(() => location.hash)).includes('m-'))
  const binned = await p.evaluate(async () => (await (await import('/atlas/store.js')).cards(true))[0].id)
  await p.goto(base + '#view=map&model=' + binned)
  await again(p)
  await line(p, 'My capability map is in the bin. You see Retail bank.')
  await p.click('#line >> text=Take it back')
  await p.waitForFunction((id) => window.atlasApp.work.id === id, binned)
  await p.waitForSelector('#line', { state: 'hidden' })
  await p.goto(base + 'mark.svg')
  await p.goto(base + '#view=map&model=m-not0here')
  // Another map in its place would be a wrong answer, so the page says it and shows no map.
  await p.waitForSelector('h1 >> text=This map is not in your browser')
  assert.equal(await p.locator('svg [data-cap]').count(), 0)

  // 7. Back with a text in an open cell, and two quick steps ---------------------------------------------------
  await p.goto(base + '?view=map&model=university')
  await ready(p)
  await shelf(p)
  await p.click('.sh-open[data-model="' + binned + '"]')
  await p.waitForFunction((id) => window.atlasApp.work.id === id, binned)
  await p.click('#table-open')
  await p.locator('.ed-row', { hasText: 'Pricing' }).locator('[data-col="name"]').dblclick()
  await p.keyboard.press('Control+a')
  await p.keyboard.type('Typed, and then Back')
  await p.goBack()
  await p.waitForFunction(() => window.atlasApp.work.id === 'university')
  assert.match(await p.evaluate(() => location.href), /model=university/)
  await p.goForward()
  await p.waitForFunction((id) => window.atlasApp.work.id === id, binned)
  assert.ok(
    await p.evaluate(() =>
      window.atlasApp.work.atlas.full.nodes.some((n) => n.name === 'Typed, and then Back'),
    ),
  )
  await p.click('#table-open')
  // The first model needs time. The user goes on to another one, and that one stays.
  await p.route('**/universal-bank.json', async (r) => {
    await new Promise((done) => setTimeout(done, 1200))
    await r.continue()
  })
  assert.deepEqual(
    await p.evaluate(() => {
      const { work } = window.atlasApp
      return Promise.all([work.open('universal-bank'), work.open('insurer')])
    }),
    [false, true],
  )
  assert.equal((await workOf(p))[0], 'insurer')

  // 8. A new name while a search is on, and a backup with its dates ---------------------------------------------
  await p.evaluate(async () => {
    const { work } = window.atlasApp
    const { store, cards } = await import('/atlas/store.js')
    for (let i = 0; i < 10; i++)
      await work.add(
        { name: 'Model ' + i, roots: [{ name: 'A' }, { name: 'B' }] },
        { changed: Date.now() - i * 864e5 },
      )
    const [, , , out] = await cards()
    await store.put([['cards', out.id, { ...out, gone: Date.now() }]])
  })
  await again(p)
  await shelf(p)
  await p.fill('.sh-find', 'Model 5')
  await menu(p, 'Model 5', 'Rename')
  await p.keyboard.type('Another word')
  await p.keyboard.press('Enter')
  await p.waitForSelector('.sh-mine .sh-open >> text=Another word')
  assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Another word')
  await p.fill('.sh-find', '')
  const texts = (page) => page.locator('.sh-mine .sh-card').allInnerTexts()
  const before = await texts(p)
  const [copy] = await Promise.all([
    p.waitForEvent('download'),
    p.click('.sh-safe >> text=Download a backup of all models'),
  ])
  await said(p, 'The model in the bin did not go into it.')
  const other = await open(await computer())
  await other.evaluate(
    (text) => {
      const files = new DataTransfer()
      files.items.add(new File([text], 'backup.json'))
      document.body.dispatchEvent(
        new DragEvent('drop', { dataTransfer: files, cancelable: true, bubbles: true }),
      )
    },
    readFileSync(await copy.path(), 'utf8'),
  )
  await other.waitForSelector('text=10 models came back')
  await shelf(other)
  const bare = (list) => list.map((t) => t.replace('Open now. ', ''))
  assert.deepEqual(bare(await texts(other)), bare(before))

  // 9. A drawing that does not end ------------------------------------------------------------------------
  {
    const context = await computer()
    const page = await open(context)
    await rename(page, 'pricing', 'Prices')
    await saved(page)
    // A note stands in the browser as long as a view draws.
    const note = await page.evaluate(() => {
      window.atlasApp.go('iris')
      return localStorage.getItem('capviz-atlas-drawing')
    })
    const { model, view } = JSON.parse(note)
    assert.deepEqual([model, view], [(await workOf(page))[0], 'iris'])
    await page.waitForFunction(() => !localStorage.getItem('capviz-atlas-drawing'))
    await page.close()
    // The browser ended the page during a drawing. The next start shows the models and not the same drawing again.
    const start = await context.newPage()
    await start.goto(base + 'favicon.svg').catch(() => {})
    await start.evaluate(
      (text) => localStorage.setItem('capviz-atlas-drawing', text),
      JSON.stringify({ ...JSON.parse(note), at: Date.now() - 60000 }),
    )
    await start.close()
    const next = await open(context)
    await said(next, 'The last time, Atlas stopped when it drew Retail bank as Iris.')
    assert.equal(await next.locator('#model-name').textContent(), 'Retail bank')
    assert.notEqual((await workOf(next))[0], model)
    await next.locator('.sh-mine .sh-open').first().click()
    await next.waitForFunction((id) => window.atlasApp.work.id === id, model)
    await next.waitForFunction(() =>
      /^Iris did not finish/.test(document.querySelector('#toast').textContent),
    )
    assert.notEqual(await next.evaluate(() => window.atlasApp.view().view.id), 'iris')
    assert.equal(await nameOf(next, 'pricing'), 'Prices')
    // The user can still ask for the view. When it is ready, all is as before.
    await next.evaluate(() => window.atlasApp.go('iris'))
    await next.waitForFunction(() => localStorage.getItem('capviz-atlas-slow') === '[]')
    await again(next)
    assert.equal(await next.evaluate(() => window.atlasApp.view().view.id), 'iris')
    assert.equal(await next.locator('dialog[open]').count(), 0)
    await context.close()
  }

  assert.deepEqual(errors, [])
  console.log(
    'Atlas loses no work: quick reloads, a full disk, a private window, two tabs, the bin, Back and a drawing without an end pass',
  )
} catch (error) {
  for (const [i, page] of (b?.contexts() ?? []).flatMap((c) => c.pages()).entries())
    await page.screenshot({ path: '.tmp/atlas-safe-' + i + '.png' }).catch(() => {})
  throw error
} finally {
  await b?.close()
  server.kill()
}
