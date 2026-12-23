// One page below /views/. The HTML already has a still picture and the text. This script puts the live
// view in the place of the picture, and keeps the address, the sentences and the links up to date.
import { createAtlas, fromTable, mount, parseTable, viewOf } from '../lib/capviz.js'
import { figure, sentences } from './view-figure.js'
import { finder } from './view-find.js'
import { sheet } from './view-sheet.js'

const $ = (s) => document.querySelector(s)
const setup = JSON.parse($('#setup').textContent)
const view = setup.ground ? { ...viewOf(setup.view), ground: () => setup.ground } : viewOf(setup.view)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const phone = matchMedia('(max-width: 640px)')
/** The drawing for this window. A phone has its own shape, names and smallest text. */
const shape = () => ({ minText: 0, names: 'full', ...(phone.matches ? setup.narrow : setup.large) })

// The live view -----------------------------------------------------------------------------------

const [channel, choices] = setup.choose ?? []
const [moving, from] = setup.play ?? []
const given = new URLSearchParams(location.search)
const by = 'by-' + channel
/** What the reader changed. The address holds the same words as an address of the app. */
const state = new URLSearchParams()
const wanted = choices?.includes(given.get(by)) ? given.get(by) : choices?.[0]

const host = $('#live')
const stage = document.createElement('div')
let atlas
let handle
let drawn
let lit = null
let playing = false

let late
function address(values) {
  for (const [k, v] of Object.entries(values)) state.set(k, v)
  $('#app').href =
    '../../atlas/?' +
    new URLSearchParams([['view', setup.view], ...(setup.other ? [['model', setup.sample]] : []), ...state])
  // A browser permits only some changes of the address in a short time, and a slider makes many.
  clearTimeout(late)
  late = setTimeout(() => history.replaceState(null, '', here()), 200)
}
const here = () => location.pathname + (state.size ? '?' + state : '') + location.hash

let news
/** Say the result one time, when the reader or the slider has stopped. */
function announce() {
  clearTimeout(news)
  news = setTimeout(() => {
    const number = $('#number')
    $('#news').textContent = (number ?? $('#found li'))?.textContent.trim().replace(/\s+/g, ' ') ?? ''
  }, 700)
}

/** The sentences come from the library, and they change with the drawing. */
function tell(scene) {
  drawn = scene
  const number = figure(scene, atlas)
  if (number) {
    $('#number output').textContent = number.value
    $('#number span').textContent = number.text
  }
  // The value beside a slider would speak at each step. The slider itself already says it.
  for (const out of stage.querySelectorAll('output')) out.setAttribute('aria-live', 'off')
  // Nobody can read sentences that change many times in a second. They come back at the end.
  if (playing) return
  const list = $('#found')
  const found = sentences(scene)
  found.forEach((f, i) => {
    const item = list.children[i] ?? list.appendChild(document.createElement('li'))
    let button = item.querySelector('button')
    if (!f.nodes.length) {
      item.textContent = f.text
      return
    }
    if (!button) {
      button = document.createElement('button')
      button.type = 'button'
      button.title = 'Show it on the map'
      button.addEventListener('click', () => light(lit === i ? null : i))
      item.replaceChildren(button)
    }
    if (button.textContent !== f.text) button.textContent = f.text
    button.setAttribute('aria-pressed', String(lit === i))
  })
  while (list.children.length > found.length) list.lastChild.remove()
  // The list can grow, but a shorter sentence does not move the page below it.
  if (handle)
    list.style.minHeight = Math.max(list.offsetHeight, parseFloat(list.style.minHeight) || 0) + 'px'
}

/** Show the capabilities of one sentence. All others become pale. */
function light(i) {
  lit = i
  handle.update({ highlight: i === null ? null : sentences(drawn)[i].nodes })
  tell(drawn)
}

