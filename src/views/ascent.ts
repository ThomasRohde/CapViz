import type { Node } from '../model/types.js'
import { g, line, n, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { mix } from '../scene/color.js'
import { draw, rounded, sum } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { nice } from '../model/atlas.js'
import { alive } from './alive.js'
import { climb, opensText, ropeWay, routeWay } from './ascent-climb.js'
import type { Climb, Tent } from './ascent-climb.js'
import { firs, mountain, shelf, snowOf } from './ascent-mountain.js'
import type { Snow } from './ascent-mountain.js'
import { plan } from './ascent-plan.js'
import type { Plan } from './ascent-plan.js'
import { halo, panel } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

/** The distance to the target. A capability at its target, or without a value, has none. */
const gapOf = (data: Data) => {
  const now = data.measure('maturity'),
    goal = data.measure('target')
  return (l: Node) => {
    const a = now.of(l),
      b = goal.of(l)
    return a === undefined || b === undefined ? 0 : Math.max(0, b - a)
  }
}

/** The camps for all capabilities with a gap of `least` or more. */
function planFor(data: Data, least: number): Plan {
  const { atlas } = data
  const ids = ['maturity', 'target', 'importance'].map((k) => data.maybe(k)?.id)
  return atlas.memo(['ascent', ...ids, least].join('|'), () => {
    const gap = gapOf(data)
    const importance = data.maybe('importance')
    const nodes = atlas.leaves.filter((l) => gap(l) > 0 && gap(l) >= least - 1e-9)
    return plan(nodes, data.links, (l) => gap(l) * (0.25 + (importance?.part(l) ?? 0.5)))
  })
}

/** The steps for the smallest gap: 0.5 on a scale from 1 to 5, and 5 on a scale to 100. */
const stepOf = (data: Data) => {
  const m = data.measure('maturity')
  return nice((m.high - m.low) / 10)
}

export const ascent = defineView({
  id: 'ascent',
  title: 'Ascent',
  question: 'What must we improve first?',
  family: 'change',
  limit: 130,
  guide:
    'Each tent is a capability below its target. It can only climb after its suppliers, so it stands one camp above them. Start at the lowest camp. The red route is the longest chain. A larger tent is more important.',
  aspect: 1.6,
  ground: (t) => (t.dark ? '#0F1D27' : t.name === 'print' ? '#FFFFFF' : '#E8F0F4'),
  channels: [
    {
      key: 'maturity',
      label: 'Maturity',
      kind: 'measure',
      roles: ['maturity'],
      hint: 'Add how good each capability is now, for example from 1 to 5.',
    },
    {
      key: 'target',
      label: 'Target',
      kind: 'measure',
      roles: ['target'],
      hint: 'Add how good each capability must be, on the same scale as the maturity.',
    },
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      hint: 'Add links from each capability to the ones that need it.',
    },
    {
      key: 'importance',
      label: 'Size of a tent',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add how important each capability is.',
    },
  ],
  params: (data) => {
    const step = stepOf(data)
    // Small gaps make long chains. The start is the smallest gap that gives a clear picture.
    const tries = [1, 2, 3, 4].map((k) => k * step)
    const most = Math.max(...data.atlas.leaves.map(gapOf(data)))
    const max = Math.max(step, Math.floor(most / step + 1e-9) * step)
    const clear = Math.min(
      max,
      tries.find((t) => planFor(data, t).camps.length <= 9) ?? tries[tries.length - 1],
    )
    return [
      {
        key: 'gap',
        label: 'Smallest gap that counts',
        type: 'range',
        min: step,
        max,
        step,
        default: clear,
      },
    ]
  },
  draw(c) {
    const t = snowOf(c)
    const least = c.range('gap')
    const p = planFor(c, least)
    const importance = c.maybe('importance')
    const side = c.width > 900 ? 62 : 50
    const ids = ['maturity', 'target', 'importance'].map((k) => c.maybe(k)?.id)
    const q = c.keep([...ids, least].join('|'), () => climb(c, p, (l) => importance?.part(l) ?? 0.5, side))
    const { peak, marks, left, right } = mountain(c, q, t, side)
    c.add(marks.slice(0, 3))
    // The height is the number of the camp.
    const heights = p.camps.map((_, k) => {
      const rows = q.rows.filter((r) => r[0].camp === k + 1)
      return { k, y: sum(rows.map((r) => r[0].y)) / rows.length - 8 }
    })
    c.add(
      heights.slice(1).map(({ y }) =>
        line(side - 6, y, left(y) + 6, y, {
          stroke: t.rope,
          'stroke-width': 1,
          'stroke-dasharray': '1 6',
          'stroke-linecap': 'round',
          'stroke-opacity': 0.6,
        }),
      ),
      marks.slice(3),
      firs(c, q.base, side, t),
      floor(c.width, c.height, q, t),
      heights.map(({ k, y }) =>
        c.label(0, y + 4, 'Camp ' + (k + 1), 13.5, { 'font-weight': 700, ...halo(c.ground, 3) }),
      ),
    )
    const onRoute = new Set(p.route)
    const steps = p.route.slice(1).map((to, i) => [q.tents.get(p.route[i])!, q.tents.get(to)!] as const)
    const isRoute = (a: Node, b: Node) =>
      p.route.indexOf(b) === p.route.indexOf(a) + 1 && onRoute.has(a) && onRoute.has(b)
    c.add(
      path(
        p.ropes
          .filter((r) => !isRoute(r.from, r.to))
          .map((r) => draw(ropeWay(q.tents.get(r.from)!, q.tents.get(r.to)!), false))
          .join(''),
        {
          fill: 'none',
          stroke: t.rope,
          'stroke-width': 1.5,
          'stroke-opacity': 0.6,
          'stroke-linejoin': 'round',
        },
      ),
    )
    c.add(q.ledges.filter((l) => l.row > 0).flatMap((l) => shelf(l, q.deep[l.row], t)))
    c.add(loops(c, p, q))
    // The route goes on from the last tent to the flag on the peak.
    const last = q.tents.get(p.route[p.route.length - 1])
    const way = steps.map(([a, b]) => rounded(routeWay(q, a, b), 9))
    if (last && steps.length)
      way.push(
        rounded(
          [
            [last.x, last.y - last.height],
            [peak[0], peak[1] + 2],
          ],
          4,
        ),
      )
    c.add(
      path(way.join(''), {
        fill: 'none',
        stroke: t.casing,
        'stroke-width': 7.5,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
      path(way.join(''), {
        fill: 'none',
        stroke: t.route,
        'stroke-width': 4,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
      flag(peak, t, Math.min(1, c.height / 760)),
    )
    c.add(
      [...q.tents.values()].map((x) =>
        c.cap(
          x.node,
          { x: x.x - x.width / 2, y: x.y - x.height, width: x.width, height: x.height },
          {},
          tent(x, c.color(x.node), t),
          x.name &&
            c.lines(x.x, x.y + 4 + x.name.size * 0.92, x.name.lines, x.name.size, x.name.leading, {
              'text-anchor': 'middle',
              'font-weight': onRoute.has(x.node) ? 700 : 600,
            }),
          x.name &&
            opensText(p, x) &&
            c.label(
              x.x,
              x.y + 4 + x.name.size * 0.92 + x.name.leading * x.name.lines.length,
              opensText(p, x),
              x.name.size,
              {
                'text-anchor': 'middle',
                'font-weight': 600,
                fill: c.theme.dark ? mix(c.quiet, c.ink, 0.4) : c.quiet,
              },
            ),
        ),
      ),
    )
    if (!p.camps.length)
      c.add(
        c.label(c.width / 2, q.base + 26, 'No capability has a gap to its target', 15, {
          'text-anchor': 'middle',
          'font-weight': 700,
        }),
      )
    else
      c.add(
        c.lines(
          0,
          14,
          c.text.wrap(gapText(c, p.team.size, least), 13.5, c.width > 900 ? 260 : 150, 600),
          13.5,
          17,
          { 'font-weight': 600, ...halo(c.ground, 3) },
        ),
      )
    c.add(chain(c, p, right))
    c.domainLegend()
    c.legends.push({
      type: 'items',
      items: [
        ...(steps.length ? [{ label: 'Longest chain', color: t.route, shape: 'line' as const }] : []),
        ...(p.camps.flat().some((x) => x.members.length > 1)
          ? [{ label: 'Tied together: they need each other', color: c.theme.alert, shape: 'dash' as const }]
          : []),
      ],
    })
    report(c, p, least)
  },
})

/** A rope from tent to tent for the capabilities that need each other. */
function loops(c: Context, p: Plan, q: Climb): Mark[] {
  return p.camps
    .flat()
    .filter((t) => t.members.length > 1)
    .flatMap((team) => {
      const tents = team.members.map((m) => q.tents.get(m)!).sort((a, b) => a.row - b.row || a.x - b.x)
      const tie = tents.slice(1).map((b, i) => {
        const a = tents[i]
        const [ax, ay, bx, by] = [a.x, a.y - a.height, b.x, b.y - b.height]
        const low = Math.max(ay, by) + Math.min(16, Math.abs(bx - ax) * 0.14)
        return 'M' + [ax, ay].map(n).join(' ') + 'Q' + [(ax + bx) / 2, low, bx, by].map(n).join(' ')
      })
      return [
        path(tie.join(''), {
          fill: 'none',
          stroke: c.ground,
          'stroke-width': 5,
          'stroke-linecap': 'round',
        }),
        path(tie.join(''), {
          fill: 'none',
          stroke: c.theme.alert,
          'stroke-width': 2.4,
          'stroke-dasharray': '6 3',
          'stroke-linecap': 'butt',
        }),
      ]
    })
}

/** How many capabilities are on the mountain. Smaller gaps are not on it, so the picture must say this. */
const gapText = (c: Context, tents: number, least: number) =>
  count(tents, 'capability') +
  (tents === 1 ? ' has' : ' have') +
  ' a gap of ' +
  c.measure('target').text(least) +
  ' or more'

/** The names of the longest chain in their order, where the sky has room for them. */
function chain(c: Context, p: Plan, right: (y: number) => number): Mark | undefined {
  const now = c.measure('maturity'),
    goal = c.measure('target')
  const width = 212,
    x = c.width - width,
    pitch = 23
  const y = 14
  if (p.route.length < 3 || right(y + 26 + p.route.length * pitch + 30) > x - 24) return undefined
  return panel(
    c,
    x,
    y,
    width,
    'The longest chain',
    p.route.map((node) => ({
      node,
      name: node.short,
      value: decimal(now.of(node)!) + ' to ' + decimal(goal.of(node)!),
    })),
    pitch,
  )
}

function report(c: Context, p: Plan, least: number) {
  const nodes = [...p.team.keys()]
  const { leaves } = c.atlas
  const goal = c.measure('target')
  if (!nodes.length) {
    c.find('No capability has a gap of ' + goal.text(least) + ' or more to its target.')
    c.description = 'A mountain without camps, because no capability has a gap to its target.'
    return
  }
  const first = p.camps[0].flatMap((t) => t.members)
  const steps = p.camps.length
  if (steps > 1) {
    const [from, to] = [p.route[0], p.route[p.route.length - 1]]
    c.find(
      'The longest chain has ' +
        count(steps, 'step') +
        (p.route.length <= 4
          ? ': ' +
            list(
              p.route.map((l) => l.short),
              4,
            )
          : '. It starts with ' + from.short + ' and ends with ' + to.short) +
        '.',
      p.route,
    )
    const key = first.reduce((x, y) => (p.opens.get(y)! > p.opens.get(x)! ? y : x))
    c.find(
      'Start with the ' +
        count(first.length, 'capability') +
        ' that ' +
        (first.length === 1 ? 'waits' : 'wait') +
        ' for nothing. ' +
        key.short +
        ' alone opens the way for ' +
        count(p.opens.get(key)!, 'other') +
        '.',
      [key, ...first.filter((l) => l !== key)],
    )
    const importance = c.maybe('importance')
    if (importance) {
      const most = Math.max(...nodes.map((l) => importance.of(l) ?? -Infinity))
      const top = nodes.filter((l) => importance.of(l) === most)
      const free = top.filter((l) => p.team.get(l)!.camp === 1)
      if (top.length > 2 && free.length <= top.length / 2)
        c.find(
          top.length +
            ' capabilities on this mountain have the highest importance. ' +
            (free.length > 1
              ? 'Only ' + free.length + ' of them can start now.'
              : free.length
                ? 'Only ' + free[0].short + ' can start now.'
                : 'None of them can start now.'),
          top,
        )
    }
  } else
    c.find(
      nodes.length === 1
        ? 'Only ' + nodes[0].short + ' has a gap of ' + goal.text(least) + ' or more.'
        : 'No capability waits for another one. All ' + nodes.length + ' can start now.',
      nodes,
    )
  const loop = p.camps
    .flat()
    .filter((t) => t.members.length > 1)
    .sort((a, b) => b.members.length - a.members.length)[0]
  if (loop)
    c.find(
      loop.members.length +
        ' capabilities need each other, so they must climb together: ' +
        list(loop.members.map((l) => l.short)) +
        '.',
      loop.members,
    )
  c.description =
    'A mountain with ' +
    count(steps, 'camp') +
    '. ' +
    nodes.length +
    ' of ' +
    leaves.length +
    ' capabilities have a gap to their target. Each one stands one camp above the ones that it needs.'
}

/** The valley where the first camp stands. */
function floor(width: number, height: number, q: Climb, t: Snow): Mark {
  const y = q.base
  return path(
    'M-90 ' +
      n(y - 4) +
      'Q' +
      [width * 0.25, y - 12, width * 0.5, y - 3].map(n).join(' ') +
      'T' +
      [width + 90, y - 6].map(n).join(' ') +
      'V' +
      (height + 220) +
      'H-90Z',
    { fill: t.floor },
  )
}

/** A tent: the full shape in the colour of the domain, a dark front and its door. */
function tent({ x, y, width: w, height: h }: Tent, hue: string, t: Snow): Mark[] {
  const p = (a: number, b: number): Point => [x + a * w, y - b * h]
  return [
    path(draw([p(-0.5, 0), p(-0.2, 1), p(0.3, 0.94), p(0.5, 0)]), { fill: hue, 'data-mark': 1 }),
    path(draw([p(-0.5, 0), p(-0.2, 1), p(0.08, 0)]), { fill: mix(hue, '#10222C', 0.3) }),
    path(draw([p(-0.3, 0), p(-0.2, 0.72), p(-0.09, 0)]), { fill: mix(hue, '#0A161D', 0.68) }),
    path(draw([p(-0.5, 0), p(-0.2, 1), p(0.3, 0.94)], false), {
      fill: 'none',
      stroke: mix(hue, t.shelf, 0.55),
      'stroke-width': 1.1,
      'stroke-linejoin': 'round',
    }),
  ]
}

function flag([x, y]: Point, t: Snow, s: number): Mark {
  return g(
    {},
    line(x, y + 3, x, y - 38 * s, { stroke: t.rope, 'stroke-width': 2.6, 'stroke-linecap': 'round' }),
    g(
      alive('sway', { time: 3, by: 2 }),
      path(
        'M' +
          n(x + 1) +
          ' ' +
          n(y - 38 * s) +
          'q' +
          [9 * s, -5 * s, 17 * s, 0].map(n).join(' ') +
          't' +
          [17 * s, 0].map(n).join(' ') +
          'v' +
          n(17 * s) +
          'q' +
          [-9 * s, 5 * s, -17 * s, 0].map(n).join(' ') +
          't' +
          [-17 * s, 0].map(n).join(' ') +
          'Z',
        { fill: t.route },
      ),
    ),
  )
}
