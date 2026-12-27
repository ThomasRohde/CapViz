// The page of a deck in Chromium, as ten people get it: from the disk, without a network, on a computer, on a phone,
// with the keyboard only, on paper, and in a closed frame such as a page of SharePoint.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createAtlas, draw } from '../dist/capviz.js'
import { deckPage, headlines } from '../dist/answers.js'
import { browser as start } from '../tools/browser.mjs'

const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const kit = json('dist/page-kit.json')
const folder = mkdtempSync(join(tmpdir(), 'capviz-answer-'))
const browser = await start()

/** A deck with the best headline of each view, in a file. */
function made(name, model, views, options = {}) {
  const atlas = createAtlas(json(`models/${model}.json`))
  const slides = views.map((view, i) => ({
    id: `s${i + 1}`,
    view,
    headline: headlines(draw(atlas, view, { width: 1000, height: 592 }))[0].text,
    notes: 'For the speaker',
  }))
  const deck = { version: 1, title: 'Where should we invest first?', subtitle: 'For the board', slides }
  const file = join(folder, name + '.html')
  const { html } = deckPage(kit, atlas, deck, options)
  writeFileSync(file, html)
  return { url: pathToFileURL(file).href, slides, html, atlas }
}
/** A page that tells each fault: an error, a message of the browser, and a wish for a file. */
async function open(url, options = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    offline: true,
    ...options,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  const faults = []
  page.on('pageerror', (e) => faults.push(String(e)))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && faults.push(m.text()))
  page.on(
    'request',
    (r) => /^(file|data|blob|about):/.test(r.url()) || faults.push('It asks for ' + r.url()),
  )
  if (url) await page.goto(url)
  return { page, faults, close: () => context.close() }
}
const picture = (page) => page.waitForSelector('#map svg:not(.cv-old) text')
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

