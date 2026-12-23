import { mount, viewOf, views, withValues } from 'capviz'
import type { Atlas, Channel, ModelInput, Mounted, Scene } from 'capviz'
import { el, get, light, toast } from './dom.js'
import { Notes } from './notes.js'
import { Own } from './own.js'
import { Rail } from './rail.js'
import { Code, files } from './share.js'
import {
  atlasOf,
  encodingOf,
  keepModel,
  loadModel,
  mine,
  readAddress,
  samples,
  writeAddress,
} from './state.js'
import { Table } from './table.js'
import { Tour } from './tour.js'

const embed = new URLSearchParams(location.search).get('embed') === '1'
document.body.classList.toggle('embed', embed)

let state = readAddress()
let model: ModelInput
let atlas: Atlas
let first: Mounted
let second: Mounted | null = null
let thumbs = 0

const theme = () => (state.dark ? 'dark' : 'light')
const phone = matchMedia('(max-width: 640px)')
/** The drawing of each view on a phone: its width, its height for each unit of width, and its smallest name. */
const small: Record<string, [width: number, ratio: number, text: number]> = {
  map: [360, 3.5, 10.5],
  redline: [360, 3.5, 10.5],
  wordmap: [360, 2.6, 0],
  periodic: [560, 1.8, 8.5],
  patchwork: [480, 3.2, 8.5],
  relief: [420, 3, 0],
  fog: [360, 2.4, 8.5],
  iris: [360, 1.35, 0],
  spread: [480, 1.35, 0],
  garden: [360, 2.5, 0],
  territory: [480, 1.7, 8.5],
  mobile: [480, 1.7, 0],
  sealevel: [480, 1.8, 8.5],
  transit: [560, 1.35, 8.5],
  contact: [480, 1.35, 8.5],
  shockwave: [480, 1.1, 0],
  bedrock: [480, 1.35, 8.5],
  compass: [620, 1.2, 0],
  pulse: [360, 1.35, 0],
  score: [760, 1.6, 0],
  loom: [620, 2.2, 0],
  zipper: [480, 1.35, 0],
}
/** These views have a place for each capability, so a larger model needs a higher drawing. */
const grows = ['map', 'redline', 'wordmap', 'periodic', 'patchwork', 'relief', 'fog']
/** How a view is drawn here. On a phone, a view becomes high, so that its names stay readable. */
function look(view: string, two = false) {
  const own = phone.matches && !two ? small[view] : undefined
  const more = grows.includes(view) ? atlas.leaves.length / 87 : 1
  const ratio = own ? Math.max(0.8, Math.min(3.5, own[1] * more)) : 0
  // The drawing has a margin of 10 pixels on each side.
  get('stages').style.setProperty('--tall', two ? '150' : own ? String(Math.round(ratio * 95)) : '74')
  return {
    minWidth: own?.[0] ?? (two ? 680 : 860),
    minText: own?.[2] ?? 0,
    names: own ? ('short' as const) : ('full' as const),
  }
}
const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const rail = new Rail((view) => go(view))
const notes = new Notes({
  select,
  highlight: (ids) => {
    first.update({ highlight: ids })
    second?.update({ highlight: ids })
  },
  go: (view, id) => {
    state.select = id
    go(view)
  },
  focus: (id) => refocus(id, null),
  ready: (view) => rail.ready.includes(view),
})
const table = new Table(edit, (id) => select(id))
const own = new Own((data) => {
  mine.write(data)
  keepModel(mine.id, data)
  void change(mine.id)
})
const tour = new Tour({
  ready: () => rail.ready,
  go: (view, params) => {
    state.select = null
    go(view, params)
  },
  set: (params) => first.update({ params, motion: 0 }),
  highlight: (ids) => first.update({ highlight: ids }),
  scene: () => first.scene,
  own: () => own.show(),
})
const shared = () => ({
  atlas,
  model,
  handle: first,
  options: {
    theme: theme() as 'light' | 'dark',
    fonts: 'atlas' as const,
    params: state.params,
    encode: encodingOf(state, first.view),
  },
  file: samples.find((s) => s.id === state.model)?.file ?? null,
})
files(shared)
const code = new Code(shared)
void code

// Drawing -----------------------------------------------------------------------------------------

