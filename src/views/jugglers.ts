import { circle, g, line, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { clamp, sum } from '../scene/geometry.js'
import { nice } from '../model/atlas.js'
import { levelEnd, shownCount } from '../model/count.js'
import { groundOf } from '../scene/theme.js'
import { namesOf, painter } from './jugglers-balls.js'
import {
  bandOf,
  caption,
  groupRow,
  groupText,
  holdings,
  rulerBox,
  Taken,
  times,
  total,
  wireName,
} from './jugglers-labels.js'
import type { Band, Ruler } from './jugglers-labels.js'
import { adds, countOf, groupsOf, loadsOf } from './jugglers-load.js'
import type { Ball, Loads, Rule } from './jugglers-load.js'
import { loadOf, planOf } from './jugglers-plan.js'
import type { Plan } from './jugglers-plan.js'
import { an, report, wordOf } from './jugglers-report.js'
import { juggler, lamps, light, tent, tonesOf, wire } from './jugglers-stage.js'
import type { Tones } from './jugglers-stage.js'
import { radiusOf } from './jugglers-storm.js'
import { count, decimal, defineView } from './view.js'
import type { Bound, Context } from './view.js'

export const jugglers = defineView({
  id: 'jugglers',
  title: 'Jugglers',
  question: 'Who carries too much, and what has nobody?',
  family: 'overview',
  guide:
    'Each juggler is an owner, and each ball is a capability. The height is the load, and the wire shows the mean. A large ball has a high cost. A solid ball is far below its target. Nobody owns the balls on the floor.',
  aspect: 1.6,
  limit: 6000,
  most: 6000,
  ground: (t) => groundOf(t, t.name === 'print' ? '#FFFFFF' : '#DDDBE9', '#1A1B33'),
  channels: [
    {
      key: 'units',
      label: 'Owners',
      kind: 'set',
      roles: ['units', 'systems', 'products'],
      any: 'unknown',
      hint: 'Add a set of owners or organisation units, each with the capabilities that it has.',
    },
    {
      key: 'size',
      label: 'Size of a ball',
      kind: 'measure',
      roles: ['cost', 'people', 'importance'],
      optional: true,
      hint: 'Add a cost for each capability. Without it, all balls are equal.',
    },
    {
      // It is not optional, but it can be empty. So the picture goes as deep as these values.
      key: 'maturity',
      label: 'Maturity and target',
      kind: 'measures',
      roles: ['maturity', 'target'],
      min: 0,
      hint: 'Add how good each capability is now, and its target.',
    },
  ],
  params: (data) => {
    const m = data.maybe('size')
    const names = (data.set('units')?.items ?? []).filter((i) => i.nodes.length)
    return [
      {
        key: 'load',
        label: 'Load',
        type: 'choice',
        options: [
          { value: 'number', label: 'Number of capabilities' },
          ...(m && adds(m) ? [{ value: 'size', label: m.label }] : []),
        ],
        default: 'number',
      },
      {
        key: 'order',
        label: 'Order',
        type: 'choice',
        options: [
          { value: 'load', label: 'Largest load first' },
          { value: 'name', label: 'Name' },
        ],
        default: 'load',
      },
      {
        key: 'owner',
        label: data.set('units')?.label ?? 'Owners',
        type: 'choice',
        options: [{ value: 'all', label: 'All' }, ...names.map((i) => ({ value: i.id, label: i.name }))],
        default: 'all',
      },
    ]
  },
  draw(c) {
    const t = tonesOf(c)
    const m = c.maybe('size')
    const sized = c.param('load') === 'size'
    const byName = c.param('order') === 'name'
    const q = loadsOf(c, m)
    const small = c.width < 1000
    const least = small ? 42 : 78
    const head = small || c.height < 560 ? 0 : 14
    const size = small ? 14 : 25
    /** The text on the floor needs the distance between two jugglers, and this depends on its height. */
    const stage = (pitch: number) => {
      const band = bandOf(c, pitch, q, m)
      const floor = c.height - band.height
      const plan = c.keep(['plan', sized, byName, floor].join(' '), () =>
        planOf(q, { width: c.width, floor, top: head + size * 1.5, sized, byName, least }),
      )
      return { band, floor, plan }
    }
    const columns = Math.min(q.all.length, Math.floor((c.width * 0.83) / least))
    const first = stage((c.width * (q.free.length ? 0.835 : 1)) / columns)
    const { band, floor, plan: p } = stage(first.plan.pitch)
    const chosen = p.places.find((x) => x.load.item.id === c.param('owner'))
    const mean = sum(q.all.map((l) => loadOf(l, sized))) / q.all.length
    const level = p.base - mean * p.unit

    c.add(tent(c, floor, t))
    const lit = p.empty && light(p.empty.x, p.empty.width * 0.48, head, floor, t)
    c.add(
      lit?.beam,
      path('M0 ' + floor + 'H' + c.width + 'V' + c.height + 'H0Z', { fill: t.floor }),
      lit?.pool,
    )
    const xs = p.places.map((x) => x.x)
    if (head) c.add(lamps(p.others.length ? [...xs, p.crowd] : xs, c.width, p.empty?.x, t))
    if (q.all.length > 1) c.add(wire(p.start + 3, p.end - 4, level, t))

    const [most] = [...p.places].sort((a, b) => b.high - a.high)
    const ruler: Ruler | undefined =
      q.all.length > 1 && loadOf(most.load, sized) > 1.5 * mean && (!chosen || chosen === most)
        ? {
            x: most.x + p.width / 2 + Math.min(9, (p.pitch - p.width) / 2),
            top: p.base - most.high,
            base: p.base,
            mean: mean * p.unit,
            value: loadOf(most.load, sized) / mean,
          }
        : undefined
    const taken = new Taken()
    const above: Mark[] = []
    const ball = painter(c, !!q.rule)
    for (const { load, x, balls, high } of p.places) {
      const pale = !!chosen && chosen.load !== load
      const top = p.base - Math.max(high, ...balls.map((b) => b.r - b.y))
      taken.add({ x: x - p.width / 2, y: top, width: p.width, height: floor - top })
      const number = total(c, x, top - size * 0.36, decimal(loadOf(load, sized)), size, pale)
      taken.add(number.box)
      const names = namesOf(c, balls, {
        x,
        y: p.base,
        side: p.pitch / 2 - 2,
        number: number.box,
        others: [...handsOf(p, x), ...(ruler && x === most.x ? [rulerBox(ruler)] : [])],
      })
      if (!pale) names.boxes.forEach((b) => taken.add(b))
      above.push(number.mark, ...(pale ? [] : names.beside))
      c.add(
        g({ opacity: pale ? 0.22 : null }, ...balls.map((b) => ball(b, x, p.base, names.inside.get(b)))),
        g(
          {
            'data-set': 'owner=' + (chosen?.load === load ? 'all' : load.item.id),
            opacity: pale ? 0.45 : null,
          },
          // The pointer finds the owner also between the lines of the text.
          rect(x - p.pitch / 2, floor - p.body, p.pitch, p.body + band.height, {
            fill: t.floor,
            'fill-opacity': 0,
          }),
          ...juggler(x, floor, p.body, p.width / 2, t),
          ...caption(c, t, band, {
            x,
            y: floor,
            width: p.pitch - (small ? 3 : 7),
            name: load.item.name,
            lines: linesOf(band, q.rule, load.balls, m, sized),
            balls: load.balls,
            groups: band.groups,
            sized: sized && !!m,
          }),
        ),
      )
    }
    if (p.others.length) c.add(crowd(c, t, p, band, sized, m))
    if (p.empty) c.add(nobody(c, t, p, q, band, m, ball, sized && !!m))
    if (q.all.length > 1) {
      const text = 'Mean load ' + (sized ? m!.text(mean) : decimal(mean))
      const between = xs.map((x) => x + p.pitch / 2)
      const spots = [...xs, ...between].sort((a, b) => b - a).slice(1)
      if (ruler) taken.add(rulerBox(ruler))
      above.push(
        wireName(
          c,
          t,
          taken,
          level,
          p.others.length ? [p.crowd, ...spots] : spots,
          text,
          p.empty ? p.crowd + p.pitch / 2 : c.width,
        ),
      )
      const mark = ruler && times(c, t, taken, ruler)
      if (mark) above.push(mark)
    }
    // The free sky tells what the largest load is made of, or the load of the owner that the reader chose.
    const alone = ruler && p.places.filter((x) => x.high > most.high - 1e-9).length === 1
    const told = chosen ?? (alone ? most : undefined)
    if (told) {
      const list = holdings(c, {
        name: told.load.item.name,
        balls: told.load.balls,
        skies: skiesOf(p, taken, head + 14),
        m: sized ? m : undefined,
        least: chosen ? 1 : 4,
      })
      if (list) above.push(list)
    }
    c.add(above)
    legend(c, q, m, p.scale)
    report(c, q, { m, sized, shown: p.places.map((x) => x.load), others: p.others, chosen: chosen?.load })
    c.description =
      'A stage with ' +
      count(p.places.length, 'juggler') +
      '. The balls above each one are the capabilities of that ' +
      wordOf(c) +
      levelEnd(c.atlas) +
      '. ' +
      (q.free.length
        ? 'On the floor lie ' + shownCount(q.atlas, countOf(q.free)) + ' without ' + an(wordOf(c)) + '.'
        : 'No ball lies on the floor.')
  },
})

/** The free places above the storms, from each juggler to each other one. */
function skiesOf(p: Plan, taken: Taken, top: number) {
  const { places, pitch } = p
  return places.flatMap((a, i) =>
    places.slice(i).map((b) => {
      const x = a.x - pitch / 2 + 10,
        width = b.x - a.x + pitch - 20
      const under = taken.boxes.filter((q) => q.x < x + width && q.x + q.width > x)
      return { x, y: top, width, height: Math.min(...under.map((q) => q.y)) - top - 14 }
    }),
  )
}

/** The boxes of the two hands, so that no name covers them. */
const handsOf = (p: Plan, x: number) =>
  [-1, 1].map((k) => ({
    x: x + (k * p.width) / 2 - p.body * 0.06 - (k > 0 ? p.body * 0.05 : 0),
    y: p.floor - p.body * 1.01,
    width: p.body * 0.17,
    height: p.body * 0.2,
  }))

/** What the floor tells below a name: the load that is not the height, and the number of solid balls. */
function linesOf(
  band: Band,
  rule: Rule | undefined,
  balls: readonly Ball[],
  m: Bound | undefined,
  sized: boolean,
) {
  const lines: string[] = []
  const parts = balls.flatMap((b) => b.parts)
  if (band.other && m && adds(m))
    lines.push(
      sized
        ? count(parts.length, 'capability')
        : parts.every((p) => p.money === undefined)
          ? m.label + ' not known'
          : (m.unit ? '' : m.label + ' ') + m.text(sum(balls.map((b) => b.size))),
    )
  const weak = parts.filter((p) => p.weak).length
  // A hole in the data is not a small gap.
  const known = parts.filter((p) => p.weak !== undefined).length
  if (band.weak && rule)
    lines.push(
      known
        ? decimal(weak) +
            (!weak && known < parts.length ? ' known ' : ' ') +
            (weak === 1 ? rule.one : rule.many)
        : rule.unknown,
    )
  return lines
}

/** The owners with less than the ones on the stage: a small group, with numbers and without balls. */
function crowd(c: Context, t: Tones, p: Plan, band: Band, sized: boolean, m: Bound | undefined): Mark[] {
  const step = p.width * 0.2
  const loads = p.others.map((l) => loadOf(l, sized))
  const [a, b] = [Math.min(...loads), Math.max(...loads)]
  const each = (a === b ? decimal(a) : decimal(a) + ' to ' + decimal(b)) + ' each'
  const balls = p.others.flatMap((l) => l.balls)
  const all = new Set(balls.flatMap((b) => b.parts)).size
  return [
    ...[-1, 1, 0].flatMap((k) =>
      juggler(
        p.crowd + k * step * 1.5,
        p.floor,
        p.body * (k ? 0.72 : 0.8),
        p.width * 0.26,
        t,
        k ? 0.62 : 0.42,
      ),
    ),
    ...caption(c, t, band, {
      x: p.crowd,
      y: p.floor,
      width: p.pitch - 6,
      name: decimal(p.others.length) + ' others',
      lines: [
        band.other || band.weak ? each : '',
        band.other && band.weak ? (sized && m ? m.unit : count(all, 'capability')) : '',
      ].filter(Boolean),
      balls,
      groups: 0,
    }),
  ]
}

/** The place without a juggler: the balls on the floor, their number and the groups that they come from. */
function nobody(
  c: Context,
  t: Tones,
  p: Plan,
  q: Loads,
  band: Band,
  m: Bound | undefined,
  ball: ReturnType<typeof painter>,
  wish: boolean,
): Mark[] {
  const e = p.empty!
  const size = c.width < 1000 ? 11 : 13
  const step = size * 1.42
  const word = wordOf(c)
  const mid = { 'text-anchor': 'middle' }
  // Some capabilities have their own names here. With more of them, their groups are a shorter list.
  const free = q.free.flatMap((b) => b.parts)
  const own = free.length <= 8
  // The number has the same unit as the numbers above the jugglers, when the data has it.
  const money = sum(q.free.map((b) => b.size))
  const sized = wish && money > 0
  const load = sized ? money : free.length
  const what = 'without ' + an(word)
  const unit = sized ? m!.unit.trim() : ''
  const rows = own
    ? free.map((b) => ({ name: b.node.short, number: '', part: undefined }))
    : groupsOf(q.free, sized).map((x) => ({ name: x.group.short, number: ' ' + decimal(x.load), part: x }))
  const big = clamp(e.width * 0.24, 26, 56)
  /** The width of the light at a height. */
  const wide = (y: number) => 16 + (e.width * 0.96 - 16) * (y / p.floor) - 10
  /** The height of the number when this many rows are below it. The text stands on the heap. */
  const topOf = (k: number) => {
    const lines = k + Number(k > 0 && k < rows.length) + Number(!!unit)
    return p.floor - e.high - 14 - (lines + 1) * step - (lines ? size : 0) - big * 0.1
  }
  // With less room, the list is shorter.
  let k = rows.length
  const long = c.text.width(rows[0].name + rows[0].number, size)
  while (k > 0 && (topOf(k) - big < c.height * 0.2 || long > wide(topOf(k) + 2.4 * step) * 1.25)) k--

  const names = namesOf(c, e.balls, { x: e.x, y: p.floor, side: e.width / 2 })
  let y = topOf(k)
  const marks = [
    ...e.balls.map((b) => ball(b, e.x, p.floor, names.inside.get(b))),
    c.label(e.x, y, decimal(load), big, {
      ...mid,
      'font-weight': 700,
      'letter-spacing': '-0.02em',
    }),
  ]
  y += step * 0.1
  for (const text of [unit, what].filter(Boolean))
    marks.push(c.label(e.x, (y += step), text, size, { ...mid, 'font-weight': 700 }))
  y += size * 0.6
  for (const r of rows.slice(0, k)) {
    y += step
    const text = c.text.cut(r.name, size, wide(y) - c.text.width(r.number, size, 700))
    marks.push(
      r.part
        ? groupRow(c, r.part, { x: e.x, y, size, text, load: r.number.trim(), middle: true })
        : c.label(e.x, y, text, size, mid),
    )
  }
  const rest = rows.length - k
  if (k && rest)
    marks.push(
      c.label(
        e.x,
        y + step,
        'and ' + (own ? decimal(rest) + ' more' : groupText(c, rest, 'other ')),
        size,
        {
          ...mid,
          fill: c.quiet,
        },
      ),
    )
  marks.push(
    ...caption(c, t, band, {
      x: e.x,
      y: p.floor,
      width: e.width - 10,
      name: word === 'owner' ? 'Nobody' : 'No ' + word,
      lines: linesOf(band, q.rule, q.free, m, sized),
      balls: q.free,
      groups: 0,
    }),
  )
  return marks
}

function legend(c: Context, q: Loads, m: Bound | undefined, scale: number) {
  c.domainLegend()
  const ink = c.shade(c.quiet, 0.1)
  const art = (label: string, ...marks: Mark[]) =>
    c.legends.push({ type: 'art', label, width: 16, height: 24, marks })
  const balls = [...q.free, ...q.all.flatMap((l) => l.balls)]
  const higher = balls.some((b) => b.parts.length > 1)
  if (q.rule) {
    const { many, text, not, most } = q.rule
    const solid = higher ? most : many[0].toUpperCase() + many.slice(1)
    const all = q.parts.every((p) => p.weak !== undefined)
    art(
      (all ? solid : solid.replace('parts', 'known parts')) + ': ' + text,
      circle(8, 11.5, 6, { fill: ink }),
    )
    art(
      higher ? 'Half or fewer' : not,
      circle(8, 11.5, 5, { fill: c.tint(ink, 0.7), stroke: ink, 'stroke-width': 2 }),
    )
    if (balls.some((b) => b.weak === undefined))
      art('Not known', circle(8, 11.5, 6, { fill: c.tint(ink, 0.55) }))
  }
  if (balls.some((b) => b.owners > 1))
    art(
      'More than one ' + wordOf(c) + (higher || adds(m) ? ': each has a part' : ''),
      circle(8, 11.5, 6, { fill: ink }),
      line(2.5, 15, 13.5, 15, { stroke: c.ground, 'stroke-width': 1.4 }),
    )
  if (m) {
    // A round value whose ball fits in the legend, when the data has balls of this size.
    const value = Math.min(m.high, nice((11 / scale) ** 2 / 2))
    const least = Math.min(...q.all.flatMap((l) => l.balls.map((b) => b.size)).filter(Boolean))
    const known = value >= least
    const r = known ? radiusOf(value, scale) : 9
    c.legends.push({
      type: 'art',
      label: known ? m.label + ' ' + m.text(value) : 'Area: ' + m.label.toLowerCase(),
      width: 2 * r,
      height: 24,
      marks: [circle(r, 12, r, { fill: ink })],
    })
  } else if (higher) art('Area: number of capabilities', circle(8, 11.5, 6, { fill: ink }))
}
