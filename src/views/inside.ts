import { levelName, levelsOf } from '../model/count.js'
import type { Atlas } from '../model/atlas.js'
import type { Node } from '../model/types.js'
import { Data, decimal } from './view.js'
import type { Context } from './view.js'

/**
 * A picture of a higher level shows means, and a mean hides the single bad ones. This is the same part of the
 * model at the deepest level that the data is about, for the finding that names what is inside.
 */
export interface Inside {
  /** The channels of the view with the values of this level. */
  data: Data
  atlas: Atlas
  leaves: readonly Node[]
  /** "at the lowest level" or "at level 3". */
  level: string
  /** The capability of the picture that holds one of this level. */
  holder: (node: Node) => Node
  /** The name and the place: "Terminal service (Payments / Merchant acquiring)". */
  name: (node: Node) => string
}

/** What the picture hides, or nothing when these channels have no data below the level of the picture. */
export function insideOf(c: Context, ...channels: string[]): Inside | undefined {
  const { level } = c.atlas.options
  if (level === undefined || level >= c.atlas.levels.length) return undefined
  const whole = c.atlas.with({ level: undefined })
  const depths = channels.flatMap((key) => {
    const kind = c.view.channels.find((x) => x.key === key)?.kind
    const ids = [c.encoding[key] ?? []].flat()
    return ids.map((id) => whole.deepest(kind === 'set' ? { set: id } : { measure: id }))
  })
  const depth = Math.max(0, ...depths)
  if (depth <= level) return undefined
  const atlas = c.atlas.with({ level: depth })
  return {
    atlas,
    data: new Data(atlas, c.view, c.encoding),
    leaves: atlas.leaves,
    // A small model has no name for its lowest level.
    level: levelName(atlas) || 'at level ' + levelsOf(atlas).shown,
    holder: (node) => c.atlas.visible(node.id)!,
    name: (node) => placed(node.short, c.atlas.visible(node.id)!, node.id),
  }
}

/** A name with its place in the picture: "Terminal service (Payments / Merchant acquiring)". */
export function placed(name: string, holder: Node, id: string): string {
  if (holder.id === id) return name
  return `${name} (${[...new Set([holder.domain.short, holder.short])].join(' / ')})`
}

/** Some capabilities in a sentence. Each name has its place, so more than two are only a number and one name. */
export function namesOf(inside: Inside, nodes: readonly Node[]): string {
  const [first, second] = nodes
  if (nodes.length > 2) return `${decimal(nodes.length)} capabilities. One is ${inside.name(first)}`
  return second ? `${inside.name(first)} and ${inside.name(second)}` : inside.name(first)
}

/** The level for the start of a sentence: "At the lowest level". */
export const At = (inside: Inside) => 'A' + inside.level.slice(1)

/** A domain without groups has a group that nobody made. In the picture, the domain stands for it. */
export const standsFor = (group: Node): Node => (group.implicit ? group.domain : group)
