# The Atlas app

Atlas shows one model in all views, in your browser. You need no code and no account. [Open Atlas](https://thomasrohde.github.io/CapViz/atlas/).

## What you can do

- **Views.** The column at the left shows a live picture of each view. Use `[` and `]` for the view before and after. **All views** shows them side by side.
- **Tour.** Twelve stops tell the story of one organisation. Page Down goes to the next stop, and Page Up goes back. With **Listen**, a voice tells the story in English, and the tour goes on by itself.
- **Notes.** Point to a sentence, and the map shows the capabilities that it is about. Select a capability to see its values and its neighbours, or what happens when it stops. **Listen** plays a short explanation of the view.
- **Table.** Change a value, and the picture changes at once.
- **Compare.** Two views side by side have the same selection.
- **Find.** Press `/`.
- **Export.** A picture as SVG or PNG, a poster with a title, the model as a file, or a link.
- **Code.** The code for exactly what is on the screen.

## Your data

Select **Use your data**. Paste rows from a spreadsheet, or drop a CSV or JSON file on the page. The app tells how many views your data opens, and what the other views need. [A sheet](model.md#a-sheet) explains the columns.

The data stays in this browser. Atlas keeps the last model that you opened, until you open another one or delete the data of the site. To keep a model, or to move it to another computer, select **Export** and then **Model as JSON**.

An `.xlsx` file does not work directly. Copy the cells, or save the sheet as **CSV UTF-8**.

## A link to a view

The address holds what you see. You can also write it:

| Key | Example | Meaning |
|---|---|---|
| `view` | `view=shockwave` | The id of [a view](views.md) |
| `with` | `with=territory` | A second view |
| `model` | `model=city-hospital` | A sample: `retail-bank`, `insurer`, `online-retailer`, `manufacturer`, `telecom-operator`, `electricity-grid`, `city-hospital`, `university` or `small-city` |
| `select` | `select=payment-processing` | The selected capability |
| `focus`, `level` | `focus=payments`, `level=2` | A part of the model, or its first levels |
| `theme` | `theme=dark` | `light` or `dark`. Without it, Atlas follows the setting of the computer |
| `by-…` | `by-size=people` | The attribute for a channel |
| A parameter | `hours=12` | A parameter of the view |
| `embed` | `embed=1` | Only the view and its controls, for a frame in another page |

Example: [what stops in 12 hours when payments fail](https://thomasrohde.github.io/CapViz/atlas/?view=shockwave&capability=payment-processing&hours=12&theme=dark).

A link holds no data. A person who opens your link sees your view, but not your own model. Send them the model as a file. To put your own model in a page of Confluence, SharePoint or Notion, use [this recipe](recipes.md#a-live-view-in-confluence-sharepoint-or-notion).

## Build your own app

Atlas is also an example of an app on top of CapViz. It has no framework, and it uses only the public functions of the library. The code is in [`app/`](../app). To run it on your computer:

```sh
git clone https://github.com/ThomasRohde/CapViz.git
cd CapViz
npm ci
npm run dev
```

Then open the address that you see in the terminal.
