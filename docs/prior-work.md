# Business capability layout before Capviz

Research review · 18 December 2026

**Keep several possible shapes for each group until its parent can choose among them.** This is the common idea behind the strongest previous results. The part that varies across products is what makes a shape worth keeping. A slide benefits from frame coverage, a business hierarchy from reading order and alignment, and an edited map from keeping familiar locations.

The closest references are October's **Matched rows** for ordered alignment, **Nendo Capability Atlas** for a reusable fixed-size engine, **Archi Online** for incremental edits, and **Capability Layout Lab** for comparing algorithms. Capviz had no commits or working files at the start of this review.

## A small case that changes the design

The October note selects Matched rows for a single ordered tree with equal leaves, a width limit and tight parent bounds. It groups consecutive leaves, tries alternative grids for leaf-only groups, and combines child shapes into ordered rows. At the root it allows up to one extra leaf height plus one gap above the shortest retained layout. Among those finalists, the worst row-height mismatch comes first, then the sum of mismatches. Area comes fifth.

![The original banking map beside a rerun with one subtree shape removed](matched-rows.svg)

**New check for this review.** In the [27-node banking example](matched-rows-bank.json), Serve Customers can be 336 × 298 or 336 × 354. A rule that discards any shape when another is at least as small in both dimensions would discard the taller option. But Process Payments is 364 px tall. The extra height costs nothing in that row and brings the two lower edges within 10 px.

I ran the reference at a 498 px width limit, then removed only the 336 × 354 profile for `customers` before returning its shapes to the parent. I also ran a version that discarded all dimensionally dominated non-root parent shapes. Both changes produced the same alternative geometry.

| Result | Reference | One shape removed |
|---|---:|---:|
| Serve Customers | 336 × 354 | 232 × 410 |
| Process Payments | 128 × 364 | 128 × 364 |
| First row height difference | 10 px | 46 px |
| Whole map | 488 × 568 | 472 × 614 |

Both layouts preserve order, all 18 leaves at 96 × 48, 8 px gaps or greater, and exact 8 px insets below a 30 px title band. The diagram uses the returned coordinates at the same scale. The reference retained 131 root sizes and five finalists. It has no search budget and measures no text. This example demonstrates a pruning failure for the alignment objective. It cannot establish a universal visual preference.

## Where the approaches came from

Source paths below are relative to the directory containing the Capviz checkout, except for the named downloads. Commit IDs identify the versions inspected.

