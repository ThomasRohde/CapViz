# Time and change

## `pulse`: Pulse

**When is each capability busy?** Each line shows the load on one group. Orange shows a load above the limit. The light columns show the times when no group is above the limit. Use these times for large changes.

- **For whom.** For release and change planning. Use it to choose the weeks for a large change.
- **Needs.** Load: `load`.
- **How to add it.** Add a list of numbers to each group or capability, such as the load for each week. Give the measure a limit.
- **In a sheet.** One cell cannot hold this data. Use JSON.
- **Does not show.** The load of one person, the holidays, or the weeks when no change is permitted.
- **`forecast` is better** when you want the load together with the change programmes.
- **`loom` is better** when you ask which programmes meet, not which weeks are busy.
- **People say.** capacity, capacity planning, enough people, workload, load, busy, peak, high season, seasonal, calendar, best time to go live, go-live date, release window, release planning, change freeze, when can we change, bottleneck, resource planning, overloaded, too much work, week by week.

## `score`: Score

**Who plays, and when, in one journey?** This is a music score. Each staff is a domain. Each note is a capability at work. A short thick bar is a rest. A yellow column is a chord, where many domains must play together.

- **For whom.** For the owner of one customer journey. Use it to find the moment when many domains are at work.
- **Needs.** Journey with times: a set of `journeys` or `programmes`.
- **How to add it.** Add a journey, and give each step a start and an end.
- **In a sheet.** One cell cannot hold this data. Use JSON.
- **Does not show.** If the domains need each other. Ask what goes from one to the other.
- **`pinball` is better** when you count the changes of hands, and you do not know the times.
- **`transit` is better** when you have more than one journey, and you ask what they share.
- **People say.** customer journey over time, one journey, timeline of a process, timeline, lead time, cycle time, waiting time, how long does it take, steps, at the same time, coordination, service blueprint, swimlane, Gantt chart, bottleneck, who works when.

## `loom`: Loom

**Where do our change programmes collide?** Vertical threads are capability groups. Horizontal threads are programmes. Where a programme goes over a group, it changes that group. It goes under the groups that it does not change. A red knot shows a collision: many programmes at the same time.

- **For whom.** For the portfolio board. Use it before you approve the next programme, to see who already works in the same groups.
- **Needs.** Programmes: a set of `programmes`.
- **How to add it.** Add a set of change programmes with the role "programmes". Give each one a start, an end and the capabilities that it changes.
- **Columns of a sheet that open it.** Projects.
- **Does not show.** A proven conflict. The programmes can change different capabilities of one group, so a knot is a reason to talk.
- **`table` is better** when you ask who must be in the room for one programme.
- **`eyes` is better** when you ask which gaps have no programme.
- **`pulse` is better** when you ask when the daily work is at its highest.
- **People say.** what do we change, what are we changing, roadmap, programme, project, projects overlap, project portfolio, portfolio board, PMO, initiatives, epics, transformation, too many projects, projects in the same area, conflict between projects, collision, change fatigue, who else changes this, quarterly plan, PI planning.

## `redline`: Redline

**What changed in the model?** Two versions of the model in one drawing. Boxes without a change are quiet. Colours and signs show what is new, gone, renamed or moved, also inside a box. A purple line marks a new value, such as a cost or an owner.

- **For whom.** For the review of a new model version. Use it so that reviewers discuss the changes, not the full map.
- **Needs.** Earlier version: an earlier version of the model.
- **How to add it.** Add the earlier version of the model as its baseline. Keep the ids the same.
- **In a sheet.** One cell cannot hold this data. Use JSON.
- **Does not show.** Why something changed, or if the change is good. It compares only the two versions.
- **`zipper` is better** when you compare two organisations, not two versions of one model.
- **`loom` is better** when you ask which programmes change the business.
- **People say.** compare two versions, version, what changed, difference, diff, before and after, since last year, last quarter, new capabilities, removed capabilities, renamed, review of the model, change log, approve the model, model governance.

## `zipper`: Zipper

**What do we keep when two organisations become one?** Each pair of teeth is one group. The length of a bar shows the value in each organisation. The decision is made where the zipper is closed. In a group with different decisions, the strong part of a bar is the share of that side.

