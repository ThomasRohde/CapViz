import { levelEnd } from '../model/count.js'
import type { Item, Node } from '../model/types.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { blob, clamp, draw, flow, overlap, random, range, sum } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import { legible, mix } from '../scene/color.js'
import { divide } from '../scene/voronoi.js'
import { alive } from './alive.js'
import { groupsOf, named, tieSets, tiesOf } from './constellations-ties.js'
import type { Tie } from './constellations-ties.js'
import { borders, crosses, netPoint, placeGroups, placeStars, seats } from './constellations-sky.js'
import type { Line, Net, Placed } from './constellations-sky.js'
import { halo } from './parts.js'
import { count, defineView, list } from './view.js'
import type { Bound, Context, Data } from './view.js'

const night = '#111C44'
const cream = '#F6EEDB'
/** The names of the stars. The names of the constellations are larger, and cream. */
const pale = '#CFDAF6'
const dim = mix(pale, night, 0.26)

/** The rays of an important star, as a number of times its radius. */
const rayLength = 2.1
/** The room between the star that names a constellation and its ring. */
const ringGap = 3.6

/** Capabilities that belong together, with the strongest first. */
interface Cluster {
  nodes: Node[]
  domains: number
  /** The strength of its ties between two domains. */
  cross: number
}
/** A constellation in the sky: a cluster with the ties that become lines. */
interface Group extends Cluster {
  ties: Tie[]
  /** The journey, product, programme or system that suits the group best, and how many use it. */
  bond?: { item: Item; count: number }
}

/** The item that has the most to do with a group: most of its capabilities, and few others. */
function bondOf(nodes: readonly Node[], items: readonly Item[]) {
  const inside = new Set(nodes)
  let best: Group['bond'],
    most = 0.5
  for (const item of items) {
    const all = named(item)
    const count = all.filter((x) => inside.has(x)).length
    const fit = (2 * count) / (all.length + nodes.length)
    if (count > 2 && fit > most) {
      most = fit
      best = { item, count }
    }
  }
  return best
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
    const all = groupsOf(atlas.leaves.length, ties, ...sizes[size])
    const where = new Map(all.flatMap((ids, k) => ids.map((i) => [i, k] as const)))
    const force = new Map<Node, number>()
    const cross = all.map(() => 0)
    for (const t of ties) {
      const k = where.get(t.a.index)!
      if (k !== where.get(t.b.index)) continue
      for (const x of [t.a, t.b]) force.set(x, (force.get(x) ?? 0) + t.weight)
      if (t.a.domain !== t.b.domain) cross[k] += t.weight
    }
    const clusters: Cluster[] = []
    const lone: Node[] = []
    all.forEach((ids, k) => {
      const nodes = ids.map((i) => atlas.leaves[i])
      if (nodes.length === 1) lone.push(nodes[0])
      else
        clusters.push({
          nodes: nodes.sort((a, b) => (force.get(b) ?? 0) - (force.get(a) ?? 0) || a.index - b.index),
          domains: new Set(nodes.map((x) => x.domain)).size,
          cross: cross[k],
        })
    })
    return { ties, clusters, lone }
  })
}

/** The clusters that become constellations in the sky, and the others, which stand in the index below it. */
interface Chosen {
  shown: Cluster[]
  rest: Cluster[]
  lone: Node[]
  /** The height of the sky. */
  height: number
  index?: Index
}

/** The least space for one star with a name, as the side of a square. */
const roomy = 78
const tightest = 56

/**
 * A sky for some hundred capabilities is full of small stars without names. Then only the constellations
 * with the strongest ties between domains are in the sky, because they answer the question. An index has
 * all others.
 */
