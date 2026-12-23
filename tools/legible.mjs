import { browser } from './browser.mjs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { large } from '../tests/samples.mjs'

/**
 * Can a reader read each word? This draws the views at many sizes and looks at the pixels of each text:
 * `pale` has too little contrast with its background, `crossed` has a line, a shape or another text
 * beside its letters in nearly the same tone, `covered` is below something, `cut` is outside the picture,
 * and `small` is below the smallest size.
 *
 *   node tools/legible.mjs [--views map,iris] [--models retail-bank] [--sizes 900x760] [--themes light]
 *                          [--pictures] [--json file]
 */
const value = (key) => {
  const i = process.argv.indexOf('--' + key)
  return i < 0 ? undefined : process.argv[i + 1]
}
const list = (key, all) => value(key)?.split(',') ?? all
const sizes = list('sizes', ['1440x900', '900x760', '1230x700', '640x900', '1000x1500'])
const themes = list('themes', ['light', 'dark'])
const models = list('models', ['retail-bank', 'city-hospital', 'airline', 'small-city'])
const pictures = process.argv.includes('--pictures')

const server = spawn(process.execPath, ['tools/serve.mjs'], {
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
process.on('exit', () => server.kill())

/** This function runs in the page. It gives the faults of one drawing. */
async function look({ model, view, width, height, theme, picture, options }) {
  const { draw, toSvg, embedFonts, viewOf } = await import('/lib/capviz.js')
  const css = (window.css ??= await embedFonts('/fonts/fonts.css'))
  const atlas = window.models[model]
  const box = { width, height, theme, fonts: 'atlas', ...options }
  const scene = draw(atlas, view, box)
  const scale = 2
  const w = Math.round(scene.width * scale),
    h = Math.round(scene.height * scale)
  const pixels = async (svg) => {
    const image = new Image()
    image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    await image.decode()
    const canvas = new OffscreenCanvas(w, h)
    const pen = canvas.getContext('2d', { willReadFrequently: true })
    pen.drawImage(image, 0, 0, w, h)
    URL.revokeObjectURL(image.src)
    return { data: pen.getImageData(0, 0, w, h).data, canvas }
  }
  const source = toSvg(scene, { css })
  const { data: seen, canvas } = await pixels(source)

  // The same drawing with the words only. The colour of each word is its number.
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
  const holder = document.createElement('div')
  holder.style.cssText = 'position:absolute;left:0;top:0;width:' + scene.width + 'px'
  holder.append(document.importNode(doc.documentElement, true))
  document.body.replaceChildren(holder)
  const svg = holder.firstElementChild
  const words = []
  for (const t of svg.querySelectorAll('text')) {
    let opacity = 1
    for (let e = t; e && e !== svg; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity)
    if (opacity < 0.05 || !t.textContent.trim()) continue
    const m = t.getScreenCTM()
    const r = t.getBoundingClientRect()
    words.push({
      el: t,
      text: t.textContent,
      opacity,
      fill: getComputedStyle(t).fill,
      size: Number.parseFloat(getComputedStyle(t).fontSize) * Math.hypot(m.a, m.b),
      box: [r.left, r.top, r.right, r.bottom],
    })
  }
  words.forEach((t, i) => {
    const n = (i + 1) * 40
    t.el.setAttribute(
      'style',
      `fill:rgb(${n >> 16},${(n >> 8) & 255},${n & 255})!important;stroke:none!important;opacity:1!important;visibility:visible!important`,
    )
    for (const s of t.el.querySelectorAll('tspan')) s.setAttribute('style', 'fill:inherit!important')
  })
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style')
  style.textContent =
    '*{visibility:hidden!important;opacity:1!important;filter:none!important;mask:none!important;clip-path:none!important}'
  svg.append(style)
  for (const t of words) for (const s of t.el.querySelectorAll('tspan')) s.style.visibility = 'visible'
  svg.style.background = '#fff'
  const { data: ids } = await pixels(new XMLSerializer().serializeToString(svg))
  document.body.replaceChildren()

  const part = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const table = Float64Array.from({ length: 256 }, (_, i) => part(i / 255))
  const light = (d, i) => 0.2126 * table[d[i]] + 0.7152 * table[d[i + 1]] + 0.0722 * table[d[i + 2]]
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  const idAt = (i) => {
    if (ids[i + 3] < 250) return 0
    const n = (ids[i] << 16) | (ids[i + 1] << 8) | ids[i + 2]
    return n % 40 === 0 && n / 40 <= words.length ? n / 40 : 0
  }
  // Any pixel with ink in the drawing of the words, also at the soft edge of a letter.
  const inked = (i) => ids[i + 3] > 8 && !(ids[i] > 250 && ids[i + 1] > 250 && ids[i + 2] > 250)
  const faults = []
  const middle = (all) => all.sort((a, b) => a - b)[all.length >> 1]
  const frame = [-1, -1, scene.width + 1, scene.height + 1]
  words.forEach((t, k) => {
    const [l, u, r, d] = t.box
    const add = (kind, amount) =>
      faults.push({
        kind,
        amount: +amount.toFixed(2),
        text: t.text,
        size: +t.size.toFixed(1),
        at: t.box.map(Math.round),
      })
    const out = Math.max(frame[0] - l, frame[1] - u, r - frame[2], d - frame[3])
    if (out > 1) add('cut', out)
    if (t.size < 8) add('small', t.size)
    const x0 = Math.max(4, Math.floor(l * scale)),
      x1 = Math.min(w - 5, Math.ceil(r * scale)),
      y0 = Math.max(4, Math.floor(u * scale)),
      y1 = Math.min(h - 5, Math.ceil(d * scale))
    const ink = [],
      near = []
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = (y * w + x) * 4
        if (idAt(i) === k + 1) ink.push(light(seen, i))
        else if (!inked(i)) {
          // Two to four pixels from a letter of this word.
          let own = false,
            touch = false
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            if (inked(i + (dy * w + dx) * 4)) touch = true
            if (idAt(i + (dy * w + dx) * 12) === k + 1) own = true
          }
          if (own && !touch) near.push(light(seen, i))
        }
      }
    if (ink.length < 12 || near.length < 12) return
    const own = middle(ink),
      behind = middle([...near])
    const contrast = ratio(own, behind)
    const covered = ink.filter((v) => ratio(v, own) > 1.6).length / ink.length
    const crossed = near.filter((v) => ratio(v, own) < Math.min(1.9, contrast * 0.6)).length / near.length
    if (contrast < (t.size >= 18 ? 3 : 4.4)) add('pale', contrast)
    if (covered > 0.06) add('covered', covered)
    if (crossed > 0.07) add('crossed', crossed)
  })
  let file = null
  if (picture) {
    const pen = canvas.getContext('2d')
    pen.lineWidth = 3
    const tones = {
      pale: '#ff00ff',
      crossed: '#ff0000',
      covered: '#ff8800',
      cut: '#0000ff',
      small: '#00aaff',
    }
    for (const f of faults) {
      pen.strokeStyle = tones[f.kind]
      const [a, b, c, e] = f.at.map((v) => v * scale)
      pen.strokeRect(a - 4, b - 4, c - a + 8, e - b + 8)
    }
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    file = btoa(s)
  }
  return { words: words.length, faults, file, title: viewOf(view).title }
}

