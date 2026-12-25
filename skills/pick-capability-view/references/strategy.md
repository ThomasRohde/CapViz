# Money and strategy

## `territory`: Territory map

**Where does the money go?** Land area shows the size of the measure. Each country is a domain. Thick lines are the borders of domains. Thin lines are the borders of groups. Point at a small area to see its name.

- **For whom.** For a budget meeting. Use it when all people know the total, but not where the money goes.
- **Needs.** Land area: `cost` or `people`.
- **Better with.** Colour of the land: a score such as the maturity, with `--by color=maturity`.
- **How to add it.** Add an amount, such as cost or the number of people.
- **Columns of a sheet that open it.** Cost.
- **Does not show.** What a capability gives back. A large area is not always too expensive.
- **`balance` is better** when you ask how few capabilities take most of the money.
- **`receipt` is better** when you ask what each product costs.
- **`relief` is better** when you want to know if the money stands on weak capabilities.
- **People say.** cost, money, budget, spend, IT money, IT cost, IT budget, IT spend, expensive, OPEX, CAPEX, TCO, total cost of ownership, run cost, finance, treemap, FTE, number of people, where does the money go, cost per capability, cost allocation.

## `relief`: Relief

**Where is a lot of money on weak ground?** This is the capability map with a second measure. The height of a block shows one measure, and the colour of its roof shows the other. Look for high blocks with a roof at the low end of the scale.

- **For whom.** For a portfolio review with the finance team. Use it to find the capabilities that cost much and have a low score.
- **Needs.** Height: `cost` or `people`. Roof colour: `maturity` or `risk`.
- **How to add it.** Add an amount, such as cost. Add a second measure, such as maturity.
- **Columns of a sheet that open it.** Cost, Maturity.
- **Does not show.** Why the money is there. A high block with a pale roof can be waste, or it can be the money that repairs the weak capability.
- **`autumn` is better** when you must save money, and you ask where to start the talk.
- **`territory` is better** when you need only the money. A flat map is easier to compare.
- **`map` is better** when you need to read each value. High blocks can hide a part of the map.
- **People say.** expensive and weak, cost and quality, cost and maturity, value for money, bad investment, poor performance, perform badly, waste of money, low return, ROI, two measures, TIME model, tolerate, invest, migrate, eliminate, portfolio review, IT money, 3D.

## `mobile`: Mobile

**Does the money follow the strategy?** Each shape is a group. Its area shows the money. Each beam hangs from its strategic centre. If the money agrees with the strategy, the beam is level. The low side gets more money than its importance.

- **For whom.** For a strategy meeting with the budget on the table. Use it to see which domain gets more, or less, than its part of the importance.
- **Needs.** Load: `cost` or `people`. Importance: `importance` or `advantage`.
- **How to add it.** Add an amount, such as cost. Add the strategic importance.
- **Columns of a sheet that open it.** Cost, Importance.
- **Does not show.** The importance of a domain without its size. The view adds the scores, so a domain with more capabilities gets more importance.
- **`balance` is better** when you ask where most of the money is, without the strategy.
- **`relief` is better** when you ask about weak capabilities, not about the strategy.
- **People say.** strategic alignment, does the budget match the strategy, budget and strategy, budget, money, invest in the right things, investment mix, balance, too much money, overspend, underinvested, fund, allocate resources, portfolio balance.

## `sealevel`: Sea level

**What still sets us apart when the market catches up?** Height shows our lead. The sea is what all others can do. Raise the sea. The islands that stay above the water still make a difference. Islands that are close together are from the same group.

- **For whom.** For a strategy workshop. Raise the sea together, and ask what the company still does better than the market.
- **Needs.** Height: `advantage` or `maturity`.
- **How to add it.** Add your lead over the market for each capability.
- **Columns of a sheet that open it.** Lead.
- **Does not show.** A measurement. The lead is a judgement, so agree first how you score it, and who does it.
- **`fortress` is better** when you ask only about the important capabilities, and where a competitor can overtake you.
- **`iris` is better** when you compare with your own target, not with the market.
- **People say.** competitor, competition, competitive advantage, differentiation, differentiator, market, unique, what makes us different, better than others, core and commodity, commodity, benchmark with the market, outsource, outsourcing, buy or build, standard software, Wardley map, innovation.

## `receipt`: Receipt

**What does each product cost, line by line?** Each receipt is a product, and each line is a capability with its cost. When more than one product uses a capability, each one pays an equal part. The long strip has the capabilities that no product uses.

- **For whom.** For finance and the product managers in one meeting. Use it to see what each product uses, and how much of the cost belongs to no product.
- **Needs.** Cost: `cost` or `people`. Products: a set of `products` or `journeys`.
- **How to add it.** Add the yearly cost of each capability. Add a set of products with the capabilities that each one uses.
- **Columns of a sheet that open it.** Cost, Products.
- **Does not show.** The true cost of a product. The view divides a shared cost in equal parts, because the model does not say how much each product uses. Show it to finance before you use a total.
- **`territory` is better** when you ask where all the money goes, without the products.
- **`periodic` is better** when you ask what a product is made of, not what it costs.
- **People say.** product cost, cost per product, cost of a product, what does a product cost, cost allocation, allocate cost to products, product profitability, profitability, margin, cost to serve, activity-based costing, chargeback, showback, overhead, shared cost, unit cost, TBM, who pays for this, invoice, bill.

## `fortress`: Fortress

**Where can a rival break in?** Each wall section is a capability. A thick wall is a large lead or a high maturity. A large store behind it means high importance. An arrow marks a breach: important work behind a wall thinner than the dashed line.

