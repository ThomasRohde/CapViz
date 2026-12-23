// One template: the live map with its views, and the three questions.
import { createAtlas, draw, embedFonts, mount, toSvg, viewOf } from '../lib/capviz.js'

const $ = (s) => document.querySelector(s)
const { id, ground, questions } = JSON.parse($('#template').textContent)
const atlas = createAtlas(await (await fetch(id + '.json')).json())

// A phone gets a narrow and tall drawing with short names. For each view: the width of the drawing, the
// smallest word that it shows in pixels, and its height as a part of its width.
const tall = {
  arrivals: [390, 10, 3.1],
  ascent: [420, 9, 3.1],
  autumn: [420, 9, 2.15],
  balance: [420, 9, 2.15],
  bedrock: [480, 9, 2.5],
  circuit: [480, 8.5, 2.9],
  clockwork: [420, 9, 2.15],
  compass: [560, 0, 1.3],
  constellations: [420, 9, 2.6],
  contact: [420, 9, 1.45],
  deep: [390, 10.5, 2.8],
  division: [420, 9, 2.4],
  eyes: [400, 9, 3.25],
  fog: [360, 10.5, 2.7],
  forecast: [480, 0, 2.2],
  fortress: [420, 9, 2.15],
  garden: [400, 9, 2],
  iceberg: [420, 9, 2.4],
  iris: [420, 9, 1.4],
  ladders: [390, 9, 1.9],
  loom: [480, 9, 2.2],
  map: [360, 10.5, 2.3],
  mobile: [480, 0, 1.7],
  orchard: [420, 9, 2.6],
  outage: [420, 8, 2.6],
  patchwork: [480, 9, 2.7],
  periodic: [520, 0, 2.1],
  pinball: [480, 0, 2.4],
  pulse: [560, 0, 2],
  receipt: [420, 0, 4.6],
  redline: [400, 8, 2.2],
  relief: [480, 9, 2.25],
  score: [540, 0, 2.2],
  sealevel: [360, 10.5, 2.8],
  shockwave: [400, 10.5, 1.65],
  spectrum: [400, 9, 3.1],
  table: [400, 8, 2.1],
  territory: [360, 10.5, 2.8],
  transit: [540, 0, 1.55],
  wordmap: [360, 10.5, 2],
  zipper: [480, 0, 1.6],
}
const phone = matchMedia('(max-width: 640px)')
/** The options for the size of this window. The style sheet reads the height. */
function sheet(element, view) {
  const [minWidth, minText, height] = tall[view] ?? [480, 9, 2.4]
  element.style.setProperty('--tall', height)
  return phone.matches
    ? { minWidth, minText, names: 'short' }
    : { minWidth: 860, minText: 0, names: 'full' }
}
// The land of a territory map stands on the colour of the page. The other views keep their own ground.
const onGround = (view) => (view === 'territory' ? { ...viewOf(view), ground: () => ground } : view)
const look = { fonts: 'atlas', theme: { ground } }
const mounted = []
/** One live drawing. */
function show(element, view, options) {
  const handle = mount(element, {
    model: atlas,
    view: onGround(view),
    fit: 'box',
    ...look,
    ...sheet(element, view),
    ...options,
  })
  mounted.push([element, handle])
  return handle
}
phone.addEventListener('change', () => {
  for (const [element, handle] of mounted) handle.update(sheet(element, handle.scene.view.id))
})

const address = (view, params) =>
  '../../atlas/?' + new URLSearchParams({ view, model: id, ...(params ?? {}) })

// The map and its views ---------------------------------------------------------------------------
const live = $('#live')
const say = $('#say')
const picks = [...document.querySelectorAll('.picks a')]
let finding = say.textContent
let selected = null

/** The line below the map: what a capability is, or what the view says. */
function describe(cap) {
  const node = cap && atlas.find(cap)
  say.textContent = node ? node.name + '. ' + (node.description ?? '') : finding
}
function dark(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  return r * 0.3 + g * 0.6 + b * 0.1 < 110
}

$('#map').replaceChildren()
const map = show($('#map'), picks[0].dataset.view, {
  controls: true,
  onSelect(cap) {
    selected = cap
    describe(cap)
  },
  onHover: (cap) => describe(cap ?? selected),
  onDraw(scene) {
    finding = scene.findings[0]?.text ?? ''
    describe(selected)
    $('#ask').textContent = scene.view.question
    $('#open').href = address(scene.view.id, scene.values)
    // The field round the map has the colour of the view.
    live.style.setProperty('--band', scene.ground)
    live.style.setProperty('--band-ink', dark(scene.ground) ? '#ffffff' : '#102b35')
  },
})

for (const pick of picks)
  pick.addEventListener('click', (e) => {
    // With a special key, the link opens the app as each other link does.
    if (e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    for (const p of picks) p.toggleAttribute('aria-current', false)
    pick.setAttribute('aria-current', 'true')
    pick.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const { view } = pick.dataset
    map.update({ view: onGround(view), ...sheet($('#map'), view) })
  })

$('#save').hidden = false
$('#save').addEventListener('click', async () => {
  const { view, values } = map.scene
  const css = await embedFonts(new URL('../fonts/fonts.css', import.meta.url))
  const poster = { ...look, params: values, frame: 'poster', width: 1500, height: 1000 }
  const url = URL.createObjectURL(
    new Blob([toSvg(draw(atlas, view, poster), { css })], { type: 'image/svg+xml' }),
  )
  const link = Object.assign(document.createElement('a'), { href: url, download: `${id}-${view.id}.svg` })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})

// The questions -----------------------------------------------------------------------------------
// Each answer draws itself shortly before the reader comes to it, and all of them before a print.
const waiting = new Set(document.querySelectorAll('[data-ask]'))
function answer(section) {
  if (!waiting.delete(section)) return
  near.unobserve(section)
  const { view, params } = questions[Number(section.dataset.ask)]
  show(section.querySelector('.ask-map'), view, {
    params,
    legend: !viewOf(view).follows,
    controls: view === 'shockwave',
    motion: 0,
  })
}
const near = new IntersectionObserver(
  (entries) => entries.forEach((e) => e.isIntersecting && answer(e.target)),
  { rootMargin: '600px' },
)
waiting.forEach((section) => near.observe(section))
addEventListener('beforeprint', () => waiting.forEach(answer))

document.documentElement.dataset.ready = ''
