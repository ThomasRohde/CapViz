import type { Atlas } from '../model/atlas.js'
import type { Scene } from '../scene/frame.js'
import type { Mark } from '../scene/node.js'
export function marksOf(_ids: readonly string[], _atlas: Atlas): (scene: Scene) => Mark[] {
  return () => []
}
export const hidden = (_ids: readonly string[], _scene: Scene) => 0
