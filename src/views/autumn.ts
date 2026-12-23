import type { Node } from '../model/types.js'
import { circle, g, h, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { mix, ramp } from '../scene/color.js'
import { outlines } from '../scene/contour.js'
import { blob, clamp, draw, mean, overlap, random, range, sum } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import { alive } from './alive.js'
import { along, leaf, leafArea, ribbon, shaded, soft, spread, sweep, wood } from './autumn-tree.js'
import type { Bud, Crown, Hung, Joint, Wood } from './autumn-tree.js'
import { halo } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

/** From a leaf that falls soon to a leaf that stays. */
const colours = ['#A5301F', '#CF5A24', '#EA9A2C', '#D9BC3E', '#8FA544', '#4C7F3F']

/**
 * How well each capability holds, from 0 to 100. It is the mean of its importance, its lead over the
 * market and the capabilities that need it. The first link that needs it counts more than the tenth.
 */
function holds(data: Data): Map<Node, number> {
  const importance = data.measure('importance')
  const lead = data.maybe('advantage')
  return data.atlas.memo(['autumn', importance.id, lead?.id, data.has('links')].join('|'), () => {
    const needed = new Map<Node, number>()
    if (data.has('links')) for (const l of data.links) needed.set(l.from, (needed.get(l.from) ?? 0) + 1)
    const most = Math.max(1, ...needed.values())
    const out = new Map<Node, number>()
    for (const l of data.atlas.leaves) {
      const own = [importance.part(l), lead?.part(l)].filter((v): v is number => v !== undefined)
      if (!own.length) continue
      if (needed.size) own.push(Math.sqrt((needed.get(l) ?? 0) / most))
      out.set(l, Math.round(mean(own) * 100))
    }
    return out
  })
}

/** The wind at which about this part of the leaves falls. */
function windFor(values: readonly number[], part: number) {
  const order = [...values].sort((a, b) => a - b)
  return Math.min(100, (order[Math.max(0, Math.round(order.length * part) - 1)] ?? 0) + 1)
}

interface Tones {
  far: string
  near: string
  earth: string
  bark: string
  shade: string
  light: string
  board: string
  boardShade: string
  grass: string
  sun: string
}
function tones(c: Context): Tones {
  if (c.theme.dark)
    return {
      far: '#1C2933',
      near: '#22303A',
      earth: '#2B3233',
      bark: '#7B5F4B',
      shade: '#614938',
      light: '#8E715B',
      board: '#C39A6B',
      boardShade: '#8C6A48',
      grass: '#46573F',
      sun: '#24343F',
    }
  const print = c.theme.name === 'print'
  return {
    far: print ? '#F1F1EC' : '#EBE8DA',
    near: print ? '#E8E9E0' : '#DFE0CD',
    earth: print ? '#F0EADD' : '#D9D3B4',
    bark: '#6B4F3E',
    shade: '#543C2E',
    light: '#80614D',
    board: '#C99F6E',
    boardShade: '#A67E52',
    grass: '#A3A873',
    sun: print ? '#FBF1DC' : '#FBE8C2',
  }
}

/** True when a box is inside a shape. */
function holdsBox(p: Polygon, x: number, y: number, w: number, h: number) {
  const inside = (px: number, py: number) => {
    let odd = false
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, ay] = p[i],
        [bx, by] = p[j]
      if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) odd = !odd
    }
    return odd
  }
  return [-1, 0, 1].every((s) => inside(x + (s * w) / 2, y - h / 2) && inside(x + (s * w) / 2, y + h / 2))
}

