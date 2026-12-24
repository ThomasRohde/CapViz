// What the nine games share: which model they play with, the dialog to choose it, and small tools for text.
//
//   import * as kit from './kit.js'
//   let game = await kit.first(fits)                 // { id, name, place, atlas, sample, note, full, part }
//   button.onclick = () => kit.choose(game, fits, (next) => { game = next; begin() })
//
// `fits(atlas)` returns '' when the game can use a model. If not, it returns one sentence that says what is missing.
// A person cannot read 3,000 names. So a game gets one part of a large model, at one level: see parts.js.
// The page never sends a model. The text of the player stays in this tab, so that all nine games can use it.
import { createAtlas, fromTable, parseTable } from '../lib/capviz.js'
import { MOST, parts, take as cut, whole } from './parts.js'

export const SAMPLES = [
  { id: 'bank', file: 'retail-bank.json', name: 'Retail bank', place: 'bank' },
  { id: 'hospital', file: 'city-hospital.json', name: 'City hospital', place: 'hospital' },
  { id: 'airline', file: 'airline.tsv', name: 'Airline', place: 'airline' },
  { id: 'insurer', file: 'insurer.json', name: 'Insurer', place: 'insurer' },
  { id: 'retailer', file: 'online-retailer.json', name: 'Online retailer', place: 'retailer' },
  { id: 'manufacturer', file: 'manufacturer.json', name: 'Manufacturer', place: 'manufacturer' },
  { id: 'telecom', file: 'telecom-operator.json', name: 'Telecom operator', place: 'telecom operator' },
  { id: 'grid', file: 'electricity-grid.json', name: 'Electricity grid', place: 'grid operator' },
  { id: 'university', file: 'university.json', name: 'University', place: 'university' },
  {
    id: 'universal',
    file: 'universal-bank.json',
    name: 'Universal bank, 3,000 capabilities',
    place: 'bank',
  },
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
  // In a large model, one link between two groups stands for many links between their capabilities.
  const links = atlas.leaves.length > MOST ? (atlas.input.links?.length ?? 0) : atlas.links.length
  const found = `The page read ${count(atlas.leaves.length, 'capability', 'capabilities')} and ${count(links, 'link')}.`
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
  const s = SAMPLES.find((x) => x.id === id)
  if (!loaded.has(id))
    loaded.set(
      id,
      fetch('../models/' + s.file).then(async (r) => {
        if (!r.ok) throw new Error(`The page cannot load the model ‘${s.name}’.`)
        return read(await r.text())
      }),
    )
  try {
    return await loaded.get(id)
  } catch (e) {
    // The next try can work.
    loaded.delete(id)
    throw e
  }
}
/** What a game gets: the part of the model that it shows, and what the page must say about it. */
export function chosen(id, full, text = '', part = whole(full)) {
  const s = SAMPLES.find((x) => x.id === id),
    atlas = take(full, part),
    name = s ? s.name.replace(/,.*/, '') : full.name || 'Your model',
    // Each capability stands for many smaller ones.
    combined = atlas.leaves.some((c) => full.find(c.id)?.children.length > 0)
  return {
    ...(s ?? { id: 'own' }),
    name: part.focus ? `${atlas.name} (${name})` : name,
    place: part.focus ? 'domain' : (s?.place ?? 'organisation'),
    atlas,
    full,
    part,
    combined,
    // For the games about failures.
    wide:
      combined && atlas.links.length
        ? ' A link here can come from only one of those, so a failure looks wider than it is.'
        : '',
    text,
    sample: !!s,
    note:
      (s
        ? `The ${s.place} and its values are invented samples.`
        : 'The values come from your model. This page does not send it.') + about(full, atlas, part),
  }
}

// ---- One part of a large model ----

