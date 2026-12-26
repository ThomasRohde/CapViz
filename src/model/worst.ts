import type { Atlas } from './atlas.js'
import { shownCount } from './count.js'
import { rank } from './simulate.js'
import type { RankOptions, Ranked } from './simulate.js'

// The worst single point of failure. The pictures, the answer to a question, the slides and the command `rank` take it
// from here, so they all name the same one.

/** The failure that CapViz takes when nobody gives another one: a working day, and help for a loop after 4 hours. */
export const usualFailure = { hours: 8, coldStart: 4 } as const

/** A list of more things is too long for a reader, and a part of a part is not what a board asks about. */
const most = 200

/**
 * The capabilities that stop in turn: all of a small model, or the last level of a large one with 200 or fewer. An
 * opened part is small enough, so it keeps the level of its picture.
 */
export function failing(atlas: Atlas): Atlas {
  const { levels, options } = atlas
  if (options.focus !== undefined || atlas.full.total <= most) return atlas
  const shown = Math.min(options.level ?? Infinity, levels.length)
  let level = shown
  while (level > 1 && levels[level - 1] > most) level--
  return level === shown ? atlas : atlas.with({ level })
}

/**
 * All failures at the level of an atlas, the worst one first: the one with the most hours down in all. The number of
 * others that stop is not enough, because in a week almost each failure can go through all of a model. The hours also
 * count how soon the others stop, and how late they work again. No importance changes them, so a sentence can give
 * the number that decides.
 */
export const failures = (atlas: Atlas, options: Omit<RankOptions, 'by' | 'of'> = {}): readonly Ranked[] => {
  const { wide } = atlas
  const all = { ...usualFailure, ...options }
  return wide.memo('failures ' + JSON.stringify(all, (_, v) => (v === Infinity ? 'never' : v)), () =>
    rank(wide, { ...all, by: 'hours' }),
  )
}

/** The worst failure of the capabilities that a picture shows, or nothing when no failure stops another one. */
export function worstFailure(atlas: Atlas, options?: Omit<RankOptions, 'by' | 'of'>): Ranked | undefined {
  const all = failures(failing(atlas), options)
  const own = atlas.options.focus === undefined ? all : all.filter((r) => atlas.find(r.id))
  return own.find((r) => r.others)
}

/**
 * All failures at the level of one of them, because a capability is no rival of its own parts. The picture can show
 * these parts, or a higher level.
 */
export function rivals(atlas: Atlas, id: string, options?: Omit<RankOptions, 'by' | 'of'>) {
  const all = failures(atlas, options)
  if (all.some((r) => r.id === id)) return { atlas, all }
  const { full, options: now } = atlas
  const above = now.focus === undefined ? 0 : full.find(now.focus)!.depth
  const level = (full.find(id)?.depth ?? 0) - above
  if (level < 1) return { atlas, all: [] }
  const at = atlas.with({ level })
  return { atlas: at, all: failures(at, options) }
}

/** The number that decides, as a reader sees it: "5,145 hours". */
export const damage = (r: Ranked) =>
  `${r.hours.toLocaleString('en-GB', { maximumFractionDigits: r.hours < 100 ? 1 : 0 })} hours`

/** What stops in turn: "90 capabilities at level 2", or "87 capabilities and 3 groups that supply others". */
export function failedThings(atlas: Atlas, all: readonly Ranked[]): string {
  const above = all.length - atlas.leaves.length
  return (
    shownCount(atlas) +
    (above > 0
      ? ` and ${above.toLocaleString('en-GB')} ${above === 1 ? 'group that supplies' : 'groups that supply'} others`
      : '')
  )
}
