// The clip about size: one sheet with 3,073 capabilities, and a way down to one of them.
// Each frame is a drawing of the deep map with a different window, as in the app.
import { createAtlas, draw, light, toSvg, views } from '../lib/capviz.js'
import { ease } from '../js/stage.js'
import { speaker } from './words.js'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const out = (t) => 1 - (1 - clamp(t)) ** 4
const $ = (s) => document.querySelector(s)
const shapes = {
  square: { w: 1080, h: 1350, left: 58, top: 70, hook: 48, size: 146, large: 176, y: 450 },
  vertical: { w: 1080, h: 1920, left: 58, top: 276, hook: 262, size: 146, large: 176, y: 664 },
}
const { y: TOP, ...type } = shapes[new URLSearchParams(location.search).get('shape')] ?? shapes.square
const { w: W, h: H } = type
for (const [k, v] of Object.entries(type)) document.documentElement.style.setProperty('--' + k, v + 'px')
const canvas = Object.assign($('canvas'), { width: W, height: H })
const ctx = canvas.getContext('2d')
const pane = { w: W, h: H - TOP }

// Each capability has the colour of its domain. The model has more domains than the library has colours.
const json = await (await fetch('../models/universal-bank.json')).json()
const paint = [...light.domains, ...light.domains]
const mark = (nodes, home) =>
  nodes.map((n) => ({ ...n, home: home ?? n.id, children: n.children && mark(n.children, home ?? n.id) }))
const atlas = createAtlas({
  ...json,
  measures: {
    home: {
      label: 'Domain',
      type: 'category',
      categories: Object.fromEntries(json.roots.map((r, i) => [r.id, { label: r.name, color: paint[i] }])),
    },
  },
  roots: mark(json.roots),
})

// The way down: one capability of each level. Without this one, the way goes to the deepest one.
const GOAL = 'Retail card disputes reconciliation'
const deepest = Math.max(...atlas.leaves.map((l) => l.depth))
const goal = atlas.leaves.find((l) => l.name === GOAL) ?? atlas.leaves.find((l) => l.depth === deepest)
const path = []
for (let n = goal; n; n = n.parent) path.unshift(n)

const LEG = 1.05
const REST = 0.6
const down = 2.7
const c = {
  down,
  goal: down + path.length * (LEG + REST),
  up: down + path.length * (LEG + REST) + 1.1,
}
c.top = c.up + 2.3
c.end = c.top + 2.9
const LENGTH = 20.4

const MARGIN = draw(atlas, 'deep', { width: 500, height: 500, frame: 'figure', legend: false }).figure.x

// The sheet does not change with the size of a drawing, so all sizes below are in one unit.
const whole = { x: 0, y: 0, width: 1000, height: (1000 * pane.h) / pane.w }
const places = views.find((v) => v.id === 'deep').sheet(atlas, whole.width, whole.height)
/** A window with the shape of the pane, round a box. The window stays on the sheet. */
function around(b, room) {
  const width = Math.min(1000, Math.max(b.width, (b.height * pane.w) / pane.h) * room)
  const height = (width * pane.h) / pane.w
  return {
    x: clamp(b.x + b.width / 2 - width / 2, 0, whole.width - width),
    y: clamp(b.y + b.height / 2 - height / 2, 0, whole.height - height),
    width,
    height,
  }
}
const stops = [whole, ...path.map((n) => around(places.get(n.id), n === goal ? 1.5 : 1.06))]

/** The window between two others. One point stays still, so the path of the camera is straight. */
function between(a, b, k) {
  const width = a.width * (b.width / a.width) ** k
  const part = a.width === b.width ? k : (a.width - width) / (a.width - b.width)
  const at = (p, q) => p + (q - p) * part
  return { x: at(a.x, b.x), y: at(a.y, b.y), width, height: (width * pane.h) / pane.w }
}
function windowAt(t) {
  if (t >= c.up) return between(stops.at(-1), whole, ease(clamp((t - c.up) / (c.top - c.up))))
  const leg = Math.floor((t - c.down) / (LEG + REST))
  if (leg < 0) return whole
  if (leg >= path.length) return stops.at(-1)
  return between(stops[leg], stops[leg + 1], ease(clamp((t - c.down - leg * (LEG + REST)) / LEG)))
}

// A drawing for a large screen shows small boxes with small names. Close to a box, the
// words must be large enough for a phone, so the drawing is smaller, and the page makes it larger.
const grow = (window) => Math.min(2.2, 0.3 * (1000 / window.width) ** 0.78)
function sketch(t) {
  const window = windowAt(t)
  const scale = grow(window)
  // The library leaves a margin round a figure. Here the sheet goes to the edge of the clip.
  const width = Math.round(pane.w / scale)
  const height = Math.round(pane.h / scale)
  const [kx, ky] = [width / whole.width, height / whole.height]
  const { x, y } = window
  const scene = draw(atlas, 'deep', {
    ...{ width: width + 2 * MARGIN, height: height + 2 * MARGIN, encode: { color: 'home' } },
    window: { x: x * kx, y: y * ky, width: window.width * kx, height: window.height * ky },
    ...{ fonts: 'atlas', frame: 'figure', legend: false, uid: 'deep' },
  })
  const holder = document.createElement('div')
  holder.innerHTML = toSvg(scene, { ground: false })
  const svg = holder.firstElementChild
  svg.setAttribute('viewBox', `${MARGIN} ${MARGIN} ${width} ${height}`)
  svg.setAttribute('preserveAspectRatio', 'none')
  return { window, width, svg, ground: scene.ground }
}

const closed = (s) =>
  new Map([...s.svg.querySelectorAll('[data-cap]:not([data-group])')].map((g) => [g.dataset.cap, g]))
