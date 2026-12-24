# Layout engine: API and file formats

This page is about the layout engine of the capability map. For the views, see [the library](library.md) and [the model](model.md).

The engine is a synchronous, dependency-free ESM package for Node or a browser bundler. It does not read the DOM, measure elapsed time, contact an AI service or change the input tree. Browser rendering and timing are separate. Public declarations are built from [the core contracts](../src/core/types.ts).

| Import | Exports |
|---|---|
| `@trohde/capviz` | All of `@trohde/capviz/engine`, and [the library](library.md) with all views |
| `@trohde/capviz/engine` | `layout`, `frames`, `defaults`, `asModel`, `measureText`, `renderSvg`, `LayoutError` and types |
| `@trohde/capviz/render` | `renderSvg`, `escapeXml` |
| `@trohde/capviz/evaluation` | `validate`, `evaluate`, `geometry`, `assess`, `movement`, `trajectory`, `whitespace` and analysis types |
| `@trohde/capviz/experiments` | `edit`, `steps`, `Dataset`, `Sequence` |

## Model

```json
{
  "id": "network",
  "name": "Network operations",
  "roots": [
    {
      "id": "field",
      "name": "Field service",
      "children": [
        {"id": "dispatch", "name": "Dispatch"},
        {"id": "maintenance", "name": "Maintenance"}
      ]
    },
    {"id": "assurance", "name": "Service assurance"}
  ]
}
```

A capability requires nonblank string `id` and `name`. IDs are unique across the full input, including invisible descendants. Optional `children` is an ordered array. Optional `collapsed: true` hides descendants in the view. Empty children mean a leaf. A single capability, an array of roots, `{ tree: capability }` and `{ roots, id?, name? }` are accepted. `asModel(input)` returns the normalized wrapper and shares the input nodes. Presentation metadata on a dataset does not set layout options.

`layout(input, options?)` accepts the following settings. Pixel values are logical layout units. Numeric settings must be safe integers.

| Setting | Default | Meaning |
|---|---|---|
| `algorithm` | `capviz` | Also `balanced`, `ordered`, `matched` |
| `frame` | 1600 × 900 | Positive `width` and `height`. The ratio affects selection and the numbers give a display target. Presets are `frames['16:9']`, `frames['4:3']` (1200 × 900), `frames['1:1']` (1000 × 1000) and `frames.A4` (1400 × 990 landscape approximation) |
| `maxWidth` | unset | Hard width limit independent of target scale. Changes the objective to minimum height with a bounded allowance |
| `leafWidth`, `leafHeight` | 176, 64 | Fixed across all visible leaves, including collapsed groups |
| `padding`, `gap` | 10, 8 | Uniform inner margin and minimum sibling separation. Zero is allowed |
| `titleHeight` | 40 | Actual group title band, additional to top padding |
| `fontSize` | 14 | Common font size, 6 through 128 |
| `depth` | 0 | All levels. Positive values stop at that visible level, counting real roots as 1 |
| `collapsed` | `[]` | Additional collapsed IDs. Remove the flag in the model to override an explicitly collapsed input |
| `previous` | unset | Earlier `Layout`. Stable IDs identify common nodes. CapViz alone uses it to select placements |
| `frontier` | 24 | Retained child alternatives for the bounded searches, 4 through 64 |
| `budget` | 800,000 | Search units from 0 to 5,000,000. The separate balanced pass is outside the budget |
| `neighbourRetention` | true | Reserve slots for neighbour-requested heights |
| `revision` | `flush` | For `algorithm: 'capviz'`, `flush` aligns group edges, `stable` keeps natural group sizes, `adaptive` tries bounded alignment and new rows, and experimental `auto` selects Flush or Adaptive Flush. Earlier revisions include `initial`, `cohesion`, `guidesTrial`, `guides` and `hierarchy`. |
| `locks` | `[]` | Non-empty hard placement requests are rejected as unsupported |

