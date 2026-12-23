import type { Item, Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { circle, g, rect } from '../scene/node.js'
import { clamp } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { amber, display, night } from './pinball-parts.js'
import { kindOf, playfield } from './pinball-play.js'
import { fieldOf, follow, teamsBy } from './pinball-table.js'
import type { Run, Team } from './pinball-table.js'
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
/** The journey with the most changes. A very long one is a choice for the reader. */
function clearest(data: Data): string {
  const none = () => ''
  const { runs: all } = runs(data, false, none, none)
  const calm = all.filter((r) => r.changes <= 40)
  const best = (calm.length ? calm : all).reduce((a, b) =>
    b.changes > a.changes || (b.changes === a.changes && b.steps > a.steps) ? b : a,
  )
  return best.item.id
}

interface Pair {
  a: Team
  b: Team
  times: number
}
/** The teams that give work to each other most often, in all journeys. */
function pairsOf(all: readonly Run[]): Pair[] {
  const pairs = new Map<string, Pair>()
  for (const run of all)
    run.visits.slice(1).forEach((v, i) => {
      const [a, b] = [run.visits[i].team, v.team].sort((p, q) => (p.id < q.id ? -1 : 1))
      const key = a.id + '|' + b.id
      const pair = pairs.get(key) ?? { a, b, times: 0 }
      pair.times++
      pairs.set(key, pair)
    })
  return [...pairs.values()].sort((p, q) => q.times - p.times)
}

/** The score of the journey: a large number in lamps. */
function score(c: Context, b: Box, run: Run) {
  const pitch = Math.min(b.height / 9, (b.width * 0.5) / 19)
  const wide = 19 * pitch,
    tall = 9 * pitch
  const x = b.x + wide + pitch * 3.4
  const back = run.back.filter(Boolean).length
  const text = clamp(pitch * 1.75, 11, 21)
  const room = b.x + b.width - x
  const name = c.text.place(run.item.name, {
    width: room,
    height: text * 2.4,
    max: text * 1.2,
    min: text * 0.8,
    weight: 700,
    lines: 2,
  })
  const small = clamp(text * 0.78, 9.5, 16)
  const words = [
    run.changes === 1 ? 'change of hands' : 'changes of hands',
    ...c.text.wrap(back ? back + ' of them back to an earlier ' + kindOf(c, run) : '', small, room),
  ]
  const high = name.height + text * 0.5 + words.length * small * 1.3
  const top = b.y + pitch + (tall - high) / 2
  return [
    rect(b.x, b.y, wide + 2 * pitch, tall + 2 * pitch, { rx: pitch, fill: '#070510' }),
    rect(b.x + pitch * 0.35, b.y + pitch * 0.35, wide + 1.3 * pitch, tall + 1.3 * pitch, {
      rx: pitch * 0.7,
      fill: 'none',
      stroke: '#4B4680',
      'stroke-width': 1.6,
    }),
    display(run.changes, b.x + pitch, b.y + pitch, pitch, 19),
    c.lines(x, top + name.size * 0.85, name.lines, name.size, name.leading, { 'font-weight': 700 }),
    words.map((w, i) =>
      c.label(x, top + name.height + text * 0.5 + small * (0.85 + i * 1.3), w, small, {
        'font-weight': i ? 500 : 700,
        fill: i ? c.quiet : amber,
      }),
    ),
  ]
}

/** The other journeys, with the most changes first. A bar shows each step, and it breaks at each change. */
function scores(c: Context, b: Box, title: number, all: readonly Run[], now: Run, twin: boolean) {
  const order = [...all].sort((p, q) => q.changes - p.changes || p.steps - q.steps)
  const most = Math.min(12, Math.max(1, Math.floor((b.height - title * 1.8) / 30)))
  const shown = order.slice(0, most)
  if (!shown.includes(now)) shown[shown.length - 1] = now
  const pitch = clamp((b.height - title * 1.8) / shown.length, 30, twin ? 96 : 66)
  const size = clamp(Math.min(pitch * 0.32, b.width * 0.043), 10.5, 18)
  const bar = clamp(pitch * 0.17, 5, 12)
  const longest = Math.max(...shown.map((r) => r.steps))
  const one = Math.min(18, (b.width - 78) / longest)
  return [
    c.label(b.x, b.y + title * 0.85, 'All journeys', title, { 'font-weight': 700 }),
    c.label(b.x + b.width - 10, b.y + title * 0.85, 'Changes', title * 0.86, {
      'text-anchor': 'end',
      fill: c.quiet,
    }),
    shown.map((r, i) => {
      const y = b.y + title * 1.8 + i * pitch
      const on = r === now
      const value = String(r.changes)
      let x = b.x + 10
      const bars = r.visits.map((v) => {
        const w = v.stops.length * one
        const mark = rect(x, y + pitch * 0.62, Math.max(1.2, w - 2.2), bar, {
          rx: Math.min(2, bar / 3),
          fill: v.team.color,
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
        c.label(x + 5, y + pitch * 0.62 + bar * 0.5 + size * 0.28, steps, size * 0.8, { fill: c.quiet }),
      )
    }),
  ]
}

/** The two teams on each side of the most frequent changes. */
function pairList(c: Context, b: Box, title: number, pairs: readonly Pair[]) {
  const least = title * 1.5
  const rows = pairs.slice(0, Math.min(10, Math.floor((b.height - title * 1.9) / least)))
  const pitch = Math.min((b.height - title * 1.9) / rows.length, title * 2.4)
  const size = clamp(title * 0.84, 9.5, 16)
  if (rows.length < 2) return []
  return [
    c.label(b.x, b.y + title * 0.85, 'Where it changes hands', title, { 'font-weight': 700 }),
    c.label(b.x + b.width - 10, b.y + title * 0.85, 'Times', title * 0.86, {
      'text-anchor': 'end',
      fill: c.quiet,
    }),
    rows.map((p, i) => {
      const y = b.y + title * 1.9 + i * pitch + pitch / 2
      const room = b.width * 0.47 - 34
      const first = c.text.cut(p.a.name, size, room, 500)
      const x = b.x + b.width * 0.47
      return [
        circle(b.x + 15, y, size * 0.36, { fill: p.a.color }),
        c.label(b.x + 26, y + size * 0.34, first, size),
        circle(x + 5, y, size * 0.36, { fill: p.b.color }),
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

function panels(c: Context, b: Box, all: readonly Run[], now: Run, pairs: readonly Pair[], tall: boolean) {
  const title = clamp(c.width * 0.012, 12.5, 20)
  const twin = tall || b.width > 760
  const wide = twin ? (b.width - 30) / 2 : b.width
  const top = clamp(b.height * 0.17, 74, 150)
  const head = { x: b.x, y: b.y, width: wide, height: top * 0.8 }
  const need = 36 + all.length * (tall ? 34 : twin ? 96 : 60)
  if (twin) {
    c.add(
      score(c, head, now),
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
  const rest = b.height - top - 24
  const list = Math.min(need, rest)
  c.add(
    score(c, head, now),
    scores(c, { x: b.x, y: b.y + top + 24, width: wide, height: list }, title, all, now, false),
    rest - list > 110 &&
      pairList(
        c,
        { x: b.x, y: b.y + top + 24 + list + 20, width: wide, height: rest - list - 20 },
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
  guide:
    'The ball is the work of one journey. Each bumper is a domain, or a unit, and the numbered lamps are its steps. Each number on the line is a change of hands. A filled number goes back to an earlier bumper.',
  aspect: 1.6,
  ground: () => night,
  channels: [
    {
      key: 'journeys',
      label: 'Journeys',
      kind: 'set',
      roles: ['journeys', 'products'],
      any: true,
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
      (d) => (c.theme.dark ? c.color(d) : mix(c.color(d), '#FFFFFF', 0.2)),
      (i) => mix(c.member(i), '#FFFFFF', c.theme.dark ? 0 : 0.2),
    )
    const run = all.find((r) => r.item.id === c.param('journey')) ?? all[0]
    const pairs = pairsOf(all)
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
    c.legends.push({
      type: 'items',
      items: [
        { label: 'Change of hands to a new ' + kindOf(c, run), color: amber, shape: 'ring' },
        { label: 'Change back to an earlier ' + kindOf(c, run), color: amber, shape: 'dot' },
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

function findings(c: Context, run: Run, all: readonly Run[], pairs: readonly Pair[]) {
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
        '.',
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
  const others = all.filter((r) => r.steps > 1 && r.changes)
  if (others.length > 1) {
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
  if (pairs.length > 1 && pairs[0].times > pairs[1].times && all.length > 1) {
    const { a, b, times } = pairs[0]
    c.find(
      'In all journeys, the work changes hands most often between ' +
        list([a.name, b.name]) +
        ': ' +
        count(times, 'time') +
        '.',
      [a, b].flatMap((t) => (t.node ? [t.node] : [])),
    )
  }
}
