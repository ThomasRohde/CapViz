# The library

There are two ways to use CapViz in code. `mount` puts a live view in a page. `draw` makes a drawing as plain data, in a browser or in Node. Both take a [model](model.md) and the id of [a view](views.md). Other functions open files, make PowerPoint decks and simulate a failure.

- [Install](#install)
- [A live view](#a-live-view)
- [Your own marks](#your-own-marks)
- [A drawing](#a-drawing)
- [Which views are ready](#which-views-are-ready)
- [Large models](#large-models)
- [The atlas](#the-atlas)
- [Simulate a failure](#simulate-a-failure)
- [Choose the data of a view](#choose-the-data-of-a-view)
- [Colours and fonts](#colours-and-fonts)
- [Open a file](#open-a-file)
- [Pictures](#pictures)
- [PowerPoint](#powerpoint)
- [The element](#the-element)
- [React](#react)
- [Import paths and size](#import-paths-and-size)

## Install

```sh
npm install @trohde/capviz
```

pnpm, yarn and bun take the same package, for example with `pnpm add @trohde/capviz`. It has no dependencies, and it contains the TypeScript types. In Node, use version 22 or newer.

**Did you install version 1.0 or 1.1.0?** That package came from GitHub or from this site, and its name was `capviz`. Remove it with `npm uninstall capviz`, install the new one, and write `@trohde/capviz` in place of `capviz` in each import. All else is the same. The old addresses continue to work.

**Do you need a change that is not released yet?** `npm install github:ThomasRohde/CapViz` gets the newest code and builds it. That needs Git and about a minute, and it works with npm only.

**Without an install,** a page can import `https://thomasrohde.github.io/CapViz/lib/capviz.js`. That address always has the newest version. For a page that other people depend on, use [your own copy](recipes.md#your-own-copy-of-the-library).

## A live view

```js live wide
import { mount } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

const view = mount('#map', {
  model: bank,
  view: 'fog',
  params: { months: 6 },
  controls: true,
  fonts: 'atlas',
  onSelect: (id) => console.log(id),
})

// Select a capability from your code.
view.select('payment-processing')
```

The first argument is an element, or a selector such as `#map`. The view takes the width of that element.

`view.update({ view: 'iris' })` changes any option, and keeps all others. When the view or the model changes, each capability moves to its new place. Give a new object when the data changes: CapViz does not look for changes inside a model that it already has. `view.destroy()` empties the element.

| Option                | What it does                                                                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model`               | The model as data, or an atlas from `createAtlas`                                                                                                                                                 |
| `view`                | The id of a view, or [a view of your own](custom-views.md). The default is `map`                                                                                                                  |
| `params`              | The values of the parameters, for example the time of the shock wave                                                                                                                              |
| `encode`              | [Which attribute each channel shows](#choose-the-data-of-a-view)                                                                                                                                  |
| `bands`               | [Limits for red, amber and green](#limits-for-red-amber-and-green), for example `{ maturity: [2, 3.5] }`                                                                                          |
| `focus`               | The id of the capability to open. The view shows what is inside. `null` is the full model                                                                                                         |
| `detail`              | [How deep the view goes](#large-models): `auto`, `all` or the number of a level. The default is `auto`                                                                                            |
| `theme`, `fonts`      | [Colours and fonts](#colours-and-fonts)                                                                                                                                                           |
| `selected`            | The id of the selected capability, or `null`                                                                                                                                                      |
| `highlight`           | A list of ids. All other capabilities become pale. Use it with a finding                                                                                                                          |
| `highlightColor`      | A ring in this colour round each capability of `highlight`                                                                                                                                        |
| `rest`                | How much of the other capabilities stays with a `highlight`, from 0 to 1. The default is 0.16                                                                                                     |
| `controls`            | `true` shows form controls for the parameters                                                                                                                                                     |
| `tooltip`             | `all` adds each value and list of the capability, such as its owner. `false` shows none. Or give a function that returns a text or an element. CapViz never reads a text as HTML                  |
| `interactive`         | `false` gives a picture without a tooltip, a selection or keys                                                                                                                                    |
| `zoom`                | `false` switches off the zoom of the wheel, the keys and the double click. With `wheel`, the wheel zooms without the Ctrl key. Use that when the view fills the window                            |
| `alive`               | `false` stops the slow movement that some views have when nobody touches them, such as clouds and gears. This movement shows no data. CapViz also stops it when the computer asks for less motion |
| `path`                | `false` hides the line above a large model with the path and the levels                                                                                                                           |
| `motion`              | The time of a movement in milliseconds. 0 is no movement. CapViz also obeys the setting for less motion of the computer                                                                           |
| `fit`                 | `width` keeps the shape of the view. `box` also fills the height of the element, up to 3.5 times the width                                                                                        |
| `minWidth`            | An element that is narrower gets a picture of this width, made smaller. The default is 860. A small value keeps the text large, for example [on a phone](recipes.md#a-map-for-a-phone)            |
| `names`               | `full` shows full names where they fit, and short names where they do not. This is the default. `short` shows short names only, and `none` shows no names                                         |
| `minText`             | The size of the smallest name on the screen, in pixels. A name that has no room at this size is cut or left out                                                                                   |
| `over`                | [Your own marks](#your-own-marks) on top of the view                                                                                                                                              |
| `width`, `height`     | A fixed size for the drawing. Without them, the element gives the width and the view gives the shape                                                                                              |
| `frame`               | `poster` adds a title, the question, the guide and the source                                                                                                                                     |
| `title`               | Your own title for a poster, in place of the name of the view                                                                                                                                     |
| `legend`              | `false` removes the legend                                                                                                                                                                        |
| `onSelect`, `onHover` | Get the id, or `null`, after the reader selects or points                                                                                                                                         |
| `onFocus`             | Gets the id after the reader opens a capability, or `null` at the top                                                                                                                             |
| `onDetail`            | Gets the level after the reader asks for one level more or less, or `auto`                                                                                                                        |
| `onParams`            | Gets the parameters after the reader changes one                                                                                                                                                  |
| `onDraw`              | Gets the scene and the support after each drawing. The scene is `null` when the view needs more data                                                                                              |

`mount` gives you a handle:

| Member                              | What it does                                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `update(options)`                   | Changes options                                                                                                |
| `select(id)`                        | Selects a capability, or nothing with `null`. It does not call `onSelect`, because your code made this choice  |
| `open(id)`, `up()`                  | [Opens a capability](#large-models), and goes back to the one above it. `open(null)` shows the full model      |
| `reveal(id)`                        | Shows a capability of any level: it opens the correct part and selects the capability                          |
| `hint(id)`                          | Puts a thin ring round a capability, for example when the pointer is on it in your list                        |
| `zoomBy(factor, id)`, `zoomReset()` | Changes the zoom. The id is optional and gives the centre                                                      |
| `svg(options)`, `png(options)`      | [Pictures](#pictures) of the drawing                                                                           |
| `seek(part)`                        | Stops a movement between two views at a part of its time, from 0 to 1                                          |
| `destroy()`                         | Removes the view                                                                                               |
| `focus`                             | The id of the opened capability, or `null`                                                                     |
| `scene`, `atlas`                    | The last [drawing](#a-drawing), and the [atlas](#the-atlas) of what is visible. `atlas.full` is the full model |

**Keys.** The arrow keys go to the nearest capability. Enter selects it, and a second Enter opens it. Backspace goes back up. Escape removes the zoom or the selection. `+` and `-` change the zoom. With a mouse, hold Ctrl or Cmd and turn the wheel.

## Your own marks

`over` puts your marks on top of a view: a flag, a count or a warning. The function gets [the scene](#a-drawing) and returns a list of marks. They are part of the drawing, so an SVG or a PNG file has them too.

```js live wide
import { mount, outline, shapes } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

// The open points of an audit. The ids are in the model.
const audit = { 'payment-processing': 4, sanctions: 2, 'data-quality': 7 }

function flags(scene) {
  return Object.entries(audit).flatMap(([id, count]) => {
    const box = scene.places.get(id)
    if (!box) return []
    const x = box.x + box.width
    return [
      outline(scene, id, { fill: 'none', stroke: '#B3261E', 'stroke-width': 4 }),
      shapes.circle(x, box.y, 14, { fill: '#B3261E' }),
      shapes.h(
        'text',
        { x, y: box.y + 5, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: '#FFFFFF' },
        String(count),
      ),
    ]
  })
}

mount('#map', { model: bank, view: 'map', over: flags, fonts: 'atlas' })
```

- `scene.places` has the box of each capability. `outline(scene, id, attributes)` gives its shape, also when it is not a box. Try the view `territory` in the code. When the view does not show the capability, `outline` gives nothing.
- `shapes` has `rect`, `circle`, `path`, `line`, `g`, and `h` for any SVG element.
- Keep the same function from one `update` to the next. A new function draws the view again. In React, use `useCallback`.
- The marks do not get the pointer, so a selection and a tooltip continue to work below them.

## A drawing

```js live wide
import { draw, toSvg } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

const scene = draw(bank, 'territory', { width: 1000, height: 680, fonts: 'atlas' })
document.querySelector('#map').innerHTML = toSvg(scene)

// CapViz also writes what it sees in the data.
for (const finding of scene.findings) console.log(finding.text)
```

`draw` takes `width`, `height`, `frame`, `legend`, `encode`, `bands`, `params`, `focus`, `detail`, `theme`, `fonts`, `names`, `minText` and `over` from the table above. In Node, write the text to a file: `writeFileSync('territory.svg', toSvg(scene))`.

| In the scene       | What it is                                                                    |
| ------------------ | ----------------------------------------------------------------------------- |
| `findings`         | Sentences about the data. Each one has the ids of its capabilities in `nodes` |
| `places`           | The box of each capability in the picture                                     |
| `description`      | One text for a screen reader                                                  |
| `params`, `values` | The parameters that the view has for this model, and their values now         |
| `support`          | The attributes that the view uses                                             |
| `atlas`            | [The part and the level](#the-atlas) of the model that the drawing shows      |

The same input always gives the same drawing. When data is missing, `draw` stops with a [`MissingDataError`](model.md#problems-in-the-data).

## Which views are ready

```js
import { overview } from '@trohde/capviz'

for (const { view, ready, missing, coverage } of overview(model))
  console.log(
    view,
    ready,
    coverage,
    missing.map((m) => m.hint),
  )
```

`coverage` is the part of the capabilities that has all necessary values, from 0 to 1. `ready` says that the view has data. It does not say that CapViz understood your data, so [look at that one time](model.md#check-what-capviz-read) for each new source.

## Large models

Nobody reads 3,000 names at one time. So the model is always complete, and a view shows one level of one part of it. The picture is still about all of the model: the values, links and sets of the deeper levels are combined.

This invented bank has 3,073 capabilities in five levels, and its branches stop at L3, L4 or L5. Double-click a group to open it. Use the path above the map to go back:

```html live wide
<link rel="stylesheet" href="https://thomasrohde.github.io/CapViz/fonts/fonts.css" />
<div id="map"></div>

<script type="module">
  import { mount } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

  const file = await fetch('https://thomasrohde.github.io/CapViz/models/universal-bank.json')

  mount('#map', {
    model: await file.json(),
    view: 'map',
    fonts: 'atlas',
    onFocus: (id) => console.log('Opened: ' + id),
  })
</script>
```

You do not have to write code for this. `mount` does four things:

1. **It selects the level.** The view goes as deep as the names stay readable in this size. A larger element shows more. This is `detail: 'auto'`. A model with up to 200 capabilities keeps all its levels in most views.
2. **It opens a part.** A double click, or Enter two times, opens a capability. The view shows what is inside, again at the best level.
3. **It shows the path.** Above a model with more than 200 capabilities, a line tells where the reader is, which levels are visible and how many capabilities there are. The buttons + and − show one level more or less.
4. **It finds hidden names.** `reveal(id)` goes to any capability of the full model.

One view, the [deep map](views.md#deep-map), holds all levels on one sheet. More names come when the reader zooms in.

```js
const view = mount('#map', { model, view: 'territory', detail: 2 }) // the first two levels only

view.open('payments') // show what is inside
view.up() // and go back

// A search looks at all levels, also those that are not visible.
const [hit] = view.atlas.search('fraud')
if (hit) view.reveal(hit.id)
```

`draw` has the same options `focus` and `detail`. With `detail: 'all'`, a view draws each capability of the last level. The names are then very small, so use it for a poster or for a search in the text. Some views stop at a level that they can draw in a short time. The recipe [a model with 3,000 capabilities](recipes.md#a-model-with-3000-capabilities) has a search box.

**A map for the wall.** With `draw`, the view `map` fills a large page with all names in full, in the order of the model:

```js
const scene = draw(model, 'map', { width: 4494, height: 3179, frame: 'poster', fonts: 'atlas' }) // A0
```

This is the invented bank with 3,073 capabilities on 5 levels. Give the size of the paper with 96 pixels for each inch:

| Paper | Width and height | What the map shows | The smallest name |
| ----- | ---------------- | ------------------ | ----------------- |
| A0    | 4494 × 3179      | All 5 levels       | 7.4 points        |
| A1    | 3179 × 2245      | 4 levels           | 6.5 points        |
| A2    | 2245 × 1587      | 3 levels           | 9.5 points        |
| A3    | 1587 × 1123      | 3 levels           | 6.6 points        |

When a level is not on the page, a finding tells how large the page must be. `detail: 'all'` shows all levels on each page, with smaller names.

**How fast it is.** We measured the invented bank in Node.js 22, on a computer with 4 cores. CapViz read the model in less than 0.1 seconds. About 30 of the 42 views made their first drawing in less than 0.3 seconds, and all but one in less than 1 second. The slowest one, the outage, took about 2 seconds, because it first tries many failures and selects the worst one.

## The atlas

An atlas is a model that is ready to draw. `mount` and `draw` make one when you give them a model. Make it yourself, one time, when you draw many views or ask questions about the data: it keeps its layouts and results.

```js
import { createAtlas } from '@trohde/capviz'

const atlas = createAtlas(model)
const top = atlas.with({ level: 2 }) // the first two levels, with combined values
const part = atlas.with({ focus: 'payments' }) // only what is below one capability
```

| Member                                            | What it gives                                                                                                                                      |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `domains`, `groups`, `leaves`                     | The visible nodes of each kind. A leaf has no visible children                                                                                     |
| `find(id)`                                        | One visible node, with `name`, `parent`, `children`, `leaves`, `domain` and your `data`                                                            |
| `value('maturity', node)`                         | The value of an attribute. For a group, it combines the capabilities                                                                               |
| `number('maturity', node)`                        | The same, but only a number. A date becomes an age in months                                                                                       |
| `measures`, `sets`                                | Maps of your attributes and sets, by name                                                                                                          |
| `links`                                           | All links between leaves                                                                                                                           |
| `degree(node)`                                    | The number of links to and from a node: `{ in, out }`. For a group, the links inside it do not count                                               |
| `linksBetween('group')`, `linksBetween('domain')` | One entry for each pair with links: `{ from, to, count }`, with the highest count first                                                            |
| `path(node)`                                      | The nodes from the top down to this one                                                                                                            |
| `topLevel`                                        | What the `domains` are: `'domain'`, or `'part'` when nothing in the model is below them or when a capability is open. Use it in your own sentences |
| `root`                                            | The one capability above the domains, when [the model has a single root](model.md#start-with-names). It is not one of the nodes                    |
| `issues`                                          | [Small faults in the data](model.md#problems-in-the-data)                                                                                          |

For a large model:

| Member                      | What it gives                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `with({ focus, level })`    | A part of the model, or its first levels. The same options give the same atlas again                                         |
| `fit(limit)`                | The deepest level that has no more than `limit` capabilities                                                                 |
| `full`                      | The full model, with all levels                                                                                              |
| `levels`                    | How many capabilities you see with one level, with two levels, and so on: `[12, 90, 405, 1630, 2230]`                        |
| `total`                     | The number of capabilities at all levels                                                                                     |
| `size(node)`, `below(node)` | How many capabilities are inside a node, and how many of these are not visible                                               |
| `visible(id)`               | The visible node that stands for any capability of the full model                                                            |
| `search(text, max)`         | The capabilities with these words in their name, at all levels: `{ id, name, level, path, node }`. `node` is the visible one |

Each leaf has a `domain` and a `group`. When a capability is directly below its domain, CapViz makes a group for it, with the name of the domain. Then `group.implicit` is `true`. Look at it before you write both names, or you get "Customer, Customer".

The data of a value or a link is often at L2 or L3 only. A view knows this, and does not go deeper than its data.

A date in a set, such as the `start` of a programme, is a number in the atlas: the months since the year 0. So you can compare two dates and find the time between them. Your own text is in `data`:

```js
for (const item of atlas.sets.get('programmes').items) console.log(item.name, item.start, item.data.start) // Cloud move 24324 2027-01
```

## Simulate a failure

`simulate` stops one thing or more, and follows the failure from hour to hour until it ends.

```js live
import { createAtlas, mount, simulate } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

const atlas = createAtlas(bank)

// Sign-in stops for 8 hours. Somebody helps a loop to start after 4 hours.
const result = simulate(atlas, {
  fail: { id: 'iam', hours: 8 },
  coldStart: 4,
})
for (const finding of result.findings) console.log(finding.text)

// The capabilities that are down at hour 12.
mount('#map', {
  model: atlas,
  view: 'map',
  highlight: result.at(12).down,
  fonts: 'atlas',
})
```

- **A buffer.** The `delay` of a link is a buffer in hours. When the supplier is back in time, the customer does not feel it.
- **A restart.** After its suppliers work again, a capability needs its own restart time.
- **A loop.** Capabilities that wait for each other cannot start again. `deadlocks` tells which ones. With `coldStart`, somebody helps them after that number of hours.
- **A system.** `fail` can also name an item of a set, with the name of the set before it: `{ id: 'systems/payment-hub', hours: 8 }`.
- **A manual procedure.** `manual: [{ id: 'payment-processing', at: 6 }]` lets a capability work without its suppliers from hour 6.

| In the result                        | What it is                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `outages`                            | Each capability that stops: when, for how long and why                                           |
| `at(hour)`                           | The ids of all that is `down`, `restarting` or `breached` at that hour                           |
| `path(id)`                           | The way from the fault to one capability                                                         |
| `breaches`                           | The capabilities that are down longer than their tolerance                                       |
| `saved`                              | The capabilities that a buffer saves, with the closest call first                                |
| `deadlocks`                          | The loops that cannot start again without help                                                   |
| `peak`, `timeline`, `events`, `loss` | The worst hour, the number that is down at each hour, all that happens, and the sum of the hours |
| `findings`                           | Short sentences about the result, each with its `nodes`                                          |

The restart time and the tolerance come from the attributes with the roles [`restart` and `tolerance`](model.md#attributes). You can also give a number of hours, or the name of an attribute: `{ restart: 2, tolerance: 'rto' }`. Without a restart time, a capability starts at once. Without a tolerance, it has no limit.

`rank` lets each capability fail in turn, and puts the worst failure first. So it finds [the single points of failure](recipes.md#find-the-single-points-of-failure).

```js
import { rank } from '@trohde/capviz'

const [worst] = rank(atlas, { hours: 8, coldStart: 4 }) // { id, name, loss, others, breaches, peak, … }
const systems = rank(atlas, { of: 'systems', by: 'others' })
```

The simulation always uses all levels of the model, also when the atlas shows only some of them. For the invented bank with 3,073 capabilities, one run took about 10 ms, and `rank` 0.5 to 2 seconds. The [outage](views.md#outage) shows a simulation as a picture.

## Choose the data of a view

A view has channels, such as `size` or `color`. CapViz connects each channel to the attribute with the best role. To make your own choice, use `encode`. The key is the channel, and the value is the name of your attribute:

```js live
import { mount } from '@trohde/capviz'

const model = [
  {
    name: 'Shop',
    children: [
      { name: 'Buy goods', cost: 9, staff: 3 },
      { name: 'Fill shelves', cost: 4, staff: 11 },
      { name: 'Take payments', cost: 3, staff: 8 },
    ],
  },
  {
    name: 'Web',
    children: [
      { name: 'Show products', cost: 6, staff: 2 },
      { name: 'Send parcels', cost: 8, staff: 6 },
    ],
  },
]

// Remove the line with encode,
// and the land shows the cost.
mount('#map', {
  model,
  view: 'territory',
  encode: { size: 'staff' },
  fonts: 'atlas',
})
```

The page about [the views](views.md) lists the channels of each view. `false` turns off a channel that is not necessary.

CapViz adds up money and persons. If your attribute is another amount, such as orders in a year, say so in the model: `measures: { orders: { aggregate: 'sum' } }`. If not, a group shows the mean.

## Limits for red, amber and green

`bands` gives the limits for one drawing. The key is the attribute:

```js live
import { mount } from '@trohde/capviz'

const model = [
  {
    name: 'Shop',
    color: '#0A3D62',
    children: [
      { name: 'Buy goods', maturity: 1.5 },
      { name: 'Fill shelves', maturity: 3 },
      { name: 'Take payments', maturity: 4 },
    ],
  },
  {
    name: 'Web',
    color: '#7A3E9D',
    children: [
      { name: 'Show products', maturity: 3.5 },
      { name: 'Send parcels', maturity: 2 },
    ],
  },
]

// Below 2 is red, below 3.5 is amber.
mount('#map', {
  model,
  view: 'map',
  bands: { maturity: [2, 3.5] },
  fonts: 'atlas',
})
```

- The legend shows each band with its limits and its number of capabilities.
- `{ maturity: { limits: [2, 3.5], high: 'bad' } }` turns the direction: then a high value is red.
- To keep the limits with the data, or for your own names and colours, write [`bands` in the model](model.md#attributes).
- When a view shows a group, the tooltip and a finding also count the red ones inside it.

Red, amber and green have a different lightness, so a reader who does not see red and green can tell them apart. CapViz makes a colour of yours a little lighter or darker when a name on it is not easy to read.

## Colours and fonts

`theme` is `light`, `dark` or `print`, or the parts that you want to change:

```js live wide
import { mount } from '@trohde/capviz'
import hospital from '@trohde/capviz/models/city-hospital.json' with { type: 'json' }

const theme = {
  base: 'dark',
  ground: '#1B1030',
  domains: ['#FF8FA3', '#FFD166', '#06D6A0', '#4CC9F0', '#B8A1FF', '#F78C6B', '#9BE564', '#E0AAFF'],
}

mount('#map', { model: hospital, view: 'wordmap', theme, fonts: 'atlas' })
```

CapViz mixes the other tones from these colours, and it selects dark or light text for each shape.

| Part                        | What it colours                                                                                            |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `ground`, `surface`, `line` | The area behind the view, the boxes on it, and thin lines                                                  |
| `ink`, `quiet`              | Text                                                                                                       |
| `domains`, `members`        | The domains, and the members of a set such as the owners. A list of colours                                |
| `scale`, `heat`             | A value from low to high, and money from low to high. A list of colours                                    |
| `grades`                    | The bands of a measure from bad to good: dark red, red, orange, amber, yellow and green. A list of colours |
| `accent`, `alert`           | Something to look at first, and a problem                                                                  |

In some views the ground is a part of the picture, such as a night sky. [Your brand colours](recipes.md#your-brand-colours) shows how to change it.

`fonts: 'atlas'` uses Barlow Semi Condensed and DM Sans. They show more text in a small space. The files are in the package. Load them one time, with a tool such as Vite that reads CSS:

```js
import '@trohde/capviz/fonts.css'
```

Without such a tool, use `<link rel="stylesheet" href="…/fonts/fonts.css">`.

`system` is the default and uses Arial or Helvetica. For your own font, give a family and a function that measures text. In a browser, a canvas can measure:

```js
const pen = document.createElement('canvas').getContext('2d')
const face = {
  family: 'Inter, sans-serif',
  width(text, size, weight) {
    pen.font = `${weight} ${size}px Inter, sans-serif`
    return pen.measureText(text).width
  },
}
await document.fonts.load('600 16px Inter')
mount('#map', { model, fonts: { label: face, body: face } })
```

## Open a file

```html live
<input type="file" id="file" aria-label="Your file" style="margin: 16px" />
<p id="note" style="margin: 0 16px">Excel, ArchiMate, CSV or JSON</p>
<div id="map"></div>

<script type="module">
  import { mount, openFile } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

  // A small model, until you choose a file.
  const model = [{ name: 'Shop', children: [{ name: 'Buy goods' }, { name: 'Take payments' }] }]
  const view = mount('#map', { model, view: 'map' })
  const note = document.querySelector('#note')

  document.querySelector('#file').addEventListener('change', async (e) => {
    try {
      const { model, kind, sheet } = await openFile(e.target.files[0])
      view.update({ model })
      note.textContent = sheet ? 'This is the sheet ' + sheet : 'This is a file of the kind ' + kind
    } catch (error) {
      note.textContent = error.message
    }
  })
</script>
```

`openFile` looks at the content, and not at the name of the file. The work is in the page, and no data leaves it. The result has:

| Member            | What it is                                                                     |
| ----------------- | ------------------------------------------------------------------------------ |
| `model`           | [The model](model.md)                                                          |
| `kind`            | `workbook`, `archimate`, `json` or `table`                                     |
| `sheet`, `sheets` | For a workbook: the name of the sheet that CapViz read, and all visible sheets |

To read a different sheet, use `fromWorkbook(sheets, { sheet: 'Name' })`. The second argument of `openFile` is optional. It takes a `name` for the model, `sheet`, and [the names of your columns](model.md#your-own-column-names). [Excel](model.md#an-excel-workbook) and [ArchiMate](model.md#an-archimate-file) tell what CapViz reads. [Error messages](model.md#error-messages) tells what to do when a file does not open.

## Pictures

`view.svg()` gives the drawing as text, and `view.png({ scale: 2 })` gives a `Blob`. Both work in the page, and no data leaves it. [A picture for your slides](recipes.md#a-picture-for-your-slides) has a complete button. For Word, Visio or a drawing tool that knows only a part of SVG, use `await toPlainSvg(view.scene)`.

**With `fonts: 'atlas'`, a file needs the fonts inside it.** A PNG takes them from your page, when the style sheet with the fonts is on your own site. An SVG does not have them. Without them, it shows Arial, which is wider, and names go past their boxes.

To put the fonts in a file, first copy them to the folder that your server gives out as it is. In Vite and Next.js, that is `public`:

```sh
cp -r node_modules/@trohde/capviz/fonts public/fonts
```

Then `embedFonts` reads them and gives the CSS for the file:

```js
import { embedFonts } from '@trohde/capviz'

const css = await embedFonts('/fonts/fonts.css')
const svg = view.svg({ css })
```

With a wrong address, `embedFonts` stops with an error that has the address. In Vite, do not import the address with `@trohde/capviz/fonts.css?url`. That works in a build, but in development it gives a script and not the CSS.

## PowerPoint

`toDeck` makes a deck from a model: a first slide, and one slide for each view that has its data. `toPptx` makes a file from the drawings that you give.

```js
import { draw, slideSize, toDeck, toPptx } from '@trohde/capviz'

const deck = await toDeck(model) // a Blob with all views
const short = await toDeck(model, { views: ['map', 'iris', 'territory'] })

const scene = draw(model, 'iris', { ...slideSize })
const slide = await toPptx([{ scene, title: 'Where we are weak', source: 'Survey, November' }])
```

Each slide has a title, the picture with a description, the findings as text, the source and speaker notes. You can change all texts in PowerPoint, and put your own theme on the file.

| Option of `toDeck`  | What it does                                                                                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `views`             | The views in their order. The default is each view that has all its data                                                                                                                                         |
| `cover`             | The texts of the first slide that you want to change, such as `{ title: 'Our bank' }`, or `false` for no first slide                                                                                             |
| `title`, `findings` | Your own words for a slide. Each one is a function that gets a view. It returns a headline in place of the question, or a list of sentences in place of the findings. Without a result, the slide stays as it is |
| `parts`             | One more slide for each domain. The default is yes for a model that one map cannot show with readable names                                                                                                      |
| `picture`           | `svg` gives a sharp picture. `shapes` gives shapes and texts that you can edit                                                                                                                                   |
| `theme`             | `light`, `dark`, or [your own](#colours-and-fonts)                                                                                                                                                               |
| `draw`              | A function that gets a view and returns options for it, such as its `params`                                                                                                                                     |
| `onProgress`        | Gets the steps that are ready, all steps and the title. Each slide has two steps                                                                                                                                 |

**A large model.** Each view shows the deepest level that a person can read on a slide. After the map comes one slide for each domain. Select a domain on the map in a slide show, and PowerPoint goes to its slide.

**In Node.** `toDeckBytes`, `toPptxBytes` and `toWorkbookBytes` give the bytes in place of a `Blob`. Node cannot make a PNG, so the slides have shapes. For pictures, give a function that makes the PNG, for example with the package `sharp`:

```js
import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { toDeckBytes } from '@trohde/capviz'

const png = (svg, width) => sharp(Buffer.from(svg)).resize(width).png().toBuffer()
await writeFile('capabilities.pptx', await toDeckBytes(model, { png }))
```

## The element

`defineCapView()` registers `<cap-view>`, for a page without a framework.

```html live wide
<cap-view
  src="https://thomasrohde.github.io/CapViz/models/retail-bank.json"
  view="sealevel"
  param-level="40"
  controls
></cap-view>

<script type="module">
  import { defineCapView } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'
  defineCapView()
</script>
```

The attributes are `src`, `view`, `theme`, `fonts`, `fit`, `selected`, `controls`, `bands` and `param-…`. The value of `bands` is JSON, such as `bands='{"maturity": [2, 3.5]}'`. The file at `src` is a model as JSON. To give data from a script, set the properties `model` and `options`. The element sends the events `capselect` and `caphover` with the id in `event.detail`, and `caperror` when it cannot read the model or the bands.

## React

```tsx
import { useEffect, useRef } from 'react'
import { mount } from '@trohde/capviz'
import type { MountOptions, Mounted } from '@trohde/capviz'

export function CapView({ className, ...options }: MountOptions & { className?: string }) {
  const element = useRef<HTMLDivElement>(null)
  const view = useRef<Mounted | null>(null)

  useEffect(() => {
    view.current = mount(element.current!, options)
    return () => {
      view.current?.destroy()
      view.current = null
    }
    // The next effect sends all later changes.
  }, [])

  useEffect(() => {
    view.current?.update(options)
  }, Object.values(options))

  return <div ref={element} className={className} />
}
```

Keep the same set of props from one render to the next, because React needs a list of the same length. Keep the model in a state or in `useMemo`, so that it is the same object until the data changes. CapViz draws again only when an option is different. There are also components for [Vue and Svelte](recipes.md#react-vue-and-svelte).

## Import paths and size

| Path                                                                               | What it has                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@trohde/capviz`                                                                   | Everything on this page, and the layout engine                                                                                                                                                                                                                                                                                      |
| `@trohde/capviz/base`                                                              | The same without the list of views, and without the files of Excel, ArchiMate and PowerPoint. For [a page with one or two views](#only-the-views-that-you-use)                                                                                                                                                                      |
| `@trohde/capviz/views/iris`                                                        | One view, with its id as the name. The [page about the views](views.md) has all ids                                                                                                                                                                                                                                                 |
| `@trohde/capviz/engine`                                                            | The [layout engine](api.md) alone, without types of the browser                                                                                                                                                                                                                                                                     |
| `@trohde/capviz/fonts.css`                                                         | The two fonts                                                                                                                                                                                                                                                                                                                       |
| `@trohde/capviz/schema.json`                                                       | The JSON schema of a model                                                                                                                                                                                                                                                                                                          |
| `@trohde/capviz/models/retail-bank.json`                                           | A sample. Also `insurer.json`, `online-retailer.json`, `manufacturer.json`, `telecom-operator.json`, `electricity-grid.json`, `city-hospital.json`, `university.json`, `small-city.json` and `airline.tsv`. The large `universal-bank.json` is only [on this site](https://thomasrohde.github.io/CapViz/models/universal-bank.json) |
| `@trohde/capviz/render`, `@trohde/capviz/evaluation`, `@trohde/capviz/experiments` | [Tools for the layout engine](api.md)                                                                                                                                                                                                                                                                                               |

CapViz is a set of ES modules without dependencies. What a reader of your page loads depends on how you use it. These are the sizes after gzip:

|                                     | In your own bundle | From the address on this site      |
| ----------------------------------- | ------------------ | ---------------------------------- |
| `@trohde/capviz`, with all 42 views | about 320 KB       | 155 files, about 570 KB            |
| `@trohde/capviz/base` with one view | 35 to 50 KB        | 31 to 46 files, about 90 to 120 KB |

A tool such as Vite or esbuild makes the bundle. Without one, each file asks for the next ones, so a slow connection waits longer.

The two fonts are up to 128 KB more, and only when you use them. The code for Excel, ArchiMate and PowerPoint is about 40 KB more. It loads when you call one of its functions for the first time, if your tool can split code. Vite does this without a setting.

### Only the views that you use

With `view: 'iris'`, CapViz must know all views, because the text can change at any time. Does your page show only one or two views? Then import these, and give the view itself in place of its id:

```js
import { mount } from '@trohde/capviz/base'
import { iris } from '@trohde/capviz/views/iris'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

mount('#map', { model: bank, view: iris })
```

`draw`, `mount`, `toSvg`, the themes, the simulation and all else on this page work in the same way. Only `views`, `viewOf`, `overview`, the element `<cap-view>` and the files of Excel, ArchiMate and PowerPoint are in `@trohde/capviz` alone.
