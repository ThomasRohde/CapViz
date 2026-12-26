import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

// The check of the model in Atlas, in a real browser.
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
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('response', (r) => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()))
    return page
  }
  const visit = async (page, model) => {
    await page.goto(base + 'atlas/?model=' + model)
    await page.waitForFunction((id) => window.atlasApp?.work.id === id, model)
    await page.waitForSelector('#stage-a svg')
  }
  const check = async (page) => {
    await page.click('#table-open')
    await page.click('[data-panel="check"]')
    await page.waitForSelector('.check-scope')
  }
  const text = (page, q) => page.locator(q).first().innerText()
  const titles = (page) => page.locator('.check-title').allInnerTexts()
  const count = async (page) => Number(await text(page, '[data-panel="check"] i'))
  const marked = (page) => page.locator('#stage-a .cv-dim .cv-on').count()
  const sample = (page) => page.evaluate(() => window.atlasApp.work.card === null)

  // A sample: the state in one sentence, and the advice. To look at it does not make a copy.
  const page = await open()
  await visit(page, 'retail-bank')
  await check(page)
  assert.equal(
    await text(page, '.check-state'),
    '87 capabilities in 8 domains and 24 groups. The check found no error. It has 3 pieces of advice.',
  )
  assert.equal(await count(page), 3)
  assert.deepEqual(await titles(page), [
    '1 capability has a target below today',
    '16 dates of Last assessment are more than a year old',
    'The links go in a circle in 3 groups of capabilities',
  ])

  // The pointer marks the capabilities of a finding, and an open finding keeps its marks.
  await page.hover('.check-title >> nth=1')
  await page.waitForFunction(() => document.querySelectorAll('#stage-a .cv-dim .cv-on').length === 16)
  await page.hover('.check-state')
  await page.waitForFunction(() => !document.querySelector('#stage-a .cv-dim'))
  await page.click('.check-title >> nth=0')
  await page.hover('.check-state')
  await page.waitForFunction(() => document.querySelectorAll('#stage-a .cv-dim .cv-on').length === 1)
  await page.click('.check-case')
  assert.equal(new URL(page.url()).searchParams.get('select'), 'workplace')
  await page.click('.check-last button >> text=in the editor')
  assert.ok(await page.locator('#table [data-id="workplace"].at').isVisible())
  assert.ok(await sample(page))

  // The other tab takes the marks away.
  await page.click('[data-panel="view"]')
  assert.equal(await marked(page), 0)
  assert.ok(await page.locator('#question').isVisible())
  await page.click('[data-panel="check"]')

  // One click repairs it, and one click takes the repair back.
  const target = () => page.evaluate(() => window.atlasApp.work.atlas.full.find('workplace').data.target)
  await page.click('.check-fix')
  await page.waitForSelector('.check-done')
  assert.equal(await target(), 3.5)
  assert.match(await text(page, '.check-done'), /^Done: Make its target 3.5, as it is today/)
  await page.waitForFunction(() => document.querySelectorAll('.check-title').length === 2)
  assert.equal(await count(page), 2)
  assert.equal(
    await page.evaluate(() => window.atlasApp.work.undoes),
    'Make its target 3.5, as it is today',
  )
  await page.click('.check-done button')
  await page.waitForFunction(() => document.querySelectorAll('.check-title').length === 3)
  assert.equal(await target(), 3)
  assert.equal(await page.locator('.check-done').count(), 0)

  // A person says that one case is correct. It stays so after a new start, and comes back when they want it.
  await page.click('.check-title >> nth=1')
  await page.click('.check-case >> nth=0')
  await page.click('.check-acts >> text=This is correct')
  await page.waitForFunction(() =>
    /^15 dates /.test(document.querySelectorAll('.check-title')[1]?.textContent ?? ''),
  )
  await page.click('.check-last >> text=All of these are correct')
  await page.waitForFunction(() => document.querySelectorAll('.check-title').length === 2)
  await page.evaluate(() => window.atlasApp.work.flush())
  await visit(page, await page.evaluate(() => window.atlasApp.work.id))
  await check(page)
  assert.equal(await count(page), 2)
  assert.match(await text(page, '.check-ignored'), /You marked 16 cases as correct or read/)
  await page.click('.check-ignored >> text=Show')
  await page.click('.check-ignored >> text=Check it again')
  await page.waitForFunction(() => document.querySelectorAll('.check-title').length === 3)
  assert.equal(await page.locator('.check-ignored').count(), 0)

  // After a change, the check waits for a pause. The keyboard does all, and the focus stays where it is.
  await page.locator('.check-title').first().focus()
  await page.keyboard.press('Enter')
  assert.ok(await page.locator('.check-title[aria-expanded="true"]:focus').count())
  const change = (name) =>
    page.evaluate(
      (name) => window.atlasApp.work.edit([{ do: 'set', id: 'pricing', values: { name } }], 'Rename'),
      name,
    )
  await change('SAP Pricing')
  await page.waitForTimeout(300)
  assert.equal((await titles(page)).length, 3)
  await page.waitForFunction(() => document.querySelectorAll('.check-title').length === 4)
  assert.ok(await page.locator('.check-title[aria-expanded="true"]:focus').count())
  assert.ok((await titles(page)).includes('1 name looks like a system, and not like a capability'))

  // Names only, one capability and one name with code in it: each sentence is true.
  await visit(page, 'small-city')
  await check(page)
  assert.equal(
    await text(page, '.check-state'),
    '33 capabilities in 6 domains. The check found nothing wrong.',
  )
  assert.equal(
    await text(page, '.check-scope'),
    'CapViz checked the names and the levels. The model has no values, no lists and no links. It cannot see if a value is true.',
  )
  assert.equal(await page.locator('.check-title, [data-panel="check"] i').count(), 0)
  await page.evaluate(() => window.atlasApp.work.create({ roots: [{ id: 'a', name: 'Pricing' }] }))
  await page.waitForFunction(() =>
    document.querySelector('.check-state')?.textContent.startsWith('1 capability.'),
  )
  await page.evaluate(() =>
    window.atlasApp.work.create({
      roots: [1, 2].map((i) => ({ id: 'a' + i, name: '<img src=x onerror=alert(1)>' })),
    }),
  )
  await page.waitForSelector('.check-title')
  assert.equal(await text(page, '.check-title'), '1 name occurs more than one time in the same parent')
  await page.click('.check-title')
  assert.equal(await page.locator('.check img').count(), 0)

  // 3,073 capabilities with costs in two units and one owner with four names.
  await visit(page, 'universal-bank')
  await page.evaluate(async () => {
    const { work } = window.atlasApp
    let i = 0
    const names = ['Anna Berg', 'Berg, Anna', 'anna berg', 'A. Berg']
    const visit = ({ children, ...c }) => {
      const at = i++
      return {
        ...c,
        ...(at % 23 && { owner: names[at % 4] }),
        ...(c.spend && !(at % 11) && { spend: c.spend * 1e6 }),
        ...(children && { children: children.map(visit) }),
      }
    }
    const { roots, measures } = work.model
    await work.create({ name: 'Untidy bank', measures, roots: roots.map(visit) })
  })
  await check(page).catch(() => null)
  await page.waitForFunction(() =>
    /2 things make a picture wrong/.test(document.querySelector('.check-state')?.textContent),
  )
  const versions = () => page.evaluate(async () => (await window.atlasApp.work.versions()).length)
  const before = await versions()
  await page.click('.check-title >> nth=0')
  assert.match(
    await text(page, '.check-why'),
    /The total is [\d,.]+ million euro now, and 1,457\.68 million euro after the change/,
  )
  assert.equal(await page.locator('.check-steps >> nth=0 >> li').count(), 4)
  await page.click('.check-fix >> nth=0')
  await page.waitForFunction(() =>
    /1 thing makes a picture wrong/.test(document.querySelector('.check-state')?.textContent),
  )
  // A large change keeps the model before it.
  await page.waitForFunction(async (n) => (await window.atlasApp.work.versions()).length === n, before + 1)
  const kept = await page.evaluate(async () => {
    const [last] = await window.atlasApp.work.versions()
    const visit = (l) => l.reduce((a, c) => a + (c.spend ?? 0) + visit(c.children ?? []), 0)
    return visit((await window.atlasApp.work.body(last.id)).roots)
  })
  assert.ok(kept > 1e6)
  // The domains filter a long list, and a long list shows a part of itself.
  await page.click('.check-title:has-text("no owner")')
  const cases = page.locator('.check-cases > li')
  assert.equal(await cases.count(), 30)
  const place = page.locator('.check-places [aria-pressed] >> nth=0')
  const own = Number((await place.locator('small').innerText()).split(' ')[0])
  await place.click()
  assert.ok(own < 30)
  assert.equal(await cases.count(), own)
  await page.click('.check-title:has-text("more than one name")')
  await page.click('.check-fix >> nth=0')
  await page.waitForFunction(
    () =>
      /found no error|things? (is|are) missing/.test(document.querySelector('.check-state')?.textContent) &&
      !/wrong/.test(document.querySelector('.check-state').textContent),
  )

  // The time of a check, in the browser.
  const time = await page.evaluate(async () => {
    const { checkModel, createAtlas } = await import('/lib/capviz.js')
    const all = [1, 2, 3].map(() => {
      const atlas = createAtlas(window.atlasApp.work.model)
      const start = performance.now()
      checkModel(atlas)
      return performance.now() - start
    })
    return Math.min(...all)
  })
  assert.ok(time < 300, Math.round(time) + ' ms')

  // Small screens: nothing is wider than the screen, and a row stays in sight after a click on it.
  for (const [width, height] of [
    [1024, 768],
    [390, 844],
  ]) {
    const small = await open({ viewport: { width, height } })
    await visit(small, 'universal-bank')
    await check(small)
    await small.click('.check-title >> nth=0')
    await small.click('.check-case >> nth=0')
    await small.waitForTimeout(300)
    assert.equal(await small.evaluate(() => document.documentElement.scrollWidth), width)
    const box = await small.locator('.check-case >> nth=0').boundingBox()
    assert.ok(box.y >= 0 && box.y < height, width + ': ' + JSON.stringify(box))
    await small.close()
  }

  assert.deepEqual(errors, [])
  console.log(
    'Atlas check: the state, the marks, the repairs, the undo, what is correct, 3,073 capabilities and small screens are ready',
  )
} finally {
  await b?.close()
  server.kill()
}
