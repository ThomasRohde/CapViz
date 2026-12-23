import type { Node } from '../model/types.js'
import { circle, line, n, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { blob, clamp, draw, flow, overlap, random, range, sum } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import { legible, mix } from '../scene/color.js'
import { divide } from '../scene/voronoi.js'
import { alive } from './alive.js'
import { groupsOf, tieSets, tiesOf } from './constellations-ties.js'
import type { Tie } from './constellations-ties.js'
import { borders, crosses, netPoint, placeGroups, placeStars, seats } from './constellations-sky.js'
import type { Line, Net, Placed } from './constellations-sky.js'
import { count, defineView, list } from './view.js'
import type { Bound, Context, Data } from './view.js'

const night = '#111C44'
const cream = '#F6EEDB'
const dim = mix(cream, night, 0.36)

/** The rays of an important star, as a number of times its radius. */
const rayLength = 2.3

/** One constellation: its capabilities with the strongest first, and the ties that become lines. */
interface Group {
  nodes: Node[]
  ties: Tie[]
  domains: number
}

/**
 * The lines of a constellation. The strongest ties that join all stars come first, with at most three
 * lines at a star, because a figure with long arms is easy to remember. A few more close a loop when
 * they cross nothing: these are at the end of the list.
 */
function figure(nodes: readonly Node[], ties: readonly Tie[]): Tie[] {
  const inside = new Set(nodes)
  const mine = ties.filter((t) => inside.has(t.a) && inside.has(t.b)).sort((p, q) => q.weight - p.weight)
  const root = new Map(nodes.map((x) => [x, x]))
  const top = (x: Node): Node => (root.get(x) === x ? x : top(root.get(x)!))
  const used = new Map(nodes.map((x) => [x, 0]))
  const out: Tie[] = []
  const take = (t: Tie) => {
    out.push(t)
    used.set(t.a, used.get(t.a)! + 1)
    used.set(t.b, used.get(t.b)! + 1)
  }
  for (const most of [3, Infinity])
    for (const t of mine)
      if (top(t.a) !== top(t.b) && used.get(t.a)! < most && used.get(t.b)! < most) {
        root.set(top(t.a), top(t.b))
        take(t)
      }
  let more = Math.floor(nodes.length / 5)
  for (const t of mine)
    if (more > 0 && !out.includes(t) && used.get(t.a)! < 3 && used.get(t.b)! < 3) {
      take(t)
      more--
    }
  return out
}

/** The most stars in a constellation, and where the search for groups starts. */
const sizes: Readonly<Record<string, [most: number, first: number]>> = {
  large: [24, 0.8],
  medium: [14, 1],
  small: [8, 1],
}

function readSky(data: Data, size: string) {
  const sets = tieSets.map((k) => data.set(k)?.id ?? '').join(' ')
  const { atlas } = data
  return atlas.memo('constellations ' + size + ' ' + sets, () => {
    const ties = tiesOf(data)
    const force = new Map<Node, number>()
    const groups: Group[] = []
    const lone: Node[] = []
    for (const ids of groupsOf(atlas.leaves.length, ties, ...sizes[size])) {
      const nodes = ids.map((i) => atlas.leaves[i])
      if (nodes.length === 1) {
        lone.push(nodes[0])
        continue
      }
      const inside = new Set(nodes)
      for (const t of ties)
        if (inside.has(t.a) && inside.has(t.b))
          for (const x of [t.a, t.b]) force.set(x, (force.get(x) ?? 0) + t.weight)
      nodes.sort((a, b) => (force.get(b) ?? 0) - (force.get(a) ?? 0) || a.index - b.index)
      groups.push({ nodes, ties: figure(nodes, ties), domains: new Set(nodes.map((x) => x.domain)).size })
    }
    return { ties, groups, lone }
  })
}

/** What one constellation is made of, in a few words. */
const madeOf = (c: Context, g: Group) =>
  g.domains === 1
    ? count(g.nodes.length, 'capability') + ', all from ' + g.nodes[0].domain.short
    : count(g.nodes.length, 'capability') + ' from ' + count(g.domains, c.top)

export const constellations = defineView({
  id: 'constellations',
  title: 'Constellations',
  question: 'Which capabilities belong together, whatever the organisation chart says?',
  family: 'overview',
  guide:
    'Each star is a capability in the colour of its domain. Lines join capabilities that need each other, or that share journeys, products, programmes or systems. The strongest star names its constellation. Many colours show work across domains.',
  aspect: 1.6,
  ground: () => night,
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      hint: 'Add links between capabilities: which one needs which one.',
    },
    {
      key: 'size',
      label: 'Size of a star',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance.',
    },
    ...(
      [
        ['journeys', 'Journeys'],
        ['products', 'Products'],
        ['programmes', 'Programmes'],
        ['systems', 'Systems'],
      ] as const
    ).map(([key, label]) => ({
      key,
      label,
      kind: 'set' as const,
      roles: [key],
      optional: true,
      hint: 'Add a set of ' + key + '. Each one names the capabilities that it uses.',
    })),
  ],
  params: () => [
    {
      key: 'groups',
      label: 'Size of the constellations',
      type: 'choice',
      options: [
        { value: 'large', label: 'Large' },
        { value: 'medium', label: 'Medium' },
        { value: 'small', label: 'Small' },
      ],
      default: 'medium',
    },
  ],
  draw(c) {
    const { ties, groups, lone } = readSky(c, String(c.param('groups')))
    const size = c.maybe('size')
    const plan = skyPlan(c, groups, lone, ties, size)
    const { unit } = plan
    drawSky(c, plan)

    const hue = new Map(
      c.atlas.domains.map((d) => [
        d,
        legible(mix(c.color(d), '#FFFFFF', c.theme.dark ? 0.05 : 0.25), night, '#FFFFFF', 4.6),
      ]),
    )
    const lines: Mark[] = []
    groups.forEach((g, k) => {
      const at = plan.figures[k].stars
      const top = g.ties[0].weight
      const stroke = g.domains === 1 ? hue.get(g.nodes[0].domain)! : cream
      for (const t of plan.figures[k].lines.map((i) => g.ties[i])) {
        const i = g.nodes.indexOf(t.a),
          j = g.nodes.indexOf(t.b)
        const [p, q] = [at[i], at[j]]
        // A line ends before the star, as on a printed chart.
        const long = Math.hypot(q.x - p.x, q.y - p.y) || 1
        const [u, v] = [(q.x - p.x) / long, (q.y - p.y) / long]
        const a = plan.radius(t.a) + 4.5 * unit,
          b = plan.radius(t.b) + 4.5 * unit
        if (long < a + b + 2) continue
        lines.push(
          line(p.x + u * a, p.y + v * a, q.x - u * b, q.y - v * b, {
            stroke,
            'stroke-width': (0.7 + 1.2 * Math.sqrt(t.weight / top)) * Math.max(0.8, unit),
            'stroke-linecap': 'round',
            opacity: 0.62,
          }),
        )
      }
    })
    c.add(lines)
    groups.forEach((g, k) =>
      g.nodes.forEach((node, i) =>
        c.add(star(c, node, plan.figures[k].stars[i], plan, hue.get(node.domain)!)),
      ),
    )
    lone.forEach((node, i) => c.add(star(c, node, plan.lone[i], plan, hue.get(node.domain)!)))

    c.legends.push({
      type: 'items',
      items: c.atlas.domains.map((d) => ({ label: d.short, color: hue.get(d)!, shape: 'dot' as const })),
    })
    if (size) {
      const stars = [0.25, 0.625, 1].map((p) => 1.6 + 5.4 * p ** 1.3)
      c.legends.push({
        type: 'art',
        label: size.label,
        width: 46,
        height: 24,
        marks: [
          ...stars.map((r, i) => circle([4, 16, 34][i], 11.5, r, { fill: cream })),
          path(sparkle(34, 11.5, 11, 2.6), { fill: cream }),
        ],
      })
    }
    c.legends.push({
      type: 'art',
      label: 'Strength of a tie',
      width: 40,
      height: 24,
      marks: [
        line(0, 11.5, 16, 11.5, { stroke: cream, 'stroke-width': 0.8, opacity: 0.75 }),
        line(22, 11.5, 38, 11.5, {
          stroke: cream,
          'stroke-width': 2.2,
          'stroke-linecap': 'round',
          opacity: 0.75,
        }),
      ],
    })
    tell(c, groups, lone, ties)
  },
})

