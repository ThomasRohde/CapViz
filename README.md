# CapViz

[Open the workbench](https://thomasrohde.github.io/CapViz/workbench/) · [Explore live examples](https://thomasrohde.github.io/CapViz/#examples) · [Research gallery](https://thomasrohde.github.io/CapViz/research/gallery/)

CapViz turns an ordered Business Capability Model into a map. It keeps leaf capabilities the same size, preserves business reading order, and can reuse a previous layout so readers can find familiar groups after an edit.

**Flush is the default** in the TypeScript library, CLI and workbench. It lines up the bottoms of neighbouring groups and extends group rows to their parent’s edges. Leaves keep their size. The engine is deterministic and has no runtime dependencies. Choose **Auto · Experimental** to let CapViz switch to Adaptive Flush when a wider row improves the map.

![CapViz with Flush selected. On the fibre connectivity map, Network design and Network build share a lower edge, as do Service operations and Customer accounts.](research/gallery/flush-workbench.png)

[Workbench guide](docs/workbench.md) · [TypeScript API](docs/api.md) · [Layout algorithm](docs/algorithm.md) · [Blind visual review](research/BLIND-REVIEW.md)

## Run the workbench

Use the [hosted workbench](https://thomasrohde.github.io/CapViz/workbench/) without installing anything. For a local copy, use Node.js 22 or newer and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [CapViz on localhost](http://127.0.0.1:4186/). If port 4186 is in use, the server takes the next free port and prints the address. Choose one of 26 sample models or use **Import JSON** to open [an example model](examples/fulfilment.json). Models are processed in the browser.

- **Map** lets you change the target frame, set a width limit, collapse groups and export SVG or PNG.
- **Compare** shows two layouts at the same scale. Pan and zoom together, or fit each map independently.
- **Inspect** highlights uneven rows, repeating edges, stretched groups, empty regions, label bounds and movement after edits.
- **Blind review** randomizes the two sides and hides the algorithm names until you record a preference.

## Compare Stable, Flush and Adaptive Flush

In the [blind visual study](research/BLIND-REVIEW.md), two panels of three AI reviewers judged 97 distinct comparisons. By majority, Flush beat Stable in all 97. Against Adaptive Flush, it won 45 and lost 15. The other 37 produced identical drawings for those two revisions. These are AI preferences. Human reader testing is still open.

- **Flush** aligns group edges. Turn on **Inspect → Stretched groups** to see how much height each group gained.
- **Stable** keeps each group close to its contents. Select it to reproduce maps made with the previous default.
- **Adaptive Flush** can move groups to a new row when full alignment leaves large gaps. Choose **06 · Adaptive Flush** to try it.

## Try experimental Auto

[Compare Auto and Flush on a square map](https://thomasrohde.github.io/CapViz/workbench/?model=telecom&frame=1:1&baseline=flush&compare=auto&inspect=report). Click pane B to inspect Auto’s decision. **Customer accounts** gets a row of its own, saving the equivalent of 4.37 leaf boxes across the map. [Change to widescreen](https://thomasrohde.github.io/CapViz/workbench/?model=telecom&frame=16:9&baseline=auto&compare=flush&inspect=report) and Auto keeps Flush.

![The workbench compares Flush with Auto. The inspector explains why Adaptive Flush moves Customer accounts to the bottom.](research/gallery/auto-workbench.png)

Auto compares two fresh layouts. It switches only when a wider row reduces a group’s expansion, adds a domain row, saves at least one leaf area and preserves the fitted text band. An edit with `previous` keeps the prior Flush or Adaptive Flush choice. [Read the selection rule](docs/algorithm.md#experimental-auto).

In a [blind review of 72 new synthetic families](research/auto-study/README.md), Auto changed 16 of 288 settings. Three AI reviewers preferred Auto in 12 of the 15 distinct changes. All three losses were unanimous. Flush remains the default.

```sh
node cli/capviz.mjs layout --fixture telecom --frame 1:1 --revision auto --out .tmp/auto.json
node cli/capviz.mjs render --fixture telecom --frame 1:1 --revision auto --out .tmp/auto.svg
```

The layout JSON records `auto.selected`, `auto.reason` and the comparison measurements. Run `npm run examples` for a [two-frame example](examples/auto.mjs) that writes both maps as JSON and SVG.

### Compare individual revisions

[Compare Flush with Adaptive Flush](https://thomasrohde.github.io/CapViz/workbench/?model=telecom&frame=1:1&baseline=flush&compare=adaptive&inspect=stretch) · [See the three-way study](research/RUN6.md) · [Browse the renders](https://thomasrohde.github.io/CapViz/research/gallery/#r6)

![Stable, Flush and Adaptive Flush on square Fibre connectivity. Adaptive moves Customer accounts to its own row.](research/gallery/r6-telecom-1x1.png)

Use `layout(model)` for Flush. To choose another revision, pass `{ revision: 'auto' }`, `{ revision: 'stable' }` or `{ revision: 'adaptive' }` as the second argument. The CLI accepts the same names with `--revision`.

## What changes after an edit?

[Open the banking example](https://thomasrohde.github.io/CapViz/workbench/?model=retail-bank-reference&compare=stability&step=1&frame=1:1&inspect=movement). Both maps add one capability to the same bank. The arrows show how far existing capabilities moved.

![A fresh Flush layout moves most bank capabilities, while reusing the previous geometry keeps nearly all groups in place](research/gallery/flush-bank-edit.png)

In this example, reusing the previous Flush layout reduced mean movement from **592.2 to 3.3 pixels**. The wider map fits a square at a slightly smaller text size. Across [48 edit transitions](research/RUN6.md#editing), mean movement with a previous Flush layout was 24.62 pixels.

## Render a map from the command line

These commands render an SVG, save the layout coordinates and validate them against the input. Run `npm run build` first if you haven’t started the workbench.

```sh
node cli/capviz.mjs render examples/fulfilment.json --frame 16:9 --out .tmp/fulfilment.svg
node cli/capviz.mjs render examples/fulfilment.json --revision stable --out .tmp/stable.svg
node cli/capviz.mjs layout examples/fulfilment.json --out .tmp/layout.json
node cli/capviz.mjs validate examples/fulfilment.json --layout .tmp/layout.json
```

Compare `.tmp/fulfilment.svg` with `.tmp/stable.svg`. In Flush, the Dispatch group extends to the bottom of Order management. Use `node cli/capviz.mjs list` to see the bundled models and `node cli/capviz.mjs --help` for options.

## Use the TypeScript library

Run `npm run examples` for a [complete edit and export example](examples/integrate.mjs). It saves all three original layouts as SVGs in `.tmp/example/`, then adds Returns handling and writes the updated Flush map, model and coordinates.

To use CapViz in another project, run `npm run test:package` here. It builds and tests a local archive. In the consuming project, run `npm install /path/to/capviz/artifacts/capviz-0.1.0.tgz`.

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
        { id: 'review', name: 'Quality review' },
      ],
    },
    {
      id: 'support',
      name: 'Technical support',
      children: [
        { id: 'triage', name: 'Triage' },
        { id: 'repair', name: 'Repair' },
      ],
    },
  ],
}

const map = layout(model, { frame: frames['16:9'] })
const { violations } = evaluate(model, map)
if (violations.length) throw new Error(violations[0].message)
const svg = renderSvg(map)

// Opt in for a fresh comparison. The selected drawing is already in the result.
const automatic = layout(model, { revision: 'auto', frame: frames['1:1'] })
console.log(automatic.auto?.selected, automatic.auto?.reason)
```

Keep IDs stable and pass `previous: map` to the next layout call to reduce movement. The [API guide](docs/api.md) covers absolute and parent-relative coordinates, label fit, search budgets and fallback diagnostics.

## Test and evaluate

```sh
npm test
npm run test:package
npm run test:browser
npm run verify:auto
npm run verify:r6
```

Before the first browser test, install Chromium with `npx playwright install chromium` or set `CAPVIZ_BROWSER` to a local Chrome or Edge executable. Run `npm run screenshots` to refresh the README and workbench guide images.

`npm run verify:auto` verifies all 288 decisions, geometry measurements and rendered SVG fingerprints against the frozen study, then replays the ballots. `npm run verify:r6` checks the [current source snapshot](research/results/auto-v1-freeze.json) and replays all 612 historical drawings. The [earlier evaluation](research/RESULTS.md) covers the four algorithms with Stable as the CapViz revision. For a visual walkthrough, open the [development gallery](https://thomasrohde.github.io/CapViz/research/gallery/).

- [Benchmark corpus and provenance](data/README.md)
- [Metrics, experiment replay and preference calibration](docs/evaluation.md)
- [Prior work](docs/prior-work.md), [original proposal](docs/layout-proposal.md) and [development record](research/STATUS.md)

## GitHub Pages

Run `npm run preview:pages` to preview the [landing page](https://thomasrohde.github.io/CapViz/), workbench and gallery together at [localhost](http://127.0.0.1:4187/CapViz/). Use the address printed by the server if the port is busy. The build in `.tmp/pages/CapViz/` uses the compiled engine, local fixtures and self-hosted assets.

`npm run test:pages` exercises the deployed directory structure with Playwright. [GitHub Actions](.github/workflows/ci.yml) tests the site on pull requests and deploys the tested artifact from `main`.

## License

CapViz is released under the [MIT License](LICENSE). The Capability Layout Lab fixtures retain their [original MIT notice](data/LICENSE-lab.txt). The landing page includes DM Sans from Fontsource under the [SIL Open Font License](site/fonts/LICENSE).
