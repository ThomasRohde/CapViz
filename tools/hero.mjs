// Make the moving picture at the top of the README: node tools/hero.mjs [--dark | --light] [--look]
// Run `npm run build:pages` first. The library draws each frame: `mount` moves the capabilities, and
// `seek` stops the movement at an exact time. `--look` only writes pictures of the parts to .tmp/hero.
import { mkdirSync, writeFileSync } from 'node:fs'
import { views } from '../dist/capviz.js'
import { serve } from '../site/film/serve.mjs'
import { browser } from './browser.mjs'

// The page is designed at 1440 by 810 pixels. The file is smaller: a README shows it at 830 or less.
const design = { width: 1440, height: 810 }
const width = 1152
const height = 648
const frame = 55
const failed = 'payment-processing'
const look = process.argv.includes('--look')

// Each part is a view, a sign, and the time to read it. `run` gives the values of a parameter.
const steps = (from, to, n) =>
  Array.from({ length: n }, (_, i) => Math.round(from + ((to - from) * (i + 1)) / n))
const parts = [
  { view: 'map', sign: ['One bank,', `${views.length} views.`], hold: 2000 },
  { view: 'territory', sign: ['Where', 'does the', 'money go?'], hold: 2400 },
  { view: 'iceberg', sign: ['What is', 'below the', 'water?'], hold: 2500 },
  {
    view: 'shockwave',
    sign: ['Payments', 'stop. Who', 'feels it?'],
    hold: 1900,
    params: { capability: failed, hours: 0 },
    run: { key: 'hours', values: [1, 2, 3, 4, 6, 8, 10, 12, 15, 18, 21, 24], time: 140 },
  },
  {
    view: 'autumn',
    sign: ['What can', 'we let', 'go?'],
    hold: 2300,
    params: { wind: 0 },
    run: { key: 'wind', values: steps(0, 20, 8), time: 170 },
  },
]
// The large fields of colour of the website. The other views bring their own ground.
const grounds = {
  light: { map: '#fff6dd', territory: '#bfe3ea' },
  dark: {},
}

