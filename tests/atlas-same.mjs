import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { readZip } from '../dist/office/zip.js'

// What you see is what you send: the headline, the capability, the level and the filter on the screen are those of the
// slide, the deck and the page.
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
  const context = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.stack ?? e)))
  await page.goto(base + 'atlas/?theme=light')
  await page.click('#own-open')
  await page.setInputFiles('#own input[type=file]', 'tests/files/bank-november.xlsx')
  await page.click('#own .solid >> text=Show my map')
  await page.waitForFunction(() => window.atlasApp?.stage.atlas.total === 3073)
  const text = (q) => page.locator(q).first().textContent()
  const says = (words) =>
    page.waitForFunction((w) => document.querySelector('#headline')?.textContent.includes(w), words)
  const ask = async (question) => {
    await page.click('#ask')
    await page.keyboard.press('Control+a')
    await page.keyboard.type(question)
    await page.waitForSelector('#ask-list:not([aria-busy]) .ask-row[role=option]')
  }
  const file = async (step) => {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), step()])
    return readFileSync(await d.path())
  }
  const slideText = async (bytes) =>
    Buffer.from(await readZip(bytes).get('ppt/slides/slide1.xml').read())
      .toString()
      .replace(/<\/a:p>/g, ' ')
      .replace(/<[^>]+>/g, '')

  // The capability of the box, and not the worst one of the model --------------------------------------
  /** The capabilities of the last picture move to their new places first. */
  const calm = async () => {
    await page.waitForTimeout(300)
    await page.waitForFunction(() => !document.querySelector('#stage-a .cv-old'))
  }
  await calm()
  await page.locator('#stage-a svg [data-cap="5.3"]').first().click()
  await page.click('.jumps >> text=What if it stops?')
  await says('If Card')
  const outage = await text('#headline')
  await page.click('#deck-add')
  await page.waitForSelector('#deck-add.in')
  assert.equal(
    await page.evaluate(() => window.atlasApp.stage.work.extra.get('deck').slides[0].headline),
    outage,
  )
  await page.click('#share-open')
  assert.ok((await slideText(await file(() => page.click('[data-file=slide]')))).includes(outage))

  // The answer that a person presses is stronger than the box that was selected before -----------------
  await ask('What are our single points of failure?')
  const answer = await text('.ask-row .ask-line')
  await page.click('.ask-row')
  await says(answer)

  // A new question to the picture is not about the last filter ------------------------------------------
  await ask('Only the weak and important ones of Anna. Give me the list, and mark them on the map')
  await page.locator('.ask-row.found').first().click()
  await says(' of 2,230 capabilities fit')
  await page.click('#rows .close')
  await page.evaluate(() => {
    const { stage } = window.atlasApp
    stage.select(stage.atlas.nodes.find((n) => n.name === 'Card payments').id)
  })
  await page.click('.jumps >> text=What if it stops?')
  await says('If Card')
  assert.equal(new URL(page.url()).hash.includes('where='), false)

  // A slide has no room for the names of the lowest level. The person hears it before the file -----------
  await page.evaluate(() => window.atlasApp.stage.show({ view: 'map', detail: 3 }))
  await page.waitForFunction(() => window.atlasApp.stage.scene.atlas.options.level === 3)
  await page.waitForTimeout(500)
  const deep = await text('#headline')
  await page.click('#share-open')
  await page.click('[data-file=slide]')
  await page.waitForSelector('#send[open] >> text=Level 3 has more names than this slide can show')
  await page.waitForSelector('#send[open] >> text=So the slide shows level 2')
  const higher = await slideText(await file(() => page.click('#send >> text=Make the slide')))
  // The slide has the picture and the headline of the higher level, and the screen says the same words at that level.
  assert.equal(higher.includes(deep), false)
  await page.click('#share-open')
  await page.click('[data-file=slide]')
  await page.click('#send >> text=Show level 2 on the screen')
  await page.waitForFunction(() => window.atlasApp.stage.scene.atlas.options.level === 2)
  await page.waitForTimeout(500)
  assert.ok(higher.includes(await text('#headline')))

  // Each view that opens, with nothing selected and with a selected capability ------------------------
  const other = await page.evaluate(async () => {
    const { stage } = window.atlasApp
    const { deckScenes, pictureOf } = await import('@trohde/capviz/answers')
    const main = document.querySelector('script[src*="main"]').src
    const { slideNow } = await import(new URL('./slides.js', main))
    const card = stage.atlas.nodes.find((n) => n.name === 'Card payments').id
    const out = [],
      higher = []
    for (const id of [null, card])
      for (const view of stage.ready) {
        stage.select(id)
        stage.show({ view, detail: undefined })
        await new Promise((done) => setTimeout(done))
        const { slide, care } = await slideNow(stage)
        const deck = { version: 1, title: '', slides: [slide] }
        const { slides } = await deckScenes(deck, stage.atlas, { cover: false, summary: false })
        const all = (title, { atlas, values, view: v }) =>
          [title, atlas.options.level, atlas.options.focus, v.follows && values[v.follows]].join(' | ')
        if (care?.level !== undefined) {
          // The slide has less room than the screen. The person hears the level, and the title is a sentence of this level.
          higher.push(view)
          const { headlines, scene } = pictureOf(stage.atlas, { ...slide, detail: care.level })
          const [{ title, scene: made }] = slides
          if (made.atlas.options.level !== care.level || !headlines.some((h) => h.text === title))
            out.push([view, scene.atlas.options.level, title])
          continue
        }
        const screen = all(document.querySelector('#headline').textContent, stage.scene)
        const sent = all(slides[0].title, slides[0].scene)
        if (screen !== sent) out.push([view, screen, sent])
      }
    return { out, higher, views: stage.ready.length }
  })
  assert.deepEqual(other.out, [])
  assert.ok(other.views > 35)
  // This is for the few pictures with the most names. Most slides have the level of the screen.
  assert.ok(other.higher.length <= 12, other.higher.join(', '))

  assert.deepEqual(errors, [])
  console.log('What you see is what you send')
} finally {
  await b?.close()
  server.kill()
}
