import { kit } from './kit.js'
import { Story } from './story.js'
import { viewer, wall } from './wall.js'
import { yours } from './yours.js'
import { sources } from './sources.js'
import { listen } from './listen.js'
import { clip } from './clip.js'
import './menu.js'
import './voice.js'

const $ = (s) => document.querySelector(s)
await document.fonts.ready

// Facts in the text come from the model, not from this page.
const { facts } = kit
for (const el of document.querySelectorAll('[data-fact]')) {
  const v = facts[el.dataset.fact]
  el.textContent = ['now', 'target'].includes(el.dataset.fact) ? v.toFixed(1) : Math.round(v)
}

// The opening and the story. The count is exact for the time beside it: up to three days the time
// goes in hours, and after that in full days.
const moment = (h) => (h < 72 ? Math.floor(h) : Math.floor(h / 24) * 24)
const span = (h) =>
  'capabilities feel it ' +
  (h < 1
    ? 'now'
    : h < 2
      ? 'in one hour'
      : h < 72
        ? `in ${h} hours`
        : h < 168
          ? `in ${h / 24} days`
          : 'in one week')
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
        const h = k <= 0.02 ? 0 : moment(168 ** Math.min(1, (k - 0.02) / 0.86))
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

// The bar takes the colours of the section below it, from the style of that section.
const sections = [...document.querySelectorAll('main > *')].map((el) => {
  const { backgroundColor, color } = getComputedStyle(el)
  return [el, () => (el.id === 'tale' ? stageGround : [backgroundColor, color])]
})
const paint = () => {
  const here = sections.findLast(([el]) => el.getBoundingClientRect().top <= 32) ?? sections[0]
  const [ground, ink] = here[1]()
  bar.style.setProperty('--bar', ground)
  bar.style.setProperty('--bar-ink', ink)
}
addEventListener('scroll', paint, { passive: true })

const open = viewer({ views: kit.views, live: kit.live, link: kit.link })
wall({ views: kit.views, picture: kit.picture, open, support: kit.support, fields: kit.fields })
sources()
clip()
// These two draw a map when they start. They wait until the reader comes near.
const near = (selector, start) =>
  new IntersectionObserver(
    (entries, self) => {
      if (!entries.some((e) => e.isIntersecting)) return
      self.disconnect()
      start()
    },
    { rootMargin: '100% 0px' },
  ).observe($(selector))
near('#yours', () => yours({ kit }))
near('#score', () => listen({ kit, palette: kit.palette }))

const prints = $('#prints')
for (const id of ['territory', 'transit', 'sealevel', 'periodic']) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'link'
  b.textContent = kit.view(id).title
  b.addEventListener('click', () => kit.save(kit.poster(id), `capviz-${id}.svg`))
  prints.append(' ', b)
}
prints.hidden = false

const movie = $('#movie')
const play = $('#play')
const watch = () => {
  movie.controls = true
  movie.play()
  movie.focus({ preventScroll: true })
}
play.hidden = false
movie.controls = false
play.addEventListener('click', watch)
movie.addEventListener('play', () => (play.hidden = true))
// The film is far below the opening. The link goes there without a long movement, and starts it.
$('#watch').addEventListener('click', (e) => {
  e.preventDefault()
  $('#film').scrollIntoView({ behavior: 'instant' })
  watch()
})

await story.start()
document.documentElement.dataset.ready = ''
