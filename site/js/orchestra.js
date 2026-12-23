// A small orchestra for capability models. Each domain plays one instrument.
// The page plays it live, and the film renders the same code offline, so the
// Score view and the soundtrack come from one source.

const midi = (n) => 440 * 2 ** ((n - 69) / 12)

// Seven stages of a home purchase, one chord each. Every note of a stage
// takes its pitch from the chord, so any model sounds in tune.
export const chords = [
  [5, 9, 12, 16, 19], // F major 9
  [2, 5, 9, 12, 16], // D minor 9
  [10, 14, 17, 21, 24], // B flat major 9
  [7, 10, 14, 17, 21], // G minor 9
  [0, 5, 7, 10, 14], // C 9 suspended
  [10, 14, 17, 21, 24], // B flat major 9
  [5, 9, 12, 16, 19], // F major 9
]

// The lowest octave of each instrument, in the order of the domains.
export const parts = [
  { name: 'electric piano', play: 'keys', octave: 60 },
  { name: 'marimba', play: 'marimba', octave: 60 },
  { name: 'harp', play: 'harp', octave: 60 },
  { name: 'bass', play: 'bass', octave: 36 },
  { name: 'cello', play: 'cello', octave: 48 },
  { name: 'vibraphone', play: 'vibes', octave: 72 },
  { name: 'pulse', play: 'pulse', octave: 60 },
  { name: 'drum', play: 'drum', octave: 36 },
]

function noise(ctx, seconds, shape) {
  const buffer = ctx.createBuffer(2, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate)
  let seed = 7
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 16807) % 2147483647
      data[i] = (seed / 1073741823.5 - 1) * shape(i / ctx.sampleRate)
    }
  }
  return buffer
}

export class Orchestra {
  constructor(ctx, { level = 0.9 } = {}) {
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.gain.value = level
    const glue = ctx.createDynamicsCompressor()
    glue.threshold.value = -16
    glue.ratio.value = 3
    glue.attack.value = 0.008
    glue.release.value = 0.22
    this.out.connect(glue).connect(ctx.destination)

    // A hall made from decaying noise. The first 18 ms stay dry.
    const hall = ctx.createConvolver()
    hall.buffer = noise(ctx, 3.2, (t) =>
      t < 0.018 ? 0 : Math.exp(-t * 2.1) * (1 - Math.exp(-(t - 0.018) * 60)),
    )
    const damp = ctx.createBiquadFilter()
    damp.type = 'lowpass'
    damp.frequency.value = 3600
    const clear = ctx.createBiquadFilter()
    clear.type = 'highpass'
    clear.frequency.value = 180
    const wet = ctx.createGain()
    wet.gain.value = 0.36
    this.hall = ctx.createGain()
    this.hall.connect(clear).connect(damp).connect(hall).connect(wet).connect(this.out)
    this.strings = new Map()
    this.hiss = noise(ctx, 1, () => 1)
  }

