import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { browser } from '../tools/browser.mjs'
import { createAtlas, fromTable, overview, parseTable } from '../dist/capviz.js'
import { checks as docs } from './site/docs.mjs'
import { checks as play } from './site/play.mjs'
import { checks as templates } from './site/templates.mjs'
import { checks as viewPages } from './site/views.mjs'

const remote = process.env.CAPVIZ_PAGES_URL
const server = remote
  ? null
  : spawn(process.execPath, ['tools/serve.mjs', '--pages'], {
      windowsHide: true,
      env: { ...process.env, PORT: '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
let b
const issues = []

// A page that reports each error, each missing file and each request to another host.
async function tab(base, options) {
  const page = await b.newPage(options)
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => issues.push(String(e)))
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + r.url())
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http') && !r.url().startsWith(base)) issues.push('Outside project: ' + r.url())
  })
  return page
}
async function ready(page, base) {
  await page.goto(base)
  await page.waitForSelector('html[data-ready]', { state: 'attached' })
}
// Go to a place in a section, as a reader does with the scroll wheel.
async function look(page, selector, screens = 0) {
  await page.evaluate(
    ([s, n]) => {
      const { top } = document.querySelector(s).getBoundingClientRect()
      scrollTo({ top: top + scrollY + n * innerHeight, behavior: 'instant' })
    },
    [selector, screens],
  )
  await page.waitForTimeout(150)
}
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

async function links(base) {
  const page = await tab(base, { reducedMotion: 'reduce' })
  await ready(page, base)
  const social = await page.locator('meta[property="og:image"]').getAttribute('content')
  assert.equal(social, 'https://thomasrohde.github.io/CapViz/preview.png')
  const cover = await (await page.request.get(base + 'preview.png')).body()
  assert.equal(cover.readUInt32BE(16), 1200)
  assert.equal(cover.readUInt32BE(20), 630)

  const film = page.locator('#movie')
  assert.equal(await film.getAttribute('preload'), 'none')
  await page.waitForFunction(() => {
    const v = document.querySelector('#movie')
    v.preload = 'metadata'
    return v.readyState > 0
  })
  assert.ok(Math.abs((await film.evaluate((v) => v.duration)) - 86.4) < 0.3, 'length of the film')
  assert.ok((await film.evaluate((v) => v.textTracks.length)) > 0, 'the film has captions')

  // Each link to a page of this project opens.
  const broken = await page.evaluate(async (base) => {
    const local = new Set(
      [...document.links].map((a) => a.href.split('#')[0]).filter((u) => u.startsWith(base)),
    )
    const states = await Promise.all([...local].map(async (u) => [u, (await fetch(u)).status]))
    return states.filter(([, status]) => status !== 200)
  }, base)
  assert.deepEqual(broken, [])
  await page.close()
  console.log('Links, link picture and film are complete')
}

