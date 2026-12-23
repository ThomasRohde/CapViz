# Evaluating a layout

Look at the actual map at presentation scale and at native type size. A scalar score cannot establish that the grouping reads properly. The evaluator exposes each measure, its location where possible, and a priority order for review.

## Validation and review order

Call `evaluate(model, layout, previous?, constraints?)` for `{ violations, analysis }`. The independent [validator](../src/evaluation/check.ts) rebuilds the visible hierarchy and compares the complete set of IDs. It checks finite coordinates, parents, levels, leaf sizes, text content, measured lines and bounds, relative offsets, enclosing dimensions, insets, minimum gaps, overlap, maximum width, optional exact placements and reading order reconstructed from the coordinates. It also checks stored row indices. Label overflow remains inspectable. Other hard violations suppress secondary analysis. For trusted valid layouts, `geometry(layout, previous?)` computes the measurements directly.

`assess(layout, analysis, violations)` returns ordered `levels`, the first level needing review and a `comparable` flag. A fallback is marked separately even if it is valid. These are diagnostic thresholds chosen for this product. They are not accessibility standards.

| Priority | What triggers review |
|---|---|
| Correctness | Any hard violation |
| Reading | Fitted type below 10 px needs zoom. Below 13 px calls for a small-type check. Estimated clearance under 1 px is tight |
| Composition | Outer mismatch greater than a leaf pitch, largest empty rectangle greater than 10% of the map, or any narrow isolated row |
| Continuity | p95 movement of unchanged items exceeds one leaf width |
| Detail | Mean row-width variation above 15%, mean fragmentation above 40% or frame fill below 70% |

Later levels never cancel earlier issues. These gates direct attention after layout. The [search selector](algorithm.md) uses cheaper related tests while many alternative shapes still compete.

## Reading the numbers

- **Row step** is the tallest minus shortest sibling height in each row. Report the maximum across the map, the maximum at the first real grouping, the sum, and p90 of inner-group maxima. **Width variation** averages absolute deviation from a group's mean row width divided by its content width. **Outline loss** is the fraction outside the height-weighted row-width envelope at the outer level. It can miss holes under short neighbours.
- **Singletons** count one-item rows in groups of at least four. **Orphan rows** require one item spanning at most 60% of the group width and a neighbouring multi-item row. A deliberate single column is not an orphan. Neither measure proves a better arrangement exists.
- **Shared edges** are exact left and right edge coincidences between adjacent rows, normalized by the larger edge count per row pair. **Cross-level** tests child edges in one row against the other row in both directions. Null means no opportunity. The overlay marks vertical continuations, violet cross-level continuations and horizontal row starts.
- **Space** assigns half a gutter to each neighbouring box, clips it to the content bounds and uses a compressed coordinate grid. A histogram finds the largest empty axis-aligned rectangle. Four-connected free cells give components. Fragmentation is one minus largest component area divided by total free area, zero when completely filled. Free area summed across groups excludes their nested contents, titles and declared insets. It is normalized by the whole map area. The overlay shows the largest clear rectangle per group. Significant gaps count groups with one at least half the area of a leaf.
- **Hierarchy and type** use visible depth, title clearance, inset in font units, multiline count and conservative centred text clearance. Fitted type is `fontSize × min(frame.width / width, frame.height / height)`. Frame fill uses map extent divided by the smallest enclosing frame area. Leaf coverage uses total visible leaf area as the numerator. The browser check measures actual SVG text boxes with `getBBox()` against their leaf or title band.
- **Movement** compares the centres of common IDs, in absolute and parent-local coordinates. p95 excludes renamed and reparented items. Mean motion includes all common IDs. A row change also counts a changed parent. Region changes use a normalized three-by-three partition. Neighbours are immediate horizontal peers and the closest centre in the row above and below. Retention uses surviving directed links. **Drift** compares against step zero. **Path** sums the intervening distances and averages over nodes common to start and end. A disappeared ID has no movement across an absent step.
- **Cost** includes layout timing, charged work, generated candidates, pruned shapes, height requests satisfied by reserve slots, peak retained child alternatives and peak partial beam. The Matched rows recurrence can have much larger exact frontiers. Inspect reasons and fallback status before comparing.

## Run 6 comparisons

The [original blind review](../research/BLIND-REVIEW.md) covers the catalog and 13 synthetic models. Use `npm run review:r6` to replay the stored rankings or `npm run review:r6:render` to regenerate the anonymous images. Its Auto preview predates the shipped experimental rule.

### Auto v1

