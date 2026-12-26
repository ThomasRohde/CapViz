// The pages below /views/: the list of all views, and one page for each view.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import {
  createAtlas,
  draw,
  families,
  fromTable,
  overview,
  parseTable,
  toSvg,
  viewOf,
  views,
} from '../../dist/capviz.js'
import { bakery, columns } from '../../site/content/views.mjs'
import { kinds, sample } from '../../site/js/view-data.js'
import { figure, sentences } from '../../site/js/view-figure.js'
import { address, data, escape, page } from './shell.mjs'
import { missing, textOf } from './view-text.mjs'

/** The sample models, the bank first. Another one takes its place when the bank does not open a view. */
const files = ['retail-bank', ...readdirSync('models').map((f) => /^(.+)\.json$/.exec(f)?.[1])]
const atlases = new Map()
const load = (name) => {
  if (!atlases.has(name))
    atlases.set(name, createAtlas(JSON.parse(readFileSync(`models/${name}.json`, 'utf8'))))
  return atlases.get(name)
}
const opens = (model, id) => overview(model).find((s) => s.view === id)?.ready
const found = new Map()
/** The name of the sample model for a view, or undefined when no model has its data. */
export function sampleOf(id) {
  const view = viewOf(id)
  if (textOf(id).sample) return textOf(id).sample
  if (!found.has(view))
    found.set(
      view,
      files.find((name) => name && opens(load(name), id)),
    )
  return found.get(view)
}

/** Each family has one colour, on the list and on the pages of its views. */
const bands = {
  overview: ['#bfe3ea', '#102b35'],
  quality: ['#ffcf4a', '#102b35'],
  strategy: ['#087961', '#ffffff'],
  connection: ['#0e2430', '#ffffff'],
  change: ['#fbeee6', '#102b35'],
}
/** A new family gets a colour before a person chooses one. */
const free = ['#f5effc', '#eef7f3', '#fff6dd', '#e8f1ff']
const bandOf = (family) =>
  bands[family] ?? [free[Math.max(0, everyFamily().indexOf(family)) % free.length], '#102b35']
/** The families of the library, and a family that only a view has. */
const everyFamily = () => [...new Set([...Object.keys(families), ...views.map((v) => v.family)])]
/** All views in the order of the list, with the views of one family together. */
export const listed = () => everyFamily().flatMap((family) => views.filter((v) => v.family === family))
const sizeOf = (id) => (textOf(id).wide ? [1280, 700] : [960, 800])

/** A built-in view, with the colour of its page behind it. */
export const onGround = (id, ground = textOf(id).ground) =>
  ground ? { ...viewOf(id), ground: () => ground } : viewOf(id)

/** One drawing of the sample, as it is when the page opens. */
export const scene = (id, [width, height], options = {}) =>
  draw(load(sampleOf(id)), onGround(id), {
    width,
    height,
    params: textOf(id).params,
    fonts: 'atlas',
    ...options,
  })

const first = new Map()
/** The large drawing on the page of a view. More than one page needs it, and some layouts are slow. */
function opening(id) {
  const view = viewOf(id)
  if (!first.has(view)) first.set(view, scene(id, sizeOf(id), { uid: 'l' }))
  return first.get(view)
}

/** The drawing for a phone. On its screen, the smallest text gets the same scale as in the live view. */
function onPhone(id, options) {
  const { width, height, minText, names } = textOf(id).phone
  const less = Math.max(1, width / 390)
  return scene(id, [width, height], {
    ...(names && { names }),
    ...(minText && { minText: +(minText * less).toFixed(1) }),
    ...options,
  })
}

/** True when a view has parts that move slowly in the browser. */
const moves = (drawn) => /class="[^"]*\bcv-a\b/.test(toSvg(drawn))

/** SVG for the page itself. One decimal is sufficient for a path, and it makes the page lighter. */
function still(drawn) {
  return toSvg(drawn, { ground: false })
    .replace(/ d="[^"]+"/g, (d) => d.replace(/(\.\d)\d+/g, '$1'))
    .replace(/ width="\d+" height="\d+"/, '')
}

/** The rows of the bakery, with only the columns that a view needs. */
export function sheetOf(id) {
  const keep = ['Domain', 'Capability', ...(textOf(id).columns ?? [])]
  const lines = bakery.split('\n').map((l) => l.split('\t'))
  const at = keep.map((name) => lines[0].indexOf(name))
  return lines.map((cells) => at.map((i) => cells[i] ?? ''))
}