export const autumn = defineView({
  id: 'autumn',
  title: 'Autumn',
  question: 'What can we let go, and what does it save?',
  family: 'strategy',
  limit: 130,
  guide:
    'Each leaf is a capability, and its area is the money. Three things hold it equally: importance, lead over the market and the capabilities that need it. Wind takes the weakest leaves. They are candidates for a talk.',
  aspect: 1.6,
  ground: (t) => (t.dark ? '#16212A' : t.name === 'print' ? '#FFFFFF' : '#F7F3E8'),
  channels: [
    {
      key: 'size',
      label: 'Area of a leaf',
      kind: 'measure',
      roles: ['cost', 'people'],
      hint: 'Add the yearly cost of each capability.',
    },
    {
      key: 'importance',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance', 'advantage'],
      hint: 'Add how important each capability is, for example from 1 to 5.',
    },
    {
      key: 'advantage',
      label: 'Lead over the market',
      kind: 'measure',
      roles: ['advantage'],
      optional: true,
      hint: 'Add how far each capability is in front of the market.',
    },
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      optional: true,
      hint: 'Add links between capabilities. A capability that many others need holds better.',
    },
  ],
  params: (data) => {
    const values = [...holds(data).values()]
    return [
      {
        key: 'wind',
        label: 'Wind',
        type: 'range',
        min: 0,
        // A stronger wind is no question: it takes too much of the business.
        max: windFor(values, 0.42),
        step: 1,
        default: windFor(values, 0.18),
      },
    ]
  },
  draw(c) {
    const t = tones(c)
    const size = c.measure('size')
    const { leaves, domains } = c.atlas
    const hold = holds(c)
    const wind = c.range('wind')
    const down = (l: Node) => (hold.get(l) ?? Infinity) < wind
    const known = [...hold.values()]
    const [weak, strong] = [Math.min(...known), Math.max(...known)]
    const colour = (l: Node) => {
      const v = hold.get(l)
      return v === undefined ? c.empty : ramp(colours, strong > weak ? (v - weak) / (strong - weak) : 0.5)
    }

    // The ground takes the lower part, and more of it when many leaves can lie there.
    const tall = c.height > c.width * 1.1
    const soil = Math.round(c.height * (tall ? 0.76 : 0.735))
    const crown: Crown = {
      fork: [c.width / 2, soil - Math.min(c.height * 0.13, 120)],
      wide: 0,
      high: 0,
      droop: 0.1,
    }
    crown.high = Math.min(crown.fork[1] - 26, c.width * 0.92)
    crown.wide = Math.min(c.width / 2 - 14, crown.high * 1.62)
    const small = clamp(Math.min(c.width / 1300, c.height / 720), 0.8, 1.1)
    const tree = plant(c, crown, soil, small)

    ground(c, soil, t)
    c.add(canopy(c, tree, down))
    c.add(trunkOf(c, tree, soil, t))
    // Leaves on the tree.
    for (const [i, l] of leaves.entries()) if (!down(l)) c.add(onTree(c, tree, i, colour(l)))
    const fallen = leaves.filter(down)
    const signs = [windsock(c, soil, t, wind), board(c, soil, t, fallen)]
    c.add(leaves.map((l, i) => !down(l) && nameBeside(c, tree, i)))
    c.add(
      domainNames(
        c,
        crown,
        tree,
        soil,
        signs.map((q) => q.box),
      ),
    )
    c.add(air(c, tree, fallen, soil))
    c.add(signs.map((q) => q.marks))
    c.add(
      heap(
        c,
        tree,
        fallen,
        soil,
        colour,
        signs.map((q) => q.box),
      ),
    )

    c.legends.push({
      type: 'ramp',
      label: 'Hold',
      colors: range(6).map((i) => ramp(colours, i / 5)),
      from: weak + ', weak',
      to: strong + ', strong',
    })
    report(c, fallen, hold, size)
  },
})

interface Tree {
  scale: number
  places: Point[]
  sectors: ReturnType<typeof spread>['sectors']
  built: Wood
  lengths: number[]
  rooms: number[]
  names: Name[]
  /** The middle of each name that is not in its leaf. A name without room is absent. */
  spots: (Point | undefined)[]
}
interface Name {
  lines: string[]
  size: number
  leading: number
  width: number
  height: number
  inside: boolean
}

/** Put the names below their leaves, or beside them where that is not free. */
function nameSpots(
  names: readonly Name[],
  hung: readonly Hung[],
  lengths: readonly number[],
  width: number,
) {
  const middle = hung.map(
    (q, i): Point => [
      q.base[0] + Math.cos(q.turn) * lengths[i] * 0.46,
      q.base[1] + Math.sin(q.turn) * lengths[i] * 0.46,
    ],
  )
  const box = (x: number, y: number, q: Name): Box => ({
    x: x - q.width / 2,
    y: y - q.height / 2,
    width: q.width,
    height: q.height,
  })
  const taken = names.flatMap((q, i) => (q.inside ? [box(middle[i][0], middle[i][1], q)] : []))
  const out: (Point | undefined)[] = names.map(() => undefined)
  const order = names.map((_, i) => i).sort((a, b) => lengths[b] - lengths[a])
  for (const i of order) {
    const q = names[i]
    if (q.inside) continue
    const r = lengths[i] * 0.42
    const [x, y] = middle[i]
    const side = r + q.width / 2 + 2,
      far = r + q.height / 2 + 1
    const tries: Point[] = [
      [x, y + far],
      [x - 8, y + far],
      [x + 8, y + far],
      [x, y + far + 6],
      [x, y - far - 1],
      [x + side, y + 4],
      [x - side, y + 4],
      [x + side * 0.7, y + far * 0.8],
      [x - side * 0.7, y + far * 0.8],
      [x + side * 0.7, y - far * 0.8],
      [x - side * 0.7, y - far * 0.8],
    ]
    let best: Point | undefined,
      least = 0.3 * q.width * q.height
    tries.forEach((p, k) => {
      const b = box(p[0], p[1], q)
      if (b.x < 0 || b.y < 0 || b.x + b.width > width || taken.some((o) => overlap(o, b, 1.5))) return
      let hidden = k * 4
      for (let j = 0; j < middle.length; j++) {
        const e = lengths[j] * 0.4
        const dx = Math.min(b.x + b.width, middle[j][0] + e) - Math.max(b.x, middle[j][0] - e),
          dy = Math.min(b.y + b.height, middle[j][1] + e) - Math.max(b.y, middle[j][1] - e)
        if (dx > 0 && dy > 0) hidden += dx * dy
      }
      if (hidden < least) {
        least = hidden
        best = p
      }
    })
    if (!best) continue
    out[i] = best
    taken.push(box(best[0], best[1], q))
  }
  return out
}