/** The name, the question and the channels of the view, on the ground of the view. */
function head(scene: Scene | null) {
  const { view } = first
  get('title').textContent = view.title
  get('question').textContent = view.question
  document.title = view.title + ' of ' + atlas.name + ' | CapViz Atlas'
  const root = document.documentElement.style
  if (scene) {
    root.setProperty('--ground', scene.ground)
    root.setProperty('--ink', scene.ink)
  } else {
    root.setProperty('--ground', state.dark ? '#0C1C24' : '#FFFFFF')
    root.setProperty('--ink', state.dark ? '#EAF2F4' : '#102B35')
  }
  const used = scene?.support.encoding ?? {}
  get('reads').replaceChildren(...view.channels.flatMap((ch) => picker(ch, used[ch.key]) ?? []))
}

/** One channel as words that the user can change: "Land area: Yearly spend". */
function picker(ch: Channel, used: string | string[] | undefined) {
  if (Array.isArray(used)) return null
  let options: [string, string][] = []
  if (ch.kind === 'measure')
    options = [...atlas.measures.values()]
      .filter((m) => m.coverage > 0 && (ch.types ?? ['number']).includes(m.type))
      .map((m) => [m.id, m.label])
  else if (ch.kind === 'set')
    options = [...atlas.sets.values()]
      .filter((s) => s.items.length && (ch.accept?.(s) ?? true))
      .map((s) => [s.id, s.label])
  if (options.length < 2 || !used) return null
  const pick = el('select', {
    onchange: () => {
      ;(state.encode[state.view] ??= {})[ch.key] = pick.value
      first.update({ encode: encodingOf(state, first.view), motion: quiet() ? 0 : 900 })
      if (second?.view === first.view) second.update({ encode: encodingOf(state, first.view) })
      address()
    },
  })
  pick.append(...options.map(([id, label]) => new Option(label, id)))
  pick.value = used
  return el('label', {}, ch.label, pick)
}

function drawn(scene: Scene | null) {
  // An address from another view, or an old one, can have parameters that this view does not know.
  if (scene)
    state.params = Object.fromEntries(Object.entries(state.params).filter(([k]) => k in scene.values))
  // During the first drawing the handle is not ready yet.
  queueMicrotask(() => {
    head(scene)
    notes.show(atlas, scene, state.select)
  })
}

function address(push = false) {
  if (embed) return
  const url = writeAddress(state, state.params)
  if (push) history.pushState(null, '', url)
  else history.replaceState(null, '', url)
}

function pictures(wait = 700) {
  clearTimeout(thumbs)
  thumbs = window.setTimeout(() => rail.show(atlas, state.dark, state.view), wait)
}

function start() {
  first = mount(get('stage-a'), {
    model: atlas,
    view: state.view,
    theme: theme(),
    fonts: 'atlas',
    fit: 'box',
    ...look(state.view),
    controls: true,
    selected: state.select,
    params: state.params,
    encode: encodingOf(state, viewOf(state.view)),
    onSelect: (id) => select(id, true),
    onHover: (id) => second?.hint(id),
    onParams: (params) => {
      state.params = params
      address()
    },
    onDraw: drawn,
  })
}

/** Open a view. Each capability moves to its new place. */
function go(view: string, params: Record<string, string | number> = {}, push = true) {
  if (view === state.view && !Object.keys(params).length && first.view.id === view) {
    first.select(state.select)
    return
  }
  state.view = view
  state.params = params
  first.update({
    ...look(view, !!second),
    view,
    params,
    encode: encodingOf(state, viewOf(view)),
    selected: state.select,
    highlight: null,
  })
  rail.mark(view)
  address(push)
}

function select(id: string | null, fromView = false) {
  state.select = id
  if (!fromView) first.update({ selected: id })
  second?.select(id)
  notes.show(atlas, first.scene, id)
  table.show(atlas, id)
  address()
}

/** Change one value. The model stays plain data, so the edit is only a new model. */
function edit(id: string, measure: string, value: unknown) {
  model = withValues(model, { [id]: { [measure]: value } })
  keepModel(state.model, model)
  if (state.model === mine.id) mine.write(model)
  atlas = atlasOf(model, state)
  const motion = quiet() ? 0 : 450
  first.update({ model: atlas, motion })
  second?.update({ model: atlas, motion })
  table.show(atlas, state.select)
  pictures(1200)
}

// The bar -----------------------------------------------------------------------------------------

function fillModels() {
  const box = get<HTMLSelectElement>('model')
  const own = mine.read()
  box.replaceChildren(
    ...samples.map((s) => new Option(s.name, s.id)),
    ...(own ? [new Option('Your data: ' + (own.name ?? 'My model'), mine.id)] : []),
  )
  box.value = state.model
}