- **For whom.** For the integration team after a merger. Use it each week to see which decisions are made, and which ones are still open.
- **Needs.** Ours: `maturity`. Theirs: `partner`.
- **Better with.** Decision: `decision`.
- **How to add it.** Add your own value, such as maturity. Add the value of the other organisation, with the role "partner".
- **Columns of a sheet that open it.** Maturity, Partner.
- **Does not show.** The cost, the contracts or the people. A higher score is not the only reason to keep one side.
- **`division` is better** when one part leaves the company. Nothing comes in.
- **`redline` is better** when you compare two versions of the same model.
- **People say.** merger, acquisition, M&A, two companies, two organisations, post-merger integration, integration of two companies, due diligence, keep ours or theirs, which one do we keep, compare with a partner, takeover, joint venture, combine two banks, day one.

## `eyes`: Eyes in the dark

**Which gaps does nobody work on?** Each fire is a programme. The owls round it are the capabilities that it changes. The eyes in the dark are gaps without a programme. Large eyes show a large gap in an important capability.

- **For whom.** For the portfolio board. Use it before you approve more work, to see the gaps that are in no plan.
- **Needs.** Fires: a set of `programmes`. Maturity: `maturity`. Target: `target`.
- **Better with.** Importance: `importance`.
- **How to add it.** Add a set of change programmes with the role "programmes". Give each one a start, an end and the capabilities that it changes. Add a maturity for each capability. Add a target for each capability, on the same scale as the maturity.
- **Columns of a sheet that open it.** Maturity, Target, Projects.
- **Does not show.** If a programme closes the gap. An owl at a fire has a programme, and it can still be far from its target at the end.
- **`arrivals` is better** when you ask when each gap closes.
- **`loom` is better** when you ask where too many programmes work, not where there is none.
- **People say.** what do we not change, nobody works on, gap without a project, gaps without a programme, not in the plan, in no plan, missing from the roadmap, blind spot, blind spots, uncovered, coverage of the portfolio, forgotten, neglected, overlooked, unfunded, strategy without a project, project without a gap, project portfolio, portfolio board, do the projects close the gaps.

## `forecast`: Forecast

**Where does trouble come in the next months?** Each place is a group or a capability. Its pressure falls with a high load, with many programmes, and with a low maturity. A thick line goes round each storm. Blue triangles point at a place that gets much worse next.

- **For whom.** For capacity and release planning. Use it each month, to see which group gets much daily work and much change at the same time.
- **Needs.** Load: `load`.
- **Better with.** Programmes: a set of `programmes`. Maturity: `maturity`.
- **How to add it.** Add a list of numbers to each group or capability, such as the load for each week. Give the measure a limit.
- **In a sheet.** One cell cannot hold this data. Use JSON.
- **Does not show.** A probability. The pressure is a simple sum: 1100, minus the load in percent, minus 5 for each programme, minus up to 10 for a low maturity. The place of a group on the map has no meaning.
- **`pulse` is better** when you ask only about the load, and you want the exact weeks.
- **`loom` is better** when you ask which programmes meet, not how busy the people are.
- **People say.** forecast, next months, next month, early warning, trouble ahead, where does it go wrong next, too much change, too much work and change, change saturation, change fatigue, burnout, overload, overloaded, capacity, capacity and change, stretched teams, peak, busy months, resource planning, postpone a project.

## `arrivals`: Arrivals

**When does each capability reach its target?** Each line is a capability. It arrives at its target when the last programme that changes it ends. The gate is its domain. The orange lines have no flight, because no programme changes them.

