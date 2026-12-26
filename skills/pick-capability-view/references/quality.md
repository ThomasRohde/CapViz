# How good we are

## `iris`: Iris

**How far is each capability from its target?** The full model in one circle. Each spoke is one capability. Solid colour shows the value now. Pale colour shows the gap. The line at the end is the target.

- **For whom.** For a maturity review. Use it to agree which gaps to discuss first, when all people see all gaps.
- **Needs.** Now: `maturity` or `risk`. Target: `target`.
- **Better with.** Importance: `importance`.
- **How to add it.** Add a measure of the present state, such as maturity. Add the target for each capability, on the same scale.
- **Columns of a sheet that open it.** Maturity, Target.
- **Does not show.** The cost, the time or the risk of the work. The largest gap is not always the first one to close.
- **`orchard` is better** when you must choose a few gaps, and you ask what gives the most for the least effort.
- **`ascent` is better** when some gaps must wait for others, and you ask about the order.
- **`spread` is better** when you have no target for each capability.
- **People say.** gap analysis, maturity gap, maturity assessment, target, goal, ambition, as-is and to-be, current state and target state, CMMI, radar chart, spider chart, weak capabilities, behind plan.

## `spread`: Behind the mean

**What does the heat map hide?** Each dot is a capability, and the short vertical line is the mean of its group. A bold name shows a group where the mean hides a wide spread. In a large model, a dot is a mean too, and a pale band goes from the lowest to the highest value inside.

- **For whom.** For a person who must defend a heat map. Look here before you show one colour for a group to management.
- **Needs.** Value: `maturity`, `risk`, `importance` or `advantage`.
- **How to add it.** Add a number to the capabilities.
- **Columns of a sheet that open it.** Maturity.
- **Does not show.** Which capability matters more. Each one counts the same in the mean.
- **`iris` is better** when you also have a target, and you want to see the gap.
- **`map` is better** when you need the full map, with one colour for each box.
- **People say.** average, mean, what the average hides, hidden weak capability, weak capabilities, weakest, worst, outlier, range of scores, lowest and highest score, distribution, variation, statistics, dot plot, misleading heat map, compare scores in a group.

## `garden`: Garden

**What holds each group back?** Each flower is a group. Each petal is one aspect. A long petal is strong. The white petal is the weakest aspect. A high stem shows a high mean.

- **For whom.** For a team that gave more than one score to each capability. Use it to choose what to improve first.
- **Needs.** Aspects: three values or more on one scale, with the role `aspect`.
- **How to add it.** Add three measures or more on the same scale, such as people, process and data. Give them the role "aspect".
- **Columns of a sheet that open it.** Skills, Process, Data.
- **Does not show.** The cause. The weakest aspect is a good place to ask questions, and each petal is a mean that can hide one weak capability.
- **`iris` is better** when you have one score for each capability, and a target.
- **`spread` is better** when you want to see each capability, not only the groups.
- **People say.** people, process and technology, skills, training, governance, data and tools, dimensions of maturity, aspects, assessment with many scores, root cause, why is it weak, what holds us back, weakest, weak capabilities, strengths and weaknesses, SWOT, culture.

## `fog`: Fog

**How much of this map can we trust?** A heat map hides old data. The number is the value at the last assessment. Fog covers a capability that nobody assessed for a long time. Move the time to see the map without new assessments.

- **For whom.** For the owner of the model. Use it before a decision, to see which scores are too old to trust.
- **Needs.** Value: `maturity`, `risk` or `importance`. Last assessment: `assessed`.
- **How to add it.** Add a measure that people assess, such as maturity. Add the date of the last assessment, or its age in months.
- **Columns of a sheet that open it.** Maturity, Assessed.
- **Does not show.** If a score is right. A new score can be wrong, and an old score can still be right.
- **`map` is better** when all your scores have the same age. Then the fog tells you nothing.
- **`pulse` is better** when you ask when the capabilities are busy, not when you assessed them.
- **People say.** old scores, scores are too old, out of date, outdated, up to date, stale data, last review, when was it assessed, age of the data, data quality, is the data good, can I trust the numbers, confidence, evidence, audit, review date, who must assess again.

## `ladders`: Snakes and ladders

**What can pull us down, and what lifts us up?** The weakest capability is first. A snake goes from a strong capability down to a weak one that it needs. Thick snakes are worse. A ladder goes up to where the programmes bring a capability. Without any programme, it goes up to the target.

