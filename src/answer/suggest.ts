import type { Atlas } from '../model/atlas.js'
import { severity } from '../model/roles.js'
import { drawView } from '../scene/frame.js'
import type { Scene } from '../scene/frame.js'
import { viewOf } from '../views/index.js'
import type { ViewId } from '../views/index.js'
import { support } from '../views/view.js'
import { doubts } from './doubts.js'
import { headlines } from './headline.js'
import type { Suggestion } from './types.js'

/** A question that a manager asks, and the view with its answer. */
interface Idea {
  view: ViewId
  /** The question. With a scene, it can name the thing that the picture is about. */
  ask: string | ((scene: Scene) => string | undefined)
  /** The settings that the question names. They stay the same when the data changes. */
  keep?: readonly string[]
  /** The optional data without which the picture answers another question. */
  needs?: readonly string[]
}

const nameOf = (scene: Scene, key: string) => scene.atlas.find(String(scene.values[key]))?.name
/** The name of an item that a setting has, such as the programme of the round table. */
const itemOf = (scene: Scene, key: string, channel: string) => {
  const set = scene.atlas.sets.get(String(scene.support.encoding[channel]))
  return set?.items.find((i) => i.id === scene.values[key])?.name
}
const setOf = (scene: Scene, channel: string) =>
  scene.atlas.sets.get(String(scene.support.encoding[channel]))?.label.toLowerCase()
const about = (name: string | undefined, text: (name: string) => string) =>
  name === undefined ? undefined : text(name)

/** The questions, the most useful one first. Questions of one family do not stand side by side. */
const list: readonly Idea[] = [
  { view: 'relief', ask: 'Where do we spend a lot on weak capabilities?' },
  { view: 'stadium', ask: 'Which few capabilities need us first?' },
  { view: 'eyes', ask: 'Which gaps does nobody work on?' },
  {
    view: 'outage',
    ask: (s) =>
      s.values.system
        ? undefined
        : about(nameOf(s, 'capability'), (n) => `What happens if ${n} stops for ${s.values.hours} hours?`),
    keep: ['capability', 'hours'],
  },
  { view: 'iris', ask: 'How far are we from our targets?' },
  { view: 'jugglers', ask: 'Who has the most work to look after?' },
  // Another list can stand for the goals, such as the projects. Then the question would have the wrong name.
  {
    view: 'chains',
    ask: (s) =>
      s.atlas.sets.get(String(s.support.encoding.goals))?.role === 'goals'
        ? 'Which of our goals breaks first, and why?'
        : undefined,
  },
  { view: 'orchard', ask: 'Which improvement gives a lot for little effort?' },
  { view: 'arrivals', ask: 'When do we close the gaps to our targets?' },
  {
    view: 'bedrock',
    // Without a state, nobody knows which systems are old.
    ask: ({ atlas, support: s }) =>
      atlas.sets.get(String(s.encoding.systems))?.items.some((i) => severity(i.state))
        ? 'Which old systems carry our work?'
        : 'Which systems carry most of our work?',
  },
  { view: 'ladders', ask: 'Which strong capabilities need a weak one?' },
  { view: 'patchwork', ask: (s) => about(setOf(s, 'units'), (n) => `Which work do two or more ${n} do?`) },
  { view: 'spectrum', ask: (s) => about(setOf(s, 'set'), (n) => `Which ${n} do the same work?`) },
  { view: 'balance', ask: 'Where does most of the money go?' },
  { view: 'loom', ask: 'Where do our programmes change the same work at the same time?' },
  { view: 'transit', ask: 'Which capabilities do most of our journeys need?' },
  { view: 'jigsaw', ask: 'What does our data not tell yet?' },
  { view: 'fog', ask: 'Which scores are too old to trust?' },
  { view: 'autumn', ask: 'What can we stop doing, and what does it save?' },
  { view: 'redline', ask: 'What changed since the earlier version?' },
  { view: 'constellations', ask: 'Which capabilities belong together across our domains?' },
  { view: 'circuit', ask: 'Where can AI help first?' },
  { view: 'fortress', ask: 'Where can a competitor attack us?' },
  {
    view: 'table',
    ask: (s) => about(itemOf(s, 'programme', 'programmes'), (n) => `Who must be in the room for ${n}?`),
    keep: ['programme'],
  },
  { view: 'compass', ask: 'Which capability do the others need most?', keep: ['capability'] },
  { view: 'spread', ask: 'What do our averages hide?' },
  { view: 'mobile', ask: 'Does the money follow the strategy?' },
  { view: 'forecast', ask: 'Which month will give us the most trouble?' },
  { view: 'receipt', ask: (s) => about(setOf(s, 'products'), (n) => `What do our ${n} cost?`) },
  { view: 'clockwork', ask: 'Which capabilities wait for each other?' },
  { view: 'freight', ask: 'Which work do all the others need?' },
  { view: 'garden', ask: 'What holds each group back?' },
  { view: 'pulse', ask: 'When are we the busiest?' },
  {
    view: 'iceberg',
    // Without the visibility, nobody knows what the customer sees.
    ask: (s) =>
      s.support.encoding.seen
        ? 'How much work does the customer not see?'
        : 'How much work do others need?',
  },
  { view: 'zipper', ask: 'What do we keep when the two organisations become one?' },
  { view: 'map', ask: 'What do we do?' },
  { view: 'regatta', ask: 'How far do our projects bring us?' },
  { view: 'ascent', ask: 'What must we improve first?' },
  { view: 'periodic', ask: 'Which capabilities do our products share?', needs: ['products'] },
  { view: 'territory', ask: 'Which domain gets the most money?' },
  { view: 'deep', ask: 'How large is the model, and what is on each level?' },
]
/** Is this a question of the list above for this view? Then the picture answers it, and not only a near one. */
export const isIdeaOf = (question: string, view: string) =>
  list.some(
    (x) =>
      x.view === view && typeof x.ask === 'string' && x.ask.toLowerCase() === question.trim().toLowerCase(),
  )

