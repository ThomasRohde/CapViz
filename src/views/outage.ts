import { allLevels, levelEnd, levelName } from '../model/count.js'
import { hasLoop, rank, simulate } from '../model/simulate.js'
import type { Outage, Simulation } from '../model/simulate.js'
import type { Atlas } from '../model/atlas.js'
import type { Node } from '../model/types.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Attrs, Mark } from '../scene/node.js'
import { clamp } from '../scene/geometry.js'
import { delayText, followsAll, rankText, shareInside, startOf } from './outage-words.js'
import { decimal, defineView, support } from './view.js'
import type { Context, Data } from './view.js'

/** What a capability is doing at one hour, in the order from the bottom of a bar to its top. */
const states = ['late', 'late restart', 'down', 'restart'] as const
type Amounts = [number, number, number, number]
interface Step {
  hour: number
  amounts: Amounts
}

/** How many of these capabilities are in each state, from hour to hour. */
function profile(outages: readonly Outage[], until: number): Step[] {
  const change = new Map<number, Amounts>()
  const add = (hour: number, state: number, by: number) => {
    let a = change.get(hour)
    if (!a) change.set(hour, (a = [0, 0, 0, 0]))
    a[state] += by
  }
  for (const { stops, tolerance = Infinity } of outages)
    for (const s of stops) {
      const end = s.to ?? until
      const limit = s.from + tolerance
      const cuts = [s.from, end]
      const again = [...(s.tries ?? [])]
      if (s.ready !== undefined && s.ready < end) again.push({ from: s.ready, to: end })
      for (const r of again) cuts.push(r.from, r.to)
      if (limit < end) cuts.push(limit)
      cuts.sort((a, b) => a - b)
      for (let i = 1; i < cuts.length; i++) {
        const from = cuts[i - 1],
          to = cuts[i]
        if (from === to) continue
        const state =
          (from < limit - 1e-9 ? 2 : 0) + (again.some((r) => r.from <= from && from < r.to) ? 1 : 0)
        add(from, state, 1)
        add(to, state, -1)
      }
    }
  const now: Amounts = [0, 0, 0, 0]
  return [...change]
    .sort((a, b) => a[0] - b[0])
    .map(([hour, by]) => {
      by.forEach((v, k) => (now[k] += v))
      return { hour, amounts: [...now] as Amounts }
    })
}
const total = (a: Amounts) => a[0] + a[1] + a[2] + a[3]

/** The outline of one state in a profile, as steps on top of the states below it. */
function layer(
  steps: readonly Step[],
  state: number,
  x: (hour: number) => number,
  /** The height of a number of capabilities, when `all` of them are down. */
  y: (value: number, all: number) => number,
) {
  let d = ''
  for (let i = 0; i < steps.length; i++) {
    if (!steps[i].amounts[state]) continue
    let top = '',
      low = ''
    for (; i < steps.length && steps[i].amounts[state]; i++) {
      const { hour, amounts } = steps[i]
      const from = amounts.slice(0, state).reduce((a, b) => a + b, 0)
      const a = n(x(hour)),
        b = n(x(steps[i + 1]?.hour ?? hour))
      const all = total(amounts)
      const y1 = n(y(from + amounts[state], all)),
        y0 = n(y(from, all))
      top += (top ? 'L' : 'M') + a + ' ' + y1 + 'L' + b + ' ' + y1
      low = 'L' + b + ' ' + y0 + 'L' + a + ' ' + y0 + low
    }
    d += top + low + 'Z'
    i--
  }
  return d
}

const ends = [12, 18, 24, 36, 48, 60, 72, 96, 120, 168]
const lastHour = (s: Simulation) =>
  Math.max(0, ...s.outages.map((o) => o.stops[o.stops.length - 1].to ?? s.until))
const roundEnd = (hour: number) => ends.find((e) => hour <= e) ?? 168

const usual = { hours: 8, coldStart: 4 }

/**
 * The attribute of a channel. When no capability of an opened part has a value, the channel is not bound. But the
 * failure also goes through the rest of the model, so its hours must stay the same.
 */
function attribute(data: Data, key: string): string | undefined {
  const { atlas, view, encoding } = data
  const { full } = atlas
  if (encoding[key] !== undefined || atlas === full) return data.maybe(key)?.id
  const id = full.memo('attributes of ' + view.id, () => support(full, view)).encoding[key]
  return typeof id === 'string' && !atlas.measures.get(id)?.coverage ? id : undefined
}