interface Name {
  lines: string[]
  size: number
  /** The strongest star gives its name to the constellation. */
  large: boolean
  /** The line below a large name. */
  about?: string
  width: number
  height: number
}

function skyPlan(
  c: Context,
  groups: readonly Group[],
  lone: readonly Node[],
  ties: readonly Tie[],
  size: Bound | undefined,
) {
  const { width, height } = c
  return c.keep(
    'sky ' +
      String(c.param('groups')) +
      (size?.id ?? '') +
      tieSets.map((k) => c.set(k)?.id ?? '').join(' '),
    () => {
      const stars = c.atlas.leaves.length
      // The space for one star. A cell needs some space for its border and its large name.
      const pitch = Math.sqrt((width * height) / (stars + groups.length * 1.5))
      const unit = clamp(pitch / 100, 0.55, 2)
      const radius = (x: Node) => (size ? 2.6 + 5.4 * (size.part(x) ?? 0) ** 1.3 : 5) * unit
      const bright = (x: Node) => (size?.part(x) ?? 0) > 0.95
      const reach = (x: Node) => (bright(x) ? radius(x) * rayLength : radius(x))
      const values = [...groups.map((g) => g.nodes.length + 1.6), ...lone.map(() => 1.1)]
      const where = new Map<Node, number>()
      groups.forEach((g, i) => g.nodes.forEach((x) => where.set(x, i)))
      const between = new Map<string, number>()
      for (const t of ties) {
        const [i, j] = [where.get(t.a), where.get(t.b)]
        if (i === undefined || j === undefined || i === j) continue
        const key = Math.min(i, j) + ' ' + Math.max(i, j)
        between.set(key, (between.get(key) ?? 0) + t.weight)
      }
      const start = placeGroups(
        values,
        (i, j) =>
          Math.min(
            3,
            (between.get(Math.min(i, j) + ' ' + Math.max(i, j)) ?? 0) / Math.sqrt(values[i] * values[j]),
          ),
        width / height,
      )
      const frame: Polygon = [
        [0, 0],
        [width, 0],
        [width, height],
        [0, height],
      ]
      const cells = divide(
        frame,
        values,
        'sky',
        start.map(([x, y]): Point => [x * width, y * height]),
      )

      const names = new Map<Node, Name>()
      // With little space, only the strongest stars of a group are sure of a name.
      const sure = new Set<Node>()
      const part = clamp((pitch / 84) ** 2, 0, 1)
      const text = clamp(12.5 * unit, 11, 19)
      groups.forEach((g) => {
        const shown = Math.max(1, Math.round(g.nodes.length * part))
        g.nodes.forEach((x, i) => {
          names.set(x, nameOf(c, x, text, pitch, !i, i ? undefined : madeOf(c, g)))
          if (i < shown) sure.add(x)
        })
      })
      lone.forEach((x) => {
        names.set(x, nameOf(c, x, text, pitch))
        if (part > 0.4) sure.add(x)
      })

      const spot = (x: Node) => ({
        radius: radius(x),
        reach: reach(x),
        weight: names.get(x)!.large ? 2.2 : 1,
        width: sure.has(x) ? names.get(x)!.width : 0,
        height: sure.has(x) ? names.get(x)!.height : 0,
      })
      const place = (k: number, nodes: readonly Node[], lines: Line[]) =>
        placeStars(cells[k], nodes.map(spot), lines, nodes[0].id, stars > 200 ? 45 : 200)
      const placed = groups.map((g, k) =>
        place(
          k,
          g.nodes,
          g.ties.map((t, i) => ({
            a: g.nodes.indexOf(t.a),
            b: g.nodes.indexOf(t.b),
            spare: i >= g.nodes.length - 1,
            length: clamp(1.45 - 0.75 * Math.sqrt(t.weight / g.ties[0].weight), 0.7, 1.4),
          })),
        ),
      )
      const single = lone.map((x, i) => place(groups.length + i, [x], []).stars[0])
      const seen = [
        ...groups.flatMap((g, k) => g.nodes.map((x, i): Seen => [x, placed[k].stars[i], reach(x)])),
        ...lone.map((x, i): Seen => [x, single[i], reach(x)]),
      ]
      const drawn = groups.flatMap((g, k) =>
        placed[k].lines.map((i) =>
          [g.ties[i].a, g.ties[i].b].map((x): Point => {
            const p = placed[k].stars[g.nodes.indexOf(x)]
            return [p.x, p.y]
          }),
        ),
      )
      keepClear(c, seen, names, radius)
      nameMore(c, seen, drawn, names, (x) => [
        nameOf(c, x, text, pitch * 0.6, true),
        nameOf(c, x, text, pitch),
      ])
      return { unit, radius, bright, names, cells, figures: placed, lone: single }
    },
  )
}

