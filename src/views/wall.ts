import type { Node } from '../model/types.js'
import { path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { Cards, em, weights } from './wall-cards.js'
import type { Piece } from './wall-cards.js'
import { WallPlan } from './wall-plan.js'
import type { Wall } from './wall-plan.js'
import type { Context } from './view.js'
import type { Marks } from './marks.js'

/** What a box says about its capability. */
export interface Paint {
  fill: string
  /** The value in a few letters. It stands in the box when there is room. */
  value?: string
}

/** The size of a value, for a name with the size 1, and the least gap between the two. */
const digits = { size: 0.88, gap: 0.5 }

/** The room that the marks of a capability can take beside its name. More kinds than this become signs without a count. */
const markRoom = 4.2
const markSize = 0.72

/** The room that a value and the marks need beside a name. Very long numbers get no room of their own. */
function tailOf(c: Context, paint: (node: Node) => Paint, marks: Marks): (node: Node) => number {
  const wide = c.atlas.leaves.map((l) => c.text.width(paint(l).value ?? '', 100, 700) / 100)
  const most = Math.max(...wide) * digits.size
  const value = most && most < 3 ? Math.round((most + digits.gap) * 100) / 100 : 0
  return (node) => {
    const own = marks.width(node, 100 * markSize, 100 * markRoom) / 100
    return value + (own ? Math.min(own, markRoom) + digits.gap : 0)
  }
}

/** The heights of the names are good for each size of the drawing, so they stay with the model. */
const cardsOf = (c: Context, paint: (node: Node) => Paint, marks: Marks) =>
  c.atlas.memo(
    [
      'wall',
      c.text.face.family,
      c.names(c.atlas.domains[0]).length,
      c.encoding.color,
      c.param('marks'),
      c.param('shows'),
    ].join('|'),
    () => new Cards(c.text, (n) => c.names(n)[0], tailOf(c, paint, marks)),
  )

/**
 * True when there are too many capabilities for boxes in boxes, or too many levels. Then a map of lists has
 * larger names, and it uses all of the page. Capabilities that all stand on one level have no lists: for them, equal
 * boxes are better.
 */
export function isWall(c: Context) {
  const { leaves, nodes, domains } = c.atlas
  if (domains.filter((d) => !d.children.length).length * 2 > leaves.length) return false
  const many = leaves.length > 200 || (leaves.length > 100 && nodes.some((n) => n.depth > 3))
  return many && !c.has('list') && (c.width * c.height) / leaves.length < 9000
}

/** A map for a wall: each capability with its full name, in lists. */
export function drawWall(c: Context, paint: (node: Node) => Paint, marks: Marks): Wall {
  const wall = c.keep(['wall', c.param('marks'), c.param('shows')].join(' '), () =>
    new WallPlan(cardsOf(c, paint, marks), c.atlas.domains, c.width, c.height).solve(),
  )
  for (const p of wall.pieces) c.add(piece(c, wall, p, paint, marks))
  return wall
}

function piece(c: Context, wall: Wall, p: Piece, paint: (node: Node) => Paint, marks: Marks): Mark {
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
    const small = size * digits.size
    const wide = value ? c.text.width(value, small, 700) : 0
    const side = em.side * size
    const base = y + (h + (lines.length - 1) * size * em.line) / 2 + size * 0.35
    const shown = !!value && last + wide + size * digits.gap <= w - 2 * side + 0.01
    const right = x + w - side - (shown ? wide + size * digits.gap : 0)
    return c.cap(
      node,
      box,
      {},
      rect(x, y, w, h, { rx: size * 0.22, fill, stroke: c.tint(hue, 0.55), 'stroke-width': size * 0.06 }),
      write(x + side, y, h, size, em.line, ink, weights.leaf),
      shown &&
        c.label(x + w - side, base, value!, small, { 'text-anchor': 'end', 'font-weight': 700, fill: ink }),
      marks.row(node, right, base - size * 0.32, size * markSize, size * markRoom, true),
    )
  }
  if (p.kind === 'domain') {
    // A domain with nothing inside is itself a capability, so its box has the colour of its value.
    const bar = node.children.length ? c.bar(node) : paint(node).fill
    const r = size * 0.5
    return c.cap(
      node,
      box,
      { 'data-group': 1 },
      rect(x, y, w, h, {
        ...{ rx: r, fill: node.children.length ? panel : bar },
        ...{ stroke: c.rim(hue), 'stroke-width': size * 0.1 },
      }),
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
      rect(x, y, w, size * 0.14, { fill: c.thin(hue, panel) }),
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

/**
 * What a larger page can show, in one sentence. It is empty when each name is here and large enough. The map with
 * boxes gives no size, because it has its own smallest names.
 */
export function wallFact(c: Context, size = Infinity): string {
  const { nodes, total, trail } = c.atlas
  const wider = (v: number) =>
    'A page that is ' +
    (Math.ceil(v * 10) / 10).toFixed(1).replace('.0', '') +
    ' times as wide and as high '
  if (nodes.length < total) {
    const need = Math.sqrt((total * 960_000) / c.view.paper! / (c.width * c.height))
    const last = trail.length + c.atlas.levels.length
    return need > 1 ? wider(need) + 'has room for all levels, down to level ' + last + '.' : ''
  }
  return size < readable * 0.8
    ? wider(readable / size) +
        'gives the lowest names ' +
        readable +
        ' pixels. Here they have only ' +
        size.toFixed(1) +
        '.'
    : ''
}
/** The height of a name that is easy to read from near: 6 points on paper. */
const readable = 8
