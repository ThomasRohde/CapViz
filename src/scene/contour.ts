import type { Point, Polygon } from './geometry.js'

/**
 * The outlines of all places where a grid has a value of `level` or more.
 * This is marching squares. The grid gets a low border, so each outline is closed.
 */
export function outlines(field: ArrayLike<number>, nx: number, ny: number, level: number): Polygon[] {
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= ny ? -1e6 : field[j * nx + i])
  const next = new Map<string, { key: string; p: Point }>()
  const edge = (i: number, j: number, k: number, l: number): { key: string; p: Point } => {
    const a = at(i, j),
      b = at(k, l)
    const out = a === -1e6 || b === -1e6
    const t = out ? (a >= level ? 0.02 : 0.98) : (level - a) / (b - a)
    // The same edge must have the same key from both sides.
    const first = i < k || (i === k && j < l)
    return {
      key: first ? i + ',' + j + ',' + k + ',' + l : k + ',' + l + ',' + i + ',' + j,
      p: [i + (k - i) * t, j + (l - j) * t],
    }
  }
  for (let j = -1; j < ny; j++)
    for (let i = -1; i < nx; i++) {
      const a = at(i, j) >= level,
        b = at(i + 1, j) >= level,
        c = at(i + 1, j + 1) >= level,
        d = at(i, j + 1) >= level
      const code = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0)
      if (code === 0 || code === 15) continue
      const T = () => edge(i, j, i + 1, j),
        R = () => edge(i + 1, j, i + 1, j + 1),
        B = () => edge(i, j + 1, i + 1, j + 1),
        L = () => edge(i, j, i, j + 1)
      const add = (s: { key: string; p: Point }, e: { key: string; p: Point }) => next.set(s.key, e)
      // The high side is always on the right.
      if (code === 1) add(L(), B())
      else if (code === 2) add(B(), R())
      else if (code === 3) add(L(), R())
      else if (code === 4) add(R(), T())
      else if (code === 5) {
        add(L(), T())
        add(R(), B())
      } else if (code === 6) add(B(), T())
      else if (code === 7) add(L(), T())
      else if (code === 8) add(T(), L())
      else if (code === 9) add(T(), B())
      else if (code === 10) {
        add(T(), R())
        add(B(), L())
      } else if (code === 11) add(T(), R())
      else if (code === 12) add(R(), L())
      else if (code === 13) add(R(), B())
      else if (code === 14) add(B(), L())
    }
  const rings: Polygon[] = []
  while (next.size) {
    const [start] = next.keys()
    const ring: Polygon = []
    let key = start
    for (;;) {
      const e = next.get(key)
      if (!e) break
      next.delete(key)
      ring.push(e.p)
      key = e.key
    }
    if (ring.length > 2) rings.push(ring)
  }
  return rings
}
