import type { Item, Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { circle, g, rect } from '../scene/node.js'
import { clamp } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { amber, cream, display, night } from './pinball-parts.js'
import { kindOf, playfield } from './pinball-play.js'
import { fieldOf, follow, joined, teamsBy, tiesOf } from './pinball-table.js'
import type { Run, Team, Tie } from './pinball-table.js'
import { count, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

const journeys = (data: Data): Item[] => data.set('journeys')?.items.filter((i) => i.nodes.length) ?? []

/** Each journey with its visits, for the domains or for the units. */
function runs(data: Data, byUnit: boolean, color: (node: Node) => string, member: (i: Item) => string) {
  const domains = data.atlas.domains.map(
    (d): Team => ({ id: d.id, name: d.short, color: color(d), node: d, leaves: d.leaves }),
  )
  const { all, of } = teamsBy(domains, byUnit ? data.set('units') : undefined, member)
  return { teams: all, runs: journeys(data).map((i) => follow(i, of)) }
}
/** The journey with the most changes, when a reader can follow each one of them. */
function clearest(data: Data): string {
  const none = () => ''
  const { runs: all } = runs(data, false, none, none)
  const most = (list: readonly Run[]) =>
    list.reduce((a, b) => (b.changes > a.changes || (b.changes === a.changes && b.steps > a.steps) ? b : a))
  const clear = all.filter((r) => !r.overlaps && !joined(r))
  return most(clear.length ? clear : all).item.id
}

/** The score of the journey: a large number in lamps. */
function score(c: Context, b: Box, run: Run) {
  const columns = run.changes > 99 ? 19 : 13
  const pitch = Math.min(b.height / 11, (b.width * 0.55) / (columns + 2))
  const wide = (columns + 2) * pitch,
    tall = 11 * pitch
  const x = b.x + wide + pitch * 1.4
  const back = run.back.filter(Boolean).length
  const text = clamp(pitch * 1.6, 11, 30)
  const room = b.x + b.width - x
  const name = c.text.place(run.item.name, {
    width: room,
    height: text * 3.4,
    max: text * 1.2,
    min: text * 0.8,
    weight: 700,
    lines: 3,
  })
  const small = clamp(text * 0.78, 10, 19)
  const words = [
    ...c.text
      .wrap(run.changes === 1 ? 'change of hands' : 'changes of hands', text * 0.9, room, 700)
      .map((s) => ({ s, size: text * 0.9, fill: amber, weight: 700 })),
    ...c.text
      .wrap(back ? back + ' of them back to an earlier ' + kindOf(c, run) : '', small, room)
      .map((s) => ({ s, size: small, fill: c.quiet, weight: 500 })),
  ]
  const high = name.height + text * 0.5 + words.reduce((a, w) => a + w.size * 1.24, 0)
  let y = b.y + (tall - high) / 2 + name.height + text * 0.5
  return [
    rect(b.x, b.y, wide, tall, { rx: pitch, fill: '#070510' }),
    rect(b.x + pitch * 0.35, b.y + pitch * 0.35, wide - 0.7 * pitch, tall - 0.7 * pitch, {
      rx: pitch * 0.7,
      fill: 'none',
      stroke: '#4B4680',
      'stroke-width': 1.6,
    }),
    display(run.changes, b.x + pitch, b.y + pitch, pitch, columns),
    c.lines(x, y - text * 0.5 - name.height + name.size * 0.85, name.lines, name.size, name.leading, {
      'font-weight': 700,
    }),
    words.map((w) => {
      y += w.size * 1.24
      return c.label(x, y - w.size * 0.36, w.s, w.size, { 'font-weight': w.weight, fill: w.fill })
    }),
  ]
}

/** What a reader must know about a journey with steps at the same time. */
const warning = (run: Run) =>
  run.overlaps
    ? run.overlaps +
      ' of ' +
      run.steps +
      (run.overlaps === 1 ? ' steps starts' : ' steps start') +
      ' before an earlier step ends. The count is for the order in which they start.'
    : ''

/** The other journeys, with the most changes first. A bar shows each step, and it breaks at each change. */
function scores(c: Context, b: Box, title: number, all: readonly Run[], now: Run, twin: boolean) {
  const order = [...all].sort(
    (p, q) => (p.overlaps ? 1 : 0) - (q.overlaps ? 1 : 0) || q.changes - p.changes || p.steps - q.steps,
  )
  // The count of a journey with steps at the same time is another kind of count, so it stands apart.
  const apart = order.some((r) => r.overlaps) ? title * 1.7 : 0
  const free = b.height - title * 1.8 - apart
  const most = Math.min(12, Math.max(1, Math.floor(free / 30)))
  const shown = order.length > most ? order.slice(0, most) : order
  if (!shown.includes(now)) shown[shown.length - 1] = now
  const first = shown.findIndex((r) => r.overlaps)
  const pitch = clamp(free / shown.length, 30, twin ? 96 : 66)
  const size = clamp(Math.min(pitch * 0.32, b.width * 0.043), 10.5, 18)
  const bar = clamp(pitch * 0.17, 5, 12)
  const longest = Math.max(...shown.map((r) => r.steps))
  const one = Math.min(18, (b.width - 78) / longest)
  const top = b.y + title * 1.8
  return [
    c.label(b.x, b.y + title * 0.85, 'All journeys', title, { 'font-weight': 700 }),
    c.label(b.x + b.width - 10, b.y + title * 0.85, 'Changes', title * 0.86, {
      'text-anchor': 'end',
      fill: c.quiet,
    }),
    first >= 0 &&
      c.label(b.x + 10, top + first * pitch + title * 1.05, 'With steps at the same time', title * 0.86, {
        fill: c.quiet,
      }),
    shown.map((r, i) => {
      const y = top + i * pitch + (first >= 0 && i >= first ? apart : 0)
      const on = r === now
      const value = String(r.changes)
      let x = b.x + 10
      const bars = r.visits.map((v) => {
        const w = v.stops.length * one
        const mark = rect(x, y + pitch * 0.62, Math.max(1.2, w - 2.2), bar, {
          rx: Math.min(2, bar / 3),
          fill: v.team.color,
          stroke: c.rim(v.team.color, night),
          'fill-opacity': on ? 1 : 0.8,
        })
        x += w
        return mark
      })
      const steps = count(r.steps, 'step')
      return g(
        { 'data-set': 'journey=' + r.item.id },
        rect(b.x, y, b.width, pitch - 3, { rx: 5, fill: on ? '#2A2550' : night }),
        on && rect(b.x, y, 3.5, pitch - 3, { rx: 1.7, fill: amber }),
        c.label(b.x + 10, y + pitch * 0.43, c.text.cut(r.item.name, size, b.width - 70, 600), size, {
          'font-weight': on ? 700 : 600,
        }),
        c.label(b.x + b.width - 10, y + pitch * 0.5, value, size * 1.45, {
          'text-anchor': 'end',
          'font-weight': 700,
          fill: amber,
        }),
        bars,
        c.label(x + 5, y + pitch * 0.62 + bar * 0.5 + size * 0.28, steps, Math.max(9.4, size * 0.8), {
          fill: c.quiet,
        }),
      )
    }),
  ]
}

/** Which teams give work to each other most often, and in which journeys. */
interface Between {
  ties: Tie[]
  about: string
}

function pairList(c: Context, b: Box, title: number, { ties, about }: Between) {
  const least = title * 1.5
  const often = ties.filter((t) => t.times > 1)
  const head = title * 3.2
  const rows = (often.length > 1 ? often : ties).slice(
    0,
    clamp(Math.floor((b.height - head) / least), 0, 10),
  )
  const pitch = Math.min((b.height - head) / rows.length, title * 2)
  const size = clamp(title * 0.84, 9.5, 16)
  const [name, times] = ['Where the work changes hands', 'Times']
  const wide = c.text.width(name, title, 700) + c.text.width(times, title * 0.86) + 24
  if (rows.length < 2 || wide > b.width) return []
  return [
    c.label(b.x, b.y + title * 0.85, name, title, { 'font-weight': 700 }),
    c.label(b.x + b.width - 10, b.y + title * 0.85, times, title * 0.86, {
      'text-anchor': 'end',
      fill: c.quiet,
    }),
    c.label(b.x, b.y + title * 2.1, about, title * 0.86, { fill: c.quiet }),
    rows.map((p, i) => {
      const y = b.y + head + i * pitch + pitch / 2
      const room = b.width * 0.47 - 34
      const first = c.text.cut(p.a.name, size, room, 500)
      const x = b.x + b.width * 0.47
      return [
        circle(b.x + 15, y, size * 0.36, { fill: p.a.color, stroke: c.rim(p.a.color) }),
        c.label(b.x + 26, y + size * 0.34, first, size),
        circle(x + 5, y, size * 0.36, { fill: p.b.color, stroke: c.rim(p.b.color) }),
        c.label(x + 16, y + size * 0.34, c.text.cut(p.b.name, size, b.x + b.width - 40 - x - 16), size),
        c.label(b.x + b.width - 10, y + size * 0.37, String(p.times), size * 1.1, {
          'text-anchor': 'end',
          'font-weight': 700,
          fill: amber,
        }),
      ]
    }),
  ]
}

function panels(c: Context, b: Box, all: readonly Run[], now: Run, pairs: Between, tall: boolean) {
  const title = clamp(c.width * 0.012, 12.5, 20)
  const twin = tall || b.width > 760
  const wide = twin ? (b.width - 30) / 2 : b.width
  const high = twin && !tall ? clamp(b.height * 0.3, 66, 290) : clamp(b.height * 0.18, 66, 170)
  const text = title * 0.86
  const said = c.text.wrap(warning(now), text, wide)
  const top = high + (said.length ? 14 + said.length * text * 1.25 : 0)
  const lead = [
    score(c, { x: b.x, y: b.y, width: wide, height: high }, now),
    said.length > 0 && c.lines(b.x, b.y + high + 12 + text * 0.8, said, text, text * 1.25, { fill: amber }),
  ]
  const apart = all.some((r) => r.overlaps) ? title * 1.7 : 0
  const need = 36 + apart + all.length * (tall ? 34 : twin ? 96 : 66)
  if (twin) {
    c.add(
      lead,
      pairList(c, { x: b.x, y: b.y + top + 22, width: wide, height: b.height - top - 22 }, title, pairs),
      scores(
        c,
        { x: b.x + wide + 30, y: b.y, width: wide, height: Math.min(need, b.height) },
        title,
        all,
        now,
        true,
      ),
    )
    return
  }
  const rest = b.height - top - 26
  // The journeys can be a little nearer to each other, so that both lists have room.
  const short = Math.min(need, 36 + apart + all.length * 50)
  const list = clamp(rest - title * 10, Math.min(short, rest), Math.min(need, rest))
  c.add(
    lead,
    scores(c, { x: b.x, y: b.y + top + 26, width: wide, height: list }, title, all, now, false),
    rest - list > title * 7 &&
      pairList(
        c,
        { x: b.x, y: b.y + top + 26 + list + 20, width: wide, height: rest - list - 20 },
        title,
        pairs,
      ),
  )
}

export const pinball = defineView({
  id: 'pinball',
  title: 'Pinball',
  question: 'How many times does the work change hands?',
  family: 'connection',
  limit: 450,
  guide:
    'The ball is the work of one journey. Each bumper is a domain or a unit, and its numbered lamps are the steps. Each line is a change of hands. In a long journey, a thick line is many changes.',
  aspect: 1.6,
  ground: () => night,
  channels: [
    {
      key: 'journeys',
      label: 'Journeys',
      kind: 'set',
      roles: ['journeys', 'products'],
      hint: 'Add a set of journeys. Each journey lists its capabilities in the order of the work.',
    },
    {
      key: 'units',
      label: 'Units',
      kind: 'set',
      roles: ['units'],
      optional: true,
      hint: 'Add a set of organisation units with the capabilities that they own.',
    },
  ],
  params: (data) => [
    {
      key: 'journey',
      label: 'Journey',
      type: 'choice',
      options: journeys(data).map((i) => ({ value: i.id, label: i.name })),
      default: clearest(data),
    },
    ...(data.has('units')
      ? [
          {
            key: 'by',
            label: 'Bumpers',
            type: 'choice' as const,
            options: [
              { value: 'domains', label: 'Domains' },
              { value: 'units', label: 'Units, with the fewest changes' },
            ],
            default: 'domains',
          },
        ]
      : []),
  ],
  draw(c) {
    const byUnit = c.param('by') === 'units'
    const { teams, runs: all } = runs(
      c,
      byUnit,
      (d) => {
        const hue = c.color(d)
        return c.theme.dark || c.given(hue) ? hue : mix(hue, '#FFFFFF', 0.2)
      },
      (i) => mix(c.member(i), '#FFFFFF', c.theme.dark ? 0 : 0.2),
    )
    const run = all.find((r) => r.item.id === c.param('journey')) ?? all[0]
    const plain = all.filter((r) => !r.overlaps)
    const some = plain.length > 1 && plain.length < all.length
    const pairs: Between = {
      ties: tiesOf((some ? plain : all).map((r) => r.visits)),
      about: some
        ? 'In the ' + plain.length + ' journeys with one step after the other'
        : 'In all journeys',
    }
    const tall = c.width < c.height * 1.2
    if (tall) {
      const high = Math.min(c.height * 0.67, c.width * 1.2)
      playfield(c, fieldOf({ x: 0, y: 0, width: c.width, height: high }), run, teams)
      panels(c, { x: 0, y: high + 20, width: c.width, height: c.height - high - 20 }, all, run, pairs, true)
    } else {
      const gap = clamp(c.width * 0.025, 14, 40)
      const width = Math.min(c.width * 0.7, c.height * 1.42)
      playfield(c, fieldOf({ x: 0, y: 0, width, height: c.height }), run, teams)
      panels(
        c,
        { x: width + gap, y: 8, width: c.width - width - gap, height: c.height - 16 },
        all,
        run,
        pairs,
        false,
      )
    }
    const kind = kindOf(c, run)
    c.legends.push({
      type: 'items',
      items: [
        ...(joined(run)
          ? [
              {
                label: 'All changes of hands between two ' + kind + 's, in both directions',
                color: cream,
                shape: 'line' as const,
              },
            ]
          : [
              { label: 'Change of hands to a new ' + kind, color: amber, shape: 'ring' as const },
              ...(run.back.some(Boolean)
                ? [{ label: 'Change back to an earlier ' + kind, color: amber, shape: 'dot' as const }]
                : []),
            ]),
        { label: 'Small dark lamp: not in this journey', color: '#6E6A96', shape: 'dot' },
      ],
    })
    findings(c, run, all, pairs)
    c.description =
      'A pinball table. The ball follows ' +
      run.item.name +
      ' through ' +
      count(run.steps, 'step') +
      ' and changes hands ' +
      count(run.changes, 'time') +
      '.'
  },
})

function findings(c: Context, run: Run, all: readonly Run[], { ties, about }: Between) {
  const kind = kindOf(c, run)
  const nodes = (r: Run) => r.item.nodes
  if (!run.changes)
    c.find(
      run.item.name +
        ' stays in one ' +
        kind +
        ' for ' +
        (run.steps === 1 ? 'its one step' : 'all ' + run.steps + ' steps') +
        '.',
      nodes(run),
    )
  else
    c.find(
      run.item.name +
        ' changes hands ' +
        (kind === 'unit' ? 'at least ' : '') +
        count(run.changes, 'time') +
        ' between ' +
        count(run.teams.length, kind) +
        (run.overlaps ? ', in the order in which its steps start.' : '.'),
      nodes(run),
    )
  if (run.overlaps)
    c.find(
      run.overlaps +
        ' of its ' +
        run.steps +
        (run.overlaps === 1 ? ' steps starts' : ' steps start') +
        ' before an earlier step ends' +
        (run.together > 1 ? ', and up to ' + run.together + ' ' + kind + 's work at the same time.' : '.'),
      nodes(run),
    )
  const back = run.back.filter(Boolean).length
  if (back) {
    const times = new Map<Team, number>()
    run.visits.slice(1).forEach((v, i) => run.back[i] && times.set(v.team, (times.get(v.team) ?? 0) + 1))
    const most = Math.max(...times.values())
    const often = [...times].flatMap(([t, v]) => (v === most ? [t] : []))
    c.find(
      (back === 1 ? 'One time' : back + ' times') +
        ', the work goes back to a ' +
        kind +
        ' that had it before' +
        (times.size === often.length && often.length < 4
          ? ': ' + list(often.map((t) => t.name)) + '.'
          : often.length < 3
            ? '. Most often this is ' +
              often.map((t) => t.name).join(' or ') +
              ': ' +
              count(most, 'time') +
              (often.length > 1 ? ' each.' : '.')
            : '.'),
      often.flatMap((t) => (t.node ? [t.node] : t.leaves.filter((l) => run.item.nodes.includes(l)))),
    )
  }
  // Compare only journeys that have the same kind of count.
  const others = all.filter((r) => r.steps > 1 && r.changes && !r.overlaps)
  if (others.length > 1 && !run.overlaps) {
    const rate = (r: Run) => r.changes / (r.steps - 1)
    const worst = Math.max(...others.map(rate))
    const top = others.filter((r) => rate(r) > worst - 1e-9)
    if (top.length === 1)
      c.find(
        top[0].item.name +
          ' changes hands most often for its length: ' +
          count(top[0].changes, 'time') +
          ' in ' +
          count(top[0].steps, 'step') +
          '.',
        nodes(top[0]),
      )
  }
  if (ties.length > 1 && ties[0].times > ties[1].times && all.length > 1) {
    const { a, b, times } = ties[0]
    c.find(
      about +
        ', the work changes hands most often between ' +
        list([a.name, b.name]) +
        ': ' +
        count(times, 'time') +
        '.',
      [a, b].flatMap((t) => (t.node ? [t.node] : [])),
    )
  }
}
