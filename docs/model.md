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

| Role | What it means | Names that CapViz knows |
|---|---|---|
| `maturity` | How good it is now | maturity, now, current, as-is, score, rating, level, health, performance |
| `target` | How good it must be | target, to-be, goal, desired, ambition, future |
| `importance` | How much it matters to the strategy | importance, strategic, priority, criticality, business value |
| `cost` | Money | cost, spend, budget, opex, investment, TCO |
| `people` | Persons | FTE, headcount, staff, employees |
| `advantage` | The lead over the market | advantage, lead, differentiation, uniqueness |
| `assessed` | The date of the last assessment | assessed, reviewed, updated |
| `load` | The work in each period, as a series | load, demand, utilisation, workload, volume |
| `partner` | The same measure for another organisation | partner, peer, benchmark, theirs |
| `decision` | Keep ours, use theirs or build new | decision, disposition, choice, verdict |
| `risk` | A level of risk | risk, exposure, threat |
| `tolerance` | How long it can be down | impact tolerance, tolerance, RTO, MTPD, maximum downtime |
| `restart` | How long it needs to start again | restart time, recovery time, RTA |
| `automation` | The part of the work that AI can do, from 0 to 100 | automation, AI, AI potential, automatable |
| `visibility` | How much a customer sees of it, from 0 to 100 | visibility, customer facing, customer contact, front stage |
| `aspect` | One part of the maturity, such as people or data. Give at least three | None. Declare it in `measures` |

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

`domain` is the scale, from the lowest value to the highest value. For a date, it is the age in months. `aggregate` tells how a group gets its value: `mean`, `sum`, `max` or `min`.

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

**Values on groups.** A group gets the mean of its capabilities. Each capability at the lowest level counts once, so the mean is the same at each level of a picture. For `cost` and `people` it gets the sum. For `restart` it gets the longest time, and for `tolerance` the shortest. The opposite also works: put a value on a group, and each capability below it gets that level, or an equal part of that sum.

**Times.** The values of `tolerance` and `restart` are in hours. For another unit, write it in `measures`: `"unit": "minutes"`, `"days"` or `"weeks"`.

**Ages.** For a date, CapViz shows the age. It counts back from `asOf`, a date at the top level of the model. An `asOf` with only a month, such as `2026-11`, is the last day of that month. A project and the support of a system have ended on the day in `end`, and an `end` with only a month is also its last day. Without `asOf`, it counts back from the latest date in the data. So the picture does not change when you open it next month. `asOfKind: 'import'` says that nothing told the date, and that `asOf` is the day of the import. An app in which a person changes the model can give the date of today instead: `createAtlas(model, { now: '2026-12-26' })`.

## Links

A link tells that one capability needs another one. In a sheet, write the suppliers in the column `Needs` of the capability that needs them, with the hours until it stops without them: `Crew (2 h); Check-in (1 h)`. In JSON, `from` supplies `to`. If `from` stops, `to` feels it. `delay` is the time in hours until that occurs.

```json
{ "links": [{ "from": "crew", "to": "boarding", "delay": 2 }] }
```

