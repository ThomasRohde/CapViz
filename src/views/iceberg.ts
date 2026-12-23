import type { Node } from '../model/types.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import {
  area,
  centroid,
  clamp,
  draw,
  overlap,
  random,
  range,
  signedArea,
  spanAt,
  sum,
} from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import { mix, ramp } from '../scene/color.js'
import { boxIn } from '../scene/voronoi.js'
import { alive } from './alive.js'
import { carriedBy, freeze, holds, stepsBelow } from './iceberg-ice.js'
import type { Cut, Facet, Ice, Layer } from './iceberg-ice.js'
import { lower } from './parts.js'
import { count, defineView } from './view.js'
import type { Context, Data } from './view.js'

/** The capabilities that the customer sees, by the best data that the model has. */
function seenBy(data: Data): Node[] {
  const { leaves } = data.atlas
  const seen = data.maybe('seen')
  if (seen) {
    const found = leaves.filter((l) => (seen.part(l) ?? 0) >= 0.5)
    if (found.length) return found
  }
  const first = data.set('journeys')?.items.flatMap((i) => i.steps.slice(0, 1).map((s) => s.node)) ?? []
  if (first.length) return leaves.filter((l) => first.includes(l))
  const supplies = new Set(data.links.map((l) => l.from))
  const last = leaves.filter((l) => !supplies.has(l))
  return last.length ? last : leaves.slice(0, 1)
}

interface World {
  sky: readonly [string, string]
  sun: string
  cloud: string
  /** The far ice: the side in the light and the side in the shadow. */
  far: readonly [string, string]
  /** The water, for each depth. */
  sea: readonly string[]
  /** The ice above the water, from shadow to light. */
  dry: readonly string[]
  /** The ice below the water, for each depth, from shadow to light. */
  wet: readonly (readonly string[])[]
  foam: string
  boat: readonly [string, string]
}
const day: World = {
  sky: ['#CDE3EE', '#F4F8F8'],
  sun: '#FFFDF4',
  cloud: '#FFFFFF',
  far: ['#E3EEF3', '#C6DBE6'],
  sea: ['#1A6787', '#145676', '#0F4664', '#0A3450'],
  dry: ['#84B1C9', '#9CC3D6', '#C6DFEA', '#EAF3F8', '#FFFFFF'],
  wet: [
    ['#5FB0CA', '#7CC4D8', '#9FD8E5', '#C2E9F0'],
    ['#5097B8', '#61A7C5', '#7AB9D2', '#96CCDF'],
    ['#1F5F84', '#286B90', '#33779B'],
    ['#2C527B', '#386089', '#466F99'],
  ],
  foam: '#FFFFFF',
  boat: ['#0C3853', '#FFFFFF'],
}
const night: World = {
  sky: ['#0A1A25', '#173543'],
  sun: '#DDE9E6',
  cloud: '#1B3745',
  far: ['#274857', '#1D3B4A'],
  sea: ['#0F435B', '#0C374D', '#0A2C40', '#082232'],
  dry: ['#6F9BB1', '#8AB1C3', '#ABC9D6', '#CDDFE7', '#E8F1F4'],
  wet: [
    ['#4C9DB7', '#63AEC4', '#7FC1D2', '#9BD1DE'],
    ['#4A90AF', '#579DBA', '#69ABC5', '#7DB9CF'],
    ['#1D5878', '#256484', '#2F7192'],
    ['#334D68', '#3F5A76', '#4C6884'],
  ],
  foam: '#BCD9E3',
  boat: ['#06141D', '#DDE9E6'],
}

const depths = ['', '1 step away', '2 steps away', '3 steps or more']

