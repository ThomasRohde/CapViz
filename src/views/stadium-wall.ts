import { path } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, draw as trace, sum } from '../scene/geometry.js'
import type { Arena, Crowd } from './stadium.js'
import type { Stand } from './stadium-bowl.js'
import type { Look } from './stadium-field.js'
import type { Queue, Seat } from './stadium-need.js'
import { drawn, levelOf } from './stadium-words.js'
import { decimal } from './view.js'
import type { Context } from './view.js'

/** The names of the domains on the outer wall. Each word is straight, so that it stays sharp. */
export function signs(c: Context, plan: Arena, blocks: readonly Crowd[], look: Look): Child[] {
  const { oval, depth, ring } = plan
  const out = depth + ring * 0.57,
    edge = depth + ring * 0.06
  const total = oval.length(out, 8)
  const list = blocks.flatMap(({ domain, seats }, i) => {
    if (!domain) return []
    const { from, to } = plan.blocks[i]
    const start = oval.length(out, from)
    const long = (oval.length(out, to) - start + total) % total || total
    // The number of bad seats has the same form in each block: "24 of 175".
    const bad = decimal(seats.filter((s) => s.bad).length) + ' of ' + decimal(seats.length)
    return [{ domain, from, to, middle: start + long / 2, long: long - 12, bad }]
  })
  const most = clamp(ring * 0.5, 10, 16)
  const both = (s: (typeof list)[number], size: number) =>
    s.long - size * 0.8 - c.text.width(s.bad, size, 500)
  /** The largest size at which almost all names fit in the room that they have. */
  const fitting = (least: number, room: (s: (typeof list)[number], size: number) => number) => {
    for (let size = most; size >= least; size -= 0.5) {
      const fit = list.filter((s) =>
        c.names(s.domain).some((w) => c.text.width(w, size, 700) <= room(s, size)),
      )
      if (fit.length >= list.length * 0.85) return size
    }
    return undefined
  }
  const full = fitting(Math.min(most, 12), both)
  const size = full ?? fitting(10.5, (s) => s.long) ?? Math.min(most, 10.5)
  return list.map((s) => {
    const { domain, middle } = s
    const whole = c.names(domain).find((w) => c.text.width(w, size, 700) <= both(s, size))
    const name = (full && whole) || c.title(domain, size, s.long, 700)
    const { x, y } = oval.spot(out, oval.at(out, middle))
    const start = oval.length(edge, s.from),
      round = oval.length(edge, 8)
    const band = (oval.length(edge, s.to) - start + round) % round || round
    return c.cap(
      domain,
      { x: x - 30, y: y - 10, width: 60, height: 20 },
      { 'data-group': 1 },
      path(trace(oval.points(edge, start + plan.aisle / 2, start + band - plan.aisle / 2), false), {
        fill: 'none',
        stroke: c.color(domain),
        'stroke-width': ring * 0.16,
      }),
      // A few letters of a name say nothing.
      (name.length > 5 || c.names(domain).includes(name)) &&
        words(c, plan, out, middle, name, full && whole ? s.bad : '', size, look.sign),
    )
  })
}

/** Words along a line behind the seats, with their middle at `middle`. The first text is strong. */
function words(
  c: Context,
  plan: Stand,
  out: number,
  middle: number,
  strong: string,
  plain: string,
  size: number,
  fill: string,
): Mark[] {
  const { oval } = plan
  const list = [
    ...strong.split(' ').map((w) => ({ w, weight: 700, gap: size * 0.26 })),
    ...(plain ? plain.split(' ') : []).map((w) => ({ w, weight: 500, gap: size * 0.26 })),
  ]
  if (plain) list[strong.split(' ').length - 1].gap = size * 0.8
  list[list.length - 1].gap = 0
  const wide = list.map((q) => c.text.width(q.w, size, q.weight))
  // Below the field, the words go the other way, so that nobody must read upside down.
  const { turn } = oval.spot(out, oval.at(out, middle))
  const way = turn > 5 && turn < 175 ? -1 : 1
  let at = middle - (way * (sum(wide) + sum(list.map((q) => q.gap)))) / 2
  return list.map(({ w, weight, gap }, i) => {
    const p = oval.spot(out, oval.at(out, at + (way * wide[i]) / 2))
    at += way * (wide[i] + gap)
    return c.label(0, size * 0.35, w, size, {
      transform:
        'translate(' +
        p.x.toFixed(1) +
        ' ' +
        p.y.toFixed(1) +
        ') rotate(' +
        (p.turn + way * 90).toFixed(1) +
        ')',
      'text-anchor': 'middle',
      'font-weight': weight,
      'fill-opacity': weight < 700 ? 0.8 : null,
      fill,
    })
  })
}

interface Fact {
  big: string
  text: string
}
/** The numbers for the four corners: top left, top right, bottom right and bottom left. */
export function facts(c: Context, q: Queue, first: readonly Seat[]): (Fact | undefined)[] {
  const bad = q.known.filter((s) => s.bad).length,
    empty = q.seats.length - q.known.length
  const same = drawn(q, first)
  return [
    {
      big: decimal(q.seats.length),
      text: (q.seats.length === 1 ? 'capability' : 'capabilities') + levelOf(c),
    },
    { big: decimal(bad), text: q.brief },
    empty ? { big: decimal(empty), text: 'empty seats: the ' + q.noun + ' is not known' } : undefined,
    same && {
      big: decimal(same.all.length - same.own),
      text: 'more with the same ' + q.noun + ' as number ' + first.length,
    },
  ]
}

/** Text in the four corners outside the round walls. Each line is as long as the wall permits. */
export function corners(c: Context, plan: Arena, facts: readonly (Fact | undefined)[]): Child[] {
  const radius = plan.oval.radius + plan.depth + plan.ring
  const size = clamp(radius * 0.13, 16, 36),
    small = clamp(size * 0.38, 9.5, 14)
  /** The length of a line whose far edge is `y` away from the edge of the drawing. */
  const room = (y: number) =>
    y < radius ? radius - Math.sqrt(Math.max(0, (radius + 9) ** 2 - (radius - y) ** 2)) : 0
  return facts.map((fact, i) => {
    if (!fact) return false
    const right = i === 1 || i === 2,
      low = i > 1
    const lines: string[] = []
    const words = fact.text.split(' ')
    // The lines at the top become shorter from the first to the last one, and at the bottom longer.
    for (let count = 1; count <= 6; count++) {
      lines.length = 0
      let k = 0
      for (let j = 0; j < count; j++) {
        const y = low ? small * 0.4 + (count - j) * small * 1.16 : size * 0.95 + (j + 1) * small * 1.16
        let line = ''
        while (k < words.length && c.text.width((line + ' ' + words[k]).trim(), small, 500) <= room(y))
          line = (line + ' ' + words[k++]).trim()
        lines.push(line)
      }
      if (k === words.length) break
      if (count === 6) return false
    }
    const x = right ? c.width - 2 : 2
    const tall = lines.length * small * 1.16
    const base = low ? c.height - tall - small * 0.75 : size * 0.8
    if (c.text.width(fact.big, size, 700) > room(low ? tall + size : size * 0.85)) return false
    const attrs = { 'text-anchor': right ? 'end' : null }
    return [
      c.label(x, base, fact.big, size, { ...attrs, 'font-weight': 700, fill: c.ink }),
      lines.map((l, j) =>
        c.label(x, base + small * 0.35 + (j + 1) * small * 1.16, l, small, {
          ...attrs,
          'font-weight': 500,
          fill: c.quiet,
        }),
      ),
    ]
  })
}