`crew` and `boarding` are the ids of two capabilities. A link can also start or end at a group. Then it stands for all capabilities below that group. The model does not say which part of the group it is about, so a view of links stops at the level where your model has them, and says so. In [a simulation](library.md#simulate-a-failure) it stays one link: the group stops its customers when all of it is down.

The [contact map](views.md#contact-map), the [shock wave](views.md#shock-wave) and the [outage](views.md#outage) are three of the views that use links.

## Sets

A set is a list of things that use or change capabilities. CapViz knows nine roles: `products`, `journeys`, `systems`, `programmes`, `units`, `goals`, `issues`, `risks` and `policies`. A unit is a part of the organisation, such as an owner or a team. When you give owners at more than one level, the nearest one counts: the owner of a group is the owner of a part only when the part has none. A goal is a strategic goal, with the capabilities that it needs. An issue is a pain point. The [map](views.md#capability-map) shows the last three as signs on the boxes. You can also add sets of your own, and use them in [a view of your own](custom-views.md).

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
        { "id": "roster", "name": "Roster tool", "layer": "Applications", "state": "end", "capabilities": ["crew"] }
      ]
    },
    "programmes": {
      "items": [
        { "id": "cloud", "name": "Cloud move", "start": "2027-01", "end": "2027-09", "capabilities": ["operations"] }
      ]
    }
  }
}
```

- For a journey, the order of the capabilities is the order of the steps. To get a [score](views.md#score), give each step a time: `{ "capability": "booking", "start": 2, "end": 5 }`. `stages` and `mood` are optional.
- For a system, `state` tells how long it has support: `supported`, `ageing`, `end` or `none`. CapViz also reads other words, such as ending, ended, invest, migrate and eliminate. A date in `end` also counts, when the model has a date: support that ends within 12 months ends soon. With an empty state or a word that CapViz does not know, a view says that nobody knows.
- For a programme, `start` and `end` are dates or numbers on one time axis.
- `color` gives an item its own colour.

## An earlier version

Put the earlier model in `baseline`. The [redline](views.md#redline) then shows what is new, what is gone, what has a new name, what moved, and which values changed. The same id means the same capability, so give each capability an id.

```json
{
  "roots": [{ "id": "crew", "name": "Crew Planning" }, { "id": "fuel", "name": "Fuel Management" }],
  "baseline": { "roots": [{ "id": "crew", "name": "Crew Rostering" }] }
}
```

The function `compare` gives the same list as data. It takes two atlases:

```js
import { compare, createAtlas } from '@trohde/capviz'

for (const change of compare(createAtlas(before), createAtlas(after)))
  console.log(change.kind, change.name) // renamed Crew Planning, added Fuel Management
```

`compareValues` takes the same two atlases. It gives each attribute and each list that is not the same, such as the cost or the owners. `before` and `after` are the sum of a cost or the mean of a maturity, and `steps` has each capability with its value before and after:

```js
for (const { label, before, after, steps } of compareValues(createAtlas(old), createAtlas(now)))
  console.log(label, before, after, steps.length) // Cost 114.8 118.3 3