export const iceberg = defineView({
  id: 'iceberg',
  title: 'Iceberg',
  question: 'How much work is below what the customer sees?',
  family: 'connection',
  guide:
    'Each piece of ice is a capability, and its area is its cost. The customer sees only the ice above the water. Deeper ice is more steps away from the customer. The loose block has no path to the customer.',
  aspect: 1.6,
  ground: (t) => (t.dark ? night : day).sky[0],
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      hint: 'Add links between capabilities, from the one that supplies to the one that needs it.',
    },
    {
      key: 'seen',
      label: 'Seen by the customer',
      kind: 'measure',
      roles: ['visibility'],
      optional: true,
      hint: 'Add how much the customer sees of each capability, from 0 to 100.',
    },
    {
      key: 'size',
      label: 'Area of the ice',
      kind: 'measure',
      roles: ['cost', 'people', 'importance'],
      optional: true,
      hint: 'Add an amount, such as the cost or the number of people.',
    },
    {
      key: 'journeys',
      label: 'Journeys',
      kind: 'set',
      roles: ['journeys'],
      optional: true,
      hint: 'Add the journeys of a customer. The first step of each one is above the water.',
    },
  ],
  draw(c) {
    const world = c.theme.dark ? night : day
    const { leaves } = c.atlas
    const size = c.maybe('size')
    const seen = seenBy(c)
    // The data that decides what the customer sees. A layout that is kept depends on it.
    const source = [c.encoding.seen, c.encoding.journeys].join(' ')
    const steps = c.atlas.memo(['iceberg', source].join(' '), () => stepsBelow(c.links, seen))
    const worth = (l: Node) => (size ? Math.max(0, size.of(l) ?? 0) : 1)
    // A capability without an amount gets a small piece of ice, but it does not count in the sums.
    const small = Math.min(...leaves.map(worth).filter((v) => v > 0))
    const value = (l: Node) => Math.max(Number.isFinite(small) ? small * 0.5 : 1, worth(l))
    const layer = (test: (s: number | undefined) => boolean): Layer => {
      const nodes = leaves.filter((l) => test(steps.get(l)))
      return { nodes, value: sum(nodes.map(value)) }
    }
    const tip = layer((s) => s === 0)
    const levels = [1, 2, 3]
      .map((key) => ({ key, ...layer((s) => s !== undefined && Math.min(3, s) === key) }))
      .filter((l) => l.nodes.length)
    const loose = layer((s) => s === undefined)

    const total = sum(leaves.map(worth)) || 1
    const share = (nodes: readonly Node[]) => Math.round((sum(nodes.map(worth)) / total) * 100)
    const percent = (nodes: readonly Node[]) =>
      share(nodes) === 0 && nodes.some((l) => worth(l) > 0) ? 'less than 1%' : share(nodes) + '%'
    const role = size?.measure.role
    const what =
      role === 'cost'
        ? 'the money'
        : role === 'people'
          ? 'the people'
          : size
            ? 'the ' + lower(size.label)
            : 'the capabilities'

    const key = c.atlas.memo(['iceberg key', source, size?.id].join(' '), () => widest(c, tip.nodes))

    const wide = c.width >= 1000
    const column = wide ? clamp(c.width * 0.125, 150, 230) : clamp(c.width * 0.17, 112, 140)
    const ice = c.keep(['ice', size?.id, source].join(' '), () =>
      freeze(
        {
          left: column + 6,
          right: c.width - 4,
          top: clamp(c.height * 0.03, 12, 30),
          bottom: c.height - 12,
        },
        tip,
        levels,
        loose,
        value,
        clamp(c.height * 0.03, 12, 30),
        (node, shape) => {
          // The flow changes a piece a little after this test, so the name must fit with some room.
          const [x, y] = centroid(shape)
          const less = shape.map(([a, b]): Point => [x + (a - x) * 0.93, y + (b - y) * 0.93])
          if (!nameIn(c, node.short, less, 9.5, 8)) return 0
          // The findings speak about one capability, so its name is worth more than the others.
          return node === key?.node ? 30 : 1
        },
        key?.node,
      ),
    )
    const boat = wide ? 50 : 34
    scenery(
      c,
      world,
      ice,
      levels.map((l) => l.key),
    )
    const facets = (cut: Cut, tones: readonly string[], dry: boolean) =>
      cut.facets.map((f) => facet(c, f, ramp(tones, f.light), dry, size && size.text(size.of(f.node))))
    c.add(
      facets(ice.tip, world.dry, true),
      ice.body.map((b, i) => facets(b, world.wet[levels[i].key - 1], false)),
      ice.loose && facets(ice.loose, world.wet[3], false),
      surface(c, world, ice, boat),
    )

    // At the left: what each depth holds.
    const many = (nodes: readonly Node[]) => count(nodes.length, 'capability', 'capabilities')
    const labels = [
      ...ice.body.map((b, i) => ({ ...b, name: depths[levels[i].key], nodes: levels[i].nodes })),
      ...(ice.loose ? [{ ...ice.loose, name: 'No path to the customer', nodes: loose.nodes }] : []),
    ].map((l) => {
      const part = percent(l.nodes)
      const rows =
        l.bottom - l.top > 62 ? [part + ' of ' + what, many(l.nodes)] : [part + ', ' + many(l.nodes)]
      return sideLabel(c, (l.top + l.bottom) / 2, l.name, rows, column)
    })
    spread(labels, ice.water + 8, c.height - 4)
    const sky = sideLabel(c, 0, 'What the customer sees', [many(tip.nodes)], column)
    sky.y = Math.max(0, ice.water - boat * 1.35 - 10 - sky.height)
    c.add(
      sky.draw(c.ink),
      labels.map((l) => l.draw('#FFFFFF')),
    )
    const taken: Box[] = [sky, ...labels].map((l) => ({ x: 0, y: l.y, width: column, height: l.height }))

    // The large numbers: how much is above the water, and how much is below it.
    const giant = (value: string, words: string, y: number, room: number, fill: string) => {
      const big = Math.min(84, room / 1.72)
      const text = c.text.wrap(words, 15, room)
      taken.push({ x: c.width - room, y: y - big, width: room, height: big + 10 + text.length * 18 })
      return g(
        {},
        c.label(c.width, y, value, big, {
          'text-anchor': 'end',
          'font-weight': 700,
          'letter-spacing': '-0.02em',
          fill,
        }),
        c.lines(c.width, y + 22, text, 15, 18, { 'text-anchor': 'end', fill }),
      )
    }
    const above = share(tip.nodes)
    const edge = (from: number, to: number) =>
      Math.max(
        0,
        ...ice.outlines
          .flat()
          .filter((p) => p[1] > from && p[1] < to)
          .map((p) => p[0]),
      )
    const roomUp = Math.min(230, c.width - edge(0, 130) - 20)
    if (roomUp > 100) c.add(giant(above + '%', 'of ' + what + ' is above the water', 66, roomUp, c.ink))
    const roomDown = Math.min(200, c.width - edge(c.height - 150, c.height) - 20)
    if (roomDown > 100)
      c.add(giant(100 - above + '%', 'is below the water', c.height - 44, roomDown, '#FFFFFF'))
    c.add(outside(c, ice, taken, key?.node))
    c.domainLegend()
    c.legends.push({
      type: 'items',
      label: size ? 'Area shows ' + lower(size.label) : 'Each piece of ice has the same area',
      items: [],
    })
    findings(c, { tip: tip.nodes, loose: loose.nodes, steps, key, what, percent })
    c.description =
      'An iceberg. ' +
      above +
      '% of ' +
      what +
      ' is above the water, where the customer sees it.' +
      (tip.nodes.length < leaves.length
        ? ' The rest is in ' +
          count(levels.length + (loose.nodes.length ? 1 : 0), 'layer') +
          ' below the water.'
        : '')
  },
})