function choose(c: Context, { clusters, lone }: ReturnType<typeof readSky>): Chosen {
  const { width, height } = c
  const space = (all: readonly Cluster[]) => sum(all.map((g) => g.nodes.length + 1.5))
  const stars = c.atlas.leaves.length
  if (
    stars < 130 ||
    (width * height) / (space(clusters) + lone.length) > tightest ** 2 ||
    clusters.length < 3
  )
    return { shown: clusters, rest: [], lone, height }
  const order = [...clusters].sort((a, b) => b.cross - a.cross || b.nodes.length - a.nodes.length)
  /** The strongest ones that have room in a sky of this height. */
  const pick = (tall: number) => {
    const shown = new Set<Cluster>()
    let free = (width * tall) / roomy ** 2
    for (const g of order) {
      const need = space([g])
      if (shown.size && need > free) break
      shown.add(g)
      free -= need
    }
    return shown
  }
  // The index gets the space that it needs, up to a part of the picture.
  let index = indexOf(c, [], lone, height * 0.3)
  let shown = pick(height - index.height)
  for (let i = 0; i < 2; i++) {
    index = indexOf(
      c,
      order.filter((g) => !shown.has(g)),
      lone,
      height * 0.3,
    )
    shown = pick(height - index.height)
  }
  const rest = order.filter((g) => !shown.has(g))
  index = indexOf(c, rest, lone, height * 0.3)
  return {
    shown: clusters.filter((g) => shown.has(g)),
    rest,
    lone: [],
    height: height - index.height,
    index,
  }
}

/** What one constellation is made of, and what its capabilities share, in a few words. */
const madeOf = (c: Context, g: Group) => [
  g.domains === 1
    ? count(g.nodes.length, 'capability') + ', all from ' + g.nodes[0].domain.short
    : count(g.nodes.length, 'capability') + ' from ' + count(g.domains, c.top),
  ...(g.bond
    ? [
        (g.bond.count < g.nodes.length ? g.bond.count + ' of them' : 'All of them') +
          ' share ' +
          g.bond.item.name,
      ]
    : []),
]

export const constellations = defineView({
  id: 'constellations',
  title: 'Constellations',
  question: 'Which capabilities belong together, whatever the organisation chart says?',
  family: 'overview',
  inner: true,
  limit: 130,
  most: 700,
  guide:
    'Each star is a capability, coloured by domain. Lines join capabilities that need each other or share journeys, products, programmes or systems. The star in a ring has the strongest ties and names its constellation. The bar shows the domains.',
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
    const sky = readSky(c, String(c.param('groups')))
    const size = c.maybe('size')
    const plan = skyPlan(c, sky, size)
    const { unit, groups, chosen } = plan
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
      g.nodes.forEach((node, i) => c.add(star(c, node, plan.figures[k].stars[i], plan, hue))),
    )
    chosen.lone.forEach((node, i) => c.add(star(c, node, plan.lone[i], plan, hue)))
    if (chosen.index) c.add(drawIndex(c, chosen.index, chosen.height, hue))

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
      const none = c.noValue(size.of)
      if (none.length)
        c.legends.push({
          type: 'items',
          items: [{ label: none[0].label, color: cream, shape: 'ring' }],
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
    for (const g of sky.clusters) for (const x of g.nodes) c.note(x, 'Constellation', g.nodes[0].short)
    for (const { nodes, bond } of groups)
      for (const x of nodes)
        if (bond?.item.nodes.includes(x)) c.note(x, 'Shares with this group', bond.item.name)
    for (const x of sky.lone) c.note(x, 'Constellation', 'none')
    tell(c, sky.clusters, sky.lone, sky.ties)
  },
})

interface Name {
  lines: string[]
  size: number
  /** The strongest star gives its name to the constellation. */
  large: boolean
  /** The domains of all capabilities in the constellation, for the bar below a large name. */
  bar?: Node[]
  /** The lines below the bar. */
  about: string[]
  width: number
  height: number
}

