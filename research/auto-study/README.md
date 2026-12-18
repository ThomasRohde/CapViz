# Auto versus Flush on unseen model families

**The frozen Auto rule improved the panel’s average preference on this sample.** The panel preferred Auto in 12 of 15 distinct changes. All three losses were unanimous. Keep Flush as the default and Auto experimental. The most useful next test is a human review of alignment and navigation on new models, including ones from real organizations.

[15 visual comparisons](#all-15-distinct-changes) · [28 diagnostic pairs](#what-auto-passed-over) · [Protocol](PROTOCOL.md) · [Reproduction](#reproduction) · [Original hypothesis](../AUTO-GEOMETRY.md)

## Result

| Outcome | Observed |
| --- | ---: |
| Synthetic families, one model each | 72 |
| Model and frame settings | 288 |
| Same drawing as Flush | 272 (94.4%) |
| Different drawing | 16 settings in 11 families |
| Settings favoring Auto / Flush | 13 / 3 |
| Distinct comparisons favoring Auto / Flush | 12 / 3 |
| Individual votes on those 15 comparisons | 33 / 12 |
| Net signed preference over all settings | **+2.78 points** |
| 95% family bootstrap interval | **+0.46 to +5.56 points** |
| Two-sided exact family sign-flip p | 0.043 |

The primary measure assigns +1 to an Auto vote, −1 to a Flush vote and zero to ties, rejections and identical drawings. The 15 distinct pairs produced nine unanimous Auto wins, three 2–1 Auto wins and three unanimous Flush wins. Bike courier produced the same pair at 4:3 and A4. Its three Auto votes count once in the distinct review and apply to both settings in the primary measure. The signed total is +24 across 864 reviewer and frame positions. This measures preference, not the percentage of maps improved.

The interval uses 10,000 resamples of whole families within each archetype. Eight families had a positive net score, two a negative score and 62 zero. Translation bureau had one win and one loss. The exact test flips signs of the ten nonzero family totals. The interval clears the [predeclared lower bound](PROTOCOL.md#endpoints), narrowly. Three independent agent contexts used the same underlying model. The uncertainty calculation represents variation among these synthetic families. It does not account for different human readers or organizations.

## Coverage by archetype

Each row covers 12 families × four frames. Wins and losses count distinct pairs. Net points include unchanged drawings.

| Archetype | Settings changed | Families affected | Auto wins | Flush wins | Net points |
| --- | ---: | ---: | ---: | ---: | ---: |
| Flat list | 0 / 48 | 0 | 0 | 0 | 0.00 |
| Shallow grid | 5 / 48 | 3 | 2 | 2 | +0.69 |
| Mixed peers | 1 / 48 | 1 | 1 | 0 | +2.08 |
| Uneven domains | 3 / 48 | 3 | 3 | 0 | +4.86 |
| Nested domains | 7 / 48 | 4 | 6 | 1 | +9.03 |
| Large poster | 0 / 48 | 0 | 0 | 0 | 0.00 |

**Nested domains supplied the clearest gain.** Moving a group gave its children natural columns or matching rows. Shallow grids were less convincing. In two cases the new arrangement broke continuous rows. Translation bureau shows why frame geometry matters. The same three reviewers preferred different revisions at different aspect ratios.

**Flat lists and large posters tell different stories.** The two underlying layouts were identical for all 48 flat settings. They differed for every poster setting, but the selector always retained Flush. The reviewers rejected both drawings in all three sampled poster comparisons because labels were too small. For a poster, limit visible depth or zoom before judging individual capabilities.

## All 15 distinct changes

Flush is on the left. Auto selected Adaptive Flush on the right. Both sides use one scale within each pair. The reviewer decks had randomized positions, anonymous headings and a different order for each reviewer. The observations below summarize the visual differences after decoding. Open any plate to inspect its labels.

### 1 · Translation bureau · 16:9

**Auto won 3–0.** Translation forms three matching two-by-two grids. Proofing gets one complete row.

![Translation bureau · 16:9. Flush on the left and Auto on the right.](plates/translation-bureau-16x9.png)

### 2 · Translation bureau · 1:1

**Flush won 3–0.** In Flush, Projects and Translation share a left edge and repeat Monitoring and Operations in the same order.

![Translation bureau · 1:1. Flush on the left and Auto on the right.](plates/translation-bureau-1x1.png)

### 3 · Coffee roaster · 16:9

**Flush won 3–0.** Flush keeps Beans and Roasting together. Separating them opens a gap above the right edge of Roasting.

![Coffee roaster · 16:9. Flush on the left and Auto on the right.](plates/coffee-roaster-16x9.png)

### 4 · Coffee roaster · A4

**Auto won 2–1.** Two columns shorten Roasting. The dissenting reviewer preferred seeing all four headings side by side.

![Coffee roaster · A4. Flush on the left and Auto on the right.](plates/coffee-roaster-A4.png)

### 5 · Miniature golf · 4:3

**Flush won 3–0.** Flush keeps Visitors, Tournaments and Cafe in a complete middle row. Auto opens a gap beside Visitors.

![Miniature golf · 4:3. Flush on the left and Auto on the right.](plates/miniature-golf-4x3.png)

### 6 · Film restoration · 4:3

**Auto won 3–0.** Five subgroup headings line up across Restoration and Preservation. The Intake and Licensing columns become short rows.

![Film restoration · 4:3. Flush on the left and Auto on the right.](plates/film-restoration-4x3.png)

### 7 · Bike courier · 4:3 and A4

**Auto won 3–0.** Routing forms a three-by-three grid beside Deliveries. The 4:3 and A4 drawings are identical.

![Bike courier · 4:3 and A4. Flush on the left and Auto on the right.](plates/bike-courier-4x3.png)

### 8 · Clock tower service · 1:1

**Auto won 3–0.** The boundary between Intake and Planning lines up with Bells and Dials below.

![Clock tower service · 1:1. Flush on the left and Auto on the right.](plates/clock-tower-service-1x1.png)

### 9 · Mushroom farm · 1:1

**Auto won 2–1.** Culture fits a single row. Two reviewers favored the new lower row. One preferred the compact Harvest grid.

![Mushroom farm · 1:1. Flush on the left and Auto on the right.](plates/mushroom-farm-1x1.png)

### 10 · Cold storage · 1:1

**Auto won 3–0.** Two parallel five-card rows make it easier to compare Operations and Resources inside Dispatch.

![Cold storage · 1:1. Flush on the left and Auto on the right.](plates/cold-storage-1x1.png)

### 11 · Dance company · 1:1

**Auto won 3–0.** Artists and Education frame the middle groups. All Education cards fit on one line.

![Dance company · 1:1. Flush on the left and Auto on the right.](plates/dance-company-1x1.png)

### 12 · Veteran services · 4:3

**Auto won 3–0.** Outreach fits one row. Both Control groups read horizontally.

![Veteran services · 4:3. Flush on the left and Auto on the right.](plates/veteran-services-4x3.png)

### 13 · Town archives · 16:9

**Auto won 3–0.** Acquisition spans the top. The lists in Conservation fill their columns more evenly.

![Town archives · 16:9. Flush on the left and Auto on the right.](plates/town-archives-16x9.png)

### 14 · Town archives · 4:3

**Auto won 3–0.** Monitoring and Operations sit side by side under Control, making their shared level clearer.

![Town archives · 4:3. Flush on the left and Auto on the right.](plates/town-archives-4x3.png)

### 15 · Town archives · A4

**Auto won 2–1.** Cataloguing and Conservation share a row between Acquisition and Access. One reviewer preferred a compact Acquisition group.

![Town archives · A4. Flush on the left and Auto on the right.](plates/town-archives-A4.png)

## What Auto passed over

These comparisons ask a separate question. Would the reviewers have preferred Adaptive in cases where Auto chose Flush? The left map is Auto and Flush together. The right map is the alternative Auto skipped. These outcomes never enter the primary score.

### Every other pair with additional domain rows

Adaptive won 11 of these 18 distinct pairs, Flush won six and both were rejected once. In eight of the 11 missed wins, the moving group failed the expansion test. In the other three, the space saving fell below one leaf area. Six missed wins were mixed-peer models. That suggests looking at how moving a group affects its neighbours in a future experiment. Keep these observed families out of the next independent test.

| Model and frame | Archetype | Adaptive | Flush | Tie | Neither |
| --- | --- | ---: | ---: | ---: | ---: |
| [Animation school · A4](plates/audit-animation-school-A4.png) | grid | 3 | 0 | 0 | 0 |
| [Canal operations · 4:3](plates/audit-canal-operations-4x3.png) | uneven | 1 | 2 | 0 | 0 |
| [Canoe rental · A4](plates/audit-canoe-rental-A4.png) | grid | 0 | 3 | 0 | 0 |
| [Circus tour · 16:9](plates/audit-circus-tour-16x9.png) | mixed | 2 | 1 | 0 | 0 |
| [Clock tower service · A4](plates/audit-clock-tower-service-A4.png) | mixed | 3 | 0 | 0 | 0 |
| [Emergency shelter · A4](plates/audit-emergency-shelter-A4.png) | mixed | 1 | 2 | 0 | 0 |
| [Emergency shelter · 1:1](plates/audit-emergency-shelter-1x1.png) | mixed | 1 | 2 | 0 | 0 |
| [Fashion agency · 1:1](plates/audit-fashion-agency-1x1.png) | nested | 3 | 0 | 0 | 0 |
| [Forensic accounting · 16:9](plates/audit-forensic-accounting-16x9.png) | mixed | 3 | 0 | 0 | 0 |
| [Forensic accounting · 1:1](plates/audit-forensic-accounting-1x1.png) | mixed | 3 | 0 | 0 | 0 |
| [Mountain rescue · 16:9](plates/audit-mountain-rescue-16x9.png) | nested | 3 | 0 | 0 | 0 |
| [Research grants · A4](plates/audit-research-grants-A4.png) | poster | 0 | 0 | 0 | 3 |
| [Sailing regatta · 4:3 and A4](plates/audit-sailing-regatta-4x3.png) | mixed | 3 | 0 | 0 | 0 |
| [Solar installation · 4:3](plates/audit-solar-installation-4x3.png) | uneven | 0 | 3 | 0 | 0 |
| [Solar installation · 16:9](plates/audit-solar-installation-16x9.png) | uneven | 3 | 0 | 0 | 0 |
| [Sports broadcasting · A4](plates/audit-sports-broadcasting-A4.png) | nested | 2 | 1 | 0 | 0 |
| [Stunt coordination · 4:3 and A4](plates/audit-stunt-coordination-4x3.png) | mixed | 3 | 0 | 0 | 0 |
| [Stunt coordination · 1:1](plates/audit-stunt-coordination-1x1.png) | mixed | 0 | 3 | 0 | 0 |

### Seeded sample of other rejected alternatives

The panel preferred Flush in six pairs, tied two and rejected both in two. The combined 28-pair diagnostic set deliberately oversamples row changes. It cannot estimate a general miss rate.

| Model and frame | Archetype | Adaptive | Flush | Tie | Neither |
| --- | --- | ---: | ---: | ---: | ---: |
| [Circus tour · 1:1](plates/audit-circus-tour-1x1.png) | mixed | 0 | 3 | 0 | 0 |
| [Dance company · A4](plates/audit-dance-company-A4.png) | nested | 0 | 0 | 3 | 0 |
| [Dialysis clinic · 4:3](plates/audit-dialysis-clinic-4x3.png) | uneven | 0 | 3 | 0 | 0 |
| [Dialysis clinic · 16:9](plates/audit-dialysis-clinic-16x9.png) | uneven | 0 | 1 | 2 | 0 |
| [Garden design · 16:9](plates/audit-garden-design-16x9.png) | grid | 0 | 3 | 0 | 0 |
| [Mine operations · 1:1](plates/audit-mine-operations-1x1.png) | poster | 0 | 0 | 0 | 3 |
| [Miniature golf · 1:1](plates/audit-miniature-golf-1x1.png) | grid | 0 | 3 | 0 | 0 |
| [Planetary research · 16:9](plates/audit-planetary-research-16x9.png) | mixed | 0 | 3 | 0 | 0 |
| [Research grants · 4:3](plates/audit-research-grants-4x3.png) | poster | 0 | 0 | 0 | 3 |
| [Sports broadcasting · 1:1](plates/audit-sports-broadcasting-1x1.png) | nested | 0 | 3 | 0 | 0 |

## Study integrity

The [rule](../../tools/auto-study/rule.mjs) uses exactly the decision code from [the retrospective analysis](../../tools/auto-geometry.mjs), with the one-leaf threshold. It requires more domain rows, a group that becomes wider and less stretched on its own row, at least one leaf area of saved free space and no drop in the fitted text band. The rule and protocol were [locked first](rule-lock.json). Next came the [input lock](families-lock.json), then the [prediction and deck lock](panel-lock.json). These are local content hashes, not an external preregistration. The original source snapshot and production default are unchanged.

The [generator](../../tools/auto-study/families.mjs) specifies new ordered hierarchies with illustrative business names and a shared vocabulary of operational leaf labels. The [manifest](families.json) records the model, structure and archetype fingerprints. All 72 structures are distinct from each other and the earlier 39 fixtures after labels, IDs and a single enclosing group are removed. A new ordered tree can still resemble an earlier one. This sample gives equal weight to six shapes and four standard frames. Production prevalence is unknown. Only fresh maps were tested.

All 576 underlying layouts repeated exactly, with zero validation failures, budget fallbacks or Chromium text overflows across 62,832 labels. There were 142 distinct Flush versus Adaptive pairs with different drawings. Reviewers saw all 15 distinct switches, the 28 diagnostic pairs and four side-reversed repeats apiece. All 12 controls agreed after undoing the reversal. No repeats were scored. Each pair appeared on both left and right across the three decks.

[Predictions](predictions.json) · [Assignment key](key.json) · [Ballot 1](p1.tsv) · [Ballot 2](p2.tsv) · [Ballot 3](p3.tsv) · [Scores and individual reasons](scores.json)

## Reproduction

Use Node.js 22 or newer and the repository’s Chromium setup. Run `npm run verify:auto` from the repository root to verify the shipped implementation, [archived inputs](inputs.jsonl), frozen predictions, SVGs and ballots. Run `node tools/auto-study/render.mjs` after building to regenerate the 43 labelled PNGs.

For the original measurement and blinding protocol, use the [study checkout at c7300737](https://github.com/ThomasRohde/CapViz/tree/c7300737cb961cc8306b233592d36e0cd1481de1). Its source hashes intentionally describe the engine before Auto integration. In that checkout, with dependencies installed, run the following commands.

```sh
npm run build
node tools/auto-study/measure.mjs
node tools/auto-study/decks.mjs
node tools/auto-study/score.mjs
node tools/auto-study/render.mjs
```

The first two study commands check the locks and reproduce the recorded predictions and anonymous PNGs. The score command reads the three archived ballots and verifies the stored results. The last command rewrites the labelled plates. To check the scores alone, run the score command. Keep labels, the assignment key, predictions, results and this report away from any future blind reviewer.
