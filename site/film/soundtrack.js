// The music of the film. The picture and the sound read one cue sheet, so a
// box that lands and the note that you hear are the same capability.
import { Orchestra, Part, perform } from '../js/orchestra.js'
import { BAR, BEAT, cues } from './cues.js'

// Four chords, as semitones from C. The harmony follows the story.
const F = [5, 9, 12, 16, 19]
const Dm = [2, 5, 9, 12, 16]
const Bb = [10, 14, 17, 21, 24]
const Gm = [7, 10, 14, 17, 21]
const C = [0, 5, 7, 10, 14]
const plan = [
  [0, F],
  [2, Bb],
  [4, Dm],
  [5, Bb],
  [6, F],
  [7, Gm],
  [8, Bb],
  [9, C],
  [10, Dm],
  [12, Dm],
  [14, Gm],
  [15, Dm],
  [16, Bb],
  [17, Gm],
  [18, Bb],
  [19, F],
  [20, C],
  [25, F],
  [26, Dm],
  [27, Bb],
  [28, C],
  [29, Dm],
  [30, Bb],
  [31, F],
  [32, C],
  [33, F],
]
export const chordAt = (t) => plan.findLast(([bar]) => t >= bar * BAR - 1e-6)[1]
// Seven octave steps of the present chord: a scale that is always in tune.
const step = (t, base, k) => {
  const chord = chordAt(t)
  return base + chord[k % 5] + 12 * Math.floor(k / 5)
}

