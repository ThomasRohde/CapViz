// The pages below /views/. tests/pages.mjs runs these checks on the built site.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import {
  createAtlas,
  defineView,
  fromTable,
  overview,
  parseTable,
  viewOf,
  views,
} from '../../dist/capviz.js'
import { engine } from '../../tools/engine.mjs'
import { columns, pages } from '../../site/content/views.mjs'
import { address } from '../../tools/site/shell.mjs'
import { textOf } from '../../tools/site/view-text.mjs'
import { build, listed, sheetOf, smallest } from '../../tools/site/views.mjs'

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
  // Only Chromium lets a test read the clipboard. In the others, the page keeps the text.
  if (engine !== 'chromium')
    return page.addInitScript(() => {
      // The empty page before the first address has no clipboard.
      if (!navigator.clipboard) return
      let copied = ''
      navigator.clipboard.writeText = async (text) => void (copied = text)
      navigator.clipboard.readText = async () => copied
    })
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
}

/**
 * Questions in the words of the people who ask them, and the views that answer them. One of these views
 * must be among the first three.
 */
const questions = {
  architect: [
    ['Which applications support our claims process?', 'bedrock'],
    ['claims system fails', 'outage shockwave'],
    ['What breaks if the policy platform goes down?', 'outage shockwave'],
    ['Which systems are out of support?', 'bedrock'],
    ['legacy applications we should retire', 'bedrock'],
    ['TIME model', 'bedrock relief'],
    ['How do I split the monolith into services?', 'contact'],
    ['Where should the domain boundaries be?', 'contact'],
    ['What does customer onboarding depend on?', 'compass contact shockwave'],
    ['heat map', 'map'],
    ['What changed since the last version of the model?', 'redline'],
    ['Which capabilities can two products share?', 'periodic spectrum'],
    ['We have 3000 capabilities on five levels', 'deep'],
    ['Which capabilities belong together?', 'constellations'],
    ['circular dependencies', 'clockwork'],
    ['Which two systems do the same job?', 'spectrum'],
    ['Where can we use AI?', 'circuit'],
  ],
  'chief financial officer': [
    ['IT money', 'territory'],
    ['Where do we spend too much?', 'territory mobile relief'],
    ['cost per capability', 'territory'],
    ['Are we investing in the right things?', 'mobile'],
    ['Does the budget match the strategy?', 'mobile'],
    ['Which expensive areas perform badly?', 'relief'],
    ['What can we outsource?', 'sealevel autumn'],
    ['Which duplicate work can we stop?', 'patchwork spectrum'],
    ['total cost of ownership', 'territory'],
    ['merger with another insurer', 'zipper'],
    ['competitor', 'sealevel fortress'],
    ['What does each product cost?', 'receipt'],
    ['We must save 10% of the budget', 'autumn'],
    ['quick wins', 'orchard'],
    ['Pareto', 'balance'],
    ['Why does the back office cost so much?', 'iceberg'],
    ['We want to sell a part of the company', 'division'],
  ],
  'risk officer': [
    ['which scores are too old', 'fog'],
    ['single point of failure', 'outage shockwave transit'],
    ['How long until customers notice an outage?', 'outage shockwave'],
    ['business continuity', 'outage shockwave'],
    ['Who is accountable for sanctions screening?', 'patchwork'],
    ['What is at the end of life?', 'bedrock'],
    ['Can I trust these numbers?', 'fog'],
    ['Where are our weakest capabilities?', 'spread garden iris map'],
    ['risk', 'shockwave map ladders'],
    ['Which critical processes share a system?', 'bedrock transit shockwave'],
    ['How long does the recovery take?', 'outage'],
    ['Does a strong capability stand on a weak one?', 'ladders'],
    ['Where can a rival attack us?', 'fortress'],
  ],
  'project manager': [
    ['Which projects overlap?', 'loom'],
    ['roadmap', 'loom'],
    ['When is the best time to go live?', 'pulse'],
    ['capacity', 'pulse'],
    ['Is a team too busy in December?', 'pulse forecast'],
    ['Who do I need to talk to about this change?', 'table compass'],
    ['What are the steps to open an account?', 'transit score'],
    ['bottleneck', 'transit pulse score'],
    ['handover between teams', 'pinball'],
    ['gap analysis', 'iris'],
    ['one page for the board', 'wordmap'],
    ['What must we do first?', 'ascent orchard'],
    ['When is each capability ready?', 'arrivals'],
    ['Which gaps have no project?', 'eyes'],
    ['Where do we get too much change next month?', 'forecast'],
    ['Who must I invite to the kick-off?', 'table'],
  ],
  // With the errors of a person who is in a hurry, and with American spelling.
  hurry: [
    ['budgte', 'territory mobile'],
    ['reorganization', 'patchwork contact'],
    ['M&A', 'zipper'],
    ['it cost', 'territory'],
    ['depend', 'compass contact shockwave clockwork'],
    ['carve-out', 'division'],
    ['prioritization', 'orchard ascent'],
    ['stakeholdrs', 'table'],
  ],
}

