# Make a view

A view is an object with a question, the data that it needs, and a function that draws. Your view gets everything that a built-in view has: the tooltip, the selection, the keys, the movement, the themes, the files and a place in `overview`.

This view shows a bar for each domain.

```js live
import { defineView, mount, shapes } from '@trohde/capviz'
import bank from '@trohde/capviz/models/retail-bank.json' with { type: 'json' }

const bars = defineView({
  id: 'bars',
  title: 'Bars',
  question: 'Which domain costs the most?',
  family: 'strategy',
  guide: 'Each bar is a domain. Its length shows the cost.',
  channels: [
    { key: 'size', label: 'Length', kind: 'measure', roles: ['cost', 'people'], hint: 'Add a cost.' },
  ],
  draw(c) {
    const size = c.measure('size')
    const domains = [...c.atlas.domains].sort((a, b) => (size.of(b) ?? 0) - (size.of(a) ?? 0))
    const most = size.of(domains[0]) ?? 1
    const step = Math.min(56, c.height / domains.length)

    domains.forEach((d, i) => {
      const box = {
        x: 160,
        y: i * step,
        width: ((size.of(d) ?? 0) / most) * (c.width - 260),
        height: step - 8,
      }
      c.add(
        c.cap(
          d,
          box,
          {},
          c.label(0, box.y + step / 2, c.text.cut(d.short, 15, 150), 15),
          shapes.rect(box.x, box.y, box.width, box.height, { rx: 3, fill: c.color(d) }),
          c.label(box.x + box.width + 8, box.y + step / 2, size.text(size.of(d)), 14, { fill: c.quiet }),
        ),
      )
    })

    c.find(domains[0].name + ' costs the most: ' + size.text(most) + '.', [domains[0]])
    c.description = 'Bars for ' + domains.length + ' domains.'
  },
})

// The place is narrow. A small minWidth keeps the text large.
mount('#map', { model: bank, view: bars, fonts: 'atlas', minWidth: 480 })
```

Try it: change `c.color(d)` to `c.heat(size.part(d))`, or `15` to a larger number for the text.

