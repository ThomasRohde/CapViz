import { defaults, frames, asModel } from '../index.js'
import type { Bounds, Options } from '../index.js'
import { steps } from '../experiments/sequence.js'
import type { Dataset } from '../experiments/sequence.js'
import type { Drawing } from '../experiments/manual.js'
import { Viewport } from './viewport.js'
import { overlays, report, overlayChoices, findings, percent, comparison } from './inspection.js'
import type { Overlay } from './inspection.js'
import { autoTitle, bankOptions, referenceOptions, variants } from './study.js'
import type { Run, Variant, Request, Source, View, Pairing } from './study.js'
import { participant, shuffle, preference, loadVotes, storeVotes, voteExport } from './preferences.js'
import type { Choice } from './preferences.js'
import { download, json, vector, raster, rasterSize } from './export.js'
import {
  $,
  all,
  button,
  select,
  input,
  installIcons,
  tab,
  panel,
  menu,
  pressed,
  notice,
  rounded,
} from './ui.js'
import { explore } from './find.js'

installIcons()
const cameras = [new Viewport($('paneA')), new Viewport($('paneB'))]
const heads = [$('headA'), $('headB')]
const dims = ['leafWidth', 'leafHeight', 'padding', 'gap', 'titleHeight', 'fontSize'] as const
const layers = new Set<Overlay>(),
  collapsed = new Set<string>()
let model: Dataset | undefined, imported: Dataset | undefined, source: Source, drawing: Drawing
let view: View = 'map',
  target: keyof typeof frames = '16:9',
  paired = false,
  frameView = false,
  linked = true
let active = 0,
  selected: string | undefined,
  highlight: Bounds | undefined,
  pinned: Run | undefined,
  runs: Run[] = []
let worker: Worker | undefined,
  loadVersion = 0,
  openBeforeReview = false
let votes = loadVotes(),
  session = participant(),
  choice: Choice | undefined,
  revealed = false,
  started = 0,
  queue: string[] = []
let catalog: Source[] = []
const option = (id: string) => select(id).value as Variant
const pairing = () => select('pairing').value as Pairing
const titles = (key: Variant) => variants[key]
const manual = () =>
  option('algorithm') === 'manual' ||
  (view !== 'map' && (view === 'review' || pairing() === 'algorithms') && option('algorithmB') === 'manual')
