// The live map of the large model: 3,073 capabilities in five levels. The model is a file of 700 KB, so
// it comes when the reader is one screen away.
import { near } from './near.js'
import { finder } from './view-find.js'

const $ = (s) => document.querySelector(s)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const phone = matchMedia('(max-width: 820px)')

/** The flight ends in two small capabilities of level 5, far from each other, and then at the full map. */
const flight = ['5.3.1.5.1', '11.5.6.3.1', null]
/** The movement needs time to be read, and so does the place at its end. */
const pace = 5200
const rest = 1500

export function large(load) {
  const root = $('#large')
  const host = $('#deepMap')
  const fly = $('#deepFly')
  const count = $('#deepCount')
  const path = $('#deepPath')
  let handle
  let turn = 0
  let moving = false
  let drawn

  const shape = () => (phone.matches ? { minWidth: 390, minText: 10.5, names: 'short' } : { minWidth: 860 })
  const seconds = (ms) => (Math.max(10, ms) / 1000).toFixed(2)

  // The number and the path follow each step of a movement.
  const tell = () => {
    if (handle.scene === drawn) return
    drawn = handle.scene
    count.textContent = drawn.places.size.toLocaleString('en-GB')
    const { full } = handle.atlas
    const at = handle.focus ? full.path(full.find(handle.focus)) : []
    const key = at.map((n) => n.id).join('/')
    if (path.dataset.at === key) return
    path.dataset.at = key
    path.replaceChildren(
      ...[null, ...at].map((n, i) => {
        const item = document.createElement('li')
        const name = n?.name ?? full.name
        if (i === at.length) item.append(name)
        else {
          const button = document.createElement('button')
          button.type = 'button'
          button.className = 'link'
          button.textContent = name
          button.addEventListener('click', () => (stop(), handle.open(n?.id ?? null)))
          item.append(button)
        }
        return item
      }),
    )
    // On a phone, the path is longer than the window. The end is where the reader is.
    path.scrollLeft = path.scrollWidth
  }
  const watch = () => {
    if (!seen) return
    tell()
    requestAnimationFrame(watch)
  }
  let seen = false

  const label = (on) => (fly.textContent = on ? 'Stop the flight' : 'Fly into one capability')
  /** Stop where the map is now. */
  const stop = () => {
    if (!turn) return
    turn = 0
    label(false)
    handle.update({ motion: undefined })
    // A step of the zoom to the same place ends the movement here.
    if (moving) handle.zoomBy(1)
    moving = false
  }
  const wait = (ms) => new Promise((done) => setTimeout(done, ms))
  const start = async () => {
    const mine = (turn = performance.now())
    label(true)
    const { full } = handle.atlas
    handle.select(null)
    // The number, the path and the map are in the window together.
    $('#large .where').scrollIntoView({ block: 'start' })
    for (const id of flight) {
      if (calm.matches) {
        // No movement: one level at a time.
        const way = id ? full.path(full.find(id)).slice(0, -1) : [null]
        for (const n of way) {
          handle.open(n?.id ?? null)
          await wait(rest)
          if (turn !== mine) return
        }
        handle.select(id)
      } else {
        handle.update({ motion: pace })
        moving = true
        if (id) handle.reveal(id)
        else handle.open(null)
        await wait(pace)
        if (turn !== mine) return
        moving = false
      }
      await wait(rest)
      if (turn !== mine) return
    }
    stop()
  }

  near(root, async () => {
    const { createAtlas, mount } = await import('../lib/capviz.js')
    const model = await load('universal-bank')
    const t0 = performance.now()
    const atlas = createAtlas(model)
    const t1 = performance.now()
    const stage = document.createElement('div')
    stage.className = 'live'
    host.append(stage)
    handle = mount(stage, {
      atlas,
      view: 'deep',
      theme: { base: 'dark', ground: '#0e2430' },
      fonts: 'atlas',
      fit: 'box',
      legend: false,
      path: false,
      ...shape(),
    })
    const t2 = performance.now()
    host.classList.add('ready')
    $('#deepTime').textContent =
      `Your browser read the model in ${seconds(t1 - t0)} seconds and drew this map in ${seconds(t2 - t1)}.`
    $('#deepSays').textContent = `of ${atlas.total.toLocaleString('en-GB')} capabilities are on the screen`
    const search = finder(
      (text, most) => atlas.search(text, most),
      (id) => (stop(), handle.reveal(id)),
    )
    search.querySelector('input').placeholder = 'fraud detection'
    $('#deepTools').prepend(search)
    for (const [id, by] of [
      ['#deepIn', 2],
      ['#deepOut', 0.5],
    ])
      $(id).addEventListener('click', () => (stop(), handle.zoomBy(by)))
    $('#deepTools').hidden = false
    fly.addEventListener('click', () => (turn ? stop() : start()))
    fly.disabled = false
    // The reader takes over with a touch, the wheel or a key.
    for (const type of ['pointerdown', 'wheel', 'keydown'])
      stage.addEventListener(type, () => stop(), { capture: true, passive: true })
    phone.addEventListener('change', () => handle.update({ ...shape(), motion: 0 }))
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting === seen) return
      seen = entry.isIntersecting
      if (seen) watch()
      else stop()
    }).observe(host)
  })
}
