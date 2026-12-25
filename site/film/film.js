// The film is a page with a clock. seek(t) draws the picture at t seconds, and
// never depends on the frame before it. So the frames can be made in any order.
import { between, css, ease, fit, mix, read, rgba } from '../js/stage.js'
import { kit } from '../js/kit.js'
import { cues, LENGTH, spare } from './cues.js'
import { soundtrack } from './soundtrack.js'
import { flight, flown, grid, inWords, mixed, tone } from './wall.js'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const out = (t) => 1 - (1 - clamp(t)) ** 4
const $ = (s) => document.querySelector(s)
const ctx = $('canvas').getContext('2d')
const c = cues
// The library decides which views there are. A quick scene without its view shows a different one.
const free = spare.filter((id) => kit.view(id))
for (const scene of c.montage.views) if (!kit.view(scene.view)) scene.view = free.shift()
const side = { x: 800, y: 60, w: 1060, h: 960 }
const wide = { x: 770, y: 110, w: 1120, h: 860 }

// Times inside a scene.
const WEEK = 168
const shockAt = (h) => 0.7 + (Math.log(Math.max(1, h)) / Math.log(WEEK)) * 7.6
const shockHours = (t) => (t < 0.7 ? 0 : WEEK ** clamp((t - 0.7) / 7.6))
const fogMonths = (t) => clamp((t - 1.9) / 4.2) * 12
const seaLevel = (t) => clamp((t - 1.8) / 4.6) * 62

const scenes = [
  { view: 'map', at: c.map.at, dur: 0 },
  { view: 'territory', at: c.territory.at, dur: 1.9 },
  { view: 'iris', at: c.iris.at, dur: 2.1 },
  { view: 'shockwave', at: c.shock.at, dur: 1.7, params: (t) => kit.shock(shockHours(t - c.shock.stop)) },
  { view: 'fog', at: c.fog.at, dur: 1.7, params: (t) => kit.fog(Math.round(fogMonths(t) * 4) / 4) },
  { view: 'sealevel', at: c.sea.at, dur: 1.7, params: (t) => kit.sea(Math.round(seaLevel(t))) },
  { view: 'score', at: c.score.at, dur: 1.1 },
  ...c.montage.views.map(({ view, at }, i) => ({
    view,
    at: c.montage.at + at - 0.12,
    dur: i < 5 ? 0.55 : 0.34,
    quick: true,
  })),
]
const color = (id) => kit.color(id)

const size = { width: 1160, height: Math.round((1160 * side.h) / side.w) }
scenes.forEach((plan, i) => {
  const host = document.createElement('div')
  $('#layers').append(host)
  const drawn = kit.make(
    host,
    plan.view,
    plan.params?.(0).params ?? {},
    plan.view === 'score' ? kit.scoreSize : size,
  )
  // A view with a sky or a sea behind it goes soft at its edges, so that it has no frame.
  if (['iceberg', 'autumn', 'constellations', 'eyes'].includes(plan.view)) host.className = 'soft'
  scenes[i] = Object.assign(drawn, plan, { host })
  place(scenes[i])
})
function place(s, outlines = true) {
  s.place = fit(s.box, s.view === 'score' ? wide : side)
  const { style } = s.svg
  style.left = s.place.x + s.box.x * s.place.s + 'px'
  style.top = s.place.y + s.box.y * s.place.s + 'px'
  style.width = s.box.width * s.place.s + 'px'
  style.height = s.box.height * s.place.s + 'px'
  if (outlines) s.marks = read(s.svg, color, s.colors)
}

