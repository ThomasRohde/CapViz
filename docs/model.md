# The model

A model is a tree of capabilities. Only the names are necessary. Each capability can also have attributes, such as a cost or an owner, and each attribute opens more views. You keep your own names for them.

- [Start with names](#start-with-names)
- [Attributes](#attributes)
- [Links](#links)
- [Sets](#sets)
- [An earlier version](#an-earlier-version)
- [A sheet](#a-sheet)
- [Your own column names](#your-own-column-names)
- [Check what CapViz read](#check-what-capviz-read)
- [Problems in the data](#problems-in-the-data)
- [Error messages](#error-messages)

## Start with names

You can write a model as JSON, or as an object in your code. If your data is in Excel, go to [a sheet](#a-sheet).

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

- The top level is a **domain**. The level below it is a **group**. The last level is a **capability**. The tree can have any depth. A domain can hold capabilities directly, without a group.
- `id` is optional, but give one. Links, sets and earlier versions use it. Without an id, CapViz uses the position, such as `2.1.3`, and that changes when you move a capability.
- `short` is for views with little space.
- A list of capabilities is also a model, without the object around it. The key `capabilities` is another name for `roots`. The key `tree` holds one capability with all others below it.
- If the model has one root, CapViz shows its children as the domains.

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
- If you do not know a value, leave it out. One text such as `"n/a"` makes the attribute a text for all capabilities, and then a view cannot use it as a number.

A view asks for a **role**, not for a name. CapViz finds the role from the name of the attribute. Large letters, spaces and hyphens make no difference.

| Role | What it means | Names that CapViz knows |
|---|---|---|
| `maturity` | How good it is now | maturity, now, current, as-is, score, rating, level, health, performance |
| `target` | How good it must be | target, to-be, goal, desired, ambition, future |
| `importance` | How much it matters to the strategy | importance, strategic, priority, criticality |
| `cost` | Money | cost, spend, budget, opex, investment, TCO |
| `people` | Persons | FTE, headcount, staff, employees |
| `advantage` | The lead over the market | advantage, lead, differentiation, uniqueness |
| `assessed` | The date of the last assessment | assessed, reviewed, updated |
| `load` | The work in each period, as a series | load, demand, utilisation, workload, volume |
| `partner` | The same measure for another organisation | partner, peer, benchmark, theirs |
| `decision` | Keep ours, use theirs or build new | decision, disposition, choice, verdict |
| `risk` | A level of risk | risk, exposure, threat |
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

`domain` is the scale, from the lowest value to the highest value. `aggregate` tells how a group gets its value: `mean`, `sum`, `max` or `min`.

**Values on groups.** A group gets the mean of its capabilities. For `cost` and `people` it gets the sum. The opposite also works: put a value on a group, and each capability below it gets that level, or an equal part of that sum.

**Ages.** For a date, CapViz shows the age. It counts back from `asOf`, a date at the top level of the model. Without `asOf`, it counts back from the latest date in the data. So the picture does not change when you open it next month.

## Links

`from` supplies `to`. If `from` stops, `to` feels it. `delay` is the time in hours until that occurs.

```json
{ "links": [{ "from": "crew", "to": "boarding", "delay": 2 }] }
```

`crew` and `boarding` are the ids of two capabilities. A link can also point to a group. Then it stands for all capabilities below that group. The [contact map](views.md#contact-map), the [shock wave](views.md#shock-wave) and the [compass](views.md#compass) use links.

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
- For a system, `state` tells how long it has support: `supported`, `ageing`, `end` or `none`. CapViz also reads other words, such as invest, migrate and eliminate.
- For a programme, `start` and `end` are dates or numbers on one time axis.
- `color` gives an item its own colour.

## An earlier version

Put the earlier model in `baseline`. The [redline](views.md#redline) then shows what is new, what is gone, what has a new name and what moved. The same id means the same capability, so give each capability an id.

```json
{
  "roots": [{ "id": "crew", "name": "Crew Planning" }, { "id": "fuel", "name": "Fuel Management" }],
  "baseline": { "roots": [{ "id": "crew", "name": "Crew Rostering" }] }
}
```

The function `compare` gives the same list as data. It takes two atlases:

```js
import { compare, createAtlas } from 'capviz'

for (const change of compare(createAtlas(before), createAtlas(after)))
  console.log(change.kind, change.name) // renamed Crew Planning, added Fuel Management
```

## A sheet

A sheet has one row for each capability. [Atlas](https://thomasrohde.github.io/CapViz/atlas/) reads it when you paste the rows. In code, `parseTable` reads the text, and `fromTable` makes a model from the rows.

| Domain | Capability | Maturity | Cost | Owner | Systems | Needs |
|---|---|---|---|---|---|---|
| Operations | Crew Rostering | 2.5 | 8.8 | Operations | Roster tool | Aircraft Assignment (6 h) |
| Operations | Fuel Management | 3 | 41 | Operations; Finance | Fuel desk | |

- The columns Domain, Group and Capability, or Level 1, Level 2 and so on, make the tree. Similar names also work, such as Business area, Function, Business capability and L2 capability. You can leave a cell empty when it repeats the cell above it.
- A table with the columns ID, Name and Parent also works. Parent holds the ID or the name of the capability above.
- Owner, Systems, Products, Journeys and Projects become sets. Put a semicolon between two names. For a journey, a number gives the position: `Book a flight (2)`.
- Needs becomes links. `Aircraft Assignment (6 h)` has a delay of 6 hours. You can also write `2 d` for days.
- All other columns become attributes.

```js live
import { fromTable, mount, parseTable } from 'capviz'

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

Atlas shows the same sentences below **How CapViz reads your columns**.

The [example sheet](../models/airline.tsv) has more rows and all these columns.

**Excel files.** CapViz reads text, not `.xlsx` files. Copy the cells and paste them, or save the sheet as **CSV UTF-8**. Then letters such as æ, é and ü stay correct. Look at these points before you copy:

- CapViz finds the decimal sign from the full sheet. `1,200` is 1200, unless other cells use a comma for decimals, such as `3,5`. Atlas tells you how it read such a number.
- A currency sign and a percent sign go away. Put the unit in `measures`.
- When most cells of a column are numbers, a cell such as `n/a` becomes empty. Atlas tells you which ones.
- When a capability is in two rows, the last number stays, and names in Owner, Systems or Needs come together.
- Give date cells the format `yyyy-mm-dd`.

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

To add values from another source to a model, use `withValues`. The keys are the ids of the capabilities:

```js
const richer = withValues(model, { crew: { cost: 9 }, fuel: { cost: 41 } })
```

## Check what CapViz read

CapViz guesses the meaning of a column from its name. A wrong guess gives a wrong picture, and no error. So look one time at what CapViz read from each new source, most of all from the export of an architecture tool:

```js
import { createAtlas, overview } from 'capviz'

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

These are in `issues`, and do not stop a drawing:

| Message | Code | What to do |
|---|---|---|
| … has no id. CapViz uses … | `missing-id` | Give an id when you use links, sets or an earlier version |
| … points to …, which is not in the model | `unknown-capability` | A link or a set has an id that does not exist. CapViz leaves it out |
| The measure … has an unknown … | `invalid-measure` | Correct the `type`, the `aggregate` or the `domain` in `measures` |
| The set … has no items | `invalid-set` | A set needs a list with the name `items` |
