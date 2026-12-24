// The cue sheet. Picture and music use the same times, in seconds.
export const BEAT = 0.6
export const BAR = 2.4
const bar = (n) => n * BAR
// The quick views. Four of them answer a question that the voice asks: patchwork,
// relief, bedrock and redline. `film.js` takes the next free view for one that the
// library does not have.
const montage = [
  'wordmap',
  'periodic',
  'patchwork',
  'autumn',
  'relief',
  'circuit',
  'transit',
  'constellations',
  'bedrock',
  'iceberg',
  'ladders',
  'fortress',
  'clockwork',
  'redline',
  'eyes',
]
export const spare = ['garden', 'mobile', 'contact', 'compass', 'pulse', 'loom', 'spread', 'zipper']
export const cues = {
  map: { at: 0 },
  territory: { at: bar(4) },
  iris: { at: bar(7) },
  // stop: seconds after the start of the scene until the capability stops.
  shock: { at: bar(10), stop: 1.8 },
  fog: { at: bar(15) },
  sea: { at: bar(18) },
  score: { at: bar(21), play: 1.2, week: 0.3 },
  montage: {
    at: bar(25),
    views: montage.map((view, i) => ({ view, at: (i < 5 ? i * 2 : 10 + (i - 5)) * BEAT })),
  },
  // full: seconds until all pictures are in the frame. lights: when payments shine in each one.
  wall: { at: bar(30), full: 2.1, lights: 2.4, words: 3.5 },
  end: { at: bar(33) },
}
export const LENGTH = bar(36)
