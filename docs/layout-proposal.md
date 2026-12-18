# A layout algorithm for Capviz

Design proposal · First experiment · [Prior work](prior-work.md) · [Try the blind review](visual-review.html)

**Let the parent choose the shapes that work together.** Each group offers several complete arrangements to its parent. The parent tries them side by side, with the real labels and gaps, before choosing row breaks. The outermost level makes the final choice for the page or screen.

The central hypothesis is that **a shape earns its place by what it lets a neighbour do**. A taller group can align with its neighbour for free if the neighbour already determines the row height. Discarding that option early can make the complete map both less orderly and larger.

## What a good map should let a reader do

1. Find a capability and identify its immediate parent without tracing ambiguous boundaries.
2. Scan a row, understand which items are peers and continue in the intended business order.
3. Read labels at the intended viewing size. Ordinary leaf size carries no business weight.
4. Return after an edit and find familiar groups in familiar places.

The visual aim is clear nesting, aligned groups and deliberate open space. A crowded map can use every pixel and fail all four tasks.

## One engine, explicit choices

Start with **ordered, equal-size leaves**. The first implementation should combine the Nendo adapter and validator, the lab's balanced rows, Matched rows' height choices, and Archi Online's distinction between fresh layout and updates. Keep the engine pure and deterministic. Supply measured text and an immutable tree through adapters.

| Input | Proposed contract |
|---|---|
| Model | Stable IDs, labels, ordered children, optional collapsed subtrees. Use a zero-inset invisible root for a forest. A real single root retains its own title and padding. |
| Geometry | One leaf size, parent title bands, padding, minimum gutters and grid precision. Store a font and text-measurement profile with line breaks. |
| Target | **Width** imposes a hard maximum. **Frame** specifies an aspect ratio and optional physical viewport. A hard page must also meet the minimum readable scale. |
| Intent | **Repack** computes a fresh composition. **Update** accepts prior geometry, stable IDs and optional locked bounds. Order is independent of intent. |
| Result | Local and absolute bounds, label lines and baselines, rows, visible roots, chosen alternatives, search counts, warnings and per-group quality measurements. No layout-only groups in the model. |

Reject invalid trees, duplicate IDs and conflicting hard constraints. In fixed-size mode report the affected IDs and required text space if labels cannot fit. Offer an explicit larger common leaf size, more room, or a scoped view. Text-aware variable sizing and free reordering are separate opt-ins for later experiments. A heatmap or selection change should never trigger layout.

## Search

### 1. Measure and keep a safe fallback

Measure titles and leaves with the target font before packing. Reserve actual title space. Compute minimum possible widths bottom-up and propagate the available width after insets top-down. In frame mode without a width cap, use candidate widths from the subtree rather than forcing each group into the page ratio.

Run an ordered balanced-row layout first. Retain the complete result independently if valid. Also try the previous row breaks in Update. A bounded search that finds nothing must distinguish **budget exhausted** from **proven infeasible**.

### 2. Build alternatives from the leaves upwards

Each alternative stores width, height, child choices and offsets, row boundaries, exposed alignment guides, text margins, internal quality measurements and a stable structural key. Use shared back-pointers so alternatives need not copy entire subtrees.

- A leaf has one exact size. For an all-leaf group try feasible column counts with balanced row lengths. Include a regular grid and a centred final row as alternatives.
- For a mixed group, try direct children in sequence and also consecutive leaf runs as bands. Keep valid direct-sibling scan order when materializing bands. A multi-row band can occupy its own row.
- For each contiguous interval of siblings, form candidate rows by extending partial rows one child at a time. Track total width with gaps, minimum and maximum child heights, and the space below shorter children. Children may choose different shapes independently.
- Combine rows using dynamic programming over prefixes. For a break after child `j`, combine each retained prefix ending at `j` with feasible rows starting at `j+1`. Stack with one gutter. Width is the maximum row width. Height is the sum of row heights and gutters. Retain several partial solutions.
- Wrap the resulting child bounding box exactly in the title band and insets. Never stretch a capability to make its edge meet a guide.

### 3. Preserve shapes that can match a neighbour

**Proposed addition to the earlier engines.** For each sibling group, inspect the children's provisional alternatives *before* final pruning. Collect a small set of useful row heights from adjacent groups, including the previous height in Update. For each target height, keep the closest option at or below it and the closest above it when feasible. Among equal heights, include the narrowest option that leaves space for the other children.

