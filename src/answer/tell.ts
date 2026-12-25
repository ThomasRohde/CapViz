import type { Scene } from '../scene/frame.js'
import { Data } from '../views/view.js'
import type { Node } from '../model/types.js'
import type { Headline, Proof, ProofRow } from './types.js'

/** What a headline can use: the data of the picture with its channels, its settings and its findings. */
export class Telling extends Data {
  constructor(readonly scene: Scene) {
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
    return this.atlas.leaves.some((l) => this.atlas.full.find(l.id)?.children.length)
  }
}

/** The headlines of one view, the best one first. An empty list means that no headline is true and useful. */
export type Teller = (t: Telling) => readonly Headline[]

/** The most rows of a proof. */
export const most = 12

const complete = new WeakMap<Proof, readonly ProofRow[]>()
/** All rows of a proof, also those that its `more` only counts. It needs the proof itself, and not a copy. */
export const allRows = (proof: Proof): readonly ProofRow[] => complete.get(proof) ?? proof.rows

/** Make a headline. `rows` can be long: the proof keeps the first ones and counts the others. */
export function say(
  text: string,
  nodes: readonly Node[],
  how: string,
  columns: readonly string[] = [],
  rows: readonly ProofRow[] = [],
): Headline {
  const more = Math.max(0, rows.length - most)
  const proof: Proof = { how, columns, rows: rows.slice(0, most), ...(more && { more }) }
  if (more) complete.set(proof, rows)
  return {
    text,
    nodes: [...new Set(nodes.map((n) => (n.implicit ? (n.parent?.id ?? n.id) : n.id)))],
    proof,
  }
}
