// Make the picture of all views in the README: node tools/all-views.mjs
// Run `npm run build` first. The README shows it at about 900 pixels, so each title is large there.
import { readFileSync, writeFileSync } from 'node:fs'
import { createAtlas, draw, families, toSvg, views } from '../dist/capviz.js'
import { browser } from './browser.mjs'

const file = 'docs/images/all-views.webp'
const width = 1200
const columns = 6
// A small drawing has large names, and the picture is still a picture of the full view.
const tile = { width: 720, height: 486 }

const atlas = createAtlas(JSON.parse(readFileSync('models/retail-bank.json', 'utf8')))
const fonts = readFileSync('fonts/fonts.css', 'utf8').replace(
  /url\(\s*['"]?([^'")]+)['"]?\s*\)/g,
  (_, f) => 'url(data:font/woff2;base64,' + readFileSync('fonts/' + f).toString('base64') + ')',
)
const order = Object.keys(families)
const tiles = [...views]
  // The same order as the table below the picture.
  .sort((a, b) => order.indexOf(a.family) - order.indexOf(b.family))
  .map((v) => {
    const scene = draw(atlas, v, { ...tile, fonts: 'atlas', names: 'short', legend: false, uid: v.id })
    return `<figure>${toSvg(scene)}<figcaption>${v.title}</figcaption></figure>`
  })
const page = `<!doctype html><style>${fonts}
  body { margin: 0; background: #0e2430; color: #ffffff; font: 600 18px/1.2 'Barlow Semi Condensed' }
  main { display: grid; grid-template-columns: repeat(${columns}, 1fr); gap: 16px 12px; padding: 18px }
  figure { margin: 0 }
  svg { display: block; width: 100%; height: auto; border-radius: 5px }
  figcaption { padding: 5px 1px 0; white-space: nowrap }
</style><main>${tiles.join('')}</main>`

const b = await browser()
const p = await b.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 2 })
await p.setContent(page)
await p.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())))
const png = (await p.locator('main').screenshot()).toString('base64')
// The browser also makes the WebP file, so the tool needs no other program.
const webp = await p.evaluate(async (png) => {
  const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob())
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d').drawImage(image, 0, 0)
  return canvas.toDataURL('image/webp', 0.8).split(',')[1]
}, png)
await b.close()
writeFileSync(file, Buffer.from(webp, 'base64'))
console.log(`${file}: ${views.length} views, ${Math.round((webp.length * 0.75) / 1000)} kB`)
