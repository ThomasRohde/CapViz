// Short clips for a feed on a phone. The method is the one of the film: seek(t)
// draws the picture at t seconds, and never depends on the frame before it.
// The address selects the shape: social.html?shape=square, vertical or loop.
import { between, css, ease, fit, mix, read, rgba } from '../js/stage.js'
import { kit } from '../js/kit.js'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const out = (t) => 1 - (1 - clamp(t)) ** 4
const $ = (s) => document.querySelector(s)

// The apps put buttons and text on a tall clip: at the top, at the bottom and at
// the right. So the words stay between 250 and 640, and the picture ends at 1560.
const shapes = {
  square: {
    w: 1080,
    h: 1350,
    left: 58,
    top: 66,
    hook: 70,
    size: 156,
    large: 218,
    pane: [40, 432, 1000, 880],
  },
  vertical: {
    ...{ w: 1080, h: 1920, left: 58, top: 268, hook: 268, size: 156, large: 218 },
    pane: [40, 650, 1000, 880],
  },
  loop: { w: 720, h: 720, left: 0, top: 24, hook: 24, size: 66, large: 66, pane: [40, 104, 640, 563.2] },
}
const shape = new URLSearchParams(location.search).get('shape') ?? 'square'
const { w: W, h: H, pane, ...type } = shapes[shape]
const [px, py, pw, ph] = pane
const whole = { x: px, y: py, w: pw, h: ph }
const loop = shape === 'loop'
for (const [k, v] of Object.entries({ w: W, h: H, ...type }))
  document.documentElement.style.setProperty('--' + k, v + 'px')
document.body.className = shape
const canvas = $('canvas')
canvas.width = W
canvas.height = H
const ctx = canvas.getContext('2d')
const color = (id) => kit.color(id)
const NIGHT = '#0e2430'
const MONTHS = 8

// The library makes its words as large as the space permits. A low width gives large words.
const size = (width, at = whole) => ({ width, height: Math.round((width * at.h) / at.w) })
const shockAt = (t) => (t < 0.35 ? 0 : 168 ** clamp((t - 0.35) / 2.6))
const months = (t) => clamp(t / 1.9) * MONTHS
const cues = loop
  ? { map: 0, territory: 1.5, iris: 3, shock: 4.5, end: 6 }
  : { hook: 0, map: 2.2, territory: 4.6, iris: 8, shock: 11.6, stop: 13.2, fog: 17, wall: 21.2, end: 24.4 }
// Seconds until all views are in the frame.
const WALL = 1.6
const LENGTH = loop ? 6 : 27.4
const c = cues

const plans = loop
  ? [
      { view: 'map', at: 0, dur: 0.95, width: 700 },
      { view: 'territory', at: c.territory, dur: 0.95, width: 640 },
      { view: 'iris', at: c.iris, dur: 0.95, width: 640 },
      { view: 'shockwave', at: c.shock, dur: 0.95, width: 640, params: () => kit.shock(168) },
    ]
  : [
      { still: loose, at: -0.45, dur: 0 },
      { still: question, at: -0.45, dur: 1.75, stagger: 0.55 },
      { view: 'map', at: c.map, dur: 1.4, width: 700, pane: { ...whole, y: py + 78, h: ph - 78 } },
      { view: 'territory', at: c.territory, dur: 1.4, width: 640 },
      { view: 'iris', at: c.iris, dur: 1.4, width: 640 },
      {
        view: 'shockwave',
        at: c.shock,
        dur: 1.3,
        width: 640,
        params: (t) => kit.shock(shockAt(t - c.stop)),
      },
      {
        ...{ view: 'fog', at: c.fog, dur: 1.4, width: 700 },
        params: (t) => kit.fog(Math.round(months(t - c.fog - 1.75) * 4) / 4),
      },
    ]

