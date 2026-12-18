# CapViz

CapViz turns an ordered Business Capability Model into a map. It keeps leaf capabilities the same size, preserves business reading order, and can reuse a previous layout so readers can find familiar groups after an edit.

The project includes a deterministic TypeScript layout engine, a command-line tool, and a local visual workbench. The engine has no runtime dependencies.

![CapViz workbench showing a fibre connectivity map with nested network groups, frame controls and equal-sized leaves](research/gallery/m5-workbench.png)

[Workbench guide](docs/workbench.md) · [TypeScript API](docs/api.md) · [Layout algorithm](docs/algorithm.md) · [Evaluation results](research/RESULTS.md)

## Run the workbench

You’ll need Node.js 22 or newer and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [CapViz on localhost](http://127.0.0.1:4186/). If port 4186 is in use, the server takes the next free port and prints the address. Choose one of 26 sample models or use **Import JSON** to open [an example model](examples/fulfilment.json). Models are processed in the browser.

- **Map** lets you change the target frame, set a width limit, collapse groups and export SVG or PNG.
- **Compare** shows two layouts at the same scale. Pan and zoom together, or fit each map independently.
- **Inspect** highlights uneven rows, repeating edges, empty regions, label bounds and movement after edits.
- **Blind review** randomizes the two sides and hides the algorithm names until you record a preference.

## What changes after an edit?

[Open the banking example locally](http://127.0.0.1:4186/?model=retail-bank-reference&compare=stability&step=1&frame=1:1&inspect=movement) after starting the workbench. Both maps add one capability to the same bank. The arrows show how far existing capabilities moved.

![A fresh layout moves most bank capabilities, while reusing the previous geometry keeps nearly all groups in place](research/gallery/m5-bank-edit.png)

In this example, reusing the previous layout reduced mean movement from **583.6 to 3.6 pixels**. The wider map fits a square at a slightly smaller text size. Across [48 edit transitions](research/RESULTS.md#editing-and-stability), mean movement fell from 143.3 to 24.9 pixels.

## Render a map from the command line

These commands render an SVG, save the layout coordinates and validate them against the input. Run `npm run build` first if you haven’t started the workbench.

```sh
node cli/capviz.mjs render examples/fulfilment.json --frame 16:9 --out .tmp/fulfilment.svg
node cli/capviz.mjs layout examples/fulfilment.json --out .tmp/layout.json
node cli/capviz.mjs validate examples/fulfilment.json --layout .tmp/layout.json
```

Open `.tmp/fulfilment.svg` in a browser. Use `node cli/capviz.mjs list` to see the bundled models and `node cli/capviz.mjs --help` for options.

## Use the TypeScript library

Run `npm run examples` for a [complete edit and export example](examples/integrate.mjs). To use CapViz in another project, run `npm run test:package` here. It builds and tests a local archive. In the consuming project, run `npm install /path/to/capviz/artifacts/capviz-0.1.0.tgz`.

```ts
import { frames, layout, renderSvg } from 'capviz'
import { evaluate } from 'capviz/evaluation'

const model = {
  roots: [
    {
      id: 'service',
      name: 'Customer service',
      children: [
        { id: 'intake', name: 'Request intake' },
        { id: 'resolution', name: 'Case resolution' },
      ],
    },
  ],
}

const map = layout(model, { frame: frames['16:9'] })
const { violations } = evaluate(model, map)
if (violations.length) throw new Error(violations[0].message)
const svg = renderSvg(map)
```

Keep IDs stable and pass `previous: map` to the next layout call to reduce movement. The [API guide](docs/api.md) covers absolute and parent-relative coordinates, label fit, search budgets and fallback diagnostics.

## Test and evaluate

```sh
npm test
npm run test:package
npm run test:browser
```

Before the first browser test, install Chromium with `npx playwright install chromium` or set `CAPVIZ_BROWSER` to a local Chrome or Edge executable.

CapViz compares four layout algorithms on the same models and frames. The [evaluation report](research/RESULTS.md) includes the 1,700-leaf stress test, blind AI reviews and cases where an earlier algorithm produced a clearer map. For a visual walkthrough, open the [development gallery](http://127.0.0.1:4186/research/gallery/) while the local server is running.

- [Benchmark corpus and provenance](data/README.md)
- [Metrics, experiment replay and preference calibration](docs/evaluation.md)
- [Prior work](docs/prior-work.md), [original proposal](docs/layout-proposal.md) and [development record](research/STATUS.md)

## License

CapViz is released under the [MIT License](LICENSE). The Capability Layout Lab fixtures retain their [original MIT notice](data/LICENSE-lab.txt).
