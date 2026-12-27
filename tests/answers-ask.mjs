import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { readWorkbook } from '../dist/capviz.js'

// The question, the headline, the rows and the filter of the Atlas app, in a real browser. The numbers come again from
// the plain JSON files here, and not from the library.
const leavesOf = (file) => {
  const out = []
  const walk = (n, domain) =>
    n.children?.length ? n.children.forEach((c) => walk(c, domain)) : out.push({ ...n, domain })
  for (const root of JSON.parse(readFileSync('models/' + file + '.json')).roots) walk(root, root.name)
  return out
}
const bank = leavesOf('retail-bank')
const large = leavesOf('universal-bank')
const weak = (n) => n.maturity < 3 && n.importance >= 4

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
  const open = async (query, options = {}) => {
    const context = await b.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
      ...options,
    })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('response', (r) => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()))
    page.on('request', (r) => {
      if (r.url().startsWith('http') && !r.url().startsWith(base)) errors.push('Outside request ' + r.url())
    })
    await page.goto(base + 'atlas/' + query)
    await page.waitForSelector('#headline:not(:empty)')
    return page
  }
  const page = await open('?theme=light')
  const text = (q, p = page) => p.locator(q).first().textContent()
  const look = (p = page) => p.evaluate(() => window.atlasApp.stage.look)
  const current = () => page.evaluate(async () => (await import('/atlas/headline.js')).current())
  const view = (id) => page.waitForFunction((id) => window.atlasApp.view().view.id === id, id)
  const says = (words, p = page) =>
    p.waitForFunction((w) => document.querySelector('#headline').textContent.includes(w), words)
  /** Ask, and wait until all answers have their headline. */
  const ask = async (words, p = page) => {
    await p.fill('#ask', words)
    await p.waitForSelector('#ask-list:not([aria-busy]) .ask-row[role=option]')
  }

  // The answer is the large line, and the question of the view is a small one above it.
  const least = Math.min(...bank.map((n) => n.maturity))
  const lowest = bank.filter((n) => n.maturity === least).map((n) => n.short ?? n.name)
  assert.equal(
    await text('#headline'),
    `${lowest.slice(0, -1).join(', ')} and ${lowest.at(-1)} have the lowest maturity: ${least}`,
  )
  assert.equal(await text('#question'), 'Where does each capability live?')
  assert.deepEqual(await current(), { headline: await text('#headline'), own: false })
  const size = (q) => page.locator(q).evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
  assert.ok((await size('#headline')) > 1.4 * (await size('#question')))

  // The head has one height, so the picture does not jump, and a movement between two views does not stop.
  const head = () => page.locator('.head').evaluate((e) => e.offsetHeight)
  const high = await head()
  for (const id of ['constellations', 'garden', 'ladders', 'iris']) {
    await page.evaluate((id) => window.atlasApp.go(id), id)
    await view(id)
    assert.equal(await head(), high, id)
  }
  const below = bank.filter((n) => n.maturity < n.target)
  await says(`${below.length} of 87 capabilities are below their target`)

  // From the number to its rows, with one click. All of them, and a row selects its capability.
  await page.click('#headline-rows')
  await page.waitForSelector('#rows [data-row]')
  assert.equal(await page.locator('#rows [data-row]').count(), below.length)
  const names = await page.locator('#rows [data-row] button').allTextContents()
  assert.deepEqual([...names].sort(), below.map((n) => n.name).sort())
  await page.click('#rows [data-row="0"]')
  await page.waitForFunction(
    (n) => document.querySelector('#rows .on')?.textContent.startsWith(n),
    names[0],
  )
  assert.equal(new URL(page.url()).searchParams.get('select'), below.find((n) => n.name === names[0]).id)
  await page.evaluate(() => (navigator.clipboard.writeText = async (t) => void (window.copied = t)))
  await page.click('text=Copy the rows')
  const copied = (await page.evaluate(() => window.copied)).split('\n').map((r) => r.split('\t'))
  assert.equal(copied.length, below.length + 1)
  assert.deepEqual(copied[0], ['Name', 'Maturity', 'Target', 'Gap'])
  for (const [name, now, goal, gap] of copied.slice(1)) {
    const n = below.find((x) => x.name === name)
    assert.deepEqual(
      [Number(now), Number(goal), Number(gap)],
      [n.maturity, n.target, n.target - n.maturity],
    )
  }
  await page.locator('#rows').press('Escape')
  await page.waitForSelector('#rows', { state: 'hidden' })

  // An own headline that is not true. The false parts have a line, and one click writes the correct words.
  await page.click('#headline-change')
  await page.fill('#headline-field', '80 of 87 capabilities are below their target')
  await page.waitForSelector('.said.false')
  assert.deepEqual(await page.locator('.behind mark').allTextContents(), ['80'])
  assert.match(await text('.said'), new RegExp(`${below.length} of 87`))
  // A person can use the own words. Then a clear mark stays beside them.
  await page.press('#headline-field', 'Enter')
  assert.deepEqual(await current(), { headline: '80 of 87 capabilities are below their target', own: true })
  assert.match(await page.getAttribute('.mark', 'aria-label'), /says something else/)
  await page.click('.mark')
  await page.click('.instead')
  await page.waitForSelector('.said.true')
  assert.equal(
    await page.inputValue('#headline-field'),
    `${below.length} of 87 capabilities are below their target`,
  )
  await page.fill('#headline-field', 'Our customers will love this')
  await page.waitForSelector('.said.unknown')
  assert.match(await text('.said'), /CapViz cannot check this/)
  // The words of a person are text, and never markup.
  const own = 'Close <b>these</b> gaps first'
  await page.fill('#headline-field', own)
  await page.click('.writer .solid')
  assert.equal(await text('#headline'), own)
  // The headline belongs to its picture, and it is there again after a visit to another view and a new start.
  await page.evaluate(() => window.atlasApp.go('garden'))
  await view('garden')
  await page.waitForFunction((t) => document.querySelector('#headline').textContent !== t, own)
  assert.equal((await current()).own, false)
  await page.goBack()
  await says(own)
  await page.reload()
  await page.waitForSelector('#headline:not(:empty)')
  await says(own)
  // The other headlines of CapViz, and the way back to the first one.
  await page.click('#headline-change')
  const list = page.locator('.writer li button')
  assert.ok((await list.count()) >= 3 && (await list.count()) <= 5)
  const second = await list.nth(1).textContent()
  await list.nth(1).click()
  assert.deepEqual(await current(), { headline: second, own: false })
  await page.click('#headline-change')
  await list.first().click()
  await says(`${below.length} of 87 capabilities are below their target`)

  // Without words, the field gives questions that this data can answer, each with its answer.
  await page.locator('#stage-a').focus()
  await page.keyboard.press('?')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'ask')
  await page.waitForFunction(() => document.querySelectorAll('.ask-row[role=option]').length === 6)
  const spend = bank.reduce((a, n) => a + n.spend, 0)
  const low = bank.filter((n) => n.maturity < 3).reduce((a, n) => a + n.spend, 0)
  assert.match(
    (await page.locator('.ask-row').allTextContents()).join('\n'),
    new RegExp(
      `${Math.round((100 * low) / spend)}% of the yearly spend is in capabilities with a maturity below 3`,
    ),
  )

  // A question gives the views, the best one first. The words tell how CapViz read it. The keys choose one.
  await ask('What happens if payments stops for 4 hours?')
  assert.equal(await text('.ask-told'), 'About Payments, 4 hours')
  assert.equal(await page.getAttribute('#ask', 'aria-activedescendant'), 'ask-0')
  await page.keyboard.press('ArrowDown')
  assert.equal(await page.getAttribute('#ask', 'aria-activedescendant'), 'ask-1')
  assert.equal(await page.getAttribute('#ask-1', 'aria-selected'), 'true')
  await page.keyboard.press('ArrowUp')
  const promised = await text('#ask-0 .ask-line')
  await page.keyboard.press('Enter')
  await view('outage')
  assert.deepEqual((await look()).params, { capability: 'payments', hours: 4 })
  await says(promised)
  assert.equal(await page.getAttribute('#ask', 'aria-expanded'), 'false')
  // A fast person presses Enter before the answers are there.
  await page.fill('#ask', 'How far are we from our targets?')
  await page.press('#ask', 'Enter')
  await view('iris')
  // Escape closes the list, and then it clears the words.
  await ask('which systems are old')
  await page.keyboard.press('Escape')
  assert.ok(await page.locator('#ask-panel').isHidden())
  await page.keyboard.press('Escape')
  assert.equal(await page.inputValue('#ask'), '')
  // No view has the answer, and CapViz says so.
  await ask('What is the weather in Paris')
  assert.match(await text('.ask-told'), /does not know weather and Paris/)
  assert.match(await text('.ask-told'), /No view answers this question/)
  assert.equal(await page.locator('.ask-row').count(), 6)

  // A question that wants a list. The first line has its number, and Enter gives the list and the marks.
  const both = bank.filter(weak)
  await ask('only the weak and important capabilities')
  assert.match(
    await text('#ask-0 .ask-line'),
    new RegExp(`^${both.length} capabilities: maturity below 3, `),
  )
  await page.keyboard.press('Enter')
  await page.waitForSelector('#rows [data-row]')
  assert.equal((await look()).view, 'map')
  assert.equal((await look()).where, 'maturity<3 and importance>=4')
  await says(`${both.length} of 87 capabilities fit: `)
  assert.equal(await text('.count b'), `${both.length} of 87 capabilities`)
  const found = await page.locator('#rows [data-row] button').allTextContents()
  assert.deepEqual([...found].sort(), both.map((n) => n.name).sort())
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('text=Save as Excel')])
  const sheets = await readWorkbook(new Uint8Array(readFileSync(await file.path())))
  assert.equal(sheets[0].rows.length, both.length + 1)
  assert.match(JSON.stringify(sheets[1].rows), /maturity below 3/)

  // Change the number of a condition, add one with the menu, and take one away.
  await page.click('.chip >> nth=0 >> button >> nth=0')
  await page.fill('.condition [name=value]', '2,5')
  const lower = bank.filter((n) => n.maturity < 2.5 && n.importance >= 4)
  await page.waitForSelector(`.hint:text("This finds ${lower.length} of 87")`)
  await page.keyboard.press('Enter')
  await page.waitForSelector(`.count b:text("${lower.length} of 87")`, { state: 'attached' })
  assert.equal(await page.locator('#rows [data-row]').count(), lower.length)
  await page.click('.filter .add')
  await page.selectOption('.condition [name=column]', 'domain')
  await page.selectOption('.condition [name=value]', 'Technology and data')
  await page.click('.condition .solid')
  const inside = lower.filter((n) => n.domain === 'Technology and data')
  await page.waitForSelector(`.count b:text("${inside.length} of 87")`, { state: 'attached' })
  for (let left = 3; left; left--) {
    await page.locator('.chip .less').first().click()
    await page.waitForFunction((n) => document.querySelectorAll('.chip').length === n, left - 1)
  }
  assert.ok(await page.locator('#filter').isHidden())
  assert.ok(await page.locator('#rows').isHidden())
  assert.equal((await look()).where, undefined)
  // And from nothing, with the button in the bar.
  await page.click('#filter-open')
  await page.selectOption('.condition [name=column]', 'spend')
  await page.selectOption('.condition [name=sign]', 'highest')
  await page.fill('.condition [name=value]', '5')
  await page.click('.condition .solid')
  await page.click('#list-open')
  await page.waitForSelector('#rows [data-row]')
  const top = [...bank].sort((x, y) => y.spend - x.spend).slice(0, 5)
  assert.deepEqual(
    await page.locator('#rows [data-row] button').allTextContents(),
    top.map((n) => n.name),
  )
  await page.context().close()
  console.log('The question, the headline, the rows and the filter')

  // A model with names only tells what data a view needs.
  const names1 = await open('?model=small-city&theme=light')
  await ask('where do we spend too much', names1)
  assert.match(
    await names1.locator('.ask-row.locked').first().textContent(),
    /does not have this data\. Add /,
  )
  await names1.context().close()

  // 3,073 capabilities. No block of the page is longer than 100 ms while a person types. Other programs on the computer
  // can stop the page too, so one of three tries must be good.
  const wide = await open('?model=universal-bank&theme=light')
  await wide.evaluate(() => {
    window.long = []
    new PerformanceObserver((l) => window.long.push(...l.getEntries().map((e) => e.duration))).observe({
      type: 'longtask',
    })
  })
  const worst = []
  for (const words of [
    'only the weak and important ones',
    'which old systems carry us',
    'who owns the most work',
  ]) {
    await wide.fill('#ask', '')
    await wide.evaluate(() => (window.long.length = 0))
    await wide.locator('#ask').pressSequentially(words, { delay: 40 })
    await ask(words, wide)
    worst.push(Math.max(0, ...(await wide.evaluate(() => window.long))))
    if (worst.at(-1) <= 100) break
  }
  assert.ok(Math.min(...worst) <= 100, 'Blocks of the page: ' + worst)

  // A long list draws only the rows that a person can see, and each row is there.
  const many = large.filter((n) => n.maturity < 4)
  await wide.keyboard.press('Escape')
  await wide.evaluate(() => window.atlasApp.stage.show({ view: 'map', where: 'maturity<4' }))
  await wide.click('#list-open')
  await wide.waitForSelector('#rows [data-row]')
  const shown = many.length.toLocaleString('en-GB')
  assert.equal(await text('.count b', wide), `${shown} of 2,230 capabilities`)
  assert.ok((await wide.locator('#rows [data-row]').count()) < 100)
  await wide.evaluate(() => (document.querySelector('.rows-scroll').scrollTop = 1e7))
  const last = `#rows [data-row="${many.length - 1}"] button`
  await wide.waitForSelector(last)
  const id = await wide.getAttribute(last, 'data-id')
  assert.ok(many.some((n) => n.id === id))
  await wide.context().close()
  console.log(
    'A model with 3,073 capabilities. The longest block while a person types: ' + worst.at(-1) + ' ms',
  )

  // A phone: the field has its own line, the list is below the picture, and nothing is wider than the screen.
  const phone = await open('?view=iris', {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const fits = () => phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  assert.ok(await fits())
  await phone.tap('#ask')
  await ask('only the weak and important capabilities', phone)
  assert.ok(await fits())
  await phone.tap('#ask-0')
  await phone.waitForSelector('#rows [data-row]')
  assert.ok(await fits())
  const place = (q) => phone.locator(q).evaluate((e) => e.getBoundingClientRect().top)
  assert.ok((await place('#rows')) > (await place('#stage-a')))
  await phone.tap('#rows .close')
  await phone.tap('.chip button')
  assert.ok(await fits())
  await phone.context().close()

  // One number is the answer, before the pictures. Its rows are one key away, and their sum is the number.
  const sum = await open('?view=iris&theme=light')
  await ask('What is our total run cost?', sum)
  const money = bank.reduce((all, n) => all + n.spend, 0)
  const total = money.toLocaleString('en-GB', { maximumFractionDigits: 2 })
  assert.ok((await text('.ask-row.fact .ask-line', sum)).includes(total), total)
  assert.equal(await sum.getAttribute('.ask-row.fact', 'aria-selected'), 'true')
  assert.ok((await sum.locator('.ask-row:not(.fact)').count()) >= 1)
  await sum.press('#ask', 'Enter')
  await sum.waitForSelector('#rows [data-row]')
  assert.ok((await text('#headline', sum)).includes(total))
  const amounts = await sum
    .locator('#rows tbody tr')
    .evaluateAll((rows) => rows.map((r) => Number(r.children[1].textContent)))
  assert.equal(amounts.length, new Set(bank.map((n) => n.domain)).size)
  assert.ok(Math.abs(amounts.reduce((a, v) => a + v, 0) - money) < 0.1, String(amounts))
  // The number is about the model of now, so the headline and its rows follow a change.
  await sum.evaluate(
    (id) => window.atlasApp.work.edit([{ do: 'set', id, values: { spend: 60 } }], 'Test'),
    bank[0].id,
  )
  const later = money - bank[0].spend + 60
  const laterText = later.toLocaleString('en-GB', { maximumFractionDigits: 2 })
  await sum.waitForFunction((t) => document.querySelector('#headline').textContent.includes(t), laterText)
  await sum.waitForFunction(
    (whole) =>
      Math.abs(
        [...document.querySelectorAll('#rows tbody tr')].reduce(
          (a, r) => a + Number(r.children[1].textContent),
          0,
        ) - whole,
      ) < 0.1,
    later,
  )

  // The data does not have what the question needs. The person sees that first, and Enter opens nothing.
  await sum.fill('#ask', 'Which partners do we depend on?')
  await sum.press('#ask', 'Enter')
  await sum.waitForSelector('.ask-lacks')
  await sum.waitForSelector('#ask-list:not([aria-busy]) .ask-row[role=option]')
  assert.match(await text('.ask-lacks', sum), /says nothing about partners/)
  assert.equal(await text('.ask-heading', sum), 'Near to your question')
  assert.ok(await sum.locator('#ask-panel').isVisible())
  assert.equal(await sum.locator('.ask-row[aria-selected=true]').count(), 0)
  assert.match(await text('.ask-box [role=status]', sum), /says nothing about partners/)
  await sum.keyboard.press('ArrowDown')
  assert.equal(await sum.locator('.ask-row[aria-selected=true]').count(), 1)
  await sum.context().close()

  // A picture that is only near to the question says so, also after the answers close.
  const near = await open('?theme=light')
  const press = async (words) => {
    await ask(words, near)
    await near.press('#ask', 'Enter')
    await near.waitForSelector('#ask-list', { state: 'hidden' })
  }
  const beside = (words) =>
    near.waitForFunction((w) => document.querySelector('#near').textContent === w, words)
  await press('How busy are we in March?')
  await says('The busiest time', near)
  await beside('Near to your question. Not used: “March”.')
  await near.evaluate(() => window.atlasApp.go('garden'))
  await beside('')
  await near.goBack()
  await beside('Near to your question. Not used: “March”.')
  await press('Where are we weak?')
  await beside('')
  await press('Which domain has the highest cost, and which capabilities does it have?')
  await beside('The first part of your question. Not answered: “which capabilities does it have?”')
  await near.context().close()

  // An own headline stays when new data changes the usual settings of its picture. When CapViz says something else now,
  // the person sees that.
  for (const id of ['orchard', 'chains', 'balance']) {
    const kept = await open(`?view=${id}&theme=light`)
    const words = 'This is where we start'
    const before = await text('#headline', kept)
    await kept.click('#headline-change')
    await kept.fill('#headline-field', words)
    await kept.press('#headline-field', 'Enter')
    await says(words, kept)
    await kept.evaluate(async () => {
      const { work } = window.atlasApp
      // The best start of before is done, and another capability has a large part of the money.
      const edits = work.atlas.leaves.map((l, i) => ({
        do: 'set',
        id: l.id,
        values: { maturity: i % 3 ? 5 : 1, spend: i === 40 ? 300 : (i % 7) + 1 },
      }))
      work.edit(edits, 'New data')
      await work.settled()
    })
    await kept.waitForFunction((id) => window.atlasApp.view()?.view.id === id, id)
    await kept.waitForSelector('.mark.look:visible')
    assert.equal(await text('#headline', kept), words, id)
    assert.match(await kept.getAttribute('.mark', 'title'), /now/, `${id}: ${before}`)
    // A look at the field changes nothing. To write the words again means that they are true for the new data.
    await kept.click('.mark')
    await kept.waitForSelector('.said >> text=The data changed after you wrote this.')
    await kept.press('#headline-field', 'Escape')
    await kept.waitForSelector('.mark.look:visible')
    await kept.click('#headline-change')
    await kept.fill('#headline-field', 'We start here now')
    await kept.press('#headline-field', 'Enter')
    await says('We start here now', kept)
    assert.equal(await kept.locator('.mark.look').count(), 0, id)
    await kept.context().close()
  }
  assert.deepEqual(errors, [])
  console.log('Verified the question, the headline, the rows and the filter')
} finally {
  await b?.close()
  server.kill()
}