// Two pictures that are not views: the boxes in the air, and the boxes as a
// question mark. They have the same capabilities, so the same code moves them.
function boxes(place) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
  svg.innerHTML = kit.order
    .map((id, i) => {
      const { x, y, w, h, turn = 0 } = place(i)
      return (
        `<g data-cap="${id}"><rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 9}" ` +
        `fill="${color(id)}" transform="rotate(${turn} ${x} ${y})"/></g>`
      )
    })
    .join('')
  return { svg, box: { x: 0, y: 0, width: W, height: H }, ground: NIGHT, ink: '#fff' }
}
const chance = (i, k) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v)
}
function loose() {
  return boxes((i) => ({
    x: chance(i, 1) * W * 1.1,
    y: type.top + 850 + (chance(i, 2) - 0.25 * chance(i, 1)) * 820,
    w: 70 + chance(i, 3) * 90,
    h: 40 + chance(i, 4) * 40,
    turn: chance(i, 5) * 300 - 150,
  }))
}
function question() {
  // Draw the sign large, and keep the cells that have ink. Find the cell size that gives 87.
  const area = { x: 484, y: type.top + 606, w: 560, h: 640 }
  const c2 = Object.assign(document.createElement('canvas'), { width: area.w, height: area.h }).getContext(
    '2d',
  )
  c2.font = `700 ${area.h * 1.36}px "Barlow Semi Condensed"`
  c2.textAlign = 'center'
  const m = c2.measureText('?')
  c2.fillText('?', area.w / 2, m.actualBoundingBoxAscent)
  const { data } = c2.getImageData(0, 0, area.w, area.h)
  const ink = (x, y) =>
    x < 0 || y < 0 || x >= area.w || y >= area.h ? 0 : data[4 * (y * area.w + x) + 3] / 255
  let best = []
  for (let h = 60; h > 14; h -= 0.25) {
    const w = h * 1.3
    const cells = []
    for (let y = 0; y + h / 2 < area.h; y += h)
      for (let x = (area.w / 2) % w; x < area.w; x += w) {
        let sum = 0
        for (let j = 0; j < 25; j++)
          sum += ink(Math.round(x + ((j % 5) / 4 - 0.5) * w), Math.round(y + (Math.floor(j / 5) / 4) * h))
        if (sum > 11) cells.push({ x: area.x + x, y: area.y + y + h / 2, w: w * 0.88, h: h * 0.84, sum })
      }
    if (cells.length >= kit.order.length) {
      best = cells
      break
    }
  }
  best = best.sort((a, b) => b.sum - a.sum).slice(0, kit.order.length)
  best.sort((a, b) => a.y - b.y || a.x - b.x)
  return boxes((i) => best[i])
}

const scenes = plans.map((plan) => {
  const host = document.createElement('div')
  $('#layers').append(host)
  let drawn
  if (plan.still) {
    drawn = plan.still()
    host.append(drawn.svg)
    drawn.svg.style.cssText = 'inset:0;width:100%;height:100%'
    drawn.place = { s: 1, x: 0, y: 0 }
    drawn.marks = read(drawn.svg, color)
  } else {
    drawn = kit.make(host, plan.view, plan.params?.(0).params ?? {}, size(plan.width, plan.pane))
  }
  const s = Object.assign(drawn, plan, { host })
  if (!plan.still) put(s)
  return s
})
function put(s, outlines = true) {
  s.place = fit(s.box, s.pane ?? whole)
  Object.assign(s.svg.style, {
    left: s.place.x + 'px',
    top: s.place.y + 'px',
    width: s.box.width * s.place.s + 'px',
    height: s.box.height * s.place.s + 'px',
  })
  if (outlines) s.marks = read(s.svg, color, s.colors)
}

// The land of one domain stays bright when the other land becomes pale.
const DOMAIN = 'technology-data'
const land = scenes.find((s) => s.view === 'territory')
const bright = loop ? null : land.svg.cloneNode(true)
if (bright) {
  const own = new Set(kit.atlas.domains.find((d) => d.id === DOMAIN).leaves.map((l) => l.id))
  const clip = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath')
  clip.id = 'own'
  const back = land.svg.getScreenCTM().inverse()
  for (const g of land.svg.querySelectorAll('[data-cap]')) {
    const id = g.dataset.cap
    if (!own.has(id) && id !== DOMAIN) continue
    let part
    if (own.has(id)) part = g.querySelector('[data-mark]').cloneNode()
    else {
      const box = g.getBBox()
      part = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
      for (const k of ['x', 'y', 'width', 'height']) part.setAttribute(k, box[k])
    }
    const m = back.multiply(g.getScreenCTM())
    part.setAttribute('transform', `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`)
    clip.append(part)
  }
  bright.append(clip)
  const inner = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  inner.setAttribute('clip-path', 'url(#own)')
  inner.append(...[...bright.childNodes].filter((n) => n !== clip))
  bright.append(inner)
  bright.style.transformOrigin = '38% 66%'
  land.host.append(bright)
}

