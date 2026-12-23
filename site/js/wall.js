// The wall of views, and the viewer that opens when you select one. tools/site/wall.mjs makes the
// tiles with their pictures. This script adds the filter, and draws the large tiles from the model.
const $ = (s) => document.querySelector(s)
const wide = matchMedia('(min-width: 821px)')

export function wall({ sketch, open, support }) {
  const root = $('#wall')
  const tiles = new Map([...root.querySelectorAll('.tile[data-view]')].map((el) => [el.dataset.view, el]))
  root.addEventListener('click', (e) => {
    const tile = e.target.closest('.tile[data-view]')
    // A tile is a link to the page of the view, so a new tab still works.
    if (!tile || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    open(tile.dataset.view)
  })

  // The large tiles get a sharp drawing with its slow movements in the place of the picture. A phone
  // keeps the pictures. One drawing can need a third of a second, so each one waits for its turn, and
  // all of them wait while the page scrolls.
  const queue = new Set()
  const visible = new Set()
  let moved = 0
  let waiting = 0
  addEventListener('scroll', () => (moved = performance.now()), { passive: true })
  const work = () => {
    waiting = 0
    const [tile] = queue
    if (!tile) return
    if (wide.matches && performance.now() - moved > 140) {
      queue.delete(tile)
      const art = tile.querySelector('.art')
      sketch(art, tile.dataset.view, getComputedStyle(tile).getPropertyValue('--ground'))
      art.classList.add('drawn')
    }
    wait()
  }
  const wait = () => (waiting ||= setTimeout(() => (window.requestIdleCallback ?? setTimeout)(work), 90))
  const seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      target.classList.toggle('cv-alive', isIntersecting)
      if (isIntersecting) visible.add(target)
      else visible.delete(target)
    }
    fill()
  })
  // A closed tile keeps its pale picture, and the words about its data can take the room.
  const fill = () => {
    queue.clear()
    for (const tile of visible) if (!tile.matches('.shut') && !tile.querySelector('svg')) queue.add(tile)
    if (queue.size && wide.matches) wait()
  }
  for (const tile of root.querySelectorAll('.tile.large')) seen.observe(tile)

  // The data chips. The library itself says which views a model supports.
  const have = $('#have')
  const update = () => {
    const missing = [...have.querySelectorAll('input:not(:checked)')].map((b) => b.value)
    const state = support(missing)
    let count = 0
    for (const [id, tile] of tiles) {
      const ready = state.get(id)
      tile.classList.toggle('shut', !ready.ok)
      tile.querySelector('.name > :last-child').textContent = ready.ok ? '' : 'Needs ' + ready.needs
      count += ready.ok
    }
    $('#openCount').textContent =
      count === tiles.size ? `All ${count} views are open.` : `${count} of ${tiles.size} views are open.`
    // On a phone, the open views come first in each row.
    for (const row of root.querySelectorAll('.tiles')) row.scrollTo({ left: 0 })
    fill()
  }
  have.addEventListener('change', update)
  // The reader can be faster than the library.
  if (have.querySelector('input:not(:checked)')) update()
  return [...tiles.keys()]
}

export function viewer({ order, view, live, link }) {
  const dialog = $('#viewer')
  const sheet = $('#viewerSheet')
  let handle
  let i = 0
  const show = (n) => {
    i = (n + order.length) % order.length
    const { id, title, question } = view(order[i])
    handle = live(sheet, id, handle)
    dialog.style.setProperty('--ground', handle.scene.ground)
    dialog.style.setProperty('--tile-ink', handle.scene.ink)
    $('#viewerName').textContent = title
    $('#viewerAsk').textContent = question
    $('#viewerOpen').href = link(id)
    $('#viewerMore').href = `views/${id}/`
    $('#viewerVoice').dataset.voice = 'view/' + id
  }
  const close = () => dialog.close()
  $('#viewerPrev').addEventListener('click', () => show(i - 1))
  $('#viewerNext').addEventListener('click', () => show(i + 1))
  $('#viewerClose').addEventListener('click', close)
  dialog.addEventListener('close', () => {
    handle?.destroy()
    handle = null
    document.documentElement.style.overflow = ''
  })
  dialog.addEventListener('keydown', (e) => {
    // The arrow keys also move a selection inside a view, and a slider.
    if (e.target.closest('select, input, .cv-stage')) return
    if (e.key === 'ArrowRight') show(i + 1)
    if (e.key === 'ArrowLeft') show(i - 1)
  })
  return (id) => {
    dialog.showModal()
    document.documentElement.style.overflow = 'hidden'
    show(order.indexOf(id))
  }
}