/** The capability below the water that the most capabilities above the water need. */
interface Key {
  node: Node
  above: number
}
function widest(c: Context, tip: readonly Node[]): Key | undefined {
  const size = c.maybe('size')
  const worth = (l: Node) => size?.of(l) ?? 0
  return [...carriedBy(c.links, tip)]
    .map(([node, needs]) => ({ node, above: needs.length }))
    .sort((a, b) => b.above - a.above || worth(b.node) - worth(a.node) || a.node.index - b.node.index)[0]
}

interface Reading {
  tip: readonly Node[]
  loose: readonly Node[]
  steps: ReadonlyMap<Node, number>
  key: Key | undefined
  what: string
  percent: (nodes: readonly Node[]) => string
}

function findings(c: Context, { tip, loose, steps, key, what, percent }: Reading) {
  const { leaves } = c.atlas
  const size = c.maybe('size')
  if (tip.length === leaves.length)
    c.find('The customer sees each capability. Nothing is below the water.', tip)
  else {
    const many = tip.length + ' of ' + count(leaves.length, 'capability', 'capabilities')
    c.find(
      size
        ? 'The customer sees ' + percent(tip) + ' of ' + what + ': ' + many + '.'
        : 'The customer sees ' + many + ': ' + percent(tip) + '.',
      tip,
    )
  }
  const worth = (l: Node) => (size ? (size.of(l) ?? 0) : 1)
  const hidden = key?.node
  if (key && key.above > 1)
    c.find(
      'The customer does not see ' +
        key.node.short +
        ', but ' +
        (key.above < tip.length ? key.above + ' of the ' : tip.length > 2 ? 'all ' : 'the ') +
        tip.length +
        ' capabilities above the water need it.',
      [key.node],
    )
  const below = leaves.filter((l) => steps.get(l))
  const large = [...below].sort((a, b) => worth(b) - worth(a))[0]
  if (size && large && large !== hidden && worth(large) > 0)
    c.find(
      'The largest piece below the water is ' +
        large.short +
        ', ' +
        count(steps.get(large)!, 'step') +
        ' from the customer: ' +
        size.text(size.of(large)) +
        '.',
      [large],
    )
  const part = (start: string) => (size ? ' ' + start + percent(loose) + ' of ' + what + '.' : '')
  if (loose.length)
    c.find(
      loose.length === 1
        ? loose[0].short + ' has no path to the customer.' + part('It takes ')
        : loose.length + ' capabilities have no path to the customer.' + part('They take '),
      loose,
    )
  else if (below.length) c.find('Each capability below the water has a path to the customer.', below)
}

