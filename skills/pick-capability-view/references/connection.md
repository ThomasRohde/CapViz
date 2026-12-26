# What depends on what

## `transit`: Transit map

**How does value flow through the capabilities?** Each line is a journey. Each station is a capability. A large station with a number is on that many journeys, so a fault there can touch them all. A yellow station is weak.

- **For whom.** For the people who own a customer journey. Use it to see which capability they share with other journeys.
- **Needs.** Journeys: a set of `journeys` or `products`.
- **Better with.** Weak stations: `maturity`.
- **How to add it.** Add a set of journeys. Each journey lists its capabilities in order.
- **Columns of a sheet that open it.** Journeys.
- **Does not show.** Time or volume. A long way between two stations is not a long time, and a line does not tell how many customers use it.
- **`pinball` is better** when you ask how many times the work of one journey changes hands.
- **`score` is better** when you know the time of each step, and you ask who works at the same moment.
- **`outage` is better** when you ask what stops after a failure, also outside the journey.
- **People say.** value stream, customer journey, process, process flow, end to end, order to cash, steps, bottleneck, weak link in the chain, shared by many journeys, single point of failure, critical processes, metro map, subway map, customer experience.

## `contact`: Contact map

**Where are the natural seams in the organisation?** Read down from two capabilities. The colour of the cell where they meet shows how strong the link is. Coloured triangles are the domains. The top line shows the link traffic across each cut. A low point is a natural seam.

- **For whom.** For a reorganisation, or for a large system that you want to divide. Use it to find a border that few strong links cross.
- **Needs.** Links: links.
- **How to add it.** Add links between capabilities: from the one that supplies to the one that receives.
- **Columns of a sheet that open it.** Needs.
- **Does not show.** All possible borders. The line compares only the domains that stand side by side, so the result depends on the order of your domains.
- **`constellations` is better** when you want to forget the domains, and see which capabilities belong together.
- **`division` is better** when one part leaves the company, and you ask what it takes with it.
- **`compass` is better** when you ask about the exact links of one capability.
- **People say.** dependency matrix, DSM, design structure matrix, all dependencies, coupling, loose coupling, cohesion, team topologies, split a team, split the monolith, microservices, domain boundaries, bounded context, border between teams, reorganisation, who works together.

## `shockwave`: Shock wave

**If this capability stops, who feels it, and how soon?** The capability in the centre stops. The distance from it is time. Each name is on the ring where it first feels the failure. The full part of its dot feels it there. Select a name to make it stop.

- **For whom.** For continuity planning. Take it to the meeting where you ask what must work again first.
- **Needs.** Links with a delay: links.
- **How to add it.** Add links between capabilities. Give each link the hours until the other one feels a failure.
- **Columns of a sheet that open it.** Needs.
- **Does not show.** How large the damage is, or if there is another way to do the work. The times are your own estimates.
- **`outage` is better** when you ask also when it ends, or what stops when a system fails.
- **`compass` is better** when you want the direct neighbours only, with products and systems.
- **People say.** what can stop us, ripple effect, failure, system fails, a system goes down, what stops, what breaks, what happens when it is offline, not available, impact analysis, business impact analysis, BIA, business continuity, resilience, incident, cyber attack, risk, operational risk, supplier fails, single point of failure, domino effect, critical processes, how long can we wait.

## `outage`: Outage

**What happens, hour by hour, when this stops?** A bar is the time that a capability is down. The line before it is its buffer, from the supplier that stopped it. The strong colour begins where the tolerance ends. An empty bar is a restart. Select a name to make it stop.

