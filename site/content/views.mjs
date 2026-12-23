// The text of the pages below /views/. The question, the findings and the pictures come from the library.
//
// - title, description: for a search engine and for a link in a chat.
// - lead: who uses the view, and in which meeting.
// - read: how to read it, in three short lines.
// - params: the values of the parameters when the page opens.
// - choose: a channel that the reader can change, and the attributes for it.
// - play: the slider that starts by itself, and its first value.
// - card: other values of the parameters for the link picture.
// - ground: a colour behind the view, when its own colour is too plain for a page.
// - wide: the view is above the text, not beside it.
// - phone: the size of the drawing in a narrow window. `pan` lets a wide drawing scroll in its box.
// - columns: the columns of the bakery that open the view. `extra` are columns that add more.
// - low: the drawing of the bakery needs less height.
// - model: the smallest model, for a view that a sheet cannot open.
// - other: when this is the wrong view, and which view to take.
// - words: more words that find the view on /views/.

/** One small company for all sheets. Each page shows only the columns that its view needs. */
export const bakery = `
Domain	Capability	Maturity	Target	Importance	Cost	Lead	Assessed	Owner	Systems	Products	Journeys	Needs	Projects	Skills	Process	Data	Partner	Decision
Products	Recipe design	3.5	4	5	40	70	2026-09-01	Kitchen	Recipe book	Bread; Cake; Catering			Website	5	3	2	2.5	Keep ours
Products	Pricing	2	4	4	15	20	2025-03-01	Finance; Shops	Web shop; Tills			Accounting (48 h)	Website; New tills	3	2	2	3	Keep ours
Products	Packaging	3	3.5	2	70	35	2025-11-01	Kitchen; Shops	Stock list	Bread; Cake; Catering		Baking (2 h)	Less plastic	3	4	3	3	Keep ours
Production	Buying	2.5	4	4	220	45	2025-06-01	Kitchen; Finance; Shops	Stock list			Accounting (24 h)	Less plastic; New ovens	3	3	2	3.5	Use theirs
Production	Baking	4	4.5	5	310	80	2026-10-01	Kitchen	Oven control	Bread; Cake; Catering		Buying (24 h)	New ovens	5	4	3	3	Use theirs
Production	Quality control	3	4	4	45	55	2026-05-01	Kitchen	Oven control	Bread; Cake		Baking (1 h)	New ovens	4	3	2	3.5	Use theirs
Shops	Shop sales	3.5	4	4	280	60	2026-08-01	Shops	Tills	Bread; Cake	Shop visit (2)	Packaging (4 h); IT support (1 h)	New tills	4	3	3	3	
Shops	Online orders	2	4.5	5	90	30	2025-01-01	Shops; IT	Web shop	Cake; Catering	Online order (1)	IT support (1 h); Pricing (24 h)	Website	2	2	3	4	
Shops	Delivery	2.5	4	3	130	25	2026-02-01	Shops; Kitchen	Route planner	Catering	Online order (3)	Online orders (2 h); Packaging (4 h)	Website	3	2	2	3.5	
Office	Accounting	4	4	3	60	15	2026-07-01	Finance	Finance system	Bread; Cake; Catering	Online order (4); Shop visit (4)	Shop sales (24 h); Online orders (24 h)	New tills	4	4	4	2.5	
Office	Payroll	3.5	3.5	2	35	10	2026-04-01	Finance	Finance system			IT support (48 h)		4	4	3	3	
Office	IT support	2.5	4	4	110	20	2025-09-01	IT	Finance system; Web shop; Tills				Website; New tills	3	2	3	3	
`.trim()