/** Some lines at the left side: a name and its numbers. */
function sideLabel(c: Context, middle: number, name: string, rows: readonly string[], width: number) {
  const title = c.text.wrap(name, 15.5, width, 700)
  const more = rows.flatMap((r) => c.text.wrap(r, 13.5, width))
  const height = title.length * 17 + more.length * 16
  return {
    y: middle - height / 2,
    height,
    draw(fill: string) {
      return g(
        {},
        c.lines(0, this.y + 13, title, 15.5, 17, { 'font-weight': 700, fill }),
        c.lines(0, this.y + title.length * 17 + 12.5, more, 13.5, 16, { fill }),
      )
    },
  }
}

/** Move labels that are too near to each other. They keep their order and stay between two limits. */
function spread(labels: { y: number; height: number }[], top: number, bottom: number, gap = 7) {
  let from = top
  for (const l of labels) {
    l.y = Math.max(l.y, from)
    from = l.y + l.height + gap
  }
  let to = bottom
  for (const l of [...labels].reverse()) {
    l.y = Math.min(l.y, to - l.height)
    to = l.y - gap
  }
}

/** The largest name that fits in a facet, flat or, in a narrow facet, turned. */
function nameIn(c: Context, name: string, shape: Polygon, max: number, extra: number, least = 0) {
  const weight = 600
  const room = area(shape)
  const upright = shape.map(([x, y]): Point => [-y, x])
  for (let size = max; size >= 9.5; size -= 0.5) {
    const breaks = [190, 130, 92, 68, 50].map((width) => c.text.wrap(name, size, width, weight))
    for (const turned of size <= 11 && !least ? [false, true] : [false])
      for (const [k, lines] of breaks.entries()) {
        // A smaller width often gives the same lines.
        if (k && lines.length === breaks[k - 1].length) continue
        const w = Math.max(least, ...lines.map((s) => c.text.width(s, size, weight))) + 7
        const tall = lines.length * size * 1.05
        if (w * (tall + extra) > room) continue
        const at = boxIn(turned ? upright : shape, w, tall + 4 + extra, 6)
        if (at) return { at, lines, size, leading: size * 1.05, tall, turned }
      }
  }
  return undefined
}