/** The size and the place of each leaf. The wind does not change them, so the tree stays the same. */
function plant(c: Context, crown: Crown, soil: number, small: number): Tree {
  const size = c.measure('size')
  const hold = holds(c)
  const { leaves, domains } = c.atlas
  return c.keep(['tree', size.id, ...hold.values()].join(' '), () => {
    const least = Math.max(1e-9, ...leaves.map((l) => size.of(l) ?? 0)) * 0.004
    const money = leaves.map((l) => Math.max(least, size.of(l) ?? 0))
    const label = Math.max(9.6, 11 * small)
    const space = sweep(crown).area
    const dense = leaves.length > 150
    const build = (scale: number) => {
      const lengths = money.map((v) => Math.sqrt((v * scale) / leafArea))
      const names = leaves.map((l, i) => {
        const long = lengths[i]
        const fits = c.text.fit([l.short], {
          width: long * 0.68,
          height: long * 0.42,
          max: clamp(long * 0.13, 15 * small, 22),
          min: label,
          weight: 600,
          lines: 3,
        })
        if (fits) return { ...fits, inside: true }
        const below = c.text.place(l.short, {
          width: Math.max(
            64 * small,
            long,
            ...l.short.split(' ').map((w) => c.text.width(w, label, 600) + 1),
          ),
          height: label * 2.3,
          max: label,
          min: label,
          weight: 600,
          lines: 2,
          leading: 1.02,
        })
        return { ...below, inside: false }
      })
      const rooms = lengths.map((long, i) => {
        const own = long * 0.485
        const q = names[i]
        if (q.inside || dense) return own + 2
        return (
          Math.max(own, Math.sqrt((long * long * 0.72 + q.width * (q.height + 3)) / Math.PI) * 1.02) + 1
        )
      })
      return { lengths, names, rooms }
    }
    // The largest scale at which all leaves and their names have room.
    let lo = 0,
      hi = Math.min(
        space / sum(money),
        leafArea * (Math.min(c.width * 0.2, (c.height - soil - 60) * 1.05) ** 2 / Math.max(...money)),
      )
    for (const _ of range(16)) {
      const m = (lo + hi) / 2
      if (sum(build(m).rooms.map((r) => Math.PI * (r + 2) ** 2)) < space * 0.76) lo = m
      else hi = m
    }
    const { lengths, names, rooms } = build(lo)
    const buds: Bud[] = leaves.map((node, i) => ({ node, weight: money[i], room: rooms[i] }))
    const { places, sectors } = spread(crown, buds, domains, 3)
    // The leaf is above its name.
    const middles = places.map(
      ([x, y], i): Point => [x, names[i].inside || dense ? y : y - names[i].height / 2],
    )
    const thick = Math.min(crown.wide, crown.high) / 6.4 / Math.sqrt(sum(money))
    const loads = leaves.map((node, i) => ({
      node,
      weight: money[i],
      middle: middles[i],
      long: lengths[i],
      // A leaf with a weak hold hangs down, and a strong one points away from its branch.
      lean: 0.62 - 0.45 * ((hold.get(node) ?? 50) / 100),
    }))
    const built = wood(crown, soil + 26, loads, sectors, thick)
    const spots = nameSpots(names, built.hung, lengths, c.width)
    return { scale: lo, places, sectors, built, lengths, rooms, names, spots }
  })
}

/** Some very small leaves in the air. They carry no data, so they are pale and have no name. */
function air(c: Context, tree: Tree, fallen: readonly Node[], soil: number): Mark[] {
  const next = random('air')
  const s = clamp(c.width / 1440, 0.7, 1.2)
  const from = fallen.length ? fallen.map((l) => tree.built.hung[l.index].tip) : []
  return from
    .filter((p, i) => p[1] < soil - 110 && i % Math.ceil(from.length / 9) === 0)
    .map(([x, y]) => {
      const q = leaf([x + 8, y + 18 + next() * 20], next() * Math.PI, (10 + next() * 4) * s, 0.2)
      return g(
        alive('fall', { time: 7 + next() * 5, delay: next() * 9, by: Math.min(190, soil - y) }),
        path(q.outline, { fill: colours[Math.floor(next() * 3)], 'fill-opacity': 0.5 }),
      )
    })
}

