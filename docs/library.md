# The library

There are two ways to use CapViz in code. `mount` puts a live view in a page. `draw` makes a drawing as plain data, in a browser or in Node. Both take a [model](model.md) and the id of [a view](views.md).

- [Install](#install)
- [A live view](#a-live-view)
- [Your own marks](#your-own-marks)
- [A drawing](#a-drawing)
- [Which views are ready](#which-views-are-ready)
- [Choose the data of a view](#choose-the-data-of-a-view)
- [Colours and fonts](#colours-and-fonts)
- [Files](#files)
- [The element](#the-element)
- [React](#react)
- [Large models, depth and focus](#large-models-depth-and-focus)
- [Import paths and size](#import-paths-and-size)

## Install

CapViz is not on npm yet. With npm, install it from GitHub. You need Git, and Node.js 22 or newer. npm gets the code and builds it, and that can take a minute.

```sh
npm install github:ThomasRohde/CapViz#v1.0.0
```

**With pnpm, yarn or bun,** use the finished package from this site. It needs no Git and no build. It is the same version, and it works with npm too:

```sh
pnpm add https://thomasrohde.github.io/CapViz/packages/capviz-1.0.0.tgz
yarn add https://thomasrohde.github.io/CapViz/packages/capviz-1.0.0.tgz
bun add https://thomasrohde.github.io/CapViz/packages/capviz-1.0.0.tgz
```

The file of a version never changes, so your lock file stays correct.

The address on GitHub does not work well outside npm, because these tools do not build a package from Git without your permission:

- yarn 1 and bun say that the install is complete, but the folder `dist` is missing. Then your app cannot find `capviz`.
- yarn 4 stops, because GitHub is not in its `approvedGitRepositories`.
- pnpm stops with `ERR_PNPM_GIT_DEP_PREPARE_NOT_ALLOWED`. If you must use GitHub with pnpm 10, put these lines in `pnpm-workspace.yaml`. For a newer pnpm, the message shows which lines to add.

```yaml
onlyBuiltDependencies:
  - capviz
```

**Without an install,** a page can import `https://thomasrohde.github.io/CapViz/lib/capviz.js`. That address always has the newest code. Some options on this page are newer than version 1.0.0, and the text says so. The address has them. With npm, `npm install github:ThomasRohde/CapViz` without a version also gets them.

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
| `highlightColor` | A ring in this colour round each capability of `highlight`. New after 1.0.0 |
| `rest` | How much of the other capabilities stays with a `highlight`, from 0 to 1. The default is 0.16. New after 1.0.0 |
| `controls` | `true` shows form controls for the parameters |
| `tooltip` | `false`, or a function that gives a text or an element. CapViz never reads a text as HTML |
| `interactive` | `false` gives a picture without a tooltip, a selection or keys |
| `focus`, `detail`, `path` | [The part and the level of a large model](#large-models-depth-and-focus) that the view shows. New after 1.0.0 |
| `zoom` | `false` switches off the zoom of the wheel, the keys and the double click. `wheel` lets the wheel zoom without the Ctrl key, for a view that fills the window. New after 1.0.0 |
| `motion` | The time of a movement in milliseconds. 0 is no movement. CapViz also obeys the setting for less motion of the computer |
| `alive` | `false` stops the slow movement in a view that nobody touches, such as clouds. New after 1.0.0 |
| `fit` | `width` keeps the shape of the view. `box` also fills the height of the element, up to 3.5 times the width. In 1.0.0, up to 1.5 times |
| `minWidth` | An element that is narrower gets a picture of this width, made smaller. The default is 860. A small value keeps the text large, for example [on a phone](recipes.md#a-map-for-a-phone) |
| `names` | `full` shows full names where they fit, and short names where they do not. This is the default. `short` shows short names only, and `none` shows no names. New after 1.0.0 |
| `minText` | The size of the smallest name on the screen, in pixels. A name that has no room at this size is cut or left out. New after 1.0.0 |
| `over` | [Your own marks](#your-own-marks) on top of the view. New after 1.0.0 |
| `width`, `height` | A fixed size for the drawing. Without them, the element gives the width and the view gives the shape |
| `frame` | `poster` adds a title, the question, the guide and the source |
| `legend` | `false` removes the legend |
| `onSelect`, `onHover` | Get the id, or `null`, after the reader selects or points |
| `onFocus`, `onDetail` | Get the id of the opened capability, or `null`, and the level that the reader asks for. New after 1.0.0 |
| `onParams` | Gets the parameters after the reader changes one |
| `onDraw` | Gets the scene and the support after each drawing. The scene is `null` when the view needs more data |

`mount` gives you a handle:

| Member | What it does |
|---|---|
| `update(options)` | Changes options |
| `select(id)` | Selects a capability, or nothing with `null`. It does not call `onSelect`, because your code made this choice |
| `open(id)`, `up()` | Opens one capability, so that the view shows what is inside. `open(null)` shows the full model, and `up` goes one level back. New after 1.0.0 |
| `reveal(id)` | Selects a capability of any level, and opens the part of the model where the reader can see it. New after 1.0.0 |
| `hint(id)` | Puts a thin ring round a capability, for example when the pointer is on it in your list |
| `zoomBy(factor, id)`, `zoomReset()` | Changes the zoom. The id is optional and gives the centre |
| `svg(options)`, `png(options)` | [Files](#files) of the drawing |
| `seek(part)` | Stops a movement between two views at a part of its time, from 0 to 1 |
| `destroy()` | Removes the view |
| `scene`, `atlas` | The last [drawing](#a-drawing), and the [atlas](#large-models-depth-and-focus) with the data |

**Keys.** The arrow keys go to the nearest capability. Enter selects it. Escape goes back. `+` and `-` change the zoom. With a mouse, hold Ctrl or Cmd and turn the wheel.

## Your own marks

`over` puts your marks on top of a view: a flag, a count or a warning. The function gets [the scene](#a-drawing) and returns a list of marks. They are part of the drawing, so an SVG or a PNG file has them too. This option is new after version 1.0.0.

```js live wide
import { mount, outline, shapes } from 'capviz'
import bank from 'capviz/models/retail-bank.json' with { type: 'json' }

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
import { draw, toSvg } from 'capviz'
import bank from 'capviz/models/retail-bank.json' with { type: 'json' }

const scene = draw(bank, 'territory', { width: 1000, height: 680, fonts: 'atlas' })
document.querySelector('#map').innerHTML = toSvg(scene)

// CapViz also writes what it sees in the data.
for (const finding of scene.findings) console.log(finding.text)
```

`draw` takes `width`, `height`, `frame`, `legend`, `encode`, `params`, `theme`, `fonts`, `names`, `minText` and `over` from the table above. In Node, write the text to a file: `writeFileSync('territory.svg', toSvg(scene))`.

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

`coverage` is the part of the capabilities that has all necessary values, from 0 to 1. `ready` says that the view has data. It does not say that CapViz understood your data, so [look at that one time](model.md#check-what-capviz-read) for each new source.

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

`view.svg()` gives the drawing as text, and `view.png({ scale: 2 })` gives a `Blob`. Both work in the page, and no data leaves it. [A picture for your slides](recipes.md#a-picture-for-your-slides) has a complete button.

A PNG gets the fonts of the page that it uses. This is new after 1.0.0. In 1.0.0, a PNG needs `css` too, as below.

**With `fonts: 'atlas'`, an SVG file also needs the fonts inside it.** Without them, the file shows Arial, which is wider, and names go past their boxes. This is so on your own computer too. First copy the fonts to the folder that your server gives out as it is. In Vite and Next.js, that is `public`:

```sh
cp -r node_modules/capviz/fonts public/fonts
```

Then `embedFonts` reads them and gives the CSS for the file:

```js
import { embedFonts } from 'capviz'

const css = await embedFonts('/fonts/fonts.css')
const svg = view.svg({ css })
```

If the address is wrong, a server for an app often answers with the page of the app, and there is no error. So look at the first file that you make, or at the text in `css`: it starts with `@font-face`. In Vite, do not import the address with `capviz/fonts.css?url`. That works in a build, but in development it gives a script and not the CSS.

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

A model of a large company has some thousands of capabilities in five levels. Nobody can read 3,000 names in one picture. So a view shows the deepest level that has readable names in its space, and the reader opens a part to see more. This is new after 1.0.0, and you do not have to do anything for it:

```js live wide
import { mount } from 'capviz'
import bank from 'capviz/models/retail-bank.json' with { type: 'json' }

const view = mount('#map', { model: bank, view: 'deep', fonts: 'atlas', path: true })

// The same as a double click on a capability.
view.open('operations')
```

Above a model with more than 200 capabilities is a line with the path, the levels and the way back. A double click opens a capability, and Escape goes back up. `path: true` shows the line for a small model too, and `path: false` hides it.

The view `deep` is made for this. It has all levels in one drawing, and it shows more names while the reader zooms in, from the full model to one capability.

| Option of `mount` and `draw` | What it does |
|---|---|
| `detail` | `auto` selects the level with readable names. This is the default. A number is a level, and `all` asks for each capability. A view that needs too much time for that stops at the deepest level that it can draw |
| `focus` | Only for `mount`: the id of the opened capability. `null` is the full model |

Selections and searches work on the full model. When the reader selects a capability that is not visible at this level, the one above it gets the ring. `view.reveal(id)` goes to the place where the capability itself is visible.

**An atlas** is a model that is ready to draw. Make it one time when you draw many views: it keeps its layouts. This is most important for a large model.

```js
import { createAtlas, draw } from 'capviz'

const atlas = createAtlas(model)
atlas.levels // [12, 90, 405, 1630, 2230]: the number of capabilities at each level

const payments = atlas.with({ focus: 'payments' }) // Only what is below one capability
const groups = atlas.with({ level: 2 }) // The first two levels, with the values of the deeper ones combined
draw(groups, 'territory', { width: 1200, height: 800 })
```

An atlas with a `level` keeps that level: CapViz does not change your choice.

An atlas also answers questions about the data:

| Member | What it gives |
|---|---|
| `domains`, `groups`, `leaves` | The nodes of each kind. A leaf is a capability without children |
| `levels`, `total`, `full` | The number of capabilities at each level, the number of all of them, and the atlas of the full model. New after 1.0.0 |
| `search(text)` | The capabilities that fit a text, the best one first, at each level. New after 1.0.0 |
| `find(id)` | One node, with `name`, `parent`, `children`, `leaves`, `domain` and your `data` |
| `value('maturity', node)` | The value of an attribute. For a group, it combines the capabilities |
| `number('maturity', node)` | The same, but only a number. A date becomes an age in months |
| `measures`, `sets` | Maps of your attributes and sets, by name |
| `links` | All links between leaves |
| `degree(node)` | The number of links to and from a node: `{ in, out }`. For a group, the links inside it do not count. New after 1.0.0 |
| `linksBetween('group')`, `linksBetween('domain')` | One entry for each pair with links: `{ from, to, count }`, with the highest count first. New after 1.0.0 |
| `path(node)` | The nodes from the top down to this one |
| `issues` | [Small faults in the data](model.md#problems-in-the-data) |

A date in a set, such as the `start` of a programme, is a number in the atlas: the months since the year 0. So you can compare two dates and find the time between them. Your own text is in `data`:

```js
for (const item of atlas.sets.get('programmes').items)
  console.log(item.name, item.start, item.data.start) // Cloud move 24324 2027-01
```

## Import paths and size

| Path | What it has |
|---|---|
| `capviz` | Everything on this page, and the layout engine |
| `capviz/engine` | The [layout engine](api.md) alone, without types of the browser |
| `capviz/fonts.css` | The two fonts |
| `capviz/schema.json` | The JSON schema of a model |
| `capviz/models/retail-bank.json` | A sample. Also `city-hospital.json`, `small-city.json` and `airline.tsv`. After 1.0.0 also `insurer.json`, `online-retailer.json`, `manufacturer.json`, `telecom-operator.json`, `electricity-grid.json` and `university.json` |
| `capviz/render`, `capviz/evaluation`, `capviz/experiments` | [Tools for the layout engine](api.md) |

CapViz is a set of ES modules without dependencies. What a reader of your page loads depends on how you use it. These are the sizes after gzip, with all views:

- **In your own bundle:** about 85 KB, in one file. A tool such as Vite or esbuild makes it.
- **From the address on this site:** about 70 files, together about 160 KB. One file asks for the next ones, so a slow connection waits longer than for a bundle.

The two fonts are up to 128 KB more, and only when you use them.
