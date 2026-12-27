import type { Atlas } from '../model/atlas.js'
import type { Scene } from '../scene/frame.js'
import type { Mark } from '../scene/node.js'
import { factOf } from './ask.js'
import { marksOf } from './filter-marks.js'
import { filterOf, find } from './filter.js'
import type { Look } from './types.js'

/**
 * The marks on top of the picture of a look: the capabilities of a sentence, or the ones that a filter finds, or else
 * those of the fact that a question asks for.
 */
export function marksFor(
  { where, finding, asked }: Pick<Look, 'where' | 'finding' | 'asked'>,
  atlas: Atlas,
): ((scene: Scene) => Mark[]) | undefined {
  if (finding !== undefined)
    return (scene) => marksOf(scene.findings[finding - 1]?.nodes ?? [], atlas)(scene)
  if (where !== undefined) return marksOf(find(filterOf(where, atlas), atlas).ids, atlas)
  const nodes = asked === undefined ? undefined : factOf(asked, atlas)?.nodes
  return nodes?.length ? marksOf(nodes, atlas) : undefined
}
