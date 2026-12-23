# The model

A model is a tree of capabilities. Each capability can have any attributes that you want. Beside the tree, a model can have links and sets. CapViz never changes your model, and it never removes a key that it does not know.

- [Start with names](#start-with-names)
- [Attributes](#attributes)
- [Links](#links)
- [Sets](#sets)
- [An earlier version](#an-earlier-version)
- [A sheet](#a-sheet)
- [Problems in the data](#problems-in-the-data)

The [JSON schema](../schema/model-v1.json) has all details. Add this line to a model, and your editor helps you to write it:

```json
"$schema": "https://thomasrohde.github.io/CapViz/schema/model-v1.json"
```

## Start with names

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
- A list of capabilities is also a model. So is `{ "capabilities": [] }` or `{ "tree": {} }`.
- If the model has one root, CapViz uses the name of the root for the model and shows its children as the domains.

## Attributes

Any other key on a capability is an attribute:

```json
{ "id": "fuel", "name": "Fuel Management", "maturity": 3, "annualCost": 41, "vendor": "Shell" }
```

CapViz finds the type of each attribute: a number, a category, a date, a series of numbers, or a text. A view then asks for a **role**, not for a name. CapViz finds the role from the name of the attribute.

| Role | What it means | Names that CapViz knows |
|---|---|---|
| `maturity` | How good it is now | maturity, now, current, as-is, score, rating, health |
| `target` | How good it must be | target, to-be, goal, ambition |
| `importance` | How much it matters to the strategy | importance, strategic, priority, criticality |
| `cost` | Money | cost, spend, budget, opex, investment, TCO |
| `people` | Persons | FTE, headcount, staff, employees |
| `advantage` | The lead over the market | advantage, lead, differentiation, uniqueness |
| `assessed` | The date of the last assessment | assessed, reviewed, updated |
| `load` | The work in each period, as a series | load, demand, utilisation, volume |
| `partner` | The same measure for another organisation | partner, peer, benchmark, theirs |
| `decision` | Keep, take or build | decision, disposition, verdict |
| `risk` | A level of risk | risk, exposure, threat |
| `aspect` | One part of the maturity, such as people or data. Give at least three. | Only by declaration |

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

**Values on groups.** A group gets the mean of its capabilities. For `cost` and `people` it gets the sum. Use `aggregate` to change this. The opposite also works: put a value on a group, and each capability below it gets that level, or an equal part of that sum.

## Links

`from` supplies `to`. If `from` stops, `to` feels it. `delay` is the time in hours until that occurs.

```json
{ "links": [{ "from": "crew", "to": "boarding", "delay": 2 }] }
```

A link can point to a group. Then it stands for all capabilities below that group. The [contact map](views.md#contact-map), the [shock wave](views.md#shock-wave) and the [compass](views.md#compass) use links.

## Sets

A set is a list of things that use or change capabilities. CapViz knows five roles: `products`, `journeys`, `systems`, `programmes` and `units`. You can also add sets of your own, and use them in [a view of your own](custom-views.md).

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
- For a system, `state` can be `supported`, `ageing`, `end` or `none`. CapViz also reads other words, such as invest, migrate and eliminate.
- `color` gives an item its own colour.

## An earlier version

Put the earlier model in `baseline`. The [redline](views.md#redline) then shows what is new, what is gone, what has a new name and what moved. The same id means the same capability. The function `compare(before, after)` gives the same list as data.

## A sheet

`parseTable` reads rows from a spreadsheet, a CSV file or a TSV file. `fromTable` makes a model from the rows.

| Domain | Capability | Maturity | Cost | Owner | Systems | Needs |
|---|---|---|---|---|---|---|
| Operations | Crew Rostering | 2.5 | 8.8 | Operations | Roster tool | Aircraft Assignment (6 h) |
| Operations | Fuel Management | 3 | 41 | Operations; Finance | Fuel desk | |

- The columns Domain, Group and Capability, or Level 1, Level 2 and so on, make the tree. A column with the name Parent also works.
- Owner, Systems, Products, Journeys and Projects become sets. Put a semicolon between two names. For a journey, a number gives the position: `Book a flight (2)`.
- Needs becomes links. `Aircraft Assignment (6 h)` has a delay of 6 hours. You can also write `2 d` for days.
- All other columns become attributes.

`withValues(model, values)` adds columns from another table to a model that you already have.

## Problems in the data

A fault that makes a drawing impossible stops with a `ModelError`. It has a `code`, a message and the `id`. Examples are two capabilities with the same id, or a capability without a name.

A small fault does not stop the drawing. You find it in `createAtlas(model).issues`. An example is a link to a capability that is not in the model.

When a view needs more data, `draw` stops with a `MissingDataError`. `mount` shows a short text that tells the reader what to add. Use `overview(model)` to know this before you draw.