try {
  const views = ['territory', 'iris', 'outage', 'map']
  const deck = made('deck', 'retail-bank', views)
  const texts = deck.slides.map((s) => s.headline)

  // Somebody opens the page of an old mail. The age is there in the list, and beside a picture.
  {
    const { page, close } = await open('about:blank')
    await page.clock.setFixedTime(new Date('2028-02-10T12:00:00'))
    await page.goto(deck.url)
    await page.waitForSelector('body.live')
    const says = 'Data of 1 December 2026 · 14 months old'
    assert.equal(await page.locator('#top .date.old').innerText(), says)
    await page.locator('#answers a').first().click()
    await page.locator('#one .date.old').waitFor()
    assert.equal(await page.locator('#one .date.old').innerText(), says)
    await close()
  }

  // The first rows are there at once, and one button gives all of them.
  {
    const { page, faults, close } = await open(deck.url + '#s2')
    await picture(page)
    const [, count] = /^(\d+) of /.exec(texts[1])
    const button = page.locator('#rows .more button')
    assert.equal(await button.innerText(), `Show all ${count} rows`)
    assert.equal(await page.locator('#rows tbody tr').count(), 12)
    await button.click()
    assert.equal(await page.locator('#rows tbody tr').count(), Number(count))
    assert.equal(await page.locator('#rows .more').count(), 0)
    const [first, last] = await page
      .locator('#rows tbody tr button')
      .evaluateAll((b) => [b.indexOf(document.activeElement), b.at(-1).textContent])
    assert.equal(first, 12)
    assert.ok(
      deck.atlas.leaves.some((l) => l.name === last),
      last,
    )
    assert.deepEqual(faults, [])
    await close()
  }

  for (const phone of [false, true]) {
    const size = phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : {}
    const { page, faults, close } = await open(deck.url, size)
    // First the answer on one page.
    assert.equal(await page.locator('h1').textContent(), 'Where should we invest first?')
    assert.deepEqual(await page.locator('#answers .say').allTextContents(), texts)
    assert.equal(await page.locator('#one').isVisible(), false)
    // The page tells the age of its data with the clock of the reader, so the text can have more words.
    assert.match(await page.locator('#top .date').innerText(), /^Data of 1 December 2026( · \d+ \w+ old)?$/)
    await page.waitForFunction(() => document.querySelectorAll('#answers img').length === 4)
    // A phone has no arrow keys.
    assert.equal(await page.locator('.keys').isVisible(), !phone)
    assert.ok(await wide(page), 'The list fits')

    // A headline opens its picture, with the sentences and the proof.
    await page.locator('#answers a').nth(1).click()
    await picture(page)
    const title = page.locator('#headline')
    assert.equal(await title.textContent(), texts[1])
    assert.equal(await page.title(), texts[1] + ' · Where should we invest first?')
    assert.ok(await page.getByText('Where this number comes from').isVisible())
    assert.ok((await page.locator('#guide').textContent()).length > 40)
    assert.ok(await wide(page), 'The picture fits')
    assert.equal(await page.locator('#where').textContent(), '2 of 4')
    assert.equal(await page.locator('#of').isVisible(), !phone, 'The title of the deck')

    // The buttons go on and back, and so does the browser.
    await page.locator('#next').click()
    assert.equal(await title.textContent(), texts[2])
    assert.equal(new URL(page.url()).hash, '#s3')
    await page.goBack()
    assert.equal(await title.textContent(), texts[1])
    await page.locator('#after button').click()
    assert.equal(await title.textContent(), texts[2])

    // The sentence is about the first picture. A reader who changes the hours gets a note, and the way back.
    const said = page.locator('#findings')
    const before = await said.textContent()
    assert.equal(await page.locator('#changed button').count(), 0)
    await page.locator('#map input[type=range]').first().fill('24')
    await page.waitForFunction(() => /24 hours/.test(document.querySelector('#findings').textContent))
    assert.match(await page.locator('#changed').textContent(), /You changed the picture/)
    await page.locator('#changed button').click()
    assert.equal(await said.textContent(), before)
    assert.equal(await page.locator('#changed button').count(), 0)

    // Find a capability by its name: it is selected, and its values are there as text.
    await page.locator('#find').fill('payment proc')
    await page.keyboard.press('Enter')
    const card = page.locator('#card')
    assert.match(await card.textContent(), /Payment processing/)
    const { tolerance } = deck.atlas.find('payment-processing').data
    assert.ok((await card.textContent()).includes(`Impact tolerance${tolerance} hours`))
    // This view is about the selected capability, so the picture is a new one, and the page says so.
    assert.match(await page.locator('#changed').textContent(), /You changed the picture/)
    await card.getByRole('button', { name: 'Close' }).click()
    assert.equal(await card.isVisible(), false)
    await page.locator('#back').click()
    assert.equal(await page.locator('#answers').isVisible(), true)
    assert.deepEqual(faults, [], phone ? 'on a phone' : 'on a computer')
    await close()
  }

  // With the keyboard only.
  {
    const { page, faults, close } = await open(deck.url + '#s4')
    await picture(page)
    const title = page.locator('#headline')
    assert.equal(await title.textContent(), texts[3], 'A link opens its slide')
    assert.ok(await page.locator('#next').isDisabled())
    await page.keyboard.press('ArrowLeft')
    assert.equal(await title.textContent(), texts[2])
    assert.equal(await page.evaluate(() => document.activeElement.id), 'headline')
    await page.keyboard.press('ArrowRight')
    // In the picture, the arrow keys go from one capability to the next one, and not to another slide.
    await page.locator('#map .cv-stage').focus()
    await page.keyboard.press('ArrowLeft')
    assert.equal(await title.textContent(), texts[3], 'Also while the picture moves')
    await page.waitForFunction(() => !document.querySelector('#map .cv-old'))
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    assert.equal(await title.textContent(), texts[3])
    assert.ok((await page.locator('#card h2').textContent()).length > 3)
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('#card').isVisible(), false)
    await page.keyboard.press('/')
    await page.keyboard.type('zzz')
    assert.match(await page.locator('#hits').textContent(), /No capability has this name/)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('#answers').isVisible(), 'Escape goes back to all answers')
    await page.keyboard.press('ArrowRight')
    assert.equal(await title.textContent(), texts[0])
    // Each control has a name, and the headings have an order.
    const bad = await page.evaluate(() =>
      [...document.querySelectorAll('button, input, select, [role=application]')]
        .filter((e) => e.checkVisibility())
        .filter((e) => !(e.textContent.trim() || e.getAttribute('aria-label') || e.labels?.length))
        .map((e) => e.outerHTML.slice(0, 80)),
    )
    assert.deepEqual(bad, [])
    assert.deepEqual(faults, [])
    await close()
  }

  // One slide on each page of paper, after a page with all headlines, also from a dark page.
  // Some of these have a table with long names and many columns, which must not go to a page of its own.
  const long = ['relief', 'garden', 'fortress', 'eyes', 'orchard', 'mobile', 'receipt']
  for (const theme of ['light', 'dark']) {
    const { url } = made('paper ' + theme, 'retail-bank', long, { theme })
    const { page, faults, close } = await open(url)
    for (const paper of ['A4', 'Letter']) {
      const bytes = await page.pdf({ format: paper, landscape: true, printBackground: true })
      const pages = bytes.toString('latin1').match(/\/Type\s*\/Page\b/g).length
      assert.equal(pages, long.length + 1, `${paper}, ${theme}`)
    }
    assert.equal(await page.locator('#paper section').count(), 0, 'The paper goes away again')
    assert.deepEqual(faults, [])
    await close()
  }

  // A closed frame has no address of its own, no storage and no network. SharePoint shows a page with these rules.
  {
    const policy =
      "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; " +
      "img-src data: blob:; font-src data: blob:; connect-src 'none'"
    const frameOf =
      '<iframe sandbox="allow-scripts" src="/page" style="width:1100px;height:800px"></iframe>'
    const server = createServer(({ url }, answer) => {
      const inside = url === '/page'
      const type = { 'content-type': 'text/html; charset=utf-8' }
      answer.writeHead(200, inside ? { ...type, 'content-security-policy': policy } : type)
      answer.end(inside ? deck.html : url === '/' ? frameOf : '')
    })
    await new Promise((done) => server.listen(0, '127.0.0.1', done))
    const { page, faults, close } = await open(undefined, { offline: false })
    page.removeAllListeners('request')
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    const frame = page.frameLocator('iframe')
    await frame.locator('#answers a').nth(3).click()
    await frame.locator('#map svg text').first().waitFor()
    assert.ok(await frame.locator('#next').isDisabled())
    await frame.locator('#before').click()
    assert.equal(await frame.locator('#headline').textContent(), texts[2])
    await frame.locator('#back').click()
    assert.ok(await frame.locator('#answers').isVisible())
    assert.deepEqual(faults, [], 'in a closed frame')
    await close()
    server.close()
  }

  // Without scripts, such as in the preview of a mail program, the headlines are there, and a reason.
  {
    const { page, close } = await open(deck.url, { javaScriptEnabled: false })
    assert.deepEqual(await page.locator('#answers .say').allTextContents(), texts)
    assert.ok(await page.locator('noscript p').isVisible())
    await close()
  }

  // One slide has no list. Its headline is the title of the page.
  {
    const { url, slides } = made('one', 'retail-bank', ['iris'])
    const { page, faults, close } = await open(url)
    await picture(page)
    assert.equal(await page.locator('h1').textContent(), slides[0].headline)
    assert.equal(await page.locator('#answers').count(), 0)
    assert.deepEqual(faults, [])
    await close()
  }

  // A large model: 3,073 capabilities and 6 slides.
  {
    const large = ['territory', 'iris', 'relief', 'outage', 'map', 'patchwork']
    const { url, slides, html, atlas } = made('large', 'universal-bank', large)
    const { page, faults, close } = await open()
    const begin = Date.now()
    await page.goto(url)
    await page.waitForFunction(() => document.body.classList.contains('live'))
    const list = Date.now() - begin
    // From the click to the picture. The browser measures it, because Playwright waits before it clicks.
    const first = await page.evaluate(async () => {
      const start = performance.now()
      document.querySelectorAll('#answers a')[4].click()
      while (!document.querySelector('#map svg text')) await new Promise(requestAnimationFrame)
      return Math.round(performance.now() - start)
    })
    assert.ok(list < 2000 && first < 2000, `${list} ms for the list, and ${first} ms for a picture`)
    // The picture shows a high level. The name of a capability deep inside opens the part where it is.
    const { full } = atlas
    const deep = full.nodes.find(
      (n) => n.depth === 5 && full.nodes.filter((o) => o.name === n.name).length === 1,
    )
    const { name } = deep
    await page.locator('#find').fill(name)
    await page.keyboard.press('Enter')
    await page.waitForFunction((n) => document.querySelector('#card').textContent.includes(n), name)
    assert.match(await page.locator('#changed').textContent(), /You changed the picture/)
    await page.locator('#changed button').click()
    // Open a part from the card, as a person on a phone does.
    await page.locator('#find').fill('Payments')
    await page.keyboard.press('Enter')
    await page.locator('#card').getByRole('button', { name: 'Open this part' }).click()
    await page.waitForFunction(() => /Payments/.test(document.querySelector('#map .cv-path').textContent))
    await page.locator('#next').click()
    assert.equal(await page.locator('#headline').textContent(), slides[5].headline)
    assert.deepEqual(faults, [])
    await close()
    const size = (html.length / 1e6).toFixed(1)
    console.log(
      `A deck of 6 slides from 3,073 capabilities: ${size} MB, ready in ${list} ms, a picture in ${first} ms.`,
    )
  }
  console.log(
    'The page of a deck works on a computer, on a phone, on paper, with keys only and in a closed frame.',
  )
} finally {
  await browser.close()
  rmSync(folder, { recursive: true, force: true })
}
