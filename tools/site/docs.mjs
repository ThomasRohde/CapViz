// The pages below /docs/, the index for the search, and the text for an AI assistant.
// The guides in docs/ are the only source, because people also read them on GitHub.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { posix } from 'node:path'
import { createAtlas, draw, toSvg, views } from '../../dist/capviz.js'
import { paint } from '../../site/js/docs-paint.js'
import { convert, slug } from './markdown.mjs'
import { address, escape, page, repository, up } from './shell.mjs'
import { own, still } from './docs-still.mjs'

/**
 * Each guide in the order of the list. `name` is the short name, `art` is the drawing in the first
 * section, and `ground` is the colour behind it. `index` keeps the list of headings above the text,
 * for a guide in which each reader wants only one part.
 */
const guides = [
  { file: 'start', path: 'docs/', name: 'Start', ground: '#bfe3ea', art: ['territory', 'city-hospital'] },
  { file: 'model', name: 'Your data', ground: '#fff6dd', art: ['patchwork', 'retail-bank'] },
  { file: 'library', name: 'The library', ground: '#e8f1ff', art: ['iris', 'retail-bank'] },
  { file: 'cli', name: 'The command line', ground: '#dcefe6', art: ['balance', 'retail-bank'] },
  { file: 'recipes', name: 'Recipes', ground: '#ffcf4a', art: ['loom', 'retail-bank'], index: true },
  { file: 'custom-views', name: 'Make a view', ground: '#f5effc', art: ['mobile', 'retail-bank'] },
  { file: 'atlas', name: 'The Atlas app', ground: '#eef7f3', art: ['transit', 'retail-bank'] },
  { file: 'questions', name: 'Questions', ground: '#fbeee6', art: ['fog', 'retail-bank'] },
  { file: 'engine', name: 'The engine', engine: true },
  { file: 'workbench', name: 'The workbench', engine: true },
  { file: 'api', name: 'Functions and files', engine: true },
  { file: 'algorithm', name: 'How it selects a map', engine: true },
  { file: 'evaluation', name: 'How to measure a map', engine: true },
].map((g) => ({
  path: `docs/${g.file}/`,
  ...(g.engine ? { ground: '#0e2430', ink: '#ffffff', art: ['map', 'retail-bank'] } : {}),
  ...g,
}))

const pathOf = new Map(guides.map((g) => [`docs/${g.file}.md`, g.path]))
// docs/views.md has one heading for each view. On the site, each view has a page.
const viewOf = new Map(views.map((v) => [slug(v.title), v.id]))
// The files of the repository that the site also has.
const served = /^(schema\/.+\.json|models\/.+|examples\/fulfilment\.json|research\/gallery\/.+)$/

/** The place of a link in a guide: a path from the root of the site, or a full address. */
function place(to, file) {
  if (to.startsWith(address)) return to.slice(address.length) || './'
  if (/^(https?|mailto):/.test(to)) return to
  const [path, anchor] = to.split('#')
  const hash = anchor ? '#' + anchor : ''
  if (!path) return hash
  const target = posix.normalize('docs/' + path)
  if (!existsSync(target)) throw new Error(`docs/${file}.md links to ${to}, which does not exist`)
  if (target === 'docs/views.md') return viewOf.has(anchor) ? `views/${viewOf.get(anchor)}/` : 'views/'
  if (pathOf.has(target)) return pathOf.get(target) + hash
  if (served.test(target)) return target + hash
  return `${repository}/${statSync(target).isDirectory() ? 'tree' : 'blob'}/main/${target}${hash}`
}

const names = {
  js: 'JavaScript',
  ts: 'TypeScript',
  tsx: 'React',
  sh: 'Terminal',
  html: 'HTML',
  json: 'JSON',
  vue: 'Vue',
  svelte: 'Svelte',
  yaml: 'YAML',
}