- **For whom.** For continuity planning, and for a rehearsal of a failure. Use it to see when the others stop, and why some come back long after the repair.
- **Needs.** Links with a delay: links.
- **Better with.** Impact tolerance: `tolerance`. Restart time: `restart`. Importance: `importance`. Systems: a set of `systems` or `suppliers`.
- **How to add it.** Add links between capabilities. Give each link the hours until the other one stops.
- **Columns of a sheet that open it.** Needs.
- **Does not show.** A forecast. The simulation knows only the links, the buffers, the restart times and the tolerances in the model, and it finds the loops in the links. It is only as good as these. A supplier without a link stops nothing here, and a manual procedure that your people have is not in the picture.
- **`shockwave` is better** when you ask only who feels the failure and how soon, not when it ends.
- **`clockwork` is better** when you ask why nothing can start again, and which link to cut.
- **People say.** what can stop us, outage, failure, a system goes down, hour by hour, simulation, simulate, what if, scenario, stress test, rehearsal, how long are we down, how long does it take to recover, when does it work again, recovery, recovery time, restart, buffer, downtime, impact tolerance, RTO, MTPD, DORA, resilience, operational resilience, business continuity, disaster recovery, cyber attack, ransomware, blackout, single point of failure.

## `bedrock`: Bedrock

**What does each capability stand on?** The groups stand on the surface. The rock below is the technology that carries them. A wide layer carries many groups. Read down to find a weak layer. A cracked layer is at the end of its support. Many sound layers can be one block.

- **For whom.** For an application portfolio review. Use it to show the business what stands on an old system.
- **Needs.** Technology: a set of `systems`.
- **How to add it.** Add a set of systems with the role "systems". Give each one a layer, a state and the capabilities that it carries.
- **Columns of a sheet that open it.** Systems.
- **Does not show.** How much a group uses a system. A layer is below a group when one of its capabilities uses the system.
- **`outage` is better** when you ask what stops when a system fails, hour by hour.
- **`iceberg` is better** when you ask which work is below, not which systems.
- **`spectrum` is better** when you look for two systems that do the same job.
- **People say.** application, applications, application portfolio, application landscape, IT landscape, IT systems, which systems support, system, software, platform, technology, database, cloud, legacy, old systems, end of life, end of support, out of support, unsupported, technical debt, retire a system, replace a system, consolidate applications, TIME model, vendor, share a system.

## `compass`: Compass

**What is around this one capability?** One capability is at the centre. North shows the products that use it. South shows the technology below it. West shows what it needs. East shows what needs it. Select a neighbour to go there.

- **For whom.** For the owner of one capability. Open it in the first meeting about a change, to see who else must be in the room.
- **Needs.** Links: links.
- **Better with.** Products: a set of `products` or `journeys`. Technology: a set of `systems`.
- **How to add it.** Add links between capabilities: from the one that supplies to the one that receives.
- **Columns of a sheet that open it.** Needs.
- **`table` is better** when a programme changes many capabilities, and you ask who must be in the room.
- **`shockwave` is better** when you also ask about the neighbours of the neighbours.
- **`contact` is better** when you want to see all links at the same time.
- **People say.** one capability, dependencies of one capability, what depends on what, depends on, what does it need, what needs it, upstream and downstream, neighbours, interfaces, integration, who is affected by a change, impact of a change, scope of a change, context diagram, profile of a capability.

## `iceberg`: Iceberg

**How much work is below the water, behind the part that is in sight?** Each piece of ice is a capability, or its parts at one depth. Above the water is what the customer sees. When the model does not say that, it is what no other capability needs. Deeper ice is more links away, and the loose block has no path to the top. Select a top piece to see its support.

- **For whom.** For the person who must explain the cost of the back office or of IT. Use it to show what is below the work that the customer sees.
- **Needs.** Links: links.
- **Better with.** Seen by the customer: `visibility`. Area of the ice: `cost`, `people` or `importance`. Journeys: a set of `journeys`.
- **How to add it.** Add links between capabilities, from the one that supplies to the one that needs it.
- **Columns of a sheet that open it.** Needs.
- **Does not show.** That the loose block has no value. Some work is for the staff or for a regulator, and a link that nobody wrote down also puts a capability there.
- **`bedrock` is better** when you ask which systems are below, not which work.
- **`transit` is better** when you ask which way a customer goes through the capabilities.
- **People say.** back office, front office, front stage, back stage, hidden work, invisible work, customer facing, what the customer sees, what does the customer see, below the surface, support functions, enabling capabilities, why is IT expensive, why does the back office cost so much, justify the budget, explain the cost of IT, hidden cost, iceberg.

## `clockwork`: Clockwork

**Where do we wait for ourselves?** Gold gears form a loop: each waits for the one before it, so none can start. Cut the link at the hand. The spring counts all that wait. Large gears have many links. A very large loop shows only short rings.

