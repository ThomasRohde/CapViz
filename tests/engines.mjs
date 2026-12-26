import { engine, engineNames, hasEngine } from '../tools/driver.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'

// The library and Atlas in the engines that are not Chromium: `node tests/engines.mjs firefox webkit`.
// Without a name, it runs in each engine that is on this computer.
const asked = process.argv.slice(2)
for (const name of asked) assert.ok(hasEngine(name), 'There is no driver for ' + name + ' on this computer')
const names = asked.length ? asked : engineNames.filter(hasEngine)
if (!names.length) console.log('No other engine is on this computer, so there is nothing to test')

const server = spawn(process.execPath, ['tools/serve.mjs'], {
  windowsHide: true,
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
mkdirSync('.tmp', { recursive: true })
const [enter, escape, right] = ['\uE007', '\uE00C', '\uE014']

async function check(name, base) {
  const b = await engine(name)
  try {
    // A driver can answer while the page before is still there, so that page gets a mark.
    const drawn = () => b.wait(() => !window.before && Boolean(window.atlasApp?.view()?.scene))
    const open = async (address, width = 1440, height = 900) => {
      await b.size(width, height)
      await b.run(() => void (window.before = true))
      await b.go(base + 'atlas/' + address)
      await drawn()
      await b.run(() => {
        window.faults = []
        addEventListener('error', (e) => window.faults.push(e.message))
        addEventListener('unhandledrejection', (e) => window.faults.push(String(e.reason)))
      })
    }
    const middle = (q) =>
      b.run((q) => {
        const r = document.querySelector(q).getBoundingClientRect()
        return [r.x + r.width / 2, r.y + r.height / 2]
      }, q)
    const chosen = () => b.run(() => new URLSearchParams(location.search).get('select'))
    const picked = (id) => b.wait((id) => new URLSearchParams(location.search).get('select') === id, id)

    // Each view: one drawing stays, all capabilities are there, and the names are inside the picture.
    await open('')
    const views = await b.run(() =>
      [...document.querySelectorAll('#rail [data-open]')].map((e) => e.dataset.open),
    )
    assert.ok(views.length >= 22)
    for (const id of views) {
      await b.run((id) => document.querySelector(`#rail [data-open="${id}"]`).click(), id)
      await b.wait(
        (id) =>
          window.atlasApp.view().view.id === id &&
          document.querySelectorAll('#stage-a .cv-stage > svg').length === 1,
        id,
      )
      const { lost, outside } = await b.run(async () => {
        const { toSvg } = await import('/lib/capviz.js')
        const svg = document.querySelector('#stage-a .cv-stage > svg')
        const frame = svg.getBoundingClientRect()
        const drawn = new Set([...svg.querySelectorAll('[data-cap]')].map((e) => e.dataset.cap))
        return {
          lost: [...toSvg(window.atlasApp.view().scene).matchAll(/data-cap="([^"]+)"/g)].filter(
            (m) => !drawn.has(m[1]),
          ),
          outside: [...svg.querySelectorAll('text')]
            .filter((t) => {
              const r = t.getBoundingClientRect()
              return r.width && (r.left < frame.left - 4 || r.right > frame.right + 4)
            })
            .map((t) => t.textContent),
        }
      })
      assert.deepEqual(lost, [], name + ' ' + id)
      assert.deepEqual(outside, [], name + ' ' + id)
    }

    // The mouse and the keys.
    await open('?view=map')
    const [x, y] = await middle('#stage-a [data-cap="pricing"]')
    await b.move(x, y)
    assert.match(
      await b.wait(() => document.querySelector('.cv-tip.cv-show')?.textContent),
      /Pricing management/,
    )
    await b.click(x, y)
    await picked('pricing')
    await b.run(() => document.querySelector('#stage-a .cv-stage').focus())
    await b.keys(right, enter)
    await b.wait(() => new URLSearchParams(location.search).get('select') !== 'pricing')
    assert.ok(await chosen())
    await b.keys(escape)
    await picked(null)
    await b.keys('/')
    await b.keys(...'sanctions')
    await b.keys(enter)
    await picked('sanctions')
    const wide = () =>
      b.run(() => document.querySelector('#stage-a [data-cap="pricing"]').getBoundingClientRect().width)
    const before = await wide()
    await b.run(() => void window.atlasApp.view().zoomBy(2))
    await b.wait(
      (w) =>
        document.querySelector('#stage-a [data-cap="pricing"]').getBoundingClientRect().width > w * 1.8,
      before,
    )
    await b.run(() => void window.atlasApp.view().zoomReset())

    // The right button opens the menu of a row in the table, and the menu stays when the button goes up.
    await b.run(() => document.querySelector('#table-open').click())
    await b.wait(() => !!document.querySelector('.ed-row [data-col="name"] .ed-name'))
    await b.run(() =>
      document
        .querySelector('.ed-row[data-id] .ed-name')
        .scrollIntoView({ block: 'center', inline: 'nearest' }),
    )
    await b.click(...(await middle('.ed-row[data-id] .ed-name')), 2)
    await b.wait(() => !!document.querySelector('.ed-menu'))
    await new Promise((done) => setTimeout(done, 300))
    assert.match(
      (await b.run(() => document.querySelector('.ed-menu')?.textContent)) ?? '',
      /Move to…/,
      name + ' closed the menu of a row',
    )
    await b.keys(escape)
    await b.wait(() => !document.querySelector('.ed-menu'))

    // A menu keeps the colours of a dark view.
    await open('?view=shockwave')
    const menu = await b.run(() => {
      const s = getComputedStyle(document.querySelector('.cv-controls select'))
      return [s.appearance, s.color, s.backgroundColor]
    })
    assert.equal(menu[0], 'none')
    assert.notEqual(menu[1], menu[2])

    // A PNG file with the fonts inside it.
    // Each step is one call, so that a browser that stops says where.
    await b.run(() => {
      const script = document.createElement('script')
      script.type = 'module'
      script.textContent = "import * as capviz from '/lib/capviz.js'; window.capviz = capviz"
      document.head.append(script)
    })
    await b.wait(() => !!window.capviz)
    const css = await b.run(
      async () => (window.css = await window.capviz.embedFonts('/fonts/fonts.css')).length,
    )
    assert.ok(css > 50000, name + ' has no font files in the style sheet')
    const [file, bare] = await b.run(async () => {
      const { scene } = window.atlasApp.view()
      window.png = await window.capviz.toPng(scene, { css: window.css, scale: 1 })
      return [window.png, await window.capviz.toPng(scene, { css: ' ', scale: 1 })].map((f) => f.size)
    })
    assert.ok(file > 10000, name + ' has a PNG file of ' + file + ' bytes')
    assert.notEqual(file, bare, name + ' has no fonts of Atlas in the PNG file')
    const png = await b.run(async () => {
      const { scene } = window.atlasApp.view()
      const image = await createImageBitmap(window.png)
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const pen = canvas.getContext('2d', { willReadFrequently: true })
      pen.drawImage(image, 0, 0)
      const seen = new Set(new Uint32Array(pen.getImageData(0, 0, image.width, image.height).data.buffer))
      return { width: image.width, asked: Math.round(scene.width), colours: seen.size }
    })
    assert.equal(png.width, png.asked)
    assert.ok(png.colours > 200, name + ' has only ' + png.colours + ' colours in the PNG file')

    // The user's own data, and a small screen.
    await b.run(() => document.querySelector('#own-open')?.click())
    await b.wait(() => {
      const button = [...document.querySelectorAll('dialog[open] button')].find((e) =>
        /example sheet/.test(e.textContent),
      )
      button?.click()
      return Boolean(button)
    })
    await b.wait(() => {
      const button = [...document.querySelectorAll('dialog[open] button')].find((e) =>
        /Show my map/.test(e.textContent),
      )
      // The button is there before Atlas has read the rows.
      if (!button || button.disabled) return false
      button.click()
      return true
    })
    await b.wait(() => window.atlasApp.view().scene?.places.has('fare-management'))
    assert.deepEqual(await b.run(() => window.faults), [])
    await open('?view=map', 500, 900)
    assert.ok(await b.run(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(await b.run(() => window.faults), [])
    console.log(
      'Works in ' + b.version + ': ' + views.length + ' views, mouse, keys, files and a small screen',
    )
  } catch (error) {
    writeFileSync('.tmp/' + name + '.png', await b.screenshot().catch(() => ''))
    console.error('Look at .tmp/' + name + '.png')
    throw error
  } finally {
    await b.close()
  }
}

try {
  const base = String((await once(server.stdout, 'data'))[0])
    .trim()
    .split(' ')[1]
  for (const name of names) await check(name, base)
} finally {
  server.kill()
}