function skyPlan(c: Context, sky: ReturnType<typeof readSky>, size: Bound | undefined) {
  return c.keep(
    'sky ' +
      String(c.param('groups')) +
      (size?.id ?? '') +
      tieSets.map((k) => c.set(k)?.id ?? '').join(' '),
    () => {
      const chosen = choose(c, sky)
      const { ties } = sky
      const { lone, height } = chosen
      const { width } = c
      const items = tieSets.flatMap((k) => c.set(k)?.items ?? [])
      const groups = chosen.shown.map(
        (g): Group => ({ ...g, ties: figure(g.nodes, ties), bond: bondOf(g.nodes, items) }),
      )
      const stars = sum(groups.map((g) => g.nodes.length)) + lone.length
      // The space for one star. A cell needs some space for its border and its large name.
      const pitch = Math.sqrt((width * height) / (stars + groups.length * 1.5))
      const unit = clamp(pitch / 100, 0.55, 2)
      const radius = (x: Node) => (size ? 2.6 + 5.4 * (size.part(x) ?? 0.45) ** 1.3 : 5) * unit
      const bright = (x: Node) => (size?.part(x) ?? 0) > 0.95
      /** Nobody knows the size of this star. It has a ring, and not the form of a small one. */
      const open = (x: Node) => !!size && size.of(x) === undefined
      const first = new Set(groups.map((g) => g.nodes[0]))
      /** The size of a star with its ring, and with its rays. */
      const edge = (x: Node) => radius(x) + (first.has(x) ? (ringGap + 1) * unit : 0)
      const reach = (x: Node) => Math.max(edge(x), bright(x) ? radius(x) * rayLength : 0)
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
      const text = Math.max(clamp(12.5 * unit, 11, 19), c.text.floor)
      // With little space, the bar must be sufficient.
      const about = pitch > 70 ? 2 : 0
      groups.forEach((g) => {
        const shown = Math.max(1, Math.round(g.nodes.length * part))
        g.nodes.forEach((x, i) => {
          names.set(x, nameOf(c, x, text, pitch, i ? undefined : g, about))
          if (i < shown) sure.add(x)
        })
      })
      lone.forEach((x) => {
        names.set(x, nameOf(c, x, text, pitch))
        if (part > 0.4) sure.add(x)
      })

      const spot = (x: Node) => ({
        radius: edge(x),
        reach: reach(x),
        weight: names.get(x)!.large ? 2.2 : 1,
        width: sure.has(x) ? names.get(x)!.width : 0,
        height: sure.has(x) ? names.get(x)!.height : 0,
      })
      const place = (k: number, nodes: readonly Node[], lines: Line[]) =>
        placeStars(cells[k], nodes.map(spot), lines, nodes[0].id, stars > 200 ? 45 : 180)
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
      const group = (x: Node) => groups[where.get(x)!]
      const area = { width, height }
      keepClear(area, seen, names, radius)
      nameMore(area, seen, drawn, names, edge, (x) =>
        names.get(x)!.large
          ? [
              ...[1, 0].map((lines) => nameOf(c, x, text, pitch, group(x), Math.min(about, lines))),
              nameOf(c, x, text, pitch * 0.6, group(x), 0),
              nameOf(c, x, text, pitch),
            ]
          : [nameOf(c, x, text, pitch * 0.5)],
      )
      return { unit, radius, bright, open, names, cells, chosen, groups, figures: placed, lone: single }
    },
  )
}

/** A star, its place, and the distance from its middle to its name. */
type Seen = readonly [node: Node, place: Placed, reach: number]

/** The space for the sky. */
type Area = Pick<Box, 'width' | 'height'>
const inFrame = (area: Area, b: Box) =>
  b.x >= 0 && b.y >= 0 && b.x + b.width <= area.width && b.y + b.height <= area.height

/** A name that still touches another name or a star goes away. The large names come first. */
function keepClear(
  area: Area,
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
    if (!inFrame(area, b) || (covered && !large(node)) || kept.some((k) => overlap(k, b)))
      p.label = undefined
    else kept.push(b)
  }
}

/**
 * A star without a name gets one when there is a clear place beside it. The large names come first.
 * A name can become smaller: `less` gives its other forms. When this is not enough, it takes
 * the place of small names, and these look for another place.
 */
