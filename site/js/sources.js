// The code section. Each example is a file. The page shows the file, and then
// runs it, so the picture beside the code comes from that code.
const $ = (s) => document.querySelector(s)
const files = [
  ['Start', 'names.js'],
  ['Your field names', 'fields.js'],
  ['In Node', 'node.js'],
  ['Your own view', 'view.js'],
]
const library = new URL('../lib/capviz.js', import.meta.url).href

// Colour the comments and the strings. This is all that short examples need.
function paint(code, text) {
  code.textContent = ''
  for (const part of text.split(/(\/\/.*|'(?:[^'\\\n]|\\.)*')/)) {
    const kind = part.startsWith('//') ? 's' : part.startsWith("'") ? 'i' : null
    if (!kind) code.append(part)
    else {
      const el = document.createElement(kind)
      el.textContent = part
      code.append(el)
    }
  }
}

export function sources() {
  const sheet = $('#codeSheet')
  const code = $('#source')
  const loaded = new Map()
  let shown = 0
  const load = async (name) => {
    if (!loaded.has(name))
      loaded.set(name, (await fetch(new URL('examples/' + name, import.meta.url))).text())
    return loaded.get(name)
  }
  const run = async (text, turn) => {
    const out = document.createElement('div')
    out.id = 'map'
    const log = document.createElement('pre')
    sheet.replaceChildren(out, log)
    // Node reads and writes files. Here, a file that is written goes on the page.
    const bench = {
      model: await (await fetch(new URL('../models/retail-bank.json', import.meta.url))).text(),
      write: (svg) => (out.innerHTML = svg),
      log: (line) => log.append(line + '\n'),
    }
    if (turn !== shown) return
    globalThis.capvizExample = bench
    const files = `const readFileSync = () => capvizExample.model, writeFileSync = (_, svg) => capvizExample.write(svg);`
    const body = text
      .replace(/import \{[^}]*\} from 'node:fs'/, files)
      .replaceAll("from 'capviz'", `from '${library}'`)
      .replaceAll('console.log', 'capvizExample.log')
      .replaceAll("fetch('models/", `fetch('${new URL('../models/', import.meta.url).href}`)
    const url = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }))
    try {
      await import(url)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const show = async (i) => {
    const turn = ++shown
    buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)))
    const text = await load(files[i][1])
    if (turn !== shown) return
    paint(code, text)
    code.parentElement.scrollTop = 0
    await run(text, turn)
  }
  const buttons = files.map(([label], i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.addEventListener('click', () => show(i))
    $('#codeTabs').append(b)
    return b
  })
  const copy = $('#copy')
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent)
      copy.textContent = 'Copied'
    } catch {
      // The browser refused. The reader can still copy the selected text.
      getSelection().selectAllChildren(code)
      copy.textContent = 'Selected. Copy it now'
    }
    setTimeout(() => (copy.textContent = 'Copy'), 3000)
  })
  new IntersectionObserver(
    (entries, self) => {
      if (!entries.some((e) => e.isIntersecting)) return
      self.disconnect()
      show(0)
    },
    { rootMargin: '60% 0px' },
  ).observe($('#code'))
}