/** Hills, and the earth under the tree. They go past the edges of the view. */
function ground(c: Context, soil: number, t: Tones) {
  const pad = 90
  const w = c.width + 2 * pad
  const hill = (y: number, a: number, b: number, shift: number) => {
    const p = range(25).map((i): Point => {
      const x = -pad + (w * i) / 24
      return [x, y + a * Math.sin(x / 260 + shift) + b * Math.sin(x / 97 + shift * 2.3)]
    })
    return 'M' + p.map((q) => q.map(n).join(' ')).join('L') + 'V' + (c.height + 220) + 'H' + -pad + 'Z'
  }
  const sun = Math.min(c.width, c.height * 1.5) * 0.062
  c.add(
    circle(Math.max(sun * 1.5, c.width * 0.1), sun * 1.55, sun, { fill: t.sun }),
    path(hill(soil - 46, 15, 4, 0.4), { fill: t.far }),
    path(hill(soil - 16, 9, 3, 2.6), { fill: t.near }),
    path(
      'M' +
        [-pad, soil + 26].join(' ') +
        'Q' +
        [c.width / 2, soil - 4, c.width + pad, soil + 26].map(n).join(' ') +
        'V' +
        (c.height + 220) +
        'H' +
        -pad +
        'Z',
      { fill: t.earth },
    ),
  )
}

/**
 * A soft crown behind the leaves, one part for each domain. It is a field that is strong near a leaf,
 * so the crown has a hole where a leaf has fallen.
 */
function canopy(c: Context, tree: Tree, down: (l: Node) => boolean): Mark[] {
  const step = 8,
    pad = 6
  const nx = Math.ceil(c.width / step) + 2 * pad,
    ny = Math.ceil((c.height * 0.85) / step) + 2 * pad
  const fields = tree.sectors.map(({ domain }) => {
    const field = new Float32Array(nx * ny)
    for (const l of domain.leaves) {
      if (down(l)) continue
      const [x, y] = tree.places[l.index]
      const r = (tree.rooms[l.index] + 9) * 1.55
      const span = Math.ceil(r / step)
      const ci = Math.round(x / step) + pad,
        cj = Math.round(y / step) + pad
      for (let j = Math.max(0, cj - span); j <= Math.min(ny - 1, cj + span); j++)
        for (let i = Math.max(0, ci - span); i <= Math.min(nx - 1, ci + span); i++) {
          const q = (((i - pad) * step - x) ** 2 + ((j - pad) * step - y) ** 2) / (r * r)
          if (q < 1) field[j * nx + i] += (1 - q) ** 2
        }
    }
    return field
  })
  // The strongest and the second strongest domain at each point.
  const first = new Float32Array(nx * ny),
    second = new Float32Array(nx * ny)
  for (const f of fields)
    for (let i = 0; i < f.length; i++)
      if (f[i] > first[i]) {
        second[i] = first[i]
        first[i] = f[i]
      } else if (f[i] > second[i]) second[i] = f[i]
  return tree.sectors.map(({ domain }, k) => {
    // Where two domains meet, the stronger one has the place, with a thin border between them.
    const own = fields[k].map((v, i) => (v ? v - 0.94 * (v === first[i] ? second[i] : first[i]) : 0))
    const d = outlines(own, nx, ny, 0.32)
      .filter((p) => p.length > 8)
      .map((p) =>
        blob(p.filter((_, i) => i % 2 === 0).map(([i, j]): Point => [(i - pad) * step, (j - pad) * step])),
      )
      .join('')
    return path(d, { fill: c.tint(c.color(domain), c.theme.dark ? 0.84 : 0.86), 'fill-rule': 'evenodd' })
  })
}

/** A round end, so that a branch has no hard corner where it starts. */
const knot = ([x, y]: Point, width: number) => {
  const arc = 'a' + n(width / 2) + ' ' + n(width / 2) + ' 0 1 1 '
  return 'M' + n(x - width / 2) + ' ' + n(y) + arc + n(width) + ' 0' + arc + n(-width) + ' 0Z'
}