/** The smallest model that opens a view, from the sheet or from JSON. A new view can have none. */
export function smallest(id) {
  if (textOf(id).model) return JSON.parse(textOf(id).model)
  const text = sheetOf(id)
    .map((r) => r.join('\t'))
    .join('\n')
  const model = fromTable(parseTable(text), { name: 'Bakery' })
  return opens(createAtlas(model), id) ? model : undefined
}

/** All modules of the library, so that the browser can load them at the same time. */
function modules() {
  const seen = new Set()
  const visit = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const [, to] of readFileSync(file, 'utf8').matchAll(
      /^(?:import|export)[^'"]*from ['"](\.[^'"]+)/gm,
    ))
      visit(join(dirname(file), to))
  }
  visit('dist/capviz.js')
  return [...seen].map((f) => 'lib/' + relative('dist', f).replaceAll('\\', '/'))
}

// Code ------------------------------------------------------------------------------------------

/** Quiet comments and bright strings. The text of the code does not change. */
const paint = (code) =>
  escape(code)
    .replace(/(^|\s)(\/\/ .*)$/gm, '$1<s>$2</s>')
    .replace(/&quot;[^\n]*?&quot;|'[^'\n]*'/g, '<i>$&</i>')

const literal = (value) =>
  JSON.stringify(value, null, 1)
    .replace(/\n\s*/g, ' ')
    .replace(/"([a-z]\w*)":/gi, '$1:')
    .replaceAll('"', "'")

/** The address of the app, with the parameters of the page. */
const query = (id, more = {}) => {
  const name = sampleOf(id)
  const model = name && name !== files[0] ? { model: name } : {}
  return '?' + new URLSearchParams({ view: id, ...model, ...textOf(id).params, ...more })
}

function code(id) {
  const { params } = textOf(id)
  const view = viewOf(id)
  const name = sampleOf(id)
  const [npm, web] = name
    ? [`@trohde/capviz/models/${name}.json`, `${address}models/${name}.json`]
    : ['./my-model.json', 'my-model.json']
  const what = name === files[0] ? 'This is the sample bank.' : name ? 'This is a sample model.' : ''
  const options = (pad) =>
    [
      'model,',
      `view: '${id}',`,
      ...(params ? [`params: ${literal(params)},`] : []),
      `fonts: 'atlas',`,
      ...(name && opening(id).params.length ? ['controls: true,'] : []),
    ]
      .map((l) => pad + l)
      .join('\n')
  return [
    [
      'npm',
      `// npm install @trohde/capviz
import { mount } from '@trohde/capviz'
import '@trohde/capviz/fonts.css'
//${what && ' ' + what} Put your own model here.
import model from '${npm}' with { type: 'json' }

mount('#map', {
${options('  ')}
})`,
    ],
    [
      'Without an install',
      `<!doctype html>
<link rel="stylesheet" href="${address}fonts/fonts.css" />
<div id="map"></div>
<script type="module">
  import { mount } from '${address}lib/capviz.js'

  //${what && ' ' + what} Put the address of your own model here.
  const file = await fetch('${web}')
  const model = await file.json()

  mount('#map', {
${options('    ')}
  })
</script>`,
    ],
    [
      'As an element',
      `<script type="module">
  import { defineCapView } from '${address}lib/capviz.js'
  defineCapView()
</script>

<cap-view
  src="${web}"
  view="${id}"
${Object.entries(params ?? {})
  .map(([k, v]) => `  param-${k}="${v}"\n`)
  .join('')}  controls
></cap-view>`,
    ],
    [
      'As a frame',
      `<iframe
  src="${address}atlas/${escape(query(id, { theme: 'light', embed: 1 }))}"
  title="${escape(view.title + ': ' + view.question)}"
  width="100%"
  height="640"
  loading="lazy"
  style="border: 0"
></iframe>`,
    ],
  ]
}

// One view --------------------------------------------------------------------------------------

/** The small picture of a view. The build draws one when nobody made the file yet. */
const tile = (id) => {
  const file = `og/views/${id}-small.webp`
  return existsSync('site/' + file) ? file : `og/views/${id}-small.svg`
}
const picture = (id, up) => `<img src="${up}${tile(id)}" width="480" height="300" alt="" loading="lazy" />`