- **For whom.** For a review of the maturity and the change plan together. Use it to ask if a programme works on the weak capability below each strong one.
- **Needs.** Place on the board: `maturity`. Snakes: links.
- **Better with.** Top of the ladder: `target`. Importance: `importance`. Programmes: a set of `programmes`.
- **How to add it.** Add the maturity of each capability. Add links between capabilities. A link goes from the capability that supplies to the one that needs it.
- **Columns of a sheet that open it.** Maturity, Needs.
- **Does not show.** All risks. You see only the worst snakes and the longest ladders. A link tells that one capability needs the other, not how much.
- **`ascent` is better** when you ask in which order to do the work.
- **`iris` is better** when you want to see all gaps, not only the largest ones.
- **People say.** weak foundation, strong capability on a weak one, depends on a weak capability, weakest link, weak link, weak supplier, maturity and dependencies, hidden risk, risk of a dependency, what pulls us down, what drags us down, undermines, improvement plan, which programme improves this, does a programme lift it, snake, ladder.

## `circuit`: Circuit board

**Where can AI help, and are we ready for it?** Each chip is a capability, and its bar shows the work that AI can do. Bright chips can start now. The green lines go to the best places to start. An open switch shows that a capability is not ready.

- **For whom.** For the first meeting about AI with the people who own the work. Use it to choose a few places to start, and to explain why others must wait.
- **Needs.** Work that AI can do: `automation`. Readiness: `maturity` or `aspect`.
- **Better with.** Importance: `importance`.
- **How to add it.** Add the part of the work that AI can do, from 0 to 100, for each capability. Add the maturity of each capability, or the quality of its data.
- **Columns of a sheet that open it.** Automation, Maturity.
- **Does not show.** What AI costs, what it saves, or if the law permits it. The percentages are estimates, so write down who made them.
- **`orchard` is better** when you compare all improvements, with AI or without it.
- **`garden` is better** when you ask what makes a group weak: people, process or data.
- **People say.** AI, artificial intelligence, automation, automate, generative AI, GenAI, machine learning, agents, robot, RPA, AI use cases, AI strategy, AI readiness, ready for AI, where to start with AI, digital transformation, which jobs can a machine do.

## `stadium`: Stadium

**Which few of all our capabilities need us first?** Each seat is a capability. Need is importance times the gap to the target, or the measure that you choose. The highest need sits next to the field, and the field shows the first names. Empty seats have no data.

- **For whom.** For a manager with a very long list and time for ten names. Use it to agree on the few capabilities that come first.
- **Needs.** Value now: `maturity` or `risk`.
- **Better with.** Target: `target`. Importance: `importance`. Cost: `cost` or `people`. Last assessment: `assessed`.
- **How to add it.** Add a value for each capability, such as its maturity.
- **Columns of a sheet that open it.** Maturity.
- **Does not show.** Which work gives the most for its cost. A capability can need you first, and still be expensive to improve.
- **`orchard` is better** when you ask what gives the most for the least effort.
- **`iris` is better** when you want to see all gaps side by side, not a ranking.
- **`territory` is better** when you ask where the money is, for all capabilities.
- **People say.** ranking, rank, top 10, top ten, top 20, short list, priority list, prioritise, most important first, hot spots, where to look first, need attention, critical few, worst first.

## `jigsaw`: Jigsaw

**What does the model not know yet?** The pieces below a name are the capabilities inside it, or its facts when nothing is inside. A hole has something missing. It is a question, not always a fault. Select a tray to see one kind of fact.

- **For whom.** For the owner of the model. Use it before a review, to know who must still give you an answer.
- **Needs.** Only names.
- **Better with.** Owner: a set of `units`. Maturity: `maturity`. Target: `target`. Importance: `importance`. Cost: `cost`. Last assessment: `assessed`. Systems: a set of `systems`. Links: links.
- **Columns of a sheet that open it.** Maturity, Target, Cost, Units.
- **Does not show.** If a value is correct. It finds an empty cell, but not a wrong number.
- **`fog` is better** when the scores are there, and you ask if they are too old.
- **`spread` is better** when the scores are there, and you ask what a mean hides.
- **`jugglers` is better** when you ask only about owners.
- **People say.** missing data, missing values, missing information, empty cells, data quality, completeness, complete, incomplete, holes in the data, blank, not assessed, without a score, what do we not know, model quality.
