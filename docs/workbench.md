# CapViz workbench

[Open the workbench](https://thomasrohde.github.io/CapViz/workbench/) or [run it locally](../README.md#run-the-workbench). The examples below use the hosted version. To open one locally, copy the query string starting with `?` to the end of your local workbench URL. Imported models are processed in the browser.

## Explore a model

Choose a model or use **Import JSON** to load a file such as [order fulfilment](../examples/fulfilment.json). A model can have one root or many. Each capability needs a unique ID and a name. The order of siblings in the input determines the reading order. See [accepted formats](api.md#model).

The workbench starts with **CapViz · Flush**. On the [fulfilment sample](../examples/fulfilment.json), notice how Dispatch lines up with Order management. Choose **CapViz · Stable** to see how tightly each group fits its contents, or **06 · Adaptive Flush** to try another row arrangement.

The **Layout** panel controls leaf dimensions, margins, gaps and title bands. Choose a target frame to influence the composition. Set a width limit to impose a hard maximum. The **Frame** button above the canvas shows the presentation area.

| Action | How |
| --- | --- |
| Pan | Drag the map or focus it and use the arrow keys |
| Zoom | Use the wheel, pinch, or press `+` or `-` with the canvas focused |
| Fit the whole map | Double-click the canvas, select **Fit**, or press `0` |
| Inspect a group | Select its title to see its size, coordinates, parent path and collapse control |
| Find a capability | Open **Find** or press Ctrl/Cmd+F and enter a visible name or ID |

For a large model, [start at three levels](https://thomasrohde.github.io/CapViz/workbench/?model=enterprise-1700&depth=3). To search the entire tree, set **Visible levels** to **All** and expand any collapsed groups. Try searching for `Capability 2012`.

## Compare layouts

[Compare the fibre maps](https://thomasrohde.github.io/CapViz/workbench/?model=telecom&compare=ordered&inspect=report). **Same scale** synchronizes navigation. **Frame fit** fits each drawing to its target frame and lets you navigate independently. Select the A or B heading to inspect or export that side.

![Flush and Ordered frontier side by side with the quality inspector open](../research/gallery/flush-comparison.png)

In **Inspect**, select a finding to jump to its location, or turn on an overlay to examine alignment, uneven row heights, empty rectangles or label bounds. [Compare Flush and Adaptive Flush](https://thomasrohde.github.io/CapViz/workbench/?model=telecom&frame=1:1&baseline=flush&compare=adaptive&inspect=stretch) with **Stretched groups** enabled. A dashed border identifies each expanded group. Shading shows the extra height.

Use `baseline=stable` in a link to open the former default on side A. For example, [compare Stable and Flush](https://thomasrohde.github.io/CapViz/workbench/?model=telecom&baseline=stable&compare=flush&inspect=mismatch). For three-way comparisons, the [research viewer](https://thomasrohde.github.io/CapViz/research/gallery/review.html) shows the original panel and an earlier Auto prototype.

### Try Auto

Choose **Auto · Experimental** under **Experiments** in either algorithm menu. The map heading shows the selected revision. In **Inspect**, the Auto panel explains the decision and compares domain rows, free space and fitted type. The measurements always run from Flush to Adaptive Flush, regardless of which side holds the Auto map.

[Inspect the square fibre map](https://thomasrohde.github.io/CapViz/workbench/?model=telecom&frame=1:1&baseline=auto&compare=flush&inspect=report) and switch to **16:9**. The square map uses Adaptive Flush. The wide map keeps Flush and displays **Identical**. You can also use `compare=auto` on side B.

![Pane B shows the experimental Auto decision and the group that stretches less](../research/gallery/auto-workbench.png)

Auto keeps the prior Flush or Adaptive Flush choice during incremental updates. A fresh layout compares both revisions again. Blind review hides the decision until reveal and skips identical drawings. The exported layout, experiment and preference log retain the choice and reason. See [the decision fields](api.md#experimental-auto).

Two historical comparisons use the original geometry settings.

- [Banking at the 498 px width limit](https://thomasrohde.github.io/CapViz/workbench/?model=matched-bank&baseline=stable&compare=matched&reference=498) reproduces the October example. Stable and Matched rows give the same drawing. Flush expands groups within the same 488 × 568 px map.
- [Bank showcase with the hand composition](https://thomasrohde.github.io/CapViz/workbench/?model=gallery-36&baseline=stable&compare=manual) applies the September leaf and title sizes to both sides. The reference drawing allows extra space inside its groups.

## Follow an edit

[Add patient navigation](https://thomasrohde.github.io/CapViz/workbench/?model=care&compare=edit&step=1&inspect=movement) to the community health model. Green marks additions, dashed red marks removals, and arrows trace the centres of capabilities present in both versions.

![The First contact group before and after the patient navigation edit in Flush](../research/gallery/flush-edit.png)

**Before and after edit** shows consecutive model states. **Fresh vs incremental** shows the same edited state twice. Only the incremental layout uses previous geometry to choose placements. The retail bank, community health and thirteen-sibling models include edit sequences.

For your own data, import a file, choose **Pin map**, then import the revised file. Keep IDs stable across revisions. The pinned map remains in the tab until replaced or reloaded.

## Review and export

Set two algorithms and choose **Blind review**. Choose A, B, tie or neither, enter a reason, and save to reveal the algorithm names. The next pair comes from a shuffled model queue. Identical images, invalid layouts and fallback results are skipped. Human and AI judgments are recorded separately.

**Export** provides clean SVG or PNG, model JSON, layout JSON, a complete experiment or the preference log. Diagnostic overlays stay out of image exports. The PNG uses a white background and targets 2× resolution, capped at 40 megapixels and 12,000 pixels per side. Resolve failed checks before exporting images.

The browser stores preferences locally for this origin. Export them before clearing site data or changing ports. Experiment files contain the models and placements. Review their contents before sharing. The [evaluation guide](evaluation.md) explains how to replay an experiment and analyse preferences.

## Local server

After building, `npm start` reuses compiled files. To use a different port, run `node tools/serve.mjs 4190` and substitute that port in the example links. Reload after rebuilding TypeScript. The web worker and modules need HTTP, so open the server URL instead of opening the HTML file from disk.