// Words: a question, and then its answer. Never more than eight words together.
const say = []
function words(from, to, lines, { small, count, hook } = {}) {
  const el = document.createElement('div')
  el.className = 'say' + (hook ? ' hook' : '')
  if (count) el.innerHTML = '<div class="answer"><b></b><u></u></div>'
  else
    for (const l of lines) {
      const span = document.createElement('span')
      const i = document.createElement('i')
      i.textContent = l
      span.append(i)
      el.append(span)
    }
  if (small) el.append(Object.assign(document.createElement('small'), { textContent: small }))
  $('#type').append(el)
  say.push({ el, from, to, count, hook })
}
const f = kit.facts
const many = (n, unit) => `after ${n} ${unit}${n === 1 ? '' : 's'}`
if (loop) {
  words(0.24, c.territory + 0.1, ['What does a bank do?'])
  words(c.territory + 0.24, c.iris + 0.1, ['Where does the money go?'])
  words(c.iris + 0.24, c.shock + 0.1, ['How far from the target?'])
  words(c.shock + 0.24, 9, ['What if payments stop?'])
  words(-1, 0.1, ['What if payments stop?'])
} else {
  words(-1, c.map + 0.05, ['Who still', 'uses your', 'capability', 'map'], { hook: true })
  words(c.map + 0.35, c.territory, ['One bank.', `${f.capabilities} capabilities.`], {
    small: 'Invented sample data.',
  })
  words(c.territory + 0.3, c.territory + 1.75, ['Where does', 'the money go?'])
  const share = Math.round((f.techSpend / f.spend) * 100)
  words(c.territory + 1.75, c.iris, [], {
    count: (t) => [Math.round(share * out(t / 0.6)) + '%', 'goes to\ntechnology\nand data'],
  })
  words(c.iris + 0.3, c.iris + 1.7, ['How far from', 'the target?'])
  words(c.iris + 1.7, c.shock, [], {
    count: () => [f.now.toFixed(1), `is the mean.\nThe target\nis ${f.target.toFixed(1)}.`],
  })
  words(c.shock + 0.3, c.stop + 0.05, ['Payments stop.', 'Who feels it?'])
  words(c.stop + 0.05, c.fog, [], {
    count: (t) => {
      // Count at the time that the label shows.
      const h = shockAt(t)
      const at = h < 24 ? Math.floor(h) : Math.floor(h / 24) * 24
      const n = kit.shock(at).count
      const time = at < 1 ? 'now' : at < 24 ? many(at, 'hour') : many(at / 24, 'day')
      return [n, `${n === 1 ? 'feels' : 'feel'} it\n${at === 168 ? 'after one week' : time}`]
    },
  })
  words(c.fog + 0.3, c.fog + 1.75, ['How much can', 'we trust?'])
  words(c.fog + 1.75, c.wall + 0.05, [], {
    count: (t) => {
      const m = Math.floor(months(t))
      return [kit.fog(m).count, 'scores\nstill good\n' + (m ? many(m, 'month') : 'today')]
    },
  })
  words(c.wall + 1.3, c.end + 0.15, [], { count: () => [kit.views.length, 'views of\none model'] })
}

