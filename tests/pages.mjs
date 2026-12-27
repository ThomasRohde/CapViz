import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { browser, engine } from '../tools/engine.mjs'
import { createAtlas, fromTable, overview, parseTable, simulate, views } from '../dist/capviz.js'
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
/** The files that each page still waits for. */
const waiting = new WeakMap()

// A page that reports each error, each missing file and each request to another host.
async function tab(base, options = {}) {
  // Playwright cannot make a phone of Firefox. A small window with a touch screen is the nearest.
  const { isMobile, ...rest } = options
  const page = await b.newPage(engine === 'firefox' ? rest : { ...rest, isMobile })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => {
    // WebKit reports this as an error. It only means that a size changed again, and comes in the next frame.
    if (e.message.startsWith('ResizeObserver loop')) return
    issues.push(`${page.url()} ${e.name}: ${e.message}\n${e.stack}`)
  })
  const files = new Set()
  waiting.set(page, files)
  page.on('request', (r) => files.add(r))
  for (const end of ['requestfinished', 'requestfailed']) page.on(end, (r) => files.delete(r))
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + r.url())
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http') && !r.url().startsWith(base)) issues.push('Outside project: ' + r.url())
  })
  return page
}
/** Why a page can stand still: a file that does not come, a script that does not end, or no new frame. */
async function stateOf(page) {
  const files = [...(waiting.get(page) ?? [])].map((r) => r.url())
  const soon = (work) =>
    Promise.race([work.catch((e) => e.message), new Promise((done) => setTimeout(done, 3000, 'no answer'))])
  const script = await soon(page.evaluate(() => 'answers, ' + document.readyState))
  const frame = await soon(
    page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done('comes')))),
  )
  return `${page.url()}: script ${script}, frame ${frame}, waits for ${files.length} files ${files.slice(0, 5).join(' ')}`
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
  // The sections below the story wait for the full library.
  if (!(await page.locator('#tale ' + selector).count()) && selector !== '#tale')
    await page.waitForSelector('html[data-all]', { state: 'attached' })
  await page.waitForTimeout(150)
}
/** How many capabilities feel the failure of the story after some hours, from the links of the model. */
function after(hours) {
  const atlas = createAtlas(JSON.parse(readFileSync('models/retail-bank.json', 'utf8')))
  const time = new Map([['payment-processing', 0]])
  for (const at of time.keys())
    for (const { from, to, delay = 1 } of atlas.links) {
      const h = time.get(at) + delay
      if (from.id !== at || h >= (time.get(to.id) ?? Infinity)) continue
      // A shorter way to a capability changes everything after it.
      time.delete(to.id)
      time.set(to.id, h)
    }
  return [...time.values()].filter((h) => h > 0 && h <= hours).length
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
    const holes = await page.evaluate(() => {
      const size = (el) => el.offsetWidth * el.offsetHeight
      return [...document.querySelectorAll('.ask')]
        .map(
          (ask) =>
            size(ask) - [...ask.querySelectorAll('header, .tile')].reduce((n, el) => n + size(el), 0),
        )
        .filter((rest) => rest > 9000).length
    })
    if (width > 820) assert.equal(holes, 0, 'the wall has no empty place at ' + width)
    // The words of a tile leave room for its picture.
    const low = await page.evaluate(() =>
      [...document.querySelectorAll('.tile[data-view]')]
        .filter((tile) => tile.querySelector('.art').offsetHeight < tile.offsetHeight * 0.3)
        .map((tile) => tile.dataset.view),
    )
    assert.deepEqual(low, [], 'pictures that are too small at ' + width)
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
  // The first chapter says that the bank is not real, and the count is exact for the time beside it.
  assert.match(await page.locator('[data-view=map] p').first().textContent(), /all its values are invented/)
  for (const screens of [0.5, 0.9, 1.1, 1.2, 1.3, 1.4, 1.45]) {
    await look(page, '[data-view=shockwave]', screens)
    const text = await page.locator('#shockTime').textContent()
    const [, n, unit] = / in (\w+) (hour|day|week)/.exec(text) ?? [null, '0', 'hour']
    const hours = (n === 'one' ? 1 : Number(n)) * { hour: 1, day: 24, week: 168 }[unit]
    assert.equal(await number('#shockCount'), after(hours), text)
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
  const all = views.length
  assert.equal(await page.locator('.tile[data-view]').count(), all)
  assert.match(await page.locator('#openCount').textContent(), new RegExp(`^All ${all} `))
  for (const box of await page.locator('#have input:not(:disabled)').all()) await box.uncheck()
  const names = Number((await page.locator('#openCount').textContent()).split(' ')[0])
  assert.ok(names > 0 && names < all, names + ' views need only names')
  assert.equal(await page.locator('.tile[data-view]:not(.shut)').count(), names)
  for (const box of await page.locator('#have input:not(:disabled)').all()) await box.check()

  // A large tile becomes a drawing, and the pictures of the other tiles are complete.
  await page.evaluate(() =>
    scrollTo({ top: document.querySelector('#wall').offsetTop, behavior: 'instant' }),
  )
  await page.waitForSelector('.tile.large .drawn svg [data-cap]')
  assert.ok((await page.locator('.tile:not(.large) svg').count()) === 0)
  const lost = await page.evaluate(async () => {
    const images = [...document.querySelectorAll('.tile img')]
    const states = await Promise.all(images.map(async (i) => (await fetch(i.src)).status))
    return images.filter((_, i) => states[i] !== 200).map((i) => i.src)
  })
  assert.deepEqual(lost, [])

  // The viewer shows each view, and the keyboard moves between them.
  await page.locator('.tile[data-view]').first().click()
  const titles = new Set()
  for (let i = 0; i < all; i++) {
    await page.waitForSelector('#viewerSheet svg [data-cap]')
    titles.add(await page.locator('#viewerName').textContent())
    assert.match(await page.locator('#viewerOpen').getAttribute('href'), /^atlas\/\?view=/)
    await page.locator('#viewerNext').click()
  }
  assert.equal(titles.size, all)
  await page.keyboard.press('Escape')
  assert.ok(await page.locator('#viewer').isHidden())

  // The story, the viewer and the app count the same good scores.
  await page.locator('.tile[data-view=fog]').click()
  const more = await page.locator('#viewerOpen').getAttribute('href')
  await page.keyboard.press('Escape')
  await look(page, '[data-view=fog]')
  const good = await page.locator('#fogCount').textContent()
  const app = await tab(base, { viewport: { width: 1440, height: 900 } })
  await app.goto(base + more)
  await app
    .getByText(new RegExp(`the values of ${good} of \\d+ capabilities`))
    .first()
    .waitFor()
  await app.close()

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
    assert.match(await page.locator('#source').textContent(), /from '@trohde\/capviz'/)
  }
  // The copy button always answers.
  await page.evaluate(() => (navigator.clipboard.writeText = () => Promise.reject(Error('refused'))))
  await page.click('#copy')
  await page.getByText('Selected. Copy it now').waitFor()
  assert.equal(
    await page.evaluate(() => String(getSelection()).trim()),
    (await page.locator('#source').textContent()).trim(),
  )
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
  assert.equal(overview(atlas).filter((v) => v.ready).length, 39, 'site/index.html says thirty-nine views')
  const page = await tab(base, { viewport: { width: 1280, height: 860 } })
  await ready(page, base)

  // The keyboard comes to the main buttons before the button that stops the views.
  const order = await page.evaluate(() =>
    [...document.querySelectorAll('#tale :is(a[href], button)')].map(
      (el) => el.id || el.textContent.trim(),
    ),
  )
  assert.deepEqual(order, ['Open the app', 'watch', 'Hear the story', 'hold', 'nowLink'])
  // The link in the opening shows the full film and starts it.
  await page.click('#watch')
  await page.waitForFunction(() => document.querySelector('#movie').currentTime > 0.1)
  const box = await page.locator('#movie').boundingBox()
  assert.ok(box.y >= 64 && box.y + box.height <= 860, 'the film is in the window')
  await page.locator('#movie').evaluate((v) => v.pause())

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

  // A phone gets the file of 5 MB only after a tap.
  const size = statSync('site/media/capviz-app.mp4').size / 1e6
  assert.ok(size > 4 && size < 6, 'site/js/clip.js says 5 MB')
  const phone = await tab(base, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const loaded = []
  phone.on('request', (r) => r.url().endsWith('.mp4') && loaded.push(r.url()))
  await ready(phone, base)
  await look(phone, '.clip')
  await phone.waitForTimeout(400)
  // WebKit on Linux asks for each film, but keeps no data of it. Safari has a different player.
  if (engine !== 'webkit') assert.deepEqual(loaded, [])
  const kept = await phone.evaluate(() =>
    [...document.querySelectorAll('video')].map((v) => v.readyState + v.buffered.length),
  )
  assert.deepEqual(kept, [0, 0])
  await phone.tap('#clipPlay')
  await phone.waitForFunction(() => document.querySelector('#clip').currentTime > 0.1)
  assert.ok(await phone.locator('#clipPlay').isHidden())
  await phone.close()
  console.log('The clip of the app plays, moves to a step and stops')
}

// The talks with an assistant: each question shows its answer, and then the picture changes.
async function ask(base) {
  for (const options of [
    { viewport: { width: 1280, height: 860 } },
    { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
  ]) {
    const page = await tab(base, options)
    // A link goes to this section, and stays there while the sections above it grow.
    await ready(page, base + '#ask')
    await page.waitForSelector('#askSheet svg')
    await page.waitForTimeout(1000)
    const { y } = await page.locator('#ask').boundingBox()
    assert.ok(Math.abs(y - 64) < 80, 'the section is at the top: ' + y)
    const view = (name) => page.waitForSelector(`#askSheet svg[aria-label^="${name}."]`)
    for (const [id, name, answer] of [
      ['stop', 'Outage', '10 other capabilities stop too'],
      ['board', 'Orchard', 'Wrote board.pptx'],
      ['cost', 'Territory map', 'engineering | Software engineering | 21.4'],
    ]) {
      await page.locator(`#askWhat [value=${id}]`).click()
      assert.equal(await page.locator('#ask .talk:visible').getAttribute('id'), 'ask-' + id)
      assert.ok(
        (await page.locator('#ask .talk:visible .run').allTextContents()).join().includes(answer),
        id,
      )
      await view(name)
      assert.ok(await fits(page))
    }
    await page.close()
  }
  console.log('An assistant answers three questions, and each answer changes the picture')
}

// The map of the large model: it comes late, it goes to one capability, and a search finds a name.
async function large(base) {
  const page = await tab(base, { viewport: { width: 1280, height: 860 } })
  const loaded = []
  page.on('request', (r) => r.url().endsWith('universal-bank.json') && loaded.push(r.url()))
  await ready(page, base)
  assert.deepEqual(loaded, [], 'the large model waits until the reader is near')
  await look(page, '#large')
  await page.waitForSelector('#deepFly:not(:disabled)')
  const { total } = createAtlas(JSON.parse(readFileSync('models/universal-bank.json', 'utf8')))
  const all = total.toLocaleString('en-GB')
  assert.ok((await page.locator('#large .text p').first().textContent()).includes(all))
  assert.ok((await page.locator('#deepSays').textContent()).includes(all))
  const count = async () => Number(await page.locator('#deepCount').textContent())
  const steps = () => page.locator('#deepPath li').count()
  const top = await count()
  assert.ok(top > 50 && top < 250, top + ' capabilities at the start')

  // The flight goes down four levels, and the reader can stop it.
  await page.click('#deepFly')
  await page.waitForFunction(() => document.querySelectorAll('#deepPath li').length === 5)
  assert.ok((await count()) < 40)
  await page.waitForFunction(() => document.querySelectorAll('#deepPath li').length === 1)
  await page.click('#deepFly')
  await page.waitForTimeout(100)
  const at = await count()
  await page.waitForTimeout(1500)
  assert.equal(await count(), at, 'the flight stops')
  assert.notEqual(at, top)
  await page.focus('#deepMap .cv-stage')
  await page.keyboard.press('Escape')
  await page.waitForFunction((n) => document.querySelector('#deepCount').textContent === String(n), top)

  await page.fill('#deepTools input', 'incident response')
  await page.locator('#deepTools li button').first().click()
  await page.waitForFunction(() => /Cyber security/.test(document.querySelector('#deepPath').textContent))
  assert.ok((await steps()) >= 3)
  await page.close()

  // Without movement, each step is one level.
  const calm = await tab(base, { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  await ready(calm, base)
  await look(calm, '#large')
  await calm.waitForSelector('#deepFly:not(:disabled)')
  await calm.click('#deepFly')
  for (const n of [2, 3])
    await calm.waitForFunction((n) => document.querySelectorAll('#deepPath li').length === n, n)
  assert.ok(await fits(calm))
  await calm.close()
  console.log(`The large map shows ${top} of ${all} capabilities, flies, stops and finds a name`)
}

// A file of the reader: from the button, from a drop, to a deck, and to the app.
async function files(base) {
  const page = await tab(base, { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' })
  const office = []
  page.on('request', (r) => /office\/(?!size)/.test(r.url()) && office.push(r.url()))
  await ready(page, base)
  await look(page, '#drop')
  assert.deepEqual(office, [], 'the code for Office files waits for a file')
  const note = page.locator('#fileNote')
  const shown = async (kind) => {
    await page.waitForFunction(
      (k) => new RegExp(k).test(document.querySelector('#fileNote').textContent),
      kind,
    )
    return note.textContent()
  }
  for (const name of ['harbour.xlsx', 'harbour-exchange.xml', 'harbour.archimate']) {
    await page.setInputFiles('#file', 'tests/files/' + name)
    assert.match(await shown(`^${name}.* views are open`), / of \d+ views/)
    await page.waitForSelector('#fileSheet svg [data-cap]')
  }
  await page.setInputFiles('#file', {
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]),
  })
  await shown('^photo.png does not open')
  assert.ok(await page.locator('#fileNote.bad').isVisible())

  // The file lands on another part of the page.
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(
      new File(['Domain,Capability,Cost\nBake,Knead,4\nBake,Rise,2\nSell,Take money,3'], 'bakery.csv'),
    )
    const send = (type) =>
      document
        .querySelector('.bar')
        .dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }))
    send('dragenter')
    if (document.querySelector('#dropAll').hidden) throw Error('no place for the file')
    send('drop')
  })
  assert.match(await shown('^bakery.csv'), /: 3 capabilities in 2 levels/)
  assert.ok(await page.locator('#dropAll').isHidden())

  const [deck] = await Promise.all([page.waitForEvent('download'), page.click('#fileDeck')])
  assert.equal(deck.suggestedFilename(), 'bakery.pptx')
  const zip = readFileSync(await deck.path()).toString('latin1')
  const slides = new Set(zip.match(/ppt\/slides\/slide\d+\.xml/g)).size
  assert.match(await shown('is ready'), new RegExp(`It has ${slides} slides`))
  await page.click('#fileApp')
  await page.waitForURL(/atlas.*model=own/)
  await page.getByText('Knead').first().waitFor()
  await page.close()
  console.log('Excel, ArchiMate and CSV files open, and go to PowerPoint and to the app')
}

