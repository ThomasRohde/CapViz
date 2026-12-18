import { browser } from './browser.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import { layout, renderSvg } from '../dist/index.js'
import { pathToFileURL } from 'node:url'
import { read } from '../cli/data.mjs'
export { read }
export const gallery = 'research/gallery/'
export async function picture(page, output, html, width, height) {
  await page.setViewportSize({ width, height })
  await page.setContent(
    '<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:white;color:#153349;font:16px Arial}</style>' +
      html,
  )
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: output, animations: 'disabled', type: 'png' })
}
export async function plate(page, output, l, width = Math.min(1920, l.width + 48)) {
  const h = Math.round(((width - 48) * l.height) / l.width) + 48
  await picture(
    page,
    output,
    '<style>svg{margin:24px;width:calc(100% - 48px);height:auto;display:block}</style>' + renderSvg(l),
    width,
    h,
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const b = await browser()
  try {
    const page = await b.newPage()
    mkdirSync(gallery, { recursive: true })
    const [id = 'port', name = 'preview', opts = '{}'] = process.argv.slice(2)
    const l = layout(read(id), JSON.parse(opts))
    await plate(page, gallery + name + '.png', l)
    writeFileSync(gallery + name + '.svg', renderSvg(l))
    console.log(id, l.nodes.length, l.width, l.height, l.diagnostics)
  } finally {
    await b.close()
  }
}