export { parts, whole }
export const take = (full, part) => cut(full, part, createAtlas)
/** One sentence that says which part the page shows. */
function about(full, atlas, part) {
  const n = atlas.leaves.length,
    all = part.focus ? (full.find(part.focus)?.leaves.length ?? n) : full.leaves.length
  return (
    (part.focus ? ` The page shows ‘${atlas.name}’ alone, without its links to other parts.` : '') +
    (n < all
      ? ` The ${thousand(n)} capabilities here stand for the ${thousand(all)} at the lowest levels.`
      : '')
  )
}
/** A field to choose the part, or null when the game shows the full model at once. */
export function partField(full, now, change) {
  const all = parts(full)
  if (!all.length) return null
  const option = (p) =>
    el('option', {
      value: all.indexOf(p),
      textContent: `${p.focus === undefined ? `All of ${p.name}` : p.name}: ${thousand(p.count)}`,
      selected: p.focus === now.focus,
    })
  const inside = [...new Set(all.map((p) => p.domain).filter(Boolean))]
  return el(
    'label',
    { className: 'part' },
    'Which part?',
    el(
      'select',
      { onchange: (e) => change(all[+e.target.value]) },
      all.filter((p) => !p.domain).map(option),
      inside.map((d) => el('optgroup', { label: d }, all.filter((p) => p.domain === d).map(option))),
    ),
    el('small', {
      textContent: `The number counts the capabilities on the page. The model has ${thousand(full.leaves.length)} at its lowest levels.`,
    }),
  )
}

// ---- Remember the choice for the other games ----

/** The model that the player chose in this tab: { id, text, part } or null. The text stays also when the player goes back to a sample. */
export function recall() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY))
  } catch {
    return null
  }
}
export function remember(id, text = '', part = undefined) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ id, text, part }))
  } catch {
    // Without storage, each game starts with the first sample.
  }
}
/** The model for the start: from the address (#model=hospital&part=4.2), from another game in this tab, or the first sample. */
export async function first(fits = () => '') {
  const address = new URLSearchParams(location.hash.slice(1)),
    asked = address.get('model'),
    last = recall()
  const open = (id, full, text, focus) => {
    const part = focus !== undefined && focus !== null && parts(full).find((p) => p.focus === focus),
      game = chosen(id, full, text, part || undefined)
    return fits(game.atlas) ? null : game
  }
  let why = ''
  try {
    if (SAMPLES.some((s) => s.id === asked)) {
      const full = await sample(asked)
      return open(asked, full, '', address.get('part')) ?? chosen(asked, full)
    }
    const full =
      last?.id === 'own'
        ? read(last.text)
        : SAMPLES.some((s) => s.id === last?.id)
          ? await sample(last.id)
          : null
    const part = full && open(last.id, full, last.text, last.part?.focus)
    if (part) return part
    if (full) {
      why = fits(chosen(last.id, full, last.text).atlas)
      if (!why) {
        tell('This game cannot use the part of the model that you chose, so it shows all of the model.')
        return chosen(last.id, full, last.text)
      }
    }
  } catch (e) {
    // A model that this game cannot use does not stop the start.
    why = e.message
  }
  const start = await sample(SAMPLES[0].id)
    .then((full) => chosen(SAMPLES[0].id, full))
    .catch((e) => {
      tell('The page cannot load its model. Check the connection, and open the page again.')
      throw e
    })
  if (why) tell(`This game cannot use the model that you chose. ${why} So it shows ‘${start.name}’.`)
  return start
}
/** A sentence at the bottom of the page, until the player closes it. */
function tell(text) {
  dress()
  const box = el(
    'div',
    { className: 'kit kit-word', role: 'status' },
    el('p', { textContent: text }),
    el('button', { type: 'button', className: 'main', textContent: 'OK', onclick: () => box.remove() }),
  )
  document.body.append(box)
}
const dress = () =>
  document.querySelector('#kit-style') ||
  document.head.append(el('style', { id: 'kit-style', textContent: style }))

