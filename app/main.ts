import { mergeModels, mount, overview, viewOf, views } from '@trohde/capviz'
import type {
  Atlas,
  Channel,
  Detail,
  DrawOptions,
  ModelInput,
  MountOptions,
  Mounted,
  Scene,
  View,
} from '@trohde/capviz'
import { questions } from './ask.js'
import { away } from './away.js'
import { Check } from './check.js'
import { decks } from './deck.js'
import { el, get, toast } from './dom.js'
import { Editor } from './editor.js'
import { Line } from './line.js'
import { Notes } from './notes.js'
import { Own } from './own.js'
import { factBy, foundBy } from './proof.js'
import type { About } from './own.js'
import { Rail } from './rail.js'
import { samples } from './samples.js'
import { SharedFiles } from './shared-file.js'
import type { Handle } from './shared-file.js'
import { Shelf } from './shelf.js'
import { Side } from './side.js'
import { why } from './source.js'
import { answers, answersNow, completed } from './stage.js'
import type { Room, Stage } from './stage.js'
import { emptyBin, store } from './store.js'
import type { Card } from './store.js'
import { Code, files } from './share.js'
import { encodingOf, inAddress, knownColumns, readAddress, writeAddress } from './state.js'
import type { State } from './state.js'
import { Tour } from './tour.js'
import { Update } from './update.js'
import { Versions, inText } from './versions.js'
import type { Looking } from './versions.js'
import { Guard } from './guard.js'
import { Missing, Work, safeMerge } from './work.js'
import type { Change } from './work.js'

const embed = inAddress().get('embed') === '1'
document.body.classList.toggle('embed', embed)

let state = readAddress()
/** The model with all that happens to it: the edits, the undo and the store. Only `work` changes the model. */
const work = new Work()
// Two people or two tabs changed the same model. Changes of different things come together without a question.
work.merge = (base, mine, theirs) => {
  if (!base) return safeMerge(base, mine, theirs)
  const { model, conflicts } = mergeModels(base, mine, theirs)
  return {
    // Each side can remove what the other one left. Then there is no model with both changes.
    model: model.roots?.length ? model : null,
    conflicts: conflicts.map((c) => ({
      name: c.label ? c.name + ', ' + c.label : c.name,
      mine: inText(c.from),
      theirs: inText(c.to),
    })),
  }
}
let model: ModelInput
/** All of the model. The view shows the opened part of it, at the level that suits its size. */
let atlas: Atlas
let first: Mounted
let second: Mounted | null = null
let thumbs = 0
/** The filter whose capabilities have a mark in the view, such as `maturity<3`. */
let where = inAddress().get('where')
/** The sentence beside the view that a person chose: its number from 1. Its capabilities have the marks then. */
let finding = Number(inAddress().get('finding')) || null
/** The question whose fact is the headline, such as `What does Payments cost?` */
let asked = inAddress().get('asked')
/** The words of that sentence. In another picture they are different, and then the choice is over. */
let chosen = ''
/** The marks on the screen. The files get the same ones. */
let over: DrawOptions['over']
/** The map with only the found capabilities. A person can choose the complete map with marks: `false`. */
let only = inAddress().has('only') ? inAddress().get('only') === '1' : null
let sketch: MountOptions['sketch']
const hearers: (() => void)[] = []
const markers: (() => void)[] = []
/** An earlier version on the screen, in the place of the model. Nobody can change it. */
let old: Atlas | null = null

/** The opened part of the model, with all its levels. */
const part = () => (state.focus ? atlas.with({ focus: state.focus }) : atlas)
const detail = (): Detail => (sketch ? 'all' : (state.level ?? 'auto'))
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
  deep: [360, 1.6, 0],
  outage: [400, 1.9, 0],
  iceberg: [360, 1.95, 0],
  constellations: [400, 1.9, 0],
  clockwork: [400, 1.65, 0],
  division: [400, 2, 0],
  pinball: [400, 1.65, 0],
  ladders: [420, 1.9, 0],
  spectrum: [400, 1.9, 0],
  receipt: [420, 2.5, 0],
  fortress: [420, 1.7, 0],
  orchard: [400, 2, 0],
  autumn: [400, 2, 0],
  balance: [380, 1.75, 0],
  circuit: [400, 2.15, 0],
  eyes: [400, 2, 0],
  forecast: [380, 1.8, 0],
  arrivals: [380, 2.1, 0],
  table: [420, 2.4, 0],
  ascent: [380, 1.95, 0],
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