function trunkOf(c: Context, tree: Tree, soil: number, t: Tones): Mark[] {
  const { trunk, joints, base } = tree.built
  const steps = (level: number) => (level < 0 ? 26 : level === 0 ? 14 : level === 1 ? 9 : 6)
  // The steepest limb is the end of the trunk, so it comes last.
  const end = joints.filter((j) => j.level === 0).at(-1)!
  const grown = (list: readonly Joint[]) => [
    path(
      list
        .map(
          (j) =>
            soft(ribbon(j.curve, j.width, steps(j.level))) +
            (j !== end && (j.level === 0 || j.level === 1) ? knot(j.curve[0], j.width(0)) : ''),
        )
        .join(''),
      { fill: t.bark },
    ),
    path(
      list
        .filter((j) => j.level < 2)
        .flatMap((j) => shaded(j, steps(j.level)).map(soft))
        .join(''),
      { fill: t.shade },
    ),
  ]
  const [x, y] = trunk.curve[0]
  const next = random('grass')
  return [
    ...grown(joints.filter((j) => j !== end)),
    ...grown([trunk]),
    ...grown([end]),
    // Two lines in the bark.
    path(
      [
        [0.3, -0.22, 0.2, 0.84],
        [0.02, 0.05, 0.12, 0.6],
      ]
        .map(([l, r, from, to]) => {
          const p = ribbon(
            trunk.curve,
            trunk.width,
            24,
            () => l,
            () => r,
          )
          const side = p.slice(Math.round(from * 24), Math.round(to * 24))
          return draw(side, false)
        })
        .join(''),
      {
        fill: 'none',
        stroke: t.light,
        'stroke-width': Math.max(1.5, base * 0.045),
        'stroke-linecap': 'round',
      },
    ),
    // The earth and some grass cover the foot of the trunk.
    path(
      'M' +
        [x - base * 2.6, y + 3].map(n).join(' ') +
        'Q' +
        [x, y - base * 0.42, x + base * 2.6, y + 3].map(n).join(' ') +
        'Q' +
        [x, y + base * 0.8, x - base * 2.6, y + 3].map(n).join(' ') +
        'Z',
      { fill: t.earth },
    ),
    ...range(9).map((i) => {
      const gx = x + (i / 8 - 0.5) * base * 3.4 + (next() - 0.5) * 12
      const gy = y - base * 0.12 + 5 * next()
      const s = base * (0.16 + 0.1 * next())
      return path(
        [-0.55, -0.1, 0.4]
          .map(
            (q) =>
              'M' +
              n(gx + q * s * 0.5 - 1.6) +
              ' ' +
              n(gy) +
              'Q' +
              n(gx + q * s * 0.6) +
              ' ' +
              n(gy - s * 0.8) +
              ' ' +
              n(gx + q * s * 1.6) +
              ' ' +
              n(gy - s * 1.5) +
              'Q' +
              n(gx + q * s * 0.8 + 1) +
              ' ' +
              n(gy - s * 0.6) +
              ' ' +
              n(gx + q * s * 0.5 + 1.6) +
              ' ' +
              n(gy) +
              'Z',
          )
          .join(''),
        { fill: t.grass, ...alive('sway', { time: 5 + next() * 3, delay: next() * 4, by: 4 }) },
      )
    }),
  ]
}

/** The marks of one leaf: its shape, a darker side and the veins. */
function blade(shape: ReturnType<typeof leaf>, long: number, fill: string): Mark[] {
  const dark = mix(fill, '#3A1D10', 0.13)
  return [
    path(shape.outline, { fill, 'data-mark': 1 }),
    path(shape.side, { fill: dark }),
    path(shape.rib + (long > 40 ? shape.veins : ''), {
      fill: 'none',
      stroke: mix(fill, '#FFF3D0', 0.34),
      'stroke-width': n(clamp(long / 62, 0.7, 1.8)),
      'stroke-linecap': 'round',
    }),
  ]
}

function onTree(c: Context, tree: Tree, i: number, fill: string): Mark {
  const l = c.atlas.leaves[i]
  const long = tree.lengths[i]
  const { base, turn, tip } = tree.built.hung[i]
  const curl = (random(l.id)() - 0.5) * 0.14
  const shape = leaf(base, turn, long, curl)
  const q = tree.names[i]
  return c.cap(
    l,
    { x: shape.middle[0] - long / 2, y: shape.middle[1] - long / 2, width: long, height: long },
    {},
    line(tip[0], tip[1], base[0], base[1], { stroke: mix(fill, '#3A1D10', 0.3), 'stroke-width': 1.8 }),
    ...blade(shape, long, fill),
    q.inside && c.block(shape.middle[0], shape.middle[1], q, { 'font-weight': 600, fill: c.on(fill) }),
  )
}

/** The names that stand beside a leaf come after all leaves, so that no leaf covers a name. */
function nameBeside(c: Context, tree: Tree, i: number) {
  const at = tree.spots[i]
  return (
    at &&
    g(
      { 'data-cap': c.atlas.leaves[i].id },
      c.block(at[0], at[1], tree.names[i], { 'font-weight': 600, ...halo(c.ground, 3) }),
    )
  )
}

