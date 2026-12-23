import type { Item, Link, Node } from '../model/types.js'
import { circle, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, range, rounded, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { person } from './table-room.js'
import type { Tones } from './table-room.js'
import { count } from './view.js'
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
}

/** The groups outside the room, with their cards and a dashed line to the capability that they need. */
export function drawGuests(c: Context, t: Tones, guests: readonly Guest[], o: Outside) {
  if (!guests.length) return
  const { box, tall, at, s } = o
  const right = box.x + box.width
  const total = sum(guests.map((q) => q.feels.length))
  const alert = c.theme.alert
  const small = c.width < 1000
  const target = (q: Guest): Point => {
    const p = q.feels.map((f) => at.get(f.link.from)![0])
    return [
      sum(p.map((b) => b.x + b.width / 2)) / p.length,
      sum(p.map((b) => b.y + b.height / 2)) / p.length,
    ]
  }
  const goal = new Map(guests.map((q) => [q, target(q)]))
  const columns = tall ? Math.max(2, Math.min(4, Math.floor(c.width / 165))) : 2
  const wide = tall ? (c.width - (columns - 1) * 14) / columns : box.x - 10
  const head = 44
  const top = tall ? box.y + box.height + 14 + head * 0.7 : 0
  const high = c.height - top
  // Each half of the groups goes to the side where the cards are that they need.
  const order = [...guests].sort((a, b) => goal.get(a)![0] - goal.get(b)![0])
  let f = small ? 12 : clamp(wide / 19, 14, 19)
  const least = small ? 7.2 : 9.6
  const rowOf = () => f * 1.62 + 3,
    titleOf = () => f * 1.7
  let limit = Infinity
  const roomOf = () => (tall ? wide - 26 - 52 * s : wide - 74 * s)
  const narrow = () =>
    guests.some((q) =>
      q.feels.some(
        ({ node }) =>
          c.text.width(node.short, f, 600) + o.owners(node).length * f * 0.72 + f * 1.1 > roomOf(),
      ),
    )
  const heightOf = (q: Guest) =>
    titleOf() + Math.min(limit, q.feels.length) * rowOf() + (q.feels.length > limit ? f * 1.3 : 0)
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
  const lines: Mark[] = [],
    marks: Mark[] = []
  const rowHeight = rowOf()
  const body = tall ? 0.62 * s : clamp(f / 16, 0.5, 1.1)
  lists.forEach((l, i) => {
    if (!l.length) return
    const way = tall ? 1 : i ? 1 : -1
    const start = i || tall ? 0 : head
    const sorted = tall ? l : [...l].sort((a, b) => goal.get(a)![1] - goal.get(b)![1])
    const need = sorted.reduce((v, q) => v + heightOf(q), start)
    const gap = Math.min(tall ? f * 1.4 : 60, (high - need) / Math.max(1, sorted.length))
    let y = top + start + (tall ? 0 : (high - need - gap * sorted.length) / 2) + (tall ? 0 : gap / 2)
    const lanes = 4 + sorted.length * 5
    const seatX = tall ? i * (wide + 14) + lanes + 20 * s : way < 0 ? box.x - 34 * s : right + 34 * s
    const textX = tall ? seatX + 26 * s : seatX + way * 40 * s
    const room = roomOf()
    for (const [k, q] of sorted.entries()) {
      const tallness = heightOf(q)
      const shown = q.feels.slice(0, limit)
      const py = tall ? y + titleOf() * 0.62 : y + tallness / 2
      const angle = tall ? -Math.PI / 2 : way < 0 ? 0 : Math.PI
      const from: Point = tall ? [seatX, box.y + box.height] : [seatX - way * 20 * s, py]
      const seen = new Set<Node>()
      for (const { link } of q.feels) {
        if (seen.has(link.from)) continue
        seen.add(link.from)
        const to = at
          .get(link.from)!
          .map(
            (b): Point => [
              clamp(from[0], b.x, b.x + b.width),
              clamp(from[1], b.y + b.height * 0.25, b.y + b.height * 0.75),
            ],
          )
          .reduce((a, b) =>
            Math.hypot(b[0] - from[0], b[1] - from[1]) < Math.hypot(a[0] - from[0], a[1] - from[1]) ? b : a,
          )
        // In a tall space each group has its own lane beside its column, so no line goes over a name.
        const lane = i * (wide + 14) + 3 + k * 5
        const wall = box.y + box.height
        const line = tall
          ? rounded(
              [
                [seatX - 14 * s, py],
                [lane, py],
                [lane, wall],
              ],
              7,
            ) +
            'C' +
            [lane, wall - 90 * s, to[0], to[1] + 90 * s, ...to].map(n).join(' ')
          : 'M' +
            from.map(n).join(' ') +
            'C' +
            [from[0] - way * 90 * s, from[1], to[0] + way * 70 * s, to[1], ...to].map(n).join(' ')
        lines.push(
          path(line, {
            fill: 'none',
            stroke: alert,
            'stroke-width': 1.5,
            'stroke-dasharray': '5 4.5',
          }),
          circle(to[0], to[1], 3.4 * Math.max(0.8, s), { fill: alert }),
        )
      }
      const anchor = way < 0 ? 'end' : 'start'
      const dot = f * 0.72
      const title = c.text.cut(q.group.short, f * 1.06, room, 700)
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
        person(seatX, py, angle, body, t.plain, t),
        c.label(textX, y + titleOf() * 0.68, title, f * 1.06, {
          'text-anchor': anchor,
          'font-weight': 700,
        }),
        ...rows,
      )
      if (q.feels.length > limit)
        marks.push(
          c.label(
            textX,
            y + titleOf() + limit * rowHeight + f * 0.95,
            'and ' + (q.feels.length - limit) + ' more',
            f * 0.95,
            {
              'text-anchor': anchor,
              fill: c.quiet,
            },
          ),
        )
      y += tallness + gap
    }
  })
  c.add(lines, marks)
  const big = small ? 12 : 16
  c.add(
    c.label(tall ? 30 : 0, (tall ? box.y + box.height + 12 : 0) + big, 'Not in the plan', big, {
      'font-weight': 700,
      fill: c.tone(alert),
    }),
    c.label(
      tall ? c.text.width('Not in the plan', big, 700) + 40 : 0,
      (tall ? box.y + box.height + 12 : big * 1.3) + big,
      count(total, 'capability', 'capabilities') + ' in ' + count(guests.length, 'group'),
      big * 0.86,
      { fill: c.quiet },
    ),
  )
}
