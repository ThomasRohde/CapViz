// A file of the reader: open it here, look at it, and take it back as a PowerPoint deck. All the work
// is in the browser. The library loads its code for Office files only when a file comes.
import { mount, createAtlas, openFile, overview, toDeck, viewOf, views } from '../lib/capviz.js'

const $ = (s) => document.querySelector(s)
const phone = matchMedia('(max-width: 640px)')

/** The first views that a new model gets. A view that the data does not open is left out. */
const first = [
  'map',
  'territory',
  'iris',
  'constellations',
  'iceberg',
  'autumn',
  'transit',
  'eyes',
  'balance',
]
const tabsMost = 6
/** Atlas keeps the model of the reader below this name. See app/state.ts. */
const storage = 'capviz-atlas-model'

export function files({ save }) {
  const input = $('#file')
  const sample = $('#fileTry')
  const result = $('#fileResult')
  const tabs = $('#fileViews')
  const note = $('#fileNote')
  const deck = $('#fileDeck')
  const app = $('#fileApp')
  let handle
  let model
  let name
  let ready = []
  let view

  const say = (text, bad) => {
    note.textContent = text
    note.classList.toggle('bad', !!bad)
  }
  const show = (id) => {
    view = id
    const options = {
      view,
      theme: 'light',
      ...(phone.matches ? { minWidth: 420, minText: 10, names: 'short' } : {}),
    }
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.value === id))
    if (handle) handle.update({ atlas: model.atlas, ...options })
    else
      handle = mount($('#fileSheet'), {
        atlas: model.atlas,
        ...options,
        fonts: 'atlas',
        fit: 'box',
        legend: !phone.matches,
      })
    app.href = 'atlas/?' + new URLSearchParams({ view, model: 'own' })
  }

  const read = async (file) => {
    say('One moment')
    note.scrollIntoView({ block: 'start' })
    try {
      const opened = await openFile(file, file.name)
      const atlas = createAtlas(opened.model)
      if (!atlas.nodes.length) throw new Error('This file has no capabilities')
      model = { atlas, data: opened.model }
      name = file.name.replace(/\.\w+$/, '')
      ready = overview(atlas)
        .filter((v) => v.ready)
        .map((v) => v.view)
      // A model with more names than one map can show starts with the map that you can zoom.
      const best = [...(atlas.total > 200 ? ['deep'] : []), ...first].filter((id) => ready.includes(id))
      tabs.replaceChildren(
        ...best.slice(0, tabsMost).map((id) => {
          const b = document.createElement('button')
          b.type = 'button'
          b.value = id
          b.textContent = viewOf(id).title
          b.addEventListener('click', () => show(id))
          return b
        }),
      )
      result.hidden = false
      show(best[0] ?? ready[0])
      const sheet = opened.sheet ? `, sheet “${opened.sheet}”` : ''
      const levels = atlas.levels.length
      // As in the library: the count of a large model has all levels, and the count of a small one has
      // only the last level.
      const count = atlas.total > 200 ? atlas.total : atlas.leaves.length
      say(
        `${file.name}${sheet}: ${count.toLocaleString('en-GB')} capabilities in ${levels} ${levels === 1 ? 'level' : 'levels'}. ` +
          (ready.length === views.length
            ? `All ${views.length} views are open.`
            : `${ready.length} of ${views.length} views are open.`),
      )
    } catch (error) {
      const end = /[.!?]$/.test(error.message) ? '' : '.'
      say(
        `${file.name} does not open. ${error.message}${end} Use a file of the type .xlsx, .xml, .archimate, .csv or .json.`,
        true,
      )
    }
  }

  input.addEventListener('change', () => {
    const [file] = input.files
    // The same file can come again after a change.
    input.value = ''
    if (file) read(file)
  })
  sample.addEventListener('click', async () => {
    sample.disabled = true
    const data = await (await fetch('templates/retail-bank/retail-bank.xlsx')).blob()
    await read(new File([data], 'retail-bank.xlsx'))
    sample.disabled = false
  })

  // A file can land on each part of the page. Without this, the browser opens it in the place of the page.
  const cover = $('#dropAll')
  const holds = (e) => e.dataTransfer?.types.includes('Files')
  addEventListener('dragenter', (e) => holds(e) && (cover.hidden = false))
  addEventListener('dragover', (e) => holds(e) && e.preventDefault())
  addEventListener('dragleave', (e) => e.relatedTarget || (cover.hidden = true))
  addEventListener('drop', (e) => {
    cover.hidden = true
    if (!holds(e)) return
    e.preventDefault()
    if (e.dataTransfer.files[0]) read(e.dataTransfer.files[0])
  })

  deck.addEventListener('click', async () => {
    const before = deck.textContent
    deck.disabled = true
    let slides = 0
    try {
      const list = [view, ...first].filter((id, i, all) => ready.includes(id) && all.indexOf(id) === i)
      const file = await toDeck(model.atlas, {
        views: list,
        onProgress(done, all) {
          deck.textContent = `Making the deck, ${Math.round((100 * done) / all)}%`
          // Each slide has two steps, and the first slide of the deck has none.
          slides = all / 2 + 1
        },
      })
      save(file, name + '.pptx')
      say(`${name}.pptx is ready. It has ${slides} slides.`)
    } catch (error) {
      say('The deck is not ready. ' + error.message, true)
    }
    deck.textContent = before
    deck.disabled = false
  })
  app.addEventListener('click', (e) => {
    try {
      localStorage.setItem(storage, JSON.stringify(model.data))
    } catch {
      e.preventDefault()
      say('This browser does not keep the model for the app. Open the app and drop the file there.', true)
    }
  })
}
