import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { browser } from '../tools/browser.mjs'
import { layout, renderSvg, frames } from '../dist/index.js'

const remote = process.env.CAPVIZ_PAGES_URL
const server = remote
  ? null
  : spawn(process.execPath, ['tools/serve.mjs', '--pages'], {
      windowsHide: true,
      env: { ...process.env, PORT: '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
let b
try {
  const base =
    remote ??
    String((await once(server.stdout, 'data'))[0])
      .trim()
      .split(' ')[1]
  b = await browser()
  const page = await b.newPage({ reducedMotion: 'reduce' })
  page.setDefaultTimeout(15000)
  const issues = []
  page.on('pageerror', (e) => issues.push(String(e)))
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + r.url())
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http') && !r.url().startsWith(base)) issues.push('Outside project: ' + r.url())
  })
  await page.goto(base)
  await page.waitForSelector('#example[src^="blob:"]')
  await page.evaluate(() => document.fonts.ready)
  const social = await page.locator('meta[property="og:image"]').getAttribute('content')
  assert.equal(social, 'https://thomasrohde.github.io/CapViz/preview.png')
  const cover = await page.request.get(base + 'preview.png')
  assert.equal(cover.status(), 200)
  const bytes = await cover.body()
  assert.equal(bytes.readUInt32BE(16), 1200)
  assert.equal(bytes.readUInt32BE(20), 630)
  for (const width of [320, 375, 390, 540, 650, 760, 768, 820, 980, 1100, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'overflow at ' + width,
    )
    assert.ok(
      await page.locator('.drawing').evaluate((el) => el.scrollWidth === el.clientWidth),
      'clipped preview at ' + width,
    )
    if (width === 390) {
      await page.click('#zoom')
      assert.ok(await page.locator('.drawing').evaluate((el) => el.scrollWidth > el.clientWidth))
      await page.click('#zoom')
    }
  }
  console.log('Site fits 13 viewport widths, including mobile map zoom')
  await page.setViewportSize({ width: 1280, height: 880 })
  for (const id of ['telecom', 'airline', 'factory', 'port']) {
    const model = JSON.parse(readFileSync('data/' + id + '.json', 'utf8'))
    await page.locator('[data-model=' + id + ']').click()
    for (const target of Object.keys(frames)) {
      await page.selectOption('#frame', target)
      const download = 'capviz-' + id + '-' + target.replace(':', 'x') + '.svg'
      await page.waitForSelector('#save[download="' + download + '"]:visible')
      const url = new URL(await page.locator('#open').getAttribute('href'), base)
      assert.equal(url.searchParams.get('model'), id)
      assert.equal(url.searchParams.get('frame'), target)
      const svg = await page.locator('#example').evaluate(async (img) => {
        await img.decode()
        return (await fetch(img.src)).text()
      })
      assert.ok(svg === renderSvg(layout(model, { frame: frames[target] })), id + ' ' + target)
      assert.equal(
        await page.locator('#example').getAttribute('src'),
        await page.locator('#save').getAttribute('href'),
      )
    }
  }
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')])
  assert.equal(file.suggestedFilename(), 'capviz-port-A4.svg')
  assert.ok(readFileSync(await file.path(), 'utf8').includes('Port operations'))
  console.log('All 16 example and frame combinations match the engine. Download verified.')
  await page.click('#open')
  await page.waitForSelector('#paneA .scene svg')
  assert.equal(await page.inputValue('#model'), 'port')
  assert.equal(await page.inputValue('#algorithm'), 'flush')
  assert.equal(new URL(page.url()).searchParams.get('frame'), 'A4')
  await page.click('a.brand')
  assert.equal(page.url(), base)
  await page.click('#how a[href^="workbench"]')
  await page.waitForSelector('#paneB .scene svg')
  assert.equal(await page.inputValue('#algorithmB'), 'auto')
  await page.goto(base + 'research/gallery/')
  const broken = await page.evaluate(async () => {
    const paths = new Set([...document.links].map((a) => a.href.split('#')[0].split('?')[0]))
    const statuses = await Promise.all(
      [...paths].map(async (url) => [url, (await fetch(url, { method: 'HEAD' })).status]),
    )
    return statuses.filter(([, status]) => status !== 200)
  })
  assert.deepEqual(broken, [])
  await page.goto(base + 'research/gallery/review.html?model=bakery&frame=1:1')
  await page.waitForSelector('#sheet svg')
  assert.equal(await page.locator('#sheet svg').count(), 3)
  assert.deepEqual(issues, [])
  console.log('Workbench, Auto comparison, gallery and blind review passed at ' + base)
} finally {
  server?.kill()
  await b?.close()
}
