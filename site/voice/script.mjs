// Everything that the voice says on the site, in the film and in Atlas.
// One line is one recording. `build.mjs` joins the lines of a part, and the
// captions come from the same text, so the words and the voice always agree.
//
// Two rules for the words:
// - No line says how many views there are, because that number changes.
// - Only the story and the film have numbers, and `facts` tells where each one
//   comes from. A test compares them with the model.

// The narrator answers. The others are people in a meeting, and they ask.
export const cast = {
  narrator: { name: 'Narrator' },
  colleague: { name: 'New colleague' },
  finance: { name: 'Finance' },
  operations: { name: 'Operations' },
  risk: { name: 'Risk' },
  strategy: { name: 'Strategy' },
  planner: { name: 'Planning' },
  customer: { name: 'Customer' },
}

// view: [who asks, the answer]. The question is the question of the view in the library.
export const views = {
  map: [
    'colleague',
    'Each box is one capability. Boxes sit in a group, and groups sit in a domain. Every capability has one place, and it stays there. So when you point at a box, everybody talks about the same thing.',
  ],
  wordmap: [
    'colleague',
    'Yes. There are no boxes here, only words. Large, heavy words are important to the strategy. An orange word with a dot is far from its target. So look for the words that are large and orange. Start there.',
  ],
  periodic: [
    'strategy',
    'Each capability is an element, and a product is a compound. Choose a product to see its elements. An element that is in many products is a good one to share. Build it once, and build it well.',
  ],
  patchwork: [
    'finance',
    'Each patch is a capability, and each colour is a unit that does the work. A plain patch has one owner. A patch with many triangles is the same work, in many units. Ask them why.',
  ],
  iris: [
    'operations',
    'This is the full model in one circle. Each spoke is one capability. Solid colour is today, and the dark edge is the target. The pale part between them is the work that remains.',
  ],
  spread: [
    'risk',
    'It hides the differences. Here, each dot is one capability, and the short line is the mean of its group. A bold name is a warning. In that group the dots are far apart, and the mean does not tell you.',
  ],
  garden: [
    'operations',
    'Each flower is a group, and each petal is one aspect of its work. A long petal is strong. The white petal is the weakest one. You do not need a new garden. Take care of the white petal first.',
  ],
  fog: [
    'risk',
    'A number looks certain, even when it is old. Here, fog covers each capability that nobody assessed for a long time. Move the time forward, and see what you lose when nobody looks again.',
  ],
  territory: [
    'finance',
    'Here, land is money. Each country is a domain, and a large area is a large cost. Look for a name that you do not know, on a lot of land. That is a good place to ask the next question.',
  ],
  relief: [
    'finance',
    'A high block costs a lot. A pale roof is weak. A high block can be fine, and a pale roof can be fine. But a high block with a pale roof is a lot of money on weak ground.',
  ],
  mobile: [
    'strategy',
    'Each shape is a group, and its area is its money. Each beam hangs from its strategic centre. If the money and the strategy agree, the beam is level. The low side gets more money than its importance.',
  ],
  sealevel: [
    'strategy',
    'The height of the land is your lead. The sea is what everybody can do. Raise the sea, and see the land go under. The islands that stay are the reasons to choose you.',
  ],
  transit: [
    'operations',
    'Customers do not see your capabilities. They travel through them. Each line is a journey, and each station is a capability. A yellow station is weak. If it is also a large station, more than one journey stops there.',
  ],
  contact: [
    'planner',
    'Find two capabilities, and read down to the cell where they meet. A dark cell is a strong link. The line at the top shows the traffic across each cut. Where that line is low, you can divide the work with little pain.',
  ],
  shockwave: [
    'risk',
    'The capability that stops is at the centre, and distance is time. The names near the centre feel it first. The names at the edge feel it later. Select a different name, and make that one stop.',
  ],
  bedrock: [
    'risk',
    'The groups stand on the surface. The rock below is the technology that carries them. A wide layer carries many groups. A cracked layer is at the end of its support. Read down, and see what you stand on.',
  ],
  compass: [
    'colleague',
    'One capability is at the centre. In the west is what it needs. In the east is what needs it. Products are in the north, and technology is in the south. Select a neighbour to go there.',
  ],
  pulse: [
    'planner',
    'Each line is the load on one group. Orange is above the limit. Now look for the light columns. At those times, no group is above the limit. Put your large change there.',
  ],
  score: [
    'operations',
    'This is a music score for one journey. Each staff is a domain, and each note is a capability at work. A yellow column is a chord, where many domains must play together. Practise that part.',
  ],
  loom: [
    'planner',
    'The vertical threads are your groups. The horizontal threads are your programmes. A programme goes over each group that it changes. A red knot is three programmes or more, in one group, at the same time. Move one of them.',
  ],
  redline: [
    'colleague',
    'Here are two versions in one drawing. Capabilities without a change are quiet. The changes are loud. And each change has its place on the map, so everybody can see what you talk about.',
  ],
  zipper: [
    'strategy',
    'Each pair of teeth is one group, ours and theirs. A long bar is a high value. Below the slider, the decisions are made, and the zipper is closed. Above it, each group waits for an answer.',
  ],
  deep: [
    'colleague',
    'On one sheet. Zoom in, and a box opens and shows what is inside. Each box keeps its place, so you cannot get lost. The colour of a box is the value of all that is in it. Start wide, and go down where a colour surprises you.',
  ],
  outage: [
    'risk',
    'Each bar is the time that a capability is down. The strong colour begins where its tolerance ends. The dashed line is the repair. Now look at the bars that go on after it. A repair is not the end of an outage.',
  ],
  iceberg: [
    'operations',
    'The customer sees only the ice above the water. The rest carries it. Deeper ice is more steps away from the customer, and the loose block has no path to the customer. Select a piece at the top, and see what holds it up.',
  ],
  constellations: [
    'strategy',
    'Each star is a capability, and its colour is its domain. A line joins two stars with a strong tie. A constellation with many colours is a team that the organisation chart does not show. Look for those first.',
  ],
  clockwork: [
    'operations',
    'The gold gears make a loop. Each one waits for the one before it, so none of them can start. The hand shows the link to cut. Cut it, and see how much of the clock can start again.',
  ],
  division: [
    'planner',
    'One part leaves, in a cell of its own. In the middle are the capabilities that both cells need. Each of them needs a copy, and each thread with a bead is a link to cut. Then choose a different part, and compare.',
  ],
  pinball: [
    'customer',
    'The ball is the work of one journey. Each bumper is a part of the organisation, and each line is a change of hands. At each change, somebody waits, and somebody can drop the ball. Look for the lines that go back.',
  ],
  ladders: [
    'risk',
    'A snake goes from a strong capability down to a weak one that it needs. A ladder goes up to a target. A thick snake is a large risk. So before you climb, look where the snakes end, and make those capabilities stronger.',
  ],
  spectrum: [
    'finance',
    'Each strip is one unit, or one system. Each bright line is a capability that it has. Strips with the same lines do the same work. The white frame shows the ones with the most in common. Ask them what they can share.',
  ],
  receipt: [
    'finance',
    'Each product has its own receipt, and each line is a capability with its cost. When products share a capability, they share the cost. Then look at the long receipt. No product uses those capabilities, but somebody must pay for them too.',
  ],
  fortress: [
    'strategy',
    'Each piece of the wall is a capability, and a thick piece is strong. Behind it is a store, and a large store is important. An arrow shows important work behind a thin wall. That is where a rival comes in.',
  ],
  orchard: [
    'planner',
    'Each fruit is a capability that can improve. A large fruit gives more value. A high fruit needs more effort. So do not start at the top of the tree. Pick the large fruit that the ladder reaches, and come back for the rest.',
  ],
  autumn: [
    'finance',
    'Each leaf is a capability, and a large leaf costs more. A leaf holds well when it is important, ahead of the market, or needed by others. The wind takes the weak ones. A leaf on the ground is not a decision. It is a good question.',
  ],
  balance: [
    'finance',
    'The largest costs are in the left pan, and all the others are in the right pan. See how few weights it takes to balance them. If you want to change the total, talk about the left pan first.',
  ],
  circuit: [
    'strategy',
    'Each chip is a capability, and its bar is the work that AI can do. A bright chip can start now. An open switch means that the capability is not ready. AI makes weak work faster, not better. So improve those first.',
  ],
  eyes: [
    'risk',
    'Each fire is a programme, and the owls round it are the capabilities that it changes. Now look into the dark. Each pair of eyes there is a gap that nobody works on. Large eyes are large gaps in important work. Give them a fire.',
  ],
  forecast: [
    'planner',
    'Each place is a group. A high load, many programmes and a low maturity make the pressure fall. Low pressure brings a storm. The blue triangles point at the groups that get much worse next. Move the month, and put your large change in the sun.',
  ],
  arrivals: [
    'operations',
    'Each line is a capability, and its flight is a programme. It arrives at its target when the last programme that changes it ends. Some must wait for a different capability. And the orange ones have no flight, because nobody works on them.',
  ],
  table: [
    'colleague',
    'The people at the table own the capabilities that change. A wide place has many of them. Now look through the glass. Each group outside needs something that changes, but it is not in the plan. Open the door before you start.',
  ],
  ascent: [
    'strategy',
    'Each tent is a capability below its target. It stands above the ones that it needs, so the lowest camp goes first. The red route is the longest chain. Start at its lowest tent. Nobody starts at the top of a mountain.',
  ],
}

