// Stop one system of the bank at nine in the morning, and let the hours go by. The library simulates the
// failure, and the Outage view shows it. The clock, the count and the sentence are at the same hour.
import { simulate } from '../lib/capviz.js'
import { near } from './near.js'

const $ = (s) => document.querySelector(s)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const phone = matchMedia('(max-width: 820px)')

/** Systems that fail in different ways. A name that the model does not have is left out. */
const systems = ['security-centre', 'service-desk', 'payment-hub', 'data-warehouse', 'customer-platform']
const repair = 8
/** Somebody helps the capabilities that wait for each other, this many hours after the repair. */
const help = 4
const morning = 9
/** The time of one hour, in milliseconds. */
const pace = 300

const many = (n) => `${n} ${n === 1 ? 'capability' : 'capabilities'}`
const clock = (hour) => {
  const h = morning + hour
  return `${String(Math.floor(h) % 24).padStart(2, '0')}:${h % 1 ? '30' : '00'}`
}
const dayOf = (hour) =>
  ['on the first day', 'on the next day'][Math.floor((morning + hour) / 24)] ?? 'on the third day'

export function stop({ atlas, live }) {
  const range = $('#stopHour')
  const play = $('#stopPlay')
  const items = systems.flatMap((id) => atlas.sets.get('systems').items.find((i) => i.id === id) ?? [])
  let system
  let run
  let end
  let handle
  let frame = 0
  let seen = false

  const sentence = (hour, down) => {
    const { name } = system
    if (hour === 0) return `${name} stops, and ${many(down)} with it.`
    if (hour < repair) return `The repair is ready at ${clock(repair)}.`
    if (hour === repair)
      return `${name} works again, but ${many(down)} ${down === 1 ? 'is' : 'are'} still down.`
    if (down)
      return `The repair was ready at ${clock(repair)}, but ${many(down)} ${down === 1 ? 'is' : 'are'} still down.`
    const saved = run.saved.length
    return (
      `All work again, ${(end - repair).toLocaleString('en-GB')} hours after the repair.` +
      (saved ? ` A buffer saved ${many(saved)}.` : '')
    )
  }
  const show = (hour) => {
    const down = run.at(hour).down.length
    range.value = hour
    range.setAttribute('aria-valuetext', `${clock(hour)} ${dayOf(hour)}, ${many(down)} down`)
    $('#stopClock').textContent = clock(hour)
    $('#stopDay').textContent = dayOf(hour)
    $('#stopTells').textContent = sentence(hour, down)
    handle.update({
      motion: 0,
      params: { system: 'systems/' + system.id, hours: repair, help: String(help), now: hour },
    })
  }
  const halt = () => {
    cancelAnimationFrame(frame)
    frame = 0
    play.setAttribute('data-paused', '')
    play.setAttribute('aria-label', 'Let the hours go by')
  }
  const go = () => {
    let from = Number(range.value) >= end ? 0 : Number(range.value)
    const start = performance.now()
    let last
    play.removeAttribute('data-paused')
    play.setAttribute('aria-label', 'Stop the clock')
    const tick = (now) => {
      const hour = Math.min(end, Math.floor((from + (now - start) / pace) * 2) / 2)
      if (hour !== last) show((last = hour))
      if (hour >= end) halt()
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }
  const pick = (item, start) => {
    halt()
    system = item
    run = simulate(atlas, { fail: { id: 'systems/' + item.id, hours: repair }, coldStart: help })
    end = Math.max(repair, ...run.outages.map((o) => o.stops.at(-1).to ?? run.until))
    range.max = end
    for (const b of $('#stopWhat').children) b.setAttribute('aria-pressed', String(b.value === item.id))
    // Without movement, the full picture is there at once.
    show(calm.matches ? end : 0)
    if (start && !calm.matches) go()
  }

  near($('#stop'), () => {
    // The drawing has fewer units than the screen has pixels, so its names are large.
    handle = live(
      $('#stopSheet'),
      'outage',
      phone.matches ? { minWidth: 480, minText: 9.5, names: 'short' } : { width: 1040 },
    )
    $('#stopWhat').replaceChildren(
      ...items.map((item) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.value = item.id
        b.textContent = item.name
        b.addEventListener('click', () => pick(item, true))
        return b
      }),
    )
    pick(items[0])
    $('#stopRow').hidden = false
    range.addEventListener('input', () => {
      halt()
      show(Number(range.value))
    })
    play.addEventListener('click', () => (frame ? halt() : go()))
    new IntersectionObserver(
      ([entry]) => {
        // It starts one time by itself, when the reader can see most of it, and it stops out of sight.
        if (entry.intersectionRatio >= 0.45 && !seen) {
          seen = true
          if (!calm.matches) go()
        }
        if (!entry.isIntersecting && frame) halt()
      },
      { threshold: [0, 0.45] },
    ).observe($('#stopSheet'))
  })
}
