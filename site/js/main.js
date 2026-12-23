import { kit } from './kit.js'
import { Story } from './story.js'
import { viewer, wall } from './wall.js'
import { hall } from './hall.js'
import { yours } from './yours.js'
import { sources } from './sources.js'
import { listen } from './listen.js'
import { clip } from './clip.js'
import './voice.js'

const $ = (s) => document.querySelector(s)
await document.fonts.ready

// Facts in the text come from the model, not from this page.
const { facts } = kit
for (const el of document.querySelectorAll('[data-fact]')) {
  const v = facts[el.dataset.fact]
  el.textContent = ['now', 'target'].includes(el.dataset.fact) ? v.toFixed(1) : Math.round(v)
}

// The opening and the story
const span = (h) =>
  h < 1
    ? 'capabilities feel it now'
    : h < 2
      ? 'capabilities feel it in one hour'
      : h < 24
        ? `capabilities feel it in ${Math.floor(h)} hours`
        : h < 48
          ? 'capabilities feel it in one day'
          : h < 167
            ? `capabilities feel it in ${Math.floor(h / 24)} days`
            : 'capabilities feel it in one week'
const opening = ['territory', 'iris', 'sealevel', 'periodic', 'shockwave', 'fog', 'transit', 'relief']
const story = new Story({
  root: $('#tale'),
  order: kit.order,
  color: kit.color,
  make: kit.make,
  opening: opening.map((view) => ({ key: 'open-' + view, view, role: 'opening' })),
  chapters: [
    { key: 'map', view: 'map' },
    { key: 'territory', view: 'territory' },
    { key: 'iris', view: 'iris' },
    {
      key: 'shockwave',
      view: 'shockwave',
      params: kit.shock(0).params,
      drive(k) {
        const h = k <= 0.02 ? 0 : 168 ** Math.min(1, (k - 0.02) / 0.86)
        const state = kit.shock(h)
        return {
          id: state.count + span(h),
          params: state.params,
          tell() {
            $('#shockCount').textContent = state.count
            $('#shockTime').textContent =
              state.count === 1 ? span(h).replace('ies feel', 'y feels') : span(h)
          },
        }
      },
    },
    {
      key: 'fog',
      view: 'fog',
      params: kit.fog(0).params,
      drive(k) {
        const months = Math.round(Math.min(1, k / 0.88) * 24) / 2
        const state = kit.fog(months)
        return {
          id: months,
          params: state.params,
          tell() {
            const m = Math.floor(months)
            $('#fogCount').textContent = state.count
            $('#fogTime').textContent = !m
              ? 'values are still good today'
              : `values are still good after ${m} ${m === 1 ? 'month' : 'months'}`
          },
        }
      },
    },
    {
      key: 'sealevel',
      view: 'sealevel',
      params: kit.sea(0).params,
      drive(k) {
        const level = Math.round(Math.min(1, k / 0.88) * 65)
        const state = kit.sea(level)
        return {
          id: level,
          params: state.params,
          tell() {
            $('#seaCount').textContent = state.count
          },
        }
      },
    },
  ],
})
const now = $('#now')
const bar = document.querySelector('.bar')
let stageGround = ['#fff', '#102b35']
story.onturn = ({ view }) => {
  const v = kit.view(view)
  now.hidden = false
  $('#nowName').textContent = v.title
  $('#nowAsk').textContent = v.question
  $('#nowLink').href = kit.link(view)
}
story.onstep = (i) => (now.hidden = i !== 0)
story.onground = (...colors) => {
  stageGround = colors
  paint()
}
const hold = $('#hold')
const label = () => {
  hold.toggleAttribute('data-paused', story.paused)
  hold.setAttribute('aria-label', story.paused ? 'Play the views' : 'Pause the views')
}
hold.addEventListener('click', () => {
  story.paused = !story.paused
  label()
  if (!story.paused) story.next()
})
label()

// The bar takes the colours of the section below it.
const sections = [
  ['#tale', () => stageGround],
  ['#film', () => ['#0e2430', '#fff']],
  ['#views', () => ['#fff', '#102b35']],
  ['#app', () => ['#bfe3ea', '#102b35']],
  ['#templates', () => ['#fff6dd', '#102b35']],
  ['#score', () => ['#ffcf4a', '#102b35']],
  ['#yours', () => ['#087961', '#fff']],
  ['#games', () => ['#17302b', '#fff']],
  ['#code', () => ['#fff', '#102b35']],
  ['#posters', () => ['#f4f1ec', '#102b35']],
  ['.last', () => ['#102b35', '#fff']],
].map(([s, colors]) => [$(s), colors])
const paint = () => {
  const here = sections.findLast(([el]) => el.getBoundingClientRect().top <= 32) ?? sections[0]
  const [ground, ink] = here[1]()
  bar.style.setProperty('--bar', ground)
  bar.style.setProperty('--bar-ink', ink)
}
addEventListener('scroll', paint, { passive: true })

const open = viewer({ views: kit.views, live: kit.live, link: kit.link })
wall({ views: kit.views, picture: kit.picture, open, support: kit.support, fields: kit.fields })
hall({
  root: $('#posters'),
  picture: kit.picture,
  open,
  posters: ['territory', 'periodic', 'transit', 'garden', 'loom', 'shockwave', 'mobile', 'sealevel'].map(
    kit.view,
  ),
})
for (const id of ['territory', 'transit', 'sealevel', 'periodic']) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'button'
  b.textContent = kit.view(id).title
  b.addEventListener('click', () => kit.save(kit.poster(id), `capviz-${id}.svg`))
  $('#prints').append(b)
}
yours({ kit })
sources()
listen({ kit, palette: kit.palette })
clip()

const movie = $('#movie')
const play = $('#play')
play.hidden = false
movie.controls = false
play.addEventListener('click', () => {
  movie.controls = true
  movie.play()
  movie.focus()
})
movie.addEventListener('play', () => (play.hidden = true))

await story.start()
document.documentElement.dataset.ready = ''