| Fact                      | What it does                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `id`, `title`             | The names for code and for people                                                                                 |
| `question`                | The one question that the view answers                                                                            |
| `family`                  | `overview`, `quality`, `strategy`, `connection` or `change`. Atlas uses it to put the views in groups             |
| `guide`                   | How to read the view. A poster shows it                                                                           |
| `channels`                | [The data that the view needs](#the-channels)                                                                     |
| `aspect`                  | Optional: the width divided by the height that suits the view best                                                |
| `ground`                  | Optional: a function that gets the theme and gives the colour behind the view                                     |
| `least`                   | Optional: the least size for a clear drawing. A smaller one is [made larger, and shown smaller](#a-small-drawing) |
| `limit`, `counts`, `most` | Optional: [how much the view can show](#a-large-model)                                                            |
| `draw`                    | The function that draws                                                                                           |

To add your view to the list of built-in views, give both: `overview(model, [...views, bars])`.

## The channels

A channel tells which data the view needs. CapViz connects it to the model, and the host can change this with `encode`.

| `kind`     | In `draw`          | Data                                                                                                                     |
| ---------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `measure`  | `c.measure(key)`   | One attribute. `of(node)` gives the number, `part(node)` gives it from 0 to 1, and `text(value)` writes it with its unit |
| `measures` | `c.measures(key)`  | Some attributes on one scale                                                                                             |
| `set`      | `c.set(key)`       | A set, with its items and their capabilities                                                                             |
| `links`    | `c.links`          | All links                                                                                                                |
| `baseline` | `c.atlas.baseline` | The earlier version                                                                                                      |

Give the `roles` that fit, with the best one first. `any: true` accepts each attribute of the correct type. `any: 'unknown'` accepts only one that has no role, because an attribute with another role says something else: a cost is not a maturity. `optional: true` means that the view also works without it: then use `c.maybe(key)`. The `hint` tells a reader how to add the data.

## The tools of `draw`

- `c.width` and `c.height` are the space for the view. Fill it. The legend and the poster parts have their own space.
- `c.cap(node, box, attributes, ...marks)` holds the marks of one capability. Use it for each capability, because the selection, the keys and the movement need it.
- `c.label`, `c.lines` and `c.block` write text. `c.text.cut`, `c.text.fit` and `c.text.place` make a name fit in a space, and `c.text.width` measures it.
- `c.color(node)` is the colour of the domain. `c.scale(part)` and `c.heat(part)` are colours for a value from 0 to 1. `c.paint(m, node)` is the colour of a capability for a measure, also when the measure has [limits of its own](library.md#limits-for-red-amber-and-green). `c.on(fill)` is a colour for text on a shape. `c.tone(color, ground)` is the same colour, made strong enough to read on the ground. `c.tint` and `c.shade` make a colour paler or stronger.
- `c.atlas` has [the domains, the groups and the capabilities](library.md#the-atlas).
- `c.find(text, nodes)` adds a finding. Write one short sentence that is true for the data.
- `c.legends`, `c.domainLegend()` and `c.scaleLegend(measure)` make the legend.
- `c.keep(key, make)` keeps a slow layout. The model, the size, the names and the menus are in the key already. Add each parameter that the layout uses, such as `c.keep('rows ' + hours, …)`.
- `shapes` has `rect`, `circle`, `path`, `line`, `g` and `h` for any SVG element.

## Parameters

A parameter is a value that the reader can change. `controls: true` shows a slider or a list for it. Add a function to the view, and read the value in `draw`:

```js
params: (data) => [
  { key: 'hours', label: 'Time', type: 'range', min: 0, max: 48, step: 1, default: 4 },
],
draw(c) {
  const hours = c.range('hours')
}
```

The types are `range`, `choice` with `options`, and `capability`. For the last two, read the value with `c.param(key)`. Add `follows: 'capability'` to the view, and that parameter takes the capability that the reader selects.

## A small drawing

A host can ask for a drawing of 300 by 400 pixels. When the parts of your view do not fit there, ask for more room. CapViz draws the view again in a larger space, and shows it smaller. So nothing leaves the picture, and no two names cover each other.

- `least: 500` is for a view that needs the area of a square with this side. A tall, narrow drawing with the same area is good too.
- `c.enlarge` is for a need that you see only in `draw`. Give the factor: `if (step < 12) c.enlarge = 12 / step`. CapViz tries three times at most.

## A large model

A model can have thousands of capabilities. You do not have to write code for that: CapViz gives your view the level that it can show, and the reader [opens the parts](library.md#large-models). In `draw`, `c.atlas` has only what is visible. Say how much your view can show:

```js
const view = defineView({
  // …
  limit: 130, // the capabilities with readable names at 1200 by 800. The default is 200
  most: 700, // the most capabilities that the view can draw in a short time
})
```

- A larger drawing gets more than `limit`, and a smaller one gets less.
- `counts: 'groups'` counts the groups, for a view with one mark for each group. `counts` can also be a function that gets the data and gives a number.
- `most` stops a host that asks for `detail: 'all'`. Without it, there is no such limit.
- A capability in the picture can stand for hundreds of others. `c.atlas.below(node)` tells how many. So do not write "90 capabilities" in a finding when the model has 3,073. These functions write the count, with the level when the picture hides one:

| Function                                    | A small model                              | A large model                                             |
| ------------------------------------------- | ------------------------------------------ | --------------------------------------------------------- |
| `shownCount(c.atlas)`                       | 87 capabilities                            | 90 capabilities at level 2                                |
| `shareOf(c.atlas, 36)`                      | 36 of 87 capabilities                      | 36 of the 90 capabilities at level 2                      |
| `shareOf(c.atlas, c.atlas.leaves.length)`   | all 87 capabilities                        | all 90 capabilities at level 2                            |
| `groupShare(c.atlas, 5)`                    | 5 of 24 groups                             | 5 of 12 domains                                           |
| `modelCount(c.atlas)`                       | 87 capabilities in 8 domains and 24 groups | 3,073 capabilities on 5 levels, 2,230 at the lowest level |
| `insideText(c.atlas, node)`                 | 9 capabilities                             | 249 capabilities, 180 at the lowest level                 |
| `atLevel(c.atlas, 'The largest gap is 2.')` | The largest gap is 2.                      | At level 2, the largest gap is 2.                         |

Use them in the first finding and in the description. The other sentences can be shorter.

A view can also hold all levels on one sheet, as the [deep map](views.md#deep-map) does. Give it `sheet`, a function that gets the atlas, the width and the height, and gives the box of each capability as a `Map`. The view then draws again at each step of a zoom, and `c.window` is the part that is visible. [The deep map](../src/views/deep.ts) is the example to read.

A channel with `kind: 'links'` can have `whole: true`. Then the view gets the links to and from other parts of the model too, also when the reader has opened only one part. When your picture has only the links inside that part, give the view `inner: true`. Then a finding tells how many links it does not show.

A view with a links channel stops at the level where the model has its links, because below it nobody knows which part needs which other one. `atlas.lastLinked` is that level, `atlas.written` has the links as the model gives them, and `atlas.partners(node)` has the two sides of one capability. `atlas.supplier(node)` is the capability whose links tell what needs this one: itself, or the nearest one above it. When your view follows each link itself, as the [outage](views.md#outage) does, give it `chained: true`. Then it can go deeper.

## Slow movement

A part of a view can move slowly when nobody touches the view, such as a cloud or a leaf. `alive` gives the attributes for that:

```js
import { alive, shapes } from '@trohde/capviz'

// In draw. This circle slowly goes up and down.
c.add(shapes.circle(200, 120, 14, { fill: c.quiet, ...alive('bob', { time: 8, by: 6 }) }))
```

| Kind               | What it does                                              |
| ------------------ | --------------------------------------------------------- |
| `spin`, `back`     | Turns round the middle, or the other way                  |
| `sway`             | Moves from side to side on its lower edge, as a tree does |
| `bob`, `drift`     | Goes up and down, or to one side and back                 |
| `twinkle`, `blink` | Becomes pale and strong again, or closes for a moment     |
| `fall`             | Falls, and starts again at the top                        |
| `run`              | Moves the dashes along a line                             |

`time` is in seconds, `delay` starts a part later, `by` is the distance in pixels or degrees, and `origin` is the fixed point of a turn. Do not show data with this movement: a file, a print and a reader who asks for less motion do not have it. Put `alive` on a part without a `transform`, because the movement between two views uses that.

## Rules for a good view

- The same input gives the same drawing. So do not use `Math.random` or the date.
- Do not show data with colour only. Add a number, a word or a shape.
- Try your view with a model of 10 capabilities, with one of 100 and with a large one, and in the theme `dark`. This site has [a large model](https://thomasrohde.github.io/CapViz/models/universal-bank.json) to try.
- Test it without a browser: `draw(model, bars)` stops with an error when something is wrong.

The built-in views use the same functions. [Spread](../src/views/spread.ts) is short and a good one to read first.