/** What the simulation reads from the model, as the reader bound it. */
const options = (data: Data) => ({
  tolerance: attribute(data, 'limit') ?? Infinity,
  restart: attribute(data, 'restart') ?? 0,
  measure: attribute(data, 'weight') ?? (false as const),
})

/** All failures of the full model, the worst one of the picture, and the last hour of the axis that shows it in full. */
const worst = (data: Data) => {
  const { atlas } = data
  const o = options(data)
  const key = 'worst outage ' + Object.values(o).join('|')
  return atlas.memo(key, () => {
    // Each opened part has the same list.
    const list = atlas.wide.memo('all ' + key, () => rank(atlas.wide, { ...o, ...usual }))
    const own = atlas.options.focus === undefined ? list : list.filter((r) => atlas.find(r.id))
    const id = (own.find((r) => r.others) ?? own[0])?.id ?? atlas.leaves[0].id
    const s = failure(data, id, usual.hours, usual.coldStart)
    return { id, list, end: roundEnd(lastHour(s)) }
  })
}

/** What happens when one thing stops. */
const failure = (data: Data, id: string, hours: number, coldStart: number | undefined) => {
  const o = options(data)
  const key = ['outage', id, hours, coldStart, ...Object.values(o)].join('|')
  return data.atlas.memo(key, () => simulate(data.atlas, { ...o, fail: { id, hours }, coldStart }))
}

const short = (h: number) =>
  h < 1
    ? Math.round(h * 60) + ' min'
    : h < 48
      ? decimal(h) + ' h'
      : decimal(h / 24) + (h === 24 ? ' day' : ' days')

/** An hour after the start as a time of day, such as `17:30`. */
const clock = (hour: number) => {
  const minutes = Math.round(hour * 60) % 1440
  return [Math.floor(minutes / 60), minutes % 60].map((v) => String(v).padStart(2, '0')).join(':')
}

/** One row: a capability that the reader sees, and all in it that stops. */
interface Row {
  node: Node
  /** The capabilities of the full model in this one, and those of them that stop. */
  size: number
  outages: Outage[]
  source: boolean
  from: number
  loss: number
  late: boolean
  /** The capability or the group that stopped this one, and the hour of its own stop. */
  by?: { id: string; since: number }
}

/** The visible capability that stands for one of the full model. A group with rows below it has none. */
const visible = (atlas: Atlas) => (id: string) => {
  const node = atlas.visible(id)
  return node?.children.length ? undefined : node
}

/** The number of capabilities of the full model in a visible one. */
const sizeOf = (atlas: Atlas, node: Node) => atlas.full.find(node.id)?.leaves.length ?? 1

function rowsOf(c: Context, s: Simulation): { rows: Row[]; outside: number } {
  const see = visible(c.atlas)
  const own = new Set(s.faults.flatMap((f) => f.capabilities))
  const rows = new Map<Node, Row>()
  let outside = 0
  for (const o of s.outages) {
    const node = see(o.id)
    if (!node) {
      outside++
      continue
    }
    let row = rows.get(node)
    if (!row) {
      // The way back to the fault, to the first capability on another row.
      const { from, buffer = 0, cause } = o.stops[0]
      const way = s.path(o.id)
      const id = [...way].reverse().find((v) => v !== o.id && see(v) !== node)
      const by = cause.kind === 'supplier' && id !== undefined ? { id, since: from - buffer } : undefined
      row = {
        node,
        size: sizeOf(c.atlas, node),
        outages: [],
        source: false,
        from,
        loss: 0,
        late: false,
        by,
      }
      rows.set(node, row)
    }
    row.outages.push(o)
    row.loss += o.loss
    row.source ||= own.has(o.id)
    row.late ||= o.stops.some((x) => x.hours > (o.tolerance ?? Infinity) + 1e-9)
  }
  return { rows: [...rows.values()], outside }
}

/** What the model does not say about those that stop, and what the picture then uses. */
function unknown(c: Context, s: Simulation): string[] {
  const { full } = c.atlas
  const { tolerance, restart } = options(c)
  const measure = full.measures.get(String(restart))
  const all = s.outages.length
  const open = measure
    ? s.outages.filter((o) => full.number(measure, full.find(o.id)!) === undefined).length
    : 0
  return [
    ...(typeof tolerance === 'string' && s.outages.every((o) => o.tolerance === undefined)
      ? ['The model has no tolerance for what stops.']
      : []),
    ...delayText(c.atlas),
    ...(!open
      ? []
      : open === all
        ? ['What stops has no restart time, so it starts at once.']
        : [
            `${decimal(open)} of the ${decimal(all)} that stop ` +
              (open === 1 ? 'has no restart time, so it starts' : 'have no restart time, so they start') +
              ' at once.',
          ]),
  ]
}

