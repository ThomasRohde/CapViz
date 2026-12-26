import type { Scene } from '../scene/frame.js'
import { change } from './headline/change.js'
import { connection } from './headline/connection.js'
import { newA } from './headline/new-a.js'
import { newer } from './headline/new-b.js'
import { overview } from './headline/overview.js'
import { quality } from './headline/quality.js'
import { strategy } from './headline/strategy.js'
import { Telling, cut, say, usualRows } from './tell.js'
import type { Teller } from './tell.js'
import type { Headline } from './types.js'

const tellers: Readonly<Record<string, Teller>> = {
  ...overview,
  ...quality,
  ...strategy,
  ...newA,
  ...connection,
  ...change,
  ...newer,
}

export interface HeadlineOptions {
  /** The most rows of a proof: 12, or `Infinity` for a person who wants to count again in a spreadsheet. */
  rows?: number
}

/**
 * The answers that a picture gives, each one as a headline. The first one answers the question of the view, and the
 * others are for a person who wants to say something else. The numbers are those of the picture. A view of your own
 * gives its findings.
 */
export function headlines(scene: Scene, { rows = usualRows }: HeadlineOptions = {}): Headline[] {
  const tell = tellers[scene.view.id]
  if (tell)
    return tell(new Telling(scene, rows)).map((h, i) =>
      cut(h, rows, () => headlines(scene, { rows: Infinity })[i].proof.rows),
    )
  const nodes = (ids: readonly string[]) => ids.flatMap((id) => scene.atlas.find(id) ?? [])
  return scene.findings.map((f) => say(f.text.replace(/\.$/, ''), nodes(f.nodes), 'The view tells this.'))
}
