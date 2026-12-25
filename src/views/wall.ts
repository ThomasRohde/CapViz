import type { Node } from '../model/types.js'
import { path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { Cards, em, weights } from './wall-cards.js'
import type { Piece } from './wall-cards.js'
import { WallPlan } from './wall-plan.js'
import type { Wall } from './wall-plan.js'
import type { Context } from './view.js'

/** What a box says about its capability. */
export interface Paint {
  fill: string
  /** The value in a few letters. It stands in the box when there is room. */
  value?: string
}

/** The heights of the names are good for each size of the drawing, so they stay with the model. */
const cardsOf = (c: Context) =>
  c.atlas.memo(
    ['wall', c.text.face.family, c.names(c.atlas.domains[0]).length].join('|'),
    () => new Cards(c.text, (n) => c.names(n)[0]),
  )

/**
 * True when there are too many capabilities for boxes in boxes, or too many levels. Then a map of lists has
 * larger names, and it uses all of the page.
 */
export function isWall(c: Context) {
  const { leaves, nodes } = c.atlas
  const many = leaves.length > 200 || (leaves.length > 100 && nodes.some((n) => n.depth > 3))
  return many && !c.has('list') && (c.width * c.height) / leaves.length < 9000
}

/** A map for a wall: each capability with its full name, in lists. */
export function drawWall(c: Context, paint: (node: Node) => Paint): Wall {
  const wall = c.keep('wall', () => new WallPlan(cardsOf(c), c.atlas.domains, c.width, c.height).solve())
  for (const p of wall.pieces) c.add(piece(c, wall, p, paint))
  return wall
}

function piece(c: Context, wall: Wall, p: Piece, paint: (node: Node) => Paint): Mark {
  const { size } = wall
  const { node, x, y, width: w, height: h, lines } = p
  const box = { x, y, width: w, height: h }
  const hue = c.color(node)
  const panel = c.tint(hue, 0.84)
  const write = (
    left: number,
    top: number,
    high: number,
    large: number,
    line: number,
    fill: string,
    weight: number,
  ) =>
    c.lines(
      left,
      top + (high - (lines.length - 1) * large * line) / 2 + large * 0.35,
      lines,
      large,
      large * line,
      { 'font-weight': weight, fill },
    )

  if (p.kind === 'leaf') {
    const { fill, value } = paint(node)
    const ink = c.on(fill)
    const last = c.text.width(lines[lines.length - 1], size, weights.leaf)
    const small = size * 0.88
    const wide = value ? c.text.width(value, small, 700) : 0
    const side = em.side * size
    const base = y + (h + (lines.length - 1) * size * em.line) / 2 + size * 0.35
    return c.cap(
      node,
      box,
      {},
      rect(x, y, w, h, { rx: size * 0.22, fill, stroke: c.tint(hue, 0.55), 'stroke-width': size * 0.06 }),
      write(x + side, y, h, size, em.line, ink, weights.leaf),
      !!value &&
        last + wide + size * 0.5 < w - 2 * side &&
        c.label(x + w - side, base, value, small, { 'text-anchor': 'end', 'font-weight': 700, fill: ink }),
    )
  }
  if (p.kind === 'domain') {
    const bar = c.plate(c.shade(hue, c.theme.dark ? 0 : 0.25))
    const r = size * 0.5
    return c.cap(
      node,
      box,
      { 'data-group': 1 },
      rect(x, y, w, h, { rx: r, fill: panel }),
      path(
        'M' +
          [x, y + p.head].map(f).join(' ') +
          'V' +
          f(y + r) +
          'q0 ' +
          f(-r) +
          ' ' +
          f(r) +
          ' ' +
          f(-r) +
          'H' +
          f(x + w - r) +
          'q' +
          f(r) +
          ' 0 ' +
          f(r) +
          ' ' +
          f(r) +
          'V' +
          f(y + p.head) +
          'z',
        { fill: bar },
      ),
      write(x + (em.edge + em.card) * size, y, p.head, p.size, em.far, c.on(bar), weights.domain),
    )
  }
  if (p.kind === 'group')
    return c.cap(
      node,
      box,
      { 'data-group': 1 },
      rect(x, y, w, size * 0.14, { fill: hue }),
      write(x, y + size * 0.2, p.head - size * 0.5, p.size, em.far, c.tone(hue, panel), weights.group),
    )
  if (p.kind === 'card')
    return c.cap(
      node,
      box,
      { 'data-group': 1 },
      rect(x, y, w, h, { rx: size * 0.35, fill: c.theme.surface }),
      write(
        x + em.card * size + em.side * size * 0.3,
        y + size * 0.1,
        p.head,
        p.size,
        em.line,
        c.tone(hue, c.theme.surface),
        weights.card,
      ),
    )
  return c.cap(
    node,
    box,
    { 'data-group': 1 },
    rect(x + size * 0.14, y + p.head, size * 0.12, h - p.head, { fill: c.tint(hue, 0.35) }),
    write(x + size * 0.14, y + size * 0.1, p.head, size, em.line, c.ink, weights.title),
  )
}
const f = (v: number) => String(Math.round(v * 100) / 100)

/** What a larger page can show, in one sentence. It is empty when each name is here and large enough. */
export function wallFact(c: Context, size: number): string {
  const { nodes, total, full, trail } = c.atlas
  const times = (v: number) => (Math.ceil(v * 10) / 10).toFixed(1).replace('.0', '') + ' times'
  if (nodes.length < total) {
    const need = Math.sqrt((total * 960_000) / c.view.paper! / (c.width * c.height))
    const last = full.levels.length
    return need > 1
      ? 'All levels down to level ' +
          Math.max(last, trail.length + c.atlas.levels.length) +
          ' fit with readable names on a page that is ' +
          times(need) +
          ' as wide and as high.'
      : ''
  }
  return size < readable * 0.8
    ? 'The lowest names are only ' +
        size.toFixed(1) +
        ' pixels high on this page. On a page that is ' +
        times(readable / size) +
        ' as wide and as high, they have ' +
        readable +
        ' pixels.'
    : ''
}
/** The height of a name that is easy to read from near: 6 points on paper. */
const readable = 8
