import type { Item, ItemSet, Node } from '../model/types.js'
import { circle, g, n, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, draw, overlap, random, range } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { mix } from '../scene/color.js'
import { alive } from './alive.js'
import { halo } from './parts.js'
import { cluster } from './spectrum-order.js'
import type { Branch } from './spectrum-order.js'
import { count, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

const dark = '#0A0F16'
const plate = '#030609'

const usable = (s: ItemSet) => s.items.filter((i) => i.nodes.length).length > 1
/** The sets that have at least two items to compare. */
const setsOf = (data: Data) => [...data.atlas.sets.values()].filter(usable)

export const spectrum = defineView({
  id: 'spectrum',
  title: 'Spectrum',
  question: 'Who does the same work?',
  family: 'overview',
  guide:
    'Each dark strip is a unit, a product or a system. A bright line shows each capability that it uses. Strips with the same lines do the same work, and stand together. The brackets show how much they share.',
  aspect: 1.6,
  ground: () => dark,
  channels: [
    {
      key: 'set',
      label: 'Strips',
      kind: 'set',
      roles: ['units', 'products', 'systems', 'journeys', 'programmes'],
      any: true,
      accept: usable,
      hint: 'Add a set with two or more items, such as units, products or systems, and the capabilities that each one uses.',
    },
  ],
  params: (data) => [
    {
      key: 'strips',
      label: 'Compare',
      type: 'choice',
      options: setsOf(data).map((s) => ({ value: s.id, label: s.label })),
      default: data.set('set')!.id,
    },
  ],
  draw(c) {
    const set = c.atlas.sets.get(String(c.param('strips'))) ?? c.set('set')!
    const items = set.items.filter((i) => i.nodes.length)
    const { root, share } = c.atlas.memo('spectrum ' + set.id, () => cluster(items))
    const order = root.items
    const top = closest(items, share)
    const plan = layout(c, items.length)
    c.add(
      light(c, plan),
      strips(c, plan, set, items, order, top),
      tree(c, plan, root, order, top),
      headline(c, plan, items, top),
    )
    c.legends.push({
      type: 'items',
      items: [
        { label: 'The strip uses this capability', color: c.quiet, shape: 'line' },
        ...(top.share > 0
          ? [
              {
                label: 'All strips in the white frame use it',
                color: '#FFFFFF',
                shape: 'line' as const,
              },
            ]
          : []),
      ],
    })
    findings(c, items, share, top)
    c.description =
      count(items.length, 'dark strip') +
      ' with a bright line for each capability that an item of ' +
      set.label +
      ' uses. Strips with the same lines are beside each other.'
  },
})

/** The items that have the most in common: two items, or all the ones that are equal. */
interface Twins {
  items: number[]
  share: number
  /** The capabilities that all of them have. */
  both: ReadonlySet<Node>
}
function closest(items: readonly Item[], share: readonly number[][]): Twins {
  let best = { items: [0, 1], share: -1, worth: 0 }
  share.forEach((row, a) =>
    row.forEach((s, b) => {
      if (b <= a) return
      const group = s > 0.9999 ? items.map((_, i) => i).filter((i) => share[a][i] > 0.9999) : [a, b]
      const worth = group.length * 1000 + items[a].nodes.length
      if (s > best.share + 1e-9 || (s > best.share - 1e-9 && worth > best.worth))
        best = { items: group, share: s, worth }
    }),
  )
  const both = items[best.items[0]].nodes.filter((l) => best.items.every((i) => items[i].nodes.includes(l)))
  return { items: best.items, share: best.share, both: new Set(both) }
}

/**
 * The view has two directions: `u` goes along the capabilities and `v` goes from the light to the
 * last strip. In a tall space, the capabilities go down the page, so that their names stay level.
 */
interface Plan {
  tall: boolean
  /** True when the names of the capabilities are not turned. */
  level: boolean
  /** The start and the end of the capabilities. */
  u0: number
  u1: number
  pitch: number
  /** The start of each capability. */
  at: (l: Node) => number
  /** Where the reference strip starts and ends. */
  ref: readonly [number, number]
  /** Where the strips start, and the room for each one. */
  body: number
  row: number
  gap: number
  /** The room for the names of the strips and for the tree. */
  names: number
  tree: number
  point: (u: number, v: number) => Point
  box: (u: number, v: number, du: number, dv: number) => Box
}

function layout(c: Context, strips: number): Plan {
  const { leaves, domains } = c.atlas
  const tall = c.height > c.width * 1.1
  const along = tall ? c.height : c.width
  const across = tall ? c.width : c.height
  const names = tall ? 104 : clamp(along * 0.115, 104, 210)
  const tree = tall ? 120 : clamp(along * 0.108, 84, 210)
  const u0 = names + 14,
    u1 = along - tree - 14
  const space = Math.min(4, 40 / domains.length)
  const pitch = (u1 - u0 - space * (domains.length - 1)) / leaves.length
  const thick = tall ? 24 : clamp(across * 0.045, 20, 40)
  // The names of the capabilities need this much room beside the reference strip.
  const size = nameSize(pitch)
  const most = Math.max(...leaves.map((l) => c.text.width(l.short, size, 700)))
  // With a small number of capabilities, a name fits in the width of its own line.
  const level = !tall && pitch > most + 10
  const long = level ? 40 : clamp(most + 18, 60, tall ? 126 : Math.max(104, across * 0.17))
  // Two or three strips do not need all the room, so the light gets more of it.
  const head = tall ? clamp(across * 0.19, 110, 150) : clamp(across * (strips > 12 ? 0.27 : 0.32), 110, 330)
  const row = Math.min((across - head - thick - long - 4) / strips, tall ? 90 : 150)
  const free = across - thick - long - 4 - row * strips
  const start = tall ? head : Math.min(free, across * 0.5)
  const ref = [start, start + thick] as const
  return {
    tall,
    level,
    u0,
    u1,
    pitch,
    at: (l) => u0 + l.index * pitch + l.domain.index * space,
    ref,
    body: start + thick + long,
    row,
    gap: clamp(row * 0.2, 1.5, 14),
    names,
    tree,
    point: (u, v) => (tall ? [v, u] : [u, v]),
    box: (u, v, du, dv) =>
      tall ? { x: v, y: u, width: dv, height: du } : { x: u, y: v, width: du, height: dv },
  }
}

const nameSize = (pitch: number) => clamp(pitch * 0.93, 9.5, 13.5)

const block = (b: Box, attrs: Mark['attrs']) => rect(b.x, b.y, b.width, b.height, attrs)
/** The colour of a domain as light: stronger than on paper. */
const glow = (c: Context, node: Node, more = 0) => {
  const hue = c.theme.dark ? c.color(node) : mix(c.color(node), '#FFFFFF', 0.22)
  return mix(hue, '#FFFFFF', more)
}

/** White light goes into the prism, and one beam for each domain comes out of it. */
function light(c: Context, p: Plan): Child[] {
  const [v1] = p.ref
  const middle = (p.u0 + p.u1) / 2
  // The corners of the prism, the place where the light goes in, and the side where it comes out.
  const size = p.tall ? v1 * 0.62 : v1 * 0.66
  const h = size * 0.87
  const cx = p.tall ? v1 * 0.4 : middle
  const y0 = p.tall ? middle - h / 2 : v1 * 0.05
  const a: Point = [cx, y0],
    b: Point = [cx - size / 2, y0 + h],
    d: Point = [cx + size / 2, y0 + h]
  const on = (s: Point, e: Point, t: number): Point => [s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t]
  const into = on(a, b, 0.52)
  const out: [Point, Point] = p.tall ? [on(a, d, 0.36), on(a, d, 0.78)] : [on(b, d, 0.3), on(b, d, 0.76)]
  const thick = clamp(size * 0.045, 4, 11)
  // The beam comes from the left side of the page and falls a little.
  const fall = p.tall ? 0.25 : Math.min(0.16, Math.max(0, into[1] - 14) / into[0])
  const far: Point = [-300, into[1] - (into[0] + 300) * fall]
  // The part of the light for each domain, from 0 to 1.
  const parts: [number, number][] = c.atlas.domains.map((dom) => [
    (p.at(dom.leaves[0]) - p.u0) / (p.u1 - p.u0),
    (p.at(dom.leaves[dom.leaves.length - 1]) + p.pitch - p.u0) / (p.u1 - p.u0),
  ])
  const slope: Point = [thick * 0.12, thick * 0.5]
  const beams = c.atlas.domains.map((dom, i) => {
    const from = p.at(dom.leaves[0]),
      to = p.at(dom.leaves[dom.leaves.length - 1]) + p.pitch
    const [t0, t1] = parts[i]
    const id = 'beam' + i + '-' + c.uid
    const mid = on(out[0], out[1], (t0 + t1) / 2)
    const end = p.point((from + to) / 2, v1)
    c.defs.push({
      tag: 'linearGradient',
      attrs: { id, gradientUnits: 'userSpaceOnUse', x1: mid[0], y1: mid[1], x2: end[0], y2: end[1] },
      children: [0.95, 0.36].map((o, offset) => ({
        tag: 'stop',
        attrs: { offset, 'stop-color': glow(c, dom), 'stop-opacity': o },
        children: [],
      })),
    })
    return path(
      draw([on(out[0], out[1], t0), on(out[0], out[1], t1), p.point(to, v1), p.point(from, v1)]),
      {
        fill: 'url(#' + id + ')',
      },
    )
  })
  const next = random('dust')
  const long = into[0] - far[0]
  return [
    ...beams,
    // Dust in the light, which shows the way of the beam.
    range(p.tall ? 0 : 26).map((i) => {
      const t = 0.34 + next() * 0.62
      const y = far[1] + (into[1] - far[1]) * t + (next() - 0.5) * thick * 9
      return circle(far[0] + long * t, y, 0.5 + next() * 0.9, {
        fill: '#FFFFFF',
        'fill-opacity': 0.25 + 0.45 * next(),
        ...alive(i % 2 ? 'twinkle' : 'bob', { time: 5 + 5 * next(), delay: 9 * next(), by: 5 }),
      })
    }),
    path(draw([a, b, d]), { fill: '#16222D' }),
    path(draw([a, on(a, b, 0.999), on(b, d, 0.18)]), { fill: '#223442' }),
    path(draw([a, d, on(b, d, 0.86)]), { fill: '#101A23' }),
    // Inside the glass the light starts to spread.
    ...c.atlas.domains.map((dom, i) => {
      const [t0, t1] = parts[i]
      const side = (t: number): Point => {
        const k = p.tall ? 1 - t : t
        return [into[0] + slope[0] * (2 * k - 1), into[1] - slope[1] * (2 * k - 1)]
      }
      return path(draw([side(t0), side(t1), on(out[0], out[1], t1), on(out[0], out[1], t0)]), {
        fill: glow(c, dom, 0.55),
        'fill-opacity': 0.62,
      })
    }),
    path(draw([a, b, d]), {
      fill: 'none',
      stroke: '#DDEAF1',
      'stroke-width': 1.8,
      'stroke-linejoin': 'round',
    }),
    path(
      draw([
        [far[0], far[1] - thick / 2],
        [into[0] + slope[0], into[1] - slope[1]],
        [into[0] - slope[0], into[1] + slope[1]],
        [far[0], far[1] + thick / 2],
      ]),
      { fill: '#FFFFFF' },
    ),
  ]
}

/** The reference strip with the names, and one strip for each item. */
function strips(
  c: Context,
  p: Plan,
  set: ItemSet,
  items: readonly Item[],
  order: readonly number[],
  top: Twins,
): Child[] {
  const { leaves, domains } = c.atlas
  const has = items.map((i) => new Set(i.nodes))
  const tallRow = p.row - p.gap
  const V = (k: number) => p.body + k * p.row + p.gap / 2
  // Equal items are always beside each other, because they join first.
  const near = (k: number) => top.share > 0 && top.items.includes(order[k])
  const both = (l: Node) => top.both.has(l)
  const marks: Mark[] = []
  order.forEach((i, k) => {
    const item = items[i]
    const strong = near(k)
    marks.push(
      g(
        { 'data-item': set.id + '/' + item.id },
        block(p.box(p.u0 - 5, V(k), p.u1 - p.u0 + 10, tallRow), {
          fill: plate,
          stroke: '#2A3A47',
          'stroke-width': 0.8,
          rx: Math.min(2.5, tallRow / 5),
        }),
        domains.map((d) => {
          const from = p.at(d.leaves[0])
          return block(
            p.box(from, V(k) + 1, p.at(d.leaves[d.leaves.length - 1]) + p.pitch - from, tallRow - 2),
            { fill: glow(c, d), 'fill-opacity': 0.1 },
          )
        }),
        stripName(c, p, item, V(k) + tallRow / 2, strong),
      ),
    )
  })
  const [v0, v1] = p.ref
  const names = nameSome(c, p, leaves, both, has)
  const wide = clamp(p.pitch * 0.42, 1.4, 16)
  const soft = Math.min(p.pitch * 0.92, wide * 2.2)
  return [
    ...marks,
    ...leaves.map((l) => {
      const u = p.at(l),
        mid = u + p.pitch / 2
      const mine = both(l)
      const hue = glow(c, l)
      const lines: Mark[] = []
      order.forEach((i, k) => {
        if (!has[i].has(l)) return
        const strong = mine && near(k)
        const on = strong && k + 1 < order.length && near(k + 1)
        lines.push(
          block(p.box(mid - soft / 2, V(k) + 1, soft, tallRow - 2), {
            fill: hue,
            'fill-opacity': strong ? 0.5 : 0.26,
          }),
          block(p.box(mid - wide / 2, V(k) + 1, wide, tallRow - 2), {
            fill: strong ? glow(c, l, 0.72) : hue,
          }),
        )
        // A line goes on to the next strip when both have it.
        if (k + 1 < order.length && has[order[k + 1]].has(l))
          lines.push(
            block(p.box(mid - wide / 2, V(k) + tallRow - 1, wide, p.gap + 2), {
              fill: on ? glow(c, l, 0.72) : hue,
              'fill-opacity': on ? 1 : 0.4,
            }),
          )
      })
      const cell = p.box(u + 0.5, v0, p.pitch - 1, v1 - v0)
      return c.cap(l, cell, {}, block(cell, { fill: hue, 'data-mark': 1 }), names.get(l), lines)
    }),
    ...domains.map((d) => domainName(c, p, d)),
    !p.tall &&
      c.block(
        0,
        (v0 + v1) / 2,
        c.text.place('All capabilities', {
          width: p.names,
          height: v1 - v0,
          max: 15,
          min: 10,
          weight: 600,
          lines: 2,
        }),
        {
          'text-anchor': 'end',
          'font-weight': 600,
          fill: c.quiet,
          transform: 'translate(' + n(p.names) + ' 0)',
        },
      ),
    top.share > 0 && frame(p, V(order.findIndex((_, k) => near(k))), tallRow, top.items.length),
  ]
}

/** One line round the strips that have the most in common. */
function frame(p: Plan, v: number, tallRow: number, count: number): Mark {
  const out = Math.min(4, p.gap * 0.4)
  const long = (count - 1) * p.row + tallRow
  return block(p.box(p.u0 - 5 - out, v - out, p.u1 - p.u0 + 10 + 2 * out, long + 2 * out), {
    fill: 'none',
    stroke: '#FFFFFF',
    'stroke-width': 1.8,
    rx: 4,
    'pointer-events': 'none',
  })
}

function stripName(c: Context, p: Plan, item: Item, v: number, strong: boolean): Mark {
  const room = p.row - 3
  const weight = strong ? 700 : 600
  const fit = c.text.place(item.name, {
    width: p.names,
    height: Math.max(12, Math.min(room, 36)),
    max: 15,
    min: 9.5,
    weight,
    lines: 2,
  })
  const fill = strong ? '#FFFFFF' : c.quiet
  const more = room > fit.height + 18
  const total = fit.height + (more ? 15 : 0)
  const lines = (x: number, y: number) => [
    c.lines(x, y - total / 2 + fit.size * 0.82, fit.lines, fit.size, fit.leading, {
      'text-anchor': p.tall ? 'start' : 'end',
      'font-weight': weight,
      fill,
    }),
    more &&
      c.label(x, y + total / 2 - 2, count(item.nodes.length, 'capability', 'capabilities'), 11.5, {
        'text-anchor': p.tall ? 'start' : 'end',
        fill: c.quiet,
      }),
  ]
  return p.tall
    ? g({ transform: 'translate(' + n(v) + ' ' + n(p.names + 2) + ') rotate(-90)' }, ...lines(0, 0))
    : g({}, ...lines(p.names, v))
}

/** The names of the capabilities. When there is no room for all, the ones in the most strips come first. */
function nameSome(
  c: Context,
  p: Plan,
  leaves: readonly Node[],
  both: (l: Node) => boolean,
  has: readonly ReadonlySet<Node>[],
) {
  const size = nameSize(p.pitch)
  const uses = new Map(leaves.map((l) => [l, has.filter((s) => s.has(l)).length]))
  const need = size * 0.96
  const taken: number[] = []
  const out = new Map<Node, Mark>()
  const v = p.ref[1] + 6
  const room = p.level ? p.pitch - 6 : p.body - p.ref[1] - 12
  const rank = [...leaves].sort(
    (a, b) => Number(both(b)) - Number(both(a)) || uses.get(b)! - uses.get(a)! || a.index - b.index,
  )
  for (const l of p.pitch >= need ? leaves : rank) {
    const u = p.at(l) + p.pitch / 2
    if (p.pitch < need && (!uses.get(l) || taken.some((t) => Math.abs(t - u) < need))) continue
    taken.push(u)
    const weight = both(l) ? 700 : 500
    const text = c.text.cut(l.short, size, room, weight)
    const attrs = { 'font-weight': weight, fill: both(l) ? '#FFFFFF' : uses.get(l) ? c.quiet : '#5F717D' }
    out.set(
      l,
      p.tall
        ? c.label(v, u + size * 0.35, text, size, attrs)
        : p.level
          ? c.label(u, v + size, text, size, { ...attrs, 'text-anchor': 'middle' })
          : c.label(0, 0, text, size, {
              ...attrs,
              x: null,
              y: null,
              'text-anchor': 'end',
              transform: 'translate(' + n(u + size * 0.35) + ' ' + n(v) + ') rotate(-90)',
            }),
    )
  }
  return out
}

function domainName(c: Context, p: Plan, d: Node): Mark | undefined {
  const from = p.at(d.leaves[0]),
    long = p.at(d.leaves[d.leaves.length - 1]) + p.pitch - from
  const [v0, v1] = p.ref
  if (p.tall) {
    const hue = glow(c, d)
    const text = c.text.place(d.short, {
      width: long - 4,
      height: 14,
      max: 13,
      min: 9.5,
      weight: 700,
      lines: 1,
    })
    if (long < 40) return undefined
    return g(
      {
        transform: 'translate(' + n((v0 + v1) / 2) + ' ' + n(from + long / 2) + ') rotate(-90)',
        'pointer-events': 'none',
      },
      c.block(0, 0, text, { 'font-weight': 700, fill: c.on(hue), ...halo(hue, 3) }),
    )
  }
  if (long < 44) return undefined
  const text = c.text.place(d.short, {
    width: long - 6,
    height: 34,
    max: 15,
    min: 9.5,
    weight: 700,
    lines: 2,
  })
  return c.block(from + long / 2, v0 - 7 - text.height / 2, text, {
    'font-weight': 700,
    fill: '#FFFFFF',
    'pointer-events': 'none',
  })
}

/** The brackets at the end of the strips. The distance from the strips shows how much two branches share. */
function tree(c: Context, p: Plan, root: Branch, order: readonly number[], top: Twins): Child[] {
  const start = p.u1 + 14,
    long = p.tree - 16
  // Strong ties are near the strips. The curve gives the weak ones more room.
  const U = (share: number) => start + 4 + (1 - share) ** 1.7 * (long - 4)
  const V = (i: number) => p.body + (order.indexOf(i) + 0.5) * p.row
  const marks: Mark[] = []
  const labels: { u: number; v: number; share: number; strong: boolean }[] = []
  const go = (b: Branch): { u: number; v: number } => {
    if (!b.parts) return { u: start - 6, v: V(b.items[0]) }
    const ends = b.parts.map(go)
    const u = U(b.share)
    // Two branches with nothing in common have no bracket.
    if (b.share < 0.01) return { u, v: (ends[0].v + ends[1].v) / 2 }
    const strong = top.share > 0 && b.items.every((i) => top.items.includes(i))
    const v = (ends[0].v + ends[1].v) / 2
    marks.push(
      path(
        draw(
          [
            [ends[0].u, ends[0].v],
            [u, ends[0].v],
            [u, ends[1].v],
            [ends[1].u, ends[1].v],
          ].map(([a, b1]) => p.point(a, b1)),
          false,
        ),
        {
          fill: 'none',
          stroke: strong ? '#FFFFFF' : '#6C8290',
          'stroke-width': strong ? 2.6 : 1.3,
          'stroke-linejoin': 'round',
        },
      ),
    )
    labels.push({ u, v, share: b.share, strong })
    return { u, v }
  }
  go(root)
  const taken: Box[] = []
  labels.sort((a, b) => Number(b.strong) - Number(a.strong) || b.share - a.share)
  const texts = labels.flatMap(({ u, v, share, strong }) => {
    const size = strong ? 16 : 11.5
    const text = Math.round(share * 100) + '%'
    const w = c.text.width(text, size, strong ? 700 : 600)
    const [x, y] = p.point(u + 5, v)
    const at = p.tall ? { x: x - w / 2, y: y + size } : { x, y: y + size * 0.35 }
    const box = { x: at.x, y: at.y - size * 0.8, width: w, height: size }
    if (box.x + w > c.width || taken.some((t) => overlap(t, box, 1))) return []
    taken.push(box)
    return [
      c.label(at.x, at.y, text, size, {
        'font-weight': strong ? 700 : 600,
        fill: strong ? '#FFFFFF' : c.quiet,
        ...halo(dark, 4),
      }),
    ]
  })
  const title = 'Work in common'
  return [
    ...marks,
    ...texts,
    !p.tall &&
      marks.length > 0 &&
      c.text.width(title, 12.5, 600) < c.width - p.u1 - 10 &&
      c.label(c.width, p.body - 8, title, 12.5, {
        'text-anchor': 'end',
        'font-weight': 600,
        fill: c.quiet,
      }),
  ]
}

/** The answer in one large number. */
function headline(c: Context, p: Plan, items: readonly Item[], top: Twins): Mark | undefined {
  if (top.share <= 0) return undefined
  const words = 'of the work of ' + list(top.items.map((i) => items[i].name)) + ' is the same'
  const full = p.tall ? p.body - 14 : clamp(c.width * 0.19, 160, 250)
  // The text must end above the names of the domains.
  const low = p.tall ? p.u0 - 6 : p.ref[0] - 46
  let size = p.tall ? 40 : clamp(c.width * 0.056, 38, 84),
    small = p.tall ? 12 : 15,
    room = full,
    text = c.text.wrap(words, small, room)
  while (size > 26 && size * 0.76 + small * (0.4 + 1.2 * text.length) > low) {
    size -= 3
    small = Math.max(10.5, small - 0.5)
    text = c.text.wrap(words, small, room)
  }
  // Lines of almost the same length are easier to read.
  while (room > 90 && c.text.wrap(words, small, room - 6).length === text.length) room -= 6
  text = c.text.wrap(words, small, room)
  const x = p.tall ? 0 : c.width
  const anchor = { 'text-anchor': p.tall ? 'start' : 'end' }
  return g(
    {},
    c.label(x, size * 0.76, Math.round(top.share * 100) + '%', size, {
      ...anchor,
      'font-weight': 700,
      'letter-spacing': '-0.02em',
      fill: '#FFFFFF',
    }),
    c.lines(x, size * 0.76 + small * 1.45, text, small, small * 1.2, { ...anchor, fill: c.ink }),
  )
}

function findings(c: Context, items: readonly Item[], share: readonly number[][], top: Twins) {
  const names = list(top.items.map((i) => items[i].name))
  const shared = [...top.both]
  // The view needs two strips or more, so the plural is always correct.
  const all = items.length + ' strips'
  if (top.share <= 0)
    c.find(
      items.length === 2
        ? names + ' have no capability in common.'
        : 'No two of the ' + all + ' have a capability in common.',
    )
  else if (top.share > 0.9999)
    c.find(
      names + ' do the same work: ' + count(shared.length, 'equal capability', 'equal capabilities') + '.',
      shared,
    )
  else
    c.find(
      names +
        ' share ' +
        Math.round(top.share * 100) +
        '% of their work: ' +
        (shared.length === 1 ? '1 capability is' : shared.length + ' capabilities are') +
        ' in both.',
      shared,
    )
  const equal = items.filter((_, i) => share[i].some((s, j) => j !== i && s > 0.9999))
  if (equal.length > top.items.length)
    c.find(equal.length + ' of the ' + all + ' have the same lines as another strip.')
  const uses = c.atlas.leaves.map((l) => ({ l, n: items.filter((i) => i.nodes.includes(l)).length }))
  const most = Math.max(...uses.map((u) => u.n))
  const common = uses.filter((u) => u.n === most).map((u) => u.l)
  const none = uses.filter((u) => !u.n).map((u) => u.l)
  if (none.length)
    c.find(
      (none.length === 1
        ? none[0].short + ' is'
        : none.length + ' of ' + uses.length + ' capabilities are') + ' in no strip.',
      none,
    )
  else if (most > 1 && common.length <= uses.length / 3)
    c.find(
      (common.length < 4
        ? list(common.map((l) => l.short)) + (common.length === 1 ? ' is' : ' are')
        : common.length +
          ' capabilities, such as ' +
          common[0].short +
          ' and ' +
          common[1].short +
          ', are') +
        ' in ' +
        most +
        ' of the ' +
        all +
        '.',
      common,
    )
  if (items.length > 2 && top.share > 0) {
    const best = share.map((row, i) => Math.max(...row.filter((_, j) => j !== i)))
    const alone = best.indexOf(Math.min(...best))
    const item = items[alone]
    c.find(
      item.name +
        (best[alone] > 0
          ? ' is the most different. It shares at most ' +
            Math.max(1, Math.round(best[alone] * 100)) +
            '% with another strip.'
          : ' is the most different. It has no capability in common with another strip.'),
      item.nodes,
    )
  }
}
