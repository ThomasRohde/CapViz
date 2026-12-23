# Make a view

A view is an object with a question, the data that it needs, and a function that draws. Your view gets everything that a built-in view has: the tooltip, the selection, the keys, the movement, the themes, the files and a place in `overview`.

This view shows a bar for each domain.

```js
import { defineView, mount, shapes, views } from 'capviz'

export const bars = defineView({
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
      const box = { x: 160, y: i * step, width: ((size.of(d) ?? 0) / most) * (c.width - 260), height: step - 8 }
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

mount('#map', { model, view: bars })
```

## The channels

A channel tells which data the view needs. CapViz connects it to the model, and the host can change this with `encode`.

| `kind` | In `draw` | Data |
|---|---|---|
| `measure` | `c.measure(key)` | One attribute. `of(node)` gives the number, `part(node)` gives it from 0 to 1, and `text(value)` writes it with its unit |
| `measures` | `c.measures(key)` | Some attributes on one scale |
| `set` | `c.set(key)` | A set, with its items and their capabilities |
| `links` | `c.links` | All links |
| `baseline` | `c.atlas.baseline` | The earlier version |

Give the `roles` that fit, with the best one first. `any: true` accepts an attribute without a role. `optional: true` means that the view also works without it: then use `c.maybe(key)`. The `hint` tells a reader how to add the data.

## The tools of `draw`

- `c.width` and `c.height` are the space for the view. Fill it. The legend and the poster parts have their own space.
- `c.cap(node, box, attributes, ...marks)` holds the marks of one capability. Use it for each capability, because the selection, the keys and the movement need it.
- `c.label`, `c.lines` and `c.block` write text. `c.text.cut`, `c.text.fit` and `c.text.place` make a name fit in a space, and `c.text.width` measures it.
- `c.color(node)` is the colour of the domain. `c.scale(part)` and `c.heat(part)` are colours for a value from 0 to 1. `c.on(fill)` is a colour for text on a shape. `c.tint` and `c.shade` make a colour paler or stronger.
- `c.find(text, nodes)` adds a finding. Write one short sentence that is true for the data.
- `c.legends`, `c.domainLegend()` and `c.scaleLegend(measure)` make the legend.
- `c.keep(key, make)` keeps a slow layout.
- `shapes` has `rect`, `circle`, `path`, `line`, `g` and `h` for any SVG element.

**Parameters.** Add `params: (data) => [{ key: 'hours', label: 'Time', type: 'range', min: 0, max: 48, step: 1, default: 4 }]`, and read the value with `c.range('hours')`. The types are `range`, `choice` and `capability`.

**Rules for a good view.** Do not use `Math.random` or the date, because the same input must give the same drawing. Do not show data with colour only. Try your view with a model of 10 capabilities and with one of 100.

The built-in views use the same functions. [Spread](../src/views/spread.ts) is short and a good one to read first.
