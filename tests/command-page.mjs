// The page of `capviz draw --out page.html` in Chromium: it works from the disk, without a network.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { browser as start } from '../tools/browser.mjs'

const folder = mkdtempSync(join(tmpdir(), 'capviz-page-'))
const browser = await start()
try {
  const file = join(folder, 'page.html')
  const words = ['draw', 'sample:retail-bank', '--view', 'territory,iris,outage', '--out', file]
  const { status, stderr } = spawnSync(process.execPath, ['dist/bin/capviz.mjs', ...words], {
    encoding: 'utf8',
  })
  assert.equal(status, 0, stderr)

  for (const width of [1280, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 860 }, offline: true })
    const page = await context.newPage()
    page.setDefaultTimeout(10_000)
    const faults = []
    page.on('pageerror', (e) => faults.push(String(e)))
    page.on('console', (m) => m.type() === 'error' && faults.push(m.text()))
    page.on('request', (r) => /^(file|data|blob):/.test(r.url()) || faults.push('It asks for ' + r.url()))
    await page.goto(pathToFileURL(file).href)
    await page.waitForSelector('#map svg text')
    const title = page.locator('h1')
    const buttons = page.locator('#views button')
    assert.equal(await title.textContent(), 'Where does the money go?')
    assert.equal(await buttons.count(), 3)
    assert.ok(
      await page.evaluate(() => document.fonts.check("16px 'DM Sans'")),
      'The fonts are in the page',
    )
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `${width} pixels`,
    )

    // A sentence shows its capabilities in the picture.
    const said = page.locator('#findings button')
    assert.match(await said.first().textContent(), /^Five capabilities take/)
    await said.first().click()
    assert.equal(await said.first().getAttribute('aria-pressed'), 'true')

    await buttons.nth(2).click()
    assert.equal(await title.textContent(), 'What happens, hour by hour, when this stops?')
    await page.waitForFunction(() =>
      /stops for 8 hours/.test(document.querySelector('#findings').textContent),
    )
    assert.equal(await page.locator('#findings [aria-pressed="true"]').count(), 0)
    assert.equal(new URL(page.url()).hash, '#outage')
    await page.reload()
    assert.equal(await title.textContent(), 'What happens, hour by hour, when this stops?')
    assert.deepEqual(faults, [], `${width} pixels`)
    await context.close()
  }
  console.log('The page of the command line works at 1280 and 390 pixels, without a network.')
} finally {
  await browser.close()
  rmSync(folder, { recursive: true, force: true })
}