/** Two views that nobody described: one with known data, and one with a new family and a new kind of data. */
const strangers = `[
  {
    id: 'ladder', title: 'Ladder', question: 'Which capability costs the most?', family: 'strategy',
    guide: 'Each line is one capability. The most expensive one is at the top. The number is the cost.',
    channels: [{ key: 'size', label: 'Cost', kind: 'measure', roles: ['cost'], hint: 'Add a cost.' }],
    draw(c) {
      const size = c.measure('size')
      const all = [...c.atlas.leaves].sort((a, b) => (size.of(b) ?? 0) - (size.of(a) ?? 0))
      all.forEach((l, i) => {
        const box = { x: 0, y: (i * c.height) / all.length, width: c.width, height: 12 }
        c.add(c.cap(l, box, {}, c.label(0, box.y + 6, l.short, 9)))
      })
      c.find(all[0].name + ' costs the most.', [all[0]])
    },
  },
  {
    id: 'radio', title: 'Radio', question: 'Which signals reach us?', family: 'Signals from outside',
    guide: 'Each wave is one signal.',
    channels: [{ key: 'signals', label: 'Signals', kind: 'set', roles: ['signals'], hint: 'Add a set of signals. Give it a date.' }],
    draw() {},
  },
]`

export const checks = {
  /** Each sheet opens its view, each column is necessary, and each other name works. */
  async sheets() {
    let names = 0
    for (const id of ids) {
      // A new view gets a list of its channels, until a person gives it a sheet or a model.
      if (!smallest(id)) continue
      assert.ok(opens(smallest(id), id).ready, id + ' opens with its smallest model')
      if (textOf(id).model) continue
      const rows = sheetOf(id)
      const without = (at) => rows.map((r) => r.filter((_, i) => i !== at))
      const optional = viewOf(id)
        .channels.filter((c) => c.optional)
        .map((c) => c.key)
      const own = textOf(id).columns
      for (const name of own) {
        if (viewOf(id).channels.every((c) => optional.includes(c.key))) continue
        if (textOf(id).optional?.includes(name)) continue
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
    console.log(`${ids.length} small models open their views, with ${names} other names for the columns`)
  },

  /** Each page has its own words and its own link picture. A new view can still use the general picture. */
  async words({ base, tab }) {
    const page = await tab(base)
    const seen = new Set()
    for (const id of ids) {
      const html = await (await page.request.get(`${base}views/${id}/`)).text()
      const meta = (key) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1]
      const title = /<title>([^<]*)/.exec(html)[1]
      assert.ok(title.length <= 65, title)
      assert.ok(meta('description').length <= 160, id + ' has a short description')
      for (const t of [title, meta('description')]) {
        assert.ok(!seen.has(t), 'two pages have the text ' + t)
        seen.add(t)
      }
      assert.match(html, /<h2>How to read it<\/h2>/)
      if (!existsSync(`site/og/views/${id}.jpg`)) continue
      assert.equal(meta('og:image'), `${address}og/views/${id}.jpg`)
      const file = readFileSync(`site/og/views/${id}.jpg`)
      assert.ok(file.length < 100_000, id + ' has a small link picture')
      const start = file.indexOf(Buffer.from([0xff, 0xc0]))
      assert.deepEqual([file.readUInt16BE(start + 7), file.readUInt16BE(start + 5)], [1200, 630])
      // The question, a finding and a picture are there before the script runs.
      assert.match(html, /<ul class="found" id="found">\s*<li>[A-Z0-9]/)
      assert.match(html, /<div class="still"><div class="large"><svg [^]*<div class="narrow"><svg /)
      // The words of the library that promise too much are not on a page.
      assert.doesNotMatch(
        html,
        /A fault at [^<]* stops|Replace [^<]* first\.|The best seam|(?<!from )\btoday\b.*<\/span>/,
      )
    }
    await page.close()
    console.log(`${ids.length} pages have their own title, description and link picture`)
  },

  /** Each page draws its live view on a phone. Some pages also copy their model and change their width. */
  async pages({ base, tab, ready }) {
    const page = await tab(base, { ...phone, reducedMotion: 'reduce' })
    await paste(page)
    const height = () => page.locator('#live').evaluate((el) => el.offsetHeight)
    // One of each kind: a map, a slider, a list of capabilities, a drawing that scrolls, a sample that
    // waits for the reader, many controls, a JSON model, and a sheet with many columns.
    const some = 'map fog compass score deep outage forecast ladders'
    const small = []
    for (const id of ids) {
      let still
      // Without the script, the still picture has the same place as the live view.
      const deeply = some.split(' ').includes(id)
      if (deeply) {
        await page.route('**/js/view-page.js', (r) =>
          r.fulfill({ contentType: 'text/javascript', body: '' }),
        )
        await page.goto(`${base}views/${id}/`)
        still = await height()
        await page.unroute('**/js/view-page.js')
      }
      await ready(page, `${base}views/${id}/`)
      // No sample model has the data of this view yet, so its page has text only.
      if (!(await page.locator('#live').count())) continue
      const wake = page.locator('#wake')
      if (await wake.count()) await wake.click()
      await page.waitForSelector('#live .cv-stage svg')
      const count = await page.locator('#live .cv-stage svg [data-cap]').count()
      assert.ok(count > 5, `${id} draws ${count} capabilities`)
      const live = await height()
      if (still) assert.ok(Math.abs(live - still) < 3, `${id} keeps its place: ${still} and ${live}`)
      // On a phone, a person can read the picture: half of its texts are 8 pixels or more.
      const letters = await page.locator('#live svg').evaluate((svg) => {
        const zoom = svg.getScreenCTM().a
        const all = [...svg.querySelectorAll('text')].map(
          (t) => parseFloat(getComputedStyle(t).fontSize) * zoom,
        )
        return all.sort((a, b) => a - b)[all.length >> 1]
      })
      if (letters < 8) small.push(`${id} ${letters.toFixed(1)}`)
      if (!deeply) {
        assert.ok(await fits(page), id + ' fits a phone')
        continue
      }
      if (await page.locator('#copyRows').count()) {
        await page.locator('#copyRows').click()
        const copied = await clipboard(page)
        const model = copied.startsWith('{') ? JSON.parse(copied) : fromTable(parseTable(copied))
        assert.ok(opens(model, id).ready, id + ' opens with the text that the button copies')
        await page.waitForSelector('#own .cv-stage svg [data-cap]')
      }
      for (const width of [390, 320, 640, 1024, 1920]) {
        await page.setViewportSize({ width, height: 844 })
        assert.ok(await fits(page), `${id} fits ${width}`)
      }
      await page.setViewportSize(phone.viewport)
    }
    assert.deepEqual(small, [], 'half of the texts of a view are smaller than 8 pixels on a phone')
    await page.close()
    console.log(
      `${ids.length} pages draw the live view, and ${some.split(' ').length} of them fit 5 widths and copy their model`,
    )
  },

  /** A reader finds a name on level 5 of a large model, and the address opens the same place again. */
  async search({ base, tab, ready }) {
    const page = await tab(base, { ...desk, reducedMotion: 'reduce' })
    const models = []
    page.on('request', (r) => r.url().includes('/models/') && models.push(r.url()))
    await ready(page, base + 'views/deep/')
    assert.deepEqual(models, [], 'the large sample waits')
    await page.locator('#wake').click()
    const field = page.locator('.seek input')
    await field.fill('card payments')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.waitForURL(/focus=/)
    assert.match(await page.locator('.cv-path').textContent(), /Payments/)
    assert.match(await page.locator('#app').getAttribute('href'), /model=universal-bank&.*focus=/)
    await field.fill('zebra')
    assert.match(await page.locator('.seek ul').textContent(), /No name/)
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('.seek ul').isHidden())
    await ready(page, page.url())
    assert.match(await page.locator('.cv-path').textContent(), /Payments/)
    await page.close()
    console.log('The deep map waits for the reader, finds a name and keeps the place in the address')
  },

  /** A view moves slowly, but not outside the window, not after a click, and never against a setting. */
  async alive({ base, tab, ready }) {
    const page = await tab(base, desk)
    const moving = (yes) =>
      page.waitForFunction(
        (want) => document.getAnimations().some((a) => a.playState === 'running') === want,
        yes,
      )
    await ready(page, base + 'views/constellations/')
    await moving(true)
    const go = (top) => page.evaluate((y) => scrollTo({ top: y, behavior: 'instant' }), top)
    await go(2600)
    await moving(false)
    await go(0)
    await moving(true)
    await page.locator('#move').click()
    await moving(false)
    await page.locator('#move').click()
    await moving(true)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await moving(false)
    assert.ok(await page.locator('#move').isHidden())
    await page.close()
    console.log('The slow movement stops outside the window, at a click and with reduced motion')
  },

  /** The slider changes the number and the address, and the address opens the same view again. */
  async slider({ base, tab, ready }) {
    // A phone leaves out some names, and this test counts them.
    const page = await tab(base, { ...desk, reducedMotion: 'reduce' })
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
    // Write down each text that a screen reader would say.
    await moving.addInitScript(() => {
      window.said = []
      const live = 'output, [role=status], [aria-live]'
      new MutationObserver((all) => {
        for (const { target } of all) {
          const place = (target.closest ? target : target.parentElement)?.closest(live)
          if (place && place.getAttribute('aria-live') !== 'off') window.said.push(place.textContent)
        }
      }).observe(document, { subtree: true, childList: true, characterData: true })
    })
    await ready(moving, base + 'views/sealevel/')
    const goal = String(pages.sealevel.params.level)
    await moving.waitForFunction(
      (v) => document.querySelector('#live input[type=range]').value === v,
      goal,
      { timeout: 8000 },
    )
    await moving.waitForFunction(() => window.said.length)
    assert.deepEqual(await moving.evaluate(() => window.said), [
      '34 of 87 capabilities stay above the water',
    ])
    // A sentence shows its capabilities on the map.
    await moving.locator('#found button').first().click()
    assert.ok((await moving.locator('#live svg.cv-dim .cv-on').count()) > 0)
    await moving.locator('#found button').first().click()
    assert.equal(await moving.locator('#live svg.cv-dim').count(), 0)
    // The attribute of a channel
    await ready(moving, base + 'views/map/')
    const before = await moving.locator('#found').textContent()
    await moving.getByLabel(/^Colour(?! shows)/).selectOption('spend')
    assert.notEqual(await moving.locator('#found').textContent(), before)
    await moving.waitForURL(/by-color=spend/)
    await moving.close()
    console.log(`The slider goes from ${start} to ${end} capabilities, and the link keeps it`)
  },

  /** A change in the sheet changes the picture. The sheet works with the mouse and with the keys. */
  async edit({ base, tab, ready }) {
    for (const old of [false, true]) {
      const page = await tab(base, { ...desk, reducedMotion: 'reduce' })
      // Some browsers stop with an error at the value "plaintext-only".
      if (old)
        await page.addInitScript(() => {
          const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'contentEditable')
          Object.defineProperty(HTMLElement.prototype, 'contentEditable', {
            ...own,
            set(value) {
              if (value === 'plaintext-only') throw new SyntaxError('This value is not known')
              own.set.call(this, value)
            },
          })
        })
      await ready(page, base + 'views/territory/')
      await page.locator('#own').scrollIntoViewIfNeeded()
      await page.waitForSelector('#own .cv-stage svg')
      const shape = () => page.locator('#own svg').innerHTML()
      const before = await shape()
      const cell = page.locator('#rows td[data-name=Cost]').first()
      await cell.click()
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type('900')
      await page.waitForFunction((was) => document.querySelector('#own svg').innerHTML !== was, before)
      assert.match(await page.locator('#own svg').textContent(), /2,265/, 'the new total')

      // A paste gives only its text.
      const paste = (text) =>
        page.evaluate((plain) => {
          const clipboardData = new DataTransfer()
          clipboardData.setData('text/plain', plain)
          clipboardData.setData('text/html', `<b style="color: red">${plain}</b>`)
          const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true })
          // Firefox makes an event with an empty clipboard from the options.
          Object.defineProperty(event, 'clipboardData', { value: clipboardData })
          document.activeElement.dispatchEvent(event)
        }, text)
      await paste('1')
      assert.equal(await cell.innerHTML(), '9001')

      // The arrow keys move, a letter takes the place of the value, and Escape gives it back.
      const here = () =>
        page.evaluate(() => {
          const { parentNode, cellIndex, textContent } = document.activeElement
          return [parentNode.rowIndex, cellIndex, textContent].join(' ')
        })
      await page.keyboard.press('Enter')
      assert.equal(await here(), '2 2 15')
      await page.keyboard.type('70')
      assert.equal(await here(), '2 2 70')
      await page.keyboard.press('Escape')
      assert.equal(await here(), '2 2 15')
      await page.keyboard.press('ArrowLeft')
      assert.equal(await here(), '2 1 Pricing')
      await page.keyboard.press('End')
      await paste('1\r\n2\r\n')
      assert.equal(await here(), '2 2 1')
      await page.keyboard.press('ArrowDown')
      assert.equal(await here(), '3 2 2')

      // The sheet is one Tab stop, and it stays a table with cells.
      assert.equal(await page.locator('#data .pad [tabindex="0"]').count(), 1)
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(() => document.activeElement.id), 'copyRows')
      await page.keyboard.press('Shift+Tab')
      assert.equal(await here(), '3 2 2')
      if (engine === 'chromium') {
        const cdp = await page.context().newCDPSession(page)
        const { nodes } = await cdp.send('Accessibility.getFullAXTree')
        const roles = (role) => nodes.filter((n) => !n.ignored && n.role?.value === role).length
        assert.deepEqual(['grid', 'columnheader', 'gridcell', 'textbox'].map(roles), [1, 3, 36, 0])
      }
      await page.close()
    }
    console.log('The sheet is one table with one Tab stop, and a new number moves the borders')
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
      .replace("import '@trohde/capviz/fonts.css'\n", '')
      .replace("'@trohde/capviz'", `'${base}lib/capviz.js'`)
      .replace("'@trohde/capviz/models", `'${base}models`)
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
    assert.equal(await plain.locator('[data-view] a:visible').count(), ids.length)
    assert.ok(await plain.locator('#find').isHidden())
    await plain.close()

    const page = await tab(base, { ...desk, reducedMotion: 'reduce' })
    await ready(page, base + 'views/')
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      assert.ok(await fits(page), 'the list fits ' + width)
    }
    /** The views in the order of the page, for each question. */
    const ask = (list) =>
      page.evaluate(async (all) => {
        const word = document.querySelector('#word')
        const answers = []
        for (const text of all) {
          word.value = text
          word.dispatchEvent(new Event('input'))
          await new Promise((done) => setTimeout(done))
          const seen = [...document.querySelectorAll('.family:not([hidden]) [data-view]')]
          answers.push(seen.map((el) => el.dataset.view))
        }
        return answers
      }, list)
    let first = 0
    let total = 0
    for (const [who, list] of Object.entries(questions)) {
      const answers = await ask(list.map(([text]) => text))
      list.forEach(([text, right], i) => {
        const good = right.split(' ')
        assert.ok(
          answers[i].slice(0, 3).some((id) => good.includes(id)),
          `${who}: "${text}" must find ${right}, and it finds ${answers[i].slice(0, 3)}`,
        )
        first += good.includes(answers[i][0])
        total++
      })
    }
    assert.match(await page.locator('#count').textContent(), /^\d views? for this question/)
    // A question that no view knows still shows the list, in its usual order.
    const order = listed().map((v) => v.id)
    assert.deepEqual(await ask(['zebra']), [order])
    assert.match(await page.locator('#count').textContent(), /^No view has these words/)
    await page.click('#clear')
    assert.deepEqual(await ask(['']), [order])

    const open = async () => {
      await page.waitForTimeout(60)
      return page.locator('[data-view]:not(.shut)').evaluateAll((l) => l.map((el) => el.dataset.view))
    }
    await page.locator('#have input[value=needs]').check()
    await page.waitForFunction(() => /opens/.test(document.querySelector('#count').textContent))
    assert.ok((await open()).includes('shockwave') && !(await open()).includes('bedrock'))
    assert.match(await page.locator('[data-view=bedrock] .needs').textContent(), /systems/)
    // The list has only the views that the data opens, until the reader asks for the others.
    assert.ok(await page.locator('[data-view=bedrock]').isHidden())
    await page.click('#rest')
    assert.ok(await page.locator('[data-view=bedrock]').isVisible())
    await page.click('#rest')
    for (const box of await page.locator('#have input').all()) await box.check()
    const all = `opens ${ids.length} of ${ids.length} views`
    await page.waitForFunction((t) => document.querySelector('#count').textContent.includes(t), all)

    const broken = await page.evaluate(async () => {
      const all = [...document.querySelectorAll('[data-view] :is(a, img)')].map((el) => el.href ?? el.src)
      const states = await Promise.all(all.map(async (u) => [u, (await fetch(u)).status]))
      return states.filter(([, s]) => s !== 200)
    })
    assert.deepEqual(broken, [])
    await page.close()
    console.log(`${total} questions find their view in the first three, and ${first} of them as the first`)
  },

  /** A new view gets a correct page before a person writes its texts, also with a new kind of data. */
  async grow({ base, tab, ready }) {
    const added = (0, eval)(strangers).map(defineView)
    const { warn } = console
    let told = ''
    let files
    views.push(...added)
    try {
      console.warn = (text) => (told += text)
      files = await build(['ladder', 'radio'])
    } finally {
      console.warn = warn
      views.splice(-added.length)
    }
    const html = (path) => files.find((f) => f.path === path).text
    for (const word of [
      'ladder',
      'radio',
      'title, description',
      'cards.mjs ladder',
      'models/*.json',
      'Signals',
    ])
      assert.ok(told.includes(word), 'the build tells what is missing: ' + word)
    assert.match(html('views/ladder/index.html'), /content="[^"]*preview\.png"/)
    assert.match(html('og/views/ladder-small.svg'), /^<svg /)

    const page = await tab(base, { ...phone, reducedMotion: 'reduce' })
    await page.route('**/lib/views/index.js', async (r) => {
      const body = (await (await r.fetch()).text()) + `\nviews.push(...${strangers})`
      await r.fulfill({ contentType: 'text/javascript', body })
    })
    await page.route(/(views\/(ladder\/|radio\/)?|-small\.svg)$/, (r) => {
      const path = new URL(r.request().url()).pathname.replace(/^.*?\/(views|og)\//, '$1/')
      const svg = path.endsWith('.svg')
      return r.fulfill({
        contentType: svg ? 'image/svg+xml' : 'text/html',
        body: html(svg ? path : path + 'index.html'),
      })
    })
    await ready(page, base + 'views/ladder/')
    assert.ok((await page.locator('#live .cv-stage [data-cap]').count()) > 80)
    assert.equal(await page.locator('h1').textContent(), 'Which capability costs the most?')
    assert.match(await page.locator('#found').textContent(), /costs the most\.\s*$/)
    await page.locator('#own').scrollIntoViewIfNeeded()
    await page.waitForSelector('#own .cv-stage [data-cap]')
    assert.equal(await page.locator('#rows th').last().textContent(), 'Cost')
    await ready(page, base + 'views/radio/')
    assert.match(await page.locator('.fields').textContent(), /Signals.*Add a set of signals/)
    for (const id of ['ladder', 'radio']) {
      await page.goto(`${base}views/${id}/`)
      for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        assert.ok(await fits(page), `${id} fits ${width}`)
      }
    }

    // The list has the new family, and the finder knows the new kind of data.
    await ready(page, base + 'views/')
    assert.equal(await page.locator('.family h2', { hasText: 'Signals from outside' }).count(), 1)
    await page.fill('#word', 'signal')
    assert.equal(await page.locator('#near [data-view]').first().getAttribute('data-view'), 'radio')
    await page.fill('#word', '')
    const shut = (id) => page.locator(`[data-view=${id}].shut`).count()
    await page.locator('#have input[value=needs]').check()
    await page.waitForFunction(() => /opens/.test(document.querySelector('#count').textContent))
    assert.equal(await shut('radio'), 1)
    assert.equal(await page.locator('[data-view=radio] .needs').textContent(), 'Add a set of signals.')
    await page.locator('#have input[value="+Signals"]').check()
    await page.waitForFunction(() => !document.querySelector('[data-view=radio].shut'))
    assert.equal(await shut('ladder'), 1)
    await page.close()
    console.log('A view without texts gets a page, a place in the list and an answer from the finder')
  },
}