/** Names beside the ice, for small pieces at its left or right edge. */
function outside(c: Context, ice: Ice, taken: readonly Box[], key?: Node): Mark[] {
  const boxes = [...taken]
  const marks: Mark[] = []
  const cuts = [ice.tip, ...ice.body, ...(ice.loose ? [ice.loose] : [])]
  cuts.forEach((cut, k) => {
    const all = cut.facets.map((f) => f.shape)
    const edgeAt = (y: number) => {
      const spans = all.map((p) => spanAt(p, y))
      return [Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))] as const
    }
    /** True when a line goes over a name in this layer. */
    const crosses = (ax: number, ay: number, bx: number, by: number) =>
      cut.facets.some((f) => {
        const name = nameOf(c, f)
        if (!name) return false
        const wide = Math.max(...name.lines.map((line) => c.text.width(line, name.size, 600)))
        const [w, h] = name.turned ? [name.tall, wide] : [wide, name.tall]
        const [x, y] = name.turned ? [name.at[1], -name.at[0]] : name.at
        return range(9).some((k) => {
          const [px, py] = [ax + ((bx - ax) * k) / 8, ay + ((by - ay) * k) / 8]
          return Math.abs(px - x) < w / 2 + 2 && Math.abs(py - y) < h / 2 + 2
        })
      })
    // The capability in the findings chooses its place first.
    const first = (f: Facet) => (f.node === key ? 0 : 1)
    for (const f of [...cut.facets].sort((a, b) => first(a) - first(b))) {
      if (nameOf(c, f)) continue
      const [cx, cy] = centroid(f.shape)
      const ys = f.shape.map((p) => p[1])
      const [y0, y1] = [Math.min(...ys), Math.max(...ys)]
      const w = c.text.width(f.node.short, 11, 600)
      const tries = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9].flatMap((t) => {
        const y = y0 + (y1 - y0) * t
        const mine = spanAt(f.shape, y),
          full = edgeAt(y)
        return [
          Math.abs(mine[0] - full[0]) < 2 && { side: -1, x: full[0], y },
          Math.abs(mine[1] - full[1]) < 2 && { side: 1, x: full[1], y },
        ].filter((v): v is { side: number; x: number; y: number } => !!v)
      })
      // One shard can stand between the capability of the findings and the water. Its line goes over it.
      if (f.node === key)
        for (const y of [0.5, 0.3, 0.7, 0.1, 0.9, 1.2, -0.2].map((t) => y0 + (y1 - y0) * t)) {
          const full = edgeAt(y)
          const side = full[1] - cx < cx - full[0] ? 1 : -1
          const x = side > 0 ? full[1] : full[0]
          if (Math.abs(x - cx) < 130 && !crosses(cx, cy, x, y)) tries.push({ side, x, y })
        }
      const free = tries
        .flatMap((t) => (f.node === key ? [16, 28, 44] : [16]).map((reach) => ({ ...t, reach })))
        .map((t) => ({
          ...t,
          box: { x: t.side < 0 ? t.x - t.reach - w : t.x + t.reach, y: t.y - 7, width: w, height: 14 },
        }))
        .find(
          ({ box }) =>
            box.x > 2 &&
            box.x + w < c.width - 2 &&
            box.y > 2 &&
            box.y + 14 < c.height &&
            !boxes.some((b) => overlap(b, box, 3)) &&
            !cuts.some((q) => q.facets.some((o) => touches(o.shape, box))),
        )
      if (!free) continue
      boxes.push(free.box)
      const fill = k ? '#FFFFFF' : c.ink
      marks.push(
        g(
          { 'data-cap': f.node.id },
          path(
            draw(
              [
                [cx, cy],
                [free.x, free.y],
                [free.x + free.side * (free.reach - 4), free.y],
              ],
              false,
            ),
            {
              fill: 'none',
              stroke: fill,
              'stroke-width': 0.9,
            },
          ),
          c.label(free.x + free.side * free.reach, free.y + 4, f.node.short, 11, {
            'text-anchor': free.side < 0 ? 'end' : 'start',
            'font-weight': 600,
            fill,
          }),
        ),
      )
    }
  })
  return marks
}
const touches = (p: Polygon, b: Box) =>
  p.some(([x, y]) => x > b.x - 3 && x < b.x + b.width + 3 && y > b.y && y < b.y + b.height) ||
  [0, 0.5, 1].some((t) => [0, 1].some((u) => holds(p, [b.x + b.width * t, b.y + b.height * u])))

