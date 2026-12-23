// The pages below /views/. tests/pages.mjs runs these checks on the built site.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAtlas, fromTable, overview, parseTable, viewOf, views } from '../../dist/capviz.js'
import { columns, pages } from '../../site/content/views.mjs'
import { address } from '../../tools/site/shell.mjs'
import { sheetOf, smallest } from '../../tools/site/views.mjs'

const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const desk = { viewport: { width: 1440, height: 900 } }
const ids = views.map((v) => v.id)
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const opens = (model, id) => overview(createAtlas(model)).find((s) => s.view === id)
const text = (rows) => rows.map((r) => r.join('\t')).join('\n')
const tableModel = (rows) => fromTable(parseTable(text(rows)))
// Windows gives \r\n for the end of a line.
const clipboard = async (page) =>
  (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')
async function paste(page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
}

export const checks = {
  /** Each sheet opens its view, each column is necessary, and each other name works. */
  async sheets() {
    let names = 0
    for (const id of ids) {
      const { ready } = opens(smallest(id), id)
      assert.ok(ready, id + ' opens with its smallest model')
      if (pages[id].model) continue
      const rows = sheetOf(id)
      const without = (at) => rows.map((r) => r.filter((_, i) => i !== at))
      const optional = viewOf(id)
        .channels.filter((c) => c.optional)
        .map((c) => c.key)
      const own = pages[id].columns
      for (const name of own) {
        if (viewOf(id).channels.every((c) => optional.includes(c.key)) || name === 'Decision') continue
        assert.ok(!opens(tableModel(without(rows[0].indexOf(name))), id).ready, `${id} needs ${name}`)
      }
      const before = Object.keys(opens(tableModel(rows), id).encoding).join()
      for (const name of own)
        for (const other of columns[name][1].split(', ').filter(Boolean)) {
          const renamed = [rows[0].map((h) => (h === name ? other : h)), ...rows.slice(1)]
          const after = opens(tableModel(renamed), id)
          assert.ok(after.ready, `${id} reads ${other} as ${name}`)
          assert.equal(Object.keys(after.encoding).join(), before, `${id} uses ${other} as ${name}`)
          names++
        }
    }
    console.log(`22 small models open their views, with ${names} other names for the columns`)
  },

  /** Each page has its own words and its own link picture. */
  async words({ base, tab }) {
    const page = await tab(base)
    const seen = new Set()
    for (const id of ids) {
      const html = await (await page.request.get(`${base}views/${id}/`)).text()
      const meta = (key) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1]
      const title = /<title>([^<]*)/.exec(html)[1]
      assert.ok(title.length <= 65, title)
      assert.ok(meta('description').length <= 170, id + ' has a short description')
      for (const t of [title, meta('description')]) {
        assert.ok(!seen.has(t), 'two pages have the text ' + t)
        seen.add(t)
      }
      assert.equal(meta('og:image'), `${address}og/views/${id}.jpg`)
      const file = readFileSync(`site/og/views/${id}.jpg`)
      assert.ok(file.length < 100_000, id + ' has a small link picture')
      const start = file.indexOf(Buffer.from([0xff, 0xc0]))
      assert.deepEqual([file.readUInt16BE(start + 7), file.readUInt16BE(start + 5)], [1200, 630])
      // The question, a finding and a picture are there before the script runs.
      assert.match(html, /<ul class="found" id="found">\s*<li>[A-Z0-9]/)
      assert.equal(html.match(/<div class="still /g).length, 2)
    }
    await page.close()
    console.log('22 pages have their own title, description and link picture')
  },

  /** The live view, its size, and the text that a reader copies. */
  async pages({ base, tab, ready }) {
    const page = await tab(base, { ...phone, reducedMotion: 'reduce' })
    await paste(page)
    const height = () => page.locator('#live').evaluate((el) => el.offsetHeight)
    for (const id of ids) {
      let still
      // Without the script, the still picture has the same place as the live view.
      if (['map', 'fog', 'shockwave', 'compass', 'garden', 'score'].includes(id)) {
        await page.route('**/js/view-page.js', (r) =>
          r.fulfill({ contentType: 'text/javascript', body: '' }),
        )
        await page.goto(`${base}views/${id}/`)
        still = await height()
        await page.unroute('**/js/view-page.js')
      }
      await ready(page, `${base}views/${id}/`)
      const count = await page.locator('#live .cv-stage svg [data-cap]').count()
      assert.ok(count > 5, `${id} draws ${count} capabilities`)
      const live = await height()
      if (still) assert.ok(Math.abs(live - still) < 8, `${id} keeps its place: ${still} and ${live}`)
      await page.locator('#copyRows').click()
      const copied = await clipboard(page)
      const model = copied.startsWith('{') ? JSON.parse(copied) : fromTable(parseTable(copied))
      assert.ok(opens(model, id).ready, id + ' opens with the text that the button copies')
      await page.waitForSelector('#own .cv-stage svg [data-cap]')
      for (const width of [390, 320, 640, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 844 })
        assert.ok(await fits(page), `${id} fits ${width}`)
      }
      await page.setViewportSize(phone.viewport)
    }
    await page.close()
    console.log('22 pages draw the live view, fit 7 widths and copy their model')
  },

  /** The slider changes the number and the address, and the address opens the same view again. */
  async slider({ base, tab, ready }) {
    const page = await tab(base, { ...phone, reducedMotion: 'reduce' })
    await paste(page)
    await ready(page, base + 'views/shockwave/')
    const number = async () => Number(await page.locator('#number output').textContent())
    const slide = (value) =>
      page.locator('#live input[type=range]').evaluate((el, v) => {
        el.value = v
        el.dispatchEvent(new Event('input'))
      }, value)
    const start = await number()
    await slide(168)
    const end = await number()
    assert.ok(end > start, `the wave reaches more capabilities: ${start} and ${end}`)
    // The names that are not pale in the picture are the ones that the number counts.
    const lit = await page
      .locator('#live [data-cap]:not([data-group]):not([opacity]) text')
      .evaluateAll((all) => all.length)
    assert.equal(lit, end + 1, 'the number agrees with the picture')
    await page.waitForURL(/hours=168/)
    assert.match(await page.locator('#app').getAttribute('href'), /view=shockwave&.*hours=168/)
    await page.evaluate(() => (navigator.share = undefined))
    await page.locator('#share').click()
    const link = await clipboard(page)
    assert.match(link, /views\/shockwave\/\?.*hours=168/)
    await ready(page, link)
    assert.equal(await number(), end)
    await page.close()

    // With movement, the slider starts by itself and stops at the value of the page.
    const moving = await tab(base, desk)
    await ready(moving, base + 'views/sealevel/')
    const goal = String(pages.sealevel.params.level)
    await moving.waitForFunction(
      (v) => document.querySelector('#live input[type=range]').value === v,
      goal,
      { timeout: 8000 },
    )
    // A sentence shows its capabilities on the map.
    await moving.locator('#found button').first().click()
    assert.ok((await moving.locator('#live svg.cv-dim .cv-on').count()) > 0)
    await moving.locator('#found button').first().click()
    assert.equal(await moving.locator('#live svg.cv-dim').count(), 0)
    // The attribute of a channel
    await ready(moving, base + 'views/map/')
    const before = await moving.locator('#found').textContent()
    await moving.locator('#live select').selectOption('spend')
    assert.notEqual(await moving.locator('#found').textContent(), before)
    await moving.waitForURL(/by-color=spend/)
    await moving.close()
    console.log(`The slider goes from ${start} to ${end} capabilities, and the link keeps it`)
  },

  /** A change in the sheet changes the picture. */
  async edit({ base, tab, ready }) {
    const page = await tab(base, { ...desk, reducedMotion: 'reduce' })
    await ready(page, base + 'views/territory/')
    await page.locator('#own').scrollIntoViewIfNeeded()
    await page.waitForSelector('#own .cv-stage svg')
    const shape = () => page.locator('#own svg').innerHTML()
    const before = await shape()
    const cell = page.locator('#rows td[data-name=Cost]').first()
    await cell.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('900')
    await page.waitForFunction((old) => document.querySelector('#own svg').innerHTML !== old, before)
    assert.match(await page.locator('#own svg').textContent(), /2,265/, 'the new total')
    await page.close()
    console.log('A new number in the sheet moves the borders')
  },

  /** The code on a page works. The test takes the library from the built site. */
  async code({ base, tab, ready }) {
    const page = await tab(base, { ...desk, reducedMotion: 'reduce' })
    await paste(page)
    await ready(page, base + 'views/shockwave/')
    const codes = []
    for (const [i, tabs] of (await page.locator('#ways .tabs button').all()).entries()) {
      await tabs.click()
      assert.equal(await page.locator('.way:visible').count(), 1)
      await page.locator('.way:visible .link').click()
      codes.push(await clipboard(page))
      assert.equal(codes[i], await page.locator('.way:visible code').textContent())
    }
    const here = (s) => s.replaceAll(address, base)
    const npm = here(codes[0])
      .replace("import 'capviz/fonts.css'\n", '')
      .replace("'capviz'", `'${base}lib/capviz.js'`)
      .replace("'capviz/models", `'${base}models`)
    const bodies = [
      `<div id="map"></div><script type="module">${npm}</script>`,
      ...codes.slice(1).map(here),
    ]
    for (const [i, html] of bodies.entries()) {
      await page.route('**/example.html', (r) => r.fulfill({ contentType: 'text/html', body: html }))
      await page.goto(base + 'example.html')
      const place = i === 3 ? page.frameLocator('iframe') : page
      await place.locator('svg [data-cap=payment-processing]').first().waitFor()
      const slider = place.locator('input[type=range]').first()
      assert.equal(await slider.inputValue(), '24', 'example ' + (i + 1) + ' has the time of the page')
    }
    await page.close()
    console.log('The four examples of code draw the view')
  },

  /** A reader finds a view from a word, and from the data. */
  async finder({ base, tab, ready }) {
    const plain = await tab(base, { ...phone, javaScriptEnabled: false })
    await plain.goto(base + 'views/')
    assert.equal(await plain.locator('[data-view] a:visible').count(), 22)
    assert.ok(await plain.locator('#find').isHidden())
    await plain.close()

    const page = await tab(base, { ...desk, reducedMotion: 'reduce' })
    await ready(page, base + 'views/')
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(await fits(page), 'the list fits ' + width)
    }
    const shown = () =>
      page.locator('[data-view]:visible').evaluateAll((l) => l.map((el) => el.dataset.view))
    for (const [word, view] of [
      ['merger', 'zipper'],
      ['heat map', 'map'],
      ['budget', 'territory'],
      ['owner', 'patchwork'],
      ['application', 'bedrock'],
      ['roadmap', 'loom'],
    ]) {
      await page.fill('#word', word)
      assert.ok((await shown()).includes(view), `${word} finds ${view}`)
    }
    await page.fill('#word', 'zebra')
    assert.match(await page.locator('#count').textContent(), /^No view/)
    await page.click('#clear')
    assert.equal((await shown()).length, 22)

    const open = async () => {
      await page.waitForTimeout(60)
      return page.locator('[data-view]:not(.shut)').evaluateAll((l) => l.map((el) => el.dataset.view))
    }
    await page.locator('#have input[value=needs]').check()
    await page.waitForFunction(() => /opens/.test(document.querySelector('#count').textContent))
    assert.ok((await open()).includes('shockwave') && !(await open()).includes('bedrock'))
    assert.match(await page.locator('[data-view=bedrock] .needs').textContent(), /systems/)
    for (const box of await page.locator('#have input').all()) await box.check()
    await page.waitForFunction(() => /opens 22 of 22/.test(document.querySelector('#count').textContent))

    const broken = await page.evaluate(async () => {
      const all = [...document.querySelectorAll('[data-view] :is(a, img)')].map((el) => el.href ?? el.src)
      const states = await Promise.all(all.map(async (u) => [u, (await fetch(u)).status]))
      return states.filter(([, s]) => s !== 200)
    })
    assert.deepEqual(broken, [])
    await page.close()
    console.log('The list finds views from a word and from the data')
  },
}