/** Steps between the hours on the axis, so that the labels have room. */
const stepOf = (end: number, width: number) =>
  [1, 2, 3, 4, 6, 12, 24, 48].find((v) => (width * v) / end >= 52) ?? 48

export const outage = defineView({
  id: 'outage',
  title: 'Outage',
  question: 'What happens, hour by hour, when this stops?',
  family: 'connection',
  guide:
    'A bar is the time that a capability is down. The line before it is its buffer, from the supplier that stopped it. The strong colour begins where the tolerance ends. An empty bar is a restart. Select a name to make it stop.',
  aspect: 1.6,
  follows: 'capability',
  chained: true,
  // It selects the most important rows itself.
  limit: 450,
  channels: [
    {
      key: 'links',
      label: 'Links with a delay',
      kind: 'links',
      whole: true,
      hint: 'Add links between capabilities. Give each link the hours until the other one stops.',
    },
    {
      key: 'limit',
      label: 'Impact tolerance',
      kind: 'measure',
      roles: ['tolerance'],
      optional: true,
      hint: 'Add the hours that a capability can be down.',
    },
    {
      key: 'restart',
      label: 'Restart time',
      kind: 'measure',
      roles: ['restart'],
      optional: true,
      hint: 'Add the hours that a capability needs to start again.',
    },
    {
      key: 'weight',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add a number that makes one hour down worse than another one.',
    },
    {
      key: 'systems',
      label: 'Systems',
      kind: 'set',
      roles: ['systems', 'suppliers'],
      optional: true,
      hint: 'Add a set of systems to see what happens when one of them stops.',
    },
  ],
  params: (data) => {
    const { id, end } = worst(data)
    const systems = data.set('systems')
    return [
      ...(systems
        ? [
            {
              key: 'system',
              label: 'What stops',
              type: 'choice' as const,
              options: [
                { value: '', label: 'One capability' },
                ...systems.items
                  .filter((i) => i.nodes.length)
                  .map((i) => ({ value: systems.id + '/' + i.id, label: i.name })),
              ],
              default: '',
            },
          ]
        : []),
      { key: 'capability', label: 'Capability that stops', type: 'capability', default: id },
      {
        key: 'hours',
        label: 'Time until the repair',
        type: 'range',
        min: 1,
        max: 48,
        step: 1,
        default: usual.hours,
        unit: 'hours',
      },
      ...(hasLoop(data.atlas)
        ? [
            {
              key: 'help',
              label: 'Help for a loop',
              type: 'choice' as const,
              options: [
                { value: '2', label: 'After 2 hours' },
                { value: '4', label: 'After 4 hours' },
                { value: '8', label: 'After 8 hours' },
                { value: '24', label: 'After 1 day' },
                { value: '', label: 'Never' },
              ],
              default: '4',
            },
          ]
        : []),
      {
        key: 'start',
        label: 'Time of day when it stops',
        type: 'choice' as const,
        options: [
          { value: '', label: 'Count the hours' },
          ...Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: clock(h) })),
        ],
        default: '',
      },
      {
        key: 'now',
        label: 'Hour that you look at',
        type: 'range',
        min: 0,
        max: end,
        step: 0.5,
        default: end,
        unit: 'hours',
      },
    ]
  },
  draw(c) {
    followsAll(c)
    const first = worst(c)
    const system = String(c.param('system') ?? '')
    const chosen = system ? undefined : c.atlas.find(String(c.param('capability')))
    const { start: above, why } = chosen ? startOf(c.atlas, chosen) : {}
    const source = system || (above?.id ?? String(c.param('capability')))
    const hours = c.range('hours')
    // Without a loop there is no choice of help, and help changes nothing.
    const help = String(c.param('help') ?? usual.coldStart)
    const s = failure(c, source, hours, help ? Number(help) : undefined)
    const last = lastHour(s)
    const end = roundEnd(last)
    const now = c.range('now')
    const live = now < Math.min(end, first.end)
    // With a time of day, the axis is a clock.
    const start =
      c.param('start') === undefined || c.param('start') === '' ? undefined : Number(c.param('start'))
    const { rows: all, outside } = rowsOf(c, s)
    const opened = c.atlas.options.focus !== undefined
    /** The words for a count at the lowest level. */
    const lowest = levelName(c.atlas.full).replace(/^(?=.)/, ' ')
    const see = visible(c.atlas)

    // The large number at the left side is the one of the full model, as the profile beside it. In an opened part,
    // a line below it tells how many of them are inside.
    const nameW = clamp(c.width * 0.2, Math.min(150, c.width * 0.34), 250)
    const hour = live ? now : s.peak.hour
    const down = s.at(hour).down
    const under = [
      'of ' + decimal(c.atlas.full.leaves.length) + lowest + (down.length === 1 ? ' is down' : ' are down'),
      (start !== undefined
        ? 'at ' +
          clock(start + hour) +
          (start + hour < 24 ? '' : ' on day ' + (Math.floor((start + hour) / 24) + 1))
        : hour
          ? hour < 48
            ? 'at hour ' + decimal(hour)
            : 'after ' + short(hour)
          : 'at the start') + (live ? '' : ', the worst time'),
    ].flatMap((text) => c.text.wrap(text, 13.5, nameW))
    if (opened) {
      const share =
        decimal(down.filter(see).length) + ' of ' + decimal(allLevels(c.atlas).leaves.length) + ' in '
      const named = share + c.atlas.name
      under.push(c.text.width(named, 13.5) <= nameW ? named : share + 'this part')
    }

    // The rows. When there are too many, the most important ones stay.
    const W = c.width,
      H = c.height
    const top = 34
    const axisH = 24
    const least = Math.max(15.5, c.smallest * 1.35)
    const lowHead = opened ? Math.max(74, 49 + 17 * (under.length - 1)) : 74
    const note = all.length * least > H - top - lowHead - axisH - 4 || outside > 0
    const noteH = note ? 22 : 0
    const most = Math.max(1, Math.floor((H - top - lowHead - axisH - 4 - noteH) / least))
    let rows = all
    if (all.length > most) {
      const value = (r: Row) => (r.source ? 2 : 0) + (r.late ? 1 : 0)
      const best = [...all].sort((a, b) => value(b) - value(a) || b.loss - a.loss)
      const keep = new Set(best.slice(0, most))
      rows = all.filter((r) => keep.has(r))
    }
    const at = new Map(rows.map((r, i) => [r.node, i]))
    // The space that is left shows who had luck.
    const seen = new Set(all.map((r) => r.node))
    const spared: { node: Node; saved: Simulation['saved'][number] }[] = []
    for (const saved of s.saved) {
      const node = see(saved.id)
      if (!node || seen.has(node)) continue
      seen.add(node)
      spared.push({ node, saved })
    }
    const luckyPitch = 24
    const fixed = top + axisH + 4 + noteH
    const free = H - fixed - clamp(H * 0.2, lowHead, 150) - rows.length * 30 - 34
    const lucky = spared.slice(0, clamp(Math.floor(free / luckyPitch), 0, 8))
    const luckyH = lucky.length ? 34 + lucky.length * luckyPitch : 0
    // The chart at the top gets more height when there are few rows.
    const high = H - fixed - luckyH
    const headH = clamp(
      high - rows.length * (lucky.length ? 40 : 24),
      lowHead,
      Math.max(lowHead, Math.min(H * (lucky.length ? 0.4 : 0.2), 16 + s.peak.down * 32)),
    )
    const y0 = top + headH + axisH
    const pitch = Math.min(44, (high - headH) / Math.max(1, rows.length))
    const size = Math.max(clamp(pitch * 0.6, 10, 14), c.smallest)
    const barH = Math.min(20, pitch * 0.66)
    const mid = (i: number) => y0 + (i + 0.5) * pitch
    const bottom = y0 + rows.length * pitch

    // The time. Each bar has room for its label.
    const x0 = nameW + 14
    const words = rows.map((r) => {
      const steps = profile(r.outages, s.until)
      const back = Math.max(...r.outages.map((q) => q.stops[q.stops.length - 1].to ?? Infinity))
      const down = Math.max(...r.outages.map((q) => q.hours))
      const wide = Math.max(...steps.map((q) => total(q.amounts)))
      const part = r.size > 1 ? (wide === r.size ? 'all ' : wide + ' of ') + r.size : ''
      const time = back === Infinity ? 'still down' : short(down)
      const text = part ? part + ', ' + time : time[0].toUpperCase() + time.slice(1)
      return { steps, back, text, width: c.text.width(text, size * 0.94, 600) }
    })
    const calls = lucky.map(({ node, saved }) => {
      const text = saved.left ? short(saved.left) + ' left' : 'just in time'
      return { node, saved, text, back: saved.to + saved.left, width: c.text.width(text, 11.5, 600) + 2 }
    })
    const x1 = Math.min(
      W - 16,
      ...[...words, ...calls].map((w) => x0 + (W - 7 - w.width - x0) / clamp(w.back / end, 0.2, 1)),
    )
    const x = (h: number) => x0 + ((x1 - x0) * Math.min(h, end)) / end

    const { alert, accent } = c.theme
    const base = c.tint(c.ink, c.theme.dark ? 0.5 : 0.38)
    const wire = c.tint(c.ink, 0.45)
    const faint = c.tint(c.quiet, 0.8)
    const paint = [
      { fill: alert },
      { fill: c.tint(alert, 0.78), stroke: alert, 'stroke-width': 1.2 },
      { fill: base },
      { fill: c.tint(base, 0.82), stroke: base, 'stroke-width': 1.2 },
    ]
    /** A line through all rows. It does not cross the names of the hours. */
    const through = (h: number, y: number, attrs: Attrs) => [
      line(x(h), y, x(h), top + headH, attrs),
      line(x(h), y0 - 2, x(h), bottom, attrs),
    ]

    // The hours.
    const step = stepOf(end, x1 - x0)
    const stroke = c.theme.line
    if (start === undefined)
      c.add(c.label(x0 - 14, top + headH + 16, 'Hour', 12, { 'text-anchor': 'end', fill: c.quiet }))
    // The lines of a clock stand at midnight, noon and the steps between them.
    for (let h = start === undefined ? 0 : (step - (start % step)) % step; h <= end; h += step) {
      const day = start === undefined ? h > 0 && h % 24 === 0 : (h + start) % 24 === 0
      const name =
        start === undefined
          ? day
            ? short(h)
            : decimal(h)
          : day
            ? 'Day ' + ((h + start) / 24 + 1)
            : clock(h + start)
      c.add(
        through(h, top + headH, { stroke, 'stroke-width': day ? 1.4 : 0.7 }),
        // The hour that the reader looks at has its own sign at this place.
        !(live && Math.abs(x(h) - x(now)) < 24) &&
          c.label(x(h), top + headH + 16, name, 12, {
            'text-anchor': 'middle',
            'font-weight': day ? 700 : 500,
            fill: c.quiet,
          }),
      )
    }

    // All capabilities together.
    const sum = profile(s.outages, s.until)
    const peak = Math.max(1, s.peak.down)
    const tall = (v: number) => top + headH - (v / peak) * (headH - 16)
    c.add(
      states.map((_, k) => {
        const d = layer(sum, k, x, tall)
        return d && path(d, { ...paint[k], 'stroke-width': 0 })
      }),
      line(x0, top + headH, x1, top + headH, { stroke: c.quiet }),
    )

    // The repair, and the time after it.
    const repaired = Math.min(hours, s.until)
    // One capability has its name on the first row. A system or a group has it here.
    const many = s.faults[0].capabilities.length > 1 || system !== ''
    const texts = [
      'Repair' +
        (many ? ' of ' + c.text.cut(s.faults[0].name, 12.5, (x1 - x0) * 0.4, 600) : '') +
        ': ' +
        short(repaired) +
        (start === undefined ? '' : ', from ' + clock(start) + ' to ' + clock(start + repaired)),
    ]
    if (last > repaired)
      texts.push(
        'After the repair: ' +
          (last < s.until
            ? short(last - repaired)
            : help || !s.deadlocks.length
              ? 'some are still down after ' + short(s.until)
              : 'no end without help'),
      )
    let free0 = 0
    texts.forEach((text, i) => {
      const xa = x(i ? repaired : 0) + 1,
        xb = x(i ? last : repaired) - 1
      const color = i ? c.quiet : c.ink
      const w = c.text.width(text, 12.5, 600)
      // In the middle of its part, but never on the text before.
      const from = clamp(Math.max((xa + xb - w) / 2, xa, free0), 0, Math.max(xa, W - w))
      free0 = from + w + 14
      c.add(
        line(xa, 20, xb, 20, { stroke: color, 'stroke-width': i ? 1.4 : 3 }),
        [xa, xb].map((v) => line(v, 16, v, 24, { stroke: color, 'stroke-width': 1.4 })),
        c.label(from, 12, text, 12.5, { 'font-weight': 600, fill: color }),
      )
    })
    c.add(through(repaired, 24, { stroke: c.ink, 'stroke-width': 1.2, 'stroke-dasharray': '3 4' }))
    const helps = [...new Set(s.deadlocks.flatMap((d) => (d.broken === undefined ? [] : [d.broken])))]
    // Two flags that touch become one, which counts the loops.
    const flagOf = (n: number) => (n > 1 ? 'Help for ' + n + ' loops' : 'Help for the loop')
    const wideOf = (n: number) => c.text.width(flagOf(n), 11.5, 600) + 12
    const flags: { at: number; n: number }[] = []
    for (const h of [...helps].sort((a, b) => a - b).slice(0, 12)) {
      const near = flags.at(-1)
      if (near && x(h) - x(near.at) < 2 * wideOf(2)) near.n++
      else flags.push({ at: h, n: 1 })
      c.add(through(h, top + 6, { stroke: accent, 'stroke-width': 1.4 }))
    }
    for (const { at, n } of flags) {
      const w = wideOf(n)
      const xa = x(at) + w > x1 + 8 ? x(at) - w : x(at)
      c.add(
        rect(xa, top + 6, w, 17, { fill: accent }),
        c.label(xa + w / 2, top + 18.5, flagOf(n), 11.5, {
          'text-anchor': 'middle',
          'font-weight': 600,
          fill: c.on(accent),
        }),
      )
    }

    // The lines from cause to effect. They stay behind the bars.
    const wires: Mark[] = []
    /** The last row of each group above the rows. */
    const groupAt = new Map<string, number>()
    rows.forEach((r, i) => {
      for (let p = r.node.parent; p; p = p.parent) groupAt.set(p.id, i)
    })
    const rowAt = (id: string) => {
      const node = see(id)
      return node ? at.get(node) : groupAt.get(id)
    }
    rows.forEach((r, i) => {
      if (!r.by) return
      let from = rowAt(r.by.id)
      let { since } = r.by
      const direct = from !== undefined
      if (from === undefined) {
        // The supplier has no row here. Take the next one on the way back to the fault.
        const way = s.path(r.outages[0].id).reverse()
        const id = way.find((v) => see(v) !== r.node && rowAt(v) !== undefined)
        if (id === undefined) return
        from = rowAt(id)!
        since = rows[from].from
      }
      const xa = x(since),
        xb = x(r.from),
        ya = mid(from),
        yb = mid(i)
      if (yb <= ya) return
      const bend = Math.min(5, xb - xa, pitch / 2)
      wires.push(
        path(
          'M' +
            n(xa) +
            ' ' +
            n(ya) +
            'V' +
            n(yb - bend) +
            'q0 ' +
            n(bend) +
            ' ' +
            n(bend) +
            ' ' +
            n(bend) +
            'H' +
            n(xb),
          {
            fill: 'none',
            stroke: wire,
            'stroke-width': 1.1,
            'stroke-dasharray': direct ? null : '3 3',
          },
        ),
      )
    })
    c.add(
      rows.map((_, i) =>
        line(0, mid(i) + pitch / 2, x1, mid(i) + pitch / 2, { stroke: faint, 'stroke-width': 0.6 }),
      ),
      g({}, ...wires),
    )

    // One bar for each capability. The part of it that is down gives the height.
    const loopOf = new Map(s.deadlocks.flatMap((d) => d.ids.map((id) => [id, d] as const)))
    const spark = (y: number) => [
      circle(x(now), y, 7, { fill: c.tint(alert, 0.7) }),
      circle(x(now), y, 3.4, { fill: alert }),
    ]
    const sparks: Mark[] = []
    rows.forEach((r, i) => {
      const y = mid(i)
      const { steps, back, text } = words[i]
      const level = (v: number, down: number) =>
        y + Math.max(2, (barH * down) / r.size) * (0.5 - v / Math.max(1, down))
      const works =
        live && !r.outages.some((q) => q.stops.some((v) => v.from <= now && now < (v.to ?? Infinity)))
      const weight = r.source ? 700 : 500
      const marks: Mark[] = [
        rect(-7, y - pitch / 2, W + 14, pitch, { fill: c.ground, 'fill-opacity': 0 }),
        rect(0, y - barH / 2, 4, barH, { rx: 2, fill: c.color(r.node) }),
        c.label(12, y + size * 0.35, c.title(r.node, size, nameW - 14, weight), size, {
          'font-weight': weight,
          fill: works ? c.tint(c.quiet, 0.35) : c.ink,
        }),
      ]
      states.forEach((_, k) => {
        const d = layer(steps, k, x, level)
        if (d) marks.push(path(d, paint[k]))
      })
      // The end of the tolerance. One capability has one limit, but a group has many.
      const [one] = r.outages
      if (r.size === 1 && one.tolerance !== undefined)
        for (const q of one.stops)
          if (q.hours > one.tolerance + 1e-9) {
            const v = x(q.from + one.tolerance)
            marks.push(
              line(v, y - barH / 2 - 2.5, v, y + barH / 2 + 2.5, { stroke: c.ink, 'stroke-width': 2 }),
            )
          }
      // Dots for the time that only a loop holds it down.
      const lock = r.outages.map((q) => loopOf.get(q.id)).find((d) => d)
      if (lock)
        marks.push(
          line(x(lock.from) + 4, y, x(lock.broken ?? s.until) - 2, y, {
            stroke: c.ground,
            'stroke-width': Math.min(3.4, barH * 0.25),
            'stroke-linecap': 'round',
            'stroke-dasharray': '0 7',
          }),
        )
      const xs = x(r.from),
        xe = x(Math.min(back, end))
      // A cross marks the start of the failure.
      if (r.source && xe - xs > 26) {
        const a = Math.min(4, barH * 0.24)
        marks.push(
          path(
            'M' +
              n(xs + 6) +
              ' ' +
              n(y - a) +
              'l' +
              n(2 * a) +
              ' ' +
              n(2 * a) +
              'm0 ' +
              n(-2 * a) +
              'l' +
              n(-2 * a) +
              ' ' +
              n(2 * a),
            { fill: 'none', stroke: c.on(base), 'stroke-width': 2, 'stroke-linecap': 'round' },
          ),
        )
      }
      marks.push(
        c.label(xe + 6, y + size * 0.33, text, size * 0.94, {
          'font-weight': 600,
          fill: r.late ? c.tone(alert) : c.quiet,
        }),
      )
      if (live && r.by && r.by.since <= now && now < r.from) sparks.push(...spark(y))
      c.add(
        c.cap(r.node, { x: xs, y: y - barH / 2, width: Math.max(4, xe - xs), height: barH }, {}, ...marks),
      )
    })

    // Those that the buffer saves.
    if (lucky.length) {
      const yt = bottom + 24
      c.add(
        c.label(0, yt, 'Saved by a buffer', 13, { 'font-weight': 700 }),
        spared.length > lucky.length &&
          c.label(
            x0,
            yt,
            (lucky.length === 1 ? 'The closest call' : 'The ' + lucky.length + ' closest calls') +
              ' of ' +
              spared.length +
              levelEnd(c.atlas) +
              (opened ? ' in ' + c.atlas.name : ''),
            12,
            { fill: c.quiet },
          ),
      )
      calls.forEach(({ node, saved, text, back }, i) => {
        const y = yt + 22 + i * luckyPitch
        const xa = x(saved.from),
          xb = x(saved.to),
          xc = x(back)
        if (live && saved.from <= now && now < saved.to) sparks.push(...spark(y))
        c.add(
          c.cap(
            node,
            { x: xa, y: y - 6, width: Math.max(8, xb - xa), height: 12 },
            {},
            rect(-7, y - 12, W + 14, 24, { fill: c.ground, 'fill-opacity': 0 }),
            rect(0, y - 6, 4, 12, { rx: 2, fill: c.color(node) }),
            c.label(12, y + 4.4, c.title(node, 12.5, nameW - 14), 12.5, { fill: c.quiet }),
            line(xa, y, xb, y, { stroke: wire, 'stroke-width': 1.4 }),
            saved.left > 0 &&
              line(xb + 4, y, xc, y, { stroke: faint, 'stroke-width': 1.4, 'stroke-dasharray': '2 3' }),
            circle(xb, y, 4, { fill: c.ground, stroke: accent, 'stroke-width': 2 }),
            c.label(xc + 7, y + 4, text, 11.5, {
              'font-weight': 600,
              fill: c.quiet,
            }),
          ),
        )
      })
    }
    const more = all.length - rows.length
    if (note)
      c.add(
        c.label(
          0,
          H - 5,
          [
            more > 0 &&
              more +
                ' more' +
                levelEnd(c.atlas) +
                (more === 1 ? ' stops and is' : ' stop and are') +
                ' not here. These are the most important ones.',
            outside > 0 &&
              decimal(outside) +
                ' more' +
                lowest +
                (outside === 1 ? ' stops' : ' stop') +
                ' outside this part of the map.',
          ]
            .filter(Boolean)
            .join(' '),
          12.5,
          { fill: c.quiet },
        ),
      )

    // The hour that the reader looks at. The future is pale, and the buffers burn like a fuse.
    if (live) {
      const xn = x(now)
      const chip = start === undefined ? 'Hour ' + decimal(now) : clock(start + now)
      const w = c.text.width(chip, 12.5, 700) + 14
      const xc = clamp(xn - w / 2, x0 - 8, W - w)
      c.add(
        g(
          { 'pointer-events': 'none' },
          rect(xn, 25, W - xn, bottom + luckyH - 25, { fill: c.ground, 'fill-opacity': 0.82 }),
          through(now, top - 4, { stroke: accent, 'stroke-width': 2 }),
          sparks,
          rect(xc, top + headH + 3, w, 18, { rx: 9, fill: accent }),
          c.label(xc + w / 2, top + headH + 16.5, chip, 12.5, {
            'text-anchor': 'middle',
            'font-weight': 700,
            fill: c.on(accent),
          }),
        ),
      )
    }
    const bigSize = clamp(headH * 0.46, 34, 58)
    c.add(
      c.label(0, top + bigSize * 0.74, decimal(down.length), bigSize, {
        'font-weight': 700,
        'letter-spacing': '-0.02em',
      }),
      c.lines(0, top + bigSize * 0.74 + 20, under, 13.5, 17, { fill: c.quiet }),
    )

    const art = (label: string, ...marks: Mark[]) =>
      c.legends.push({ type: 'art', label, width: 24, height: 24, marks })
    const box = (attrs: Attrs) => rect(0.6, 5.5, 23, 12, attrs)
    art('Down', box({ fill: base }))
    if (rows.some((r) => r.late))
      art(
        'Down longer than its tolerance',
        box({ fill: alert }),
        line(1, 3, 1, 20, { stroke: c.ink, 'stroke-width': 2 }),
      )
    if (sum.some((q) => q.amounts[1] || q.amounts[3])) art('Starts again', box(paint[3]))
    if (s.deadlocks.length)
      art(
        'Only a loop holds it down',
        box({ fill: base }),
        line(4, 11.5, 20, 11.5, {
          stroke: c.ground,
          'stroke-width': 3,
          'stroke-linecap': 'round',
          'stroke-dasharray': '0 7',
        }),
      )
    if (rows.some((r, i) => words[i].steps.some((q) => total(q.amounts) % r.size)))
      art(
        'A part of it is down',
        rect(0.6, 9.5, 11, 4, { fill: base }),
        rect(11.6, 7, 12, 9, { fill: base }),
      )
    if (rows.some((r) => r.by))
      art('Buffer', path('M3 2V8.5q0 3 3 3H24', { fill: 'none', stroke: wire, 'stroke-width': 1.4 }))
    c.domainLegend()

    const nodesOf = (ids: readonly string[]) => [...new Set(ids.flatMap((id) => see(id) ?? []))]
    const place =
      system || hours !== usual.hours ? undefined : rankText(c.atlas, first.list, s.faults[0].id)
    const own = new Set(s.faults[0].capabilities)
    const others = s.outages.filter((o) => !own.has(o.id))
    if (why) c.find(why, nodesOf([source]))
    s.findings.forEach((f, i) => {
      const inside = i ? '' : shareInside(c.atlas, others.filter((o) => see(o.id)).length, others.length)
      if (i < 4 || !place) c.find(f.text + inside, nodesOf(f.nodes))
      if (i === 0 && place) c.find(place, nodesOf([source]))
    })
    const open = unknown(c, s)
    if (open.length) c.find(open.join(' '))
    c.description =
      'Bars on a line of time. Each bar is the time that one capability' +
      levelEnd(c.atlas) +
      ' is down after ' +
      s.faults[0].name +
      ' stops for ' +
      short(repaired) +
      '.'
  },
})
