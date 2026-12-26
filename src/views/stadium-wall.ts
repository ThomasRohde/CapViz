import { line, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, draw as trace, sum } from '../scene/geometry.js'
import type { Arena, Crowd } from './stadium.js'
import type { Stand } from './stadium-bowl.js'
import type { Look } from './stadium-field.js'
import type { Queue, Seat } from './stadium-need.js'
import { drawn, levelOf } from './stadium-words.js'
import { decimal } from './view.js'
import type { Context } from './view.js'

/**
 * The names of the domains on the outer wall. Each word is straight, so that it stays sharp. `counted` is true when the
 * wall also has the numbers, because a small picture has no room for them and the legend must not explain them then.
 */
export function signs(
  c: Context,
  plan: Arena,
  blocks: readonly Crowd[],
  look: Look,
): { marks: Child[]; counted: boolean } {
  const { oval, depth, ring } = plan
  const out = depth + ring * 0.57,
    edge = depth + ring * 0.06
  const total = oval.length(out, 8)
  const list = blocks.flatMap(({ domain, seats }, i) => {
    if (!domain) return []
    const { from, to } = plan.blocks[i]
    const start = oval.length(out, from)
    const long = (oval.length(out, to) - start + total) % total || total
    // A block of empty seats has no number, because nobody knows it.
    const known = seats.some((s) => s.need !== undefined)
    const bad = known ? decimal(seats.filter((s) => s.bad).length) : ''
    return [{ domain, from, to, middle: start + long / 2, long: long - 12, bad }]
  })
  // On a slide, the words of the wall are as large as each other name, or a name of one word goes away there.
  const { floor } = c.text
  const most = Math.max(clamp(ring * 0.5, 10, 16), floor)
  const both = (s: (typeof list)[number], size: number) =>
    s.long - size * 1.7 - c.text.width(s.bad, size, 700)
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
  const full = fitting(Math.min(most, Math.max(12, floor)), both)
  const least = Math.max(10.5, floor)
  const size = full ?? fitting(least, (s) => s.long) ?? Math.min(most, least)
  let counted = false
  const marks = list.map((s) => {
    const { domain, middle } = s
    const whole = c.names(domain).find((w) => c.text.width(w, size, 700) <= both(s, size))
    const name = (full && whole) || c.title(domain, size, s.long, 700)
    const bad = full && whole ? s.bad : ''
    counted ||= plated(bad)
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
        stroke: c.thin(c.color(domain)),
        'stroke-width': ring * 0.16,
      }),
      // A few letters of a name say nothing.
      (name.length > 5 || c.names(domain).includes(name)) &&
        words(c, plan, out, middle, name, bad, size, look),
    )
  })
  return { marks, counted }
}
/** A zero is not a problem, so it has no plate. */
const plated = (number: string) => number !== '' && number !== '0'

/** Words along a line behind the seats, with their middle at `middle`. The number has the colour of the corner. */
function words(
  c: Context,
  plan: Stand,
  out: number,
  middle: number,
  name: string,
  number: string,
  size: number,
  look: Look,
): Mark[] {
  const { oval } = plan
  const list = name.split(' ').map((w) => ({ w, gap: size * 0.26, wide: c.text.width(w, size, 700) }))
  if (number) {
    list[list.length - 1].gap = size * 0.7
    list.push({ w: number, gap: 0, wide: c.text.width(number, size, 700) + size * 0.8 })
  } else list[list.length - 1].gap = 0
  // Below the field, the words go the other way, so that nobody must read upside down.
  const { turn } = oval.spot(out, oval.at(out, middle))
  const way = turn > 5 && turn < 175 ? -1 : 1
  let at = middle - (way * sum(list.map((q) => q.wide + q.gap))) / 2
  return list.flatMap(({ w, gap, wide }, i) => {
    const p = oval.spot(out, oval.at(out, at + (way * wide) / 2))
    at += way * (wide + gap)
    const transform =
      'translate(' +
      p.x.toFixed(1) +
      ' ' +
      p.y.toFixed(1) +
      ') rotate(' +
      (p.turn + way * 90).toFixed(1) +
      ')'
    const plate = plated(number) && i === list.length - 1
    return [
      ...(plate
        ? [
            // A line with a width, because a filled shape would stand for the domain when the view changes.
            line(-wide / 2, 0, wide / 2, 0, { transform, stroke: look.plate, 'stroke-width': size * 1.24 }),
          ]
        : []),
      c.label(0, size * 0.35, w, size, {
        transform,
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: plate ? look.plateInk : look.sign,
      }),
    ]
  })
}