/** The name of a facet at its best size, or nothing when the facet is too small. */
function nameOf(c: Context, f: Facet, amount?: string) {
  const big = clamp(Math.sqrt(area(f.shape)) / 6, 10.5, 20)
  const long =
    big > 14 && amount ? nameIn(c, f.node.short, f.shape, big, 26, c.text.width(amount, 12)) : undefined
  if (long) return { ...long, amount }
  // The room above the name is for the sign of the domain.
  const name = nameIn(c, f.node.short, f.shape, big, 8)
  return name && { ...name, amount: undefined }
}

/** One piece of ice: a flat plane, with a narrow edge on each side that takes more or less light. */
function facet(c: Context, f: Facet, fill: string, dry: boolean, amount: string | undefined): Mark {
  const [x, y] = centroid(f.shape)
  const a = area(f.shape)
  const r = Math.sqrt(a) / 2
  const light = dry ? '#FFFFFF' : mix(fill, '#FFFFFF', 0.6)
  const dark = mix(fill, dry ? '#3F7FA0' : '#0A3450', 0.5)
  const turn = signed(f.shape)
  const top = peak(f, turn)
  const planes =
    top &&
    f.shape.map((p, i) => {
      const q = f.shape[(i + 1) % f.shape.length]
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
      // The outside of a side is to the right of its direction.
      const lit = (turn * ((q[1] - p[1]) * -0.62 - (q[0] - p[0]) * -0.78)) / long
      return path(draw([p, q, top]), {
        fill: lit > 0 ? light : dark,
        'fill-opacity': Math.abs(lit) * (lit > 0 ? 0.36 : 0.26),
      })
    })
  const hue = c.color(f.node)
  const ink = c.on(fill)
  const name = nameOf(c, f, amount)
  const sign = (sx: number, sy: number, w: number) =>
    rect(sx - w / 2, sy - 1.75, w, 3.5, {
      fill: hue,
      stroke: '#FFFFFF',
      'stroke-width': 1,
      'stroke-opacity': 0.8,
    })
  const marks: Mark[] = []
  if (name) {
    const [tx, ty] = name.at
    const mid = ty + (name.amount ? -5 : 3)
    const at: Point = name.turned ? [0, 0] : [tx, mid]
    const block = c.block(...at, name, { fill: ink, 'font-weight': 600 })
    marks.push(
      name.turned ? g({ transform: 'translate(' + n(ty) + ' ' + n(-tx) + ') rotate(-90)' }, block) : block,
    )
    if (!name.turned) marks.push(sign(tx, mid - name.tall / 2 - 3, 16))
    if (name.amount)
      marks.push(
        c.label(tx, mid + name.tall / 2 + 11, name.amount, 12, { 'text-anchor': 'middle', fill: ink }),
      )
  } else if (a > 60) marks.push(circle(x, y, 2.6, { fill: hue, stroke: '#FFFFFF' }))
  return c.cap(
    f.node,
    { x: x - r, y: y - r, width: 2 * r, height: 2 * r },
    {},
    path(draw(f.shape), {
      fill,
      stroke: dry ? mix(fill, '#4C8BAA', 0.55) : mix(fill, '#FFFFFF', 0.62),
      'stroke-width': dry ? 1 : 1.2,
      'stroke-linejoin': 'round',
      'data-mark': 1,
    }),
    g({ 'pointer-events': 'none' }, planes, marks),
  )
}
const signed = (p: Polygon) => Math.sign(signedArea(p)) || 1

/** The point where the planes of a piece meet. It is nearer to the light, and it sees each side of the piece. */
function peak(f: Facet, turn: number): Point | undefined {
  const [x, y] = centroid(f.shape)
  const r = Math.sqrt(area(f.shape)) / 2
  const next = random('plane' + f.node.id)
  const a = r * (0.1 + 0.4 * next()),
    b = r * (0.15 + 0.45 * next())
  return [1, 0.6, 0.25, 0, -0.4]
    .map((t): Point => [x - a * t, y - b * t])
    .find((top) =>
      f.shape.every((p, i) => signedArea([p, f.shape[(i + 1) % f.shape.length], top]) * turn > -0.01),
    )
}

const inSky = (points: readonly Point[], x: number, y: number, size: number): Polygon =>
  points.map(([a, b]): Point => [x + a * size, y - b * size])