function nameMore(
  area: Area,
  all: readonly Seen[],
  lines: readonly Point[][],
  names: Map<Node, Name>,
  edge: (x: Node) => number,
  less: (x: Node) => Name[],
) {
  const large = (x: Node) => names.get(x)!.large
  const touches = (b: Box, own: Placed, some: (x: Node) => boolean) =>
    all.filter(([x, q]) => q !== own && q.label && some(x) && overlap(q.label, b, 6))
  const clear = (own: Placed, b: Box) =>
    inFrame(area, b) &&
    !lines.some(([u, v]) => crosses(b, u, v, 2)) &&
    // A name near a wrong star misleads.
    !all.some(([, q, r]) => q !== own && overlap(b, { x: q.x, y: q.y, width: 0, height: 0 }, r + 7))
  const place = ([node, p, reach]: Seen, forms: readonly Name[], some: (x: Node) => boolean) => {
    for (const name of forms) {
      const seat = seats(p.x, p.y, edge(node), reach, name).find(
        ({ label }) => clear(p, label) && !touches(label, p, some).length,
      )
      if (!seat) continue
      for (const [, q] of touches(seat.label, p, () => true)) q.label = undefined
      names.set(node, name)
      return Object.assign(p, seat)
    }
    return undefined
  }
  // A line through a name: another side of the star can be free.
  for (const s of all) {
    const old = { ...s[1] }
    if (!old.label || !lines.some(([u, v]) => crosses(old.label!, u, v, 0))) continue
    s[1].label = undefined
    if (!place(s, [names.get(s[0])!, ...(large(s[0]) ? [] : less(s[0]))], () => true))
      Object.assign(s[1], old, { struck: true })
  }
  for (const s of all) {
    if (s[1].label || !large(s[0])) continue
    const forms = [names.get(s[0])!, ...less(s[0])]
    if (!place(s, forms, () => true)) place(s, forms, large)
  }
  for (const s of all)
    if (!s[1].label) place(s, [names.get(s[0])!, ...(large(s[0]) ? [] : less(s[0]))], () => true)
}

/** The bar below the name of a constellation: the room above it, its height and one capability. */
const barOf = (text: number) => ({ gap: text * 0.3, height: text * 0.38, step: text * 0.64 })

/** The name of a star, or the name of the constellation `g` at its strongest star. */
function nameOf(c: Context, node: Node, text: number, pitch: number, g?: Group, most = 0): Name {
  const size = g ? text * 1.55 : text
  const weight = g ? 700 : 500
  const lines = c.text.wrap(node.short, size, Math.max(pitch * (g ? 1.9 : 1.15), 60), weight).slice(0, 3)
  const small = Math.max(11, text * 0.92)
  const about = g ? madeOf(c, g).slice(0, most) : []
  const bar = g && [...g.nodes].sort((a, b) => a.index - b.index).map((x) => x.domain)
  const { gap, height, step } = barOf(text)
  return {
    lines,
    size,
    large: !!g,
    bar,
    about,
    width: Math.max(
      ...lines.map((l) => c.text.width(l, size, weight)),
      ...about.map((l) => c.text.width(l, small, 500)),
      bar ? bar.length * step - 1 : 0,
    ),
    height:
      lines.length * size * 1.04 +
      (bar ? gap + height : 0) +
      (about.length ? text * 0.2 : 0) +
      about.length * small * 1.2,
  }
}

/** A star with its name. The most important stars have four rays. */
function star(
  c: Context,
  node: Node,
  p: Placed,
  plan: ReturnType<typeof skyPlan>,
  hue: ReadonlyMap<Node, string>,
): Mark {
  const r = plan.radius(node)
  const fill = hue.get(node.domain)!
  const name = plan.names.get(node)
  return c.cap(
    node,
    { x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r },
    {},
    plan.bright(node) && path(sparkle(p.x, p.y, r * rayLength, r * 0.42), { fill }),
    circle(p.x, p.y, r, {
      fill: plan.open(node) ? c.ground : fill,
      stroke: plan.open(node) ? fill : null,
      'stroke-width': plan.open(node) ? 1.4 * plan.unit : null,
      'data-mark': 1,
    }),
    name?.large &&
      circle(p.x, p.y, r + ringGap * plan.unit, {
        fill: 'none',
        stroke: cream,
        'stroke-width': 1.3 * plan.unit,
      }),
    name && p.label && nameMarks(c, name, p.label, p, hue),
  )
}

