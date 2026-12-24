// Make the film: node site/film/render.mjs [--stills 1,12.5,30] [--sound] [--fps 60]
// Make the pictures for links and for the film: node site/film/render.mjs --cover
// Run `npm run build:pages` first. The frames come from the real library.
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { cpus } from 'node:os'
import { browser } from '../../tools/browser.mjs'
import { serve } from './serve.mjs'

const option = (name) => {
  const i = process.argv.indexOf('--' + name)
  return i < 0 ? undefined : (process.argv[i + 1] ?? '')
}
const out = '.tmp/film'
// All views are in their place, and the lights are not on yet.
const POSTER = 74.35
const fps = Number(option('fps') ?? 60)
const stills = option('stills')
// --picture and --sound make one half, and --join only puts the halves of the last time together.
const only = ['sound', 'picture', 'join'].find((part) => process.argv.includes('--' + part))
mkdirSync(out + '/tiles', { recursive: true })
const site = await serve()

async function ffmpeg(args) {
  const run = spawn('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] })
  return { stdin: run.stdin, done: once(run, 'close').then(([code]) => code && process.exit(code)) }
}

// The last scene shows all views together, from one still picture of each.
async function tiles() {
  const b = await browser()
  const page = await b.newPage()
  await page.goto(site.url + 'film/tiles.html')
  await page.waitForFunction('window.ready')
  await page.setViewportSize(await page.evaluate('size'))
  const lights = {}
  for (const id of await page.evaluate('ids')) {
    lights[id] = await page.evaluate((id) => show(id), id)
    await page.screenshot({ path: `${out}/tiles/${id}.png` })
  }
  writeFileSync(out + '/tiles/lights.json', JSON.stringify(lights))
  await b.close()
}

async function film(b) {
  const page = await b.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => {
    console.error(e.stack)
    process.exit(1)
  })
  await page.goto(site.url + 'film/film.html')
  await page.waitForFunction('window.ready', null, { timeout: 60000 })
  return page
}

async function sound() {
  const b = await browser()
  const page = await film(b)
  writeFileSync(out + '/music.f32', Buffer.from(await page.evaluate('sound()'), 'base64'))
  await b.close()
  const run = await ffmpeg([
    ...['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', out + '/music.f32'],
    ...['-af', 'loudnorm=I=-15:TP=-1.2:LRA=11', '-ar', '48000', out + '/music.wav'],
  ])
  run.stdin.end()
  await run.done
}

async function pictures() {
  const workers = Math.max(1, cpus().length - 1)
  const length = await (async () => (await import('./cues.js')).LENGTH)()
  const frames = Math.round(length * fps)
  const part = Math.ceil(frames / workers)
  await Promise.all(
    Array.from({ length: workers }, async (_, w) => {
      const b = await browser()
      const page = await film(b)
      const run = await ffmpeg([
        ...['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-'],
        ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p'],
        ...['-vf', 'scale=in_range=pc:out_range=tv', '-color_range', 'tv', `${out}/part${w}.mp4`],
      ])
      for (let i = w * part; i < Math.min(frames, (w + 1) * part); i++) {
        await page.evaluate((t) => seek(t), i / fps)
        const jpeg = await page.screenshot({ type: 'jpeg', quality: 94 })
        if (!run.stdin.write(jpeg)) await once(run.stdin, 'drain')
        if (i % 300 === 0) console.log('frame', i, 'of', frames)
      }
      run.stdin.end()
      await run.done
      await b.close()
    }),
  )
  writeFileSync(
    out + '/parts.txt',
    Array.from({ length: workers }, (_, w) => `file part${w}.mp4\n`).join(''),
  )
}

// The picture that other sites show with a link, and the picture on the film before it starts.
async function cover() {
  const b = await browser()
  const page = await b.newPage({ viewport: { width: 1200, height: 630 } })
  await page.goto(site.url + 'film/cover.html')
  await page.waitForFunction('window.ready')
  await page.screenshot({ path: 'site/preview.png' })
  const frame = await film(b)
  await frame.evaluate((t) => seek(t), POSTER)
  await frame.screenshot({ path: 'site/media/capviz-film.jpg', type: 'jpeg', quality: 82 })
  await b.close()
}

if (process.argv.includes('--cover')) await cover()
else if (stills !== undefined) {
  if (!process.argv.includes('--fast')) await tiles()
  const b = await browser()
  const page = await film(b)
  for (const t of stills.split(',').map(Number)) {
    const start = performance.now()
    await page.evaluate((t) => seek(t), t)
    await page.screenshot({ path: `${out}/still-${t}.jpg`, type: 'jpeg', quality: 88 })
    console.log(t, Math.round(performance.now() - start) + ' ms')
  }
  await b.close()
} else {
  if (only !== 'join' && only !== 'sound') await tiles()
  // The music needs one core, and the pictures use the others.
  await Promise.all([(!only || only === 'sound') && sound(), (!only || only === 'picture') && pictures()])
  if (existsSync(out + '/music.wav') && existsSync(out + '/parts.txt')) {
    // All pictures fly at the same time, and nobody sees a sharp edge in such a second. So the
    // wall gets fewer bits, or it takes a third of the file.
    const { cues } = await import('./cues.js')
    const wall = [cues.wall.at, cues.wall.at + cues.wall.words].map((t) => Math.round(t * fps))
    const run = await ffmpeg([
      ...['-f', 'concat', '-i', out + '/parts.txt', '-i', out + '/music.wav'],
      ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-profile:v', 'high', '-pix_fmt', 'yuv420p'],
      ...['-x264-params', `zones=${wall.join()},b=0.5`],
      ...['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', out + '/film.mp4'],
    ])
    run.stdin.end()
    await run.done
    copyFileSync(out + '/film.mp4', 'site/media/capviz-film.mp4')
    rmSync(out + '/music.f32', { force: true })
    console.log('Film:', (readFileSync('site/media/capviz-film.mp4').length / 1e6).toFixed(1), 'MB')
  }
}
site.close()
