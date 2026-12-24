// The list of all views. A reader finds a view from a question, or from the data that is in a sheet.
import { lacks, sample } from './view-data.js'
import { entry, rank } from './view-search.js'

const $ = (s) => document.querySelector(s)
const items = [...document.querySelectorAll('[data-view]')]
const boxes = [...document.querySelectorAll('#have input')]
const word = $('#word')
const near = $('#near')
const families = [...document.querySelectorAll('.family:not(#near)')]
const byId = new Map(items.map((el) => [el.dataset.view, el]))
/** The place of each view in the list, for when the search is empty again. */
const homes = items.map((el) => [el, el.parentNode])
const entries = items.map((el) =>
  entry(el.dataset.view, {
    find: el.dataset.find.split('|'),
    name: [...el.querySelectorAll('b, small')].map((e) => e.textContent).join(' '),
    text: el.dataset.text,
  }),
)

let library
/** The library says which views the data opens, and what the other views need. */
async function support(have) {
  library ??= import('../lib/capviz.js')
  const { overview } = await library
  return new Map(overview(sample(have)).map((s) => [s.view, lacks(s, have)]))
}

/** Also show the views that need more data. */
let all = false
let turn = 0
async function update() {
  const now = ++turn
  const have = new Set(boxes.filter((b) => b.checked).map((b) => b.value))
  const asked = word.value.trim()
  const state = have.size ? await support(have) : null
  if (now !== turn) return
  const found = asked ? rank(asked, entries) : []

  // The nearest views stand together at the top, in their order. Without a question, each goes home.
  for (const [el, home] of homes) home.append(el)
  near.querySelector('ul').append(...found.map((id) => byId.get(id)))
  near.hidden = !found.length

  const seen = found.length ? found.map((id) => byId.get(id)) : items
  let open = 0
  for (const el of seen) {
    const needs = el.querySelector('.needs')
    // A view that is not in the answer of the library stays open.
    const missing = state?.get(el.dataset.view) ?? []
    el.classList.toggle('shut', missing.length > 0)
    needs.hidden = !missing.length
    needs.textContent = missing.length ? missing[0].hint.split('. ')[0].replace(/\.$/, '') + '.' : ''
    open += !missing.length
  }
  const views = (n) => (n === 1 ? '1 view' : n + ' views')
  // A question gives a short list, so it keeps the views that need more data.
  const shut = found.length ? 0 : items.length - open
  const few = !!state && !found.length && !all
  document.querySelector('main').classList.toggle('few', few)
  for (const family of families)
    family.hidden = found.length > 0 || (few && !family.querySelector('li:not(.shut)'))
  $('#kinds').hidden = found.length > 0 || !!state
  $('#rest').hidden = !state || !shut
  $('#rest').textContent = all
    ? 'Hide the views that need more'
    : `Show the ${views(shut)} that need${shut === 1 ? 's' : ''} more`
  const answer = found.length
    ? `${views(found.length)} for this question, the nearest first.`
    : asked
      ? `No view has these words. You see all ${views(items.length)}.`
      : state
        ? all
          ? 'The other views tell you what they need.'
          : ''
        : $('#count').dataset.all
  const data = state ? `Your data opens ${open} of ${views(seen.length)}. ` : ''
  $('#count').textContent = data + answer
  $('#clear').hidden = !have.size && !asked
}

$('#find').hidden = false
const roomy = matchMedia('(min-width: 900px)')
$('#have').open = roomy.matches
word.addEventListener('input', () => {
  // The boxes close while the reader asks a question, so the answer stands directly below it.
  if (!boxes.some((b) => b.checked)) $('#have').open = roomy.matches && !word.value.trim()
  update()
})
$('#have').addEventListener('change', update)
// Load the library when the reader comes near the boxes, so that the first answer is quick.
$('#have').addEventListener('pointerover', () => (library ??= import('../lib/capviz.js')), { once: true })
$('#find').addEventListener('submit', (e) => {
  e.preventDefault()
  document.querySelector('.family:not([hidden]) a')?.focus()
})
$('#rest').addEventListener('click', () => {
  all = !all
  update()
})
$('#clear').addEventListener('click', () => {
  all = false
  word.value = ''
  for (const b of boxes) b.checked = false
  $('#have').open = roomy.matches
  update()
  word.focus()
})
document.documentElement.dataset.ready = ''