async function widths(base) {
  const page = await tab(base, { reducedMotion: 'reduce' })
  await ready(page, base)
  for (const width of [320, 375, 390, 540, 650, 760, 768, 820, 980, 1100, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    assert.ok(await fits(page), 'overflow at ' + width)
    const covered = await page.evaluate(() => {
      const box = (el) => el.getBoundingClientRect()
      const tiles = [...document.querySelectorAll('.tile:not(.more)')].map(box)
      return tiles.some((a, i) =>
        tiles
          .slice(i + 1)
          .some(
            (b) =>
              a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1,
          ),
      )
    })
    assert.ok(!covered, 'tiles overlap at ' + width)
  }
  await page.close()
  console.log('The page fits 13 widths')
}

// The scroll moves one set of capabilities through all chapters.
async function story(base, options, name) {
  const page = await tab(base, options)
  await ready(page, base)
  const model = JSON.parse(readFileSync('models/retail-bank.json', 'utf8'))
  const count = (nodes) => nodes.reduce((n, node) => n + (node.children ? count(node.children) : 1), 0)
  assert.equal(
    await page.locator('[data-fact=capabilities]').first().textContent(),
    String(count(model.roots)),
  )
  const seen = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#layers > div')]
        .filter((el) => el.style.visibility !== 'hidden')
        .map((el) => el.querySelectorAll('[data-cap]').length),
    )
  for (const view of ['map', 'territory', 'iris', 'shockwave', 'fog', 'sealevel']) {
    await look(page, `[data-view=${view}]`)
    const layers = await seen()
    assert.equal(layers.length, 1, view + ' shows alone')
    assert.ok(layers[0] >= count(model.roots), view + ' shows each capability')
    assert.ok(await fits(page), view + ' has no overflow')
  }
  const number = async (id) => Number(await page.locator(id).textContent())
  for (const [view, id, up] of [
    ['shockwave', '#shockCount', true],
    ['fog', '#fogCount', false],
    ['sealevel', '#seaCount', false],
  ]) {
    await look(page, `[data-view=${view}]`)
    const start = await number(id)
    await look(page, `[data-view=${view}]`, 1.9)
    const end = await number(id)
    assert.ok(up ? end > start : end < start, `${view} changes with the scroll: ${start} to ${end}`)
  }
  // Between two chapters the shapes are on the canvas.
  if (options.reducedMotion !== 'reduce') {
    await look(page, '[data-view=territory]', -0.5)
    const drawn = await page.locator('#flight').evaluate((c) => {
      const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
      return data.some((v) => v)
    })
    assert.ok(drawn, 'shapes move between chapters')
  }
  await page.close()
  console.log('Story passed: ' + name)
}

async function tools(base) {
  const page = await tab(base, { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' })
  await ready(page, base)

  // The wall, and the data that each view needs
  await look(page, '#views')
  assert.equal(await page.locator('.tile[data-view]').count(), 22)
  assert.match(await page.locator('#openCount').textContent(), /^All 22 /)
  for (const box of await page.locator('#have input:not(:disabled)').all()) await box.uncheck()
  const names = Number((await page.locator('#openCount').textContent()).split(' ')[0])
  assert.ok(names > 0 && names < 22, names + ' views need only names')
  assert.equal(await page.locator('.tile[data-view]:not(.shut)').count(), names)
  for (const box of await page.locator('#have input:not(:disabled)').all()) await box.check()

  // The viewer shows each view, and the keyboard moves between them.
  await page.locator('.tile[data-view]').first().click()
  const titles = new Set()
  for (let i = 0; i < 22; i++) {
    await page.waitForSelector('#viewerSheet svg [data-cap]')
    titles.add(await page.locator('#viewerName').textContent())
    assert.match(await page.locator('#viewerOpen').getAttribute('href'), /^atlas\/\?view=/)
    await page.locator('#viewerNext').click()
  }
  assert.equal(titles.size, 22)
  await page.keyboard.press('Escape')
  assert.ok(await page.locator('#viewer').isHidden())

  // Your own names
  await look(page, '#yours')
  await page.fill(
    '#outline',
    'Bakery\n  Knead: 4\n  Bake: 9\nShop\n  Sell bread: 5\n  <img src=x onerror=alert(1)>',
  )
  await page.waitForFunction(() => document.querySelectorAll('#yoursSheet [data-cap]').length >= 4)
  assert.equal(await page.locator('#yoursSheet img').count(), 0, 'names are text, not markup')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#yoursSave')])
  assert.match(readFileSync(await file.path(), 'utf8'), /^<svg[\s\S]*Knead/)

  // The code on the page is the code that made the picture.
  await look(page, '#code')
  for (const button of await page.locator('#codeTabs button').all()) {
    await button.click()
    await page.waitForSelector('#codeSheet svg')
    assert.match(await page.locator('#source').textContent(), /from 'capviz'/)
  }
  // The posters
  const [poster] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#prints button').first().click(),
  ])
  assert.match(poster.suggestedFilename(), /^capviz-.*\.svg$/)
  await page.close()
  console.log(`Wall, viewer, playground, code and posters passed. ${names} views need only names.`)
}

