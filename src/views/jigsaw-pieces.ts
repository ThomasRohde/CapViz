import type { Node } from '../model/types.js'
import { contrast, mix } from '../scene/color.js'
import { clamp } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { exact, middleOf, saw, tipOf } from './jigsaw-cut.js'
import type { Blank, Piece } from './jigsaw-cut.js'
import type { Icon } from './jigsaw-facts.js'
import { iconPath } from './jigsaw-icons.js'
import { rowsIn } from './jigsaw-plan.js'
import type { Puzzle } from './jigsaw-plan.js'
import type { Context } from './view.js'

/** The colours of the table and of the pieces. */
export interface Tones {
  table: string
  shade: string
  tray: string
  rim: string
  ink: string
  soft: string
  /** The text in a hole. */
  gone: string
  /** What is printed on the table below a piece. A reader sees it only in a hole. */
  print: string
  /** The domain colour. It does not depend on the dark table, so it is the same as in other views. */
  hue: (node: Node) => string
  paper: (color: string) => string
  cut: (fill: string) => string
  sign: (color: string) => string
  /** The piece with the name of a domain. It is deeper than the others, but an own colour is exact. */
  head: (node: Node) => string
}

export function tonesOf(c: Context): Tones {
  const { dark } = c.theme
  // On paper, only the holes are dark. A dark table round the puzzle would need much ink.
  const paper = c.theme.name === 'print'
  const table = paper ? '#5F5650' : c.ground
  const light = paper ? '#FFFFFF' : c.ink
  const deep = '#0C1C24'
  const paperOf = (color: string) => (dark ? mix(color, deep, 0.42) : mix(color, '#FFFFFF', 0.62))
  return {
    table,
    shade: mix(table, '#000000', 0.42),
    tray: paper ? mix(c.ground, c.ink, 0.05) : mix(table, '#000000', 0.22),
    rim: paper ? mix(c.ground, c.ink, 0.35) : mix(table, '#000000', 0.45),
    ink: c.ink,
    soft: mix(c.ink, c.ground, 0.25),
    gone: mix(light, table, 0.25),
    print: mix(table, light, 0.42),
    hue: (node) => c.color(node),
    paper: paperOf,
    cut: (fill) => {
      const line = mix(fill, dark ? '#000000' : deep, dark ? 0.45 : 0.32)
      // On a piece that is almost black, only a pale line shows the cut.
      return contrast(line, fill) < 1.12 ? mix(fill, '#FFFFFF', 0.3) : line
    },
    sign: (color) => {
      const sign = dark ? mix(color, '#FFFFFF', 0.25) : color
      // The sign of a very pale or a very dark own colour does not show on paper of the same colour.
      const weak = c.given(color) && contrast(sign, paperOf(color)) < 1.9
      return weak ? c.thin(color, paperOf(color)) : sign
    },
    head: (node) => (node.domain.color ? c.color(node) : mix(c.color(node), deep, dark ? 0.2 : 0.3)),
  }
}

/** The full puzzle after the saw. */
export interface Cut {
  /** The pieces with the names of the domains, in the order of `puzzle.heads`. */
  heads: Piece[]
  /** For each capability the piece with its name, and the small pieces below it. */
  areas: { name: Piece; small: Piece[] }[]
}

/** Each name has room for two lines when the area is not very low. */
const nameHeight = (box: Box) => exact(clamp(box.height * 0.36, Math.min(23, box.height * 0.5), 84))
/** The space below the name, where the small pieces are. */
export const below = (box: Box): Box => {
  const y = exact(box.y + nameHeight(box))
  return { ...box, y, height: exact(exact(box.y + box.height) - y) }
}

/** Cut the full puzzle at one time, so that all neighbours share their edges. */
export function cutOf(puzzle: Puzzle, rows: (i: number, box: Box) => readonly number[], seed: string): Cut {
  const blanks: Blank[] = puzzle.heads.map(({ box }) => ({ box, rank: 1 }))
  const counts = puzzle.areas.map(({ box }, i) => {
    const rest = below(box)
    const small = rowsIn(rest, rows(i, rest))
    blanks.push({ box: { ...box, height: exact(rest.y - box.y) }, rank: 2 })
    blanks.push(...small.map((b) => ({ box: b, rank: 0 })))
    return small.length
  })
  const pieces = saw(blanks, seed)
  let at = puzzle.heads.length
  return {
    heads: pieces.slice(0, at),
    areas: counts.map((n) => {
      const [name, ...small] = pieces.slice(at, at + n + 1)
      at += n + 1
      return { name, small }
    }),
  }
}

/** The free part of a piece: the knobs of its neighbours take some of it. */
function inside(p: Piece): Box {
  const { x, y, width, height } = p.box
  let [x0, y0, x1, y1] = [x, y, x + width, y + height]
  for (const e of p.edges) {
    const top = tipOf(e)
    if (!top) continue
    const [a, b] = [e[0], e[e.length - 1]]
    // An edge at the left or at the right has the same `x` at both ends.
    if (Math.abs(a[0] - b[0]) < 0.01) {
      if (a[0] < x + width / 2) x0 = Math.max(x0, top[0])
      else x1 = Math.min(x1, top[0])
    } else if (Math.abs(top[0] - x - width / 2) < width * 0.3) {
      if (a[1] < y + height / 2) y0 = Math.max(y0, top[1] - 3)
      else y1 = Math.min(y1, top[1] + 3)
    }
  }
  return { x: x0 + 3, y: y0, width: x1 - x0 - 6, height: y1 - y0 }
}

const line = 0.8

