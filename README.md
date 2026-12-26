# CapViz

<p align="center">
  <a href="https://thomasrohde.github.io/CapViz/">
    <picture>
      <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ThomasRohde/CapViz/main/docs/images/hero-dark-still.webp">
      <source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/ThomasRohde/CapViz/main/docs/images/hero-light-still.webp">
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ThomasRohde/CapViz/main/docs/images/hero-dark.webp">
      <img alt="The same 87 capabilities of an invented bank move from a plain map to a territory map, an iceberg, a shock wave and an autumn tree. Each picture answers a question, such as: Where does the money go?" src="https://raw.githubusercontent.com/ThomasRohde/CapViz/main/docs/images/hero-light.webp" width="100%">
    </picture>
  </a>
</p>

A capability map shows what an organisation does. CapViz is a TypeScript library that draws one capability model in 49 ways, and each view answers one question: where the money goes, what stops when a system fails, what we can let go.

**[Open the app](https://thomasrohde.github.io/CapViz/atlas/)** · [Website](https://thomasrohde.github.io/CapViz/) · [Views](https://thomasrohde.github.io/CapViz/views/) · [Docs](https://thomasrohde.github.io/CapViz/docs/) · [Templates](https://thomasrohde.github.io/CapViz/templates/) · [Examples](#examples)

```sh
npm install @trohde/capviz
```

```js
import { mount } from '@trohde/capviz'
import model from '@trohde/capviz/models/retail-bank.json'

const view = mount('#map', { model, view: 'territory', onSelect: (id) => console.log(id) })

// Later: each capability moves to its new place.
view.update({ view: 'iceberg' })
```

pnpm, yarn and bun take the same package. It has no dependencies, and it contains the TypeScript types. In Node, use version 22 or newer. [More about the install](https://thomasrohde.github.io/CapViz/docs/library/#install)

## Try it without an install

**No code.** Open [Atlas](https://thomasrohde.github.io/CapViz/atlas/), and drop an Excel workbook or an ArchiMate file on the page. You can also paste rows. There is no sign-up, and your data stays in the browser.

**One HTML file.** Save this as `map.html`, and open it in a browser:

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

<p><img alt="The result is a map with two countries, Sales and Service. Orders is the largest area, because it has the highest cost." src="https://raw.githubusercontent.com/ThomasRohde/CapViz/main/docs/images/first-map.webp" width="560"></p>

## Let your AI assistant do the work

CapViz has a command line that is made for assistants, such as Claude Code, Codex and GitHub Copilot. In the folder of your project, teach your assistant one time:

```sh
npx -y @trohde/capviz@latest skill install
```

Then ask in your own words: "What happens if payments stop for eight hours?" Your assistant runs the program, and answers with your numbers:

```text
$ capviz simulate retail-bank.xlsx --fail payment-processing --hours 8

- If Payment processing stops for 8 hours, 10 other capabilities stop too.
- 4 capabilities are down longer than their tolerance. The first one is Payment processing, after 4 hours.
- The repair is ready after 8 hours. All capabilities work again after 14 hours.
…
- Buffers save 13 capabilities. The closest call is Liquidity risk, with 1 hour left.

$ capviz draw retail-bank.xlsx --view outage --set capability=payment-processing --set hours=8 --out outage.html
```

The last line makes a live page that you can open and send. With `--out outage.pptx`, you get a slide. When you ask for "a picture for the board", the skill makes your assistant ask first what the board must decide. [See three talks](https://thomasrohde.github.io/CapViz/#ask), or [read the guide](https://thomasrohde.github.io/CapViz/docs/cli/).

The program runs on your computer and sends no data. Your assistant reads what it prints. It works without an assistant too, in a terminal or in a CI job. No Node.js? [Get the program for Windows, Mac or Linux](https://thomasrohde.github.io/CapViz/docs/cli/#a-program-without-node).

## One model, 49 views

![All 49 views of the same invented bank](https://raw.githubusercontent.com/ThomasRohde/CapViz/main/docs/images/all-views.webp)

| About | Views |
|---|---|
| **What we do and who does it** | [Capability map](https://thomasrohde.github.io/CapViz/views/map/) · [Deep map](https://thomasrohde.github.io/CapViz/views/deep/) · [Word map](https://thomasrohde.github.io/CapViz/views/wordmap/) · [Periodic table](https://thomasrohde.github.io/CapViz/views/periodic/) · [Patchwork](https://thomasrohde.github.io/CapViz/views/patchwork/) · [Constellations](https://thomasrohde.github.io/CapViz/views/constellations/) · [Spectrum](https://thomasrohde.github.io/CapViz/views/spectrum/) · [Tenants](https://thomasrohde.github.io/CapViz/views/tenants/) · [Jugglers](https://thomasrohde.github.io/CapViz/views/jugglers/) |
| **How good we are** | [Iris](https://thomasrohde.github.io/CapViz/views/iris/) · [Behind the mean](https://thomasrohde.github.io/CapViz/views/spread/) · [Garden](https://thomasrohde.github.io/CapViz/views/garden/) · [Fog](https://thomasrohde.github.io/CapViz/views/fog/) · [Snakes and ladders](https://thomasrohde.github.io/CapViz/views/ladders/) · [Circuit board](https://thomasrohde.github.io/CapViz/views/circuit/) · [Stadium](https://thomasrohde.github.io/CapViz/views/stadium/) · [Jigsaw](https://thomasrohde.github.io/CapViz/views/jigsaw/) |
| **Money and strategy** | [Territory map](https://thomasrohde.github.io/CapViz/views/territory/) · [Relief](https://thomasrohde.github.io/CapViz/views/relief/) · [Mobile](https://thomasrohde.github.io/CapViz/views/mobile/) · [Sea level](https://thomasrohde.github.io/CapViz/views/sealevel/) · [Receipt](https://thomasrohde.github.io/CapViz/views/receipt/) · [Fortress](https://thomasrohde.github.io/CapViz/views/fortress/) · [Orchard](https://thomasrohde.github.io/CapViz/views/orchard/) · [Autumn](https://thomasrohde.github.io/CapViz/views/autumn/) · [Balance](https://thomasrohde.github.io/CapViz/views/balance/) · [Weakest link](https://thomasrohde.github.io/CapViz/views/chains/) |
| **What depends on what** | [Transit map](https://thomasrohde.github.io/CapViz/views/transit/) · [Contact map](https://thomasrohde.github.io/CapViz/views/contact/) · [Shock wave](https://thomasrohde.github.io/CapViz/views/shockwave/) · [Outage](https://thomasrohde.github.io/CapViz/views/outage/) · [Bedrock](https://thomasrohde.github.io/CapViz/views/bedrock/) · [Compass](https://thomasrohde.github.io/CapViz/views/compass/) · [Iceberg](https://thomasrohde.github.io/CapViz/views/iceberg/) · [Clockwork](https://thomasrohde.github.io/CapViz/views/clockwork/) · [Cell division](https://thomasrohde.github.io/CapViz/views/division/) · [Pinball](https://thomasrohde.github.io/CapViz/views/pinball/) · [Goods yard](https://thomasrohde.github.io/CapViz/views/freight/) |
| **Time and change** | [Pulse](https://thomasrohde.github.io/CapViz/views/pulse/) · [Score](https://thomasrohde.github.io/CapViz/views/score/) · [Loom](https://thomasrohde.github.io/CapViz/views/loom/) · [Redline](https://thomasrohde.github.io/CapViz/views/redline/) · [Zipper](https://thomasrohde.github.io/CapViz/views/zipper/) · [Eyes in the dark](https://thomasrohde.github.io/CapViz/views/eyes/) · [Forecast](https://thomasrohde.github.io/CapViz/views/forecast/) · [Arrivals](https://thomasrohde.github.io/CapViz/views/arrivals/) · [Round table](https://thomasrohde.github.io/CapViz/views/table/) · [Ascent](https://thomasrohde.github.io/CapViz/views/ascent/) · [Regatta](https://thomasrohde.github.io/CapViz/views/regatta/) |

[The guide to the views](https://thomasrohde.github.io/CapViz/views/) has the question of each view and the data that it needs.

## What you can do

| You want to | Use |
|---|---|
| Show a model in a page, with a tooltip, a selection, zoom and keys | [`mount`](https://thomasrohde.github.io/CapViz/docs/library/#a-live-view), or the element [`<cap-view>`](https://thomasrohde.github.io/CapViz/docs/library/#the-element) |
| Make an SVG file in Node or in a CI job | [`draw` and `toSvg`](https://thomasrohde.github.io/CapViz/docs/library/#a-drawing) |
| Read an Excel workbook, an ArchiMate file, CSV or pasted rows | [`openFile`](https://thomasrohde.github.io/CapViz/docs/library/#open-a-file) |
| Answer a question in plain words, with one true sentence, the picture and the rows behind it | [Atlas](https://thomasrohde.github.io/CapViz/docs/atlas/#questions-and-answers), [`capviz answer`](https://thomasrohde.github.io/CapViz/docs/cli/#ask-a-question) or `@trohde/capviz/answers` |
| Make a deck that answers one question, on the template of your company | [`planDeck` and `deckBytes`](https://thomasrohde.github.io/CapViz/docs/recipes/#from-excel-to-a-powerpoint-deck), or [`capviz deck`](https://thomasrohde.github.io/CapViz/docs/cli/#make-a-deck) |
| Make a PowerPoint deck, with shapes that you can edit | [`toDeck`](https://thomasrohde.github.io/CapViz/docs/library/#powerpoint) |
| Follow a failure from hour to hour, and find the single points of failure | [`simulate` and `rank`](https://thomasrohde.github.io/CapViz/docs/library/#simulate-a-failure) |
| Show 3,000 capabilities in five levels | [Levels, a focus and a zoom that opens a group](https://thomasrohde.github.io/CapViz/docs/library/#large-models) |
| Get sentences about the data, such as "19 of 87 capabilities take 51% of the money" | [The findings of each drawing](https://thomasrohde.github.io/CapViz/docs/library/#a-drawing) |
| Know which views your data can fill | [`overview`](https://thomasrohde.github.io/CapViz/docs/library/#which-views-are-ready) |
| Ask questions, draw and convert from a terminal, without code | [`npx -y @trohde/capviz@latest`](https://thomasrohde.github.io/CapViz/docs/cli/), or [a program that needs no Node.js](https://thomasrohde.github.io/CapViz/docs/cli/#a-program-without-node) |
| Let your AI assistant work with your model, and ask you what the picture must say | [The skills for Claude Code, Codex, Copilot and others](https://thomasrohde.github.io/CapViz/docs/cli/#give-it-to-your-ai-assistant) |
| Answer a question that no view answers | [`defineView`](https://thomasrohde.github.io/CapViz/docs/custom-views/) |

This program in Node makes a deck from a workbook, and tells what a failure does:

```js
import { readFile, writeFile } from 'node:fs/promises'
import { fromWorkbook, simulate, toDeckBytes } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

const model = await fromWorkbook(await readFile('capabilities.xlsx'))
await writeFile('capabilities.pptx', await toDeckBytes(model))

const result = simulate(bank, { fail: { id: 'payment-processing', hours: 8 } })
for (const finding of result.findings) console.log(finding.text)
```

## Your data

You do not change your data to fit CapViz. Any column or key is an attribute. CapViz knows names such as `Annual cost`, `to_be` or `Owner`, and connects them to the views that can use them. When it cannot know, you tell it. [The model](https://thomasrohde.github.io/CapViz/docs/model/) explains this, and there is a [JSON schema](https://github.com/ThomasRohde/CapViz/blob/main/schema/model-v1.json).

Names are sufficient to start: they open five views. A sheet with [19 rows and 11 columns](https://github.com/ThomasRohde/CapViz/blob/main/models/airline.tsv) opens 39. You can also start from one of [nine templates](https://thomasrohde.github.io/CapViz/templates/), from a bank to a small city.

## What you can expect

- **The same input gives the same picture.** So you can compare two versions in a test or in Git.
- **You can follow one capability.** When the view changes, each capability moves from its old place to its new one.
- **No dependencies, no server, no data sent.** A page with one view loads about 40 KB, and all 49 views are about 450 KB ([measured after gzip](https://thomasrohde.github.io/CapViz/docs/library/#import-paths-and-size)). The code for Excel, ArchiMate and PowerPoint loads only when you use it.
- **A keyboard is sufficient.** The arrow keys go from one capability to the next, and a screen reader gets the values.
- **Tested in Chromium, Firefox and Safari**, for each change.

## Limits

- Some views need data that you have to collect, such as the hours until a failure is felt. `overview` tells you which.
- On a phone, most views are a small picture of the full view. You can zoom in, and the capability map [can fill the screen](https://thomasrohde.github.io/CapViz/docs/recipes/#a-map-for-a-phone).
- The findings and the labels of the views are in English.
- CapViz draws. It does not store your model, and it has no users or permissions.

## Examples

| Example | What it shows |
|---|---|
| [One HTML file](https://github.com/ThomasRohde/CapViz/tree/main/examples/one-file) | A page for your own rows, without an install |
| [React](https://github.com/ThomasRohde/CapViz/tree/main/examples/react) | A component, and a panel that changes the selected capability |
| [A dashboard](https://github.com/ThomasRohde/CapViz/tree/main/examples/dashboard) | Two linked views, findings that highlight, light and dark |
| [A report in Node](https://github.com/ThomasRohde/CapViz/tree/main/examples/node-report) | An SVG file for each view and a page with the findings, for a CI job |
| [Atlas](https://github.com/ThomasRohde/CapViz/tree/main/app) | The full app. It has no framework, and it uses only the public functions |

[The recipes](https://thomasrohde.github.io/CapViz/docs/recipes/) have shorter ones: your brand colours, a poster, Vue and Svelte, SharePoint.

**Hear it and play it.** In Atlas, select **Listen**, and a voice explains the view. [Nine short games](https://thomasrohde.github.io/CapViz/play/) turn the invented bank into a decision. It is 02:00, and sign-in stops. [What do you restore first?](https://thomasrohde.github.io/CapViz/play/outage/)

## Help and work on it

Does a view look wrong, or do you have a question that no view answers? [Tell us](https://github.com/ThomasRohde/CapViz/issues/new/choose). To change the code, read [how to contribute](https://github.com/ThomasRohde/CapViz/blob/main/CONTRIBUTING.md). For a security problem, read [the security page](https://github.com/ThomasRohde/CapViz/blob/main/SECURITY.md). The [changelog](https://github.com/ThomasRohde/CapViz/blob/main/CHANGELOG.md) has all versions.

The capability map has [its own layout engine](https://thomasrohde.github.io/CapViz/docs/engine/), with a [workbench](https://thomasrohde.github.io/CapViz/workbench/), a command line and [a blind study](https://github.com/ThomasRohde/CapViz/blob/main/research/BLIND-REVIEW.md) of its layouts by AI reviewers.

## Licence

The code has the [MIT licence](https://github.com/ThomasRohde/CapViz/blob/main/LICENSE). The fonts have the [SIL Open Font License](https://github.com/ThomasRohde/CapViz/blob/main/fonts/LICENSE). All data in the sample models is invented.