Geometric sizes, frame dimensions and `maxWidth` range from 1 to 10,000,000. Padding, gap and depth range from 0 to 10,000,000. Unknown options are rejected. Supply only serializable settings. Treat exported presets and results as immutable.

### Choosing a revision

`layout(model)` and `layout(model, { revision: 'flush' })` give the same result. Choose `revision: 'stable'` or `--revision stable` to reproduce the former default. The [fulfilment example](../examples/integrate.mjs) renders all three explicit choices.

### Experimental Auto

Use `revision: 'auto'` with the default `capviz` algorithm. Other algorithms reject this combination with `invalid-option`. The [two-frame sample](../examples/auto.mjs) demonstrates both possible choices.

```ts
const result = layout(model, { revision: 'auto', frame: frames['1:1'] })
if (result.auto) {
  const { rule, selected, reason, comparison } = result.auto
  console.log(rule, selected, reason, comparison?.savedLeafAreas)
}
```

The result keeps `options.revision === 'auto'` for replay. The optional `Layout.auto` field has type `AutoDecision`. It exists only for Auto calls.

| Field | Meaning |
|---|---|
| `rule` | `'auto-v1'` |
| `selected` | `'flush'` or `'adaptive'`, the placement contract used for validation and reuse |
| `reason` | Human-readable explanation. Use `selected` for program logic. |
| `comparison.rows`, `comparison.displayType` | Domain row counts and fitted type in px, both ordered Flush then Adaptive Flush |
| `comparison.savedLeafAreas` | Free space saved by the alternative, in leaf areas. Negative means more free space. |
| `comparison.relief`, `comparison.groupId` | Largest decrease in expansion ratio for a group moving to a wider row of its own. Zero has no associated ID. |