```

## A sheet

A sheet has one row for each capability. You can paste the rows in [Atlas](https://thomasrohde.github.io/CapViz/atlas/), [open the workbook](#an-excel-workbook), give the file to [the command line](cli.md), or [read it in code](#a-sheet-in-code). Only the names are necessary.

| Domain | Capability | Maturity | Cost | Owner | Systems | Needs |
|---|---|---|---|---|---|---|
| Operations | Crew Rostering | 2.5 | 8.8 | Operations | Roster tool | Aircraft Assignment (6 h) |
| Operations | Fuel Management | 3 | 41 | Operations; Finance | Fuel desk | |

**The tree.** CapViz knows four ways to write it. One of them is sufficient:

| Columns | Example |
|---|---|
| One column for each level | `L1` to `L5`, or `Level 1`, `Level 2`, or `Domain`, `Group`, `Capability` |
| The name and the parent | `ID`, `Name`, `Parent`. The parent is an ID or a name |
| The name and a code | `1`, `1.2` and `1.2.4` in the column `ID` |
| The name and the level | `Level` with `1`, `2`, `3`, with the rows in the order of the tree |

- Similar names also work, such as Business area, Function, Business capability and L2 capability.
- Leave a cell empty when it repeats the cell above it.
- A name can also have the levels above it, such as `Payments / Cards` in all rows. `openFile` and `fromWorkbook` read each part as a level.
- With one column for each level, a row stops at its own level. A capability at L3 has nothing in L4 and L5.
- An `ID` column keeps the ids, so links and earlier versions still work after a change of a name.

**The other columns.**

- Owner, Systems (or Tools), Products, Journeys, Projects, Goals, Pain points, Risks and Policies become sets. With `openFile` and `fromWorkbook`, `Accountable person` or `Who answers for it` is also an owner, and a column such as `Executive` gives a question. Put a semicolon between two names: `Late data; High cost`. For a journey, a number gives the position: `Book a flight (2)`.
- A different column also becomes a set, when a cell has more than one name and a name comes back in another cell: `Denmark; Sweden`. A column such as Comment stays a text.
- Needs becomes links. `Aircraft Assignment (6 h)` has a delay of 6 hours. You can also write `2 d` for days. Between two capabilities, a comma also works.
- When two domains have a capability with the same name, write the domain before it: `Engineering / Planning`. An ID also works. Without them, CapViz takes the nearest one, and tells you.
- All other columns become attributes. The name of a column can have the unit or the scale: `Cost (million euro)`, `Maturity (1-5)`. An amount of money such as `Yearly run (kDKK)` is the cost, when it is the only one. `How good are we?` is the maturity.
- For a maturity or another grade, CapViz reads `3 - Defined` as 3.

**Rows as text.** A pasted row and a CSV file hold what you see in the cell, and not the number behind it. So look at these points, or open the workbook:

- CapViz finds the decimal sign from the full sheet. `1,200` is 1200, unless other cells use a comma for decimals, such as `3,5`. One `1.900` between numbers such as 4200 and 800 is 1900, and `ca. 7000` is 7000. Atlas and the command line tell you how they read such a number.
- A currency sign and a percent sign go away. Put the unit in `measures`.
- When most cells of a column are numbers, a cell such as `n/a` becomes empty. Atlas tells you which ones.
- When a capability is in two rows, names in Owner, Systems or Needs come together, and `fromTable` keeps the last number. `openFile` and `fromWorkbook` add two different amounts, and [the reading](#the-reading-and-its-questions) asks if this is correct. So two different capabilities with the same name in the same group become one. CapViz tells you which ones. Give them different names, or an `ID` column.
- Give date cells the format `yyyy-mm-dd`. `openFile` also reads `23/09/2025`, `Sep 2025` and `Q3 2025`.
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
- A title above the list, a merged cell, an empty row, headings in two rows and a row with a total are not a problem. CapViz compares each total with its rows, and tells you when they do not agree.
- Spaces or an indent before the names, the groups at the left side of Excel, or a number in the name such as `1.2 Cards` can also give the levels.
- One column can have an amount in more than one form. In a column with the heading `Run cost (EUR m)`, the cells `0.28`, `€ 0.28m` and `280,000` are the same amount.
- Two persons can write numbers in two ways in one column. `€1.959M` is 1,959,000, and `€183,000` or `183.000 kr.` is 183,000. CapViz finds out for each way what the sign means, from its other numbers and from the size of the amounts. When that is not clear, it asks.
- `Berg, Anna`, `anna berg` and `A. Berg` are the owner Anna Berg, when the file has no other person with that name.
- `Low`, `Medium` and `High` become 1, 2 and 3, so that a view can compare them. The words stay in the measure.
- A column with the same word in all rows, and a column with comments, stay in the model as text. The views do not use them.
- CapViz reads the results of formulas, and not the formulas. When a file has no results, open it in Excel and save it again.
- Macros do not run. An old `.xls` file, an `.xlsb` file and a file with a password do not open. Save them as `.xlsx`.

### The other sheets

CapViz also reads the other visible sheets, and connects them with the map. The headings are free. A column whose cells are names or IDs of capabilities is the connection, with a comma or a semicolon between two of them.

| What is on the sheet | What it becomes |
|---|---|
| One row for each application, project or team, and a column with its capabilities | A [set](#sets). The other columns become its start, its end, its state, and attributes of each item |
| One row for each pair of an application and a capability | A set. A second sheet with only the applications gives their names and details |
| A matrix with an `x` where a row and a column meet | A set, or links when both sides are capabilities |
| Only a matrix, and no other list of capabilities | The capabilities, and a set. CapViz asks if each column is an item or a value such as yes or no |
| Two columns with capabilities, such as `From` and `To`, or `Capability` and `Depends on` | [Links](#links). A column with hours or days is the delay |
| One row for each capability, with more values | More attributes |
| A list of choices, or only text | Nothing. The reading tells that CapViz skips the sheet |

Sheets with the same columns are parts of one list, or versions of it. CapViz compares the names of the capabilities to find out which, and asks.

- `Capabilities 2024` and `Capabilities 2025` have the same capabilities, so CapViz reads one of them and offers the other.
- `Sales`, `Service` and `Logistics` have different capabilities. When no column tells the domain, each sheet is a domain, and its rows stand below it. You can also choose to read them as one list, or to read only one sheet.
- `Part 1` and `Part 2` are one list.

Two sheets with other columns can both have a tree, such as a map and a list of facts. CapViz takes the deeper one as the map, and gives it the facts of the other one. When less than 80% of the capabilities are the same, or when the domains have other names, it asks which sheet is the map.

A list of systems or projects is not the map, also when it has more columns. A cell with more than one capability, such as `Payments; Claims`, shows this. For `Capability | Name | Cost`, and for a sheet with such cells and a maturity, CapViz asks.

An overview with one row for each of these sheets gives its values to the domains. CapViz does not read a sheet that Excel hides, but the reading has its name.

### The reading and its questions

`openFile` also gives a `reading`: what CapViz understood in a workbook, a CSV file or pasted rows, and what it did not understand.

```js
import { readFileSync } from 'node:fs'
import { openFile, planOf } from '@trohde/capviz'