const guard = new Guard(() => (work.card ? work.id : null))
const rail = new Rail((view) => go(view), guard)
const notes = new Notes({
  select,
  choose(n) {
    finding = n
    chosen = (n && first.scene?.findings[n - 1]?.text) || ''
    void mark()
    address()
  },
  highlight: (ids) => {
    first.update({ highlight: ids })
    second?.update({ highlight: ids })
  },
  go: (view, id) => {
    state.select = id
    // This is a new question, so the filter of the last one is over.
    where = null
    go(view)
    for (const f of markers) f()
  },
  open: (id) => first.open(id),
  ready: (view) => rail.ready.includes(view),
})
const table = new Editor(work, (id) => select(id))
/** The grid paints first, so that a large view does not stop the keys. Without the editor, the view draws at once. */
const soon = (name: string, job: () => void) => (table.open ? table.later.run(name, job) : job())
const own = new Own({
  take: (file) => void take(file),
  // Pasted text can also be a file of Atlas.
  done: async (data, about) => {
    if (!live.given(data)) await create(data, about)
  },
})
const line = new Line()
const live = new SharedFiles(work, line, {
  open: (id) => {
    shelf.close()
    return change(id)
  },
  say: (text) => (shelf.shown ? shelf.say(text + '.') : toast(text)),
  take,
})
const shelf = new Shelf(work, live, {
  open: change,
  start: async (data, origin) => {
    await create(data, { origin, root: true })
    editor(true)
  },
  dark: () => state.dark,
})
const update = new Update(work, {
  own: (file, plan) => (file ? void own.take(file, plan) : own.show()),
  take: (file) => void take(file),
  show: () => go('redline'),
})

/** The number of files until now. */
let came = 0
/**
 * The one way for each file: a drop, "Choose a file" and the list of models. A file of Atlas opens itself. With a model
 * of the user, another file is probably the next version of it. All others make a new model.
 */
async function take(file: File, handle: Handle | null | Promise<Handle | null> = null) {
  const turn = ++came
  const place = () => (work.card && !own.open ? update : own)
  try {
    if (await live.take(file, await handle)) {
      // The model of the file is open now, and no dialog must hide it.
      own.close()
      update.close()
      return
    }
  } catch (error) {
    if (turn !== came) return
    // The sentence stands where the user is.
    if (shelf.shown) shelf.say(why(error))
    else place().fail(file.name, error)
    return
  }
  // Another file came while Atlas looked at this one.
  if (turn !== came) return
  shelf.close()
  await place().take(file)
}
for (const type of ['dragover', 'drop'] as const)
  addEventListener(type, (e) => {
    const data = e.dataTransfer
    if (embed || !data?.types.includes('Files')) return
    e.preventDefault()
    const file = data.files[0]
    if (type === 'dragover' || !file) return
    if (data.files.length > 1) toast('Atlas opens one file at a time. This is ' + file.name)
    void take(file, live.wayTo(data.items[0], file.name))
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
    params: stage.look.params ?? {},
    encode: encodingOf(state, first.view),
    focus: state.focus,
    detail: stage.look.detail ?? detail(),
    over,
    sketch,
    // A file from a phone has the same short names as its screen.
    ...(phone.matches &&
      small[state.view] && { minText: small[state.view][2] ?? 0, names: 'short' as const }),
  },
  encode: (view: View) => encodingOf(state, view),
  file: old ? null : (samples.find((s) => s.id === state.model)?.file ?? null),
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
    const says = finding && scene?.findings[finding - 1]?.text
    if (finding && scene && (!says || (chosen && says !== chosen))) {
      finding = null
      void mark()
      address()
    } else chosen = says || ''
    notes.show(atlas, around(), scene, state.select, finding)
    for (const f of hearers) f()
  })
}

