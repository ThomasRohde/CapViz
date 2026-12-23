// What the nine games share: which model they play with, the dialog to choose it, and small tools for text.
//
//   import * as kit from './kit.js'
//   let game = await kit.first(fits)                 // { id, name, place, atlas, sample, note }
//   button.onclick = () => kit.choose(game, fits, (next) => { game = next; begin() })
//
// `fits(atlas)` returns '' when the game can use a model. If not, it returns one sentence that says what is missing.
// The page never sends a model. The text of the player stays in this tab, so that all nine games can use it.
import { createAtlas, fromTable, parseTable } from '../lib/capviz.js'

export const SAMPLES = [
  { id: 'bank', file: 'retail-bank.json', name: 'Retail bank', place: 'bank' },
  { id: 'hospital', file: 'city-hospital.json', name: 'City hospital', place: 'hospital' },
  { id: 'airline', file: 'airline.tsv', name: 'Airline', place: 'airline' },
]
const KEY = 'capviz-play-model'

// ---- Read a model ----

/** Capabilities that have two rows in a table. The library keeps the last one. */
const doubles = new WeakMap()
/** An atlas from the text of a player: a CapViz model as JSON, or a table from a spreadsheet. A fault is an Error with a sentence for the player. */
export function read(text) {
  const t = text.trim()
  if (!t) throw new Error('Paste a model first.')
  if (!/^[[{]/.test(t)) {
    const rows = commas(parseTable(t)),
      atlas = createAtlas(fromTable(rows))
    const key = (r) =>
      Object.entries(r)
        .filter(([k]) => /^(domain|group|capability|name)$/i.test(k))
        .map((e) => String(e[1]).trim().toLowerCase())
        .join('\n')
    const twice = rows
      .filter((r, i) => rows.some((x, j) => j < i && key(x) === key(r)))
      .map((r) => String(Object.entries(r).find(([k]) => /^(capability|name)$/i.test(k))?.[1] ?? '').trim())
    if (twice.length) doubles.set(atlas, [...new Set(twice)])
    return atlas
  }
  let model
  try {
    model = JSON.parse(t)
  } catch (e) {
    throw new Error(`The page cannot read this JSON. ${e.message}`)
  }
  return createAtlas(model)
}
/** People also put commas between suppliers. A comma divides when a delay comes before it, or when a part is the name of a capability. */
function commas(rows) {
  const bare = (s) =>
    String(s)
      .replace(/\([^)]*\)\s*$/, '')
      .trim()
      .toLowerCase()
  const needs = (k) => /need|depend|requires|uses|supplied|input/i.test(k)
  const names = new Set(
    rows.flatMap((r) =>
      Object.entries(r)
        .filter(([k]) => !needs(k))
        .map((e) => bare(e[1])),
    ),
  )
  const known = (s) => names.has(bare(s))
  const divide = (e) =>
    known(e)
      ? [e]
      : e.split(/(?<=\))\s*,/).flatMap((x) => (!known(x) && x.split(',').some(known) ? x.split(',') : [x]))
  return rows.map((r) =>
    Object.fromEntries(
      Object.entries(r).map(([k, v]) => [
        k,
        typeof v === 'string' && needs(k) ? v.split(';').flatMap(divide).join(';') : v,
      ]),
    ),
  )
}
/** What the page found in a text: how much, and which suppliers it does not know. */
export function report(atlas) {
  const lost = [...new Set(atlas.issues.filter((i) => i.code === 'unknown-capability').map((i) => i.id))]
  const found = `The page read ${count(atlas.leaves.length, 'capability', 'capabilities')} and ${count(atlas.links.length, 'link')}.`
  const missing =
    lost.length &&
    ` It did not find ${lost.length === 1 ? 'this supplier' : 'these suppliers'}: ${lost.slice(0, 4).join('; ')}${lost.length > 4 ? `; and ${lost.length - 4} more` : ''}. Correct the text, or start without ${lost.length === 1 ? 'it' : 'them'}.`
  const twice = doubles.get(atlas) ?? []
  const double =
    twice.length &&
    ` ${twice.length === 1 ? 'One name has' : `${twice.length} names have`} two rows: ${list(twice.slice(0, 4))}. The page uses the last row.`
  return { text: found + (missing || '') + (double || ''), lost }
}

const loaded = new Map()
/** The atlas of a sample. */
export async function sample(id) {
  if (!loaded.has(id))
    loaded.set(
      id,
      fetch('../models/' + SAMPLES.find((s) => s.id === id).file)
        .then((r) => r.text())
        .then(read),
    )
  return loaded.get(id)
}
const chosen = (id, atlas, text = '') => {
  const s = SAMPLES.find((x) => x.id === id)
  return s
    ? { ...s, atlas, sample: true, note: `The ${s.place} and its values are invented samples.` }
    : {
        id: 'own',
        name: atlas.name || 'Your model',
        place: 'organization',
        atlas,
        text,
        sample: false,
        note: 'The values come from your model. This page does not send it.',
      }
}

// ---- Remember the choice for the other games ----