/** One guide as HTML. A block with the word `live` gets its picture beside the code. */
async function read(guide) {
  const root = up(guide.path)
  const out = (to) => (/^(https?|mailto):|^#/.test(to) ? to : root + to)
  const waiting = []
  const guideText = readFileSync(`docs/${guide.file}.md`, 'utf8')
  const made = convert(guideText, {
    link: (to) => out(place(to, guide.file)),
    picture: (to, alt) => `<img src="${out(place(to, guide.file))}" alt="${escape(alt)}" loading="lazy" />`,
    code(text, info) {
      const [language = '', ...words] = info.split(/\s+/)
      const label = names[language] ?? 'Text'
      const live = words.includes('live')
      // The line for the buttons is there before the script, so that nothing moves when they come.
      const name = `<span>${label}${live ? ' that you can change' : ''}</span><div class="tools"></div>`
      const box = `<div class="code" data-code="${label}">${name}<pre tabindex="0"><code>${paint(text, language)}</code></pre></div>`
      if (!live) return box
      const n = waiting.push({ text, language }) - 1
      const wide = words.includes('wide') ? ' wide' : ''
      return `<div class="bench${wide}" data-live="${language}">${box}<div class="result"\u0003${n}\u0003</div></div>`
    },
  })
  const pictures = []
  const said = []
  for (const [i, { text, language }] of waiting.entries()) {
    const { svg, lines, more } = await still(text, language)
    const rest = more ? `<div style="height: ${more}px"></div>` : ''
    pictures.push(own(svg, `${guide.file}${i}`) + rest)
    said.push(escape(lines.join('\n')))
  }
  made.html = made.html.replace(/\u0003(\d+)\u0003/g, (_, i) => {
    // The box round a picture has the ground of the picture.
    const ground = /<rect[^>]*fill="([^"]+)"[^>]*class="cv-ground"/.exec(pictures[i])?.[1] ?? '#fff'
    return ` style="--sheet: ${ground}"><div class="sheet">${pictures[i]}</div><pre class="said"${said[i] ? '' : ' hidden'}>${said[i]}</pre><p class="fault" role="status"></p>`
  })
  return { ...guide, ...made, source: guideText, live: waiting.length }
}

const models = new Map()
function art({ art: [view, model], ground, engine }) {
  if (!models.has(model))
    models.set(model, createAtlas(JSON.parse(readFileSync(`models/${model}.json`, 'utf8'))))
  const scene = draw(models.get(model), view, {
    width: 1080,
    height: 720,
    fonts: 'atlas',
    legend: false,
    theme: { base: engine ? 'dark' : 'light', ground, ...(engine ? { surface: '#16323f' } : {}) },
  })
  return own(toSvg(scene, { ground: false }), 'art').replace('role="img"', 'aria-hidden="true"')
}

/** The headings of a guide, for the list at the side. */
const inside = (guide) =>
  guide.parts
    .filter((p) => p.level === 2)
    .map((p) => `<li><a href="#${p.id}">${escape(p.title)}</a></li>`)
    .join('')

function list(now, all) {
  const root = up(now.path)
  const item = (g) => {
    const here = g.file === now.file
    const more = here && inside(g) ? `<ol>${inside(g)}</ol>` : ''
    return `<li><a href="${root + g.path}"${here ? ' aria-current="page"' : ''}>${escape(g.name)}</a>${more}</li>`
  }
  return `<nav class="guides" id="guides" aria-label="Guides">
<ul>${all
    .filter((g) => !g.engine)
    .map(item)
    .join('')}<li><a href="${root}views/">All ${views.length} views</a></li></ul>
<p>Layout engine</p>
<ul>${all
    .filter((g) => g.engine)
    .map(item)
    .join('')}</ul>
</nav>`
}

