// The clip about the command line: a person asks, the program answers, and the picture shows it.
// The question and the answers come from the home page, so they are the real ones of this version.
import { draw, toSvg } from '../lib/capviz.js'
import { kit } from '../js/kit.js'
import { ease } from '../js/stage.js'
import { speaker } from './words.js'

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
const out = (t) => 1 - (1 - clamp(t)) ** 4
const $ = (s) => document.querySelector(s)
const make = (name, host, text = '') => {
  const el = Object.assign(document.createElement('div'), { className: name, textContent: text })
  host.append(el)
  return el
}
const shapes = {
  square: { w: 1080, h: 1350, left: 58, top: 64, hook: 250, size: 150, large: 176, ask: 64 },
  vertical: { w: 1080, h: 1920, left: 58, top: 268, hook: 470, size: 150, large: 176, ask: 268 },
}
const { ask: ASK, ...type } = shapes[new URLSearchParams(location.search).get('shape')] ?? shapes.square
const { w: W, h: H, left: LEFT } = type
for (const [k, v] of Object.entries(type)) document.documentElement.style.setProperty('--' + k, v + 'px')
const INK = '#102b35'
const GROUND = '#ece6fa'

const home = new DOMParser().parseFromString(await (await fetch('../')).text(), 'text/html')
const talk = home.querySelector('#ask-stop')
const own = (el) => el.lastChild.textContent.trim()
const question = own(talk.querySelector('.you'))
const [line, ...answers] = talk.querySelector('.run code').children
const { view, params } = JSON.parse(talk.dataset.picture)

const c = {
  hook: 0,
  type: 3,
  typed: 4.7,
  answer: 5,
  big: 6.3,
  picture: 12.6,
  play: 13.4,
  played: 18,
  end: 19,
}
const LENGTH = 22

document.head.append(
  Object.assign(document.createElement('style'), {
    textContent: `
    .label { position: absolute; left: ${LEFT}px; font: 600 36px/1 'DM Sans'; color: #5b3fa8 }
    .question { position: absolute; left: ${LEFT}px; width: 960px; font: 700 70px/1.02 var(--sign); letter-spacing: -.01em; color: ${INK} }
    .screen { position: absolute; left: ${LEFT - 18}px; width: ${W - 2 * LEFT + 36}px; padding: 34px 38px; background: ${INK}; color: #dbe8ec;
      font: 500 30px/1.5 'DejaVu Sans Mono', ui-monospace, monospace; letter-spacing: -.02em }
    .screen div { padding-left: 2ch; text-indent: -2ch }
    .screen .line { color: #ffd976; font-weight: 700; padding: 0; text-indent: 0 }
    .screen mark { background: none; color: inherit; border-radius: 6px; box-decoration-break: clone; -webkit-box-decoration-break: clone }
    .screen mark.on { background: #ffd976; color: ${INK}; box-shadow: 0 0 0 5px #ffd976 }
    .sheet { position: absolute; background: #fff; overflow: hidden }
    .sheet svg { display: block; width: 100%; height: 100% }`,
  }),
)

// Part 1: the question and the screen.
const front = make('front', $('#layers'))
front.style.visibility = 'visible'
const label = make('label', front, 'You ask your AI assistant')
const asked = make('question', front, question)
label.style.top = ASK + 'px'
asked.style.top = ASK + 50 + 'px'
const screen = make('screen', front)
screen.style.top = ASK + 232 + 'px'
const typed = make('line', screen)
for (const letter of '$ ' + line.textContent)
  typed.append(Object.assign(document.createElement('span'), { textContent: letter }))

// Three facts of the answer become large words. The number comes from the answer.
const facts = [
  [/(\d+) other capabilities stop too/, 'others\nstop too'],
  [/(\d+) capabilities are down longer/, 'are down\nfor too long'],
  [/work again after (\d+) hours/, 'hours until\nall work again'],
]
const rows = answers.map((el) => {
  const row = make('row', screen, el.textContent)
  for (const [i, [pattern]] of facts.entries()) {
    const m = el.textContent.match(pattern)
    if (!m) continue
    const mark = Object.assign(document.createElement('mark'), { textContent: m[0] })
    row.replaceChildren(el.textContent.slice(0, m.index), mark, el.textContent.slice(m.index + m[0].length))
    Object.assign(facts[i], { mark, number: m[1] })
  }
  return row
})
for (const f of facts) if (!f.number) throw new Error('no answer for ' + f[0])