// The scroll story as a talk. `hold` is how far a long chapter has moved when
// the line starts: 0 is the start of the chapter, and 1 is its end. `still` keeps
// the page there until the next line, because the line tells the number on the screen.
export const story = [
  {
    step: 'hero',
    lines: [
      ['narrator', 'This is a bank. It is not a real one, so we can be honest about it.'],
      ['narrator', 'Keep your eye on the boxes. The same ones stay with you to the end.'],
    ],
  },
  {
    step: 'map',
    lines: [
      ['colleague', 'What does this bank do?'],
      [
        'narrator',
        'Eighty-seven things. Each box is one capability, and each colour is a domain. Most companies have a map like this one. They put it on a wall, and nobody looks at it again.',
        { facts: { 'Eighty-seven': 'capabilities' } },
      ],
      ['narrator', 'So let us ask it a question.'],
    ],
  },
  {
    step: 'territory',
    lines: [
      ['finance', 'Where does the money go?'],
      [
        'narrator',
        'Now the boxes become land, and land is money. The largest country is technology and data. It takes one hundred and seven million euros, of three hundred and eighty-eight.',
        {
          facts: { 'one hundred and seven': 'techSpend', 'three hundred and eighty-eight': 'spend' },
        },
      ],
      ['narrator', 'On the first map, you could not see that.'],
    ],
  },
  {
    step: 'iris',
    lines: [
      ['operations', 'How far is each capability from its target?'],
      [
        'narrator',
        'Put them in a circle. Solid colour is today, and the dark edge is the target. The mean is two point eight. The target is four.',
        { facts: { 'two point eight': 'now', four: 'target' } },
      ],
      ['narrator', 'The pale part is the work that remains.'],
    ],
  },
  {
    step: 'shockwave',
    lines: [
      ['risk', 'Payment processing stops. Who feels it?', { hold: 0 }],
      [
        'narrator',
        'After one hour, one capability.',
        { hold: 0.06, still: true, facts: { 'one capability': 'shock:1' } },
      ],
      ['narrator', 'After one day, twelve.', { hold: 0.56, still: true, facts: { twelve: 'shock:24' } }],
      ['narrator', 'After one week, thirty.', { hold: 0.9, still: true, facts: { thirty: 'shock:168' } }],
      ['narrator', 'A failure does not stay where it starts. It goes where the links go.', { hold: 1 }],
    ],
  },
  {
    step: 'fog',
    lines: [
      ['risk', 'How much of this map can we trust?', { hold: 0 }],
      [
        'narrator',
        'Every score has an age. Today, sixty-eight of them are still good.',
        { hold: 0, still: true, facts: { 'sixty-eight': 'fog:0' } },
      ],
      ['narrator', 'If nobody looks again, the fog comes in.', { hold: 0.12 }],
      ['narrator', 'After one year, there is no score that you can trust.', { hold: 0.9 }],
    ],
  },
  {
    step: 'sealevel',
    lines: [
      ['strategy', 'What still sets us apart?', { hold: 0 }],
      ['narrator', 'Height is the lead over the market. The sea is what every bank can do.', { hold: 0 }],
      ['narrator', 'Then the others catch up, and the water rises.', { hold: 0.15 }],
      ['narrator', 'These few islands are the reasons to choose this bank.', { hold: 0.9 }],
      ['narrator', 'One model, and nobody drew a new map. Now ask your own question.', { hold: 1 }],
    ],
  },
]

