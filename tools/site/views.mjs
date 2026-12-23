// The pages below /views/: the list of all views, and one page for each view.
import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import {
  createAtlas,
  draw,
  families,
  fromTable,
  parseTable,
  toSvg,
  viewOf,
  views,
} from '../../dist/capviz.js'
import { bakery, columns, pages } from '../../site/content/views.mjs'
import { figure, sentences } from '../../site/js/view-figure.js'
import { address, data, escape, page } from './shell.mjs'

const bank = createAtlas(JSON.parse(readFileSync('models/retail-bank.json', 'utf8')))

/** Each family has one colour, on the list and on the pages of its views. */
const bands = {
  overview: ['#bfe3ea', '#102b35'],
  quality: ['#ffcf4a', '#102b35'],
  strategy: ['#087961', '#ffffff'],
  connection: ['#0e2430', '#ffffff'],
  change: ['#fbeee6', '#102b35'],
}
const wide = [1280, 700]
const beside = [960, 800]
const small = [600, 480]

/** A built-in view, with the colour of its page behind it. */
export const onGround = (id, ground = pages[id].ground) =>
  ground ? { ...viewOf(id), ground: () => ground } : viewOf(id)

/** One drawing of the bank, as it is when the page opens. */
export const scene = (id, [width, height], options = {}) =>
  draw(bank, onGround(id), { width, height, params: pages[id].params, fonts: 'atlas', ...options })

/** SVG for the page itself. One decimal is sufficient for a path, and it makes the page lighter. */
function still(drawn) {
  return toSvg(drawn, { ground: false })
    .replace(/ d="[^"]+"/g, (d) => d.replace(/(\.\d)\d+/g, '$1'))
    .replace(/ width="\d+" height="\d+"/, '')
}

/** The rows of the bakery, with only the columns that a view needs. */
export function sheetOf(id) {
  const keep = ['Domain', 'Capability', ...(pages[id].columns ?? [])]
  const lines = bakery.split('\n').map((l) => l.split('\t'))
  const at = keep.map((name) => lines[0].indexOf(name))
  return lines.map((cells) => at.map((i) => cells[i] ?? ''))
}