const low = make('low', $('#type'))
low.style.setProperty('--top', ASK + 830 + 'px')
const big = speaker(low)
const STEP = (c.picture - c.big) / facts.length
facts.forEach((f, i) => {
  f.from = c.big + i * STEP
  big.words(f.from, f.from + STEP, [], { count: (t) => [Math.round(f.number * out(t / 0.5)), f[1]] })
})

// Part 2: the picture, hour by hour.
const { words, speak } = speaker($('#type'))
words(-1, c.type - 0.25, ['What if', 'payments', 'stop for', 'eight hours?'], {
  hook: true,
  small: 'Ask your AI assistant.',
})
words(c.picture + 0.25, c.end + 0.1, ['Then it draws', 'each hour.'])
const pane = { x: 40, y: ASK + 330, w: 1000, h: 926 }
const sheet = make('sheet', $('#layers'))
sheet.style.cssText = `left:${pane.x}px;top:${pane.y}px;width:${pane.w}px;height:${pane.h}px`
const last = Number(facts[2].number)
let hour
function show(now) {
  if (now === hour) return
  hour = now
  const scene = draw(kit.atlas, view, {
    ...{ width: 620, height: Math.round((620 * pane.h) / pane.w), params: { ...params, now } },
    ...{ theme: { ground: '#ffffff' }, fonts: 'atlas', frame: 'figure', legend: false, uid: 'talk' },
  })
  sheet.innerHTML = toSvg(scene, { ground: false })
}

window.seek = (t) => {
  document.body.style.background = GROUND
  // The question is large at first. Then it is the title of the screen.
  const come = out((t - c.type + 0.2) / 0.5)
  const go = ease(clamp((t - c.picture + 0.1) / 0.45))
  front.style.opacity = come * (1 - go)
  front.style.transform = `translateY(${(1 - come) * 60 - go * 90}px)`
  const letters = ((t - c.type) / (c.typed - c.type)) * typed.children.length
  ;[...typed.children].forEach((s, i) => (s.style.visibility = i < Math.max(2, letters) ? '' : 'hidden'))
  rows.forEach((row, i) => (row.style.visibility = t >= c.answer + i * 0.12 ? '' : 'hidden'))
  for (const f of facts) f.mark.className = t >= f.from && t < f.from + STEP ? 'on' : ''
  const k = ease(clamp((t - c.picture) / 0.7))
  sheet.style.visibility = k ? 'visible' : 'hidden'
  sheet.style.transform = `translateY(${(1 - k) * (H - pane.y)}px)`
  if (k) show(Math.round(clamp((t - c.play) / (c.played - c.play)) * last))
  speak(t, INK)
  big.speak(t, INK)
  card(t)
}
/** The end card opens as a circle, from the middle of the picture. */
function card(t) {
  const end = $('#end')
  const e = ease(clamp((t - c.end) / 0.8))
  end.style.visibility = e ? 'visible' : 'hidden'
  if (!e) return
  const at = `${W / 2}px ${pane.y + pane.h / 2}px`
  Object.assign(end.style, { inset: 0, clipPath: `circle(${e * Math.hypot(W, H)}px at ${at})` })
  const middle = H === 1350 ? -130 : -260
  end.querySelector('div').style.transform = `translateY(${middle}px)`
  end.querySelectorAll('p').forEach((p, i) => {
    const k = out((t - c.end - 0.65 - i * 0.2) / 0.5)
    p.style.top = H / 2 + middle + 190 + i * 96 + (1 - k) * 30 + 'px'
    p.style.opacity = k
  })
}
const free = $('#end p:last-of-type')
free.style.whiteSpace = 'pre'
free.textContent = 'Free and open source.\nThe bank is invented.'

await document.fonts.ready
window.length = LENGTH
window.ready = true
