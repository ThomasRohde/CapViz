import type { Node } from '../model/types.js'
import { h, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, overlap, random, range, sum } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import { leaf } from './autumn-tree.js'
import { count, decimal } from './view.js'
import type { Context } from './view.js'

/** A leaf on the ground, before it has a place. */
interface Lying {
  l: Node
  long: number
  turn: number
  curl: number
  /** The box round the leaf when its stem is at 0. */
  box: Box
  money: string
  /** True when the money fits in the leaf. If not, it stands after the name. */
  inside: boolean
}
const moneySize = (long: number) => clamp(long * 0.15, 11.5, 22)

/** True when a box is inside a shape. */
function holdsBox(p: Polygon, x: number, y: number, w: number, tall: number) {
  const inside = (px: number, py: number) => {
    let odd = false
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, ay] = p[i],
        [bx, by] = p[j]
      if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) odd = !odd
    }
    return odd
  }
  return [-1, 0, 1].every(
    (s) => inside(x + (s * w) / 2, y - tall / 2) && inside(x + (s * w) / 2, y + tall / 2),
  )
}

function lie(c: Context, l: Node, long: number): Lying {
  const next = random(l.id + 'fall')
  const turn = (next() < 0.5 ? 0 : Math.PI) + (next() - 0.5) * 1.7
  const curl = (next() - 0.5) * 0.2
  const { points, middle } = leaf([0, 0], turn, long, curl)
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  const value = c.measure('size').of(l)
  const money = value === undefined ? '' : decimal(value)
  const size = moneySize(long)
  const inside =
    !!money && holdsBox(points, middle[0], middle[1], c.text.width(money, size, 700), size * 0.8)
  return {
    l,
    long,
    turn,
    curl,
    box: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y },
    money,
    inside,
  }
}

interface Landing {
  item: Lying
  /** The box round the leaf and its name. */
  box?: Box
  /** The size of the name, or 0 without a name. */
  label: number
  lines: string[]
  /** The middle of a leaf that lies in the heap. */
  heap?: Point
}
export interface Ground {
  places: ReadonlyMap<Node, Landing>
  /** The leaves without room for a name lie together. The words about them have a fixed place. */
  heap?: { x: number; base: number }
}

/**
 * Put leaves together in a heap. They lie half on top of each other, because one text tells about all of
 * them. The leaves that fall first are in the middle, so the heap grows with the wind.
 */
function stack(items: readonly Lying[], hold: ReadonlyMap<Node, number>, most: number, tall: number) {
  const order = [...items].sort((a, b) => hold.get(a.l)! - hold.get(b.l)! || a.l.index - b.l.index)
  const gap = Math.sqrt(sum(order.map((q) => (q.long * 0.6 + 2) ** 2)) / order.length)
  const large = Math.max(...order.map((q) => q.long)) * 0.45
  // Half of an ellipse: wide enough for all leaves, and not higher than the space.
  const need = (order.length * gap * gap * 0.92 * 4) / Math.PI
  const wide = clamp(Math.max(Math.sqrt(need * 3.2), need / Math.max(gap, tall - large)), gap, most)
  const high = need / wide
  const row = gap * 0.8
  const spots = range(Math.ceil((high * 1.6) / row) + 1)
    .flatMap((k) =>
      range(2 * Math.ceil((wide * 0.8) / gap) + 1).map((i): Point => {
        const x = (i - Math.ceil((wide * 0.8) / gap) + (k % 2 ? 0.5 : 0)) * gap
        return [x, k * row]
      }),
    )
    .map((p) => ({ p, far: Math.hypot(p[0] / wide, p[1] / high / 2) }))
    .sort((a, b) => a.far - b.far || a.p[0] - b.p[0])
  const places = new Map(
    order.map((q, i): [Node, Point] => {
      const next = random(q.l.id + 'lift')
      const [x, y] = spots[Math.min(i, spots.length - 1)].p
      return [q.l, [x + (next() - 0.5) * gap * 0.5, -(y + q.long * 0.36 + (next() - 0.5) * gap * 0.35)]]
    }),
  )
  const at = order.map((q) => ({
    x: Math.abs(places.get(q.l)![0]),
    y: -places.get(q.l)![1],
    r: q.long * 0.45,
  }))
  return {
    spots: places,
    wide: 2 * Math.max(...at.map((q) => q.x + q.r)),
    tall: Math.max(...at.map((q) => q.y + q.r)),
  }
}

/**
 * Where each leaf lands. Every leaf that the strongest wind can take gets its place now, the weakest one
 * near the trunk. So a leaf always lands at the same place, and the leaves on the ground stay where they
 * are when the wind changes. When there are too many leaves for their names, the weakest ones have a
 * name, and all others lie in one heap.
 */
