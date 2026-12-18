import { layout, renderSvg, frames } from '../../dist/index.js'
import { fingerprint } from '../../dist/experiments/hash.js'
import { archetypes } from '../../dist/research/archetypes.js'

const el = (id) => document.getElementById(id)
const labels = { stable: 'Stable', flush: 'Flush', adaptive: 'Adaptive Flush' }
const methods = Object.keys(labels)
const names = (keys) => keys.map((k) => labels[k]).join(' + ')
const text = (tag, content) => {
  const item = document.createElement(tag)
  item.textContent = content
  return item
}
async function load(url) {
  const r = await fetch(url)
  if (!r.ok) throw Error('Missing local file ' + url)
  return r.json()
}
const result = (k) => load('../../research/results/r6' + k + '.json')
const params = new URLSearchParams(location.search)
let frame = Object.hasOwn(frames, params.get('frame')) ? params.get('frame') : '1:1'
let serial = 0,
  items = [],
  pool = []
const models = new Map()
const failure = (e) => {
  el('sheet').replaceChildren()
  el('readout').hidden = true
  el('status').textContent = e.message
}
function note(review, index) {
  const row = document.createElement('div')
  row.className = 'vote'
  const levels = [...new Set(Object.values(review.ranks))].sort()
  // Preserve original wording. Show the letter key when a note refers to a panel.
  const showKey = /\b[ABC]\b/.test(review.reason)
  const name = (m) =>
    labels[m] +
    (showKey ? ' (' + Object.keys(review.letters).find((k) => review.letters[k].includes(m)) + ')' : '')
  const ranking = levels
    .map((n) =>
      methods
        .filter((m) => review.ranks[m] === n)
        .map(name)
        .join(' = '),
    )
    .join('  ›  ')
  row.append(text('span', 'Reviewer ' + (index + 1)), text('b', ranking), text('span', review.reason))
  return row
}
async function draw() {
  const ticket = ++serial
  const id = el('model').value,
    item = pool.find((m) => m.id === id)
  const index = pool.indexOf(item)
  const key = frame
  el('counter').textContent = index + 1 + ' / ' + pool.length
  for (const button of el('frames').children)
    button.setAttribute('aria-pressed', String(button.textContent === key))
  const state = new URLSearchParams({ model: id, frame })
  if (el('type').value) state.set('type', el('type').value)
  history.replaceState(null, '', '?' + state)
  const source = item.panel.rows.find((r) => r.id === id && r.frame === key)
  const expected = item.stats.fresh.find((r) => r.id === id && r.frame === key)
  const group = item.panel.inputs.find((x) => x.id === id)
  el('structure').textContent = [
    archetypes[group.archetype],
    group.domains + ' peers',
    group.leaves + ' leaves',
    item.set,
  ].join('  /  ')
  el('status').textContent = 'Rendering the three maps…'
  el('sheet').replaceChildren()
  el('readout').hidden = true
  if (!models.has(id)) models.set(id, await load('../../data/' + id + '.json'))
  if (ticket !== serial) return
  const model = models.get(id)
  const maps = methods.map((revision) => layout(model, { frame: frames[key], revision }))
  const width = Math.max(...maps.map((m) => m.width)),
    height = Math.max(...maps.map((m) => m.height))
  const articles = maps.map((map, i) => {
    const m = methods[i],
      meta = expected[m]
    const svg = renderSvg(map)
    if (fingerprint(svg) !== meta.svg)
      throw Error(
        'This drawing changed since the review. Rebuild the recorded Run 6 revision to see the panel results.',
      )
    const article = document.createElement('article')
    const title = text('h3', labels[m])
    if (source.top.includes(m) && source.distinct > 1) {
      title.className = 'top'
      title.append(text('span', source.top.length > 1 ? 'Joint first' : 'Panel choice'))
    }
    const button = document.createElement('button')
    button.className = 'art'
    button.setAttribute('aria-label', 'Enlarge ' + labels[m])
    button.innerHTML = svg
    const vector = button.querySelector('svg')
    vector.setAttribute(
      'viewBox',
      [(map.width - width) / 2, (map.height - height) / 2, width, height].join(' '),
    )
    vector.setAttribute('width', width)
    vector.setAttribute('height', height)
    button.onclick = () => {
      const d = el('zoom'),
        pane = d.querySelector('div')
      d.querySelector('strong').textContent = group.name + ' / ' + labels[m]
      pane.innerHTML = svg
      d.showModal()
      pane.scrollTo(0, 0)
    }
    const metrics = document.createElement('div')
    metrics.className = 'stats'
    for (const t of [
      map.width + ' × ' + map.height + ' px',
      meta.maxAddedHeight + ' px added',
      meta.displayType.toFixed(1) + ' px type',
    ])
      metrics.append(text('span', t))
    article.append(title, button, metrics)
    return article
  })
  el('sheet').replaceChildren(...articles)
  el('status').textContent = ''
  el('readout').hidden = false
  el('winner').textContent = source.distinct === 1 ? 'Identical layouts' : names(source.top)
  const pick = source.trial.revision
  el('prediction').textContent = labels[pick]
  el('prediction').classList.toggle('miss', !source.top.includes(pick))
  el('why').textContent = source.trial.reason
  el('caption').textContent = source.reviews.length ? 'Reviewers’ notes' : 'Automatic tie'
  el('votes').replaceChildren(...source.reviews.map(note))
  el('method').textContent =
    source.distinct === 1
      ? 'All three SVGs are identical. This frame required no vote.'
      : (source.representative
          ? ''
          : 'This frame uses the same drawings as another frame. The same ballots apply. ') +
        'The three AI reviewers saw ' +
        (source.distinct === 2 ? 'two distinct drawings' : 'three drawings') +
        ' in randomized order. The names shown here were hidden during review.'
}
function selectModel(id) {
  pool = items.filter((m) => !el('type').value || m.archetype === el('type').value)
  el('model').replaceChildren(...pool.map((m) => new Option(m.name, m.id)))
  if (pool.some((m) => m.id === id)) el('model').value = id
  for (const key of ['prev', 'next']) el(key).disabled = pool.length < 2
  return draw().catch(failure)
}
async function init() {
  const [original, more, stats, extra, newModels] = await Promise.all([
    result('-review'),
    result('-new-review'),
    result(''),
    result('-new'),
    result('-new-models'),
  ])
  for (const model of newModels) models.set(model.id, model)
  items = [
    ...original.inputs.map((m) => ({ ...m, panel: original, stats, set: 'Catalog' })),
    ...more.inputs.map((m) => ({ ...m, panel: more, stats: extra, set: 'New models' })),
  ].sort((a, b) => a.name.localeCompare(b.name, 'en'))
  for (const [id, title] of Object.entries(archetypes)) el('type').append(new Option(title, id))
  if (Object.hasOwn(archetypes, params.get('type'))) el('type').value = params.get('type')
  for (const key of Object.keys(frames)) {
    const button = text('button', key)
    button.onclick = () => {
      frame = key
      draw().catch(failure)
    }
    el('frames').append(button)
  }
  el('type').onchange = () => selectModel(el('model').value)
  el('model').onchange = () => draw().catch(failure)
  for (const [k, d] of [
    ['prev', -1],
    ['next', 1],
  ])
    el(k).onclick = () => {
      el('model').selectedIndex = (el('model').selectedIndex + d + pool.length) % pool.length
      draw().catch(failure)
    }
  await selectModel(params.get('model') ?? 'bakery')
}
init().catch(failure)
