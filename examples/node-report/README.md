# A report in Node

This script makes one SVG file for each view, and a Markdown page with the findings. It needs no browser, so you can run it in a CI job each time your model changes.

```sh
npm install
npm run report
```

You need Git and Node.js 22 or newer. The first install builds CapViz from GitHub, and that takes about a minute. With pnpm, yarn or bun, first put [the finished package](../../docs/library.md#install) in `package.json`. The result is in `report/`. Open `report/report.md`.

Use your own model, as JSON or as a table from a spreadsheet:

```sh
node report.mjs my-model.json
node report.mjs my-sheet.csv my-folder
```

The report also tells you which views need more data. When a link or a list in the model points to a capability that does not exist, the report names it, and the script stops with exit code 1.

## In GitHub Actions

Put `package.json`, `report.mjs` and your model in a repository, and add this file as `.github/workflows/report.yml`:

```yaml
name: Capability report
on:
  push:
    paths: ['my-model.json']

permissions:
  contents: read

jobs:
  report:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - run: npm install
      - run: node report.mjs my-model.json
      - uses: actions/upload-artifact@v7
        if: always()
        with:
          name: capability-report
          path: report
```

The sample model is a hospital. All its data is invented.
