// The program tools/words.mjs makes this file from site/content/views, so do not change it by hand.
/** The words that people use for each view, with | between them, and what the view does not show. */
export const words: Readonly<Record<string, { find: string; not?: string }>> = {
  map: {
    find: 'heat map|heatmap|capability map|business capability model|BCM|overview of the company|show the board what the company does|structure of the company|all capabilities in one picture|red amber green|RAG status|risk heat map|maturity heat map|level 1, level 2 and level 3|pain points on the map|problems and issues on the map|risks and policies on the map|projects on the map|strategic objectives on the map|what do we do|weak capabilities|strong capabilities|reference model',
    not: 'The dependencies. Two boxes side by side do not always work together.',
  },
  wordmap: {
    find: 'one page|one-pager|summary for the board|executive summary|management overview|print a poster|list of names|text|words|explain the model to a new person|quick introduction|most important capabilities|what matters to the strategy|one minute',
  },
  periodic: {
    find: 'product|product portfolio|new product|launch a product|offering|bundle|shared service|shared platform|reuse|common building blocks|components|composable|what is a product made of|elements',
    not: 'How much a product uses a capability, or how well the capability works.',
  },
  patchwork: {
    find: 'owner|ownership|who owns|who is accountable|who is responsible|RACI|team|department|business unit|organisation chart|operating model|target operating model|duplicate work|double work|redundancy|same work twice|centralise|reorganisation|headcount',
    not: 'Who is accountable, or if the double work is bad. Units can do the same work for different customers or countries.',
  },
  deep: {
    find: 'large model|thousands of capabilities|3,000 capabilities|five levels|level 4 and level 5|L1, L2, L3, L4 and L5|full hierarchy|all levels|capability tree|zoom|drill down|search a capability|where is this capability|find a capability|navigate the model|enterprise model|detail',
    not: 'The spread in a box. Its colour is the mean of all that is in it, so go in before you judge a dark box. The size of a box is not its cost or its importance.',
  },
  constellations: {
    find: 'belong together|group capabilities|groups of capabilities|cluster|clustering|natural groups|domain design|domain-driven design|silo|silos|cross-functional|across the organisation chart|hidden structure|communities|network|graph|affinity|work closely together|who should sit together',
    not: 'A better organisation. The groups come only from the data in the model, and another size of the groups gives another answer. The distance between two groups has no meaning.',
  },
  spectrum: {
    find: 'overlap|overlap between units|duplicate systems|duplicate applications|duplicate work|double work|same work twice|redundant applications|application rationalisation|consolidate applications|compare units|compare systems|compare products|compare two teams|similar|alike|what do they have in common|shared service|shared services centre|synergy',
    not: 'If the double work is bad. Two units can have the same capability for different customers, and a line does not show how much work it is.',
  },
  tenants: {
    find: 'application portfolio|application rationalisation|application map|application landscape|application to capability matrix|which systems support|which applications support|overlapping systems|duplicate applications|redundant applications|too many systems|capability without a system|no system|consolidate systems|retire an application|TIME model',
    not: 'That an overlap is bad. Two systems can serve two countries, or one can be a planned replacement.',
  },
  jugglers: {
    find: 'too much work|overloaded|workload|work per owner|capabilities per owner|capabilities of one person|capability owner|without an owner|no owner|nobody owns|orphan|orphan capabilities|span of control|who has the most',
    not: 'How many hours a capability needs. One difficult ball can be more work than five easy ones.',
  },
  iris: {
    find: 'gap analysis|maturity gap|maturity assessment|target|goal|ambition|as-is and to-be|current state and target state|CMMI|radar chart|spider chart|weak capabilities|behind plan',
    not: 'The cost, the time or the risk of the work. The largest gap is not always the first one to close.',
  },
  spread: {
    find: 'average|mean|what the average hides|hidden weak capability|weak capabilities|weakest|worst|outlier|range of scores|lowest and highest score|distribution|variation|statistics|dot plot|misleading heat map|compare scores in a group',
    not: 'Which capability matters more. Each one counts the same in the mean.',
  },
  garden: {
    find: 'people, process and technology|skills|training|governance|data and tools|dimensions of maturity|aspects|assessment with many scores|root cause|why is it weak|what holds us back|weakest|weak capabilities|strengths and weaknesses|SWOT|culture',
    not: 'The cause. The weakest aspect is a good place to ask questions, and each petal is a mean that can hide one weak capability.',
  },
  fog: {
    find: 'old scores|scores are too old|out of date|outdated|up to date|stale data|last review|when was it assessed|age of the data|data quality|is the data good|can I trust the numbers|confidence|evidence|audit|review date|who must assess again',
    not: 'If a score is right. A new score can be wrong, and an old score can still be right.',
  },
  ladders: {
    find: 'weak foundation|strong capability on a weak one|depends on a weak capability|weakest link|weak link|weak supplier|maturity and dependencies|hidden risk|risk of a dependency|what pulls us down|what drags us down|undermines|improvement plan|which programme improves this|does a programme lift it|snake|ladder',
    not: 'All risks. You see only the worst snakes and the longest ladders. A link tells that one capability needs the other, not how much.',
  },
  circuit: {
    find: 'AI|artificial intelligence|automation|automate|generative AI|GenAI|machine learning|agents|robot|RPA|AI use cases|AI strategy|AI readiness|ready for AI|where to start with AI|digital transformation|which jobs can a machine do',
    not: 'What AI costs, what it saves, or if the law permits it. The percentages are estimates, so write down who made them.',
  },
  stadium: {
    find: 'ranking|rank|top 10|top ten|top 20|short list|priority list|prioritise|most important first|hot spots|where to look first|need attention|critical few|worst first',
    not: 'Which work gives the most for its cost. A capability can need you first, and still be expensive to improve.',
  },
  jigsaw: {
    find: 'missing data|missing values|missing information|empty cells|data quality|completeness|complete|incomplete|holes in the data|blank|not assessed|without a score|what do we not know|model quality',
    not: 'If a value is correct. It finds an empty cell, but not a wrong number.',
  },
  territory: {
    find: 'cost|money|budget|spend|IT money|IT cost|IT budget|IT spend|expensive|OPEX|CAPEX|TCO|total cost of ownership|run cost|finance|treemap|FTE|number of people|where does the money go|cost per capability|cost allocation',
    not: 'What a capability gives back. A large area is not always too expensive.',
  },
  relief: {
    find: 'expensive and weak|cost and quality|cost and maturity|value for money|bad investment|poor performance|perform badly|waste of money|low return|ROI|two measures|TIME model|tolerate, invest, migrate, eliminate|portfolio review|IT money|3D',
    not: 'Why the money is there. A high block with a pale roof can be waste, or it can be the money that repairs the weak capability.',
  },
  mobile: {
    find: 'strategic alignment|does the budget match the strategy|budget and strategy|budget|money|invest in the right things|investment mix|balance|too much money|overspend|underinvested|fund|allocate resources|portfolio balance',
    not: 'The importance of a domain without its size. The view adds the scores, so a domain with more capabilities gets more importance.',
  },
  sealevel: {
    find: 'competitor|competition|competitive advantage|differentiation|differentiator|market|unique|what makes us different|better than others|core and commodity|commodity|benchmark with the market|outsource|outsourcing|buy or build|standard software|Wardley map|innovation',
    not: 'A measurement. The lead is a judgement, so agree first how you score it, and who does it.',
  },
  receipt: {
    find: 'product cost|cost per product|cost of a product|what does a product cost|cost allocation|allocate cost to products|product profitability|profitability|margin|cost to serve|activity-based costing|chargeback|showback|overhead|shared cost|unit cost|TBM|who pays for this|invoice|bill',
    not: 'The true cost of a product. The view divides a shared cost in equal parts, because the model does not say how much each product uses. Show it to finance before you use a total.',
  },
  fortress: {
    find: 'competitor|rival|threat|new entrant|fintech|disruption|attack from a competitor|defend|defend our position|moat|where are we weak against competitors|lose customers to a competitor|strategic risk|exposed|vulnerable|five forces|SWOT',
    not: 'What a competitor plans. The lead is a judgement, so agree first how you score it. A thin wall is not a mistake when you want only to be as good as the market there.',
  },
  orchard: {
    find: 'quick win|quick wins|low-hanging fruit|value and effort|impact and effort|effort matrix|most value|best value for money|business case|benefit|cost and benefit|ROI|return on investment|where to invest first|what to improve first|prioritise|priorities|prioritisation|backlog|WSJF|easy improvements',
    not: 'The real price of an improvement. The view takes the yearly cost as a sign of the effort, so ask the people who will do the work.',
  },
  autumn: {
    find: 'cut costs|cost cutting|cost reduction|cost saving|save money|savings|stop doing|what can we stop|what can we let go|what to cut|budget cut|efficiency programme|reduce the budget|less important work|non-core|outsource|divest|simplify|zero-based budget|lean',
    not: 'What you save. Some of these capabilities are a duty by law, such as tax reporting. And work that stops in one place can start in another.',
  },
  balance: {
    find: '80/20|Pareto|Pareto analysis|ABC analysis|half of the money|half of the budget|largest costs|biggest costs|most expensive|top ten costs|cost drivers|concentration|spend analysis|long tail|few capabilities|where to look first|budget|IT spend',
    not: 'If the money is well spent. The most expensive capability can also be the one that earns the most.',
  },
  chains: {
    find: 'strategic goals|strategic objectives|objective|OKR|goals at risk|strategy to capability|strategy execution|which capabilities support the strategy|weakest link|bottleneck|what stops us|what holds back the strategy|critical path to the goal|balanced scorecard',
    not: 'The chance that a goal succeeds. A strong chain can still fail for a reason that is not in the model.',
  },
  transit: {
    find: 'value stream|customer journey|process|process flow|end to end|order to cash|steps|bottleneck|weak link in the chain|shared by many journeys|single point of failure|critical processes|metro map|subway map|customer experience',
    not: 'Time or volume. A long way between two stations is not a long time, and a line does not tell how many customers use it.',
  },
  contact: {
    find: 'dependency matrix|DSM|design structure matrix|all dependencies|coupling|loose coupling|cohesion|team topologies|split a team|split the monolith|microservices|domain boundaries|bounded context|border between teams|reorganisation|who works together',
    not: 'All possible borders. The line compares only the domains that stand side by side, so the result depends on the order of your domains.',
  },
  shockwave: {
    find: 'what can stop us|ripple effect|failure|system fails|a system goes down|what stops|what breaks|what happens when it is offline|not available|impact analysis|business impact analysis|BIA|business continuity|resilience|incident|cyber attack|risk|operational risk|supplier fails|single point of failure|domino effect|critical processes|how long can we wait',
    not: 'How large the damage is, or if there is another way to do the work. The times are your own estimates.',
  },
  bedrock: {
    find: 'application|applications|application portfolio|application landscape|IT landscape|IT systems|which systems support|system|software|platform|technology|database|cloud|legacy|old systems|end of life|end of support|out of support|unsupported|technical debt|retire a system|replace a system|consolidate applications|TIME model|vendor|share a system',
    not: 'How much a group uses a system. A layer is below a group when one of its capabilities uses the system.',
  },
  compass: {
    find: 'one capability|dependencies of one capability|what depends on what|depends on|what does it need|what needs it|upstream and downstream|neighbours|interfaces|integration|who is affected by a change|impact of a change|scope of a change|context diagram|profile of a capability',
  },
  outage: {
    find: 'what can stop us|outage|failure|a system goes down|hour by hour|simulation|simulate|what if|scenario|stress test|rehearsal|how long are we down|how long does it take to recover|when does it work again|recovery|recovery time|restart|buffer|downtime|impact tolerance|RTO|MTPD|DORA|resilience|operational resilience|business continuity|disaster recovery|cyber attack|ransomware|blackout|single point of failure',
    not: 'A forecast. The simulation knows only the links, the buffers, the restart times and the tolerances in the model, and it finds the loops in the links. It is only as good as these. A supplier without a link stops nothing here, and a manual procedure that your people have is not in the picture.',
  },
  iceberg: {
    find: 'back office|front office|front stage|back stage|hidden work|invisible work|customer facing|what the customer sees|what does the customer see|below the surface|support functions|enabling capabilities|why is IT expensive|why does the back office cost so much|justify the budget|explain the cost of IT|hidden cost|iceberg',
    not: 'That the loose block has no value. Some work is for the staff or for a regulator, and a link that nobody wrote down also puts a capability there.',
  },
  clockwork: {
    find: 'loop|loops|circular dependency|circular dependencies|cycle|deadlock|waiting for each other|wait for each other|who waits for whom|each team waits for another team|chicken and egg|nobody can start|stuck|blocked|blocker|untangle|decouple|cold start|which link to cut',
    not: 'That the work stops today. A loop is no problem while all of it works. It is a problem when you must start again, or when you must change the parts one after the other.',
  },
  division: {
    find: 'carve out|carve-out|divest|divestment|sell a business|sell a part of the company|spin off|demerger|separation|separate a business|split the company|stand alone|legal entity|transitional service agreement|TSA|what must we copy|what goes with it|exit a product|leave the group|outsource a unit',
    not: 'The price, the contracts, the people or the time. A copy can be a new system, but it can also be a service that one side buys from the other for a year.',
  },
  pinball: {
    find: 'handover|handovers|handoff|hand-off|handover between teams|handovers between teams|change of hands|how many teams touch this|passed from team to team|back and forth|ping pong|too many steps|too many people involved|waste in a process|lean|process improvement|process efficiency|journey between departments|silo',
    not: 'Time. A change of hands can take a minute or a week, and the model does not know which. A change can also be necessary, for example when a second person must approve a payment.',
  },
  freight: {
    find: 'dependency list|all dependencies|dependencies by name|list of dependencies|dependency matrix|who depends on whom|who needs whom|needs the most others|most needed|upstream and downstream|interfaces between capabilities',
    not: 'How strong a dependency is, or how fast a failure goes through it.',
  },
  pulse: {
    find: 'capacity|capacity planning|enough people|workload|load|busy|peak|high season|seasonal|calendar|best time to go live|go-live date|release window|release planning|change freeze|when can we change|bottleneck|resource planning|overloaded|too much work|week by week',
    not: 'The load of one person, the holidays, or the weeks when no change is permitted.',
  },
  score: {
    find: 'customer journey over time|one journey|timeline of a process|timeline|lead time|cycle time|waiting time|how long does it take|steps|at the same time|coordination|service blueprint|swimlane|Gantt chart|bottleneck|who works when',
    not: 'If the domains need each other. Ask what goes from one to the other.',
  },
  loom: {
    find: 'what do we change|what are we changing|roadmap|programme|project|projects overlap|project portfolio|portfolio board|PMO|initiatives|epics|transformation|too many projects|projects in the same area|conflict between projects|collision|change fatigue|who else changes this|quarterly plan|PI planning',
    not: 'A proven conflict. The programmes can change different capabilities of one group, so a knot is a reason to talk.',
  },
  redline: {
    find: 'compare two versions|version|what changed|difference|diff|before and after|since last year|last quarter|new capabilities|removed capabilities|renamed|review of the model|change log|approve the model|model governance',
    not: 'Why something changed, or if the change is good. It compares only the two versions.',
  },
  zipper: {
    find: 'merger|acquisition|M&A|two companies|two organisations|post-merger integration|integration of two companies|due diligence|keep ours or theirs|which one do we keep|compare with a partner|takeover|joint venture|combine two banks|day one',
    not: 'The cost, the contracts or the people. A higher score is not the only reason to keep one side.',
  },
  eyes: {
    find: 'what do we not change|nobody works on|gap without a project|gaps without a programme|not in the plan|in no plan|missing from the roadmap|blind spot|blind spots|uncovered|coverage of the portfolio|forgotten|neglected|overlooked|unfunded|strategy without a project|project without a gap|project portfolio|portfolio board|do the projects close the gaps',
    not: 'If a programme closes the gap. An owl at a fire has a programme, and it can still be far from its target at the end.',
  },
  forecast: {
    find: 'forecast|next months|next month|early warning|trouble ahead|where does it go wrong next|too much change|too much work and change|change saturation|change fatigue|burnout|overload|overloaded|capacity|capacity and change|stretched teams|peak|busy months|resource planning|postpone a project',
    not: 'A probability. The pressure is a simple sum: 1100, minus the load in percent, minus 5 for each programme, minus up to 10 for a low maturity. The place of a group on the map has no meaning.',
  },
  arrivals: {
    find: 'when is it ready|when are we ready|when do we reach the target|when does it reach its target|delivery date|due date|end date|deadline|milestone|milestones|timeline of the roadmap|roadmap by capability|progress|on time|delay|late|benefits realisation|what does the plan give us|steering group',
    not: 'If the programme reaches the target. The board believes your plan. When a programme moves its end, the arrival moves too.',
  },
  table: {
    find: 'stakeholder|stakeholders|stakeholder map|who must be in the room|who to invite|who must I invite|who must I talk to|who must approve|invite|meeting|steering committee|project team|kick-off|start a programme|impact of a programme|who is affected by a programme|who is affected by a change|change impact|change management|communication plan',
    not: 'How large the change is for each person. The view follows the links only one step, so a group that is two links away is not in the picture.',
  },
  ascent: {
    find: 'what comes first|what to improve first|what to do first|what must we improve first|where to start|what can start now|order of the work|sequence|sequencing|prerequisite|prerequisites|foundation|critical path|longest chain|transformation plan|transformation roadmap|transition architecture|long-term plan|plan for some years|step by step',
    not: 'Time or money. A camp is a step in the order, not a month. In your company, two steps of one chain can often go on together.',
  },
  regatta: {
    find: 'progress|transition states|transition architecture|plateau|state in 2027|state in 2028|from as-is to to-be|step by step|gap without a project|no project|are the projects sufficient|maturity over time|improvement plan|transformation progress',
    not: 'A forecast. The model does not know how much a project improves a capability, so each project of a capability closes an equal part of its gap.',
  },
}