The [prospective study](../research/auto-study/README.md) tested the frozen [selection rule](algorithm.md#experimental-auto) on 72 different synthetic families. Three independent AI reviewers judged 15 distinct switches and a separate diagnostic sample. Auto kept Flush in 272 of 288 settings. Reviewers preferred the change in 12 of 15 distinct pairs. The family-weighted signed preference was +2.78 points, with a 95% family bootstrap interval of +0.46 to +5.56. Only 11 families changed. These results cover fresh layouts and AI preferences.

Run `npm run verify:auto` to check the original lock files and model fingerprints, replay all 288 engine choices, compare their measurements and SVG fingerprints with the frozen predictions, and rescore the anonymous ballots. The CI workflow runs this check on every push to main. Use `node tools/auto-study/render.mjs` after building to regenerate the 43 labelled comparison plates.

The outer map must hug the forest in every revision. For Flush and Adaptive Flush, the validator [rebuilds natural sizes](../src/core/fit.ts) from leaf dimensions and spatial rows, bottom up. It checks each `fit` and the outer dimensions independently of the search. Only imported manual maps can request loose interior insets.

Use **Inspect → Stretched groups** to see a dashed border around expanded groups and shading for added height. `stretchedGroups` counts expanded boxes. `maxAddedHeight` and `maxAddedWidth` measure the largest change from natural dimensions. `maxAreaRatio` is the maximum visible area divided by natural area for a single group, with 1 for an unstretched map. Shared edges and row steps describe the visible result. A straight edge may hide a large unused band.

Run `npm run verify:freeze` to check the [current source and data snapshot](../research/results/auto-v1-freeze.json). Run `npm run verify:r6` to also replay 468 fresh drawings and 144 edit drawings. Replay uses the implicit default for Flush and explicit revisions for Stable and Adaptive. It checks validation, fallback and SVG fingerprints, plus geometry fingerprints where recorded.

The [original Run 6 snapshot](../research/results/r6-freeze.json) belongs to [commit a1935d9](https://github.com/ThomasRohde/CapViz/tree/a1935d9ea4ac00415066d8b043409dc12624b67c), before the default changed. The [earlier snapshot](../research/results/freeze.json) predates Run 5. With a local browser available, `npm run benchmark:r6` regenerates [the measurements](../research/results/r6.json) and eleven common-scale comparisons in `research/gallery`. The [Run 6 report](../research/RUN6.md) describes the paired protocol.

## Running the measurements

Build first. The following commands preserve the recorded results and write new benchmark runs to `.tmp`.

```sh
npm run build
node cli/capviz.mjs benchmark --split development --repeat 3 --out .tmp/dev.json
node cli/capviz.mjs benchmark --split held-out --repeat 3 --out .tmp/held.json
node cli/capviz.mjs benchmark --fixture enterprise-1700 --frame 16:9 --algorithm capviz --repeat 7 --out .tmp/stress.json
node tools/type-study.mjs held-out flush .tmp/held-type.json
node tools/replay.mjs path/to/experiment.json
```

The `type-study` command measures text in Chromium, so [install the browser](engine.md#test-and-evaluate) first. The last command replays an experiment that you exported from the workbench.

The CapViz benchmark now uses Flush by default. To reproduce a Stable layout for comparison, run `node cli/capviz.mjs layout --fixture telecom --revision stable`. The three-way benchmark pins each revision explicitly.

The benchmark records unrounded samples, per-cell medians, nearest-rank p95, model and geometry fingerprints, resolved settings, environment and diagnostics. Repeated calls must agree. Timing covers layout only. The optional CLI algorithm list selects static cells. Edit trajectories, when available, always compare fresh and incremental CapViz. The split default is development. An explicit fixture bypasses the split filter.

`node tools/investigate.mjs` rewrites the dedicated scaling, neighbour and width studies under `research/results`. `node tools/final-plates.mjs`, `node tools/control-plates.mjs` and `node tools/edits.mjs` regenerate the corresponding PNG plates. Use a new experiment ID for new paired studies. For example, `node tools/compare.mjs pilot ordered stable port museum@A4` creates labelled controls in the gallery and randomized A/B plates under `research/reviews/pilot`. The manifest contains the side key and must stay hidden from reviewers.

## Blind preference calibration

A workbench experiment stores each input model, variant, settings, complete layout, previous geometry when present, analysis, timing and identifiers. It also records the camera and active layers separately from geometry. The replay tool verifies the model, geometry and SVG fingerprints. These short fingerprints identify results within this lab and are not security checks.

The review page masks algorithms and metrics until a response. It randomizes sides and locks the drawings to common scale. The first pair uses the two algorithm selections for the current model, regardless of a previous edit comparison. Further pairs shuffle other catalog models at the same frame and dimensions, excluding the full stress poster. The fixed hand reference is a one-model study. Use a separate reviewer who has not seen the candidates if masking matters. There is no safeguard against a reviewer recognizing a drawing.

Each vote records the declared human or AI role, anonymous session ID, model family and split, paired drawing IDs, settings, measurements, reasons, strength and elapsed time. The review storage key is `capviz.reviews.v1`. Export the log before clearing browser storage. The preference log excludes raw models. Record provenance separately if the same person uses more than one session.

```sh
node tools/preferences.mjs votes.json --role human --candidate flush --control ordered
node tools/preferences.mjs research/reviews/held/holdout_raven.json research/reviews/held/holdout_pine.json --role agent --candidate capviz --split held-out --out .tmp/agent-review.json
```

The default comparison is Flush against Ordered frontier. The saved variant key `capviz` continues to mean Stable in preference logs, including archived votes. Use `--candidate flush --control capviz` when analysing Flush against Stable. The engine’s `algorithm: 'capviz'` is a separate setting that supports all three revisions. For new Auto votes against the default use `node tools/preferences.mjs votes.json --candidate auto --control flush`. Identical images are skipped, so these votes describe changed drawings only.

Pass multiple export paths to combine sessions. The default role is human. A repeated pair for the same reviewer and drawing pair is excluded after the first response and checked for agreement after undoing the side randomization. Ties and rejections remain in the denominator of `(wins − losses) / original judgments`. The report averages those net values equally across families. The exploratory interval resamples entire families 5,000 times with a fixed seed. Strength and timing are preserved in raw records and do not weight votes.

The predictor table compares each single metric with decisive choices, skipping missing values, numeric ties and undecided votes. It reports agreement and counterexamples. Review disagreements visually before changing any ranking rule. For a future human study, reserve unseen model families and ask independent readers to identify parents, locate capabilities and find them after edits. Record time and correctness alongside preference. Assess a proposed ranking on different families from those used for tuning. Keep feasibility and label fit as hard gates.