/** A star, its place, and the distance from its middle to its name. */
type Seen = readonly [node: Node, place: Placed, reach: number]

const inFrame = (c: Context, b: Box) =>
  b.x >= 0 && b.y >= 0 && b.x + b.width <= c.width && b.y + b.height <= c.height

/** A name that still touches another name or a star goes away. The large names come first. */
function keepClear(
  c: Context,
  all: readonly Seen[],
  names: ReadonlyMap<Node, Name>,
  radius: (x: Node) => number,
) {
  const kept: Box[] = []
  const large = (x: Node) => Number(!!names.get(x)?.large)
  for (const [node, p] of [...all].sort((a, b) => large(b[0]) - large(a[0]))) {
    const b = p.label
    if (!b) continue
    const covered = all.some(([x, q]) => {
      const r = radius(x)
      return q !== p && overlap(b, { x: q.x - r, y: q.y - r, width: 2 * r, height: 2 * r }, -1)
    })
    if (!inFrame(c, b) || (covered && !large(node)) || kept.some((k) => overlap(k, b))) p.label = undefined
    else kept.push(b)
  }
}

/**
 * A star without a name gets one when there is a clear place beside it. The large names come first.
 * A large name can become smaller: `less` gives its other forms. When this is not enough, it takes
 * the place of small names, and these look for another place.
 */
