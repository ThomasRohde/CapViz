// Make the pictures of the games: `node tools/site/play-cards.mjs`, or with ids for some of them.
// From site/play/shots/<id>.jpg come site/og/play/<id>.jpg for a link in a chat, and <id>.webp
// and the smaller <id>-800.webp for the pages that show the games.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { browser } from '../browser.mjs'

const folder = 'site/og/play/'
mkdirSync(folder, { recursive: true })
const wanted = process.argv.slice(2)
const games = JSON.parse(readFileSync('site/play/list.json', 'utf8'))
const b = await browser()
const page = await b.newPage()
for (const { id } of games.filter((g) => !wanted.length || wanted.includes(g.id))) {
  const src = 'data:image/jpeg;base64,' + readFileSync(`site/play/shots/${id}.jpg`).toString('base64')
  const [card, tile, small] = await page.evaluate(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const make = (width, height, type, quality) => {
      const canvas = Object.assign(document.createElement('canvas'), { width, height })
      const c = canvas.getContext('2d')
      c.imageSmoothingQuality = 'high'
      // The top of a game has its question, so a wide picture loses only the lower part.
      c.drawImage(image, 0, 0, width, (image.height * width) / image.width)
      return canvas.toDataURL(type, quality).split(',')[1]
    }
    return [
      make(1200, 630, 'image/jpeg', 0.78),
      make(1280, 800, 'image/webp', 0.74),
      make(800, 500, 'image/webp', 0.74),
    ]
  }, src)
  for (const [name, text] of [
    [id + '.jpg', card],
    [id + '.webp', tile],
    [id + '-800.webp', small],
  ]) {
    const file = Buffer.from(text, 'base64')
    writeFileSync(folder + name, file)
    console.log(name, Math.round(file.length / 1024) + ' KB')
  }
}
await b.close()