Use two passes. First generate provisional alternatives, keeping a spread of heights even at equal widths. Then let a parent request a bounded local recomputation for a promising missing height. Supply the target height and remaining width to that child. Cache by subtree, geometry, width and height request. Do not propagate requests recursively without a budget.

For example, Process Payments offers **364 px**. Serve Customers offers heights of **298** and **354** at the same width. Retain 354 for the 10 px match. A width/height Pareto filter alone would discard it.

![Effect of removing the taller option](matched-rows.svg)

The first experiment should test these provisional budgets.

| Stage | Starting limit | Safeguard |
|---|---:|---|
| Returned alternatives per group | 24 | Reserve up to 4 for balanced, narrowest, shortest and prior arrangements, 8 for neighbour matches, 8 for diverse heights and aspects, 4 for internal quality. Refill unused slots. |
| Partial rows and prefixes | 32 per interval or prefix | Keep alternatives across widths and heights. Equal outer sizes may retain two different interiors within the cap. |
| Row breaks | All intervals through 14 children | Above 14, try sampled widths, balanced partitions, prior breaks and a sliding window of 14. Always allow long regular leaf rows. |
| Extra child searches | 2 per child per layout | One level of refinement. Count composition attempts, including retries, against a deterministic operation budget. |

Select reserved representatives round-robin across targets, breaking ties by structural key. Cap intermediate combinations while generating them. A cap on final results alone leaves exponential work in row construction. Record discarded targets and cap hits. Track elapsed time separately so hardware speed cannot change the chosen map.

### 4. Choose among complete maps

Use ordered comparisons with explicit tolerances. An improvement in density cannot pay for clipped text. No single beauty score is needed.

1. **Validate.** Require exact coverage, positive finite geometry, containment, reserved titles, gaps, no overlap, label fit, order, pins and hard target limits. Verify spatial order from actual sibling positions sorted by top edge then left edge. For Update, also validate the previous geometry before reusing it.
2. **Protect readability and fit.** For a width limit, retain candidates up to one leaf height plus one gutter taller than the shortest valid candidate. For a frame of ratio `r`, compute `F = max(W²/r, H² × r)`. Start by allowing up to 10% more frame area than the best valid candidate. This costs at most about 4.7% in linear display scale. Enforce the minimum displayed type size independently.
3. **Protect continuity in Update.** Within the fit allowance, prefer retaining unaffected root bands, then lower 95th-percentile absolute movement of unaffected nodes. Compare movement in units of one leaf height. Initially treat differences under a quarter leaf height as equivalent. Reuse a still-valid previous arrangement if it remains tied through the visual tiers.
4. **Compare visual structure.** First minimize avoidable single-item rows at the top level, then worst and total root-row height differences. Next compare the worst nested groups, row-end raggedness, shared guides and the largest empty pocket. Use the measures below. At each step retain results within tolerance of the best remaining value. This avoids inconsistent pairwise ties.
5. **Break remaining ties** by frame area or height, then occupied bounding area, then stable structural key. Place the selected tree top-down and independently validate the final coordinates and text.

Treat a one-child row as avoidable only when a feasible alternative inside the fit allowance reduces the singleton count for the same group. A lone child, an intentional section break or a mandatory full-width band is exempt. Compare singletons before spread to prevent a stack of one-item rows from winning with perfect alignment.

## Evaluating visual quality

### Measures to keep beside the actual rendering

| Concern | Measurement | How to challenge it |
|---|---|---|
| Hierarchy and reading | Wrong-parent answers, skipped labels, reading-order inversions, minimum visible type size and label margin | Ask a reader to find a leaf and name its parent at intended display size. Inspect the exported artifact. |
| Row alignment | For each row, tallest minus shortest child, divided by leaf height. Report worst and sum at the root and the 90th percentile of each nested group's worst row. | Check for rows split to manufacture a zero spread. Count singletons separately. |
| Rhythm | Mean absolute deviation of row widths from their mean, divided by usable group width. Share of peer container edges aligned across adjacent rows within one grid unit. | Report leaves separately so a large regular grid cannot conceal broken group alignment. |
| Empty space | Largest empty axis-aligned rectangle inside each content area after excluding reserved gutters, divided by content area. Also record total free area. | Inspect where the largest hole falls. Consistent margins and clear separation can help reading. |
| Frame fit | Leaf area divided by enclosing frame area, alongside actual display scale. Count each leaf once. | Compare at a common scale and at actual page fit. A high fill rate can still yield unreadable type. |
| Stability | Absolute and parent-relative centre displacement, neighbour retention, root band changes, cumulative path length and drift from the initial map | Replay insert, rename, delete, reparent and undo. Separate edited nodes from unaffected ones. |