function sheet(id) {
  const [head, ...rows] = sheetOf(id)
  const cell = (text, name) =>
    `<td data-name="${escape(name)}"${text === '' ? ' class="none"' : ''}>${escape(text)}</td>`
  return `<div class="scroll" tabindex="0" role="region" aria-label="The rows of the sheet"><table class="rows" id="rows">
<thead><tr>${head.map((h) => `<th scope="col">${escape(h)}</th>`).join('')}</tr></thead>
<tbody>
${rows.map((r) => `<tr>${r.map((c, i) => cell(c, head[i])).join('')}</tr>`).join('\n')}
</tbody>
</table></div>`
}

/** What each column holds, and the names that CapViz also knows. */
function legend(id) {
  const { columns: own = [], optional: more = [], extra = [] } = textOf(id)
  const optional = new Set([...more, ...extra])
  // A channel that is not necessary makes its column optional.
  const view = viewOf(id)
  if (view.channels.every((c) => c.optional)) own.forEach((c) => optional.add(c))
  return `<dl class="fields">
${[...own, ...extra]
  .map((name) => {
    const [what, also] = columns[name]
    return `<div><dt>${name}${optional.has(name) ? ' <small>if you have it</small>' : ''}</dt><dd>${what}.${also ? ` CapViz also knows: ${also}.` : ''}</dd></div>`
  })
  .join('\n')}
</dl>`
}

/** What a view needs, for a new view without a sheet or a small model. */
const channels = (id) => `<dl class="fields">
${viewOf(id)
  .channels.map(
    (c) =>
      `<div><dt>${escape(c.label)}${c.optional ? ' <small>if you have it</small>' : ''}</dt><dd>${escape(c.hint)}</dd></div>`,
  )
  .join('\n')}
</dl>`

/** The first section: the question, the live view, and the sentences from the data. */
function hero(id, text) {
  const large = opening(id)
  const size = sizeOf(id)
  const narrow = onPhone(id, { uid: 'n' })
  const number = figure(large, load(sampleOf(id)))
  const rows = large.params.length + (text.choose ? 1 : 0) + (text.search ? 1 : 0)
  const sliders = large.params.filter((p) => p.type === 'range').length
  const many = rows > 2 && sliders > 0
  const { width, height } = text.phone
  const vars = {
    '--large': size.join(' / '),
    '--narrow': `${width} / ${height}`,
    '--ratio': (size[0] / size[1]).toFixed(3),
    '--rows': rows,
    // The controls of the view and the choice of the page stand in two boxes, each with its own edge.
    '--boxes': (large.params.length ? 1 : 0) + (rows > large.params.length ? 1 : 0),
    // On a phone, only the sliders of a view with many controls stand above the picture.
    ...(many && { '--sliders': sliders }),
    ...(text.pan && { '--pan': width + 'px' }),
  }
  const style = Object.entries(vars)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ')
  return `
<section class="view ${text.wide ? 'over' : 'beside'}" style="${style}">
  <div class="say">
    ${title(id, text)}
    <div class="told">
${number ? `      <p class="number" id="number"><output aria-live="off">${number.value}</output> <span>${number.text}</span></p>\n` : ''}      <ul class="found" id="found">
${sentences(large)
  .map((f) => `        <li>${escape(f.text)}</li>`)
  .join('\n')}
      </ul>
      <p class="source">These sentences come from the data. ${sampleOf(id) === files[0] ? 'The bank' : 'The model'} is a sample, and all its values are invented.</p>
      <p class="hush" id="news" role="status"></p>
    </div>
    <p class="actions">
      <a class="button" id="app" href="../../atlas/${escape(query(id))}">Open in the app</a>
      <button type="button" class="button quiet" id="share" hidden>Send this view</button>${
        moves(large)
          ? `\n      <button type="button" class="link" id="move" disabled>Stop the movement</button>`
          : ''
      }
    </p>
  </div>
  <div class="live${text.pan ? ' pan' : ''}${many ? ' many' : ''}" id="live">
    ${rows ? '<div class="controls"></div>' : ''}${
      text.wait
        ? `\n    <div class="waker"><p>${escape(text.wait[1])}</p><button type="button" class="button" id="wake" hidden>${escape(text.wait[0])}</button></div>`
        : ''
    }
    <div class="still"><div class="large">${still(large)}</div><div class="narrow">${still(narrow)}</div></div>${many ? '\n    <div class="controls low"></div>' : ''}
  </div>
</section>`
}

