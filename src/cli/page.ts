import { makeTheme } from '../capviz.js'
import type { DrawOptions, View } from '../capviz.js'
import { partOf } from './files.js'
import type { Source } from './files.js'
import { host } from './kit.js'

export interface Shown {
  view: View
  options: Pick<DrawOptions, 'params' | 'encode' | 'detail'>
  doubts: readonly string[]
  /** The words of the user for this view, in place of its question. */
  title?: string
  /** Sentences of the user for this view. */
  texts?: readonly string[]
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** Data inside a script. A name with `</script>` in it cannot end the script. */
const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c')

/** The modules of the library that these views need, as code. A page does not carry the other views. */
function library(views: readonly View[]) {
  const { modules, needs, open } = host()
  const all = new Set<string>()
  const add = (name: string) => {
    if (all.has(name)) return
    all.add(name)
    needs[name].forEach(add)
  }
  ;['base.js', ...views.map((v) => `views/${v.id}.js`)].forEach(add)
  const code = [...all].map((name) => String(modules[name])).join(',\n')
  return `const load = (${String(open)})({\n${code}\n})`.replace(/<(?=\/script|!--)/gi, '\\x3c')
}

/** One HTML file with live views, the model, the library and the fonts. It needs no server and no network. */
export function page(
  source: Source,
  shown: readonly Shown[],
  options: DrawOptions,
  title?: string,
  texts: readonly string[] = [],
): string {
  const { atlas } = source
  const theme = makeTheme(options.theme)
  const list = shown.map(({ view, options, doubts, title, texts = [] }) => ({
    id: view.id,
    title: view.title,
    question: shown.length > 1 && title !== undefined ? title : view.question,
    says: shown.length > 1 ? texts : [],
    guide: view.guide,
    doubts,
    options,
  }))
  const name = title ?? atlas.name
  // A page with one part of a model keeps the numbers of its levels.
  const above = atlas.trail.length
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width" />
<meta name="generator" content="CapViz ${host().version}" />
<title>${escape(name)}${list.length === 1 ? ': ' + escape(list[0].question) : ''}</title>
<style>
${host().fonts}
:root { color-scheme: ${theme.dark ? 'dark' : 'light'}; --ground: ${theme.ground}; --surface: ${theme.surface}; --ink: ${theme.ink}; --quiet: ${theme.quiet}; --line: ${theme.line}; --accent: ${theme.accent}; --alert: ${theme.alert}; }
* { box-sizing: border-box; }
body { margin: 0; padding: 28px clamp(16px, 4vw, 56px) 40px; background: var(--ground); color: var(--ink); font: 16px/1.5 'DM Sans', Arial, sans-serif; }
/* The picture and its legend stay on one screen. */
main, header, footer { max-width: clamp(960px, calc((100vh - 270px) * 1.75), 1500px); margin: auto; }
header p { margin: 0; color: var(--quiet); }
[hidden] { display: none !important; }
header .own-text { max-width: 80ch; margin: 0 0 10px; color: var(--ink); }
header .question { margin: 0 0 14px; font-size: 19px; }
h1 { margin: 2px 0 14px; font: 700 clamp(28px, 3.6vw, 44px)/1.08 'Barlow Semi Condensed', Arial, sans-serif; text-wrap: balance; }
h1.own { margin-bottom: 2px; }
#views { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 16px; }
button { font: inherit; color: inherit; text-align: left; cursor: pointer; }
#views button { min-height: 40px; padding: 6px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
#views button[aria-pressed='true'] { background: var(--ink); border-color: var(--ink); color: var(--ground); }
#map { border-radius: 12px; overflow: hidden; }
.notes { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 12px 48px; margin-top: 20px; }
@media (max-width: 800px) { .notes { grid-template-columns: 1fr; } }
h2 { margin: 0 0 4px; font: 600 19px/1.3 'Barlow Semi Condensed', Arial, sans-serif; }
ul { margin: 0; padding: 0; list-style: none; }
li button { width: 100%; padding: 8px 10px; margin-left: -10px; border: 0; border-radius: 8px; background: none; }
button:is(:hover, [aria-pressed='true']) { box-shadow: inset 0 0 0 2px var(--accent); }
:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
.notes p { margin: 0 0 10px; }
.doubt { padding-left: 12px; border-left: 4px solid var(--alert); }
footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid var(--line); color: var(--quiet); font-size: 14px; }
@media print { #views, footer { display: none; } }
</style>
</head>
<body>
<header>
${
  title === undefined
    ? `<p>${escape(name)}</p>
<h1 id="question" aria-live="polite">${escape(list[0].question)}</h1>`
    : `<h1 class="own">${escape(title)}</h1>
<p id="question" class="question"${list.length > 1 ? ' hidden' : ''}>${escape(list[0].question)}</p>`
}
${texts.map((t) => `<p class="own-text">${escape(t)}</p>\n`).join('')}<nav id="views" aria-label="Questions"${list.length < 2 ? ' hidden' : ''}></nav>
<div id="says"></div>
</header>
<main>
<div id="map"></div>
<div class="notes">
<section><h2>What the data says</h2><ul id="findings"></ul></section>
<section><h2>How to read it</h2><p id="guide"></p><p id="doubt" class="doubt" hidden></p></section>
</div>
</main>
<footer>${atlas.source && atlas.source !== name ? escape(atlas.source) + ' · ' : ''}Made with CapViz. The data is in this file, and the page sends nothing.</footer>
<script type="module">
${library(shown.map((s) => s.view))}
const { mount } = load('base.js')
const model = ${json({ ...partOf(atlas), ...(above && { levelsAbove: above }) })}
const views = ${json(list)}
const theme = ${json(options.theme ?? 'light')}
const get = (id) => document.getElementById(id)

let current = views.find((v) => '#' + v.id === location.hash) ?? views[0]
// The sentence that a reader selected. It stays when the pointer goes away.
let kept = null
let said = ''
const all = (v) => ({ params: {}, encode: {}, detail: 'auto', ...v.options, view: load('views/' + v.id + '.js')[v.id] })
const map = mount('#map', { model, theme, fonts: 'atlas', controls: true, tooltip: 'all', onDraw: tell, ...all(current) })

const buttons = views.map((v) => {
  const button = document.createElement('button')
  button.textContent = v.question
  button.addEventListener('click', () => {
    current = v
    kept = null
    history.replaceState(null, '', '#' + v.id)
    map.update({ highlight: null, ...all(v) })
    head()
  })
  get('views').append(button)
  return button
})
function head() {
  get('question').textContent = current.question
  get('says').replaceChildren(
    ...current.says.map((text) => {
      const p = document.createElement('p')
      p.className = 'own-text'
      p.textContent = text
      return p
    }),
  )
  get('guide').textContent = current.title + '. ' + current.guide
  get('doubt').hidden = !current.doubts.length
  get('doubt').textContent = 'Look out: ' + current.doubts.join('; ') + '.'
  buttons.forEach((b, i) => b.setAttribute('aria-pressed', views[i] === current))
}
head()

// Point to a sentence, or select it, to see its capabilities in the picture.
function tell(scene) {
  const texts = JSON.stringify(scene?.findings ?? [])
  if (texts === said) return
  said = texts
  get('findings').replaceChildren(
    ...(scene?.findings ?? []).map((finding) => {
      const item = document.createElement('li')
      const button = item.appendChild(document.createElement('button'))
      button.textContent = finding.text
      const look = (nodes) => map.update({ highlight: nodes?.length ? nodes : null })
      button.addEventListener('pointerenter', () => look(finding.nodes))
      button.addEventListener('pointerleave', () => look(kept?.nodes))
      button.addEventListener('click', () => {
        kept = kept === finding ? null : finding
        look(kept?.nodes)
        for (const b of get('findings').querySelectorAll('button')) b.setAttribute('aria-pressed', b === button && !!kept)
      })
      return item
    }),
  )
}
</script>
</body>
</html>
`
}
