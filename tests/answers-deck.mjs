import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { readZip } from '../dist/office/zip.js'

// The deck of Atlas in a real browser: its slides, new data, the show, and the files.
const server = spawn(process.execPath, ['tools/serve.mjs'], {
  windowsHide: true,
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const folder = '.tmp/answers-deck/'
rmSync(folder, { recursive: true, force: true })
mkdirSync(folder, { recursive: true })

/** The capabilities with nothing inside, from the plain file, so that a number here does not come from CapViz. */
const leaves = (list) => list.flatMap((c) => (c.children?.length ? leaves(c.children) : [c]))
const { roots } = JSON.parse(readFileSync('models/retail-bank.json', 'utf8'))
const bank = leaves(roots)
const values = (c) => c.values ?? c
/** The groups at level 2 with a mean maturity below 3, which the slide shows, and their part of the money. */
const weakGroups = (valuesOf) => {
  const groups = roots
    .flatMap((root) => root.children)
    .map((group) => {
      const inside = leaves([group]).map(valuesOf)
      const sum = (key) => inside.reduce((a, v) => a + v[key], 0)
      return { spend: sum('spend'), maturity: sum('maturity') / inside.length }
    })
  const money = (list) => list.reduce((a, g) => a + g.spend, 0)
  const weak = groups.filter((g) => g.maturity < 3)
  return { count: weak.length, part: Math.round((100 * money(weak)) / money(groups)) }
}
const below = bank.filter((c) => values(c).maturity < values(c).target).length

let b
try {
  const base = String((await once(server.stdout, 'data'))[0])
    .trim()
    .split(' ')[1]
  b = await browser()
  const errors = []
  const open = async (options) => {
    const context = await b.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
      reducedMotion: 'reduce',
      ...options,
    })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => errors.push(String(e.stack ?? e)))
    page.on('response', (r) => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()))
    page.on('request', (r) => {
      if (r.url().startsWith('http') && !r.url().startsWith(base)) errors.push('Outside request ' + r.url())
    })
    return page
  }
  const page = await open({ permissions: ['clipboard-read', 'clipboard-write'] })
  const text = (q) => page.locator(q).first().textContent()
  const wait = (q, what) =>
    page.waitForFunction(
      ([q, w]) => new RegExp(w).test(document.querySelector(q)?.textContent ?? ''),
      [q, what],
    )
  const saved = () => page.evaluate(() => window.atlasApp.work.extra.get('deck'))
  const order = async () => (await saved()).slides.map((s) => s.id)
  const pick = (n) => page.click(`.deck-list li:nth-child(${n}) .deck-pick`)
  const download = async (act) => {
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), act()])
    const path = folder + file.suggestedFilename()
    await file.saveAs(path)
    return path
  }

  // A person can be faster than the first headline of the page. The slide has the headline too, and not the question.
  const fast = await open()
  await fast.route('**/lib/answer/headline.js', async (route) => {
    await new Promise((r) => setTimeout(r, 2500))
    await route.continue()
  })
  await fast.goto(base + 'atlas/?view=iris&theme=light')
  await fast.click('#deck-add')
  await fast.waitForFunction(() => window.atlasApp.work.extra.get('deck')?.slides.length === 1)
  const early = await fast.evaluate(() => window.atlasApp.work.extra.get('deck').slides[0].headline)
  assert.match(early, new RegExp(`^${below} of ${bank.length} capabilities are below`))
  await fast.context().close()

  // One picture goes into the deck with its headline, and the headline has the number of the plain file.
  await page.goto(base + 'atlas/?view=iris&theme=light')
  await page.click('#deck-add')
  await wait('#deck-open', '1$')
  assert.equal(await text('#deck-add'), 'Slide 1')
  let deck = await saved()
  assert.equal(deck.slides.length, 1)
  assert.match(deck.slides[0].headline, new RegExp(`^${below} of ${bank.length} capabilities are below`))
  // The button now opens the slide.
  await page.click('#deck-add')
  await page.waitForSelector('.paper-view svg [data-cap]')
  assert.equal(await page.inputValue('.paper-head'), deck.slides[0].headline)
  await wait('.deck-check', 'The data says the same')

  // No deck: the page offers the stories. A new deck can go back.
  await page.click('text=Start a new deck')
  assert.equal(await page.locator('.deck-story').count(), 9)
  await page.click('text=Take the last deck back')
  assert.deepEqual((await saved()).slides, deck.slides)
  await page.click('text=Start a new deck')
  await page.fill('.deck-own input', 'xyzzy plugh')
  await page.keyboard.press('Enter')
  await wait('.deck-word', 'found no picture')
  await page.click('.deck-story:has-text("Where should we invest?")')
  await page.waitForSelector('.paper-view svg')
  deck = await saved()
  assert.equal(deck.title, 'Where should we invest?')
  assert.equal(deck.slides.length, 6)
  assert.equal(new Set(deck.slides.map((s) => s.headline)).size, 6)
  assert.equal(await page.inputValue('.deck-title'), deck.title)

  // The words of a person: a false number has a mark, and the correct words are one click away.
  const { count, part } = weakGroups(values)
  const relief = deck.slides.findIndex((s) => s.view === 'relief') + 1
  await pick(relief)
  await page.fill(
    '.paper-head',
    `${part + 20}% of the yearly spend is in the ${count} capabilities at level 2 with a mean maturity below 3`,
  )
  // A click just after the last letter opens the other slide, and it is not lost.
  await pick(relief === 1 ? 2 : 1)
  assert.match(await text('.deck-place'), relief === 1 ? /^Slide 2/ : /^Slide 1/)
  await wait(`.deck-list li:nth-child(${relief})`, 'Not true')
  await pick(relief)
  await wait('.deck-check', 'The data does not say this')
  assert.match(await text('#deck-open'), /6/)
  assert.match(await page.getAttribute('#deck-open', 'aria-label'), /1 slide to look at/)
  await page.click('.deck-check >> text=Use the headline of CapViz')
  await wait('.deck-check', 'The data says the same')
  assert.match(await page.inputValue('.paper-head'), new RegExp(`^${part}% of the yearly spend`))
  assert.equal((await saved()).slides[relief - 1].own, undefined)

  // Sentences and notes.
  const own = 'We asked the people of each domain.'
  await page.fill('.paper-texts', `${own}\n\nThis is a second sentence.`)
  await page.fill('#deck-notes', 'Thank the finance team.')
  const slide = (await saved()).slides[relief - 1]
  assert.deepEqual(slide.texts, [own, 'This is a second sentence.'])
  assert.equal(slide.notes, 'Thank the finance team.')

  // Move with the buttons, the keys and the pointer. A slide that goes out can come back.
  const first = await order()
  await pick(1)
  await page.click('[aria-label="Move the slide one place later"]')
  assert.deepEqual(await order(), [first[1], first[0], ...first.slice(2)])
  await page.focus('.deck-list .on .deck-pick')
  await page.keyboard.press('Alt+ArrowUp')
  assert.deepEqual(await order(), first)
  const row = await page.locator('.deck-list li:nth-child(1)').boundingBox()
  const third = await page.locator('.deck-list li:nth-child(3)').boundingBox()
  await page.mouse.move(row.x + 50, row.y + 20)
  await page.mouse.down()
  await page.mouse.move(row.x + 50, third.y, { steps: 6 })
  await page.mouse.move(row.x + 50, third.y + third.height - 10, { steps: 4 })
  await page.mouse.up()
  assert.deepEqual(await order(), [first[1], first[2], first[0], ...first.slice(3)])
  await page.focus('.deck-list .on .deck-pick')
  await page.keyboard.press('Delete')
  assert.equal((await order()).length, 5)
  await page.click('.deck-taken >> text=Undo')
  assert.equal((await order()).length, 6)
  // In this page, Ctrl and Z belong to the deck, not to the model.
  await page.locator('.deck-list .on .deck-pick').focus()
  await page.keyboard.press('Control+z')
  assert.deepEqual(await order(), first)

  // New data: CapViz headlines get a new one, and the words of a person never change.
  const mine = 'Our people are the reason'
  await pick(first.indexOf('orchard') + 1)
  await page.fill('.paper-head', mine)
  await page.evaluate(
    (ids) => {
      const edits = ids.map((id) => ({ do: 'set', id, values: { spend: 60, maturity: 5 } }))
      window.atlasApp.work.edit(edits, 'Test')
    },
    bank.slice(0, 12).map((c) => c.id),
  )
  await wait('.deck-news', 'new headline')
  await wait(`.deck-list li:nth-child(${relief})`, 'New headline')
  await pick(relief)
  await wait('.deck-check', 'Before.*Now')
  await page.click('.deck-news .solid')
  // The own headline stays, and the person hears that CapViz has another number for its picture.
  await wait('.deck-news', '^The data changed. One slide with your own headline needs a look.$')
  await wait(`.deck-list li:nth-child(${first.indexOf('orchard') + 1})`, 'Look')
  deck = await saved()
  const { part: share } = weakGroups((c) => (bank.indexOf(c) < 12 ? { spend: 60, maturity: 5 } : values(c)))
  assert.match(deck.slides[relief - 1].headline, new RegExp(`^${share}%`))
  assert.equal(deck.slides.find((s) => s.view === 'orchard').headline, mine)

  // The deck is there after the page loads again.
  await page.evaluate(() => window.atlasApp.work.flush())
  await page.reload()
  await wait('#deck-open', '6$')
  assert.deepEqual(await saved(), deck)

  // The show: the title, all headlines, and one live picture for all slides. The deck is open after the reload.
  await page.click('text=Start the show')
  await wait('.show-place', '1 / 8')
  assert.equal(await text('.show-title h1'), deck.title)
  await page.keyboard.press('ArrowRight')
  assert.deepEqual(
    await page.locator('.show-answers b').allTextContents(),
    deck.slides.slice(0, -1).map((s) => s.headline),
  )
  // The last slide tells where to start. Its words are of a person, so they are the answer above the facts.
  assert.equal(await text('.show-answer'), mine)
  await page.keyboard.press('ArrowRight')
  assert.equal(await text('.show-page h1'), deck.slides[0].headline)
  await page.waitForSelector('.show-view [data-cap]')
  await page.evaluate(() => (document.querySelector('.show-view .cv-stage').dataset.same = 'yes'))
  for (const s of deck.slides.slice(1)) {
    await page.mouse.click(700, 60)
    assert.equal(await text('.show-page h1'), s.headline)
  }
  assert.equal(await page.locator('.show-view .cv-stage[data-same]').count(), 1)
  await page.keyboard.press('ArrowRight')
  assert.equal(await text('.show-place'), '8 / 8')
  await page.keyboard.press('Home')
  for (let i = 0; i <= relief; i++) await page.keyboard.press('PageDown')
  await page.keyboard.press('p')
  assert.equal(await text('.show-notes .own'), 'Thank the finance team.')
  assert.equal(await text('.show-texts p'), own)
  // The presenter points to a capability and sees its values.
  const block = page.locator('.show-view [data-cap]:has([data-mark])').last()
  const pointed = await page.evaluate(
    (id) => window.atlasApp.stage.atlas.full.find(id).name,
    await block.getAttribute('data-cap'),
  )
  const box = await block.locator('[data-mark]').first().boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await wait('.show-view .cv-tip.cv-show', pointed + '.*Maturity')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#show').count(), 0)
  assert.ok(await page.locator('.deck-title').isVisible())

  // PowerPoint: the headline is the title of its slide, and the notes of the person are in the file.
  const part1 = async (path, name) =>
    String(Buffer.from(await readZip(readFileSync(path)).get(name).read()))
  const pptx = await download(() => page.click('.deck-do >> text=PowerPoint'))
  assert.match(pptx, /where-should-we-invest\.pptx$/)
  const files = readZip(readFileSync(pptx))
  assert.ok(files.has('ppt/slides/slide8.xml') && !files.has('ppt/slides/slide9.xml'))
  assert.ok(
    (await part1(pptx, `ppt/slides/slide${relief + 2}.xml`)).includes(`${share}% of the yearly spend`),
  )
  let notes = ''
  for (const [name] of files) if (/notesSlide\d+\.xml$/.test(name)) notes += await part1(pptx, name)
  assert.ok(notes.includes('Thank the finance team.'))

  // The template of a company: a wrong file gives a reason, and the correct one stays until a person removes it.
  await page.click('text=Use our template')
  await page.setInputFiles('#send input[type=file]', 'package.json')
  await wait('#send [role=alert]', 'cannot use package.json')
  await page.setInputFiles('#send input[type=file]', pptx)
  await wait('#send .send-file', 'where-should-we-invest.pptx')
  await page.click('#send >> text=Done')
  await page.click('text=Open in Atlas')
  assert.match(await text('#deck-add'), /^Slide \d$/)
  await page.goto(base + 'atlas/?view=iris&theme=light&where=' + encodeURIComponent('maturity<2'))
  await page.waitForSelector('#stage-a svg')
  await page.click('#share-open')
  await wait('#share-template', 'In your template where-should-we-invest.pptx')

  // One slide of the picture with the marks of a filter. The title is what the filter finds.
  const few = bank.filter((c) => values(c).maturity < 2).length
  const one = await download(() => page.click('[data-file=slide]'))
  assert.match(
    await part1(one, 'ppt/slides/slide1.xml'),
    new RegExp(`${few} of ${bank.length} capabilities`),
  )
  assert.ok(!readZip(readFileSync(one)).has('ppt/slides/slide2.xml'))
  await page.click('#share-open')
  await page.click('#share-template button')
  await page.click('#send button:text-is("Remove")')
  await page.click('#share-open')
  await wait('#share-template', 'the design of CapViz')

  // The picture on the clipboard.
  await page.click('[data-file=copy]')
  await wait('#toast', 'on the clipboard')
  const size = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read()
    return (await createImageBitmap(await item.getType('image/png'))).width
  })
  assert.ok(size > 1400)

  // A page to send. It has only the columns of the picture, and it works with no server.
  await page.click('#share-open')
  await page.click('[data-file=page]')
  await page.waitForSelector('#send .solid:not(:disabled)')
  assert.match(await text('.send-says'), /This file has 119 names.*maturity.*Not in the file/)
  const small = await download(() => page.click('#send .solid'))
  assert.ok(!readFileSync(small, 'utf8').includes('"spend"'))
  const alone = await (await b.newContext({ offline: true })).newPage()
  alone.on('pageerror', (e) => errors.push('In the page: ' + e))
  await alone.goto(String(pathToFileURL(small)))
  assert.match(await alone.locator('h1').first().textContent(), new RegExp(`^${few} of ${bank.length}`))
  await alone.waitForSelector('svg [data-cap]')

  // A phone: a swipe goes on, the page is not wider than the screen, and a tap goes on too.
  const phone = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await phone.goto(base + 'atlas/?view=map&theme=dark')
  await phone.click('#deck-open')
  await phone.click('.deck-story:has-text("What do we have?")')
  await phone.waitForSelector('.paper-view svg')
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await phone.click('text=Start the show')
  await phone.waitForFunction(() => /1 \/ \d\d?$/.test(document.querySelector('.show-place').textContent))
  await phone.waitForFunction(() => !/\/ 1$/.test(document.querySelector('.show-place').textContent))
  const swipe = (from, to) =>
    phone.evaluate(
      ([a, z]) => {
        const at = (type, clientX) =>
          document
            .querySelector('.show-screen')
            .dispatchEvent(
              new PointerEvent(type, { bubbles: true, pointerType: 'touch', clientX, clientY: 300 }),
            )
        at('pointerdown', a)
        at('pointerup', z)
      },
      [from, to],
    )
  await swipe(300, 80)
  await swipe(300, 80)
  assert.match(await phone.textContent('.show-place'), /^3 \//)
  await swipe(80, 300)
  assert.match(await phone.textContent('.show-place'), /^2 \//)

  // 3,073 capabilities.
  const large = await open()
  await large.goto(base + 'atlas/?model=universal-bank&view=map&theme=light')
  await large.waitForSelector('#stage-a svg')
  await large.click('#deck-open')
  await large.click('.deck-story:has-text("What can stop us")')
  await large.waitForSelector('.paper-view svg', { timeout: 30_000 })
  const pages = await large.locator('.deck-list li').count()
  assert.ok(pages >= 4)
  // The page and the show have the drawing of the file: the same size, the same level and the same words.
  const drawings = await large.evaluate(async () => {
    const { atlas, dark } = window.atlasApp.stage
    const { deckScenes } = await import('@trohde/capviz/answers')
    const { toSvg } = await import('@trohde/capviz')
    const deck = window.atlasApp.work.extra.get('deck')
    const { slides } = await deckScenes(deck, atlas, { theme: dark ? 'dark' : undefined, summary: false })
    return slides.map(({ scene }) => {
      const svg = new DOMParser().parseFromString(toSvg(scene), 'image/svg+xml').documentElement
      const words = [...svg.querySelectorAll('text')].map((t) => t.textContent.trim())
      return { size: `0 0 ${scene.width} ${scene.height}`, words: words.join('|') }
    })
  })
  assert.ok(drawings.every((d) => d.words.length > 60))
  const shown = (box) =>
    large.locator(box + ' .cv-stage > svg').evaluateAll((all) => {
      const words = [...all.at(-1).querySelectorAll('text')].map((t) => t.textContent.trim())
      return { size: all.at(-1).getAttribute('viewBox'), words: words.join('|') }
    })
  for (let i = 0; i < pages; i++) {
    await large.click(`.deck-list li:nth-child(${i + 1}) .deck-pick`)
    await large.waitForTimeout(1000)
    assert.deepEqual(await shown('.paper-view'), drawings[i], 'slide ' + (i + 1))
  }
  await large.click('text=Start the show')
  await large.waitForFunction(
    (n) => document.querySelector('.show-place')?.textContent.endsWith('/ ' + n),
    pages + 2,
    {
      timeout: 60_000,
    },
  )
  for (let i = 0; i < pages + 1; i++) {
    await large.keyboard.press('ArrowRight')
    if (!i) continue
    await large.waitForTimeout(1600)
    assert.deepEqual(await shown('.show-view'), drawings[i - 1], 'page ' + (i + 2) + ' of the show')
  }
  await large.keyboard.press('Escape')
  await large.click('text=Page to send')
  await large.waitForSelector('#send .solid:not(:disabled)', { timeout: 30_000 })
  assert.match(await large.textContent('.send-says'), /This file has 3,073 names/)

  assert.deepEqual(errors, [])
  console.log(
    'Deck of Atlas passed: slides, new data, show, PowerPoint, template, page to send, phone, 3,073 capabilities',
  )
} finally {
  await b?.close()
  server.kill()
}