const page = (theme) => `<!doctype html>
<meta charset="utf-8" />
<link rel="stylesheet" href="/fonts/fonts.css" />
<style>
  body { margin: 0; width: ${design.width}px; height: ${design.height}px; position: relative; overflow: hidden }
  #view { position: absolute; left: 470px; top: 22px; width: 952px; height: 766px }
  #view * { transition: none !important }
  .cv-stage { background: none !important }
  .sign { position: absolute; left: 52px; bottom: 44px; font: 700 104px/0.94 'Barlow Semi Condensed' }
  .sign span { display: block; overflow: hidden; padding: 0.04em 0 0.1em; margin-bottom: -0.14em }
  .sign i { display: block; font-style: normal; letter-spacing: -0.012em; white-space: nowrap }
  .sign p { margin: 30px 0 0; width: 420px; height: 78px; font: 500 28px/1.3 'DM Sans'; text-wrap: balance }
</style>
<div id="view"></div>
<script type="module">
  import { createAtlas, mount, themes } from '/lib/capviz.js'
  const parts = ${JSON.stringify(parts)}
  const grounds = ${JSON.stringify(grounds[theme])}
  const model = await (await fetch('/models/retail-bank.json')).json()

  // The map has the colour of the domains, so that a reader can follow them into the next views.
  const home = (nodes, id) =>
    nodes.map((n) => ({ ...n, home: id ?? n.id, ...(n.children && { children: home(n.children, id ?? n.id) }) }))
  model.measures.home = {
    label: 'Domain',
    categories: Object.fromEntries(
      model.roots.map((r, i) => [r.id, { label: r.short, color: themes['${theme}'].domains[i] }]),
    ),
  }
  model.roots = home(model.roots)
  const atlas = createAtlas(model)
  const { leaves, domains } = atlas
  const spend = (list) => list.reduce((a, l) => a + atlas.number(atlas.measures.get('spend'), l), 0)
  const most = [...domains].sort((a, b) => spend(b.leaves) - spend(a.leaves))[0]

  // One line of facts below each sign. The numbers come from the model, or from what the view says.
  const said = (words) => view.scene.findings.map((f) => f.text).find((t) => t.includes(words)) ?? ''
  const facts = {
    map: () => leaves.length + ' capabilities. All data is invented.',
    territory: () => most.name + ' gets ' + Math.round((100 * spend(most.leaves)) / spend(leaves)) + '% of the spend.',
    iceberg: () => said('does not see').replace(/ is in work.*: /, ', in '),
    shockwave: ({ hours }) => {
      if (!hours) return 'Payment processing stops now.'
      const n = reached(hours)
      return n + (n === 1 ? ' capability feels it in ' : ' capabilities feel it in ') + hours + (hours === 1 ? ' hour.' : ' hours.')
    },
    autumn: ({ wind }) => (wind ? said('fall in this wind').replace(' in this wind', '').replace(' only', '') : 'The wind takes the least useful work first.'),
  }
  const delays = new Map([['${failed}', 0]])
  for (let more = true; more; ) {
    more = false
    for (const { from, to, delay } of atlas.links) {
      const at = (delays.get(from.id) ?? Infinity) + (delay ?? 1)
      if (at < (delays.get(to.id) ?? Infinity)) more = !!delays.set(to.id, at)
    }
  }
  const reached = (hours) => [...delays.values()].filter((h) => h > 0 && h <= hours).length

  const host = document.querySelector('#view')
  const options = (part) => ({
    view: part.view,
    params: part.params ?? {},
    encode: part.view === 'map' ? { color: 'home' } : {},
    theme: grounds[part.view] ? { base: '${theme}', ground: grounds[part.view] } : '${theme}',
  })
  const signs = parts.map((part) => {
    const el = document.createElement('div')
    el.className = 'sign'
    el.innerHTML = part.sign.map((l) => '<span><i>' + l + '</i></span>').join('') + '<p></p>'
    document.body.append(el)
    return el
  })
  const view = mount(host, {
    model: atlas, ...options(parts[0]), fonts: 'atlas', fit: 'box', legend: false, interactive: false,
    motion: 0, minWidth: 900, alive: false, path: false,
  })
  const own = parts.map((part) => {
    view.update({ ...options(part), motion: 0 })
    return { ground: grounds[part.view] ?? view.scene.ground, ink: view.scene.ink }
  })
  view.update({ ...options(parts[0]), motion: 0 })

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const mix = (a, b, t) => 'rgb(' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t)).join() + ')'
  const clamp = (t) => Math.max(0, Math.min(1, t))
  const smooth = (t) => t * t * (3 - 2 * t)

  // The words of a sign rise out of their own edge, and leave through it.
  function words(i, shown, up) {
    signs[i].style.visibility = shown > 0 ? 'visible' : 'hidden'
    signs[i].style.color = own[i].ink
    signs[i].querySelectorAll('i').forEach((line, k) => {
      const t = clamp(shown * 1.5 - k * 0.18)
      line.style.transform = 'translateY(' + ((1 - (1 - (1 - t) ** 3)) * 112 * up).toFixed(2) + '%)'
    })
    signs[i].querySelector('p').style.opacity = clamp(shown * 3 - 2)
  }
  window.start = (i) => {
    view.update({ ...options(parts[i]), motion: 1000 })
    view.seek(0)
  }
  window.move = (from, to, t) => {
    view.seek(t)
    document.body.style.background = mix(own[from].ground, own[to].ground, smooth(clamp(t * 1.6 - 0.2)))
    if (from !== to) words(from, clamp(1 - t * 2.4), -1)
    words(to, clamp(t * 1.9 - 0.75), 1)
  }
  window.rest = async (i, params = parts[i].params ?? {}) => {
    view.transition?.finish()
    await 0
    view.update({ params, motion: 0 })
    signs.forEach((s, k) => k !== i && (s.style.visibility = 'hidden'))
    document.body.style.background = own[i].ground
    words(i, 1, 1)
    signs[i].querySelector('p').textContent = facts[parts[i].view](params)
  }
  // A view says its facts after it is drawn.
  for (const [i, part] of parts.entries()) {
    view.update({ ...options(part), motion: 0 })
    signs[i].querySelector('p').textContent = facts[part.view](part.params ?? {})
  }
  view.update({ ...options(parts[0]), motion: 0 })
  await document.fonts.ready
  window.ready = true
</script>`

// The browser is also the WebP encoder. It finds the part of the picture that changed, and gives that
// part alone. The first frame and each picture at rest are complete, so that no trace of a movement stays.
const encoder = `<!doctype html><script>
  let last = null
  window.encode = async (png, quality, whole) => {
    const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob())
    const canvas = new OffscreenCanvas(image.width, image.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(image, 0, 0)
    const { width, height, data } = ctx.getImageData(0, 0, image.width, image.height)
    const now = new Uint32Array(data.buffer)
    let x0 = width, y0 = height, x1 = -1, y1 = -1
    if (whole || !last) [x0, y0, x1, y1] = [0, 0, width - 1, height - 1]
    else
      for (let i = 0; i < now.length; i++)
        if (now[i] !== last[i]) {
          const x = i % width, y = (i / width) | 0
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          if (y > y1) y1 = y
        }
    last = now
    if (x1 < 0) return null
    // A frame starts at an even place.
    x0 -= x0 % 2
    y0 -= y0 % 2
    const box = { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
    const cut = new OffscreenCanvas(box.width, box.height)
    cut.getContext('2d').drawImage(canvas, -x0, -y0)
    const blob = await cut.convertToBlob({ type: 'image/webp', quality })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let text = ''
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
    return { ...box, data: btoa(text) }
  }
</script>`