function address(push = false) {
  if (embed) return
  const url =
    writeAddress(state, state.params) +
    (where ? '&where=' + encodeURIComponent(where) : '') +
    (finding ? '&finding=' + finding : '') +
    (asked ? '&asked=' + encodeURIComponent(asked) : '') +
    (where && only !== null ? '&only=' + (only ? 1 : 0) : '')
  if (state.model === work.id) work.memo({ last: url.slice(1) })
  if (push) history.pushState(null, '', location.pathname + url)
  else history.replaceState(null, '', location.pathname + url)
}

function pictures(wait = 700) {
  clearTimeout(thumbs)
  // The editor covers the list of views. The pictures come when it closes.
  thumbs = window.setTimeout(() => table.open || rail.show(part(), state.dark, state.view), wait)
}

function start() {
  guard.begin(state.view)
  first = mount(get('stage-a'), {
    model: atlas,
    view: state.view,
    theme: theme(),
    fonts: 'atlas',
    fit: 'box',
    ...look(state.view),
    zoom: embed ? true : 'wheel',
    controls: true,
    focus: state.focus,
    detail: detail(),
    selected: state.select,
    params: state.params,
    encode: encodingOf(state, viewOf(state.view)),
    onSelect: (id) => select(id, true),
    onHover: (id) => second?.hint(id),
    onFocus: opened,
    onDetail: leveled,
    onParams: (params) => {
      state.params = params
      address()
    },
    onDraw: drawn,
  })
}

/** The user opened a capability, or went back up. The other parts of the page follow. */
/** The picture before the editor led the view into another part. When the editor closes, it comes back. */
let led: { focus: string | null; select: string | null; asked: string | null } | null = null
let leading = false

function opened(id: string | null) {
  // The person opened this part, so it stays.
  if (!leading) led = null
  // A zoom over the deep map passes many capabilities. They are not steps for the Back button.
  const step = !first.view.sheet
  state.focus = id
  forgetFact()
  if (first.focus !== id) first.update({ focus: id })
  if (second && second.focus !== id) second.update({ focus: id })
  table.show(state.select)
  levels()
  pictures()
  address(step)
}
function leveled(to: Detail) {
  state.level = typeof to === 'number' ? to : null
  first.update({ detail: to })
  second?.update({ detail: to })
  levels()
  address()
}

/** Open a view. Each capability moves to its new place. */
function go(view: string, params: Record<string, string | number> = {}, push = true) {
  if (view === state.view && !Object.keys(params).length && first.view.id === view) {
    first.select(state.select)
    return
  }
  state.view = view
  state.params = params
  // The sentence and the fact belong to the last picture.
  finding = null
  asked = null
  if (led) led.asked = null
  over = marks()
  guard.begin(view)
  first.update({
    ...look(view, !!second),
    ...drawing(),
    view,
    params,
    encode: encodingOf(state, viewOf(view)),
    selected: state.select,
    highlight: null,
  })
  rail.mark(view)
  address(push)
}

/** The capabilities around the picture. A picture with only a few of them is not all that a person can go to. */
const around = () =>
  sketch ? atlas.with({ level: Math.min(state.level ?? 2, atlas.levels.length) }) : first.atlas

function select(id: string | null, fromView = false) {
  const was = state.select
  // A capability can be in a part that is not visible now. The page follows on the way to it, so it must know the new one.
  state.select = id
  if (!fromView && id) {
    const before = { focus: state.focus, select: was, asked }
    leading = table.open
    first.reveal(id)
    leading = false
    if (table.open && state.focus !== before.focus) led ??= before
  } else if (!fromView) first.select(null)
  // The way to it also takes away the old selection.
  state.select = id
  second?.select(id)
  notes.show(atlas, around(), first.scene, id, finding)
  table.show(id)
  address()
}

const enterers: ((room: Room) => void)[] = []
/** One large thing at a time: the view, the editor or the deck. The others close before it opens. */
function enter(room: Room) {
  if (room !== 'editor' && table.open) editor(false)
  if (room !== 'view' && second) compare(null)
  for (const f of enterers) f(room)
}

