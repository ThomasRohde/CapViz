// Live examples. The text in the box is a real program: it runs in a frame of its own, with the same
// library that a reader gets. A change in the text gives a new frame. The last good picture stays
// until the new one is ready, and also when the new text has a fault.
import { guard } from './docs-loops.js'
import { paint } from './docs-paint.js'

const root = new URL('../', import.meta.url).href
const site = 'https://thomasrohde.github.io/CapViz/'

// The frame tells the page about each line of console.log, each fault, its height and its first drawing.
// The page shows a fault below the picture, so it is not an error of the page itself. A loop can write
// many lines at once, and then only the first ones go to the page.
const watch = `
const tell = (kind, value) => parent.postMessage({ capviz: frameElement.id, kind, value }, '*')
const text = (v) => (typeof v === 'string' ? v : JSON.stringify(v) ?? String(v))
let lines = 0
console.log = (...all) => {
  if (!lines++) setTimeout(() => (lines = 0))
  if (lines <= 200) tell('log', all.map(text).join(' '))
}
let since = 0
let turns = 0
window.capvizGoesOn = () => {
  const now = performance.now()
  if (!turns++) {
    since = now
    setTimeout(() => (turns = 0))
  }
  if (turns > 200 && now - since > 2500) throw new Error('A loop in this code does not stop.')
  return true
}
addEventListener('error', (e) => {
  e.preventDefault()
  tell('fault', e.message ?? 'A file did not load: ' + (e.target.src ?? ''))
}, true)
addEventListener('unhandledrejection', (e) => {
  e.preventDefault()
  tell('fault', String(e.reason?.message ?? e.reason))
})
addEventListener('DOMContentLoaded', () => {
  const size = () => tell('height', Math.ceil(document.body.getBoundingClientRect().height))
  const look = () => {
    if (!document.querySelector('svg')) return
    seen.disconnect()
    new ResizeObserver(size).observe(document.body)
    size()
    const stage = document.querySelector('.cv-stage')
    tell('ground', stage ? stage.style.backgroundColor : document.querySelector('.cv-ground')?.getAttribute('fill'))
    tell('drawn')
  }
  const seen = new MutationObserver(look)
  seen.observe(document, { childList: true, subtree: true })
  look()
})
`
const style = `
body { display: flow-root; margin: 0; font: 16px/1.5 'DM Sans', 'Segoe UI', Arial, sans-serif; color: #102b35; }
#map > svg { display: block; width: 100%; height: auto; }
button:not(.cv-play) { min-height: 44px; margin: 8px; padding: 0 18px; border: 0; border-radius: 6px; background: #087961;
  color: #fff; font: 650 16px 'DM Sans', sans-serif; cursor: pointer; }
button:not(.cv-play):disabled { background: #e1e8ea; color: #46606a; cursor: default; }
`
const imports = {
  imports: { '@trohde/capviz': root + 'lib/capviz.js', '@trohde/capviz/models/': root + 'models/' },
}

function program(code, language) {
  const head = `<base href="${root}"><style>${style}</style><script>{${watch}}</script>`
  if (language === 'html')
    return (
      head +
      code
        .replaceAll(site, root)
        .replace(/(<script[^>]*>)([\s\S]*?)(<\/script>)/g, (_, a, own, b) => a + guard(own) + b)
    )
  return `<!doctype html><html lang="en">${head}<link rel="stylesheet" href="${root}fonts/fonts.css">
<script type="importmap">${JSON.stringify(imports)}</script>
<div id="map"></div><script type="module">${guard(code).replaceAll('</script', '<\\/script')}</script></html>`
}

let count = 0
const open = new Map()
addEventListener('message', ({ data, source }) => {
  const run = open.get(data?.capviz)
  if (run && source === run.frame.contentWindow) run.hear(data.kind, data.value)
})

export function live(bench) {
  const language = bench.dataset.live
  const box = bench.querySelector('.code')
  const pre = box.querySelector('pre')
  const code = pre.querySelector('code')
  const sheet = bench.querySelector('.sheet')
  const first = code.textContent

  const said = bench.querySelector('.said')
  const fault = bench.querySelector('.fault')

  let shown = null
  let next = null
  function run(text) {
    if (next) stop(next)
    const frame = document.createElement('iframe')
    frame.id = 'live' + ++count
    frame.title = 'The picture that this code makes'
    frame.className = 'next'
    const lines = []
    const own = { frame, lines }
    own.hear = (kind, value) => {
      if (kind === 'height') frame.style.height = value + 'px'
      else if (kind === 'ground') own.ground = value
      else if (kind === 'log') {
        lines.push(value)
        if (own === shown) say(lines)
      } else if (kind === 'fault') {
        fault.textContent = value
        if (own === next) {
          stop(own)
          next = null
        }
      } else if (own === next) {
        // The old picture goes away only now.
        next = null
        clearTimeout(own.wait)
        if (shown) stop(shown)
        for (const still of sheet.querySelectorAll(':scope > :not(iframe)')) still.remove()
        frame.className = ''
        shown = own
        fault.textContent = ''
        bench.querySelector('.result').style.setProperty('--sheet', own.ground ?? '#fff')
        say(lines)
        bench.dataset.state = 'ready'
      }
    }
    own.wait = setTimeout(() => {
      if (own === next) fault.textContent = 'This code draws nothing yet.'
    }, 8000)
    next = own
    open.set(frame.id, own)
    frame.srcdoc = program(text, language)
    sheet.append(frame)
  }
  function stop(own) {
    clearTimeout(own.wait)
    open.delete(own.frame.id)
    own.frame.remove()
  }
  function say(lines) {
    said.hidden = !lines.length
    said.textContent = lines.slice(-12).join('\n')
  }

  // The text box lies on top of the coloured code and has the same letters, so the reader sees both
  // the colours and the cursor.
  const edit = document.createElement('textarea')
  edit.setAttribute('aria-label', 'The code of this example. Change it, and the picture changes.')
  for (const [k, v] of [
    ['autocapitalize', 'off'],
    ['autocomplete', 'off'],
    ['spellcheck', 'false'],
    ['wrap', 'off'],
  ])
    edit.setAttribute(k, v)
  edit.value = first
  pre.removeAttribute('tabindex')
  pre.append(edit)

  const back = document.createElement('button')
  back.type = 'button'
  back.textContent = 'Undo my changes'
  back.hidden = true
  box.querySelector('.tools').prepend(back)

  let timer
  const change = (wait) => {
    code.innerHTML = paint(edit.value, language) + '\n'
    back.hidden = edit.value === first
    clearTimeout(timer)
    timer = setTimeout(() => run(edit.value), wait)
  }
  edit.addEventListener('input', () => change(500))
  back.addEventListener('click', () => {
    edit.value = first
    change(0)
    edit.focus()
  })
  run(first)
}
