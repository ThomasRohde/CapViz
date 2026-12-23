// One page below /views/. The HTML already has a still picture and the text. This script puts the live
// view in the place of the picture, and keeps the address, the sentences and the links up to date.
import { createAtlas, fromTable, mount, parseTable, viewOf } from '../lib/capviz.js'
import { figure, sentences } from './view-figure.js'

const $ = (s) => document.querySelector(s)
const setup = JSON.parse($('#setup').textContent)
const view = setup.ground ? { ...viewOf(setup.view), ground: () => setup.ground } : viewOf(setup.view)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const phone = matchMedia('(max-width: 640px)')
const size = ([width, height]) => ({ width, height })

// The live view -----------------------------------------------------------------------------------

const [channel, choices] = setup.choose ?? []
const given = new URLSearchParams(location.search)
const by = 'by-' + channel
/** What the reader changed. The address holds the same words as an address of the app. */
const state = new URLSearchParams()
const wanted = choices?.includes(given.get(by)) ? given.get(by) : choices?.[0]

let handle
let drawn
let lit = null

let late
function address(values) {
  for (const [k, v] of Object.entries(values)) state.set(k, v)
  $('#app').href = '../../atlas/?' + new URLSearchParams([['view', setup.view], ...state])
  // A browser permits only some changes of the address in a short time, and a slider makes many.
  clearTimeout(late)
  late = setTimeout(() => history.replaceState(null, '', here()), 200)
}
const here = () => location.pathname + (state.size ? '?' + state : '') + location.hash

/** The sentences come from the library, and they change with the drawing. */
function tell(scene) {
  drawn = scene
  const number = figure(scene, handle?.atlas ?? atlas)
  if (number) {
    $('#number output').textContent = number.value
    $('#number span').textContent = number.text
  }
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
}

/** Show the capabilities of one sentence. All others become pale. */
function light(i) {
  lit = i
  handle.update({ highlight: i === null ? null : sentences(drawn)[i].nodes })
  tell(drawn)
}

const model = await (await fetch(new URL('../models/retail-bank.json', import.meta.url))).json()
const atlas = createAtlas(model)
const host = $('#live')
const stage = document.createElement('div')
const own = Object.fromEntries([...given].filter(([k]) => !k.startsWith('by-')))
// A drawing with a slider starts by itself one time, unless the address asks for one moment.
const [moving, from] = setup.play ?? []
const plays = moving && !calm.matches && given.get(moving) === null

// A narrow window can also have its own names and its own smallest letter.
const form = () =>
  phone.matches
    ? { ...size(setup.narrow), ...setup.look }
    : { ...size(setup.large), ...(setup.look && { names: 'full', minText: 0 }) }

handle = mount(stage, {
  atlas,
  view,
  params: { ...setup.params, ...own },
  ...(channel ? { encode: { [channel]: wanted } } : {}),
  ...form(),
  fonts: 'atlas',
  controls: true,
  onDraw: (scene) => scene && tell(scene),
  onParams: (values) => {
    if (lit !== null) light(null)
    address(values)
  },
})
let playing = false
for (const [k, v] of given) if (k === by || k in drawn.values) state.set(k, v)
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
  })
  label.append(view.channels.find((c) => c.key === channel).label, select)
  // The library fills its own row of controls, so this one stands beside it.
  const row = document.createElement('div')
  row.className = 'cv-controls'
  row.append(label)
  stage.append(row)
}
host.replaceChildren(stage)
phone.addEventListener('change', () => handle.update({ ...form(), motion: 0 }))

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
    if (value !== undefined) handle.update({ params: { [moving]: value } })
  }
  for (const type of ['pointerdown', 'keydown', 'focusin'])
    host.addEventListener(type, () => done(), { signal: stop.signal, capture: true })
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
if (plays) {
  // Wait until the reader can see the drawing.
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return
      seen.disconnect()
      play()
    },
    { threshold: 0.4 },
  )
  seen.observe(stage)
}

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
share.hidden = false
share.addEventListener('click', async () => {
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
$('#copyRows').addEventListener('click', (e) => copy(text(), e.target))

function small() {
  const place = $('#own')
  const box = document.createElement('div')
  const picture = mount(box, { model: read(), view, ...size(setup.small), fonts: 'atlas', motion: 0 })
  place.replaceChildren(box)
  if (!rows) return
  for (const cell of rows.tBodies[0].querySelectorAll('td')) {
    cell.contentEditable = 'plaintext-only'
    if (cell.contentEditable !== 'plaintext-only') cell.contentEditable = 'true'
    cell.setAttribute('role', 'textbox')
    cell.setAttribute('aria-label', `${cell.dataset.name}, ${cell.parentNode.cells[1].textContent}`)
    cell.spellcheck = false
  }
  let wait
  rows.addEventListener('input', () => {
    clearTimeout(wait)
    wait = setTimeout(() => {
      try {
        picture.update({ model: read() })
      } catch {
        // A row without a name stops the drawing. The next key can repair it.
      }
    }, 160)
  })
  // Enter goes down, as in a sheet.
  rows.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const cell = e.target.closest('td')
    cell?.parentNode.nextElementSibling?.cells[cell.cellIndex]?.focus()
  })
}
new IntersectionObserver(
  ([entry], watch) => {
    if (!entry.isIntersecting) return
    watch.disconnect()
    small()
  },
  { rootMargin: '400px' },
).observe($('#own'))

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
