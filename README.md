# CapViz

<p align="center">
  <a href="https://thomasrohde.github.io/CapViz/">
    <picture>
      <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/images/hero-dark-still.webp">
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/hero-light-still.webp">
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.webp">
      <img alt="The same 87 capabilities of a bank move from a plain map to a territory map, a circle of gaps, a shock wave and a sea. Each picture answers a question, such as: Where does the money go?" src="docs/images/hero-light.webp" width="100%">
    </picture>
  </a>
</p>

A capability map shows what an organisation does. CapViz is a TypeScript library that draws one capability model in 22 ways, and each view answers one question: where the money goes, what stops when a system fails, which scores are too old to trust.

**[Open the app](https://thomasrohde.github.io/CapViz/atlas/)** · [Website](https://thomasrohde.github.io/CapViz/) · [Views](https://thomasrohde.github.io/CapViz/views/) · [Templates](https://thomasrohde.github.io/CapViz/templates/) · [Docs](https://thomasrohde.github.io/CapViz/docs/) · [Examples](#examples)

## Try it now

**Without code.** Open [Atlas](https://thomasrohde.github.io/CapViz/atlas/), select **Use your data**, and paste your rows from Excel or Google Sheets. There is no sign-up, and your data stays in the browser.

**In one HTML file.** There is nothing to install. Save this as `map.html` and open it in a browser:

```html
<!doctype html>
<meta charset="utf-8" />
<div id="map"></div>

<script type="module">
  import { mount } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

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

  mount('#map', { model, view: 'territory' })
</script>
```

<p><img alt="The result is a map with two countries, Sales and Service. Orders is the largest area, because it has the highest cost." src="docs/images/first-map.webp" width="560"></p>

**In your app.** CapViz is not on npm yet, so npm gets it from GitHub and builds it. That can take a minute. You need Git, and Node.js 22 or newer.

```sh
npm install github:ThomasRohde/CapViz#v1.0.0
```

With pnpm, yarn or bun, add [the finished package](docs/library.md#install) instead. It needs no Git and no build:

```sh
pnpm add https://thomasrohde.github.io/CapViz/packages/capviz-1.0.0.tgz
```

Then draw a model:

```js
import { mount } from 'capviz'
import model from 'capviz/models/retail-bank.json'

const view = mount('#map', { model, view: 'territory', onSelect: (id) => console.log(id) })

// Later: each capability moves to its new place.
view.update({ view: 'iris' })
```

**In Node, without a browser.** Make a file for a document or a CI job:

```js
import { writeFileSync } from 'node:fs'
import { draw, toSvg } from 'capviz'
import model from 'capviz/models/retail-bank.json' with { type: 'json' }

const scene = draw(model, 'territory', { frame: 'poster' })
writeFileSync('territory.svg', toSvg(scene))

for (const finding of scene.findings) console.log(finding.text)
```

## One model, 22 questions

![All 22 views of the same invented bank](docs/images/all-views.webp)

| About | The question, and the view that answers it |
|---|---|
| **What we do and who does it** | [Where does each capability live?](https://thomasrohde.github.io/CapViz/views/map/) Capability map<br>[Can I read the full model in one minute?](https://thomasrohde.github.io/CapViz/views/wordmap/) Word map<br>[What is each product made of?](https://thomasrohde.github.io/CapViz/views/periodic/) Periodic table<br>[Who does this work, and how many times?](https://thomasrohde.github.io/CapViz/views/patchwork/) Patchwork |
| **How good we are** | [How far is each capability from its target?](https://thomasrohde.github.io/CapViz/views/iris/) Iris<br>[What does the heat map hide?](https://thomasrohde.github.io/CapViz/views/spread/) Behind the mean<br>[What holds each group back?](https://thomasrohde.github.io/CapViz/views/garden/) Garden<br>[How much of this map can we trust?](https://thomasrohde.github.io/CapViz/views/fog/) Fog |
| **Money and strategy** | [Where does the money go?](https://thomasrohde.github.io/CapViz/views/territory/) Territory map<br>[Where is a lot of money on weak ground?](https://thomasrohde.github.io/CapViz/views/relief/) Relief<br>[Does the money follow the strategy?](https://thomasrohde.github.io/CapViz/views/mobile/) Mobile<br>[What still sets us apart when the market catches up?](https://thomasrohde.github.io/CapViz/views/sealevel/) Sea level |
| **What depends on what** | [How does value flow through the capabilities?](https://thomasrohde.github.io/CapViz/views/transit/) Transit map<br>[Where are the natural seams in the organisation?](https://thomasrohde.github.io/CapViz/views/contact/) Contact map<br>[If this capability stops, who feels it, and how soon?](https://thomasrohde.github.io/CapViz/views/shockwave/) Shock wave<br>[What does each capability stand on?](https://thomasrohde.github.io/CapViz/views/bedrock/) Bedrock<br>[What is around this one capability?](https://thomasrohde.github.io/CapViz/views/compass/) Compass |
| **Time and change** | [When is each capability busy?](https://thomasrohde.github.io/CapViz/views/pulse/) Pulse<br>[Who plays, and when, in one journey?](https://thomasrohde.github.io/CapViz/views/score/) Score<br>[Where do our change programmes collide?](https://thomasrohde.github.io/CapViz/views/loom/) Loom<br>[What changed in the model?](https://thomasrohde.github.io/CapViz/views/redline/) Redline<br>[What do we keep when two organisations become one?](https://thomasrohde.github.io/CapViz/views/zipper/) Zipper |

## What makes it different

- **It answers in words.** Each view also gives short sentences about your data, such as "Five capabilities take 21% of the total", with the capabilities that each sentence is about.
- **You can follow one capability.** When the view changes, each capability moves from its old place to its new one.
- **Names are sufficient to start.** They open three views. A sheet with [19 rows and 11 columns](models/airline.tsv) opens 17.
- **The same input gives the same picture.** So you can compare two versions in a test or in Git.
- **It is small, and it is only a library.** It has no dependencies, needs no server and sends no data. With all views, it adds about 85 KB to your bundle ([measured after gzip](docs/library.md#import-paths-and-size)).
- **A keyboard is sufficient.** The arrow keys go from one capability to the next, and a screen reader gets the values.
- **You can add a question.** [Your own view](docs/custom-views.md) gets the same data, colours, tooltips and movement as the 22.

## Your data

```js
import { fromTable, overview, parseTable } from 'capviz'

// Rows from Excel, from Google Sheets, or from a CSV file.
const model = fromTable(parseTable(`
  Domain,  Capability, Maturity, Target, Cost
  Sales,   Pricing,    2,        4,      4.1
  Sales,   Orders,     4,        4,      9.3
  Service, Repairs,    3,        4,      6.0
`.trim()))

for (const { view, ready, missing } of overview(model))
  console.log(view, ready ? 'is ready' : missing[0].hint)
```

You do not change your data to fit CapViz. Any column or key is an attribute. CapViz knows names such as `Annual cost`, `to_be` or `Owner`, and connects them to the views that can use them. When it cannot know, you tell it. See [the model](docs/model.md) and the [JSON schema](schema/model-v1.json).

**Start from a template.** Nine complete models, with invented data: [retail bank](https://thomasrohde.github.io/CapViz/templates/retail-bank/), [insurer](https://thomasrohde.github.io/CapViz/templates/insurer/), [online retailer](https://thomasrohde.github.io/CapViz/templates/online-retailer/), [manufacturer](https://thomasrohde.github.io/CapViz/templates/manufacturer/), [telecom operator](https://thomasrohde.github.io/CapViz/templates/telecom-operator/), [electricity grid](https://thomasrohde.github.io/CapViz/templates/electricity-grid/), [city hospital](https://thomasrohde.github.io/CapViz/templates/city-hospital/), [university](https://thomasrohde.github.io/CapViz/templates/university/) and [small city](https://thomasrohde.github.io/CapViz/templates/small-city/).

**Play it.** [Nine short games](https://thomasrohde.github.io/CapViz/play/) turn the same bank into a decision. It is 02:00, and sign-in stops. [What do you restore first?](https://thomasrohde.github.io/CapViz/play/outage/)

## Examples

| Example | What it shows |
|---|---|
| [One HTML file](examples/one-file) | A page for your own rows, without an install |
| [React](examples/react) | A component, and a panel that changes the selected capability |
| [A dashboard](examples/dashboard) | Two linked views, findings that highlight, light and dark |
| [A report in Node](examples/node-report) | An SVG file for each view and a page with the findings, for a CI job |
| [Atlas](app) | The full app. It has no framework, and it uses only the public functions |

## Limits

- The views are at their best up to about 200 capabilities. For a larger model, [show the groups first](docs/library.md#large-models-depth-and-focus).
- The tests run in Chromium. Safari and Firefox are not in the tests.
- On a phone, most views are a small picture of the full view. You can zoom in, and the capability map [can fill the screen](docs/recipes.md#a-map-for-a-phone).
- Some views need data that you have to collect, such as the hours until a failure is felt. `overview` tells you which.
- The findings and the labels of the views are in English.
- CapViz draws. It does not store your model, and it has no users or permissions.

## Help and work on it

Does a view look wrong, or do you have a question that no view answers? [Tell us](https://github.com/ThomasRohde/CapViz/issues/new/choose). To change the code, read [how to contribute](CONTRIBUTING.md). For a security problem, read [the security page](SECURITY.md). The [changelog](CHANGELOG.md) has all versions.

The capability map has [its own layout engine](docs/engine.md), with a [workbench](https://thomasrohde.github.io/CapViz/workbench/), a command line and [a blind study](research/BLIND-REVIEW.md) of its layouts by AI reviewers.

## Licence

The code has the [MIT licence](LICENSE). The fonts have the [SIL Open Font License](fonts/LICENSE). All data in the sample models is invented.
