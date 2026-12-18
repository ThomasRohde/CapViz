# How CapViz chooses a map

A business capability model specifies relationships and order. The layout can choose which neighbours share a row, how many rows a group occupies, and where shorter rows start. It cannot change a capability's parent, reorder siblings or assign more area to a leaf. A useful shape can be locally inefficient. One extra row in a short group sometimes fills space its taller neighbour already requires.

**Flush is the default.** It uses Stable’s row choices, then aligns the outer edges of groups. Adaptive Flush can reconsider the rows. Experimental Auto chooses between them. The [initial blind review](../research/BLIND-REVIEW.md) informed the default and a [new panel](../research/auto-study/README.md) tested the frozen Auto rule.

![The historical October banking case, from balanced through ordered, Matched rows and Stable](../research/gallery/final-bank.png)

## From a tree to alternatives

The [normalizer](../src/core/model.ts) validates the entire input, then builds the visible hierarchy iteratively. A synthetic forest root adds no title, padding or output node. A single real root retains all three. Every child inherits the available width after subtracting both ancestor margins. A leaf has one exact rectangle. A group has a title, internal padding and a body of ordered rows.

For a group with padding `p` and title height `t`, a row is as wide as its children plus the intervening gaps and as tall as its tallest child. The group is `2p + max(row widths)` wide and `t + 2p + sum(row heights) + intervening gaps` tall. It hugs the collective child bounds. The unused region below a shorter child remains visible. Plans store child references. A final iterative walk assigns absolute and local positions.

Before the main search, [balanced rows](../src/algorithms/balanced.ts) makes a complete independent plan. [Ordered frontier](../src/algorithms/ordered.ts) then supplies a compact second candidate. This second plan remains available even if a local ranking prunes its ingredients later.

## A bounded bottom-up search

[The generalized search](../src/algorithms/frontier.ts) works from the leaves upwards.

1. For a group of leaves, try up to 64 column counts, including both regular rows and near-equal row lengths. Prefer keeping the longest rows first. Penalize two adjacent leaf bands if they would fit together or the later band is longer. Centre incomplete leaf-only rows inside the actual content width.
2. For mixed siblings, build rows backwards across contiguous intervals ending at each child. Combine each partial row with feasible shapes of the next child. Combine complete rows with previously retained layouts of the preceding siblings. Each prefix therefore stores alternatives, with the original order guaranteed by construction. A multi-row branch can sit beside a single leaf.
3. At equal exterior dimensions, prefer fewer label failures and lower internal cost. Keep a separate set of diverse shapes across widths, heights, aspect ratios and compactness. This is intentionally different from deleting every wider or taller solution.
4. Reserve some child slots for previous geometry and for heights present in the compact alternatives of immediate neighbours. Look just above and below each request. When a wider choice improves a complete row, its internal arrangement can survive a local loss in area. `stats.decisions` records requested and retained heights. The control disables these peer requests.
5. For 4–24 top-level groups that all have children, try repeated column widths across consecutive rows. For each divisor of the group count from two through ten, intersect the width choices in each column. Try common widths, then bounded unequal column combinations for up to four columns. No container is stretched to fill a slot.

The partial beam is `min(32, frontier + 4)`. The default child frontier is 24. General row extension stops at 14 siblings. Mixed levels wider than 36 children retain balanced and compact alternatives without a full mixed beam. The number of completed alternatives is reduced separately from the partial beam. Broad levels can have restricted width samples. The source records each limit. These choices constrain search time but can exclude a better result.

## Final selection

The selector uses a hierarchy of tests. Scores at a later step cannot buy their way through the earlier tests.