const blind = () => view === 'review' && !revealed
const small = () => innerWidth <= 780
const sourceFile = async (id: string) => {
  const response = await fetch(new URL('../../data/' + id + '.json', import.meta.url))
  if (!response.ok) throw Error('Missing fixture ' + id)
  return response.json()
}
function toModel(value: unknown): Dataset {
  const normalized: Dataset = asModel(value as Dataset)
  const seq = (value as Dataset)?.editSequences
  if (seq !== undefined) {
    if (!Array.isArray(seq)) throw Error('Expected an array of edit sequences.')
    for (const s of seq) {
      if (
        !s ||
        typeof s.name !== 'string' ||
        !Array.isArray(s.steps) ||
        !s.steps.every(
          (t) =>
            typeof t.name === 'string' &&
            Array.isArray(t.operations) &&
            t.operations.every((op) => ['add', 'rename', 'move', 'remove'].includes(op?.type)),
        )
      )
        throw Error('Invalid edit sequence.')
      steps(normalized, s)
    }
    normalized.editSequences = seq
  }
  return normalized
}
function reset() {
  for (const key of [...dims, 'frontier', 'budget'] as const) input(key).value = String(defaults[key])
  input('width').value = ''
  select('depth').value = '0'
  target = '16:9'
  collapsed.clear()
  selected = undefined
  highlight = undefined
  input('update').checked = true
}
function geometrySettings(): Options {
  const width = input('width')
  if (width.validity.badInput) throw Error('Enter a whole number for width, or leave it blank.')
  const cfg: Options = {
    frame: frames[target],
    depth: Number(select('depth').value),
    collapsed: [...collapsed],
  }
  if (width.value) cfg.maxWidth = Number(width.value)
  for (const key of [...dims, 'frontier', 'budget'] as const) cfg[key] = input(key).valueAsNumber
  return cfg
}
function variantLists() {
  const items = Object.entries(variants)
  for (const [key, fallback] of [
    ['algorithm', 'flush'],
    ['algorithmB', 'ordered'],
  ]) {
    const el = select(key),
      previous = el.value
    el.replaceChildren()
    const archive = document.createElement('optgroup')
    archive.label = 'Experiments'
    for (const [v, title] of items) {
      if (v === 'manual' && source.id !== 'gallery-36') continue
      const o = new Option(title, v)
      if (['auto', 'initial', 'cohesion', 'guides', 'hierarchy', 'adaptive', 'control'].includes(v))
        archive.append(o)
      else el.append(o)
    }
    el.append(archive)
    el.value = previous
    if (!el.value) el.value = fallback
  }
}
function editOptions() {
  const seq = model?.editSequences?.[Number(select('sequence').value)]
  select('step').replaceChildren(new Option('Original model', '0'))
  for (const [i, t] of (seq?.steps ?? []).entries())
    select('step').add(new Option(i + 1 + ' · ' + t.name, String(i + 1)))
  $('edits').hidden = !seq?.steps.length
  $('sequenceLine').hidden = (model?.editSequences?.length ?? 0) < 2
  input('query').value = ''
}
function syncSettings() {
  const review = view === 'review',
    compare = view === 'compare'
  paired = view !== 'map'
  const edits = !$('edits').hidden
  const hasPrior = edits && select('step').selectedIndex > 0
  const v = option('algorithm')
  const history = !['ordered', 'matched', 'balanced', 'manual'].includes(v)
  const pairs = select('pairing')
  for (const o of pairs.options)
    o.disabled =
      (o.value === 'edit' && !edits) ||
      (o.value === 'stability' && (!edits || !history)) ||
      (o.value === 'pin' && !pinned)
  if (pairs.selectedOptions[0].disabled) pairs.value = 'algorithms'
  const by = pairing()
  if (compare && ['edit', 'stability'].includes(by) && !hasPrior) select('step').selectedIndex = 1
  $('pairSettings').hidden = !compare
  $('pairHelp').textContent =
    by === 'pin'
      ? 'The pinned map stays fixed while you change the current map.'
      : by === 'stability'
        ? 'Both sides show the same edit. Only B reuses the previous layout.'
        : by === 'edit'
          ? 'Choose the change to see in pane B.'
          : ''
  $('algorithmText').textContent = compare && by === 'algorithms' ? 'Algorithm A' : 'Algorithm'
  $('otherAlgorithm').hidden = !compare || by !== 'algorithms'
  $('compareEdit').hidden = view !== 'map'
  $('usePrevious').hidden = !(
    history &&
    ((compare && by === 'pin') || (edits && (!compare || by !== 'stability')))
  )
  const fixed = manual()
  $('manualNote').hidden = !fixed
  $('bankPreset').hidden = source?.id !== 'matched-bank'
  $<HTMLFieldSetElement>('dimensions').disabled = fixed
  input('width').disabled = select('depth').disabled = fixed
  $('advanced').hidden = fixed
  if (fixed) {
    for (const key of dims) input(key).value = String(referenceOptions[key])
    select('depth').value = '0'
    input('width').value = ''
    collapsed.clear()
  }
  for (const b of all('[data-frame]')) pressed(b, b.dataset.frame === target)
  for (const b of all('[data-mode]')) pressed(b, b.dataset.mode === view)
  $('columnB').hidden = heads[0].hidden = !paired
  $('scaleMode').hidden = !compare
  $('frameView').hidden = paired
  $('pin').hidden = review
  $('review').hidden = !review
  $('import').hidden = review
  select('model').disabled = review
  if (review) panel(false)
  $('open').hidden = review || !$('panel').hidden
  pressed($('frameView'), frameView)
  pressed($('sync'), linked)
  pressed($('independent'), !linked)
}

