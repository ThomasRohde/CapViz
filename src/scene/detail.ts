import type { Atlas } from '../model/atlas.js'
import { Data, support } from '../views/view.js'
import type { Encoding, View } from '../views/view.js'

/** `auto` picks the deepest level with readable names. A number is a level, and `all` is each capability. */
export type Detail = 'auto' | 'all' | number

/** The pixels of a sheet of A3 with 96 pixels for each inch. A larger drawing is for paper or for a wall. */
const sheet = 1587 * 1122

/** How much a view can show in a drawing of this size. */
export function roomFor(view: View, width: number, height: number) {
  const size = (width * height) / 960_000
  if (view.paper && width * height >= sheet * 0.98) return view.paper * size
  const room = Math.max(0.75, Math.min(12, size))
  return (view.limit ?? 200) * room
}

/** The deepest level that a view can draw in a short time. */
export function reach(atlas: Atlas, view: View): number {
  const { levels } = atlas
  const { most = Infinity } = view
  let level = levels.length
  while (level > 1 && levels[level - 1] > most) level--
  return level
}

/** The deepest level that the data of a view is about. */
function deepest(atlas: Atlas, view: View, encoding: Readonly<Record<string, string | string[]>>) {
  let most = 0
  for (const ch of view.channels) {
    const used = encoding[ch.key]
    if (ch.optional || used === undefined) continue
    if (ch.kind === 'links') most = Math.max(most, atlas.deepest({ links: true }))
    else if (ch.kind === 'set') most = Math.max(most, atlas.deepest({ set: String(used) }))
    else if (ch.kind === 'measure' || ch.kind === 'measures')
      for (const measure of [used].flat()) most = Math.max(most, atlas.deepest({ measure }))
  }
  // A view of groups needs one more level, because a group is made of capabilities. Two levels are
  // the least: what the data says about a capability is also true for the parts of it.
  return most ? Math.max(2, most) + (view.counts === 'groups' ? 1 : 0) : Infinity
}

/** The atlas that a view draws: the same model and focus, at the level that suits the view and the size. */
export function detailed(
  atlas: Atlas,
  view: View,
  width: number,
  height: number,
  detail: Detail = 'auto',
  encode?: Encoding,
): Atlas {
  if (detail !== 'auto') {
    const last = reach(atlas, view)
    const level = detail === 'all' ? atlas.levels.length : Math.max(1, Math.round(detail))
    if (level > last) return atlas.with({ level: last })
    return atlas.with({ level: detail === 'all' ? undefined : level })
  }
  // A host that chose a level itself knows what it wants.
  if (atlas.options.level !== undefined) return atlas
  const room = roomFor(view, width, height)
  const { levels } = atlas
  const leaves = levels[levels.length - 1]
  // A model that is not large keeps all its levels, also when its data stands higher.
  const small = atlas.full.total <= 200
  if (small && leaves <= room && view.counts === undefined) return atlas
  return atlas.memo(['detail', view.id, room, JSON.stringify(encode ?? {})].join('|'), () => {
    const all = support(atlas, view, encode)
    if (!all.ready) return atlas
    const last = small ? levels.length : Math.min(levels.length, deepest(atlas, view, all.encoding))
    for (let level = last; level > 1; level--) {
      if (view.counts !== 'groups' && typeof view.counts !== 'function' && levels[level - 1] > room)
        continue
      const next = atlas.with({ level })
      const s = support(next, view, encode)
      if (!s.ready) continue
      const size =
        view.counts === 'groups'
          ? next.groups.length
          : typeof view.counts === 'function'
            ? view.counts(new Data(next, view, s.encoding))
            : next.leaves.length
      if (size <= room) return next
    }
    // Nothing fits, so the least that the view can draw is the best.
    for (let level = 1; level < last; level++) {
      const next = atlas.with({ level })
      if (support(next, view, encode).ready) return next
    }
    return atlas
  })
}
