// The pages of the guides: the search, a copy button on each block of code, the heading that the
// reader is at, and the live examples. Without this script, the text and the pictures are complete.
const root = new URL('../', import.meta.url).href

for (const box of document.querySelectorAll('.code')) {
  const copy = document.createElement('button')
  copy.type = 'button'
  copy.textContent = 'Copy'
  let timer
  const say = (text, time) => {
    copy.textContent = text
    clearTimeout(timer)
    timer = setTimeout(() => (copy.textContent = 'Copy'), time)
  }
  copy.addEventListener('click', async () => {
    const edit = box.querySelector('textarea')
    const code = box.querySelector('code')
    try {
      await navigator.clipboard.writeText(edit?.value ?? code.textContent)
      say('Copied', 1500)
    } catch {
      // The browser refuses, for example in a frame. The reader can copy a selected text without us.
      if (edit) {
        edit.focus()
        edit.select()
      } else getSelection().selectAllChildren(code)
      say('Selected. Copy it with your keyboard', 6000)
    }
  })
  box.querySelector('.tools').append(copy)
}

// The heading at the top of the window is the current one in the list.
const places = new Map(
  [...document.querySelectorAll('.guides ol a')].map((a) => [decodeURIComponent(a.hash.slice(1)), a]),
)
const heads = [...document.querySelectorAll('.prose > h2')]
const guides = document.querySelector('.guides')
let now
function mark() {
  const at = heads.findLast((h) => h.getBoundingClientRect().top < innerHeight * 0.3)
  if (at === now) return
  now = at
  for (const [id, a] of places) a.toggleAttribute('data-now', id === at?.id)
  // A long guide has more headings than the list can show, so the list goes along.
  const link = places.get(at?.id)
  if (!link?.offsetHeight || guides.scrollHeight <= guides.clientHeight) return
  const [list, own] = [guides.getBoundingClientRect(), link.getBoundingClientRect()]
  if (own.top < list.top + 40 || own.bottom > list.bottom - 80)
    guides.scrollTop += own.top - list.top - list.height / 2
}
addEventListener('scroll', mark, { passive: true })
mark()

// An example starts when the reader comes near it. The search does not wait for the examples, and without them their
// still pictures stay.
const benches = document.querySelectorAll('.bench')
function examples({ live }) {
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
if (benches.length) import('./docs-live.js').then(examples, () => {})

// The search -------------------------------------------------------------------------------------

const form = document.querySelector('.seek')
const input = form.querySelector('input')
const hits = form.querySelector('.hits')
form.hidden = false
let index
async function read() {
  const r = await fetch(root + 'docs/search.json')
  if (!r.ok) throw new Error(r.status)
  const list = await r.json()
  return list.map(([to, guide, title, text]) => ({
    ...{ to, guide, title, text },
    head: (title + ' ' + guide).toLowerCase(),
    low: text.toLowerCase(),
  }))
}
/** The index, or nothing when it did not load. The next search tries again. */
async function load() {
  try {
    return await (index ??= read())
  } catch {
    index = undefined
  }
}

const literal = (word) => word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')

/**
 * The parts that have all words. A word in a heading counts more than one in the text. A message that
 * a reader pastes also has the names of the reader, so maybe no part has all words. Then the parts
 * come that have the most of its words next to each other.
 */
function find(list, words) {
  const starts = (text, word) => new RegExp('(^|[^\\p{L}\\p{N}])' + literal(word), 'u').test(text)
  const pairs = words.slice(1).map((word, i) => words[i] + ' ' + word)
  const known = list.map((part) => {
    let [score, count] = [0, 0]
    for (const word of words) {
      const inHead = starts(part.head, word)
      const times = part.low.split(word).length - 1
      if (inHead || times) count++
      score += (inHead ? 40 : 0) + Math.min(times, 8) + (starts(part.low, word) ? 4 : 0)
    }
    return { part, score, count, near: pairs.filter((pair) => part.low.includes(pair)).length }
  })
  const all = known.filter((x) => x.count === words.length).sort((a, b) => b.score - a.score)
  const nearest = known
    .filter((x) => x.near && x.count >= words.length / 2)
    .sort((a, b) => b.near - a.near || b.count - a.count || b.score - a.score)
  return {
    parts: (all.length ? all : nearest.slice(0, 4)).slice(0, 12).map((x) => x.part),
    all: !!all.length,
  }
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
  const asked = input.value
  // Quotation marks and full stops come along when a reader pastes a message.
  const words = asked
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^["'“”‘’(]+|["'“”‘’).,:;?]+$/g, ''))
    .filter(Boolean)
  if (!words.length) {
    hits.hidden = true
    return
  }
  const all = await load()
  // While the index came, the reader wrote more, or went away.
  if (input.value !== asked || !form.contains(document.activeElement)) return
  const found = all ? find(all, words) : { parts: [] }
  const count = document.createElement('p')
  count.setAttribute('role', 'status')
  count.textContent = !all
    ? 'The search did not load. Press Enter to try again.'
    : !found.parts.length
      ? 'Nothing has these words.'
      : (found.all ? '' : 'No part has all these words. The nearest: ') +
        `${found.parts.length} ${found.parts.length === 1 ? 'result' : 'results'}`
  const list = document.createElement('ul')
  for (const part of found.parts) {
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
input.addEventListener('focus', load)
input.addEventListener('input', seek)
form.addEventListener('submit', (e) => {
  e.preventDefault()
  const first = hits.hidden ? null : hits.querySelector('a')
  if (first) first.click()
  else seek()
})
hits.addEventListener('click', (e) => {
  if (e.target.closest('a')) hits.hidden = true
})
addEventListener('click', (e) => {
  if (!form.contains(e.target)) hits.hidden = true
})
// The Tab key can leave the results. A click on something without a focus gives no new place here.
form.addEventListener('focusout', (e) => {
  if (e.relatedTarget && !form.contains(e.relatedTarget)) hits.hidden = true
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
