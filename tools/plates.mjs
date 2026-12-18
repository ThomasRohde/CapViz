import { picture, plate, read, gallery } from './render.mjs'
import { layout as compute, renderSvg, frames } from '../dist/index.js'
import { evaluate } from '../dist/evaluation/index.js'
import { manualReference } from '../dist/experiments/manual.js'
import { steps } from '../dist/experiments/sequence.js'
import { browser } from './browser.mjs'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const frameCSS =
  '<style>body{background:#e8eef1}main{display:grid;gap:12px;padding:12px}section{display:flex;flex-direction:column;background:#fff;overflow:hidden;padding:0 12px 12px;}header{display:flex;height:44px;align-items:center;justify-content:space-between;font-size:16px;flex-shrink:0}span{font-size:13px;font-variant-numeric:tabular-nums;color:#4a6272}article{display:flex;align-items:center;justify-content:center;flex:1;min-height:0}svg{display:block}</style>'
export async function sheet(
  page,
  file,
  entries,
  { cols = 2, w = 760, h = 520, sameScale = false, blind = false } = {},
) {
  const widths = entries.map(({ map: m }) => Math.min((w - 26) / m.width, (h - 58) / m.height))
  const scale = Math.min(...widths)
  const body = entries
    .map(({ map: m, title }, i) => {
      const k = sameScale ? scale : widths[i]
      return (
        '<section style="height:' +
        h +
        'px"><header><b>' +
        (blind ? (i ? 'B' : 'A') : title) +
        '</b><span>' +
        (blind ? '' : m.width + ' × ' + m.height + ' px') +
        '</span></header><article>' +
        renderSvg(m).replace(
          '<svg ',
          '<svg style="width:' + m.width * k + 'px;height:' + m.height * k + 'px" ',
        ) +
        '</article></section>'
      )
    })
    .join('')
  await picture(
    page,
    file,
    frameCSS + '<main style="grid-template-columns:repeat(' + cols + ',' + w + 'px)">' + body + '</main>',
    (w + 12) * cols + 12,
    (h + 12) * Math.ceil(entries.length / cols) + 12,
  )
}
export async function m2(page) {
  const layout = (model, options = {}) => compute(model, { ...options, revision: 'initial' })
  const examples = ['gallery-36', 'matched-bank', 'care', 'retail-bank-reference', 'deep-and-mixed', 'grid']
  const entries = examples.map((id) => ({ title: read(id).name, map: layout(read(id)) }))
  await sheet(page, gallery + 'm2-contact.png', entries, { w: 710, h: 460 })
  for (const [i, name] of [
    [0, 'gallery'],
    [1, 'bank'],
    [3, 'retail'],
  ])
    await plate(page, gallery + 'm2-' + name + '.png', entries[i].map)
  const m = read('matched-bank'),
    opts = {
      maxWidth: 498,
      fontSize: 10,
      leafWidth: 96,
      leafHeight: 48,
      gap: 8,
      padding: 8,
      titleHeight: 30,
    }
  await sheet(
    page,
    gallery + 'm2-regression.png',
    ['ordered', 'matched', 'capviz'].map((algorithm, i) => ({
      map: layout(m, { ...opts, algorithm }),
      title: ['Ordered frontier', 'October Matched rows', 'CapViz · initial'][i],
    })),
    { cols: 3, w: 524, h: 648, sameScale: true },
  )
  const galleryModel = read('gallery-36')
  const manual = manualReference(galleryModel, read('manual-gallery'))
  await sheet(
    page,
    gallery + 'm2-manual.png',
    [
      { map: manual, title: 'September · hand composition' },
      {
        map: layout(
          galleryModel,
          manual.options.algorithm === 'balanced' ? { ...manual.options, algorithm: 'capviz' } : {},
        ),
        title: 'CapViz · same leaf and title sizes',
      },
    ],
    { cols: 1, w: 1160, h: 700, sameScale: true },
  )
  const md = read('care')
  await sheet(
    page,
    gallery + 'm2-frames.png',
    Object.entries(frames).map(([name, frame]) => ({
      map: layout(md, { frame }),
      title: 'Community health · ' + name,
    })),
    { w: 650, h: 540 },
  )
  const seq = steps(md, md.editSequences[0])
  let previous
  const series = seq.map((model, i) => {
    const map = layout(model, { previous })
    const a = evaluate(model, map, previous)
    if (a.violations.length) throw Error('Invalid sequence')
    const title = i ? i + ' · ' + md.editSequences[0].steps[i - 1].name : 'Initial map'
    previous = map
    return { title, map }
  })
  await sheet(page, gallery + 'm2-edits.png', series, { w: 700, h: 490, sameScale: true })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(gallery, { recursive: true })
  const b = await browser()
  try {
    await m2(await b.newPage())
  } finally {
    await b.close()
  }
}
