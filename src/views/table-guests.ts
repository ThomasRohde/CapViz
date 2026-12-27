import { levelEnd } from '../model/count.js'
import type { Item, Link, Node } from '../model/types.js'
import { circle, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, range, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { crossings, route } from './table-lines.js'
import type { Block, Route } from './table-lines.js'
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
  /** The names, cards and chairs that a line must go round. */
  blocks: readonly Block[]
}

/** One line for each group and each card is clear up to this number of lines. */
const mostLines = 16
/** A group with more capabilities than this can show the first ones only. */
const fewest = 3

/** The place of a group outside: the height of its name and of the person, and the start of its lines. */
interface Stand {
  q: Guest
  y: number
  py: number
  lane: number
  from: Point
}
/** A line to a card. With many groups, the groups that need the same card share it. */
interface Stem {
  stands: Stand[]
  /** Where the groups come together, when they share the line. */
  hub?: Point
  line: Route
}

const needsOf = (q: Guest) => [...new Set(q.feels.map((f) => f.link.from))]
/** The capability of the programme that most of a group needs. */
function mainOf(q: Guest): Node {
  const often = (l: Node) => sum(q.feels.map((f) => (f.link.from === l ? 1000 + f.link.weight : 0)))
  return needsOf(q).reduce((a, b) => (often(b) > often(a) ? b : a))
}

/** The rows of a group: a name can take two lines when it is long. */
interface Rows {
  lines: string[]
  width: number
  height: number
  own: Item[]
  node: Node
}

/** The size of the text outside the room, and the groups that have a place there. */
interface Fit {
  f: number
  /** The groups in each column, in the order of the list. */
  lists: Guest[][]
  /** The number of capabilities that a group shows. */
  limit: number
  left: Guest[]
}

/** The groups in the order of what they feel: first the number of capabilities, then their importance. */
export const byPull = (guests: readonly Guest[], weight: (l: Node) => number) => {
  const pull = (q: Guest) => q.feels.length * 1e4 + sum(q.feels.map((f) => weight(f.node)))
  return [...guests].sort((a, b) => pull(b) - pull(a) || a.group.index - b.group.index)
}

/**
 * The groups outside the room, with their cards and a dashed line to the capability that they need.
 * `guests` starts with the group that feels the change most. When there is no room for all, the last
 * ones become one line of text. It returns points on the lines, to keep other things away from them.
 */
