# Run 6 · Adaptive Flush

**Publication update.** Following the [blind visual review](BLIND-REVIEW.md), Flush became the default. Stable and Adaptive Flush remain selectable. Auto remains experimental. The measurements below describe the original three-way benchmark.

**Run 6 findings.** Adaptive preserved the exact Flush drawing in 63 of 104 fresh comparisons. On the other 41 it reduced the largest group expansion every time. The tradeoffs were fewer shared edges on average, an extra small-type warning and slightly more movement after edits.

[Open the comparison locally](http://127.0.0.1:4186/?model=telecom&frame=1:1&baseline=flush&compare=adaptive&inspect=stretch) · [All plates](http://127.0.0.1:4186/research/gallery/#r6) · [Measurements](results/r6.json) · [Source snapshot](results/r6-freeze.json) · [Algorithm](../docs/algorithm.md#adaptive-flush-run-6)

![The comparison inspector shades extra height beneath the contents of each expanded group.](gallery/r6-inspector.png)

The square Fibre connectivity map shows why we need two measurements. Both candidates align every row. Flush adds 468 px below Customer accounts. Adaptive puts the four accounts capabilities together in one row and adds at most 60 px anywhere. The tradeoff is visible at the target size. Text shrinks from 16.1 to 15.1 px and shared edges fall from 95.7% to 66.7%. In the [wide frame](gallery/r6-telecom-16x9.png), Adaptive and Flush produce identical drawings.

## What changed

Run 5 aligns every row containing a group after choosing a plan. Run 6 compares projected alternatives, including local substitutions of domain shapes. It keeps a fully aligned leading plan if expansion stays within limits. Otherwise it weighs unused space, row steps, column consistency, repeated edges, area growth and the cost of fitting the target frame. The final boxes gain at most one vertical pitch, half a horizontal pitch and 50% area. An added group can also wrap onto a new row when replaying an edit.

Two validation failures were reproduced before the change. Adding 900 px to the outer height passed, as did assigning an expanded group a fictitious 9,000 × 9,000 natural size. The validator now checks the actual root envelope, reconstructs the natural tree from spatial bands and compares every recorded `fit` with that reconstruction. The updater rejects malformed natural sizes before reuse. Regression tests also cover plausible one-pixel changes, missing values, surplus metadata and simultaneous enlargement of a root and its canvas.

## Fixed comparison protocol

- Compare `stable`, `flush` and `adaptive` on all 26 fixtures at 16:9, 4:3, 1:1 and landscape A4. Each of the 104 combinations contributes equally to fresh-map means. Follow each revision through its own 48 edit transitions. Do not mix edits and fresh layouts.
- For each of 456 revision and state combinations, warm up once and measure three more complete layouts. Require deep equality, zero violations and no fallback. Rotate revision order across cells. Measure layout separately from validation, rendering and browser inspection.
- Render all 456 maps in Chromium and check each text box against its leaf or title band with 0.01 px tolerance. **42,996 boxes passed**, including 33,900 on fresh maps and 9,096 on edits. All repeats matched. No geometry violations or fallbacks occurred.
- The development set contributes 72 cases. The eight families originally held out contribute 32. Both sets were inspected during development of this comparison. Treat them as historical replays. The example images were selected to show gains and failures. No blind or human preference votes were collected.

## Fresh layouts

Each row reports a mean over 104 cases unless marked otherwise. A row step is the difference between tallest and shortest siblings in one horizontal band. The largest clear rectangle is measured after accounting for gutters, then divided by that map's area to keep the poster from dominating the mean.

| Measure | Stable | Flush | Adaptive Flush |
|---|---:|---:|---:|
| Largest clear rectangle, share of map | 4.77% | 3.44% | 3.55% |
| Total free area | 12.91% | 11.74% | 11.24% |
| Largest outer step | 78.35 px | 7.96 px | 46.85 px |
| Worst step at any depth, median | 72 px | 0 px | 0 px |
| Shared edges | 68.96% | 70.47% | 68.09% |
| Fragmentation | 0.203 | 0.214 | 0.211 |
| Frame fill | 90.27% | 90.27% | 89.66% |
| Fitted type | 20.32 px | 20.32 px | 20.28 px |
| Cases with type below 13 px | 8 | 8 | 9 |
| Cases with more than 72 px of added height | 0 | 25 | 0 |
| Cases with at least one group doubled in area | 0 | 10 | 0 |
| Maximum group area / natural area | 1.00× | 3.86× | 1.44× |
| Maximum height added | 0 px | 2,100 px | 72 px |
| Layout time, median of cell medians | 3.80 ms | 3.92 ms | 4.06 ms |

**Paired results matter.** Adaptive changed row assignments in 17 cases. Against Stable, the largest clear rectangle as a share of the map got smaller in 41 cases, stayed equal in 56 and grew in 7. Against Flush the counts were 10, 66 and 28. Adaptive matched Flush's worst row step in 80 cases and left larger steps in 24. It rarely wins on strict alignment.

Total free area can fall when extra space becomes a title or inset. It can also hide a few large improvements among many small regressions. Adaptive reduced free area versus Flush in 14 cases, tied in 64 and increased it in 26. Inspect the shaded expansions and the largest clear rectangle together.

| Split | Cases | Stable gap share | Flush | Adaptive |
|---|---:|---:|---:|---:|
| Development | 72 | 4.23% | 3.10% | 3.42% |
| Historical held-out families | 32 | 5.98% | 4.20% | 3.86% |

## Reading the renders

All comparison plates use Stable on the left, Flush in the middle and Adaptive Flush on the right, with one scale across the plate. Select an image for a closer look.

[![Energy networks. Generation spans the top of the Adaptive map, with Asset care on the bottom.](gallery/r6-grid-4x3.png)](gallery/r6-grid-4x3.png)

**Energy networks, 4:3.** Flush adds 408 px below Asset care. Adaptive turns the four tasks into a separate row. The largest clear rectangle falls from 134,128 px² in Stable and 71,104 in Flush to 30,720. The remaining bottom-right opening and the smaller type are the cost of that choice.

[![Fibre connectivity. The right map replaces the bank of four columns with three rows.](gallery/r6-telecom-1x1.png)](gallery/r6-telecom-1x1.png)

- [Community health services](gallery/r6-care-1x1.png) gains a coherent upper half without doubling any group's area. Fitted type slips from 13.67 to 12.92 px, the one new fresh-map reading warning.
- [Retail bank](gallery/r6-retail-bank-reference-16x9.png) keeps eight equal columns. Flush gives a stronger rectangular outline. Adaptive leaves a 216 px step to avoid large internal bands.
- [Precision manufacturing](gallery/r6-factory-1x1.png) moves Product management and Procurement into their own rows. [Airline operations](gallery/r6-airline-16x9.png) shows an alignment that already fits the limits.
- [Mixed leaves and groups](gallery/r6-mixed-shape-pressure-16x9.png) still leaves isolated capabilities beside taller groups. The empty band inside Resilience Governance disappears, but the leaves remain exposed.
- [The 1,700-leaf poster](gallery/r6-enterprise-1700-16x9.png) still needs zoom or depth reduction. Fitted type is about 2–2.4 px at these targets. Adaptive retains a 2,100 px internal step on each frame. This explains much of the difference between its mean worst step of 121.85 px and median of zero.

## Editing

| Mean across 48 transitions | Stable | Flush | Adaptive Flush |
|---|---:|---:|---:|
| Movement of common nodes | 24.89 px | 24.62 px | 25.56 px |
| Per-edit p95 for unchanged nodes | 104.48 px | 100.78 px | 103.00 px |
| Row or parent changes | 2.15 | 2.21 | 1.94 |
| Neighbours retained | 95.28% | 95.28% | 95.52% |
| Largest clear rectangle, share of map | 4.19% | 3.25% | 4.60% |

Adaptive moved common nodes less than Stable in 14 edits, equally in 24 and more in 10. Against Flush the counts were 6, 33 and 9. The same change can behave very differently by frame.

- [Add Research partnerships on A4](gallery/r6-care-A4-edit.png). Adaptive wraps the new group and leaves existing nodes in place. Stable moves them 40.72 px and Flush 44.01 px on average.
- [Add Research partnerships in a square](gallery/r6-care-1x1-edit.png). Adaptive changes the arrangement and moves common nodes 186.94 px, versus 112.47 for Stable and 109.57 for Flush. [Inspect the movement](http://127.0.0.1:4186/?model=care&step=5&frame=1:1&baseline=flush&compare=adaptive&inspect=movement).

## Reproduce

With dependencies installed and a Chromium browser available, run the following from the repository root. The benchmark rewrites the results JSON and eleven comparison plates. The inspector image is a separate workbench capture.

```sh
npm run verify:r6
npm run benchmark:r6
npm run verify:r6
```

The [harness](../tools/run6.mjs) records complete case identifiers, dimensions, geometry and SVG fingerprints, timing samples, paired counts and split summaries. Measurements used Node 25.9.0 and Chromium 159.0.8154.107 on Windows. Local timings are indicative. The [original freeze](results/freeze.json) still describes the implementation before Run 5. Run 6 has its own 57-file record.

The [57-file study snapshot](results/r6-freeze.json) is reproducible at [a1935d9](https://github.com/ThomasRohde/CapViz/tree/a1935d9ea4ac00415066d8b043409dc12624b67c). The [63-file snapshot](results/flush-default-freeze.json) records the first publication with Flush as default. The current `verify:r6` checks the [Auto v1 snapshot](results/auto-v1-freeze.json) and replays all 612 drawings, including the later blind review models. It omits the revision for Flush to test the default.
