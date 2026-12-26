import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fromWorkbook } from '../dist/capviz.js'
import { readZip } from '../dist/office/zip.js'

// The demo app and the browser part of the library, in a real browser.
const server = spawn(process.execPath, ['tools/serve.mjs'], {
  windowsHide: true,
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const folder = '.tmp/atlas/'
rmSync(folder, { recursive: true, force: true })
mkdirSync(folder, { recursive: true })
let b
try {
  const base = String((await once(server.stdout, 'data'))[0])
    .trim()
    .split(' ')[1]
  b = await browser()
  const errors = []
  const open = async (options) => {
    const page = await b.newPage({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
      ...options,
    })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('response', (r) => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()))
    page.on('request', (r) => {
      if (r.url().startsWith('http') && !r.url().startsWith(base)) errors.push('Outside request ' + r.url())
    })
    return page
  }
  const page = await open()
  const at = (key) => new URL(page.url()).searchParams.get(key)
  const text = (q) => page.locator(q).first().textContent()
  const view = async (id) => {
    await page.waitForFunction((id) => window.atlasApp?.view().view.id === id, id)
    await page.waitForSelector('#stage-a svg')
  }

  // The first page.
  await page.goto(base)
  await view('map')
  assert.match(page.url(), /\/atlas\/$|\/atlas\/\?/)
  assert.ok((await page.locator('#rail [data-open]').count()) >= 23)
  assert.equal(await text('#question'), 'Where does each capability live?')

  // Each view opens from the rail, has a finding, and gives an address that shows the same thing.
  const ids = await page.locator('#rail [data-open]').evaluateAll((all) => all.map((e) => e.dataset.open))
  for (const id of ids) {
    await page.click('#rail [data-open="' + id + '"]')
    await view(id)
    assert.equal(at('view') ?? 'map', id)
    assert.ok(await page.locator('.finding').count(), id)
    assert.ok(await page.locator('#stage-a [data-cap]').count(), id)
  }
  await page.goBack()
  await view(ids.at(-2))
  await page.goForward()
  await view(ids.at(-1))

  // The voice starts only after a click. It shows its words, and it stops with its view.
  await page.click('#rail [data-open="iris"]')
  await view('iris')
  const listen = page.locator('.listen')
  await listen.waitFor()
  assert.equal(await page.locator('.voiceBar').count(), 0)
  await listen.click()
  await page.waitForFunction(() => /its target\?$/.test(document.querySelector('.voiceBar p')?.textContent))
  assert.equal(await listen.textContent(), 'Stop')
  await page.click('#rail [data-open="zipper"]')
  await view('zipper')
  await page.locator('.voiceBar').waitFor({ state: 'hidden' })
  assert.equal(await listen.textContent(), 'Listen')

  // An address with a parameter and a selection.
  await page.goto(
    base + 'atlas/?view=shockwave&capability=payment-processing&hours=4&select=liquidity&theme=dark',
  )
  await view('shockwave')
  assert.deepEqual(await page.evaluate(() => window.atlasApp.view().scene.values), {
    capability: 'payment-processing',
    hours: 4,
  })
  assert.match(await text('#notes h2.name'), /Liquidity/)
  assert.equal(await page.getAttribute('#theme', 'aria-pressed'), 'true')

  // The slider of Sea level and the number of levels have their own names in the address.
  await page.goto(base + 'atlas/?view=sealevel&level=60&levels=2')
  await view('sealevel')
  assert.equal(await page.evaluate(() => window.atlasApp.view().scene.values.level), 60)
  assert.match(await page.evaluate(() => location.search), /[?&]level=60&/)
  assert.match(await page.evaluate(() => location.search), /[?&]levels=2&/)
  // A link of version 1.0.
  await page.goto(base + 'atlas/?view=territory&level=2')
  await view('territory')
  assert.match(await page.evaluate(() => location.search), /[?&]levels=2&/)

  // Find, with the keyboard only. The model comes late, so the page waits for it first.
  await page.route('**/models/*.json', async (route) => {
    await new Promise((done) => setTimeout(done, 400))
    await route.continue()
  })
  await page.goto(base + 'atlas/?theme=light')
  await view('map')
  await page.unroute('**/models/*.json')
  await page.keyboard.press('/')
  await page.keyboard.type('sanctions')
  await page.keyboard.press('Enter')
  assert.match(await text('#notes h2.name'), /Sanctions/)
  assert.equal(at('select'), 'sanctions')
  assert.ok(
    await page.evaluate(() => !!document.activeElement.closest('#stage-a')),
    'the keys work after Find',
  )

  // The panel has the full names of the path, and all names of a long list.
  const deep = await open()
  await deep.goto(base + 'atlas/?model=universal-bank&view=map&focus=11&select=11.5&theme=light')
  await deep.waitForSelector('#stage-a svg')
  assert.equal(await deep.textContent('#notes .path'), 'Technology and data')
  await deep.click('#notes .path button')
  const long = await deep.locator('#notes dd:has(button)').first().elementHandle()
  const [, rest] = /and (\d+) more$/.exec(await long.textContent())
  await (await long.$('button')).click()
  const names = await long.innerText()
  assert.equal(names.split(', ').length, 3 + Number(rest), names)
  assert.equal(await deep.locator('#notes .fact', { hasText: 'Last assessment' }).count(), 0)
  await deep.keyboard.press('/')
  await deep.keyboard.type('identity and access')
  await deep.keyboard.press('Enter')
  // The group that was selected is not visible now, and that does not clear the new selection.
  assert.equal(new URL(deep.url()).searchParams.get('select'), '11.5.1')
  assert.equal(await deep.textContent('#notes h2.name'), 'Identity and access')
  // Two quick steps up are two steps, also while the picture moves.
  await deep.evaluate(() => window.atlasApp.view().open('11.5'))
  await deep.waitForFunction(() => new URL(location.href).searchParams.get('focus') === '11.5')
  await deep.keyboard.press('Backspace')
  assert.equal(new URL(deep.url()).searchParams.get('focus'), '11')
  await deep.keyboard.press('Backspace')
  await deep.waitForFunction(() => !new URL(location.href).searchParams.get('focus'))
  await deep.close()

  // Two views share the selection.
  await page.click('#compare')
  await page.waitForSelector('#stage-b svg')
  await page.click('#stage-b [data-cap="pricing"]')
  assert.equal(at('select'), 'pricing')
  await page.click('#compare')
  assert.equal(at('with'), null)

  // A change in the table changes the picture.
  await page.click('#rail [data-open="territory"]')
  await view('territory')
  const width = () => page.evaluate(() => window.atlasApp.view().scene.places.get('pricing').width)
  const before = await width()
  await page.click('#table-open')
  const cell = page.locator('#table tr[data-id="pricing"] input[aria-label*="spend" i]').first()
  await cell.fill('60')
  await cell.press('Tab')
  await page.waitForFunction(
    (w) => window.atlasApp.view().scene.places.get('pricing').width > w * 1.5,
    before,
  )
  await page.click('#table-open')

  // Files.
  const download = async (kind, timeout = 10_000) => {
    await page.click('#share-open')
    const [file] = await Promise.all([
      page.waitForEvent('download', { timeout }),
      page.click('[data-file="' + kind + '"]'),
    ])
    const path = folder + file.suggestedFilename()
    await file.saveAs(path)
    return readFileSync(path)
  }
  const svg = String(await download('svg'))
  assert.match(svg, /^<svg[^>]+role="img"/)
  assert.match(svg, /@font-face/)
  assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org)/)
  assert.match(String(await download('poster-svg')), /Where does the money go\?/)
  const png = await download('png')
  assert.equal(png.toString('latin1', 1, 4), 'PNG')
  assert.ok(png.readUInt32BE(16) > 1000)
  assert.equal(JSON.parse(await download('model')).roots.length, 8)

  // PowerPoint and Excel. The browser makes a PNG for each picture, for programs that do not know SVG.
  const slide = readZip(await download('slide'))
  const image = Buffer.from(await slide.get('ppt/media/image1.png').read())
  assert.equal(image.toString('latin1', 1, 4), 'PNG')
  assert.ok(image.readUInt32BE(16) > 1500)
  assert.ok(slide.has('ppt/media/image1.svg') && !slide.has('ppt/slides/slide2.xml'))
  // A first slide, and one for each view. This takes about 9 seconds on a computer with 4 cores.
  const deck = readZip(await download('deck', 60_000))
  const last = 1 + (await page.evaluate(() => window.atlasApp.views.length))
  assert.ok(deck.has(`ppt/slides/slide${last}.xml`) && !deck.has(`ppt/slides/slide${last + 1}.xml`))
  assert.ok(deck.has('ppt/media/image23.png') || deck.has('ppt/media/image22.png'))
  await page.waitForSelector('text=The PowerPoint file is ready')
  await page.click('#share-open')
  await page.check('#share-shapes')
  await page.keyboard.press('Escape')
  assert.ok(!readZip(await download('slide')).has('ppt/media/image1.png'))
  const book = await fromWorkbook(new Uint8Array(await download('workbook')))
  assert.equal(book.roots.length, 8)

  // The code that the app shows is real: run it.
  await page.goto(base + 'atlas/?view=fog&months=6&nothing=1&theme=dark')
  await view('fog')
  await page.click('#code-open')
  await page.click('#code >> text=In Node')
  const code = await text('#code pre')
  writeFileSync(
    folder + 'view.mjs',
    code
      .replace("'@trohde/capviz'", "'../../dist/capviz.js'")
      .replace(/'[^']*\.json'/, "'../../models/retail-bank.json'"),
  )
  const said = execFileSync(process.execPath, ['view.mjs'], { cwd: folder, encoding: 'utf8' })
  assert.ok(said.length > 40 && !code.includes('nothing') && code.includes('months: 6'))
  assert.match(readFileSync(folder + 'fog.svg', 'utf8'), /#[0-9A-F]{6}/i)

  // A sheet of the user.
  await page.goto(base + 'atlas/?theme=light')
  await view('map')
  await page.click('#own-open')
  await page.fill('#own textarea', 'nothing')
  await page.click('text=Load an example sheet')
  await page.waitForSelector('#own >> text=/of \\d+ views can show this/')
  assert.match(await text('#own'), /39 of 49 views/)
  await page.click('text=Show my map')
  await page.waitForFunction(() => window.atlasApp.view().atlas.leaves.length === 19)
  await page.reload()
  await page.waitForFunction(() => window.atlasApp?.view().atlas?.leaves.length === 19)

  // A file of the user, dropped on the page. The user sees the sheet, and can choose another one.
  const drop = (name) =>
    page.evaluate(
      ([name, data]) => {
        const files = new DataTransfer()
        files.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name))
        dispatchEvent(new DragEvent('drop', { dataTransfer: files, cancelable: true }))
      },
      [name, readFileSync('tests/files/' + name, 'base64')],
    )
  await drop('harbour.xlsx')
  await page.waitForSelector('#own >> text=5 capabilities in 2 domains')
  assert.equal(await page.locator('.file-sheet select').inputValue(), 'Capabilities')
  assert.match(await text('.file-sheet p'), /CapViz read this sheet/)
  await page.selectOption('.file-sheet select', 'Coded')
  await page.waitForSelector('#own >> text=3 capabilities in 2 domains')
  await drop('harbour-exchange.xml')
  await page.waitForSelector('#own >> text=4 capabilities in 2 domains')
  assert.match(await text('.file-rows'), /Timetable Planning/)
  await page.click('text=Show my map')
  await page.waitForFunction(() => window.atlasApp.view().atlas.name === 'Harbour Ferries')

  // A model with names only tells what the other views need.
  await page.goto(base + 'atlas/?model=small-city&view=territory')
  await page.waitForSelector('#rail [data-open]')
  assert.match(await text('body'), /Add an amount/)

  // A view alone, for another page.
  await page.goto(base + 'atlas/?view=iris&embed=1')
  await page.waitForSelector('#stage-a svg')
  assert.equal(await page.locator('.rail').isVisible(), false)

  // A phone.
  const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  for (const id of ['map', 'territory', 'score']) {
    await phone.goto(base + 'atlas/?view=' + id)
    await phone.waitForSelector('#stage-a svg')
    assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id)
  }

  // The library in a page of its own.
  const own = await open()
  await own.route('**/blank.html', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><title>Test</title><div id="map" style="width:900px"></div><cap-view id="el" src="models/city-hospital.json" view="fog" param-months="3" controls></cap-view>',
    }),
  )
  await own.goto(base + 'blank.html')
  const result = await own.evaluate(async (lib) => {
    const { mount, defineCapView } = await import(lib)
    const model = await (await fetch('models/retail-bank.json')).json()
    const seen = []
    const map = mount('#map', { model, view: 'map', motion: 0, onSelect: (id) => seen.push(id) })
    const host = document.querySelector('#map')
    const at = (id) => host.querySelector('[data-cap="' + id + '"]').getBoundingClientRect().x
    const first = at('pricing')
    map.update({ view: 'iris' })
    const second = at('pricing')
    map.select('pricing')
    // A framework sends all options each time. The same options must not draw again.
    const drawing = map.scene
    map.update({ model, view: 'iris', theme: undefined, selected: 'pricing' })
    const kept = map.scene === drawing
    // A view that needs more data gives a message, and the next model repairs it.
    map.update({ model: [{ name: 'Sales' }], view: 'territory' })
    const empty = host.textContent
    map.update({ model })
    const again = !!host.querySelector('svg')
    // Data from a stranger is text, never markup.
    map.update({ model: [{ id: 'x', name: '<img src=x onerror=alert(1)>' }], view: 'map' })
    const images = host.querySelectorAll('img').length
    map.destroy()
    defineCapView()
    const el = document.querySelector('#el')
    for (let i = 0; i < 100 && !el.querySelector('svg'); i++) await new Promise((r) => setTimeout(r, 20))
    let event = null
    el.addEventListener('capselect', (e) => (event = e.detail))
    el.querySelector('[data-cap]').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    return {
      moved: first !== second,
      kept,
      seen,
      empty,
      again,
      images,
      left: host.childNodes.length,
      months: el.handle.scene.values.months,
      event,
    }
  }, '/lib/capviz.js')
  assert.ok(result.moved && result.kept && result.again)
  assert.match(result.empty, /amount/)
  assert.equal(result.images, 0)
  assert.equal(result.left, 0)
  assert.equal(result.months, 3)
  assert.ok(result.event)

  // What the host can set: the size of names on the screen, the box, the highlight and the zoom.
  const set = await own.evaluate(async (lib) => {
    const { mount, outline } = await import(lib)
    const model = await (await fetch('models/retail-bank.json')).json()
    const host = document.querySelector('#map')
    host.style.cssText = 'width:390px;height:1200px'
    let drawn = 0
    const map = mount(host, {
      model,
      view: 'map',
      fit: 'box',
      motion: 0,
      minText: 10,
      highlight: ['pricing', 'kyc'],
      highlightColor: '#d6336c',
      rest: 0.5,
      zoom: false,
      over: (scene) => [outline(scene, 'fraud', { fill: 'none', stroke: 'red', id: 'mine' })],
      onDraw: () => drawn++,
    })
    const svg = host.querySelector('svg')
    const scale = (el) => el.getScreenCTM().a
    const sizes = [...svg.querySelectorAll('.cv-figure text')].map(
      (t) => Number(t.getAttribute('font-size')) * scale(t),
    )
    const box = svg.viewBox.baseVal
    const pale = svg.querySelector('[data-cap="consent"]')
    await new Promise((r) => setTimeout(r, 300))
    svg.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 100, clientY: 300 }))
    const zoomed = svg.viewBox.baseVal.width !== box.width
    const mine = svg.querySelector('#mine').getBoundingClientRect()
    const fraud = svg.querySelector('[data-cap="fraud"] [data-mark]').getBoundingClientRect()
    const before = drawn
    host.style.display = 'none'
    await new Promise((r) => setTimeout(r, 200))
    const hidden = drawn - before
    host.style.display = ''
    await new Promise((r) => setTimeout(r, 200))
    const out = {
      least: Math.min(...sizes),
      names: sizes.length,
      ratio: box.height / box.width,
      rings: svg.querySelectorAll('.cv-rings [stroke="#d6336c"]').length,
      rest: getComputedStyle(pale).opacity,
      zoomed,
      over: Math.abs(mine.x - fraud.x) + Math.abs(mine.width - fraud.width),
      hidden,
      shown: drawn - before,
    }
    map.destroy()
    host.style.cssText = 'width:900px'
    return out
  }, '/lib/capviz.js')
  assert.ok(set.least > 9.9 && set.names > 80, JSON.stringify(set))
  assert.ok(Math.abs(set.ratio - 1200 / 390) < 0.02, JSON.stringify(set))
  assert.deepEqual([set.rings, set.rest, set.zoomed, set.hidden, set.shown], [2, '0.5', false, 0, 0])
  assert.ok(set.over < 8, JSON.stringify(set))

  // The controls of another view take other room. The first drawing already has the size that is left, so nothing
  // draws it again and stops the movement.
  const room = await own.evaluate(async (lib) => {
    const { mount } = await import(lib)
    const model = await (await fetch('models/city-hospital.json')).json()
    const host = document.querySelector('#map')
    host.style.cssText = 'width:390px;height:900px'
    let drawn = 0
    const options = { model, view: 'outage', fit: 'box', controls: true, minWidth: 390 }
    const map = mount(host, { ...options, motion: 0, onDraw: () => drawn++ })
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    await wait(200)
    const out = []
    for (const view of ['pulse', 'outage']) {
      const before = drawn
      map.update({ view, motion: 2000 })
      const { width, height } = map.scene
      const stage = host.querySelector('.cv-stage').getBoundingClientRect()
      await wait(300)
      const moves = !!host.querySelector('.cv-old')
      out.push({
        view,
        off: Math.abs(height / width - stage.height / stage.width),
        moves,
        drawn: drawn - before,
      })
    }
    map.destroy()
    host.style.cssText = 'width:900px'
    return out
  }, '/lib/capviz.js')
  for (const { view, off, moves, drawn } of room)
    assert.ok(off < 0.02 && moves && drawn === 1, JSON.stringify({ view, off, moves, drawn }))

  // A picture has the fonts of the page, also without its own style. A page is not a style sheet.
  const files = await own.evaluate(async (lib) => {
    const { embedFonts, mount } = await import(lib)
    const model = await (await fetch('models/small-city.json')).json()
    document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/fonts/fonts.css">')
    await new Promise((r) => (document.head.lastElementChild.onload = r))
    const map = mount('#map', { model, view: 'map', motion: 0, fonts: 'atlas' })
    const bytes = async (o) => String(new Uint8Array(await (await map.png(o)).arrayBuffer()))
    const [alone, with_, without] = [
      await bytes(),
      await bytes({ css: await embedFonts('/fonts/fonts.css') }),
      await bytes({ css: ' ' }),
    ]
    const wrong = await embedFonts('/atlas/index.html').catch((e) => e.message)
    map.destroy()
    return { same: alone === with_, other: alone !== without, wrong }
  }, '/lib/capviz.js')
  assert.deepEqual([files.same, files.other], [true, true])
  assert.match(files.wrong, /is a page, not a style sheet/)

  // The keyboard can reach a capability and select it.
  await own.evaluate(async (lib) => {
    const { mount } = await import(lib)
    const model = await (await fetch('models/small-city.json')).json()
    mount('#map', { model, view: 'map', motion: 0, onSelect: (id) => (window.chosen = id) })
  }, '/lib/capviz.js')
  await own.locator('#map [role="application"]').focus()
  await own.keyboard.press('ArrowRight')
  await own.keyboard.press('Enter')
  assert.ok(await own.evaluate(() => window.chosen))
  // A screen reader hears the parts of the tooltip with a pause between them.
  assert.match(await own.locator('#map .cv-live').textContent(), /^[^.]+\. .+\.$/)

  assert.deepEqual(errors, [])
  console.log('Verified the Atlas app and the browser library')
} finally {
  await b?.close()
  server.kill()
}