1. Respect geometry and the hard width limit, then keep the fewest measured label errors. When even the best generated option fails text fit, the affected IDs and required dimensions stay in the output.
2. At a fixed width limit, keep heights within one leaf pitch (`leafHeight + gap`) of the smallest retained height. For target aspect `r` and map extent `w × h`, minimize enclosing area `max(w²/r, h²r)`. Allow up to 10% above the smallest retained enclosing area, or 20% for the repeated-column search. A 20% area allowance corresponds to at most about 8.7% less linear scale relative to the most compact retained option.
3. When considering repeated columns, compare against the original compact shortlist. If possible exclude candidates with an outer row step more than half a pitch worse, or top-level unused area more than 4.5 percentage points worse. This prevents a visually attractive alignment elsewhere from hiding an extreme step.
4. Within the shortlist, prior row plans and avoidable leaf breaks come first. The repeated-column comparison combines relative height step, area loss, row widths, boundary continuity, changes in items per row, strip imbalance and nested rhythm with a frame cost. Round this component to hundredths so very small differences do not dominate. Remaining comparisons use singleton count, maximum and total mismatch, row-end variation, internal quality, area loss, frame cost and area. Enumeration order resolves exact ties.

These cutoffs are engineering choices from four development cycles. They are not learned coefficients. The evaluator measures additional properties independently after materialization.

## Flush rows (default)

After selection, `flush` extends group boxes to a shared bottom edge within each row. A row containing a group spans the available inner width. Leaves retain their size, sibling order and row membership. The map keeps its outer dimensions. Extra height stays below the content of a box and leaf-only rows remain centred. Each expanded group carries `fit` with the natural dimensions it had in Stable. A budget fallback returns the balanced layout without this pass.

In the [fulfilment sample](../examples/fulfilment.json) at 16:9, Order management has seven leaves and Dispatch has two. Flush adds 144 px below the Dispatch content. Adding Returns handling uses half of that space while preserving the original row. Select `stable` to keep both groups at their natural sizes.

## Adaptive Flush (Run 6)

The `adaptive` revision keeps the existing ordered search, label checks, frontier and frame limits. [The projection and comparison](../src/algorithms/adaptive.ts) operate on copies of complete candidate plans. No fixture identity or label meaning enters the rules.

1. **Try other shapes.** On a fresh map, also try replacing one domain at a time in the leading plan, using the bounded repair sampler for up to 24 siblings. A substitution cannot increase the frame cost, label error count or unnecessary leaf splits. Its worst outer step may grow by half a pitch and its total estimated void by 4.5% of the leading map area. The other retained finalists can already differ in their row breaks.
2. **Project visible boxes.** Share spare row width in proportion to group widths. Decline the entire spread if a group would exceed a limit. Sort a copy of the group list by decreasing height. A shorter group joins the current bottom edge if possible, otherwise its own bottom begins another alignment. Each group can gain at most one vertical pitch (`leafHeight + gap`), half a horizontal pitch and 50% of its natural area, including inherited width. All three limits apply together. Leaves keep their size. The canvas hugs the selected natural plan.
3. **Compare the results.** Keep the leading plan when its groups can all reach their edges. Otherwise prefer candidates without additional leaf splits. Estimate blank strips at row ends, below shorter siblings and below the contents of expanded boxes. Add twice the largest strip, 0.32 times expansion area weighted by its area ratio, 0.32 times row steps weighted by available width, 0.2 times lost shared-edge fraction weighted by band area, and 0.3 times absolute deviations from mean group width weighted by band height in strips of at least four groups. Divide by map area and add 0.8 times relative excess frame cost over the shortlist minimum. Require an improvement exceeding 0.05 to displace the leader. These are engineering choices. The independent evaluator computes the actual clear rectangles.
4. **Preserve continuity.** Updates compare movement on the visible projections, with the existing hysteresis. A new group in the final band also triggers trials that wrap the tail onto a new row under the same repair limits. Natural sizes guide shape reuse. Visible coordinates guide motion.

Each projected candidate is charged one budget unit per visible node plus the synthetic root. This work is reserved before shared plans are centred, so a late budget failure still returns the independent balanced layout. See [the comparison](../research/RUN6.md).

## Experimental Auto

The [Auto v1 selector](../src/algorithms/auto.ts) runs Flush and Adaptive Flush independently for a fresh CapViz map. Both get the same visible tree, geometry settings, frame, width limit and search budget. It validates each drawing before comparing them. A failed check or budget fallback prevents a switch. If Flush itself fails, its original diagnostics and fallback status remain visible.