/** Beside the editor, the view of a large model does not move. Each picture of a movement would hold up the keys. */
const pace = () => (quiet() || atlas.full.total > 500 ? 0 : 450)
/** The editor, with the view or a panel beside it. */
const side = new Side(editor)
function editor(on: boolean) {
  if (on) enter('editor')
  if (on && old) lookAt(null)
  document.body.classList.toggle('editing', on)
  const was = table.open
  table.toggle(on, state.select)
  first.update({ motion: on ? pace() : undefined })
  side.refresh()
  if (was && !on) {
    const back = led
    led = null
    if (back) {
      select(back.select)
      if (state.focus !== back.focus) opened(back.focus)
      asked = back.asked
      void mark()
      address()
    }
    pictures(100)
  }
}

new Versions(work, side, line, {
  look: lookAt,
  redline: () => {
    // The difference needs the full width.
    enter('view')
    go('redline')
    scrollTo(0, 0)
  },
  select: (id) => select(id),
  arrived,
})
/** Show an earlier version in all parts of the page, or the model again. The editor closes, because it changes the model. */
function lookAt(v: Parameters<Looking['look']>[0]) {
  if (v) enter('view')
  if (v) scrollTo(0, 0)
  old = v && work.atlasOf(v.model)
  model = v?.model ?? work.model
  atlas = old ?? work.atlas
  if (!v) line.tell('look', null)
  check()
  redraw()
  rail.show(part(), state.dark, state.view)
}

/** The model changed, or another one opened. All parts of the page follow. */
work.on(({ reason, before }: Change) => {
  // The change of another person waits until the user is back from the earlier version.
  if (old && reason === 'update') return
  if (old) line.tell('look', null)
  if (reason === 'open') line.tell('bin', null)
  old = null
  model = work.model
  atlas = work.atlas
  if (reason === 'open') return
  check()
  table.show(state.select)
  soon('draw', () => {
    redraw()
    if (before && before.name !== atlas.name) head(first.scene)
    side.refresh()
    levels()
    pictures(1200)
    address()
  })
  address()
})
/** Draw the model again, at the same place. */
function redraw() {
  // A view that cannot show the model any more gives way to the map.
  const ready = overview(part(), [first.view], () => encodingOf(state, first.view))[0].ready
  void mark()
  const now = { model: atlas, focus: state.focus, selected: state.select, motion: pace() }
  guard.begin(ready ? state.view : 'map')
  if (ready) first.update(now)
  else {
    state.view = 'map'
    first.update({ ...now, ...look('map', !!second), view: 'map', params: {}, encode: undefined })
  }
  second?.update(now)
}
const renewed = 'Another tab deleted this model. With your change, it is a new model in this browser'
work.watch(() => {
  // The first change of a sample makes a copy of it, with its own address.
  if (state.model !== work.id && work.adopted) {
    state.model = work.id
    address()
    toast(
      work.adopted === 'deleted'
        ? renewed
        : 'This is now your own copy of the sample' + (store.lasting ? '. Atlas keeps your changes' : ''),
    )
  }
  // Another model is only half open now. Its bar comes with its view.
  if (state.model !== work.id) return
  check()
  bar()
})

// The bar -----------------------------------------------------------------------------------------

async function change(id: string) {
  try {
    if (!(await work.open(id))) return
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error))
    return
  }
  // A model of the user opens with the view that it had the last time.
  if (work.card?.last) state.view = readAddress(new URLSearchParams(work.card.last)).view
  arrived()
}

/** Keep a new model of the user, and show it. */
async function create(data: ModelInput, about: About) {
  try {
    await work.create(data, about)
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error))
    throw error
  }
  arrived()
  // Now there is something to lose, so the browser must keep it.
  void live.ask()
}

/** Another model is open. The view starts at its top. */
function arrived() {
  state = atTop(state)
  where = finding = asked = only = null
  void mark()
  renew()
}
const atTop = (s: State): State => ({
  ...s,
  model: work.id,
  select: null,
  focus: null,
  level: null,
  params: {},
  encode: {},
})