/** What goes in a column, and the other names that CapViz knows for it. */
export const columns = {
  Maturity: ['How good it is now, on one scale such as 1 to 5', 'Current, Now, As-is, Score, Rating'],
  Target: ['How good it must be, on the same scale', 'To-be, Goal, Ambition'],
  Importance: ['How much it matters to the strategy', 'Priority, Criticality, Business value'],
  Cost: ['An amount for each capability', 'Spend, Budget, Opex, TCO, Investment'],
  Lead: ['Your lead over the market, as a number', 'Advantage, Differentiation, Uniqueness'],
  Assessed: [
    'The date of the last assessment, written as 2026-03-10. An age in months also works',
    'Reviewed, Last review, Updated',
  ],
  Owner: ['The units that do the work, with a semicolon between them', 'Team, Department, Unit'],
  Systems: ['The systems below it, with a semicolon between them', 'Applications, Apps, Platforms'],
  Products: ['The products that use it, with a semicolon between them', 'Services, Offerings'],
  Journeys: [
    'The journeys that use it. The number is the place in the journey',
    'Processes, Value streams',
  ],
  Needs: [
    'The capabilities that must work first. The time in brackets is the delay until it feels their failure',
    'Depends on, Dependencies, Requires',
  ],
  Projects: [
    'The projects that change it, with a semicolon between them',
    'Programmes, Initiatives, Epics',
  ],
  Partner: ['The same score for the other organisation', 'Theirs, Peer, Benchmark'],
  Decision: ['Keep ours, Use theirs or Build new', 'Verdict, Disposition'],
  Skills: ['One aspect of the maturity', ''],
  Process: ['A second aspect, on the same scale', ''],
  Data: ['A third aspect. You can add more', ''],
}

