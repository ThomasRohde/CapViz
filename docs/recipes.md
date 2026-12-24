# Recipes

Short answers to real tasks. Each recipe is complete, so you can copy it and change it. All names and values in the examples are invented.

- [From Excel to a PowerPoint deck](#from-excel-to-a-powerpoint-deck)
- [A model with 3,000 capabilities](#a-model-with-3000-capabilities)
- [Find the single points of failure](#find-the-single-points-of-failure)
- [An export with your own column names](#an-export-with-your-own-column-names)
- [A picture for your slides](#a-picture-for-your-slides)
- [A poster to print](#a-poster-to-print)
- [Your brand colours](#your-brand-colours)
- [One domain only](#one-domain-only)
- [A map for a phone](#a-map-for-a-phone)
- [A small map that shows a place](#a-small-map-that-shows-a-place)
- [Your own panel for a selection](#your-own-panel-for-a-selection)
- [React, Vue and Svelte](#react-vue-and-svelte)
- [All views for each commit](#all-views-for-each-commit)
- [A live view in Confluence, SharePoint or Notion](#a-live-view-in-confluence-sharepoint-or-notion)
- [Your own copy of the library](#your-own-copy-of-the-library)
- [Let an AI assistant choose the view with you](#let-an-ai-assistant-choose-the-view-with-you)
- [Let an AI assistant make your model](#let-an-ai-assistant-make-your-model)

## From Excel to a PowerPoint deck

**Without code.** Drop the workbook on [Atlas](https://thomasrohde.github.io/CapViz/atlas/). Then select **Export** and **PowerPoint deck, all views**.

**In a page.** Choose a workbook, and the browser saves a deck. Your file does not leave the computer.

```html
<input type="file" id="file" accept=".xlsx,.xlsm" aria-label="An Excel workbook" />
<script type="module">
  import { openFile, toDeck } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

  document.querySelector('#file').addEventListener('change', async (e) => {
    const { model } = await openFile(e.target.files[0])
    const link = document.createElement('a')
    link.href = URL.createObjectURL(await toDeck(model))
    link.download = 'capabilities.pptx'
    link.click()
  })
</script>
```

**In Node.** The deck has shapes and texts that you can edit:

```js
// deck.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { fromWorkbook, toDeckBytes } from '@trohde/capviz'

const model = await fromWorkbook(await readFile('capabilities.xlsx'))
for (const issue of model.issues ?? []) console.log(issue.message)

await writeFile('capabilities.pptx', await toDeckBytes(model))
```

`node deck.mjs` makes the file. For some views only, give them in your order: `toDeckBytes(model, { views: ['map', 'iris', 'territory'] })`. [PowerPoint](library.md#powerpoint) has all options, and [Excel](model.md#an-excel-workbook) tells which columns CapViz knows.

## A model with 3,000 capabilities

You do not have to make the model smaller. CapViz selects the level that a person can read, and the reader opens the parts with a double click. What such a page needs is a search. Type `fraud`, and select a result:

```html live wide
<link rel="stylesheet" href="https://thomasrohde.github.io/CapViz/fonts/fonts.css" />
<label style="display: block; margin: 16px">
  Find a capability <input type="search" id="find" list="names" autocomplete="off" />
</label>
<datalist id="names"></datalist>
<div id="map"></div>

<script type="module">
  import { createAtlas, mount } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

  const file = await fetch('https://thomasrohde.github.io/CapViz/models/universal-bank.json')
  const atlas = createAtlas(await file.json())
  const view = mount('#map', { model: atlas, view: 'map', fonts: 'atlas' })

  const find = document.querySelector('#find')
  const names = document.querySelector('#names')
  let hits = new Map()

  find.addEventListener('input', () => {
    const chosen = hits.get(find.value)
    // Open the part of the model where the capability is, and select it.
    if (chosen) return view.reveal(chosen)
    // The path makes each result different, because a name can be in two places.
    hits = new Map(atlas.search(find.value, 12).map((h) => [[...h.path, h.name].join(' / '), h.id]))
    names.replaceChildren(...[...hits.keys()].map((text) => new Option(text, text)))
  })
</script>
```

- A search looks at all levels, also those that are not visible.
- `onFocus` gives the id after the reader opens a part. Keep it in the address of your page, and give it back as `focus`. Then a link opens the same part.
- For all levels on one sheet, use the view [`deep`](views.md#deep-map).
- A file of this size has about 700 KB. When your server compresses it, it is much smaller.

In Node, make one drawing for each domain:

```js
import { readFileSync, writeFileSync } from 'node:fs'
import { createAtlas, draw, toSvg } from '@trohde/capviz'

const atlas = createAtlas(JSON.parse(readFileSync('model.json', 'utf8')))

for (const domain of atlas.domains)
  writeFileSync(`${domain.id}.svg`, toSvg(draw(atlas, 'map', { focus: domain.id, frame: 'poster' })))
```

[Large models](library.md#large-models) explains the levels, and has the times that we measured.

## Find the single points of failure

`rank` lets each capability fail in turn, and puts the worst failure first. The model needs links with a `delay`. Better results come from a [restart time and a tolerance](model.md#attributes) for each capability.

```js live wide
import { createAtlas, mount, rank } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

const atlas = createAtlas(bank)

// Each capability stops for 8 hours. Somebody helps a loop to start again after 4 hours.
const worst = rank(atlas, { hours: 8, coldStart: 4, by: 'others' }).slice(0, 5)

for (const { name, others, breaches } of worst)
  console.log(`${name}: ${others} others stop, and ${breaches} are down for too long`)

mount('#map', {
  model: atlas,
  view: 'map',
  highlight: worst.map((w) => w.id),
  highlightColor: '#B3261E',
  rest: 0.4,
  fonts: 'atlas',
})
```

- `by` tells what makes one failure worse than another one: `others`, `breaches` or `loss`. The loss is the hours down, multiplied by the importance.
- `rank(atlas, { of: 'systems' })` does the same for your systems. The set needs the systems with the capabilities that use them.
- To see one failure hour by hour, mount the view [`outage`](views.md#outage), or use [`simulate`](library.md#simulate-a-failure).

The result is as good as the links. A supplier that nobody wrote down is not in it.

## An export with your own column names

An export from an architecture tool has its own columns. You do not rename them. Tell CapViz which columns make the tree, and what the numbers mean.

```js live wide
import { fromTable, mount, parseTable } from '@trohde/capviz'

const file = `Area;Capability name;Q7 now;Q7 goal;Run cost 2026
Sales;Win customers;2;4;3,1
Sales;Set prices;2,5;4,5;1,8
Sales;Take orders;4;4;5,2
Delivery;Plan routes;1,5;4;2,4
Delivery;Drive;3,5;4;19,6
Delivery;Handle returns;2;3,5;4,7
Support;Answer questions;3;4,5;6,3
Support;Repair;3,5;4;8,8`

const model = {
  ...fromTable(parseTable(file), { levels: ['Area', 'Capability name'] }),
  measures: {
    'Q7 now': { label: 'Maturity', role: 'maturity', domain: [1, 5] },
    'Q7 goal': { label: 'Goal', role: 'target', domain: [1, 5] },
    'Run cost 2026': { label: 'Run cost', role: 'cost', unit: 'million euro' },
  },
}

mount('#map', { model, view: 'iris', fonts: 'atlas' })
```

In your own code, read the text from the file. In Node, that is `readFileSync('export.csv', 'utf8')`.

**The tree is in an ID and a parent column.** Name the three columns:

```js
const model = fromTable(rows, { id: 'Key', label: 'Title', parent: 'Belongs to' })
```

**The tree is in one column,** such as `Sales / Orders / Take orders`. Split it first:

```js
const rows = parseTable(file).map(({ Path, ...rest }) => {
  const [domain, group, capability] = Path.split(' / ')
  return { Domain: domain, Group: group, Capability: capability, ...rest }
})
const model = fromTable(rows)
```

Then ask which views are ready, and what the others need:

```js
for (const { view, ready, missing } of overview(model))
  console.log(view, ready ? 'is ready' : missing[0].hint)
```

A view that is ready can still show the wrong column, for example when two columns have the word *Cost* in their names. [Check what CapViz read](model.md#check-what-capviz-read) before you show the picture to other people.

## A picture for your slides

**Without code.** Open your model in [Atlas](https://thomasrohde.github.io/CapViz/atlas/). Select **Export**. **Picture as PNG** gives the view alone. **Poster as PNG** adds the title, the question and the source.

**PowerPoint slide** makes a file with one slide: a title, the picture, the findings and the source. [A deck](#from-excel-to-a-powerpoint-deck) has all views.

A PNG looks the same on each computer. An SVG stays sharp at each size, and PowerPoint can [change it to shapes](https://support.microsoft.com/en-us/office/graphics-visuals/edit-svg-images-in-microsoft-365) that you can edit. But an office program can ignore the fonts in an SVG file. If the text looks wrong there, use the PNG.

**With code.** This button saves a PNG that is 3000 pixels wide:

```html live wide
<link rel="stylesheet" href="https://thomasrohde.github.io/CapViz/fonts/fonts.css" />
<button type="button" id="save">Save the picture</button>
<div id="map"></div>

<script type="module">
  import { embedFonts, mount } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

  const site = 'https://thomasrohde.github.io/CapViz/'
  const model = await (await fetch('https://thomasrohde.github.io/CapViz/models/retail-bank.json')).json()
  const view = mount('#map', { model, view: 'territory', theme: 'print', fonts: 'atlas' })

  document.querySelector('#save').addEventListener('click', async () => {
    const css = await embedFonts(site + 'fonts/fonts.css')
    const file = await view.png({ css, scale: 3000 / view.scene.width })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = 'territory.png'
    link.click()
    URL.revokeObjectURL(link.href)
  })
</script>
```

`view.svg({ css })` gives the same drawing as SVG text.

## A poster to print

The frame `poster` adds the title, the question, the guide and the source. The theme `print` has a white ground and black text. Give the shape of the paper: A3 and A4 are 1.414 times as wide as they are high.

```js live wide
import { draw, toSvg } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

const scene = draw(bank, 'map', {
  frame: 'poster',
  theme: 'print',
  fonts: 'atlas',
  width: 1600,
  height: 1131,
})

document.querySelector('#map').innerHTML = toSvg(scene)
```

To fill one sheet of paper, or a PDF file, add this style to the page and print it from the browser:

```html
<style>
  @page { size: A3 landscape; margin: 0; }
  body { margin: 0; }
  #map svg { display: block; width: 100vw; height: auto; }
</style>
```

## Your brand colours

Give the colours that you want to change. CapViz mixes the other tones from them, and it selects dark or light text for each shape. The domains get their colours in the order of the model.

```js live wide
import { mount } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

const theme = {
  base: 'light',
  ground: '#FAF7F2',
  ink: '#1D1B2E',
  domains: ['#4B2E83', '#E4572E', '#17BEBB', '#FFC914', '#76B041', '#2E86AB', '#A23B72', '#8D6A4F'],
}

mount('#map', { model: bank, view: 'territory', theme, fonts: 'atlas' })
```

In some views the ground is a part of the picture, such as the sea, the fog or a night sky. They keep it. To use your ground there too, give a copy of the view: `view: { ...viewOf('fog'), ground: (t) => t.ground }`.

If a measure has colours from low to high, change `scale`: a list of colours from the lowest value to the highest value. For money, change `heat`.

## One domain only

`focus` shows what is below one capability. The groups of that domain then become the domains of the picture.

```js live wide
import { createAtlas, mount } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

const atlas = createAtlas(bank)
const risk = atlas.with({ focus: 'risk-compliance' })

mount('#map', { model: risk, view: 'relief', fonts: 'atlas' })
```

In a link to Atlas, use [the key `focus`](atlas.md#a-link-to-a-view). For the opposite, all domains without details, use `level`: `atlas.with({ level: 2 })` shows the groups.

## A map for a phone

A view has the shape of a computer screen. On a phone it becomes a small picture, and the names are too small. A capability map can do better. Give it an element that is about three times as high as it is wide, and tell CapViz how small a name can be:

```html live
<link rel="stylesheet" href="https://thomasrohde.github.io/CapViz/fonts/fonts.css" />
<style>
  @media (max-width: 640px) {
    #map {
      max-width: 400px;
      aspect-ratio: 1 / 3;
      margin: auto;
    }
  }
</style>
<div id="map"></div>

<script type="module">
  import { mount } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

  const file = await fetch('https://thomasrohde.github.io/CapViz/models/retail-bank.json')
  const model = await file.json()

  const phone = matchMedia('(max-width: 640px)')
  const look = () =>
    phone.matches
      ? { fit: 'box', minWidth: 360, minText: 10.5, names: 'short' }
      : { fit: 'width', minWidth: 860, minText: 0, names: 'full' }

  const view = mount('#map', { model, view: 'map', fonts: 'atlas', ...look() })
  phone.addEventListener('change', () => view.update(look()))
</script>
```

- `minWidth: 360` draws the map for the width of a phone, and not for 860 pixels.
- `minText: 10.5` makes the boxes high enough for names of that size.
- `names: 'short'` uses the key `short` of each capability. Without it, CapViz uses the full name.

This recipe works best with the views `map` and `redline`, because they have boxes. For the other views, a wide picture is better: let the reader turn the phone, or show [one domain](#one-domain-only).

## A small map that shows a place

On a page about one capability, a small map shows where it is. It has no names and no legend, and nobody can select in it. Say the place in words too, because the map alone does not tell it to each reader.

```html live
<p style="margin: 16px">Fraud prevention is in the domain Risk and compliance.</p>
<div id="map" style="width: 300px; margin: 16px"></div>

<script type="module">
  import { mount } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

  const file = await fetch('https://thomasrohde.github.io/CapViz/models/retail-bank.json')

  mount('#map', {
    model: await file.json(),
    names: 'none',
    legend: false,
    interactive: false,
    minWidth: 320,
    selected: 'fraud',
  })
</script>
```

## Your own panel for a selection

`onSelect` gives the id of the capability, or `null`. The atlas knows the rest. Select a name in the picture:

```html live wide
<link rel="stylesheet" href="https://thomasrohde.github.io/CapViz/fonts/fonts.css" />
<div id="map"></div>
<p id="panel" style="padding: 0 16px" aria-live="polite">Select a capability.</p>

<script type="module">
  import { createAtlas, mount } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

  const file = await fetch('https://thomasrohde.github.io/CapViz/models/retail-bank.json')
  const atlas = createAtlas(await file.json())
  const panel = document.querySelector('#panel')

  mount('#map', {
    model: atlas,
    view: 'territory',
    fonts: 'atlas',
    tooltip: false,
    onSelect(id) {
      const node = atlas.find(id ?? undefined)
      if (!node) return (panel.textContent = 'Select a capability.')
      const systems = atlas.sets.get('systems').items.filter((s) => s.nodes.includes(node))
      panel.textContent =
        `${node.name} is in ${node.domain.name}. Its yearly spend is ${atlas.value('spend', node)} ` +
        `million euro. Systems: ${systems.map((s) => s.name).join(', ') || 'none'}.`
    },
  })
</script>
```

`tooltip: false` removes the small box of CapViz, because the panel has the same data. A screen reader also uses the text of that box, so the panel has `aria-live`. `view.select(id)` works in the other direction: your list selects a capability in the picture.

## React, Vue and Svelte

`mount` needs an element, and `destroy` cleans up. This is all that a component must do. For React, copy [the component from the library guide](library.md#react).

**Vue 3**

```vue
<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { mount } from '@trohde/capviz'

const props = defineProps({ model: Object, view: String, options: Object })
const emit = defineEmits(['select'])
const element = ref()
let map

const all = () => ({ ...props.options, model: props.model, view: props.view })
onMounted(() => (map = mount(element.value, { ...all(), onSelect: (id) => emit('select', id) })))
watch(all, (next) => map.update(next))
onBeforeUnmount(() => map.destroy())
</script>

<template><div ref="element" /></template>
```

Keep the model in a `shallowRef`. Then Vue does not put a proxy round each capability.

**Svelte 5**

```svelte
<script>
  import { mount } from '@trohde/capviz'

  let { model, view, options = {}, onselect } = $props()

  function capviz(element) {
    const map = mount(element, { ...options, model, view, onSelect: (id) => onselect?.(id) })
    $effect(() => {
      map.update({ ...options, model, view })
    })
    return () => map.destroy()
  }
</script>

<div {@attach capviz}></div>
```

Keep the model in `$state.raw`, for the same reason.

## All views for each commit

The same model always gives the same drawing. So you can keep the pictures in Git and see what changed. This script needs no browser:

```js
// draw-all.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { compare, createAtlas, draw, overview, toSvg } from '@trohde/capviz'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const [now = 'model.json', before] = process.argv.slice(2)
const model = before ? { ...read(now), baseline: read(before) } : read(now)
const atlas = createAtlas(model)
const notes = atlas.issues.map((issue) => 'Problem: ' + issue.message)

mkdirSync('maps', { recursive: true })
for (const { view, ready } of overview(atlas)) {
  if (!ready) continue
  const scene = draw(atlas, view, { frame: 'poster' })
  writeFileSync(`maps/${view}.svg`, toSvg(scene))
  notes.push('', scene.view.title, ...scene.findings.map((f) => '- ' + f.text))
}
if (before)
  for (const c of compare(createAtlas(read(before)), atlas))
    notes.unshift(`${c.kind}: ${c.before ? c.before + ' is now ' : ''}${c.name}`)

writeFileSync('maps/findings.txt', notes.join('\n') + '\n')
```

`node draw-all.mjs model.json` draws all views that are ready. `node draw-all.mjs model.json old.json` also draws the [redline](views.md#redline) and lists the changes. This GitHub workflow compares each pull request with the main branch and keeps the pictures as a file:

```yaml
name: Capability maps
on: pull_request
jobs:
  draw:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with: { fetch-depth: 0 }
      - uses: actions/setup-node@v5
        with: { node-version: 22 }
      - run: npm install @trohde/capviz
      - run: git show origin/${{ github.base_ref }}:model.json > old.json
      - run: node draw-all.mjs model.json old.json
      - uses: actions/upload-artifact@v5
        with: { name: maps, path: maps }
```

## A live view in Confluence, SharePoint or Notion

A picture works in all of them: [make a PNG](#a-picture-for-your-slides). For a live view, first answer one question: whose data is it?

**A sample.** Atlas can be in a frame of another page. Add `embed=1` to [its address](atlas.md#a-link-to-a-view):

```html
<iframe
  src="https://thomasrohde.github.io/CapViz/atlas/?view=shockwave&hours=12&embed=1"
  width="100%" height="700" style="border: 0" title="What stops when payments fail"
></iframe>
```

**Your own model.** A link to Atlas never holds your data, so Atlas in a frame cannot show your model to other people. You need a page of your own. Choose one of these:

- **Two files on a web server that your readers can open.** Put `map.html` and `model.json` in one folder. When you change the model, all pages that show it change too.
- **One file with everything inside.** Use this where you cannot have two files, or where the page cannot load a script from another place.

This is `map.html` for two files:

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <title>Our capabilities</title>
  <link rel="stylesheet" href="https://thomasrohde.github.io/CapViz/fonts/fonts.css" />
  <style>body { margin: 0; }</style>

  <cap-view src="model.json" view="territory" fonts="atlas" controls></cap-view>

  <script type="module">
    import { defineCapView } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'
    defineCapView()
  </script>
</html>
```

For one file, run this script in a folder with your `model.json`. First install CapViz, and also `npm install esbuild`.

```js
// one-file.mjs
import { build } from 'esbuild'
import { writeFileSync } from 'node:fs'

const { outputFiles } = await build({
  stdin: {
    contents: `
      import { mount } from '@trohde/capviz'
      import model from './model.json'
      mount('#map', { model, view: 'territory', controls: true })`,
    resolveDir: '.',
  },
  bundle: true,
  minify: true,
  format: 'esm',
  write: false,
})
const code = outputFiles[0].text.replaceAll('</script', '<\\/script')

writeFileSync('map.html', `<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <title>Our capabilities</title>
  <style>body { margin: 0; }</style>
  <div id="map"></div>
  <script type="module">${code}</script>
</html>`)
```

The file is about 700 KB plus your model. It asks for nothing from the network, so it also works from a USB stick or a mail. Everyone who gets the file gets your data.

| Place | What its help pages say |
|---|---|
| SharePoint Online | You can [upload an HTML file as a page](https://support.microsoft.com/en-us/sharepoint/create-edit-publish-html-pages). Scripts must be in the same file, so use the one file. For a frame to another site, an administrator of the site [adds the web address of that site to a list](https://support.microsoft.com/en-us/sharepoint/sites-pages/allow-or-restrict-the-ability-to-embed-content-on-sharepoint-pages) |
| Notion | Type `/embed` and paste the [address of your page](https://www.notion.com/help/embed-and-connect-other-apps). A page that needs a sign-in does not work in the Notion apps |
| Confluence Cloud | Paste the link. Confluence shows [an embed for the sites that it knows](https://support.atlassian.com/confluence-cloud/docs/insert-links-and-anchors/), and a plain link for all others. For other sites, you need an iframe app from the Atlassian Marketplace |
| Confluence Data Center | An administrator can [turn on the HTML macro](https://support.atlassian.com/confluence/kb/how-to-put-an-iframe-into-confluence/). Then paste an `<iframe>` |

We tested the pages in a closed frame in Chromium, not in these products. The table comes from their help pages in December 2026. A web server can also refuse to be in a frame. If the frame stays empty, look at its headers `X-Frame-Options` and `Content-Security-Policy`.

## Your own copy of the library

The address `https://thomasrohde.github.io/CapViz/lib/capviz.js` always has the newest version, and it depends on another site. For a page that people use at work, put a copy on your own server:

```sh
npm install @trohde/capviz
cp -r node_modules/@trohde/capviz/dist my-site/capviz
cp -r node_modules/@trohde/capviz/fonts my-site/fonts
```

Then change the two addresses in the page:

```html
<link rel="stylesheet" href="fonts/fonts.css" />
<script type="module">
  import { mount } from './capviz/capviz.js'
</script>
```

No bundler is necessary. The files are ES modules, so the page must come from a web server and not from the disk.

## Let an AI assistant choose the view with you

With 42 views, the difficult part is to choose. The right view depends on your data and on your question. An assistant can read the data, but only you know the question. So there is [a skill](../skills/pick-capability-view/SKILL.md) that makes the assistant ask you first. A skill is a folder with instructions that an assistant reads when it needs them. This one is for Claude Code, Codex, GitHub Copilot, Cursor and other assistants that can use skills.

In the folder of your project, run:

```sh
npx skills add ThomasRohde/CapViz
```

[This program](https://www.npmjs.com/package/skills) is not a part of CapViz. It asks which assistants you use, and puts the skill in the correct folder. Without it, copy the folder `skills/pick-capability-view` from [the repository](https://github.com/ThomasRohde/CapViz) to `.claude/skills/` for Claude Code, or to `.agents/skills/` for Codex and Copilot.

Then ask in your own words:

> How can I show the capabilities in `capabilities.xlsx` to our board?

1. **It reads the data.** A small program tells the assistant which columns, links and sets the file has, which views they fill, and what each view would say.
2. **It asks you.** What must people see or decide? Who looks at the picture, and where? The options come from your own data, such as "Where does the money go? Five capabilities take 65% of it."
3. **It recommends one view.** You get the reason, what the view does not show, a second choice, and a page with both pictures of your data.

The program runs on your computer and sends no data. But your assistant reads what the program prints: names, sums and findings. Before you use data from work, know the rules of your organisation for AI services.

You can also run the program without an assistant. It is in the folder of the skill, for example:

```sh
node .agents/skills/pick-capability-view/scripts/shape.mjs capabilities.xlsx --install
node .agents/skills/pick-capability-view/scripts/shape.mjs capabilities.xlsx --try territory,balance --out choice.html
```

The first line prints what your data can show. `--install` is only necessary the first time, in a project without CapViz. The second line makes `choice.html`, with the two pictures below each other.

## Let an AI assistant make your model

An assistant is good at the shape of the file, and it can make a first list of capabilities for your industry. It does not know your costs or your maturity, and it can invent them. So the prompt tells it to leave out what you did not give.

Before you paste data from work, know the rules of your organisation for AI services.

```text
Make a business capability model as one JSON object. Reply with the JSON only.

The organisation: <what it does, its size, its country>
What I know: <paste your list, or write "nothing yet">

Rules
1. Top level: "name", "roots", and when you have the data: "measures", "links", "sets".
2. "roots" holds 5 to 8 domains. Each domain has "children": groups, or capabilities.
   Do not use more than three levels. Make 30 to 90 capabilities in total.
3. Each entry has "id" (unique, lower-case words with hyphens) and "name".
   Add "short" when the name has more than 20 letters.
4. A capability is what the organisation can do, such as "Claims Handling".
   It is not a department, a system, a project or a step in a process.
   Do not put the same capability in two places.
5. Values go on the capability as extra keys: "maturity" and "target" from 1 to 5,
   "importance" from 1 to 5, "cost" as a number, "assessed" as "2026-03-10".
   Use only values that I gave you. Leave out the key when you do not know the value.
6. "measures" explains a key: {"cost": {"label": "Run cost", "role": "cost",
   "unit": "million euro"}}. The roles are maturity, target, importance, cost, people,
   advantage, assessed, load, partner, decision, risk, aspect, tolerance and restart in hours,
   and automation and visibility from 0 to 100.
7. "links": {"from": id, "to": id, "delay": hours}. "from" supplies "to".
   Add a link only when "to" stops without "from". Use only ids that exist.
8. "sets" can have "products", "journeys", "systems", "programmes" and "units".
   Each one is {"items": [{"id", "name", "capabilities": [ids]}]}.
   For a journey, the order of the capabilities is the order of the steps.
```

Save the reply as `model.json`. If there is other text round the JSON, remove it. Then open the file in [Atlas](https://thomasrohde.github.io/CapViz/atlas/) with **Use your data**: it tells you what is wrong, if anything. An assistant that can read web pages gets more details from [llms.txt](https://thomasrohde.github.io/CapViz/llms.txt).

This is the shape of a correct reply. It is for a small theatre, and a real one is longer. The person gave no values, so the model has none:

```json
{
  "$schema": "https://thomasrohde.github.io/CapViz/schema/model-v1.json",
  "name": "Small theatre",
  "roots": [
    {
      "id": "programme",
      "name": "Programme",
      "children": [
        { "id": "play-selection", "name": "Play Selection" },
        { "id": "season-planning", "name": "Season Planning" },
        { "id": "rights-management", "name": "Rights Management", "short": "Rights" }
      ]
    },
    {
      "id": "production",
      "name": "Production",
      "children": [
        { "id": "casting", "name": "Casting" },
        { "id": "rehearsal", "name": "Rehearsal" },
        { "id": "stage-design", "name": "Stage Design" },
        { "id": "stage-operation", "name": "Light and Sound Operation", "short": "Light and sound" }
      ]
    },
    {
      "id": "audience",
      "name": "Audience",
      "children": [
        { "id": "ticket-sales", "name": "Ticket Sales" },
        { "id": "visitor-care", "name": "Visitor Care" },
        { "id": "promotion", "name": "Promotion" }
      ]
    },
    {
      "id": "house",
      "name": "House",
      "children": [
        { "id": "building-safety", "name": "Building Safety" },
        { "id": "funding", "name": "Funding" },
        { "id": "payroll", "name": "Payroll" }
      ]
    }
  ],
  "links": [
    { "from": "rights-management", "to": "rehearsal", "delay": 24 },
    { "from": "casting", "to": "rehearsal", "delay": 48 },
    { "from": "stage-operation", "to": "visitor-care", "delay": 1 }
  ],
  "sets": {
    "journeys": {
      "items": [
        {
          "id": "evening",
          "name": "An evening at the theatre",
          "capabilities": ["promotion", "ticket-sales", "visitor-care", "stage-operation"]
        }
      ]
    }
  }
}
```

Read the result with a person who knows the organisation. A correct file can still be a wrong model.