const title = (id, text) => {
  const { title, question } = viewOf(id)
  return `<p class="crumbs"><a href="../">All ${views.length} views</a> <span>${escape(title)}</span> <button type="button" class="link" data-voice="view/${id}" hidden>Listen</button></p>
    <h1${question.length > 40 ? ' class="long"' : ''}>${escape(question)}</h1>
    <p class="lead">${escape(text.lead)}</p>`
}

/** The first section of a view that no sample model opens. */
const bare = (id, text) => `
<section class="view bare">
  <div class="say">
    ${title(id, text)}
    <p class="source">The sample models do not have the data for this view yet. Below, you see what your model needs.</p>
    <p class="actions"><a class="button" href="../../atlas/${escape(query(id))}">Open the app</a></p>
  </div>
</section>`

/** The section with the rows or the model that a reader copies. */
function yours(id, text, own, less, least) {
  const start = `<div class="intro">
    <h2>${text.sheet}</h2>`
  const end = text.note ? `<p class="note">${text.note}</p>` : ''
  if (!own)
    return `
<section class="band-row yours" id="data">
  ${start}
    <p>Read <a href="../../docs/model/">the guide of the model</a> to add this data to your capabilities.</p>
  </div>
  <div class="notes"><div>${channels(id)}${end}</div></div>
</section>`
  return `
<section class="band-row yours" id="data">
  ${start}
    <p>${
      text.model
        ? 'This small model of a bakery opens the view. Copy it, or change it.'
        : 'These rows of a small bakery open the view. Change a cell, and the picture changes.'
    }</p>
  </div>
  <div class="desk">
    <div class="pad">
      ${text.model ? `<pre tabindex="0"><code id="json">${escape(text.model)}</code></pre>` : sheet(id)}
      <p class="copy"><button type="button" class="button" id="copyRows">${text.model ? 'Copy the model' : 'Copy the rows'}</button></p>
    </div>
    <div class="result" id="own" style="--small: ${less.join(' / ')}; --least: ${least.join(' / ')}; background: ${own.ground}">${still(own)}</div>
  </div>
  <div class="notes">
    <ol class="steps">
      <li>Copy the ${text.model ? 'model' : 'rows'}. Put in your own names${text.model ? '' : ' in Excel or Google Sheets'}.</li>
      <li><a href="../../atlas/${escape(query(id))}">Open the app</a>, and select <b>Use your data</b>.</li>
      <li>Paste. Your data stays in your browser.</li>
    </ol>
    <div>
      ${text.model ? '' : legend(id)}
      ${end}
    </div>
  </div>
</section>`
}