function nameMore(
  c: Context,
  all: readonly Seen[],
  lines: readonly Point[][],
  names: Map<Node, Name>,
  less: (x: Node) => Name[],
) {
  const large = (x: Node) => names.get(x)!.large
  const touches = (b: Box, own: Placed, some: (x: Node) => boolean) =>
    all.filter(([x, q]) => q !== own && q.label && some(x) && overlap(q.label, b, 6))
  const clear = (own: Placed, b: Box) =>
    inFrame(c, b) &&
    !lines.some(([u, v]) => crosses(b, u, v, 2)) &&
    // A name near a wrong star misleads.
    !all.some(([, q, r]) => q !== own && overlap(b, { x: q.x, y: q.y, width: 0, height: 0 }, r + 7))
  const place = ([node, p, reach]: Seen, forms: readonly Name[], some: (x: Node) => boolean) => {
    for (const name of forms) {
      const seat = seats(p.x, p.y, reach + 5, name.width, name.height).find(
        ({ label }) => clear(p, label) && !touches(label, p, some).length,
      )
      if (!seat) continue
      for (const [, q] of touches(seat.label, p, () => true)) q.label = undefined
      names.set(node, name)
      return Object.assign(p, seat)
    }
    return undefined
  }
  for (const s of all) {
    if (s[1].label || !large(s[0])) continue
    const forms = [names.get(s[0])!, ...less(s[0])]
    if (!place(s, forms, () => true)) place(s, forms, large)
  }
  for (const s of all) if (!s[1].label) place(s, [names.get(s[0])!], () => true)
}

