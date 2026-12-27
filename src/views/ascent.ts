import { levelOfAll } from '../model/count.js'
import type { Node } from '../model/types.js'
import { g, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { mix } from '../scene/color.js'
import { draw, rounded, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import type { Fitted } from '../scene/text.js'
import { alive } from './alive.js'
import { climb, ropeWay, routeWay, waitText } from './ascent-climb.js'
import type { Climb, Field, Stop, Tent } from './ascent-climb.js'
import { firs, mountain, shelf, snowField, snowOf } from './ascent-mountain.js'
import type { Snow } from './ascent-mountain.js'
import { climbersOf, gapOf, planFor, startOf, unknownGaps } from './ascent-parts.js'
import type { Climbers } from './ascent-parts.js'
import { isLarge } from './ascent-plan.js'
import type { Plan, Team } from './ascent-plan.js'
import { halo, panel } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context } from './view.js'

export const ascent = defineView({
  id: 'ascent',
  title: 'Ascent',
  question: 'What must we improve first?',
  family: 'change',
  limit: 130,
  guide:
    'Each tent is a capability below its target. It waits for its suppliers, so it stands above them. Start at the lowest camp. The red route is the longest chain. Select a tent to see its own.',
  aspect: 1.6,
  follows: 'capability',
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
    const { step, max, least, top } = startOf(data)
    const { home } = climbersOf(data)
    return [
      {
        key: 'gap',
        label: 'Smallest gap that counts',
        type: 'range',
        min: step,
        max,
        step,
        default: least,
      },
      {
        key: 'capability',
        label: 'Route through',
        type: 'capability',
        default: (home(top) ?? data.atlas.leaves[0]).id,
      },
    ]
  },
  draw(c) {
    const t = snowOf(c)
    const least = c.range('gap')
    const p = planFor(c, least)
    const climbers = climbersOf(c)
    const { home, hidden } = climbers
    // The top of the longest chain is the normal choice. Then the picture shows the full mountain.
    const normal = home(startOf(c).top)
    const wish = c.atlas.find(String(c.param('capability')))?.leaves[0]
    const end = p.route.at(-1)
    const other = wish && wish !== normal && wish !== (end && home(end)) ? wish : undefined
    // The visible capability can have more than one tent. The route goes through the one with the most links.
    const mine = other ? [...p.team.keys()].filter((x) => home(x) === other) : []
    const tied = (x: Node) => p.before.get(x)!.size + p.after.get(x)!.size
    const chosen = mine.length ? mine.reduce((a, b) => (tied(b) > tied(a) ? b : a)) : undefined
    const route = chosen ? p.through(chosen) : p.route
    const near = chosen && new Set(mine.flatMap((x) => [x, ...p.before.get(x)!, ...p.after.get(x)!]))
    const importance = c.maybe('importance')
    const side = c.width > 900 ? 62 : 50
    const ids = ['maturity', 'target', 'importance'].map((k) => c.maybe(k)?.id)
    // A large team is one step of the route, so its members on the route are not special.
    const alone = route.filter((l) => l === chosen || !isLarge(p.team.get(l)!))
    const q = c.keep([...ids, least, chosen?.id].join('|'), () =>
      climb(c, p, (l) => importance?.part(l) ?? 0.5, side, new Set(alone), route),
    )
    const fieldOf = (l: Node) => q.fields.find((f) => f.team === p.team.get(l))
    const { peak, marks, left, right } = mountain(c, q, t, side)
    c.add(marks.slice(0, 3))
    // The height is the number of the camp.
    const heights = p.camps.map((_, k) => {
      const rows = q.rows.filter((r) => r[0]?.camp === k + 1)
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
    const onRoute = new Set(alone)
    const stops: Stop[] = []
    for (const l of route) {
      const field = fieldOf(l)
      if (!field) stops.push({ tent: q.tents.get(l)! })
      else if (stops.at(-1)?.field !== field) stops.push({ field })
    }
    const steps = stops.slice(1).map((to, i) => [stops[i], to] as const)
    const isRoute = (a: Node, b: Node) => onRoute.has(a) && route.indexOf(b) === route.indexOf(a) + 1
    const isNear = (l: Node) => !near || near.has(l)
    const ropeOf = (from: Node, to: Node) => {
      const [low, high] = [fieldOf(from), fieldOf(to)]
      const a = q.tents.get(from)!,
        b = q.tents.get(to)!
      // One rope is enough between a tent and a field.
      if (low || high) return toField(low ?? a, high ?? b)
      return isRoute(from, to) ? '' : draw(ropeWay(a, b), false)
    }
    const ropes = (own: boolean) =>
      path(
        [
          ...new Set(
            p.ropes
              .filter((r) => (isNear(r.from) && isNear(r.to)) === own)
              .map((r) => ropeOf(r.from, r.to)),
          ),
        ].join(''),
        {
          fill: 'none',
          stroke: t.rope,
          'stroke-width': 1.5,
          'stroke-opacity': own ? 0.6 : 0.16,
          'stroke-linejoin': 'round',
        },
      )
    c.add(near && ropes(false), ropes(true))
    const inField = (row: number) => q.fields.some((f) => f.low <= row && row <= f.high)
    c.add(q.ledges.filter((l) => l.row > 0 && !inField(l.row)).flatMap((l) => shelf(l, q.deep[l.row], t)))
    c.add(q.fields.map((f) => snowField(f, q, t, c.theme.alert)))
    c.add(loops(c, p, q))
    // The route goes on from the last tent to the flag on the peak.
    const last = stops[stops.length - 1]
    const camp = last && (last.tent?.camp ?? last.field!.team.camp)
    const way = steps.map(([a, b]) => rounded(routeWay(q, a, b), 9))
    // Only a chain that ends in the highest camp reaches the peak.
    if (last && steps.length && camp === p.camps.length) {
      const row = last.tent?.row ?? last.field!.low - 1
      const above = q.fields.filter((f) => f.low > row).sort((a, b) => a.low - b.low)
      way.push(
        rounded(
          [
            ...(last.tent ? [[last.tent.x, last.tent.y - last.tent.height] as Point] : []),
            ...above.flatMap((f): Point[] => [
              [f.way!, f.bottom],
              [f.way!, f.top],
            ]),
            [peak[0], peak[1] + 2],
          ],
          9,
        ),
      )
    }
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
      flag(peak, t, Math.min(1, c.height / 760), chosen && normal),
    )
    // The start of the route and the chosen capability have a coloured name.
    const badge = (x: Tent) =>
      x.node === route[0] && steps.length ? t.route : x.node === chosen ? c.ink : undefined
    c.add(
      [...q.tents.values()].map((x) => {
        const cap = home(x.node)
        const attrs = { opacity: isNear(x.node) ? null : 0.32 }
        const marks = [
          x.drop > 0 &&
            line(x.x, x.y, x.x, x.y + x.drop + 2, {
              stroke: t.rope,
              'stroke-width': 1,
              'stroke-opacity': 0.5,
            }),
          tent(x, cap ? c.color(x.node) : c.empty, t),
          x.name && badge(x) && plate(x, x.name, badge(x)!),
          x.name &&
            c.lines(x.x, x.y + x.drop + 4 + x.name.size * 0.92, x.name.lines, x.name.size, x.name.leading, {
              'text-anchor': 'middle',
              'font-weight': onRoute.has(x.node) ? 700 : 600,
              fill: badge(x) ? c.on(badge(x)!) : null,
            }),
          x.name &&
            x.wait &&
            c.label(
              x.x,
              x.y + x.drop + x.name.size * 0.92 + x.name.leading * x.name.lines.length + (badge(x) ? 7 : 4),
              x.wait,
              x.name.size,
              {
                'text-anchor': 'middle',
                'font-weight': 600,
                fill: c.theme.dark ? mix(c.quiet, c.ink, 0.4) : c.quiet,
              },
            ),
        ]
        const box = { x: x.x - x.width / 2, y: x.y - x.height, width: x.width, height: x.height }
        return cap ? c.cap(cap, box, attrs, marks) : g(attrs, marks)
      }),
    )
    c.add(q.fields.map((f) => sign(c, f)))
    const open = unknownGaps(c)
    if (!p.camps.length)
      c.add(
        c.label(
          c.width / 2,
          q.base + 26,
          open.length ? 'No gap is known' : 'No capability has a gap to its target',
          15,
          {
            'text-anchor': 'middle',
            'font-weight': 700,
          },
        ),
      )
    else c.add(story(c, p, climbers, least, heights[heights.length - 1].y - 14, other, mine))
    const largest = [...q.fields].sort((a, b) => b.team.members.length - a.team.members.length)[0]
    c.add(first(c, p, climbers, chosen, right, largest))
    c.domainLegend()
    if (importance)
      c.legends.push({
        type: 'art',
        label: 'More important',
        width: 46,
        height: 24,
        marks: [14, 24].map((w, i) =>
          g(
            {},
            tent({ x: i ? 30 : 8, y: 20, width: w, height: w * 0.72 }, mix(c.quiet, c.ground, 0.25), t),
          ),
        ),
      })
    c.legends.push({
      type: 'items',
      items: [
        ...(steps.length
          ? [
              {
                label: 'Longest chain' + (chosen ? ' through ' + chosen.short : ''),
                color: t.route,
                shape: 'line' as const,
              },
            ]
          : []),
        ...(p.camps.flat().some((x) => x.members.length > 1)
          ? [{ label: 'Tied together: they need each other', color: c.theme.alert, shape: 'dash' as const }]
          : []),
      ],
    })
    if (p.camps.flat().some((x) => x.members.some((l) => !climbers.mine.has(l))))
      c.legends.push({
        type: 'art',
        label: 'Outside ' + c.atlas.name,
        width: 26,
        height: 24,
        marks: tent({ x: 13, y: 20, width: 22, height: 16 }, c.empty, t),
      })
    if (open.length)
      c.legends.push({
        type: 'items',
        items: [
          {
            label: 'Not on the mountain: gap not known (' + open.length + ')',
            color: c.quiet,
            shape: 'dash',
          },
        ],
      })
    if (hidden) partNotes(c, p, climbers)
    else
      for (const [node, team] of p.team) {
        if (!climbers.mine.has(node)) continue
        c.note(node, 'Camp', String(team.camp))
        c.note(node, 'Waits for', count(p.before.get(node)!.size, 'other'))
        c.note(node, 'Wait for it', count(p.after.get(node)!.size, 'other'))
      }
    report(c, p, climbers, least, open)
  },
})

/** The tents of a visible capability, for its tooltip. */
function partNotes(c: Context, p: Plan, { mine, home }: Climbers) {
  const all = new Map<Node, Node[]>()
  for (const x of mine) all.set(home(x)!, [...(all.get(home(x)!) ?? []), x])
  for (const [l, parts] of all) {
    const tents = parts.filter((x) => p.team.has(x))
    c.note(l, 'On the mountain', tents.length + ' of ' + count(parts.length, 'part'))
    if (tents.length)
      c.note(l, 'Its lowest camp', String(Math.min(...tents.map((x) => p.team.get(x)!.camp))))
  }
}

/** A rope from tent to tent for the capabilities that need each other. */
function loops(c: Context, p: Plan, q: Climb): Mark[] {
  return p.camps
    .flat()
    .filter((t) => t.members.length > 1 && !isLarge(t))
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

/** A rope between a tent and the snow of a large team, or between two large teams. */
function toField(a: Tent | Field, b: Tent | Field) {
  const inside = (f: Field, x: number, row: number) =>
    Math.max(f.ends[row][0] + 14, Math.min(f.ends[row][1] - 14, x))
  const from: Point =
    'team' in a
      ? [inside(a, 'team' in b ? b.ends[0][0] : b.x, a.ends.length - 1), a.top]
      : [a.x, a.y - a.height * 0.9]
  const to: Point = 'team' in b ? [inside(b, from[0], 0), b.bottom] : [b.x, b.y + 6]
  return draw([from, to], false)
}

/** What a large team is, on the rope round it. */
function sign(c: Context, f: Field): Mark {
  const size = c.width > 900 ? 13.5 : 11
  const text = f.team.members.length + ' climb together'
  const w = c.text.width(text, size, 700) + 18,
    h = size + 9
  const x = f.ends[f.ends.length - 1][0] + 16,
    y = f.top
  return g(
    {},
    rect(x, y - h / 2, w, h, { rx: h / 2, fill: c.theme.alert, stroke: c.ground, 'stroke-width': 2 }),
    c.label(x + w / 2, y + size * 0.36, text, size, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: c.on(c.theme.alert),
    }),
  )
}

/** The size of a gap. The difference between two values in per cent is a number of points. */
const sizeText = (c: Context, gap: number) => {
  const goal = c.measure('target')
  return goal.unit === '%' ? count(gap, 'point') : goal.text(gap)
}

/** How many capabilities are on the mountain. Smaller gaps are not on it, so the picture must say this. */
const gapText = (c: Context, tents: number, level: string, least: number) =>
  count(tents, 'capability') +
  level +
  (tents === 1 ? ' has' : ' have') +
  ' a gap of ' +
  sizeText(c, least) +
  ' or more'

const others = (value: number) => count(value, 'other capability', 'other capabilities')

/** What is on the mountain, and the facts of the capability that the reader has chosen. */
function story(
  c: Context,
  p: Plan,
  { mine, level }: Climbers,
  least: number,
  room: number,
  chosen: Node | undefined,
  /** The tents of the chosen capability. */
  tents: readonly Node[],
): Mark[] {
  const size = 13.5
  // On a slide the first camp is near the top. One long line is above the flag, but a second line is on the camp.
  const width = c.width > 900 ? 260 : c.smallest ? Math.max(230, c.width * 0.62) : 150
  const wrap = (list: readonly string[], weight = 500) =>
    list.flatMap((t) => c.text.wrap(t, size, width, weight))
  const about = wrap([gapText(c, [...p.team.keys()].filter((x) => mine.has(x)).length, level, least)], 600)
  const top = c.lines(0, 14, about, size, 17, { 'font-weight': 600, ...halo(c.ground, 3) })
  if (!chosen) return [top]
  const own = new Set(tents)
  /** How many others the tents of the capability wait for, or have behind them. */
  const around = (ways: ReadonlyMap<Node, ReadonlySet<Node>>) =>
    new Set(tents.flatMap((x) => [...ways.get(x)!].filter((y) => !own.has(y)))).size
  const before = tents.length ? around(p.before) : undefined,
    after = tents.length ? around(p.after) : undefined
  const long =
    before === undefined || after === undefined
      ? [
          (gapOf(c)(chosen)
            ? 'Its gap is smaller'
            : [c.measure('maturity'), c.measure('target')].some((m) => m.of(chosen) === undefined)
              ? 'Its gap is not known'
              : 'It has no gap') + ', so it is not on the mountain.',
        ]
      : [
          before ? 'It waits for ' + others(before) + '.' : 'It can start now.',
          after
            ? others(after) + (after === 1 ? ' waits' : ' wait') + ' for it.'
            : 'No other capability waits for it.',
        ]
  const short =
    before === undefined ? ['Not on the mountain'] : ['Waits for ' + before + ', ' + after + ' wait for it']
  // A low picture has space for the capability only.
  const first = 14 + about.length * 17 + 16
  const low = first + 20 + (wrap(long).length - 1) * 17 > room
  const y = low ? 16 : first
  return [
    ...(low ? [] : [top]),
    c.label(0, y, c.text.cut(chosen.short, 17, width, 700), 17, {
      'font-weight': 700,
      ...halo(c.ground, 3),
    }),
    c.lines(0, y + 20, low ? short : wrap(long), low ? 12.5 : size, 17, halo(c.ground, 3)),
  ]
}

/** How many of the others in a team need a capability directly, the most first. */
function neededIn(p: Plan, team: Team) {
  const inside = new Set(team.members)
  const count = new Map(team.members.map((l) => [l, 0]))
  for (const l of p.links)
    if (inside.has(l.from) && inside.has(l.to)) count.set(l.from, count.get(l.from)! + 1)
  return [...count].map(([node, value]) => ({ node, value })).sort((a, b) => b.value - a.value)
}

/**
 * The answer as a list: the capabilities in the first camp for which most others wait. When a large team
 * is on the mountain, a second list has the members that most others in the team need.
 */
function first(
  c: Context,
  p: Plan,
  { home }: Climbers,
  chosen: Node | undefined,
  right: (y: number) => number,
  field: Field | undefined,
): Mark[] {
  const width = 212,
    x = c.width - width,
    pitch = 23,
    y = 14
  const wait = (node: Node) => p.after.get(node)!.size
  const camp = p.camps[0]?.flatMap((t) => t.members) ?? []
  const order = new Map([...p.after.keys()].map((x, i) => [x, i]))
  const free = (y: number) => right(y) <= x - 24
  const all = camp
    .filter((node) => wait(node) > 0 && (!chosen || p.before.get(chosen)!.has(node)))
    .sort((a, b) => wait(b) - wait(a) || order.get(a)! - order.get(b)!)
  const rows = all.slice(0, field ? 5 : 9)
  while (rows.length && !free(y + 26 + rows.length * pitch + 30)) rows.pop()
  if (rows.length < Math.min(3, all.length, camp.length)) if (!chosen || !rows.length) return []
  const start = rows.map((node) => ({ node: home(node), name: node.short, value: waitText(p, node) }))
  const out = rows.length ? [panel(c, x, y, width, 'Start with these', start, pitch)] : []
  if (!field || chosen) return out
  const top = rows.length ? y + 26 + rows.length * pitch + 22 : y
  const inside = neededIn(p, field.team).slice(0, 5)
  while (inside.length && !free(top + 26 + inside.length * pitch + 30)) inside.pop()
  if (inside.length > 1)
    out.push(
      panel(
        c,
        x,
        top,
        width,
        'Then these in the team',
        inside.map(({ node, value }) => ({
          node: home(node),
          name: node.short,
          value: value + (value === 1 ? ' needs it' : ' need it'),
        })),
        pitch,
      ),
    )
  return out
}

function report(
  c: Context,
  p: Plan,
  { mine, home, hidden, level }: Climbers,
  least: number,
  /** The capabilities for which nobody knows the gap. */
  open: readonly Node[],
) {
  const all = [...p.team.keys()]
  const nodes = all.filter((x) => mine.has(x))
  /** The visible capabilities for a finding, each one once. */
  const seen = (list: readonly Node[]) => [...new Set(list.flatMap((x) => home(x) ?? []))]
  /** A capability without a value can have a gap too, and then others can wait for it. */
  const tellOpen = () => {
    if (open.length)
      c.find(
        `For ${open.length === mine.size ? 'each capability' : decimal(open.length) + ' of ' + (level ? 'the ' : '') + count(mine.size, 'capability')}${level}, the gap is not known, so ${open.length === 1 || open.length === mine.size ? 'it is' : 'they are'} not on the mountain.`,
        seen(open),
      )
  }
  /** Without all gaps, a tent can wait for a capability that is not on the mountain. */
  const now = (text: string) =>
    open.length ? 'With the known gaps, ' + text : text[0].toUpperCase() + text.slice(1)
  if (!nodes.length) {
    c.find(
      `No capability ${open.length ? 'has a known gap' : 'has a gap'} of ${sizeText(c, least)} or more to its target.`,
    )
    tellOpen()
    c.description = open.length
      ? 'A mountain without camps, because no gap to a target is known.'
      : 'A mountain without camps, because no capability has a gap to its target.'
    return
  }
  const nameOf = (x: Node) => {
    const own = home(x)
    return x.short + (!own ? ' outside ' + c.atlas.name : hidden && own !== x ? ' in ' + own.short : '')
  }
  const some = (value: number) => count(value, 'capability') + level
  const first = p.camps[0].flatMap((t) => t.members)
  const own = first.filter((x) => mine.has(x))
  const steps = p.camps.length
  if (steps > 1) {
    c.find(
      'The longest chain goes through ' +
        count(steps, 'camp') +
        (p.route.length <= 4
          ? ': ' +
            list(
              p.route.map((l) => l.short),
              4,
            )
          : ', from ' + p.route[0].short + ' to ' + p.route[p.route.length - 1].short) +
        '.',
      seen(p.route),
    )
    const key = first.reduce((x, y) => (p.after.get(y)!.size > p.after.get(x)!.size ? y : x))
    const keys = first.filter((x) => p.after.get(x)!.size === p.after.get(key)!.size)
    c.find(
      (first.length === 1
        ? now('only ' + nameOf(key) + ' can start now: ')
        : now(own.length ? some(own.length) : 'no capability in ' + c.atlas.name) +
          ' can start now. ' +
          (keys.length > 3
            ? 'For each of ' + keys.length + ' of them, '
            : list(keys.map(nameOf)) + (keys.length > 1 ? ' matter most: ' : ' matters most: '))) +
        others(p.after.get(key)!.size) +
        (p.after.get(key)!.size === 1 ? ' waits' : ' wait') +
        (keys.length > 3 ? '. That is the most.' : keys.length > 1 ? ' for each.' : ' for it.'),
      seen([key, ...first.filter((l) => l !== key)]),
    )
    outsideOf(c, p, nodes, mine)
    const importance = c.maybe('importance')
    if (importance) {
      const most = Math.max(...nodes.map((l) => importance.of(l) ?? -Infinity))
      const top = nodes.filter((l) => importance.of(l) === most)
      const free = top.filter((l) => p.team.get(l)!.camp === 1)
      if (top.length > 2 && free.length <= top.length / 2)
        c.find(
          top.length +
            ' capabilities on this mountain have the highest ' +
            (nodes.some((l) => importance.of(l) === undefined) ? 'known ' : '') +
            'importance. ' +
            (free.length > 1
              ? 'Only ' + free.length + ' of them can start now.'
              : free.length
                ? 'Only ' + free[0].short + ' can start now.'
                : 'None of them can start now.'),
          seen(top),
        )
    }
  } else
    c.find(
      nodes.length === 1
        ? 'Only ' +
            nameOf(nodes[0]) +
            (open.length ? ' has a known gap of ' : ' has a gap of ') +
            sizeText(c, least) +
            ' or more.'
        : (open.length
            ? 'No capability is known to wait for another one. '
            : 'No capability waits for another one. ') +
            now(
              (nodes.length === 2 && !level ? 'both' : 'all ' + nodes.length + level) + ' can start now.',
            ),
      seen(nodes),
    )
  tellOpen()
  const loop = p.camps
    .flat()
    .filter((t) => t.members.length > 1)
    .sort((a, b) => b.members.length - a.members.length)[0]
  if (loop) {
    c.find(
      loop.members.length +
        ' capabilities' +
        (level && levelOfAll(c.atlas, loop.members)) +
        ' need each other, so they must climb together: ' +
        list(loop.members.map((l) => l.short)) +
        '.',
      seen(loop.members),
    )
    const [{ node, value }] = neededIn(p, loop)
    if (isLarge(loop) && value > 2)
      c.find('In this team, ' + value + ' others need ' + node.short + ' directly.', seen([node]))
  }
  c.description =
    'A mountain with ' +
    count(steps, 'camp') +
    '. ' +
    nodes.length +
    (level ? ' of the ' : ' of ') +
    mine.size +
    ' capabilities' +
    level +
    (nodes.length === 1 ? ' has a ' : ' have a ') +
    (open.length ? 'known ' : '') +
    'gap ' +
    ([...mine].some((x) => !p.team.has(x) && gapOf(c)(x) > 0)
      ? 'of ' + sizeText(c, least) + ' or more '
      : '') +
    'to ' +
    (nodes.length === 1 ? 'its' : 'their') +
    ' target. Each one stands one camp above the ones that it needs.'
}

/** The capabilities outside the open part for which something in it waits. */
function outsideOf(c: Context, p: Plan, nodes: readonly Node[], mine: ReadonlySet<Node>) {
  const outside = [...p.team.keys()].filter((x) => !mine.has(x))
  if (!outside.length) return
  const wait = nodes.filter((x) => outside.some((y) => p.before.get(x)!.has(y)))
  c.find(
    count(wait.length, 'capability') +
      ' in ' +
      c.atlas.name +
      (wait.length === 1 ? ' waits' : ' wait') +
      ' for ' +
      count(outside.length, 'capability') +
      ' outside it: ' +
      list(outside.map((x) => x.short)) +
      '.',
    [...new Set(wait.map((x) => (c.atlas.find(x.id) ? x : c.atlas.visible(x.id)!)))],
  )
}

/** A coloured plate behind a name. */
const plate = (x: Tent, name: Fitted, fill: string): Mark =>
  rect(
    x.x - name.width / 2 - 6,
    x.y + x.drop + 3,
    name.width + 12,
    name.leading * name.lines.length + name.size * 0.18,
    { rx: 4, fill },
  )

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
function tent({ x, y, width: w, height: h }: Box, hue: string, t: Snow): Mark[] {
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

/** The flag on the peak. A click on it brings the longest chain back. */
function flag([x, y]: Point, t: Snow, s: number, back?: Node): Mark {
  return g(
    back ? { 'data-set': 'capability=' + back.id } : {},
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
