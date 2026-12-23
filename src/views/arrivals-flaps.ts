import { h, n, path } from '../scene/node.js'
import type { Attrs, Child, Mark } from '../scene/node.js'
import { clamp, range } from '../scene/geometry.js'

/** The colours of the board. They are the same in each theme, because the board is a real thing. */
export const board = {
  ground: '#0E1012',
  upper: '#2B2F33',
  lower: '#23272A',
  pin: '#4A5056',
  /** For a time that is the same as in the line above. */
  again: '#8F979C',
  letter: '#F6F3EA',
  /** For what is normal, so that the problems stand out. */
  calm: '#C3C8C8',
  quiet: '#9BA3A8',
  wait: '#FFC23D',
}

/** The size of one flap with a letter: its width with the space beside it, and its height. */
export interface Flap {
  step: number
  width: number
  height: number
  /** The size of the letters. */
  letter: number
  /** The width of a text at this size. */
  wide: (text: string) => number
}

/** The size of the letters in steps. A step is the width of one flap. */
export const tall = 1.72

/** The letters are tall and near each other, so that a name reads as a word. */
export const flapOf = (step: number, wide: (text: string, size: number) => number): Flap => {
  const letter = step * tall
  return {
    step,
    width: step - Math.max(1, step * 0.08),
    height: Math.round(step * 2.1),
    letter,
    wide: (text) => wide(text, letter),
  }
}

/** One half of a flap, with round corners at its outer side. */
const half = (f: Flap, x: number, y: number, width: number, up: boolean) => {
  const r = Math.min(2.4, f.width * 0.16),
    high = f.height / 2
  const [w, v, q] = [n(width - 2 * r), n(high - r), n(r)]
  const side = up ? '-' : ''
  return (
    `M${n(x)} ${n(y + high)}v${side}${v}q0 ${side}${q} ${q} ${side}${q}h${w}` +
    `q${q} 0 ${q} ${up ? '' : '-'}${q}v${up ? '' : '-'}${v}z`
  )
}

/** A place on the board: some flaps with one letter, or one wide flap with a whole word. */
export interface Slot {
  x: number
  width: number
  /** The number of letters. Without it, the slot is one wide flap. */
  cells?: number
}
const each = (f: Flap, s: Slot) =>
  s.cells === undefined
    ? [{ x: s.x, width: s.width }]
    : range(s.cells).map((i) => ({ x: s.x + i * f.step, width: f.width }))

/** The two halves of the flaps. The lower half is darker. */
export function flaps(
  f: Flap,
  s: Slot,
  y: number,
  upper: string,
  lower: string,
  attrs: Attrs = {},
): Mark[] {
  const all = (up: boolean) =>
    each(f, s)
      .map((c) => half(f, c.x, y, c.width, up))
      .join('')
  return [path(all(true), { fill: upper, ...attrs }), path(all(false), { fill: lower })]
}

/** The line and the two pins of the hinge, on top of the letters. */
export function hinges(f: Flap, s: Slot, y: number): Mark[] {
  const m = y + f.height / 2
  const pin = Math.max(1, f.width * 0.1),
    long = Math.max(2, f.height * 0.14)
  const cells = each(f, s)
  return [
    path(cells.map((c) => 'M' + n(c.x) + ' ' + n(m) + 'h' + n(c.width)).join(''), {
      stroke: board.ground,
      'stroke-width': Math.max(0.5, f.height * 0.032),
      // On small flaps a full line looks as if it deletes the word.
      'stroke-opacity': clamp((f.height - 4) / 40, 0.3, 1),
      fill: 'none',
    }),
    path(
      cells
        .flatMap((c) => [c.x, c.x + c.width - pin])
        .map((u) => 'M' + n(u) + ' ' + n(m - long / 2) + 'h' + n(pin) + 'v' + n(long) + 'h-' + n(pin) + 'z')
        .join(''),
      { fill: board.pin },
    ),
  ]
}

/**
 * One word on the board. It is one text, and each letter has the middle of its flap as its place. The
 * wide letters become as narrow as a flap, as in all type for boards.
 */
export function letters(
  f: Flap,
  x: number,
  y: number,
  text: string,
  fill: string,
  attrs: Attrs = {},
): Mark {
  const narrow = (word: string) =>
    f.wide(word[0]) > f.step * 0.97
      ? h(
          'tspan',
          { textLength: n([...word].length * f.step * 0.97), lengthAdjust: 'spacingAndGlyphs' },
          word,
        )
      : word
  // Parts of the word with the same letter two times stay together.
  const parts: Child[] = (text.match(/(.)\1*/gsu) ?? []).map(narrow)
  return h(
    'text',
    {
      x: [...text].map((_, i) => n(x + i * f.step + f.width / 2)).join(' '),
      y: y + f.height / 2 + f.letter * 0.35,
      'text-anchor': 'middle',
      'font-size': f.letter,
      'font-weight': 600,
      fill,
      ...attrs,
    },
    parts,
  )
}

/** A name that is not longer than its field. */
export const shorten = (text: string, count: number) => {
  const all = [...text]
  return all.length <= count
    ? text
    : all
        .slice(0, count - 1)
        .join('')
        .trimEnd() + '…'
}