/** Far ice on the horizon: the full outline, and the side in the shadow. */
const farIce: readonly (readonly [readonly Point[], readonly Point[]])[] = [
  [
    [
      [0, 0],
      [0.12, 0.1],
      [0.2, 0.26],
      [0.31, 0.34],
      [0.4, 0.62],
      [0.47, 0.55],
      [0.55, 0.3],
      [0.7, 0.24],
      [0.84, 0.09],
      [1, 0],
    ],
    [
      [0.4, 0.62],
      [0.47, 0.55],
      [0.55, 0.3],
      [0.7, 0.24],
      [0.84, 0.09],
      [1, 0],
      [0.6, 0],
      [0.5, 0.18],
      [0.42, 0.3],
    ],
  ],
  [
    [
      [0, 0],
      [0.05, 0.16],
      [0.2, 0.22],
      [0.52, 0.2],
      [0.62, 0.31],
      [0.75, 0.27],
      [0.9, 0.1],
      [1, 0],
    ],
    [
      [0.62, 0.31],
      [0.75, 0.27],
      [0.9, 0.1],
      [1, 0],
      [0.7, 0],
      [0.66, 0.14],
    ],
  ],
]

/** A cloud of flat bars with round ends. */
const cloud = (x: number, y: number, size: number, fill: string) =>
  g(
    {},
    [
      [0, 0, 1],
      [0.16, -0.085, 0.56],
      [0.3, -0.17, 0.27],
      [0.24, 0.085, 0.62],
    ].map(([dx, dy, w]) =>
      rect(x + dx * size, y + dy * size, w * size, size * 0.088, { rx: size * 0.044, fill }),
    ),
  )

/** The sky, the far ice and the water. Nothing here is data, except the depth of the water. */
function scenery(c: Context, world: World, ice: Ice, keys: readonly number[]) {
  const { water } = ice
  const x0 = -260,
    long = c.width + 520,
    end = c.height + 12
  const sky = 'sky-' + c.uid
  c.defs.push({
    tag: 'linearGradient',
    attrs: { id: sky, x1: 0, y1: 0, x2: 0, y2: 1 },
    children: world.sky.map((color, offset) => ({
      tag: 'stop',
      attrs: { offset, 'stop-color': color },
      children: [],
    })),
  })
  const k = clamp(Math.min(water / 330, c.width / 1100), 0.4, 1.3)
  c.add(
    rect(x0, 0, long, water, { fill: 'url(#' + sky + ')' }),
    circle(c.width * 0.2, water * 0.27, 34 * k, { fill: world.sun }),
    g(alive('drift', { time: 60, by: 22 }), cloud(c.width * 0.215, water * 0.31, 170 * k, world.cloud)),
    c.width >= 1000 &&
      g(
        alive('drift', { time: 80, by: 30, delay: 30 }),
        cloud(c.width * 0.7, water * 0.13, 130 * k, world.cloud),
      ),
    c.theme.dark && stars(c, water),
    [
      [0.145, 150, 0],
      [0.905, 190, 1],
    ].map(([x, size, i]) => [
      path(draw(inSky(farIce[i][0], c.width * x, water, size * k)), { fill: world.far[0] }),
      path(draw(inSky(farIce[i][1], c.width * x, water, size * k)), { fill: world.far[1] }),
    ]),
  )
  // Where one depth ends, the water is one tone darker.
  const floors: [number, number][] = [[water, 0]]
  ice.body.forEach((b, i) => i && floors.push([b.top, keys[i] - 1]))
  if (ice.loose) {
    const last = ice.body[ice.body.length - 1]
    floors.push([last ? (last.bottom + ice.loose.top) / 2 : ice.loose.top - 8, 3])
  }
  floors.forEach(([y, tone], i) => {
    const wave = range(Math.ceil(long / 40) + 1).map((j): Point => {
      const x = x0 + j * 40
      return [x, i ? y + 2.5 * Math.sin(x / 97 + i * 2) + 1.5 * Math.sin(x / 41 + i) : y]
    })
    c.add(path(draw([...wave, [x0 + long, end], [x0, end]]), { fill: world.sea[tone] }))
  })
  // Sunlight falls into the water. It ends before the deep.
  const beam = 'beam-' + c.uid
  c.defs.push({
    tag: 'linearGradient',
    attrs: { id: beam, x1: 0, y1: 0, x2: 0, y2: 1 },
    children: [c.theme.dark ? 0.07 : 0.17, 0].map((opacity, offset) => ({
      tag: 'stop',
      attrs: { offset, 'stop-color': '#FFFFFF', 'stop-opacity': opacity },
      children: [],
    })),
  })
  const deep = Math.min(c.height - water, c.height * 0.62)
  c.add(
    [-0.02, 0.1, 0.19, 0.62, 0.8, 0.9].map((x, i) => {
      const a = c.width * x,
        w = c.width * (0.03 + 0.022 * ((i * 2) % 3)),
        d = deep * (0.72 + 0.14 * ((i * 5) % 3))
      return path(
        draw([
          [a, water],
          [a + w, water],
          [a + w * 1.9 + d * 0.34, water + d],
          [a + d * 0.34, water + d],
        ]),
        {
          fill: 'url(#' + beam + ')',
        },
      )
    }),
    // Cold water round the ice, in two tones.
    ice.outlines.slice(1).flatMap((o) =>
      [30, 14].map((w) =>
        path(draw(o), {
          fill: 'none',
          stroke: world.foam,
          'stroke-opacity': 0.07,
          'stroke-width': w,
          'stroke-linejoin': 'round',
        }),
      ),
    ),
  )
}

