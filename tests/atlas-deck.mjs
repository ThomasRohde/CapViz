import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

// Small things that cost a person time: a reload in the deck, a fast double click, the picture after the editor, the
// phone, the dark theme, and an own title above a number that is different now.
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
  const open = async (width, height, query) => {
    const page = await (await b.newContext({ viewport: { width, height } })).newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => errors.push(String(e.stack ?? e)))
    await page.goto(base + 'atlas/?' + query)
    await page.waitForFunction(() => window.atlasApp?.view().scene)
    await page.waitForFunction(() => !document.querySelector('.cv-old'))
    return page
  }
  const text = (page, q) => page.locator(q).first().textContent()

  // A fast double click does one thing ----------------------------------------------------------------
  const page = await open(1440, 900, 'view=iris&theme=light')
  await page.waitForSelector('#headline-rows:not([hidden])')
  await page.dblclick('#headline-rows')
  await page.waitForSelector('#rows [data-row]')
  await page.waitForTimeout(300)
  assert.ok(await page.locator('#rows').isVisible())
  await page.click('#rows .close')
  await page.dblclick('#deck-add')
  await page.waitForSelector('#deck-add.in')
  await page.waitForTimeout(300)
  assert.equal(await page.locator('.deck-list').count(), 0)
  assert.equal(await text(page, '#deck-open i'), '1')

  // A reload in the deck shows the deck again ---------------------------------------------------------
  await page.click('#deck-open')
  await page.waitForSelector('.deck-list')
  const sentence = await page.inputValue('.paper-head')
  assert.ok(sentence)
  await page.evaluate(() => window.atlasApp.work.flush())
  await page.reload()
  await page.waitForSelector('.deck-list')
  assert.equal(await page.inputValue('.paper-head'), sentence)

  // An own title keeps the number of CapViz, and a new number is not silent ------------------------------
  const before = await page.inputValue('.paper-head')
  await page.fill('.paper-head', 'We must act now')
  await page.waitForFunction(() => /own words/.test(document.querySelector('.deck-check').textContent))
  const slide = () => page.evaluate(() => window.atlasApp.work.extra.get('deck').slides[0])
  assert.equal((await slide()).said, before)
  assert.equal(await page.locator('.deck-news').isVisible(), false)
  // The capability with the largest gap reaches its target.
  const gap = await page.evaluate(async () => {
    const { atlas } = window.atlasApp.stage
    const gaps = atlas.full.leaves.map((n) => [n.data.target - n.data.maturity, n.id, n.data.target])
    const [, id, target] = gaps.filter(([g]) => g > 0).sort((x, y) => y[0] - x[0])[0]
    await window.atlasApp.work.edit([{ do: 'set', id, values: { maturity: target } }], 'Test')
    return id
  })
  assert.ok(gap)
  await page.waitForSelector('.deck-news >> text=One slide with your own headline needs a look.')
  assert.equal(await text(page, '.deck-list em'), 'Look')
  assert.match(await text(page, '.deck-check'), /Look: .*(was \S+ and is \S+ now|It says now: )/)
  assert.equal(await page.inputValue('.paper-head'), 'We must act now')
  await page.click('.deck-check >> text=Keep my headline')
  await page.waitForFunction(() => !document.querySelector('.deck-list em'))
  assert.notEqual((await slide()).said, before)
  assert.equal((await slide()).headline, 'We must act now')
  await page.click('#deck-open')

  // After a change in the editor, the picture is the one from before ----------------------------------------
  const large = await open(1440, 900, 'view=map&theme=light&model=universal-bank')
  await large.click('#ask')
  await large.keyboard.type('What is our total run cost?')
  await large.waitForSelector('#ask-list:not([aria-busy]) .ask-row.fact')
  await large.keyboard.press('Enter')
  await large.waitForFunction(() => /^The total/.test(document.querySelector('#headline').textContent))
  const place = () =>
    large.evaluate(() => {
      const { view, focus, asked, detail } = window.atlasApp.stage.look
      return { view, focus, asked, detail }
    })
  const was = await place()
  assert.ok(was.asked)
  await large.click('#table-open')
  await large.waitForSelector('body.editing')
  // The editor selects a capability of the lowest level, and the view beside it goes there.
  const deep = await large.evaluate(() => {
    const { atlas } = window.atlasApp.stage
    return atlas.full.leaves.find((n) => n.path?.length > 3 || n.parent?.parent?.parent).id
  })
  await large.evaluate((id) => window.atlasApp.stage.select(id), deep)
  await large.waitForFunction(
    () => window.atlasApp.stage.look.focus !== undefined || window.atlasApp.view().focus,
  )
  await large.click('#table-open')
  await large.waitForSelector('body:not(.editing)')
  await large.waitForFunction(() => /^The total/.test(document.querySelector('#headline').textContent))
  assert.deepEqual(await place(), was)

  // A phone ---------------------------------------------------------------------------------------------
  const phone = await open(390, 844, 'view=iris&theme=dark&model=universal-bank')
  await phone.click('#ask')
  await phone.keyboard.type('What is our total run cost?')
  await phone.waitForSelector('#ask-list:not([aria-busy]) .ask-row.fact')
  await phone.keyboard.press('Enter')
  await phone.waitForSelector('#rows [data-row]')
  await phone.click('#rows .close')
  await phone.waitForSelector('#rows', { state: 'hidden' })
  // The answer is on the screen again.
  const top = await phone.locator('#headline').evaluate((e) => e.getBoundingClientRect().top)
  assert.ok(top >= 0 && top < 844, String(top))
  await phone.click('#deck-add')
  await phone.waitForSelector('#deck-add.in')
  await phone.click('#deck-open')
  await phone.waitForSelector('.deck-list')
  await phone.fill('.deck-title', 'Universal bank: business capability model of the year')
  assert.ok(await phone.locator('.deck-title').evaluate((e) => e.scrollWidth <= e.clientWidth))
  // The words of a long question end before the button that clears them.
  await phone.fill(
    '#ask',
    'Which capabilities of Payments have the largest gap to their target and cost the most',
  )
  const room = await phone.evaluate(() => {
    const field = document.querySelector('#ask')
    const wipe = document.querySelector('.ask-field .wipe').getBoundingClientRect()
    return (
      wipe.left - (field.getBoundingClientRect().right - parseFloat(getComputedStyle(field).paddingRight))
    )
  })
  assert.ok(room >= 0, String(room))

  // The help texts in the empty fields are easy to read in the dark theme too --------------------------------
  const weak = await phone.evaluate(() => {
    const light = ([r, g, b]) => {
      const f = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const pixel = (colors) => {
      canvas.clearRect(0, 0, 1, 1)
      for (const c of colors) {
        canvas.fillStyle = c
        canvas.fillRect(0, 0, 1, 1)
      }
      return canvas.getImageData(0, 0, 1, 1).data
    }
    const out = []
    for (const e of document.querySelectorAll('#deck :is(input, textarea)')) {
      if (!e.placeholder || !e.offsetParent) continue
      const grounds = []
      for (let up = e; up; up = up.parentElement) grounds.unshift(getComputedStyle(up).backgroundColor)
      const [ground, ink] = [
        light(pixel(grounds)),
        light(pixel([...grounds, getComputedStyle(e, '::placeholder').color])),
      ]
      const contrast = (Math.max(ground, ink) + 0.05) / (Math.min(ground, ink) + 0.05)
      out.push([e.placeholder, contrast])
    }
    return out
  })
  assert.ok(weak.length >= 3, JSON.stringify(weak))
  assert.deepEqual(
    weak.filter(([, c]) => c < 4.5),
    [],
  )
  assert.deepEqual(errors, [])
  console.log('Verified the deck after a reload and new data, the editor, the phone and the dark theme')
} finally {
  await b?.close()
  server.kill()
}
