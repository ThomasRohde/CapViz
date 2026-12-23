// The wall of views, and the viewer that opens when you select one.
const large = new Set(['territory', 'sealevel'])
const $ = (s) => document.querySelector(s)

export function wall({ views, picture, open, support, fields }) {
  const root = $('#wall')
  const tiles = new Map()
  for (const view of views) {
    const tile = document.createElement('button')
    tile.type = 'button'
    tile.className = 'tile' + (large.has(view.id) ? ' large' : '')
    const ask = document.createElement('b')
    ask.textContent = view.question
    const art = document.createElement('span')
    art.className = 'art'
    const name = document.createElement('span')
    name.className = 'name'
    const title = document.createElement('span')
    title.textContent = view.title
    const needs = document.createElement('span')
    name.append(title, needs)
    tile.append(ask, art, name)
    tile.addEventListener('click', () => open(view.id))
    root.append(tile)
    tiles.set(view.id, { tile, art, needs, view })
  }
  const more = document.createElement('a')
  more.className = 'tile more'
  more.href = 'atlas/'
  more.innerHTML = '<b>See all of them move in the app.</b>'
  // The last tile fills the last row, for each number of columns. A large tile takes four places.
  const places = views.length + 3 * views.filter((v) => large.has(v.id)).length
  for (const columns of [2, 3, 4])
    more.style.setProperty('--rest-' + columns, (-places % columns) + columns)
  root.append(more)

  // Draw a view a short time before its tile comes into sight.
  const near = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          near.unobserve(e.target)
          const { art, tile, view } = tiles.get(e.target.dataset.view)
          const drawn = picture(art, view.id)
          tile.style.setProperty('--ground', drawn.ground)
          tile.style.setProperty('--tile-ink', drawn.ink)
        }
    },
    { rootMargin: '60% 0px' },
  )
  for (const [id, { tile }] of tiles) {
    tile.dataset.view = id
    near.observe(tile)
  }

  // The data chips. The library itself says which views a model supports.
  const have = $('#have')
  const chip = (id, label, fixed) => {
    const l = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.id = 'have-' + id
    box.checked = true
    box.disabled = !!fixed
    box.value = id
    l.append(box, label)
    have.append(l)
    return box
  }
  chip('names', 'Names', true)
  const boxes = fields.map((f) => chip(f.id, f.label))
  const update = () => {
    const missing = boxes.filter((b) => !b.checked).map((b) => b.value)
    const state = support(missing)
    let count = 0
    for (const [id, { tile, needs }] of tiles) {
      const ready = state.get(id)
      tile.classList.toggle('shut', !ready.ok)
      needs.textContent = ready.ok ? '' : 'Needs ' + ready.needs
      count += ready.ok
    }
    $('#openCount').textContent =
      count === tiles.size ? `All ${count} views are open.` : `${count} of ${tiles.size} views are open.`
  }
  have.addEventListener('change', update)
  update()
}

export function viewer({ views, live, link }) {
  const dialog = $('#viewer')
  const sheet = $('#viewerSheet')
  let handle
  let i = 0
  const show = (n) => {
    i = (n + views.length) % views.length
    const view = views[i]
    handle = live(sheet, view.id, handle)
    dialog.style.setProperty('--ground', handle.scene.ground)
    dialog.style.setProperty('--tile-ink', handle.scene.ink)
    $('#viewerName').textContent = view.title
    $('#viewerAsk').textContent = view.question
    $('#viewerOpen').href = link(view.id)
    $('#viewerMore').href = `views/${view.id}/`
    $('#viewerVoice').dataset.voice = 'view/' + view.id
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
    show(views.findIndex((v) => v.id === id))
  }
}
