# CapViz development record

**Current default · Flush.** The library, CLI and workbench offer [experimental Auto](../docs/api.md#experimental-auto) alongside the explicit revisions. See [the fresh-family study](auto-study/README.md) and [two-frame example](../examples/auto.mjs).

**CapViz 0.1.0** completed five milestones and four visual refinement cycles. The evaluation used the `stable` revision. [Results and limitations](RESULTS.md) · [Integration](../docs/api.md) · [Run the workbench](../docs/engine.md#run-the-workbench)

## M1 · Foundations

- Reviewed the [earlier work](../docs/prior-work.md) and [original design](../docs/layout-proposal.md), including the October implementation, September results, and Lab, Canvas, Archi Online and Nendo sources.
- Implemented balanced rows, an SVG renderer, JSON import, zoom, layout controls and exports. Verified the first workbench in Playwright. The [port model](gallery/m1-port.png) had a regular grid. A label in the mixed model needed taller leaves.
- Set a limit of four cycles, stopping early after two consecutive negligible, ambiguous or non-generalizable changes. Use at most two independent blind critics per cycle, preserve rejected alternatives and reserve held-out families for the final evaluation.

## M2 · Initial search

Best candidate `capviz / initial`. Alternative subtree shapes, partial-row and prefix beams, neighbouring-height retention, balanced and ordered incumbents, previous geometry, hysteresis, validation, evaluation, CLI and experimental replay implemented. The three historical approaches are available. CapViz uses 176 × 64 px leaves at 14 px after testing long labels. Archive defaults remain explicit fixtures.

- [Development results](results/m2-dev.json) cover 18 development models × 4 frames × 4 algorithms and 24 series. No hard failures. All 12 fallbacks were Matched rows on care, retail bank and the enterprise tree. No comparisons should treat those fallbacks as Matched rows output.
- Rendered and inspected the banking regression, mixed pressure, hand composition, 6-model contact sheet, retail bank, 4 frame variants and care changes. The first bank row aligns but stacking its final two leaves opens a conspicuous interior hole. Single-column groups count as many singleton rows even when their column is intentional. The retail bank has an uneven lower edge, especially under Risk. The manual map has a clearer cross-row grid. Stability is useful but care's last new domain displaces groups.
- Refinement **0/4**. Next start M3, preserve M2. Held-out fixtures are registered but have not been evaluated. Remaining UI includes comparison, full inspection, blind feedback, PNG, sequences and integrated export tests.

## M3 · Cycle 1 of 4 accepted

CV-01 cohesion. The bank's bottom two customer leaves occupy unnecessary separate rows, Service quality in care has a hole in the middle, and an isolated performance leaf anchors the deep hierarchy to the left. Hypothesis: prefer avoiding mergeable consecutive leaf bands and short-before-long rows, then centre incomplete all-leaf bands. Expect a better bank interior at no more than 10 px first-row mismatch, fewer interior holes and a stronger finish on other short rows. Reject if centered gaps cause a widespread loss of alignment or displace stable regions without visual benefit. Compare with initial at the same sizes and frames.

Accepted `cohesion`. At 498 px the bank is now 488 × 568, with 10 px first-row mismatch and a common boundary between Customers and Credit. Fresh reviewer visual_c1 chose the treatment 5/5, two slight. The author also prefers care, bank and energy. Centring splits large holes into smaller ones. In 72 cells the largest hole fell in 29 and never increased, but adjacent-row guide reuse fell in 45 and mean whitespace fragmentation rose 0.031 → 0.199. Repeated centred labels in deep groups can conflate levels. Held-out untouched. 13 tests, 72 cells, 24 sequences passed. [Record](reviews/c1/visual_c1.json) · [Data](results/c1-dev.json).

## M3 · Cycle 2 of 4 accepted

CV-02 guides. Initial retail bank and showcase have ragged lower edges and a single long strip. A4 port puts one broad domain below five. Hypothesis: an additional search for repeated column widths across adjacent bands of containers, with bounded extra allowance for a materially clearer grid, will reduce extreme outer steps and abrupt changes of column count on multiple families. Compare against cohesion at common scale. Reject if frame losses or large internal gaps dominate, or only one family benefits. Avoid stretching any box.

Rejected unrestricted ranking in the wider neighbourhood (guidesTrial). Care's step grew from 132 to 336 px and largest hole from 28,560 to 67,728. Keep candidates within half a leaf pitch of the compact incumbent's worst mismatch and 4.5 percentage points of its top-level area loss, where available. Accepted `guides` with that safeguard. Of 72 cells, 15 changed. Seven smaller worst mismatches, none larger. Largest rectangle shrank in 11, grew in four. Average frame fill fell from 90.1% to 89.2%, adjacent guide reuse from .725 to .705. The outer grid matters more to me than alignment between the last two leaves. Uneven forest A4 still reads better in the previous version. Blind agent chose the treatment 6/6 with banking twice slight. All 13 tests, 72 cells and 24 series passed. Mean incremental step motion worsened 33.36 → 45.52 px. [Votes](reviews/c2/visual_c2.json) · [Trial](results/c2a-dev.json) · [Revised](results/c2-dev.json). No holdout yet.

## M3 · Cycle 3 of 4 accepted

CV-03 hierarchy. The deep Change Delivery group has three indistinguishable green surfaces. Programme and Release Management read like peers despite the intervening boundary. The first critic also noticed this. In regulated operations, "Multijurisdictional record / retention" separates a coherent pair. Test stronger nesting cues and more balanced label breaks at constant type size without increasing the number of lines or changing the geometry. Reject if clearer boundaries in deep cases come with clutter in ordinary cases or text failures. Inspect both kinds.

Accepted `hierarchy`. Browser measurement of 10,160 text elements at four frame settings found no overflow. 107 of 390 multiline instances changed, mean line imbalance .320 → .269, identical line counts and positions. Thirteen tests, 72 cells, 24 series passed. Reviewer preferred four new, one old (centred showcase), rejected both mixed resilience maps. Agree that deep levels read much better and a mixed row with isolated full-size leaves is still a weakness. [Votes](reviews/c3/visual_c3.json) · [Layout](results/c3-dev.json) · [Browser](results/c3-type.json).

## M3 · Cycle 4 of 4 accepted

CV-04 stability. Adding AI governance in square retail banking moves common centres 584 px, even though no other sector changed. The new Research domain displaces Health information across the entire page on widescreen. Test retaining feasible previous row breaks along with alternative local repairs of affected rows, under an explicit fit and rhythm allowance. Predict smaller mean movement and high-percentile jumps across multiple families, without excess frame inflation. Some edits (insertion in the middle of a flat grid) must move successors for order. Finish refinement after this cycle, freeze before any holdout.

Accepted `stable`. CV-04a reduced mean movement to 30.84 px but retiring Clinical coding unexpectedly moved Health information. CV-04b compared the mean and p95 plus row penalty, at 26.10 px. The resulting square care gap was 236,288 px². Bound cumulative nested void increase in extra repairs to 6% of the compact plan area. Final CV-04 reduced average step movement over 48 transitions from 45.52 to 24.89 px. Bank square insert 583.6 → 3.6 at a cost of 0.9 px type. Square care final edit 397 → 112 px. A4 care regressed from zero to 41 px on the final edit due to earlier state differences. Blind agent 3 of 4 favoured new. No changes to the 72 fresh cases. All 13 tests and 24 series passed. [Votes](reviews/c4/visual_c4.json) · [Trial A](results/c4a-dev.json) · [Trial B](results/c4b-dev.json) · [Final](results/c4-dev.json).

## M4 · Frozen and evaluated

**Four cycles consumed, visual refinement closed.** Added a narrower orphan diagnostic distinguishing one-column groups, explicit quality review order, stronger option checks, 40 tiny exhaustive comparisons and a DOM-free compile. All 19 tests passed. [Frozen candidate](results/freeze.json) verified before and after the benchmark. The 48 normalized fingerprints cover the search, contracts, evaluation, renderer, fixtures and benchmark harness. No aesthetic tuning after freeze.

The [development](results/development.json) and [held-out](results/held-out.json) runs cover 416 cells × 3. No hard failures. Twelve development Matched rows fallbacks. All 128 held-out cells were direct results. Both blind reviewers chose CapViz on telecom, museum, travel and city. Both preferred ordered on university, housing and factory, split on airline. 9/16 CapViz, 7/16 ordered. No human judgments collected. All 1,140 held-out text boxes passed browser checks but none were multiline. The 1,700-leaf layout took 300 ms median, 343 ms p95 over 21 measured fresh calls. Inspect [scaling](results/scaling.json), [neighbour control](results/neighbours.json), [width sweeps](results/widths.json). Manual comparison shows the same 1064 × 624 extent at the September settings, with visibly different use of reserved space.

## M5 · Delivered

The [workbench](http://127.0.0.1:4186/) uses a worker for calculation, synchronized or independent views, search, pins, edit replay and a visual inspector with five layers. The [local gallery](http://127.0.0.1:4186/research/gallery/#m5) links directly to the studies. The review flow records human and AI judgments separately. Replaying the archived AI votes reproduced the [preference analysis](results/preference-summary.json). The browser test voted in isolated storage only. No human data was collected.

- All 27 tests passed, including the DOM-free compile, library, CLI, regression, corruption, edit and preference tests. The 48 frozen fingerprints match. The package built by [the installation check](../tools/package-check.mjs) was installed offline in a separate TypeScript consumer. Its declarations, library imports, CLI and [example](../examples/integrate.mjs) worked. CLI commands now reject attempts to override fixed geometry.
- The [Chrome run](results/browser.json) passed against the live server and again from a clean offline installation on a disposable port. The final header leaves the import control accessible at 1200 px. The suite exercised 17 widths, all five overlays, imported versions, fallback diagnostics, 115 gallery links and 40 images. The SVG and PNG exports matched pixel for pixel on fibre connectivity. The stress PNG was 8637 × 4630. Replayed five two-sided experiment exports including a pinned pair of imported models, with matching models, placement and SVG fingerprints on all ten sides.
- The [user guide](../README.md), [algorithm](../docs/algorithm.md), [evaluation procedure](../docs/evaluation.md) and [fixture provenance](../data/README.md) are complete. Remaining limitations include isolated mixed siblings, estimated font widths, no hard placement locks, and very small text on the full enterprise poster. The eight-family AI comparison cannot establish human preference. The frozen implementation remained unchanged after evaluation.

## Run 5 · Fable 5.2 · candidate, not the default

Cycles 1 to 4 and CapViz 0.1.0 were made with OpenAI GPT Astra 6.3. This run asks if Claude Fable 5.2 can improve the look of the maps. The control is `stable`.

R5 flush. Every development map has a ragged outline. In care, Health information ends 130 px above Care delivery and the second row stops 60 px before the right edge. The retail bank has eight columns with eight different lower ends. Treatment ends above Assessment and Home care in the same group. The search reduced these steps but the hugging contract makes them visible each time sibling groups have different contents. Hypothesis: keep the selected rows and all leaves, and stretch only the container boxes. The groups of a row get the height of the row. A row that holds a group spans its parent. Extra height stays below the content. Leaf-only rows keep their centred position. Expect a rectangular outline at each level with no change to order, row membership, leaf size, map size or fitted type. Reject if the empty bands inside stretched groups look worse than the steps, or if updates move more.

Candidate `flush`, available as `--revision flush` and as "05 · Flush rows" in the workbench. The pass runs after the search in [layout.ts](../src/core/layout.ts). A stretched node records its hugging size in `fit`. Updates search with the hugging sizes and compare movement on the visible boxes. The validator has a rule for this revision: groups of a row share one height and the row spans the parent.

- Development: 72 cells, 42 changed, all outer sizes equal, no hard failures, the same 12 Matched rows fallbacks. Mean worst step 167.7 → 31.3 px, outer step 72.5 → 7.2 px. These two numbers are true by construction and are not evidence. The largest clear rectangle fell from 120,822 to 83,138 px² and fragmentation rose .205 → .227, because the same empty area now sits inside the boxes.
- Updates over 48 transitions: mean movement 24.89 → 24.62 px, p95 104.48 → 100.78 px, row changes per step 2.15 → 2.21.
- Chrome measured 10,160 development and 1,140 held-out text boxes with no overflow. The held-out benchmark had 128 cells with no failures. The held-out maps were not used to design the change.
- By eye: care, retail bank, uneven forest, deep and mixed, publishing and languages are clearly better. Port and the 36-leaf showcase do not change. Mixed resilience is the weak case. The isolated leaves still float, and Resilience Governance now has an empty band. In the retail bank, Customer and Market has 240 px of empty column below its last group.
- The author assessed the images. Stable remained the default during this run. The [frozen 0.1.0 fingerprints](results/freeze.json) describe the sources before Run 5.

[Plates 01 to 07](gallery/r5-01.png) · [Candidate benchmark](results/r5-dev.json) · [Text](results/r5-type.json) · [Randomized pairs](reviews/r5/manifest.json)

## Run 6 · Adaptive Flush

The `adaptive` candidate compares alternative arrangements before committing to bounded group expansion. The workbench now shows stretched groups and measures their area ratios and added dimensions. The checker and updater reconstruct natural sizes from spatial rows. Oversized canvases and corrupt `fit` metadata are rejected.

All three revisions passed on 104 fresh cases and 48 transitions each. All 42,996 rendered text boxes fit. Adaptive reproduced 63 Flush drawings, reduced peak expansion on the other 41 and changed row assignments in 17 cases. Its largest observed group expansion was 1.44×, compared with 3.86× for Flush. Mean movement was 25.56 px versus 24.89 for Stable and 24.62 for Flush. The archived splits have both been seen. No new blind preference data was collected.

[Report and renders](RUN6.md) · [Measurements](results/r6.json) · [Run 6 snapshot](results/r6-freeze.json) · [Open the gallery locally](http://127.0.0.1:4186/research/gallery/#r6)

## Run 6 follow-up · Blind review and Auto preview

Two independent three-agent panels compared 97 distinct sets of drawings across 39 models and four frames. Flush beat Stable in 97 by majority. Against Adaptive, Flush won 45, lost 15 and produced the same drawing in 37. The panels’ results led to the choice of Flush as the default.

The research preview classifies six visible shapes. The revised Auto rule gained eight cases without a loss on the development comparison, then gained three and lost three on 13 new models. The selector remains experimental. No human preference data was collected.

[Methods and recommendation](BLIND-REVIEW.md) · [Local comparison viewer](http://127.0.0.1:4186/research/gallery/review.html) · [Catalog ballots](reviews/r6/) · [New-model ballots](reviews/r6-new/)

## Publication · Flush by default

[Commit a1935d9](https://github.com/ThomasRohde/CapViz/tree/a1935d9ea4ac00415066d8b043409dc12624b67c) preserves the study before the change. The [publication snapshot](results/flush-default-freeze.json) tracks the new default. All 612 drawings reproduced their recorded SVG fingerprints. Workbench preference logs retain `capviz` for Stable and `flush` for Flush so that past judgments stay distinct.

## Experimental Auto v1

[Commit c7300737](https://github.com/ThomasRohde/CapViz/tree/c7300737cb961cc8306b233592d36e0cd1481de1) preserves the frozen study before engine integration. [Auto v1](../src/algorithms/auto.ts) reproduces the recorded results for all 288 settings. It compares eligible fresh candidates and keeps the selected revision during edits. The [current snapshot](results/auto-v1-freeze.json) and `npm run verify:auto` provide independent replay checks.
