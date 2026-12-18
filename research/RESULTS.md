# CapViz evaluation

**Historical results.** This report uses Stable for CapViz. Flush is now the default. See the [three-way benchmark](RUN6.md) and [blind visual review](BLIND-REVIEW.md) for the later comparisons and experimental Auto results.

**Use CapViz for general ordered maps and for edits where readers need to keep their bearings.** Compare against Ordered frontier when type size and a parallel stack of peer groups matter. Try Matched rows on modest inputs where the main concern is matching row heights. Check its fallback flag. For the 1,700-leaf map, start at a limited depth and zoom into a group.

[Open the workbench](http://127.0.0.1:4186/) · [Visual chronology](http://127.0.0.1:4186/research/gallery/) · [Review procedure](../docs/evaluation.md) · [Frozen candidate](results/freeze.json)

![Eight held-out domains](gallery/final-contact.png)

## What was measured

The four visual refinement cycles used only the 18 development fixtures. We froze the stable revision, renderer, evaluator, benchmark, settings and corpus before evaluating eight other families. See [the corpus notes](../data/README.md) and [development record](STATUS.md). The four target frames are 16:9, 4:3, square and landscape A4. Each static combination ran three times. The ordered, balanced and Matched rows implementations use the same fixed leaves, ordering and renderer. Frame selection for Matched rows extends the historical width-only contract.

| Split | Models | Algorithm × model × frame cases | Hard failures | Balanced fallbacks | Edit series |
|---|---:|---:|---:|---:|---:|
| [Development](results/development.json) | 18 | 288 | 0 | 12 | 24 |
| [Held out](results/held-out.json) | 8 | 128 | 0 | 0 | 0 |

All 1,248 static layout calls reproduced the same within-case fingerprints. All 24 fresh and incremental series passed validation. All 12 fallbacks were Matched rows on retail banking, community care and the stress tree across four frames. CapViz used no fallback in the benchmark. The spatial audit and fit checks cover the actual returned layouts. A fallback is not evidence that the requested method completed.

Chrome measured [10,160 development text elements](results/c3-type.json) during the typography cycle and [1,140 held-out elements](results/held-out-type.json) after freeze with no overflow beyond the corresponding leaf or title. The held-out labels all fit a single line. This part of the study says little about unfamiliar writing systems, complex scripts or long names. The development checks cover 390 multiline instances. The font profile is an estimate.

## Held-out measurements

Each quality column is an unweighted mean of 32 comparable cells. Time columns use the 96 layout-only samples for each method. “Step” is a height difference between neighbouring siblings, expressed in unscaled layout pixels. The gap column is the area of the largest clear rectangle, averaged across maps. Lower values are preferred for both measures.

| Method | Outer step px | Worst step px | Gap px² | Free area | Shared edges | Frame fill | Fitted type px | Median ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Balanced | 192.0 | 208.5 | 107,689 | 29.7% | 70.6% | 78.9% | 14.83 | 0.10 | 0.21 |
| Ordered | 134.6 | 158.6 | 49,258 | 17.0% | 80.8% | 94.3% | 17.97 | 0.20 | 0.41 |
| Matched | **45.0** | **72.4** | 56,424 | 17.2% | 59.6% | **95.6%** | 17.66 | 12.39 | 191.47 |
| CapViz | 91.5 | 109.1 | **43,254** | **16.0%** | 65.4% | 92.6% | 17.68 | 4.49 | 8.54 |

Relative to Ordered, CapViz improved worst mismatch in 16 cases, tied 13 and worsened three. It reduced the largest gap in 14 cases and enlarged it in six. It lost shared edges in 28 cases. Its mean isolated-row count was 1.59 versus 1.13 for Ordered. Centering an incomplete row can improve perceived balance while losing a measured continuation. Matched rows did best on height mismatch but cost substantially more time. The 68 non-stress development cells for CapViz had a 2.03 ms pooled median and 33.13 ms p95.

## Blind comparisons

We chose the first eligible different frame per held-out family in a [predeclared order](results/freeze.json). All eight had different 16:9 drawings. Each paired image was rendered at a common scale with labels A and B. Two fresh-context AI critics inspected the same randomly assigned sides in different orders, without algorithm names or scores. No human votes were collected. The labelled images linked below always place Ordered on the left.

| Family | Raven | Pine | What the reviewers noticed |
|---|---|---|---|
| [Museum](gallery/held-01.png) | CapViz | CapViz | Collection security centred beneath Storage |
| [University](gallery/held-02.png) | Ordered | Ordered | Four peer headings share a baseline and Admissions stays close to Examinations |
| [Airline](gallery/held-03.png) | Ordered | CapViz | Equal operations columns versus a common lower baseline |
| [Housing](gallery/held-04.png) | Ordered | Ordered | Buildings reads directly from Inspections through Repairs to Renewal |
| [Factory](gallery/held-05.png) | Ordered | Ordered | The three Assembly subgroups are easier to compare in columns |
| [Travel](gallery/held-06.png) | CapViz | CapViz | Parallel service rows align Insurance with Payments |
| [Fibre](gallery/held-07.png) | CapViz | CapViz | Customer accounts sits naturally beside Service operations |
| [Municipality](gallery/held-08.png) | CapViz | CapViz | Centred short rows give three groups a more balanced finish |

The outcome was **9 CapViz, 7 Ordered, no ties or rejections**. Reviewers agreed in seven families. The equal-family net was +0.125 with an exploratory 95% family bootstrap interval of −0.50 to +0.75. Eight related judgments per reviewer are limited evidence. Both reviewers are AI agents using the same platform. The candidate appeared at left in five of eight files and the left side received 11 of 16 votes. Side effects and model preferences are plausible. There is no demonstrated population preference, independent human task accuracy or proof of the promotion criterion proposed in the original research note.

[Randomization manifest](reviews/held/manifest.json) · [Raven](reviews/held/holdout_raven.json) · [Pine](reviews/held/holdout_pine.json) · [Offline analysis](results/preference-summary.json)

![Fibre, with a preference for two rows](gallery/held-07.png)

![Manufacturing, where both reviewers preferred the three Assembly columns on the left](gallery/held-05.png)

The manufacturing result is a warning against ranking by whitespace alone. CapViz reduced the biggest gap from 39,040 to 20,320 px². Moving Quality control beneath Work cells and Finishing changed the visual relationship between peers. Both reviewers preferred the older arrangement. Of 12 decisions where largest-gap area differed, the smaller gap predicted only five preferences. The [mixed resilience map](gallery/c3-06.png) has another unresolved problem. Business Impact Analysis and several recovery leaves appear to float between much taller boxes.

## Editing and stability

Three development edit scripts cross four frames, giving 48 transitions per mode. The table averages transitions equally. The final path column averages the twelve sequence-end paths. The two pipelines replay the entire sequence independently. An earlier choice can make a later step easier or harder.

| Method | Mean move px | Mean unchanged p95 px | Peer retention | Row changes per step | Region changes per step | Final path px |
|---|---:|---:|---:|---:|---:|---:|
| Fresh | 143.28 | 358.76 | 85.3% | 14.58 | 18.83 | 577 |
| Update | 24.89 | 104.48 | 95.3% | 2.15 | 3.10 | 102 |

Mean step movement fell about 83% relative to fresh selection and 45% relative to the previous incremental method. The square bank governance insertion fell from 583.6 to 3.6 px. The [A4 care edit](gallery/c4-06.png) went from zero to 40.7 px after earlier changes. Inserting a capability in a tightly packed ordered grid can force later items to change rows. Stability does not guarantee a fixed location.

The [width study](results/widths.json) used five development families, increasing hard width one pixel at a time from 790 through 810 and from 1190 through 1210. Across 200 transitions there were four movements under fresh layout and three under update. The largest mean movement still reached 347 px in incremental banking. This narrow sample does not estimate jitter for arbitrary resize ranges.

## What did neighbour retention add?

The [controlled comparison](results/neighbours.json) varies only the reservation of child states for neighbouring heights. At the default 24-slot frontier, four of 72 development layouts changed. Three improved their worst step, one tied, and the largest gap grew in three of the four. The widescreen health map benefited. In the square health map the largest clear area grew from 48,960 to 247,520 px². At six slots, 12 of 72 layouts changed, with both wins and losses. Neither setting exhausted the budget. This is limited support for the feature and a reason to keep the control accessible.

![Widescreen and square care maps with neighbour reservation off and on](gallery/final-neighbours.png)

The [October reference](../docs/matched-rows-bank.json) reproduces the 143/144 px feasibility boundary, all six feasible published sizes and the 131 retained and five eligible sizes at 498 px. CapViz matches the 488 × 568 map with a 10 px first-row mismatch. In 40 tiny exhaustive tree and width cases, Ordered matched the minimum attainable height and CapViz stayed within one leaf pitch. This is a regression check on those cases only. The [manual comparison](gallery/final-manual.png) shows a useful contract difference. The September reference can reserve space to align entire columns. CapViz obtains the same 1064 × 624 outside dimensions with tighter groups.

## Performance and limits

[Raw scaling study](results/scaling.json) on Windows, Intel Core Ultra 9 185H, Node.js v25.9.0. Depth-first prefixes of one synthetic tree preserve different amounts of branching. Each operation had a warm-up. Fresh layout has seven measured calls per size and 21 at 1,700 leaves. Other columns use seven. Times vary with machine load and tree shape. Seven-sample p95 is the observed maximum. Rendering here means producing the SVG string. There is no browser painting time in these measurements.

| Leaves | Nodes | Candidates | Work units | Fresh median / p95 ms | Unchanged update median ms | Validation and measures ms | SVG ms |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 135 | 1,488 | 29,880 | 26.15 / 27.97 | 22.83 | 1.20 | 0.24 |
| 250 | 290 | 2,007 | 52,515 | 25.00 / 29.92 | 23.95 | 1.17 | 0.17 |
| 500 | 565 | 3,489 | 112,448 | 64.10 / 72.87 | 61.87 | 2.55 | 0.96 |
| 1,000 | 1,181 | 8,125 | 276,465 | 165.71 / 171.67 | 171.28 | 6.85 | 1.18 |
| 1,700 | 2,012 | 13,381 | 521,285 | 300.15 / 342.95 | 332.43 | 9.30 | 1.55 |

The large search used a peak child frontier of 24, a partial beam of 28 and 99 distinct root sizes. A 500,000-unit limit returned the same valid balanced fallback as a zero-unit limit. The default 800,000-unit limit completed the full search. The final poster is 9,184 × 4,924, giving just 2.44 px text at a 1,600 × 900 full-map fit. [Inspect the whole diagram](gallery/final-enterprise-1700.svg), [the native detail](gallery/final-enterprise-1700-detail.png) and [the reduced-depth view](gallery/final-enterprise-1700-levels.png).

## Practical next work

1. Compare on user-approved real models and collect human parent-finding and edit-reacquisition accuracy. Keep whole families out of calibration.
2. Address mixed leaf and container groups, particularly floating siblings and peer relationships obscured by new row breaks.
3. Add pluggable measured font profiles for complex scripts and cache unchanged subtree alternatives for faster editing. Keep the pure deterministic default.

The [browser run](results/browser.json) verifies the local consumer separately from engine timing. Chrome found zero pixel differences between clean SVG and PNG exports of fibre connectivity at the same raster dimensions. The suite exercised imported revisions, edit replay, overlays, blind review and 17 viewport widths, then checked 115 gallery links and 40 embedded images. All ten sides of five exported comparisons reproduced the recorded model, geometry and SVG fingerprints. See [the reproduction guide](../docs/evaluation.md).
