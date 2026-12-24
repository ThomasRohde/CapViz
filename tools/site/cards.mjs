// Make the pictures of the views: `node tools/site/cards.mjs`, or with ids for only some of them.
// For each view: site/og/views/<id>.jpg for a link in a chat, and <id>-small.webp for the lists. The
// link picture stays a JPEG, because not all programs that show a link can read WebP.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { toSvg, views } from '../../dist/capviz.js'
import { browser } from '../browser.mjs'
import { textOf } from './view-text.mjs'
import { sampleOf, scene } from './views.mjs'

const folder = 'site/og/views/'
mkdirSync(folder, { recursive: true })
const css = readFileSync('fonts/fonts.css', 'utf8').replace(
  /url\(\s*['"]?([^'")]+)['"]?\s*\)/g,
  (_, f) => 'url(data:font/woff2;base64,' + readFileSync('fonts/' + f).toString('base64') + ')',
)
const mark = readFileSync('web/mark.svg', 'utf8')
const style = `<style>${css}
  body { margin: 0; overflow: hidden; font-family: 'Barlow Semi Condensed'; font-weight: 700 }
  .map svg { display: block; width: 100%; height: 100% }
  .card { position: relative; width: 1200px; height: 630px }
  .card .map { position: absolute; left: 470px; top: 15px; width: 715px; height: 600px }
  .card p { position: absolute; left: 52px; top: 44px; margin: 0; display: flex; align-items: center; gap: 6px; font-size: 38px }
  .card p svg { width: 56px; height: 56px; margin-left: -9px }
  .card h1 { position: absolute; left: 52px; bottom: 46px; width: 400px; margin: 0; line-height: 0.96; letter-spacing: -0.012em; text-wrap: balance }
</style>`

const wanted = process.argv.slice(2)
const b = await browser()
const page = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
for (const { id, question } of views.filter((v) => !wanted.length || wanted.includes(v.id))) {
  if (!sampleOf(id)) {
    console.log(id, 'has no picture, because no sample model has its data')
    continue
  }
  // A still picture is at its best at the end of the slider.
  const { params, card: last, cardSize = [860, 722], smallSize = [720, 450] } = textOf(id)
  const full = last ? { params: { ...params, ...last } } : {}
  const large = scene(id, cardSize, { legend: false, ...full })
  await page.setViewportSize({ width: 1200, height: 630 })
  await page.setContent(`<!doctype html>${style}
    <div class="card" style="background: ${large.ground}; color: ${large.ink}">
      <div class="map">${toSvg(large, { ground: false })}</div><p>${mark}CapViz</p><h1>${question}</h1>
    </div>`)
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((f) => f.load()))
    // The largest question that fits its place.
    const h1 = document.querySelector('h1')
    for (let size = 92; size > 40; size -= 2) {
      h1.style.fontSize = size + 'px'
      if (h1.offsetHeight <= 440 && h1.scrollWidth <= 400) break
    }
  })
  let quality = 84
  let card
  do card = await page.screenshot({ type: 'jpeg', quality })
  while (card.length > 88_000 && (quality -= 6) > 40)
  writeFileSync(folder + id + '.jpg', card)

  // The browser also makes the small picture, so the tool needs no other program.
  const tile = scene(id, smallSize, { legend: false, ...full })
  await page.setViewportSize({ width: 720, height: 450 })
  await page.setContent(
    `<!doctype html>${style}<div class="map" style="width: 720px; height: 450px; background: ${tile.ground}">${toSvg(tile, { ground: false })}</div>`,
  )
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())).then(() => undefined))
  const png = (await page.screenshot()).toString('base64')
  const less = await page.evaluate(async (src) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + src
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: 480, height: 300 })
    const c = canvas.getContext('2d')
    c.imageSmoothingQuality = 'high'
    c.drawImage(image, 0, 0, 480, 300)
    return canvas.toDataURL('image/webp', 0.75).split(',')[1]
  }, png)
  writeFileSync(folder + id + '-small.webp', Buffer.from(less, 'base64'))
  console.log(id, Math.round(card.length / 1024) + ' KB', Math.round((less.length * 0.75) / 1024) + ' KB')
}
await b.close()
