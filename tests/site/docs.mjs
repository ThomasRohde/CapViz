import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createAtlas, overview } from '../../dist/capviz.js'

const repository = 'https://github.com/ThomasRohde/CapViz/blob/main/'
const guides = [
  ...['', 'model/', 'library/', 'cli/', 'recipes/', 'custom-views/', 'atlas/', 'questions/'],
  ...['engine/', 'workbench/', 'api/', 'algorithm/', 'evaluation/'],
].map((path) => 'docs/' + path)

// The name on npm. All install commands and all imports in the texts have it.
const name = '@trohde/capviz'
// Before npm, the site had a finished package of each version. The hash is what npm writes in a lock
// file. These files stay as they are: with other bytes, a project that has one in a lock file cannot
// install. A new version gets no file here.
const packages = {
  '1.0.0':
    'sha512-8jLdVY9htqVbr7Pv6m+G5Scee+HmW5dQataMzZDqPbZXJu3D/vjOVWT36iYhB3oZC6MjIxVgbr9EeZChkCRK6g==',
  '1.1.0':
    'sha512-qQCAefdrRv2hcPSYeelCCUC5PDgWBKyRxYvNnM24qpB7VwdaeiUnvQLHj/D9e7qYYt6u76oZiMOUg+cbBmJgmQ==',
}

const text = (path) => readFileSync(path, 'utf8')
const files = (folder, end) =>
  readdirSync(folder, { recursive: true })
    .map((path) => folder + '/' + path.replaceAll('\\', '/'))
    .filter((path) => path.endsWith(end) && !path.includes('node_modules'))

/** Goes to each live example, and waits until the frame shows its own drawing. */
async function examples(page) {
  const benches = page.locator('.bench')
  const all = await benches.count()
  for (let i = 0; i < all; i++) {
    const bench = benches.nth(i)
    await bench.scrollIntoViewIfNeeded()
    await bench.and(page.locator('[data-state="ready"]')).waitFor({ state: 'attached' })
    const where = `${page.url()} example ${i + 1}`
    assert.equal(await bench.locator('.fault').textContent(), '', where)
    const marks = bench.frameLocator('iframe').locator('svg').locator('text, [data-cap]')
    assert.ok((await marks.count()) > 2, where)
  }
  return all
}