const base = String((await once(server.stdout, 'data'))[0])
  .trim()
  .split(' ')[1]
const b = await browser()
const open = async () => {
  const page = await b.newPage()
  await page.goto(base + 'schema/model-v1.json')
  await page.setContent('<!doctype html><title>Legible</title>')
  await page.evaluate(
    async ({ names, big }) => {
      const { createAtlas, fromTable, parseTable } = await import('/lib/capviz.js')
      window.models = {}
      for (const name of names)
        window.models[name] = createAtlas(
          name === 'large'
            ? big
            : name === 'airline'
              ? fromTable(parseTable(await (await fetch('/models/airline.tsv')).text()), {
                  name: 'Airline',
                })
              : await (await fetch('/models/' + name + '.json')).json(),
        )
    },
    { names: models, big: models.includes('large') ? large(4) : null },
  )
  return page
}
const pages = await Promise.all(Array.from({ length: Number(value('pages') ?? 4) }, open))
const ready = await pages[0].evaluate(async () => {
  const { overview } = await import('/lib/capviz.js')
  return Object.fromEntries(
    Object.entries(window.models).map(([k, a]) => [
      k,
      overview(a)
        .filter((s) => s.ready)
        .map((s) => s.view),
    ]),
  )
})
const options = value('options') ? JSON.parse(value('options')) : {}
const jobs = []
for (const model of models)
  for (const view of list('views', ready[model]).filter((v) => ready[model].includes(v)))
    for (const size of sizes)
      for (const theme of themes) {
        const [width, height] = size.split('x').map(Number)
        jobs.push({ model, view, width, height, theme, picture: pictures, options })
      }
if (pictures) mkdirSync('.tmp/legible', { recursive: true })
const results = []
await Promise.all(
  pages.map(async (page) => {
    for (let job; (job = jobs.shift()); ) {
      const r = await page.evaluate(look, job)
      const name = [job.view, job.model, job.width + 'x' + job.height, job.theme].join(' ')
      if (r.file && r.faults.length)
        writeFileSync('.tmp/legible/' + name.replaceAll(' ', '-') + '.png', Buffer.from(r.file, 'base64'))
      results.push({ ...job, name, words: r.words, faults: r.faults })
    }
  }),
)
await b.close()
server.kill()
results.sort((a, b) => a.name.localeCompare(b.name))
if (value('json')) writeFileSync(value('json'), JSON.stringify(results))
const kinds = ['cut', 'covered', 'crossed', 'pale', 'small']
const sums = new Map()
for (const r of results) {
  const s = sums.get(r.view) ?? { words: 0, ...Object.fromEntries(kinds.map((k) => [k, 0])) }
  s.words += r.words
  for (const f of r.faults) s[f.kind]++
  sums.set(r.view, s)
}
console.table(Object.fromEntries(sums))
if (process.argv.includes('--all'))
  for (const r of results)
    for (const f of r.faults)
      console.log(
        r.name,
        f.kind,
        f.amount,
        f.size + 'px',
        JSON.stringify(f.text.slice(0, 44)),
        f.at.join(','),
      )
