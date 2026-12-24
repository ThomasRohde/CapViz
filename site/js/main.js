import { bank } from './bank.js'
import { clip } from './clip.js'
import { Story } from './story.js'
import './menu.js'
import './voice.js'

const $ = (s) => document.querySelector(s)
// The first drawings come together. The fonts must be there, because a view measures its names.
await Promise.all([
  document.fonts.ready,
  ...['territory', 'iris', 'map', 'shockwave', 'fog', 'sealevel'].map(bank.need),
])

// Facts in the text come from the model, not from this page.
const { facts } = bank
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
const opening = [
  'territory',
  'iris',
  'iceberg',
  'constellations',
  'sealevel',
  'autumn',
  'circuit',
  'balance',
  'eyes',
  'periodic',
  'shockwave',
].filter((id) => $(`.tile[data-view=${id}]`))
const story = new Story({
  root: $('#tale'),
  order: bank.order,
  color: bank.color,
  make: bank.make,
  load: bank.need,
  opening: opening.map((view) => ({ key: 'open-' + view, view, role: 'opening' })),
  chapters: [
    { key: 'map', view: 'map' },
    { key: 'territory', view: 'territory' },
    { key: 'iris', view: 'iris' },
    {
      key: 'shockwave',
      view: 'shockwave',
      params: bank.shock(0).params,
      drive(k) {
        const h = k <= 0.02 ? 0 : moment(168 ** Math.min(1, (k - 0.02) / 0.86))
        const state = bank.shock(h)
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
      params: bank.fog(0).params,
      drive(k) {
        const months = Math.round(Math.min(1, k / 0.88) * 24) / 2
        const state = bank.fog(months)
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
      params: bank.sea(0).params,
      drive(k) {
        const level = Math.round(Math.min(1, k / 0.88) * 65)
        const state = bank.sea(level)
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
  const v = bank.view(view)
  now.hidden = false
  $('#nowName').textContent = v.title
  $('#nowAsk').textContent = v.question
  $('#nowLink').href = bank.link(view)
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
const colours = [...document.querySelectorAll('main > *')].map((el) => {
  const { backgroundColor, color } = getComputedStyle(el)
  return [el, () => (el.id === 'tale' ? stageGround : [backgroundColor, color])]
})
const paint = () => {
  const here = colours.findLast(([el]) => el.getBoundingClientRect().top <= 32) ?? colours[0]
  const [ground, ink] = here[1]()
  bar.style.setProperty('--bar', ground)
  bar.style.setProperty('--bar-ink', ink)
}
addEventListener('scroll', paint, { passive: true })

clip()

// The sections below the story need the full library. It comes when the reader is near one of them.
let coming = false
const parts = new IntersectionObserver(
  async (entries) => {
    if (coming || !entries.some((e) => e.isIntersecting)) return
    coming = true
    const { rest } = await import('./rest.js').catch((e) => {
      // The network stopped, or the reader left the page and can come back. The next section tries again.
      console.warn(e)
      return {}
    })
    coming = !!rest
    if (!rest) return
    parts.disconnect()
    rest()
    document.documentElement.dataset.all = ''
  },
  { rootMargin: '150% 0px' },
)
for (const section of document.querySelectorAll('main > section')) parts.observe(section)

/**
 * Go to a place, and hold it while the sections above it get their pictures and grow. Safari does not
 * do this by itself. It ends when the reader does something, or when something else moves the page.
 */
function stay(el, block) {
  const off = new AbortController()
  let last
  const grow = new ResizeObserver(() => {
    if (last !== undefined && Math.abs(scrollY - last) > 2) return end()
    el.scrollIntoView({ behavior: 'instant', block })
    last = scrollY
  })
  const end = () => {
    grow.disconnect()
    off.abort()
  }
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    addEventListener(type, end, { passive: true, signal: off.signal })
  setTimeout(end, 4000)
  grow.observe($('#main'))
}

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
  stay(movie, 'center')
  watch()
})

await story.start()
// A link to a section, such as /#ask. After a reload, the browser knows the place of the reader better.
const asked = document.getElementById(location.hash.slice(1))
if (asked?.matches('main > section') && performance.getEntriesByType('navigation')[0]?.type === 'navigate')
  stay(asked, 'start')
document.documentElement.dataset.ready = ''