function bankPreset() {
  for (const key of dims) input(key).value = String(bankOptions[key])
  input('width').value = String(bankOptions.maxWidth)
  select('depth').value = '0'
  collapsed.clear()
}
/** Only the initial catalog view can be selected by a gallery link. */
function launchView(params: URLSearchParams) {
  const choose = (id: string, value: string | null) => {
    const field = select(id)
    if (!value || ![...field.options].some((o) => o.value === value)) return false
    field.value = value
    return true
  }
  const frame = params.get('frame')
  if (frame && Object.hasOwn(frames, frame)) target = frame as keyof typeof frames
  choose('depth', params.get('depth'))
  choose('step', params.get('step'))
  const variant = (key: string) => (params.get(key) === 'stable' ? 'capviz' : params.get(key))
  choose('algorithm', variant('baseline'))
  if (source.id === 'matched-bank' && params.get('reference') === '498') bankPreset()
  const comparison = variant('compare')
  if ((comparison === 'edit' || comparison === 'stability') && !$('edits').hidden) {
    select('pairing').value = comparison
    view = 'compare'
  } else if (choose('algorithmB', comparison)) view = 'compare'
  const inspect = params.get('inspect')
  const layer = all<HTMLInputElement>('[data-layer-toggle]').find((item) => item.value === inspect)
  if (layer) {
    layer.checked = true
    layers.add(layer.value as Overlay)
  }
  if (layer || inspect === 'report') tab('inspection')
}
async function load(id: string, keep = false, launch?: URLSearchParams) {
  const version = ++loadVersion
  cancel()
  model = undefined
  select('model').value = id
  loading()
  try {
    const next = id === 'custom' ? imported : toModel(await sourceFile(id))
    if (version !== loadVersion || !next) return
    source =
      id === 'custom'
        ? { id, name: next.name ?? 'Imported model', family: 'custom', split: 'local' }
        : catalog.find((d) => d.id === id)!
    model = next
    select('depth').replaceChildren(new Option('All', '0'))
    let levels = [...model.roots],
      i = 1
    while (levels.length) {
      select('depth').add(new Option(String(i), String(i++)))
      levels = levels.flatMap((n) => (n.children ? [...n.children] : []))
    }
    select('sequence').replaceChildren(
      ...(model.editSequences ?? []).map((s, i) => new Option(s.name, String(i))),
    )
    variantLists()
    if (!keep) reset()
    else {
      collapsed.clear()
      selected = undefined
      highlight = undefined
    }
    if (!pinned || pairing() !== 'pin') select('pairing').value = 'algorithms'
    editOptions()
    if (launch) launchView(launch)
    draw()
  } catch (e) {
    if (version === loadVersion) {
      model = undefined
      failed(e)
    }
  }
}
function loading() {
  button('export').disabled = true
  button('pin').disabled = true
  button('vote').disabled = true
  $('workspace').setAttribute('aria-busy', 'true')
  $('state').textContent = 'Laying out…'
  $('state').className = ''
  notice()
  menu(false)
}
function cancel() {
  worker?.terminate()
  worker = undefined
}
function failed(error: unknown) {
  cancel()
  runs = []
  $('workspace').setAttribute('aria-busy', 'false')
  $('caption').textContent = 'Layout unavailable'
  $('state').textContent = 'Check settings'
  $('state').className = 'attention'
  $('count').textContent = $('size').textContent = $('frameText').textContent = ''
  for (const camera of cameras) camera.scene.replaceChildren()
  for (const head of heads) {
    head.querySelector('span')!.textContent = ''
    head.querySelector('small')!.textContent = ''
  }
  $('report').textContent = 'Adjust the settings to continue.'
  $('results').replaceChildren()
  $('selection').hidden = true
  notice(error instanceof Error ? error.message : String(error))
  button('pin').disabled = true
  button('export').disabled = !votes.length
  if (view === 'review') reveal('This pair cannot be reviewed.')
}
function draw() {
  if (!model) return
  cancel()
  syncSettings()
  loading()
  runs = []
  active = view === 'compare' && pairing() !== 'algorithms' ? 1 : 0
  highlight = undefined
  if (view === 'review') {
    revealed = false
    choice = undefined
    $('ballot').hidden = true
    $('reveal').hidden = true
    input('reason').value = ''
    select('strength').value = 'material'
    for (const el of all('[data-vote]')) pressed(el, false)
    for (const head of heads) head.classList.add('blind')
    for (const c of cameras) c.scene.replaceChildren()
    $('caption').textContent = 'Blind review'
    $('count').textContent = $('frameText').textContent = $('size').textContent = ''
  }
  try {
    const req: Request = {
      model,
      source,
      options: geometrySettings(),
      drawing: manual() ? drawing : undefined,
      step: Number(select('step').value),
      sequence: Number(select('sequence').value),
      update: input('update').checked,
      pairing: view === 'review' ? 'algorithms' : pairing(),
      view,
      variant: option('algorithm'),
      other: option('algorithmB'),
      pin: view === 'compare' && pairing() === 'pin' ? pinned : undefined,
    }
    const job = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    worker = job
    job.onerror = (e) => {
      if (worker === job) failed(e.message || 'Cannot load the layout worker.')
    }
    job.onmessage = (event: MessageEvent<{ runs?: Run[]; error?: string }>) => {
      if (worker !== job) return
      cancel()
      try {
        const result = event.data
        if (!result.runs) throw Error(result.error ?? 'Layout failed.')
        runs = blind() ? shuffle(result.runs) : result.runs
        $('workspace').setAttribute('aria-busy', 'false')
        if (selected && !runs[0].map.nodes.some((n) => n.id === selected)) selected = undefined
        display()
        if (blind()) {
          const [a, b] = runs
          if (!a.quality.comparable || !b.quality.comparable) reveal('Skipped · fallback or failed checks')
          else if (a.drawingId === b.drawingId) reveal('Identical drawings · no vote needed')
          else {
            started = performance.now()
            $('ballot').hidden = false
            $('privacy').hidden = false
          }
        }
      } catch (e) {
        failed(e)
      }
    }
    job.postMessage(req)
  } catch (e) {
    failed(e)
  }
}
function visible() {
  return cameras.slice(0, runs.length)
}
function fit() {
  if (!runs.length) return
  const scale = Math.min(...visible().map((c) => c.fitScale))
  for (const c of visible()) c.fit(linked ? scale : c.fitScale)
  updateZoom()
}
function updateZoom() {
  const camera = cameras[active]
  $('zoom').textContent = rounded(camera.scale * 100) + '%'
  const current = runs[active]
  if (!current) return
  $('frameText').textContent = blind()
    ? 'Linked navigation'
    : (paired && !linked ? 'Independent · ' : '') +
      target +
      ' target · ' +
      rounded(current.analysis.metrics.displayType) +
      ' px text'
}
function display() {
  runs.forEach((r, i) => cameras[i].set(r.map, paired ? !linked : frameView))
  fit()
  announce()
}
function announce() {
  const r = runs[active]
  if (!r) return
  const { metrics: m } = r.analysis
  const masked = blind()
  const review = view === 'review'
  const invalid = runs.reduce((n, x) => n + x.violations.length, 0)
  const fallback = runs.some((x) => x.map.stats.fallback)
  const smallType = runs.some((x) => x.analysis.metrics.displayType < 10)
  const identical = runs.length === 2 && runs[0].drawingId === runs[1].drawingId
  $('caption').textContent = masked
    ? 'Blind review'
    : paired
      ? review
        ? 'Review result'
        : pairing() === 'edit'
          ? 'Before and after'
          : pairing() === 'pin'
            ? 'Pinned comparison'
            : 'Comparison'
      : r.title
  $('count').textContent = masked
    ? 'Same scale · randomized sides'
    : m.nodes + ' capabilities · ' + m.leaves + ' leaves'
  $('size').textContent = masked
    ? 'Same scale'
    : (paired ? (active ? 'B' : 'A') + ' · ' : '') + r.map.width + ' × ' + r.map.height + ' px'
  $('state').className = masked ? '' : invalid || fallback || smallType ? 'attention' : 'ready'
  $('state').textContent = masked
    ? ''
    : invalid
      ? invalid + ' failed checks'
      : fallback
        ? 'Fallback'
        : identical
          ? 'Identical'
          : smallType
            ? 'Small at fit'
            : 'Checked'
  button('export').disabled = masked
  button('pin').disabled = !!invalid
  for (const [i, head] of heads.entries()) {
    const x = runs[i]
    head.classList.toggle('active', !masked && i === active)
    head.classList.toggle('blind', masked)
    head.setAttribute('aria-pressed', String(!masked && i === active))
    head.querySelector('span')!.textContent =
      masked || !x ? '' : x.title + (x.map.stats.fallback ? ' · fallback' : '')
    head.querySelector('small')!.textContent =
      masked || !x ? '' : x.map.width + ' × ' + x.map.height + ' px'
  }
  if (!masked) {
    const messages = runs.flatMap((v, i) =>
      v.map.diagnostics
        .filter((d) => d.severity !== 'info')
        .slice(0, 2)
        .map((d) => (paired ? (i ? 'B · ' : 'A · ') : '') + d.message),
    )
    notice(messages.join('  ·  '))
    inspect()
  }
  updateZoom()
  applyLayers()
}
function inspect() {
  const r = runs[active]
  if (!r) return
  const move = all<HTMLInputElement>('[data-layer-toggle="movement"]')[0]
  move.disabled = !runs.some((x) => x.previous)
  if (move.disabled) {
    move.checked = false
    layers.delete('movement')
  }
  if (!$('inspection').hidden) {
    $('report').innerHTML =
      comparison(runs) + (paired ? '<h3>Pane ' + (active ? 'B' : 'A') + '</h3>' : '') + report(r)
    for (const b of all('[data-finding]'))
      b.onclick = () => {
        const f = findings(r)[Number(b.dataset.finding)]
        layers.add(f.layer)
        const check = all<HTMLInputElement>('[data-layer-toggle]').find((el) => el.value === f.layer)!
        check.checked = true
        selected = undefined
        highlight = f.bounds
        if (small()) panel(false)
        cameras[active].focus(f.bounds)
        applyLayers()
      }
  }
  if (!$('explore').hidden)
    explore(r, selected, collapsed, pick, (id) => {
      if (manual() || (pairing() === 'pin' && view === 'compare' && active === 0)) {
        notice('The reference geometry is fixed. Choose the current map to collapse a group.')
        return
      }
      if (collapsed.has(id)) collapsed.delete(id)
      else collapsed.add(id)
      draw()
    })
}
function pick(id: string, focus = false) {
  if (view === 'review' || !runs.length) return
  const node = runs[active]?.map.nodes.find((n) => n.id === id)
  if (!node) return
  selected = id
  highlight = undefined
  if (!focus) {
    panel(true)
    tab('explore')
  }
  if (focus) {
    if (small()) panel(false)
    cameras[active].focus(node)
  }
  inspect()
  applyLayers()
}
function applyLayers() {
  const show = view === 'review' ? new Set<Overlay>() : layers
  runs.forEach((r, i) => {
    const enabled = new Set(show)
    if (i === 0 && view === 'compare' && ['edit', 'pin'].includes(pairing())) enabled.delete('movement')
    overlays(
      cameras[i].scene,
      r,
      enabled,
      view === 'review' ? undefined : selected,
      active === i ? highlight : undefined,
    )
  })
  $('layerHelp').textContent = layers.has('movement')
    ? 'Arrows follow common centres. Green marks additions and dashed red marks removals.'
    : layers.has('stretch')
      ? 'Dashed outlines mark expanded groups. Shading shows height added below their content.'
      : layers.has('space')
        ? 'Largest clear rectangle per group after half-gutters.'
        : layers.has('guides')
          ? 'Shared vertical edges and row starts. Violet marks cross-level edges.'
          : 'Layers are excluded from clean exports.'
}

