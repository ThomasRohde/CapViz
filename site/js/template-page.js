// One template: the live map with its views, and the three questions.
import { createAtlas, draw, embedFonts, mount, toSvg, viewOf } from '../lib/capviz.js'

const $ = (s) => document.querySelector(s)
const { id, ground, questions } = JSON.parse($('#template').textContent)
const atlas = createAtlas(await (await fetch(id + '.json')).json())

// In a narrow window, a view is drawn for a smaller sheet, so that its words stay large.
const narrow = matchMedia('(max-width: 640px)')
const minWidth = () => (narrow.matches ? 620 : 860)
// The land of a territory map stands on the colour of the page. The other views keep their own ground.
const onGround = (view) => (view === 'territory' ? { ...viewOf(view), ground: () => ground } : view)
const common = () => ({ model: atlas, fonts: 'atlas', fit: 'box', theme: { ground }, minWidth: minWidth() })
const mounted = []
narrow.addEventListener('change', () => mounted.forEach((m) => m.update({ minWidth: minWidth() })))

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
const map = mount('#map', {
  ...common(),
  view: onGround(picks[0].dataset.view),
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
mounted.push(map)

for (const pick of picks)
  pick.addEventListener('click', (e) => {
    // With a special key, the link opens the app as each other link does.
    if (e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    for (const p of picks) p.toggleAttribute('aria-current', false)
    pick.setAttribute('aria-current', 'true')
    pick.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    map.update({ view: onGround(pick.dataset.view) })
  })

$('#save').hidden = false
$('#save').addEventListener('click', async () => {
  const { view, values } = map.scene
  const css = await embedFonts(new URL('../fonts/fonts.css', import.meta.url))
  const poster = { ...common(), params: values, frame: 'poster', width: 1500, height: 1000 }
  const url = URL.createObjectURL(
    new Blob([toSvg(draw(atlas, view, poster), { css })], { type: 'image/svg+xml' }),
  )
  const link = Object.assign(document.createElement('a'), { href: url, download: `${id}-${view.id}.svg` })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})

// The questions -----------------------------------------------------------------------------------
// Each answer draws itself shortly before the reader comes to it.
const near = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue
      near.unobserve(target)
      const { view, params } = questions[Number(target.dataset.ask)]
      const answer = mount(target.querySelector('.ask-map'), {
        ...common(),
        view: onGround(view),
        params,
        legend: !viewOf(view).follows,
        controls: view === 'shockwave',
        motion: 0,
      })
      mounted.push(answer)
    }
  },
  { rootMargin: '600px' },
)
for (const section of document.querySelectorAll('[data-ask]')) near.observe(section)

document.documentElement.dataset.ready = ''