/** The smallest model that opens a view, from the sheet or from JSON. */
export function smallest(id) {
  if (pages[id].model) return JSON.parse(pages[id].model)
  const text = sheetOf(id)
    .map((r) => r.join('\t'))
    .join('\n')
  return fromTable(parseTable(text), { name: 'Bakery' })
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
const query = (id, more = {}) => '?' + new URLSearchParams({ view: id, ...pages[id].params, ...more })

function code(id) {
  const { params } = pages[id]
  const view = viewOf(id)
  const options = (pad) =>
    [
      'model,',
      `view: '${id}',`,
      ...(params ? [`params: ${literal(params)},`] : []),
      `fonts: 'atlas',`,
      ...(scene(id, small).params.length ? ['controls: true,'] : []),
    ]
      .map((l) => pad + l)
      .join('\n')
  return [
    [
      'npm',
      `// npm install github:ThomasRohde/CapViz#v1.0.0
import { mount } from 'capviz'
import 'capviz/fonts.css'
// This is the sample bank. Put your own model here.
import model from 'capviz/models/retail-bank.json' with { type: 'json' }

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

  // This is the sample bank. Put the address of your own model here.
  const file = await fetch('${address}models/retail-bank.json')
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
  src="${address}models/retail-bank.json"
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

const link = (id, up = '../') => `<a href="${up}${id}/">${escape(viewOf(id).title)}</a>`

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
  const { columns: own = [], extra = [] } = pages[id]
  const optional = new Set(extra)
  // A channel that is not necessary makes its column optional.
  const view = viewOf(id)
  if (view.channels.every((c) => c.optional)) own.forEach((c) => optional.add(c))
  if (id === 'zipper') optional.add('Decision')
  return `<dl class="fields">
${[...own, ...extra]
  .map((name) => {
    const [what, also] = columns[name]
    return `<div><dt>${name}${optional.has(name) ? ' <small>if you have it</small>' : ''}</dt><dd>${what}.${also ? ` CapViz also knows: ${also}.` : ''}</dd></div>`
  })
  .join('\n')}
</dl>`
}

function viewPage(id, i) {
  const view = viewOf(id)
  const text = pages[id]
  const [band, bandInk] = bands[view.family]
  const size = text.wide ? wide : beside
  const large = scene(id, size, { uid: 'l' })
  const narrow = scene(id, text.phone, { uid: 'n', ...text.look })
  const less = [600, text.low ? 360 : 480]
  const own = draw(createAtlas(smallest(id)), onGround(id), {
    width: less[0],
    height: less[1],
    fonts: 'atlas',
    uid: 's',
  })
  const number = figure(large, bank)
  const before = views[(i + views.length - 1) % views.length]
  const after = views[(i + 1) % views.length]
  const rows = large.params.length + (text.choose ? 1 : 0)
  const setup = {
    view: id,
    params: text.params ?? {},
    ground: text.ground,
    large: size,
    narrow: text.phone,
    look: text.look,
    small: less,
    choose: text.choose,
    play: text.play,
    model: text.model ? JSON.parse(text.model) : undefined,
  }
  const main = `
<section class="view ${text.wide ? 'over' : 'beside'}" style="--large: ${size.join(' / ')}; --narrow: ${text.phone.join(' / ')}; --ratio: ${(size[0] / size[1]).toFixed(3)}; --rows: ${rows}">
  <div class="say">
    <p class="crumbs"><a href="../">All ${views.length} views</a> <span>${view.title}</span> <button type="button" class="link" data-voice="view/${id}" hidden>Listen</button></p>
    <h1${view.question.length > 44 ? ' class="long"' : ''}>${escape(view.question)}</h1>
    <p class="lead">${escape(text.lead)}</p>
    <div class="told">
${number ? `      <p class="number" id="number"><output>${number.value}</output> <span>${number.text}</span></p>\n` : ''}      <ul class="found" id="found">
${sentences(large)
  .map((f) => `        <li>${escape(f.text)}</li>`)
  .join('\n')}
      </ul>
      <p class="source">The library writes these sentences. The bank is a sample, and all its values are invented.</p>
    </div>
    <p class="actions">
      <a class="button" id="app" href="../../atlas/${escape(query(id))}">Open in the app</a>
      <button type="button" class="button quiet" id="share" hidden>Send this view</button>
    </p>
  </div>
  <div class="live${text.pan ? ' pan' : ''}" id="live">
    <div class="still large">${still(large)}</div>
    <div class="still narrow">${still(narrow)}</div>
    ${rows ? '<div class="controls"></div>' : ''}
  </div>
</section>

<section class="band-row read" style="--band: ${band}; --band-ink: ${bandInk}">
  <div>
    <h2>How to read it</h2>
    <ul class="lines">
${text.read.map((l) => `      <li>${escape(l)}</li>`).join('\n')}
    </ul>
  </div>
  <div>
    <h2>When to take another view</h2>
    <ul class="others">
${text.other
  .map(
    ([to, why]) => `      <li>
        <a href="../${to}/"><img src="../../og/views/${to}-small.jpg" width="480" height="300" alt="" loading="lazy" /><span><b>${viewOf(to).title}</b></span></a>
        <p>${escape(why)}</p>
      </li>`,
  )
  .join('\n')}
    </ul>
  </div>
</section>

<section class="band-row yours" id="data">
  <div class="intro">
    <h2>${text.sheet}</h2>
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
    <div class="result" id="own" style="--small: ${less.join(' / ')}; background: ${own.ground}">${still(own)}</div>
  </div>
  <div class="notes">
    <ol class="steps">
      <li>Copy the ${text.model ? 'model' : 'rows'}. Put in your own names${text.model ? '' : ' in Excel or Google Sheets'}.</li>
      <li><a href="../../atlas/${escape(query(id))}">Open the app</a>, and select <b>Use your data</b>.</li>
      <li>Paste. Your data stays in your browser.</li>
    </ol>
    <div>
      ${text.model ? '' : legend(id)}
      ${text.note ? `<p class="note">${text.note}</p>` : ''}
    </div>
  </div>
</section>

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
    const d = scene(v.id, small)
    return `  <a href="../${v.id}/" style="background: ${d.ground}; color: ${d.ink}"><span><small>${word}: ${v.title}</small><b>${escape(v.question)}</b></span><img src="../../og/views/${v.id}-small.jpg" width="480" height="300" alt="" loading="lazy" /></a>`
  })
  .join('\n')}
</nav>`
  return page({
    path: `views/${id}/`,
    title: text.title,
    description: text.description,
    image: `og/views/${id}.jpg`,
    imageAlt: `${view.title}. ${large.description}`,
    ground: large.ground,
    ink: large.ink,
    styles: ['views.css'],
    scripts: ['js/view-page.js', 'js/voice.js'],
    head: [
      ...modules().map((f) => `<link rel="modulepreload" href="../../${f}" />`),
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

/** The data that a reader can have. The library decides which views it opens. */
const have = [
  ['maturity', 'Maturity'],
  ['target', 'Target'],
  ['importance', 'Importance'],
  ['cost', 'Cost'],
  ['lead', 'Lead over the market'],
  ['assessed', 'Assessment date'],
  ['owner', 'Owners'],
  ['products', 'Products'],
  ['systems', 'Systems'],
  ['journeys', 'Journeys'],
  ['needs', 'Dependencies'],
  ['projects', 'Projects'],
  ['aspects', 'People, process, data'],
  ['times', 'Times of each step'],
  ['load', 'Load by week'],
  ['partner', 'Scores of a partner'],
  ['earlier', 'An earlier version'],
]

function list() {
  const item = (v) => `      <li data-view="${v.id}" data-words="${escape(pages[v.id].words)}">
        <a href="${v.id}/"><img src="../og/views/${v.id}-small.jpg" width="480" height="300" alt="" loading="lazy" /><span><b>${escape(v.question)}</b><small>${v.title}</small></span></a>
        <p class="needs" hidden></p>
      </li>`
  const main = `
<section class="head finder">
  <h1>What do you want to know?</h1>
  <p>Each of the ${views.length} views answers one question about a business. Start with your question, or with the data that you have.</p>
  <form class="find" id="find" role="search" hidden>
    <label for="word">Find a question</label>
    <input id="word" type="search" autocomplete="off" placeholder="cost, owner, merger" />
    <details id="have">
      <summary>Start with the data that you have</summary>
      <fieldset>
        <legend>Beside the names, I have:</legend>
${have.map(([id, name]) => `        <label><input type="checkbox" value="${id}" />${name}</label>`).join('\n')}
      </fieldset>
    </details>
    <div class="answer"><p id="count" role="status" data-all="All ${views.length} views.">All ${views.length} views.</p><button type="button" class="link" id="clear" hidden>Show all views</button></div>
  </form>
</section>
${Object.entries(families)
  .map(([family, name]) => {
    const [band, ink] = bands[family]
    return `<section class="band-row family" style="--band: ${band}; --band-ink: ${ink}">
    <h2>${name}</h2>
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

export async function build() {
  const pictures = views.flatMap((v) => [`og/views/${v.id}.jpg`, `og/views/${v.id}-small.jpg`])
  return [
    { path: 'views/index.html', text: list() },
    ...views.map((v, i) => ({ path: `views/${v.id}/index.html`, text: viewPage(v.id, i) })),
    { path: 'views.css', from: 'site/views.css' },
    ...pictures.map((path) => ({ path, from: 'site/' + path })),
  ]
}