/** Put the live view in the place of the still picture. */
async function live() {
  const model = await (await fetch(new URL(`../models/${setup.sample}.json`, import.meta.url))).json()
  atlas = createAtlas(model)
  const own = Object.fromEntries([...given].filter(([k]) => !k.startsWith('by-') && k !== 'focus'))
  // A drawing with a slider starts by itself one time, unless the address asks for one moment.
  const plays = moving && !calm.matches && given.get(moving) === null

  handle = mount(stage, {
    atlas,
    view,
    params: { ...setup.params, ...own },
    ...(channel ? { encode: { [channel]: wanted } } : {}),
    ...shape(),
    focus: given.get('focus'),
    fonts: 'atlas',
    controls: true,
    onDraw: (scene) => scene && tell(scene),
    onParams: (values) => {
      if (lit !== null) light(null)
      address(values)
      announce()
    },
    onFocus: (id) => {
      state.delete('focus')
      address(id ? { focus: id } : {})
    },
  })
  for (const [k, v] of given) if (k === by || k === 'focus' || k in drawn.values) state.set(k, v)
  if (state.size) address({})

  if (channel) {
    const label = document.createElement('label')
    const select = document.createElement('select')
    for (const id of choices) select.append(new Option(atlas.measures.get(id).label, id))
    select.value = wanted
    select.addEventListener('change', () => {
      light(null)
      handle.update({ encode: { [channel]: select.value }, motion: calm.matches ? 0 : 500 })
      address({ [by]: select.value })
      announce()
    })
    label.append(view.channels.find((c) => c.key === channel).label, select)
    // The library fills its own row of controls, so this one stands beside it.
    const row = document.createElement('div')
    row.className = 'cv-controls'
    row.append(label)
    stage.append(row)
  }
  if (setup.search)
    [...stage.querySelectorAll('.cv-controls')].at(-1).append(
      finder(
        (text, most) => atlas.search(text, most),
        (id) => handle.reveal(id),
      ),
    )
  /** On a phone, a tall picture hides what is below it, so the controls come first. */
  const order = () => {
    const rows = [...stage.querySelectorAll('.cv-controls')]
    if (phone.matches) stage.prepend(...rows)
    else stage.querySelector('.cv-stage').after(...rows)
  }
  order()
  host.replaceChildren(stage)
  move()
  addEventListener('resize', () => ($('#found').style.minHeight = ''))
  phone.addEventListener('change', () => {
    order()
    handle.update({ ...shape(), motion: 0 })
  })
  if (!plays) return
  // Wait until the reader can see the drawing.
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return
      seen.disconnect()
      play()
    },
    { threshold: 0.2 },
  )
  seen.observe(stage)
}

/** Move the slider from its first value to the value of the page. A touch or a key stops it. */
function play() {
  const end = Number(setup.params[moving])
  const time = 2600
  const stop = new AbortController()
  let start
  playing = true
  const done = (value) => {
    playing = false
    stop.abort()
    if (value === undefined) tell(drawn)
    else handle.update({ params: { [moving]: value } })
    announce()
  }
  for (const type of ['pointerdown', 'keydown', 'focusin'])
    host.addEventListener(type, () => done(), { signal: stop.signal, capture: true })
  // Paper cannot move, so it gets the last moment.
  addEventListener('beforeprint', () => done(end), { signal: stop.signal })
  let last
  const tick = (now) => {
    if (!playing) return
    start ??= now
    const t = Math.min(1, (now - start) / time)
    const value = Math.round(from + (end - from) * t)
    if (value !== last) handle.update({ params: { [moving]: value }, motion: 0 })
    last = value
    if (t < 1) requestAnimationFrame(tick)
    else done(end)
  }
  requestAnimationFrame(tick)
}

/**
 * Some views move slowly when nobody touches them. The library stops that for a reader who asks for
 * less motion. Here it also stops outside the window, and at a button.
 */
function move() {
  const button = $('#move')
  if (!button) return
  let on = true
  let seen = true
  const show = () => handle.update({ alive: on && seen })
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting
    show()
  }).observe(stage)
  button.addEventListener('click', () => {
    on = !on
    button.textContent = on ? 'Stop the movement' : 'Start the movement'
    show()
  })
  button.disabled = false
}

