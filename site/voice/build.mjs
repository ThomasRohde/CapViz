// Make the sound files of the voice from the recordings of ElevenLabs.
//
//   node site/voice/build.mjs --todo     the lines that have no recording yet, as JSON
//   node site/voice/build.mjs            site/voice/*.mp3 and voice.json
//   node site/voice/build.mjs --film     the voice in the film (needs .tmp/film/music.wav)
//
// A recording has the name <key>.mp3. The key comes from the speaker and the
// words, so a change in the text asks for a new recording, and an old one can
// never play with new words. The recordings are not in the repository:
// CAPVIZ_TAKES tells where they are.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { views as library } from '../../dist/capviz.js'
import { cast, film, story, tour, views } from './script.mjs'

const takes = process.env.CAPVIZ_TAKES ?? '.tmp/voice/takes'
const out = 'site/voice'
const RATE = 48000

export const keyOf = (who, text) =>
  who + '-' + createHash('sha256').update(`${who}\n${text}`).digest('hex').slice(0, 10)
const line = (who, text, more = {}) => ({ who, text, key: keyOf(who, text), ...more })

/** All parts: an id and its lines. The film is not a part, because its lines have fixed times. */
export const parts = [
  ...story.map(({ step, lines }) => ({ id: 'story/' + step, lines: lines.map((l) => line(...l)) })),
  ...Object.entries(tour).map(([id, text]) => ({ id: 'tour/' + id, lines: [line('narrator', text)] })),
  ...library
    .filter((v) => views[v.id])
    .map((v) => ({
      id: 'view/' + v.id,
      lines: [line(views[v.id][0], v.question), line('narrator', views[v.id][1])],
    })),
]
export const filmLines = film.map(([at, end, who, text, more]) => line(who, text, { at, end, ...more }))

const file = (key) => join(takes, key + '.mp3')
const ffmpeg = (args, options = {}) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 30, ...options })

/** A recording as mono samples at one loudness, without the silence around it. */
function take({ key }) {
  const raw = ffmpeg(['-i', file(key), '-ac', '1', '-ar', RATE, '-f', 'f32le', '-'])
  const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
  const step = RATE / 100
  const level = []
  for (let i = 0; i + step <= pcm.length; i += step) {
    let sum = 0
    for (let j = i; j < i + step; j++) sum += pcm[j] ** 2
    level.push(Math.sqrt(sum / step))
  }
  // Speech is each moment within 22 dB of the loudest one. The mean of these is the loudness.
  const peak = Math.max(...level)
  const loud = level.filter((v) => v > peak * 0.08)
  const gain = 0.1 / Math.sqrt(loud.reduce((a, v) => a + v * v, 0) / loud.length)
  // A breath after the last word is below this floor. The margins keep soft first and last letters.
  const floor = peak * 0.025
  const first = Math.max(0, level.findIndex((v) => v > floor) - 6)
  const last = Math.min(level.length, level.findLastIndex((v) => v > floor) + 9)
  const cut = pcm.slice(first * step, last * step)
  const fade = RATE * 0.012
  for (let i = 0; i < cut.length; i++) {
    const edge = Math.min(1, i / fade, (cut.length - i) / (fade * 4))
    // Round the highest peaks, so that they stay below the maximum.
    cut[i] = Math.tanh(cut[i] * gain * edge * 1.02) * 0.98
  }
  return { pcm: cut, level: level.slice(first, last), peak }
}

/** Long lines have more than one sentence. Each sentence is one caption, and it changes in a pause. */
function captions(text, { level, peak }, from) {
  const sentences = text.match(/[^.?!]+[.?!]+/g).map((s) => s.trim())
  const total = level.length / 100
  if (sentences.length === 1) return [{ text, from, to: from + total }]
  const pauses = []
  for (let i = 0, start = -1; i <= level.length; i++) {
    const quiet = i < level.length && level[i] < peak * 0.05
    if (quiet && start < 0) start = i
    if (!quiet && start >= 0) {
      if (i - start >= 12) pauses.push({ at: (start + i) / 200, length: i - start })
      start = -1
    }
  }
  const weight = (s) => s.length + 6
  const all = sentences.reduce((a, s) => a + weight(s), 0)
  const cuts = []
  let sum = 0
  for (const s of sentences.slice(0, -1)) {
    sum += weight(s)
    const guess = (sum / all) * total
    // The best pause is long and near the expected place.
    const near = pauses
      .filter((p) => Math.abs(p.at - guess) < 1.6 && p.at > (cuts.at(-1) ?? 0) + 0.4)
      .sort((a, b) => Math.abs(a.at - guess) - a.length / 40 - (Math.abs(b.at - guess) - b.length / 40))[0]
    cuts.push(near?.at ?? guess)
  }
  const times = [0, ...cuts, total]
  return sentences.map((s, i) => ({ text: s, from: from + times[i], to: from + times[i + 1] }))
}
const round = (v) => Math.round(v * 100) / 100
const f32 = (pcm) => Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)

