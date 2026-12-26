import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

// A model with 3,000 capabilities in Atlas: open, go up, search, zoom, levels and the editor.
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
  const open = async (address, options) => {
    const page = await b.newPage({ viewport: { width: 1440, height: 900 }, ...options })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(String(e.stack)))
    await page.goto(base + 'atlas/' + address)
    await page.waitForFunction(() => window.atlasApp?.view().scene)
    return page
  }
  const page = await open('?model=universal-bank&view=map&theme=light')
  const at = (key) => page.waitForFunction(() => 1).then(() => new URL(page.url()).searchParams.get(key))
  const path = () => page.locator('#stage-a .cv-path').innerText()
  const still = () =>
    page.waitForFunction(() => {
      const h = window.atlasApp.view()
      return !h.transition && !h.land
    })
  const spot = (id) =>
    page.evaluate((id) => {
      const box = document
        .querySelector(
          '#stage-a .cv-figure [data-cap="' +
            id +
            '"] [data-mark], #stage-a .cv-figure [data-cap="' +
            id +
            '"] rect',
        )
        .getBoundingClientRect()
      return [box.x + box.width / 2, box.y + box.height / 2]
    }, id)
  const focus = (id) => page.waitForFunction((id) => window.atlasApp.view().focus === id, id)

  // The first level that fits, and one level more or less.
  assert.match(await path(), /90 capabilities at level 2 of 5\. 3,073 on all levels\./)
  await page.click('[aria-label="Show one level less"]')
  assert.match(await path(), /12 capabilities at level 1 of 5\. 3,073 on all levels\./)
  assert.equal(await at('levels'), '1')
  await still()
  await page.click('[aria-label="Show one level more"]')
  await still()
  assert.match(await path(), /90 capabilities at level 2 of 5/)

  // Open with a double click, by the button and by the keys. Go up in the path, by the key and by Back.
  await page.mouse.dblclick(...(await spot('5.3')))
  await focus('5.3')
  await still()
  assert.match(await path(), /Payments[\s/]+Card payments[\s\S]*34 capabilities at the lowest level/)
  assert.equal(await at('focus'), '5.3')
  await page.locator('#stage-a .cv-path button', { hasText: 'Payments' }).first().click()
  await focus('5')
  await still()
  // A key does not wait for the end of a movement.
  await page.focus('#stage-a .cv-stage')
  await page.mouse.dblclick(...(await spot('5.3')))
  await focus('5.3')
  assert.ok(await page.evaluate(() => window.atlasApp.view().transition), 'the picture does not move')
  await page.keyboard.press('Backspace')
  await focus('5')
  await still()
  await page.keyboard.press('Backspace')
  await focus(null)
  await still()
  assert.equal(await page.evaluate(() => window.atlasApp.view().selected), '5')
  await page.goBack()
  await focus('5')
  await page.goBack()
  await focus('5.3')
  // A search with another capability selected: the address has the one that it found.
  await page.evaluate(() => window.atlasApp.view().options.onSelect('5.3.1'))

  // The search finds a capability of the last level and shows it.
  await page.keyboard.press('/')
  await page.keyboard.type('retail card settlement')
  assert.match(
    await page.locator('.ask-row.name').first().innerText(),
    /Level 5.*Payments \/ Card payments/s,
  )
  await page.keyboard.press('Enter')
  // The list goes away in one frame, and the picture starts in the next one.
  await page.waitForFunction(() => window.atlasApp.view().selected)
  await still()
  const found = await page.evaluate(() => window.atlasApp.view().selected)
  assert.ok(await page.locator('#stage-a .cv-rings [vector-effect]').count(), 'no ring for ' + found)
  assert.match(await page.locator('#notes h2.name').innerText(), /Retail card settlement/)
  assert.equal(await at('select'), found)
  // The panel and the path count the same thing for one group.
  await page.evaluate(() => window.atlasApp.view().options.onSelect('5.3'))
  assert.match(
    await page.locator('#notes .capability').innerText(),
    /\d+ capabilities, 34 at the lowest level\. Values are combined\./,
  )

  // Each view that can show the model draws it at once.
  for (const id of await page.evaluate(() => window.atlasApp.views)) {
    const time = await page.evaluate((id) => {
      const begin = performance.now()
      window.atlasApp.view().update({ view: id, focus: null, motion: 0 })
      return performance.now() - begin
    }, id)
    assert.ok(time < 2500, id + ' took ' + Math.round(time) + ' ms')
    assert.ok(await page.locator('#stage-a [data-cap]').count(), id)
  }

  // The deep map: one zoom from the full model to the last level, and the path follows.
  await page.evaluate(() => window.atlasApp.view().update({ view: 'deep', selected: null, focus: null }))
  await still()
  await page.mouse.move(...(await spot('9.4')))
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, -240)
    await page.waitForTimeout(16)
  }
  await page.waitForFunction(() => window.atlasApp.view().focus?.startsWith('9.4'))
  const near = await page.evaluate(() => {
    const h = window.atlasApp.view()
    return { names: document.querySelectorAll('#stage-a .cv-sheet text').length, zoom: h.zoom.width }
  })
  assert.ok(near.names > 0 && near.zoom < 120, JSON.stringify(near))
  // A box keeps its element during a zoom, so nothing blinks.
  await page.evaluate(() => {
    window.atlasApp.view().open('9.4')
  })
  await still()
  await page.evaluate(() => {
    window.kept = document.querySelector('#stage-a [data-cap="9.4"]')
    window.atlasApp.view().up()
  })
  await still()
  assert.ok(await page.evaluate(() => window.kept === document.querySelector('#stage-a [data-cap="9.4"]')))
  assert.equal(await page.evaluate(() => window.atlasApp.view().focus), '9')
  // Another view opens at the same part.
  await page.evaluate(() => window.atlasApp.go('map'))
  await still()
  assert.match(await path(), /Compliance and financial crime/)

  // The editor has only the rows that the screen shows.
  await page.evaluate(() => window.atlasApp.view().open(null))
  await still()
  await page.click('#table-open')
  await page.click('[aria-label="Show all levels"]')
  assert.ok((await page.locator('#table .ed-row').count()) < 100)
  await page.evaluate(() => window.atlasApp.view().reveal('12.4.1'))
  await page.close()

  // Two fingers on a phone zoom the deep map. One finger still moves the page.
  const phone = await open('?model=universal-bank&view=deep', {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const pinch = await phone.evaluate(async () => {
    const h = window.atlasApp.view()
    const r = h.stage.getBoundingClientRect()
    const at = [r.x + r.width / 2, r.y + r.height / 3]
    const send = (type, id, x) =>
      h.stage.querySelector('.cv-sheet').dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          pointerType: 'touch',
          clientX: x,
          clientY: at[1],
          bubbles: true,
        }),
      )
    const before = getComputedStyle(h.stage).touchAction
    send('pointerdown', 1, at[0] - 20)
    send('pointerdown', 2, at[0] + 20)
    for (let d = 20; d < 150; d += 10) {
      send('pointermove', 1, at[0] - d)
      send('pointermove', 2, at[0] + d)
      await new Promise(requestAnimationFrame)
    }
    send('pointerup', 1, at[0])
    send('pointerup', 2, at[0])
    await new Promise((done) => setTimeout(done, 300))
    return {
      before,
      zoom: h.zoom?.width,
      all: h.scene.figure.width,
      after: getComputedStyle(h.stage).touchAction,
    }
  })
  assert.equal(pinch.before, 'pan-y')
  assert.equal(pinch.after, 'none')
  assert.ok(pinch.zoom < pinch.all / 3, JSON.stringify(pinch))

  // A list of names without levels, which a person copies from a sheet.
  const list = await open('?theme=light')
  await list.click('#own-open')
  const names = Array.from({ length: 1000 }, (_, i) => 'Capability number ' + i + '\t' + (1 + (i % 90)))
  await list.locator('#own textarea').evaluate(
    (area, rows) => {
      area.value = rows
      area.dispatchEvent(new Event('input', { bubbles: true }))
    },
    ['Capability\tCost', ...names].join('\n'),
  )
  await list.click('text=Show my map')
  await list.waitForFunction(() => window.atlasApp.view().scene?.places.size === 1000)
  assert.equal(await list.evaluate(() => window.atlasApp.view().view.id), 'map')
  for (const id of ['territory', 'balance', 'map']) {
    await list.click('#rail [data-open="' + id + '"]')
    await list.waitForFunction((id) => window.atlasApp.view().view.id === id, id)
    await list.waitForFunction(() => window.atlasApp.view().scene.places.size > 0)
  }
  await list.close()

  assert.deepEqual(errors, [])
  console.log(
    'Atlas shows a model with 3,000 capabilities: levels, path, search, zoom, editor, phone and a list without levels pass',
  )
} finally {
  await b?.close()
  server.kill()
}
