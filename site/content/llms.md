# CapViz

> CapViz is an open-source TypeScript library (MIT) that draws one business capability model in 22 views. Each view is SVG and answers one question, for example "Where does the money go?". It works in a browser and in Node, has no dependencies and sends no data. Atlas is an app made with it: people paste a sheet and see their own map, without code.

Facts that an assistant often gets wrong:

- CapViz is not on npm. Install it with `npm install github:ThomasRohde/CapViz#v1.0.0`. pnpm, yarn and bun do not build a package from GitHub: with them, add `https://thomasrohde.github.io/CapViz/packages/capviz-1.0.0.tgz`. The package name in an import is `capviz`.
- Without an install, a page can import `https://thomasrohde.github.io/CapViz/lib/capviz.js`. It is an ES module, so use `<script type="module">`.
- The options `names`, `minText`, `over`, `highlightColor`, `rest` and `zoom`, the function `outline`, and `atlas.degree` and `atlas.linksBetween` are newer than version 1.0.0. The address above has them.
- `mount(element, options)` puts a live view in a page and gives a handle with `update`, `select`, `svg`, `png` and `destroy`. `select` does not call `onSelect`. `draw(model, view, options)` gives a scene without a browser, and `toSvg(scene)` makes the file.
- The ids of the views are in the list below. No other ids exist.
- A view asks for a role, such as `maturity` or `cost`, and not for a fixed attribute name. Declare a role in `measures`, or choose an attribute with `encode`.
- `overview(model)` tells which views a model can show and what the others need.
- The tests run in Chromium only. The views are at their best with up to about 200 capabilities.

## How to make a correct model

A model is JSON. Its schema is at https://thomasrohde.github.io/CapViz/schema/model-v1.json.

1. The top level has `roots`, a list of capabilities. `name`, `source`, `asOf`, `measures`, `links`, `sets` and `baseline` are optional.
2. Each capability has a `name`. Give it a unique `id` in lower case with hyphens. `children` holds the level below. `short` is a shorter name for small spaces.
3. The top level is a domain, the level below it is a group, and the last level is a capability. Groups are optional.
4. A capability is what an organisation can do, such as "Claims Handling". It is not a department, a system, a project or a step in a process.
5. Every other key on a capability is an attribute: a number, a category, a date as `2026-03-10`, or a list of numbers for a series. Leave out a value that you do not know. Never write "n/a" or 0 for it, and never invent it.
6. `measures` explains attributes: `{ "cost": { "label": "Run cost", "role": "cost", "unit": "million euro" } }`. The roles are maturity, target, importance, cost, people, advantage, assessed, load, partner, decision, risk and aspect.
7. A link is `{ "from": id, "to": id, "delay": hours }`. `from` supplies `to`. Use only ids that exist.
8. `sets` can have `products`, `journeys`, `systems`, `programmes` and `units`. Each one is `{ "items": [{ "id", "name", "capabilities": [ids] }] }`. A step of a journey with a time is `{ "capability": id, "start": 0, "end": 2 }`.
9. `baseline` holds an earlier version of the model with the same ids.
10. Check the result: `createAtlas(model).issues` must be empty, and a duplicate id stops with a `ModelError`.

A small correct model:

```json
{
  "name": "City bikes",
  "measures": { "cost": { "label": "Run cost", "role": "cost", "unit": "million euro" } },
  "roots": [
    {
      "id": "bikes",
      "name": "Bikes",
      "children": [
        { "id": "repair", "name": "Repair Bikes", "cost": 9, "maturity": 2, "target": 4 },
        { "id": "move", "name": "Move Bikes", "cost": 12, "maturity": 4, "target": 4 }
      ]
    },
    {
      "id": "riders",
      "name": "Riders",
      "children": [{ "id": "payments", "name": "Take Payments", "cost": 2, "maturity": 4.5, "target": 4.5 }]
    }
  ],
  "links": [{ "from": "repair", "to": "move", "delay": 24 }],
  "sets": { "units": { "items": [{ "id": "workshop", "name": "Workshop", "capabilities": ["repair"] }] } }
}
```
