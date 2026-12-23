// The pages below /templates/: the list of all industries, and one page for each of them. A new file
// in site/content/templates and a model with the same id make a new page.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import {
  createAtlas,
  draw,
  fromTable,
  fromWorkbook,
  light,
  overview,
  parseTable,
  toSvg,
  toWorkbookBytes,
  viewOf,
  views,
} from '../../dist/capviz.js'
import { csv, table } from './sheet.mjs'
import { address, data, escape, page, repository } from './shell.mjs'

const folder = new URL('../../site/content/templates/', import.meta.url)
const read = (file) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8')

/** The order of the list. An industry that is not here comes at the end. */
const order = [
  'retail-bank',
  'insurer',
  'online-retailer',
  'manufacturer',
  'telecom-operator',
  'electricity-grid',
  'city-hospital',
  'university',
  'small-city',
]
/** Pictures that stay clear when they are small, for a template without a `cover`. */
const covers = ['shockwave', 'fog', 'relief', 'patchwork', 'bedrock', 'mobile', 'map']

/** The model with a sentence for each capability. Older samples have no text of their own. */
function described(model, about = {}) {
  const visit = (n) => {
    const { id, name, short, description = about[id ?? name], children, ...rest } = n
    return {
      ...(id === undefined ? {} : { id }),
      name,
      ...(short === undefined ? {} : { short }),
      ...(description === undefined ? {} : { description }),
      ...rest,
      ...(children ? { children: children.map(visit) } : {}),
    }
  }
  return { ...model, roots: model.roots.map(visit) }
}

/**
 * Numbers in a text come from the model, so that they stay correct when the model changes.
 * `{count}` is the number of capabilities. `{share:claims+technology}` is the part of the yearly
 * cost that these domains take together.
 */
function filled(text, atlas) {
  const cost = [...atlas.measures.values()].find((m) => m.role === 'cost')
  const sum = (leaves) => leaves.reduce((n, l) => n + (atlas.value(cost, l) ?? 0), 0)
  return text.replaceAll('{count}', atlas.leaves.length).replace(/\{share:([^}]+)\}/g, (_, ids) => {
    const domains = ids.split('+').map((id) => atlas.domains.find((d) => d.id === id))
    return Math.round((100 * sum(domains.flatMap((d) => d.leaves))) / sum(atlas.leaves)) + '%'
  })
}

/** All templates, each with its content, its model and its cover. */
export async function templates() {
  const list = []
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.mjs'))) {
    const content = (await import(new URL(file, folder))).default
    const model = described(JSON.parse(read(`models/${content.id}.json`)), content.about)
    const atlas = createAtlas(model)
    list.push({
      ...content,
      description: filled(content.description, atlas),
      typical: filled(content.typical, atlas),
      model,
      atlas,
      open: overview(atlas).filter((v) => v.ready).length,
    })
  }
  const place = ({ id }) => (order.includes(id) ? order.indexOf(id) : order.length)
  list.sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name))
  // Each industry shows a different view, so that the list also shows what CapViz can draw.
  const used = new Set(list.map((t) => t.cover))
  for (const t of list) {
    const own = covers.filter((v) => t.views.includes(v))
    t.cover ??= [...own, ...covers, ...t.views].find((v) => !used.has(v)) ?? t.views[0]
    used.add(t.cover)
  }
  return list
}