export function landings(
  c: Context,
  o: {
    hold: ReadonlyMap<Node, number>
    lengths: readonly number[]
    /** The width of the trunk, and the height of the ground at its foot. */
    base: number
    soil: number
    signs: readonly Box[]
  },
): Ground {
  const { hold, lengths, base, soil, signs } = o
  const { max: strongest, default: usual } = c.view.params!(c)[0] as { max: number; default: number }
  const early = (l: Node) => hold.get(l)! < usual
  // The leaves that fall in the usual wind have the best places. Of the others, a large one needs room first.
  const loose = [...hold.keys()]
    .filter((l) => hold.get(l)! < strongest)
    .sort((a, b) =>
      early(a) && early(b)
        ? hold.get(a)! - hold.get(b)! || a.index - b.index
        : Number(early(b)) - Number(early(a)) || lengths[b.index] - lengths[a.index],
    )
  const top = soil + 32
  const trunk: Box = { x: c.width / 2 - base * 1.5, y: soil - 40, width: base * 3, height: 74 }
  const key = [
    'land',
    base,
    ...loose.map((l) => l.id + ' ' + Math.round(lengths[l.index] * 10)),
    ...signs.flatMap((b) => [b.x, b.width]),
  ]
  return c.keep(key.join(' '), () => {
    const items = loose.map((l) => lie(c, l, lengths[l.index]))
    const cx = c.width / 2,
      cy = top + (c.height - top) * 0.42
    interface Way {
      first: readonly number[]
      late: readonly number[]
      /** The width at which a name takes a second line. */
      wrap?: number
      /** How much the places differ from a neat order. The usual value is 0.25. */
      loose?: number
    }
    const lay = (list: readonly Lying[], way: Way, busy: readonly Box[], step: number) => {
      const taken = [trunk, ...signs, ...busy]
      return list.map((item): Landing => {
        const next = random(item.l.id + 'land')
        const find = (text: number, tall: number) => {
          const w = Math.max(item.box.width, text) + 8,
            high = item.box.height + tall + 5
          let best: Box | undefined
          let near = Infinity
          for (let y = top; y + high <= c.height; y += 5 * step)
            for (let x = 4; x + w <= c.width - 4; x += 8 * step) {
              // Leaves do not lie in rows, so the best distance is a little different for each of them.
              const far =
                Math.hypot((x + w / 2 - cx) / 2.6, y + high / 2 - cy) * (1 + (way.loose ?? 0.25) * next())
              if (far >= near) continue
              const box = { x, y, width: w, height: high }
              if (taken.some((q) => overlap(q, box))) continue
              near = far
              best = box
            }
          return best
        }
        // The name is large when it has room, and else smaller. The last leaves can lie without a name.
        for (const label of early(item.l) ? way.first : way.late) {
          const lines = label ? c.text.wrap(item.l.short, label, way.wrap ?? Infinity, 600) : []
          const money = item.inside ? 0 : 5 + c.text.width(item.money, label, 700)
          const box = find(
            Math.max(
              0,
              ...lines.map((v, k) => c.text.width(v, label, 600) + (k === lines.length - 1 ? money : 0)),
            ),
            lines.length * label * 1.15,
          )
          if (!box) continue
          taken.push(box)
          return { item, box, label, lines }
        }
        return { item, label: 0, lines: [] }
      })
    }
    const done = (list: readonly Landing[]): Ground => ({
      places: new Map(list.map((q) => [q.item.l, q])),
    })
    const first = items.filter((q) => early(q.l)).length
    const least = Math.max(9.8, c.text.floor)
    if (first <= 32 && items.length <= 60) {
      // Smaller names when a leaf has no place, or when one of the first leaves has no name.
      const good = (list: readonly Landing[]) => list.every((q) => q.box && (q.label || !early(q.item.l)))
      for (const way of [
        { first: [13, 12], late: [11, 0] },
        { first: [13, 12], late: [0] },
        { first: [11, 10], late: [10, 0] },
        { first: [11, 10], late: [0] },
        { first: [11, 10], late: [0], wrap: 84 },
        { first: [least], late: [0], wrap: 72 },
      ]) {
        const spots = lay(items, way, [], 1)
        if (good(spots)) return done(spots)
      }
    }
    // The heap lies between the two signs, before the trunk.
    const size = clamp(c.width / 100, 11, 14)
    const [left, right] = [signs[0].x + signs[0].width, signs[1].x].map((v) => clamp(v, 0, c.width))
    const x = (left + right) / 2
    const ground = c.height - size * 2.5 - 8
    const space = ground - soil - 38
    const ways: Way[] = [
      { first: [12, 11], late: [11], wrap: 92 },
      { first: [11, 10], late: [10], wrap: 84 },
      { first: [11, 10], late: [10], wrap: 78, loose: 0.03 },
      { first: [least], late: [least], wrap: 70, loose: 0.03 },
    ]
    // All leaves that fall in the usual wind have a name when there is room for that.
    const counts = [first, first - 1, first - 2, 40, 34, 29, 25, 21, 18, 15, 12, 10, 8, 6, 4, 2, 0]
    for (const many of counts) {
      if (many >= items.length || many > Math.min(first, 40)) continue
      const own = items.slice(many)
      const pile = stack(own, hold, (right - left) * 0.7, space)
      const wide = Math.max(pile.wide, c.text.width('and 888 more leaves', size, 700))
      // A heap is narrow at its top.
      const busy = [0, 0.55].map((t) => ({
        x: x - (wide * (1 - t * 0.4)) / 2 - 6,
        y: ground - pile.tall * (t ? 1 : 0.62) - 4,
        width: wide * (1 - t * 0.4) + 12,
        height: c.height,
      }))
      for (const way of ways) {
        const spots = lay(items.slice(0, many), way, busy, many > 24 ? 2 : 1)
        if (!spots.every((q) => q.box)) continue
        const rest = own.map((item): Landing => {
          const [dx, dy] = pile.spots.get(item.l)!
          return { item, label: 0, lines: [], heap: [x + dx, ground + dy] }
        })
        return { ...done([...spots, ...rest]), heap: { x, base: ground } }
      }
    }
    return done([])
  })
}