function nameOf(c: Context, node: Node, text: number, pitch: number, large = false, about?: string): Name {
  const size = large ? text * 1.5 : text
  const weight = large ? 700 : 500
  const lines = c.text
    .wrap(node.short, size, Math.max(pitch * (large ? 1.9 : 1.15), 60), weight)
    .slice(0, 3)
  const small = Math.max(11, text * 0.92)
  return {
    lines,
    size,
    large,
    about,
    width: Math.max(
      ...lines.map((l) => c.text.width(l, size, weight)),
      about ? c.text.width(about, small, 500) : 0,
    ),
    height: lines.length * size * 1.04 + (about ? small * 1.2 : 0),
  }
}

/** A star with its name. The most important stars have four rays. */
function star(c: Context, node: Node, p: Placed, plan: ReturnType<typeof skyPlan>, fill: string): Mark {
  const r = plan.radius(node)
  const name = plan.names.get(node)
  const box = p.label
  const x =
    box && (p.anchor === 'start' ? box.x : p.anchor === 'end' ? box.x + box.width : box.x + box.width / 2)
  const small = name && Math.max(11, (name.size / 1.5) * 0.92)
  return c.cap(
    node,
    { x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r },
    {},
    plan.bright(node) && path(sparkle(p.x, p.y, r * rayLength, r * 0.42), { fill }),
    circle(p.x, p.y, r, { fill, 'data-mark': 1 }),
    name &&
      box && [
        c.lines(x!, box.y + name.size * 0.8, name.lines, name.size, name.size * 1.04, {
          'text-anchor': p.anchor,
          'font-weight': name.large ? 700 : 500,
          fill: cream,
        }),
        name.about &&
          c.label(x!, box.y + name.lines.length * name.size * 1.04 + small! * 0.86, name.about, small!, {
            'text-anchor': p.anchor,
            fill: dim,
          }),
      ],
  )
}

/** Four thin rays. */
function sparkle(x: number, y: number, long: number, thin: number) {
  const p = range(8).map((i): Point => {
    const r = i % 2 ? thin : long,
      a = (i * Math.PI) / 4
    return [x + r * Math.cos(a), y + r * Math.sin(a)]
  })
  return draw(p)
}