interface Fact {
  big: string
  text: string
  /** The number has the plate of the numbers on the wall. */
  plate?: boolean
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
    q.known.length
      ? {
          big: decimal(bad),
          text: q.brief,
          plate: bad > 0,
        }
      : undefined,
    empty ? { big: decimal(empty), text: 'empty seats: the ' + q.noun + ' is not known' } : undefined,
    same && {
      big: decimal(same.all.length - same.own),
      text: 'more with the same ' + q.noun + ' as number ' + first.length,
    },
  ]
}

/** Text in the four corners outside the round walls. Each line is as long as the wall permits. */
export function corners(
  c: Context,
  plan: Arena,
  facts: readonly (Fact | undefined)[],
  look: Look,
): Child[] {
  const radius = plan.oval.radius + plan.depth + plan.ring
  const size = clamp(radius * 0.13, 16, 36),
    small = clamp(size * 0.38, 9.5, 14)
  /** The length of a line whose far edge is `y` away from the edge of the drawing. */
  const room = (y: number) =>
    y < radius ? radius - Math.sqrt(Math.max(0, (radius + 9) ** 2 - (radius - y) ** 2)) : 0
  /** The words in lines. The lines at the top become shorter from the first one, and at the bottom longer. */
  const inLines = (text: string, low: boolean) => {
    const words = text.split(' ')
    for (let count = 1; count <= 6; count++) {
      const lines: string[] = []
      let k = 0
      for (let j = 0; j < count; j++) {
        const y = low ? small * 0.4 + (count - j) * small * 1.16 : size * 0.95 + (j + 1) * small * 1.16
        let line = ''
        while (k < words.length && c.text.width((line + ' ' + words[k]).trim(), small, 500) <= room(y))
          line = (line + ' ' + words[k++]).trim()
        lines.push(line)
      }
      if (k === words.length) return lines
    }
    return undefined
  }
  return facts.map((fact, i) => {
    if (!fact) return false
    const right = i === 1 || i === 2,
      low = i > 1
    const lines = inLines(fact.text, low)
    if (!lines) return false
    const edge = fact.plate ? size * 0.24 : 0
    const x = right ? c.width - 2 - edge : 2 + edge
    const tall = lines.length * small * 1.16
    const base = low ? c.height - tall - small * 0.75 : size * 0.8 + edge * 0.5
    const wide = c.text.width(fact.big, size, 700)
    if (wide + 2 * edge > room(low ? tall + size : size * 0.85)) return false
    const attrs = { 'text-anchor': right ? 'end' : null }
    return [
      fact.plate &&
        rect(x - (right ? wide : 0) - edge, base - size * 0.8, wide + 2 * edge, size * 0.98, {
          rx: size * 0.16,
          fill: look.plate,
        }),
      c.label(x, base, fact.big, size, {
        ...attrs,
        'font-weight': 700,
        fill: fact.plate ? look.plateInk : c.ink,
      }),
      lines.map((l, j) =>
        c.label(
          right ? c.width - 2 : 2,
          base + edge * 0.4 + small * 0.35 + (j + 1) * small * 1.16,
          l,
          small,
          {
            ...attrs,
            'font-weight': 500,
            fill: c.quiet,
          },
        ),
      ),
    ]
  })
}
