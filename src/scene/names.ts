import type { Atlas } from '../model/atlas.js'
import type { Mark } from './node.js'

const plain = (text: string) => text.replace(/\s+/g, '')
const words = (mark: Mark): string =>
  mark.children.map((c) => (typeof c === 'string' ? c : words(c))).join(' ')
const scaleOf = (mark: Mark) => {
  const found = /scale\(\s*(-?[\d.]+)/.exec(String(mark.attrs.transform ?? ''))
  return found ? Math.abs(Number(found[1])) : 1
}

/** A sign around a curve has each word of its name as a text of its own. One word alone is not a name. */
export const isSign = (mark: Mark): boolean =>
  mark.attrs['data-group'] !== undefined &&
  mark.children.filter(
    (c) =>
      typeof c !== 'string' &&
      c.tag === 'text' &&
      /rotate/.test(String(c.attrs.transform)) &&
      /\p{L}/u.test(words(c)),
  ).length > 1

/** Leave out the names of capabilities that are smaller than `least` pixels, or cut to a few letters. */
export function withoutNames(root: Mark, atlas: Atlas, least: number): Mark {
  const names = new Set<string>()
  for (const n of atlas.nodes) names.add(plain(n.name)).add(plain(n.short))
  const all = [...names]
  const isName = (text: string) =>
    names.has(text) || (text.endsWith('…') && all.some((n) => n.startsWith(text.slice(0, -1))))
  const visit = (mark: Mark, scale: number, leaf: boolean): Mark | undefined => {
    const k = scale * scaleOf(mark)
    if (mark.tag === 'text') {
      const text = plain(words(mark))
      if (!leaf && !isName(text)) return mark
      // People read a number in a smaller size than a name, and without it, an empty badge stays.
      const floor = /\p{L}/u.test(text) ? least : least * 0.9
      const small = Number(mark.attrs['font-size'] ?? 13) * k < floor - 0.05
      return small || /^.{0,3}…$/.test(text) ? undefined : mark
    }
    if (isSign(mark)) return mark
    const inside = leaf || (mark.attrs['data-cap'] !== undefined && !mark.attrs['data-group'])
    return {
      ...mark,
      children: mark.children.flatMap((c) => {
        const kept = typeof c === 'string' ? c : visit(c, k, inside)
        return kept === undefined ? [] : [kept]
      }),
    }
  }
  return visit(root, 1, false)!
}
