# The model

A model is a tree of capabilities. Only the names are necessary. Each capability can also have attributes, such as a cost or an owner, and each attribute opens more views. You keep your own names for them.

- [Start with names](#start-with-names)
- [Attributes](#attributes)
- [Links](#links)
- [Sets](#sets)
- [An earlier version](#an-earlier-version)
- [A sheet](#a-sheet)
- [A sheet in code](#a-sheet-in-code)
- [An Excel workbook](#an-excel-workbook)
- [An ArchiMate file](#an-archimate-file)
- [Your own column names](#your-own-column-names)
- [Check what CapViz read](#check-what-capviz-read)
- [Problems in the data](#problems-in-the-data)
- [Error messages](#error-messages)

## Start with names

You can write a model as JSON, or as an object in your code. If you have a file already, go to [Excel](#an-excel-workbook) or [ArchiMate](#an-archimate-file).

```json
{
  "name": "Blue Airline",
  "roots": [
    {
      "id": "operations",
      "name": "Operations",
      "children": [
        { "id": "crew", "name": "Crew Rostering", "short": "Crew" },
        { "id": "fuel", "name": "Fuel Management", "short": "Fuel" }
      ]
    }
  ]
}
```

- The top level is a **domain**. The level below it is a **group**. The last level is a **capability**. A domain can hold capabilities directly, without a group.
- The tree can have any depth. Many organisations have five levels, L1 to L5. One branch can stop at L3 and the next one at L5. [Large models](library.md#large-models) tells what a view shows then.
- `id` is optional, but give one. Links, sets and earlier versions use it. Without an id, CapViz uses the position, such as `2.1.3`, and that changes when you move a capability.
- `short` is for views with little space.
- `color` on a domain is its colour in all views, such as `"color": "#0A3D62"`. A common name, such as `teal`, also works. On a lower level, `color` is an attribute.
- A list of capabilities is also a model, without the object around it. The key `capabilities` is another name for `roots`. The key `tree` holds one capability with all others below it.
- If the model has one root, CapViz shows its children as the domains. To show the root as one domain, use `createAtlas(model, { root: true })`.

CapViz never changes your model, and it never removes a key that it does not know. The [JSON schema](../schema/model-v1.json) has all details. Add this line to a model, and your editor helps you to write it:

```json
"$schema": "https://thomasrohde.github.io/CapViz/schema/model-v1.json"
```

## Attributes

Any other key on a capability is an attribute:

```json
{ "id": "fuel", "name": "Fuel Management", "maturity": 3, "annualCost": 41, "vendor": "Northern Fuel" }
```

CapViz finds the type of each attribute: a number, a category, a date, a series of numbers, or a text.

- Write a date as `2026-03-10` or `2026-03`.
- Write a series as a list with one number for each period: `"load": [60, 75, 110]`.
- If you do not know a value, leave it out. In JSON, one text such as `"n/a"` makes the attribute a text for all capabilities, and then a view cannot use it as a number. In a sheet, CapViz reads `n/a`, `unknown` and `-` as an empty cell.

A view asks for a **role**, not for a name. CapViz finds the role from the name of the attribute. Large letters, spaces and hyphens make no difference.

| Role         | What it means                                                         | Names that CapViz knows                                                  |
| ------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `maturity`   | How good it is now                                                    | maturity, now, current, as-is, score, rating, level, health, performance |
| `target`     | How good it must be                                                   | target, to-be, goal, desired, ambition, future                           |
| `importance` | How much it matters to the strategy                                   | importance, strategic, priority, criticality, business value             |
| `cost`       | Money                                                                 | cost, spend, budget, opex, investment, TCO                               |
| `people`     | Persons                                                               | FTE, headcount, staff, employees                                         |
| `advantage`  | The lead over the market                                              | advantage, lead, differentiation, uniqueness                             |
| `assessed`   | The date of the last assessment                                       | assessed, reviewed, updated                                              |
| `load`       | The work in each period, as a series                                  | load, demand, utilisation, workload, volume                              |
| `partner`    | The same measure for another organisation                             | partner, peer, benchmark, theirs                                         |
| `decision`   | Keep ours, use theirs or build new                                    | decision, disposition, choice, verdict                                   |
| `risk`       | A level of risk                                                       | risk, exposure, threat                                                   |
| `tolerance`  | How long it can be down                                               | impact tolerance, tolerance, RTO, MTPD, maximum downtime                 |
| `restart`    | How long it needs to start again                                      | restart time, recovery time, RTA                                         |
| `automation` | The part of the work that AI can do, from 0 to 100                    | automation, AI, AI potential, automatable                                |
| `visibility` | How much a customer sees of it, from 0 to 100                         | visibility, customer facing, customer contact, front stage               |
| `aspect`     | One part of the maturity, such as people or data. Give at least three | None. Declare it in `measures`                                           |

A longer name also works when it starts or ends with one of these words, such as `Annual run cost` or `Rating 2026`.

When a name does not tell the role, or when you want a better label, declare the attribute in `measures`. Each fact is optional.

```json
{
  "measures": {
    "q7": { "label": "Digital maturity", "role": "maturity", "domain": [1, 5] },
    "run": { "label": "Run cost", "role": "cost", "unit": "million euro", "aggregate": "sum" },
    "tier": { "categories": { "a": "Critical", "b": { "label": "Normal", "color": "#7F9AA6" } } }
  }
}
```

`domain` is the scale, from the lowest value to the highest value. `aggregate` tells how a group gets its value: `mean`, `sum`, `max` or `min`.

**Limits for red, amber and green.** `bands` gives a measure your own limits:

```json
{ "measures": { "maturity": { "bands": [2, 3.5] } } }
```

A maturity below 2 is red, below 3.5 is amber, and all others are green. A value that is exactly on a limit is in the higher band. For a risk, a cost, a load, a restart time and the age of an assessment, a high value is red. `"high": "bad"` or `"high": "good"` next to `bands` turns the direction. You can give one to five limits.

For your own names and colours, write each band. The last one has no `below`:

```json
{
  "measures": {
    "maturity": {
      "bands": [
        { "below": 2, "label": "Weak", "color": "#C8372D" },
        { "below": 3.5, "label": "On the way", "color": "#E9A23B" },
        { "label": "Good", "color": "#2E8B57" }
      ]
    }
  }
}
```

The bands are for the numbers that you see. A group with a sum, such as a cost, shows the band of the sum. [Limits for one drawing](library.md#limits-for-red-amber-and-green) do not change the model.

**Values on groups.** A group gets the mean of its capabilities. For `cost` and `people` it gets the sum. For `restart` it gets the longest time, and for `tolerance` the shortest. The opposite also works: put a value on a group, and each capability below it gets that level, or an equal part of that sum.

**Times.** The values of `tolerance` and `restart` are in hours. For another unit, write it in `measures`: `"unit": "minutes"`, `"days"` or `"weeks"`.

**Ages.** For a date, CapViz shows the age. It counts back from `asOf`, a date at the top level of the model. Without `asOf`, it counts back from the latest date in the data. So the picture does not change when you open it next month.

## Links

A link tells that one capability needs another one. In a sheet, write the suppliers in the column `Needs` of the capability that needs them, with the hours until it stops without them: `Crew (2 h); Check-in (1 h)`. In JSON, `from` supplies `to`. If `from` stops, `to` feels it. `delay` is the time in hours until that occurs.

```json
{ "links": [{ "from": "crew", "to": "boarding", "delay": 2 }] }
```

`crew` and `boarding` are the ids of two capabilities. A link can also start or end at a group. Then it stands for all capabilities below that group. In [a simulation](library.md#simulate-a-failure) it stays one link: the group stops its customers when all of it is down.

The [contact map](views.md#contact-map), the [shock wave](views.md#shock-wave) and the [outage](views.md#outage) are three of the views that use links.

## Sets

A set is a list of things that use or change capabilities. CapViz knows five roles: `products`, `journeys`, `systems`, `programmes` and `units`. A unit is a part of the organisation, such as an owner or a team. You can also add sets of your own, and use them in [a view of your own](custom-views.md).

```json
{
  "sets": {
    "products": {
      "items": [{ "id": "ticket", "name": "Ticket", "capabilities": ["pricing", "booking"] }]
    },
    "applications": {
      "role": "systems",
      "layers": ["Applications", "Platforms", "Infrastructure"],
      "items": [
        {
          "id": "roster",
          "name": "Roster tool",
          "layer": "Applications",
          "state": "end",
          "capabilities": ["crew"]
        }
      ]
    },
    "programmes": {
      "items": [
        {
          "id": "cloud",
          "name": "Cloud move",
          "start": "2027-01",
          "end": "2027-09",
          "capabilities": ["operations"]
        }
      ]
    }
  }
}
```

- For a journey, the order of the capabilities is the order of the steps. To get a [score](views.md#score), give each step a time: `{ "capability": "booking", "start": 2, "end": 5 }`. `stages` and `mood` are optional.
- For a system, `state` tells how long it has support: `supported`, `ageing`, `end` or `none`. CapViz also reads other words, such as invest, migrate and eliminate.
- For a programme, `start` and `end` are dates or numbers on one time axis.
- `color` gives an item its own colour.

## An earlier version

Put the earlier model in `baseline`. The [redline](views.md#redline) then shows what is new, what is gone, what has a new name, what moved, and which values changed. The same id means the same capability, so give each capability an id.

```json
{
  "roots": [
    { "id": "crew", "name": "Crew Planning" },
    { "id": "fuel", "name": "Fuel Management" }
  ],
  "baseline": { "roots": [{ "id": "crew", "name": "Crew Rostering" }] }
}
```

The function `compare` gives the same list as data. It takes two atlases:

```js
import { compare, createAtlas } from '@trohde/capviz'

for (const change of compare(createAtlas(before), createAtlas(after))) console.log(change.kind, change.name) // renamed Crew Planning, added Fuel Management
```

`compareValues` takes the same two atlases. It gives each attribute and each list that is not the same, such as the cost or the owners. `before` and `after` are the sum of a cost or the mean of a maturity, and `steps` has each capability with its value before and after:

```js
for (const { label, before, after, steps } of compareValues(createAtlas(old), createAtlas(now)))
  console.log(label, before, after, steps.length) // Cost 114.8 118.3 3
```

## A sheet

A sheet has one row for each capability. You can paste the rows in [Atlas](https://thomasrohde.github.io/CapViz/atlas/), [open the workbook](#an-excel-workbook), give the file to [the command line](cli.md), or [read it in code](#a-sheet-in-code). Only the names are necessary.

| Domain     | Capability      | Maturity | Cost | Owner               | Systems     | Needs                     |
| ---------- | --------------- | -------- | ---- | ------------------- | ----------- | ------------------------- |
| Operations | Crew Rostering  | 2.5      | 8.8  | Operations          | Roster tool | Aircraft Assignment (6 h) |
| Operations | Fuel Management | 3        | 41   | Operations; Finance | Fuel desk   |                           |

**The tree.** CapViz knows four ways to write it. One of them is sufficient:

| Columns                   | Example                                                                   |
| ------------------------- | ------------------------------------------------------------------------- |
| One column for each level | `L1` to `L5`, or `Level 1`, `Level 2`, or `Domain`, `Group`, `Capability` |
| The name and the parent   | `ID`, `Name`, `Parent`. The parent is an ID or a name                     |
| The name and a code       | `1`, `1.2` and `1.2.4` in the column `ID`                                 |
| The name and the level    | `Level` with `1`, `2`, `3`, with the rows in the order of the tree        |

- Similar names also work, such as Business area, Function, Business capability and L2 capability.
- Leave a cell empty when it repeats the cell above it.
- With one column for each level, a row stops at its own level. A capability at L3 has nothing in L4 and L5.
- An `ID` column keeps the ids, so links and earlier versions still work after a change of a name.

**The other columns.**

- Owner, Systems (or Tools), Products, Journeys and Projects become sets. Put a semicolon between two names. For a journey, a number gives the position: `Book a flight (2)`.
- Needs becomes links. `Aircraft Assignment (6 h)` has a delay of 6 hours. You can also write `2 d` for days. Between two capabilities, a comma also works.
- When two domains have a capability with the same name, write the domain before it: `Engineering / Planning`. An ID also works. Without them, CapViz takes the nearest one, and tells you.
- All other columns become attributes. The name of a column can have the unit or the scale: `Cost (million euro)`, `Maturity (1-5)`. An amount of money such as `Yearly run (kDKK)` is the cost, when it is the only one. `How good are we?` is the maturity.
- For a maturity or another grade, CapViz reads `3 - Defined` as 3.

**Rows as text.** A pasted row and a CSV file hold what you see in the cell, and not the number behind it. So look at these points, or open the workbook:

- CapViz finds the decimal sign from the full sheet. `1,200` is 1200, unless other cells use a comma for decimals, such as `3,5`. One `1.900` between numbers such as 4200 and 800 is 1900, and `ca. 7000` is 7000. Atlas and the command line tell you how they read such a number.
- A currency sign and a percent sign go away. Put the unit in `measures`.
- When most cells of a column are numbers, a cell such as `n/a` becomes empty. Atlas tells you which ones.
- When a capability is in two rows, the last number stays, and names in Owner, Systems or Needs come together. So two different capabilities with the same name in the same group become one. CapViz tells you which ones. Give them different names, or an `ID` column.
- Give date cells the format `yyyy-mm-dd`.
- Save a file as **CSV UTF-8**. Then letters such as æ, é and ü stay correct.

## A sheet in code

`parseTable` reads rows of text, and `fromTable` makes a model from them.

```js live
import { fromTable, mount, parseTable } from '@trohde/capviz'

// The separator is a comma, a semicolon or a tab.
const sheet = `Domain,Capability,Maturity,Target,Cost,Needs
Operations,Crew Rostering,2.5,4,8.8,Aircraft Assignment (6 h)
Operations,Aircraft Assignment,3.5,4,3.3,Line Maintenance (6 h)
Operations,Fuel Management,3,3.5,41,
Engineering,Line Maintenance,4,4,33.5,Parts Supply (12 h)
Engineering,Parts Supply,2,3.5,21.9,
Customer,Check-in,4,4.5,7.7,
Customer,Boarding,3.5,4,5.1,Crew Rostering (4 h); Check-in (1 h)`

const model = fromTable(parseTable(sheet), { name: 'Airline' })

mount('#map', { model, view: 'compass', fonts: 'atlas' })
```

### What CapViz says about a table

Both functions take a `note` function in their options. It gets one sentence for each value that CapViz left out and for each choice that it made, such as `Cost: 1,200 is read as 1200`:

```js
const rows = parseTable(sheet, { note: console.warn })
const model = fromTable(rows, { note: console.warn })
```

Without a `note` function, `fromTable` puts its sentences in `model.issues`. For a workbook, all sentences are there. Atlas shows them below **How CapViz reads your columns**.

The [example sheet](../models/airline.tsv) has more rows and all these columns.

## An Excel workbook

`fromWorkbook` reads an `.xlsx` or `.xlsm` file. It knows the same columns as [a sheet](#a-sheet). In a browser, [`openFile`](library.md#open-a-file) takes the file as it is, and also other kinds of files.

```js
import { readFileSync } from 'node:fs'
import { fromWorkbook } from '@trohde/capviz'

const model = await fromWorkbook(readFileSync('capabilities.xlsx'))
```

- CapViz takes the visible sheet that looks most like a list of capabilities. For another one, give `{ sheet: 'Name' }`.
- A title above the list, a merged cell, an empty row and a row with a total are not a problem.
- CapViz reads the results of formulas, and not the formulas. When a file has no results, open it in Excel and save it again.
- A second sheet with the columns `From` and `To` becomes links. A column `Delay (hours)` is optional.
- Macros do not run. An old `.xls` file, an `.xlsb` file and a file with a password do not open. Save them as `.xlsx`.

**From CapViz to Excel, and back.** `toWorkbook` writes a model as a workbook. The first sheet has one row for each capability at each level, with its id, its level and its place in the tree. In Excel, the small numbers at the top left show only the upper levels. Change values and names, add rows, save the file and open it in CapViz again. The ids, the links, the sets and the units are still there.

```js
import { toWorkbook } from '@trohde/capviz'

const file = await toWorkbook(model) // a Blob for a browser. In Node, use toWorkbookBytes
```

A workbook does not keep the earlier version, the stages of a journey and the colours of a category. JSON keeps all of these.

## An ArchiMate file

`fromArchimate` reads two kinds of files: the exchange file format of The Open Group, which many tools can export, and the `.archimate` file of Archi.

```js
import { readFileSync } from 'node:fs'
import { fromArchimate } from '@trohde/capviz'

const model = await fromArchimate(readFileSync('architecture.xml'))
```

| In ArchiMate                                            | In CapViz                                                                |
| ------------------------------------------------------- | ------------------------------------------------------------------------ |
| Capability                                              | A capability. When the file has none, CapViz uses the business functions |
| Composition, aggregation                                | The tree                                                                 |
| Serving, flow or triggering between two capabilities    | A link. The property `Delay` of the relation gives its hours             |
| Application component or service, system software, node | Systems, in layers                                                       |
| Business actor, business role                           | Units                                                                    |
| Product, work package                                   | Products, programmes                                                     |
| Value stream with its stages                            | A journey                                                                |
| Property                                                | An attribute, in the same way as a column of a sheet                     |

A file without a tree still gives a map. CapViz then uses the boxes in a diagram, or the folders.

**What CapViz had to choose.** A small fault does not stop the import. For example, a capability can have two parents, and CapViz uses one of them. Each choice is a sentence in [`atlas.issues`](#problems-in-the-data).

## Your own column names

Tell `fromTable` which columns make the tree, and use `measures` to tell what the numbers mean. Use the names exactly as they are in the sheet.

```js
const rows = parseTable(sheet)
const model = {
  ...fromTable(rows, { levels: ['Business area', 'Capability L2'] }),
  measures: { Q7: { label: 'Digital maturity', role: 'maturity', domain: [1, 5] } },
}
```

For a table with a parent column, use `{ id: 'Key', label: 'Title', parent: 'Belongs to' }`. There is [a complete recipe](recipes.md#an-export-with-your-own-column-names).

For a workbook, give the same options to `fromWorkbook` or `openFile`.

To add values from another source to a model, use `withValues`. The keys are the ids of the capabilities:

```js
const richer = withValues(model, { crew: { cost: 9 }, fuel: { cost: 41 } })
```

## Check what CapViz read

CapViz guesses the meaning of a column from its name. A wrong guess gives a wrong picture, and no error. So look one time at what CapViz read from each new source, most of all from the export of an architecture tool:

```js
import { createAtlas, overview } from '@trohde/capviz'

const atlas = createAtlas(model)

// The tree. Are these your domains, and is this the correct number of capabilities?
console.log(
  atlas.domains.map((d) => d.name),
  atlas.leaves.length,
)

// Each attribute, its type, and the role that CapViz gave it.
for (const m of atlas.measures.values()) console.log(m.label, m.type, m.role)

// The faults that do not stop a drawing.
for (const issue of atlas.issues) console.log(issue.message)

// The attribute that each view uses.
for (const { view, ready, encoding } of overview(atlas)) if (ready) console.log(view, encoding)
```

In [Atlas](https://thomasrohde.github.io/CapViz/atlas/), the legend and the box at the pointer have the name of the attribute that the view uses.

A view stays closed when it can only guess. For example, the [mobile](views.md#mobile) needs an attribute with the role `importance`, and does not take the maturity in its place. With `encode`, you can still choose.

| What you see                           | Why                                                                                                                 | What to do                                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Each capability is a domain            | CapViz does not know the name of the column with the domains, such as `Pillar`                                      | Give the columns: `fromTable(rows, { levels: ['Pillar', 'Function'] })`                                           |
| A cost is not there for one capability | The cell has a text, such as `not yet known`. CapViz leaves it empty and [says so](#what-capviz-says-about-a-table) | Write the number. `€ 40`, `1,200`, `2.5m` and `3 - Defined` are numbers too                                       |
| The type of a cost is `text`           | Most cells of the column have no number                                                                             | Write numbers in more than half of the cells                                                                      |
| A cost is a thousand times too small   | Another cell in the sheet uses a comma for decimals, such as `3,5`. Then `1,200` is 1.2                             | Write `1200`                                                                                                      |
| A view uses the wrong attribute        | Two columns have names for the same role                                                                            | Give the correct one [a role](#attributes) in `measures`, or use [`encode`](library.md#choose-the-data-of-a-view) |

## Problems in the data

A fault that makes a drawing impossible stops with a `ModelError`. It has a `code`, a message and the `id`. A small fault does not stop the drawing. You find it in `createAtlas(model).issues`. Look at this list each time you make a new model.

When a view needs more data, `draw` stops with a `MissingDataError`. `mount` shows a short text that tells the reader what to add. Use `overview(model)` to know this before you draw.

## Error messages

The dots stand for a name or an id from your model.

| Message                                            | Code                 | What to do                                                                                                     |
| -------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------- |
| Two capabilities have the id …                     | `duplicate-id`       | Give one of them another id. An id is unique in the full model, not only in its domain                         |
| The capability at … has no name                    | `missing-name`       | The place `2.1.3` is the third child of the first child of the second domain. Give it a `name`                 |
| Expected a capability at …                         | `invalid-capability` | A list of children holds a text or an empty value. Each child is an object                                     |
| The children of … must be a list                   | `invalid-children`   | Write `"children": [ … ]`                                                                                      |
| The model has no `roots`, `capabilities` or `tree` | `invalid-model`      | Put your list in `roots`, or give the list alone                                                               |
| The model has no capabilities                      | `empty-model`        | The list is empty                                                                                              |
| No capability has the id …                         | `unknown-focus`      | The `focus` is an id, not a name                                                                               |
| The table has no rows                              | `empty-table`        | The text needs a line with the names of the columns, and lines below it                                        |
| The table has no column with capability names      | `no-levels`          | Tell which columns make the tree, with `levels`                                                                |
| … has the parent …, which is not in the table      | `unknown-parent`     | Add the parent as a row, or make the cell empty for a domain                                                   |
| Some capabilities are their own ancestor           | `parent-loop`        | A is below B, and B is below A. Correct the column with the parents                                            |
| No view has the id …                               | `unknown-view`       | The message has all ids. [The views](views.md) explains them                                                   |
| The model has no attribute with the name …         | `unknown-measure`    | The name in `encode` is different from the name in your data. Large and small letters count                    |
| … cannot use … for …                               | `wrong-type`         | The view needs a number, for example, and the attribute is a text. One cell with a text is sufficient for that |
| The model has no set with the name …               | `unknown-set`        | Use the name that the set has in `sets`                                                                        |
| … needs more data                                  | `missing-data`       | The message tells what to add                                                                                  |
| Give a model to `mount`                            | `missing-model`      | The option `model` is empty, for example because the file is not there yet                                     |
| No element fits …                                  | `missing-element`    | The page has no element for this selector at this time. Put the script after the element                       |

When a file does not open:

| Message                                                            | Code              | What to do                                                                                                             |
| ------------------------------------------------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| This file is an old Excel file (.xls), or it has a password        | `old-workbook`    | Save it as `.xlsx`, without a password                                                                                 |
| CapViz does not read a binary workbook (.xlsb)                     | `binary-workbook` | Save it as `.xlsx`                                                                                                     |
| This is not an Excel workbook                                      | `not-a-workbook`  | The name ends in `.xlsx`, but the file is another kind. `openFile` finds the kind itself                               |
| The workbook has no visible sheet with the name …                  | `unknown-sheet`   | A hidden sheet does not count. `readWorkbook` gives the names                                                          |
| The file has a password                                            | `locked-zip`      | Save a copy without a password                                                                                         |
| This XML file is not an ArchiMate model                            | `not-archimate`   | Export the exchange file format from your tool                                                                         |
| This ArchiMate model has no capabilities and no business functions | `no-capabilities` | Give the types that you want: `{ types: ['BusinessProcess'] }`                                                         |
| The XML is not correct                                             | `invalid-xml`     | The message tells what is wrong. The file is often not complete                                                        |
| This starts as JSON, but it is not complete                        | `invalid-json`    | The message tells the place                                                                                            |
| CapViz cannot read this kind of file                               | `unknown-file`    | This is a picture, a PDF or another program. Give one of [the files that CapViz reads](library.md#open-a-file)         |
| The file is empty                                                  | `empty-file`      | Look if the program that wrote the file was ready                                                                      |
| The file is too large. The sheet … has too many cells              | `too-large`       | Remove the sheets, columns or pictures that are not necessary                                                          |
| The file is damaged                                                | `broken-zip`      | Open it in the program that made it, and save it again. This also helps for `not-a-zip`, `split-zip` and `unknown-zip` |

From [`simulate` and `rank`](library.md#simulate-a-failure):

| Message                                      | Code              | What to do                                          |
| -------------------------------------------- | ----------------- | --------------------------------------------------- |
| Tell `simulate` what stops                   | `missing-failure` | Give the id of a capability or of an item in `fail` |
| … must be a number of hours, 0 or more       | `invalid-time`    | Correct `hours`, `at`, `until` or `delay`           |
| The failure goes round a loop too many times | `too-many-events` | Give an earlier end with `until`                    |

These are in `issues`, and do not stop a drawing:

| Message                                                          | Code                 | What to do                                                                                                                                                                                                        |
| ---------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| … has no id. CapViz uses …                                       | `missing-id`         | Give an id when you use links, sets or an earlier version                                                                                                                                                         |
| … points to …, which is not in the model                         | `unknown-capability` | A link or a set has an id that does not exist. CapViz leaves it out                                                                                                                                               |
| The measure … has an unknown …                                   | `invalid-measure`    | Correct the `type`, the `aggregate` or the `domain` in `measures`                                                                                                                                                 |
| The list `bands` of the measure …                                | `invalid-bands`      | The message tells what is wrong. The limits must be numbers that go up                                                                                                                                            |
| CapViz does not know the colour …                                | `invalid-color`      | Write the colour of the domain as `#0A3D62`                                                                                                                                                                       |
| The set … has no items                                           | `invalid-set`        | A set needs a list with the name `items`                                                                                                                                                                          |
| The links must be a list                                         | `invalid-links`      | Write `"links": [ … ]`                                                                                                                                                                                            |
| Two rows have the ID …                                           | `duplicate-id`       | CapViz gives the second row a new id. Correct the column with the ids                                                                                                                                             |
| … capabilities have the name …                                   | `ambiguous-name`     | A column such as Needs or Parent has a name that more than one capability has. The message tells which one CapViz uses. Write the ID. In Needs, you can also write the domain before the name: `Risk / Reporting` |
| … is in more than one row                                        | `repeated-row`       | Two rows have the same names, so they are one capability. If they are two, give them different names or an ID                                                                                                     |
| Systems: CapViz reads "SAP, Visa" as one name                    | `comma-in-name`      | Put a semicolon between two names. If it is one name, all is correct                                                                                                                                              |
| Cost: 1,200 is read as 1200                                      | `sheet-value`        | Only for a workbook: how CapViz read a value, or why it left it out. Look if it is correct                                                                                                                        |
| … formulas have no result in the file                            | `no-result`          | Open the workbook in Excel and save it again                                                                                                                                                                      |
| … has more than one parent                                       | `two-parents`        | The message tells which one CapViz uses. Remove the other relation in your tool                                                                                                                                   |
| … and … contain each other                                       | `parent-loop`        | The message tells which one CapViz uses as the parent                                                                                                                                                             |
| … got a parent from a view                                       | `tree-from-view`     | The tree comes from the boxes in a diagram. `tree-from-folder` is the same, with folders                                                                                                                          |
| The file has no capabilities. CapViz uses its business functions | `functions`          | Look if these are the correct elements                                                                                                                                                                            |
| … has no name                                                    | `no-name`            | Give the element a name in your tool                                                                                                                                                                              |