The [rule](algorithm.md#experimental-auto) compares valid fresh candidates. `comparison` is absent for updates and when a candidate fails validation or exhausts its budget. The budget applies separately to each search, so Auto can cost roughly two searches plus validation and measurement. `stats` and `diagnostics` describe the selected candidate, including any balanced fallback. Check `stats.fallback` before interpreting the result.

### Continuing a map

Pass the saved settings and the previous drawing together. When the request is Auto, edits keep the prior CapViz Flush or Adaptive Flush selection. Other prior methods start from Flush. Omit `previous` to compare afresh. Passing only `previous` leaves the new request at its default, Flush.

```ts
const updated = layout(editedModel, { ...savedLayout.options, previous: savedLayout })
```

## Output

`Layout.version` is 1. The outer width and height tightly enclose the visible roots. `nodes` is a flat, ordered depth-first list. There is no artificial node in this list. Each placement includes the following fields.

- `id`, `name`, `parentId` (null at the top), `depth`, `leaf`, `collapsed` and a zero-based sibling `row`.
- `fit?: { width, height }` records the unstretched size only on an expanded group. Save it with the layout. Both validation and incremental search reconstruct these dimensions from the rows before trusting them. Altered, missing or surplus values yield `invalid-fit` on validation and `invalid-previous` when reused.
- `x`, `y`, `width` and `height` in diagram coordinates measured from the top left. `localX` and `localY` are offsets from the parent's outer top left. A centred row can have half-pixel offsets.
- `label.lines`, estimated pixel `widths`, `lineHeight`, `size`, `fits` and a node-local `box`. Render leaves centred in their rectangle and titles within the reserved top band. The SVG renderer centres the line block and uses a baseline offset of 0.35 times the font size. It uses Arial, Helvetica or a sans-serif fallback.

`options` stores resolved settings without `previous`. `diagnostics` is an array of `{ code, severity, message, id? }`. `stats` records search counts, pruned shapes, maximum child frontier and partial beam, competing root sizes, budget state, reasons and a sample of up to 256 retention decisions. Counts refer to search operations and may include seed and fallback construction. Timing is excluded to keep output deterministic.

`measureText(text, size, strong?)` estimates widths from built-in regular and bold Latin tables, Unicode decomposition, conservative fallback widths and a 2.5% buffer. It is not a shaping engine. Words are preferred as units. Long individual tokens can split by code point. When changing a font or using complex scripts, audit the resulting text with the destination renderer. Font glyphs are not embedded.

## Incremental use

```ts
import { layout, frames, renderSvg } from '@trohde/capviz/engine'
import { evaluate, assess } from '@trohde/capviz/evaluation'
import { edit } from '@trohde/capviz/experiments'

const first = { roots: [{ id: 'ops', name: 'Operations', children: [
  { id: 'monitor', name: 'Monitoring' }
] }] }
const before = layout(first, { frame: frames.A4 })
const second = edit(first, [{
  type: 'add', parentId: 'ops', node: { id: 'respond', name: 'Incident response' }
}])
const after = layout(second, { ...before.options, previous: before })
const check = evaluate(second, after, before)
const attention = assess(after, check.analysis, check.violations)
if (check.violations.length) throw Error(check.violations[0].message)
const svg = renderSvg(after)
```

An update recomputes alternatives, so it can be slower than a fresh call. Prior coordinates are soft preferences. Reusing an unchanged model is meaningful only with matching IDs. Renames and reparenting are tracked separately in movement statistics. Layout updates never change sibling order.

`edit(model, operations)` returns a revised model. Operations are `add` with `node`, `remove` with `nodeId`, `rename` with `nodeId` and `name`, or `move` with `nodeId`. Add and move use `parentId` (null for roots) and optional zero-based `index`. `steps(model, sequence)` returns the original followed by every edit state. For a dataset example, see [community health](../data/care.json).

## Failure contracts

- Malformed trees, invalid settings, unknown options, invalid prior geometry, unsupported placement locks and impossible minimum widths throw `LayoutError`. Read `code` and optional `id`. A width must fit a leaf and both margins of every expanded ancestor.
- A search limit returns the independently built balanced result with `stats.fallback`, `stats.exhausted` and a warning. A sampling limit restricts the search and emits an informational diagnostic. Always inspect the actual diagnostics.
- Unfittable labels leave the boxes in place and produce errors with the affected IDs. Increase the shared dimensions or title height, or shorten the labels. `renderSvg` is a pure renderer. Check `evaluate` before rendering an externally supplied or possibly invalid layout.
- `validate(input, layout, { locked, looseInsets })` independently audits geometry. `locked` expects exact external rectangles. `looseInsets` is reserved for the historical manual drawing, which permits extra space inside its groups. Normal generated maps use tight insets.

## CLI details

Use `node cli/capviz.mjs --help` from the repository. Input is a path, `-` for standard input or `--fixture ID`. Commands write to standard output unless given `--out`. A flat `--config` file uses the option keys above. Command-line overrides include `--algorithm`, `--frame`, `--width`, `--depth`, `--budget`, `--frontier`, `--previous` and `--revision`. Validation with `--layout` uses the settings recorded in that layout. `--manual` selects the September drawing and fixed dimensions. The CLI renders SVG. Use the workbench for PNG.

Use `--revision auto` for `layout`, `render`, `validate` or `benchmark`. Layout and validation JSON include the decision. Rendering to a file prints the decision on standard error. SVG output contains only the drawing. A benchmark with `--revision auto` defaults to the CapViz algorithm alone and includes the decision per cell.

The CLI rejects conflicting layout settings for saved or manual geometry. Use `--previous` to measure movement against a prior result. For benchmarks, use a catalog fixture or a split and select algorithms and frames with the corresponding command-line flags. The benchmark replays each edit sequence from the start.

Exit 0 means success, possibly with an explicit balanced fallback. Exit 1 indicates hard violations, including label overflow. Exit 2 indicates a bad request, file error, unsupported option or thrown layout error. Benchmark collects per-cell failures and exits 1 if any fail. See [the full evaluation procedure](evaluation.md).