const size = { width: 1200, height: 800 }
const most = 8

/** A sentence that finds nothing is true, but it is no reason to look at a picture. */
const empty = /^(?:none|no|nothing|0)\b/i

/**
 * Questions that this model can answer now, each with its answer. The most useful ones come first, and one family has
 * two of them at most, when there are enough others. Each step draws one picture or more, so an app can stop between.
 */
export function* suggest(atlas: Atlas): Generator<Suggestion> {
  const said = new Set<string>()
  const asked = new Set<string>()
  const families = new Map<string, number>()
  const later: Idea[] = []
  /** A question with its answer. It is `undefined` when this data has no answer. */
  const make = (idea: Idea): Suggestion | undefined => {
    const view = viewOf(idea.view)
    const scene = drawView(atlas, view, size)
    const question = typeof idea.ask === 'string' ? idea.ask : idea.ask(scene)
    const headline = headlines(scene)[0]
    if (!question || !headline?.text || empty.test(headline.text) || said.has(headline.text))
      return undefined
    if (asked.has(question)) return undefined
    const params = Object.fromEntries((idea.keep ?? []).map((k) => [k, scene.values[k]]))
    // A capability at a deeper level is not in a picture of a higher one. There, the group round it takes its place.
    const { level } = scene.atlas.options
    const deep = level !== undefined && idea.keep?.some((k) => k === view.follows)
    return {
      view: view.id,
      ...(idea.keep && { params }),
      ...(deep && { detail: level }),
      question,
      headline,
    }
  }
  let count = 0
  for (const second of [false, true])
    for (const idea of second ? later : list) {
      if (count >= most) return
      const view = viewOf(idea.view)
      const used = families.get(view.family) ?? 0
      if (!second) {
        const s = support(atlas, view)
        if (!s.ready || idea.needs?.some((k) => s.encoding[k] === undefined)) continue
        if (doubts(atlas, view, s).length) continue
        if (used >= 2) {
          later.push(idea)
          continue
        }
      }
      const found = make(idea)
      if (!found) continue
      count++
      families.set(view.family, used + 1)
      said.add(found.headline.text)
      asked.add(found.question)
      yield found
    }
}
