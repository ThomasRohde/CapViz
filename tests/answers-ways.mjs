import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { readWorkbook, viewOf } from '../dist/capviz.js'
import { readZip } from '../dist/office/zip.js'

// Three complete jobs of a manager in the Atlas app, with an untidy workbook of 3,073 capabilities, and with the clean
// model of the same bank: from a question to the picture, the rows, the list, the slide and the deck. The test counts
// the clicks, and it does two of the jobs with the keyboard only.
const november = 'tests/files/bank-november.xlsx'
const december = 'tests/files/bank-december.xlsx'
const list = 'Only the weak and important ones of Anna. Give me the list, and mark them on the map'

/** The cells of the workbook, as a person sees them. */
const { rows } = (await readWorkbook(readFileSync(november))).find((s) => s.name === 'Capability model')
const top = rows.findIndex((r) => r[0] === 'Ref')
const column = (words) => rows[top].findIndex((c) => words.test(c))
const [level1, owner, maturity, importance] = [/^Level 1/, /owner/, /as-is/, /importance/].map(column)
const refs = rows.slice(top + 1).filter((r) => /^\d/.test(r[0]))
const groups = new Set(refs.map((r) => String(r[0]).replace(/\.?\d+$/, '')))
const weakOfAnna = refs.filter(
  (r) =>
    !groups.has(String(r[0])) &&
    /^(anna berg|berg, anna|a\. berg)$/i.test(r[owner]) &&
    /^(very )?high$/i.test(r[importance]) &&
    /\d/.test(r[maturity]) &&
    Number(String(r[maturity]).replace(',', '.')) < 3,
)
assert.equal(weakOfAnna.length, 11)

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
  const open = async (query = '', options = {}) => {
    const context = await b.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
      ...options,
    })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => errors.push(String(e.stack ?? e)))
    page.on('request', (r) => {
      if (r.url().startsWith('http') && !r.url().startsWith(base)) errors.push('Outside request ' + r.url())
    })
    await page.goto(base + 'atlas/' + query)
    return page
  }
  const page = await open('?theme=light')
  const text = (q, p = page) => p.locator(q).first().textContent()
  const says = (words, p = page) =>
    p.waitForFunction((w) => document.querySelector('#headline')?.textContent.includes(w), words)
  const at = (key, p = page) => new URL(p.url()).searchParams.get(key)
  let clicks = 0
  const click = async (q, p = page) => {
    clicks++
    await p.click(q)
  }
  /** The bytes of the file that a step gives. */
  const file = async (step, p = page) => {
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), step()])
    return readFileSync(await d.path())
  }
  const part = async (bytes, name) => {
    const entry = readZip(bytes).get(name)
    return Buffer.from(await entry.read()).toString()
  }
  const slide = async (bytes, n = 1) =>
    (await part(bytes, `ppt/slides/slide${n}.xml`)).replace(/<\/a:p>/g, ' ').replace(/<[^>]+>/g, '')
  const counts = {}
  const count = (job) => {
    counts[job] = clicks
    clicks = 0
  }

  // The workbook comes in: open the dialog, choose the file, show the map.
  await click('#own-open')
  clicks++
  await page.setInputFiles('#own input[type=file]', november)
  await click('#own .solid >> text=Show my map')
  await page.waitForFunction(() => window.atlasApp?.stage.atlas.total === 3073)
  count('Open the workbook')

  // 1. Where should we invest first? ---------------------------------------------------------------
  await click('#ask')
  await page.keyboard.type('Where should we invest first?')
  await page.waitForSelector('#ask-list:not([aria-busy]) .ask-row[role=option]')
  const answer = await text('.ask-row .ask-line')
  await click('.ask-row')
  // The answer that the person chose is the headline above the picture, and its rows are one click away.
  await says(answer)
  await click('#headline-rows')
  await page.waitForSelector('#rows [data-row]')
  assert.ok((await page.locator('#rows [data-row]').count()) > 3)
  await click('#share-open')
  const first = await file(() => click('[data-file=slide]'))
  const title = await slide(first)
  assert.ok(title.includes(answer), title.slice(0, 300))
  count('1. Answer, picture, rows, slide')

  // 2. The list of Anna ----------------------------------------------------------------------------
  await click('#ask')
  await page.keyboard.press('Control+a')
  await page.keyboard.type(list)
  await page.waitForSelector('.ask-row.found[aria-selected=true]')
  await click('.ask-row.found')
  // The rows of the headline can still be there for a moment.
  await page.waitForSelector('#rows h2 >> text=11 capabilities')
  const names = await page.locator('#rows [data-row] button').allTextContents()
  const deepest = (r) => r.slice(level1, level1 + 5).findLast((c) => c)
  assert.deepEqual([...names].sort(), weakOfAnna.map(deepest).sort())
  // The map has only these 11, so a person can read each name. The other way is the complete map with marks.
  const inMap = () =>
    page
      .locator('#stage-a svg')
      .first()
      .evaluate((s) => s.textContent.replace(/\s/g, ''))
  await page.waitForSelector('#only-open[aria-pressed=true]')
  await page.waitForFunction(
    () => document.querySelectorAll('#stage-a [data-cap]:not([data-group])').length === 11,
  )
  const drawnNames = await inMap()
  for (const n of names) assert.ok(drawnNames.includes(n.replace(/\s/g, '')), n)
  const book = await readWorkbook(await file(() => click('#rows >> text=Save as Excel')))
  assert.equal(book[0].rows.filter((r) => names.includes(r[0])).length, 11)
  await click('#share-open')
  const marked = await file(() => click('[data-file=slide]'))
  assert.match(await slide(marked), /11 of 2,230 capabilities/)
  count('2. List, marks, Excel, slide')
  await page.click('#only-open')
  await page.waitForSelector('#stage-a .cv-over')
  // The marks have their own colour, and it is in the picture of the slide.
  await page.click('#share-open')
  // All names of this level fit on the slide, so CapViz does not ask first.
  const ringed = await file(() => page.click('[data-file=slide]'))
  const pictures = [...readZip(ringed).keys()].filter((n) => n.endsWith('.svg'))
  assert.ok((await part(ringed, pictures.at(-1))).includes('#D6006C'))

  // 3. A deck for the board in a template, and the workbook of the next month ------------------------
  await click('#ask')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('Make a deck for the board about where we should invest')
  await page.waitForSelector('[data-deck="Where should we invest?"]')
  await click('[data-deck]')
  await page.waitForSelector('.deck-list')
  const saved = () => page.evaluate(() => window.atlasApp.work.extra.get('deck').slides)
  const before = await saved()
  assert.ok(before.length >= 4)
  await click('#deck >> text=Use our template')
  clicks++
  await page.setInputFiles('#send input[type=file]', 'tests/files/templates/company.potx')
  await page.waitForSelector('#send .send-file')
  await click('#send >> text=Done')
  const deck = await file(() => click('.deck-do >> text=PowerPoint'))
  const all = await Promise.all(before.map((_, i) => slide(deck, i + 2)))
  all.push(await slide(deck, before.length + 2))
  // The template has less room, so a picture can take a higher level with its own title. Then Atlas names this picture.
  await page.waitForSelector('text=The PowerPoint file is ready')
  const told = await page.textContent('#toast')
  for (const s of before)
    if (!all.some((t) => t.includes(s.headline))) {
      const { title } = viewOf(s.view)
      assert.match(told, new RegExp(`In your template, .*${title}.* a higher level with its own title`))
    }
  assert.ok([...readZip(deck).keys()].some((n) => /slideMaster1\.xml$/.test(n)))
  count('3a. Deck in the template')
  await click('#own-open')
  clicks++
  await page.setInputFiles('#update input[type=file]', december)
  await click('#update #up-take')
  await page.waitForSelector('#update h2 >> text=changes are in the model')
  await click('#update .up-row >> text=Close')
  await page.waitForSelector('#deck-open.news')
  // The deck is still open, and it says what changed.
  await page.waitForSelector('.deck-news >> text=/slides? ha(s|ve) a new headline/')
  await click('.deck-news >> text=/Take/')
  await page.waitForFunction(() => !document.querySelector('.deck-list .changed'))
  const after = await saved()
  const fresh = after.filter((s, i) => s.headline !== before[i].headline).length
  assert.ok(fresh > 0 && fresh < before.length, fresh + ' new headlines')
  count('3b. New data, new headlines')
  console.log(
    Object.entries(counts)
      .map(([job, n]) => `${job}: ${n} clicks`)
      .join('\n'),
  )

  // The same with the keyboard only -----------------------------------------------------------------
  const keys = await open('?model=universal-bank&theme=light')
  await keys.waitForFunction(() => window.atlasApp?.stage.atlas.total === 3073)
  /** Press a key until an element has the focus. A person must not need many. */
  const go = async (q, key = 'Tab', most = 12) => {
    for (let i = 0; i <= most; i++) {
      if (await keys.evaluate((q) => document.activeElement?.matches(q), q)) return i
      await keys.keyboard.press(key)
    }
    throw new Error(`${q} has no focus after ${most} times ${key}`)
  }
  const focused = () => keys.evaluate(() => document.activeElement.textContent)
  await keys.keyboard.press('/')
  await keys.keyboard.type('Where should we invest first?')
  await keys.keyboard.press('Enter')
  await keys.waitForFunction(() => window.atlasApp.view().view.id !== 'map')
  // The next element after the answer is the button for its rows.
  assert.ok((await go('#headline-rows')) <= 2)
  await keys.keyboard.press('Enter')
  await keys.waitForSelector('#rows [data-row]')
  await keys.keyboard.press('Escape')
  await keys.waitForSelector('#rows', { state: 'hidden' })
  assert.ok(await keys.evaluate(() => document.activeElement.id === 'headline-rows'))
  await go('#share-open', 'Shift+Tab')
  await keys.keyboard.press('Enter')
  await go('[data-file=slide]')
  assert.ok((await slide(await file(() => keys.keyboard.press('Enter'), keys))).length > 100)
  await keys.keyboard.press('/')
  await keys.keyboard.type('Give me the list of the weak and important capabilities')
  await keys.keyboard.press('Enter')
  await keys.waitForSelector('#rows [data-row]')
  for (let i = 0; i < 9 && !(await focused()).includes('Save as Excel'); i++)
    await keys.keyboard.press('Tab')
  const plain = await readWorkbook(await file(() => keys.keyboard.press('Enter'), keys))
  const model = JSON.parse(readFileSync('models/universal-bank.json'))
  let mine = 0
  const walk = (n) =>
    n.children?.length ? n.children.forEach(walk) : (mine += n.maturity < 3 && n.importance >= 4)
  model.roots.forEach(walk)
  const sheet = plain[0].rows
  assert.equal(sheet.length - sheet.findIndex((r) => r[0] === 'Name') - 1, mine)

  // A name and Enter open the capability, and no dialog comes back.
  await keys.keyboard.press('Escape')
  await keys.keyboard.press('/')
  await keys.keyboard.type('payment initiation')
  await keys.keyboard.press('Enter')
  await keys.waitForFunction(
    () => document.querySelector('#notes h2.name')?.textContent === 'Payment initiation',
  )
  assert.equal(await keys.locator('dialog[open], #ask-panel:not([hidden])').count(), 0)

  // One large thing at a time -------------------------------------------------------------------------
  const shown = () =>
    keys.evaluate(() =>
      ['#rows', '#deck', '#table', '.plate', '#stage-b'].filter((q) =>
        document.querySelector(q)?.checkVisibility(),
      ),
    )
  await keys.click('#headline-rows')
  await keys.waitForSelector('#rows [data-row]')
  assert.deepEqual(await shown(), ['#rows', '.plate'])
  await keys.click('#table-open')
  assert.deepEqual(await shown(), ['#table', '.plate'])
  await keys.click('#deck-open')
  assert.deepEqual(await shown(), ['#deck'])
  await keys.keyboard.press('Escape')
  assert.deepEqual(await shown(), ['.plate'])
  await keys.click('#deck-open')
  await keys.click('#table-open')
  assert.deepEqual(await shown(), ['#table', '.plate'])
  await keys.click('#more-open')
  await keys.click('#compare')
  assert.deepEqual(await shown(), ['.plate', '#stage-b'])
  await keys.click('#deck-open')
  assert.deepEqual(await shown(), ['#deck'])

  // Escape closes the top thing only, and the focus goes back ------------------------------------------
  const esc = await open('?view=iris&theme=light')
  await says('of 87 capabilities', esc)
  await esc.click('#headline-rows')
  await esc.waitForSelector('#rows [data-row]')
  await esc.click('#filter-open')
  await esc.keyboard.press('Escape')
  assert.ok(await esc.locator('#rows').isVisible(), 'the filter closes first')
  assert.equal(await esc.evaluate(() => document.activeElement.id), 'filter-open')
  await esc.keyboard.press('Escape')
  assert.ok(!(await esc.locator('#rows').isVisible()), 'then the rows')
  await esc.close()

  // A file of a picture says which level it shows, because the line above the picture does not go with it.
  const deep = await open('?model=universal-bank&view=map&theme=light')
  await deep.waitForFunction(() => window.atlasApp?.stage.scene)
  const { level, height } = await deep.evaluate(() => {
    const { scene } = window.atlasApp.stage
    return { level: scene.atlas.options.level, height: scene.height }
  })
  await deep.click('#share-open')
  const drawing = String(await file(() => deep.click('[data-file=svg]'), deep))
  assert.match(drawing, new RegExp(`level ${level} of 5`))
  assert.equal(Number(/viewBox="0 0 \S+ (\S+)"/.exec(drawing)[1]), height + 20)
  await deep.close()

  // The headline that a person chose, and the marks of a sentence -------------------------------------
  const own = await open('?view=iris&theme=light')
  await says('of 87 capabilities', own)
  await own.click('#headline-change')
  const other = await own.locator('.writer li button').nth(1).textContent()
  await own.locator('.writer li button').nth(1).click()
  await says(other, own)
  await own.locator('.finding:not(:disabled)').first().click()
  await own.waitForSelector('#stage-a .cv-over')
  assert.equal(
    at('finding', own),
    await own.locator('.finding[aria-pressed=true]').getAttribute('data-finding'),
  )
  // The words stay readable below the mouse.
  const [ink, ground] = await own
    .locator('.finding[aria-pressed=true]')
    .evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor])
  assert.deepEqual([ink, ground], ['rgb(255, 255, 255)', 'rgb(16, 43, 53)'])
  await own.click('#share-open')
  assert.match(String(await file(() => own.click('[data-file=svg]'), own)), /cv-over/)
  await own.click('#share-open')
  const chosen = await file(() => own.click('[data-file=slide]'), own)
  assert.ok((await slide(chosen)).includes(other), other)
  assert.ok(
    (await part(chosen, [...readZip(chosen).keys()].filter((n) => n.endsWith('.svg')).at(-1))).includes(
      '#D6006C',
    ),
  )
  await own.click('#deck-add')
  await own.waitForFunction(() => /1$/.test(document.querySelector('#deck-open').textContent))
  const [kept] = await own.evaluate(() => window.atlasApp.work.extra.get('deck').slides)
  assert.equal(kept.headline, other)
  assert.ok(kept.finding > 0)

  // The model keeps the headline, for a second tab, for the next visit and for its backup.
  const again = async () => {
    const tab = await own.context().newPage()
    tab.on('pageerror', (e) => errors.push(String(e.stack ?? e)))
    await tab.goto(own.url())
    return tab
  }
  const stored = () => own.waitForFunction(() => window.atlasApp.work.state === 'saved')
  await stored()
  const second = await again()
  await says(other, second)
  const words = 'We start with the weakest work'
  await own.click('#headline-change')
  await own.fill('#headline-field', words)
  await own.press('#headline-field', 'Enter')
  await says(words, own)
  await stored()
  await says(words, second)
  await second.close()
  const third = await again()
  await says(words, third)
  // Another picture has its own headline.
  await third.goto(own.url().replace('view=iris', 'view=map'))
  await third.waitForFunction((w) => {
    const said = document.querySelector('#headline')?.textContent
    return said && said !== w
  }, words)
  await third.close()
  const { headlines } = await own.evaluate(() => window.atlasApp.work.card.extra)
  assert.deepEqual(
    Object.values(headlines).map((h) => h.own),
    [words],
  )
  const link = await open('?view=iris&theme=light&finding=' + kept.finding)
  await link.waitForSelector('#stage-a .cv-over')
  assert.equal(await link.locator('.finding[aria-pressed=true]').count(), 1)

  // A link to a map in the browser of another person shows no other map -------------------------------
  await own.click('#share-open')
  assert.ok(await own.locator('#share-link').isVisible())
  const address = own.url().split('/atlas/')[1]
  for (const query of [address, '?model=own', '?model=own&embed=1']) {
    const guest = await open(query)
    await guest.waitForSelector('h1 >> text=This map is not in your browser')
    assert.match(await text('main', guest), /Export, and then Page to send/)
    assert.equal(await guest.locator('svg [data-cap]').count(), 0)
  }
  assert.deepEqual(errors, [])
  console.log('Verified three complete jobs, with the mouse and with the keyboard')
} finally {
  await b?.close()
  server.kill()
}
