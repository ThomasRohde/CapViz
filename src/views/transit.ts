import { atLevel, levelEnd } from '../model/count.js'
import type { Item } from '../model/types.js'
import { circle, path, rect } from '../scene/node.js'
import { overlap, rounded } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { metro } from '../scene/metro.js'
import { border, halo, known, lower } from './parts.js'
import { insideLacking } from './unknown.js'
import { count, defineView, list } from './view.js'
import type { Data } from './view.js'

/** Journeys in order. A journey with times is for the score, unless there is no other. */
export function lines(data: Data): Item[] {
  const items = data.set('journeys')?.items.filter((i) => i.nodes.length > 1) ?? []
  const plain = items.filter((i) => i.steps.every((s) => s.start === undefined))
  return (plain.length ? plain : items).slice(0, 12)
}
/** The journeys with more than one capability that have no line here. */
const others = (data: Data) => {
  const shown = new Set(lines(data))
  return data.set('journeys')?.items.filter((i) => i.nodes.length > 1 && !shown.has(i)) ?? []
}
const stations = (item: Item) => {
  const steps = item.steps.some((s) => s.start !== undefined)
    ? [...item.steps].sort((a, b) => (a.start ?? 0) - (b.start ?? 0))
    : item.steps
  const seen = new Set<string>()
  return steps.map((s) => s.node.id).filter((id) => !seen.has(id) && seen.add(id))
}

