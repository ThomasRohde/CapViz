import { browser } from './browser.mjs'
import { sheet } from './plates.mjs'
import { read, gallery, plate, picture } from './render.mjs'
import { layout as compute, renderSvg, frames } from '../dist/index.js'
import { manualReference } from '../dist/experiments/manual.js'
import { writeFileSync } from 'node:fs'
// These plates illustrate the original four-cycle evaluation.
const layout = (model, options) => compute(model, { ...options, revision: 'stable' })
const b = await browser()
try {
  const page = await b.newPage()
  const cases = read('catalog')
    .filter((x) => x.split === 'held-out')
    .map(({ id, name }) => ({ id, title: name, map: layout(read(id)) }))
  await sheet(page, gallery + 'final-contact.png', cases, { w: 750, h: 470 })
  for (const id of [
    'gallery-36',
    'retail-bank-reference',
    'deep-and-mixed',
    'telecom',
    'airline',
    'port',
    'travel',
    'languages',
    'enterprise-1700',
  ]) {
    const map = layout(
      read(id),
      id === 'port' ? { frame: frames['4:3'] } : id === 'languages' ? { frame: frames.A4 } : {},
    )
    const svg = renderSvg(map)
    const file = gallery + 'final-' + id
    writeFileSync(file + '.svg', svg)
    await plate(page, file + '.png', map, Math.min(map.width + 48, 2000))
    if (id === 'enterprise-1700') {
      await picture(page, file + '-detail.png', '<style>svg{margin:12px}</style>' + svg, 1270, 810)
      await plate(page, file + '-levels.png', layout(read(id), { depth: 3 }))
    }
  }
  await sheet(
    page,
    gallery + 'final-frames.png',
    Object.entries(frames).map(([title, frame]) => ({
      title: 'Manufacturing · ' + title,
      map: layout(read('factory'), { frame }),
    })),
    { w: 800, h: 612 },
  )
  const m = read('matched-bank')
  const bank = {
    maxWidth: 498,
    fontSize: 10,
    leafWidth: 96,
    leafHeight: 48,
    gap: 8,
    padding: 8,
    titleHeight: 30,
  }
  const entries = ['balanced', 'ordered', 'matched', 'capviz'].map((algorithm, i) => ({
    title: ['Balanced rows', 'Ordered frontier', 'October Matched rows', 'CapViz'][i],
    map: layout(m, { algorithm, ...bank }),
  }))
  await sheet(page, gallery + 'final-bank.png', entries, { w: 538, h: 668, sameScale: true })
  const model = read('gallery-36'),
    manual = manualReference(model, read('manual-gallery'))
  await sheet(
    page,
    gallery + 'final-manual.png',
    [
      { map: manual, title: 'September · hand composition' },
      {
        map: layout(model, { ...manual.options, algorithm: 'capviz' }),
        title: 'CapViz · same leaf and title sizes',
      },
    ],
    { cols: 1, w: 1160, h: 700, sameScale: true },
  )
  const forest = read('retail-bank-reference')
  await sheet(
    page,
    gallery + 'final-retail-bank.png',
    ['balanced', 'capviz'].map((algorithm, i) => ({
      title: i ? 'CapViz' : 'Balanced rows',
      map: layout(forest, { frame: frames.A4, algorithm }),
    })),
    { w: 1200, h: 955, sameScale: true },
  )
} finally {
  await b.close()
}
