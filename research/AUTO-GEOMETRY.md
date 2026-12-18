# When does Adaptive Flush win?

**Follow-up.** The [frozen rule test on 72 new families](auto-study/README.md) includes all six archetypes, 15 distinct Auto switches and 28 diagnostic comparisons. The analysis below was used to design the rule.

**The most useful clue is what happens to a particular stretched group.** In Fibre connectivity, the four Customer accounts cards occupy the top of a column with 468 px of added height. Adaptive turns the column into one bottom row. In Campground, Adaptive also turns a column into a row, but Reservations already fit its contents. The reviewers preferred keeping all five headings on one line.

[All 15 wins](#all-15-wins) · [Four counterexamples](#four-counterexamples) · [Replay](#replay) · [Original blind review](BLIND-REVIEW.md)

## A conservative rule to test

Start with Flush. Compare valid, non-fallback fresh layouts at the same target. Choose Adaptive only if **all** of the following hold.

1. The top-level domains occupy more rows. Skip a single enclosing group when identifying peers.
2. At least one group moves from a shared row to a wider row of its own. **That same group** has a lower ratio of visible area to natural area. The natural dimensions are `fit` when present. An unstretched group has a ratio of 1.
3. Total free space falls by at least the area of one leaf, 176 × 64 px at these settings. Use `empty × width × height` for each map because the canvas sizes can differ. The [space measure](../src/evaluation/space.ts) reserves gutters.
4. Type at frame fit stays in the same or a better reading band. CapViz flags text below 10 px for zoom and below 13 px as small.

This analysis led to [experimental Auto v1](../docs/api.md#experimental-auto). The workbench still defaults to Flush. The earlier [Auto preview](../src/research/archetypes.ts) is preserved for historical replay. The new comparison needs two layouts. Names, model IDs, review outcomes and frame names do not enter the decision. Node IDs only match a group across the two drawings.

## What the ballots support

The two blind AI panels judged 97 distinct sets of drawings. In 37 of those, Flush and Adaptive looked identical. Of the **60 distinguishable pairs**, Flush won 45 and Adaptive won 15. Thirteen Adaptive wins were unanimous. Square manufacturing and Theatre split 2–1. All 15 wins came from 12 models. The square frame accounts for 9 wins, 4:3 and landscape A4 for 3 each, and 16:9 for none. These frame counts use the first occurrence of each repeated set of drawings.

For each rule below, a gain means it switches to the majority winner from Flush. A loss means it abandons a preferred Flush drawing. Other cases retain the baseline outcome. The first two panels count distinct comparisons once. Points use the [original family weighting](BLIND-REVIEW.md#how-the-panels-worked) across all 156 settings, including repeated frames, relative to using Flush everywhere.

| Condition for switching | Catalog gains / losses | Newer models gains / losses | Combined gains / losses | Preference points vs Flush |
| --- | ---: | ---: | ---: | ---: |
| Any node changes row | 10 / 6 | 5 / 8 | 15 / 14 | −1.77 |
| More top-level rows | 9 / 1 | 3 / 3 | 12 / 4 | +2.15 |
| Also give a group a wider row of its own and save one leaf area | 9 / 0 | 3 / 1 | 12 / 1 | +3.54 |
| Also reduce that group's expansion | 7 / 0 | 3 / 0 | 10 / 0 | +3.28 |
| Also protect the reading band | 6 / 0 | 3 / 0 | **9 / 0** | **+2.90** |
| Existing Auto preview | 8 / 0 | 3 / 2 | 11 / 2 | +2.40 |

The conservative rule would match the majority on **54 of 60** distinct pairs, up from 45 with Flush. The existing preview also matches 54, with two more gains and two regressions. Counting repeated settings, those two regressions occur three times. The broader rule with 12 gains and one loss has the best retrospective score. Keep it as a challenger if an occasional regression is acceptable.

**Reliability is still open.** Both panels informed this analysis. The 13 newer models tested the original preview independently, but have already been inspected for this new rule. Eight families account for the nine conservative switches. The judges were AI reviewers, all instances of the same model. No edits were judged here.

- Halving the required saving to half a leaf adds one loss, Repair shop. Doubling it to two leaves leaves eight gains and no losses. Requiring at least 0.10 improvement in area ratio instead of any reduction leaves seven gains and no losses.
- At ±5% target width with height fixed, 8 of 18 nearby decisions still select Adaptive. In 3 the two drawings become identical. The other 7 select Flush because the extra row disappears (4), the saving is too small (2), or the expansion no longer improves (1). These nearby drawings have no new votes.
- Before deployment, freeze these rules and compare them with Flush on unseen families. Include even columns, mixed peers, near-square frames, and small changes around row breaks. Randomize common-scale pairs for independent human reviewers. Report gains and losses separately, a family-resampled interval for preference gain, and target-finding errors. Require positive out-of-sample gain with a lower interval bound above zero. Test edit continuity separately before changing an existing map's revision.

## All 15 wins

Every plate uses the same scale for both drawings. Flush is on the left. Adaptive Flush is on the right. The first nine pass the conservative rule. Select a plate to inspect it at full resolution.

### 1 · Fibre connectivity · 1:1

**3–0.** Four tall columns become three rows. Customer accounts moves to the bottom. Its area ratio drops from 2.38 to 1.08. The whole map saves 4.37 leaf areas.

![Fibre connectivity, four columns compared with three rows](gallery/adaptive-wins/telecom-1x1.png)

### 2 · Energy networks · 4:3

**3–0.** Generation and Asset care move above and below the three central groups. The 408 px extension below Asset care disappears.

![Energy networks, five columns compared with three rows](gallery/adaptive-wins/grid-4x3.png)

### 3 · Airline operations · 1:1

**3–0.** The Commercial subgroups sit side by side. Flight planning spans Operations in a single row. The centre of the map is easier to scan even though the upper right edge steps inward.

![Airline operations, changing the Commercial and Operations groups](gallery/adaptive-wins/airline-1x1.png)

### 4 · Precision manufacturing · 1:1

**2–1.** Product management and Production planning each get their own row. Procurement sits below Assembly. The panel was divided on the arrangement with stepped edges.

![Precision manufacturing in a square](gallery/adaptive-wins/factory-1x1.png)

### 5 · Precision manufacturing · A4

**3–0.** Procurement changes from a narrow list beside Assembly to a full horizontal row. Quality control also runs across the bottom of Assembly. The improvement in the Procurement area ratio is small, just 0.023.

![Precision manufacturing on landscape A4](gallery/adaptive-wins/factory-A4.png)

### 6 · Destination services · 1:1

**3–0.** The Guest services cards become one continuous row. Standalone leaves still interrupt the outer boundary. The reduction in free space is just 1.38 leaf areas.

![Destination services with mixed groups and leaves](gallery/adaptive-wins/travel-1x1.png)

### 7 · Theatre · 1:1

**2–1.** Programme runs above Venue and Box office. The new arrangement shortens Venue and creates three tiers. This shallow grid is an exception to the idea that only deep models benefit.

![Theatre in two tiers and three tiers](gallery/adaptive-wins/theatre-1x1.png)

### 8 · Bakery · 1:1

**3–0.** Product design spans the top. Three Production columns follow underneath. The wide versions of this model favored Flush, which is why the selector needs to compare actual layouts.

![Bakery with Product design moved above Production](gallery/adaptive-wins/bakery-1x1.png)

### 9 · Observatory · 1:1

**3–0.** Observing expands horizontally and Outreach no longer occupies a nearly empty tall column. The Observing ratio itself drops by only 0.018. A small local change can free substantial space next door.

![Observatory with a broad Observing row and short Outreach group](gallery/adaptive-wins/observatory-1x1.png)

## Six wins the conservative rule misses

### 10 · Community health services · 1:1

**3–0.** Patient access and Care delivery each get a broad row. This saves 11.18 leaf areas, the largest saving among the wins. The fitted type drops from 13.7 to 12.9 px, crossing the 13 px boundary. The rule deliberately keeps Flush.

![Community health services and the fitted type tradeoff](gallery/adaptive-wins/care-1x1.png)

### 11 · Uneven Capability Forest · 4:3

**3–0.** All five Channel Management cards line up across the first row. The broad domain that moved already fit its contents. It benefits its neighbours without reducing its own expansion ratio.

![Uneven forest with Channel Management in a single row](gallery/adaptive-wins/uneven-forest-4x3.png)

### 12 · Uneven Capability Forest · A4

**3–0.** Channel Management, Sales Management and Customer Service sit side by side. The same domain moves as at 4:3, with a different internal structure. Its area ratio stays at 1.

![Uneven forest on landscape A4](gallery/adaptive-wins/uneven-forest-A4.png)

### 13 · Banking · Matched rows · 1:1

**3–0.** The top-level arrangement remains two by two. Acquire Customers and Manage Relationships line up beside each other while Process Payments gets wider. This gain is inside the domains.

![Matched bank, two different internal compositions](gallery/adaptive-wins/matched-bank-1x1.png)

### 14 · Orchard · 4:3

**3–0.** Cultivation becomes three parallel lists beside Harvest. The upper and lower boundaries align more closely without adding a top-level row.

![Orchard in four visible upper columns](gallery/adaptive-wins/orchard-4x3.png)

### 15 · Orchard · A4

**3–0.** Storage and Sales echo the widths of Planting and Protection. The free-space change is negligible. A future metric could measure repeated boundaries across neighbouring rows, then test whether the same signal also selects unwanted changes.

![Orchard with coordinated widths in two rows](gallery/adaptive-wins/orchard-A4.png)

## Four counterexamples

These are all four distinct cases where Adaptive increased the number of domain rows and lost. Each was unanimous for Flush.

### Campground · 16:9

Reservations has no artificial expansion to remove. A full-width Reservations row saves 2.27 leaf areas but breaks the common line of five headers. This is the one regression for the broader rule.

![Campground with five aligned headers versus a separate Reservations band](gallery/adaptive-wins/campground-16x9.png)

### Repair shop · 4:3

Front desk sits alone above Workshop and leaves a conspicuous opening to its right. The total saving is only 0.90 leaf areas.

![Repair shop with the isolated Front desk group](gallery/adaptive-wins/repair-shop-4x3.png)

### Museum · A4

Moving Collecting to the top reduces its expansion ratio. The whole map gains 0.65 leaf areas of empty space and loses a line of four peer headings.

![Museum with Collecting moved above its peers](gallery/adaptive-wins/museum-A4.png)

### Wildlife rescue · 1:1

The extra row holds Biosecurity, a single leaf. Flush keeps Hotline and Biosecurity on either side of Intake.

![Wildlife rescue with paired and isolated leaves](gallery/adaptive-wins/wildlife-rescue-1x1.png)

## Replay

From the repository root, run the following commands.

```sh
npm run build
node tools/auto-geometry.mjs
```

The [script](../tools/auto-geometry.mjs) decodes both panels from their anonymous ballots, validates all 312 base layouts and checks their SVG fingerprints. It prints the rule comparisons and writes per-setting measurements and decisions to `.tmp/auto-geometry.json`. Add `--render` to regenerate the 19 plates with the repository's Chromium setup. No production settings or original study artifacts change.