/** The model that the player chose in this tab: { id, text } or null. The text stays also when the player goes back to a sample. */
export function recall() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY))
  } catch {
    return null
  }
}
export function remember(id, text = '') {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ id, text }))
  } catch {
    // Without storage, each game starts with the first sample.
  }
}
/** The model for the start: from the address (#model=hospital), from another game in this tab, or the first sample. */
export async function first(fits = () => '') {
  const asked = new URLSearchParams(location.hash.slice(1)).get('model'),
    last = recall()
  if (SAMPLES.some((s) => s.id === asked)) return chosen(asked, await sample(asked))
  if (last?.id === 'own') {
    try {
      const atlas = read(last.text)
      if (!fits(atlas)) return chosen('own', atlas, last.text)
    } catch {
      // A text that this game cannot use does not stop the start.
    }
  } else if (SAMPLES.some((s) => s.id === last?.id)) {
    const atlas = await sample(last.id)
    if (!fits(atlas)) return chosen(last.id, atlas)
  }
  return chosen(SAMPLES[0].id, await sample(SAMPLES[0].id))
}

// ---- The dialog ----

const style = `
.kit { width: min(720px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); padding: 0; border: 0; overflow: auto; background: var(--kit-paper, #fbfdf3); color: var(--kit-ink, #102923); color-scheme: var(--kit-scheme, light); font: 16px/1.4 'DM Sans', system-ui, sans-serif; }
.kit::backdrop { background: rgb(8 14 14 / .7); }
.kit * { box-sizing: border-box; }
.kit form { padding: 24px 28px; }
.kit h2 { font: 600 30px/1.1 'Barlow Semi Condensed', 'Arial Narrow', sans-serif; margin: 0 0 14px; }
.kit p { margin: 0 0 10px; font-size: 14px; }
.kit fieldset { border: 0; margin: 0; padding: 0; min-width: 0; } .kit legend { padding: 0; margin-bottom: 8px; font-size: 14px; }
.kit .picks { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.kit label { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px 0 12px; border-radius: 4px; font-weight: 600; cursor: pointer; background: color-mix(in oklab, var(--kit-ink, #102923) 12%, var(--kit-paper, #fbfdf3)); }
.kit label:has(:checked) { background: var(--kit-ink, #102923); color: var(--kit-paper, #fbfdf3); }
.kit input[type=radio] { width: 18px; height: 18px; margin: 0; }
.kit textarea { width: 100%; height: 150px; padding: 10px; border: 1px solid color-mix(in oklab, var(--kit-ink, #102923) 60%, var(--kit-paper, #fbfdf3)); border-radius: 4px; background: var(--kit-paper, #fff); color: inherit; font: 13px/1.4 ui-monospace, Consolas, monospace; white-space: pre; }
.kit button { min-height: 44px; padding: 0 16px; border: 0; border-radius: 4px; font: 600 15px/1 'DM Sans', system-ui, sans-serif; color: inherit; cursor: pointer; background: color-mix(in oklab, var(--kit-ink, #102923) 16%, var(--kit-paper, #fbfdf3)); }
.kit button.main { background: var(--kit-ink, #102923); color: var(--kit-paper, #fbfdf3); }
.kit .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.kit .tell { flex: 1 1 100%; margin: 4px 0 0; font-size: 15px; font-weight: 600; min-height: 21px; }
.kit .tell.fault { color: var(--kit-fault, #842712); }
.kit :focus-visible { outline: 3px solid var(--kit-ink, #102923); outline-offset: 2px; }
@media print { .kit { display: none; } }`

/**
 * Open the dialog to choose a model. `done` gets the new choice. Cancel and Escape keep the old one, and keep the text for the next time.
 * Colours come from the page: --kit-paper, --kit-ink, --kit-fault and --kit-scheme.
 */