/** The name of each domain beside its leaves, on the outer side of the crown. */
function domainNames(c: Context, crown: Crown, tree: Tree, soil: number, busy: readonly Box[]): Mark[] {
  // The names of the leaves are in the way too.
  const taken: Box[] = [...busy]
  taken.push(
    ...tree.spots.flatMap((p, i) => {
      const q = tree.names[i]
      return p ? [{ x: p[0] - q.width / 2, y: p[1] - q.height / 2, width: q.width, height: q.height }] : []
    }),
  )
  const s = clamp(c.width / 90, 11.5, 15)
  const discs = tree.places.map(([x, y], i) => ({ x, y, r: Math.max(8, tree.rooms[i] * 0.92) }))
  const limbs = tree.built.joints
    .filter((j) => j.level === 0)
    .flatMap((j) => range(12).map((i) => along(j.curve, i / 11)))
  const [fx, fy] = crown.fork
  return tree.sectors.flatMap(({ domain, from, to }) => {
    const name = domain.short
    const w = c.text.width(name, s, 700) + 4,
      h = s * 1.15
    const mine = domain.leaves.map((l) => discs[l.index])
    const x0 = mean(mine.map((d) => d.x)),
      y0 = mean(mine.map((d) => d.y))
    const out = (from + to) / 2
    let best: Box | undefined,
      least = Infinity
    for (const d of mine)
      for (const i of range(24)) {
        const a = (i / 24) * 2 * Math.PI
        const [ux, uy] = [Math.cos(a), Math.sin(a)]
        for (const off of [5, 14, 26]) {
          const far = d.r + off + Math.abs(ux) * (w / 2) + Math.abs(uy) * (h / 2)
          const x = d.x + ux * far,
            y = d.y + uy * far
          const b = { x: x - w / 2, y: y - h / 2, width: w, height: h }
          if (b.x < 0 || b.x + w > c.width || b.y < 0 || b.y + h > soil + 10) continue
          // Near the middle of the domain, but outside the crown.
          const outward = Math.cos(out) * (x - fx) + Math.sin(out) * (y - fy)
          const score = Math.hypot(x - x0, (y - y0) * 1.3) + off * 2 - outward * 0.6
          if (score >= least) continue
          if (
            taken.some((p) => overlap(p, b, 5)) ||
            limbs.some((p) => overlap({ x: p[0], y: p[1], width: 0, height: 0 }, b, 6))
          )
            continue
          const hit = discs.some((e) => {
            const dx = Math.max(b.x - e.x, 0, e.x - b.x - w),
              dy = Math.max(b.y - e.y, 0, e.y - b.y - h)
            return dx * dx + dy * dy < e.r * e.r
          })
          if (hit) continue
          least = score
          best = b
        }
      }
    if (!best) return []
    taken.push(best)
    return [
      c.cap(
        domain,
        best,
        { 'data-group': 1 },
        c.label(best.x + w / 2, best.y + s * 0.92, name, s, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: c.tone(c.color(domain)),
          ...halo(c.ground, 3),
        }),
      ),
    ]
  })
}

/** A windsock. It hangs down without wind and stands out in the strongest wind. */
function windsock(c: Context, soil: number, t: Tones, wind: number): { marks: Mark[]; box: Box } {
  const s = clamp(Math.min(c.width / 1440, c.height / 800), 0.62, 1.15)
  const x = Math.round(c.width * 0.085),
    y = soil + 104 * s
  const high = 132 * s,
    long = 84 * s
  const top = y - high
  const most = c.view.params!(c)[0] as { max: number }
  const force = most.max ? clamp(wind / most.max, 0, 1) : 0
  const a = (1 - force) * 1.35 + 0.06
  const at = (u: number, v: number): Point => {
    // The end of the sock hangs a little more than its start.
    const b = a + u * 0.18
    const wide = (15 - 7 * u) * s
    return [
      x + 7 * s + Math.cos(b) * u * long - Math.sin(b) * v * wide,
      top + 15 * s + Math.sin(b) * u * long + Math.cos(b) * v * wide,
    ]
  }
  const stripe = (i: number) => draw([at(i / 5, -1), at((i + 1) / 5, -1), at((i + 1) / 5, 1), at(i / 5, 1)])
  const title = 'Wind ' + wind
  const text = ['takes each leaf that', 'holds less than ' + wind]
  const size = Math.max(11, 13 * s)
  const tx = x + 16 * s
  return {
    marks: [
      line(x, y, x, top, { stroke: t.shade, 'stroke-width': 4.5 * s, 'stroke-linecap': 'round' }),
      path(
        range(5)
          .filter((i) => i % 2 === 0)
          .map(stripe)
          .join(''),
        { fill: colours[1] },
      ),
      path(
        range(5)
          .filter((i) => i % 2 === 1)
          .map(stripe)
          .join(''),
        { fill: c.theme.dark ? '#EFE6D6' : '#FFFDF7' },
      ),
      c.label(tx, y - 18 * s, title, size * 1.35, { 'font-weight': 700 }),
      c.lines(tx, y - 18 * s + size * 1.2, text, size, size * 1.15, {}),
    ],
    box: { x: x - 10, y: top, width: 150 * s + 10, height: high + 24 * s },
  }
}

