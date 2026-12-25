import type { Node } from '../model/types.js'
import { g, n, path } from '../scene/node.js'
import type { Attrs, Child, Mark } from '../scene/node.js'
import { clamp, draw as trace, range } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import type { Arena } from './stadium.js'
import type { Place, Spot } from './stadium-bowl.js'
import { chair, toneOf } from './stadium-field.js'
import type { Look } from './stadium-field.js'
import type { Queue, Seat } from './stadium-need.js'
import type { Context } from './view.js'

/** The edges of the rows, and the stairs between the blocks. */
export function steps(plan: Arena, look: Look): Child[] {
  const { oval, rows, deep, aisle, depth, blocks } = plan
  return [
    range(rows - 1).map((i) =>
      path(oval.path((i + 1) * deep), { fill: 'none', stroke: look.step, 'stroke-width': 1.2 }),
    ),
    aisle > 0 &&
      path(
        blocks
          .map(({ from }) => {
            const a = oval.spot(1, from),
              b = oval.spot(depth, from)
            return trace(
              [
                [a.x, a.y],
                [b.x, b.y],
              ],
              false,
            )
          })
          .join(''),
        { fill: 'none', stroke: look.track, 'stroke-width': aisle * 0.62, 'stroke-dasharray': '2.6 1.6' },
      ),
  ]
}

/** One seat. A large one has the name of its capability, and one of a middle size has its need. */
export function place(
  c: Context,
  look: Look,
  q: Queue,
  plan: Arena,
  s: Seat,
  at: Place,
  number?: number,
): Mark {
  const { depth } = plan.seat
  const width = Math.min(plan.seat.width, at.most)
  const size = Math.max(width, depth)
  const box = { x: at.x - size / 2, y: at.y - size / 2, width: size, height: size }
  const tone = number ? look.shirt : s.need === undefined ? look.stand : toneOf(look, s.need / q.top)
  const text = depth >= 21
  const fill = text ? c.plate(tone) : tone
  const seat = path(chair(at.x, at.y, at.turn, width, depth), {
    fill,
    stroke: s.need === undefined ? look.empty : null,
    'data-mark': 1,
  })
  const ink = { 'text-anchor': 'middle', 'font-weight': 700, fill: number ? look.number : c.on(fill) }
  if (depth >= 46 && plan.seat.width >= 46) {
    const top = number ? 14 : 0
    const known = c.keep('names in seats', () => new Map<string, Fitted | undefined>())
    const key = s.node.id + (number ? ' with a number' : '') + ' at ' + box.x + ' ' + box.y
    if (!known.has(key)) known.set(key, nameIn(c, s.node, at.turn, width, depth, top))
    const name = known.get(key)
    // The field has the full name, so a seat of the line-up without room shows only its number.
    if (!name) return c.cap(s.node, box, {}, seat, numberOf(c, q, s, at, number, ink))
    return c.cap(
      s.node,
      box,
      {},
      seat,
      g(
        { transform: 'rotate(' + tilt(at.turn).toFixed(1) + ' ' + n(at.x) + ' ' + n(at.y) + ')' },
        !!number && c.label(at.x, at.y - name.height / 2 + 5, String(number), 14, ink),
        c.block(at.x, at.y + top / 2 + (number ? 1 : 0), name, { ...ink, 'font-weight': 600 }),
      ),
    )
  }
  const word = number
    ? plan.pins
      ? ''
      : String(number)
    : text && s.need !== undefined
      ? q.number(s.need)
      : ''
  const high = number ? clamp(width * 0.7, 9.5, 15) : clamp(width * 0.36, 9.5, 13)
  const fits = !!number || c.text.width(word, high, 500) < width - 5
  return c.cap(
    s.node,
    box,
    {},
    seat,
    word !== '' &&
      fits &&
      c.label(at.x, at.y + high * 0.35, word, high, { ...ink, 'font-weight': number ? 700 : 500 }),
  )
}

/** A large seat without room for its name: the place in the line-up, or the need. */
function numberOf(c: Context, q: Queue, s: Seat, at: Place, number: number | undefined, ink: Attrs): Child {
  if (number) return c.label(at.x, at.y + 7, String(number), 20, ink)
  return s.need !== undefined && c.label(at.x, at.y + 4.5, q.number(s.need), 13, { ...ink, 'font-weight': 500 })
}

/** The smallest turn that puts a line of text along one of the sides of a seat, from -45 to 45 degrees. */
const tilt = (turn: number) => turn - 90 * Math.round(turn / 90)

/** A name inside a seat, along its sides. A few letters of a name say nothing, so it is whole or absent. */
function nameIn(
  c: Context,
  node: Node,
  turn: number,
  width: number,
  depth: number,
  top: number,
): Fitted | undefined {
  // Beside the field, the width of a seat goes from the top to the bottom.
  const upright = Math.round(turn / 90) % 2 !== 0
  const [wide, high] = upright ? [width, depth] : [depth, width]
  const room = {
    width: wide - 4,
    height: high * 0.88 - top,
    max: clamp(Math.min(width, depth) * 0.18, 10, 18),
    min: 9.5,
    weight: 600,
  }
  const names = c.names(node)
  const fit = c.text.fit(names, room)
  if (fit) return fit
  return [...names]
    .reverse()
    .map((name) => c.text.place(name, room))
    .find((f) => !f.cut)
}

/**
 * The numbers of the line-up beside the field, when the seats are too small for them. Each one is as near to
 * its seat as the other numbers permit, and a short line goes to the seat.
 */
export function pins(c: Context, plan: Arena, seats: readonly Spot[]): Child[] {
  const { oval, track } = plan
  const out = -track * 0.5
  const all = oval.length(out, 8)
  const size = 9.5
  const list = seats
    .map((seat, i) => ({ seat, text: String(i + 1), at: oval.length(out, oval.near(seat)) }))
    .sort((a, b) => a.at - b.at)
  const gap = c.text.width('00', size, 700) + 3
  // Numbers that are too near push each other away, a little at each step.
  for (let step = 0; step < 60 && list.length > 1; step++)
    list.forEach((a, i) => {
      const b = list[(i + 1) % list.length]
      const lack = gap - ((((b.at - a.at) % all) + all) % all)
      if (lack <= 0 || lack > gap) return
      a.at -= lack / 2
      b.at += lack / 2
    })
  return list.map(({ seat, text, at }) => {
    const p = oval.spot(out, oval.at(out, at))
    const t = (p.turn * Math.PI) / 180
    const [x, y] = [p.x + Math.cos(t) * track * 0.42, p.y + Math.sin(t) * track * 0.42]
    return [
      path(
        trace(
          [
            [x, y],
            [seat.x, seat.y],
          ],
          false,
        ),
        { fill: 'none', stroke: c.ink, 'stroke-width': 1 },
      ),
      c.label(p.x, p.y + size * 0.35, text, size, {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: c.ink,
      }),
    ]
  })
}