function build() {
  const book = {}
  for (const name of readdirSync(out)) if (name.endsWith('.mp3')) rmSync(join(out, name))
  for (const { id, lines } of parts) {
    if (!lines.every((l) => existsSync(file(l.key)))) continue
    const pieces = []
    const said = []
    let at = 0.12
    let before = null
    for (const l of lines) {
      // A new speaker needs a moment. So does a new thought.
      if (before) at += before.who === l.who ? 0.5 : 0.42
      const t = take(l)
      pieces.push([at, t.pcm])
      captions(l.text, t, at).forEach((c, i) =>
        said.push({
          who: l.who,
          ...(l.who === 'narrator' ? {} : { name: cast[l.who].name + ':' }),
          text: c.text,
          from: round(c.from),
          to: round(c.to),
          ...(i === 0 && l.hold !== undefined ? { hold: l.hold } : {}),
          ...(i === 0 && l.still ? { still: true } : {}),
        }),
      )
      at += t.pcm.length / RATE
      before = l
    }
    const seconds = at + 0.35
    const mix = new Float32Array(Math.ceil(seconds * RATE))
    for (const [start, pcm] of pieces) mix.set(pcm, Math.round(start * RATE))
    const name = id.replace('/', '-') + '.mp3'
    ffmpeg(
      [
        ...['-f', 'f32le', '-ar', RATE, '-ac', '1', '-i', '-'],
        ...['-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k', join(out, name)],
      ],
      { input: f32(mix) },
    )
    book[id] = { file: name, seconds: round(seconds), lines: said }
  }
  writeFileSync(join(out, 'voice.json'), JSON.stringify(book, null, 1) + '\n')
  const seconds = Object.values(book).reduce((a, b) => a + b.seconds, 0)
  console.log(`${Object.keys(book).length} of ${parts.length} parts, ${Math.round(seconds)} seconds`)
}

// The film: the voice over the music ------------------------------------------------------------

