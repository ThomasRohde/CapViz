// The sheet that a reader can copy from the pages below /views/.

/** One small company for all sheets. Each page shows only the columns that its view needs. */
export const bakery = `
Domain	Capability	Maturity	Target	Importance	Cost	Lead	Assessed	Units	Systems	Products	Journeys	Needs	Projects	Skills	Process	Data	Partner	Decision	Automation	Visibility	Tolerance	Restart	Goals
Products	Recipe design	3.5	4	5	40	70	2026-09-01	Kitchen	Recipe book	Bread; Cake; Catering				5	3	2	2.5	Keep ours	30	55	72	4	More catering
Products	Pricing	2	4	4	15	20	2025-03-01	Finance; Shops	Web shop; Tills			Accounting (48 h)	Website; New tills	3	2	2	3	Keep ours	70	45	48	2	Sell more online
Products	Packaging	3	3.5	2	70	35	2025-11-01	Kitchen; Shops	Stock list	Bread; Cake; Catering		Baking (2 h)	Less plastic	3	4	3	3	Keep ours	45	60	8	1	Less waste
Production	Buying	2.5	4	4	220	45	2025-06-01	Kitchen; Finance; Shops	Stock list			Accounting (24 h)	Less plastic; New ovens	3	3	2	3.5	Use theirs	60	5	48	2	Less waste
Production	Baking	4	4.5	5	310	80	2026-10-01	Kitchen	Oven control	Bread; Cake; Catering		Buying (24 h)	New ovens	5	4	3	3	Use theirs	20	70	4	3	Fresh bread at 7; Less waste
Production	Quality control	3	4	4	45	55	2026-05-01	Kitchen	Oven control	Bread; Cake		Baking (1 h)		4	3	2	3.5	Use theirs	50	10	8	1	Fresh bread at 7
Shops	Shop sales	3.5	4	4	280	60	2026-08-01	Shops	Tills	Bread; Cake	Shop visit (2)	Packaging (4 h); IT support (1 h)	New tills	4	3	3	3		25	95	2	0.5	Fresh bread at 7
Shops	Online orders	2	4.5	5	90	30	2025-01-01	Shops; IT	Web shop	Cake; Catering	Online order (1)	IT support (1 h); Pricing (24 h)	Website	2	2	3	4		80	90	4	1	Sell more online; More catering
Shops	Delivery	2.5	4	3	130	25	2026-02-01	Shops; Kitchen	Route planner	Catering	Online order (3)	Online orders (2 h); Packaging (4 h)	Website	3	2	2	3.5		40	85	6	1	More catering; Sell more online
Office	Accounting	4	4	3	60	15	2026-07-01	Finance	Finance system	Bread; Cake; Catering	Online order (4); Shop visit (4)	Shop sales (24 h); Online orders (24 h)	New tills	4	4	4	2.5		75	5	72	4	
Office	Payroll	3.5	3.5	2	35	10	2026-04-01	Finance	Finance system			IT support (48 h)		4	4	3	3		85	0	96	4	
Office	IT support	2.5	4	4	110	20	2025-09-01	IT	Finance system; Web shop; Tills				Website; New tills	3	2	3	3		55	5	4	1	Sell more online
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
  Units: ['The units that do the work, with a semicolon between them', 'Team, Department, Owner'],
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
  Goals: [
    'The strategic goals that need it, with a semicolon between them',
    'Objectives, Strategic goals, OKRs, Outcomes',
  ],
  Partner: ['The same score for the other organisation', 'Theirs, Peer, Benchmark'],
  Decision: ['Keep ours, Use theirs or Build new', 'Verdict, Disposition'],
  Skills: ['One aspect of the maturity', ''],
  Process: ['A second aspect, on the same scale', ''],
  Data: ['A third aspect. You can add more', ''],
  Automation: ['The part of the work that AI can do, in percent', 'AI, AI potential, AI share'],
  Visibility: [
    'The part of the work that a customer sees, in percent',
    'Seen, Visible, Customer facing, Front stage',
  ],
  Tolerance: ['The hours that it can be down before it does real damage', 'Impact tolerance, RTO, MTPD'],
  Restart: ['The hours that it needs to start again', 'Restart time, Recovery time, RTA'],
}
