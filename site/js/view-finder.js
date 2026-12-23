// The list of all views. A reader finds a view from a word, or from the data that is in a sheet.
const $ = (s) => document.querySelector(s)
const items = [...document.querySelectorAll('[data-view]')]
const boxes = [...document.querySelectorAll('#have input')]
const word = $('#word')
const plain = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
const texts = new Map(
  items.map((el) => [el, plain(el.querySelector('span').textContent + ' ' + el.dataset.words)]),
)

/** A very small model with the data that the reader has. */
function sample(have) {
  const leaf = (id, n) => ({
    id,
    name: id,
    ...(have.has('maturity') && { maturity: n }),
    ...(have.has('target') && { target: 5 }),
    ...(have.has('importance') && { importance: n }),
    ...(have.has('cost') && { cost: n * 10 }),
    ...(have.has('lead') && { lead: n * 20 }),
    ...(have.has('assessed') && { assessed: '2026-0' + n + '-01' }),
    ...(have.has('partner') && { partner: n }),
    ...(have.has('load') && { load: [n, 2, 3] }),
    ...(have.has('aspects') && { skills: n, process: 2, data: 4 }),
  })
  const items = (more) => ({ items: [{ id: 'x', name: 'x', ...more, capabilities: ['a', 'b'] }] })
  const roots = [
    { id: 'one', name: 'one', children: [leaf('a', 1), leaf('b', 3)] },
    { id: 'two', name: 'two', children: [leaf('c', 2), leaf('d', 4)] },
  ]
  const steps = [
    { capability: 'a', start: 0, end: 1 },
    { capability: 'b', start: 1, end: 2 },
  ]
  return {
    roots,
    ...(have.has('aspects') && {
      measures: Object.fromEntries(
        ['skills', 'process', 'data'].map((k) => [k, { role: 'aspect', domain: [1, 5] }]),
      ),
    }),
    sets: {
      ...(have.has('owner') && { owners: items() }),
      ...(have.has('products') && { products: items() }),
      ...(have.has('systems') && { systems: items() }),
      ...(have.has('projects') && { projects: items() }),
      ...((have.has('journeys') || have.has('times')) && {
        journeys: have.has('times') ? { items: [{ id: 'x', name: 'x', capabilities: steps }] } : items(),
      }),
    },
    ...(have.has('needs') && { links: [{ from: 'a', to: 'b' }] }),
    ...(have.has('earlier') && { baseline: { roots } }),
  }
}

let library
/** The library says which views the data opens, and what the other views need. */
async function support(have) {
  library ??= import('../lib/capviz.js')
  const { overview } = await library
  return new Map(overview(sample(have)).map((s) => [s.view, s]))
}

let turn = 0
async function update() {
  const now = ++turn
  const have = new Set(boxes.filter((b) => b.checked).map((b) => b.value))
  const words = plain(word.value)
    .split(/[^\p{L}\p{N}&]+/u)
    .filter(Boolean)
  const state = have.size ? await support(have) : null
  if (now !== turn) return
  let open = 0
  let seen = 0
  for (const el of items) {
    const fits = words.every((w) =>
      texts
        .get(el)
        .split(/\s+/)
        .some((t) => t.replace(/^\W+/, '').startsWith(w)),
    )
    const s = state?.get(el.dataset.view)
    el.hidden = !fits
    el.classList.toggle('shut', !!s && !s.ready)
    const needs = el.querySelector('.needs')
    needs.hidden = !s || s.ready
    needs.textContent = s && !s.ready ? s.missing[0].hint.split('. ')[0].replace(/\.$/, '') + '.' : ''
    seen += fits
    open += fits && (!s || s.ready)
  }
  for (const family of document.querySelectorAll('.family'))
    family.hidden = !family.querySelector('li:not([hidden])')
  const views = (n) => (n === 1 ? '1 view' : n + ' views')
  $('#count').textContent =
    !have.size && !words.length
      ? $('#count').dataset.all
      : !seen
        ? 'No view has this word. Try another one, such as cost or link.'
        : state
          ? `Your data opens ${open} of ${views(seen)}. The others tell you what they need.`
          : `${views(seen)} for this word.`
  $('#clear').hidden = !have.size && !words.length
}

$('#find').hidden = false
$('#have').open = matchMedia('(min-width: 900px)').matches
word.addEventListener('input', update)
$('#have').addEventListener('change', update)
// Load the library when the reader comes near the boxes, so that the first answer is quick.
$('#have').addEventListener('pointerover', () => (library ??= import('../lib/capviz.js')), { once: true })
$('#find').addEventListener('submit', (e) => {
  e.preventDefault()
  document.querySelector('[data-view]:not([hidden]) a')?.focus()
})
$('#clear').addEventListener('click', () => {
  word.value = ''
  for (const b of boxes) b.checked = false
  update()
  word.focus()
})
document.documentElement.dataset.ready = ''
