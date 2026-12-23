// The cue sheet. Picture and music use the same times, in seconds.
export const BEAT = 0.6
export const BAR = 2.4
const bar = (n) => n * BAR
const montage = [
  'wordmap',
  'periodic',
  'patchwork',
  'garden',
  'relief',
  'mobile',
  'transit',
  'contact',
  'bedrock',
  'compass',
  'pulse',
  'loom',
  'spread',
  'redline',
  'zipper',
]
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
  wall: { at: bar(30) },
  end: { at: bar(33) },
}
export const LENGTH = bar(36)
