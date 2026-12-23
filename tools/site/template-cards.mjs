// Makes the link pictures of the templates, 1200 x 630: one for each file in site/content/templates,
// and one for the list. Run `npm run build`, then `node tools/site/template-cards.mjs`. A name or
// more, such as `insurer`, makes only those pictures.
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { browser } from '../browser.mjs'
import { fonts, inkOn, small, still, templates } from './templates.mjs'
import { escape } from './shell.mjs'

const wanted = process.argv.slice(2)
const out = new URL('../../site/og/templates/', import.meta.url)
mkdirSync(out, { recursive: true })
const mark = readFileSync(new URL('../../web/mark.svg', import.meta.url)).toString('base64')
const brand = `<p class="brand"><img src="data:image/svg+xml;base64,${mark}" alt="">CapViz</p>`

const style = `
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; overflow: hidden; display: grid; font-family: 'DM Sans'; }
  h1 { font: 700 84px/0.94 'Barlow Semi Condensed'; letter-spacing: -0.01em; }
  h1 + p { margin-top: 24px; font-size: 27px; line-height: 1.35; text-wrap: balance; }
  .text { display: flex; flex-direction: column; padding: 48px 12px 48px 52px; }
  .brand { display: flex; align-items: center; gap: 12px; margin-top: auto; font: 700 32px 'Barlow Semi Condensed'; }
  .brand img { width: 40px; }
  svg { display: block; width: 100%; height: 100%; }
  body.one { grid-template-columns: 430px 1fr; }
  .one .drawn { height: 630px; padding: 14px 18px 14px 6px; }
  body.all { grid-template-columns: 440px 1fr; background: #fff; color: #102b35; }
  .fields { display: grid; grid-template-columns: repeat(var(--columns), 1fr); grid-auto-rows: 1fr; height: 630px; }
  .fields div { min-width: 0; min-height: 0; padding: 12px; }
`
const html = (kind, body, colors = '') =>
  `<!doctype html><meta charset="utf-8"><style>${fonts()}${style}</style><body class="${kind}" style="${colors}">${body}`

function one(t) {
  const drawn = small(t, 750, 600)
  const text = `<div class="text"><h1>${escape(t.industry)} capability map</h1><p>${t.atlas.leaves.length} capabilities${t.model.measures ? ' with invented values' : ''}. A free template for Excel.</p>${brand}</div>`
  return html(
    'one',
    `${text}<div class="drawn">${still(drawn)}</div>`,
    `background: ${drawn.ground}; color: ${inkOn(drawn.ground)}`,
  )
}
function all(list) {
  const columns = list.length > 4 ? 3 : 2
  const rows = Math.ceil(list.length / columns)
  const fields = list.map((t) => {
    const drawn = small(t, 520, Math.round((520 * 630 * columns) / rows / 760))
    return `<div style="background: ${drawn.ground}">${still(drawn)}</div>`
  })
  const text = `<div class="text"><h1>Start from your industry.</h1><p>Free capability map templates for Excel. All values are invented.</p>${brand}</div>`
  return html('all', `${text}<div class="fields" style="--columns: ${columns}">${fields.join('')}</div>`)
}

const list = await templates()
const cards = [...list.map((t) => [t.id, () => one(t)]), ['templates', () => all(list)]].filter(
  ([name]) => !wanted.length || wanted.includes(name),
)
const b = await browser()
try {
  const page = await b.newPage({ viewport: { width: 1200, height: 630 } })
  for (const [name, make] of cards) {
    await page.setContent(make())
    await page.evaluate(async () => {
      await document.fonts.ready
      // A long word, such as Manufacturing, or many words make the title smaller.
      const title = document.querySelector('h1')
      const room = () =>
        document.querySelector('.brand').getBoundingClientRect().top -
        title.nextElementSibling.getBoundingClientRect().bottom
      const full = () => title.scrollWidth > title.clientWidth || room() < 32
      for (let size = 84; full() && size > 40; size -= 2) title.style.fontSize = size + 'px'
    })
    const path = new URL(name + '.jpg', out).pathname
    // The largest quality that keeps the file near 80 KB.
    for (const quality of [88, 80, 72, 64, 56]) {
      await page.screenshot({ path, type: 'jpeg', quality })
      if (statSync(path).size < 85 * 1024) break
    }
    console.log(name, Math.round(statSync(path).size / 1024) + ' KB')
  }
} finally {
  await b.close()
}
