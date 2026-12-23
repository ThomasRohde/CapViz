import { browser } from '../tools/browser.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { read } from '../cli/data.mjs'
import { layout, renderSvg, frames } from '../dist/index.js'
import { geometryId } from '../dist/experiments/hash.js'
import { validate } from '../dist/evaluation/index.js'

const capture = process.argv.includes('--capture')
const docs = process.argv.includes('--docs')
mkdirSync('.tmp/browser/', { recursive: true })
const local = process.env.CAPVIZ_URL
const server = local
  ? null
  : spawn(process.execPath, ['tools/serve.mjs'], {
      windowsHide: true,
      env: { ...process.env, PORT: '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
let b
try {
  const base =
    local ??
    String((await once(server.stdout, 'data'))[0])
      .trim()
      .split(' ')[1]
  b = await browser()
  const page = await b.newPage({ viewport: { width: 1480, height: 940 }, acceptDownloads: true })
  page.setDefaultTimeout(10000)
  const errors = [],
    external = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (req) => {
    if (req.url().startsWith('http') && !req.url().startsWith(base)) external.push(req.url())
  })
  const click = (q) => page.locator(q).click()
  const text = (q) => page.locator(q).textContent()
  const count = (q) => page.locator(q).count()
  const ready = async () => {
    await page.waitForSelector('#workspace[aria-busy="false"]')
    const error = await text('#notice')
    assert.ok(await count('#paneA .scene svg'), error || 'No diagram')
  }
  const select = async (q, value) => {
    await page.selectOption(q, value)
    await ready()
  }
  const fill = async (q, value, valid = true) => {
    await page.fill(q, String(value))
    await page.press(q, 'Tab')
    await page.waitForSelector('#workspace[aria-busy="false"]')
    if (valid) await ready()
  }
  const shot = async (name) => {
    if (
      capture ||
      (docs && ['workbench', 'bank-edit', 'comparison', 'edit', 'auto'].includes(name)) ||
      (name === 'auto' && process.argv.includes('--auto'))
    ) {
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(100)
      const file = name === 'auto' ? 'auto-workbench' : 'flush-' + name
      await page.screenshot({ path: 'research/gallery/' + file + '.png', animations: 'disabled' })
    }
  }
  const download = async (kind) => {
    if (!(await page.locator('#exports').isVisible())) await click('#export')
    const [file] = await Promise.all([page.waitForEvent('download'), click('[data-save="' + kind + '"]')])
    const path = '.tmp/browser/' + file.suggestedFilename()
    await file.saveAs(path)
    return readFileSync(path)
  }
  const variant = async (key) => {
    await click('[data-mode="' + key + '"]')
    await ready()
  }
  const attr = (q, k) => page.getAttribute(q, k)
  const scales = () =>
    page.locator('.scene').evaluateAll((s) =>
      s.map((e) => {
        const t = new DOMMatrix(getComputedStyle(e).transform)
        return [t.a, t.e, t.f]
      }),
    )
  const overflow = async () => {
    const sizes = await page.evaluate(() => [
      innerWidth,
      document.documentElement.scrollWidth,
      document.querySelector('header').scrollWidth,
      document.querySelector('#bar').scrollWidth,
      document.querySelector('#bar').clientWidth,
      document.querySelector('#review').scrollWidth,
    ])
    assert.ok(
      sizes[1] <= sizes[0] && sizes[2] <= sizes[0] && sizes[3] <= sizes[4] + 1 && sizes[5] <= sizes[0],
      JSON.stringify(sizes),
    )
  }
  await page.goto(base + 'workbench/')
  await ready()
  console.log('Browser', b.version(), base)
  assert.equal(await page.inputValue('#model'), 'telecom')
  assert.equal(await count('#model option'), 26)
  assert.equal(await page.inputValue('#algorithm'), 'flush')
  assert.equal(await count('#algorithm option[value="auto"]'), 1)
  assert.match(await text('#algorithm option[value="auto"]'), /Experimental/)
  const initial = layout(read('telecom'))
  assert.equal(await count('#paneA g[data-id]'), initial.nodes.length)
  await shot('workbench')
  await click('#frameView')
  assert.equal(await count('#paneA .show-frame'), 1)
  await click('#frameView')
  await click('[data-tab=inspection]')
  await page.check('[data-layer-toggle=space]')
  assert.ok(await count('#paneA [data-layer=space] rect'))
  await shot('inspection')
  for (const layer of ['guides', 'labels', 'stretch']) {
    await page.check('[data-layer-toggle=' + layer + ']')
    assert.ok(await count('#paneA [data-layer=' + layer + ']'), layer)
  }
  await click('[data-finding="1"]')
  assert.ok((await scales())[0][0] > 1)
  await click('#fit')
  const svg = await download('svg')
  assert.equal(svg.toString(), renderSvg(initial))
  assert.doesNotMatch(svg.toString(), /data-overlay/)
  const png = await download('png')
  assert.equal(png.readUInt32BE(16), initial.width * 2)
  assert.equal(png.readUInt32BE(20), initial.height * 2)
  const pixels = await page.evaluate(
    async ({ png, svg }) => {
      const draw = async (src, width, height) => {
        const image = new Image()
        image.src = src
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = width ?? image.width
        canvas.height = height ?? image.height
        const c = canvas.getContext('2d')
        c.fillStyle = 'white'
        c.fillRect(0, 0, canvas.width, canvas.height)
        c.drawImage(image, 0, 0, canvas.width, canvas.height)
        return c.getImageData(0, 0, canvas.width, canvas.height)
      }
      const a = await draw('data:image/png;base64,' + png)
      const b = await draw('data:image/svg+xml;base64,' + svg, a.width, a.height)
      let changed = 0,
        ink = 0
      for (let i = 0; i < a.data.length; i++) {
        if (a.data[i] !== b.data[i]) changed++
        if (i % 4 === 0 && a.data[i] < 120) ink++
      }
      return { changed, ink }
    },
    { png: png.toString('base64'), svg: svg.toString('base64') },
  )
  assert.equal(pixels.changed, 0)
  assert.ok(pixels.ink > 90000)
  const savedLayout = JSON.parse(await download('layout'))
  assert.equal(savedLayout.options.revision, 'flush')
  assert.deepEqual(validate(read('telecom'), savedLayout), [])
  const savedModel = JSON.parse(await download('model'))
  assert.equal(geometryId(layout(savedModel)), geometryId(initial))
  console.log('SVG and PNG agree pixel for pixel', pixels)
  for (const cb of await page.locator('[data-layer-toggle]:enabled').all()) await cb.uncheck()
  await click('[data-tab=controls]')
  await variant('compare')
  assert.equal(await count('#paneB svg'), 1)
  const [a, c] = await scales()
  assert.equal(a[0], c[0])
  await click('#plus')
  const [za, zc] = await scales()
  assert.ok(za[0] > a[0])
  assert.equal(za[0], zc[0])
  const pane = await page.locator('#paneB').boundingBox()
  const x = pane.x + pane.width / 2,
    y = pane.y + pane.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 50, y + 30, { steps: 5 })
  await page.mouse.up()
  const [pa, pc] = await scales()
  assert.ok(pa[1] > za[1] + 35)
  assert.ok(Math.abs(pa[1] - za[1] - (pc[1] - zc[1])) < 0.01)
  await click('#fit')
  await click('#independent')
  const [ia, ib] = await scales()
  assert.notEqual(ia[0], ib[0])
  await page.locator('#paneA').press('+')
  const [fa, fb] = await scales()
  assert.notEqual(fa[0], ia[0])
  assert.equal(fb[0], ib[0])
  await click('#sync')
  await click('[data-tab=inspection]')
  await click('#headB')
  assert.equal(await count('.metrics tbody tr'), 8)
  await shot('comparison')
  await click('[data-tab=controls]')
  await select('#algorithmB', 'balanced')
  const experiment = JSON.parse(await download('experiment'))
  assert.equal(experiment.sides.length, 2)
  for (const item of experiment.sides)
    assert.equal(geometryId(layout(item.model, item.map.options)), item.geometryId)
  await select('#algorithmB', 'ordered')
  await variant('review')
  assert.ok(await page.isHidden('#panel'))
  assert.ok(await page.isDisabled('#export'))
  assert.ok(await page.isVisible('#ballot'))
  assert.equal(await text('#headA span'), '')
  assert.equal(await text('#headB span'), '')
  assert.equal(await count('[data-overlay]'), 0)
  await shot('blind')
  await page.selectOption('#reviewer', 'agent')
  await click('[data-vote=tie]')
  await page.fill('#reason', 'Browser verification only')
  await click('#vote')
  await page.waitForSelector('#reveal')
  assert.match(await text('#revealDetail'), /CapViz/)
  const prefs = JSON.parse(await download('preferences'))
  assert.equal(prefs.agent[0].choice, 'tie')
  assert.equal(prefs.agent[0].presentation, 'blind-common-scale')
  assert.equal(prefs.human.length, 0)
  assert.equal(prefs.agent[0].sides.length, 2)
  await click('#next')
  await ready()
  assert.notEqual(await page.inputValue('#model'), 'telecom')
  await variant('compare')
  console.log('Cameras, overlays, comparison records and isolated test vote passed')

  await select('#model', 'care')
  await select('#pairing', 'edit')
  assert.equal(await page.inputValue('#step'), '1')
  await click('[data-tab=inspection]')
  await page.check('[data-layer-toggle=movement]')
  assert.ok(await count('#paneB [data-layer=movement]'))
  assert.equal(await count('#paneA [data-layer=movement]'), 0)
  await shot('edit')
  await click('[data-tab=controls]')
  await select('#step', '5')
  await select('#pairing', 'stability')
  const stability = JSON.parse(await download('experiment'))
  const [fresh, update] = stability.sides
  assert.equal(fresh.modelId, update.modelId)
  assert.equal(geometryId(fresh.previous), geometryId(update.previous))
  assert.equal(fresh.method, 'fresh')
  assert.equal(update.method, 'update')
  assert.ok(update.history.length > 3)
  for (const item of stability.sides)
    assert.equal(
      geometryId(
        layout(item.model, {
          ...item.map.options,
          previous: item.method === 'update' ? item.previous : undefined,
        }),
      ),
      item.geometryId,
    )
  await variant('map')
  await select('#model', 'gallery-36')
  await variant('compare')
  await select('#algorithmB', 'manual')
  assert.ok(await page.isDisabled('#leafWidth'))
  const manual = JSON.parse(await download('experiment'))
  assert.equal(manual.sides[1].map.source, 'manual')
  for (const r of manual.sides) {
    assert.equal(r.map.options.leafWidth, 160)
    assert.equal(r.violations.length, 0)
  }
  await select('#algorithmB', 'ordered')
  await select('#model', 'matched-bank')
  await click('#bankPreset')
  await ready()
  const bank = JSON.parse(await download('layout'))
  assert.deepEqual([bank.width, bank.height], [488, 568])
  await select('#algorithmB', 'matched')
  assert.equal(bank.options.revision, 'flush')
  assert.notEqual(await text('#state'), 'Identical')
  await select('#algorithm', 'capviz')
  await variant('review')
  assert.ok(await page.isVisible('#reveal'))
  assert.match(await text('#reviewStatus'), /Identical/)
  await variant('map')
  await select('#algorithm', 'flush')
  await select('#model', 'port')
  await page.click('[data-frame="4:3"]')
  await ready()
  assert.deepEqual(JSON.parse(await download('layout')).options.frame, frames['4:3'])
  await click('#pin')
  await ready()
  await fill('#leafWidth', 195)
  const pinned = JSON.parse(await download('experiment'))
  assert.equal(pinned.sides[0].map.options.leafWidth, 176)
  assert.equal(pinned.sides[1].map.options.leafWidth, 195)
  assert.ok(pinned.sides[1].analysis.change.common > 0)
  await select('#pairing', 'algorithms')
  await variant('map')
  await click('#reset')
  await ready()
  await fill('#width', 50, false)
  assert.match(await text('#notice'), /width cannot contain/i)
  assert.equal(await count('#paneA svg'), 0)
  await click('#reset')
  await ready()
  await fill('#fontSize', 64)
  assert.match(await text('#state'), /failed checks/)
  await click('#export')
  assert.ok(await page.isDisabled('[data-save=png]'))
  assert.ok(await page.isDisabled('[data-save=svg]'))
  await page.keyboard.press('Escape')
  await click('#reset')
  await ready()
  await click('#advanced summary')
  await fill('#budget', 0)
  assert.match(await text('#state'), /Fallback/)
  await click('#reset')
  await ready()
  console.log('Edit, common previous, manual, pin, identical, overflow and fallback checks passed')
  const upload = async (content) =>
    page.setInputFiles('#file', {
      name: 'outside.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(content)),
    })
  await upload([
    { id: 'dup', name: 'First' },
    { id: 'dup', name: 'Second' },
  ])
  await page.waitForFunction(() => document.querySelector('#notice').textContent.includes('Duplicate'))
  assert.equal(await page.inputValue('#model'), 'port')
  const example = {
    id: 'test',
    name: 'External',
    roots: [
      {
        id: 'one',
        name: 'External <group>',
        children: [
          { id: '__proto__', name: 'Alpha' },
          { id: '"art"', name: '</text><script>1</script>' },
          { id: 'finance', name: 'Finance & control' },
        ],
      },
    ],
  }
  await upload(example)
  await page.waitForFunction(() => document.querySelector('#model').value === 'custom')
  await ready()
  assert.equal(await count('#paneA g[data-id]'), 4)
  assert.equal(await count('#paneA script'), 0)
  const imported = JSON.parse(await download('layout'))
  assert.deepEqual(validate(example, imported), [])
  assert.equal(imported.nodes[2].id, '"art"')
  await page.locator('#paneA g[data-id=one] text').click()
  await page.waitForSelector('#selection')
  await click('#selection button:last-of-type')
  await ready()
  assert.equal(await count('#paneA g[data-id]'), 1)
  await click('#selection button:last-of-type')
  await ready()
  assert.equal(await count('#paneA g[data-id]'), 4)
  await click('[data-tab=controls]')
  await select('#depth', '1')
  assert.equal(await count('#paneA g[data-id]'), 1)
  await select('#depth', '0')
  const firstFile = JSON.parse(readFileSync('examples/fulfilment.json'))
  await upload(firstFile)
  await page.waitForSelector('#paneA g[data-id="delivery"]')
  await ready()
  await click('#pin')
  await ready()
  const newFile = structuredClone(firstFile)
  newFile.roots[1].children.push({ id: 'returns', name: 'Returns handling' })
  await upload(newFile)
  await page.waitForSelector('#paneB g[data-id="returns"]')
  await ready()
  const personal = JSON.parse(await download('experiment'))
  assert.equal(personal.comparison, 'pin')
  assert.equal(personal.sides[1].method, 'update')
  assert.deepEqual(personal.sides[0].model.roots, firstFile.roots)
  assert.deepEqual(personal.sides[1].model.roots, newFile.roots)
  assert.equal(personal.sides[1].analysis.change.common, personal.sides[0].map.nodes.length)
  assert.deepEqual(
    personal.sides.map((s) => s.map.options.revision),
    ['flush', 'flush'],
  )
  assert.deepEqual(
    personal.sides.map((s) => s.analysis.metrics.maxAddedHeight),
    [144, 72],
  )
  assert.equal(geometryId(personal.sides[1].previous), personal.sides[0].geometryId)
  assert.deepEqual(validate(newFile, personal.sides[1].map), [])
  assert.deepEqual(JSON.parse(await download('model')).roots, newFile.roots)
  await select('#pairing', 'algorithms')
  await variant('map')
  console.log('Pinned and revised external model exports passed')
  await select('#model', 'telecom')
  assert.ok(await page.isVisible('#panel'))
  await page.setViewportSize({ width: 390, height: 844 })
  // The media query closes the desktop panel asynchronously after the resize.
  await page.waitForSelector('#open')
  assert.ok(await page.isHidden('#panel'))
  await click('#open')
  assert.ok(await page.isVisible('#panel'))
  await click('#close')
  assert.ok(await page.isHidden('#panel'))
  await variant('compare')
  await overflow()
  await shot('mobile')
  const widths = [
    320, 360, 540, 760, 781, 800, 880, 881, 980, 1001, 1024, 1181, 1200, 1280, 1379, 1380, 1440,
  ]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 })
    await overflow()
    const obstructed = await page
      .locator('header select, header button, header a, #bar button')
      .evaluateAll((elements) => {
        return elements.flatMap((element) => {
          const r = element.getBoundingClientRect()
          if (!r.width || !r.height) return []
          const target = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          return element.contains(target)
            ? []
            : [element.id || element.getAttribute('aria-label') || element.innerText]
        })
      })
    assert.deepEqual(obstructed, [], 'Controls obscured at ' + width + ': ' + obstructed)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await variant('review')
  await overflow()
  await shot('mobile-review')
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 })
    await overflow()
  }
  await variant('map')
  await page.reload()
  await ready()
  const persisted = JSON.parse(await download('preferences'))
  assert.equal(persisted.agent.length, 1)
  const launch = async (params) => {
    await page.goto(base + 'workbench/?' + params)
    await ready()
  }
  await launch('model=care&compare=edit&step=1&inspect=movement')
  assert.equal(await page.inputValue('#pairing'), 'edit')
  assert.equal(await page.inputValue('#step'), '1')
  assert.ok(await page.isVisible('#inspection'))
  assert.equal(await count('#paneA [data-layer=movement]'), 0)
  assert.ok(await count('#paneB [data-layer=movement]'))
  await launch('model=matched-bank&baseline=stable&compare=matched&reference=498')
  assert.equal(await page.inputValue('#width'), '498')
  assert.equal(await text('#state'), 'Identical')
  await page.setViewportSize({ width: 1200, height: 840 })
  await launch('model=retail-bank-reference&compare=stability&step=1&frame=1:1&inspect=movement')
  await page.locator('#import').click({ trial: true })
  await shot('bank-edit')
  assert.equal(await page.inputValue('#pairing'), 'stability')
  assert.equal(await attr('[data-frame="1:1"]', 'aria-pressed'), 'true')
  assert.equal(await text('#headA span'), 'Fresh layout')
  await launch('model=telecom&baseline=stable&compare=flush&inspect=mismatch')
  assert.ok(await count('#paneA [data-layer=mismatch]'))
  assert.equal(await count('#paneB [data-layer=mismatch]'), 0)
  const comparison = JSON.parse(await download('experiment'))
  assert.deepEqual(
    comparison.sides.map((s) => s.map.options.revision),
    ['stable', 'flush'],
  )
  await launch('model=gallery-36&compare=manual')
  assert.ok(await page.isDisabled('#leafWidth'))
  assert.equal(await text('#headB span'), 'Hand composition')
  await launch('model=grid&frame=4:3&baseline=stable&compare=adaptive')
  assert.equal(await text('#headA span'), 'CapViz · Stable')
  assert.equal(await text('#headB span'), '06 · Adaptive Flush')
  await launch('model=telecom&frame=1:1&baseline=flush&compare=adaptive&inspect=stretch')
  assert.equal(await text('#headA span'), 'CapViz · Flush')
  assert.equal(await text('#headB span'), '06 · Adaptive Flush')
  assert.ok(await count('#paneA [data-layer=stretch] rect'))
  assert.ok(await count('#paneB [data-layer=stretch] rect'))
  assert.match(await text('.metrics'), /468 px/)
  const adaptivePair = JSON.parse(await download('experiment'))
  assert.deepEqual(
    adaptivePair.sides.map((s) => s.map.options.revision),
    ['flush', 'adaptive'],
  )
  for (const item of adaptivePair.sides)
    assert.equal(geometryId(layout(item.model, item.map.options)), item.geometryId)
  await page.setViewportSize({ width: 1480, height: 980 })
  await launch('model=telecom&frame=1:1&baseline=flush&compare=auto&inspect=report')
  await click('#headB')
  assert.equal(await text('#headB span'), 'Auto → Adaptive Flush')
  assert.match(await text('.auto-choice'), /Customer accounts/)
  await shot('auto')
  const autoPair = JSON.parse(await download('experiment'))
  assert.equal(autoPair.sides[1].variant, 'auto')
  assert.equal(autoPair.sides[1].map.options.revision, 'auto')
  assert.equal(autoPair.sides[1].map.auto.selected, 'adaptive')
  assert.equal(autoPair.sides[1].drawingId, adaptivePair.sides[1].drawingId)
  await variant('review')
  assert.ok(await page.isHidden('#panel'))
  assert.equal(await text('#headA span'), '')
  assert.equal(await text('#headB span'), '')
  assert.ok(await page.isVisible('#ballot'))
  await page.selectOption('#reviewer', 'agent')
  await click('[data-vote=tie]')
  await page.fill('#reason', 'Auto browser verification only')
  await click('#vote')
  await page.waitForSelector('#reveal')
  assert.match(await text('#revealDetail'), /Auto → Adaptive Flush/)
  const votes = JSON.parse(await download('preferences'))
  const side = votes.agent.flatMap((v) => v.sides).find((s) => s.variant === 'auto')
  assert.equal(side.auto.selected, 'adaptive')
  await launch('model=telecom&baseline=auto&compare=flush&inspect=report')
  assert.equal(await text('#headA span'), 'Auto → Flush')
  assert.equal(await text('#state'), 'Identical')
  await click('#headA')
  assert.match(await text('.auto-choice'), /no domain row/)
  await launch('model=care&baseline=auto&compare=edit&step=1&inspect=movement')
  await click('#headB')
  assert.match(await text('.auto-choice'), /previous revision/)
  await page.setViewportSize({ width: 1200, height: 840 })
  await launch('model=enterprise-1700&depth=3')
  assert.ok((await count('#paneA g[data-id]')) < 60)
  await launch('model=custom&frame=__proto__&compare=manual&inspect=unknown&depth=9999')
  assert.equal(await page.inputValue('#model'), 'telecom')
  assert.equal(await page.inputValue('#depth'), '0')
  assert.equal(await attr('[data-frame="16:9"]', 'aria-pressed'), 'true')
  assert.ok(await page.isHidden('#inspection'))
  assert.ok(await page.isHidden('#columnB'))
  console.log('Gallery launch presets and unrecognized options passed')
  await page.goto(base + 'research/gallery/')
  assert.equal(await count('article'), 9)
  const anchors = await page
    .locator('a[href^="#"]')
    .evaluateAll((links) =>
      links.filter((link) => !document.getElementById(link.hash.slice(1))).map((link) => link.hash),
    )
  assert.deepEqual(anchors, [])
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Gallery overflow at ' + width,
    )
  }
  // One picture at a time, so that a failure names the picture.
  const broken = await page.evaluate(async () => {
    const broken = []
    for (const { src } of document.images) {
      const img = new Image()
      img.src = src
      await img.decode().catch((e) => broken.push(src + ' ' + e.message))
    }
    return broken
  })
  assert.deepEqual(broken, [])
  const missing = await page.evaluate(async () => {
    const results = await Promise.all(
      Array.from(document.links, async (a) => [a.href, (await fetch(a.href, { method: 'HEAD' })).status]),
    )
    return results.filter(([, status]) => status !== 200)
  })
  assert.deepEqual(missing, [])
  const gallery = {
    links: await count('a'),
    images: await count('img'),
    milestones: await count('article'),
  }

  await page.goto(base + 'research/gallery/review.html?model=bakery&frame=1:1')
  await page.waitForSelector('#sheet svg')
  assert.equal(await count('#sheet svg'), 3)
  assert.equal(await count('#model option'), 39)
  assert.equal(await text('#winner'), 'Adaptive Flush')
  assert.equal(await text('#prediction'), 'Adaptive Flush')
  assert.equal(await count('.vote'), 3)
  await page.getByRole('button', { name: '4:3', exact: true }).click()
  assert.equal(await text('#winner'), 'Flush')
  assert.equal(await count('#prediction.miss'), 1)
  await click('.art[aria-label="Enlarge Flush"]')
  assert.ok(await page.isVisible('#zoom svg'))
  await page.keyboard.press('Escape')
  await page.selectOption('#type', 'flat')
  await page.waitForSelector('#sheet svg')
  assert.equal(await text('#winner'), 'Identical layouts')
  assert.equal(await count('.vote'), 0)
  for (const width of [320, 390, 960, 1440]) {
    await page.setViewportSize({ width, height: 820 })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Review overflow at ' + width,
    )
  }
  await page.goto(base + 'research/gallery/review.html?model=telecom&frame=1:1')
  await page.waitForSelector('#sheet svg')
  assert.equal(await text('#winner'), 'Adaptive Flush')
  await click('#next')
  await page.waitForSelector('#sheet svg')
  assert.notEqual(await page.inputValue('#model'), 'telecom')
  console.log('Blind result viewer, filtering, expansion and panel decisions passed')

  // Run the 40-megapixel export last. Resizing its tab immediately afterwards
  // can stall animation frames in headless Chrome.
  await page.setViewportSize({ width: 1480, height: 940 })
  await launch('model=enterprise-1700')
  assert.equal(await count('#paneA g[data-id]'), 2012)
  await page.keyboard.press('Control+f')
  await page.fill('#query', 'Capability 2012')
  assert.ok(await count('#results button'))
  await click('#results button:first-child')
  assert.ok((await scales())[0][0] > 1)
  await shot('enterprise-search')
  await click('#fit')
  await click('[data-tab=controls]')
  await select('#depth', '3')
  assert.ok((await count('#paneA g[data-id]')) < 60)
  await select('#depth', '0')
  const poster = await download('png')
  const w = poster.readUInt32BE(16),
    h = poster.readUInt32BE(20)
  assert.ok(w * h <= 40e6 && w > 8000)
  console.log('Enterprise PNG', w, h, poster.length)
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  console.log(
    'Import, depth, collapse, large model, ' +
      widths.length +
      ' viewport widths, gallery links and images passed',
  )
  if (capture)
    writeFileSync(
      'research/results/flush-browser.json',
      JSON.stringify(
        {
          browser: b.version(),
          testedAt: new Date().toISOString(),
          target: base,
          pixels,
          widths,
          gallery,
          stressPng: { width: w, height: h },
          external,
          errors,
        },
        null,
        2,
      ) + '\n',
    )
} finally {
  await b?.close()
  if (server) server.kill()
}