/** An address can name a model that is not here. Say where it is, and what is on the screen in its place. */
function missing(wanted: string, card: Card | null) {
  if (embed) return
  if (!card) {
    toast(
      (/^(own|m-.*)$/.test(wanted)
        ? 'The model of this address is not in this browser. When a person sent you the link, ask for the model file too, and open it here.'
        : 'There is no model with the name ' + wanted + '.') +
        ' You see ' +
        work.name +
        '.',
    )
    return
  }
  const back = async () => {
    try {
      await work.bin(card.id, false)
      await change(card.id)
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error))
    }
  }
  line.tell('bin', {
    text: card.name + ' is in the bin. You see ' + work.name + '.',
    does: [
      ['Take it back', () => void back()],
      ['Close', () => line.tell('bin', null)],
    ],
  })
}

/** A view that stopped the page with this model does not come again by itself. */
function another() {
  const { view } = state
  if (!guard.stops(view)) return
  const next = overview(part()).find((s) => s.ready && !guard.stops(s.view))
  if (!next) return
  state.view = next.view
  toast(
    viewOf(view).title +
      ' did not finish with this model the last time. You see ' +
      viewOf(next.view).title +
      ' in its place.',
  )
}
/** The last start did not finish. The user sees all models, and can choose. */
async function stopped(name: string) {
  await shelf.show()
  shelf.say(
    'The last time, Atlas stopped when it drew ' +
      name +
      ' as ' +
      viewOf(guard.left!.view).title +
      '. Your model is safe. When you open it, you see it in another view.',
  )
}

/** Show a new model in all parts of the page. */
function renew() {
  tour.close()
  rail.show(part(), state.dark, state.view)
  // A view that cannot show the new model gives way to the map.
  if (!rail.ready.includes(state.view)) state.view = 'map'
  another()
  guard.begin(state.view)
  first.update({
    ...look(state.view, !!second),
    model: atlas,
    view: state.view,
    params: {},
    encode: encodingOf(state, viewOf(state.view)),
    focus: null,
    detail: 'auto',
    selected: null,
    highlight: null,
  })
  second?.update({ model: atlas, focus: null, detail: 'auto', selected: null })
  if (second) fillSecond()
  rail.mark(state.view)
  bar()
  if (table.open) editor(true)
  address(true)
}

/** The levels of a small model. A large one has them in the line above the view. */
function levels() {
  const list = part().levels
  get('depth-box').hidden = atlas.total > 200 || list.length < 2
  const box = get<HTMLSelectElement>('depth')
  box.replaceChildren(
    new Option('All levels', ''),
    ...list
      .slice(0, -1)
      .map((n, i) => new Option((i ? 'Levels 1 to ' + (i + 1) : 'Level 1') + ' (' + n + ')', String(i + 1)))
      .reverse(),
  )
  box.value = state.level && state.level < list.length ? String(state.level) : ''
}

function bar() {
  levels()
  get('model-name').textContent = work.name
  get('own-open').textContent = work.card ? 'Update' : 'Use your data'
  get('model-state').textContent = !work.card
    ? 'Sample'
    : work.state === 'failed' || work.lost || !store.lasting
      ? 'Not saved'
      : work.state === 'later'
        ? 'Saving'
        : (live.says ?? 'Saved')
  for (const [id, what, label] of [
    ['undo', 'Undo', work.undoes],
    ['redo', 'Redo', work.redoes],
  ] as const) {
    const b = get<HTMLButtonElement>(id)
    b.disabled = !label || !!old
    b.title = label ? what + ': ' + label : 'Nothing to ' + what.toLowerCase()
  }
  document.body.classList.toggle('changed', !!(work.undoes ?? work.redoes))
  get('theme').setAttribute('aria-pressed', String(state.dark))
  get('compare').setAttribute('aria-pressed', String(!!second))
}