async function change(id: string) {
  state = { ...state, model: id, select: null, focus: null, level: null, params: {}, encode: {} }
  try {
    model = await loadModel(id)
    atlas = atlasOf(model, state)
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error))
    return
  }
  renew()
}

function refocus(focus: string | null, level: number | null) {
  state.focus = focus
  state.level = level
  state.select = null
  state.params = {}
  atlas = atlasOf(model, state)
  renew()
}

/** Show a new atlas in all parts of the page. */
function renew() {
  tour.close()
  rail.show(atlas, state.dark, state.view)
  // A view that cannot show the new model gives way to the map.
  if (!rail.ready.includes(state.view)) state.view = 'map'
  first.update({
    ...look(state.view, !!second),
    model: atlas,
    view: state.view,
    params: {},
    encode: encodingOf(state, viewOf(state.view)),
    selected: null,
    highlight: null,
  })
  second?.update({ model: atlas, selected: null })
  if (second) fillSecond()
  rail.mark(state.view)
  fillModels()
  bar()
  if (table.open) table.toggle(true, atlas, null)
  address(true)
}

function bar() {
  get<HTMLSelectElement>('depth').value = String(state.level ?? '')
  const off = get('focus-off')
  off.hidden = !state.focus
  off.textContent = state.focus ? atlas.name + ' ×' : ''
  off.setAttribute('aria-label', 'Show the full model again')
  get('theme').setAttribute('aria-pressed', String(state.dark))
  get('compare').setAttribute('aria-pressed', String(!!second))
}

get<HTMLSelectElement>('model').addEventListener(
  'change',
  (e) => void change((e.target as HTMLSelectElement).value),
)
get<HTMLSelectElement>('depth').addEventListener('change', (e) =>
  refocus(state.focus, Number((e.target as HTMLSelectElement).value) || null),
)
get('focus-off').addEventListener('click', () => refocus(null, state.level))
get('own-open').addEventListener('click', () => own.show())
get('tour-open').addEventListener('click', () => (tour.open ? tour.close() : tour.start()))
get('table-open').addEventListener('click', () => table.toggle(!table.open, atlas, state.select))
get('theme').addEventListener('click', () => {
  state.dark = !state.dark
  document.documentElement.dataset.theme = theme()
  first.update({ theme: theme(), motion: 0 })
  second?.update({ theme: theme(), motion: 0 })
  bar()
  address()
  pictures(200)
})

// Two views side by side --------------------------------------------------------------------------

function fillSecond() {
  const box = get('stage-b')
  let pick = box.querySelector<HTMLSelectElement>('.second-pick select')
  if (!pick) {
    pick = el('select', { 'aria-label': 'Second view' })
    pick.addEventListener('change', () => {
      state.second = pick!.value
      second?.update({ view: state.second, encode: encodingOf(state, viewOf(state.second)) })
      address()
    })
    box.append(el('div', { class: 'second-pick' }, pick))
  }
  pick.replaceChildren(...rail.ready.map((id) => new Option(viewOf(id).title, id)))
  if (state.second && !rail.ready.includes(state.second)) {
    state.second = 'map'
    second?.update({ view: 'map' })
  }
  pick.value = state.second ?? 'map'
}

function compare(view: string | null) {
  state.second = view
  const box = get('stage-b')
  box.hidden = !view
  get('stages').classList.toggle('two', !!view)
  document.body.classList.toggle('pair', !!view)
  first.update({ ...look(state.view, !!view), motion: 0 })
  if (!view) {
    second?.destroy()
    second = null
    box.replaceChildren()
  } else {
    const inner = el('div', { class: 'inner' })
    box.replaceChildren(inner)
    second = mount(inner, {
      model: atlas,
      view,
      theme: theme(),
      fonts: 'atlas',
      fit: 'box',
      ...look(view, true),
      controls: true,
      selected: state.select,
      encode: encodingOf(state, viewOf(view)),
      onSelect: (id) => select(id),
      onHover: (id) => first.hint(id),
      onDraw: (scene) => box.style.setProperty('background', scene?.ground ?? 'transparent'),
    })
    fillSecond()
  }
  bar()
  address()
}
get('compare').addEventListener('click', () => {
  if (second) return compare(null)
  const pairs: Record<string, string> = {
    map: 'territory',
    territory: 'iris',
    iris: 'relief',
    shockwave: 'transit',
    compass: 'map',
  }
  const wish = pairs[state.view] ?? 'map'
  compare(rail.ready.includes(wish) ? wish : (rail.ready.find((v) => v !== state.view) ?? 'map'))
})

