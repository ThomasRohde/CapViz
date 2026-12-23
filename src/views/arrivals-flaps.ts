import { h, n, path } from '../scene/node.js'
import type { Attrs, Mark } from '../scene/node.js'
import { clamp, range } from '../scene/geometry.js'

/** The colours of the board. They are the same in each theme, because the board is a real thing. */
export const board = {
  ground: '#0E1012',
  upper: '#2B2F33',
  lower: '#23272A',
  pin: '#4A5056',
  letter: '#F6F3EA',
  quiet: '#9BA3A8',
  wait: '#FFC23D',
}

/** The size of one flap: its width with the space beside it, and its height. */
export interface Flap {
  step: number
  width: number
  height: number
  letter: number
}

export const flapOf = (step: number, wide: (size: number) => number): Flap => {
  const width = step - Math.max(1, step * 0.09)
  const height = Math.round(step * 1.62)
  // The widest letter must stay inside its flap.
  let letter = height * 0.88
  while (wide(letter) > step + 1 && letter > 6) letter -= 0.25
  return { step, width, height, letter }
}

const half = (f: Flap, x: number, y: number, up: boolean) => {
  const r = Math.min(2.4, f.width * 0.13),
    tall = f.height / 2
  const [w, v] = [n(f.width - 2 * r), n(tall - r)]
  const q = n(r)
  return up
    ? 'M' +
        n(x) +
        ' ' +
        n(y + tall) +
        'v-' +
        v +
        'q0-' +
        q +
        ' ' +
        q +
        '-' +
        q +
        'h' +
        w +
        'q' +
        q +
        ' 0 ' +
        q +
        ' ' +
        q +
        'v' +
        v +
        'z'
    : 'M' +
        n(x) +
        ' ' +
        n(y + tall) +
        'v' +
        v +
        'q0 ' +
        q +
        ' ' +
        q +
        ' ' +
        q +
        'h' +
        w +
        'q' +
        q +
        ' 0 ' +
        q +
        '-' +
        q +
        'v-' +
        v +
        'z'
}

/** The two halves of some flaps in a row. A colour gives the upper half, and the lower half is darker. */
export function flaps(
  f: Flap,
  x: number,
  y: number,
  count: number,
  upper: string,
  lower: string,
  attrs: Attrs = {},
): Mark[] {
  const all = (up: boolean) =>
    range(count)
      .map((i) => half(f, x + i * f.step, y, up))
      .join('')
  return [path(all(true), { fill: upper, ...attrs }), path(all(false), { fill: lower })]
}

/** The line and the two pins of the hinge, on top of the letters. */
export function hinges(f: Flap, x: number, y: number, count: number): Mark[] {
  const m = y + f.height / 2
  const pin = Math.max(1, f.width * 0.09),
    tall = Math.max(2, f.height * 0.15)
  const cells = range(count)
  return [
    path(cells.map((i) => 'M' + n(x + i * f.step) + ' ' + n(m) + 'h' + n(f.width)).join(''), {
      stroke: board.ground,
      'stroke-width': Math.max(0.5, f.height * 0.034),
      // On small flaps a full line looks as if it deletes the word.
      'stroke-opacity': clamp((f.height - 4) / 36, 0.3, 1),
      fill: 'none',
    }),
    path(
      cells
        .flatMap((i) => [x + i * f.step, x + i * f.step + f.width - pin])
        .map((u) => 'M' + n(u) + ' ' + n(m - tall / 2) + 'h' + n(pin) + 'v' + n(tall) + 'h-' + n(pin) + 'z')
        .join(''),
      { fill: board.pin },
    ),
  ]
}

/** One word on the board. It is one text, and each letter has the middle of its flap as its place. */
export function letters(
  f: Flap,
  x: number,
  y: number,
  text: string,
  fill: string,
  attrs: Attrs = {},
): Mark {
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
    text,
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
