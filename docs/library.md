# The library

There are two ways to use CapViz in code. `mount` puts a live view in a page. `draw` makes a drawing as plain data, in a browser or in Node. Both take a [model](model.md) and the id of [a view](views.md).

- [A live view](#a-live-view)
- [A drawing](#a-drawing)
- [Which views are ready](#which-views-are-ready)
- [Choose the data of a view](#choose-the-data-of-a-view)
- [Colours and fonts](#colours-and-fonts)
- [Files](#files)
- [The element](#the-element)
- [React](#react)
- [Large models, depth and focus](#large-models-depth-and-focus)
- [Import paths](#import-paths)

Install CapViz from GitHub. It is not on npm yet. You need Git, and Node.js 22 or newer.

```sh
npm install github:ThomasRohde/CapViz#v1.0.0
```

## A live view

```js live wide
import { mount } from 'capviz'
import bank from 'capviz/models/retail-bank.json' with { type: 'json' }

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

| Option | What it does |
|---|---|
| `model` | The model as data, or an atlas from `createAtlas` |
| `view` | The id of a view, or [a view of your own](custom-views.md). The default is `map` |
| `params` | The values of the parameters, for example the time of the shock wave |
| `encode` | [Which attribute each channel shows](#choose-the-data-of-a-view) |
| `theme`, `fonts` | [Colours and fonts](#colours-and-fonts) |
| `selected` | The id of the selected capability, or `null` |
| `highlight` | A list of ids. All other capabilities become pale. Use it with a finding |
| `controls` | `true` shows form controls for the parameters |
| `tooltip` | `false`, or a function that gives a text or an element. CapViz never reads a text as HTML |
| `interactive` | `false` gives a picture without a tooltip, a selection or keys |
| `motion` | The time of a movement in milliseconds. 0 is no movement. CapViz also obeys the setting for less motion of the computer |
| `fit` | `width` keeps the shape of the view. `box` also fills the height of the element |
| `minWidth` | An element that is narrower gets a picture of this width, made smaller. The default is 860. A small value keeps the text large |
| `width`, `height` | A fixed size for the drawing. Without them, the element gives the width and the view gives the shape |
| `frame` | `poster` adds a title, the question, the guide and the source |
| `legend` | `false` removes the legend |
| `onSelect`, `onHover` | Get the id, or `null` |
| `onParams` | Gets the parameters after the reader changes one |
| `onDraw` | Gets the scene and the support after each drawing. The scene is `null` when the view needs more data |

`mount` gives you a handle:

| Member | What it does |
|---|---|
| `update(options)` | Changes options |
| `select(id)` | Selects a capability, or nothing with `null` |
| `hint(id)` | Puts a thin ring round a capability, for example when the pointer is on it in your list |
| `zoomBy(factor, id)`, `zoomReset()` | Changes the zoom. The id is optional and gives the centre |
| `svg(options)`, `png(options)` | [Files](#files) of the drawing |
| `seek(part)` | Stops a movement between two views at a part of its time, from 0 to 1 |
| `destroy()` | Removes the view |
| `scene`, `atlas` | The last [drawing](#a-drawing), and the [atlas](#large-models-depth-and-focus) with the data |

**Keys.** The arrow keys go to the nearest capability. Enter selects it. Escape goes back. `+` and `-` change the zoom. With a mouse, hold Ctrl or Cmd and turn the wheel.

## A drawing

```js live wide
import { draw, toSvg } from 'capviz'
import bank from 'capviz/models/retail-bank.json' with { type: 'json' }

const scene = draw(bank, 'territory', { width: 1000, height: 680, fonts: 'atlas' })
document.querySelector('#map').innerHTML = toSvg(scene)

// CapViz also writes what it sees in the data.
for (const finding of scene.findings) console.log(finding.text)
```

`draw` takes `width`, `height`, `frame`, `legend`, `encode`, `params`, `theme` and `fonts` from the table above. In Node, write the text to a file: `writeFileSync('territory.svg', toSvg(scene))`.

| In the scene | What it is |
|---|---|
| `findings` | Sentences about the data. Each one has the ids of its capabilities in `nodes` |
| `places` | The box of each capability in the picture |
| `description` | One text for a screen reader |
| `params`, `values` | The parameters that the view has for this model, and their values now |
| `support` | The attributes that the view uses |

The same input always gives the same drawing. When data is missing, `draw` stops with a [`MissingDataError`](model.md#problems-in-the-data).

## Which views are ready

```js
import { overview } from 'capviz'

for (const { view, ready, missing, coverage } of overview(model))
  console.log(view, ready, coverage, missing.map((m) => m.hint))
```

`coverage` is the part of the capabilities that has all necessary values, from 0 to 1.

## Choose the data of a view

A view has channels, such as `size` or `color`. CapViz connects each channel to the attribute with the best role. To make your own choice, use `encode`. The key is the channel, and the value is the name of your attribute:

```js live
import { mount } from 'capviz'

const model = [
  { name: 'Shop', children: [
    { name: 'Buy goods', cost: 9, staff: 3 },
    { name: 'Fill shelves', cost: 4, staff: 11 },
    { name: 'Take payments', cost: 3, staff: 8 },
  ] },
  { name: 'Web', children: [
    { name: 'Show products', cost: 6, staff: 2 },
    { name: 'Send parcels', cost: 8, staff: 6 },
  ] },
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

## Colours and fonts

`theme` is `light`, `dark` or `print`, or the parts that you want to change:

```js live wide
import { mount } from 'capviz'
import hospital from 'capviz/models/city-hospital.json' with { type: 'json' }

const theme = {
  base: 'dark',
  ground: '#1B1030',
  domains: ['#FF8FA3', '#FFD166', '#06D6A0', '#4CC9F0', '#B8A1FF', '#F78C6B', '#9BE564', '#E0AAFF'],
}

mount('#map', { model: hospital, view: 'wordmap', theme, fonts: 'atlas' })
```

CapViz mixes the other tones from these colours, and it selects dark or light text for each shape.

| Part | What it colours |
|---|---|
| `ground`, `surface`, `line` | The area behind the view, the boxes on it, and thin lines |
| `ink`, `quiet` | Text |
| `domains`, `members` | The domains, and the members of a set such as the owners. A list of colours |
| `scale`, `heat` | A value from low to high, and money from low to high. A list of colours |
| `accent`, `alert` | Something to look at first, and a problem |

Some views have a ground of their own, such as the sea round the territory map. [Your brand colours](recipes.md#your-brand-colours) shows how to change it.

`fonts: 'atlas'` uses Barlow Semi Condensed and DM Sans. They show more text in a small space. The files are in the package. Load them one time, with a tool such as Vite that reads CSS:

```js
import 'capviz/fonts.css'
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

## Files

```js
import { embedFonts } from 'capviz'

const css = await embedFonts('/fonts/fonts.css')
const svg = view.svg({ css })
const png = await view.png({ css, scale: 2 })
```

The address `/fonts/fonts.css` is the place of the font files on your server. `embedFonts` puts them inside the picture. Without it, a computer that does not have the fonts shows a different font. `svg` gives text, and `png` gives a `Blob`. Both work in the page, and no data leaves it. [A picture for your slides](recipes.md#a-picture-for-your-slides) has a complete button.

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

The attributes are `src`, `view`, `theme`, `fonts`, `fit`, `selected`, `controls` and `param-…`. To give data from a script, set the properties `model` and `options`. The element sends the events `capselect` and `caphover` with the id in `event.detail`, and `caperror` when it cannot read the model.

## React

```tsx
import { useEffect, useRef } from 'react'
import { mount } from 'capviz'
import type { MountOptions, Mounted } from 'capviz'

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

## Large models, depth and focus

An atlas is a model that is ready to draw. Make it one time when you draw many views: it keeps its layouts.

- `atlas.with({ level: 2 })` hides the deeper levels and combines their values.
- `atlas.with({ focus: 'payments' })` shows only what is below one capability.

From about 150 capabilities, show the groups first and let the reader open one. Select a group here, and press the button to go back:

```html live
<link rel="stylesheet" href="https://thomasrohde.github.io/CapViz/fonts/fonts.css" />
<button type="button" id="back" disabled>Show all groups</button>
<div id="map"></div>

<script type="module">
  import { createAtlas, mount } from 'https://thomasrohde.github.io/CapViz/lib/capviz.js'

  const file = await fetch('https://thomasrohde.github.io/CapViz/models/retail-bank.json')
  const atlas = createAtlas(await file.json())
  const groups = atlas.with({ level: 2 })
  const back = document.querySelector('#back')

  const view = mount('#map', {
    model: groups,
    view: 'map',
    fonts: 'atlas',
    onSelect: open,
  })

  function open(id) {
    // A capability without children has nothing to open.
    if (id && !atlas.find(id)?.children.length) return
    view.update({ model: id ? atlas.with({ focus: id }) : groups, selected: null })
    back.disabled = !id
  }
  back.addEventListener('click', () => open(null))
</script>
```

An atlas also answers questions about the data:

| Member | What it gives |
|---|---|
| `domains`, `groups`, `leaves` | The nodes of each kind. A leaf is a capability without children |
| `find(id)` | One node, with `name`, `parent`, `children`, `leaves`, `domain` and your `data` |
| `value('maturity', node)` | The value of an attribute. For a group, it combines the capabilities |
| `number('maturity', node)` | The same, but only a number. A date becomes an age in months |
| `measures`, `sets` | Maps of your attributes and sets, by name |
| `links` | All links between leaves |
| `path(node)` | The nodes from the top down to this one |
| `issues` | [Small faults in the data](model.md#problems-in-the-data) |

## Import paths

| Path | What it has |
|---|---|
| `capviz` | Everything on this page, and the layout engine |
| `capviz/engine` | The [layout engine](api.md) alone, without types of the browser |
| `capviz/fonts.css` | The two fonts |
| `capviz/schema.json` | The JSON schema of a model |
| `capviz/models/retail-bank.json` | A sample. Also `city-hospital.json`, `small-city.json` and `airline.tsv` |
| `capviz/render`, `capviz/evaluation`, `capviz/experiments` | [Tools for the layout engine](api.md) |

CapViz is a set of ES modules without dependencies. `mount` with all views is about 84 KB when it is minified and compressed with gzip.
