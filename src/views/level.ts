import type { Atlas } from '../model/atlas.js'
import type { Node } from '../model/types.js'

// Words and numbers for a picture that shows a large model at a higher level.

/** The level that a reader sees, when capabilities below it are hidden. Nothing when all are visible. */
export function levelOf(atlas: Atlas): number | undefined {
  return atlas.memo('level of the picture', () => {
    let level = 0
    for (const l of atlas.leaves)
      if (atlas.below(l)) level = Math.max(level, atlas.full.find(l.id)?.depth ?? 0)
    return level || undefined
  })
}

/** The words after a count of visible capabilities: ` at level 2`. A model without hidden levels needs none. */
export const atLevel = (atlas: Atlas) => {
  const level = levelOf(atlas)
  return level ? ' at level ' + level : ''
}

/** The level at which some nodes stand, in words. Nodes of different levels have none in common. */
export function levelOfAll(atlas: Atlas, nodes: readonly Node[]) {
  const depths = new Set(nodes.map((n) => atlas.full.find(n.id)?.depth))
  return depths.size === 1 ? ' at level ' + [...depths][0] : ''
}

/** The number of capabilities at the lowest level in a visible one. */
export const lowestIn = (atlas: Atlas, node: Node) => atlas.full.find(node.id)?.leaves.length ?? 1

/** A number with a comma between its thousands. */
export const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