const stamp = (t) => {
  const m = String(Math.floor(t / 60)).padStart(2, '0')
  return `${m}:${(t % 60).toFixed(3).padStart(6, '0')}`
}
// The captions also tell a deaf reader what the music does.
const sounds = [
  [0, 0.4, '[Harp, one note for each box]'],
  [7.7, 9.7, '[A soft beat]'],
  [25.8, 27.6, '[The beat stops. A heartbeat]'],
  [55.2, 62.2, '[Eight instruments play the notes on the screen, then a quick beat]'],
  [72, 75.4, '[All instruments]'],
  [79.2, 80.5, '[Last chord on harp and cello]'],
]
function mixFilm() {
  const missing = filmLines.filter((l) => !existsSync(file(l.key)))
  if (missing.length) throw Error('No recording for: ' + missing.map((l) => l.text).join(' | '))
  const raw = ffmpeg(['-i', '.tmp/film/music.wav', '-ac', '2', '-ar', RATE, '-f', 'f32le', '-'])
  const music = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))
  const frames = music.length / 2
  const voice = new Float32Array(frames)
  // 1 where somebody speaks. The music goes down a little before a line, and comes back after it.
  const talk = new Float32Array(Math.ceil((frames / RATE) * 100) + 1)
  const cues = [...sounds.map(([from, to, text]) => ({ from, to, text }))]
  let late = 0
  for (const l of filmLines) {
    const t = take(l)
    const seconds = t.pcm.length / RATE
    if (l.at + seconds > l.end) {
      late++
      console.log(`Too long by ${(l.at + seconds - l.end).toFixed(2)} s: ${l.text}`)
    }
    const start = Math.round(l.at * RATE)
    for (let i = 0; i < t.pcm.length && start + i < frames; i++) voice[start + i] += t.pcm[i]
    for (let i = Math.floor((l.at - 0.25) * 100); i < (l.at + seconds + 0.15) * 100; i++)
      if (i >= 0) talk[i] = 1
    for (const c of captions(l.text, t, l.at))
      cues.push({ ...c, text: l.who === 'narrator' ? c.text : `<v ${cast[l.who].name}>${c.text}` })
  }
  // Short gaps between two lines stay quiet, so that the music does not jump up and down.
  for (let i = 1, end = -1; i < talk.length; i++) {
    if (talk[i - 1] && !talk[i]) end = i
    if (talk[i] && !talk[i - 1] && end >= 0 && i - end < 90) talk.fill(1, end, i)
  }
  // Below the voice, the music is 11 dB softer than the voice, also where it plays loud.
  const VOICE = 1.6
  const under = 0.1 * VOICE * 10 ** (-11 / 20)
  const WINDOW = 0.4 * RATE
  const loud = new Float32Array(talk.length)
  for (let k = 0; k < talk.length; k++) {
    const from = Math.max(0, Math.round((k / 100) * RATE - WINDOW / 2))
    const to = Math.min(frames, from + WINDOW)
    let sum = 0
    for (let i = from; i < to; i++) sum += (music[2 * i] ** 2 + music[2 * i + 1] ** 2) / 2
    loud[k] = Math.sqrt(sum / Math.max(1, to - from))
  }
  let g = 1
  const mix = new Float32Array(frames * 2)
  for (let i = 0; i < frames; i++) {
    const k = Math.floor((i / RATE) * 100)
    const to = talk[k] ? Math.min(0.5, under / Math.max(loud[k], 1e-4)) : 1
    g += (to - g) * (to < g ? 1 / (0.06 * RATE) : 1 / (0.45 * RATE))
    for (const c of [0, 1]) mix[2 * i + c] = music[2 * i + c] * g + voice[i] * VOICE
  }
  // One gain for the full film, so that nothing pumps. A limiter catches the last peaks.
  const pcm = ['-f', 'f32le', '-ar', RATE, '-ac', '2', '-i', '-']
  const report = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-nostats', ...pcm, '-af', 'ebur128', '-f', 'null', '-'],
    {
      input: f32(mix),
    },
  ).stderr.toString()
  const now = Number(report.match(/I:\s+(-[\d.]+) LUFS(?![\s\S]*I:\s)/)[1])
  const after = `volume=${(-15 - now).toFixed(2)}dB,alimiter=limit=0.8:level=false`
  ffmpeg([...pcm, '-af', after, '-ar', RATE, '.tmp/film/spoken.wav'], { input: f32(mix) })
  cues.sort((a, b) => a.from - b.from)
  // There is no time to read a very short caption, so it goes above the next one.
  cues.forEach((c, i) => {
    if (c.to - c.from >= 1 || c.text[0] !== '[') return
    cues[i + 1].from = c.from
    cues[i + 1].text = c.text + '\n' + cues[i + 1].text
    cues[i] = null
  })
  const shown = cues.filter(Boolean)
  writeFileSync(
    'site/media/capviz-film.vtt',
    'WEBVTT\n' +
      shown
        .map((c, i) => {
          // A caption stays a moment longer, so that there is time to read it.
          const to = Math.min(c.to + 0.35, shown[i + 1]?.from ?? 86.4)
          return `\n${stamp(c.from)} --> ${stamp(to)}\n${c.text}\n`
        })
        .join(''),
  )
  // The pictures stay as they are. Only the sound is new.
  ffmpeg([
    ...['-i', 'site/media/capviz-film.mp4', '-i', '.tmp/film/spoken.wav', '-map', '0:v', '-map', '1:a'],
    ...['-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest'],
    '.tmp/film/spoken.mp4',
  ])
  writeFileSync('site/media/capviz-film.mp4', readFileSync('.tmp/film/spoken.mp4'))
  console.log(late ? `${late} lines are too long` : 'The voice is in the film')
}

if (process.argv[1]?.endsWith('build.mjs')) {
  mkdirSync(takes, { recursive: true })
  if (process.argv.includes('--todo')) {
    const all = [...filmLines, ...parts.flatMap((p) => p.lines)]
    const todo = [...new Map(all.map((l) => [l.key, l])).values()].filter((l) => !existsSync(file(l.key)))
    console.log(JSON.stringify(todo.map(({ key, who, text }) => ({ key, who, text }))))
    console.error(`${todo.length} lines, ${todo.reduce((a, l) => a + l.text.length, 0)} characters`)
  } else if (process.argv.includes('--film')) mixFilm()
  else build()
}