const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const luminance = (hex) => {
  const [r, g, b] = parts(hex)
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}
const dark = '#102b35'
/** Dark or white text, the one that is easier to read on this colour. */
export const inkOn = (ground) => (contrast('#ffffff', ground) > contrast(dark, ground) ? '#ffffff' : dark)
/** The colour of a domain, a little darker or lighter if small text on it is not clear. */
function field(color) {
  const ink = inkOn(color)
  const to = parts(ink === dark ? '#ffffff' : dark)
  const mix = (n) =>
    '#' +
    parts(color)
      .map((v, i) =>
        Math.round(v + ((to[i] - v) * n) / 100)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  for (let n = 0; ; n += 2) if (contrast(mix(n), ink) >= 4.6) return mix(n)
}

/** The land of a territory map stands on the colour of its page. All other views keep their own ground. */
const onGround = (view, ground) => (view === 'territory' ? { ...viewOf(view), ground: () => ground } : view)

/** One drawing of a template, on the colour of its page. */
export const scene = (t, view, options = {}) =>
  draw(t.atlas, onGround(view, t.ground), {
    fonts: 'atlas',
    legend: false,
    theme: { ground: t.ground },
    ...options,
  })

/** A small picture of the cover. If the view cuts a name at this size, it draws on a larger sheet. */
export function small(t, width, height) {
  for (const size of [1, 1.2, 1.4, 1.6, 1.8]) {
    const drawn = scene(t, t.cover, { width: Math.round(width * size), height: Math.round(height * size) })
    if (size === 1.8 || !toSvg(drawn).includes('…')) return drawn
  }
}

/** SVG for the page itself. One decimal is sufficient for a path, and it makes the page lighter. */
export const still = (drawn) =>
  toSvg(drawn, { ground: false })
    .replace(/ d="[^"]+"/g, (d) => d.replace(/(\.\d)\d+/g, '$1'))
    .replace(/ width="[\d.]+" height="[\d.]+"/, '')

/** The style sheet with the font files inside, for a picture that must look the same everywhere. */
export const fonts = () =>
  read('fonts/fonts.css').replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g, (_, file) => {
    const bytes = readFileSync(new URL('../../fonts/' + file, import.meta.url))
    return `url(data:font/woff2;base64,${bytes.toString('base64')})`
  })

const count = (n, one, many) => n + ' ' + (n === 1 ? one : many)
const sizes = ({ atlas }) => {
  // A capability that stands directly in its domain has no group with a name.
  const named = atlas.groups.filter((g) => !g.implicit).length
  const groups = named ? count(named, 'group', 'groups') + ' and ' : ''
  return `${count(atlas.leaves.length, 'capability', 'capabilities')} in ${groups}${count(atlas.domains.length, 'domain', 'domains')}`
}
const heading = (t) => t.industry + ' capability map'
const app = (t, view, params = {}) =>
  '../../atlas/?' +
  new URLSearchParams({ view, model: t.id, ...params }).toString().replaceAll('&', '&amp;')
const kilobytes = (bytes) => Math.max(1, Math.round(Buffer.byteLength(bytes) / 1024)) + ' KB'

// One template ----------------------------------------------------------------------------------

function question(t, q, i) {
  const drawn = scene(t, q.view, { params: q.params, width: 1200, height: 760 })
  const ink = inkOn(drawn.ground)
  const finding = drawn.findings[q.finding ?? 0] ?? drawn.findings[0]
  return `<section class="ask" data-ask="${i}" style="--band: ${drawn.ground}; --band-ink: ${ink}">
        <div class="ask-text">
          <h3>${escape(q.ask)}</h3>
          <p class="found">${escape(finding.text)}</p>
          <p><a href="${app(t, q.view, q.params)}">${escape(viewOf(q.view).title)} in the app</a></p>
        </div>
        <div class="ask-map"></div>
      </section>`
}

function names(t) {
  return t.atlas.domains
    .map((d, i) => {
      const color = light.domains[i % light.domains.length]
      const items = (nodes) =>
        `<ul>${nodes.map((l) => `<li><b>${escape(l.name)}</b>${l.description ? ' ' + escape(l.description) : ''}</li>`).join('')}</ul>`
      const groups = d.children.filter((g) => !g.implicit && g.children.length)
      const alone = d.leaves.filter((l) => !groups.includes(l.group))
      return `<section class="domain" id="in-${escape(d.id)}" style="--hue: ${field(color)}; --hue-ink: ${inkOn(color)}">
          <div class="domain-name"><div><h3>${escape(d.name)}</h3>${d.description ? `<p>${escape(d.description)}</p>` : ''}</div></div>
          <div class="groups">${alone.length ? `<div>${items(alone)}</div>` : ''}${groups
            .map((g) => `<div><h4>${escape(g.name)}</h4>${items(g.leaves)}</div>`)
            .join('')}</div>
        </section>`
    })
    .join('\n        ')
}