/** The name of a star. A constellation also has a bar with one part for each of its capabilities. */
function nameMarks(
  c: Context,
  name: Name,
  box: Box,
  { anchor, struck }: Placed,
  hue: ReadonlyMap<Node, string>,
): (Mark | Mark[])[] {
  const at = (width: number) =>
    anchor === 'start'
      ? box.x
      : anchor === 'end'
        ? box.x + box.width - width
        : box.x + (box.width - width) / 2
  const x = anchor === 'start' ? box.x : anchor === 'end' ? box.x + box.width : box.x + box.width / 2
  const text = name.large ? name.size / 1.55 : name.size
  const small = Math.max(11, text * 0.92)
  const { gap, height, step } = barOf(text)
  const below = box.y + name.lines.length * name.size * 1.04
  const bar = name.bar ?? []
  const left = at(bar.length * step - 1)
  return [
    c.lines(x, box.y + name.size * 0.8, name.lines, name.size, name.size * 1.04, {
      'text-anchor': anchor,
      'font-weight': name.large ? 700 : 500,
      fill: name.large ? cream : pale,
      ...(struck ? halo(night, 4) : {}),
    }),
    bar.map((d, i) => rect(left + i * step, below + gap, step - 1, height, { fill: hue.get(d) })),
    name.about.length
      ? [
          c.lines(x, below + gap + height + text * 0.2 + small * 1.02, name.about, small, small * 1.2, {
            'text-anchor': anchor,
            fill: dim,
          }),
        ]
      : [],
  ]
}

/** The constellations that are not in the sky: a name, and one small square for each capability. */
interface Index {
  title: string
  about: string
  entries: { name: string; star?: string; nodes: readonly Node[]; x: number; y: number; step: number }[]
  size: number
  /** The height of the squares, and of the full index. */
  square: number
  height: number
}

function indexOf(c: Context, rest: readonly Cluster[], lone: readonly Node[], most: number): Index {
  const size = Math.max(11, c.text.floor, clamp(c.width / 100, 11, 13))
  const all = [
    ...rest.map((g) => ({ name: g.nodes[0].short, star: g.nodes[0].id, nodes: g.nodes })),
    ...(lone.length ? [{ name: 'In no constellation', star: undefined, nodes: lone }] : []),
  ]
  const wide = Math.max(90, ...all.map((e) => c.text.width(e.name, size, 600)))
  const gap = 18
  const cols = clamp(Math.floor((c.width + gap) / (wide + gap)), 1, 9)
  const col = (c.width + gap) / cols
  const square = size * 0.52
  const pitch = size * 2.45
  const top = size * 3.1
  // At the lower edge, a line of text can say how many there are, so it is honest when some are not here.
  const rows = clamp(Math.ceil(all.length / cols), 1, Math.max(1, Math.floor((most - top) / pitch)))
  const shown = all.slice(0, rows * cols)
  const left = rest.length - Math.min(rest.length, shown.length)
  return {
    title: left
      ? shown.length + ' of ' + count(rest.length, 'more constellation')
      : count(rest.length, 'more constellation'),
    about:
      'Each square is a capability. The sky shows the constellations with the strongest ties between ' +
      c.top +
      's.',
    entries: shown.map((e, i) => ({
      name: c.text.cut(e.name, size, col - gap, 600),
      star: e.star,
      nodes: [...e.nodes].sort((a, b) => a.index - b.index),
      x: (i % cols) * col,
      y: top + Math.floor(i / cols) * pitch,
      step: Math.min(size * 0.72, (col - gap) / e.nodes.length),
    })),
    size,
    square,
    height: Math.ceil(top + rows * pitch),
  }
}