function speak(t, ink) {
  for (const s of say) {
    const on = t >= s.from && t < s.to
    s.el.style.visibility = on ? 'visible' : 'hidden'
    if (!on) continue
    s.el.style.color = ink
    const leave = clamp((t - s.to + 0.2) / 0.2) * (loop ? 0 : 1)
    s.el.querySelectorAll('i').forEach((line, i) => {
      const k = s.from < 0 || loop ? 1 : out((t - s.from - i * 0.07) / 0.5)
      line.style.transform = `translateY(${((1 - k) * 108 - leave ** 2 * 108).toFixed(2)}%)`
    })
    const small = s.el.querySelector('small, .answer')
    if (!small) continue
    const k = out((t - s.from - (s.count ? 0 : 0.35)) / 0.4)
    small.style.opacity = k * (1 - leave)
    small.style.transform = `translateY(${(1 - k) * 40}px)`
    if (s.count) {
      const [n, label] = s.count(t - s.from)
      s.el.querySelector('b').textContent = n
      s.el.querySelector('u').textContent = label
    }
  }
}

// All views together. The pictures come from social.mjs, one for each view.
const cols = 5
const cell = { w: W / cols, h: ((W / cols) * ph) / pw }
const rows = Math.ceil(kit.views.length / cols)
const top = shape === 'square' ? H - rows * cell.h : 624
const wall = loop
  ? []
  : kit.views.map((v, i) => {
      const img = new Image()
      img.src = `social/${v.id}.png`
      const x = (i % cols) * cell.w
      const y = top + Math.floor(i / cols) * cell.h
      img.style.cssText = `left:${x}px;top:${y}px;width:${cell.w + 0.5}px;height:${cell.h + 0.5}px`
      $('#wall').append(img)
      return { id: v.id, x, y, img }
    })
// A tile has the shape of the pane, so the last scene and its tile are the same picture.
window.tiles = kit.views.map((v) => v.id)
window.tile = (id) => {
  const host = $('#tile')
  host.style.cssText = `display:block;z-index:9;width:${pw}px;height:${ph}px`
  const params = id === 'fog' ? kit.fog(MONTHS).params : id === 'shockwave' ? kit.shock(168).params : {}
  const drawn = kit.make(host, id, params, size(id === 'fog' ? 700 : 900))
  drawn.svg.style.cssText = 'display:block;width:100%;height:100%'
  host.style.background = drawn.ground
}

function overlay(s, t) {
  if (s.view !== 'shockwave' || loop) return
  // The moment of the failure: two rings leave the centre.
  const m = s.marks.get(kit.failed)
  for (const lag of [0, 0.2]) {
    const k = clamp((t - c.stop - lag) / 1.3)
    if (k <= 0 || k >= 1) continue
    ctx.beginPath()
    ctx.arc(s.place.x + m.cx * s.place.s, s.place.y + m.cy * s.place.s, 70 + out(k) * 430, 0, 7)
    ctx.lineWidth = 20 * (1 - k)
    ctx.strokeStyle = `rgb(255 133 82 / ${(1 - k) * 0.9})`
    ctx.stroke()
  }
}
const jolt = (t) => {
  const s = t - c.stop
  return s > 0 && s < 0.7 ? Math.sin(s * 58) * 17 * Math.exp(-s * 6) : 0
}

// Give a scene with a parameter its state at t.
function state(s, t, outlines) {
  if (!s.params) return
  const p = s.params(t)
  const id = JSON.stringify(p.params)
  if (id !== s.now) {
    s.now = id
    s.update(p.params)
    put(s, false)
  }
  if (outlines && s.seen !== id) {
    s.seen = id
    s.marks = read(s.svg, color, s.colors)
  }
}

