// The pages of the guides: the search, a copy button on each block of code, the heading that the
// reader is at, and the live examples. Without this script, the text and the pictures are complete.
const root = new URL('../', import.meta.url).href

for (const box of document.querySelectorAll('.code')) {
  const tools = document.createElement('div')
  tools.className = 'tools'
  const name = document.createElement('span')
  name.textContent = box.dataset.code
  const copy = document.createElement('button')
  copy.type = 'button'
  copy.textContent = 'Copy'
  copy.addEventListener('click', async () => {
    const text = box.querySelector('textarea')?.value ?? box.querySelector('code').textContent
    await navigator.clipboard.writeText(text)
    copy.textContent = 'Copied'
    setTimeout(() => (copy.textContent = 'Copy'), 1500)
  })
  tools.append(copy)
  box.prepend(name, tools)
}

// The heading at the top of the window is the current one in the list.
const places = new Map(
  [...document.querySelectorAll('.guides ol a')].map((a) => [decodeURIComponent(a.hash.slice(1)), a]),
)
const heads = [...document.querySelectorAll('.prose > h2')]
let now
function mark() {
  const at = heads.findLast((h) => h.getBoundingClientRect().top < innerHeight * 0.3)
  if (at === now) return
  now = at
  for (const [id, a] of places) a.toggleAttribute('data-now', id === at?.id)
}
addEventListener('scroll', mark, { passive: true })
mark()

// An example starts when the reader comes near it.
const benches = document.querySelectorAll('.bench')
if (benches.length) {
  const { live } = await import('./docs-live.js')
  const near = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          near.unobserve(e.target)
          live(e.target)
        }
    },
    { rootMargin: '50% 0px' },
  )
  for (const b of benches) near.observe(b)
}

// The search -------------------------------------------------------------------------------------

const form = document.querySelector('.seek')
const input = form.querySelector('input')
const hits = form.querySelector('.hits')
form.hidden = false
let index
const load = () =>
  (index ??= fetch(root + 'docs/search.json')
    .then((r) => r.json())
    .then((list) =>
      list.map(([to, guide, title, text]) => ({
        ...{ to, guide, title, text },
        head: (title + ' ' + guide).toLowerCase(),
        low: text.toLowerCase(),
      })),
    ))

const literal = (word) => word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

/** The parts that have all words. A word in a heading counts more than one in the text. */
function find(list, words) {
  const starts = (text, word) => new RegExp('(^|[^\\p{L}\\p{N}])' + literal(word), 'u').test(text)
  return list
    .map((part) => {
      let score = 0
      for (const word of words) {
        const inHead = starts(part.head, word)
        const times = part.low.split(word).length - 1
        if (!inHead && !times) return null
        score += (inHead ? 40 : 0) + Math.min(times, 8) + (starts(part.low, word) ? 4 : 0)
      }
      return { part, score }
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((x) => x.part)
}
/** A few words before and after the first word that was found. */
function piece(part, words) {
  const at = Math.max(0, Math.min(...words.map((w) => part.low.indexOf(w)).filter((i) => i >= 0), 1e9))
  const from = at > 1e8 ? 0 : Math.max(0, part.text.lastIndexOf(' ', at - 40))
  const p = document.createElement('p')
  const text = (from ? '… ' : '') + part.text.slice(from, from + 130).trim() + ' …'
  const cut = new RegExp('(' + words.map(literal).join('|') + ')', 'gi')
  for (const [i, bit] of text.split(cut).entries())
    if (i % 2) {
      const mark = document.createElement('mark')
      mark.textContent = bit
      p.append(mark)
    } else p.append(bit)
  return p
}

async function seek() {
  const words = input.value.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) {
    hits.hidden = true
    return
  }
  const found = find(await load(), words)
  const count = document.createElement('p')
  count.setAttribute('role', 'status')
  count.textContent = found.length
    ? `${found.length} ${found.length === 1 ? 'result' : 'results'}`
    : 'Nothing has these words.'
  const list = document.createElement('ul')
  for (const part of found) {
    const a = document.createElement('a')
    a.href = root + part.to
    const title = document.createElement('strong')
    title.textContent = part.title
    const guide = document.createElement('span')
    guide.textContent = part.guide
    a.append(title, guide, piece(part, words))
    const li = document.createElement('li')
    li.append(a)
    list.append(li)
  }
  hits.replaceChildren(count, list)
  hits.hidden = false
  // On a phone, the box is low in the window, and the results would be below it.
  if (hits.getBoundingClientRect().top > innerHeight * 0.6) form.scrollIntoView({ block: 'start' })
}
input.addEventListener('focus', load, { once: true })
input.addEventListener('input', seek)
form.addEventListener('submit', (e) => {
  e.preventDefault()
  hits.querySelector('a')?.click()
})
hits.addEventListener('click', (e) => {
  if (e.target.closest('a')) hits.hidden = true
})
addEventListener('click', (e) => {
  if (!form.contains(e.target)) hits.hidden = true
})
addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.closest('input, textarea, select')) {
    e.preventDefault()
    input.focus()
  }
  if (!form.contains(e.target)) return
  if (e.key === 'Escape') {
    hits.hidden = true
    input.focus()
  }
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (!step || hits.hidden) return
  e.preventDefault()
  const all = [input, ...hits.querySelectorAll('a')]
  all[(all.indexOf(e.target) + step + all.length) % all.length].focus()
})
document.documentElement.dataset.ready = ''
