import type { Scene } from '../scene/frame.js'
import { Data } from '../views/view.js'
import type { Node } from '../model/types.js'
import { isRest, realOf } from './headline/words.js'
import type { Headline, Proof, ProofRow } from './types.js'

/** The rows of a proof, when nobody asks for more. */
export const usualRows = 12

/** What a headline can use: the data of the picture with its channels, its settings and its findings. */
export class Telling extends Data {
  constructor(
    readonly scene: Scene,
    /** The most rows of a proof. A teller can leave the other ones empty. */
    readonly rows = usualRows,
  ) {
    super(scene.atlas, scene.view, scene.support.encoding, scene.bands)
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

/** A number that a reader can use again. A mean has no row of decimals. */
const tidy = (v: ProofRow['values'][number]) =>
  typeof v === 'number' ? Number(Math.abs(v) < 1 ? v.toPrecision(3) : v.toFixed(3)) : v

const complete = new WeakMap<Proof, () => readonly ProofRow[]>()
/** All rows of a proof, also those that its `more` only counts. It needs the proof itself, and not a copy. */
export const allRows = (proof: Proof): readonly ProofRow[] => complete.get(proof)?.() ?? proof.rows

/**
 * The headline that a reader gets: with the first rows only, and with short numbers. When rows are missing, its text
 * says so, because the sentence is about all of them. `every` makes the complete list, for a person who asks for it.
 */
export function cut(h: Headline, rows: number, every: () => readonly ProofRow[]): Headline {
  const { how, columns, rows: all } = h.proof
  const more = all.length - rows
  const proof: Proof = {
    how: more > 0 ? `${how} The complete list has ${all.length.toLocaleString('en-GB')} rows.` : how,
    columns,
    rows: all.slice(0, rows).map((r) => ({ ...r, values: r.values.map(tidy) })),
    ...(more > 0 && { more }),
  }
  if (more > 0) complete.set(proof, every)
  return {
    ...h,
    proof,
  }
}