- **For whom.** For a steering group that asks when the plan gives a result. Use it to see the date of each capability, and the gaps that have no date.
- **Needs.** From: `maturity`. To: `target`. Flights: a set of `programmes`.
- **Better with.** Importance: `importance`. Links: links.
- **How to add it.** Add the maturity of each capability. Add the target maturity. Add a set of change programmes. Give each one an end and the capabilities that it changes.
- **Columns of a sheet that open it.** Maturity, Target, Projects.
- **Does not show.** If the programme reaches the target. The board believes your plan. When a programme moves its end, the arrival moves too.
- **`eyes` is better** when you ask only which gaps are in no programme.
- **`ascent` is better** when you have no plan yet, and you ask what must come first.
- **People say.** when is it ready, when are we ready, when do we reach the target, when does it reach its target, delivery date, due date, end date, deadline, milestone, milestones, timeline of the roadmap, roadmap by capability, progress, on time, delay, late, benefits realisation, what does the plan give us, steering group.

## `table`: Round table

**Who must be in the room for this change?** Each person at the table owns capabilities in the programme, and a wide place has many cards. Each person outside the glass is a group: its cards need something that changes, but they are not in the programme.

- **For whom.** For the manager of a new programme. Use it before the first meeting, to see who must have a place at the table, and who must know about it.
- **Needs.** Programmes: a set of `programmes`.
- **Better with.** Units: a set of `units`. Links: links. Importance: `importance`.
- **How to add it.** Add a set of change programmes. Each one lists the capabilities that it changes.
- **Columns of a sheet that open it.** Projects.
- **Does not show.** How large the change is for each person. The view follows the links only one step, so a group that is two links away is not in the picture.
- **`loom` is better** when you ask about all programmes at the same time.
- **`compass` is better** when you change one capability, not a full programme.
- **People say.** stakeholder, stakeholders, stakeholder map, who must be in the room, who to invite, who must I invite, who must I talk to, who must approve, invite, meeting, steering committee, project team, kick-off, start a programme, impact of a programme, who is affected by a programme, who is affected by a change, change impact, change management, communication plan.

## `ascent`: Ascent

**What must we improve first?** Each tent is a capability below its target. It waits for its suppliers, so it stands above them. Start at the lowest camp. The red route is the longest chain. Select a tent to see its own.

- **For whom.** For the person who makes a plan for some years from a list of gaps. Use it to see what can start now, and what must wait.
- **Needs.** Maturity: `maturity`. Target: `target`. Links: links.
- **Better with.** Size of a tent: `importance`.
- **How to add it.** Add how good each capability is now, for example from 1 to 5. Add how good each capability must be, on the same scale as the maturity. Add links from each capability to the ones that need it.
- **Columns of a sheet that open it.** Maturity, Target, Needs.
- **Does not show.** Time or money. A camp is a step in the order, not a month. In your company, two steps of one chain can often go on together.
- **`orchard` is better** when you are free to choose the order, and you ask what gives the most.
- **`clockwork` is better** when capabilities wait for each other in a loop, and no order works.
- **People say.** what comes first, what to improve first, what to do first, what must we improve first, where to start, what can start now, order of the work, sequence, sequencing, prerequisite, prerequisites, foundation, critical path, longest chain, transformation plan, transformation roadmap, transition architecture, long-term plan, plan for some years, step by step.

## `regatta`: Regatta

**How do we get from today to the target, step by step?** Each boat is a capability. Its bow is at the maturity now, and its flag is the target. A buoy is the end of a project. We assume that the projects share a gap equally and close it day by day. Limp sails and dashed lines have no project.

- **For whom.** For the owner of a roadmap. Use it to ask if the projects are sufficient to reach the target, and when.
- **Needs.** Maturity: `maturity`. Target: `target`.
- **Better with.** Projects: a set of `programmes`. Earlier version: an earlier version of the model. Importance: `importance`.
- **How to add it.** Add the maturity of each capability. Add a target for each capability, on the same scale as the maturity.
- **Columns of a sheet that open it.** Maturity, Target.
- **Does not show.** A forecast. The model does not know how much a project improves a capability, so each project of a capability closes an equal part of its gap.
- **`arrivals` is better** when you ask on which date each capability is ready.
- **`ascent` is better** when you ask what must come before what.
- **`loom` is better** when you ask which area gets too much change at the same time.
- **People say.** progress, transition states, transition architecture, plateau, state in 2027, state in 2028, from as-is to to-be, step by step, gap without a project, no project, are the projects sufficient, maturity over time, improvement plan, transformation progress.
