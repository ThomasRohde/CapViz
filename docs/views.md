# The 49 views

Each view answers one question. A view gets its data through channels. CapViz connects a channel to the attribute, the set or the list that fits. To make a different choice, use `encode`, for example `{ encode: { size: "people" } }`.

You do not know which one to take? [An AI assistant can ask you](recipes.md#let-an-ai-assistant-choose-the-view-with-you), and choose it with you.

The pictures show an invented bank. This page comes from the code: run `node tools/guide.mjs`.

## What we do and who does it

### Capability map

**Where does each capability live?** Each box is a capability. Boxes sit in a group, and groups sit in a domain. The reading order is the order of the model. Colour can show any measure. Signs show the pain points, risks and projects of a capability.

![Capability map](images/map.webp)

Id: `map`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `color` | Colour | a value for each capability with the role `maturity`, `risk`, `importance` | no |
| `list` | Second line | a set | no |

- Parameter `shows`: Colour shows.
- Parameter `marks`: Marks.

### Deep map

**Where is each capability, down to the last level?** The full model on one sheet. Zoom in, and each box shows what is inside. A box keeps its place, so you always know where you are. The colour of a box is the value of all that is in it.

![Deep map](images/deep.webp)

Id: `deep`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `color` | Colour | a value for each capability with the role `maturity`, `risk`, `importance` | no |

### Word map

**Can I read the full model in one minute?** This map has no boxes. A large and heavy word has a high importance, or a high value of the measure that you choose. Orange words with a dot have a large gap to the target. All words are text, so you can search them and copy them.

![Word map](images/wordmap.webp)

Id: `wordmap`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `size` | Size of the word | a value for each capability with the role `importance`, `advantage`, `cost`, `risk` | no |
| `now` | Now | a value for each capability with the role `maturity` | no |
| `target` | Target | a value for each capability with the role `target` | no |

### Periodic table

**What is each product made of?** Each capability is an element with a short symbol. Each column is a group. A product is a compound of elements. An element that is in many products is a good candidate to share.

![Periodic table](images/periodic.webp)

Id: `periodic`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `products` | Products | a set with the role `products`, `journeys`, `units`, `programmes` | no |

- Parameter `product`: Products.

### Patchwork

**Who does this work, and how many times?** Each patch is a capability. Each colour is an owner that does the work. A plain patch has one owner. A patch with many triangles has many owners.

![Patchwork](images/patchwork.webp)

Id: `patchwork`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `units` | Units | a set with the role `units`, `systems`, `products` | yes |

### Constellations

**Which capabilities belong together, whatever the organisation chart says?** Each star is a capability, coloured by domain. Lines join capabilities that need each other or share journeys, products, programmes or systems. The star in a ring has the strongest ties and names its constellation. The bar shows the domains.

![Constellations](images/constellations.webp)

Id: `constellations`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links | `links` | yes |
| `size` | Size of a star | a value for each capability with the role `importance` | no |
| `journeys` | Journeys | a set with the role `journeys` | no |
| `products` | Products | a set with the role `products` | no |
| `programmes` | Programmes | a set with the role `programmes` | no |
| `systems` | Systems | a set with the role `systems` | no |

- Parameter `groups`: Size of the constellations.

### Spectrum

**Who does the same work?** Each dark strip is one item, such as a unit or a system. A bright line shows each capability that it has. Strips with many equal lines stand together. The white frame and the brackets show how much they share.

![Spectrum](images/spectrum.webp)

Id: `spectrum`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `set` | Strips | a set with the role `units`, `products`, `systems`, `journeys`, `programmes` | yes |

- Parameter `strips`: Compare.

### Tenants

**Which systems do this work, and where do too many do the same?** Each house is a capability, and each floor is a system. Systems in one yellow window do the same work. A deeper yellow means more systems. A shutter marks a system that must leave. Select a floor to see its houses.

![Tenants](images/tenants.webp)

Id: `tenants`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `systems` | Systems | a set with the role `systems` | yes |
| `importance` | Importance | a value for each capability with the role `importance` | no |

- Parameter `system`: System.

### Jugglers

**Who carries too much, and what has nobody?** Each juggler is an owner, and each ball is a capability. The height is the load, and the wire shows the mean. A large ball has a high cost. A solid ball is far below its target. Nobody owns the balls on the floor.

![Jugglers](images/jugglers.webp)

Id: `jugglers`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `units` | Owners | a set with the role `units`, `systems`, `products` | yes |
| `size` | Size of a ball | a value for each capability with the role `cost`, `people`, `importance` | no |
| `maturity` | Maturity and target | values on one scale with the role `maturity`, `target` | yes |

- Parameter `load`: Load.
- Parameter `order`: Order.
- Parameter `owner`: Organisation units.

## How good we are

### Iris

**How far is each capability from its target?** The full model in one circle. Each spoke is one capability. Solid colour shows the value now. Pale colour shows the gap. The line at the end is the target.

![Iris](images/iris.webp)

Id: `iris`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `now` | Now | a value for each capability with the role `maturity`, `risk` | yes |
| `target` | Target | a value for each capability with the role `target` | yes |
| `weight` | Importance | a value for each capability with the role `importance` | no |

### Behind the mean

**What does the heat map hide?** Each dot is a capability, and the short vertical line is the mean of its group. A bold name shows a group where the mean hides a wide spread. In a large model, a dot is a mean too, and a pale band goes from the lowest to the highest value inside.

![Behind the mean](images/spread.webp)

Id: `spread`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `value` | Value | a value for each capability with the role `maturity`, `risk`, `importance`, `advantage` | yes |

### Garden

**What holds each group back?** Each flower is a group. Each petal is one aspect. A long petal is strong. The white petal is the weakest aspect. A high stem shows a high mean.

![Garden](images/garden.webp)

Id: `garden`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `aspects` | Aspects | values on one scale with the role `aspect` | yes |

### Fog

**How much of this map can we trust?** A heat map hides old data. The number is the value at the last assessment. Fog covers a capability that nobody assessed for a long time. Move the time to see the map without new assessments.

![Fog](images/fog.webp)

Id: `fog`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `value` | Value | a value for each capability with the role `maturity`, `risk`, `importance` | yes |
| `assessed` | Last assessment | a value for each capability with the role `assessed` | yes |

- Parameter `months`: Months without new assessments, from 0 to 24 months.
- Parameter `good`: A value stays good for, from 3 to 36 months.

### Snakes and ladders

**What can pull us down, and what lifts us up?** The weakest capability is first. A snake goes from a strong capability down to a weak one that it needs. Thick snakes are worse. A ladder goes up to where the programmes bring a capability. Without any programme, it goes up to the target.

![Snakes and ladders](images/ladders.webp)

Id: `ladders`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `level` | Place on the board | a value for each capability with the role `maturity` | yes |
| `links` | Snakes | `links` | yes |
| `target` | Top of the ladder | a value for each capability with the role `target` | no |
| `weight` | Importance | a value for each capability with the role `importance` | no |
| `programmes` | Programmes | a set with the role `programmes` | no |

- Parameter `show`: Show.

### Circuit board

**Where can AI help, and are we ready for it?** Each chip is a capability, and its bar shows the work that AI can do. Bright chips can start now. The green lines go to the best places to start. An open switch shows that a capability is not ready.

![Circuit board](images/circuit.webp)

Id: `circuit`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `automation` | Work that AI can do | a value for each capability with the role `automation` | yes |
| `ready` | Readiness | a value for each capability with the role `maturity`, `aspect` | yes |
| `weight` | Importance | a value for each capability with the role `importance` | no |

- Parameter `border`: Ready from, from 1 to 5.

### Stadium

**Which few of all our capabilities need us first?** Each seat is a capability. Need is importance times the gap to the target, or the measure that you choose. The highest need sits next to the field, and the field shows the first names. Empty seats have no data.

![Stadium](images/stadium.webp)

Id: `stadium`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `value` | Value now | a value for each capability with the role `maturity`, `risk` | yes |
| `target` | Target | a value for each capability with the role `target` | no |
| `importance` | Importance | a value for each capability with the role `importance` | no |
| `cost` | Cost | a value for each capability with the role `cost`, `people` | no |
| `assessed` | Last assessment | a value for each capability with the role `assessed` | no |

- Parameter `show`: The first seats have.
- Parameter `names`: Names on the field, from 5 to 20.

### Jigsaw

**What does the model not know yet?** The pieces below a name are the capabilities inside it, or its facts when nothing is inside. A hole has something missing. It is a question, not always a fault. Select a tray to see one kind of fact.

![Jigsaw](images/jigsaw.webp)

Id: `jigsaw`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `units` | Owner | a set with the role `units` | no |
| `maturity` | Maturity | a value for each capability with the role `maturity` | no |
| `target` | Target | a value for each capability with the role `target` | no |
| `importance` | Importance | a value for each capability with the role `importance` | no |
| `cost` | Cost | a value for each capability with the role `cost` | no |
| `assessed` | Last assessment | a value for each capability with the role `assessed` | no |
| `systems` | Systems | a set with the role `systems` | no |
| `links` | Links | `links` | no |

- Parameter `fact`: Kind of fact.

## Money and strategy

### Territory map

**Where does the money go?** Land area shows the size of the measure. Each country is a domain. Thick lines are the borders of domains. Thin lines are the borders of groups. Point at a small area to see its name.

![Territory map](images/territory.webp)

Id: `territory`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `size` | Land area | a value for each capability with the role `cost`, `people` | yes |
| `color` | Colour of the land | a value for each capability | no |

### Relief

**Where is a lot of money on weak ground?** This is the capability map with a second measure. The height of a block shows one measure, and the colour of its roof shows the other. Look for high blocks with a roof at the low end of the scale.

![Relief](images/relief.webp)

Id: `relief`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `height` | Height | a value for each capability with the role `cost`, `people` | yes |
| `color` | Roof colour | a value for each capability with the role `maturity`, `risk` | yes |

### Mobile

**Does the money follow the strategy?** Each shape is a group. Its area shows the money. Each beam hangs from its strategic centre. If the money agrees with the strategy, the beam is level. The low side gets more money than its importance.

![Mobile](images/mobile.webp)

Id: `mobile`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `size` | Load | a value for each capability with the role `cost`, `people` | yes |
| `weight` | Importance | a value for each capability with the role `importance`, `advantage` | yes |

### Sea level

**What still sets us apart when the market catches up?** Height shows our lead. The sea is what all others can do. Raise the sea. The islands that stay above the water still make a difference. Islands that are close together are from the same group.

![Sea level](images/sealevel.webp)

Id: `sealevel`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `value` | Height | a value for each capability with the role `advantage`, `maturity` | yes |

- Parameter `level`: Level of the market, from 0 to 100 points.

### Receipt

**What does each product cost, line by line?** Each receipt is a product, and each line is a capability with its cost. When more than one product uses a capability, each one pays an equal part. The long strip has the capabilities that no product uses.

![Receipt](images/receipt.webp)

Id: `receipt`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `cost` | Cost | a value for each capability with the role `cost`, `people` | yes |
| `products` | Products | a set with the role `products`, `journeys` | yes |

### Fortress

**Where can a rival break in?** Each wall section is a capability. A thick wall is a large lead or a high maturity. A large store behind it means high importance. An arrow marks a breach: important work behind a wall thinner than the dashed line.

![Fortress](images/fortress.webp)

Id: `fortress`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `wall` | Thickness of the wall | a value for each capability with the role `advantage`, `maturity` | yes |
| `importance` | What the wall protects | a value for each capability with the role `importance` | yes |

- Parameter `limit`: A wall is too thin below, from 0 to 100 points.

### Orchard

**Which improvement gives the most for the least effort?** Each fruit is a capability below its target. A large fruit gives more value: importance times gap. A high fruit needs more effort: gap times yearly cost. Pick the large fruit that the ladder reaches.

![Orchard](images/orchard.webp)

Id: `orchard`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `now` | Now | a value for each capability with the role `maturity` | yes |
| `target` | Target | a value for each capability with the role `target` | yes |
| `importance` | Value of one step | a value for each capability with the role `importance` | no |
| `cost` | Effort of one step | a value for each capability with the role `cost`, `people` | no |

- Parameter `reach`: The ladder reaches this part of the fruit, from 10 to 100 %.

### Autumn

**What can we let go, and what does it save?** Each leaf is a capability, and its area is its cost. A leaf holds better when it is important, ahead of the market or needed by others. These count equally. The wind takes the weakest leaves. Talk about those first.

![Autumn](images/autumn.webp)

Id: `autumn`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `size` | Area of a leaf | a value for each capability with the role `cost`, `people` | yes |
| `importance` | Importance | a value for each capability with the role `importance`, `advantage` | yes |
| `advantage` | Lead over the market | a value for each capability with the role `advantage` | no |
| `links` | Links | `links` | no |

- Parameter `wind`: Wind, from 0 to 42.

### Balance

**How few capabilities take half of the money?** Each weight is a capability, and its area is its money. Small ones can share a weight with the name of their domain. The left pan has the largest ones, and the right pan has all the others. The lower pan has more money.

![Balance](images/balance.webp)

Id: `balance`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `size` | Weight | a value for each capability with the role `cost`, `people` | yes |

- Parameter `left`: Capabilities on the left, from 1 to 87.

### Weakest link

**Which goal breaks first, and at which capability?** A load is a goal, and its links are the capabilities that it needs. The strength of a link is its maturity divided by its target. A goal is as strong as its weakest link. The list starts with the repair that helps most goals.

![Weakest link](images/chains.webp)

Id: `chains`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `goals` | Loads | a set with the role `goals`, `products`, `journeys`, `programmes` | yes |
| `maturity` | Thickness of the steel | a value for each capability with the role `maturity` | yes |
| `target` | Full thickness | a value for each capability with the role `target` | no |
| `importance` | Order of equal links | a value for each capability with the role `importance` | no |

- Parameter `loads`: Loads.
- Parameter `repairs`: Repairs that are done, from 0 to 5.

## What depends on what

### Transit map

**How does value flow through the capabilities?** Each line is a journey. Each station is a capability. A large station with a number is on that many journeys, so a fault there can touch them all. A yellow station is weak.

![Transit map](images/transit.webp)

Id: `transit`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `journeys` | Journeys | a set with the role `journeys`, `products` | yes |
| `value` | Weak stations | a value for each capability with the role `maturity` | no |

- Parameter `journey`: Journey.

### Contact map

**Where are the natural seams in the organisation?** Read down from two capabilities. The colour of the cell where they meet shows how strong the link is. Coloured triangles are the domains. The top line shows the link traffic across each cut. A low point is a natural seam.

![Contact map](images/contact.webp)

Id: `contact`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links | `links` | yes |

### Shock wave

**If this capability stops, who feels it, and how soon?** The capability in the centre stops. The distance from it is time. Each name is on the ring where it first feels the failure. The full part of its dot feels it there. Select a name to make it stop.

![Shock wave](images/shockwave.webp)

Id: `shockwave`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links with a delay | `links` | yes |

- Parameter `capability`: Capability that stops.
- Parameter `hours`: Time after the failure, from 0 to 168 hours.

### Outage

**What happens, hour by hour, when this stops?** A bar is the time that a capability is down. The line before it is its buffer, from the supplier that stopped it. The strong colour begins where the tolerance ends. An empty bar is a restart. Select a name to make it stop.

![Outage](images/outage.webp)

Id: `outage`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links with a delay | `links` | yes |
| `limit` | Impact tolerance | a value for each capability with the role `tolerance` | no |
| `restart` | Restart time | a value for each capability with the role `restart` | no |
| `weight` | Importance | a value for each capability with the role `importance` | no |
| `systems` | Systems | a set with the role `systems`, `suppliers` | no |

- Parameter `system`: What stops.
- Parameter `capability`: Capability that stops.
- Parameter `hours`: Time until the repair, from 1 to 48 hours.
- Parameter `help`: Help for a loop.
- Parameter `start`: Time of day when it stops.
- Parameter `now`: Hour that you look at, from 0 to 36 hours.

### Bedrock

**What does each capability stand on?** The groups stand on the surface. The rock below is the technology that carries them. A wide layer carries many groups. Read down to find a weak layer. A cracked layer is at the end of its support. Many sound layers can be one block.

![Bedrock](images/bedrock.webp)

Id: `bedrock`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `systems` | Technology | a set with the role `systems` | yes |

### Compass

**What is around this one capability?** One capability is at the centre. North shows the products that use it. South shows the technology below it. West shows what it needs. East shows what needs it. Select a neighbour to go there.

![Compass](images/compass.webp)

Id: `compass`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links | `links` | yes |
| `north` | Products | a set with the role `products`, `journeys` | no |
| `south` | Technology | a set with the role `systems` | no |

- Parameter `capability`: Capability.

### Iceberg

**How much work is below what the customer sees?** Each piece of ice is a capability, or its parts at one depth. Above the water is what the customer sees. When the model does not say that, it is what no other capability needs. Deeper ice is more links away, and the loose block has no path to the top. Select a top piece to see its support.

![Iceberg](images/iceberg.webp)

Id: `iceberg`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links | `links` | yes |
| `seen` | Seen by the customer | a value for each capability with the role `visibility` | no |
| `size` | Area of the ice | a value for each capability with the role `cost`, `people`, `importance` | no |
| `journeys` | Journeys | a set with the role `journeys` | no |

- Parameter `top`: Show the work that supports.

### Clockwork

**Where do we wait for ourselves?** Gold gears form a loop: each waits for the one before it, so none can start. Cut the link at the hand. The spring counts all that wait. Large gears have many links. A very large loop shows only short rings.

![Clockwork](images/clockwork.webp)

Id: `clockwork`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links | `links` | yes |

- Parameter `cuts`: Links that we cut, from 0 to 4.

### Cell division

**What must we cut or copy if one part leaves?** One part leaves in its own cell. Both cells need the capabilities in the middle. A full shape is the original, an empty shape is the copy. A thread with a bead is a link to cut. Many links make one cable, with their number.

![Cell division](images/division.webp)

Id: `division`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links | `links` | yes |
| `size` | Size | a value for each capability with the role `cost`, `people` | no |
| `products` | Products that can leave | a set with the role `products` | no |
| `units` | Units that can leave | a set with the role `units` | no |

- Parameter `part`: Part that leaves.

### Pinball

**How many times does the work change hands?** The ball is the work of one journey. Each bumper is a domain or a unit, and its numbered lamps are the steps. Each line is a change of hands. In a long journey, a thick line is many changes.

![Pinball](images/pinball.webp)

Id: `pinball`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `journeys` | Journeys | a set with the role `journeys`, `products` | yes |
| `units` | Units | a set with the role `units` | no |

- Parameter `journey`: Journey.
- Parameter `by`: Bumpers.

### Goods yard

**Who needs whom, name by name?** Each locomotive is a capability. Its wagons are its dependencies, by name, in the colour of their domain. The legend tells who needs whom. A buffer stop divides two trains on one track. Select a name to find it in all trains.

![Goods yard](images/freight.webp)

Id: `freight`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links | `links` | yes |

- Parameter `direction`: Wagons.
- Parameter `capability`: Wagon in full colour.
- Parameter `order`: Trains.

## Time and change

### Pulse

**When is each capability busy?** Each line shows the load on one group. Orange shows a load above the limit. The light columns show the times when no group is above the limit. Use these times for large changes.

![Pulse](images/pulse.webp)

Id: `pulse`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `load` | Load | a value for each capability with the role `load` | yes |

### Score

**Who plays, and when, in one journey?** This is a music score. Each staff is a domain. Each note is a capability at work. A short thick bar is a rest. A yellow column is a chord, where many domains must play together.

![Score](images/score.webp)

Id: `score`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `journeys` | Journey with times | a set with the role `journeys`, `programmes` | yes |

- Parameter `journey`: Journey.

### Loom

**Where do our change programmes collide?** Vertical threads are capability groups. Horizontal threads are programmes. Where a programme goes over a group, it changes that group. It goes under the groups that it does not change. A red knot shows a collision: many programmes at the same time.

![Loom](images/loom.webp)

Id: `loom`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `programmes` | Programmes | a set with the role `programmes` | yes |

### Redline

**What changed in the model?** Two versions of the model in one drawing. Boxes without a change are quiet. Colours and signs show what is new, gone, renamed or moved, also inside a box. A purple line marks a new value, such as a cost or an owner.

![Redline](images/redline.webp)

Id: `redline`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `baseline` | Earlier version | `baseline` | yes |

### Zipper

**What do we keep when two organisations become one?** Each pair of teeth is one group. The length of a bar shows the value in each organisation. The decision is made where the zipper is closed. In a group with different decisions, the strong part of a bar is the share of that side.

![Zipper](images/zipper.webp)

Id: `zipper`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `ours` | Ours | a value for each capability with the role `maturity` | yes |
| `theirs` | Theirs | a value for each capability with the role `partner` | yes |
| `decision` | Decision | a value for each capability with the role `decision` | no |

### Eyes in the dark

**Which gaps does nobody work on?** Each fire is a programme. The owls round it are the capabilities that it changes. The eyes in the dark are gaps without a programme. Large eyes show a large gap in an important capability.

![Eyes in the dark](images/eyes.webp)

Id: `eyes`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `programmes` | Fires | a set with the role `programmes` | yes |
| `maturity` | Maturity | a value for each capability with the role `maturity` | yes |
| `target` | Target | a value for each capability with the role `target` | yes |
| `importance` | Importance | a value for each capability with the role `importance` | no |

- Parameter `month`: Time of the plan, from 0 to 21.

### Forecast

**Where does trouble come in the next months?** Each place is a group or a capability. Its pressure falls with a high load, with many programmes, and with a low maturity. A thick line goes round each storm. Blue triangles point at a place that gets much worse next.

![Forecast](images/forecast.webp)

Id: `forecast`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `load` | Load | a value for each capability with the role `load` | yes |
| `programmes` | Programmes | a set with the role `programmes` | no |
| `maturity` | Maturity | a value for each capability with the role `maturity` | no |

- Parameter `month`: Month of the forecast, from 1 to 12.

### Arrivals

**When does each capability reach its target?** Each line is a capability. It arrives at its target when the last programme that changes it ends. The gate is its domain. The orange lines have no flight, because no programme changes them.

![Arrivals](images/arrivals.webp)

Id: `arrivals`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `value` | From | a value for each capability with the role `maturity` | yes |
| `target` | To | a value for each capability with the role `target` | yes |
| `programmes` | Flights | a set with the role `programmes` | yes |
| `importance` | Importance | a value for each capability with the role `importance` | no |
| `links` | Links | `links` | no |

- Parameter `gate`: Gate.
- Parameter `order`: Order.
- Parameter `part`: Part of the list, from 1 to 6.

### Round table

**Who must be in the room for this change?** Each person at the table owns capabilities in the programme, and a wide place has many cards. Each person outside the glass is a group: its cards need something that changes, but they are not in the programme.

![Round table](images/table.webp)

Id: `table`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `programmes` | Programmes | a set with the role `programmes` | yes |
| `units` | Units | a set with the role `units` | no |
| `links` | Links | `links` | no |
| `importance` | Importance | a value for each capability with the role `importance` | no |

- Parameter `programme`: Programme.

### Ascent

**What must we improve first?** Each tent is a capability below its target. It waits for its suppliers, so it stands above them. Start at the lowest camp. The red route is the longest chain. Select a tent to see its own.

![Ascent](images/ascent.webp)

Id: `ascent`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `maturity` | Maturity | a value for each capability with the role `maturity` | yes |
| `target` | Target | a value for each capability with the role `target` | yes |
| `links` | Links | `links` | yes |
| `importance` | Size of a tent | a value for each capability with the role `importance` | no |

- Parameter `gap`: Smallest gap that counts, from 0.5 to 2.5.
- Parameter `capability`: Route through.

### Regatta

**How do we get from today to the target, step by step?** Each boat is a capability. Its bow is at the maturity now, and its flag is the target. A buoy is the end of a project. We assume that the projects share a gap equally and close it day by day. Limp sails and dashed lines have no project.

![Regatta](images/regatta.webp)

Id: `regatta`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `maturity` | Maturity | a value for each capability with the role `maturity` | yes |
| `target` | Target | a value for each capability with the role `target` | yes |
| `programmes` | Projects | a set with the role `programmes` | no |
| `baseline` | Earlier version | `baseline` | no |
| `importance` | Importance | a value for each capability with the role `importance` | no |

- Parameter `month`: Time, from 0 to 21.
- Parameter `project`: Project.