export function choose(now, fits, done) {
  if (!document.querySelector('#kit-style'))
    document.head.append(el('style', { id: 'kit-style', textContent: style }))
  let id = now.id,
    text = now.text || recall()?.text || draft,
    atlas = now.atlas,
    warned = false
  const tell = el('p', { className: 'tell', role: 'status' }),
    own = el('div', { hidden: id !== 'own' })
  const say = (t, fault = false) => {
    tell.textContent = t
    tell.classList.toggle('fault', fault)
  }
  const area = el('textarea', {
    value: text,
    spellcheck: false,
    ariaLabel: 'Your model as text',
    placeholder: 'Domain\tCapability\tMaturity\tImportance\tNeeds',
    oninput: () => {
      text = draft = area.value
      atlas = null
      warned = false
    },
  })
  const file = el('input', {
    type: 'file',
    accept: '.json,.tsv,.csv,.txt',
    ariaLabel: 'Open a file',
    onchange: async () => {
      if (file.files[0]) {
        text = draft = area.value = await file.files[0].text()
        reads()
      }
    },
  })
  function reads() {
    atlas = null
    try {
      const a = read(text),
        no = fits(a),
        r = report(a)
      if (no) return say(no, true)
      atlas = a
      warned = r.lost.length > 0
      say(r.text, warned)
    } catch (e) {
      say(e.message, true)
    }
  }
  own.append(
    el('p', {
      textContent:
        'Paste a table from a spreadsheet, or a CapViz model as JSON. The columns Domain and Capability are necessary. Other columns that the games read: Maturity, Target, Importance, Cost, Owner, Systems, Journeys and Needs. In Needs, write the suppliers with their delay, for example: Booking (1 h); Payment (4 h).',
    }),
    area,
    el(
      'div',
      { className: 'row' },
      file,
      el('button', { type: 'button', textContent: 'Read the text', onclick: reads }),
      el('button', {
        type: 'button',
        textContent: 'Put an example here',
        onclick: async () => {
          text = draft = area.value = await (await fetch('../models/airline.tsv')).text()
          reads()
        },
      }),
    ),
    el('p', {
      style: 'margin:10px 0 0',
      textContent:
        'The page does not send your model. The text stays in this tab until you close it, so that the other games can use it.',
    }),
  )
  async function pick(next) {
    id = next
    own.hidden = id !== 'own'
    say('')
    if (id === 'own') return text ? reads() : (atlas = null)
    try {
      const a = await sample(id),
        no = fits(a)
      if (id === next) {
        atlas = no ? null : a
        say(no, true)
      }
    } catch {
      say('The page cannot load this model.', true)
    }
  }
  const box = el(
    'dialog',
    { className: 'kit', ariaLabel: 'Choose a model', onclose: () => box.remove() },
    el(
      'form',
      {
        onsubmit: (e) => {
          e.preventDefault()
          const first = !atlas
          if (first && id === 'own') reads()
          if (!atlas || (first && warned)) return
          remember(id, text)
          box.close()
          done(chosen(id, atlas, text))
        },
      },
      el('h2', { textContent: 'Which model?' }),
      el(
        'fieldset',
        {},
        el('legend', { textContent: 'All nine games can play with the model that you choose here.' }),
        el(
          'div',
          { className: 'picks' },
          [...SAMPLES, { id: 'own', name: 'Your own model' }].map((s) =>
            el(
              'label',
              {},
              el('input', {
                type: 'radio',
                name: 'kit-model',
                checked: s.id === id,
                onchange: () => pick(s.id),
              }),
              s.name,
            ),
          ),
        ),
      ),
      own,
      el(
        'div',
        { className: 'row' },
        el('button', { className: 'main', textContent: 'Use this model' }),
        el('button', { type: 'button', textContent: 'Cancel', onclick: () => box.close() }),
        tell,
      ),
    ),
  )
  document.body.append(box)
  box.showModal()
}
let draft = ''

// ---- Numbers from any model ----

/** The measure that has a role, such as maturity, target, importance, cost or advantage. */
export const measure = (atlas, role) =>
  [...atlas.measures.values()].find((m) => m.role === role && m.type === 'number')
/** The value of a capability for a role, or undefined. */
export const value = (atlas, role, node) => {
  const m = measure(atlas, role),
    v = m && node.data[m.id]
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}
/** The same value on a scale from 1 to 5, because a model can also use percent. Not for cost. */
export function five(atlas, role, node) {
  const m = measure(atlas, role),
    v = value(atlas, role, node)
  if (v === undefined) return undefined
  const [lo, hi] = m.domain
  return 1 + (4 * (Math.min(hi, Math.max(lo, v)) - lo)) / (hi - lo)
}
/** How many capabilities have a value for a role. */
export const known = (atlas, role) => atlas.leaves.filter((c) => value(atlas, role, c) !== undefined).length
/** The set with a role, such as units, products, journeys, systems or programmes. */
export const group = (atlas, role) =>
  [...atlas.sets.values()].find((s) => s.role === role && s.items.some((i) => i.nodes.length))
/** The unit of the cost, for example "million euro". Empty when the model gives none. */
export const money = (atlas) => measure(atlas, 'cost')?.unit ?? ''

// ---- Words ----

export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const article = (s) => (/^[aeiou]/i.test(s) && !/^(uni|use|eu|one)/i.test(s) ? `an ${s}` : `a ${s}`)
export const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`)
export const today = () =>
  new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
export const name = (node) => node.short || node.name

/** An element. Text always goes in as text, never as HTML. */
export function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids.flat(9).filter((k) => k !== null && k !== undefined && k !== false))
  return e
}

// ---- Take the result away ----

/** Only a page that is not in a frame can print. */
export const canPrint = self === top
/** Copy a result. Give plain text, and also an element when a table must stay a table. Returns what the button must say. Call it in a click. */
export async function copy(text, element) {
  const kinds = {
    'text/plain': new Blob([text], { type: 'text/plain' }),
    ...(element && { 'text/html': new Blob([element.innerHTML], { type: 'text/html' }) }),
  }
  try {
    await navigator.clipboard.write([new ClipboardItem(kinds)])
    return 'Copied'
  } catch {
    try {
      await navigator.clipboard.writeText(text)
      return 'Copied'
    } catch {
      return 'Copy is not possible here'
    }
  }
}
