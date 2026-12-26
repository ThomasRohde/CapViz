import { systemFonts, TextTools } from '../scene/text.js'
import type { Face } from '../scene/text.js'

/**
 * The width of fonts next to Arial. CapViz cannot read the fonts of a computer, so it needs these numbers to
 * know where a line ends. They are for English text and a little too wide on purpose: a text that is smaller
 * than its place looks correct, and a text that is too wide does not.
 */
const known: Readonly<Record<string, number>> = {
  aptos: 1.03,
  'aptos display': 0.99,
  'aptos narrow': 0.92,
  arial: 1,
  'arial black': 1.24,
  'arial narrow': 0.83,
  avenir: 1.03,
  'avenir next': 1.04,
  barlow: 0.95,
  'barlow semi condensed': 0.87,
  bookman: 1.1,
  calibri: 0.91,
  cambria: 0.98,
  candara: 0.96,
  'century gothic': 1.12,
  'comic sans ms': 1.08,
  consolas: 1.13,
  constantia: 0.98,
  corbel: 0.95,
  'courier new': 1.24,
  'dm sans': 1.05,
  'franklin gothic book': 0.95,
  'franklin gothic medium': 0.97,
  futura: 1.03,
  garamond: 0.88,
  georgia: 1.02,
  'gill sans mt': 0.95,
  'gill sans nova': 0.95,
  helvetica: 1,
  'helvetica neue': 1.01,
  'ibm plex sans': 1.04,
  impact: 0.95,
  inter: 1.08,
  lato: 0.99,
  'liberation sans': 1,
  'lucida sans unicode': 1.12,
  montserrat: 1.17,
  'noto sans': 1.07,
  'nunito sans': 1.03,
  'open sans': 1.08,
  oswald: 0.86,
  palatino: 1,
  'palatino linotype': 1,
  poppins: 1.15,
  'proxima nova': 1,
  raleway: 1.06,
  roboto: 1.01,
  'roboto condensed': 0.9,
  rockwell: 1.03,
  'segoe ui': 1.02,
  'source sans pro': 0.95,
  'source sans 3': 0.95,
  tahoma: 1.01,
  'times new roman': 0.92,
  'trebuchet ms': 1.02,
  'tw cen mt': 0.93,
  verdana: 1.17,
  'work sans': 1.1,
}
/** The words for a weight. `Segoe UI Semibold` is a little wider than `Segoe UI`. */
const weights =
  /[\s-]+(thin|hairline|extra ?light|ultra ?light|light|semi ?light|regular|normal|text|roman|medium|semi ?bold|demi ?bold|demi|bold|extra ?bold|black|heavy|pro|std|lt)$/i

/** What CapViz takes for a font that it does not know. Most fonts of a company are not wider than this. */
export const unknownWidth = 1.12

/** The width of a font next to Arial, and `undefined` for a font that CapViz does not know. */
export function widthOf(font: string): number | undefined {
  let name = font.trim().toLowerCase()
  let more = 1
  while (!(name in known) && weights.test(name)) {
    if (/semi ?bold|demi|medium|bold|black|heavy/.test(weights.exec(name)![1])) more = 1.05
    name = name.replace(weights, '')
  }
  return name in known ? known[name] * more : undefined
}

/** A name of a font that is safe inside a style. */
const clean = (font: string) => font.replace(/[^\p{L}\p{N} _.&+-]/gu, '').trim()

/**
 * A font for the drawing. Where a computer does not have it, Arial takes its place, so its text never counts
 * as narrower than Arial.
 */
export function faceFor(font: string): Face {
  const name = clean(font)
  const wide = Math.max(1, widthOf(name) ?? unknownWidth)
  const { family, width } = systemFonts.body
  if (!name || /^(arial|helvetica)$/i.test(name)) return systemFonts.body
  return {
    family: `'${name}', ` + family,
    width: (text, size, weight) => width(text, size, weight) * wide,
  }
}

/** How a text looks, for its width. The sizes are points. */
export interface Print {
  font: string
  bold?: boolean
  /** The program shows the text in capital letters. */
  caps?: boolean
}

/** How many lines a text takes in a place with this width, in points. */
export function linesOf(text: string, size: number, room: number, look: Print): number {
  const factor = widthOf(look.font) ?? unknownWidth
  const tools = new TextTools({
    family: look.font,
    width: (t, s, w) => systemFonts.body.width(look.caps ? t.toUpperCase() : t, s, w) * factor,
  })
  const weight = look.bold ? 700 : 400
  return text
    .split('\n')
    .flatMap((line) => {
      const lines = tools.wrap(line, size, room, weight)
      return lines.length ? lines : ['']
    })
    .reduce((sum, l) => sum + Math.max(1, Math.ceil(tools.width(l, size, weight) / room)), 0)
}

/** A text that fits: the complete one, or its first words with an ellipsis. */
export function cutAtWord(text: string, fits: (text: string) => boolean): string {
  if (fits(text)) return text
  const longest = (parts: readonly string[], between: string) => {
    let [few, many] = [0, parts.length - 1]
    const start = (n: number) =>
      parts
        .slice(0, n)
        .join(between)
        .replace(/[\s,;:.(–-]+$/, '') + '…'
    while (few < many) {
      const n = (few + many + 1) >> 1
      if (fits(start(n))) few = n
      else many = n - 1
    }
    return few ? start(few) : undefined
  }
  // One word can be longer than the place. Then its first letters stay.
  return longest(text.split(/\s+/), ' ') ?? longest([...text], '') ?? text
}

/** The first size of the list that `fits`, or the last one. */
export const sizeFor = (sizes: readonly number[], fits: (size: number) => boolean) =>
  sizes.find(fits) ?? sizes[sizes.length - 1]
/** The sizes from the largest to the smallest, in whole points. */
export const sizesFrom = (most: number, least: number) => [
  most,
  ...Array.from(
    { length: Math.max(0, Math.ceil(most) - Math.ceil(least)) },
    (_, i) => Math.ceil(most) - 1 - i,
  ),
]

/** The largest text that fits in a place, and the sentences that have room. The place is in inches. */
export function fitList(
  texts: readonly string[],
  place: { width: number; height: number },
  sizes: readonly number[],
  font = 'Arial',
  /** The space after each sentence, in points. */
  gap = 9,
) {
  const face = systemFonts.body
  const factor = widthOf(font) ?? unknownWidth
  const width = place.width * 72 * 0.96
  const tall = (list: readonly string[], size: number) =>
    list.reduce((sum, t) => {
      let lines = 1,
        used = 0
      for (const word of t.split(/\s+/)) {
        const w = face.width(word + ' ', size, 400) * factor
        if (used && used + w > width) {
          lines++
          used = 0
        }
        used += w
      }
      return sum + lines * size * 1.2 + gap
    }, 0)
  const room = place.height * 72
  const shown = [...texts]
  for (;;) {
    for (const size of sizes) if (tall(shown, size) <= room) return { size, shown }
    if (shown.length < 2) return { size: sizes[sizes.length - 1], shown }
    // The last sentence can tell how many names are not here. It stays, and counts also the name that goes away now.
    const rest = /^And ([\d,]+) more\.$/.exec(shown[shown.length - 1])
    if (!rest) shown.pop()
    else {
      const left = Number(rest[1].replaceAll(',', '')) + 1
      shown.splice(-2, 2, `And ${left.toLocaleString('en-GB')} more.`)
    }
  }
}