function mode(next: View) {
  if (view === next) return
  menu(false)
  if (view === 'review') panel(openBeforeReview && !small())
  if (next === 'review') {
    openBeforeReview = !$('panel').hidden
    if (option('algorithm') === option('algorithmB'))
      select('algorithmB').value = option('algorithm') === 'flush' ? 'ordered' : 'flush'
    linked = true
    queue = manual()
      ? []
      : shuffle(catalog.filter((x) => x.id !== source.id && x.id !== 'enterprise-1700').map((x) => x.id))
    session = participant()
    selected = undefined
  }
  view = next
  draw()
}
function reveal(text: string) {
  revealed = true
  $('ballot').hidden = true
  $('reveal').hidden = false
  $('privacy').hidden = true
  $('reviewStatus').textContent = text
  $('revealDetail').textContent = runs
    .map(
      (r, i) =>
        (i ? 'B' : 'A') +
        ' · ' +
        (r.map.auto ? autoTitle(r.map) : titles(r.variant)) +
        ' · ' +
        percent(r.analysis.metrics.frameFill) +
        ' fill' +
        (r.map.stats.fallback ? ' · fallback' : ''),
    )
    .join('     /     ')
  button('next').disabled = !queue.length
  if (runs.length) announce()
}
function activate(i: number) {
  if (i === active || !runs[i]) return
  active = i
  highlight = undefined
  if (!blind()) announce()
}
function offerExport() {
  const r = runs[active]
  for (const b of all<HTMLButtonElement>('[data-save]')) {
    const what = b.dataset.save
    b.disabled =
      what === 'preferences'
        ? !votes.length
        : !r || (!!r.violations.length && (what === 'svg' || what === 'png'))
  }
  $('voteCount').textContent = String(votes.length)
  $('exportTitle').textContent = r ? (paired ? (active ? 'B · ' : 'A · ') : '') + r.title : 'Records'
  const size = r && rasterSize(r)
  $('pixels').textContent = size ? size.width + ' × ' + size.height : ''
  menu($('exports').hidden)
}
async function save(what: string) {
  menu(false)
  const r = runs[active]
  try {
    if (what === 'preferences') return download(json(voteExport(votes)), 'capviz-preferences.json')
    if (!r || blind()) return
    const slug = 'capviz-' + r.source.id + '-' + r.variant + (r.step ? '-step-' + r.step : '')
    if (what === 'layout') download(json(r.map), slug + '-layout.json')
    if (what === 'model') download(json(r.model), slug + '-model.json')
    if (what === 'svg') download(vector(r), slug + '.svg')
    if (what === 'png') download(await raster(r), slug + '.png')
    if (what === 'experiment')
      download(
        json({
          version: 1,
          kind: 'capviz.experiment',
          recordedAt: new Date().toISOString(),
          view,
          comparison: paired ? (view === 'review' ? 'blind' : pairing()) : null,
          linked: paired && linked,
          frameView,
          overlays: view === 'review' ? [] : [...layers],
          activeSide: active ? 'B' : 'A',
          sides: runs.map((x, i) => ({
            ...x,
            camera: { x: cameras[i].x, y: cameras[i].y, scale: cameras[i].scale },
          })),
        }),
        slug + '-experiment.json',
      )
  } catch (e) {
    notice('Export failed. ' + String(e))
  }
}
function connect() {
  // The desktop inspector becomes a drawer on a phone. Keep the map accessible on resize.
  matchMedia('(max-width: 780px)').addEventListener('change', (event) => {
    if (event.matches && view !== 'review') panel(false)
  })
  for (const b of all('[data-mode]')) b.onclick = () => mode(b.dataset.mode as View)
  for (const b of all('[data-tab]'))
    b.onclick = () => {
      tab(b.dataset.tab!)
      inspect()
      if (b.dataset.tab === 'explore') input('query').focus()
    }
  $('close').onclick = () => panel(false)
  $('open').onclick = () => {
    panel(true)
    inspect()
  }
  for (const [i, camera] of cameras.entries()) {
    heads[i].onclick = () => activate(i)
    camera.onActive = () => activate(i)
    camera.onPick = (id) => pick(id)
    camera.onFit = fit
    camera.onMove = () => {
      if (linked && paired) cameras[1 - i].follow(camera)
      updateZoom()
    }
  }
  const observer = new ResizeObserver(() => {
    if (!runs.length) return
    if (linked && cameras[0].fitted) fit()
    else for (const c of visible()) c.fitted ? c.fit() : c.update(false)
    updateZoom()
  })
  for (const c of cameras) observer.observe(c.pane)
  $('plus').onclick = () => cameras[active].zoom(cameras[active].scale * 1.25)
  $('minus').onclick = () => cameras[active].zoom(cameras[active].scale / 1.25)
  $('zoom').onclick = () => cameras[active].zoom(1)
  $('fit').onclick = fit
  $('frameView').onclick = () => {
    frameView = !frameView
    pressed($('frameView'), frameView)
    display()
  }
  for (const id of ['sync', 'independent'])
    $(id).onclick = () => {
      linked = id === 'sync'
      syncSettings()
      display()
    }
  $('pin').onclick = () => {
    if (!runs[active]) return
    pinned = runs[active]
    select('pairing').value = 'pin'
    if (view !== 'compare') mode('compare')
    else draw()
  }
  $('export').onclick = offerExport
  for (const b of all('[data-save]')) b.onclick = () => save(b.dataset.save!)
  document.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('.actions')) menu(false)
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      menu(false)
      highlight = undefined
      selected = undefined
      if (small()) panel(false)
      if (view !== 'review') {
        inspect()
        applyLayers()
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && view !== 'review') {
      e.preventDefault()
      panel(true)
      tab('explore')
      inspect()
      input('query').select()
    }
  })
  $('layers').innerHTML = overlayChoices()
  $('layers').onchange = () => {
    highlight = undefined
    layers.clear()
    for (const item of all<HTMLInputElement>('[data-layer-toggle]:checked'))
      layers.add(item.value as Overlay)
    applyLayers()
  }
  $('query').oninput = inspect
  $('expandAll').onclick = () => {
    select('depth').value = '0'
    collapsed.clear()
    draw()
  }
  for (const [key, f] of Object.entries(frames)) {
    const b = document.createElement('button')
    b.dataset.frame = key
    b.innerHTML = '<i style="width:' + Math.round((f.width / f.height) * 13) + 'px"></i>' + key
    b.onclick = () => {
      target = key as keyof typeof frames
      draw()
    }
    $('frames').append(b)
  }
  $('controls').onchange = (e) => {
    const id = (e.target as HTMLElement).id
    if (id === 'sequence') editOptions()
    if (id === 'step' && select('step').selectedIndex === 0 && ['edit', 'stability'].includes(pairing()))
      select('pairing').value = 'algorithms'
    if (id === 'algorithm' && option('algorithm') === option('algorithmB'))
      select('algorithmB').value = option('algorithm') === 'flush' ? 'ordered' : 'flush'
    if (id === 'pairing' && pairing() === 'pin' && !pinned) select('pairing').value = 'algorithms'
    draw()
  }
  $('compareEdit').onclick = () => {
    select('pairing').value = 'edit'
    mode('compare')
  }
  $('reset').onclick = () => {
    reset()
    draw()
  }
  $('bankPreset').onclick = () => {
    bankPreset()
    draw()
  }
  select('model').onchange = () => load(select('model').value)
  $('import').onclick = () => input('file').click()
  input('file').onchange = async () => {
    const file = input('file').files?.[0]
    if (!file) return
    try {
      const next = toModel(JSON.parse((await file.text()).replace(/^\uFEFF/, '')))
      if (next.name === 'Capability model') next.name = file.name
      imported = next
      select('model').querySelector('[value="custom"]')?.remove()
      select('model').add(new Option(next.name || file.name, 'custom'))
      await load('custom')
    } catch (e) {
      notice('Import failed. ' + String(e))
    } finally {
      input('file').value = ''
    }
  }
  for (const b of all('[data-vote]'))
    b.onclick = () => {
      if (!blind()) return
      choice = b.dataset.vote as Choice
      for (const el of all('[data-vote]')) pressed(el, b === el)
      button('vote').disabled = false
    }
  $('vote').onclick = () => {
    if (!choice || !blind()) return
    try {
      const vote = preference(
        runs,
        choice,
        select('strength').value,
        input('reason').value.trim(),
        {
          type: select('reviewer').value as 'agent' | 'human',
          id: session,
        },
        performance.now() - started,
        session,
      )
      const saved = loadVotes()
      const existing = new Set(votes.map((x) => x.id))
      votes = [...votes, ...saved.filter((x) => !existing.has(x.id)), vote]
      const stored = storeVotes(votes)
      const label = choice === 'reject both' ? 'Neither' : choice === 'tie' ? 'Tie' : choice
      reveal((stored ? 'Saved locally' : 'Session only · export to keep') + ' · ' + label)
    } catch (e) {
      notice(String(e))
    }
  }
  $('next').onclick = () => {
    const id = queue.shift()
    if (id) load(id, true)
  }
  $('reviewExit').onclick = () => mode('compare')
}
async function init() {
  catalog = await sourceFile('catalog')
  drawing = await sourceFile('manual-gallery')
  const list = select('model')
  for (const split of ['development', 'held-out']) {
    const group = document.createElement('optgroup')
    group.label = split === 'development' ? 'Development models' : 'Held-out models'
    for (const d of catalog.filter((x) => x.split === split)) group.append(new Option(d.name, d.id))
    list.append(group)
  }
  connect()
  panel(!small())
  const launch = new URL(location.href).searchParams
  const requested = launch.get('model')
  await load(catalog.find((d) => d.id === requested)?.id ?? 'telecom', false, launch)
}
init().catch(failed)