  // One voice: an envelope, a place in the room and an amount of hall.
  #voice(pan, send) {
    const { ctx } = this
    const gain = ctx.createGain()
    gain.gain.value = 0
    const place = ctx.createStereoPanner()
    place.pan.value = pan
    const amount = ctx.createGain()
    amount.gain.value = send
    gain.connect(place)
    place.connect(this.out)
    place.connect(amount).connect(this.hall)
    return gain
  }
  #tone(type, f, t, end, to, level = 1, detune = 0) {
    const o = this.ctx.createOscillator()
    o.type = type
    o.frequency.value = f
    o.detune.value = detune
    if (level === 1) o.connect(to)
    else {
      const g = this.ctx.createGain()
      g.gain.value = level
      o.connect(g).connect(to)
    }
    o.start(t)
    o.stop(end)
    return o
  }
  #decay(param, t, peak, seconds, attack = 0.004) {
    param.setValueAtTime(0, t)
    param.linearRampToValueAtTime(peak, t + attack)
    param.setTargetAtTime(0, t + attack, seconds / 4)
  }

  keys(t, n, len, v = 1, pan = -0.35) {
    const f = midi(n)
    const end = t + len + 1.6
    const out = this.#voice(pan, 0.4)
    out.gain.setValueAtTime(0, t)
    out.gain.linearRampToValueAtTime(0.15 * v, t + 0.006)
    out.gain.setTargetAtTime(0.06 * v, t + 0.01, 0.5)
    out.gain.setTargetAtTime(0, t + len, 0.18)
    const body = this.#tone('sine', f, t, end, out)
    const index = this.ctx.createGain()
    index.gain.setValueAtTime(f * 1.5 * v, t)
    index.gain.setTargetAtTime(f * 0.12, t, 0.28)
    index.connect(body.frequency)
    this.#tone('sine', f, t, end, index)
    const tine = this.ctx.createGain()
    this.#decay(tine.gain, t, 0.12, 0.25, 0.002)
    tine.connect(out)
    this.#tone('sine', f * 7, t, t + 0.6, tine)
  }

  marimba(t, n, len, v = 1, pan = 0.4) {
    const f = midi(n)
    const out = this.#voice(pan, 0.3)
    this.#decay(out.gain, t, 0.24 * v, 0.7, 0.003)
    this.#tone('sine', f, t, t + 1.6, out)
    const bar = this.ctx.createGain()
    this.#decay(bar.gain, t, 0.35, 0.16, 0.002)
    bar.connect(out)
    this.#tone('sine', f * 3.94, t, t + 0.5, bar)
  }

  // A plucked string: noise that goes round a short loop and loses its edge.
  harp(t, n, len, v = 1, pan = 0.15) {
    const { ctx } = this
    if (!this.strings.has(n)) {
      const rate = ctx.sampleRate
      const period = rate / midi(n)
      const whole = Math.floor(period - 0.5)
      const part = period - 0.5 - whole
      const buffer = ctx.createBuffer(1, Math.ceil(rate * 2.6), rate)
      const d = buffer.getChannelData(0)
      let seed = 1000 + n
      let last = 0
      for (let i = 0; i <= whole; i++) {
        seed = (seed * 16807) % 2147483647
        last = last * 0.55 + (seed / 1073741823.5 - 1) * 0.45
        d[i] = last
      }
      for (let i = whole + 2; i < d.length; i++) {
        const a = d[i - whole] * (1 - part) + d[i - whole - 1] * part
        const b = d[i - whole - 1] * (1 - part) + (d[i - whole - 2] ?? 0) * part
        d[i] += 0.4985 * (a + b)
      }
      this.strings.set(n, buffer)
    }
    const out = this.#voice(pan, 0.5)
    out.gain.setValueAtTime(0.62 * v, t)
    out.gain.setTargetAtTime(0, t + Math.min(1.9, Math.max(0.5, len)), 0.16)
    const string = ctx.createBufferSource()
    string.buffer = this.strings.get(n)
    string.connect(out)
    string.start(t)
    string.stop(t + 2.6)
  }

  bass(t, n, len, v = 1, pan = 0) {
    const f = midi(n)
    const out = this.#voice(pan, 0.05)
    out.gain.setValueAtTime(0, t)
    out.gain.linearRampToValueAtTime(0.23 * v, t + 0.012)
    out.gain.setTargetAtTime(0.13 * v, t + 0.02, 0.18)
    out.gain.setTargetAtTime(0, t + len * 0.86, 0.06)
    const soft = this.ctx.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.setValueAtTime(900, t)
    soft.frequency.setTargetAtTime(260, t, 0.14)
    soft.connect(out)
    this.#tone('triangle', f, t, t + len + 0.6, soft)
    this.#tone('sine', f, t, t + len + 0.6, soft, 0.7)
    this.#tone('sawtooth', f * 2, t, t + len + 0.6, soft, 0.12)
  }

  cello(t, n, len, v = 1, pan = -0.15) {
    const f = midi(n)
    const end = t + len + 1.4
    const out = this.#voice(pan, 0.5)
    const rise = Math.min(0.42, len * 0.35)
    out.gain.setValueAtTime(0, t)
    out.gain.linearRampToValueAtTime(0.085 * v, t + rise)
    out.gain.setTargetAtTime(0, t + len, 0.28)
    const wood = this.ctx.createBiquadFilter()
    wood.type = 'lowpass'
    wood.Q.value = 0.8
    wood.frequency.setValueAtTime(420, t)
    wood.frequency.linearRampToValueAtTime(1350, t + rise * 1.6)
    wood.frequency.setTargetAtTime(500, t + len, 0.3)
    wood.connect(out)
    const vibrato = this.ctx.createGain()
    vibrato.gain.setValueAtTime(0, t)
    vibrato.gain.linearRampToValueAtTime(f * 0.0045, t + rise + 0.35)
    this.#tone('sine', 5.1, t, end, vibrato)
    for (const cents of [-7, 0, 6])
      vibrato.connect(this.#tone('sawtooth', f, t, end, wood, 0.6, cents).frequency)
  }

  vibes(t, n, len, v = 1, pan = 0.5) {
    const f = midi(n)
    const out = this.#voice(pan, 0.7)
    this.#decay(out.gain, t, 0.12 * v, 2.6, 0.004)
    const fan = this.ctx.createGain()
    fan.gain.value = 0.8
    const depth = this.ctx.createGain()
    depth.gain.value = 0.2
    this.#tone('sine', 4.4, t, t + 4, depth)
    depth.connect(fan.gain)
    fan.connect(out)
    this.#tone('sine', f, t, t + 4, fan)
    const ring = this.ctx.createGain()
    this.#decay(ring.gain, t, 0.3, 0.5, 0.003)
    ring.connect(fan)
    this.#tone('sine', f * 4, t, t + 1.5, ring)
  }

  pulse(t, n, len, v = 1, pan = -0.5) {
    const f = midi(n)
    const out = this.#voice(pan, 0.28)
    this.#decay(out.gain, t, 0.075 * v, 0.34, 0.003)
    const edge = this.ctx.createBiquadFilter()
    edge.type = 'lowpass'
    edge.Q.value = 4
    edge.frequency.setValueAtTime(2600, t)
    edge.frequency.setTargetAtTime(500, t, 0.07)
    edge.connect(out)
    this.#tone('square', f, t, t + 0.6, edge)
    this.#tone('sawtooth', f, t, t + 0.6, edge, 0.5, 9)
  }

  drum(t, n = 36, len, v = 1, pan = 0) {
    const f = midi(n)
    const out = this.#voice(pan, 0.35)
    this.#decay(out.gain, t, 0.5 * v, 0.5, 0.002)
    const skin = this.#tone('sine', f, t, t + 1, out)
    skin.frequency.setValueAtTime(f * 2.4, t)
    skin.frequency.setTargetAtTime(f, t, 0.03)
  }

  shaker(t, v = 1, pan = 0.25) {
    const out = this.#voice(pan, 0.12)
    this.#decay(out.gain, t, 0.05 * v, 0.07, 0.006)
    const grain = this.ctx.createBufferSource()
    grain.buffer = this.hiss
    const high = this.ctx.createBiquadFilter()
    high.type = 'highpass'
    high.frequency.value = 6500
    grain.connect(high).connect(out)
    grain.start(t, (t * 3.7) % 0.8, 0.15)
  }

  // The customer: one voice that slides from note to note.
  voice(points, v = 1, pan = 0.05) {
    const t = points[0][0]
    const end = points.at(-1)[0]
    const out = this.#voice(pan, 0.8)
    out.gain.setValueAtTime(0, t)
    out.gain.linearRampToValueAtTime(0.075 * v, t + 0.8)
    out.gain.setValueAtTime(0.075 * v, Math.max(t + 0.8, end - 0.9))
    out.gain.linearRampToValueAtTime(0, end + 0.6)
    const throat = this.ctx.createBiquadFilter()
    throat.type = 'lowpass'
    throat.frequency.value = 2100
    throat.connect(out)
    const a = this.#tone('triangle', midi(points[0][1]), t, end + 0.8, throat)
    const b = this.#tone('sine', midi(points[0][1]), t, end + 0.8, throat, 0.6, 4)
    const vibrato = this.ctx.createGain()
    vibrato.gain.value = 3.2
    this.#tone('sine', 5.4, t, end + 0.8, vibrato)
    for (const o of [a, b]) {
      vibrato.connect(o.frequency)
      for (const [at, n] of points) o.frequency.setTargetAtTime(midi(n), at, 0.055)
    }
  }

  // Air that swells before a change, or falls after one.
  swell(t, len, v = 1, up = true) {
    const out = this.#voice(0, 0.6)
    const band = this.ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 0.9
    band.frequency.setValueAtTime(up ? 260 : 2600, t)
    band.frequency.exponentialRampToValueAtTime(up ? 3400 : 180, t + len)
    out.gain.setValueAtTime(0.0001, t)
    if (up) out.gain.exponentialRampToValueAtTime(0.13 * v, t + len * 0.96)
    else out.gain.exponentialRampToValueAtTime(0.13 * v, t + 0.03)
    out.gain.setTargetAtTime(0, t + (up ? len * 0.97 : 0.04), up ? 0.04 : len / 4)
    const air = this.ctx.createBufferSource()
    air.buffer = this.hiss
    air.loop = true
    air.connect(band).connect(out)
    air.start(t)
    air.stop(t + len + 1.5)
  }

  // The floor drops: used when a capability stops.
  drop(t, v = 1) {
    const out = this.#voice(0, 0.5)
    this.#decay(out.gain, t, 0.75 * v, 3.2, 0.004)
    const low = this.#tone('sine', 40, t, t + 4, out)
    low.frequency.setValueAtTime(150, t)
    low.frequency.exponentialRampToValueAtTime(36, t + 0.7)
    this.swell(t, 1.8, 1.5 * v, false)
  }
}