window.seek = (time) => {
  // A chat shows the first frame of the loop as a picture. So the loop starts on a finished map.
  const t = loop ? (time + 2.5) % LENGTH : time
  ctx.clearRect(0, 0, W, H)
  const i = scenes.findLastIndex((s) => t >= s.at)
  const b = scenes[i]
  // The loop has no first scene: the last one goes to the map again.
  const a = scenes[i ? i - 1 : loop ? scenes.length - 1 : 0]
  const k = b.dur ? clamp((t - b.at) / b.dur) : 1
  const film = loop || t < c.wall
  state(b, t, k < 1 || b.view === 'shockwave')
  if (a !== b && k < 1) state(a, a.at > b.at ? 9 : b.at, true)
  const cut = 0.14
  for (const s of scenes) {
    let alpha = 0
    if (film) {
      if (s === b) alpha = clamp((k - 1 + cut) / cut)
      else if (s === a && k < 1) alpha = clamp(1 - k / cut)
    }
    s.host.style.visibility = alpha ? 'visible' : 'hidden'
    s.host.style.opacity = alpha
  }
  // The next ground opens as a circle, before the next words come.
  const open = clamp((t - b.at) / 0.42)
  const circle = b.dur && a.ground !== b.ground && open < 1
  document.body.style.background = circle ? a.ground : b.ground
  if (circle && film) {
    ctx.fillStyle = b.ground
    ctx.beginPath()
    ctx.arc(px + pw / 2, py + ph / 2, ease(0.18 + 0.82 * open) * Math.hypot(W, H) * 0.86, 0, 7)
    ctx.fill()
  }
  if (film && k < 1)
    between(ctx, a, b, k, kit.order, {
      stagger: b.stagger ?? 0.42,
      ...(b.still && { edge: [255, 255, 255, 0] }),
    })
  if (film && k === 1) overlay(b, t)
  // The circle gets to the words at a third of its time.
  const ink = open < 0.33 && a !== b ? a.ink : b.ink
  $('#address').style.color = ink
  if (loop) return speak(t, ink)

  const j = jolt(t)
  $('#layers').style.transform = canvas.style.transform = `translate(${j}px, ${jolt(t + 0.05) * 0.6}px)`
  const lit = ease(clamp((t - c.territory - 1.6) / 0.5)) * clamp((c.iris - t) / 0.2)
  land.svg.style.opacity = 1 - 0.74 * lit
  bright.style.opacity = lit ? 1 : 0
  land.svg.querySelector(`[data-cap=${DOMAIN}]`).style.opacity = lit ? 0 : 1
  bright.style.transform = `scale(${1 + 0.13 * lit})`

  // Start at the last scene. Go back until all views are in the frame.
  const w = $('#wall')
  w.style.visibility = film ? 'hidden' : 'visible'
  if (!film) {
    const e = ease(clamp((t - c.wall) / WALL))
    const from = wall.find((x) => x.id === b.view)
    const zoom = pw / cell.w
    const s = zoom ** (1 - e)
    const part = (s - 1) / (zoom - 1)
    w.style.transform = `translate(${(px - from.x * zoom) * part}px, ${(py - from.y * zoom) * part}px) scale(${s})`
    document.body.style.background = css(mix(rgba(b.ground), [255, 255, 255, 1], e))
    for (const { id, img } of wall) img.style.opacity = id === b.view ? 1 : clamp((t - c.wall) / 0.3)
  }
  speak(t, ink)

  // The empty cells after the last view become the end card.
  const end = $('#end')
  end.style.visibility = film ? 'hidden' : 'visible'
  if (film) return
  const e = ease(clamp((t - c.end) / 0.8))
  const last = wall.length % cols
  const s = pw / cell.w
  const back = s ** (1 - ease(clamp((t - c.wall) / WALL)))
  const part = (back - 1) / (s - 1)
  const from = wall.find((x) => x.id === b.view)
  const x0 = last * cell.w * back + (px - from.x * s) * part
  const y0 = (top + (rows - 1) * cell.h) * back + (py - from.y * s) * part
  const w0 = (cols - last) * cell.w * back
  const h0 = cell.h * back
  const at = (p, q) => p + (q - p) * e
  Object.assign(end.style, {
    left: at(x0, 0) + 'px',
    top: at(y0, 0) + 'px',
    width: at(w0, W) + 1 + 'px',
    height: at(h0, H) + 1 + 'px',
  })
  const name = end.querySelector('div')
  const middle = at(0, shape === 'square' ? -130 : -260)
  name.style.transform = `translateY(${middle}px) scale(${at((w0 * 0.72) / 1000, 1)})`
  end.querySelectorAll('p').forEach((p, i) => {
    const k = out((t - c.end - 0.65 - i * 0.2) / 0.5)
    p.style.top = H / 2 + (shape === 'square' ? -130 : -260) + 190 + i * 96 + (1 - k) * 30 + 'px'
    p.style.opacity = k
  })
}

await document.fonts.ready
await Promise.all([...document.images].map((i) => i.decode().catch(() => {})))
window.length = LENGTH
window.ready = true