async function open({ base, tab, ready }) {
  const page = await tab(base, { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
  let live = 0
  for (const path of guides) {
    await ready(page, base + path)
    assert.equal(await page.locator('h1').count(), 1, path)
    assert.equal(await page.locator('.guides [aria-current="page"]').count(), 1, path + ' in the list')
    live += await examples(page)
  }
  assert.ok(live >= 12, 'live examples: ' + live)

  // The text and the pictures are in the file, so they are there before a script runs.
  const html = await (await page.request.get(base + 'docs/')).text()
  assert.match(html, /<h1[^>]*>Make your first map/)
  assert.equal(html.split('class="bench').length, html.split('class="sheet"><svg').length, 'still pictures')
  await page.close()
  console.log(`${guides.length} guides open, and ${live} live examples draw`)
}

async function change({ base, tab, ready }) {
  const page = await tab(base, { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
  await ready(page, base + 'docs/')
  await examples(page)
  const bench = page.locator('.bench').first()
  const code = bench.locator('textarea')
  const names = bench.frameLocator('iframe:not(.next)').locator('svg')
  const text = await code.inputValue()

  await code.fill(text.replace('Repair bikes', 'Mend bikes'))
  await names.filter({ hasText: 'Mend' }).waitFor()

  // A fault gives a message, and the last good picture stays.
  await code.fill(text.replace("view: 'territory'", "view: 'teritory'"))
  await page.waitForFunction(() => document.querySelector('.bench .fault').textContent.includes('teritory'))
  assert.match(await names.textContent(), /Mend/)

  await bench.getByRole('button', { name: 'Undo my changes' }).click()
  await names.filter({ hasText: 'Repair' }).waitFor()
  assert.equal(await code.inputValue(), text)
  assert.equal(await bench.locator('.fault').textContent(), '')
  await page.close()
  console.log('A reader can change an example, sees a fault, and can go back')
}

async function links({ base, tab }) {
  const page = await tab(base)
  await page.goto(base + 'docs/')
  const { broken, files } = await page.evaluate(
    async ([base, guides, repository]) => {
      const read = async (url) => {
        const r = await fetch(url)
        return { ok: r.ok, page: new DOMParser().parseFromString(await r.text(), 'text/html') }
      }
      const pages = new Map()
      for (const path of guides) pages.set(base + path, await read(base + path))
      const [broken, files, seen] = [[], new Set(), new Map()]
      for (const [from, { page }] of pages)
        for (const a of page.querySelectorAll('a[href], img[src], link[href]')) {
          const url = new URL(a.getAttribute('href') ?? a.getAttribute('src'), from)
          const [place, id] = url.href.split('#')
          if (place.startsWith(repository)) files.add(decodeURI(place.slice(repository.length)))
          if (!place.startsWith(base)) continue
          const known = pages.get(place)
          if (known) {
            if (id && !known.page.getElementById(decodeURIComponent(id))) broken.push(`${from} ${url.href}`)
            continue
          }
          if (!seen.has(place)) seen.set(place, (await fetch(place)).ok)
          if (!seen.get(place)) broken.push(`${from} ${url.href}`)
        }
      // Each result of the search goes to a heading that exists.
      const index = await (await fetch(base + 'docs/search.json')).json()
      for (const [to] of index) {
        const [place, id] = (base + to).split('#')
        if (id && !pages.get(place)?.page.getElementById(decodeURIComponent(id)))
          broken.push('search ' + to)
      }
      return { broken, files: [...files] }
    },
    [base, guides, repository],
  )
  assert.deepEqual(broken, [])
  assert.ok(files.length > 10)
  assert.deepEqual(
    files.filter((path) => !existsSync(path)),
    [],
    'each link to a file on GitHub has a file in the repository',
  )
  await page.close()
  console.log('Links, headings and pictures in the guides are correct')
}

async function search({ base, tab, ready }) {
  const page = await tab(base, { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
  // The live examples come late on a slow network, and the search does not wait for them.
  let send
  const late = new Promise((done) => (send = done))
  await page.route('**/docs-live.js', async (route) => {
    await late
    await route.continue()
  })
  await page.goto(base + 'docs/', { waitUntil: 'commit' })
  await page.locator('.seek input').fill('maturity')
  await page.locator('.hits a').first().waitFor()
  assert.equal(await page.locator('.bench[data-state="ready"]').count(), 0)
  send()
  await page.locator('.bench[data-state="ready"]').first().waitFor({ state: 'attached' })
  await ready(page, base + 'docs/')
  await page.keyboard.press('/')
  await page.keyboard.type('maturity')
  const results = page.locator('.hits a')
  await results.first().waitFor()
  assert.ok((await results.count()) >= 3)
  for (const text of await results.allInnerTexts()) assert.match(text, /maturity/i)

  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.hits').isVisible(), false)
  await page.locator('.seek input').fill('confluence')
  await results.first().waitFor()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.waitForURL(/docs\/recipes\/#/)
  const heading = page.locator(':target')
  assert.match(await heading.textContent(), /Confluence/)
  const { y } = await heading.boundingBox()
  assert.ok(y >= 0 && y < 450, 'the result is in the window: ' + y)
  await page.close()
  console.log('The search finds "maturity" and goes to the heading')
}

async function phone({ base, tab, ready }) {
  const page = await tab(base, {
    ...{ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' },
  })
  for (const path of guides) {
    await ready(page, base + path)
    const { wide, small } = await page.evaluate(() => {
      const small = new Set()
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (walk.nextNode()) {
        const el = walk.currentNode.parentElement
        if (!walk.currentNode.data.trim() || el.closest('svg, script, style, [hidden]')) continue
        if (parseFloat(getComputedStyle(el).fontSize) < 14) small.add(el.tagName + ' ' + el.textContent)
      }
      return { wide: document.documentElement.scrollWidth, small: [...small] }
    })
    assert.equal(wide, 390, path)
    assert.deepEqual(small, [], path + ' has text below 14 px')
  }
  await ready(page, base + 'docs/')
  await examples(page)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  await page.locator('.seek input').fill('maturity')
  await page.locator('.hits a').first().waitFor()
  const box = await page.locator('.hits').boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= 390, 'the results fit')
  assert.ok(box.y < 500, 'the results are in the window: ' + box.y)
  await page.close()
  console.log('The guides fit on a phone')
}

async function assistants({ base, tab }) {
  const page = await tab(base)
  const read = async (path) => (await page.request.get(base + path)).text()
  const short = await read('llms.txt')
  assert.match(short, /^# CapViz\n\n> /)
  for (const { view } of overview([{ name: 'A' }])) assert.ok(short.includes('`' + view + '`'), view)
  const full = await read('llms-full.txt')
  assert.ok(full.length > short.length * 5)

  // Each complete model in the text is a correct model.
  const models = [...full.matchAll(/```json\n([\s\S]*?)```/g)]
    .map((m) => m[1])
    .filter((text) => text.includes('"roots"'))
    .map((text) => JSON.parse(text))
  assert.ok(models.length >= 2, 'models: ' + models.length)
  for (const model of models) assert.deepEqual(createAtlas(model).issues, [], model.name)
  await page.close()
  console.log(`llms.txt names each view, and ${models.length} models in the text are correct`)
}

async function install({ base, tab }) {
  const page = await tab(base)
  const hash = (bytes) => 'sha512-' + createHash('sha512').update(bytes).digest('base64')
  const names = Object.keys(packages).map((version) => `capviz-${version}.tgz`)
  assert.deepEqual(readdirSync('site/packages').sort(), names.sort(), 'each package has its hash here')
  for (const [version, integrity] of Object.entries(packages)) {
    const path = `site/packages/capviz-${version}.tgz`
    assert.equal(hash(readFileSync(path)), integrity, path + ' has other bytes than before')
    const served = await page.request.get(`${base}packages/capviz-${version}.tgz`)
    assert.equal(hash(await served.body()), integrity, 'the file on the site')
    const tar = (...args) => execFileSync('tar', args, { encoding: 'utf8' })
    const about = JSON.parse(tar('-xzOf', path, 'package/package.json'))
    assert.equal(about.name + ' ' + about.version, 'capviz ' + version)
    assert.ok(tar('-tzf', path).split(/\r?\n/).includes('package/dist/capviz.js'), 'the package is built')
  }

  assert.equal(JSON.parse(text('package.json')).name, name)
  const places = [
    ...['README.md', 'site/index.html', 'site/content/llms.md', 'tools/site/views.mjs'],
    ...files('docs', '.md'),
    ...['.md', '.mjs', '.ts', '.tsx', '.json'].flatMap((end) => files('examples', end)),
    ...files('site/js/examples', '.js'),
  ]
  const old = []
  let commands = 0
  for (const path of places)
    for (const [i, line] of text(path).split('\n').entries()) {
      if (/#v\d|packages\/capviz-|(from |import |resolve\()'capviz['/]|"capviz": "[^.]/.test(line))
        old.push(`${path}:${i + 1} ${line.trim()}`)
      if (line.includes('npm install ' + name)) commands++
    }
  assert.deepEqual(old, [], 'the old name, or an install that is not from npm')
  assert.ok(commands > 7)
  await page.close()
  console.log(`${names.length} old packages are complete, and ${commands} install commands have ${name}`)
}

/** npm shows the README too. There, only a complete address works. */
async function readme({ base, tab }) {
  const page = await tab(base)
  const start = text('README.md')
  const all = [...start.matchAll(/\]\(([^)\s]+)\)|(?:src|srcset|href)="([^"]+)"/g)].map((m) => m[1] ?? m[2])
  const own =
    /^https:\/\/(?:github|raw\.githubusercontent)\.com\/ThomasRohde\/CapViz\/(?:(?:blob|tree)\/)?main\/([^#]+)$/
  const site = 'https://thomasrohde.github.io/CapViz/'
  const pages = new Map()
  for (const link of new Set(all)) {
    if (link.startsWith('#')) continue
    assert.match(link, /^https:/, 'README.md has a link that does not work on npm: ' + link)
    if (own.test(link)) assert.ok(existsSync(own.exec(link)[1]), 'README.md links to ' + link)
    if (!link.startsWith(site)) continue
    const [path, id] = link.slice(site.length).split('#')
    if (!pages.has(path)) {
      const answer = await page.request.get(base + path)
      assert.ok(answer.ok(), 'README.md links to ' + link)
      pages.set(path, await answer.text())
    }
    if (id) assert.ok(pages.get(path).includes(` id="${id}"`), 'README.md links to ' + link)
  }
  assert.ok(pages.size > 45, 'pages: ' + pages.size)
  await page.close()
  console.log(
    `The README has ${all.length} complete addresses, and ${pages.size} pages of the site are there`,
  )
}

/** Numbers and codes that are in the guides by hand, and that the code decides. */
async function facts() {
  const codes = new Set(
    files('src', '.ts')
      .filter((path) => /^src\/(model|office|scene|views|dom)\//.test(path))
      .flatMap((path) => [...text(path).matchAll(/(?:ModelError\(\s*|code: |note\(\s*)'([a-z-]+)'/g)])
      .map((found) => found[1]),
  )
  assert.ok(codes.size > 10)
  const model = text('docs/model.md')
  assert.deepEqual(
    [...codes].filter((code) => !model.includes('`' + code + '`')),
    [],
    'each error code is in docs/model.md',
  )

  // The size of the separate files, as a browser gets them.
  const sizes = new Map()
  const add = (path) => {
    if (sizes.has(path)) return
    const code = readFileSync(path)
    sizes.set(path, gzipSync(code).length)
    for (const [, next] of String(code).matchAll(/(?:from|import)\s*['"](\.[^'"]+)['"]/g))
      add(resolve(dirname(path), next))
  }
  add(resolve('dist/capviz.js'))
  const total = [...sizes.values()].reduce((sum, size) => sum + size) / 1000
  const said = text('docs/library.md').match(/all \d+ views \| about \d+ KB \| (\d+) files, about (\d+) KB/)
  const near = (a, b) => Math.abs(a / b - 1) < 0.1
  assert.ok(
    near(said[1], sizes.size) && near(said[2], total),
    `docs/library.md says ${said[0]}. Now there are ${sizes.size} files with ${Math.round(total)} KB. Measure the bundle again too.`,
  )
  console.log(`The guides have ${codes.size} error codes, and the size of the library is correct`)
}

/** Things that go wrong: a loop without an end, a refused copy, a search file that does not come. */
async function faults({ base, tab, ready }) {
  const page = await tab(base, { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
  await ready(page, base + 'docs/')
  const loop = '\nwhile (true) {}\n'
  // The first example is a page, and the second one is only a script.
  for (const n of [1, 0]) {
    const bench = page.locator('.bench').nth(n)
    await bench.scrollIntoViewIfNeeded()
    await bench.and(page.locator('[data-state="ready"]')).waitFor({ state: 'attached' })
    const code = bench.locator('textarea')
    const good = await code.inputValue()
    await code.fill(n ? good + loop : good.replace('</script>', loop + '</script>'))
    await bench.getByText('A loop in this code does not stop').waitFor()
    await code.fill(good)
    await bench.and(page.locator(':not(:has(.fault:not(:empty)))')).waitFor()
  }

  // A browser can refuse the clipboard. Then the text is selected, and the button says so.
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('refused'))
  })
  const bench = page.locator('.bench').first()
  await bench.getByRole('button', { name: 'Copy' }).click()
  await bench.getByText('Selected. Copy it with your keyboard').waitFor()
  const [selected, all] = await bench
    .locator('textarea')
    .evaluate((el) => [el.value.slice(el.selectionStart, el.selectionEnd), el.value])
  assert.equal(selected, all)

  // The file for the search does not come the first time.
  let stop = true
  await page.route('**/docs/search.json', (route) =>
    stop ? route.fulfill({ body: 'no' }) : route.continue(),
  )
  const input = page.locator('.seek input')
  const hits = page.locator('.hits')
  await input.fill('duplicate id')
  await hits.getByText('The search did not load').waitFor()
  stop = false
  await page.keyboard.press('Enter')
  await hits.locator('a').first().waitFor()
  assert.match(await hits.locator('a').first().getAttribute('href'), /docs\/model\/#error-messages/)

  // A message with the reader's own names has no exact answer. The nearest part comes.
  await input.fill('Two capabilities have the id "my-own-payments".')
  await hits.getByText('No part has all these words').waitFor()
  assert.match(await hits.locator('a').first().getAttribute('href'), /docs\/model\//)

  // The results go away with the Tab key, and with an empty box.
  await hits.locator('a').last().focus()
  await page.keyboard.press('Tab')
  assert.equal(await hits.isVisible(), false)
  await input.fill('cost')
  await hits.locator('a').first().waitFor()
  await input.fill('')
  await page.waitForTimeout(100)
  assert.equal(await hits.isVisible(), false)
  await page.close()
  console.log('A loop without an end, a refused copy and a lost search file give a message')
}

/** The place for the drawing and the buttons is there before the script runs, so nothing jumps. */
async function still({ base, tab, ready }) {
  const page = await tab(base, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    window.jumps = 0
    new PerformanceObserver((list) => {
      for (const jump of list.getEntries()) window.jumps += jump.value
    }).observe({ type: 'layout-shift', buffered: true })
    window.heights = () => [...document.querySelectorAll('.result')].map((el) => el.offsetHeight)
    addEventListener('DOMContentLoaded', () => (window.before = window.heights()))
  })
  for (const path of ['docs/', 'docs/library/', 'docs/recipes/']) {
    await ready(page, base + path)
    await page.waitForTimeout(1000)
    const jumps = await page.evaluate(() => window.jumps)
    assert.ok(jumps < 0.02, `${path} jumps by ${jumps}`)
    await examples(page)
    const [before, after] = await page.evaluate(() => [window.before, window.heights()])
    for (const [i, height] of after.entries())
      assert.ok(Math.abs(height - before[i]) < 60, `${path} example ${i + 1}: ${before[i]} and ${height}`)
  }
  await page.close()
  console.log('The guides do not jump, and a still picture has the height of the live one')
}

export const checks = {
  install,
  readme,
  facts,
  open,
  change,
  faults,
  still,
  links,
  search,
  phone,
  assistants,
}