| Work | What carries forward | Source |
|---|---|---|
| PyBCM and BCM Visualizer | Order-preserving grids, permutations for small groups, aspect-aware flow, and a common interface between layout and rendering. | [PyBCM algorithms](https://github.com/ThomasRohde/PyBCM/blob/master/bcm/LAYOUT.md), [Visualizer layout engines](https://github.com/ThomasRohde/bcm-visualizer/tree/79060df/src/layout) |
| jArchi, BCM CLI, EA Workbench and ECM Studio | Uniform leaf measurement, candidate row widths, splitting containers from runs of leaves, backfilling gaps and penalizing weak final rows. Sorting and backfilling need explicit order rules. | `jarchi-scripting-system/scripts/Build Capability Map.ajs`, `bcm-cli/src/layout`, `ea-workbench/packages/export-core/src/layout`, `ecm-studio/ui/src/components/capability-map-layout.ts` |
| Capability Canvas 1.18 | A grid-constrained balanced layout that scores candidate column counts. The editor handles scoped changes, locks and manual positions. Canvas's balanced grid differs from the lab's balanced row algorithm. | `capability-canvas/src/domain/layout/{engine,packing,gridConstrainedPacking}.ts` at `53d640d3` |
| GCHRP and GCHRP-2 | Generalized Capability Hierarchy Rectangle Packing moved from one local choice per subtree to a bounded set of shapes. A virtual root chooses for the entire forest. | `capability-layout-lab/docs/research/prior-findings.md`, `archi-online/src/model/layout/packed-frontier.ts` |
| Capability Layout Lab, August | Pure algorithms, comparable fixtures, four frame shapes, edit sequences, deterministic hashes and blind comparisons. | `capability-layout-lab/research/STATUS.md` and `research/observations/EXP-002-2026-08-05-interval-threshold.md`. The latter and the sixth algorithm are local changes beyond `ed64d0f`. |
| Archi Online 1.13 | Text-aware shapes, separate geometry and quality selection, and a distinction between Sync and Repack. Sync tries to retain anchors, bands and neighbours. Explicit Repack may move roots. | `archi-online` at `6205a6a`, especially `src/model/layout/packed-*.ts`, `extensions/capability-map/README.md` and `tools/capability-layout-evidence.ts` |
| September fixed-leaf lab and Nendo | A standalone adapter for arbitrary trees, ordered and compact modes, absolute and local coordinates, and a validator. Atlas uses compact 16:9 by default. Camera fit, search and colour changes leave the geometry alone. | `nendo-apps/extensions/bcm-atlas/{layout,layout-profile}.js` and `tools/bcm-atlas/lab-reference-proof.json` at `6aaa5f5` |
| October Matched rows | Explicit preference for neighbouring groups with similar heights, subject to a width limit. Every parent fits its real contents. | `Downloads/Matched rows algorithm for business capability models.md`, especially `distinct`, `orderedRows` and `shapes` |

## What the evidence supports

### Keeping alternatives delivers most of the measured coverage gain

The September archive, `Downloads/bcm-layout-lab.zip`, is a separate Python experiment. It contains seven algorithms, a best-of-seven comparison, a manual example and small solver checks. I recomputed these figures from `results/metrics.csv` across 23 synthetic trees at 16:9. Coverage is total leaf area divided by the area of the smallest enclosing 16:9 frame. It includes unused space outside the root.

| Method | Mean coverage | Models with sibling order inversions |
|---|---:|---:|
| Regular grid | 23.12% | 0 / 23 |
| Ordered shelves with one shape | 25.75% | 0 / 23 |
| Ordered shelves with alternative shapes | 42.10% | 0 / 23 |
| Hybrid of shelves, slicing and MaxRects | 46.01% | 20 / 23 |

Keeping alternative shapes gained **16.35 percentage points** within the ordered methods. The hybrid gained a further 3.91 points and tied or won on 22 of 23 cases. On the 36-leaf gallery, the gap was only 0.25 points. These are geometric measurements. The archive reports no human study. Its exact solver also found a 408 × 408 square for `tiny-mixed-8` where the best heuristic needed 432 × 432.

The separate TypeScript reference, `Downloads/bcm-layout.ts`, implements an adaptation. Its SHA-256 matches Nendo's frozen source hash. Compact mode keeps the ordered result available as a fallback for the geometric objective. That safeguard does not preserve spatial order or prevent movement after edits.

### Rhythm and frame fit can disagree

The August lab's prior findings record Thomas preferring balanced rows when the score favoured mirror symmetry. EXP-002 raised only the threshold for full interval search from 9 to 14 siblings. It removed a staircase of single-item rows on two pressure cases. The uneven forest still favoured balanced rows on orphan counts. The blinded reviewer preferred different banking layouts at A4 and 16:9. There were eight agent judgements and no human votes in that checkpoint, below the planned 40 comparisons.

Archi Online subsequently implemented several ideas still open in the lab. I paired the saved `.capability-layout-evidence/{baseline,improved}/manifest.json` records by case ID. The harness rescored baseline geometry with the current evaluator. Both sets recorded zero hard violations across 142 cases each. Of 57 fresh frontier layouts, 44 reduced raggedness while 35 moved farther from the target aspect ratio. Of 28 preserve cases, 23 reduced drift from the initial positions. These are paired fixture and frame observations, not independent user judgements. The harness uses parent-relative coordinates for drift and estimates text fit only for frontier runs.

## What to try first in Capviz

1. **Start with ordered, equal-size leaves.** Support one root or a forest through an adapter. Keep synthetic layout groups out of the business model. Return explicit coordinate spaces, label-fit diagnostics and reasons for any infeasible width. Make text-aware sizing a separate choice.
2. **Compare three baselines on identical inputs.** Use balanced rows for speed, the Nendo ordered engine for frame coverage, and Matched rows for alignment. Test compact mode separately when reordering is permitted. A hard width limit and a target aspect ratio answer different questions.
3. **Bound the search without losing useful heights.** Try retaining representatives by height range alongside the smallest shapes. Check the banking example above, awkward sibling counts, mixed depths, uneven roots and the 1,700-leaf synthetic tree. Measure candidate counts and runtime alongside fit, alignment and order.
4. **Separate fresh layout from edits.** Compare movement in absolute coordinates as well as within each parent. Include insertion, rename, reparenting and a new root. Verify text in the intended renderers and use blind comparisons before choosing a visual default.

## Verification scope

I ran the August lab's deep validation and four layout contract tests against its existing compiled output, including 6 algorithms × 5 datasets × 4 frames. All passed. The September archive matched all 84 listed checksums. The standalone TypeScript reference passed 10 self-tests and Nendo passed 5 parity tests. I replayed Matched rows at six feasible widths, checked geometry, sibling order, repeatability and input preservation, and confirmed rejection at 143 px. The JSON fixture records the expected sizes, with `null` for infeasibility.

The Archi Online and September benchmark figures come from saved runs. I did not repeat the benchmark timings, exact solver runs or human preference studies. The downloads and adjacent repositories remain in their original locations.