export const pages = {
  map: {
    title: 'Business capability map and heat map | CapViz',
    description:
      'A business capability map that is also a heat map. Colour 87 capabilities by maturity, importance or cost, then make the same map from the names in your own sheet.',
    lead: 'For an architect who needs one picture that all people share. Show it at the start of a planning meeting, then talk about the boxes.',
    read: [
      'Each box is one capability. The boxes sit in groups, and the groups sit in domains.',
      'Dark blue is a high value. Pale blue is a low value.',
      'Read it as you read a page. The order is the order of your model.',
    ],
    wide: true,
    phone: [360, 1260],
    look: { names: 'short', minText: 9.5 },
    choose: ['color', ['maturity', 'importance', 'spend', 'lead']],
    columns: ['Maturity'],
    sheet: 'Names make the map. One number gives it colour.',
    note: 'Only the names are necessary. Without a number, all boxes have the colour of their domain.',
    other: [
      ['territory', 'You ask about money. Here a large cost and a small cost have the same size.'],
      ['spread', 'You show only the mean of each group, and you want to know what it hides.'],
    ],
    words: 'capability map heat map heatmap business capability model overview L1 L2 L3 bcm',
  },
  wordmap: {
    title: 'Capability map as words, on one page | CapViz',
    description:
      'A capability map without boxes. Large words matter most to the strategy, and orange words are far from their target. Print it on one page for a first meeting.',
    lead: 'For a person who sees the model for the first time. Print it on one page for the first meeting about strategy.',
    read: [
      'A large and heavy word is important to the strategy.',
      'An orange word with a dot has a gap of 2 or more to its target.',
      'Each coloured line starts a new domain. Read down from there.',
    ],
    phone: [480, 780],
    columns: ['Importance', 'Maturity', 'Target'],
    sheet: 'Importance gives the size. The gap gives the orange.',
    note: 'Only the names are necessary. Without numbers, all words have the same size.',
    other: [
      ['iris', 'You want to compare the gaps. Words show only which gaps are large.'],
      ['map', 'You want to see the exact value of each capability.'],
    ],
    words: 'words text print one page summary strategy poster list of names',
  },
  periodic: {
    title: 'Which capabilities does each product use? | CapViz',
    description:
      'Business capabilities as a periodic table. Select a product, and see the capabilities that it is made of. An element in many products is a candidate to share.',
    lead: 'For product managers and architects who look for work to share. Use it when you plan a new product or a shared platform.',
    read: [
      'Each element is one capability, with a short symbol. Each column is a group.',
      'Select a product in the list. The elements that it uses get a strong colour.',
      'An element in many products is a good candidate to share.',
    ],
    ground: '#fff6dd',
    wide: true,
    phone: [480, 620],
    columns: ['Products'],
    low: true,
    sheet: 'Write the products beside each capability.',
    note: 'The names alone give a table. The products make it answer the question.',
    other: [
      ['transit', 'The order of the steps matters. This table shows no order.'],
      ['patchwork', 'You ask who does the work, not which product uses it.'],
    ],
    words: 'product composition reuse shared service portfolio elements bundle',
  },
  patchwork: {
    title: 'Capability ownership: who does the same work? | CapViz',
    description:
      'See which units own each business capability, and where many units do the same work. Made from one column with owners in your own sheet.',
    lead: 'For the people who design an operating model. Use it in the meeting that decides who owns what.',
    read: [
      'Each patch is one capability. Each colour is one unit.',
      'A plain patch has one owner.',
      'A patch with many triangles shows the same work in many units. Ask why.',
    ],
    phone: [480, 840],
    columns: ['Owner'],
    sheet: 'One cell can hold more than one owner.',
    other: [
      ['contact', 'You want to know where to put the border between two teams.'],
      ['bedrock', 'You ask which systems do the work, not which people.'],
    ],
    words:
      'owner ownership team department unit organisation operating model duplicate work reorganisation raci',
  },
  iris: {
    title: 'Capability maturity gap analysis in one circle | CapViz',
    description:
      'Maturity now and the target for every business capability, in one circle. See which gaps to close first. Two number columns in a sheet are sufficient.',
    lead: 'For a maturity review. Use it to agree which gaps to close first, when all people see all gaps.',
    read: [
      'Each spoke is one capability. The solid part is the value now.',
      'The dark edge is the target. The pale part before it is the gap.',
      'The bold names have the largest gaps. Importance also counts.',
    ],
    phone: [480, 560],
    columns: ['Maturity', 'Target'],
    extra: ['Importance'],
    sheet: 'Two numbers for each capability are sufficient.',
    other: [
      ['spread', 'You have no target for each capability.'],
      ['garden', 'You know that a group is weak, and you want to know why.'],
    ],
    words: 'maturity gap analysis target as-is to-be assessment radar priorities',
  },
  spread: {
    title: 'What a capability heat map hides behind the mean | CapViz',
    description:
      'A heat map shows one mean for each group of capabilities. This dot plot shows each capability, so you see the weak one behind a good mean.',
    lead: 'For a person who must defend a heat map. Look here before you show one colour for a group to management.',
    read: [
      'Each row is a group. Each dot is one capability.',
      'The short vertical line is the mean. A heat map shows only this.',
      'A bold name warns you: weak and strong capabilities share one mean.',
    ],
    ground: '#e8f1ff',
    phone: [480, 660],
    choose: ['value', ['maturity', 'importance', 'lead', 'spend']],
    columns: ['Maturity'],
    sheet: 'One number for each capability is sufficient.',
    note: 'Give the number to each capability, not to the group. This view shows the difference.',
    other: [
      ['iris', 'You also have a target, and you want to see the gap.'],
      ['map', 'You need the full map, with one colour for each box.'],
    ],
    words: 'average mean variation dot plot distribution statistics heat map outlier',
  },
  garden: {
    title: 'Capability assessment: people, process, data | CapViz',
    description:
      'Compare people, process, data, technology and governance for each group of capabilities. The white petal shows the aspect that holds the group back.',
    lead: 'For a team that gave more than one score to each capability. Use it to choose what to improve first.',
    read: [
      'Each flower is a group. Each petal is one aspect, such as people or data.',
      'A long petal is strong. The white petal is the weakest aspect.',
      'A high stem shows a high mean.',
    ],
    phone: [480, 640],
    columns: ['Skills', 'Process', 'Data'],
    sheet: 'Three columns on one scale are sufficient.',
    note: 'The names of the three columns are free. All of them must have the same scale.',
    other: [
      ['iris', 'You have one score for each capability, and a target.'],
      ['spread', 'You want to see each capability, not only the groups.'],
    ],
    words: 'people process technology data governance dimensions aspects assessment weakest root cause',
  },
  fog: {
    title: 'How old is your capability assessment? | CapViz',
    description:
      'A capability heat map that shows the age of its data. Fog covers each score that is too old. Move the time and see how fast a map loses its value.',
    lead: 'For the owner of the model. Use it before a decision, to see which scores are too old to trust.',
    read: [
      'The colour and the number show the value at the last assessment.',
      'Fog covers an old value. A question mark means that it is too old.',
      'Move the time. This is the same map when nobody makes a new assessment.',
    ],
    params: { months: 6 },
    play: ['months', 0],
    card: { months: 0 },
    phone: [480, 600],
    columns: ['Maturity', 'Assessed'],
    sheet: 'Add the date of the last assessment.',
    note: 'Here, today is the latest date in the sheet.',
    other: [
      ['map', 'All your scores have the same age. Then the fog tells you nothing.'],
      ['pulse', 'You ask when the capabilities are busy, not when you assessed them.'],
    ],
    words: 'data quality trust date reviewed outdated stale confidence freshness heat map',
  },
  territory: {
    title: 'Business capability map with cost | CapViz',
    description:
      'A capability map where the land area is the money. See in seconds which capabilities take the budget. Make it from two columns: a name and a cost.',
    lead: 'For a budget meeting. Use it when all people know the total, but not where the money goes.',
    read: [
      'A large area costs more. Each country is one domain.',
      'Black lines are the borders of domains. White lines are the borders of groups.',
      'Point at a small area, or tap it, to see its name and its cost.',
    ],
    ground: '#bfe3ea',
    phone: [480, 600],
    choose: ['size', ['spend', 'importance', 'lead']],
    columns: ['Cost'],
    sheet: 'A name and a cost are sufficient.',
    note: 'The area can also show people, hours or any other amount.',
    other: [
      ['relief', 'You want to know if the money stands on weak capabilities.'],
      ['mobile', 'You want to compare the money with the strategy.'],
    ],
    words: 'cost money budget spend opex capex tco finance treemap people fte size',
  },
  relief: {
    title: 'Cost and maturity on one capability map | CapViz',
    description:
      'A capability map with two measures. Height is the cost, and the roof colour is the maturity. High blocks with pale roofs are a lot of money on weak ground.',
    lead: 'For a portfolio review with the finance team. Use it to find the capabilities that cost much and work badly.',
    read: [
      'Each block is one capability, in the same place as on the capability map.',
      'A high block costs more. A pale roof shows a low maturity.',
      'Look for high blocks with pale roofs. Start the discussion there.',
    ],
    wide: true,
    phone: [480, 860],
    columns: ['Cost', 'Maturity'],
    sheet: 'A cost and a score are sufficient.',
    other: [
      ['territory', 'You need only the money. A flat map is easier to compare.'],
      ['map', 'You need to read each value. High blocks can hide a part of the map.'],
    ],
    words: 'cost maturity investment two measures 3d portfolio money weak spend',
  },
  mobile: {
    title: 'Does the budget follow the strategy? | CapViz',
    description:
      'Compare the cost of your business capabilities with their importance to the strategy. When the two agree, the beam is level. When they do not, it turns.',
    lead: 'For a strategy meeting with the budget on the table. Use it to see which domain gets more, or less, than its importance.',
    read: [
      'Each shape is a group. A large shape costs more.',
      'A level beam means that the money agrees with the importance.',
      'The low side gets more money than its importance. The high side gets less.',
    ],
    ground: '#fbeee6',
    phone: [480, 640],
    columns: ['Cost', 'Importance'],
    sheet: 'Put the cost beside the importance.',
    other: [
      ['territory', 'You have no measure of importance. Then show only the money.'],
      ['relief', 'You ask about weak capabilities, not about the strategy.'],
    ],
    words: 'budget strategy alignment balance investment importance cost priorities',
  },
  sealevel: {
    title: 'Which capabilities set us apart from the market? | CapViz',
    description:
      'Raise the sea, and see which business capabilities still give a competitive advantage when the market catches up. Made from one column in a sheet.',
    lead: 'For a strategy workshop. Raise the sea together, and ask what the company still does better than all others.',
    read: [
      'The height of an island is your lead over the market.',
      'The sea is what all others can also do.',
      'Raise the sea. The islands that stay still make a difference.',
    ],
    params: { level: 42 },
    play: ['level', 8],
    phone: [480, 600],
    columns: ['Lead'],
    sheet: 'One number for your lead over the market is sufficient.',
    note: 'Use any scale. Give all capabilities a number on the same scale.',
    other: [
      ['iris', 'You compare with your own target, not with the market.'],
      ['mobile', 'You ask if the money goes to the capabilities that matter.'],
    ],
    words: 'competitive advantage differentiation market commodity unique core outsourcing',
  },
  transit: {
    title: 'Value streams on a capability map | CapViz',
    description:
      'Customer journeys and value streams as a transit map. Each station is a business capability. A station on many lines is a risk for all of them.',
    lead: 'For the people who own a customer journey. Use it to see which capability they share with other journeys.',
    read: [
      'Each line is a journey. Each station is a capability on its way.',
      'A large station is on two journeys or more, and its number says how many. A fault there can touch them all.',
      'A yellow station is weak.',
    ],
    wide: true,
    phone: [480, 620],
    columns: ['Journeys'],
    extra: ['Maturity'],
    sheet: 'Name the journey, and give the place in brackets.',
    note: 'Add a Maturity column to see the weak stations.',
    other: [
      ['score', 'You know the time of each step, and you ask who works at the same moment.'],
      ['shockwave', 'You ask what stops after a failure, also outside the journey.'],
    ],
    words: 'value stream customer journey process flow steps metro subway end to end',
  },
  contact: {
    title: 'Where to split teams: capability dependency matrix | CapViz',
    description:
      'All dependencies between business capabilities in one triangle. A low point on the top line is a natural border between two teams.',
    lead: 'For a reorganisation, or for a large system that you want to divide. Use it to find a border that few links cross.',
    read: [
      'Read down from two capabilities. A dark cell where they meet is a strong link.',
      'The line at the top counts the links across each border.',
      'A low point is a natural seam. Look there first when you split teams.',
    ],
    ground: '#eef7f3',
    wide: true,
    phone: [480, 620],
    columns: ['Needs'],
    sheet: 'Write what each capability needs.',
    note: 'This view does not use the times in brackets. The shock wave does.',
    other: [
      ['compass', 'You ask about the links of one capability.'],
      ['shockwave', 'You ask what a failure does, and how fast.'],
    ],
    words: 'dependency matrix dsm coupling cohesion team topologies split reorganisation boundaries links',
  },
  shockwave: {
    title: 'What depends on this capability? Failure impact | CapViz',
    description:
      'Stop one business capability, and see which others feel it after an hour, a day or a week. A picture for continuity planning, made from your own list.',
    lead: 'For continuity planning. Take it to the meeting where you ask what must work again first.',
    read: [
      'The capability that stops is at the centre.',
      'The distance from the centre is time. Each name is on the ring where it feels the failure.',
      'Select a name, and that one stops.',
    ],
    params: { capability: 'payment-processing', hours: 24 },
    play: ['hours', 0],
    card: { hours: 168 },
    phone: [460, 476],
    columns: ['Needs'],
    sheet: 'Write what each capability needs, and how long it can wait.',
    note: '“Baking (2 h)” means: two hours after Baking stops, this capability feels it. Without times, the rings show steps.',
    other: [
      ['compass', 'You want the direct neighbours only, with products and systems.'],
      ['transit', 'You ask which customer journeys stop.'],
    ],
    words:
      'dependency links impact failure outage resilience business continuity recovery risk incident bia',
  },
  bedrock: {
    title: 'Capability to application map | CapViz',
    description:
      'See which applications, platforms and data stores are below each group of capabilities, and which of them are at the end of support.',
    lead: 'For an application portfolio review. Use it to show the business what stands on an old system.',
    read: [
      'The groups stand on the surface. The rock below is their technology.',
      'A wide layer carries many groups.',
      'Read down from a group. A red, cracked layer is at the end of its support.',
    ],
    phone: [480, 640],
    columns: ['Systems'],
    sheet: 'Write the systems beside each capability.',
    note: 'A sheet gives one layer, and all systems are supported. For more layers and the end of support, give each system a layer and a state in <a href="../../docs/model/#sets">a JSON model</a>.',
    other: [
      ['compass', 'You ask about the systems of one capability.'],
      ['patchwork', 'You ask which people do the work, not which systems.'],
    ],
    words:
      'application system portfolio technology it landscape end of support legacy platform mapping lifecycle',
  },
  compass: {
    title: 'Capability dependencies: what one capability needs | CapViz',
    description:
      'One business capability at the centre. See what it needs, what needs it, the products that use it and the systems below it. Then go to its neighbour.',
    lead: 'For the owner of one capability. Open it in the first meeting about a change, to see who else must be in the room.',
    read: [
      'West shows what the capability needs. East shows what needs it.',
      'North shows the products that use it. South shows the technology below it.',
      'Select a neighbour to go there.',
    ],
    ground: '#fff3cf',
    params: { capability: 'payment-processing' },
    phone: [620, 660],
    columns: ['Needs'],
    extra: ['Products', 'Systems'],
    sheet: 'Write what each capability needs.',
    note: 'Add the columns Products and Systems to fill the north and the south.',
    other: [
      ['shockwave', 'You also ask about the neighbours of the neighbours.'],
      ['contact', 'You want to see all links at the same time.'],
    ],
    words: 'dependency neighbours impact one capability context stakeholders links interface',
  },
  pulse: {
    title: 'When to make a large change: load by week | CapViz',
    description:
      'The load of each group of capabilities through the year. Light columns show the weeks when no group is above its limit. Use them for a large change.',
    lead: 'For release and change planning. Use it to choose the weeks for a large change, before a person chooses the busiest one.',
    read: [
      'Each line is one group. A high line is a busy time.',
      'Orange shows a load above the limit.',
      'In a light column, no group is above the limit. Plan the change there.',
    ],
    wide: true,
    phone: [480, 640],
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
    words: 'calendar season peak load capacity release window change freeze weeks workload time',
  },
  score: {
    title: 'Customer journey and capabilities over time | CapViz',
    description:
      'One customer journey as sheet music. Each staff is a domain, and each note is a capability at work. A chord shows where many domains must act together.',
    lead: 'For the owner of one customer journey. Use it to find the moment when many teams must act together.',
    read: [
      'Read from left to right. Each staff is a domain.',
      'Each note is one capability at work. A long tail is a long time.',
      'A yellow column is a chord: many domains must play together. Prepare that moment.',
    ],
    wide: true,
    phone: [860, 640],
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
    words: 'customer journey timeline steps handover moments music choreography time',
  },
  loom: {
    title: 'Change programmes on a capability map: collisions | CapViz',
    description:
      'See which change programmes touch the same business capabilities at the same time. A red knot shows three or more. A picture for the portfolio board.',
    lead: 'For the portfolio board. Use it before you approve the next programme, to see who already works on the same capabilities.',
    read: [
      'Each vertical thread is a group. Each horizontal thread is a programme.',
      'A dark stitch means that the programme changes the group.',
      'A red knot shows three or more programmes in one group at the same time.',
    ],
    ground: '#f5effc',
    wide: true,
    phone: [480, 640],
    columns: ['Projects'],
    low: true,
    sheet: 'Write the projects beside each capability.',
    note: 'A sheet has no dates for the projects, so all of them are in one period. For more periods, give each programme a start and an end in <a href="../../docs/model/#sets">a JSON model</a>.',
    other: [
      ['pulse', 'You ask when the daily work is at its highest.'],
      ['redline', 'You ask what changed in the model, not in the business.'],
    ],
    words:
      'roadmap programme project portfolio change conflict collision overlap transformation initiatives',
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
    wide: true,
    phone: [360, 1260],
    look: { names: 'short', minText: 9.5 },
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
    words: 'compare versions diff change review baseline before after release model governance',
  },
  zipper: {
    title: 'Merger: compare the capabilities of two companies | CapViz',
    description:
      'Two organisations become one. See which side is stronger in each group of capabilities, which one you keep, and which decisions are still open.',
    lead: 'For the integration team after a merger. Use it each week to see which decisions are made, and which ones are easy.',
    read: [
      'Each pair of teeth is one group. A long bar is a high score.',
      'Below the slider, the decision is made. The side that you keep has a strong colour.',
      'Above the slider, the groups are still open.',
    ],
    ground: '#e6eef8',
    phone: [480, 700],
    columns: ['Maturity', 'Partner', 'Decision'],
    low: true,
    sheet: 'One score for each side, and a decision when you have one.',
    note: 'The Decision column can stay empty. Then the zipper is open.',
    other: [
      ['redline', 'You compare two versions of the same model.'],
      ['patchwork', 'You ask which units do the same work today.'],
    ],
    words: 'merger acquisition m&a integration two organisations keep decide partner consolidation',
  },
}
