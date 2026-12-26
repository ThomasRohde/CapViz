import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

// Atlas without a mouse: the pictures at the left are one stop, and no window or panel loses the focus.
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
  const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.stack ?? e)))
  await page.goto(base + 'atlas/?view=map&theme=light')
  await page.waitForFunction(() => window.atlasApp?.view().scene)
  await page.waitForSelector('#rail [data-open=map][aria-current]')
  const key = (name) => page.keyboard.press(name)
  const on = (test) => page.waitForFunction(test)
  const card = () => page.evaluate(() => document.activeElement.dataset.open)
  const words = () => page.evaluate(() => document.activeElement.textContent.trim())

  // Two links jump over all of it, and the address stays the one of the picture -------------------------
  const address = page.url()
  await key('Tab')
  assert.equal(await words(), 'Go to the menu')
  await key('Enter')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'shelf-open')
  await key('Shift+Tab')
  // The list of views is one stop, at the view on the screen.
  assert.equal(await card(), 'map')
  for (let i = 0; i < 9 && (await words()) !== 'Go to the answer'; i++) await key('Shift+Tab')
  assert.equal(await words(), 'Go to the answer')
  await key('Enter')
  assert.ok(await page.evaluate(() => document.activeElement.matches('.headline')))
  assert.equal(page.url(), address)

  // The arrow keys go from picture to picture ------------------------------------------------------------
  const order = await page.locator('#rail [data-open]').evaluateAll((all) => all.map((c) => c.dataset.open))
  assert.equal(order.length, 49)
  await page.focus('#rail [data-open=map]')
  const at = order.indexOf('map')
  await key('ArrowDown')
  assert.equal(await card(), order[at + 1])
  await key('End')
  assert.equal(await card(), order[48])
  await key('ArrowDown')
  assert.equal(await card(), order[0])
  await key('ArrowDown')
  await key('ArrowUp')
  assert.equal(await card(), order[0])
  assert.equal(page.url(), address)
  await page.focus('#rail [data-open=map]')
  await key('ArrowDown')
  await key('Enter')
  await page.waitForFunction((v) => window.atlasApp.stage.look.view === v, order[at + 1])
  assert.equal(await card(), order[at + 1])
  assert.equal(await page.locator('#rail [data-open][tabindex="0"]').count(), 1)

  // A window that a menu opened gives the focus back to the button of the menu ----------------------------
  await page.focus('#share-open')
  await key('Enter')
  for (let i = 0; i < 20 && !/our template/.test(await words()); i++) await key('Tab')
  assert.match(await words(), /our template/)
  await key('Enter')
  await page.waitForSelector('#send[open] h2 >> text=Your PowerPoint template')
  await key('Escape')
  await on(() => !document.querySelector('#send').open)
  assert.equal(await page.evaluate(() => document.activeElement.id), 'share-open')

  // The answer of a question: Escape in its rows goes back to the question ----------------------------------
  await key('/')
  await page.keyboard.type('What is our total run cost?')
  await page.waitForSelector('#ask-list:not([aria-busy]) .ask-row[role=option]')
  await key('Enter')
  await page.waitForSelector('#rows [data-row]')
  await key('Escape')
  await on(() => document.querySelector('#rows').hidden)
  assert.equal(await page.evaluate(() => document.activeElement.id), 'ask')
  assert.deepEqual(errors, [])
  console.log('Verified Atlas with the keyboard: the views, the links, the menu and the rows')
} finally {
  await b?.close()
  server.kill()
}
