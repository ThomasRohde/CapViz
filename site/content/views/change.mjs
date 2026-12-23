// The pages of the views about time and change. site/content/views.mjs explains each field.
export default {
  pulse: {
    title: 'When to make a large change: load by week | CapViz',
    description:
      'The load of each group of capabilities through the year. Light columns show the weeks when no group is above its limit. Look there first for a large change.',
    lead: 'For release and change planning. Use it to choose the weeks for a large change.',
    read: [
      'Each line is one group. A high line is a busy time.',
      'Orange shows a load above the limit.',
      'In a light column, no group is above the limit. Look there first for a large change.',
    ],
    not: 'The load of one person, the holidays, or the weeks when no change is permitted.',
    wide: true,
    phone: { width: 440, height: 720, names: 'short' },
    sheet: 'Give each domain a list of numbers.',
    note: 'A sheet cannot hold this list in one cell, so the smallest model is JSON. The app reads it in the same place.',
    model: `{
  "name": "Bakery",
  "measures": {
    "load": {
      "unit": "%",
      "limit": 100,
      "labels": ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                 "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    }
  },
  "roots": [
    { "id": "products", "name": "Products",
      "load": [70, 74, 80, 72, 64, 58, 50, 66, 96, 112, 90, 70] },
    { "id": "production", "name": "Production",
      "load": [66, 78, 92, 108, 80, 72, 60, 58, 76, 88, 106, 128] },
    { "id": "shops", "name": "Shops",
      "load": [60, 82, 86, 104, 84, 76, 70, 64, 72, 82, 98, 134] },
    { "id": "office", "name": "Office",
      "load": [118, 80, 88, 74, 66, 70, 58, 54, 70, 76, 84, 102] }
  ]
}`,
    other: [
      ['loom', 'You ask which programmes meet, not which weeks are busy.'],
      ['score', 'You ask who works at the same time in one journey.'],
    ],
    find: [
      'capacity',
      'capacity planning',
      'enough people',
      'workload',
      'load',
      'busy',
      'peak',
      'high season',
      'seasonal',
      'calendar',
      'best time to go live',
      'go-live date',
      'release window',
      'release planning',
      'change freeze',
      'when can we change',
      'bottleneck',
      'resource planning',
      'overloaded',
      'too much work',
      'week by week',
    ],
  },
  score: {
    title: 'Customer journey and capabilities over time | CapViz',
    description:
      'One customer journey as sheet music. Each staff is a domain, and each note is a capability at work. See when many domains work at the same time.',
    lead: 'For the owner of one customer journey. Use it to find the moment when many domains are at work.',
    read: [
      'Read from left to right. Each staff is a domain.',
      'Each note is one capability at work. A long tail is a long time.',
      'A yellow column is a chord: many domains work at the same time. Prepare that moment.',
    ],
    not: 'If the domains need each other. Ask what goes from one to the other.',
    wide: true,
    phone: { width: 760, height: 700, names: 'short' },
    pan: true,
    sheet: 'Give each step a start and an end.',
    note: 'A sheet holds the order of the steps, but not their times, so the smallest model is JSON. The app reads it in the same place.',
    model: `{
  "name": "Bakery",
  "roots": [
    { "id": "shops", "name": "Shops", "children": [
      { "id": "orders", "name": "Online orders" },
      { "id": "delivery", "name": "Delivery" } ] },
    { "id": "production", "name": "Production", "children": [
      { "id": "design", "name": "Cake design" },
      { "id": "baking", "name": "Baking" } ] },
    { "id": "office", "name": "Office", "children": [
      { "id": "payment", "name": "Payment" } ] }
  ],
  "sets": { "journeys": { "items": [
    { "id": "cake", "name": "Order a wedding cake",
      "stages": [ { "name": "Choose", "start": 0, "end": 3 },
                  { "name": "Make", "start": 3, "end": 7 },
                  { "name": "Receive", "start": 7, "end": 9 } ],
      "capabilities": [
        { "capability": "orders", "start": 0, "end": 2 },
        { "capability": "design", "start": 1, "end": 4 },
        { "capability": "payment", "start": 2, "end": 3 },
        { "capability": "baking", "start": 5, "end": 7 },
        { "capability": "delivery", "start": 7, "end": 8 },
        { "capability": "payment", "start": 8, "end": 9 } ] }
  ] } }
}`,
    other: [
      ['transit', 'You have more than one journey, and you ask what they share.'],
      ['loom', 'You ask about change programmes, not about customers.'],
    ],
    find: [
      'customer journey over time',
      'one journey',
      'timeline of a process',
      'timeline',
      'lead time',
      'cycle time',
      'waiting time',
      'how long does it take',
      'steps',
      'handover',
      'handovers between teams',
      'at the same time',
      'coordination',
      'service blueprint',
      'swimlane',
      'Gantt chart',
      'bottleneck',
      'who works when',
    ],
  },
  loom: {
    title: 'Change programmes on a capability map: collisions | CapViz',
    description:
      'See which change programmes work in the same groups of capabilities at the same time. A red knot shows three or more. For the portfolio board.',
    lead: 'For the portfolio board. Use it before you approve the next programme, to see who already works in the same groups.',
    read: [
      'Each vertical thread is a group. Each horizontal thread is a programme.',
      'A dark stitch means that the programme changes one capability or more in the group.',
      'A red knot shows three or more programmes in one group at the same time.',
    ],
    not: 'A proven conflict. The programmes can change different capabilities of one group, so a knot is a reason to talk.',
    ground: '#f5effc',
    wide: true,
    phone: { width: 900, height: 640, names: 'short' },
    pan: true,
    columns: ['Projects'],
    low: true,
    sheet: 'Write the projects beside each capability.',
    note: 'A sheet has no dates for the projects, so all of them are in one period. For more periods, give each programme a start and an end in <a href="../../docs/model/#sets">a JSON model</a>.',
    other: [
      ['pulse', 'You ask when the daily work is at its highest.'],
      ['redline', 'You ask what changed in the model, not in the business.'],
    ],
    find: [
      'roadmap',
      'programme',
      'project',
      'projects overlap',
      'project portfolio',
      'portfolio board',
      'PMO',
      'initiatives',
      'epics',
      'transformation',
      'too many projects',
      'projects in the same area',
      'conflict between projects',
      'collision',
      'change fatigue',
      'who else changes this',
      'quarterly plan',
      'PI planning',
    ],
  },
  redline: {
    title: 'Compare two versions of a capability map | CapViz',
    description:
      'Two versions of a business capability map in one drawing. See what is new, what is gone, what has a new name and what moved, at its place on the map.',
    lead: 'For the review of a new model version. Use it so that reviewers discuss the changes, not the full map.',
    read: [
      'A quiet white box has no change.',
      'Green is new. Red is gone. Yellow has a new name.',
      'Blue moved. The arrow comes from its old place.',
    ],
    not: 'A score or a cost that changed. It compares only the names and the places.',
    wide: true,
    phone: { width: 360, height: 1500, minText: 10.5, names: 'short' },
    sheet: 'Put the earlier version beside the new one.',
    note: 'One sheet holds one version, so the smallest model is JSON. The same id means the same capability. In code, <code>baseline</code> can be a model from a second sheet.',
    model: `{
  "name": "Bakery",
  "roots": [
    { "id": "production", "name": "Production", "children": [
      { "id": "buying", "name": "Buying" },
      { "id": "baking", "name": "Baking" },
      { "id": "allergens", "name": "Allergen control" } ] },
    { "id": "shops", "name": "Shops", "children": [
      { "id": "sales", "name": "Shop sales" },
      { "id": "orders", "name": "Online orders" },
      { "id": "packaging", "name": "Packaging" } ] }
  ],
  "baseline": {
    "roots": [
      { "id": "production", "name": "Production", "children": [
        { "id": "buying", "name": "Buying" },
        { "id": "baking", "name": "Baking" },
        { "id": "packaging", "name": "Packaging" } ] },
      { "id": "shops", "name": "Shops", "children": [
        { "id": "sales", "name": "Shop sales" },
        { "id": "orders", "name": "Phone orders" },
        { "id": "coupons", "name": "Paper coupons" } ] }
    ]
  }
}`,
    other: [
      ['zipper', 'You compare two organisations, not two versions of one model.'],
      ['loom', 'You ask which programmes change the business.'],
    ],
    find: [
      'compare two versions',
      'version',
      'what changed',
      'difference',
      'diff',
      'before and after',
      'since last year',
      'last quarter',
      'new capabilities',
      'removed capabilities',
      'renamed',
      'review of the model',
      'change log',
      'approve the model',
      'model governance',
    ],
  },
  zipper: {
    title: 'Merger: compare the capabilities of two companies | CapViz',
    description:
      'Two organisations become one. See which side is stronger in each group of capabilities, which one you keep, and which decisions are still open.',
    lead: 'For the integration team after a merger. Use it each week to see which decisions are made, and which ones are still open.',
    read: [
      'Each pair of teeth is one group. A long bar is a high score.',
      'Below the slider, the decision is made. The side that you keep has a strong colour.',
      'Above the slider, the groups are still open.',
    ],
    not: 'The cost, the contracts or the people. A higher score is not the only reason to keep one side.',
    ground: '#e6eef8',
    phone: { width: 480, height: 760 },
    columns: ['Maturity', 'Partner', 'Decision'],
    low: true,
    sheet: 'One score for each side, and a decision when you have one.',
    note: 'The Decision column can stay empty. Then the zipper is open.',
    other: [
      ['redline', 'You compare two versions of the same model.'],
      ['patchwork', 'You ask which units do the same work today.'],
    ],
    find: [
      'merger',
      'acquisition',
      'M&A',
      'two companies',
      'two organisations',
      'post-merger integration',
      'integration of two companies',
      'due diligence',
      'keep ours or theirs',
      'which one do we keep',
      'compare with a partner',
      'takeover',
      'joint venture',
      'combine two banks',
      'day one',
    ],
  },
}