// The clip of the app, and the numbers in the text beside it.
async function clip(base) {
  const table = parseTable(readFileSync('models/airline.tsv', 'utf8'))
  const atlas = createAtlas(fromTable(table, { name: 'Airline' }))
  assert.equal(atlas.leaves.length, 19, 'the text says 19 rows')
  assert.equal(overview(atlas).filter((v) => v.ready).length, 17, 'the title says seventeen views')
  const page = await tab(base, { viewport: { width: 1280, height: 860 } })
  await ready(page, base)
  const film = page.locator('#clip')
  assert.equal(await film.evaluate((v) => v.readyState), 0, 'the clip waits until it is in sight')
  await look(page, '.clip')
  await page.waitForFunction(() => document.querySelector('#clip').currentTime > 0.3)
  const last = page.locator('#clipSteps button').last()
  const at = Number(await last.getAttribute('data-at'))
  await last.click()
  await page.waitForFunction((t) => document.querySelector('#clip').currentTime >= t, at)
  assert.ok((await film.evaluate((v) => v.duration)) > at + 4)
  await page.click('#clipHold')
  assert.ok(await film.evaluate((v) => v.paused))
  await page.close()

  // A reader who wants less movement starts the clip.
  const calm = await tab(base, { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' })
  await ready(calm, base)
  await look(calm, '.clip')
  await calm.waitForTimeout(400)
  assert.ok(await calm.locator('#clip').evaluate((v) => v.paused && v.currentTime === 0))
  await calm.click('#clipHold')
  await calm.waitForFunction(() => document.querySelector('#clip').currentTime > 0.1)
  await calm.close()
  console.log('The clip of the app plays, moves to a step and stops')
}

async function music(base) {
  const page = await tab(base, { viewport: { width: 1280, height: 860 } })
  await ready(page, base)
  await look(page, '#score')
  const text = await page.locator('#listen').textContent()
  await page.click('#listen')
  await page.waitForFunction((t) => document.querySelector('#listen').textContent !== t, text)
  await page.waitForTimeout(1200)
  await page.click('#listen')
  await page.waitForFunction((t) => document.querySelector('#listen').textContent === t, text)
  await page.close()
  console.log('The journey plays and stops')
}

async function others(base) {
  const page = await tab(base, { reducedMotion: 'reduce' })
  await page.goto(base + 'workbench/')
  await page.waitForSelector('#paneA .scene svg')
  await page.click('a.brand')
  assert.equal(page.url(), base)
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
  await page.close()
  console.log('Workbench, gallery and blind review passed')
}

try {
  const base =
    remote ??
    String((await once(server.stdout, 'data'))[0])
      .trim()
      .split(' ')[1]
  b = await browser()
  const desk = { viewport: { width: 1440, height: 900 } }
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
  const checks = {
    links: () => links(base),
    widths: () => widths(base),
    desktop: () => story(base, desk, 'desktop'),
    phone: () => story(base, phone, 'phone'),
    calm: () => story(base, { ...desk, reducedMotion: 'reduce' }, 'reduced motion'),
    tools: () => tools(base),
    clip: () => clip(base),
    music: () => music(base),
    others: () => others(base),
  }
  // The pages below the home page have their own checks: node tests/pages.mjs docs
  const parts = { views: viewPages, templates, play, docs }
  for (const [part, list] of Object.entries(parts))
    checks[part] = async () => {
      for (const check of Object.values(list)) await check({ base, tab, ready })
    }
  // Name one or more checks to run only those: node tests/pages.mjs phone music
  const names = process.argv.slice(2)
  for (const name of names.length ? names : Object.keys(checks)) await checks[name]()
  assert.deepEqual(issues, [])
  console.log('Site passed at ' + base)
} finally {
  server?.kill()
  await b?.close()
}
