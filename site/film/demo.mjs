// Record the demo app: node site/film/demo.mjs [--fps 60] [--look]
// Run `npm run build:pages` first. The clock of the app moves one frame at a time,
// so the clip has no lost frames. --look makes one picture a second, without a clip.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { browser } from '../../tools/browser.mjs'
import { serve } from './serve.mjs'

const option = (name) => {
  const i = process.argv.indexOf('--' + name)
  return i < 0 ? undefined : (process.argv[i + 1] ?? '')
}
const look = process.argv.includes('--look')
const fps = look ? 10 : Number(option('fps') ?? 60)
const out = '.tmp/film'
mkdirSync(out + '/demo', { recursive: true })
const site = await serve()

// In the page: a pointer that a reader can see, and control of all movement.
function stagehand() {
  const hand = document.createElement('div')
  hand.popover = 'manual'
  hand.style.cssText =
    'position:fixed;inset:0 auto auto 0;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;width:0;height:0'
  hand.innerHTML =
    '<i style="position:absolute;left:-26px;top:-26px;width:52px;height:52px;border-radius:50%;background:#ffcf4a;opacity:0"></i>' +
    '<svg viewBox="0 0 24 24" width="34" height="34" style="position:absolute;left:-6px;top:-4px"><path d="M5 3v17l4.6-4.1 2.8 6.3 3-1.3-2.8-6.2H19z" fill="#102b35" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'
  document.body.append(hand)
  const started = new Map()
  let dialogs = 0
  window.frameAt = (t, x, y, clicked) => {
    const open = document.querySelectorAll('dialog[open]').length
    if (open !== dialogs && hand.matches(':popover-open')) hand.hidePopover()
    if (!hand.matches(':popover-open')) hand.showPopover()
    dialogs = open
    hand.style.transform = `translate(${x}px,${y}px)`
    const k = Math.min(1, Math.max(0, (t - clicked) / 0.45))
    hand.firstChild.style.opacity = k < 1 ? 0.75 * (1 - k) : 0
    hand.firstChild.style.transform = `scale(${0.3 + k})`
    for (const a of document.getAnimations()) {
      if (!started.has(a)) {
        a.pause()
        started.set(a, t)
      }
      const at = (t - started.get(a)) * 1000
      if (at >= a.effect.getComputedTiming().endTime) a.finish()
      else a.currentTime = at
    }
  }
}

// One run of the script. Only the frames from..to become pictures.
async function perform(b, from, to, write) {
  const page = await b.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: look ? 1 : 1.5,
  })
  page.setDefaultTimeout(6000)
  page.on('pageerror', (e) => {
    console.error(e.stack)
    process.exit(1)
  })
  await page.clock.install({ time: new Date('2026-12-23T12:00:00') })
  await page.goto(site.url + 'atlas/?view=map')
  await page.waitForFunction('window.atlasApp?.view().view.id')
  await page.evaluate(() => document.fonts.ready)
  await page.clock.pauseAt(new Date('2026-12-23T12:01:00'))
  await page.clock.runFor(2000)
  await page.evaluate(stagehand)

  let n = 0
  let x = 700
  let y = 860
  let clicked = -9
  const marks = {}
  const frame = async () => {
    await page.clock.runFor(1000 / fps)
    await page.evaluate(([t, x, y, c]) => frameAt(t, x, y, c), [n / fps, x, y, clicked])
    if (n >= from && n < to) await write(page, n)
    n++
  }
  const wait = async (seconds) => {
    for (const end = n + Math.round(seconds * fps); n < end; ) await frame()
  }
  const place = async (target) => {
    if (Array.isArray(target)) return target
    const box = await target.boundingBox()
    return [box.x + box.width / 2, box.y + box.height / 2]
  }
  const move = async (target, seconds = 0.8) => {
    const [ax, ay, [bx, by]] = [x, y, await place(target)]
    const steps = Math.round(seconds * fps)
    for (let i = 1; i <= steps; i++) {
      const k = i / steps
      const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2
      x = ax + (bx - ax) * e
      y = ay + (by - ay) * e + Math.sin(e * Math.PI) * -18
      await page.mouse.move(x, y)
      await frame()
    }
  }
  const click = async (target, seconds) => {
    await move(target, seconds)
    await wait(0.12)
    clicked = n / fps
    await page.mouse.down()
    await page.mouse.up()
    await frame()
  }
  const type = async (text) => {
    for (const letter of text) {
      await page.keyboard.type(letter)
      await wait(0.16)
    }
  }
  // Scroll the part of the page that moves, until the target is in the middle.
  const scroll = async (target, seconds) => {
    await target.evaluate((el) => {
      let box = el.parentElement
      while (box.scrollHeight <= box.clientHeight + 1 || getComputedStyle(box).overflowY === 'visible')
        box = box.parentElement
      const [a, b] = [el.getBoundingClientRect(), box.getBoundingClientRect()]
      const middle = box.scrollTop + a.top + a.height / 2 - (b.top + b.height / 2)
      const from = box.scrollTop
      const to = Math.min(Math.max(0, middle), box.scrollHeight - box.clientHeight)
      window.scrollPart = (e) => (box.scrollTop = from + (to - from) * e)
    })
    const steps = Math.round(seconds * fps)
    for (let i = 1; i <= steps; i++) {
      await page.evaluate((e) => window.scrollPart(e), 0.5 - Math.cos((i / steps) * Math.PI) / 2)
      await frame()
    }
  }
  const mark = (name) => (marks[name] = +(n / fps).toFixed(2))
  const tile = async (view) => {
    await click(page.locator('#wall-open'), 0.8)
    await wait(0.7)
    const target = page.locator('#wall button', { hasText: view }).first()
    await scroll(target, 1.1)
    await click(target, 0.7)
  }

  mark('sheet')
  await wait(0.5)
  await click(page.locator('#own-open'), 0.9)
  await wait(0.5)
  await click(page.getByText('Load an example sheet'), 0.8)
  await page.waitForSelector('#own .count')
  await wait(0.3)
  mark('open')
  await wait(1)
  // The list of columns is long, so the button is below it.
  const show = page.getByText('Show my map')
  await move([940, 560], 0.5)
  await scroll(show, 0.6)
  await click(show, 0.7)
  await wait(1.4)
  mark('edit')
  await tile('Territory map')
  await wait(1.6)
  await click(page.locator('#table-open'), 0.8)
  await wait(0.6)
  await click(page.getByRole('row', { name: /^Booking/ }).locator('[data-col="m:cost" i]'), 0.8)
  await wait(0.2)
  await type('80')
  await page.keyboard.press('Enter')
  await wait(1.8)
  await click(page.locator('#table-open'), 0.8)
  await wait(0.7)
  mark('compare')
  await click(page.locator('#more-open'), 0.5)
  await click(page.locator('#compare'), 0.4)
  await wait(1)
  await click(page.locator('#stage-b [data-cap=demand-forecasting] [data-mark]'), 0.8)
  await wait(2)
  mark('stop')
  await click(page.locator('.second-pick button'), 0.7)
  await tile('Shock wave')
  await wait(1.2)
  await click(page.locator('#stage-a .cv-play').first(), 0.8)
  await move([x + 60, y - 70], 0.6)
  await wait(5.4)
  mark('end')
  await page.close()
  return { frames: n, marks }
}