const { model, reading } = await openFile(readFileSync('november.xlsx'))

for (const sheet of reading.sheets) console.log(sheet.name, sheet.use, sheet.says)
for (const column of reading.columns) console.log(column.name, column.use, column.role, column.says)
for (const question of reading.questions) console.log(question.text, question.chosen)
```

- A question with the `weight` `ask` is about a guess that can give a wrong number or a wrong name. It has examples, the number of cells, and the choices. `gives` tells what a choice does, such as `Total 1,457.68 EUR m`. `chosen` is the choice that the model has now.
- A question with the `weight` `tell` is only good to know. A tidy file has no questions.
- `reading.rows` has the row of each capability in the sheet, so that you can show where a number comes from.

**Decide it one time.** A plan has the decisions of a person. It is plain JSON, and it can have only one decision or all of them. `planOf(reading)` writes out all of them. With this plan, CapViz reads the file of the next month in the same way:

```js
const plan = {
  ...planOf(reading),
  answers: { ...planOf(reading).answers, 'run-cost:size': 'as-is' },
}
const december = await openFile(readFileSync('december.xlsx'), { plan })
```

| Part of the plan | Example |
|---|---|
| `sheets`: what a sheet is for | `{ "Archive": "skip", "Tools": "items" }` with `capabilities`, `items`, `links`, `values` or `skip` |
| `columns`: what the columns of a sheet are for | `{ "Model": { "Score": { "use": "number", "role": "maturity" } } }` |
| `answers`: the choice for a question | `{ "run-cost:size": "same" }` |

Pasted rows and a CSV file have one sheet, and its name is an empty text. To read a file again after each decision, give `sheets` from the result to `fromWorkbook`, with the `plan`. That is fast, because the file is open already. Its option `reading` is a function that gets the reading. Only for a hidden sheet, open the file again.

**From CapViz to Excel, and back.** `toWorkbook` writes a model as a workbook. The first sheet has one row for each capability at each level, with its id, its level and its place in the tree. In Excel, the small numbers at the top left show only the upper levels. Change values and names, add rows, save the file and open it in CapViz again. The ids, the links, the sets and the units are still there, and CapViz asks nothing.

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

| In ArchiMate | In CapViz |
|---|---|
| Capability | A capability. When the file has none, CapViz uses the business functions |
| Composition, aggregation | The tree |
| Serving, flow or triggering between two capabilities | A link. The property `Delay` of the relation gives its hours |
| Application component or service, system software, node | Systems, in layers |
| Business actor, business role | Units |
| Product, work package | Products, programmes |
| Goal, outcome | Goals |
| Assessment | Issues, which are the pain points |
| Principle, requirement, constraint | Policies |
| Value stream with its stages | A journey |
| Property | An attribute, in the same way as a column of a sheet |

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

CapViz guesses the meaning of a column from its name and its values. A wrong guess gives a wrong picture, and no error. For a file, [the reading](#the-reading-and-its-questions) has all guesses and questions. For each other source, look one time at the model, most of all after the export of an architecture tool:

```js
import { createAtlas, overview } from '@trohde/capviz'

const atlas = createAtlas(model)

