import type { Atlas } from '../model/atlas.js'
import { levelLabel, levelsAbove, levelsOf, shownCount } from '../model/count.js'
import type { Scene } from '../scene/frame.js'
import type { Mark } from '../scene/node.js'
import { allRows } from './tell.js'
import type { Headline } from './types.js'

// A title can have the numbers of one level above a picture of another one. A reader must see that on the slide, or
// the picture seems to prove another number.

type Title = Pick<Headline, 'text' | 'proof'>
type Drawing = Pick<Scene, 'atlas' | 'marks'>

/** The level that gives the numbers of a title: the one in its words, or else the deepest one of its rows. */
function levelIn({ text, proof }: Title, atlas: Atlas): number | undefined {
  const { shown, last } = levelsOf(atlas)
  const [named, number] = /\bat (?:the lowest level|level (\d+))/i.exec(text) ?? []
  if (named) return number ? Number(number) : last
  const { full } = atlas
  const over = levelsAbove(full)
  const deepest = Math.max(
    0,
    ...allRows(proof).flatMap((r) => (r.id === undefined ? [] : (full.find(r.id)?.depth ?? []))),
  )
  // A title about a domain is true for each level, so only a deeper level is news.
  return over + deepest > shown ? over + deepest : undefined
}

/** All words of a drawing. */
const wordsIn = (marks: readonly (Mark | string)[]): string =>
  marks.map((m) => (typeof m === 'string' ? m : wordsIn(m.children))).join(' ')

/**
 * The level of the numbers in the title, when the picture has another one. With `both`, the picture tells this level
 * itself: the camps of the ascent are capabilities at level 3, also when the picture is at level 2.
 */
function other(h: Title, { atlas, marks }: Drawing): { level: number; both: boolean } | undefined {
  const level = levelIn(h, atlas)
  const { shown, last } = levelsOf(atlas)
  if (level === undefined || level === shown) return undefined
  const words = level === last ? `(level ${level}|the lowest level)` : `level ${level}`
  return { level, both: new RegExp(`\\bat ${words}\\b`).test(wordsIn(marks).replace(/\s+/g, ' ')) }
}

/** The sentence at the side of the picture that tells it, or nothing when the picture has the level of the title. */
export function levelSaid(h: Title, scene: Drawing): string | undefined {
  const found = other(h, scene)
  if (!found || found.both) return undefined
  const from = found.level === levelsOf(scene.atlas).last ? 'the lowest level' : `level ${found.level}`
  return `The title uses the numbers of ${from}. The picture shows ${shownCount(scene.atlas)}.`
}

/**
 * The words above the title: `Level 2 of 5`, or `Picture at level 2 of 5` when the title has another level, or
 * `Levels 2 and 3 of 5` when the picture has both.
 */
export function levelAbove(h: Title, scene: Drawing): string {
  const label = levelLabel(scene.atlas)
  const found = other(h, scene)
  if (!label || !found) return label
  if (!found.both) return 'Picture at ' + label.toLowerCase()
  const { shown, last } = levelsOf(scene.atlas)
  const [one, two] = [shown, found.level].sort((a, b) => a - b)
  return `Levels ${one} and ${two} of ${last}`
}
