import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// A filter that finds a few capabilities: the map has only these, one button gives the complete map with marks, and
// the panel with the rows is always about the headline.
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
  const context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.stack ?? e)))
  await page.goto(base + 'atlas/?theme=light')
  await page.click('#own-open')
  await page.setInputFiles('#own input[type=file]', 'tests/files/bank-november.xlsx')
  await page.click('#own .solid >> text=Show my map')
  await page.waitForFunction(() => window.atlasApp?.stage.atlas.total === 3073)
  const headline = () => page.locator('#headline').textContent()
  const says = (words) =>
    page.waitForFunction((w) => document.querySelector('#headline')?.textContent.includes(w), words)
  const ask = async (question) => {
    await page.click('#ask')
    await page.keyboard.press('Control+a')
    await page.keyboard.type(question)
    await page.waitForSelector('#ask-list:not([aria-busy]) .ask-row[role=option]')
  }
  /** The boxes of the picture, without the ones of the domains. */
  const boxes = () =>
    page.evaluate(() => document.querySelectorAll('#stage-a [data-cap]:not([data-group])').length)
  const question = 'Only the weak and important ones of Anna. Give me the list, and mark them on the map'

  // Only the found ones, and one button for the complete map ------------------------------------------
  await ask(question)
  // The list is the complete answer. The other pictures are not a part of it, and the box says what they show.
  assert.doesNotMatch(await page.locator('#ask-panel').textContent(), /answer it together/)
  assert.equal(await page.locator('.ask-heading').textContent(), 'Pictures of all capabilities')
  await page.click('.ask-row.found')
  await says('11 of 2,230 capabilities')
  await page.waitForSelector('#only-open[aria-pressed=true]')
  await page.waitForFunction(
    () => document.querySelectorAll('#stage-a [data-cap]:not([data-group])').length === 11,
  )
  const names = await page.locator('#rows [data-row] button').allTextContents()
  assert.equal(names.length, 11)
  const drawn = await page.locator('#stage-a svg').first().textContent()
  const plain = (s) => s.replace(/\s/g, '')
  for (const n of names) assert.ok(plain(drawn).includes(plain(n)), n)
  assert.match(await page.locator('#only-open').textContent(), /11/)

  await page.click('#only-open')
  await page.waitForSelector('#stage-a .cv-over')
  assert.equal(await page.locator('#only-open').getAttribute('aria-pressed'), 'false')
  assert.ok((await boxes()) > 80)
  assert.match(await headline(), /^11 of 2,230 capabilities/)
  // The legend tells what a ring and a number in it are.
  assert.match(await page.locator('.rings').textContent(), /ring.*number/i)
  // A person can send the address with this choice.
  assert.match(page.url(), /only=/)
  await page.click('#only-open')
  await page.waitForFunction(
    () => document.querySelectorAll('#stage-a [data-cap]:not([data-group])').length === 11,
  )

  // The page to send has the same picture, and it does not say that a reader changed it ----------------
  const file = join(mkdtempSync(join(tmpdir(), 'capviz-only-')), 'page.html')
  await page.click('#share-open')
  await page.click('[data-file=page]')
  // The first choice is a file with only this list, because the name of the button on the screen says so too.
  await page.waitForSelector('#send .solid:not(:disabled)')
  const choices = () =>
    page.locator('#send input[name=send-share]').evaluateAll((all) => all.map((i) => i.value))
  assert.deepEqual(await choices(), ['only', 'shown', 'all'])
  assert.equal(await page.locator('#send input[value=only]').isChecked(), true)
  assert.match(await page.locator('#send label').first().textContent(), /^Only these 11 capabilities/)
  assert.match(await page.locator('.send-says').textContent(), /only the 11 capabilities of the list/)
  const [d] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    page.click('#send .solid >> text=/page/i'),
  ])
  await d.saveAs(file)
  const read = await context.newPage()
  read.on('pageerror', (e) => errors.push(String(e.stack ?? e)))
  await read.goto(pathToFileURL(file).href)
  await read.waitForSelector('#map [data-cap]')
  assert.equal(await read.locator('#map [data-cap]:not([data-group])').count(), 11)
  assert.equal(await read.locator('#changed').textContent(), '')
  assert.match(await read.locator('#headline').textContent(), /^11 of 2,230 capabilities/)
  assert.doesNotMatch(readFileSync(file, 'utf8'), /Lucas Meyer|"Enterprise architecture"/)
  // The values of a domain need all of its capabilities, so this file has none for it.
  await read
    .locator('#map [data-group]')
    .first()
    .hover({ position: { x: 20, y: 8 } })
  assert.match(await read.locator('.cv-tip').textContent(), /: \d+ capabilit(y|ies) of the list$/)
  await read.close()

  // The rows are always about the headline -----------------------------------------------------------
  assert.ok(await page.locator('#rows').isVisible())
  await ask('Which domains have the lowest maturity?')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => !/^11 of/.test(document.querySelector('#headline').textContent))
  await page.waitForFunction(() => {
    const rows = document.querySelector('#rows')
    return !rows || rows.hidden || !/11 capabilities/.test(rows.textContent)
  })
  assert.equal(await page.locator('#only-open').count(), 0)
  assert.doesNotMatch(page.url(), /only=|where=/)

  // Escape in the rows gives the focus back to the field with the question -----------------------------
  await ask(question)
  await page.click('.ask-row.found')
  await page.waitForSelector('#rows h2 >> text=11 capabilities')
  await page.locator('#rows [data-row] button').first().focus()
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => document.querySelector('#rows')?.hidden !== false)
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'ask')
  assert.ok(await page.locator('#ask-panel').isHidden())
  // The next key begins a new question, also when it is the key that goes to the field.
  await page.keyboard.type('/pay')
  assert.equal(await page.inputValue('#ask'), 'pay')

  // From level 2 to all 2,230 boxes and back, each step is there in a second -----------------------------
  await page.goto(
    page.url().replace(/#.*/, '') +
      '#view=map&model=' +
      (await page.evaluate(() => window.atlasApp.work.id)),
  )
  await page.waitForFunction(
    () => window.atlasApp?.stage.atlas.total === 3073 && !window.atlasApp.stage.look.where,
  )
  await page.waitForFunction(() => !document.querySelector('.cv-old'))
  const step = (label) =>
    page.evaluate(async (name) => {
      const start = performance.now()
      document.querySelector(`#stage-a button[aria-label="${name}"]`).click()
      await new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))
      const time = performance.now() - start
      while (document.querySelector('.cv-old')) await new Promise((done) => setTimeout(done, 50))
      return [Math.round(time), Math.round(performance.now() - start)]
    }, label)
  const times = []
  for (const label of [...Array(3).fill('Show one level more'), ...Array(3).fill('Show one level less')])
    times.push(await step(label))
  assert.match(await page.locator('#stage-a').textContent(), /at level 2 of 5/)
  console.log('Each level, ms: ' + times.map((t) => t[1]).join(', '))
  // The first and the last step move their boxes, which takes a second more.
  assert.ok(
    times.slice(1, 5).every(([, end]) => end < 1500),
    JSON.stringify(times),
  )
  assert.deepEqual(errors, [])
  console.log('Verified the map with only the found capabilities, its page, and the rows')
} finally {
  await b?.close()
  server.kill()
}