/** A piece with the name of a domain and how much of it is complete. */
export function drawHead(c: Context, node: Node, piece: Piece, part: string, t: Tones): Mark {
  const fill = c.plate(t.head(node))
  const box = inside(piece)
  const name = c.name(node, {
    width: box.width,
    height: box.height - 18,
    max: clamp(Math.min(box.height * 0.27, box.width * 0.17), 11, 30),
    min: 9.5,
    weight: 700,
    lines: 4,
  })
  const small = clamp(name.size * 0.82, 10, 18)
  const both = name.height + small * 1.35 <= box.height
  const top = box.y + (box.height - name.height - (both ? small * 1.35 : 0)) / 2
  const mid = box.x + box.width / 2
  const text = { 'text-anchor': 'middle', fill: c.on(fill) }
  return c.cap(
    node,
    piece.box,
    { 'data-group': 1 },
    path(piece.d, { fill, stroke: t.cut(fill), 'stroke-width': line, 'data-mark': 1 }),
    c.lines(mid, top + name.size * 0.86, name.lines, name.size, name.leading, {
      'font-weight': 700,
      ...text,
    }),
    both &&
      c.text.width(part, small) <= box.width &&
      c.label(mid, top + name.height + small * 1.05, part, small, text),
  )
}

/** What a small piece shows. */
export interface Small {
  known: boolean
  /** The sign of its fact, or the signs of the facts that are missing. */
  icons: Icon[]
  /** The name of the fact and its value, for a piece with much room. */
  title?: string
  value?: string
}

/** The signs in the middle of a space, in one row or more, when they have room. */
function signs([mx, my]: Point, { width, height }: Box, icons: readonly Icon[], most: number) {
  if (!icons.length) return ''
  const across = Math.min(icons.length, Math.max(1, Math.round(Math.sqrt((icons.length * width) / height))))
  const down = Math.ceil(icons.length / across)
  const step = Math.min((width * 0.8) / across, (height * 0.8) / down)
  const r = Math.min(most, icons.length > 1 ? step * 0.36 : Math.min(width, height) * 0.27)
  if (r < 4.6) return ''
  const gap = Math.min(step, r * 3)
  return icons
    .map((icon, i) => {
      const row = Math.floor(i / across)
      const n = Math.min(across, icons.length - row * across)
      return iconPath(icon, mx + ((i % across) - (n - 1) / 2) * gap, my + (row - (down - 1) / 2) * gap, r)
    })
    .join('')
}

/** The text on a large piece: the kind of the fact with its sign, and the value. */
function words(c: Context, p: Piece, q: Small, ink: string): Mark[] {
  if (!q.value) return []
  const box = inside(p)
  const { width, height } = box
  const value = c.text.place(q.value, {
    width: width - 6,
    height: height * (q.title ? 0.32 : 0.7),
    max: clamp(height * (q.title ? 0.24 : 0.36), 11, 24),
    min: 10,
    weight: 700,
    lines: 2,
  })
  const mid = box.x + width / 2
  const middle = box.y + height / 2
  const text = { fill: ink, 'font-weight': 700 }
  if (!q.title) return [c.block(mid, middle, value, text)]
  const title = c.text.place(q.title, {
    width: width - 6,
    height: 20,
    max: clamp(height * 0.13, 10, 15),
    min: 10,
    lines: 1,
  })
  const r = clamp(height * 0.12, 5, 16)
  const top = middle - (r * 2.7 + title.height * 1.2 + value.height) / 2
  return [
    ...q.icons
      .slice(0, 1)
      .map((icon) => path(iconPath(icon, mid, top + r, r), { fill: ink, 'fill-rule': 'evenodd' })),
    c.block(mid, top + r * 2.7 + title.height / 2, title, { fill: ink }),
    c.block(mid, top + r * 2.7 + title.height * 1.2 + value.height / 2, value, text),
  ]
}

/** One capability: the piece with its name, and the small pieces that the model has. */
export function drawArea(
  c: Context,
  node: Node,
  place: Box,
  cut: { name: Piece; small: Piece[] },
  small: readonly Small[],
  /** The signs of the facts that no part of this capability has. */
  none: readonly Icon[],
  t: Tones,
  /** The outlines of the pieces that are not there. */
  holes: string[],
): Mark {
  const hue = t.hue(node)
  const [fill, paper] = [c.plate(hue), t.paper(hue)]
  let known = '',
    onPieces = '',
    onTable = ''
  const texts: Mark[] = []
  cut.small.forEach((p, i) => {
    const q = small[i]
    if (q.known) known += p.d
    else holes.push(p.d)
    if (q.value) texts.push(...words(c, p, q, q.known ? c.on(paper) : t.gone))
    else if (q.known) onPieces += signs(middleOf(p), p.box, q.icons, 16)
    else onTable += signs(middleOf(p), p.box, q.icons, 13)
  })
  if (none.length) {
    const box = below(place)
    onTable += signs([box.x + box.width / 2, box.y + box.height / 2], box, none, 11)
  }
  const free = inside(cut.name)
  const fit = c.name(node, {
    width: free.width,
    height: cut.name.box.height - 2,
    max: clamp(cut.name.box.height * 0.46, 11, 26),
    min: 9.5,
    weight: 600,
    lines: 3,
  })
  return c.cap(
    node,
    place,
    {},
    path(cut.name.d, { fill, stroke: t.cut(fill), 'stroke-width': line, 'data-mark': 1 }),
    known && path(known, { fill: paper, stroke: t.cut(paper), 'stroke-width': line }),
    onPieces && path(onPieces, { fill: t.sign(hue), 'fill-rule': 'evenodd' }),
    onTable && path(onTable, { fill: t.print, 'fill-rule': 'evenodd' }),
    texts,
    c.block(free.x + free.width / 2, cut.name.box.y + cut.name.box.height / 2, fit, {
      'font-weight': 600,
      fill: c.on(fill),
    }),
  )
}
