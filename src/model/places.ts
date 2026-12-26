import type { CapabilityInput, Issue } from './types.js'
import { plain } from './words.js'

interface Place {
  id: string
  name: string
  parent?: Place
  depth: number
}

const add = (map: Map<string, Place[]>, key: string, place: Place) => {
  if (!key) return
  const list = map.get(key)
  if (list) list.push(place)
  else map.set(key, [place])
}

/** The level of the lowest capability that has both of them below it, or -1 when one is above the other. */
function shared(a: Place, b: Place): number {
  let [p, q]: (Place | undefined)[] = [a, b]
  while (p!.depth > q!.depth) p = p!.parent
  while (q!.depth > p!.depth) q = q!.parent
  if (p === q) return -1
  while (p !== q) {
    p = p!.parent
    q = q!.parent
  }
  return p?.depth ?? 0
}

const pathOf = (place: Place) => {
  const names: string[] = []
  for (let p: Place | undefined = place; p; p = p.parent) names.unshift(p.name)
  return names.join(' / ')
}

/**
 * Finds the capabilities that a cell names: by an id, by a name, or by a name with some of the names above it,
 * such as `Risk / Reporting`. In a large model, many capabilities can have the same name.
 */
export class Places {
  /** The highest number of commas in one name. A longer list of commas is not a name. */
  readonly commas: number = 0
  /** The letters of all names and ids, in order. */
  private sorted?: string[]
  private readonly ids = new Map<string, Place>()
  private readonly names = new Map<string, Place[]>()
  private readonly words = new Map<string, Place[]>()
  private readonly codes = new Map<string, Place[]>()
  private readonly unclear = new Map<string, Place[]>()

  /** `coded` is true when the file gives the ids. An id that CapViz made is less important than a name. */
  constructor(
    roots: readonly CapabilityInput[],
    private readonly coded: boolean,
  ) {
    let commas = 0
    const visit = (n: CapabilityInput, parent: Place | undefined) => {
      const place = { id: n.id!, name: n.name, parent, depth: (parent?.depth ?? 0) + 1 }
      this.ids.set(place.id, place)
      add(this.names, place.name, place)
      add(this.words, plain(place.name), place)
      add(this.codes, plain(place.id), place)
      commas = Math.max(commas, place.name.split(',').length - 1)
      n.children?.forEach((c) => visit(c, place))
    }
    roots.forEach((r) => visit(r, undefined))
    this.commas = Math.min(commas, 8)
  }

  /**
   * False when the first comma of these pieces surely stands between two names: no name goes on after the first piece.
   * A name can have the comma or not, because only its letters count. Names above and delays can also have one.
   */
  goesOn(pieces: readonly string[]): boolean {
    if (
      pieces[0].includes('(') ||
      pieces.some((p) => /[/>›»→\\]/.test(p) || /^[^\p{L}\p{N}]*?(\(|$)/u.test(p))
    )
      return true
    const start = plain(pieces[0])
    const all = (this.sorted ??= [...new Set([...this.words.keys(), ...this.codes.keys()])].sort())
    // The first one after `start` begins with it, or no other one does.
    let [low, high] = [0, all.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (all[middle] > start) high = middle
      else low = middle + 1
    }
    return all[low]?.startsWith(start) ?? false
  }

  /** All capabilities that a text can mean. */
  private find(text: string): readonly Place[] {
    const id = this.ids.get(text)
    if (id && this.coded) return [id]
    const word = plain(text)
    return (
      this.names.get(text) ??
      (id ? [id] : undefined) ??
      this.words.get(word) ??
      this.codes.get(word) ??
      this.below(text)
    )
  }

  /** The capabilities for a text with names above the last one. A name can also have a slash of its own. */
  private below(text: string): readonly Place[] {
    const names = text.split(/[/>›»→\\]/)
    if (names.length < 2 || names.length > 12) return []
    const parts = names.map(plain)
    for (let k = 1; k < parts.length; k++) {
      const found = (this.words.get(parts.slice(k).join('')) ?? []).filter((place) => {
        let above = parts.slice(0, k).join('')
        for (let p = place.parent; p && above; p = p.parent) {
          const name = plain(p.name)
          if (name && above.endsWith(name)) above = above.slice(0, -name.length)
        }
        return !above
      })
      if (found.length) return found
    }
    return []
  }

  has(text: string): boolean {
    return this.find(text).length > 0
  }

  /** The capability that a text names, when it is the only one. */
  only(text: string): string | undefined {
    const found = this.find(text)
    return found.length === 1 ? found[0].id : undefined
  }

  /** The two capabilities that two texts name. When a name is not clear, they are as near as possible in the tree. */
  pair(from: string, to: string): [from: string | undefined, to: string | undefined] {
    const [a, b] = [this.find(from), this.find(to)]
    if (a.length < 2 && b.length < 2) return [a[0]?.id, b[0]?.id]
    if (!a.length || !b.length) return [this.last(from, a), this.last(to, b)]
    let best: [Place, Place] | undefined,
      near = -2
    for (const p of a.slice(0, 50))
      for (const q of b.slice(0, 50)) {
        const level = shared(p, q)
        if (level < near) continue
        near = level
        best = [p, q]
      }
    this.doubt(from, a, best![1])
    this.doubt(to, b, best![0])
    return [best![0].id, best![1].id]
  }

  /** The capability that a text names, as near as possible to another one, which has this id. */
  nearest(text: string, to: string): string | undefined {
    // A name that a thousand capabilities have says nothing, so the first ones are sufficient.
    const found = this.find(text).slice(0, 1000)
    if (found.length < 2) return found[0]?.id
    const other = this.ids.get(to)!
    let best = found[0],
      near = -2
    for (const p of found) {
      const level = shared(p, other)
      if (level < near) continue
      near = level
      best = p
    }
    this.doubt(text, found, other)
    return best.id
  }

  private last(text: string, found: readonly Place[]) {
    if (found.length > 1) this.unclear.set(text, [...found])
    return found.at(-1)?.id
  }

  /** Keep a name that is not clear. A capability does not need itself, nor one that is above or below it. */
  private doubt(text: string, found: readonly Place[], other: Place) {
    if (found.length < 2 || this.unclear.has(text)) return
    if (found.filter((p) => shared(p, other) >= 0).length !== 1) this.unclear.set(text, [...found])
  }

  /** One sentence for each name that was not clear. */
  issues(): Issue[] {
    return [...this.unclear].map(([name, found]) => {
      const paths = found.slice(0, 3).map(pathOf)
      const rest = found.length - paths.length
      return {
        code: 'ambiguous-name',
        severity: 'warning',
        id: found[0].id,
        message:
          `${found.length} capabilities have the name ${name}: ${paths.join(', ')}` +
          (rest ? ` and ${rest} more` : '') +
          '. A link uses the nearest one, or the last one when none is nearer. To choose, write the ID or the names above it, such as ' +
          paths[0],
      }
    })
  }
}