- **For whom.** For a strategy workshop about competitors. Use it to find the important capabilities where your lead is small.
- **Needs.** Thickness of the wall: `advantage` or `maturity`. What the wall protects: `importance`.
- **How to add it.** Add your lead over the market for each capability, or its maturity. Add the importance of each capability.
- **Columns of a sheet that open it.** Lead, Importance.
- **Does not show.** What a competitor plans. The lead is a judgement, so agree first how you score it. A thin wall is not a mistake when you want only to be as good as the market there.
- **`sealevel` is better** when you ask what is left of your lead when the whole market gets better.
- **`orchard` is better** when you know the weak places, and you ask which one to improve first.
- **People say.** competitor, rival, threat, new entrant, fintech, disruption, attack from a competitor, defend, defend our position, moat, where are we weak against competitors, lose customers to a competitor, strategic risk, exposed, vulnerable, five forces, SWOT.

## `orchard`: Orchard

**Which improvement gives the most for the least effort?** Each fruit is a capability below its target. A large fruit gives more value: importance times gap. A high fruit needs more effort: gap times yearly cost. Pick the large fruit that the ladder reaches.

- **For whom.** For the meeting that makes a long list of improvements short. Use it to choose the first few, and to show why the others wait.
- **Needs.** Now: `maturity`. Target: `target`.
- **Better with.** Value of one step: `importance`. Effort of one step: `cost` or `people`.
- **How to add it.** Add the maturity of each capability. Add the target for the maturity of each capability.
- **Columns of a sheet that open it.** Maturity, Target.
- **Does not show.** The real price of an improvement. The view takes the yearly cost as a sign of the effort, so ask the people who will do the work.
- **`ascent` is better** when some improvements must wait for others, and you ask about the order.
- **`iris` is better** when you want to see all gaps before you choose.
- **People say.** quick win, quick wins, low-hanging fruit, value and effort, impact and effort, effort matrix, most value, best value for money, business case, benefit, cost and benefit, ROI, return on investment, where to invest first, what to improve first, prioritise, priorities, prioritisation, backlog, WSJF, easy improvements.

## `autumn`: Autumn

**What can we let go, and what does it save?** Each leaf is a capability, and its area is its cost. A leaf holds better when it is important, ahead of the market or needed by others. These count equally. The wind takes the weakest leaves. Talk about those first.

- **For whom.** For a meeting about savings. Use it in the place of one equal cut for all, and talk first about the work that matters least.
- **Needs.** Area of a leaf: `cost` or `people`. Importance: `importance` or `advantage`.
- **Better with.** Lead over the market: `advantage`. Links: links.
- **How to add it.** Add the yearly cost of each capability. Add how important each capability is, for example from 1 to 5.
- **Columns of a sheet that open it.** Cost.
- **Does not show.** What you save. Some of these capabilities are a duty by law, such as tax reporting. And work that stops in one place can start in another.
- **`balance` is better** when you ask first where most of the money is.
- **`division` is better** when you do not stop the work. You sell it, or you move it out of the company.
- **People say.** cut costs, cost cutting, cost reduction, cost saving, save money, savings, stop doing, what can we stop, what can we let go, what to cut, budget cut, efficiency programme, reduce the budget, less important work, non-core, outsource, divest, simplify, zero-based budget, lean.

## `balance`: Balance

**How few capabilities take half of the money?** Each weight is a capability, and its area is its money. Small ones can share a weight with the name of their domain. The left pan has the largest ones, and the right pan has all the others. The lower pan has more money.

- **For whom.** For the first meeting about a budget. Use it to agree which capabilities need a close look, and which ones hardly change the total.
- **Needs.** Weight: `cost` or `people`.
- **How to add it.** Add a cost or a number of people for each capability.
- **Columns of a sheet that open it.** Cost.
- **Does not show.** If the money is well spent. The most expensive capability can also be the one that earns the most.
- **`territory` is better** when you want to see the cost of each domain and each group.
- **`autumn` is better** when you must save money, and you ask where to start the talk.
- **People say.** 80/20, Pareto, Pareto analysis, ABC analysis, half of the money, half of the budget, largest costs, biggest costs, most expensive, top ten costs, cost drivers, concentration, spend analysis, long tail, few capabilities, where to look first, budget, IT spend.

## `chains`: Weakest link

**Which goal breaks first, and at which capability?** A load is a goal, and its links are the capabilities that it needs. The strength of a link is its maturity divided by its target. A goal is as strong as its weakest link. The list starts with the repair that helps most goals.

- **For whom.** For a strategy review. Use it to show which goal is not safe, and which one capability is the reason.
- **Needs.** Loads: a set of `goals`, `products`, `journeys` or `programmes`. Thickness of the steel: `maturity`.
- **Better with.** Full thickness: `target`. Order of equal links: `importance`.
- **How to add it.** Add a set of goals, and give each goal the capabilities that it needs. Add a maturity for each capability, for example from 1 to 5.
- **Columns of a sheet that open it.** Goals, Maturity, Target.
- **Does not show.** The chance that a goal succeeds. A strong chain can still fail for a reason that is not in the model.
- **`fortress` is better** when you ask where a competitor can attack you.
- **`iris` is better** when you ask about all gaps, not about the ones that stop a goal.
- **`shockwave` is better** when you ask what stops when one capability fails today.
- **People say.** strategic goals, strategic objectives, objective, OKR, goals at risk, strategy to capability, strategy execution, which capabilities support the strategy, weakest link, bottleneck, what stops us, what holds back the strategy, critical path to the goal, balanced scorecard.
