import type { Label, Settings } from './types.js'

// Widths in thousandths of an em for the printable ASCII range, Arial-compatible.
const regular = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556,
  556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278,
  500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469,
  556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
  278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]
const bold = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556,
  556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278,
  556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584,
  556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556,
  333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
]

export function measureText(s: string, size: number, strong = false) {
  let units = 0
  const table = strong ? bold : regular
  for (const c of s.normalize('NFD')) {
    const cp = c.codePointAt(0)!
    units += table[cp - 32] ?? (/\p{Mark}|\u200D/u.test(c) ? 0 : cp >= 0x2e80 ? 1050 : 850)
  }
  return Math.ceil((units * size * 1.025) / 1000)
}
// Keep the fewest lines found by greedy wrapping. For ordinary phrases,
// choose the breaks with the least width variance among those packings.
// The small cap also bounds work on untrusted, paragraph-length names.
function balance(words: string[], lines: string[], width: number, measure: (value: string) => number) {
  if (
    lines.length < 2 ||
    lines.length > 6 ||
    words.length > 32 ||
    words.length <= lines.length ||
    words.some((word) => measure(word) > width)
  )
    return lines
  const target = measure(words.join(' ')) / lines.length
  let best = new Map([[0, { cost: 0, parts: [] as string[] }]])
  for (let row = 0; row < lines.length; row++) {
    const next = new Map<number, { cost: number; parts: string[] }>()
    for (const [start, prior] of best) {
      for (let end = start + 1; end <= words.length - (lines.length - row - 1); end++) {
        const line = words.slice(start, end).join(' ')
        const length = measure(line)
        if (length > width) break
        // Avoid a dangling connector, whichever side of the break it lands on.
        const dangling = /(?:^|\s)(?:&|and|or|of|to|for|in|the|de|et|y|og|und)$/iu.test(line)
        const loose = /^(?:&|and|or|et|y|og|und)\s/iu.test(line)
        const cost =
          prior.cost + ((length - target) / target) ** 2 + (dangling ? 0.11 : 0) + (loose ? 0.03 : 0)
        if (cost <= (next.get(end)?.cost ?? Infinity))
          next.set(end, { cost, parts: prior.parts.concat(line) })
      }
    }
    best = next
  }
  return best.get(words.length)?.parts ?? lines
}
export const hierarchyStyle = (o: Settings) =>
  !['initial', 'cohesion', 'guidesTrial', 'guides'].includes(o.revision)
export function labelFor(name: string, w: number, h: number, leaf: boolean, o: Settings): Label {
  const size = o.fontSize
  const lineHeight = Math.ceil(size * 1.16)
  const width = Math.max(0, w - 12),
    height = Math.max(0, (leaf ? h : o.titleHeight) - 4)
  const words = name.trim().split(/\s+/u)
  const measure = (s: string) => measureText(s, size, !leaf)
  let lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? line + ' ' + word : word
    if (measure(next) <= width) {
      line = next
      continue
    }
    if (line) lines.push(line)
    line = ''
    if (measure(word) <= width) {
      line = word
      continue
    }
    for (const char of word) {
      if (line && measure(line + char) > width) {
        lines.push(line)
        line = ''
      }
      line += char
    }
  }
  if (line) lines.push(line)
  if (hierarchyStyle(o)) lines = balance(words, lines, width, measure)
  const widths = lines.map(measure)
  return {
    lines,
    widths,
    size,
    lineHeight,
    box: { x: 6, y: 2, width, height },
    fits: lines.length * lineHeight <= height && widths.every((x) => x <= width),
  }
}
