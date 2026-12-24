// Make the clips for social media: node site/film/social.mjs [square] [vertical] [loop] [size-square] [size-vertical]
//   [talk-square] [talk-vertical] [--stills 0,3.2] [--fps 30]
// Make the pictures: node site/film/social.mjs cards
// Run `npm run build:pages` first. The files go to .tmp/film/social, or to the folder after --to.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, statSync, writeFileSync } from 'node:fs'
import { browser } from '../../tools/browser.mjs'
import { serve } from './serve.mjs'

const args = process.argv.slice(2)
const option = (name) => (args.includes('--' + name) ? args[args.indexOf('--' + name) + 1] : undefined)
const work = '.tmp/film/social'
const to = option('to') ?? work
const fps = Number(option('fps') ?? 30)
const stills = option('stills')
const about = ['size', 'talk'].flatMap((clip) =>
  ['square', 'vertical'].map((shape) => [`${clip}-${shape}`, `clip=${clip}&shape=${shape}`]),
)
const address = Object.fromEntries(about)
const shapes = ['square', 'vertical', 'loop', ...Object.keys(address)].filter((s) => args.includes(s))
const WORKERS = 2
mkdirSync(work, { recursive: true })
mkdirSync(to, { recursive: true })
const site = await serve()

async function ffmpeg(...list) {
  const run = spawn('ffmpeg', ['-v', 'error', '-y', ...list.flat()], {
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  const done = once(run, 'close').then(([code]) => {
    if (code) throw new Error('ffmpeg stopped with ' + code)
  })
  return { stdin: run.stdin, done }
}
const convert = async (...list) => {
  const run = await ffmpeg(...list)
  run.stdin.end()
  await run.done
}

async function open(b, shape) {
  const page = await b.newPage({ viewport: { width: 1080, height: 1920 } })
  page.on('pageerror', (e) => {
    console.error(e.stack)
    process.exit(1)
  })
  await page.goto(`${site.url}film/social.html?${address[shape] ?? 'shape=' + shape}`)
  await page.waitForFunction('window.ready', null, { timeout: 60000 })
  const [width, height] = await page.evaluate(() => {
    const s = getComputedStyle(document.documentElement)
    return [parseInt(s.getPropertyValue('--w')), parseInt(s.getPropertyValue('--h'))]
  })
  await page.setViewportSize({ width, height })
  return page
}

// The scene with all views uses one still picture of each.
async function tiles(b) {
  const page = await open(b, 'square')
  for (const id of await page.evaluate('tiles')) {
    await page.evaluate((id) => tile(id), id)
    await page.locator('#tile').screenshot({ path: `${work}/${id}.png` })
  }
  await page.close()
}

async function clip(shape) {
  const first = await browser()
  const length = await (await open(first, shape)).evaluate('window.length')
  await first.close()
  const frames = Math.round(length * fps)
  const part = Math.ceil(frames / WORKERS)
  await Promise.all(
    Array.from({ length: WORKERS }, async (_, w) => {
      const b = await browser()
      const page = await open(b, shape)
      const run = await ffmpeg(
        ['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-'],
        ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'yuv420p'],
        ['-vf', 'scale=in_range=pc:out_range=tv', '-color_range', 'tv', `${work}/${shape}-${w}.mp4`],
      )
      for (let i = w * part; i < Math.min(frames, (w + 1) * part); i++) {
        await page.evaluate((t) => seek(t), i / fps)
        const jpeg = await page.screenshot({ type: 'jpeg', quality: 95 })
        if (!run.stdin.write(jpeg)) await once(run.stdin, 'drain')
      }
      run.stdin.end()
      await run.done
      await b.close()
    }),
  )
  const list = `${work}/${shape}.txt`
  writeFileSync(list, Array.from({ length: WORKERS }, (_, w) => `file ${shape}-${w}.mp4\n`).join(''))
  const target = `${to}/capviz-${shape}.mp4`
  await convert(
    ['-f', 'concat', '-i', list, '-an'],
    ['-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-profile:v', 'high', '-pix_fmt', 'yuv420p'],
    ['-movflags', '+faststart', target],
  )
  report(target)
  if (shape !== 'loop') return
  const gif = `${to}/capviz-loop.gif`
  const colours = 'split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none'
  await convert(['-i', target, '-vf', `fps=15,scale=640:-1:flags=lanczos,${colours}`, '-loop', '0', gif])
  report(gif)
}
const report = (file) => console.log(file, (statSync(file).size / 1e6).toFixed(1), 'MB')

// Single pictures: one view and one question on each, and the picture for the repository.
async function cards(b) {
  const page = await b.newPage()
  page.on('pageerror', (e) => {
    console.error(e.stack)
    process.exit(1)
  })
  await page.goto(site.url + 'film/cards.html')
  await page.waitForFunction('window.ready')
  for (const name of await page.evaluate('names')) {
    const github = name === 'github'
    await page.setViewportSize(github ? { width: 1280, height: 640 } : { width: 1200, height: 1500 })
    await page.goto(`${site.url}film/cards.html?card=${name}`)
    await page.waitForFunction('window.ready')
    await page.screenshot({ path: `${to}/${github ? 'github-social-preview' : 'card-' + name}.png` })
    console.log(name, await page.evaluate('document.body.innerText.trim().slice(0, 160)'))
  }
}

const b = await browser()
if (args.includes('cards')) await cards(b)
if (shapes.some((s) => s === 'square' || s === 'vertical') && !args.includes('--fast')) await tiles(b)
if (stills)
  for (const shape of shapes) {
    const page = await open(b, shape)
    for (const t of stills.split(',').map(Number)) {
      await page.evaluate((t) => seek(t), t)
      await page.screenshot({ path: `${work}/${shape}-${t}.jpg`, type: 'jpeg', quality: 90 })
    }
  }
await b.close()
if (!stills) for (const shape of shapes) await clip(shape)
site.close()