function one(t, all, files) {
  const path = `templates/${t.id}/`
  const [first] = t.views
  const opening = scene(t, first, { width: 1280, height: 720 })
  const open = (n) => (n === views.length ? 'all ' : '') + n + ' views'
  const main = `<section class="head start">
        <div>
          <nav class="crumbs" aria-label="Place"><a href="../">Templates</a><span aria-current="page">${escape(t.name)}</span></nav>
          <h1>${escape(heading(t))}</h1>
        </div>
        <div>
          <p>${escape(sizes(t))}. ${t.atlas.leaves.every((l) => l.description) ? 'Each one has a description. ' : ''}Free to use and to change, without <span class="whole">sign-up</span>. ${t.model.measures ? 'All values are invented.' : 'It has no numbers.'}</p>
          <p class="actions">
            <a class="button" href="${t.id}.xlsx" download>Download for Excel</a>
            <a class="button quiet" href="${app(t, first)}">Open in the app</a>
          </p>
        </div>
      </section>
      <section class="live" id="live" aria-labelledby="ask" style="--band: ${opening.ground}; --band-ink: ${inkOn(opening.ground)}">
        <nav class="picks" aria-label="View">${t.views
          .map(
            (v, i) =>
              `<a href="${app(t, v)}" data-view="${v}"${i ? '' : ' aria-current="true"'}>${escape(viewOf(v).title)}</a>`,
          )
          .join('')}</nav>
        <h2 id="ask">${escape(viewOf(first).question)}</h2>
        <div class="map" id="map">${still(opening)}</div>
        <div class="under">
          <p id="say" role="status">${escape(opening.findings[0].text)}</p>
          <p class="actions"><button type="button" class="link" id="save" hidden>Save this view as SVG</button><a class="link" id="open" href="${app(t, first)}">Open this view in the app</a></p>
        </div>
      </section>
      <section class="band-row typical">
        <h2>What is typical</h2>
        <p>${escape(t.typical)}</p>
      </section>
      <section class="asks" aria-labelledby="asksTitle">
        <h2 id="asksTitle" class="hush">Three questions that this model answers</h2>
      ${t.questions.map((q, i) => question(t, q, i)).join('\n      ')}
      </section>
      <section class="band-row own" id="own" style="--band: #087961; --band-ink: #ffffff">
        <h2>Make it yours in three steps.</h2>
        <ol>
          <li>
            <h3>Download the Excel file</h3>
            <p>${escape(contents(t))}</p>
            <p><a class="button light" href="${t.id}.xlsx" download>Excel, ${files.size.xlsx}</a></p>
          </li>
          <li>
            <h3>Change it in Excel</h3>
            <p>Change names, remove rows and add your own. An empty cell is not a fault. Keep the names of the columns. In a new row, leave the ID empty.</p>
          </li>
          <li>
            <h3>Open it in the app</h3>
            <p>Save the file. In the app, select “Use your data” and choose the file. The app reads it in your browser, and does not send it to a server.</p>
            <p><a class="button light" href="../../atlas/">Open the app</a></p>
          </li>
        </ol>
        <div class="files">
          <h3>Other files</h3>
          <ul>
            <li><a href="${t.id}.json" download>JSON, ${files.size.json}</a><span>The full model. It opens ${open(t.open)}. The Excel file opens the same views${files.without.length ? ' without ' + escape(words(files.without)) : ''}.</span></li>
            <li><a href="${t.id}.csv" download>CSV, ${files.size.csv}</a><span>One table, with commas and decimal points. It opens ${open(files.open)}.</span></li>
            <li><a href="${t.id}.svg" download>SVG poster, ${files.size.svg}</a><span>${escape(viewOf(t.cover).title)}, for print at any size.</span></li>
          </ul>
        </div>
      </section>
      <section class="band-row list" aria-labelledby="listTitle">
        <h2 id="listTitle">All ${count(t.atlas.leaves.length, 'capability', 'capabilities')}</h2>
        ${names(t)}
      </section>
      <nav class="band-row more" aria-label="Other templates" style="--band: ${t.ground}; --band-ink: ${inkOn(t.ground)}">
        <h2>Other industries</h2>
        <p>${all
          .filter((o) => o !== t)
          .map((o) => `<a href="../${o.id}/">${escape(o.industry)}</a>`)
          .join(' ')}</p>
      </nav>
      <script type="application/json" id="template">${JSON.stringify({
        id: t.id,
        ground: t.ground,
        questions: t.questions.map(({ view, params }) => ({ view, params })),
      }).replaceAll('<', '\\u003c')}</script>`
  return {
    path: path + 'index.html',
    text: page({
      path,
      title: t.title,
      description: t.description,
      main,
      ground: t.ground,
      ink: inkOn(t.ground),
      styles: ['templates.css'],
      scripts: ['js/template-page.js'],
      ...picture(t.id, `${heading(t)}: ${viewOf(t.cover).title.toLowerCase()} with ${sizes(t)}.`),
      head: data({
        '@context': 'https://schema.org',
        '@type': 'Dataset',
        name: heading(t),
        description: t.description,
        url: address + path,
        license: repository + '/blob/main/LICENSE',
        isAccessibleForFree: true,
        creator: { '@type': 'Organization', name: 'CapViz', url: address },
        distribution: [
          ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
          ['csv', 'text/csv'],
          ['json', 'application/json'],
        ].map(([kind, encodingFormat]) => ({
          '@type': 'DataDownload',
          encodingFormat,
          contentUrl: address + path + t.id + '.' + kind,
        })),
      }),
    }),
  }
}

