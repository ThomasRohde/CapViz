import type { Item, Link, Node } from '../model/types.js'
import { circle, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { crossings, route } from './table-lines.js'
import type { Block, Route } from './table-lines.js'
import { person } from './table-room.js'
import type { Tones } from './table-room.js'
import type { Context } from './view.js'

/** A group outside the room. It needs something that the programme changes. */
export interface Guest {
  group: Node
  /** The capabilities that feel the change, and the link that they feel most. */
  feels: { node: Node; link: Link }[]
}

interface Outside {
  box: Box
  tall: boolean
  at: Map<Node, Box[]>
  s: number
  missing: Set<Item>
  owners: (l: Node) => Item[]
  /** The names, cards and chairs that a line must go round. */
  blocks: readonly Block[]
}

/** The place of a group outside: the height of its name and of the person, and the lines from there. */
interface Stand {
  q: Guest
  y: number
  py: number
  lane: number
  from: Point
  lines: Route[]
}

/**
 * The groups outside the room, with their cards and a dashed line to the capability that they need.
 * It returns points on the lines, to keep other things away from them.
 */
export function drawGuests(c: Context, t: Tones, guests: readonly Guest[], o: Outside): Point[] {
  if (!guests.length) return []
  const near: Point[] = []
  const { box, tall, at, s } = o
  const right = box.x + box.width
  const alert = c.theme.alert
  const small = c.width < 1000
  /** The cards that a group needs. A card can be at more than one place, and then the nearest one counts. */
  const nearest = (q: Guest, far: (b: Box) => number) =>
    [...new Set(q.feels.map((f) => f.link.from))].map((l) =>
      at.get(l)!.reduce((a, b) => (far(b) < far(a) ? b : a)),
    )
  const fromLeft = (b: Box) => b.x - box.x,
    fromRight = (b: Box) => right - b.x - b.width
  /** Less than zero when the cards are nearer to the left side. */
  const lean = (q: Guest) =>
    sum(nearest(q, fromLeft).map(fromLeft)) - sum(nearest(q, fromRight).map(fromRight))
  const heightAt = (q: Guest, way: number) => {
    const cards = nearest(q, way < 0 ? fromLeft : fromRight)
    return sum(cards.map((b) => b.y + b.height / 2)) / cards.length
  }
  const columns = tall ? Math.max(2, Math.min(4, Math.floor(c.width / 205))) : 2
  const wide = tall ? (c.width - (columns - 1) * 14) / columns : box.x - 10
  // The number of capabilities outside is the news of this picture, so it is the largest text outside the room.
  const big = tall ? clamp(c.width * 0.075, 34, 64) : clamp(box.x * 0.4, 40, 118)
  const head = tall ? big * 0.95 : big * 0.78 + Math.max(small ? 8.5 : 11, big * 0.155) * 3.4 + 8
  const top = tall ? box.y + box.height + 14 + head : 0
  const high = c.height - top
  // Each half of the groups goes to the side where the cards are that they need.
  const order = [...guests].sort((a, b) => lean(a) - lean(b))
  let f = small ? 12 : clamp(wide / 19, 14, 19)
  const least = small ? 7.2 : 9.6
  const rowOf = () => f * 1.62 + 3,
    titleOf = () => f * 1.7
  let limit = Infinity
  const roomOf = () => (tall ? wide - 34 - 52 * s : wide - 54 * s)
  const narrow = () =>
    guests.some((q) =>
      q.feels.some(
        ({ node }) =>
          c.text.width(node.short, f, 600) + o.owners(node).length * f * 0.72 + f * 1.1 > roomOf(),
      ),
    )
  // Without room below the cards, the number of the other cards stands beside the name of the group.
  let beside = false
  const heightOf = (q: Guest) =>
    titleOf() +
    Math.min(limit, q.feels.length) * rowOf() +
    (q.feels.length > limit && !beside ? f * 1.3 : 0)
  const split = () => {
    const all = order.reduce((v, q) => v + heightOf(q) + f, 0) + (tall ? 0 : head)
    const lists: Guest[][] = range(columns).map(() => [])
    let used = tall ? 0 : head,
      k = 0
    for (const q of order) {
      const h = heightOf(q) + f
      if (k < columns - 1 && used + h / 2 > (all * (k + 1)) / columns) k++
      lists[k].push(q)
      used += h
    }
    return lists
  }
  let lists = split()
  const fits = () =>
    lists.every((l, i) => l.reduce((v, q) => v + heightOf(q) + f * 0.7, i || tall ? 0 : head) < high)
  while (f > least && narrow()) f = Math.max(least, f - 0.25)
  while (!fits() && (f > least || limit > 1)) {
    if (f > least) f = Math.max(least, f - 0.5)
    else limit = Math.min(limit, Math.max(...guests.map((q) => q.feels.length))) - 1
    lists = split()
  }
  if (!fits()) {
    beside = true
    lists = split()
  }
  // In a tall space each group has its own lane at the left of its column.
  const laneOf = (k: number) => 10 + k * 5
  const lines: Mark[] = [],
    marks: Mark[] = []
  const rowHeight = rowOf()
  const body = tall ? 0.62 * s : clamp(f / 16, 0.5, 1.1)
  lists.forEach((l, i) => {
    if (!l.length) return
    const way = tall ? 1 : i ? 1 : -1
    const start = i || tall ? 0 : head
    const need = l.reduce((v, q) => v + heightOf(q), start)
    const gap = Math.min(tall ? f * 1.4 : 60, (high - need) / Math.max(1, l.length))
    const first = top + start + (tall ? 0 : (high - need - gap * l.length) / 2) + (tall ? 0 : gap / 2)
    const lanes = laneOf(l.length)
    const seatX = tall ? i * (wide + 14) + lanes + 20 * s : way < 0 ? box.x - 26 * s : right + 26 * s
    const textX = tall ? seatX + 26 * s : seatX + way * 26 * s
    const room = roomOf()
    const angle = tall ? -Math.PI / 2 : way < 0 ? 0 : Math.PI
    /** The places of the groups in this order, and their lines. */
    const place = (sorted: readonly Guest[]): Stand[] => {
      let y = first
      return sorted.map((q, k) => {
        const own = y
        y += heightOf(q) + gap
        const py = tall ? own + titleOf() * 0.62 : own + heightOf(q) / 2
        const lane = i * (wide + 14) + laneOf(k)
        const from: Point = tall ? [lane, box.y + box.height] : [seatX - way * 17 * s, py]
        const needs = [...new Set(q.feels.map((v) => v.link.from))]
        return {
          q,
          y: own,
          py,
          lane,
          from,
          lines: needs.map((x) => route(from, tall ? [0, -1] : [-way, 0], at.get(x)!, o.blocks, box)),
        }
      })
    }
    const score = (all: readonly Stand[]) => {
      const routes = all.flatMap((v) => v.lines)
      return crossings(routes) + sum(routes.map((v) => v.cost))
    }
    // People stand at the height of the cards that they need. When the lines are known, a second order
    // follows the ends of the lines, and it counts when fewer lines cross.
    let stands = place(tall ? l : [...l].sort((a, b) => heightAt(a, way) - heightAt(b, way)))
    if (!tall) {
      const end = (v: Stand) => sum(v.lines.map((x) => x.to[1])) / v.lines.length
      const again = place([...stands].sort((a, b) => end(a) - end(b)).map((v) => v.q))
      if (score(again) < score(stands)) stands = again
    }
    for (const { q, y, py, lane, from, lines: routes } of stands) {
      const shown = q.feels.slice(0, limit)
      for (const line of routes) {
        near.push(...line.points)
        // The line goes along the lane of the group, so it does not go over a name.
        const lead = tall
          ? 'M' +
            [seatX - 14 * s, py].map(n).join(' ') +
            'H' +
            n(lane + 6) +
            'Q' +
            [lane, py, lane, py - 6].map(n).join(' ') +
            'V' +
            n(from[1])
          : ''
        lines.push(
          path(lead + line.d.replace('M', lead ? 'L' : 'M'), {
            fill: 'none',
            stroke: alert,
            'stroke-width': 1.5,
            'stroke-dasharray': '5 4.5',
          }),
          circle(line.to[0], line.to[1], 3.6 * Math.max(0.8, s), { fill: alert }),
        )
      }
      const anchor = way < 0 ? 'end' : 'start'
      const dot = f * 0.72
      const more = q.feels.length > limit ? 'and ' + (q.feels.length - limit) + ' more' : ''
      const title = c.text.cut(
        q.group.short,
        f * 1.06,
        room - (beside && more ? c.text.width(more, f * 0.95) + f * 0.6 : 0),
        700,
      )
      const rows = shown.map(({ node }, z) => {
        const own = o.owners(node)
        const name = c.text.cut(node.short, f, room - own.length * dot - f, 600)
        const w = c.text.width(name, f, 600) + own.length * dot + f * 1.1
        const x = way < 0 ? textX - w : textX
        const yy = y + titleOf() + z * rowHeight
        const h = rowHeight - 3
        return c.cap(
          node,
          { x, y: yy, width: w, height: h },
          {},
          rect(x, yy, w, h, {
            rx: 2,
            fill: t.card,
            stroke: alert,
            'stroke-width': 1.1,
            'stroke-dasharray': '3 2.5',
            'data-mark': 1,
          }),
          c.label(x + f * 0.5, yy + h / 2 + f * 0.34, name, f, { 'font-weight': 600, fill: t.cardInk }),
          own.map((u, j) => {
            const gone = o.missing.has(u)
            return circle(
              x + w - f * 0.62 - (own.length - 1 - j) * dot,
              yy + h / 2,
              dot * (gone ? 0.3 : 0.38),
              {
                fill: gone ? t.card : c.member(u),
                stroke: gone ? c.member(u) : null,
                'stroke-width': gone ? 1.8 : null,
              },
            )
          }),
        )
      })
      marks.push(
        person(seatX, py, angle, body, t.outside, t, 'stands'),
        c.label(textX, y + titleOf() * 0.68, title, f * 1.06, {
          'text-anchor': anchor,
          'font-weight': 700,
        }),
        ...rows,
      )
      if (more) {
        const after = c.text.width(title, f * 1.06, 700) + f * 0.6
        marks.push(
          c.label(
            beside ? textX + way * after : textX,
            beside ? y + titleOf() * 0.68 : y + titleOf() + limit * rowHeight + f * 0.95,
            more,
            f * 0.95,
            { 'text-anchor': anchor, fill: c.quiet },
          ),
        )
      }
    }
  })
  c.add(lines, marks)
  const total = sum(guests.map((q) => q.feels.length))
  const one = total === 1
  const words = [
    (one ? 'capability feels' : 'capabilities feel') + ' the change',
    (one ? 'and is' : 'and are') + ' not in the plan',
  ]
  const face = { 'font-family': c.theme.fonts.body.family, 'font-weight': 700, fill: c.tone(alert) }
  const number = String(total)
  const left = tall ? laneOf(lists[0].length) : 0
  const x = tall ? left + c.body.width(number, big, 700) + 8 : 0
  const widest = Math.max(...words.map((v) => c.body.width(v, 100, 700))) / 100
  const size = tall
    ? Math.min(big * 0.27, (wide - x) / widest)
    : Math.min(Math.max(small ? 8.5 : 11, big * 0.155), (box.x - 12) / widest)
  const y = tall ? box.y + box.height + 12 + big * 0.76 : big * 0.74
  c.add(
    c.label(left - big * 0.03, y, number, big, { ...face, 'letter-spacing': '-0.03em' }),
    c.lines(x, tall ? y - size * 1.3 : y + size * 1.7, words, size, size * 1.3, { ...face, fill: c.ink }),
  )
  return near
}
