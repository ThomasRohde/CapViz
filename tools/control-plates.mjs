import { browser } from './browser.mjs'
import { sheet } from './plates.mjs'
import { read, gallery } from './render.mjs'
import { layout, frames } from '../dist/index.js'
const b = await browser()
try {
  const page = await b.newPage()
  const control = []
  for (const key of ['16:9', '1:1'])
    for (const neighbourRetention of [false, true]) {
      const map = layout(read('care'), { revision: 'stable', frame: frames[key], neighbourRetention })
      control.push({
        map,
        title: key + ' · ' + (neighbourRetention ? 'Reserve requested heights' : 'No neighbour slots'),
      })
    }
  await sheet(page, gallery + 'final-neighbours.png', control, { sameScale: true, w: 980, h: 765 })
} finally {
  await b.close()
}