/** The part of an address that opens the same model and the same part of it. Empty for an own model, because the page never sends it. */
export const address = (game) =>
  game.sample
    ? `model=${game.id}${game.part?.focus ? `&part=${encodeURIComponent(game.part.focus)}` : ''}`
    : ''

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
.kit label.part, .kit label.part:has(:checked) { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 6px; margin: 0 0 14px; padding: 0; background: none; color: inherit; cursor: auto; } .kit .part small { font-weight: 400; font-size: 13px; }
.kit select { max-width: 100%; min-height: 44px; padding: 0 10px; border: 1px solid color-mix(in oklab, var(--kit-ink, #102923) 60%, var(--kit-paper, #fbfdf3)); border-radius: 4px; background: var(--kit-paper, #fff); color: inherit; font: inherit; }
.kit input[type=radio] { width: 18px; height: 18px; margin: 0; }
.kit textarea { width: 100%; height: 150px; padding: 10px; border: 1px solid color-mix(in oklab, var(--kit-ink, #102923) 60%, var(--kit-paper, #fbfdf3)); border-radius: 4px; background: var(--kit-paper, #fff); color: inherit; font: 13px/1.4 ui-monospace, Consolas, monospace; white-space: pre; }
.kit button { min-height: 44px; padding: 0 16px; border: 0; border-radius: 4px; font: 600 15px/1 'DM Sans', system-ui, sans-serif; color: inherit; cursor: pointer; background: color-mix(in oklab, var(--kit-ink, #102923) 16%, var(--kit-paper, #fbfdf3)); }
.kit button.main { background: var(--kit-ink, #102923); color: var(--kit-paper, #fbfdf3); }
.kit .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.kit .tell { flex: 1 1 100%; margin: 4px 0 0; font-size: 15px; font-weight: 600; min-height: 21px; }
.kit .tell.fault { color: var(--kit-fault, #842712); }
.kit :focus-visible { outline: 3px solid var(--kit-ink, #102923); outline-offset: 2px; }
.kit-word { position: fixed; z-index: 90; left: 50%; bottom: 12px; translate: -50%; display: flex; align-items: center; gap: 16px; width: min(640px, calc(100vw - 24px)); padding: 12px 12px 12px 18px; border-radius: 4px; box-shadow: 0 4px 24px rgb(8 14 14 / .45); }
.kit-word p { flex: 1; margin: 0; font-size: 15px; } .kit-word button { flex: none; }
@media print { .kit { display: none; } }`

/**
 * Open the dialog to choose a model. `done` gets the new choice. Cancel and Escape keep the old one, and keep the text for the next time.
 * Colours come from the page: --kit-paper, --kit-ink, --kit-fault and --kit-scheme.
 */
export function choose(now, fits, done) {
  dress()
  let id = now.id,
    text = now.text || recall()?.text || draft,
    full = now.full,
    part = now.part,
    warned = false
  const tell = el('p', { className: 'tell', role: 'status' }),
    own = el('div', { hidden: id !== 'own' }),
    where = el('div')
  /** A model is ready when the game can use it, or when a part of it can. */
  const use = (next, at = next && whole(next)) => {
    full = next
    part = at
    const field =
      full &&
      partField(full, part, (p) => {
        part = p
        say(fits(take(full, p)), true)
      })
    where.replaceChildren(...(field ? [field] : []))
    return full ? fits(take(full, part)) : ''
  }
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
      use(null)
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
    use(null)
    try {
      const a = read(text),
        no = use(a),
        r = report(a)
      if (no) {
        if (!parts(a).length) use(null)
        return say(no, true)
      }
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
    use(null)
    if (id === 'own') return text && reads()
    try {
      const a = await sample(next)
      if (id === next) say(use(a), true)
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
          const first = !full
          if (first && id === 'own') reads()
          if (!full || (first && warned)) return
          const next = chosen(id, full, text, part),
            no = fits(next.atlas)
          if (no) return say(no, true)
          remember(id, text, part)
          box.close()
          done(next)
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
      where,
      el(
        'div',
        { className: 'row' },
        el('button', { className: 'main', textContent: 'Use this model' }),
        el('button', { type: 'button', textContent: 'Cancel', onclick: () => box.close() }),
        tell,
      ),
    ),
  )
  use(full, part)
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
    v = m && atlas.value(m, node)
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

/** A number with a comma for the thousands. */
export const thousand = (n) => n.toLocaleString('en-GB')
export const count = (n, one, many = `${one}s`) => `${thousand(n)} ${n === 1 ? one : many}`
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
