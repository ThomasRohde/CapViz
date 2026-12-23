# The library

There are two ways to use CapViz. `mount` puts a live view in a page. `draw` makes a drawing as plain data, in a browser or in Node. Both take a [model](model.md) and the id of [a view](views.md).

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

## A live view

```js
import { mount } from 'capviz'

const view = mount('#map', {
  model,
  view: 'shockwave',
  params: { hours: 24 },
  controls: true,
  onSelect: (id) => console.log(id),
})

view.update({ view: 'iris' })
view.select('payment-processing')
view.destroy()
```

`update` changes any option, and keeps all others. When the view or the model changes, each capability moves to its new place. Give a new object when the data changes: CapViz does not look for changes inside a model that it already has.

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
| `minWidth` | A narrow element shows a smaller picture of a view with this width. The default is 860 |
| `legend` | `false` removes the legend |
| `onSelect`, `onHover` | Get the id, or `null` |
| `onParams` | Gets the parameters after the reader changes one |
| `onDraw` | Gets the scene and the support after each drawing. The scene is `null` when the view needs more data |

`mount` gives you a handle with `update`, `select`, `hint`, `zoomBy`, `zoomReset`, `svg`, `png`, `seek` and `destroy`. `view.scene` is the last drawing, with its findings and the place of each capability.

**Keys.** The arrow keys go to the nearest capability. Enter selects it. Escape goes back. `+` and `-` change the zoom.

## A drawing

```js
import { draw, toSvg } from 'capviz'

const scene = draw(model, 'territory', { width: 1440, height: 960, frame: 'poster', theme: 'print' })
const svg = toSvg(scene)
```

`frame: 'poster'` adds the title, the question, the guide and the source to the view. `figure` is the default and gives the view alone.

| In the scene | What it is |
|---|---|
| `findings` | Sentences about the data. Each one has the ids of its capabilities in `nodes` |
| `places` | The box of each capability in the picture |
| `description` | One text for a screen reader |
| `params`, `values` | The parameters that the view has for this model, and their values now |
| `support` | The attributes that the view uses |

The same input always gives the same drawing.

## Which views are ready

```js
import { overview } from 'capviz'

for (const { view, ready, missing, coverage } of overview(model))
  console.log(view, ready, coverage, missing.map((m) => m.hint))
```

`coverage` is the part of the capabilities that has all necessary values, from 0 to 1.

## Choose the data of a view

A view has channels, such as `size` or `color`. CapViz connects each channel to the attribute with the best role. To make your own choice, use `encode`:

```js
mount('#map', { model, view: 'territory', encode: { size: 'headcount' } })
```

The page about [the views](views.md) lists the channels of each view. `false` turns off a channel that is not necessary.

## Colours and fonts

`theme` is `light`, `dark` or `print`, or the parts that you want to change:

```js
const theme = {
  base: 'light',
  ground: '#FAF7F2',
  domains: ['#0B5FFF', '#FF6B35', '#00A878', '#F0A202', '#C2185B', '#558B2F', '#6A4C93', '#B71C1C'],
}
```

CapViz mixes all other tones from these colours, and it selects dark or light text for each shape.

`fonts: 'atlas'` uses Barlow Semi Condensed and DM Sans. They show more text in a small space. The files are in the package. Load them one time:

```js
import 'capviz/fonts.css'
```

`system` is the default and uses Arial or Helvetica. For your own font, give a family and a function that measures text. The layout uses the function, so it needs no browser:

```js
const face = { family: 'Inter, sans-serif', width: (text, size, weight) => measure(text, size, weight) }
const fonts = { label: face, body: face }
```

## Files

```js
import { embedFonts } from 'capviz'

const css = await embedFonts('/fonts/fonts.css')
const svg = view.svg({ css })
const png = await view.png({ css, scale: 2 })
```

`embedFonts` puts the font files inside the picture. Without it, a computer that does not have the fonts shows a different font. `png` works in a browser. The work is in the page, and no data leaves it.

## The element

`defineCapView()` registers `<cap-view>`, for a page without a framework.

```html
<cap-view src="model.json" view="fog" theme="dark" param-months="6" controls></cap-view>
```

The attributes are `src`, `view`, `theme`, `fonts`, `fit`, `selected`, `controls` and `param-…`. To give data from a script, set the properties `model` and `options`. The element sends the events `capselect`, `caphover` and `caperror`.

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

Keep the same set of props from one render to the next, because React needs a list of the same length. Keep the model in a state or in `useMemo`, so that it is the same object until the data changes. CapViz draws again only when an option is different.

## Large models, depth and focus

```js
import { createAtlas, draw } from 'capviz'

const atlas = createAtlas(model)
const groups = atlas.with({ level: 2 })
const payments = atlas.with({ focus: 'payments' })
draw(groups, 'iris')
```

An atlas is a model that is ready to draw. Make it one time when you draw many views: it keeps its layouts. `level` hides the deeper levels and combines their values. `focus` shows only what is below one capability. From about 150 capabilities, show the groups first and let the reader open one.

An atlas also answers questions: `atlas.find(id)`, `atlas.value('maturity', node)`, `atlas.leaves`, `atlas.links`, `atlas.sets` and `atlas.issues`.

## Import paths

| Path | What it has |
|---|---|
| `capviz` | Everything on this page, and the layout engine |
| `capviz/engine` | The [layout engine](api.md) alone, without types of the browser |
| `capviz/fonts.css` | The two fonts |
| `capviz/schema.json` | The JSON schema of a model |
| `capviz/models/retail-bank.json` | A sample. Also `city-hospital.json`, `small-city.json` and `airline.tsv` |
| `capviz/render`, `capviz/evaluation`, `capviz/experiments` | [Tools for the layout engine](api.md) |

CapViz is a set of ES modules without dependencies. With all views, it is about 83 KB when it is minified and compressed.