// Find --------------------------------------------------------------------------------------------

const find = get<HTMLDialogElement>('find')
light(find)
function openFind() {
  const list = el('ul', {})
  const run = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean)
    const hits = atlas.nodes
      .filter((n) => words.every((w) => (n.name + ' ' + n.short).toLowerCase().includes(w)))
      .slice(0, 12)
    list.replaceChildren(
      ...hits.map((n) =>
        el(
          'li',
          {},
          el(
            'button',
            { type: 'button', onclick: () => pick(n.id) },
            n.name,
            el(
              'span',
              {},
              atlas
                .path(n)
                .slice(0, -1)
                .map((p) => p.short)
                .join(' / '),
            ),
          ),
        ),
      ),
      ...(hits.length ? [] : [el('li', { class: 'nothing' }, 'No capability has this name')]),
    )
  }
  const pick = (id: string) => {
    find.close()
    select(id)
  }
  const input = el('input', {
    type: 'search',
    'aria-label': 'Name of a capability',
    placeholder: 'Find a capability',
    oninput: run,
  })
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') list.querySelector('button')?.click()
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      list.querySelector('button')?.focus()
    }
  })
  list.addEventListener('keydown', (e) => {
    const all = [...list.querySelectorAll('button')]
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    const to = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : NaN
    if (Number.isNaN(to)) return
    e.preventDefault()
    ;(all[to] ?? input).focus()
  })
  find.replaceChildren(input, list)
  run()
  find.showModal()
  input.focus()
}
get('find-open').addEventListener('click', openFind)

addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement
  if (e.ctrlKey || e.metaKey || e.altKey || t.closest('input, select, textarea, dialog')) return
  if (e.key === '/') openFind()
  else if (e.key === ']' || e.key === '[') {
    const list = rail.ready
    const at = list.indexOf(state.view)
    go(list[(at + (e.key === ']' ? 1 : -1) + list.length) % list.length])
  } else return
  e.preventDefault()
})

phone.addEventListener('change', () => first?.update({ ...look(state.view, !!second), motion: 0 }))
addEventListener('popstate', () => {
  const next = readAddress()
  const same = next.model === state.model && next.focus === state.focus && next.level === state.level
  state = next
  void (async () => {
    if (!same) {
      model = await loadModel(state.model)
      atlas = atlasOf(model, state)
      first.update({ model: atlas })
      rail.show(atlas, state.dark, state.view)
      fillModels()
    }
    first.update({
      ...look(state.view, !!second),
      view: state.view,
      params: state.params,
      encode: encodingOf(state, viewOf(state.view)),
      selected: state.select,
      theme: theme(),
    })
    rail.mark(state.view)
    bar()
  })()
})

// Start -------------------------------------------------------------------------------------------

async function open() {
  document.documentElement.dataset.theme = theme()
  try {
    model = await loadModel(state.model)
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error))
    return
  }
  // A link can come from a person who looked at data that is only in their own browser.
  const lost = state.model === mine.id ? !mine.read() : !samples.some((s) => s.id === state.model)
  if (lost) {
    const why =
      state.model === mine.id
        ? 'This link is for data that is only in the browser of its sender. Ask for the model file, and open it with Use your data.'
        : 'There is no model with the name ' + state.model + '.'
    state = {
      ...state,
      model: samples[0].id,
      select: null,
      focus: null,
      level: null,
      params: {},
      encode: {},
    }
    if (!embed) toast(why + ' This is the ' + samples[0].name.toLowerCase() + '.')
  }
  if (state.focus && !atlasOf(model, { focus: null, level: null }).find(state.focus)) state.focus = null
  atlas = atlasOf(model, state)
  if (state.select && !atlas.find(state.select)) state.select = null
  start()
  window.atlasApp = { view: () => first, go, views: views.map((v) => v.id) }
  if (embed) return
  rail.show(atlas, state.dark, state.view)
  fillModels()
  bar()
  if (state.second) compare(state.second)
  address()
}
void open()

declare global {
  interface Window {
    /** For tests and for a film of the app. It is there when the first view is drawn. */
    atlasApp?: { view: () => Mounted; go: typeof go; views: readonly string[] }
  }
}