// The hours after a failure: the text has the same numbers as the simulation of the library.
async function stop(base) {
  const atlas = createAtlas(JSON.parse(readFileSync('models/retail-bank.json', 'utf8')))
  const page = await tab(base, { viewport: { width: 1280, height: 860 } })
  await ready(page, base)
  await look(page, '#stopTitle')
  await page.waitForSelector('#stopSheet svg')
  await look(page, '#stopTells', -0.2)
  const clock = () => page.locator('#stopClock').textContent()
  await page.waitForFunction(() => document.querySelector('#stopClock').textContent !== '09:00')
  await page.click('#stopPlay')
  const at = await clock()
  await page.waitForTimeout(700)
  assert.equal(await clock(), at, 'the clock stops')
  const move = (hour) =>
    page.locator('#stopHour').evaluate((r, h) => {
      r.value = h
      r.dispatchEvent(new Event('input'))
    }, hour)
  const tells = () => page.locator('#stopTells').textContent()
  const buttons = await page.locator('#stopWhat button').all()
  assert.ok(buttons.length > 2)
  for (const button of buttons) {
    await button.click()
    const id = 'systems/' + (await button.getAttribute('value'))
    const run = simulate(atlas, { fail: { id, hours: 8 }, coldStart: 4 })
    const end = Math.max(...run.outages.map((o) => o.stops.at(-1).to))
    assert.equal(await page.locator('#stopHour').getAttribute('max'), String(end))
    await move(12)
    assert.equal(await clock(), '21:00')
    assert.match(await tells(), new RegExp(`but ${run.at(12).down.length} capabilities`))
    await move(end)
    assert.match(await tells(), new RegExp(`^All work again, ${end - 8} hours after`))
  }
  await page.close()
  console.log('Each system stops, and the clock and the count follow the simulation')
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

// What all pages share: the bar, the menu, the paper, the voice and the page for a wrong address.
async function frame(base) {
  const page = await tab(base, { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const open = () => page.locator('.menu').evaluate((m) => m.open)
  for (const path of ['', 'views/', 'docs/recipes/']) {
    await page.goto(base + path)
    if (!path) await page.waitForSelector('html[data-ready]', { state: 'attached' })
    const leave = {
      Escape: () => page.keyboard.press('Escape'),
      click: () => page.mouse.click(20, 700),
      Tab: async () => {
        for (let i = 0; i <= 6 && (await open()); i++) await page.keyboard.press('Tab')
      },
    }
    for (const [name, act] of Object.entries(leave)) {
      await page.click('.menu summary')
      assert.ok(await open())
      await act()
      assert.ok(!(await open()), `${name} closes the menu of /${path}`)
      if (name === 'Escape')
        assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Menu')
    }
    await page.setViewportSize({ width: 320, height: 700 })
    assert.ok(await fits(page), 'the bar fits 320 px')
    assert.ok((await page.locator('.bar .go').boundingBox()).height <= 44, '"Open the app" is on one line')
    await page.click('.menu summary')
    assert.ok((await page.locator('.menu div').boundingBox()).x >= 0, 'the full menu is in the window')
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ media: 'print' })
    assert.ok(await page.locator('.bar').isHidden())
    assert.ok(await page.locator('.skip').isHidden())
    await page.emulateMedia({ media: 'screen' })
    const icon = await page.locator('link[rel=apple-touch-icon]').evaluate((l) => l.href)
    assert.equal((await (await page.request.get(icon)).body()).readUInt32BE(16), 180)
  }

  // A wrong address, at any depth, gets the map of the site.
  const lost = await b.newPage({ viewport: { width: 390, height: 844 } })
  for (const [wrong, name] of [
    ['views/shokwave/', 'Shock wave'],
    ['nothing/like/this/at/all', null],
  ]) {
    assert.equal((await lost.goto(base + wrong)).status(), 404)
    assert.equal(await lost.locator('meta[name=robots]').getAttribute('content'), 'noindex')
    if (name) assert.equal(await lost.locator('#near a').textContent(), name)
    else assert.ok(await lost.locator('#near').isHidden())
    assert.ok(await fits(lost))
    const broken = await lost.evaluate(async () => {
      const local = [...document.links].map((a) => a.href).filter((u) => u.startsWith(location.origin))
      const files = [...document.querySelectorAll('link[href], script[src], img')]
      const all = new Set([...local, ...files.map((f) => f.src || f.href)].map((u) => u.split('#')[0]))
      const states = await Promise.all([...all].map(async (u) => [u, (await fetch(u)).status]))
      return states.filter(([u, status]) => status !== 200 && u !== location.href)
    })
    assert.deepEqual(broken, [])
    assert.ok((await lost.locator('#site a').count()) > views.length + 20)
  }
  await lost.close()
  await page.close()

  // The voice gives the focus back, and a new recording does not stop because an old one did.
  const talk = await tab(base, { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' })
  await ready(talk, base)
  await look(talk, '#views')
  await talk.locator('.tile[data-view=iris]').click()
  await talk.click('#viewerVoice')
  await talk.locator('.voiceBar button').press('Enter')
  assert.equal(await talk.evaluate(() => document.activeElement.id), 'viewerVoice')
  const both = await talk.evaluate(async () => {
    const { speak, stop } = await import('./js/voice.js')
    const first = speak('view/map')
    await new Promise((done) => setTimeout(done))
    speak('view/fog')
    const one = await first
    const pause = (ms) => new Promise((done) => setTimeout(done, ms))
    const bar = document.querySelector('.voiceBar')
    // The words come with the sound, and a slow computer needs some time for that. After it, they must stay.
    for (let i = 0; bar.hidden && i < 100; i++) await pause(100)
    await pause(600)
    const { hidden } = bar
    stop()
    return [one, hidden]
  })
  assert.deepEqual(both, [false, false])
  await talk.close()
  console.log('The menu closes, paper is clean, a wrong address helps, and the voice gives the focus back')
}

async function others(base) {
  const page = await tab(base, { reducedMotion: 'reduce' })
  await page.goto(base + 'workbench/')
  await page.waitForSelector('#paneA .scene svg')
  await page.click('a.brand')
  assert.equal(page.url(), base)
  // Firefox reports each file that a page did not get because the reader left it.
  await page.waitForSelector('html[data-ready]', { state: 'attached' })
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
    files: () => files(base),
    ask: () => ask(base),
    large: () => large(base),
    stop: () => stop(base),
    music: () => music(base),
    frame: () => frame(base),
    others: () => others(base),
  }
  // The pages below the home page have their own checks: node tests/pages.mjs docs
  const parts = { views: viewPages, templates, play, docs }
  for (const [part, list] of Object.entries(parts))
    for (const [name, check] of Object.entries(list))
      checks[part + '.' + name] = () => check({ base, tab, ready })
  // Name one or more checks to run only those: node tests/pages.mjs phone docs.search
  const names = process.argv.slice(2)
  const wanted = (name) => !names.length || names.includes(name) || names.includes(name.split('.')[0])
  for (const name of names)
    assert.ok(
      checks[name] ?? parts[name],
      `There is no check ${name}. There are: ${Object.keys(checks).join(' ')}`,
    )
  // A fault in one check does not hide the results of the others. The pictures show the pages at that time.
  const failed = []
  for (const name of Object.keys(checks).filter(wanted))
    try {
      await checks[name]()
      assert.deepEqual(issues.splice(0), [])
    } catch (error) {
      failed.push(name)
      console.error(`FAILED ${name} in ${engine}\n`, error)
      if (issues.length) console.error(issues.join('\n'))
      mkdirSync('.tmp/faults', { recursive: true })
      for (const [i, page] of b
        .contexts()
        .flatMap((c) => c.pages())
        .entries()) {
        console.error(await stateOf(page))
        await page.screenshot({ path: `.tmp/faults/${engine}-${name}-${i + 1}.png` }).catch(() => {})
        await page.context().close()
      }
      issues.length = 0
    }
  assert.deepEqual(failed, [], 'checks that failed in ' + engine)
  console.log(`Site passed in ${engine} at ${base}`)
} finally {
  server?.kill()
  await b?.close()
}
