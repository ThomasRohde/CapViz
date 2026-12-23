// The pages below /templates/. tests/pages.mjs runs these checks on the built site.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { createAtlas, draw, fromTable, overview, parseTable } from '../../dist/capviz.js'
import { address, escape } from '../../tools/site/shell.mjs'

const desk = { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }
const list = await Promise.all(
  readdirSync('site/content/templates')
    .filter((f) => f.endsWith('.mjs'))
    .map(async (f) => (await import('../../site/content/templates/' + f)).default),
)
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const ready = (atlas) => overview(atlas).filter((v) => v.ready).length
// The small city shows that a model without ids also works.
const faults = (atlas) => atlas.issues.filter((i) => i.code !== 'missing-id')
/** A search engine and a chat cut a longer text. */
const brief = (html) => {
  const text = /name="description" content="([^"]*)"/.exec(html)[1]
  assert.ok(text.length > 50 && text.length <= 160, `${text.length} characters: ${text}`)
}
/** The names of the steps of each journey, in their order. A sheet has no place for a journey with times. */
const journeys = (atlas) =>
  [...atlas.sets.values()]
    .filter((s) => s.role === 'journeys')
    .flatMap((s) => s.items)
    .filter((j) => j.steps.every((step) => step.start === undefined))
    .map((j) => [j.name, ...j.steps.map((step) => step.node.name)])
    .sort(([a], [b]) => a.localeCompare(b))
const get = async (page, url) => {
  const response = await page.request.get(url)
  assert.equal(response.status(), 200, url)
  return response
}

/** The files in an Excel file, by name. */
function unzip(zip) {
  const files = {}
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  let at = zip.readUInt32LE(end + 16)
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const [size, name, extra, note] = [20, 28, 30, 32].map((o) =>
      o === 20 ? zip.readUInt32LE(at + o) : zip.readUInt16LE(at + o),
    )
    const from = zip.readUInt32LE(at + 42)
    const start = from + 30 + zip.readUInt16LE(from + 26) + zip.readUInt16LE(from + 28)
    files[zip.toString('utf8', at + 46, at + 46 + name)] = inflateRawSync(
      zip.subarray(start, start + size),
    ).toString('utf8')
    at += 46 + name + extra + note
  }
  return files
}
const plain = (text) =>
  text.replace(
    /&(lt|gt|quot|#39|apos|amp);/g,
    (_, k) => ({ lt: '<', gt: '>', quot: '"', amp: '&' })[k] ?? "'",
  )
/** The rows of a sheet as a person copies them: tabs between the cells. */
function copied(sheet) {
  return [...sheet.matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map(([, row]) => {
    const cells = []
    for (const [, column, inside] of row.matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>(.*?)<\/c>)/gs)) {
      const i = [...column].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
      cells[i] = plain(/<(?:t|v)[^>]*>(.*?)<\/(?:t|v)>/s.exec(inside ?? '')?.[1] ?? '')
    }
    return cells
  })
}

/** The page fits a phone and a wide window, and a finger can use it. */
async function sizes(page, path, widths) {
  // The last width is the one of a phone, for the targets and the text.
  for (const width of [...widths, 390]) {
    await page.setViewportSize({ width, height: 844 })
    assert.ok(await fits(page), `templates/${path} is too wide at ${width}`)
  }
  const found = await page.evaluate(() => {
    const found = []
    for (const el of document.querySelectorAll('main :is(a, button)')) {
      if (el.closest('svg, #map, .ask-map') || !el.offsetWidth) continue
      const inText =
        el.parentElement.matches('p') && el.parentElement.textContent.trim() !== el.textContent.trim()
      if (el.offsetHeight < 44 && !(inText && !el.className)) found.push('low: ' + el.textContent)
    }
    for (const el of document.querySelectorAll('main *')) {
      if (el.closest('svg, script, #map, .ask-map') || !el.childNodes.length) continue
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())
      if (own && parseFloat(getComputedStyle(el).fontSize) < 14) found.push('small: ' + el.textContent)
    }
    return found
  })
  assert.deepEqual(found, [], 'templates/' + path)
  await page.setViewportSize(desk.viewport)
}