/** The link picture. `tools/site/template-cards.mjs` makes it. Without it, the page uses the picture of the site. */
function picture(name, imageAlt) {
  const image = `og/templates/${name}.jpg`
  return existsSync(new URL('../../site/' + image, import.meta.url)) ? { image, imageAlt } : {}
}

const words = (list) => (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' : '') + list.at(-1)
const opens = (model) =>
  overview(createAtlas(model))
    .filter((v) => v.ready)
    .map((v) => viewOf(v.view).title)

/** What is in the workbook, for the first step. */
function contents({ atlas }) {
  const values = [...atlas.measures.values()].map((m) => m.label.toLowerCase())
  const lists = [...atlas.sets.values()].map((s) => s.label.toLowerCase())
  if (!values.length)
    return 'It has a row for each domain and each capability. Add a column for each value, with a name such as Maturity, Cost or Owner.'
  return `It has a row for each capability, with ${values.length} values such as ${words(values.slice(0, 3))}. It also has the links between the capabilities, and the ${words(lists)}.`
}

/** The files that a reader can download. */
async function downloads(t) {
  const poster = scene(t, t.cover, { frame: 'poster', width: 1500, height: 1000, legend: true })
  const source = `${t.model.source} ${address}templates/${t.id}/ Licence: MIT, ${repository}`
  const files = {
    // The same date each time, so that the same model gives the same file.
    xlsx: await toWorkbookBytes({ ...t.model, source }, { date: new Date('2026-12-01'), author: 'CapViz' }),
    csv: csv(table(t.atlas)),
    json: JSON.stringify(t.model, null, 1) + '\n',
    svg: toSvg(poster, { css: fonts() }),
  }
  const book = opens(await fromWorkbook(files.xlsx))
  return {
    list: Object.entries(files).map(([kind, text]) => ({
      path: `templates/${t.id}/${t.id}.${kind}`,
      text,
    })),
    size: Object.fromEntries(Object.entries(files).map(([kind, text]) => [kind, kilobytes(text)])),
    open: opens(fromTable(parseTable(files.csv))).length,
    /** The views that need more than a workbook can keep, such as an earlier version of the model. */
    without: opens(t.model)
      .filter((title) => !book.includes(title))
      .sort(),
  }
}

// The list ----------------------------------------------------------------------------------------

function index(all) {
  const path = 'templates/'
  const tile = (t, i) => {
    // Two fields share a row, one wide and one narrow. The last one can have a row alone.
    const alone = i === all.length - 1 && i % 2 === 0
    const [width, height] = alone ? [1100, 500] : [0, 3].includes(i % 4) ? [760, 500] : [560, 540]
    const drawn = small(t, width, height)
    return `<a class="industry" href="${t.id}/" style="--band: ${drawn.ground}; --band-ink: ${inkOn(drawn.ground)}">
          <h2>${escape(t.industry)}</h2>
          <p>${escape(sizes(t))}</p>
          <div class="picture" aria-hidden="true">${still(drawn)}</div>
          <p class="asks-this">${escape(viewOf(t.cover).question)}</p>
        </a>`
  }
  const airline = parseTable(read('models/airline.tsv'))
  const columns = ['Domain', 'Capability', 'Maturity', 'Cost', 'Owner', 'Needs']
  const rows = [3, 5, 9, 10].map((i) => airline[i])
  const most = Math.max(...all.map((t) => t.atlas.leaves.length))
  const valued = all.filter((t) => t.model.measures).length
  const main = `<section class="head start">
        <h1>Start from your industry.</h1>
        <div>
          <p>Each template has the names and the descriptions of up to ${most} capabilities. ${valued} of the ${all.length} also have values, links and systems. Take one, change it in Excel, and use it at work.</p>
          <p>The templates are free. We do not ask for your email address. All values are invented.</p>
        </div>
      </section>
      <section class="industries" aria-label="Templates">
        ${all.map(tile).join('\n        ')}
      </section>
      <section class="band-row small-start" style="--band: #ffcf4a; --band-ink: #102b35">
        <div>
          <h2>Is your industry not here?</h2>
          <p>Take the template that is nearest to your work, and change the names. Or start with a small sheet. This one has ${airline.length} rows from an invented airline, and it opens ${opens(fromTable(airline)).length} of the ${views.length} views.</p>
          <p class="actions"><a class="button" href="../models/airline.tsv" download>Download the small sheet</a><a class="button quiet" href="../atlas/">Open the app</a></p>
        </div>
        <div class="scroll" tabindex="0" role="region" aria-label="Some rows of the airline sheet"><table>
          <thead><tr>${columns.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead>
          <tbody>${rows.map((r) => `<tr>${columns.map((c) => `<td>${escape(r[c] ?? '').replace(/(\d) (h|d)\)/g, '$1&nbsp;$2)')}</td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>
      </section>`
  return {
    path: path + 'index.html',
    text: page({
      path,
      title: 'Capability map templates for each industry: free and editable',
      description: `Free capability map templates for ${all.length} industries, such as banking, insurance, retail and hospitals. Change one in Excel and see it in many views.`,
      main,
      ground: '#ffffff',
      styles: ['templates.css'],
      ...picture('templates', 'Capability map templates, each drawn in a different view.'),
    }),
  }
}

/** The link pictures that exist. */
function pictures() {
  const from = new URL('../../site/og/templates/', import.meta.url)
  if (!existsSync(from)) return []
  return readdirSync(from)
    .filter((f) => f.endsWith('.jpg'))
    .map((f) => ({ path: 'og/templates/' + f, from: 'site/og/templates/' + f }))
}

export async function build() {
  const all = await templates()
  const files = []
  for (const t of all) {
    const own = await downloads(t)
    files.push(one(t, all, own), ...own.list)
  }
  return [index(all), ...files, { path: 'templates.css', from: 'site/templates.css' }, ...pictures()]
}