A domain is a visible root, or a child of the sole root when that root is a group. Auto selects Adaptive Flush only when all four checks pass.

1. The number of rows occupied by the domains increases.
2. A group moves from a shared row to a wider row of its own. For that same group, visible area divided by natural area strictly decreases. A group with no `fit` has ratio 1.
3. Free space across the map drops by at least one leaf area. Multiply each layout’s `empty` fraction by its own width and height, subtract the Adaptive value from the Flush value and divide by `leafWidth × leafHeight`. Do not round before testing.
4. Type at frame fit stays in the same or a better band. The bands are below 10 px, 10 to under 13 px and at least 13 px.

This uses actual layout geometry with no model-name, archetype or frame lookup. The comparison records the group with the largest positive ratio reduction, breaking ties in tree order. The chosen candidate is returned without a third search. See the [frozen protocol](../research/auto-study/PROTOCOL.md).

The panel evaluated fresh maps only. With `previous`, Auto keeps a prior CapViz Flush or Adaptive Flush choice, including the choice recorded by Auto. For other previous revisions it uses Flush. It runs that revision’s ordinary update search once. Omit `previous` to make a new decision after a change of target or model.

## Updates

The earlier map provides stable IDs, row assignments and preferred child sizes. CapViz tries those breaks again and tests replacing one top-level child at a time for up to 24 siblings. For each position it samples at most seven choices from similar and diverse widths. Extra repairs may use 28% above the retained minimum frame area or one pitch of extra height under a width limit. Their label count must be equally good. Relative to the selected compact plan, they may add at most 1.5 pitches of worst outer mismatch, nine points of top-level area loss, one split and six percent of the map area in cumulative gaps across all levels. This last estimate includes gutters.

For every finalist, compute centre displacement for common IDs whose name and parent stayed unchanged. Add one leaf width to the summed distance for each row change at levels one or two. Divide this penalized sum by the common unchanged count, then combine 65% of that mean with 35% of unpenalized p95 displacement. The first visually ranked candidate within a tenth of a leaf height of minimum disruption wins. The evaluator reports the actual distances separately. Reparenting and renaming do not get counted as unchanged. Prior geometry is optional and cannot override order or width.

## Historical contracts and cost

| Method | Executable approach | Important limits |
|---|---|---|
| Balanced | Ordered row-break dynamic program over a small set of target widths, one chosen shape per child | At most 128 siblings per row recurrence. Reliable fallback with no dependency on the bounded search |
| Ordered | Narrowest feasible child at each distinct candidate row height. Remove geometrically dominated shapes and minimize total stacked height at up to 32 sampled widths | September-style adaptation with interval and frontier limits. A geometrically dominated shape can be a better neighbour |
| Matched | [October port](../src/algorithms/matched.ts) groups adjacent leaf runs in mixed parents, enumerates contiguous ordered rows and merges equal sizes by local quality | Width mode reproduces the reference. Frame mode is an adaptation with a 10% allowance. The combinatorial recurrence has a separate 32-item guard |
| CapViz | Both incumbents, diverse child alternatives, neighbouring heights, mixed-row beam, repeated widths, hysteresis | Heuristic. A narrow child frontier can prune useful combinations. Fresh and update can legitimately choose different maps |
| Hand composition | [September coordinates](../data/manual-gallery.json), scaled by 8 px per unit | One fixed model with extra internal space allowed. A visual reference only |

For a mixed level of `n` siblings, at most 14 interval extensions per end position combine roughly `beam × frontier` partial rows and `beam²` prefix pairs per extension before deduplication and sorting. Surviving plans share child references. The search operation counter bounds charged row, width, repair and combination work, including the ordered seed. It is not a wall-clock, total CPU or memory quota. Normalization, independent fallback, scoring, sorting, text wrapping, placement, rendering and validation have separate costs. CapViz stops the optional search when an operation would cross the configured limit and reports the fallback. The Matched rows guard does the same on excessive sibling items.

Read [the evidence](../research/RESULTS.md) for uncontrolled gaps, weak sensitivity results and cases where the baseline is preferable. The [original proposal](layout-proposal.md) describes the hypotheses before implementation.
