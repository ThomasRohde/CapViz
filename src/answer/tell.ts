import type { Scene } from '../scene/frame.js'
import { Data } from '../views/view.js'
import type { Node } from '../model/types.js'
import { isRest, realOf } from './headline/words.js'
import type { Headline, ProofRow } from './types.js'

/** The rows of a proof, when nobody asks for more. */
export const usualRows = 12

/** What a headline can use: the data of the picture with its channels, its settings and its findings. */
export class Telling extends Data {
  constructor(
    readonly scene: Scene,
    /** The most rows of a proof. A teller can leave the other ones empty. */
    readonly rows = usualRows,
  ) {
    super(scene.atlas, scene.view, scene.support.encoding)
  }

  /** The value of a setting, such as the hours of an outage. */
  setting(key: string) {
    return this.scene.values[key]
  }

  /**
   * True when the picture shows a higher level than the last one. Then a capability in the picture stands for all that
   * is inside it, and a sentence that counts or compares must say so.
   */
  get combined(): boolean {
    return this.atlas.leaves.some((l) => this.atlas.below(l) > 0)
  }
}

/** The headlines of one view, the best one first. An empty list means that no headline is true and useful. */
export type Teller = (t: Telling) => readonly Headline[]

/** Make a headline with all its rows. A headline about capabilities without a group is not about their domain. */
export function say(
  text: string,
  nodes: readonly Node[],
  how: string,
  columns: readonly string[] = [],
  rows: readonly ProofRow[] = [],
): Headline {
  return {
    text,
    nodes: [...new Set(nodes.flatMap((n) => (isRest(n) ? n.leaves.map((l) => l.id) : [realOf(n).id])))],
    proof: { how: how.replace(/\bThe rows are the 1 /g, 'The row is the '), columns, rows },
  }
}

/** The same headline with the first rows only. Its text says so, because the sentence is about all of them. */
export function cut(h: Headline, rows: number): Headline {
  const { how, columns, rows: all } = h.proof
  if (all.length <= rows) return h
  return {
    ...h,
    proof: {
      how: `${how} The complete list has ${all.length.toLocaleString('en-GB')} rows.`,
      columns,
      rows: all.slice(0, rows),
      more: all.length - rows,
    },
  }
}
