# Changelog

## Unreleased

- Six new sample models: an insurer, an online retailer, a manufacturer, a telecom operator, an electricity grid and a university.
- A page on the website for each view, each model and each guide, and small demos to play with.
- Four complete [examples](README.md#examples): one HTML file, a React app, a dashboard and a report in Node.
- A guide for [contributors](CONTRIBUTING.md), a page about [security](SECURITY.md) and forms for issues.

## 1.0.0 (2026-12-23)

The first release. The version before it, 0.1.0, had the layout engine and the workbench only.

**The library**

- [22 views](docs/views.md) of one capability model. Each view answers one question and writes its findings in sentences.
- [A flexible model](docs/model.md): a tree with any attributes, links and sets. Only the names are necessary. CapViz connects your attributes to the views by their meaning, and `overview` tells what each view needs.
- `mount` puts a live view in a page, with a tooltip, a selection, zoom, keys and controls. When the view changes, each capability moves to its new place.
- `draw` and `toSvg` make a file in Node or in a browser. The same input gives the same file. In a browser, `png` makes a picture.
- `<cap-view>` is an HTML element for a page without a framework.
- `parseTable` and `fromTable` read rows from Excel, Google Sheets, CSV and TSV.
- Light, dark and print themes, and colours and fonts of your own.
- [`defineView`](docs/custom-views.md) makes a view of your own. It gets all that the built-in views have.
- A [JSON schema](schema/model-v1.json) for a model, and four samples: a bank, a hospital, a small city and an airline.

**The Atlas app**

- [Atlas](https://thomasrohde.github.io/CapViz/atlas/) shows a model in all views, side by side or two at a time, with a tour, a table that you can edit and files for your slides. It also reads your own sheet, and the sheet stays in the browser.
- [A link](docs/atlas.md#a-link-to-a-view) opens a view with its options, and `embed=1` puts it in a frame in another page.

**The layout engine**

- The engine of version 0.1.0 is now `capviz/engine`. The import `capviz` has it too, so earlier code continues to work.
- The workbench moved to [`/workbench/`](https://thomasrohde.github.io/CapViz/workbench/).

**The website**

- [A page](https://thomasrohde.github.io/CapViz/) that the library draws, with a film of 86 seconds.