/** The sky behind the stars: the band of small stars, the net and the borders. It has no data. */
function drawSky(c: Context, plan: ReturnType<typeof skyPlan>) {
  const { width, height } = c
  const net = c.keep('net', (): Net => {
    const x = width * 0.56,
      y = -Math.max(height * 0.24, 160)
    const corners: Point[] = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ]
    const step = 24
    const from = -y - step,
      far = Math.max(...corners.map(([u, v]) => Math.hypot(u - x, v - y)))
    const angles = corners.map(([u, v]) => Math.atan2(v - y, u - x))
    const turn = Math.PI / 144
    const start = Math.floor(Math.min(...angles) / turn) * turn
    return {
      x,
      y,
      from,
      step,
      rings: Math.ceil((far - from) / step),
      start,
      turn,
      rays: Math.ceil((Math.max(...angles) - start) / turn),
    }
  })
  const ray = (j: number) => draw([netPoint(net, 0, j), netPoint(net, net.rings, j)], false)
  const ring = (i: number) => {
    const r = net.from + i * net.step
    const [a, b] = [netPoint(net, i, 0), netPoint(net, i, net.rays)]
    return 'M' + a.map(n).join(' ') + 'A' + n(r) + ' ' + n(r) + ' 0 0 1 ' + b.map(n).join(' ')
  }
  const offset = Math.round(net.start / net.turn)
  const rays = range(net.rays + 1).filter((j) => (j + offset) % 12 === 0)
  c.defs.push({
    tag: 'clipPath',
    attrs: { id: c.uid + '-sky' },
    children: [
      { tag: 'rect', attrs: { x: -12, y: -12, width: width + 24, height: height + 24 }, children: [] },
    ],
  })
  const { bands, dust, sparks } = c.keep('milky way ' + String(c.param('groups')), () =>
    milkyWay(width, height, plan),
  )
  const line = { fill: 'none', stroke: cream }
  // One ring has a fine scale, as the main circles on a chart have.
  const main = 5 * Math.round((net.rings * 0.62) / 5)
  const scale = range(net.rays * 2 + 1)
    .map((j) => {
      const p = netPoint(net, main, j / 2),
        q = netPoint(net, main + (j % 4 ? 0.2 : 0.36), j / 2)
      return 'M' + p.map(n).join(' ') + 'L' + q.map(n).join(' ')
    })
    .join('')
  c.add({
    tag: 'g',
    attrs: { 'clip-path': 'url(#' + c.uid + '-sky)' },
    children: [
      ...bands.map((d, i) =>
        path(d, { fill: i < 2 ? '#7E93DA' : night, 'fill-opacity': i < 2 ? 0.11 : 0.55 }),
      ),
      ...dust.map((d, i) =>
        path(d, {
          ...line,
          'stroke-linecap': 'round',
          'stroke-width': [1.1, 1.6, 2.3][i],
          opacity: [0.4, 0.5, 0.62][i],
        }),
      ),
      path(
        range(Math.floor(net.rings / 5) + 1)
          .map((i) => ring(i * 5))
          .join('') + rays.map((j) => ray(j)).join(''),
        {
          ...line,
          'stroke-width': 0.9,
          opacity: 0.24,
        },
      ),
      path(scale + ring(main + 0.36), { ...line, 'stroke-width': 0.8, opacity: 0.34 }),
      ...sparks.map(([x, y], i) =>
        circle(x, y, 1.6, {
          fill: cream,
          opacity: 0.8,
          ...alive('twinkle', { time: 3 + (i % 5), delay: i * 1.3 }),
        }),
      ),
    ],
  })
  const edges = c.keep('borders ' + String(c.param('groups')), () =>
    borders(net, ([x, y]) =>
      x < -14 || y < -14 || x > width + 14 || y > height + 14
        ? -1
        : plan.cells.findIndex((p) => holds(p, clamp(x, 0.5, width - 0.5), clamp(y, 0.5, height - 0.5))),
    )
      .map((p) => draw(p, false))
      .join(''),
  )
  if (edges)
    c.add(
      path(edges, {
        ...line,
        'stroke-width': 1.1,
        'stroke-dasharray': '5 4',
        'stroke-linejoin': 'round',
        opacity: 0.42,
      }),
    )
}

/** A convex polygon holds a point when the point is on the same side of all its borders. */
function holds(p: Polygon, x: number, y: number) {
  let sign = 0
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length]
    const s = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])
    if (Math.abs(s) < 1e-9) continue
    if (sign && s > 0 !== sign > 0) return false
    sign = s
  }
  return p.length > 2
}

