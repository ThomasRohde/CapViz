# Which CapViz layout should be the default?

**Use Flush for new maps. Keep an explicit choice for existing maps.** Six AI reviewers in two independent panels consistently preferred Flush to Stable. Adaptive Flush won some important cases where entire domains could move into a better arrangement. The Auto preview did not outperform Flush on new models. This study leaves the shipping default at Stable.

[Explore all 39 models in the local viewer](http://127.0.0.1:4186/research/gallery/review.html) · [Original results](results/r6-review.json) · [New-model results](results/r6-new-review.json) · [Engine benchmark](RUN6.md)

## Head-to-head results

Each count represents a distinct set of visible alternatives. Two or more of three reviewers had to prefer the same drawing to record a win. An explicit tie is a judgment. Identical SVGs shared a single position on the ballot.

| First layout vs second | Panel | First wins | Second wins | Voted tie | Same drawing |
|---|---|---:|---:|---:|---:|
| Flush vs Stable | Catalog | 60 | 0 | 0 | 0 |
| Flush vs Stable | New models | 37 | 0 | 0 | 0 |
| Flush vs Adaptive | Catalog | 28 | 10 | 0 | 22 |
| Flush vs Adaptive | New models | 17 | 5 | 0 | 15 |
| Adaptive vs Stable | Catalog | 50 | 2 | 5 | 3 |
| Adaptive vs Stable | New models | 35 | 1 | 0 | 1 |

**Why Flush won.** Even bottom edges helped reviewers compare parallel domains, particularly where the content was dense. In the [retail bank](http://127.0.0.1:4186/research/gallery/review.html?model=retail-bank-reference&frame=16:9), all three preferred Flush's eight aligned columns even though it added 288 px below some groups. The earlier edit benchmark also recorded 24.62 px mean motion for Flush, 24.89 for Stable and 25.56 for Adaptive. The visual panel judged fresh layouts only.

![Stable, Flush and Adaptive Flush on the retail bank. The central result has eight aligned columns.](gallery/r6-retail-bank-reference-16x9.png)

**Where Adaptive won.** In [square Fibre connectivity](http://127.0.0.1:4186/research/gallery/review.html?model=telecom&frame=1:1), the panel preferred the four Customer accounts items side by side to a column with 468 px of extra height. In the [wide frame](http://127.0.0.1:4186/research/gallery/review.html?model=telecom&frame=16:9) Flush and Adaptive are identical.

![Stable, Flush and Adaptive Flush on square Fibre connectivity. Adaptive moves the accounts into a compact row.](gallery/r6-telecom-1x1.png)

**Why the frame matters.** The new bakery model has the same four domains in both examples. At [4:3](http://127.0.0.1:4186/research/gallery/review.html?model=bakery&frame=4:3), reviewers preferred the two-by-two sales grid in Flush. At [1:1](http://127.0.0.1:4186/research/gallery/review.html?model=bakery&frame=1:1), all three favored Adaptive's three horizontal bands. The Auto preview selected Adaptive both times.

![Bakery in two frames with Stable, Flush and Adaptive left to right. The upper panel favors Flush and the lower panel favors Adaptive.](gallery/r6-bakery.png)

## How the panels worked

- Three separate agents received only randomized PNG sheets and a common brief to assess hierarchy, scanning, spacing, readability, alignment and balance for business presentation. Three new agents reviewed the second set. All were instances of the same model with separate contexts. Their judgments may be correlated. No human votes were collected.
- All three layouts used the same font, leaf dimensions and scale within a sheet. The reviewer saw A, B and sometimes C. Algorithm names, metrics, earlier judgments and the key were withheld. For triples each drawing occupied each position exactly once across reviewers. Pair positions alternated. Plate order varied per reviewer.
- The original 26 models and 13 new synthetic models ran at 16:9, 4:3, 1:1 and landscape A4. Of 156 settings, 34 were automatic three-way ties. After grouping repeated sets of SVG fingerprints there were 97 distinct comparisons. We collected 291 primary rankings and 12 position-swapped repeats. All repeats reproduced the original ranking. The first-place set was unanimous on 57 of 60 original comparisons and 33 of 37 new comparisons.
- The [first panel](reviews/r6/) and [second panel](reviews/r6-new/) retain their keys, raw rankings and reasons. New models were authored for this study after fixing the second Auto rule. All 13 were included. Both stress posters were judged at overview scale. Tiny labels still need zoom, depth limits or a different output size.

The primary score gives a layout one point per opponent it beats, half for a tie and zero for a loss. Average across opponents and reviewers, then frames, models and families. Repeated settings receive the matching ballot. Automatic ties score 0.5. This keeps prolific families from dominating. The scores below are preference points out of 100, not percentages of first-place votes.

| Choice | Catalog, 20 families | New models, 13 families |
|---|---:|---:|
| Stable | 11.25 | 7.85 |
| Flush | **77.19** | **80.77** |
| Adaptive Flush | 61.56 | 61.38 |
| Archetype lookup, family left out | 75.94 | 80.77 |
| Switch on stretch alone | 72.81 | 77.88 |
| Auto preview with recomposition | 81.35 | 80.45 |
| Best possible choice after seeing votes | 82.60 | 84.94 |

## Six geometric archetypes

[The classifier](../src/research/archetypes.ts) walks the visible tree after collapse and depth settings. It ignores names and IDs, skipping a single enclosing group when identifying peers. Rules apply in table order. These thresholds describe the experiment and need wider testing.

| Archetype | Visible structure | Example | Flush wins / Adaptive wins / same drawing |
|---|---|---|---:|
| Flat list | All top peers are leaves | Book club | 0 / 0 / 24 |
| Large poster | At least 250 leaves | Regional hubs | 8 / 0 / 0 |
| Mixed peers | Top-level leaves and groups coexist | Radio | 12 / 1 / 11 |
| Shallow grid | At most two levels below the wrapper | Theatre | 0 / 1 / 23 |
| Uneven domains | Largest peer has at least three times as many leaves as the smallest | Bakery | 19 / 11 / 6 |
| Nested domains | Remaining deeper structures | Ferry | 14 / 2 / 24 |

This table covers all 156 model and frame settings, including repeated drawings. The two poster models provide limited evidence. A lookup by archetype alone chose the best-scoring layout among other families in that category, falling back to the best fixed choice when fewer than three families remained. It offered no gain over Flush.

## Preparing Auto

The [offline selector](../src/research/archetypes.ts) uses geometry from valid fresh layouts. No production API or saved settings have changed. The viewer reports what the prototype would select.

1. Return Stable for a flat list or three identical drawings. Preserve Flush when Adaptive drops into a lower fitted-type band at 10 or 13 px.
2. The first rule tried Adaptive when Flush doubled any group's natural area or added more than two vertical pitches. Against Flush it improved four catalog settings and worsened eight.
3. The second rule also requires a change in row assignments. It allows Adaptive for uneven domains that reduce free area. This was informed by the first panel. All ten Adaptive wins had involved actual rearrangement. In the original set it improved eight settings and lost none.
4. The second rule was fixed before rendering the new models. On 52 new settings it switched to Adaptive six times, winning three and losing three. The family-weighted difference from Flush was −0.32 points. A descriptive 95% interval from 5,000 whole-family resamples spans −4.49 to +3.85 points. Three gains came from bakery, orchard and observatory. Two losses were the same bakery drawing used at 4:3 and A4. Repair shop supplied the third loss.

**Next implementation decision.** Use Flush as the prior for fresh layouts. Treat row changes as a reason to compare candidates. All 15 Adaptive wins involved new rows, but only 15 of 31 settings with row changes favored Adaptive. Test specific signals for grid completeness, repeated columns and exposed bands on unseen models with human reviewers. Before shipping Auto, gate invalid layouts and fallback results, preserve the current revision during edits unless a measured gain outweighs motion, and record the selected revision, rule version and reason in exported layouts. Keep explicit choices reproducible.

## Reproduce

Run `npm run review:r6` to rebuild the summaries from stored ballots. Run `npm run review:r6:render` with a local Chromium browser to validate the new fixtures and regenerate anonymized sheets in `.tmp/blind-six` and `.tmp/blind-new`. The renderer verifies archived permutations and SVG fingerprints. Keep both manifests and labeled results away from any future blind reviewer. Run `npm run dev` to use the viewer. Select a map to inspect it at native size.