function whole(guide, i, all) {
  const root = up(guide.path)
  const step = (g, word) =>
    g
      ? `<a href="${root + g.path}" rel="${word === 'Next' ? 'next' : 'prev'}"><span>${word}</span>${escape(g.name)}</a>`
      : '<span></span>'
  const start = guide.file === 'start'
  // On GitHub, a long guide starts with a list of its headings. Here, the side has that list.
  let body = guide.html
  let choices = ''
  const first = /^\s*<ul>((?:<li><a href="#[^"]*">[^<]*<\/a><\/li>)+)<\/ul>/.exec(body)
  if (first) {
    body = body.slice(first[0].length)
    if (start) choices = `<ul class="ways">${first[1]}</ul>`
    if (guide.index) body = `<ul class="index">${first[1]}</ul>${body}`
  }
  const main = `<section class="head docs-head${guide.engine ? ' small' : ''}">
<div>
<h1>${escape(guide.title)}</h1>
<p>${guide.lead}</p>
${choices}</div>
<div class="art">${art(guide)}</div>
</section>
<div class="docs">
<div class="side">
<form class="seek" role="search" hidden>
<label for="seek">Search the docs</label>
<input id="seek" type="search" autocomplete="off" spellcheck="false" aria-controls="hits" />
<div class="hits" id="hits" hidden></div>
</form>
${list(guide, all)}
</div>
<div class="page">
<div class="quick"><a href="#guides">All guides</a>${inside(guide) ? `<details><summary>On this page</summary><ol>${inside(guide)}</ol></details>` : ''}</div>
<article class="prose">
${body}
</article>
<p class="edit"><a href="${repository}/edit/main/docs/${guide.file}.md">Edit this page on GitHub</a></p>
<nav class="steps" aria-label="More guides">${step(all[i - 1], 'Before')}${step(all[i + 1], 'Next')}</nav>
</div>
</div>`
  return page({
    path: guide.path,
    title: start ? 'CapViz docs: make your first map' : `${guide.title} | CapViz docs`,
    description:
      guide.summary.length > 200 ? guide.summary.slice(0, 197).replace(/\s\S*$/, ' …') : guide.summary,
    ground: guide.ground,
    ink: guide.ink,
    styles: ['docs.css'],
    scripts: ['js/docs.js'],
    main,
  })
}

/** What the search knows: each part of each guide, and each view. */
function index(all) {
  const parts = all.flatMap((g) =>
    g.parts.map((p) => [
      g.path + (p.id ? '#' + p.id : ''),
      g.name,
      p.id ? p.title : g.title,
      p.text.replace(/\s+/g, ' ').trim(),
    ]),
  )
  const drawn = views.map((v) => [
    `views/${v.id}/`,
    'Views',
    v.title,
    [v.question, v.guide, ...v.channels.map((c) => `${c.label} ${c.roles?.join(' ') ?? c.kind}`)].join(' '),
  ])
  return JSON.stringify([...parts, ...drawn])
}

/** The guides for an AI assistant, with full addresses. */
function assistant(all) {
  const intro = readFileSync('site/content/llms.md', 'utf8').trim()
  const line = (g) => `- [${g.title}](${address + g.path}): ${g.summary}`
  const short = `${intro}

## Guides

${all
  .filter((g) => !g.engine)
  .map(line)
  .join('\n')}

## Views

${views.map((v) => `- [${v.title}](${address}views/${v.id}/): \`${v.id}\`. ${v.question}`).join('\n')}

## Optional

${all
  .filter((g) => g.engine)
  .map(line)
  .join('\n')}
- [All guides in one file](${address}llms-full.txt)
`
  const full = (file, text) =>
    text.replace(/(\]\()([^)\s]+)(\))/g, (_, a, to, b) => {
      const at = place(to, file)
      return a + (/^(https?|mailto):|^#/.test(at) ? at : address + at.replace(/^\.\//, '')) + b
    })
  const texts = [
    ...all.filter((g) => !g.engine),
    { file: 'views', source: readFileSync('docs/views.md', 'utf8') },
  ]
  return [
    { path: 'llms.txt', text: short },
    {
      path: 'llms-full.txt',
      text: [short, ...texts.map((g) => full(g.file, g.source))].join('\n\n---\n\n'),
    },
  ]
}

export async function build() {
  const all = []
  for (const guide of guides) all.push(await read(guide))
  return [
    ...all.map((g, i) => ({ path: g.path + 'index.html', text: whole(g, i, all) })),
    { path: 'docs/search.json', text: index(all) },
    { path: 'docs.css', from: 'site/docs.css' },
    ...assistant(all),
  ]
}