export const checks = {
  /** The list has each industry, and the text of a page is there before a script runs. */
  async text({ base, tab }) {
    const page = await tab(base)
    const index = await (await get(page, base + 'templates/')).text()
    brief(index)
    const titles = new Set()
    for (const t of list) {
      assert.ok(index.includes(`href="${t.id}/"`), 'the list shows ' + t.id)
      const html = await (await get(page, `${base}templates/${t.id}/`)).text()
      const model = await (await get(page, `${base}templates/${t.id}/${t.id}.json`)).json()
      const atlas = createAtlas(model)
      assert.deepEqual(faults(atlas), [], t.id)
      for (const n of [...atlas.domains, ...atlas.groups.filter((g) => !g.implicit), ...atlas.leaves]) {
        assert.ok(html.includes('>' + escape(n.name) + '<'), `${t.id} names ${n.name}`)
        if (n.children.length) continue
        assert.ok(n.description, `${t.id} describes ${n.name}`)
        assert.ok(html.includes(escape(n.description)), `${t.id} shows the description of ${n.name}`)
      }
      // A finding on the page is the finding of the library for this model.
      assert.equal(t.questions.length, 3)
      for (const { view, params, finding = 0 } of t.questions) {
        const found = draw(atlas, view, { params, width: 1200, height: 760, fonts: 'atlas' }).findings[
          finding
        ]
        assert.ok(
          html.includes(`<p class="found">${escape(found.text)}</p>`),
          `${t.id} ${view}: ${found.text}`,
        )
      }
      for (const { view } of [...t.questions, ...t.views.map((view) => ({ view }))])
        assert.ok(overview(atlas).find((v) => v.view === view)?.ready, `${t.id} opens ${view}`)
      assert.ok(html.includes(model.measures ? 'All values are invented' : 'It has no numbers'), t.id)
      assert.match(html, /<div class="map" id="map"><svg/, 'a picture is there without a script')

      assert.ok(!/[{}]/.test(/<main[\s\S]*?<section class="asks"/.exec(html)[0]), t.id + ' has its numbers')
      brief(html)
      const title = /<title>([^<]*)/.exec(html)[1]
      assert.ok(title.length <= 70 && !titles.has(title), title)
      titles.add(title)
      const image = /property="og:image" content="([^"]*)"/.exec(html)[1]
      assert.equal(image, `${address}og/templates/${t.id}.jpg`, 'run node tools/site/template-cards.mjs')
      const { length } = await (await get(page, image.replace(address, base))).body()
      assert.ok(length < 100 * 1024, `the link picture of ${t.id} is small`)
    }
    await page.close()
    console.log(`${list.length} templates have their names, descriptions and findings as text`)
  },

  /** The Excel file, the CSV file and the JSON file have the same capabilities. */
  async files({ base, tab }) {
    const page = await tab(base)
    for (const { id } of list) {
      const file = async (kind) => (await get(page, `${base}templates/${id}/${id}.${kind}`)).body()
      const full = createAtlas(JSON.parse(await file('json')))
      const csv = (await file('csv')).toString('utf8')
      assert.equal(csv[0], '\ufeff', 'Excel needs this mark to read letters such as æ, ø and å')
      const sheet = createAtlas(fromTable(parseTable(csv)))
      const book = unzip(await file('xlsx'))
      const rows = copied(book['xl/worksheets/sheet1.xml'])
      const width = rows[0].length
      const paste = rows
        .map((r) => Array.from({ length: width }, (_, i) => r[i] ?? '').join('\t'))
        .join('\r\n')
      const excel = createAtlas(fromTable(parseTable(paste)))
      const names = (nodes) => nodes.filter((n) => !n.implicit).map((n) => n.name)
      for (const [kind, atlas] of [
        ['CSV', sheet],
        ['Excel', excel],
      ]) {
        assert.deepEqual(faults(atlas), [], `${id} ${kind}`)
        for (const level of ['domains', 'groups', 'leaves'])
          assert.deepEqual(names(atlas[level]), names(full[level]), `${id} ${kind} ${level}`)
        assert.equal(atlas.links.length, full.links.length, `${id} ${kind} links`)
        assert.deepEqual(journeys(atlas), journeys(full), `${id} ${kind} order of the journeys`)
        assert.deepEqual(
          atlas.leaves.map((l) => l.description),
          full.leaves.map((l) => l.description),
        )
      }
      assert.equal(ready(excel), ready(sheet), id)
      const html = await (await get(page, `${base}templates/${id}/`)).text()
      assert.ok(html.includes(`and the sheet opens ${ready(sheet)}.`), `${id}: ${ready(sheet)} views`)
      assert.match((await file('svg')).toString('utf8'), /^<svg[\s\S]*data:font\/woff2[\s\S]*<\/svg>\s*$/)
    }
    await page.close()
    console.log('Each Excel, CSV and JSON file has the same names, links, journeys and descriptions')
  },

  /** The live map changes its view, tells what a capability is, and gives the picture as a file. */
  async live({ base, tab, ready }) {
    const page = await tab(base, desk)
    await page.goto(base + 'templates/')
    const all = [320, 390, 640, 768, 960, 1100, 1440, 1920]
    await sizes(page, '', all)
    for (const t of list) {
      await ready(page, `${base}templates/${t.id}/`)
      const seen = await page.evaluate(() =>
        [...document.querySelectorAll('.picks a')].map((pick) => {
          pick.click()
          const text = (id) => document.getElementById(id).textContent
          const { href } = document.getElementById('open')
          return [text('ask'), text('say'), href, document.querySelectorAll('#map svg [data-cap]').length]
        }),
      )
      assert.equal(
        new Set(seen.map(([ask]) => ask)).size,
        t.views.length,
        t.id + ' has a question for each view',
      )
      for (const [i, [, say, href, drawn]] of seen.entries()) {
        assert.ok(say && drawn > 5, `${t.id} draws ${t.views[i]}`)
        assert.match(href, new RegExp(`view=${t.views[i]}&model=${t.id}`))
      }
      await page.click(`.picks [data-view="${t.views[0]}"]`)
      assert.equal(await page.locator('.picks [aria-current]').getAttribute('data-view'), t.views[0])
      for (let i = 0; i < 3; i++) {
        await page.locator(`[data-ask="${i}"]`).scrollIntoViewIfNeeded()
        await page.waitForSelector(`[data-ask="${i}"] .ask-map svg [data-cap]`)
      }
      await sizes(page, t.id + '/', t === list[0] ? all : [320])
    }
    const [t] = list
    await ready(page, `${base}templates/${t.id}/`)
    // With the keyboard, a reader goes through the capabilities. The line below the map tells what each one is.
    const { leaves } = createAtlas(await (await get(page, `${base}templates/${t.id}/${t.id}.json`)).json())
    await page.locator('#map [tabindex="0"]').first().focus()
    await page.keyboard.press('ArrowRight')
    const said = await page.locator('#say').textContent()
    assert.ok(
      leaves.some((l) => said === `${l.name}. ${l.description}`),
      said,
    )
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')])
    assert.equal(file.suggestedFilename(), `${t.id}-${t.views[0]}.svg`)
    assert.match(readFileSync(await file.path(), 'utf8'), /^<svg[\s\S]*data:font\/woff2/)
    // The ring of the keyboard has the colour of the words, so that it is clear on each field.
    await page.locator('.picks a').first().focus()
    await page.keyboard.press('Tab')
    const ring = await page.evaluate(() => {
      const { outlineColor, outlineStyle, color } = getComputedStyle(document.activeElement)
      return [document.activeElement.closest('.picks') !== null, outlineStyle, outlineColor === color]
    })
    assert.deepEqual(ring, [true, 'solid', true])
    await page.close()
    console.log('Each view and each question of each template draws, and the pages fit all widths')
  },

  /** A phone gets a tall map. Paper gets the three answers, also when nobody scrolled to them. */
  async phoneAndPaper({ base, tab, ready }) {
    const page = await tab(base, { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    const [t] = list
    await ready(page, `${base}templates/${t.id}/`)
    const shapes = await page.evaluate(() =>
      [...document.querySelectorAll('.picks a')].map((pick) => {
        pick.click()
        const { width, height } = document.querySelector('#map svg').viewBox.baseVal
        return [pick.dataset.view, height / width]
      }),
    )
    for (const [view, shape] of shapes) assert.ok(shape > 1.2, `${view} is tall on a phone: ${shape}`)

    await page.setViewportSize(desk.viewport)
    await ready(page, `${base}templates/${t.id}/`)
    const drawn = page.locator('.ask-map svg')
    assert.equal(await drawn.count(), 0, 'the answers wait for the reader')
    await page.pdf()
    assert.equal(await drawn.count(), 3, 'all answers are there before the print')
    await page.emulateMedia({ media: 'print' })
    for (const part of ['.ask-map svg', '.list li', '.typical', '#say'])
      assert.ok(await page.locator(part).last().isVisible(), part + ' is on paper')
    for (const part of ['.bar', '.picks', '.own .button', '.more'])
      assert.ok(!(await page.locator(part).first().isVisible()), part + ' is not on paper')
    await page.close()
    console.log('A phone gets tall maps, and paper gets the answers and the list')
  },

  /** The third step on the page: the app opens the sheet. */
  async app({ base, tab }) {
    const page = await tab(base, desk)
    const id = list.some((t) => t.id === 'insurer') ? 'insurer' : list[0].id
    const buffer = await (await get(page, `${base}templates/${id}/${id}.csv`)).body()
    const { leaves } = createAtlas(fromTable(parseTable(buffer.toString('utf8'))))
    await page.goto(base + 'atlas/')
    await page.click('#own-open')
    await page.setInputFiles('#own input[type=file]', { name: id + '.csv', mimeType: 'text/csv', buffer })
    await page.waitForFunction(
      (n) => document.querySelector('#own .result').textContent.includes(n + ' capabilities'),
      leaves.length,
    )
    // A link of a template opens the full model in the app.
    await page.goto(`${base}atlas/?view=territory&model=${id}`)
    await page.waitForFunction(() => document.querySelectorAll('svg [data-cap]').length > 20)
    await page.close()
    console.log(`The app opens the sheet and the model of ${id}`)
  },
}