// The tour of Atlas. The words are the words on the screen (app/tour.ts).
export const tour = {
  map: 'Start with one page. Every capability has one place, and everybody knows where it is.',
  territory: 'The same capabilities, with the money. The land area is the cost.',
  mobile: 'Does the money follow the strategy? A beam that is not level says no.',
  iceberg:
    'The customer sees only the tip. The rest of the work is below the water, and the tip stands on it.',
  iris: 'Now the state. Each spoke shows how far a capability is from its target.',
  garden: 'What holds a group back? Look for the white petal.',
  fog: 'But is the data new? Move the time, and the fog comes in.',
  circuit: 'Where can AI start now? The green chips are ready. The orange ones must improve first.',
  transit: 'Customers do not see capabilities. They travel through them.',
  shockwave: 'If one capability stops, the failure moves out like a wave.',
  outage: 'And this is each hour of it. The strong colour begins where the business can wait no longer.',
  bedrock: 'Below each group there is technology. The cracks show the end of support.',
  pulse: 'Each group has a rhythm. The light columns are the times for a large change.',
  loom: 'This is where the change programmes meet. A red knot is a collision.',
  redline: 'And this is what changed since the last version.',
  end: 'One model made all of these. Yours can do the same.',
}

// The film. `at` is the second when the line starts, and `end` is the last
// moment when it can stop. The pictures and the music use site/film/cues.js.
export const film = [
  [0.4, 1.9, 'narrator', 'This is a bank.'],
  [
    1.9,
    5.8,
    'narrator',
    'Eighty-seven capabilities. Each one has its place.',
    { facts: { 'Eighty-seven': 'capabilities' } },
  ],
  [5.9, 7.6, 'narrator', 'Now ask it a question.'],
  [9.8, 11.5, 'finance', 'Where does the money go?'],
  [
    11.5,
    16.6,
    'narrator',
    'Here, land is money. Technology and data takes more than a quarter.',
    { facts: { 'more than a quarter': 'techShare' } },
  ],
  [17, 18.9, 'operations', 'How far are we from the target?'],
  [18.9, 23.9, 'narrator', 'Each spoke is one capability. The pale part is the work that remains.'],
  // The floor drops at 25.8, so this line must be silent by then.
  [23.9, 25.8, 'narrator', 'Then, payments stop.'],
  [27.7, 29.2, 'risk', 'Who feels it?'],
  [30.6, 33.4, 'narrator', 'After one day, twelve capabilities.', { facts: { twelve: 'shock:24' } }],
  [33.8, 35.8, 'narrator', 'After one week, thirty.', { facts: { thirty: 'shock:168' } }],
  [36.4, 38.2, 'risk', 'Which scores can we trust?'],
  [38.3, 43.3, 'narrator', 'An old score is a guess. When nobody looks again, the fog comes in.'],
  [43.4, 45.5, 'strategy', 'What still sets us apart?'],
  [45.5, 50.3, 'narrator', 'The market catches up, and the water rises. Only a few islands stay.'],
  [50.7, 52.4, 'customer', 'I want to buy a home.'],
  // After this line the music plays alone, because the picture is the music.
  [52.8, 55.1, 'narrator', 'And the whole bank starts to play.'],
  [62.3, 63.5, 'colleague', 'Who does the work?'],
  [64.7, 66.7, 'finance', 'What is on weak ground?'],
  [67.7, 69, 'operations', 'What do we stand on?'],
  [70.7, 71.9, 'planner', 'What changed?'],
  [75.5, 78.8, 'narrator', 'One model. An answer for each of them.'],
  [80.6, 84.6, 'narrator', 'CapViz. See what your business can do.'],
]