// A list of notes in the order that you write them. The orchestra gets each
// note a moment before it sounds, because thousands of waiting notes are slow.
const voices = [
  'keys',
  'marimba',
  'harp',
  'bass',
  'cello',
  'vibes',
  'pulse',
  'drum',
  'shaker',
  'voice',
  'swell',
  'drop',
]
export class Part {
  notes = []
  constructor() {
    for (const name of voices)
      this[name] = (...args) => this.notes.push([name === 'voice' ? args[0][0][0] : args[0], name, args])
  }
  #flush(band, until) {
    while (this.notes.length && this.notes[0][0] < until) {
      const [, name, args] = this.notes.shift()
      band[name](...args)
    }
  }
  // Play now. The return value stops the music.
  play(band) {
    this.notes.sort((a, b) => a[0] - b[0])
    const next = () => this.#flush(band, band.ctx.currentTime + 0.7)
    next()
    const timer = setInterval(next, 150)
    return () => clearInterval(timer)
  }
  // Render all notes of an offline context.
  async render(band) {
    this.notes.sort((a, b) => a[0] - b[0])
    const { ctx } = band
    const seconds = ctx.length / ctx.sampleRate
    this.#flush(band, 0.6)
    for (let t = 0.5; t < seconds; t += 0.5)
      ctx.suspend(t).then(() => {
        this.#flush(band, t + 0.6)
        ctx.resume()
      })
    return ctx.startRendering()
  }
}

