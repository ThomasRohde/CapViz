import { levelEnd, unitNoun } from '../model/count.js'
import type { Item, Link, Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { circle, g, path, rect } from '../scene/node.js'
import { clamp, polar, range, ring, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { groundOf } from '../scene/theme.js'
import { halo } from './parts.js'
import { cardsOf, labelsOf, layCards, seatsOf } from './table-cards.js'
import type { Label, Seat } from './table-cards.js'
import { byPull, drawGuests } from './table-guests.js'
import type { Guest } from './table-guests.js'
import type { Block } from './table-lines.js'
import { cup, person, plant, room, tones } from './table-room.js'
import type { Tones } from './table-room.js'
import { realOf } from './real.js'
import { count, defineView, list } from './view.js'
import type { Context, Data } from './view.js'
import { isOver } from './work.js'

/** Someone with a place at the table: a unit, or a domain when the model has no units. */
interface Party {
  name: string
  color: string
  item?: Item
  node?: Node
  /** The number of units that share this place, when there are too many for the table. */
  many?: number
  /** The capabilities that the programme changes and that this party owns. */
  cards: Node[]
}
const mostSeats = 14
/** More cards than this stand in two or more blocks. */
const block = 12
/** A unit that the change touches, but that has no place at the table. */
interface Late {
  unit: Item
  feels: Node[]
}
/** The other owners of a card. More than five signs on one card say nothing more. */
const othersOf = (owners: (l: Node) => Item[], party: Party, l: Node) =>
  owners(l)
    .filter((u) => u !== party.item)
    .slice(0, 5)
const programmes = (data: Data): Item[] => data.set('programmes')?.items.filter((i) => i.nodes.length) ?? []

/**
 * For each capability outside the programme, the strongest link from a capability inside it. The programme can
 * name a part of a visible capability. Then the links of the other parts say nothing about the change.
 */
function felt(data: Data, item: Item): Map<Node, Link> {
  const inside = new Set(item.nodes)
  const out = new Map<Node, Link>()
  if (!data.has('links')) return out
  const { links, named, home } = realOf(data)
  const changed = new Set(named(item))
  for (const l of links) {
    const to = home(l.to)
    if (!changed.has(l.from) || inside.has(to)) continue
    const old = out.get(to)
    const soon = (q: Link) => q.delay ?? 1e6
    if (!old || l.weight > old.weight || (l.weight === old.weight && soon(l) < soon(old)))
      out.set(to, { ...l, from: home(l.from), to })
  }
  return out
}

/**
 * The owners of a visible capability who have a part in this change. A group can have many owners, but only those of
 * the parts that the programme changes, or that need such a part, have work with it.
 */
type Owners = (node: Node) => Item[]
const ownersOf = (data: Data, item: Item): Owners => {
  const { atlas } = data
  const { full } = atlas
  const units = data.set('units')
  if (!units) return () => []
  return atlas.memo(
    ['owners at the table', units.id, data.set('programmes')!.id, item.id, data.has('links')].join('\n'),
    () => {
      const has = full.memo('owned ' + units.id, () =>
        full.sets.get(units.id)!.items.map((u) => new Set(u.nodes)),
      )
      const touched = new Map<Node, Node[]>()
      const touch = (node: Node | undefined, parts: readonly Node[]) =>
        node && touched.set(node, [...(touched.get(node) ?? []), ...parts])
      for (const part of full.sets.get(data.set('programmes')!.id)!.items[item.index].nodes)
        touch(atlas.visible(part.id), [part])
      if (data.has('links')) {
        const { links, named, home } = realOf(data)
        const changed = new Set(named(item))
        const inside = new Set(item.nodes)
        for (const { from, to } of links)
          if (changed.has(from) && !inside.has(home(to))) touch(home(to), full.find(to.id)?.leaves ?? [])
      }
      return (l: Node) => units.items.filter((u) => touched.get(l)?.some((part) => has[u.index].has(part)))
    },
  )
}

/**
 * The programme to show first: one that has not ended, then units feel it that have no place in it, and after that
 * the most capabilities.
 */
function widest(data: Data): string {
  const weight = (item: Item) => {
    const owners = ownersOf(data, item)
    const seated = new Set(item.nodes.flatMap(owners))
    const out = [...felt(data, item).keys()]
    const missing = new Set(out.flatMap(owners).filter((u) => !seated.has(u)))
    return missing.size * 1000 + out.length
  }
  const all = programmes(data)
  const set = data.set('programmes')
  const live = all.filter((i) => !isOver(data.atlas, set!, i))
  const items = live.length ? live : all
  return items.reduce((a, b) => (weight(b) > weight(a) ? b : a), items[0])?.id ?? ''
}

const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
function timeOf(c: Context, item: Item) {
  const { start, end } = item
  if (start === undefined || end === undefined) return ''
  if (!c.set('programmes')!.dated) return ''
  const name = (v: number) => months[Math.floor(v) % 12] + ' ' + Math.floor(v / 12)
  return Math.floor(start / 12) === Math.floor(end / 12)
    ? months[Math.floor(start) % 12] + ' to ' + name(end)
    : name(start) + ' to ' + name(end)
}

/** The people at the table, with their cards. The most important capabilities are at the top. */
function whoSits(c: Context, t: Tones, item: Item, weight: (l: Node) => number): Party[] {
  const units = c.set('units')
  const owners = ownersOf(c, item)
  const cards = [...item.nodes].sort((a, b) => weight(b) - weight(a) || a.index - b.index)
  if (!units)
    return c.atlas.domains
      .map((d) => ({
        name: d.short,
        color: c.color(d),
        node: d,
        cards: cards.filter((l) => l.domain === d),
      }))
      .filter((p) => p.cards.length)
  const people = units.items
    .map((u) => ({
      name: u.name,
      color: c.member(u),
      item: u,
      cards: cards.filter((l) => owners(l).includes(u)),
    }))
    .filter((p) => p.cards.length)
  // A table with more people has no room for their names. The ones with the fewest cards share a place.
  const least = [...people].sort((a, b) => a.cards.length - b.cards.length || b.item.index - a.item.index)
  const others = new Set(people.length > mostSeats ? least.slice(0, people.length - mostSeats + 1) : [])
  const shared = new Set([...others].flatMap((p) => p.cards))
  // Capabilities that nobody owns stand in front of an empty chair.
  return [
    ...people.filter((p) => !others.has(p)),
    {
      name: others.size + ' more ' + unitNoun(units)[1],
      color: t.plain,
      many: others.size,
      cards: cards.filter((l) => shared.has(l)),
    },
    { name: 'No owner', color: t.plain, cards: cards.filter((l) => !owners(l).length) },
  ].filter((p) => p.cards.length)
}

/** The groups with capabilities that feel the change and are not in the programme. */
function whoWaits(c: Context, item: Item, weight: (l: Node) => number): Guest[] {
  const feels = felt(c, item)
  const guests = c.atlas.groups
    .map((group) => ({
      group,
      feels: group.leaves
        .flatMap((node) => (feels.has(node) ? [{ node, link: feels.get(node)! }] : []))
        .sort((a, b) => weight(b.node) - weight(a.node)),
    }))
    .filter((q) => q.feels.length)
  return byPull(guests, weight)
}

/** The size of all parts of the drawing. */
interface Plan {
  /** In a tall space the people outside are below the room, and not at its sides. */
  tall: boolean
  room: Box
  /** The size of the furniture, 1 for a room with a height of 860. */
  s: number
  chair: number
  cx: number
  cy: number
  /** The size of the names in the room. */
  text: number
  small: boolean
}
function planOf(c: Context, alone: boolean): Plan {
  const tall = c.width < c.height * 1.15
  const width = tall ? c.width - 8 : Math.min(c.width * (alone ? 0.98 : 0.635), c.height * 1.42)
  const height = tall && !alone ? Math.min(c.height * 0.66, c.width * 1.08) : c.height - 8
  const s = clamp(Math.min(height / 860, width / 900), 0.55, 1.25)
  const small = c.width < 1000
  return {
    tall,
    room: { x: (c.width - width) / 2, y: 4, width, height },
    s,
    chair: 58 * s,
    cx: c.width / 2,
    cy: 4 + height / 2,
    text: Math.max(small ? 9.5 : 12.5, 15 * s),
    small,
  }
}

const noPlace = 'No place at the table'

/** The places round the table and their names. The table is as large as the names permit. */
function placesOf(c: Context, p: Plan, id: string, seated: readonly Party[], waits: readonly Late[]) {
  const { s, text, room } = p
  const note = Math.max(p.small ? 8.5 : 11, 12.5 * s, c.smallest)
  const min = Math.max(text * 0.8, c.smallest)
  const names = seated.map((q) => {
    const fit = c.text.place(q.name, {
      width: Math.max(92 * s, min * 7),
      height: Math.max(60 * s, min * 3.6),
      max: Math.max(text, min),
      min,
      weight: 700,
      lines: 3,
    })
    const cards = count(q.cards.length, 'capability', 'capabilities')
    return {
      fit,
      cards,
      note,
      width: Math.max(fit.width, c.text.width(cards, note)),
      height: fit.height + note * 1.35,
    }
  })
  // The names must not stand where people wait at the door.
  const door = {
    width:
      124 * s +
      Math.max(
        c.text.width(noPlace, text * 0.86, 600),
        ...waits.map((q) => c.text.width(q.unit.name, text, 700)),
      ),
    height: (waits.length > 2 ? 172 : waits.length > 1 ? 140 : 78) * s,
  }
  const taken = waits.length
    ? { ...door, x: room.x, y: p.tall ? room.y : room.y + room.height - door.height }
    : undefined
  const most = Math.min(room.width, room.height) / 2 - p.chair - 14 * s
  const best = c.keep('seats ' + id, () =>
    [1, 0.96, 0.92, 0.88, 0.84, 0.8, 0.75, 0.7]
      .flatMap((part) =>
        range(36).map((i) => {
          const seats = seatsOf(
            seated.map((q) => q.cards.length),
            -Math.PI / 2 + (i * 2 * Math.PI) / 36,
          )
          const radius = most * part
          const { labels, cost } = labelsOf(seats, names, {
            cx: p.cx,
            cy: p.cy,
            radius,
            chair: p.chair,
            room,
            taken,
          })
          return { seats, labels, radius, cost: cost + (1 - part) * 180 }
        }),
      )
      .reduce((a, b) => (b.cost < a.cost - 1e-6 ? b : a)),
  )
  return { ...best, names }
}
type Places = ReturnType<typeof placesOf>

/** The cards of one party on the table. */
interface Hand {
  cards: { node: Node; box: Box }[]
  /** The card that stands for all cards without room. */
  rest?: { count: number; box: Box }
}

/**
 * The cards on the table. A few cards can be large. Many cards get smaller until all of them fit. When
 * the smallest size is not small enough, each place shows its first cards and the number of the others.
 */
function dealt(
  c: Context,
  p: Plan,
  id: string,
  seated: readonly Party[],
  seats: readonly Seat[],
  radius: number,
  mat: number,
  /** The capabilities that somebody outside needs. Their cards must be on the table. */
  needed: ReadonlySet<Node>,
  owners: Owners,
) {
  const least = Math.max(p.small ? 7.2 : 10, c.text.floor, c.smallest)
  const deal = (most: number, from: number, named = true) => {
    const hands = seated.map(({ cards }) => {
      if (cards.length <= most) return { cards, rest: 0 }
      const first = [...cards].sort((a, b) => Number(needed.has(b)) - Number(needed.has(a)))
      const kept = new Set(first.slice(0, most - 1))
      return { cards: cards.filter((l) => kept.has(l)), rest: cards.length - most + 1 }
    })
    const counts = hands.map((q) => q.cards.length + (q.rest ? 1 : 0))
    // A long hand stands in some blocks, each in its own part of the place.
    const blocks = counts.flatMap((v, i) => {
      const parts = Math.ceil(v / block)
      const { from: a, to: z } = seats[i]
      return range(parts).map((k) => {
        const [low, high] = [Math.round((k * v) / parts), Math.round(((k + 1) * v) / parts)]
        const part = (z - a) / parts
        return {
          i,
          low,
          count: high - low,
          seat: { from: a + k * part, to: a + (k + 1) * part, mid: a + (k + 0.5) * part },
        }
      })
    })
    let best
    let again = 0
    for (let size = from; ; size -= 0.75) {
      const f = Math.max(least, size)
      const dot = f * 0.72
      const height = f * 1.62,
        gap = Math.max(2, f * 0.26)
      const wide = hands.map((q, i) =>
        Math.max(
          ...q.cards.map(
            (l) =>
              (named ? c.text.width(l.short, f, 600) : f * 0.8) +
              othersOf(owners, seated[i], l).length * dot +
              f * 1.5,
          ),
          q.rest ? c.text.width('and 888 more', f, 600) + f * 1.5 : 0,
        ),
      )
      const last = size <= least
      // Cards that take more than this part of the table never fit.
      const room = Math.PI * (radius * radius - mat * mat) * 0.95
      if (sum(counts.map((v, i) => v * (wide[i] + gap) * (height + gap))) > room) {
        if (last) return undefined
        continue
      }
      const laid = layCards(
        blocks.map((b) => b.seat),
        blocks.map((b) => ({ count: b.count, width: wide[b.i] })),
        { radius, mat, height, gap, seed: id + again },
      )
      if (!best || laid.cost < best.cost) {
        const places = laid.blocks.map((b) => ({ ...b, x: b.x + p.cx, y: b.y + p.cy }))
        const boxes: Box[][] = seated.map(() => [])
        places.forEach((b, k) => {
          const { i, count } = blocks[k]
          boxes[i].push(...cardsOf(b, count, wide[i], height, gap))
        })
        const all = hands.map(
          (q, i): Hand => ({
            cards: q.cards.map((node, k) => ({ node, box: boxes[i][k] })),
            rest: q.rest ? { count: q.rest, box: boxes[i][q.cards.length] } : undefined,
          }),
        )
        best = { cost: laid.cost, blocks: places, hands: all, f, dot, named }
      }
      if (laid.cost < 0.5 || (last && ++again > 3)) return best
    }
  }
  return c.keep('cards ' + [id, radius].join('|'), () => {
    const total = sum(seated.map((q) => q.cards.length))
    const longest = Math.max(...seated.map((q) => q.cards.length))
    let best = deal(Infinity, clamp(23 - total * 0.32, 14.5, 20) * p.s)
    for (const most of [28, 22, 17, 13, 10, 8, 6, 4, 3, 2]) {
      // A card can go a little over the coloured edge of the table. More than this hides a name.
      if (best && best.cost < 30) break
      const next = most < longest ? deal(most, least * 1.15) : undefined
      if (next && (!best || next.cost < best.cost)) best = next
    }
    // On a phone, the cards have no names when a card would lie on another one. A touch shows the name.
    // A slide does the same, and its legend tells it.
    if ((p.small || c.smallest) && !(best && best.cost < 30)) best = deal(Infinity, 8.5, false) ?? best
    return (
      best ?? {
        cost: 0,
        blocks: [],
        hands: seated.map((): Hand => ({ cards: [] })),
        f: least,
        dot: 0,
        named: true,
      }
    )
  })
}
type Dealt = ReturnType<typeof dealt>

function wood(c: Context, t: Tones, p: Plan, R: number) {
  const { cx, cy, s } = p
  const wedge = Math.PI / 12
  c.add(
    circle(cx, cy + 5 * s, R + 2 * s, { fill: mix(t.floor, '#000000', c.theme.dark ? 0.35 : 0.13) }),
    circle(cx, cy, R, { fill: t.edge }),
    circle(cx, cy, R - 2.5 * s, { fill: t.wood }),
    range(12).map((i) =>
      path(ring(cx, cy, 0, R - 2.5 * s, i * 2 * wedge, (i * 2 + 1) * wedge), { fill: t.wood2 }),
    ),
  )
}

const sits = (p: Party) => !!(p.item || p.node || p.many)

/** A person, the coloured edge of the place, and the name. */
function drawSeat(
  c: Context,
  t: Tones,
  p: Plan,
  party: Party,
  seat: Seat,
  label: Label,
  name: Places['names'][number],
  R: number,
) {
  const { s, chair } = p
  const [x, y] = polar(p.cx, p.cy, R + chair * 0.42, seat.mid)
  // On a small place the chair is small too, so that two chairs do not touch.
  const size = Math.min(s, ((seat.to - seat.from) * (R + chair * 0.4)) / 52)
  const lx = label.x + { start: 0, middle: 0.5, end: 1 }[label.anchor] * label.width
  const { fit, cards, note } = name
  const text = { 'text-anchor': label.anchor, ...halo(t.floor, 5) }
  const marks = [
    person(x, y, seat.mid + Math.PI, size, party.color, t, sits(party) ? 'sits' : 'empty'),
    path(ring(p.cx, p.cy, R - 22 * s, R - 3 * s, seat.from, seat.to), {
      fill: party.color,
      'data-mark': party.node ? 1 : null,
    }),
    c.lines(lx, label.y + fit.size * 0.85, fit.lines, fit.size, fit.leading, {
      'font-weight': 700,
      ...text,
    }),
    c.label(lx, label.y + fit.height + note * 0.95, cards, note, { fill: c.quiet, ...text }),
  ]
  const box = { x: x - chair / 2, y: y - chair / 2, width: chair, height: chair }
  c.add(
    party.node
      ? c.cap(party.node, box, { 'data-group': 1 }, ...marks)
      : g(party.item ? { 'data-item': c.set('units')!.id + '/' + party.item.id } : {}, ...marks),
  )
}

/** The cards of one party. A capability with more than one owner has a card at each place. */
function drawCards(
  c: Context,
  t: Tones,
  party: Party,
  hand: Hand,
  d: Dealt,
  done: Set<Node>,
  owners: Owners,
) {
  const paper = (b: Box, fill: string, mark: boolean) => [
    rect(b.x + 1, b.y + 1.6, b.width, b.height, { rx: 2, fill: t.edge }),
    rect(b.x, b.y, b.width, b.height, { rx: 2, fill, 'data-mark': mark ? 1 : null }),
    rect(b.x, b.y, d.f * 0.36, b.height, { rx: 1.5, fill: party.color }),
  ]
  const words = (b: Box, name: string, weight: number) =>
    c.label(b.x + d.f * 0.8, b.y + b.height / 2 + d.f * 0.34, name, d.f, {
      'font-weight': weight,
      fill: t.cardInk,
    })
  c.add(
    hand.cards.map(({ node: l, box: b }) => {
      const others = othersOf(owners, party, l)
      const again = done.has(l)
      done.add(l)
      const marks = [
        ...paper(b, t.card, !again),
        d.named && words(b, l.short, 600),
        ...others.map((u, j) =>
          circle(
            b.x + b.width - d.f * 0.62 - (others.length - 1 - j) * d.dot,
            b.y + b.height / 2,
            d.dot * 0.38,
            { fill: c.member(u) },
          ),
        ),
      ]
      return again ? g({ 'data-cap': l.id }, ...marks) : c.cap(l, b, {}, ...marks)
    }),
  )
  if (hand.rest)
    c.add(
      paper(hand.rest.box, mix(t.card, t.wood, 0.4), false),
      words(hand.rest.box, 'and ' + hand.rest.count + ' more', 500),
    )
}

/** What a line from outside must go round, the names first. */
function blocksOf(
  p: Plan,
  seats: readonly Seat[],
  labels: readonly Label[],
  cards: readonly Box[],
  R: number,
  mat: number,
): Block[] {
  const more = (b: Box, by: number, cost: number): Block => ({
    x: b.x - by,
    y: b.y - by,
    width: b.width + 2 * by,
    height: b.height + 2 * by,
    cost,
  })
  const round = (x: number, y: number, r: number) => ({ x: x - r, y: y - r, width: 2 * r, height: 2 * r })
  return [
    ...labels.map((b) => more(b, 4, 3)),
    ...cards.map((b) => more(b, -1, 4)),
    ...seats.map((q) => {
      const [x, y] = polar(p.cx, p.cy, R + p.chair * 0.42, q.mid)
      return more(round(x, y, p.chair * 0.42), 0, 1.4)
    }),
    more(round(p.cx, p.cy, mat * 0.86), 0, 1.2),
  ]
}

/** The mat in the middle: the programme, its time and the number of its capabilities. */
function drawMat(c: Context, t: Tones, p: Plan, item: Item, r: number, people: string) {
  const { cx, cy, s } = p
  const small = clamp(r * 0.155, p.small ? 7.5 : 10.5, 15)
  const time = timeOf(c, item)
  const notes = [
    ...(c.text.width(time, small) < r * 1.55 ? [time] : time.split(/ (?=to )/)).filter(
      (v, _, all) => v && all.every((x) => c.text.width(x, small) < r * 1.75),
    ),
    count(item.nodes.length, 'capability', 'capabilities'),
    p.small ? '' : people,
  ].filter(Boolean)
  const title = c.text.place(item.name, {
    width: r * 1.42,
    height: Math.min(r * 0.95, r * 1.6 - notes.length * small * 1.3),
    max: 24 * s,
    min: 10 * s,
    weight: 700,
    lines: 3,
  })
  const top = cy - (title.height + notes.length * small * 1.3) / 2
  c.add(
    circle(cx, cy, r, { fill: t.mat }),
    circle(cx, cy, r - 4 * s, {
      fill: 'none',
      stroke: t.matInk,
      'stroke-opacity': 0.35,
      'stroke-width': 1.2,
    }),
    c.block(cx, top + title.height / 2, title, { 'font-weight': 700, fill: t.matInk }),
    notes.map((v, i) =>
      c.label(cx, top + title.height + small * (1.15 + i * 1.3), v, small, {
        'text-anchor': 'middle',
        fill: mix(t.matInk, t.mat, 0.18),
      }),
    ),
  )
}

/** Plants in the corners that are free of names and lines. */
function plants(c: Context, t: Tones, p: Plan, labels: readonly Label[], lines: readonly Point[]) {
  const { room: b, s } = p
  const far = 43 * s,
    r = 36 * s
  const left = b.x + far,
    right = b.x + b.width - far,
    top = b.y + far,
    low = b.y + b.height - far
  const corners: Point[] = [
    [right, top],
    [right, low],
    ...(p.tall ? [[left, low]] : [[left, top]]),
  ] as Point[]
  c.add(
    corners
      .filter(([x, y]) => lines.every((q) => Math.hypot(q[0] - x, q[1] - y) > r))
      .filter(([x, y]) =>
        labels.every((q) => x + r < q.x || x - r > q.x + q.width || y + r < q.y || y - r > q.y + q.height),
      )
      .map(([x, y]) => plant(x, y, 32 * s, t)),
  )
}

/** Units that have no place at the table, although the change touches what they own. */
function atDoor(c: Context, t: Tones, p: Plan, waits: readonly Late[]) {
  const { room: b, s, text, tall } = p
  const more = waits.length - 2
  waits.slice(0, 2).forEach((q, i) => {
    const far = (34 + i * 58 + (more > 0 && !tall ? 24 : 0)) * s
    const x = b.x + 71 * s,
      y = tall ? b.y + far : b.y + b.height - far
    c.add(
      g(
        { 'data-item': c.set('units')!.id + '/' + q.unit.id },
        person(x, y, tall ? Math.PI / 2 : -Math.PI / 2, s * 0.95, c.member(q.unit), t, 'stands'),
        c.label(x + 52 * s, y - text * 0.12, q.unit.name, text, {
          'font-weight': 700,
          ...halo(t.floor, 5),
        }),
        c.label(x + 52 * s, y + text, noPlace, text * 0.86, {
          'font-weight': 600,
          fill: c.tone(c.theme.alert, t.floor),
          ...halo(t.floor, 5),
        }),
      ),
    )
  })
  if (more > 0)
    c.add(
      c.label(
        b.x + (tall ? 45 : 123) * s,
        tall ? b.y + 140 * s : b.y + b.height - 12 * s,
        'and ' + count(more, ...(unitNoun(c.set('units')).map((n) => 'more ' + n) as [string, string])),
        text * 0.92,
        { 'font-weight': 600, ...halo(t.floor, 5) },
      ),
    )
}

export const table = defineView({
  id: 'table',
  title: 'Round table',
  question: 'Who must be in the room for this change?',
  family: 'change',
  inner: true,
  limit: 450,
  most: 700,
  guide:
    'Each person at the table owns capabilities in the programme, and a wide place has many cards. Each person outside the glass is a group: its cards need something that changes, but they are not in the programme.',
  aspect: 1.6,
  least: 480,
  ground: (t) => groundOf(t, t.name === 'print' ? '#FFFFFF' : '#ECE6DB', '#10171B'),
  channels: [
    {
      key: 'programmes',
      label: 'Programmes',
      kind: 'set',
      roles: ['programmes'],
      hint: 'Add a set of change programmes. Each one lists the capabilities that it changes.',
    },
    {
      key: 'units',
      label: 'Units',
      kind: 'set',
      roles: ['units'],
      optional: true,
      hint: 'Add a set of organisation units with the capabilities that they own.',
    },
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      optional: true,
      hint: 'Add links between capabilities, to see who else feels the change.',
    },
    {
      key: 'importance',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance, to put the most important names first.',
    },
  ],
  params: (data) => [
    {
      key: 'programme',
      label: 'Programme',
      type: 'choice',
      options: programmes(data).map((i) => ({ value: i.id, label: i.name })),
      default: widest(data),
    },
  ],
  draw(c) {
    const t = tones(c)
    const items = programmes(c)
    const item = items.find((i) => i.id === c.param('programme')) ?? items[0]
    const owners = ownersOf(c, item)
    const importance = c.maybe('importance')
    const weight = (l: Node) => importance?.of(l) ?? 0
    const seated = whoSits(c, t, item, weight)
    const guests = whoWaits(c, item, weight)
    // A unit that feels the change and has no place comes to the door.
    const missing = c.set('units')?.items.filter((u) => !seated.some((p) => p.item === u)) ?? []
    const waits = missing
      .map((unit) => ({
        unit,
        feels: guests.flatMap((q) => q.feels.map((f) => f.node)).filter((l) => owners(l).includes(unit)),
      }))
      .filter((q) => q.feels.length)
      .sort((a, b) => b.feels.length - a.feels.length)

    const p = planOf(c, !guests.length)
    // The menus change who sits at the table, and in which order the cards come.
    const key = [item.id, c.set('programmes')?.id, c.set('units')?.id, importance?.id].join('|')
    const places = placesOf(c, p, key, seated, waits)
    const { seats, labels, names, radius: R } = places
    const inner = R - 31 * p.s,
      mat = inner * 0.3
    const needed = new Set(guests.flatMap((q) => q.feels.map((f) => f.link.from)))
    const deal = dealt(c, p, key, seated, seats, inner, mat, needed, owners)
    // Where a line can end: at a card, or at the card that stands for the others.
    const at = new Map<Node, Box[]>()
    seated.forEach((q, i) => {
      const { cards, rest } = deal.hands[i]
      const own = new Map(cards.map((v) => [v.node, v.box]))
      // On a small table, a hand can have no place for its last cards. Then the line goes to its person.
      const [x, y] = polar(p.cx, p.cy, inner * 0.92, seats[i].mid)
      const edge = { x: x - 1, y: y - 1, width: 2, height: 2 }
      for (const l of q.cards) at.set(l, [...(at.get(l) ?? []), own.get(l) ?? rest?.box ?? edge])
    })

    c.add(room(p.room, t, p.s, p.tall))
    wood(c, t, p, R)
    const outside = drawGuests(c, t, guests, {
      box: p.room,
      tall: p.tall,
      s: p.s,
      at,
      missing: new Set(missing),
      owners,
      blocks: blocksOf(
        p,
        seats,
        labels,
        deal.hands.flatMap((q) => [...q.cards.map((v) => v.box), ...(q.rest ? [q.rest.box] : [])]),
        R,
        mat,
      ),
    })
    const done = new Set<Node>()
    seated.forEach((q, i) => {
      drawSeat(c, t, p, q, seats[i], labels[i], names[i], R)
      if (sits(q)) c.add(cup(seats[i], deal.blocks, { cx: p.cx, cy: p.cy, r: inner - 6 * p.s, s: p.s, t }))
      drawCards(c, t, q, deal.hands[i], deal, done, owners)
    })
    const people = peopleOf(seated)
    drawMat(c, t, p, item, mat, people ? count(people, ...nounOf(c)) : '')
    plants(c, t, p, labels, outside.near)
    atDoor(c, t, p, waits)

    if (item.nodes.some((l) => owners(l).length > 1))
      c.legends.push({
        type: 'items',
        items: [
          { label: `Small dot on a card: this ${nounOf(c)[0]} has it too`, color: c.quiet, shape: 'dot' },
        ],
      })
    if (c.smallest && !(deal.named && deal.hands.some((h) => h.cards.length)))
      c.leftOut(
        `The table has no room for the names of its ${count(item.nodes.length, 'capability', 'capabilities')}`,
      )
    if (guests.length)
      c.legends.push({
        type: 'items',
        items: [
          {
            label: outside.shared
              ? 'One line for each group: what it needs most'
              : 'Needs a capability that changes',
            color: c.theme.alert,
            shape: 'dash',
          },
          ...(waits.length
            ? [{ label: 'Its owner has no place at the table', color: c.quiet, shape: 'ring' as const }]
            : []),
        ],
      })
    notes(c, item, guests)
    findings(c, item, seated, guests, waits)
    c.description =
      'A round table from above for the programme ' +
      item.name +
      '. ' +
      count(seated.length, 'place') +
      ' at the table and ' +
      count(guests.length, 'group') +
      ' outside the room.'
  },
})

/** What the people at the table are called: the word of the owners in this model, or a domain without them. */
const nounOf = (c: Context): readonly [one: string, more: string] =>
  c.has('units') ? unitNoun(c.set('units')) : [c.top, c.top + 's']
/** The number of units or domains at the table. */
const peopleOf = (seated: readonly Party[]) => sum(seated.map((q) => (sits(q) ? (q.many ?? 1) : 0)))

/** The values for the tooltip: who owns the capability, and what it needs from the programme. */
function notes(c: Context, item: Item, guests: readonly Guest[]) {
  const owners = ownersOf(c, item)
  const { links, named, home } = realOf(c)
  const changed = new Set(named(item))
  const some = (names: readonly string[]) =>
    list(names.length > 3 ? [...names.slice(0, 2), names.length - 2 + ' more'] : names)
  if (c.has('units'))
    for (const l of item.nodes) c.note(l, 'At the table', some(owners(l).map((u) => u.name)) || 'No owner')
  for (const { node } of guests.flatMap((q) => q.feels)) {
    const from = links.filter((l) => home(l.to) === node && changed.has(l.from)).map((l) => l.from.short)
    c.note(node, 'Needs from the programme', some([...new Set(from)]))
  }
}

function findings(
  c: Context,
  item: Item,
  seated: readonly Party[],
  guests: readonly Guest[],
  waits: readonly Late[],
) {
  const owners = ownersOf(c, item)
  const units = c.has('units')
  const people = peopleOf(seated)
  if (isOver(c.atlas, c.set('programmes')!, item))
    c.find(item.name + ' has ended. The table shows who had to be in the room.', item.nodes)
  if (people) c.find(item.name + ' needs ' + count(people, ...nounOf(c)) + ' at the table.', item.nodes)
  const outside = guests.flatMap((q) => q.feels.map((f) => f.node))
  if (guests.length) {
    const size = Math.max(...guests.map((q) => q.feels.length))
    const most = guests.filter((q) => q.feels.length === size).map((q) => q.group.short)
    // At the first level, a capability is not in a group. It is the group.
    const own = guests.every((q) => q.feels.every((f) => f.node === q.group || f.node === q.group.parent))
    c.find(
      (outside.length === 1 ? 'One capability' : outside.length + ' capabilities') +
        levelEnd(c.atlas) +
        ' outside the programme ' +
        (outside.length === 1 ? 'feels' : 'feel') +
        ' the change' +
        (own
          ? ': ' + list(outside.map((l) => l.short))
          : ', in ' + (guests.length === 1 ? 'the group ' + most[0] : guests.length + ' groups')) +
        '.' +
        (most.length < Math.min(4, guests.length)
          ? ' ' + list(most) + (most.length === 1 ? ' has' : ' have') + ' the most.'
          : ''),
      outside,
    )
  } else
    c.find(
      c.has('links')
        ? 'No capability outside the programme needs one that it changes.'
        : 'The model has no links, so the view cannot show who else feels the change.',
    )
  if (waits.length > 2)
    c.find(
      waits.length +
        ` ${nounOf(c)[1]} have no place at the table, but the change touches what they own: ` +
        list(waits.map((q) => q.unit.name)) +
        '.',
      [...new Set(waits.flatMap((q) => q.feels))],
    )
  else
    for (const q of waits.slice(0, 1))
      c.find(
        q.unit.name +
          ' has no place at the table, but the change touches ' +
          list(q.feels.map((l) => l.short)) +
          '.',
        q.feels,
      )
  const nobody = units ? item.nodes.filter((l) => !owners(l).length) : []
  if (nobody.length) c.find('Nobody at the table owns ' + list(nobody.map((l) => l.short)) + '.', nobody)
  const joint = item.nodes.filter((l) => owners(l).length > 1)
  if (joint.length)
    c.find(
      joint.length +
        ' of the ' +
        count(item.nodes.length, 'capability', 'capabilities') +
        ' at the table ' +
        (joint.length === 1 ? 'has' : 'have') +
        ' more than one owner.',
      joint,
    )
}