live.watch(bar)
get('shelf-open').addEventListener('click', () => shelf.show())
get('undo').addEventListener('click', () => work.undo())
get('redo').addEventListener('click', () => work.redo())
get('more').addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button')) get('more').hidePopover()
})
get<HTMLSelectElement>('depth').addEventListener('change', (e) =>
  leveled(Number((e.target as HTMLSelectElement).value) || 'auto'),
)
get('own-open').addEventListener('click', () => (work.card ? update.choose() : own.show()))
get('tour-open').addEventListener('click', () => (tour.open ? tour.close() : tour.start()))
get('table-open').addEventListener('click', () => editor(!table.open))
get('theme').addEventListener('click', () => {
  state.dark = !state.dark
  document.documentElement.dataset.theme = theme()
  first.update({ theme: theme(), motion: 0 })
  second?.update({ theme: theme(), motion: 0 })
  bar()
  address()
  pictures(200)
})

// The check of the model --------------------------------------------------------------------------

/** What is wrong in the model, with the view above it. */
const checks = new Check(work, {
  select: (id) => select(id),
  top: () => state.focus && first.open(null),
  mark: (ids) => {
    first.update({ highlight: ids })
    second?.update({ highlight: ids })
  },
  only: (ids, title) => table.only(ids, title),
  counted: () => side.tabs(),
  editing: () => side.editing,
})
side.add(checks)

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
    const close = el(
      'button',
      { type: 'button', 'aria-label': 'Close the second view', onclick: () => compare(null) },
      '×',
    )
    box.append(el('div', { class: 'second-pick' }, pick, close))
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
      zoom: 'wheel',
      controls: true,
      focus: state.focus,
      detail: detail(),
      selected: state.select,
      encode: encodingOf(state, viewOf(view)),
      onSelect: (id) => select(id),
      onHover: (id) => first.hint(id),
      onFocus: opened,
      onDetail: leveled,
      onDraw: (scene) => box.style.setProperty('background', scene?.ground ?? 'transparent'),
    })
    fillSecond()
  }
  bar()
  address()
}
get('compare').addEventListener('click', () => {
  if (second) return compare(null)
  enter('view')
  const pairs: Record<string, string> = {
    map: 'territory',
    territory: 'iris',
    iris: 'relief',
    shockwave: 'transit',
    outage: 'shockwave',
    compass: 'map',
  }
  const wish = pairs[state.view] ?? 'map'
  compare(rail.ready.includes(wish) ? wish : (rail.ready.find((v) => v !== state.view) ?? 'map'))
})

// The keys ------------------------------------------------------------------------------------------

addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement
  // In a field, the browser has its own undo for the letters.
  const key = e.key.toLowerCase()
  if (
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    (key === 'z' || key === 'y') &&
    !t.closest('input, textarea, dialog')
  ) {
    e.preventDefault()
    if (old) return
    if (key === 'y' || e.shiftKey) work.redo()
    else work.undo()
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey || t.closest('input, select, textarea, dialog')) return
  if (e.key === ']' || e.key === '[') {
    const list = rail.ready
    const at = list.indexOf(state.view)
    go(list[(at + (e.key === ']' ? 1 : -1) + list.length) % list.length])
  } else return
  e.preventDefault()
})

// The address holds the picture, so these links only move the focus.
for (const link of document.querySelectorAll<HTMLAnchorElement>('.skip'))
  link.addEventListener('click', (e) => {
    e.preventDefault()
    document.querySelector<HTMLElement>(link.hash === '#bar' ? '#shelf-open' : '.headline')?.focus()
  })
phone.addEventListener('change', () => first?.update({ ...look(state.view, !!second), motion: 0 }))
addEventListener('popstate', () => {
  let next = readAddress()
  const words = inAddress()
  if (table.open) {
    // The text of the open cell belongs to the model of the page before. Its change writes the address of that page.
    const [was, url] = [work.id, location.href]
    ;(document.activeElement as HTMLElement | null)?.blur()
    history.replaceState(null, '', url)
    // It can be the first change of a sample, and then the model has a new id.
    if (next.model === was) next.model = work.id
  }
  void (async () => {
    let here = true
    if (next.model === work.id) work.stay()
    else
      try {
        if (!(await work.open(next.model))) return
      } catch (error) {
        // The model on the screen stays there.
        if (error instanceof Missing) missing(next.model, error.card)
        else toast(error instanceof Error ? error.message : String(error))
        next = atTop(next)
        here = false
      }
    state = next
    where = here ? words.get('where') : null
    finding = (here && Number(words.get('finding'))) || null
    asked = here ? words.get('asked') : null
    only = words.has('only') ? words.get('only') === '1' : null
    chosen = ''
    check()
    first.update({
      ...look(state.view, !!second),
      model: atlas,
      view: state.view,
      focus: state.focus,
      detail: detail(),
      params: state.params,
      encode: encodingOf(state, viewOf(state.view)),
      selected: state.select,
      theme: theme(),
    })
    second?.update({ model: atlas, focus: state.focus, detail: detail(), selected: state.select })
    rail.show(part(), state.dark, state.view)
    table.show(state.select)
    bar()
    void mark()
    address()
  })()
})