export async function soundtrack(ctx, facts) {
  const band = new Part()
  const c = cues

  // 87 boxes arrive. Each one is a note of the harp.
  facts.order.forEach((id, i) => {
    const t = c.map.at + 0.2 + (i / 87) * 2.0 + 0.45
    band.harp(
      t,
      step(t, 48, Math.floor((i / 87) * 14)),
      0.9,
      0.42 + 0.3 * Math.sin(i),
      (i / 87) * 1.2 - 0.6,
    )
  })
  band.cello(0.1, 41, 4.4, 0.8)
  band.cello(0.1, 48, 4.4, 0.7, 0.3)
  band.bass(c.map.at + 2.4, 29, BAR * 0.95)

  // The groove. It stops when payments stop, and comes back with the score.
  const groove = (from, to, { drums = 1, pulse = 1, bass = 1, keys = 1 } = {}) => {
    for (let t = from, n = 0; t < to - 1e-6; t += BEAT / 2, n++) {
      const chord = chordAt(t)
      if (bass && [0, 3, 4, 7].includes(n % 8))
        band.bass(t, 24 + (chord[0] % 12) + (n % 8 === 7 ? 12 : 0), BEAT * 0.45, 0.85 * bass)
      if (drums && n % 8 === 0) band.drum(t, 33, 0.3, 0.9 * drums)
      if (drums && n % 8 === 5) band.drum(t, 33, 0.3, 0.6 * drums)
      if (drums && n % 4 === 2) band.shaker(t, 2.4 * drums, -0.1)
      band.shaker(t, (n % 2 ? 0.9 : 0.5) * (drums || 0.4))
      if (pulse) {
        band.pulse(t, step(t, 60, [0, 2, 4, 1, 3, 2, 5, 4][n % 8]), 0.1, 0.7 * pulse)
        band.pulse(t + BEAT / 4, step(t, 60, [3, 1, 2, 4, 0, 5, 3, 2][n % 8]), 0.1, 0.4 * pulse, 0.45)
      }
      if (keys && n % 8 === 0)
        chord
          .slice(1, 4)
          .forEach((k, j) => band.keys(t + j * 0.02, 60 + (k % 12), BAR * 0.9, 0.55 * keys, -0.4 + j * 0.3))
    }
  }
  groove(2 * BAR, c.territory.at, { drums: 0.5, pulse: 0.5 })
  groove(c.territory.at, c.shock.at - BEAT, {})
  const melody = (from, notes, voice = 'marimba', base = 72) => {
    let t = from
    for (const [k, len, v = 1] of notes) {
      if (k !== null) band[voice](t, step(t, base, k), len * BEAT, v)
      t += len * BEAT
    }
  }
  const phrase = [
    [2, 1],
    [3, 0.5],
    [4, 1.5],
    [2, 1],
    [1, 1],
    [2, 0.5],
    [0, 2.5],
  ]
  melody(c.territory.at, phrase)
  melody(c.territory.at + 2 * BAR, [
    [4, 0.5],
    [3, 0.5],
    [2, 1],
    [1, 2],
  ])
  // The iris opens: 87 spokes, one turn round the scale.
  facts.order.forEach((id, i) => {
    const t = c.iris.at + 0.5 + (i / 87) * 1.7
    if (i % 2 === 0)
      band.vibes(t, step(t, 60, Math.round((i / 87) * 9)), 0.4, 0.5, Math.sin((i / 87) * 2 * Math.PI) * 0.8)
  })
  melody(c.iris.at + BAR, [
    [4, 1],
    [3, 0.5],
    [2, 1.5],
    [3, 1],
    [1, 4],
  ])

  // Payment processing stops.
  band.swell(c.shock.at - 1.5, 1.5, 0.9)
  band.drop(c.shock.at + c.shock.stop)
  const quiet = c.shock.at + c.shock.stop
  for (let t = quiet + 1.2, n = 0; t < c.fog.at - 0.3; t += BEAT * 2, n++) {
    band.drum(t, 31, 0.4, 0.75)
    band.drum(t + 0.2, 31, 0.4, 0.45)
  }
  band.cello(quiet + 0.6, 38, c.fog.at - quiet - 1, 1)
  band.cello(quiet + 0.6, 45, c.fog.at - quiet - 1, 0.8, 0.35)
  band.cello(quiet + 3.2, 53, c.fog.at - quiet - 3.4, 0.7, -0.5)
  // Each capability that feels the failure sounds when the wave gets to it.
  for (const { at, i } of facts.shock) {
    band.vibes(quiet + at, step(quiet + at, 72, 8 - (i % 9)), 1, 0.85, ((i * 37) % 17) / 8.5 - 1)
    band.pulse(quiet + at, step(quiet + at, 48, 4 - (i % 5)), 0.2, 0.9, 0)
  }

  // Fog: notes that lose their edge, one for each value that gets too old.
  band.swell(c.fog.at - 0.2, 5, 0.55, false)
  for (const [t, len, notes] of [
    [0, 1, [50, 57, 65]],
    [1, 1, [46, 53, 62]],
    [2, 1, [43, 55, 58]],
  ])
    notes.forEach((n, j) => band.cello(c.fog.at + t * BAR, n, len * BAR, 0.75, j * 0.5 - 0.5))
  facts.fog.forEach(({ at, i }) =>
    band.keys(
      c.fog.at + at,
      step(c.fog.at + at, 60, 9 - Math.floor(at * 1.4)),
      0.4,
      0.42,
      ((i * 13) % 11) / 5.5 - 1,
    ),
  )

  // The sea goes up. Each capability that goes under is a falling harp note.
  for (const [t, len, notes] of [
    [0, 1, [46, 58, 65]],
    [1, 1, [41, 57, 60]],
    [2, 1, [43, 58, 64]],
  ])
    notes.forEach((n, j) => band.cello(c.sea.at + t * BAR, n, len * BAR, 0.85, j * 0.5 - 0.5))
  band.swell(c.sea.at, 3, 0.7)
  facts.sea.forEach(({ at, i }, n) => {
    const t = c.sea.at + at
    band.harp(
      t,
      step(t, 60, Math.max(0, 12 - Math.floor((n / facts.sea.length) * 12))),
      0.9,
      0.5,
      ((i * 29) % 13) / 6.5 - 1,
    )
  })
  groove(c.sea.at + BAR, c.score.at, { drums: 0, bass: 0.6, keys: 0.7, pulse: 0.5 })

  // The Score view plays itself, note for note.
  perform(band, facts.score, c.score.at + c.score.play, c.score.week)

  // The other views, on the beat.
  groove(c.montage.at, c.wall.at, { drums: 1.15 })
  band.swell(c.montage.at - 1.2, 1.2, 0.7)
  c.montage.views.forEach(({ at }, i) => {
    band.marimba(
      c.montage.at + at,
      step(c.montage.at + at, 72, [4, 5, 3, 6, 4, 2, 5, 3, 4, 6, 5, 7, 6, 8, 9][i]),
      0.4,
      1.25,
      i % 2 ? 0.5 : -0.5,
    )
    band.harp(
      c.montage.at + at,
      step(c.montage.at + at, 60, [2, 3, 1, 4, 2, 0, 3, 1, 2, 4, 3, 5, 4, 6, 7][i]),
      0.6,
      0.8,
    )
  })
  // All views together.
  band.swell(c.wall.at - 1.2, 1.2, 1)
  band.drum(c.wall.at, 29, 1, 1.4)
  groove(c.wall.at, c.end.at, { drums: 1, keys: 1.2 })
  melody(
    c.wall.at,
    [
      [4, 1],
      [5, 0.5],
      [6, 1.5],
      [4, 1],
      [3, 1],
      [4, 0.5],
      [2, 1.5],
      [3, 1],
      [5, 2],
      [4, 2],
    ],
    'vibes',
    72,
  )
  melody(c.wall.at, [
    [4, 1],
    [5, 0.5],
    [6, 1.5],
    [4, 1],
    [3, 1],
    [4, 0.5],
    [2, 1.5],
    [3, 1],
    [5, 2],
    [4, 2],
  ])
  // Home.
  band.drum(c.end.at, 29, 1, 1.2)
  for (const [i, n] of [29, 41, 48, 57, 64, 67].entries())
    band[i < 1 ? 'bass' : 'cello'](c.end.at, n, 3.4, 0.9, i * 0.25 - 0.6)
  F.concat(F.map((n) => n + 12)).forEach((n, i) =>
    band.harp(c.end.at + i * 0.085, 48 + n, 1.8, 0.75, i / 5 - 1),
  )
  band.vibes(c.end.at + 1.2, 84, 2, 0.9)
  return band.render(new Orchestra(ctx, { level: 0.86 }))
}