/** The leaves on the ground, each with its name and its money, and the heap of all others. */
export function fallenLeaves(
  c: Context,
  fallen: readonly Node[],
  { places, heap }: Ground,
  colour: (l: Node) => string,
  blade: (shape: ReturnType<typeof leaf>, long: number, fill: string) => Mark[],
): (Mark | false)[] {
  const single = fallen.filter((l) => places.get(l)!.box)
  const rest = fallen.filter((l) => places.get(l)!.heap)
  const marks = single.map((l) => {
    const { item: q, box, label, lines } = places.get(l)!
    const { width, height } = q.box
    const mx = box!.x + box!.width / 2
    const y = box!.y
    const at: Point = [mx - q.box.x - width / 2, y - q.box.y]
    const shape = leaf(at, q.turn, q.long, q.curl)
    const shadow = leaf([at[0] + 1.5, at[1] + 3.5], q.turn, q.long, q.curl)
    const fill = colour(q.l)
    const inner = moneySize(q.long)
    const last = lines.length - 1
    return c.cap(
      q.l,
      { x: mx - width / 2, y, width, height },
      {},
      path(shadow.outline, { fill: '#2A1D10', 'fill-opacity': 0.16 }),
      ...blade(shape, q.long, fill),
      q.inside &&
        c.label(shape.middle[0], shape.middle[1] + inner * 0.35, q.money, inner, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: c.on(fill),
        }),
      ...lines.map((text, k) =>
        h(
          'text',
          {
            x: mx,
            y: y + height + label + 1 + k * label * 1.08,
            'font-size': label,
            'text-anchor': 'middle',
            'font-weight': 600,
          },
          text,
          k === last && !q.inside && !!q.money && h('tspan', { dx: 5, 'font-weight': 700 }, q.money),
        ),
      ),
    )
  })
  if (!heap || !rest.length) return marks
  const size = clamp(c.width / 100, 11, 14)
  const value = c.measure('size')
  // One or two leaves have their names. More leaves have only their number and their sum.
  const wide = c.text.width('and 888 more leaves', size, 700)
  const own = rest.map((l): [string, string, number] => [l.short, places.get(l)!.item.money, 600])
  const words: [string, string, number][] =
    rest.length < 3 &&
    own.every(([name, money]) => c.text.width(name, size, 600) + c.text.width(money, size, 700) + 5 < wide)
      ? own
      : [
          [
            rest.length < fallen.length
              ? 'and ' + count(rest.length, 'more leaf', 'more leaves')
              : count(rest.length, 'leaf', 'leaves'),
            '',
            700,
          ],
          [value.text(sum(rest.map((l) => value.of(l) ?? 0))), '', 500],
        ]
  const ends = rest.map((l) => Math.abs(places.get(l)!.heap![0] - heap.x) + places.get(l)!.item.long * 0.5)
  // The highest leaves are at the back.
  const piled = [...rest]
    .sort((a, b) => places.get(a)!.heap![1] - places.get(b)!.heap![1])
    .map((l) => {
      const { item: q, heap: spot } = places.get(l)!
      const [x, y] = spot!
      const turn = random(l.id + 'turn')() * 2 * Math.PI
      const [mx, my] = leaf([0, 0], turn, q.long, q.curl).middle
      const at: Point = [x - mx, y - my]
      const under = leaf([at[0] + 0.8, at[1] + 1.8], turn, q.long, q.curl)
      const r = q.long * 0.4
      return c.cap(
        l,
        { x: x - r, y: y - r, width: 2 * r, height: 2 * r },
        {},
        path(under.outline, { fill: '#2A1D10', 'fill-opacity': 0.3 }),
        ...blade(leaf(at, turn, q.long, q.curl), q.long, colour(l)),
      )
    })
  return [
    h('ellipse', {
      cx: heap.x,
      cy: heap.base + 1,
      rx: Math.max(...ends) + 8,
      ry: 6,
      fill: '#2A1D10',
      'fill-opacity': 0.14,
    }),
    ...marks,
    ...piled,
    ...words.map(([text, money, weight], k) =>
      h(
        'text',
        {
          x: heap.x,
          y: heap.base + size * (1.4 + 1.1 * k) + 4,
          'font-size': size,
          'text-anchor': 'middle',
          'font-weight': weight,
        },
        text,
        !!money && h('tspan', { dx: 5, 'font-weight': 700 }, money),
      ),
    ),
  ]
}
