import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'

// Nothing of a deck is lost, false or in the wrong place: two tabs, new data, a slow library, a question that asks for
// another deck, a damaged deck, and a browser without its store.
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
  const context = () => b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  const open = async (c, query, before) => {
    const page = await c.newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => errors.push(String(e.stack ?? e)))
    if (before) await before(page)
    await page.goto(base + 'atlas/?' + query)
    await page.waitForFunction(() => window.atlasApp)
    return page
  }
  const views = (page) =>
    page.evaluate(() => (window.atlasApp.work.extra.get('deck')?.slides ?? []).map((s) => s.view).join())
  const has = (page, list) =>
    page.waitForFunction(
      (list) =>
        (window.atlasApp.work.extra.get('deck')?.slides ?? []).map((s) => s.view).join() === list &&
        document.querySelector('#deck-open i')?.textContent === String(list.split(',').length),
      list,
    )
  /** The headline above the picture. It has a small part of the library of its own, so it can come after the button. */
  const headline = async (page) => {
    await page.waitForFunction(() => document.querySelector('#headline')?.innerText.trim())
    return page.locator('#headline').innerText()
  }
  const show = async (page, view) => {
    await page.evaluate((view) => window.atlasApp.stage.show({ view }), view)
    await page.waitForFunction((view) => window.atlasApp.view().scene?.view.id === view, view)
    await page.waitForSelector('#deck-add:not(.in):not([disabled])')
  }
  const add = async (page, view) => {
    await show(page, view)
    await page.click('#deck-add')
    await page.waitForSelector('#deck-add.in')
  }

  const twoTabs = async () => {
    const c = await context()
    const a = await open(c, 'view=map&theme=light')
    await add(a, 'iris')
    await a.evaluate(() => window.atlasApp.work.flush())
    const id = await a.evaluate(() => window.atlasApp.work.id)
    const other = await open(c, `model=${id}&view=map&theme=light`)
    await has(other, 'iris')
    await add(a, 'territory')
    await a.evaluate(() => window.atlasApp.work.flush())
    // The other tab shows the new slide, and its own change keeps it.
    await has(other, 'iris,territory')
    await add(other, 'spread')
    await other.evaluate(() => window.atlasApp.work.flush())
    await has(a, 'iris,territory,spread')
    await a.reload()
    await a.waitForFunction(() => window.atlasApp)
    await has(a, 'iris,territory,spread')
    await c.close()
  }

  // The other tab still has to store its last view when the news about a new slide comes. With `own`, a change of its own
  // comes too, while it reads what the first tab wrote.
  const busyTab = async (own = false) => {
    const c = await context()
    const a = await open(c, 'view=map&theme=light')
    await add(a, 'iris')
    await a.evaluate(() => window.atlasApp.work.flush())
    const id = await a.evaluate(() => window.atlasApp.work.id)
    const other = await open(c, `model=${id}&view=map&theme=light`)
    await has(other, 'iris')
    await show(a, 'territory')
    await other.evaluate((own) => {
      const { work } = window.atlasApp
      const { get } = IDBObjectStore.prototype
      let left = own
      new BroadcastChannel('capviz-atlas').onmessage = ({ data }) => {
        if (data.what === 'model') work.memo({ opened: Date.now() })
        IDBObjectStore.prototype.get = function (id) {
          // Nothing waits now, so the write of the last view found what the first tab wrote.
          if (left && this.name === 'models' && !work.waiting) {
            left = false
            work.extra.set('own', 'Mine')
          }
          return get.call(this, id)
        }
      }
    }, own)
    await a.click('#deck-add')
    await a.waitForSelector('#deck-add.in')
    await a.evaluate(() => window.atlasApp.work.flush())
    await has(other, 'iris,territory')
    const mine = (page) => page.evaluate(() => window.atlasApp.work.extra.get('own'))
    assert.equal(await mine(other), own ? 'Mine' : undefined)
    await add(other, 'spread')
    await other.evaluate(() => window.atlasApp.work.flush())
    await has(a, 'iris,territory,spread')
    assert.equal(await mine(a), own ? 'Mine' : undefined)
    await c.close()
  }
  const busyWithOwn = () => busyTab(true)

  const newData = async () => {
    const c = await context()
    const page = await open(c, 'view=map&theme=light')
    await add(page, 'iris')
    const old = await page.evaluate(() => window.atlasApp.work.extra.get('deck').slides[0].headline)
    await page.evaluate(() => {
      const { work } = window.atlasApp
      const model = structuredClone(work.model)
      const change = (list) => {
        for (const n of list) {
          if (n.maturity !== undefined) n.maturity = Math.min(5, n.maturity + 1.5)
          change(n.children ?? [])
        }
      }
      change(model.roots)
      work.set(model, 'New data')
    })
    await page.click('#deck-open')
    await page.click('text=Page to send')
    await page.waitForFunction(() => /Save the page, /.test(document.querySelector('#send').textContent))
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#send .solid')])
    const html = readFileSync(await file.path(), 'utf8')
    const said = /<h1 id="headline">(.*?)<\/h1>/.exec(html)[1]
    // Counted here from the new model: a capability is below its target when both values are there.
    const [below, all] = await page.evaluate(() => {
      const flat = (n) => (n.children?.length ? n.children.flatMap(flat) : [n])
      const leaves = window.atlasApp.work.model.roots.flatMap(flat)
      return [leaves.filter((n) => n.maturity < n.target).length, leaves.length]
    })
    assert.notEqual(said, old)
    assert.match(said, new RegExp(`^${below} of ${all} `))
    // Own words above a new number: the window tells it before the page goes out.
    await page.waitForFunction(() => !document.querySelector('#send').open)
    await page.fill('.paper-head', 'We are nearly there')
    await page.waitForFunction(() => window.atlasApp.work.extra.get('deck').slides[0].said)
    await page.evaluate(() => {
      const { work } = window.atlasApp
      const model = structuredClone(work.model)
      const first = (n) => (n.children?.length ? first(n.children[0]) : n)
      Object.assign(first(model.roots[0]), { maturity: 1, target: 5 })
      work.set(model, 'One more change')
    })
    await page.click('text=Page to send')
    await page.waitForSelector('#send >> text=1 slide with your own headline needs a look')
    await c.close()
  }

  const slowLibrary = async () => {
    const c = await context()
    let free
    const wait = new Promise((done) => (free = done))
    const page = await open(c, 'view=iris&theme=light', (page) =>
      page.route('**/answers.js', async (route) => {
        await wait
        await route.continue()
      }),
    )
    await page.waitForSelector('#deck-add:not([disabled])')
    const said = await headline(page)
    await page.click('#deck-add')
    await page.evaluate(() => window.atlasApp.stage.show({ view: 'spread' }))
    await page.waitForFunction(() => window.atlasApp.view().scene?.view.id === 'spread')
    free()
    await page.waitForFunction(() => window.atlasApp.work.extra.get('deck')?.slides.length === 1)
    const slide = await page.evaluate(() => window.atlasApp.work.extra.get('deck').slides[0])
    assert.equal(slide.view, 'iris')
    assert.ok(said.includes(slide.headline), `${said} | ${slide.headline}`)
    await c.close()
  }

  const newDeck = async () => {
    const c = await context()
    const page = await open(c, 'view=map&theme=light')
    await add(page, 'iris')
    await page.evaluate(() => {
      const { extra } = window.atlasApp.work
      const deck = structuredClone(extra.get('deck'))
      Object.assign(deck, { title: 'My board deck' })
      extra.set('deck', deck)
    })
    await page.keyboard.press('/')
    await page.keyboard.type('make a deck about cost')
    const line = page.locator('.ask-row', { hasText: 'Make a deck' }).first()
    await line.waitFor()
    assert.doesNotMatch(await page.locator('#ask-list, .ask-list').first().innerText(), /does not know/)
    await line.click()
    // The page tells what the new deck replaced, and one click brings it back, also after a reload.
    await page.waitForSelector('text=This deck is in place of “My board deck” with 1 slide.')
    await page.evaluate(() => window.atlasApp.work.flush())
    await page.reload()
    await page.waitForFunction(() => window.atlasApp)
    assert.equal(
      await page.evaluate(() => window.atlasApp.work.extra.get('deck-before').title),
      'My board deck',
    )
    await c.close()
  }

  const damaged = async () => {
    const c = await context()
    const page = await open(c, 'view=map&theme=light')
    await page.evaluate(() =>
      window.atlasApp.work.extra.set('deck', {
        version: 1,
        slides: [null, 7, { view: 'iris', texts: 'abc' }, { id: 'x', headline: 'No view' }],
      }),
    )
    await page.evaluate(() => window.atlasApp.work.flush())
    await page.reload()
    await page.waitForFunction(() => window.atlasApp)
    await page.waitForFunction(() => document.querySelector('#deck-open i')?.textContent === '1')
    await page.click('#deck-open')
    await page.waitForSelector('.paper-head')
    await page.click('text=PowerPoint')
    await c.close()
  }

  const noStore = async () => {
    const c = await context()
    const page = await open(c, 'view=iris&theme=light', (page) =>
      page.addInitScript(() =>
        Object.defineProperty(window, 'sessionStorage', {
          get() {
            throw new DOMException('No', 'SecurityError')
          },
        }),
      ),
    )
    await page.waitForSelector('#deck-add:not([disabled])')
    assert.ok(await page.locator('#ask').count())
    assert.ok((await headline(page)).length > 20)
    await c.close()
  }

  const wrongPicture = async () => {
    const c = await context()
    const page = await open(c, 'view=map&theme=light')
    await page.evaluate(() =>
      window.atlasApp.work.create({
        name: 'No target',
        measures: { maturity: { role: 'maturity', domain: [1, 5] } },
        roots: [
          {
            name: 'Sales',
            children: [
              { name: 'Pricing', maturity: 2 },
              { name: 'Offers', maturity: 3 },
            ],
          },
          {
            name: 'Risk',
            children: [
              { name: 'Audit', maturity: 4 },
              { name: 'Control', maturity: 1 },
            ],
          },
        ],
      }),
    )
    await page.waitForFunction(() => window.atlasApp.work.name === 'No target')
    await page.evaluate(() =>
      window.atlasApp.work.extra.set('deck', {
        version: 1,
        title: 'Deck',
        slides: [{ id: 'iris', view: 'iris', headline: 'My own words', own: true }],
      }),
    )
    await page.evaluate(() => window.atlasApp.work.flush())
    const id = await page.evaluate(() => window.atlasApp.work.id)
    await page.goto(base + 'atlas/?theme=light#model=' + id + '&view=map')
    await page.reload()
    await page.waitForFunction(() => document.querySelector('#deck-open i')?.textContent === '1')
    await page.click('#deck-open')
    const back = page.locator('button', { hasText: 'Open in Atlas' }).first()
    await back.click()
    await page.waitForSelector('text=This view needs more data')
    await page.evaluate(() => window.atlasApp.stage.show({ view: 'map' }))
    await page.waitForFunction(() => window.atlasApp.view().scene?.view.id === 'map')
    await page.waitForTimeout(300)
    assert.doesNotMatch(await page.locator('#headline').innerText(), /My own words/)
    await c.close()
  }

  const all = {
    twoTabs,
    busyTab,
    busyWithOwn,
    newData,
    slowLibrary,
    newDeck,
    damaged,
    noStore,
    wrongPicture,
  }
  const only = process.argv[2]
  const list = Object.entries(all).filter(([name]) => !only || name === only)
  // Each part has its own computer, so two of them run at the same time.
  const run = async () => {
    for (let one = list.shift(); one; one = list.shift())
      await one[1]().catch((error) => {
        console.error(
          'In the part ' +
            one[0] +
            '. ' +
            String(error.stack)
              .split('\n')
              .find((l) => l.includes('atlas-deck-safe')),
        )
        throw error
      })
  }
  await Promise.all([run(), run()])
  assert.deepEqual(errors, [])
  console.log('A deck stays complete, true and in its place: nine parts pass')
} finally {
  await b?.close()
  server.kill()
}