function viewPage(id, i) {
  const view = viewOf(id)
  const text = textOf(id)
  const [band, bandInk] = bandOf(view.family)
  const size = sizeOf(id)
  const less = text.bakery?.size ?? [600, text.low ? 360 : 480]
  // The same shape in fewer units gives larger text on a phone.
  const least = text.bakery?.phone ?? less.map((n) => (n * 2) / 3)
  const model = smallest(id)
  const own =
    model &&
    draw(createAtlas(model), onGround(id), { width: less[0], height: less[1], fonts: 'atlas', uid: 's' })
  const name = sampleOf(id)
  const large = name && opening(id)
  const order = listed()
  const [before, after] = [order.at(i - 1), order[(i + 1) % order.length]]
  const setup = {
    view: id,
    sample: name,
    // The app opens the first sample when an address does not name another one.
    other: name && name !== files[0] ? true : undefined,
    wait: text.wait && true,
    search: text.search,
    params: text.params ?? {},
    ground: text.ground,
    large: { width: size[0], height: size[1] },
    narrow: text.phone,
    small: own && { large: less, narrow: least },
    choose: text.choose,
    play: text.play,
    model: text.model ? JSON.parse(text.model) : undefined,
  }
  const main = `${name ? hero(id, text) : bare(id, text)}

<section class="band-row read" style="--band: ${band}; --band-ink: ${bandInk}">
  <div>
    <h2>How to read it</h2>
    <ul class="lines">
${text.read.map((l) => `      <li>${escape(l)}</li>`).join('\n')}
    </ul>${text.not ? `\n    <h3>What this view does not show</h3>\n    <p class="not">${escape(text.not)}</p>` : ''}
  </div>
  <div>
    <h2>When to take another view</h2>
    <ul class="others">
${text.other
  .map(
    ([to, why]) => `      <li>
        <a href="../${to}/">${picture(to, '../../')}<span><b>${escape(viewOf(to).title)}</b></span></a>
        <p>${escape(why)}</p>
      </li>`,
  )
  .join('\n')}
    </ul>
  </div>
</section>
${yours(id, text, own, less, least)}

<section class="band-row code" id="code">
  <div class="intro">
    <h2>Put it in your own page</h2>
    <p>This part is for a developer. The library has no other dependencies, and the drawing is SVG. <a href="../../docs/library/">Read the guide of the library.</a></p>
  </div>
  <div class="ways" id="ways">
${code(id)
  .map(
    ([name, source]) => `    <div class="way">
      <h3>${name}</h3>
      <pre tabindex="0"><code>${paint(source)}</code></pre>
      <button type="button" class="link">Copy</button>
    </div>`,
  )
  .join('\n')}
  </div>
  <p class="note">The frame always shows a sample model. For your own model, use one of the other three.</p>
</section>

<nav class="next" aria-label="Other views">
${[
  [before, 'Previous'],
  [after, 'Next'],
]
  .map(([v, word]) => {
    const d = sampleOf(v.id) ? opening(v.id) : { ground: '#ffffff', ink: '#102b35' }
    return `  <a href="../${v.id}/" style="background: ${d.ground}; color: ${d.ink}"><span><small>${word}: ${escape(v.title)}</small><b>${escape(v.question)}</b></span>${picture(v.id, '../../')}</a>`
  })
  .join('\n')}
</nav>`
  const card = `og/views/${id}.jpg`
  return page({
    path: `views/${id}/`,
    title: text.title,
    description: text.description,
    // Without its own picture, a link shows the picture of the home page.
    ...(existsSync('site/' + card) && {
      image: card,
      imageAlt: `${view.title}. ${large?.description ?? view.question}`,
    }),
    ground: large?.ground,
    ink: large?.ink,
    styles: ['views.css'],
    scripts: ['js/view-page.js', 'js/voice.js'],
    head: [
      // The page is complete before the library comes, so its text and fonts go first.
      ...modules().map((f) => `<link rel="modulepreload" href="../../${f}" fetchpriority="low" />`),
      `<script type="application/json" id="setup">${JSON.stringify(setup).replaceAll('<', '\\u003c')}</script>`,
      data({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          ['CapViz', ''],
          ['Views', 'views/'],
          [view.title, `views/${id}/`],
        ].map(([name, to], n) => ({
          '@type': 'ListItem',
          position: n + 1,
          name,
          item: address + to,
        })),
      }),
    ].join('\n    '),
    main,
  })
}

// The list ---------------------------------------------------------------------------------------

/** The kinds of data that only a new view has. Without a box for them, no answer can open the view. */
const newKinds = () => {
  const all = new Set(kinds.map(([id]) => id))
  const labels = overview(sample(all)).flatMap((s) => (s.ready ? [] : s.missing.map((m) => m.label)))
  return [...new Set(labels)].map((label) => ['+' + label, label])
}

/** The place of a family on the list, for a link. */
const anchor = (family) => 'views-' + family.toLowerCase().replace(/[^a-z0-9]+/g, '-')