// notes: { domain, index, start, length } with time in weeks.
// stages: [{ start, end }]. mood: [[week, 0..1]].
// Returns the seconds between two weeks.
export function perform(band, { notes, stages, mood = [], end }, t0, week = 0.72) {
  const at = (w) => t0 + w * week
  const chordAt = (w) => {
    const i = stages.findIndex((s) => w >= s.start - 1e-6 && w < s.end - 1e-6)
    return chords[(i < 0 ? stages.length - 1 : i) % chords.length]
  }
  const snap = (w) => Math.round(w * 2) / 2
  const pitch = (part, w, k) => {
    const chord = chordAt(w)
    return parts[part].octave + chord[((k % chord.length) + chord.length) % chord.length]
  }
  for (const note of notes) {
    const a = snap(note.start)
    const len = Math.max(1, snap(note.length))
    const p = note.domain % parts.length
    const k = note.index
    if (p === 0)
      for (let w = 0; w < len; w += 2)
        band.keys(at(a + w), pitch(p, a + w, k + w / 2), week * Math.min(2, len - w), w ? 0.7 : 1)
    if (p === 1)
      for (let w = 0; w < len; w += 0.5)
        if (w % 2 !== 1.5) band.marimba(at(a + w), pitch(p, a + w, k + w * 2), week / 2, w ? 0.55 : 0.95)
    if (p === 2)
      for (let w = 0; w < len; w += 0.5)
        band.harp(at(a + w), pitch(p, a + w, k + w * 2), week * 1.4, w ? 0.5 : 1, 0.2 - (k % 3) * 0.2)
    if (p === 3)
      for (let w = 0; w < len; w++)
        band.bass(at(a + w), parts[p].octave + (chordAt(a + w)[0] % 12), week * 0.95, w ? 0.8 : 1)
    if (p === 4)
      for (let w = 0; w < len; w += 1.5)
        band.cello(at(a + w), pitch(p, a + w, k), week * Math.min(1.7, len - w + 0.2), 0.9)
    if (p === 5)
      for (let w = 0; w < len; w += 1) band.vibes(at(a + w), pitch(p, a + w, k + w), week, w ? 0.6 : 1)
    if (p === 6)
      for (let w = 0; w < len; w += 0.25)
        band.pulse(at(a + w), pitch(p, a + w, k + w * 4), week / 4, w % 1 ? 0.6 : 0.95)
    if (p === 7)
      for (let w = 0; w < len; w += 1) band.drum(at(a + w), 41 - (k % 2) * 3, week, w ? 0.5 : 0.8)
  }
  for (let w = 0; w < end; w += 0.5) band.shaker(at(w), w % 1 ? 1 : 0.55)
  if (mood.length > 1) {
    const line = []
    for (let w = 0; w < end; w++) {
      const i = Math.max(
        1,
        mood.findIndex(([x]) => x > w),
      )
      const [x0, y0] = mood[i - 1]
      const [x1, y1] = mood[i]
      const level = y0 + (y1 - y0) * ((w - x0) / (x1 - x0))
      const chord = chordAt(w)
      const range = [...chord, ...chord.map((n) => n + 12)].filter((n) => n <= 26).sort((a, b) => a - b)
      line.push([at(w), 60 + range[Math.round(level * (range.length - 1))]])
    }
    line.push([at(end), 60 + chords.at(-1)[2]])
    band.voice(line, 0.9)
  }
  return week
}
