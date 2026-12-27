import { atLevel, levelEnd, shareOf } from '../model/count.js'
import type { Node } from '../model/types.js'
import { circle, g, h, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { mix, ramp } from '../scene/color.js'
import { outlines } from '../scene/contour.js'
import { blob, clamp, draw, mean, overlap, random, range, sum } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import { groundOf } from '../scene/theme.js'
import { alive } from './alive.js'
import { along, leaf, leafArea, ribbon, shaded, soft, spread, sweep, wood } from './autumn-tree.js'
import type { Bud, Crown, Hung, Joint, Wood } from './autumn-tree.js'
import { fallenLeaves, landings } from './autumn-ground.js'
import { At, insideOf } from './inside.js'
import { belowZero, halo, lower } from './parts.js'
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
    // In an opened part, those outside it that need a capability count too.
    const { atlas } = data
    const needed = new Map<string, number>()
    if (data.has('links'))
      for (const n of atlas.wide.leaves) {
        const { out } = atlas.wide.degree(n)
        if (out && atlas.find(n.id)) needed.set(n.id, out)
      }
    const most = Math.max(1, ...needed.values())
    const out = new Map<Node, number>()
    for (const l of data.atlas.leaves) {
      const own = [importance.part(l), lead?.part(l)].filter((v): v is number => v !== undefined)
      if (!own.length) continue
      if (needed.size) own.push(Math.sqrt((needed.get(l.id) ?? 0) / most))
      out.set(l, Math.round(mean(own) * 100))
    }
    return out
  })
}

/** The part of the leaves that falls when nobody has changed the wind. */
const usualPart = 0.18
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

