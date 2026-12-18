import { frames, layout, renderSvg } from './dist/index.js'

const options = document.querySelectorAll('[data-model]')
const frame = document.querySelector('#frame')
const caption = document.querySelector('#caption')
const image = document.querySelector('#example')
const zoom = document.querySelector('#zoom')
const save = document.querySelector('#save')
const open = document.querySelector('#open')
let active

function enlarge(on) {
  image.classList.toggle('large', on)
  zoom.textContent = on ? 'Fit map' : 'Zoom in'
  image.parentElement.scrollTo(0, 0)
}
zoom.addEventListener('click', () => enlarge(!image.classList.contains('large')))

async function show(choice) {
  active?.abort()
  const controller = new AbortController()
  active = controller
  for (const button of options) button.setAttribute('aria-pressed', String(button === choice))
  const id = choice.dataset.model
  const target = frame.value
  open.href = 'workbench/?' + new URLSearchParams({ model: id, frame: target })
  save.hidden = true
  caption.textContent = 'Drawing ' + choice.textContent.trim() + '…'
  try {
    const response = await fetch('data/' + id + '.json', { signal: controller.signal })
    if (!response.ok) throw Error()
    const model = await response.json()
    if (active !== controller) return
    const map = layout(model, { frame: frames[target] })
    const svg = new Blob([renderSvg(map)], { type: 'image/svg+xml' })
    if (image.src.startsWith('blob:')) URL.revokeObjectURL(image.src)
    image.width = map.width
    image.height = map.height
    image.alt = model.name + ' capability map'
    image.src = URL.createObjectURL(svg)
    image.hidden = false
    enlarge(false)
    save.href = image.src
    save.download = 'capviz-' + id + '-' + target.replace(':', 'x') + '.svg'
    save.hidden = false
    caption.textContent = map.name
    const count = document.createElement('span')
    count.textContent = map.nodes.length + ' capabilities'
    caption.append(count)
  } catch {
    if (active !== controller) return
    image.hidden = true
    caption.textContent = 'Could not load this map. Select a model to retry.'
  }
}

for (const button of options) button.addEventListener('click', () => show(button))
const refresh = () => show(document.querySelector('[data-model][aria-pressed=true]'))
frame.addEventListener('change', refresh)
refresh()
