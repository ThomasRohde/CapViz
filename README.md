# CapViz

**See one capability model in 22 ways.**

[Open the app](https://thomasrohde.github.io/CapViz/atlas/) · [Website](https://thomasrohde.github.io/CapViz/) · [All views](docs/views.md) · [Library guide](docs/library.md) · [Your data](docs/model.md)

![The Atlas app shows the territory map of a bank. The area of each capability is its yearly spend, and Payment Processing is selected.](docs/images/atlas.webp)

A capability map tells you what an organisation does. It does not tell you where the money goes, what stops when a system fails, or if the data is too old to trust. CapViz takes one model and draws it in 22 different ways. Each view answers one question.

CapViz is a TypeScript library for the browser and for Node. It has no dependencies, and it sends no data. With all views, it is about 83 KB when it is minified and compressed. The **Atlas** app shows what you can build with it.

## Start

CapViz is not on npm yet. Install it from GitHub. You need Node.js 22 or newer.

```sh
npm install github:ThomasRohde/CapViz
```

Show a view in a page:

```js
import { mount } from 'capviz'

const model = [
  { name: 'Sales', children: [
    { name: 'Pricing', cost: 4, maturity: 2 },
    { name: 'Orders', cost: 9, maturity: 4 },
  ] },
  { name: 'Service', children: [
    { name: 'Repairs', cost: 6, maturity: 3 },
    { name: 'Returns', cost: 2, maturity: 1 },
  ] },
]

const view = mount('#map', { model, view: 'territory' })

// Each capability moves to its new place.
view.update({ view: 'relief' })
```

Make a file in Node, without a browser:

```js
import { writeFileSync } from 'node:fs'
import { draw, toSvg } from 'capviz'

const scene = draw(model, 'territory', { frame: 'poster' })
writeFileSync('territory.svg', toSvg(scene))

for (const finding of scene.findings) console.log(finding.text)
```

Or write HTML only:

```html
<script type="module">
  import { defineCapView } from 'capviz'
  defineCapView()
</script>

<cap-view src="model.json" view="iris" controls></cap-view>
```

There is also [an example for React](docs/library.md#react).

## One model, 22 questions

![All 22 views of the same bank](docs/images/all-views.webp)

| | |
|---|---|
| **What we do and who does it** | [Capability map](docs/views.md#capability-map), [Word map](docs/views.md#word-map), [Periodic table](docs/views.md#periodic-table), [Patchwork](docs/views.md#patchwork) |
| **How good we are** | [Iris](docs/views.md#iris), [Behind the mean](docs/views.md#behind-the-mean), [Garden](docs/views.md#garden), [Fog](docs/views.md#fog) |
| **Money and strategy** | [Territory map](docs/views.md#territory-map), [Relief](docs/views.md#relief), [Mobile](docs/views.md#mobile), [Sea level](docs/views.md#sea-level) |
| **What depends on what** | [Transit map](docs/views.md#transit-map), [Contact map](docs/views.md#contact-map), [Shock wave](docs/views.md#shock-wave), [Bedrock](docs/views.md#bedrock), [Compass](docs/views.md#compass) |
| **Time and change** | [Pulse](docs/views.md#pulse), [Score](docs/views.md#score), [Loom](docs/views.md#loom), [Redline](docs/views.md#redline), [Zipper](docs/views.md#zipper) |

A view does more than draw. It also gives you its **findings** in short sentences, such as "Five capabilities take 21% of the total", with the capabilities that each sentence is about.

## Your data

Only the names are necessary. They open three views. Each thing that you add opens more.

```js
import { fromTable, overview, parseTable } from 'capviz'

const model = fromTable(parseTable(sheet)) // rows from Excel, Google Sheets or a CSV file

for (const { view, ready, missing } of overview(model))
  console.log(view, ready ? 'is ready' : missing[0].hint)
```

The [example sheet](models/airline.tsv) has 19 rows, and it opens 17 views.

You do not change your data to fit CapViz. Any key on a capability is an attribute. CapViz reads names such as `Annual cost`, `to_be` or `Owner`, and connects them to the views that can use them. When it cannot know, you tell it. See [the model](docs/model.md) and the [JSON schema](schema/model-v1.json).

## What you can rely on

- **The same input gives the same picture.** There is no chance in a drawing, so you can compare two versions in a test or in Git.
- **It works in a small space.** The tests draw all views from 680 to 2400 pixels wide, in light, dark and print colours.
- **A keyboard is sufficient.** The arrow keys go from one capability to the next, and a screen reader hears the values.
- **The files are complete.** An SVG or a PNG can have its fonts inside, so it needs nothing from the internet.
- **You can add a view.** Your own view gets the same data, colours, text tools, tooltips and movement. See [make a view](docs/custom-views.md).

## The Atlas app

[Open Atlas](https://thomasrohde.github.io/CapViz/atlas/), and select **Use your data**. Your sheet stays in the browser. To run the app on your computer:

```sh
git clone https://github.com/ThomasRohde/CapViz.git
cd CapViz
npm ci
npm run dev
```

Then open [localhost:4186](http://127.0.0.1:4186/). The app has a tour, a table that you can edit, two views side by side, and files for your slides. It uses only the public functions of the library. Read [how the app works](docs/atlas.md).

## The layout engine

The capability map has its own layout engine, with a [workbench](https://thomasrohde.github.io/CapViz/workbench/), a command line and [a blind study](research/BLIND-REVIEW.md) of its layouts. It can keep the groups in their place after an edit. Read [the guide to the engine](docs/engine.md).

## Work on CapViz

```sh
npm test               # the model, the views and the engine
npm run test:package   # the package in an empty project
npm run test:browser   # the workbench and the app
npm run test:pages     # the website
npm run verify:auto    # the frozen layout study
```

For the browser tests, run `npx playwright install chromium` first, or set `CAPVIZ_BROWSER` to the path of Chrome or Edge.

The code has the [MIT license](LICENSE). The fonts have the [SIL Open Font License](fonts/LICENSE). All data in the sample models is invented.