/** A pale band across the sky, and many small stars, with more of them in the band. */
function milkyWay(width: number, height: number, plan: ReturnType<typeof skyPlan>) {
  const next = random('milky way')
  const move = flow('milky way', 26, 1.6)
  const slope = -0.42
  const middle = (x: number) => height * 0.62 + (x - width * 0.45) * slope
  const wide = Math.min(width, height) * 0.2
  // Two pale layers, and a dark cloud in the middle that divides the band.
  const xs = range(81).map((j) => -240 + (j / 80) * (width + 480))
  const layer = (thick: number, shift: number, from: number, to: number) => {
    const edge = (side: number) =>
      xs
        .filter((x) => x >= from && x <= to)
        .map((x) => {
          const t = clamp(Math.min(x - from, to - x) / (width * 0.16), 0, 1)
          const wave = 1 + 0.22 * Math.sin(x / 150 + shift) + 0.12 * Math.sin(x / 61 + shift * 3)
          return move([x, middle(x) + side * wide * thick * wave * Math.sqrt(t)])
        })
    return blob([...edge(-1), ...edge(1).reverse()])
  }
  const bands = [
    layer(1, 0, -300, width + 300),
    layer(0.56, 2, -300, width + 300),
    layer(0.17, 4, width * 0.34, width * 0.86),
  ]
  const free: Box[] = [...plan.figures.flatMap((f) => f.stars), ...plan.lone].flatMap((p) => [
    { x: p.x - 12, y: p.y - 12, width: 24, height: 24 },
    ...(p.label
      ? [{ x: p.label.x - 3, y: p.label.y - 2, width: p.label.width + 6, height: p.label.height + 4 }]
      : []),
  ])
  const clear = (x: number, y: number) =>
    !free.some((b) => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height)
  const total = Math.round((width * height) / 420)
  const dust = ['', '', '']
  const sparks: Point[] = []
  for (let i = 0; i < total; i++) {
    const x = next() * width
    const y = next() < 0.55 ? middle(x) + (next() + next() + next() - 1.5) * wide * 1.5 : next() * height
    const k = next()
    if (y < -8 || y > height + 8 || !clear(x, y)) continue
    if (k > 0.985 && sparks.length < 14) sparks.push([x, y])
    else dust[k < 0.74 ? 0 : k < 0.95 ? 1 : 2] += 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'h0'
  }
  return { bands, dust, sparks }
}

function tell(c: Context, groups: readonly Group[], lone: readonly Node[], ties: readonly Tie[]) {
  const strength = (all: readonly Tie[]) => sum(all.map((t) => t.weight))
  const names = (nodes: readonly Node[]) => list(nodes.map((x) => x.short))
  const wide = [...groups].sort((a, b) => b.domains - a.domains || b.nodes.length - a.nodes.length)[0]
  if (wide && wide.domains > 1)
    c.find(
      'One group of ' +
        count(wide.nodes.length, 'capability') +
        ' comes from ' +
        wide.domains +
        ' ' +
        c.top +
        's: ' +
        names(wide.nodes) +
        '.',
      wide.nodes,
    )
  const pure = groups.filter((g) => g.domains === 1)
  if (groups.length > 1)
    c.find(
      pure.length
        ? pure.length +
            ' of ' +
            count(groups.length, 'constellation') +
            (pure.length === 1 ? ' stays' : ' stay') +
            ' inside one ' +
            c.top +
            ': ' +
            list(pure.map((g) => g.nodes[0].short)) +
            '.'
        : 'All ' + groups.length + ' constellations cross the border of a ' + c.top + '.',
      pure.flatMap((g) => g.nodes),
    )
  const cross = ties.filter((t) => t.a.domain !== t.b.domain).sort((p, q) => q.weight - p.weight)
  if (cross.length)
    c.find(
      'Measured by strength, ' +
        Math.round((100 * strength(cross)) / strength(ties)) +
        '% of the ties cross the border between two ' +
        c.top +
        's. The strongest one joins ' +
        cross[0].a.short +
        ' and ' +
        cross[0].b.short +
        '.',
      [cross[0].a, cross[0].b],
    )
  if (lone.length)
    c.find(
      count(lone.length, 'capability') +
        (lone.length === 1 ? ' stands' : ' stand') +
        ' alone, with no tie to another one: ' +
        names(lone) +
        '.',
      lone,
    )
  c.description =
    'A chart of the sky. ' +
    c.atlas.leaves.length +
    ' capabilities make ' +
    count(groups.length, 'constellation') +
    '.'
}
