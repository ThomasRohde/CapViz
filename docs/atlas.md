# The Atlas app

[Open Atlas](https://thomasrohde.github.io/CapViz/atlas/). It shows one model in all views, and it is an example of an app on top of CapViz. It has no framework. The code is in [`app/`](../app), and it uses only the public functions of the library.

## What you can do

- **Views.** The column at the left shows a live picture of each view. Use `[` and `]` for the view before and after. **All views** shows them side by side.
- **Tour.** Twelve stops tell the story of one organisation. The arrow keys go to the next stop.
- **Notes.** Point to a sentence, and the map shows the capabilities that it is about. Select a capability to see its values and its neighbours, or what happens when it stops.
- **Table.** Change a value, and the picture changes at once.
- **Compare.** Two views side by side have the same selection.
- **Find.** Press `/`.
- **Export.** SVG, PNG, a poster, the model, or a link.
- **Code.** The code for exactly what is on the screen.

## Your data

Select **Use your data**. Paste rows from a spreadsheet, or drop a CSV or JSON file on the page. The app tells how many views your data opens, and what the other views need. The data stays in the browser. [The model](model.md#a-sheet) explains the columns.

## A link to a view

The address holds what you see. You can also write it:

| Key | Example | Meaning |
|---|---|---|
| `view` | `view=shockwave` | The id of [a view](views.md) |
| `with` | `with=territory` | A second view |
| `model` | `model=city-hospital` | `retail-bank`, `city-hospital` or `small-city` |
| `select` | `select=payment-processing` | The selected capability |
| `focus`, `level` | `focus=payments`, `level=2` | A part of the model, or its first levels |
| `theme` | `theme=dark` | `light` or `dark` |
| `by-…` | `by-size=people` | The attribute for a channel |
| A parameter | `hours=12` | A parameter of the view |
| `embed` | `embed=1` | Only the view and its controls, for a frame in another page |

Example: [what stops in 12 hours when payments fail](https://thomasrohde.github.io/CapViz/atlas/?view=shockwave&capability=payment-processing&hours=12&theme=dark).

A link holds no data. A person who opens your link sees your view, but not your own model. Send them the model as a file.