function list() {
  const item = (v) => {
    const { find, lead } = textOf(v.id)
    return `      <li data-view="${v.id}" data-find="${escape(find.join('|'))}" data-text="${escape(lead)}">
        <a href="${v.id}/">${picture(v.id, '../')}<span><b>${escape(v.question)}</b><small>${escape(v.title)}</small></span></a>
        <p class="needs" hidden></p>
      </li>`
  }
  const main = `
<section class="head finder">
  <h1>What do you want to know?</h1>
  <p>Each of the ${views.length} views answers one question about a business. Start with your question, or with the data that you have.</p>
  <form class="find" id="find" role="search" hidden>
    <label for="word">Write your question in your own words</label>
    <input id="word" type="search" autocomplete="off" placeholder="What stops when a system fails?" />
    <details id="have">
      <summary>Start with the data that you have</summary>
      <fieldset>
        <legend>Beside the names, I have:</legend>
${[...kinds, ...newKinds()]
  .map(
    ([id, name]) => `        <label><input type="checkbox" value="${escape(id)}" />${escape(name)}</label>`,
  )
  .join('\n')}
      </fieldset>
    </details>
    <div class="answer"><p id="count" role="status" data-all="All ${views.length} views.">All ${views.length} views.</p><button type="button" class="link" id="rest" hidden></button><button type="button" class="link" id="clear" hidden>Start again</button></div>
  </form>
  <nav class="kinds" id="kinds" aria-label="The groups of views">
${everyFamily()
  .map((family) => {
    const [band, ink] = bandOf(family)
    const many = views.filter((v) => v.family === family).length
    return `    <a href="#${anchor(family)}" style="--band: ${band}; --band-ink: ${ink}">${escape(families[family] ?? family)} <span>${many}</span></a>`
  })
  .join('\n')}
  </nav>
</section>
<section class="band-row family" id="near" hidden>
    <h2>The nearest views first</h2>
    <ul></ul>
  </section>
${everyFamily()
  .map((family) => {
    const [band, ink] = bandOf(family)
    return `<section class="band-row family" id="${anchor(family)}" style="--band: ${band}; --band-ink: ${ink}">
    <h2>${escape(families[family] ?? family)}</h2>
    <ul>
${views
  .filter((v) => v.family === family)
  .map(item)
  .join('\n')}
    </ul>
  </section>`
  })
  .join('\n')}
<section class="band-row after">
  <h2>Not sure? Paste your sheet.</h2>
  <p>The app reads your rows and tells you which views they open. Your data stays in your browser.</p>
  <p class="actions"><a class="button" href="../atlas/">Open the app</a> <a class="button quiet" href="../docs/custom-views/">Make a view of your own</a></p>
</section>`
  return page({
    path: 'views/',
    title: `${views.length} views of a business capability map | CapViz`,
    description: `Find the right picture for your question: heat map, cost, maturity gaps, ownership, dependencies, applications, roadmap or merger. ${views.length} views of one capability model.`,
    ground: '#ffffff',
    styles: ['views.css'],
    scripts: ['js/view-finder.js'],
    head: data({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: `The ${views.length} views of CapViz`,
      itemListElement: views.map((v, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: v.title + ': ' + v.question,
        url: address + 'views/' + v.id + '/',
      })),
    }),
    main,
  })
}

/** Tell the person who added a view what its page still needs. The page is there without it. */
function advise() {
  const lines = views.flatMap(({ id }) => {
    const needs = []
    const texts = missing(id)
    if (texts.length) needs.push(`texts in site/content/views/: ${texts.join(', ')}`)
    if (!sampleOf(id)) needs.push('data in one of the models/*.json, for the live view')
    if (!smallest(id)) needs.push('`columns` or `model` in site/content/views/, for the sheet to copy')
    const pictures = [`${id}.jpg`, `${id}-small.webp`].filter((f) => !existsSync('site/og/views/' + f))
    if (pictures.length)
      needs.push(`${pictures.join(' and ')} in site/og/views/: node tools/site/cards.mjs ${id}`)
    return needs.length ? [`  ${id}\n${needs.map((n) => '    - ' + n).join('\n')}`] : []
  })
  const boxes = newKinds().map(([, label]) => label)
  if (boxes.length)
    lines.push(`  /views/ has a box, but no sample in site/js/view-data.js, for: ${boxes.join(', ')}`)
  if (lines.length) console.warn('These view pages are simple. They still need:\n' + lines.join('\n'))
}

/** A small drawing for a view without its own picture. */
const quick = (id) =>
  sampleOf(id)
    ? toSvg(scene(id, [480, 300], { legend: false, minText: 9 }))
    : `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300"><rect width="480" height="300" fill="#dbe6e9"/></svg>`

/** All files below /views/. With some ids, only their pages, and the list of all views. */
export async function build(only) {
  advise()
  const cards = views.map((v) => `og/views/${v.id}.jpg`).filter((path) => existsSync('site/' + path))
  return [
    { path: 'views/index.html', text: list() },
    ...listed().flatMap((v, i) =>
      only && !only.includes(v.id) ? [] : [{ path: `views/${v.id}/index.html`, text: viewPage(v.id, i) }],
    ),
    { path: 'views.css', from: 'site/views.css' },
    ...cards.map((path) => ({ path, from: 'site/' + path })),
    ...views.map(({ id }) => {
      const path = tile(id)
      return path.endsWith('.svg') ? { path, text: quick(id) } : { path, from: 'site/' + path }
    }),
  ]
}