/** A wooden board with the money of all leaves on the ground. */
function board(c: Context, soil: number, t: Tones, fallen: readonly Node[]): { marks: Mark[]; box: Box } {
  const size = c.measure('size')
  const { leaves } = c.atlas
  const cost = (nodes: readonly Node[]) => sum(nodes.map((l) => size.of(l) ?? 0))
  const s = clamp(Math.min(c.width / 1440, c.height / 800), 0.66, 1.2)
  const [number, ...unit] = size.text(cost(fallen)).split(' ')
  const lines = [
    unit.join(' '),
    (unit.length ? 'or ' : '') +
      share(cost(fallen), cost(leaves)) +
      ' of the ' +
      (size.measure.role === 'people' ? 'people' : 'money'),
    count(fallen.length, 'leaf', 'leaves') + ' of ' + leaves.length,
  ]
  const big = 40 * s,
    small = Math.max(11, 14.5 * s)
  const wide =
    Math.max(
      c.text.width(number, big, 700) + 10 + c.text.width(lines[0], small, 700),
      ...lines.map((q) => c.text.width(q, small, 600)),
    ) +
    36 * s
  const high = big + small * 2.7 + 18 * s
  const x = c.width - wide - c.width * 0.035,
    y = soil - high * 0.25
  const foot = y + high + 34 * s
  const ink = c.on(t.board)
  const post = (px: number) =>
    rect(px - 5 * s, y - 8 * s, 10 * s, foot - y + 8 * s, { rx: 2, fill: t.boardShade })
  return {
    marks: [
      post(x + 24 * s),
      post(x + wide - 24 * s),
      rect(x, y, wide, high, { rx: 4 * s, fill: t.board }),
      path([0.36, 0.7].map((k) => 'M' + n(x) + ' ' + n(y + high * k) + 'h' + n(wide)).join(''), {
        stroke: t.boardShade,
        'stroke-width': 1,
        'stroke-opacity': 0.35,
      }),
      c.label(x + 18 * s, y + big * 0.95, number, big, { 'font-weight': 700, fill: ink }),
      c.label(x + 18 * s + c.text.width(number, big, 700) + 8, y + big * 0.95, lines[0], small, {
        'font-weight': 700,
        fill: ink,
      }),
      c.lines(x + 18 * s, y + big * 0.95 + small * 1.45, lines.slice(1), small, small * 1.25, {
        'font-weight': 600,
        fill: ink,
      }),
    ],
    box: { x: x - 8, y: y - 8, width: wide + 16, height: foot - y + 12 },
  }
}

const share = (part: number, all: number) => {
  const v = all ? (100 * part) / all : 0
  return (v > 0 && v < 1 ? 'less than 1' : String(Math.round(v))) + '%'
}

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

