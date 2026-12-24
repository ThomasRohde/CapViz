# CapViz

> CapViz is an open-source TypeScript library (MIT) that draws one business capability model in many views. Each view is SVG and answers one question, for example "Where does the money go?". It works in a browser and in Node, has no dependencies and sends no data. Atlas is an app made with it: people open an Excel workbook or an ArchiMate file and see their own map, without code.

Facts that an assistant often gets wrong:

- The package on npm is `@trohde/capviz`: `npm install @trohde/capviz`, or the same name with pnpm, yarn and bun. An import has this name too, such as `import { mount } from '@trohde/capviz'`. The name `capviz` without `@trohde/` is only for version 1.0 and 1.1.0, from GitHub.
- Without an install, a page can import `https://thomasrohde.github.io/CapViz/lib/capviz.js`. It is an ES module, so use `<script type="module">`.
- `mount(element, options)` puts a live view in a page and gives a handle with `update`, `select`, `svg`, `png` and `destroy`. `select` does not call `onSelect`. `draw(model, view, options)` gives a scene without a browser, and `toSvg(scene)` makes the file.
- The ids of the views are in the list below. No other ids exist.
- A view asks for a role, such as `maturity` or `cost`, and not for a fixed attribute name. Declare a role in `measures`, or choose an attribute with `encode`.
- `overview(model)` tells which views a model can show and what the others need.
- To answer a question about a model or to make a page, a picture or slides, you do not have to write code. Run `npx -y @trohde/capviz@latest` (Node 22 or newer). It is made for assistants: short answers, the next command after each answer, and help in levels. `npx -y @trohde/capviz@latest skill install` adds the skills `capviz` and `pick-capability-view` to a project. For a computer without Node, https://github.com/ThomasRohde/CapViz/releases/latest has a program for Windows, Mac and Linux. The guide is at https://thomasrohde.github.io/CapViz/docs/cli/.
- Do not choose a view for a person before you know their question. `npx -y @trohde/capviz@latest help choose` tells what to ask. `help` and the id of a view tells for whom it is, what it does not show, and when a different view is better.
- CapViz works with 3,000 capabilities in five levels. `mount` and `draw` select the deepest level with readable names (`detail: 'auto'`), and a double click or `view.open(id)` opens a part. `atlas.search(text)` and `view.reveal(id)` find a hidden capability. Do not cut a large model into pieces.
- `openFile(file)` reads an Excel workbook, ArchiMate, CSV or JSON, and gives `{ model, kind }`. `toWorkbook(model)` writes Excel, and `toDeck(model)` writes PowerPoint. All are asynchronous. In Node, use `fromWorkbook(bytes)`, `toWorkbookBytes(model)` and `toDeckBytes(model)`.
- `simulate(model, { fail: { id, hours } })` follows a failure over the links hour by hour, and `rank(model, { hours })` puts the worst single points of failure first.
- The tests run in Chromium, Firefox, WebKit and Safari on a Mac.

## How to make a correct model

A model is JSON. Its schema is at https://thomasrohde.github.io/CapViz/schema/model-v1.json.

1. The top level has `roots`, a list of capabilities. `name`, `source`, `asOf`, `measures`, `links`, `sets` and `baseline` are optional.
2. Each capability has a `name`. Give it a unique `id` in lower case with hyphens. `children` holds the level below. `short` is a shorter name for small spaces.
3. The top level is a domain, the level below it is a group, and the last level is a capability. Groups are optional, and there can be more levels, such as L1 to L5, with branches of different depth.
4. A capability is what an organisation can do, such as "Claims Handling". It is not a department, a system, a project or a step in a process.
5. Every other key on a capability is an attribute: a number, a category, a date as `2026-03-10`, or a list of numbers for a series. Leave out a value that you do not know. Never write "n/a" or 0 for it, and never invent it.
6. `measures` explains attributes: `{ "cost": { "label": "Run cost", "role": "cost", "unit": "million euro" } }`. The roles are maturity, target, importance, cost, people, advantage, assessed, load, partner, decision, risk, aspect, tolerance and restart in hours, and automation and visibility from 0 to 100.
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