// Words. Each line rises out of its own edge.
const say = []
function words(from, to, lines, { small, count } = {}) {
  const el = document.createElement('div')
  el.className = 'say'
  const h = document.createElement('div')
  for (const l of lines) {
    const span = document.createElement('span')
    const i = document.createElement('i')
    i.textContent = l
    span.append(i)
    h.append(span)
  }
  el.append(h)
  if (count) {
    const row = document.createElement('div')
    row.className = 'count'
    row.append(document.createElement('b'), document.createElement('u'))
    el.append(row)
  }
  if (small) {
    const s = document.createElement('small')
    s.textContent = small
    el.append(s)
  }
  $('#type').append(el)
  say.push({ el, from, to, count })
}
const f = kit.facts
words(0.15, 5.1, ['This is', 'a bank.'], {
  small: `${f.capabilities} capabilities, in ${f.groups} groups and ${f.domains} domains.`,
})
words(5.3, 9.5, ['Now ask', 'it a', 'question.'])
words(c.territory.at + 0.2, c.iris.at - 0.1, ['Where', 'does the', 'money go?'], {
  small: `€${Math.round(f.techSpend)} million of €${Math.round(f.spend)} million goes to technology and data.`,
})
words(c.iris.at + 0.2, c.shock.at - 0.1, ['How far', 'are we from', 'the target?'], {
  small: `The mean is ${f.now.toFixed(1)}. The target is ${f.target.toFixed(1)}.`,
})
words(c.shock.at + c.shock.stop, c.fog.at - 0.1, ['Payments', 'stop. Who', 'feels it?'], {
  count: (t) => {
    const h = shockHours(t - c.shock.at - c.shock.stop)
    const n = kit.shock(h).count
    const many = (x, unit) => `in ${x} ${unit}${x === 1 ? '' : 's'}`
    const time =
      h < 1
        ? 'now'
        : h < 24
          ? many(Math.floor(h), 'hour')
          : h < WEEK
            ? many(Math.floor(h / 24), 'day')
            : 'in one week'
    return [n, (n === 1 ? 'capability feels it ' : 'capabilities feel it ') + time]
  },
})
words(c.fog.at + 0.2, c.sea.at - 0.1, ['Which', 'scores can', 'we trust?'], {
  count: (t) => {
    const m = fogMonths(t - c.fog.at)
    return [
      kit.fog(Math.round(m * 4) / 4).count,
      m < 1
        ? 'scores are still good today'
        : `scores are still good after ${Math.floor(m)} ${m < 2 ? 'month' : 'months'}`,
    ]
  },
})
words(c.sea.at + 0.2, c.score.at - 0.1, ['What still', 'sets us', 'apart?'], {
  count: (t) => [kit.sea(Math.round(seaLevel(t - c.sea.at))).count, 'capabilities stay above the market'],
})
words(c.score.at + 0.1, c.montage.at - 0.1, ['Who plays,', 'and when?'], {
  small: 'One customer buys a home. Eight domains play. You hear the model.',
})
c.montage.views.forEach(({ view, at }, i) => {
  const next = c.montage.views[i + 1]?.at ?? 12
  const lines = []
  for (const word of kit.view(view).title.split(' ')) {
    const longer = [lines.at(-1), word].filter(Boolean).join(' ')
    if (lines.length && longer.length < 11) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  words(c.montage.at + at - 0.1, c.montage.at + next - 0.1, lines)
})

// The wall: all views, as still pictures that render.mjs made before.
const plan = grid(kit.views.length, 1920, 1080)
const lights = await (await fetch('tiles/lights.json')).json()
const pictures = await Promise.all(
  kit.views.map(async (v) => {
    const img = new Image()
    img.src = `tiles/${v.id}.png`
    await img.decode()
    return { id: v.id, img, light: lights[v.id] }
  }),
)
// The camera starts at the last quick view, near the middle of the wall.
const middle = plan.cells.reduce((best, a, i) => {
  const far = (p) => Math.hypot(p.x + plan.w / 2 - 840, p.y + plan.h / 2 - 450)
  return far(a) < far(plan.cells[best]) ? i : best
}, 0)
const first = pictures.findIndex((p) => p.id === c.montage.views.at(-1).view)
const wall = mixed(
  pictures.map((p) => tone(p.img)),
  plan.cells,
  plan,
  first,
  middle,
).map((i, cell) => ({ ...pictures[i], cell: plan.cells[cell] }))
for (const { img } of wall) {
  Object.assign(img.style, { width: plan.w + 0.6 + 'px', height: plan.h + 0.6 + 'px' })
  $('#wall').append(img)
}
const eye = wall[middle].cell
// At the first moment, the picture is where the last quick view was, and it fills the height.
const start = {
  w: (1080 / plan.h) * plan.w * 1.04,
  x: 1330 - ((1080 / plan.h) * plan.w * 1.04) / 2,
  y: -22,
}

// The last cells hold the mark, much smaller. The film ends inside it.
const CLOSE = 4.2
const home = document.createElement('div')
home.className = 'home'
home.innerHTML = $('#end').innerHTML
const mark = { x: plan.mark.x + plan.mark.w / 2, y: plan.mark.y + plan.mark.h / 2 }
for (const [k, v] of Object.entries({
  left: mark.x - 960 / CLOSE,
  top: mark.y - 540 / CLOSE,
  // The green field round it covers all cells without a picture.
  'field-w': plan.mark.w * CLOSE,
  'field-h': plan.mark.h * CLOSE,
  rest: plan.rest * plan.w * CLOSE,
}))
  home.style.setProperty('--' + k, v + 'px')
$('#wall').append(home)
words(c.wall.at + c.wall.words, c.end.at - 0.2, ['One model.', inWords(kit.views.length) + ' views.'], {
  small: 'The orange light is payments, each time.',
})
const finale = say.at(-1).el
finale.classList.add('finale')

function type(t, ink) {
  for (const s of say) {
    const on = t >= s.from && t < s.to
    s.el.style.visibility = on ? 'visible' : 'hidden'
    if (!on) continue
    if (s.el !== finale) s.el.style.color = ink
    const quick = s.to - s.from < 1.5
    const last = t >= s.to - (quick ? 0 : 0.3) ? clamp((t - s.to + 0.3) / 0.3) : 0
    s.el.querySelectorAll('i').forEach((line, i) => {
      const k = out((t - s.from - i * (quick ? 0.03 : 0.09)) / (quick ? 0.28 : 0.7))
      line.style.transform = `translateY(${((1 - k) * 105 - last ** 2 * 105).toFixed(2)}%)`
    })
    for (const el of s.el.querySelectorAll('small, .count')) {
      const k = out((t - s.from - 0.9) / 0.7) * (1 - last)
      el.style.opacity = k
      el.style.transform = `translateY(${(1 - k) * 18}px)`
    }
    if (s.count) {
      const [n, label] = s.count(t)
      s.el.querySelector('.count b').textContent = n
      s.el.querySelector('.count u').textContent = label
    }
  }
}

const arrive = (i) => 0.2 + (i / 87) * 2 + 0.45
function arrival(t, map) {
  kit.order.forEach((id, i) => {
    const m = map.marks.get(id)
    const k = clamp((t - arrive(i) + 0.5) / 0.5)
    if (!m || !k) return
    const e = out(k)
    const { s, x, y } = map.place
    const grow = s * (1 + (1 - e) * 1.4)
    const cx = m.cx * s + x + (1 - e) * (900 - m.cx * s) * 0.35
    const cy = m.cy * s + y - (1 - e) * 340
    ctx.beginPath()
    for (let j = 0; j < m.p.length; j += 2) ctx.lineTo(cx + m.p[j] * grow, cy + m.p[j + 1] * grow)
    ctx.closePath()
    // A box has the colour of its domain until the map around it is there.
    const own = rgba(kit.color(id))
    ctx.fillStyle = css([...mix(own, m.fill, clamp((t - 2.7) / 0.6)).slice(0, 3), clamp(k * 3)])
    ctx.fill()
  })
}

function overlay(s, t) {
  if (s.view === 'score') {
    const week = (t - c.score.play) / c.score.week
    if (week > 0 && week < 26.6) {
      const x = s.place.x + kit.scoreX(week) * s.place.s
      const [top, bottom] = kit.scoreY.map((y) => s.place.y + y * s.place.s)
      ctx.fillStyle = '#d9480f'
      ctx.fillRect(x - 2.5, top, 5, bottom - top)
      ctx.beginPath()
      ctx.arc(x, top, 11, 0, 7)
      ctx.fill()
      // A note lights up while it plays.
      for (const n of kit.scoreMarks(s)) {
        const age = week - n.start
        if (age < 0 || age > n.length) continue
        ctx.globalAlpha = 0.34 * (1 - age / n.length) + 0.12
        ctx.fillStyle = n.color
        const w = n.w * s.place.s
        const h = n.h * s.place.s
        const grow = 9 * Math.exp(-age * 1.4) + 3
        ctx.beginPath()
        ctx.roundRect(
          s.place.x + n.x * s.place.s - grow,
          s.place.y + n.y * s.place.s - grow,
          w + 2 * grow,
          h + 2 * grow,
          10,
        )
        ctx.fill()
        ctx.globalAlpha = 1
      }
    }
  }
  if (s.view === 'shockwave') {
    // The moment of the failure: two rings leave the centre.
    const since = t - c.shock.stop
    const center = s.marks.get(kit.failed) ?? {
      cx: s.box.x + s.box.width / 2,
      cy: s.box.y + s.box.height / 2,
    }
    for (const lag of [0, 0.22]) {
      const k = clamp((since - lag) / 1.5)
      if (k <= 0 || k >= 1) continue
      ctx.beginPath()
      ctx.arc(s.place.x + center.cx * s.place.s, s.place.y + center.cy * s.place.s, 60 + out(k) * 420, 0, 7)
      ctx.lineWidth = 16 * (1 - k)
      ctx.strokeStyle = `rgb(255 133 82 / ${(1 - k) * 0.9})`
      ctx.stroke()
    }
  }
}

// Payments stopped in the third scene. Now they shine in each picture that shows them.
function shine(t, { x, y, s }, gone, dim) {
  for (const { light, cell } of wall) {
    if (!light) continue
    const at = [cell.x + light.cx * plan.w, cell.y + light.cy * plan.h]
    const own = t - Math.hypot(at[0] - 960, at[1] - 540) / 1900
    const k = out(own / 0.45)
    if (k <= 0) continue
    const [cx, cy] = [at[0] * s + x, at[1] * s + y]
    ctx.globalAlpha = gone * k * (1 - 0.35 * dim)
    ctx.fillStyle = '#ff8552'
    ctx.shadowColor = '#ff8552'
    ctx.shadowBlur = 26
    ctx.beginPath()
    for (let i = 0; i < light.p.length; i += 2)
      ctx.lineTo(cx + light.p[i] * plan.w * s, cy + light.p[i + 1] * plan.h * s)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.arc(cx, cy, 6.5, 0, 7)
    ctx.fill()
    ctx.shadowBlur = 0
    const ring = clamp(own / 0.9)
    if (ring < 1) {
      ctx.beginPath()
      ctx.arc(cx, cy, 8 + out(ring) * 54, 0, 7)
      ctx.lineWidth = 7 * (1 - ring)
      ctx.strokeStyle = '#ff8552'
      ctx.stroke()
    }
  }
  ctx.globalAlpha = 1
}

const jolt = (t) => {
  const s = t - c.shock.at - c.shock.stop
  return s > 0 && s < 0.7 ? Math.sin(s * 58) * 15 * Math.exp(-s * 6) : 0
}

window.seek = (t) => {
  ctx.clearRect(0, 0, 1920, 1080)
  const i = scenes.findLastIndex((s) => t >= s.at)
  const b = scenes[i]
  const a = scenes[Math.max(0, i - 1)]
  const local = t - b.at
  const k = b.dur ? clamp(local / b.dur) : 1
  const film = t < c.wall.at
  if (b.params) {
    const p = b.params(local)
    const id = JSON.stringify(p.params)
    if (id !== b.now) {
      b.now = id
      b.update(p.params)
      place(b, false)
      if (k < 1) b.marks = read(b.svg, color, b.colors)
    }
  }
  if (a !== b && a.params && k < 1) {
    // Give the last scene its final state, also when frames come in another order.
    const p = a.params(b.at - a.at)
    const id = JSON.stringify(p.params)
    if (id !== a.now) {
      a.now = id
      a.update(p.params)
      place(a, false)
    }
    if (a.read !== id) {
      a.read = id
      a.marks = read(a.svg, color, a.colors)
    }
  }
  const cut = b.quick ? 0.22 : 0.14
  for (const s of scenes) {
    let alpha = 0
    if (film) {
      if (s === b) alpha = b === scenes[0] ? clamp((t - 2.75) / 0.6) : clamp((k - 1 + cut) / cut)
      else if (s === a && k < 1) alpha = clamp(1 - k / cut)
    }
    s.host.style.visibility = alpha ? 'visible' : 'hidden'
    s.host.style.opacity = alpha
    // A slow push in, so that a scene at rest stays alive.
    s.host.style.transformOrigin = '1330px 540px'
  }
  const ground = a === b ? rgba(b.ground) : mix(rgba(a.ground), rgba(b.ground), clamp((k - 0.34) / 0.3))
  document.body.style.background = css(ground)
  const ink = k < 0.49 && a !== b ? a.ink : b.ink
  $('#layers').style.transform = $('canvas').style.transform =
    `translate(${jolt(t)}px, ${jolt(t + 0.05) * 0.6}px)`
  if (film) {
    if (b === scenes[0]) t < 3.4 && arrival(t, b)
    else if (k < 1) between(ctx, a, b, k, kit.order, { stagger: b.quick ? 0.2 : 0.42 })
    if (k === 1) overlay(b, local)
  }
  type(t, ink)

  const w = $('#wall')
  const since = t - c.wall.at
  w.style.visibility = film || t >= c.end.at + 1.1 ? 'hidden' : 'visible'
  if (!film) {
    ctx.canvas.style.zIndex = 1
    $('#type').style.zIndex = 2
    $('#end').style.zIndex = 3
    // The pictures come from behind the reader, and each one stops in its cell.
    wall.forEach(({ img, cell }) => {
      const now = flight(cell, eye, start, plan, since / c.wall.full)
      img.style.transform = flown(now, plan)
      img.style.zIndex = Math.round(now.s * 100)
    })
    home.style.opacity = clamp((since - 0.9) / 0.5)
    // The camera comes to rest before the words. At the end it goes into the mark.
    const leave = ease(clamp((t - c.end.at + 0.2) / 1.2))
    const calm = 1 + 0.035 * (1 - clamp(since / c.wall.words)) ** 2
    const s = leave ? CLOSE ** leave : calm
    const part = leave ? (s - 1) / (CLOSE - 1) : 0
    const x = leave ? (960 - mark.x * CLOSE) * part : 960 * (1 - calm)
    const y = leave ? (540 - mark.y * CLOSE) * part : 540 * (1 - calm)
    w.style.transform = `translate(${x}px, ${y}px) scale(${s})`
    const gone = 1 - clamp((t - c.end.at + 0.4) / 0.4)
    const dim = clamp((since - c.wall.words + 0.25) / 0.5) * gone
    const dusk = clamp((since - c.wall.lights) / 0.4) * gone
    ctx.fillStyle = `rgb(8 32 44 / ${0.3 * dusk + 0.46 * dim})`
    ctx.fillRect(0, 0, 1920, 1080)
    if (since > c.wall.lights) shine(since - c.wall.lights, { x, y, s }, gone, dim)
  }
  const end = $('#end')
  const last = t >= c.end.at + 0.95
  end.style.visibility = last ? 'visible' : 'hidden'
  if (last) {
    end
      .querySelectorAll('p')
      .forEach((p, i) => (p.style.opacity = out((t - c.end.at - 1.15 - i * 0.35) / 0.8)))
  }
}

// The same facts for the music.
window.sound = async (rate = 48000) => {
  const facts = {
    order: kit.order,
    shock: kit.shockTimes().map(({ i, h }) => ({ i, at: shockAt(h) })),
    fog: kit
      .fogTimes()
      .map(({ i, m }) => ({ i, at: 1.9 + (m / 12) * 4.2 }))
      .filter((x) => x.at < 6.2),
    sea: kit
      .seaTimes()
      .map(({ i, level }) => ({ i, at: 1.8 + (level / 62) * 4.6 }))
      .filter((x) => x.at < 6.5),
    score: kit.scoreData(),
  }
  const audio = new OfflineAudioContext(2, Math.ceil(LENGTH * rate), rate)
  const done = await soundtrack(audio, facts)
  const L = done.getChannelData(0)
  const R = done.getChannelData(1)
  const pcm = new Float32Array(L.length * 2)
  for (let i = 0; i < L.length; i++) {
    pcm[2 * i] = L[i]
    pcm[2 * i + 1] = R[i]
  }
  const bytes = new Uint8Array(pcm.buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(text)
}
await document.fonts.ready
await Promise.all([...document.images].map((i) => i.decode().catch(() => {})))
window.length = LENGTH
window.ready = true