function lie(c: Context, tree: Tree, l: Node): Lying {
  const long = tree.lengths[l.index]
  const next = random(l.id + 'fall')
  const turn = (next() < 0.5 ? 0 : Math.PI) + (next() - 0.5) * 0.7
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

/** Find a place for each leaf and its name, the most expensive one first, as near to the trunk as possible. */
function settle(c: Context, items: readonly Lying[], top: number, label: number, busy: readonly Box[]) {
  const taken = [...busy]
  const coarse = items.length > 60 ? 2 : 1
  const cx = c.width / 2,
    cy = top + (c.height - top) * 0.52
  return items.map((q) => {
    const find = (text: number) => {
      const w = Math.max(q.box.width, text) + 9,
        h = q.box.height + (text ? label * 1.15 : 0) + 5
      let best: Box | undefined
      let near = Infinity
      for (let y = top; y + h <= c.height; y += 5 * coarse)
        for (let x = 4; x + w <= c.width - 4; x += 8 * coarse) {
          const far = Math.hypot((x + w / 2 - cx) / 2.8, y + h / 2 - cy)
          if (far >= near) continue
          const box = { x, y, width: w, height: h }
          if (taken.some((o) => overlap(o, box))) continue
          near = far
          best = box
        }
      return best
    }
    const own = c.text.width(q.l.short, label, 600) + (q.inside ? 0 : 5 + c.text.width(q.money, label, 700))
    const full = find(own)
    const box = full ?? find(0)
    if (box) taken.push(box)
    return { box, named: !!full }
  })
}

/** The leaves on the ground, each with its name and its money. */
function heap(
  c: Context,
  tree: Tree,
  fallen: readonly Node[],
  soil: number,
  colour: (l: Node) => string,
  signs: readonly Box[],
): Mark[] {
  const size = c.measure('size')
  const { base } = tree.built
  const trunk: Box = { x: c.width / 2 - base * 1.5, y: soil - 40, width: base * 3, height: 74 }
  const items = [...fallen]
    .sort((a, b) => (size.of(b) ?? 0) - (size.of(a) ?? 0))
    .map((l) => lie(c, tree, l))
  // Large names when all of them have room, and else smaller ones.
  let label = items.length > 60 ? 11 : 12.5
  let spots = settle(c, items, soil + 34, label, [trunk, ...signs])
  for (const s of [11, 10]) {
    if (spots.every((q) => q.named)) break
    label = s
    spots = settle(c, items, soil + 34, label, [trunk, ...signs])
  }
  return items.map((q, i) => {
    const { box, named } = spots[i]
    const { width, height } = q.box
    // With no room at all, a leaf lies at the lower edge.
    const mx = box ? box.x + box.width / 2 : width / 2 + ((i * 97) % Math.max(1, c.width - width))
    const y = box ? box.y : c.height - height
    const at: Point = [mx - q.box.x - width / 2, y - q.box.y]
    const shape = leaf(at, q.turn, q.long, q.curl)
    const shadow = leaf([at[0] + 1.5, at[1] + 3.5], q.turn, q.long, q.curl)
    const fill = colour(q.l)
    const inner = moneySize(q.long)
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
      named &&
        h(
          'text',
          {
            x: mx,
            y: y + height + label + 1,
            'font-size': label,
            'text-anchor': 'middle',
            'font-weight': 600,
          },
          q.l.short,
          !q.inside && !!q.money && h('tspan', { dx: 5, 'font-weight': 700 }, q.money),
        ),
    )
  })
}

function report(
  c: Context,
  fallen: readonly Node[],
  hold: ReadonlyMap<Node, number>,
  size: ReturnType<Context['measure']>,
) {
  const { leaves, domains } = c.atlas
  const cost = (nodes: readonly Node[]) => sum(nodes.map((l) => size.of(l) ?? 0))
  const all = cost(leaves)
  const has = size.measure.role === 'cost' ? ['costs', 'cost'] : ['has', 'have']
  const what = size.measure.role === 'cost' ? 'money' : 'total'
  const order = [...hold.keys()].sort((a, b) => hold.get(a)! - hold.get(b)!)
  const first = order.slice(0, clamp(leaves.length - 1, 1, 3))
  const names = list(first.map((l) => l.short))
  const sum3 = size.text(cost(first))
  if (first.length)
    c.find(
      first.length > 1
        ? 'The first leaves to fall are ' + names + '. Together they ' + has[1] + ' ' + sum3 + '.'
        : 'The first leaf to fall is ' + names + '. It ' + has[0] + ' ' + sum3 + '.',
      first,
    )
  if (fallen.length) {
    const little = cost(fallen) / (all || 1) < (0.8 * fallen.length) / leaves.length
    c.find(
      fallen.length +
        ' of ' +
        count(leaves.length, 'capability') +
        (fallen.length === 1 ? ' falls' : ' fall') +
        ' in this wind. ' +
        (fallen.length === 1 ? 'It ' + has[0] : 'They ' + has[1]) +
        (little ? ' only ' : ' ') +
        share(cost(fallen), all) +
        ' of the ' +
        what +
        '.',
      fallen,
    )
    const most = domains
      .map((d) => ({ d, on: fallen.filter((l) => l.domain === d) }))
      .map((x) => ({ ...x, part: cost(x.on) / (cost(x.d.leaves) || 1) }))
      .sort((a, b) => b.part - a.part)[0]
    if (domains.length > 2 && most.on.length > 1)
      c.find(
        'The ' +
          c.top +
          ' that loses the most is ' +
          most.d.short +
          ': ' +
          share(cost(most.on), cost(most.d.leaves)) +
          ' of its ' +
          what +
          ' is on the ground.',
        most.on,
      )
  } else c.find('No leaf falls in this wind.')
  const loose = leaves.filter((l) => !fallen.includes(l) && hold.has(l))
  const next = order.filter((l) => loose.includes(l)).slice(0, 3)
  if (next.length > 1 && leaves.length > 6)
    c.find('With more wind, the next to fall are ' + list(next.map((l) => l.short)) + '.', next)
  c.description =
    'A tree in autumn. Each of the ' +
    leaves.length +
    ' leaves is a capability. ' +
    count(fallen.length, 'leaf', 'leaves') +
    (fallen.length === 1 ? ' is' : ' are') +
    ' on the ground, with ' +
    size.text(cost(fallen)) +
    '.'
}