// An animated WebP is a RIFF file. Each frame holds the picture data of a still WebP.
const u24 = (n) => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255])
const u32 = (n) => Buffer.concat([u24(n), Buffer.from([(n >>> 24) & 255])])
const chunk = (name, ...data) => {
  const body = Buffer.concat(data)
  return Buffer.concat([Buffer.from(name), u32(body.length), body, Buffer.alloc(body.length % 2)])
}
function picture(webp) {
  for (let at = 12; at < webp.length; ) {
    const size = webp.readUInt32LE(at + 4)
    const next = at + 8 + size + (size % 2)
    if (/^VP8[ L]$/.test(webp.toString('latin1', at, at + 4))) return webp.subarray(at, next)
    at = next
  }
  throw Error('No picture in the WebP data')
}
function animate(frames) {
  const body = Buffer.concat([
    Buffer.from('WEBP'),
    chunk('VP8X', Buffer.from([2, 0, 0, 0]), u24(width - 1), u24(height - 1)),
    // No background, and no end.
    chunk('ANIM', u32(0), Buffer.from([0, 0])),
    ...frames.map((f) =>
      chunk(
        'ANMF',
        ...[u24(f.x / 2), u24(f.y / 2), u24(f.width - 1), u24(f.height - 1), u24(f.time)],
        // Put the frame over the picture as it is, and leave it there.
        ...[Buffer.from([2]), picture(Buffer.from(f.data, 'base64'))],
      ),
    ),
  ])
  return Buffer.concat([Buffer.from('RIFF'), u32(body.length), body])
}

const site = await serve()
const b = await browser()
mkdirSync('.tmp/hero', { recursive: true })
for (const theme of ['light', 'dark']) {
  if (process.argv.includes(theme === 'light' ? '--dark' : '--light')) continue
  const film = await b.newPage({ viewport: design, deviceScaleFactor: width / design.width })
  film.on('pageerror', (e) => {
    throw e
  })
  await film.goto(site.url + 'lib/capviz.js')
  await film.setContent(page(theme))
  await film.waitForFunction('window.ready')
  const tool = await b.newPage()
  await tool.setContent(encoder)

  const frames = []
  let size = 0
  async function take(time, quality, whole = false) {
    const png = await film.screenshot()
    if (look) return writeFileSync(`.tmp/hero/${theme}-${String(frames.push(0)).padStart(3, '0')}.png`, png)
    const part = await tool.evaluate(
      ([p, q, w]) => encode(p, q, w),
      [png.toString('base64'), quality, whole],
    )
    // Nothing changed, so the last frame stays longer.
    if (!part) return void (frames.at(-1).time += time)
    frames.push({ ...part, time })
    size += part.data.length * 0.75
  }
  // A reader sees a frame of a movement for 0.05 seconds, so it can be rough. That keeps the file light.
  const moving = 0.15
  const still = 0.82
  for (const [i, part] of parts.entries()) {
    const start = size
    // The first part is at rest when the picture loads. The last movement goes back to it.
    if (i > 0) await movement(i - 1, i)
    await film.evaluate((i) => rest(i), i)
    await take(part.run ? 700 : part.hold, part.run ? 0.6 : still, true)
    if (part.run) {
      for (const value of part.run.values) {
        await film.evaluate(([i, p]) => rest(i, p), [i, { ...part.params, [part.run.key]: value }])
        if (!look || value === part.run.values.at(-1)) await take(part.run.time, moving)
      }
      await take(part.hold, still, true)
    }
    if (!look) console.log(theme, part.view, Math.round((size - start) / 1000) + ' kB')
  }
  await movement(parts.length - 1, 0)
  await film.close()
  await tool.close()
  if (look) continue
  const file = animate(frames)
  // A reader who asks for less motion gets one view that does not move.
  const calm = frames.filter((f) => f.time === parts[1].hold)[0]
  writeFileSync(`docs/images/hero-${theme}-still.webp`, Buffer.from(calm.data, 'base64'))
  writeFileSync(`docs/images/hero-${theme}.webp`, file)
  const time = frames.reduce((a, f) => a + f.time, 0)
  console.log(`${theme}: ${frames.length} frames, ${time / 1000} s, ${(file.length / 1e6).toFixed(2)} MB`)

  async function movement(from, to) {
    const n = look ? 4 : 18
    await film.evaluate((to) => start(to), to)
    // The last part of the movement is too small to see, and its frames are the largest.
    for (let k = 1; k < n - 1; k++) {
      await film.evaluate(([from, to, t]) => move(from, to, t), [from, to, k / n])
      await take(frame, moving)
    }
  }
}
await b.close()
site.close()