// A first run without pictures gives the length and the times of the steps.
const b = await browser()
if (look) {
  const { frames, marks } = await perform(b, 0, 1e9, async (page, n) => {
    if (n % fps === 0)
      await page.screenshot({
        path: `${out}/demo/look-${String(n / fps).padStart(2, '0')}.jpg`,
        type: 'jpeg',
      })
  })
  console.log(frames / fps + ' s', marks)
} else {
  const { frames, marks } = await perform(b, 0, 0)
  const workers = Math.max(1, cpus().length - 1)
  const part = Math.ceil(frames / workers)
  await Promise.all(
    Array.from({ length: workers }, async (_, w) => {
      const run = spawn(
        'ffmpeg',
        [
          ...[
            '-v',
            'error',
            '-y',
            '-f',
            'image2pipe',
            '-c:v',
            'mjpeg',
            '-framerate',
            String(fps),
            '-i',
            '-',
          ],
          ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p'],
          ...['-vf', 'scale=in_range=pc:out_range=tv', '-color_range', 'tv', `${out}/demo/part${w}.mp4`],
        ],
        { stdio: ['pipe', 'inherit', 'inherit'] },
      )
      const done = once(run, 'close')
      const own = await browser()
      await perform(own, w * part, (w + 1) * part, async (page) => {
        if (!run.stdin.write(await page.screenshot({ type: 'jpeg', quality: 94 })))
          await once(run.stdin, 'drain')
      })
      run.stdin.end()
      await done
      await own.close()
    }),
  )
  writeFileSync(
    out + '/demo/parts.txt',
    Array.from({ length: workers }, (_, w) => `file part${w}.mp4\n`).join(''),
  )
  const join = spawn(
    'ffmpeg',
    [
      ...['-v', 'error', '-y', '-f', 'concat', '-i', out + '/demo/parts.txt'],
      ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-profile:v', 'high', '-pix_fmt', 'yuv420p'],
      ...['-an', '-movflags', '+faststart', 'site/media/capviz-app.mp4'],
    ],
    { stdio: 'inherit' },
  )
  await once(join, 'close')
  // The picture before the clip starts: the moment after the border moved.
  const still = [
    '-ss',
    String(marks.compare - 1.6),
    '-i',
    'site/media/capviz-app.mp4',
    '-frames:v',
    '1',
    '-q:v',
    '4',
  ]
  await once(
    spawn('ffmpeg', ['-v', 'error', '-y', ...still, 'site/media/capviz-app.jpg'], { stdio: 'inherit' }),
    'close',
  )
  // The steps in site/index.html use these times.
  console.log(frames / fps + ' s', marks)
}
await b.close()
site.close()