/** An old address can name a capability that is not in the model now. */
function check() {
  if (state.focus && !atlas.find(state.focus)?.children.length) state.focus = null
  if (state.select && !atlas.find(state.select)) state.select = null
  const [lost] = knownColumns(state, atlas)
  if (lost && !embed) toast('This model has no column ' + lost + ', so the view shows its usual data.')
}

// The question, the headline and the deck -----------------------------------------------------------

let sketched: object | null = null
/** What the filter does with the picture: marks, or only the found capabilities. Then the levels say nothing. */
const drawing = () => ({ over, sketch, detail: detail(), path: sketch ? false : undefined })
const marked = () => !!(where || finding || asked)
/** The fact is about the picture that it came with. */
function forgetFact() {
  if (!asked) return
  asked = null
  void mark()
}
/** The marks of the chosen sentence, of the filter or of the fact. Undefined when the library is not here yet. */
function marks() {
  const library = answersNow()
  const found = library && where && !old ? foundBy(library, stage, true) : null
  const alone =
    !!found &&
    library!.isOnly({ view: state.view, only: only ?? undefined, ...(finding && { finding }) }, found)
  if (!alone) sketch = undefined
  else if (sketched !== found || !sketch) {
    const whole = part()
    sketched = found
    sketch = (_, __, options) => library!.onlyScene(whole, found, options)
  }
  if (alone) return undefined
  if (!library || !marked()) return undefined
  try {
    if (where || finding)
      return library.marksFor({ where: where ?? undefined, finding: finding ?? undefined }, atlas)
    // The opened part is all that the picture has, so a mark on it tells nothing.
    const nodes = factBy(library, atlas, asked!)?.nodes.filter((id) => id !== state.focus)
    return nodes?.length ? library.marksOf(nodes, atlas) : undefined
  } catch (error) {
    where = null
    toast(error instanceof Error ? error.message : String(error))
    return undefined
  }
}
const forget = (): Record<string, undefined> =>
  Object.fromEntries(Object.keys(first.scene?.values ?? {}).map((k) => [k, undefined]))
/** Draw the marks, or take them away. */
async function mark() {
  if (marked() && !answersNow()) await answers()
  const had = over ?? sketch
  const alone = !!sketch
  over = marks()
  if (over || sketch || had) first?.update({ ...drawing(), motion: alone === !!sketch ? 0 : undefined })
}