function drawIndex(c: Context, index: Index, top: number, hue: ReadonlyMap<Node, string>): Mark[] {
  const { size, square } = index
  const head = size * 1.25
  const base = top + size * 1.75
  const next = c.text.width(index.title, head, 700) + size
  return [
    line(0, top, c.width, top, { stroke: cream, opacity: 0.42 }),
    c.label(0, base, index.title, head, { 'font-weight': 700, fill: cream }),
    c.label(next, base, c.text.cut(index.about, size, c.width - next), size, { fill: dim }),
    ...index.entries.flatMap(({ name, star, nodes, x, y, step }) => [
      g(
        { 'data-cap': star },
        c.label(x, top + y + size * 0.8, name, size, { 'font-weight': 600, fill: pale }),
      ),
      ...nodes.map((node, i) => {
        const box = { x: x + i * step, y: top + y + size * 1.12, width: step * 0.84, height: square }
        return c.cap(
          node,
          box,
          {},
          rect(box.x, box.y, box.width, box.height, { fill: hue.get(node.domain)! }),
        )
      }),
    ]),
  ]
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
  const { width } = c
  const { height, index } = plan.chosen
  const which = String(c.param('groups')) + ' ' + height
  const net = c.keep('net ' + height, (): Net => {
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
      {
        tag: 'rect',
        attrs: { x: -12, y: -12, width: width + 24, height: height + (index ? 12 : 24) },
        children: [],
      },
    ],
  })
  const { bands, dust, sparks } = c.keep('milky way ' + which, () => milkyWay(width, height, plan))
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
  const edges = c.keep('borders ' + which, () =>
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
        ...(index ? { 'clip-path': 'url(#' + c.uid + '-sky)' } : {}),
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

function tell(c: Context, groups: readonly Cluster[], lone: readonly Node[], ties: readonly Tie[]) {
  const strength = (all: readonly Tie[]) => sum(all.map((t) => t.weight))
  const names = (nodes: readonly Node[]) => list(nodes.map((x) => x.short))
  const wide = [...groups].sort((a, b) => b.domains - a.domains || b.nodes.length - a.nodes.length)[0]
  if (wide && wide.domains > 1)
    c.find(
      'One group of ' +
        count(wide.nodes.length, 'capability') +
        levelEnd(c.atlas) +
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
        : (groups.length === 2 ? 'Both' : 'All ' + groups.length) +
            ' constellations cross the border of a ' +
            c.top +
            '.',
      pure.flatMap((g) => g.nodes),
    )
  // A tie between two parts of one visible capability is not in the picture, and not in this number.
  const between = levelEnd(c.atlas) && ' between capabilities' + levelEnd(c.atlas)
  const cross = ties.filter((t) => t.a.domain !== t.b.domain).sort((p, q) => q.weight - p.weight)
  if (cross.length)
    c.find(
      (cross.length === ties.length
        ? 'Each tie' + between + ' crosses'
        : Math.round((100 * strength(cross)) / strength(ties)) +
          '% of all ties' +
          between +
          ', by strength, cross') +
        ' the border between two ' +
        c.top +
        's. ' +
        // Many ties can be equally strong, and then no single one is the strongest.
        (cross[1]?.weight === cross[0].weight
          ? 'One of the strongest joins '
          : 'The strongest one joins ') +
        cross[0].a.short +
        ' and ' +
        cross[0].b.short +
        '.',
      [cross[0].a, cross[0].b],
    )
  // A star can also stand alone because its ties go to many groups. That is not in this sentence.
  const tied = new Set(ties.flatMap((t) => [t.a, t.b]))
  const free = lone.filter((x) => !tied.has(x))
  if (free.length)
    c.find(
      count(free.length, 'capability') +
        levelEnd(c.atlas) +
        (free.length === 1 ? ' stands' : ' stand') +
        ' alone, with no tie to another one: ' +
        names(free) +
        '.',
      free,
    )
  c.description =
    'A chart of the sky. ' +
    c.atlas.leaves.length +
    ' capabilities' +
    levelEnd(c.atlas) +
    ' make ' +
    count(groups.length, 'constellation') +
    '.'
}