Start with exact comparisons on integer geometry. For normalized visual measures, test tolerances of zero and 0.02 as separate experiments. Show the worst three groups on each map. A reviewer should be able to click a measurement and see the relevant row, edge or pocket.

### First experiment

**Question.** Does reserving shapes for neighbouring heights improve perceived layout quality under the same search budget?

- **Control** uses the same generator, selector, cap and operation budget, with the neighbour slots reassigned to geometric diversity. **Treatment** reserves the slots and permits targeted recomputation. Later isolate reservation and recomputation independently.
- Also render balanced rows, Nendo ordered and the original Matched rows where contracts match. Keep free-order layouts in a separate comparison. Record incompatibilities and failures instead of silently excluding difficult cases.
- Include equal siblings at 7, 11, 13, 14 and 15, mixed leaf runs, uneven forests, deep chains, long and multilingual labels, banking, the manual gallery, edit sequences and the 1,700-leaf stress tree. Cross with 16:9, 4:3, A4 landscape, square and narrow width limits. Add real user-approved models before generalizing beyond synthetic data.
- Freeze complete model families for held-out review. Variants, widths and edits of one tree stay in the same split. Version inputs, fonts, renderer, budgets, candidate hashes and decision traces.
- Record hard failures, cap hits, median and p95 runtime, peak candidate counts and every visual metric. Compare against exhaustive enumeration on tiny trees within the same row rules. A solver that permits reordering answers a different question.

### Blind review and decision rule

1. Use the [banking pilot](visual-review.html) to check the review procedure. It compares all ten unordered pairs of the five historical finalists. It cannot validate the new search. The [fixture](matched-rows-bank.json) also tests the 143/144 px feasibility boundary.
2. For the main study, start with 40 distinct control/treatment pairs spread across at least eight model families. Randomize sides and order. Add four hidden repeats with swapped sides. Record ties, reject-both, reasons and confidence. Reveal metrics only after the session. Record identical geometries as ties without wasting a reviewer's time.
3. Use a second task session to measure correct parent identification, time to locate a capability and time to find it again after an edit. Counterbalance variants across reviewers to reduce practice effects. Report human and automated judgements separately. One person's taste supports a personal default.
4. Report wins, losses, ties and rejections by family and reviewer. Compute net preference as `(wins − losses) / all original pairs`, then average family results equally. Exclude repeats from the estimate. Report repeat agreement and uncertainty by resampling whole families. Forty pairs are a pilot. Do not claim a population preference from one reviewer or a handful of related models.
5. **Proposed promotion gate.** Require zero hard failures on feasible benchmarks, deterministic replay, the banking height match, no new budget failures and no increase in reject-both rate against a fixed reference panel. Require positive held-out net preference with a family-level 95% interval above zero, plus no material loss in reading accuracy, edit stability or runtime under predeclared product limits. If evidence is inconclusive, retain the baseline and publish counterexamples.

### Learning from disagreements

When a reader prefers the lower-ranked map, keep the pair and the reason. Inspect the first rule that separated the two candidates. If a reader prefers a wider gap because it clarifies parentage, test a measure of separation between groups. If the preferred candidate never reached the final comparison, investigate search and pruning before changing the ranking.

Once enough independent human comparisons exist, fit a simple pairwise preference model to differences in the recorded measures. Use it offline to identify which measurements predict choices better than the existing rule order, including a comparison with an area-only predictor. Check predictions on unseen families, track ties and rejections separately, and freeze any accepted change in a versioned deterministic rule. Never let a preference model relax correctness or readability.

The first decision is whether neighbour-aware retention deserves its search budget. Only after that should Capviz tune the ranking, add variable leaf sizes or explore unordered packing.