// The tree. Are these your domains, and is this the correct number of capabilities?
console.log(atlas.domains.map((d) => d.name), atlas.leaves.length)

// Each attribute, its type, and the role that CapViz gave it.
for (const m of atlas.measures.values()) console.log(m.label, m.type, m.role)

// The faults that do not stop a drawing.
for (const issue of atlas.issues) console.log(issue.message)

// The attribute that each view uses.
for (const { view, ready, encoding } of overview(atlas)) if (ready) console.log(view, encoding)
```

In [Atlas](https://thomasrohde.github.io/CapViz/atlas/), the legend and the box at the pointer have the name of the attribute that the view uses.

A view stays closed when it can only guess. For example, the [mobile](views.md#mobile) needs an attribute with the role `importance`, and does not take the maturity in its place. With `encode`, you can still choose.

| What you see | Why | What to do |
|---|---|---|
| Each capability is a domain | CapViz does not know the name of the column with the domains, such as `Pillar` | Give the columns: `fromTable(rows, { levels: ['Pillar', 'Function'] })` |
| A cost is not there for one capability | The cell has a text, such as `not yet known`. CapViz leaves it empty and [says so](#what-capviz-says-about-a-table) | Write the number. `€ 40`, `1,200`, `2.5m` and `3 - Defined` are numbers too |
| The type of a cost is `text` | Most cells of the column have no number | Write numbers in more than half of the cells |
| A cost is a thousand times too small | Another cell in the sheet uses a comma for decimals, such as `3,5`. Then `1,200` is 1.2 | Write `1200` |
| A view uses the wrong attribute | Two columns have names for the same role | Give the correct one [a role](#attributes) in `measures`, or use [`encode`](library.md#choose-the-data-of-a-view) |

## Problems in the data

A fault that makes a drawing impossible stops with a `ModelError`. It has a `code`, a message and the `id`. A small fault does not stop the drawing. You find it in `createAtlas(model).issues`. Look at this list each time you make a new model.

When a view needs more data, `draw` stops with a `MissingDataError`. `mount` shows a short text that tells the reader what to add. Use `overview(model)` to know this before you draw.

### What `checkModel` finds

[`checkModel`](library.md#change-and-check-a-model) looks deeper than `issues`. Each finding has a `code`, a level, a title with its number, the reason, the cases and the fixes. The code stays the same between versions, and the texts can change.

The level `wrong` is for a picture or a number that is not true:

| Code | What it finds |
|---|---|
| `far-value` | Values that are about a thousand or a million times larger or smaller than the others, so probably in another unit |
| `sum-differs` | A capability with another value than its parts together, when the values make a sum |
| `outside-scale` | A value outside its scale, such as 45 in a scale from 1 to 5, or a cost below 0 |
| `date-future` | A date after the date of the model |
| `same-name-here` | A name that occurs more than one time in the same parent |
| `copy` | A capability that is there more than one time, with the same values |
| `owner-names` | An owner with more than one name, such as `Anna Berg` and `Berg, Anna` |
| `list-names` | A name in another list that is there in more than one way |
| `link-to-nothing` | A link to a capability that is not in the model |
| `item-to-nothing` | An item with a capability that is not in the model |

The level `missing` is for a fact that is not there:

| Code | What it finds |
|---|---|
| `no-owner` | A capability without an owner |
| `no-value` | A capability without a value that the others have |
| `text-in-numbers` | A text in a column of numbers. When the numbers make a sum, the level is `wrong` |
| `empty-item` | An item of a list without a capability |
| `empty-name` | A name that tells nothing, such as `TBD` |

The level `advice` is for what a good map does in another way:

| Code | What it finds |
|---|---|
| `same-name` | One name in more than one parent |
| `almost-same-name` | Two names that are almost the same |
| `same-as-parent` | A capability with the name of a capability above it |
| `only-child` | A capability with only one part inside |
| `uneven-depth` | A branch that goes much deeper or less deep than the others |
| `uneven-size` | A capability that is much larger or smaller than the others |
| `no-levels` | A long list with no level above it |
| `not-a-capability` | A name that looks like a system, a project or a team |
| `many-owners` | A capability with more than one owner |
| `outlier` | A value that is far from all others |
| `target-below` | A target below the value of today |
| `date-old` | A date that is more than a year before the date of the model |
| `circle` | Links that go in a circle |
| `spelling` | A word that looks like a typing error |
| `capitals` | A name with capital letters in another way than the others |
| `number-in-name` | A name that starts with a number |
| `long-name` | A name that is too long for a small box |
| `spaces` | Spaces in a name that nobody sees |
| `file-notes` | What is in `issues` |

## Error messages

The dots stand for a name or an id from your model.

| Message | Code | What to do |
|---|---|---|
| Two capabilities have the id … | `duplicate-id` | Give one of them another id. An id is unique in the full model, not only in its domain |
| The capability at … has no name | `missing-name` | The place `2.1.3` is the third child of the first child of the second domain. Give it a `name` |
| Expected a capability at … | `invalid-capability` | A list of children holds a text or an empty value. Each child is an object |
| The children of … must be a list | `invalid-children` | Write `"children": [ … ]` |
| The model has no `roots`, `capabilities` or `tree` | `invalid-model` | Put your list in `roots`, or give the list alone |
| The model has no capabilities | `empty-model` | The list is empty |
| No capability has the id … | `unknown-focus` | The `focus` is an id, not a name |
| The table has no rows | `empty-table` | The text needs a line with the names of the columns, and lines below it |
| The table has no column with capability names | `no-levels` | Tell which columns make the tree, with `levels` |
| … has the parent …, which is not in the table | `unknown-parent` | Add the parent as a row, or make the cell empty for a domain |
| Some capabilities are their own ancestor | `parent-loop` | A is below B, and B is below A. Correct the column with the parents |
| No view has the id … | `unknown-view` | The message has all ids. [The views](views.md) explains them |
| The model has no attribute with the name … | `unknown-measure` | The name in `encode` is different from the name in your data. Large and small letters count |
| … cannot use … for … | `wrong-type` | The view needs a number, for example, and the attribute is a text. One cell with a text is sufficient for that |
| The model has no set with the name … | `unknown-set` | Use the name that the set has in `sets` |
| … needs more data | `missing-data` | The message tells what to add |
| Give a model to `mount` | `missing-model` | The option `model` is empty, for example because the file is not there yet |
| No element fits … | `missing-element` | The page has no element for this selector at this time. Put the script after the element |

When a file does not open:

| Message | Code | What to do |
|---|---|---|
| This file is an old Excel file (.xls), or it has a password | `old-workbook` | Save it as `.xlsx`, without a password |
| CapViz does not read a binary workbook (.xlsb) | `binary-workbook` | Save it as `.xlsx` |
| This is not an Excel workbook | `not-a-workbook` | The name ends in `.xlsx`, but the file is another kind. `openFile` finds the kind itself |
| The workbook has no visible sheet with the name … | `unknown-sheet` | A hidden sheet does not count. `readWorkbook` gives the names. A [plan](#the-reading-and-its-questions) can open a hidden sheet |
| The file has a password | `locked-zip` | Save a copy without a password |
| This XML file is not an ArchiMate model | `not-archimate` | Export the exchange file format from your tool |
| This ArchiMate model has no capabilities and no business functions | `no-capabilities` | Give the types that you want: `{ types: ['BusinessProcess'] }` |
| The XML is not correct | `invalid-xml` | The message tells what is wrong. The file is often not complete |
| This starts as JSON, but it is not complete | `invalid-json` | The message tells the place |
| CapViz cannot read this kind of file | `unknown-file` | This is a picture, a PDF or another program. Give one of [the files that CapViz reads](library.md#open-a-file) |
| The file is empty | `empty-file` | Look if the program that wrote the file was ready |
| The file is too large. The sheet … has too many cells | `too-large` | Remove the sheets, columns or pictures that are not necessary |
| The file is damaged | `broken-zip` | Open it in the program that made it, and save it again. This also helps for `not-a-zip`, `split-zip` and `unknown-zip` |

When a template of your company does not open:

| Message | Code | What to do |
|---|---|---|
| The template is not a PowerPoint file | `not-powerpoint` | Give a `.pptx` or a `.potx` file |
| The template has a password or a protection, or it is an old PowerPoint file (.ppt) | `locked-template` | Save it as `.pptx` or `.potx`, without a password |
| The template has macros | `macro-template` | Save it as `.potx` or `.pptx`, which have no macros |
| The template has the strict form of Office | `strict-template` | Save it as a normal PowerPoint presentation (.pptx) |
| The template has no slide layout | `empty-template` | Open it in PowerPoint, and save it again |

From [`simulate` and `rank`](library.md#simulate-a-failure):

| Message | Code | What to do |
|---|---|---|
| Tell `simulate` what stops | `missing-failure` | Give the id of a capability or of an item in `fail` |
| … must be a number of hours, 0 or more | `invalid-time` | Correct `hours`, `at`, `until` or `delay` |
| The failure goes round a loop too many times | `too-many-events` | Give an earlier end with `until` |

From [`applyEdits`](library.md#change-and-check-a-model). The model stays as it was:

| Message | Code | What to do |
|---|---|---|
| No capability has the id … | `unknown-capability` | An edit before it can have removed or merged the capability |
| … cannot move to a place inside itself | `parent-loop` | Move the lower capability out first |
| A capability cannot need itself | `self-link` | Give two different ids in `from` and `to` |
| The set … has no item … | `unknown-item` | Use the name or the id of an item in this set |
| CapViz does not know the edit … | `unknown-edit` | Correct the word in `do` |

These are in `issues`, and do not stop a drawing:

| Message | Code | What to do |
|---|---|---|
| … has no id. CapViz uses … | `missing-id` | Give an id when you use links, sets or an earlier version |
| … points to …, which is not in the model | `unknown-capability` | A link or a set has an id that does not exist. CapViz leaves it out |
| The measure … has an unknown … | `invalid-measure` | Correct the `type`, the `aggregate` or the `domain` in `measures` |
| The list `bands` of the measure … | `invalid-bands` | The message tells what is wrong. The limits must be numbers that go up |
| CapViz does not know the colour … | `invalid-color` | Write the colour of the domain as `#0A3D62` |
| The set … has no items | `invalid-set` | A set needs a list with the name `items` |
| … ends at …, before its start at … | `invalid-dates` | Correct the `start` or the `end` of the item or of the step. CapViz uses neither of them |
| The links must be a list | `invalid-links` | Write `"links": [ … ]` |
| Two rows have the ID … | `duplicate-id` | CapViz gives the second row a new id. Correct the column with the ids |
| … capabilities have the name … | `ambiguous-name` | A column such as Needs or Parent has a name that more than one capability has. The message tells which one CapViz uses. Write the ID. In Needs, you can also write the domain before the name: `Risk / Reporting` |
| … is in more than one row | `repeated-row` | Two rows have the same names, so they are one capability. If they are two, give them different names or an ID |
| Systems: CapViz reads "SAP, Visa" as one name | `comma-in-name` | Put a semicolon between two names. If it is one name, all is correct |
| Pain points: CapViz reads "late data" as "Late data" | `same-name` | Only the capitals or the spaces are different, so it is one thing. If they are two, give one of them another name |
| Cost: 1,200 is read as 1200 | `sheet-value` | Only for a workbook: how CapViz read a value, or why it left it out. Look if it is correct |
| 48 names in Owner look like 12 names in other forms. CapViz chose: … | `reading` | A [question of the reading](#the-reading-and-its-questions) without an answer. Look if the choice is correct, or give the answer in a plan |
| … formulas have no result in the file | `no-result` | Open the workbook in Excel and save it again |
| … has a control character, which no picture can show | `unseen-character` | Only for a file: CapViz takes the character away. Look if the name is correct |
| … has more than one parent | `two-parents` | The message tells which one CapViz uses. Remove the other relation in your tool |
| … and … contain each other | `parent-loop` | The message tells which one CapViz uses as the parent |
| … got a parent from a view | `tree-from-view` | The tree comes from the boxes in a diagram. `tree-from-folder` is the same, with folders |
| The file has no capabilities. CapViz uses its business functions | `functions` | Look if these are the correct elements |
| … has no name | `no-name` | Give the element a name in your tool |