- **For whom.** For the plan of a large change, or of a restart after a failure. Use it when each team says that it waits for another team.
- **Needs.** Links: links.
- **How to add it.** Add links between capabilities. Each link goes from the capability that supplies to the one that needs it.
- **Columns of a sheet that open it.** Needs.
- **Does not show.** That the work stops today. A loop is no problem while all of it works. It is a problem when you must start again, or when you must change the parts one after the other.
- **`ascent` is better** when you have no loop, and you ask which work comes first.
- **`outage` is better** when you ask how long a failure takes when a loop is in the way.
- **People say.** loop, loops, circular dependency, circular dependencies, cycle, deadlock, waiting for each other, wait for each other, who waits for whom, each team waits for another team, chicken and egg, nobody can start, stuck, blocked, blocker, untangle, decouple, cold start, which link to cut.

## `division`: Cell division

**What must we cut or copy if one part leaves?** One part leaves in its own cell. Both cells need the capabilities in the middle. A full shape is the original, an empty shape is the copy. A thread with a bead is a link to cut. Many links make one cable, with their number.

- **For whom.** For the first talks about a sale, a carve-out or a new legal entity. Use it to compare which part is easy to take out, and which part is not.
- **Needs.** Links: links.
- **Better with.** Size: `cost` or `people`. Products that can leave: a set of `products`. Units that can leave: a set of `units`.
- **How to add it.** Add links between capabilities, from the one that supplies to the one that needs it.
- **Columns of a sheet that open it.** Needs.
- **Does not show.** The price, the contracts, the people or the time. A copy can be a new system, but it can also be a service that one side buys from the other for a year.
- **`contact` is better** when nothing leaves the company. You look for a border between two teams.
- **`zipper` is better** when you put two organisations together.
- **People say.** carve out, carve-out, divest, divestment, sell a business, sell a part of the company, spin off, demerger, separation, separate a business, split the company, stand alone, legal entity, transitional service agreement, TSA, what must we copy, what goes with it, exit a product, leave the group, outsource a unit.

## `pinball`: Pinball

**How many times does the work change hands?** The ball is the work of one journey. Each bumper is a domain or a unit, and its numbered lamps are the steps. Each line is a change of hands. In a long journey, a thick line is many changes.

- **For whom.** For the owner of a customer journey. Use it to find the journey with the most changes of hands, and ask for each change if it is necessary.
- **Needs.** Journeys: a set of `journeys` or `products`.
- **Better with.** Units: a set of `units`.
- **How to add it.** Add a set of journeys. Each journey lists its capabilities in the order of the work.
- **Columns of a sheet that open it.** Journeys.
- **Does not show.** Time. A change of hands can take a minute or a week, and the model does not know which. A change can also be necessary, for example when a second person must approve a payment.
- **`transit` is better** when you want to see all journeys together, and what they share.
- **`score` is better** when you know the times, and you ask who works at the same moment.
- **People say.** handover, handovers, handoff, hand-off, handover between teams, handovers between teams, change of hands, how many teams touch this, passed from team to team, back and forth, ping pong, too many steps, too many people involved, waste in a process, lean, process improvement, process efficiency, journey between departments, silo.

## `freight`: Goods yard

**Who needs whom, name by name?** Each locomotive is a capability. Its wagons are its dependencies, by name, in the colour of their domain. The legend tells who needs whom. A buffer stop divides two trains on one track. Select a name to find it in all trains.

- **For whom.** For the person who must know each dependency by name, before a change or a separation.
- **Needs.** Links: links.
- **How to add it.** Add links between capabilities: from the one that supplies to the one that receives.
- **Columns of a sheet that open it.** Needs.
- **Does not show.** How strong a dependency is, or how fast a failure goes through it.
- **`compass` is better** when you ask about one capability only.
- **`contact` is better** when you ask where many links cross a border.
- **`shockwave` is better** when you ask what stops, and when.
- **People say.** dependency list, all dependencies, dependencies by name, list of dependencies, dependency matrix, who depends on whom, who needs whom, needs the most others, most needed, upstream and downstream, interfaces between capabilities.
