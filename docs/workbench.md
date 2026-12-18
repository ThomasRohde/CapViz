# CapViz workbench

[Start the local server](../README.md#run-the-workbench), then open [the workbench](http://127.0.0.1:4186/). All links to interactive examples on this page use the default local port, 4186.

## Explore a model

Choose a model or use **Import JSON** to load a file such as [order fulfilment](../examples/fulfilment.json). A model can have one root or many. Each capability needs a unique ID and a name. The order of siblings in the input determines the reading order. See [accepted formats](api.md#model).

The **Layout** panel controls leaf dimensions, margins, gaps and title bands. Choose a target frame to influence the composition. Set a width limit to impose a hard maximum. The **Frame** button above the canvas shows the presentation area.

| Action | How |
| --- | --- |
| Pan | Drag the map or focus it and use the arrow keys |
| Zoom | Use the wheel, pinch, or press `+` or `-` with the canvas focused |
| Fit the whole map | Double-click the canvas, select **Fit**, or press `0` |
| Inspect a group | Select its title to see its size, coordinates, parent path and collapse control |
| Find a capability | Open **Find** or press Ctrl/Cmd+F and enter a visible name or ID |

For a large model, [start at three levels](http://127.0.0.1:4186/?model=enterprise-1700&depth=3). To search the entire tree, set **Visible levels** to **All** and expand any collapsed groups. Try searching for `Capability 2012`.

## Compare layouts

[Compare the fibre maps](http://127.0.0.1:4186/?model=telecom&compare=ordered&inspect=report). **Same scale** synchronizes navigation. **Frame fit** fits each drawing to its target frame and lets you navigate independently. Select the A or B heading to inspect or export that side.

![Synchronized comparison showing CapViz and the ordered frontier with the quality inspector open](../research/gallery/m5-comparison.png)

In **Inspect**, select a finding to jump to its location, or turn on an overlay to examine alignment, uneven row heights, empty rectangles or label bounds. For example, [compare the two manufacturing maps](http://127.0.0.1:4186/?model=factory&compare=ordered&inspect=space). A smaller empty rectangle can make peer relationships harder to read.

Two historical comparisons use the original geometry settings.

- [Banking at the 498 px width limit](http://127.0.0.1:4186/?model=matched-bank&compare=matched&reference=498) reproduces the October Matched rows example.
- [Bank showcase with the hand composition](http://127.0.0.1:4186/?model=gallery-36&compare=manual) applies the September leaf and title sizes to both sides. The reference drawing allows extra space inside its groups.

## Follow an edit

[Add patient navigation](http://127.0.0.1:4186/?model=care&compare=edit&step=1&inspect=movement) to the community health model. Green marks additions, dashed red marks removals, and arrows trace the centres of capabilities present in both versions.

![The First contact group before and after the patient navigation edit](../research/gallery/m5-edit.png)

**Before and after edit** shows consecutive model states. **Fresh vs incremental** shows the same edited state twice. Only the incremental layout uses previous geometry to choose placements. The retail bank, community health and thirteen-sibling models include edit sequences.

For your own data, import a file, choose **Pin map**, then import the revised file. Keep IDs stable across revisions. The pinned map remains in the tab until replaced or reloaded.

## Review and export

Set two algorithms and choose **Blind review**. Choose A, B, tie or neither, enter a reason, and save to reveal the algorithm names. The next pair comes from a shuffled model queue. Identical images, invalid layouts and fallback results are skipped. Human and AI judgments are recorded separately.

**Export** provides clean SVG or PNG, model JSON, layout JSON, a complete experiment or the preference log. Diagnostic overlays stay out of image exports. The PNG uses a white background and targets 2× resolution, capped at 40 megapixels and 12,000 pixels per side. Resolve failed checks before exporting images.

The browser stores preferences locally for this origin. Export them before clearing site data or changing ports. Experiment files contain the models and placements. Review their contents before sharing. The [evaluation guide](evaluation.md) explains how to replay an experiment and analyse preferences.

## Local server

After building, `npm start` reuses compiled files. To use a different port, run `node tools/serve.mjs 4190` and substitute that port in the example links. Reload after rebuilding TypeScript. The web worker and modules need HTTP, so open the server URL instead of opening the HTML file from disk.