export const transit = defineView({
  id: 'transit',
  title: 'Transit map',
  question: 'How does value flow through the capabilities?',
  family: 'connection',
  least: 520,
  guide:
    'Each line is a journey. Each station is a capability. A large station with a number is on that many journeys, so a fault there can touch them all. A yellow station is weak.',
  limit: 80,
  // The stations on the map, not the capabilities of the model.
  counts: (data) => new Set(lines(data).flatMap((i) => i.nodes)).size,
  channels: [
    {
      key: 'journeys',
      label: 'Journeys',
      kind: 'set',
      roles: ['journeys', 'products'],
      hint: 'Add a set of journeys. Each journey lists its capabilities in order.',
    },
    {
      key: 'value',
      label: 'Weak stations',
      kind: 'measure',
      roles: ['maturity'],
      optional: true,
      hint: 'Add the maturity.',
    },
  ],
  params: (data) => [
    {
      key: 'journey',
      label: 'Journey',
      type: 'choice',
      options: [{ value: '', label: 'All' }, ...lines(data).map((i) => ({ value: i.id, label: i.name }))],
      default: '',
    },
  ],
  draw(c) {
    const items = lines(c)
    const value = c.maybe('value')
    const byId = new Map(c.atlas.leaves.map((l) => [l.id, l]))
    const names = items.map((i) => i.name)
    const side = Math.min(c.width * 0.16, 34 + Math.max(...names.map((s) => c.text.width(s, 15, 700))))
    const area = c.width - side
    const plan = c.keep('metro' + c.set('journeys')?.id, () =>
      metro(items.map(stations), Math.max(6, Math.floor(area / 74))),
    )
    const pitch = area / plan.columns
    const high = c.height / items.length
    // Two lines need room between them for the names of both.
    if (c.width < 1000 && high < 62) c.enlarge = Math.min(1.5, 62 / high)
    const thick = Math.min(high > 140 && pitch > 110 ? 15 : 11, high * 0.11)
    const picked = items.findIndex((i) => i.id === c.param('journey'))
    const X = (col: number) => side + (col + 0.5) * pitch
    const Y = (row: number) => (row + 0.56) * high
    const slot = Math.min(thick + 3, (pitch * 0.5) / Math.max(1, items.length - 1))
    const between = (col: number, l: number) =>
      X(col) + pitch / 2 + (plan.rows[l] - (items.length - 1) / 2) * slot
    const uprights: Box[] = []
    const color = (i: Item) => c.member(i)
    const paths = plan.routes.map((route, l) => {
      const lane = Y(plan.rows[l])
      const pts: Point[] = []
      const at = (s: number): Point => {
        const stop = plan.stops[s]
        return [X(stop.column), Y(stop.row) + stop.lines.find((q) => q.line === l)!.port * (thick + 1.5)]
      }
      const go = (x: number, y: number) => {
        const [, y0] = pts[pts.length - 1]
        if (Math.abs(y0 - y) < 0.1) return
        pts.push([x, y0], [x, y])
        if (Math.abs(y0 - y) > high * 0.3)
          uprights.push({ x: x - thick / 2, y: Math.min(y0, y), width: thick, height: Math.abs(y0 - y) })
      }
      route.forEach((s, i) => {
        const p = at(s)
        if (i) {
          const from = plan.stops[route[i - 1]].column,
            to = plan.stops[s].column
          if (to - from > 1) go(between(from, l), lane)
          go(between(to - 1, l), p[1])
        }
        pts.push(p)
      })
      return { pts, start: at(route[0]), lane }
    })
    const faded = (l: number) => picked >= 0 && picked !== l
    const draw = (l: number) => {
      const { pts, start, lane } = paths[l]
      const hue = color(items[l])
      return [
        path(
          rounded(
            Math.abs(lane - start[1]) < high * 0.3
              ? [
                  [side - 10, lane],
                  [start[0], lane],
                ]
              : [[side - 10, lane], [start[0] - pitch / 2, lane], [start[0] - pitch / 2, start[1]], start],
            18,
          ),
          {
            fill: 'none',
            stroke: hue,
            'stroke-width': 2,
            'stroke-dasharray': '1 7',
            'stroke-linecap': 'round',
            opacity: faded(l) ? 0.15 : 0.8,
          },
        ),
        path(rounded(pts, 18), {
          fill: 'none',
          stroke: hue,
          'stroke-width': thick,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          opacity: faded(l) ? 0.13 : null,
        }),
      ]
    }
    const order = items.map((_, i) => i).sort((a, b) => Number(!faded(a)) - Number(!faded(b)))
    c.add(order.map(draw))
    const scores = value ? known(c.atlas.leaves, value) : []
    const limit = value
      ? -border(
          scores.map((s) => -s.value),
          -(value.low + (value.high - value.low) / 4),
        )
      : 0
    const weak = new Set(scores.filter((s) => s.value <= limit).map((s) => s.node.id))
    // A station without a value is not a strong one.
    const open = value
      ? [...new Set(plan.stops.map((s) => s.key))]
          .map((id) => byId.get(id)!)
          .filter((l) => value.of(l) === undefined)
      : []
    const grey = c.theme.dark ? '#7F939C' : '#B4C3CA'
    // A capability can stand on lines that do not meet. Each of its stations then shows the same number.
    const uses = new Map<string, Set<number>>()
    plan.stops.forEach((s) =>
      s.lines.forEach((q) => uses.set(s.key, (uses.get(s.key) ?? new Set()).add(q.line))),
    )
    const boxes: Box[] = []
    const small = plan.stops
      .map((stop) => ({ stop, hub: uses.get(stop.key)!.size > 1 }))
      .sort((a, b) => b.stop.lines.length - a.stop.lines.length || Number(b.hub) - Number(a.hub))
    const marks = small.map(({ stop, hub }) => {
      const node = byId.get(stop.key)!
      const x = X(stop.column)
      const ports = stop.lines.map((q) => q.port)
      const top = Y(stop.row) + Math.min(...ports) * (thick + 1.5),
        bottom = Y(stop.row) + Math.max(...ports) * (thick + 1.5)
      const r = hub ? thick * 1.15 : thick * 0.8
      const roomy = thick > 11 ? 2 : 0
      const max = Math.min((hub ? 15.5 : 14) + roomy, pitch * 0.17 + 3)
      const fit = c.text.place(node.short, {
        width: Math.min(150, pitch - 6),
        height: high * 0.42,
        max,
        min: 9,
        weight: hub ? 700 : 600,
        lines: 3,
      })
      // Above, below, then the same with the text at one side.
      const places = [0, -1, 1].flatMap((way) =>
        [top - r - 5 - fit.height, bottom + r + 4].map((y) => ({
          way,
          x: way < 0 ? x + r * 0.9 - fit.width : way > 0 ? x - r * 0.9 : x - fit.width / 2,
          y,
          width: fit.width,
          height: fit.height,
        })),
      )
      const bad = (b: Box & { way: number }) =>
        uprights.filter((u) => overlap(u, b, 2)).length * 2 +
        boxes.filter((u) => overlap(u, b, 3)).length * 5 +
        (b.way ? 0.5 : 0) +
        (b.y < 0 || b.y + b.height > c.height || b.x + b.width > c.width + 10 ? 9 : 0)
      const box = places.reduce((a, b) => (bad(b) < bad(a) ? b : a))
      boxes.push(box)
      const off = picked >= 0 && !stop.lines.some((q) => q.line === picked)
      return c.cap(
        node,
        { x: x - r, y: top - r, width: 2 * r, height: bottom - top + 2 * r },
        { opacity: off ? 0.2 : null },
        rect(x - r, top - r, 2 * r, bottom - top + 2 * r, {
          rx: r,
          fill: weak.has(node.id)
            ? '#FFC94D'
            : open.includes(node)
              ? grey
              : c.theme.dark
                ? '#EAF2F4'
                : '#FFFFFF',
          stroke: c.theme.dark ? '#0C1C24' : c.ink,
          'stroke-width': hub ? 4.4 : 3.4,
          'data-mark': 1,
        }),
        hub &&
          c.label(x, (top + bottom) / 2 + r * 0.42, String(uses.get(stop.key)!.size), r * 1.2, {
            'text-anchor': 'middle',
            'font-weight': 700,
            fill: '#102B35',
          }),
        c.lines(
          box.way < 0 ? box.x + box.width : box.way > 0 ? box.x : x,
          box.y + fit.size * 0.86,
          fit.lines,
          fit.size,
          fit.leading,
          {
            'text-anchor': box.way < 0 ? 'end' : box.way > 0 ? 'start' : 'middle',
            'font-weight': hub ? 700 : 600,
            ...halo(c.ground, 5),
          },
        ),
      )
    })
    c.add(marks)
    c.add(
      items.map((item, l) => {
        const y = Y(plan.rows[l])
        const hue = color(item)
        const name = c.text.place(item.name, {
          width: side - 40,
          height: 36,
          max: 15,
          min: 10,
          weight: 700,
          lines: 2,
        })
        const h = name.height + 14
        const on = picked === l
        return {
          tag: 'g',
          attrs: { 'data-set': 'journey=' + (on ? '' : item.id), opacity: faded(l) ? 0.45 : null },
          children: [
            rect(0, y - h / 2, side - 18, h, { rx: 8, fill: hue }),
            c.block(11, y, name, { 'text-anchor': 'start', 'font-weight': 700, fill: c.on(hue) }),
          ],
        }
      }),
    )
    if (value)
      c.legends.push({
        type: 'items',
        items: [
          {
            label: 'Weak station: ' + lower(value.label) + ' ' + value.text(limit) + ' or less',
            color: '#FFC94D',
            shape: 'dot',
          },
          ...(open.length
            ? [{ label: `No ${lower(value.label)} (${open.length})`, color: grey, shape: 'dot' as const }]
            : []),
        ],
      })
    c.legends.push({
      type: 'art',
      label: 'Station on 2 journeys or more',
      width: 24,
      height: 24,
      marks: [
        circle(12, 12, 9.5, {
          fill: c.theme.dark ? '#EAF2F4' : '#FFFFFF',
          stroke: c.theme.dark ? '#5B6D76' : c.ink,
          'stroke-width': 3.4,
        }),
        c.label(12, 16.2, '2', 12, { 'text-anchor': 'middle', 'font-weight': 700, fill: '#102B35' }),
      ],
    })
    const rest = others(c)
    const here = rest.length ? ' on this map' : ''
    const hubs = [...uses]
      .filter(([, u]) => u.size > 1)
      .sort((a, b) => b[1].size - a[1].size)
      .map(([k, u]) => ({ node: byId.get(k)!, n: u.size }))
    const most = hubs.filter((q) => q.n === hubs[0].n).map((q) => q.node)
    if (most.length)
      c.find(
        atLevel(
          c.atlas,
          list(most.map((x) => x.short)) +
            (most.length === 1 ? ' is on ' : ' are each on ') +
            (hubs[0].n < items.length
              ? hubs[0].n + ' of ' + items.length + ` journeys${here}. That is the most.`
              : items.length === 2
                ? `both journeys${here}.`
                : `all ${items.length} journeys${here}.`),
          true,
        ),
        most,
      )
    const risk = hubs.filter((q) => weak.has(q.node.id))
    if (risk.length)
      c.find(
        'Weak and on more than one journey: ' + list(risk.map((q) => q.node.short)) + '.',
        risk.map((q) => q.node),
      )
    const alone = plan.stops.filter((s) => weak.has(s.key) && uses.get(s.key)!.size === 1)
    if (alone.length && picked < 0) {
      const own = [...new Set(alone.map((s) => s.key))].map((id) => byId.get(id)!)
      c.find(
        (own.length === 1 ? 'The weak station is ' : 'Weak stations on one journey: ') +
          list(own.map((l) => l.short)) +
          (own.length === 1 ? ', on ' + items[alone[0].lines[0].line].name : '') +
          '.',
        own,
      )
    }
    if (!hubs.length) c.find('No capability' + levelEnd(c.atlas) + ' is on more than one journey.')
    if (picked >= 0) {
      const nodes = stations(items[picked]).map((id) => byId.get(id)!)
      const bad = nodes.filter((l) => weak.has(l.id))
      c.find(
        items[picked].name +
          ' has ' +
          count(nodes.length, 'station') +
          (bad.length ? '. Weak: ' + list(bad.map((l) => l.short)) + '.' : '.'),
        nodes,
      )
    }
    if (open.length)
      c.find(
        `For ${open.length < uses.size ? open.length + ' of ' + count(uses.size, 'station') : 'each station'}, the ${lower(value!.label)} is not known.`,
        open,
      )
    if (rest.length) {
      const timed = rest.every((i) => i.steps.some((s) => s.start !== undefined))
      c.find(
        `${count(rest.length, 'more journey')} ${rest.length === 1 ? 'is' : 'are'} not on this map: ${list(rest.map((i) => i.name))}.` +
          (timed
            ? ` ${rest.length === 1 ? 'It has' : 'They have'} times, and the view Score shows them.`
            : ''),
      )
    }
    const hidden = value && insideLacking(c, 'value')
    if (hidden) c.find(hidden)
    c.description =
      'A transit map with ' +
      count(items.length, 'journey') +
      ' and ' +
      count(uses.size, 'station') +
      '. Each station is a capability' +
      levelEnd(c.atlas) +
      '.'
  },
})