export const autumn = defineView({
  id: 'autumn',
  title: 'Autumn',
  question: 'What can we let go, and what does it save?',
  family: 'strategy',
  limit: 130,
  most: 700,
  guide:
    'Each leaf is a capability, and its area is its cost. A leaf holds better when it is important, ahead of the market or needed by others. These count equally. The wind takes the weakest leaves. Talk about those first.',
  aspect: 1.6,
  ground: (t) => groundOf(t, t.name === 'print' ? '#FFFFFF' : '#F7F3E8', '#16212A'),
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
      whole: true,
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
        default: windFor(values, usualPart),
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
      // A leaf carries a text, so its colour keeps away from the tones in which no text is easy to read.
      return v === undefined
        ? c.empty
        : c.plate(ramp(colours, strong > weak ? (v - weak) / (strong - weak) : 0.5))
    }

    // The ground takes the lower part, and more of it when many leaves can lie there.
    const tall = c.height > c.width * 1.1
    const soil = Math.round(c.height * (tall ? 0.76 : c.height < 560 ? 0.7 : 0.735))
    const crown: Crown = {
      fork: [c.width / 2, soil - Math.min(c.height * 0.13, 120)],
      wide: 0,
      high: 0,
      droop: 0.1,
    }
    crown.high = Math.min(crown.fork[1] - 26, c.width * 0.92)
    crown.wide = Math.min(c.width / 2 - 14, crown.high * 1.62)
    const small = clamp(Math.min(c.width / 1300, c.height / 720), 0.8, 1.1)
    const fallen = leaves.filter(down)
    const signs = [windsock(c, soil, t, wind), board(c, soil, t, fallen)]
    const tree = plant(
      c,
      crown,
      soil,
      small,
      signs.map((q) => q.box),
    )

    ground(c, soil, t)
    c.add(canopy(c, tree, down))
    c.add(trunkOf(c, tree, soil, t))
    // Leaves on the tree.
    for (const [i, l] of leaves.entries()) if (!down(l)) c.add(onTree(c, tree, i, colour(l)))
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
    const land = landings(c, {
      hold,
      lengths: tree.lengths,
      base: tree.built.base,
      soil,
      signs: signs.map((q) => q.box),
    })
    c.add(fallenLeaves(c, fallen, land, colour, blade))

    // The scale of the hold, with a mark at the wind.
    const cell = 24
    const at = clamp(strong > weak ? (wind - weak) / (strong - weak) : 0, 0, 1) * 6 * cell
    c.legends.push({
      type: 'art',
      label: 'Hold from ' + weak + ', weak, to ' + strong + ', strong. The mark is the wind.',
      width: 6 * cell,
      height: 24,
      marks: [
        ...range(6).map((i) => rect(i * cell, 8, cell - 1.5, 12, { rx: 1.5, fill: ramp(colours, i / 5) })),
        path('M' + n(at - 5) + ' 0h10l-5 8Z', { fill: c.ink }),
        line(at, 6, at, 24, { stroke: c.ink, 'stroke-width': 1.6 }),
      ],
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
  order: readonly number[],
  width: number,
  busy: readonly Box[],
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
  const taken = [
    ...busy,
    ...names.flatMap((q, i) => (q.inside ? [box(middle[i][0], middle[i][1], q)] : [])),
  ]
  const out: (Point | undefined)[] = names.map(() => undefined)
  for (const i of order) {
    const q = names[i]
    if (q.inside || !q.lines.length) continue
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
      [x - 20, y + far + 3],
      [x + 20, y + far + 3],
      [x, y + far + 13],
      [x + side, y - 8],
      [x - side, y - 8],
      [x + side, y + 14],
      [x - side, y + 14],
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
  // A large leaf without a free place beside it has its name across it.
  for (const i of order) {
    const q = names[i]
    if (out[i] || q.inside || !q.lines.length || lengths[i] < q.width * 0.8) continue
    const spot = [0, 6, -6, 12]
      .map((dy): Point => [middle[i][0], middle[i][1] + dy])
      .find((p) => !taken.some((o) => overlap(o, box(p[0], p[1], q), 1.5)))
    if (!spot) continue
    out[i] = spot
    taken.push(box(spot[0], spot[1], q))
  }
  return out
}

/** The size and the place of each leaf. The wind does not change them, so the tree stays the same. */
function plant(c: Context, crown: Crown, soil: number, small: number, signs: readonly Box[]): Tree {
  const size = c.measure('size')
  const hold = holds(c)
  const { leaves, domains } = c.atlas
  return c.keep(['tree', size.id, ...hold.values()].join(' '), () => {
    const dense = leaves.length > 150
    // Very many leaves are small, so the air between them is small too.
    const free = leaves.length > 400 ? 0.5 : 2
    const least = Math.max(1e-9, ...leaves.map((l) => size.of(l) ?? 0)) * 0.004
    const money = leaves.map((l) => Math.max(least, size.of(l) ?? 0))
    const label = Math.max(9.6, 11 * small, Math.min(11, 11.95 * small), dense ? 10.5 : 0)
    const space = sweep(crown).area
    // The weakest leaves are the next to fall, and the largest ones carry the most money. They are the first
    // to get a name.
    const usual = windFor([...hold.values()], usualPart)
    const stays = (l: Node) => (hold.get(l) ?? 101) + ((hold.get(l) ?? 101) < usual ? 200 : 0)
    /** The place of each value when the smallest one comes first. */
    const ranked = (by: readonly number[]) => {
      const out: number[] = []
      by.map((_, i) => i)
        .sort((a, b) => by[a] - by[b])
        .forEach((i, k) => (out[i] = k))
      return out
    }
    const ranks = [leaves.map(stays), money.map((v) => -v)].map(ranked)
    const first = leaves.map((_, i) => Math.min(ranks[0][i], ranks[1][i] + 0.5))
    const queue = leaves.map((_, i) => i).sort((a, b) => first[a] - first[b])
    const place = ranked(first)
    /** A long name takes more width or a third line, because a name without its end says too little. */
    const wider = (name: string) => {
      const lines = [80, 96, 112]
        .map((w) => c.text.wrap(name, label, w * small, 600))
        .find((v, k) => v.length <= (k ? 3 : 2))
      const kept = lines ?? c.text.wrap(name, label, 130 * small, 600).slice(0, 3)
      const width = Math.max(...kept.map((v) => c.text.width(v, label, 600)))
      const leading = label * 1.02
      return { lines: kept, size: label, leading, width, height: kept.length * leading }
    }
    const build = (scale: number, named: number) => {
      const lengths = money.map((v) => Math.sqrt((v * scale) / leafArea))
      const names = leaves.map((l, i) => {
        const long = lengths[i]
        const fits =
          long * 0.42 >= label &&
          c.text.fit([l.short], {
            width: long * 0.68,
            height: long * 0.42,
            max: clamp(long * 0.13, 15 * small, 22),
            min: label,
            weight: 600,
            lines: 3,
          })
        if (fits) return { ...fits, inside: true }
        // Among many leaves, a name beside a very small one does not show which leaf it is.
        if (place[i] >= named || (dense && long < label * 1.5))
          return { lines: [], size: label, leading: label, width: 0, height: 0, inside: false }
        const usualName = c.text.place(l.short, {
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
        return { ...(usualName.cut ? wider(l.short) : usualName), inside: false }
      })
      const rooms = lengths.map((long, i) => {
        const own = long * 0.485
        const q = names[i]
        if (q.inside || dense || !q.lines.length) return own + free
        return (
          Math.max(own, Math.sqrt((long * long * 0.72 + q.width * (q.height + 3)) / Math.PI) * 1.02) + 1
        )
      })
      return { lengths, names, rooms }
    }
    // The largest scale at which all leaves and their names have room.
    const most = Math.min(
      space / sum(money),
      leafArea * (Math.min(c.width * 0.2, (c.height - soil - 60) * 1.05) ** 2 / Math.max(...money)),
    )
    const largest = (named: number) => {
      // With many leaves, the names do not change the room of a leaf.
      const roomy = (m: number) =>
        dense ? money.map((v) => Math.sqrt((v * m) / leafArea) * 0.485 + free) : build(m, named).rooms
      let lo = 0,
        hi = most
      for (const _ of range(16)) {
        const m = (lo + hi) / 2
        if (sum(roomy(m).map((r) => Math.PI * (r + free) ** 2)) < space * 0.76) lo = m
        else hi = m
      }
      return lo
    }
    // The leaves carry the money, so they come before the names: in a small picture, fewer leaves have a name.
    const enough = Math.min(most * 0.99, (space * 0.21) / sum(money))
    let named = dense ? Math.min(leaves.length, 90) : leaves.length
    let scale = largest(named)
    if (!dense && scale < enough) {
      let few = 0
      // Two numbers side by side have no number between them.
      while (named - few > Math.max(1, leaves.length / 20)) {
        const m = Math.round((few + named) / 2)
        if (largest(m) >= enough) few = m
        else named = m
      }
      named = few
      scale = largest(named)
    }
    const { lengths, names, rooms } = build(scale, named)
    const buds: Bud[] = leaves.map((node, i) => ({ node, weight: money[i], room: rooms[i] }))
    const { places, sectors } = spread(crown, buds, domains, free * 1.5)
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
    const spots = nameSpots(names, built.hung, lengths, queue, c.width, signs)
    return { scale, places, sectors, built, lengths, rooms, names, spots }
  })
}

/** Some very small leaves in the air. They carry no data, so they are pale and have no name. */
function air(c: Context, tree: Tree, fallen: readonly Node[], soil: number): Mark[] {
  const s = clamp(c.width / 1440, 0.7, 1.2)
  return fallen
    .filter(
      (l) => tree.built.hung[l.index].tip[1] < soil - 110 && random(l.id + 'air')() < 9 / fallen.length,
    )
    .map((l) => {
      const next = random(l.id + 'air')
      next()
      const [x, y] = tree.built.hung[l.index].tip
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
      const r = (tree.rooms[l.index] + 12) * 2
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
    const own = fields[k].map((v, i) => (v ? v - 0.9 * (v === first[i] ? second[i] : first[i]) : 0))
    const d = outlines(own, nx, ny, 0.3)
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
  // A very small leaf is only a spot.
  if (long < 9) return [path(shape.outline, { fill, 'data-mark': 1 })]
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
  const hold = holds(c)
  const usual = windFor([...hold.values()], usualPart)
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
  // Of very many domains, only the largest ones get a name. One with nothing inside is a leaf, with its own name.
  const large = c.crowded
    ? [...tree.sectors]
        .filter((q) => q.domain.children.length)
        .sort((a, b) => b.domain.leaves.length - a.domain.leaves.length)
        .slice(0, 40)
    : tree.sectors
  return large.flatMap(({ domain, from, to }) => {
    const name = domain.short
    const w = c.text.width(name, s, 700) + 4,
      h = s * 1.15
    const mine = domain.leaves.map((l) => discs[l.index])
    // The name stands next to a leaf that stays in the usual wind. In a large domain, some of these are enough.
    const near = domain.leaves.filter((l) => !(hold.get(l)! < usual)).map((l) => discs[l.index])
    const sample = (near.length ? near : mine).filter((_, i) => i % Math.ceil(mine.length / 60) === 0)
    const x0 = mean(mine.map((d) => d.x)),
      y0 = mean(mine.map((d) => d.y))
    const out = (from + to) / 2
    let best: Box | undefined,
      least = Infinity
    for (const d of sample)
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
    box: {
      x: x - 10,
      y: top,
      width: Math.max(150 * s, tx - x + c.text.width(text[0], size, 500)) + 18,
      height: Math.max(high + 24 * s, y - 18 * s + size * 2.7 - top),
    },
  }
}

/** A wooden board with the money of all leaves on the ground. */
function board(c: Context, soil: number, t: Tones, fallen: readonly Node[]): { marks: Mark[]; box: Box } {
  const size = c.measure('size')
  const { leaves } = c.atlas
  const cost = (nodes: readonly Node[]) => sum(nodes.map((l) => size.of(l) ?? 0))
  const s = clamp(Math.min(c.width / 1440, c.height / 800), 0.66, 1.2)
  // An amount that is missing is not zero.
  const dark = fallen.length > 0 && fallen.every((l) => size.of(l) === undefined)
  const [number, ...unit] = dark ? ['?'] : size.text(cost(fallen)).split(' ')
  const lines = [
    unit.join(' '),
    dark
      ? 'Not known'
      : (unit.length ? 'or ' : '') +
        share(cost(fallen), cost(leaves)) +
        (leaves.some((l) => size.of(l) === undefined) ? ' of the known ' : ' of the ') +
        (size.measure.role === 'people' ? 'people' : 'money'),
    count(fallen.length, 'leaf', 'leaves') + ' of ' + leaves.length,
  ]
  const big = 52 * s,
    small = Math.max(11, 15.5 * s)
  // The board has one width for each wind, so that nothing else has to move.
  const widest = c.text.width(size.text(cost(leaves)).split(' ')[0].replace(/\d/g, '8') + '.8', big, 700)
  const wide =
    Math.max(
      widest + 10 + c.text.width(lines[0], small, 700),
      ...lines.map((q) => c.text.width(q.replace(/\d+/g, '88'), small, 600)),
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

function report(
  c: Context,
  fallen: readonly Node[],
  hold: ReadonlyMap<Node, number>,
  size: ReturnType<Context['measure']>,
) {
  const { leaves, domains } = c.atlas
  for (const [l, v] of hold) c.note(l, 'Hold', v + ' of 100' + (fallen.includes(l) ? ', falls' : ''))
  const cost = (nodes: readonly Node[]) => sum(nodes.map((l) => size.of(l) ?? 0))
  const all = cost(leaves)
  const has = size.measure.role === 'cost' ? ['costs', 'cost'] : ['has', 'have']
  const what = size.measure.role === 'cost' ? 'money' : 'total'
  const order = [...hold.keys()].sort(
    (a, b) => hold.get(a)! - hold.get(b)! || (size.of(b) ?? 0) - (size.of(a) ?? 0),
  )
  // A weak wind takes one leaf or two. Then no other one is among the first to fall.
  const first = order.slice(0, clamp(fallen.length || leaves.length - 1, 1, 3))
  // Leaves that hold the same fall together.
  while (first.length < Math.min(6, order.length - 1)) {
    const next = order[first.length]
    if (hold.get(next) !== hold.get(first[first.length - 1])) break
    first.push(next)
  }
  const priced = (nodes: readonly Node[]) => nodes.every((l) => size.of(l) !== undefined)
  if (!fallen.length) c.find('No leaf falls in this wind.')
  if (first.length) {
    const text =
      (first.length > 1 ? 'the first leaves to fall are ' : 'the first leaf to fall is ') +
      list(first.map((l) => l.short)) +
      '.' +
      (priced(first)
        ? ` ${first.length > 1 ? 'Together they ' + has[1] : 'It ' + has[0]} ${size.text(cost(first))}.`
        : '')
    c.find(atLevel(c.atlas, fallen.length ? 'T' + text.slice(1) : 'With more wind, ' + text), first)
  }
  if (fallen.length) {
    const little = cost(fallen) / (all || 1) < (0.8 * fallen.length) / leaves.length
    const one = fallen.length === 1
    const open = leaves.length - hold.size
    c.find(
      `${shareOf(c.atlas, fallen.length)} ${one ? 'falls' : 'fall'} in this wind.` +
        (priced(fallen) && !belowZero(leaves, size)
          ? ` ${one ? 'It ' + has[0] : 'They ' + has[1]}${little ? ' only' : ''} ${share(cost(fallen), all)} of the ${priced(leaves) ? '' : 'known '}${what}.`
          : '') +
        (open
          ? ` ${count(open, 'capability')} ${open === 1 ? 'has' : 'have'} no value, so nobody knows how well ${open === 1 ? 'it holds' : 'they hold'}.`
          : ''),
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
    warnInside(c, fallen, hold)
  }
  const loose = leaves.filter((l) => !fallen.includes(l) && hold.has(l))
  const next = order.filter((l) => loose.includes(l)).slice(0, 3)
  // When no leaf falls, the sentence about the first ones has their names.
  if (c.findings.length < 4 && next.length > 1 && leaves.length > 6 && fallen.length)
    c.find('With more wind, the next to fall are ' + list(next.map((l) => l.short)) + '.', next)
  c.description =
    'A tree in autumn. Each of the ' +
    leaves.length +
    ' leaves is a capability' +
    levelEnd(c.atlas) +
    '. ' +
    count(fallen.length, 'leaf', 'leaves') +
    (fallen.length === 1 ? ' is' : ' are') +
    ' on the ground' +
    (fallen.every((l) => size.of(l) !== undefined) ? ', with ' + size.text(cost(fallen)) : '') +
    '.'
}

/** A leaf that falls is a mean, and it can take important parts with it. */
function warnInside(c: Context, fallen: readonly Node[], hold: ReadonlyMap<Node, number>) {
  const inside = insideOf(c, 'importance')
  if (!inside) return
  const importance = inside.data.measure('importance')
  const down = new Set(fallen)
  const kept = inside.leaves
    .filter((l) => down.has(inside.holder(l)) && (importance.part(l) ?? 0) >= 1)
    .sort((a, b) => hold.get(inside.holder(a))! - hold.get(inside.holder(b))!)
  if (!kept.length) return
  c.find(
    `Look inside before you let go. ${At(inside)}, ${count(kept.length, 'capability')} on the ground ${kept.length === 1 ? 'has' : 'have'} the highest ${lower(importance.label)}, such as ${inside.name(kept[0])}.`,
    kept.map(inside.holder),
  )
}