export function drawGuests(c: Context, t: Tones, guests: readonly Guest[], o: Outside) {
  const near: Point[] = []
  const none = { near, left: 0, shared: false }
  if (!guests.length) return none
  const { box, tall, at, s } = o
  const right = box.x + box.width
  const alert = c.theme.alert
  const small = c.width < 1000
  /** The cards that a group needs. A card can be at more than one place, and then the nearest one counts. */
  const nearest = (needs: readonly Node[], far: (b: Box) => number) =>
    needs.map((l) => at.get(l)!.reduce((a, b) => (far(b) < far(a) ? b : a)))
  const fromLeft = (b: Box) => b.x - box.x,
    fromRight = (b: Box) => right - b.x - b.width
  /** Less than zero when the cards are nearer to the left side. */
  const lean = (needs: readonly Node[]) =>
    sum(nearest(needs, fromLeft).map(fromLeft)) - sum(nearest(needs, fromRight).map(fromRight))
  const heightAt = (needs: readonly Node[], way: number) => {
    const cards = nearest(needs, way < 0 ? fromLeft : fromRight)
    return sum(cards.map((b) => b.y + b.height / 2)) / cards.length
  }
  const columns = tall ? Math.max(2, Math.min(4, Math.floor(c.width / 205))) : 2
  const wide = tall ? (c.width - (columns - 1) * 14) / columns : box.x - 10
  // The number of capabilities outside is the news of this picture, so it is the largest text outside the room.
  const big = tall ? clamp(c.width * 0.075, 34, 64) : clamp(box.x * 0.4, 40, 118)
  const head = tall ? big * 0.95 : big * 0.78 + Math.max(small ? 8.5 : 11, big * 0.155) * 3.4 + 8
  const top = tall ? box.y + box.height + 14 + head : 0
  const high = c.height - top
  const least = Math.max(small ? 8.5 : 11, c.text.floor, c.smallest)
  const roomOf = () => (tall ? wide - 34 - 52 * s : wide - 54 * s)
  const titleOf = (f: number) => f * 1.7
  const step = (f: number) => f * 1.62 + 3
  const dotOf = (f: number) => f * 0.72

  const known = new Map<string, Rows[]>()
  const rowsOf = (q: Guest, f: number, limit: number) => {
    const key = [q.group.id, f, limit].join(' ')
    let rows = known.get(key)
    if (!rows) {
      rows = q.feels.slice(0, limit).map(({ node }) => {
        const own = o.owners(node)
        const more = own.length * dotOf(f) + f * 1.1
        const all = c.text.wrap(node.short, f, roomOf() - more, 600)
        const lines =
          all.length > 2 ? [all[0], c.text.cut(all.slice(1).join(' '), f, roomOf() - more, 600)] : all
        return {
          node,
          own,
          lines,
          width: Math.max(...lines.map((v) => c.text.width(v, f, 600))) + more,
          height: step(f) + (lines.length - 1) * f * 1.1,
        }
      })
      known.set(key, rows)
    }
    return rows
  }
  const heightOf = (q: Guest, f: number, limit: number) =>
    titleOf(f) + sum(rowsOf(q, f, limit).map((r) => r.height)) + (q.feels.length > limit ? f * 1.3 : 0)
  // With many lines, each group has one line, and the groups with the same line stand together.
  const share = sum(guests.map((q) => needsOf(q).length)) > mostLines
  const cardsOf = (q: Guest) => (share ? [mainOf(q)] : needsOf(q))
  const places = new Map(guests.map((q) => [q, { lean: lean(cardsOf(q)), key: cardsOf(q)[0].index }]))
  const crowd = (f: number) => f * 5.2

  /** Each half of the groups goes to the side where the cards are that they need. */
  const split = (list: readonly Guest[], f: number, limit: number) => {
    const order = [...list].sort((a, b) => {
      const [p, q] = [places.get(a)!, places.get(b)!]
      return p.lean - q.lean || (share ? p.key - q.key : 0)
    })
    const start = tall ? 0 : head
    const all = order.reduce((v, q) => v + heightOf(q, f, limit) + f, 0) + start
    const lists: Guest[][] = range(columns).map(() => [])
    let used = start,
      k = 0
    for (const q of order) {
      const h = heightOf(q, f, limit) + f
      if (k < columns - 1 && used + h / 2 > (all * (k + 1)) / columns) k++
      lists[k].push(q)
      used += h
    }
    return lists
  }
  const fit = (list: readonly Guest[], f: number, limit: number): Fit | undefined => {
    const lists = split(list, f, limit)
    const rest = guests.length - list.length
    const good = lists.every(
      (l, i) =>
        l.reduce(
          (v, q) => v + heightOf(q, f, limit) + f * 0.7,
          (i || tall ? 0 : head) + (rest && i === columns - 1 ? crowd(f) : 0),
        ) < high,
    )
    return good ? { f, lists, limit, left: guests.slice(list.length) } : undefined
  }
  /** The best size: all names, then the first names of each group, then the groups that feel it most. */
  const choose = (): Fit => {
    const tight = (f: number) =>
      guests.some((q) =>
        q.feels.some(
          ({ node }) =>
            c.text.width(node.short, f, 600) + o.owners(node).length * dotOf(f) + f * 1.1 > roomOf(),
        ),
      )
    let f = small ? 12 : clamp(wide / 19, 14, 19)
    while (f > least && tight(f)) f = Math.max(least, f - 0.25)
    for (; ; f = Math.max(least, f - 0.5)) {
      const found = fit(guests, f, Infinity)
      if (found) return found
      if (f <= least) break
    }
    const size = Math.max(least, small ? 9 : 12)
    for (const limit of [6, 5, 4, fewest]) {
      const found = fit(guests, size, limit) ?? fit(guests, least, limit)
      if (found) return found
    }
    let lo = 1,
      hi = Math.min(guests.length, 60)
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1
      if (fit(guests.slice(0, m), size, fewest)) lo = m
      else hi = m
    }
    return (
      fit(guests.slice(0, lo), size, fewest) ?? {
        f: least,
        limit: 1,
        lists: split(guests.slice(0, 1), least, 1),
        left: guests.slice(1),
      }
    )
  }
  const { f, lists, limit, left } = choose()

  // In a tall space each line has its own lane at the left of its column.
  const laneOf = (k: number) => 10 + k * 5
  const lines: (Mark | false | undefined)[] = [],
    marks: Mark[] = []
  const body = tall ? 0.62 * s : clamp(f / 16, 0.5, 1.1)
  const dash = { fill: 'none', stroke: alert, 'stroke-dasharray': '5 4.5' }
  lists.forEach((l, i) => {
    const rest = left.length && i === columns - 1 ? crowd(f) : 0
    if (!l.length && !rest) return
    const way = tall ? 1 : i ? 1 : -1
    const start = i || tall ? 0 : head
    const need = l.reduce((v, q) => v + heightOf(q, f, limit), start) + rest
    const gap = Math.min(tall ? f * 1.4 : 60, (high - need) / Math.max(1, l.length))
    const first = top + start + (tall ? 0 : (high - need - gap * l.length) / 2) + (tall ? 0 : gap / 2)
    const mains = [...new Set(l.map(mainOf))]
    const lanes = laneOf(share ? mains.length : l.length)
    const seatX = tall ? i * (wide + 14) + lanes + 20 * s : way < 0 ? box.x - 26 * s : right + 26 * s
    const textX = tall ? seatX + 26 * s : seatX + way * 26 * s
    const angle = tall ? -Math.PI / 2 : way < 0 ? 0 : Math.PI
    const go: Point = tall ? [0, -1] : [-way, 0]
    let end = first
    /** The places of the groups in this order. */
    const place = (sorted: readonly Guest[]): Stand[] => {
      let y = first
      const stands = sorted.map((q, k) => {
        const own = y
        y += heightOf(q, f, limit) + gap
        const py = tall ? own + titleOf(f) * 0.62 : own + heightOf(q, f, limit) / 2
        const lane = i * (wide + 14) + laneOf(share ? mains.indexOf(mainOf(q)) : k)
        const from: Point = tall ? [lane, box.y + box.height] : [seatX - way * 17 * s, py]
        return { q, y: own, py, lane, from }
      })
      end = y
      return stands
    }
    const single = (stands: readonly Stand[]): Stem[] =>
      stands.flatMap((v) =>
        needsOf(v.q).map((x) => ({
          stands: [v],
          line: route(v.from, go, at.get(x)!, o.blocks, box),
        })),
      )
    /** The groups that need the same card come together inside the glass. */
    const joint = (stands: readonly Stand[]): Stem[] =>
      mains.map((x, k) => {
        const mine = stands.filter((v) => mainOf(v.q) === x)
        const ys = mine.map((v) => v.py)
        const [low, end] = [Math.min(...ys), Math.max(...ys)]
        // Between the middle of the groups and the height of the card, so that the line is short.
        const middle = (low + end) / 4 + clamp(heightAt([x], way), low, end) / 2
        const inside = (mine.length > 1 ? 44 : 8) * s + (k % 2) * 10 * s
        const hub: Point = tall
          ? mine[0].from
          : [
              (way < 0 ? box.x : right) - way * inside,
              clamp(middle, box.y + 20 * s, box.y + box.height - 20 * s),
            ]
        return { stands: mine, hub, line: route(hub, go, at.get(x)!, o.blocks, box) }
      })
    const score = (all: readonly Stem[]) =>
      crossings(all.map((v) => v.line)) + sum(all.map((v) => v.line.cost))
    // People stand at the height of the cards that they need.
    let stands: Stand[], stems: Stem[]
    if (share) {
      const height = new Map(mains.map((x) => [x, heightAt([x], way)]))
      const rank = new Map(guests.map((q, k) => [q, k]))
      mains.sort((a, b) => (tall ? 0 : height.get(a)! - height.get(b)!) || a.index - b.index)
      stands = place(
        [...l].sort(
          (a, b) => mains.indexOf(mainOf(a)) - mains.indexOf(mainOf(b)) || rank.get(a)! - rank.get(b)!,
        ),
      )
      stems = joint(stands)
    } else {
      stands = place(
        tall ? l : [...l].sort((a, b) => heightAt(needsOf(a), way) - heightAt(needsOf(b), way)),
      )
      stems = single(stands)
      // When the lines are known, a second order follows the ends of the lines, and it counts when fewer
      // lines cross.
      if (!tall) {
        const mean = (v: Stand) => {
          const own = stems.filter((x) => x.stands[0] === v)
          return sum(own.map((x) => x.line.to[1])) / own.length
        }
        const ends = new Map(stands.map((v) => [v, mean(v)]))
        const again = place([...stands].sort((a, b) => ends.get(a)! - ends.get(b)!).map((v) => v.q))
        const other = single(again)
        if (score(other) < score(stems)) {
          stands = again
          stems = other
        }
      }
    }
    for (const { stands: mine, hub, line: way2 } of stems) {
      near.push(...way2.points)
      const strong = hub && mine.length > 1
      const width = strong ? clamp(1.2 + 0.55 * mine.length, 2, 5) : 1.5
      if (tall)
        // The line goes along the lane of the group, so it does not go over a name.
        for (const v of mine)
          lines.push(
            path(
              'M' +
                [seatX - 14 * s, v.py].map(n).join(' ') +
                'H' +
                n(v.lane + 6) +
                'Q' +
                [v.lane, v.py, v.lane, v.py - 6].map(n).join(' ') +
                (v === mine[0] ? 'V' + n(v.from[1]) : 'V' + n(mine[mine.indexOf(v) - 1].py)),
              { ...dash, 'stroke-width': 1.5 },
            ),
          )
      else if (hub)
        for (const v of mine) {
          const [x, y] = v.from
          const k = Math.abs(hub[0] - x) * 0.72
          near.push([(x + hub[0]) / 2, (y + hub[1]) / 2], hub)
          lines.push(
            path(
              'M' +
                [x, y].map(n).join(' ') +
                'C' +
                [x - way * k, y, hub[0] + way * k, hub[1], ...hub].map(n).join(' '),
              { ...dash, 'stroke-width': 1.5 },
            ),
          )
        }
      lines.push(
        path(way2.d, { ...dash, 'stroke-width': width, 'stroke-dasharray': strong ? null : '5 4.5' }),
        circle(way2.to[0], way2.to[1], 3.6 * Math.max(0.8, s) + (strong ? 1 : 0), { fill: alert }),
        !!hub && strong && !tall && circle(hub[0], hub[1], width * 0.5 + 2.4, { fill: alert }),
      )
    }
    const anchor = way < 0 ? 'end' : 'start'
    const dot = dotOf(f)
    for (const { q, y, py } of stands) {
      const title = c.text.cut(q.group.short, f * 1.06, roomOf(), 700)
      let yy = y + titleOf(f)
      const rows = rowsOf(q, f, limit).map(({ node, own, lines: words, width: w, height }) => {
        const x = way < 0 ? textX - w : textX
        const h = height - 3
        const mark = c.cap(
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
          c.lines(x + f * 0.5, yy + h / 2 + f * (0.34 - (words.length - 1) * 0.55), words, f, f * 1.1, {
            'font-weight': 600,
            fill: t.cardInk,
          }),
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
        yy += height
        return mark
      })
      marks.push(
        person(seatX, py, angle, body, t.outside, t, 'stands'),
        c.label(textX, y + titleOf(f) * 0.68, title, f * 1.06, {
          'text-anchor': anchor,
          'font-weight': 700,
        }),
        ...rows,
      )
      if (q.feels.length > limit)
        marks.push(
          c.label(textX, yy + f * 0.95, 'and ' + (q.feels.length - limit) + ' more', f * 0.95, {
            'text-anchor': anchor,
            fill: c.quiet,
          }),
        )
    }
    if (rest) {
      // The others stand behind each other, in a quiet colour and without a line.
      const y = Math.min(end + f * 0.6, c.height - rest) + f
      const all = sum(left.map((q) => q.feels.length))
      const pale = c.tint(t.outside, 0.45)
      marks.push(
        line(textX, y - f * 0.7, textX + roomOf(), y - f * 0.7, {
          stroke: c.quiet,
          'stroke-opacity': 0.35,
        }),
        ...range(3).map((k) => person(seatX, y + (k - 0.35) * f * 1.5, angle, f / 32, pale, t, 'stands')),
        c.label(textX, y + f * 1.05, 'and ' + count(left.length, 'more group', 'more groups'), f * 1.06, {
          'font-weight': 700,
        }),
        c.label(textX, y + f * 2.4, 'with ' + count(all, 'capability'), f, { fill: c.quiet }),
      )
    }
  })
  c.add(lines, marks)
  const total = sum(guests.map((q) => q.feels.length))
  const one = total === 1
  const level = levelEnd(c.atlas)
  const words = level
    ? [
        (one ? 'capability' : 'capabilities') + level + (one ? ' feels' : ' feel'),
        'the change and ' + (one ? 'is' : 'are') + ' not in the plan',
      ]
    : [
        (one ? 'capability feels' : 'capabilities feel') + ' the change',
        (one ? 'and is' : 'and are') + ' not in the plan',
      ]
  const face = { 'font-family': c.theme.fonts.body.family, 'font-weight': 700, fill: c.tone(alert) }
  const number = String(total)
  const side = tall ? laneOf(share ? new Set(lists[0].map(mainOf)).size : lists[0].length) : 0
  const x = tall ? side + c.body.width(number, big, 700) + 8 : 0
  const widest = Math.max(...words.map((v) => c.body.width(v, 100, 700))) / 100
  const size = tall
    ? Math.min(big * 0.27, (wide - x) / widest)
    : Math.min(Math.max(small ? 8.5 : 11, big * 0.155), (box.x - 12) / widest)
  const y = tall ? box.y + box.height + 12 + big * 0.76 : big * 0.74
  c.add(
    c.label(side - big * 0.03, y, number, big, { ...face, 'letter-spacing': '-0.03em' }),
    c.lines(x, tall ? y - size * 1.3 : y + size * 1.7, words, size, size * 1.3, { ...face, fill: c.ink }),
  )
  return { near, left: left.length, shared: share }
}