/** Small stars, for the night only. */
function stars(c: Context, water: number): Mark[] {
  const next = random('stars')
  return range(Math.round((c.width * water) / 9000)).map((i) =>
    circle(next() * c.width, next() ** 1.5 * water * 0.8, 0.6 + next() * 0.7, {
      fill: '#EAF2F4',
      'fill-opacity': 0.3 + 0.5 * next(),
      ...(i % 5 ? {} : alive('twinkle', { time: 3 + 4 * next(), delay: 6 * next() })),
    }),
  )
}

/** The surface of the water, in front of the ice, and the customer in a small boat. */
function surface(c: Context, world: World, ice: Ice, boat: number): Mark {
  const { water } = ice
  // The small waves stay beside the ice, because names stand on the ice.
  const near = ice.outlines
    .flat()
    .filter((p) => p[1] < water + 34 && p[1] > water - 1)
    .map((p) => p[0])
  const from = Math.min(c.width, ...near) - 16,
    to = Math.max(0, ...near) + 16
  const next = random('ripples')
  const count = Math.round(c.width / 46)
  const s = boat / 50
  const [hull, sail] = world.boat
  const at = (points: readonly Point[]) =>
    draw(points.map(([x, y]): Point => [30 * s + x * s, water + y * s]))
  return g(
    {},
    line(-260, water, c.width + 260, water, { stroke: world.foam, 'stroke-width': 2.4 }),
    range(3).map((k) =>
      g(
        alive('drift', { time: 13 + 5 * k, by: 7 + 3 * k, delay: 4 * k }),
        range(Math.ceil(count / 3)).map((i) => {
          const x = ((i + next() * 0.8) * c.width * 3) / count + k * 30
          const w = 12 + next() * 26
          const y = water + 6 + k * 6 + next() * 3
          if (x + w > from && x < to) return undefined
          return line(x, y, x + w * (1 - k * 0.2), y, {
            stroke: world.foam,
            'stroke-opacity': 0.5 - 0.13 * k,
            'stroke-width': 1.6,
            'stroke-linecap': 'round',
          })
        }),
      ),
    ),
    g(
      alive('bob', { time: 5, by: 1.6 }),
      path(
        at([
          [-1.2, -8],
          [-1.2, -58],
          [1.2, -58],
          [1.2, -8],
        ]),
        { fill: hull },
      ),
      path(
        at([
          [3, -55],
          [3, -13],
          [25, -13],
        ]),
        { fill: sail },
      ),
      path(
        at([
          [-3, -48],
          [-3, -13],
          [-18, -13],
        ]),
        { fill: mix(sail, '#84B1C9', 0.45) },
      ),
      path(
        at([
          [-25, -9.5],
          [29, -9.5],
          [20, 3],
          [-17, 3],
        ]),
        { fill: hull },
      ),
    ),
  )
}