/** A large sample comes when the reader wants to go into it: a button, or a mouse on the picture. */
function wait() {
  const button = $('#wake')
  const still = host.querySelector('.still')
  return new Promise((done) => {
    button.hidden = false
    button.addEventListener('click', () => {
      button.textContent = 'One moment'
      done(true)
    })
    still.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && done(false))
  })
}
if (setup.wait && !given.size)
  wait().then(async (clicked) => {
    await live()
    if (clicked) stage.querySelector('.cv-stage').focus({ preventScroll: true })
  })
else if (setup.sample) await live()

// Copy and send -----------------------------------------------------------------------------------

async function copy(text, button) {
  const before = (button.dataset.text ??= button.textContent)
  try {
    await navigator.clipboard.writeText(text)
    button.textContent = 'Copied'
  } catch {
    button.textContent = 'Your browser does not permit this. Select the text'
  }
  setTimeout(() => (button.textContent = before), 2200)
}

const share = $('#share')
if (share) share.hidden = false
share?.addEventListener('click', async () => {
  // A phone has its own window to send a link. Other computers copy it.
  if (navigator.share && phone.matches)
    try {
      return await navigator.share({ title: document.title, url: location.origin + here() })
    } catch (error) {
      if (error.name === 'AbortError') return
    }
  await copy(location.origin + here(), share)
  if (share.textContent === 'Copied') share.textContent = 'The link is copied'
})

// The sheet, or the smallest model ----------------------------------------------------------------

const rows = $('#rows')
const cells = (row) => [...row.cells].map((c) => c.textContent.trim().replace(/\s+/g, ' '))
const text = () =>
  rows ? [...rows.rows].map((r) => cells(r).join('\t')).join('\n') : $('#json').textContent
const read = () => (rows ? fromTable(parseTable(text()), { name: 'Bakery' }) : setup.model)

function small() {
  const place = $('#own')
  const box = document.createElement('div')
  // The same shape in fewer units gives larger text on a phone, and the page does not move.
  const units = phone.matches ? 2 / 3 : 1
  const { width, height } = setup.small
  const picture = mount(box, {
    model: read(),
    view,
    width: width * units,
    height: height * units,
    fonts: 'atlas',
    motion: 0,
    alive: false,
  })
  place.replaceChildren(box)
  if (!rows) return
  let wait
  sheet(rows, () => {
    clearTimeout(wait)
    wait = setTimeout(() => {
      try {
        picture.update({ model: read() })
      } catch {
        // A row without a name stops the drawing. The next key can repair it.
      }
    }, 160)
  })
}
if (setup.small) {
  $('#copyRows').addEventListener('click', (e) => copy(text(), e.target))
  new IntersectionObserver(
    ([entry], watch) => {
      if (!entry.isIntersecting) return
      watch.disconnect()
      small()
    },
    { rootMargin: '400px' },
  ).observe($('#own'))
}

// The code. Without the script, all ways are below each other. ------------------------------------

const ways = [...document.querySelectorAll('.way')]
const tabs = document.createElement('div')
tabs.className = 'tabs'
tabs.setAttribute('role', 'group')
tabs.setAttribute('aria-label', 'Ways to use the view')
const pick = (i) => {
  ways.forEach((w, k) => (w.hidden = k !== i))
  ;[...tabs.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)))
}
ways.forEach((way, i) => {
  const title = way.querySelector('h3')
  title.hidden = true
  const tab = document.createElement('button')
  tab.type = 'button'
  tab.textContent = title.textContent
  tab.addEventListener('click', () => pick(i))
  tabs.append(tab)
  const button = way.querySelector('.link')
  button.addEventListener('click', () => copy(way.querySelector('code').textContent, button))
})
$('#ways').prepend(tabs)
pick(0)
document.documentElement.dataset.ready = ''
