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
    const drawn = () => b.wait(() => Boolean(window.atlasApp?.view()?.scene))
    const open = async (address, width = 1440, height = 900) => {
      await b.size(width, height)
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
    if (name === 'safari')
      console.log(
        await b.run(async () => {
          const { toSvg } = window.capviz
          const { scene } = window.atlasApp.view()
          const out = [
            navigator.userAgent,
            document.visibilityState,
            devicePixelRatio,
            scene.width,
            scene.height,
          ]
          const attempt = async (label, svg, options, wait = 0, size = 1) => {
            try {
              const canvas = document.createElement('canvas')
              canvas.width = Math.round(scene.width * size)
              canvas.height = Math.round(scene.height * size)
              const pen = canvas.getContext('2d', options)
              if (svg) {
                const image = new Image()
                image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
                await image.decode()
                if (wait) await new Promise((r) => setTimeout(r, wait))
                pen.drawImage(image, 0, 0, canvas.width, canvas.height)
              } else pen.fillRect(10, 10, 50, 50)
              const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'))
              let url = ''
              try {
                url = String(canvas.toDataURL('image/png').length)
              } catch (e) {
                url = String(e)
              }
              const seen = new Set(
                new Uint32Array(pen.getImageData(0, 0, canvas.width, canvas.height).data.buffer),
              )
              out.push([label, blob?.size ?? 'null', url, seen.size].join(' '))
            } catch (e) {
              out.push(label + ' ' + e)
            }
          }
          await attempt('plain canvas')
          await attempt('drawing without fonts', toSvg(scene))
          await attempt('drawing with fonts', toSvg(scene, { css: window.css }))
          await attempt('with fonts, read often', toSvg(scene, { css: window.css }), {
            willReadFrequently: true,
          })
          await attempt('with fonts, wait', toSvg(scene, { css: window.css }), undefined, 300)
          await attempt(
            'with fonts, read often, wait',
            toSvg(scene, { css: window.css }),
            { willReadFrequently: true },
            300,
          )
          await attempt('small, with fonts', toSvg(scene, { css: window.css }), undefined, 0, 0.5)
          return out.join('\n')
        }),
      )
    const file = await b.run(async () => {
      window.png = await window.capviz.toPng(window.atlasApp.view().scene, { css: window.css, scale: 1 })
      return window.png.size
    })
    assert.ok(file > 10000, name + ' has a PNG file of ' + file + ' bytes')
    const png = await b.run(async () => {
      const { scene } = window.atlasApp.view()
      const image = await createImageBitmap(window.png)
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const pen = canvas.getContext('2d')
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
      button?.click()
      return Boolean(button)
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