const known = new Map()
function sketched(t) {
  const key = JSON.stringify(windowAt(t))
  if (!known.has(key)) {
    if (known.size > 12) known.delete(known.keys().next().value)
    known.set(key, sketch(t))
  }
  return known.get(key)
}

const SOFT = 0.3
const STEPS = 5
/**
 * The library opens a box in one step. In the clip, the closed box fades: it comes from the
 * drawings of the last moments on the way down, and of the next moments on the way up.
 */
function show(t) {
  const now = sketched(t)
  const svg = now.svg.cloneNode(true)
  svg.setAttribute('width', pane.w)
  svg.setAttribute('height', pane.h)
  const here = closed({ svg })
  const open = new Set([...svg.querySelectorAll('[data-group]')].map((g) => g.dataset.cap))
  const layer = svg.querySelector('.cv-sheet')
  const step = ((t < c.goal + 0.5 ? -1 : 1) * SOFT) / STEPS
  const old = new Map()
  for (let i = 1; i <= STEPS; i++) {
    const other = sketched(Math.max(0, Math.min(LENGTH, t + i * step)))
    if (other === now) continue
    for (const [id, g] of closed(other)) {
      if (here.has(id) || !open.has(id)) continue
      const seen = old.get(id) ?? { g, other, times: 0 }
      seen.times++
      old.set(id, seen)
    }
  }
  for (const { g, other, times } of old.values()) {
    const ghost = g.cloneNode(true)
    const k = (other.window.width / other.width) * (now.width / now.window.width)
    const x = ((other.window.x - now.window.x) * now.width) / now.window.width
    const y = ((other.window.y - now.window.y) * now.width) / now.window.width
    ghost.setAttribute('transform', `translate(${x} ${y}) scale(${k})`)
    ghost.setAttribute('opacity', (times / (STEPS + 1)).toFixed(3))
    layer.append(ghost)
  }
  $('#layers').replaceChildren(svg)
  return now
}

const { words, speak } = speaker($('#type'))
const total = atlas.total.toLocaleString('en-GB')
words(-1, c.down + 0.25, [total, 'capabilities.'], { hook: true, small: 'One map of an invented bank.' })
path.forEach((n, i) => {
  const from = c.down + i * (LEG + REST) + 0.25
  words(from, i === path.length - 1 ? c.up + 0.1 : from + LEG + REST, [], {
    count: () => ['L' + (i + 1), breaks(n.name)],
  })
})
words(c.up + 0.1, c.end + 0.1, ['New in 1.1:', 'large models.'], {
  small: 'Also Excel, ArchiMate and PowerPoint files.',
})
/** A name in lines of at most 17 letters. */
function breaks(name) {
  const lines = ['']
  for (const word of name.split(' '))
    if (!lines.at(-1)) lines[lines.length - 1] = word
    else if ((lines.at(-1) + ' ' + word).length < 18) lines[lines.length - 1] += ' ' + word
    else lines.push(word)
  return lines.join('\n')
}

window.seek = (t) => {
  const now = show(t)
  document.body.style.background = now.ground
  $('#layers').style.cssText = `inset:${TOP}px 0 0 0;overflow:hidden`
  ctx.clearRect(0, 0, W, H)
  // The place of the one capability, on the full sheet and on the way.
  const box = places.get(goal.id)
  const k = W / now.window.width
  const b = {
    x: (box.x - now.window.x) * k,
    y: TOP + (box.y - now.window.y) * k,
    w: box.width * k,
    h: box.height * k,
  }
  const near = clamp((b.w - 44) / 50)
  const [x, y] = [b.x + b.w / 2, b.y + b.h / 2]
  const shown = clamp((t - 0.9) / 0.3) * (1 - near)
  if (shown) {
    ctx.globalAlpha = shown
    for (const at of [1.1, c.top - 0.2]) {
      const ring = clamp((t - at) / 1.1)
      if (ring <= 0 || ring >= 1) continue
      ctx.beginPath()
      ctx.arc(x, y, 14 + out(ring) * 150, 0, 7)
      ctx.lineWidth = 12 * (1 - ring)
      ctx.strokeStyle = '#ffcf4a'
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.arc(x, y, 15, 0, 7)
    ctx.fillStyle = '#ffcf4a'
    ctx.strokeStyle = '#102b35'
    ctx.lineWidth = 5
    ctx.fill()
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  // When its name has a place, the point becomes a line round it.
  const line = near
  if (line > 0) {
    ctx.globalAlpha = line
    ctx.beginPath()
    ctx.roundRect(b.x - 5, b.y - 5, b.w + 10, b.h + 10, 14)
    ctx.lineWidth = 9
    ctx.strokeStyle = '#ffcf4a'
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  speak(t, '#102b35')
  card(t)
}
/** The end card opens as a circle, from the place of the one capability. */
function card(t) {
  const end = $('#end')
  const e = ease(clamp((t - c.end) / 0.8))
  end.style.visibility = e ? 'visible' : 'hidden'
  if (!e) return
  const box = places.get(goal.id)
  const [x, y] = [((box.x + box.width / 2) * W) / 1000, TOP + ((box.y + box.height / 2) * W) / 1000]
  Object.assign(end.style, { inset: 0, clipPath: `circle(${e * Math.hypot(W, H)}px at ${x}px ${y}px)` })
  const middle = H === 1350 ? -130 : -260
  end.querySelector('div').style.transform = `translateY(${middle}px)`
  end.querySelectorAll('p').forEach((p, i) => {
    const k = out((t - c.end - 0.65 - i * 0.2) / 0.5)
    p.style.top = H / 2 + middle + 190 + i * 96 + (1 - k) * 30 + 'px'
    p.style.opacity = k
  })
}

await document.fonts.ready
window.length = LENGTH
window.ready = true