const stage: Stage = {
  work,
  get atlas() {
    return atlas
  },
  get scene() {
    return first?.scene ?? null
  },
  get dark() {
    return state.dark
  },
  get ready() {
    return rail.ready
  },
  get look() {
    const encode = encodingOf(state, viewOf(state.view))
    const chosen = {
      view: state.view,
      ...(Object.keys(state.params).length && { params: { ...state.params } }),
      ...(encode && Object.keys(encode).length && { encode: { ...encode } }),
      ...(state.focus && { focus: state.focus }),
      ...(state.level && { detail: state.level }),
      ...(where && { where, ...(state.view === 'map' && !finding && answersNow() && { only: !!sketch }) }),
      ...(finding && { finding }),
      ...(asked && { asked }),
    }
    if (!first?.scene) return chosen
    const { detail: level, ...all } = completed(chosen, first.scene)
    return sketch ? all : { ...all, detail: level }
  },
  get level() {
    return state.level
  },
  show(wish) {
    enter('view')
    state.view = wish.view
    state.params = { ...wish.params }
    state.encode[wish.view] = { ...(wish.encode as Record<string, string>) }
    state.focus = wish.focus ?? null
    state.level =
      wish.detail === 'all' ? part().levels.length : typeof wish.detail === 'number' ? wish.detail : null
    where = wish.where ?? null
    finding = wish.finding ?? null
    asked = wish.asked ?? null
    only = wish.only ?? null
    chosen = ''
    over = marks()
    const { follows } = viewOf(wish.view)
    // The capability of the answer is stronger than the one that was selected before.
    if (follows) state.select = (state.params[follows] as string | undefined) ?? null
    for (const f of markers) f()
    first.update({
      ...look(wish.view, !!second),
      view: wish.view,
      // The settings of the last picture of this view are not a part of the new one.
      params: { ...forget(), ...state.params },
      encode: encodingOf(state, viewOf(wish.view)),
      focus: state.focus,
      selected: state.select,
      highlight: null,
      ...drawing(),
    })
    // Without the library, the marks come a moment later.
    if (marked() && !answersNow()) void mark()
    rail.mark(wish.view)
    levels()
    address(true)
  },
  mark(text) {
    if (text) enter('view')
    where = text
    finding = asked = only = null
    for (const f of markers) f()
    void mark()
    address(true)
  },
  alone(on) {
    only = on
    finding = null
    if (on && state.view !== 'map') go('map')
    else void mark()
    address()
  },
  highlight: (ids) => first.update({ highlight: ids }),
  select(id) {
    if (document.body.classList.contains('decking')) enter('view')
    select(id)
  },
  enter,
  entered: (f) => void enterers.push(f),
  marked: (f) => void markers.push(f),
  on: (f) => void hearers.push(f),
}

// Start -------------------------------------------------------------------------------------------

async function open() {
  document.documentElement.dataset.theme = theme()
  // Without a model or a view in the address, the user goes on where he was. A link always wins.
  const plain = inAddress()
  const card = !embed && !plain.has('model') && !plain.has('view') ? await work.latest() : null
  if (card) {
    const words = new URLSearchParams(card.last ?? '')
    const last = readAddress(words)
    where = words.get('where')
    finding = Number(words.get('finding')) || null
    asked = words.get('asked')
    state = { ...last, model: card.id, dark: plain.has('theme') || !card.last ? state.dark : last.dark }
    document.documentElement.dataset.theme = theme()
  }
  const wanted = state.model
  let lost: Missing | null = null
  let halted: Card | undefined
  try {
    const id = (await work.find(wanted)) ?? wanted
    if (!embed && guard.left?.model === id) halted = (await work.list()).find((c) => c.id === id)
    await work.open(halted ? samples[0].id : id).catch(async (error) => {
      if (!(error instanceof Missing)) throw error
      lost = error
      // A link can come from a person whose data is only in their own browser. Then no other map may take its place.
      if (/^(own|m-.*)$/.test(wanted) && (embed || !error.card)) return away(embed)
      await work.open((error.card && (await work.latest())?.id) || samples[0].id)
    })
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error))
    return
  }
  if (!work.model) return
  state.model = work.id
  if (lost) {
    state = atTop(state)
    missing(wanted, (lost as Missing).card)
  }
  if (halted) state = { ...atTop(state), view: 'map' }
  // The last change of a page came after the deletion of its model, and then the page closed.
  if (!embed && wanted !== 'own' && work.id !== wanted && !lost && !halted) toast(renewed)
  check()
  another()
  start()
  if (marked()) void mark()
  window.atlasApp = {
    view: () => first,
    go,
    views: views.map((v) => v.id),
    work,
    stage,
    editor: table,
    update,
  }
  if (embed) return
  rail.show(part(), state.dark, state.view)
  bar()
  questions(stage)
  decks(stage)
  if (state.second) compare(state.second)
  address()
  void emptyBin().catch(() => {})
  if (halted) void stopped(halted.name)
}
void open()

declare global {
  interface Window {
    /** For tests and for a film of the app. It is there when the first view is drawn. */
    atlasApp?: {
      view: () => Mounted
      go: typeof go
      views: readonly string[]
      work: Work
      stage: Stage
      editor: Editor
      update: Update
    }
  }
}
