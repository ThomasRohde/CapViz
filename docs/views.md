# The 24 views

Each view answers one question. A view gets its data through channels. CapViz connects a channel to the attribute, the set or the list that fits. To make a different choice, use `encode`, for example `{ encode: { size: "people" } }`.

The pictures show an invented bank. This page comes from the code: run `node tools/guide.mjs`.

## What we do and who does it

### Capability map

**Where does each capability live?** Each box is a capability. Boxes sit in a group, and groups sit in a domain. The reading order is the order of the model. Colour can show any measure.

![Capability map](images/map.webp)

Id: `map`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `color` | Colour | a value for each capability with the role `maturity`, `risk`, `importance` | no |

### Deep map

**Where is each capability, down to the last level?** The full model on one sheet. Zoom in, and each box shows what is inside. A box keeps its place, so you always know where you are. The colour of a box is the value of all that is in it.

![Deep map](images/deep.webp)

Id: `deep`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `color` | Colour | a value for each capability with the role `maturity`, `risk`, `importance` | no |

### Word map

**Can I read the full model in one minute?** This map has no boxes. Large and heavy words are important to the strategy. Orange words with a dot have a large gap to the target. All words are text, so you can search them and copy them.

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

**Who does this work, and how many times?** Each patch is a capability. Each colour is a unit that does the work. A plain patch has one owner. A patch with many triangles shows the same work in many units.

![Patchwork](images/patchwork.webp)

Id: `patchwork`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `units` | Units | a set with the role `units`, `systems`, `products` | yes |

## How good we are

### Iris

**How far is each capability from its target?** The full model in one circle. Each spoke is one capability. Solid colour shows the value now. Pale colour shows the gap. The dark edge is the target.

![Iris](images/iris.webp)

Id: `iris`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `now` | Now | a value for each capability with the role `maturity`, `risk` | yes |
| `target` | Target | a value for each capability with the role `target` | yes |
| `weight` | Importance | a value for each capability with the role `importance` | no |

### Behind the mean

**What does the heat map hide?** A heat map shows one mean for each group. This view shows each capability as a dot. The short vertical line is the mean. A bold name shows a group where the mean hides a wide spread.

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

## Money and strategy

### Territory map

**Where does the money go?** Land area shows the size of the measure. Each country is a domain. Black lines are the borders of domains. White lines are the borders of groups. Point at a small area to see its name.

![Territory map](images/territory.webp)

Id: `territory`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `size` | Land area | a value for each capability with the role `cost`, `people`, `importance` | yes |

### Relief

**Where is a lot of money on weak ground?** This is the capability map with a second measure. The height of a block shows one measure and the colour of its roof shows the other. Look for high blocks with pale roofs. In each group, high blocks are at the back.

![Relief](images/relief.webp)

Id: `relief`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `height` | Height | a value for each capability with the role `cost`, `people`, `importance` | yes |
| `color` | Roof colour | a value for each capability with the role `maturity`, `risk`, `importance` | yes |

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
| `value` | Height | a value for each capability with the role `advantage`, `maturity`, `importance` | yes |

- Parameter `level`: Level of the market, from 0 to 100 points.

## What depends on what

### Transit map

**How does value flow through the capabilities?** Each line is a journey. Each station is a capability. A large station is on two journeys or more, so a fault there stops them all. A yellow station is weak.

![Transit map](images/transit.webp)

Id: `transit`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `journeys` | Journeys | a set with the role `journeys`, `products` | yes |
| `value` | Weak stations | a value for each capability with the role `maturity` | no |

- Parameter `journey`: Journey.

### Contact map

**Where are the natural seams in the organisation?** Read down from two capabilities. A dark cell where they meet shows a strong link. Coloured triangles are the domains. The top line shows the link traffic across each cut. A low point is a natural seam.

![Contact map](images/contact.webp)

Id: `contact`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links | `links` | yes |

### Shock wave

**If this capability stops, who feels it, and how soon?** The capability that stops is at the centre. The distance from the centre is time. Each name is on the ring where it feels the failure. Select a name to make it stop.

![Shock wave](images/shockwave.webp)

Id: `shockwave`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `links` | Links with a delay | `links` | yes |

- Parameter `capability`: Capability that stops.
- Parameter `hours`: Time after the failure, from 0 to 168 hours.

### Outage

**What happens, hour by hour, when this stops?** Time goes from left to right. A bar is the time that a capability is down. The line before a bar is its buffer. It starts at the supplier that stopped it. The strong colour begins where the tolerance ends. An empty bar is a restart. Select a name to make it stop, or play the hours.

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
- Parameter `now`: Hour that you look at, from 0 to 36 hours.

### Bedrock

**What does each capability stand on?** The groups stand on the surface. The rock below is the technology that carries them. A wide layer carries many groups. Read down to find a weak layer. A cracked layer is at the end of its support.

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

## Time and change

### Pulse

**When is each capability busy?** Each line shows the load on one group. Orange shows a load above the limit. The light columns show the times when no group is above the limit. Use these times for large changes.

![Pulse](images/pulse.webp)

Id: `pulse`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `load` | Load | a value for each capability with the role `load` | yes |

### Score

**Who plays, and when, in one journey?** This is a music score. Each staff is a domain. Each note is a capability at work. A black bar is a rest. A yellow column is a chord, where many domains must play together.

![Score](images/score.webp)

Id: `score`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `journeys` | Journey with times | a set with the role `journeys`, `programmes` | yes |

- Parameter `journey`: Journey.

### Loom

**Where do our change programmes collide?** Vertical threads are capability groups. Horizontal threads are programmes. Where a programme goes over a group, it changes that group. It goes under the groups that it does not change. A red knot shows three or more programmes at the same time.

![Loom](images/loom.webp)

Id: `loom`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `programmes` | Programmes | a set with the role `programmes` | yes |

### Redline

**What changed in the model?** Two versions of the model in one drawing. Capabilities without a change are quiet. Changes are loud. Each change has a place on the map, so reviewers can discuss it there.

![Redline](images/redline.webp)

Id: `redline`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `baseline` | Earlier version | `baseline` | yes |

### Zipper

**What do we keep when two organisations become one?** Each pair of teeth is one group. The length of a bar shows the value in each organisation. Below the slider, the decision is made and the zipper is closed. Above the slider, the groups are still open.

![Zipper](images/zipper.webp)

Id: `zipper`

| Channel | Shows | Data | Necessary |
|---|---|---|---|
| `ours` | Ours | a value for each capability with the role `maturity` | yes |
| `theirs` | Theirs | a value for each capability with the role `partner` | yes |
| `decision` | Decision | a value for each capability with the role `decision` | no |
