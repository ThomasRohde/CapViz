import { circle, g, n, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { blob, clamp, draw, random, range, shared, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import type { Node } from '../model/types.js'
import { halo, lower, rowsOf } from './parts.js'
import { defineView } from './view.js'
import { groundOf } from '../scene/theme.js'

const rad = (a: number) => (a * Math.PI) / 180

/** Where a beam hangs, and how much it turns when the two weights do not agree. */
function balance(xs: number[], load: number[], fair: number[], force: number, most: number) {
  const L = sum(load) || 1,
    F = sum(fair) || 1
  const hang = sum(xs.map((x, i) => x * fair[i])) / F
  const pull = sum(xs.map((x, i) => x * load[i])) / L - hang
  const half = (xs[xs.length - 1] - xs[0]) / 2 || 1
  return { hang, angle: clamp((pull / half) * force, -most, most) }
}
function beam(fx: number, fy: number, xs: number[], angle: number, sag: number) {
  const c = Math.cos(rad(angle)),
    s = Math.sin(rad(angle))
  const half = Math.max(1, ...xs.map((x) => Math.abs(x - fx)))
  const at = (x: number): Point => {
    const u = x - fx,
      v = sag * (u / half) ** 2
    return [fx + u * c - v * s, fy + u * s + v * c]
  }
  const x0 = Math.min(fx, xs[0]),
    x1 = Math.max(fx, xs[xs.length - 1])
  return {
    at,
    d: draw(
      range(25).map((i) => at(x0 + ((x1 - x0) * i) / 24)),
      false,
    ),
  }
}
/** A flat metal shape with the area that the measure asks for. */
function plate(size: number, seed: string) {
  const r = random(seed)
  const k = Math.sqrt(size / 2.05),
    w = k * (1 + 0.25 * r()),
    h = size / 2.05 / w
  const lean = (r() - 0.5) * 0.7
  return {
    h,
    d: blob([
      [0, -h],
      [w * 0.75, -h * 1.02],
      [w * 1.12, h * lean * 0.3],
      [w * (0.55 + lean * 0.5), h * 0.98],
      [-w * 0.3, h * (1.06 - lean * 0.2)],
      [-w * 1.08, h * (0.35 + lean * 0.3)],
      [-w * 0.82, -h * 0.72],
    ]),
  }
}

export const mobile = defineView({
  id: 'mobile',
  title: 'Mobile',
  question: 'Does the money follow the strategy?',
  family: 'strategy',
  guide:
    'Each shape is a group. Its area shows the money. Each beam hangs from its strategic centre. If the money agrees with the strategy, the beam is level. The low side gets more money than its importance.',
  ground: (t) => groundOf(t, '#F1F5F6'),
  channels: [
    {
      key: 'size',
      label: 'Load',
      kind: 'measure',
      roles: ['cost', 'people'],
      any: true,
      hint: 'Add an amount, such as cost.',
    },
    {
      key: 'weight',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance', 'advantage'],
      any: true,
      hint: 'Add the strategic importance.',
    },
  ],
  draw(c) {
    const size = c.measure('size'),
      weight = c.measure('weight')
    const { domains, groups, leaves } = c.atlas
    const load = (x: Node) => sum(x.leaves.map((l) => size.of(l) ?? 0))
    const fair = (x: Node) => sum(x.leaves.map((l) => Math.max(0.05, weight.of(l) ?? 0)))
    const all = load({ leaves } as Node) || 1,
      even = fair({ leaves } as Node)
    const share = domains.map((d) => ({ d, load: load(d) / all, fair: fair(d) / even }))
    const of = domains.map((d) => groups.filter((q) => q.domain === d))
    const wide = c.width / domains.length
    const lanes = wide < 105 || (wide < 135 && c.height > 700) ? 2 : 1
    const rows = rowsOf(
      domains.map(() => 1),
      lanes,
    )
    const high = c.height / lanes
    const wires: Mark[] = [],
      shadows: Mark[] = [],
      shapes: Mark[] = [],
      labels: Mark[] = []
    const wire = (d: string, w: number) =>
      path(d, { fill: 'none', stroke: c.ink, 'stroke-width': w, 'stroke-linecap': 'round' })
    const taken: Box[] = []
    rows.forEach((row, lane) => {
      const y0 = lane * high
      const edge = 26
      const cell = (c.width - 2 * edge) / row.length
      const X = row.map((_, i) => edge + (i + 0.5) * cell)
      const k = Math.min(1.25, cell / 164, high / 720)
      const main = balance(
        X,
        row.map((i) => share[i].load),
        row.map((i) => share[i].fair),
        17,
        7,
      )
      const by = y0 + 22 * k
      const B = beam(main.hang, by, X, main.angle, 14 * k)
      wires.push(
        wire('M' + n(main.hang) + ' ' + n(lane ? y0 : y0 - 200) + 'V' + n(by), 2),
        ...(lane ? [wire('M' + n(main.hang - 26) + ' ' + n(y0) + 'h52', 3.2)] : []),
        wire(B.d, 3.2),
        circle(main.hang, by, 5, { fill: c.ink }),
      )
      const most = Math.max(...groups.map((q) => load(q)))
      const crowd = Math.max(...of.map((q) => q.length)) > 4 ? 0.6 : 1
      const unit = (Math.min((cell * 0.46) ** 2 / 0.62, high * high * 0.05) / most) * crowd
      row.forEach((di, i) => {
        const d = domains[di],
          hue = c.color(d)
        const [bx, byy] = B.at(X[i])
        const yy = byy + (i % 2 ? 0.24 : 0.118) * high
        const count = of[di].length
        const step = Math.min(58 * k, (cell * 0.72) / Math.max(1, count - 1))
        const xs = range(count).map((j) => (j - (count - 1) / 2) * step)
        const b = balance(xs, of[di].map(load), of[di].map(fair), 34, 24)
        const at = xs.map((x) => bx + x - b.hang)
        const D = beam(bx, yy, at, count > 1 ? b.angle : 0, 8 * k)
        wires.push(
          wire('M' + n(bx) + ' ' + n(byy) + 'V' + n(yy), 1.8),
          wire(D.d, 2.4),
          circle(bx, yy, 3.6, { fill: c.ink }),
        )
        const name = c.text.place(d.short, {
          width: cell * 0.62,
          height: 40,
          max: 16 * Math.min(1.1, Math.max(0.8, k)),
          min: 9,
          weight: 700,
          lines: 2,
        })
        const small = Math.max(10, 13 * Math.min(1, k))
        const shares = [
          Math.round(share[di].load * 100) + '% of ' + lower(size.label),
          Math.round(share[di].fair * 100) + '% of importance',
        ]
        const long = Math.max(name.width, ...shares.map((t) => c.text.width(t, small)))
        const left = Math.min(bx + 9, c.width - long - 2)
        const box = { x: left, y: byy + 8, width: long, height: name.height + small * 2.6 }
        labels.push(
          c.cap(
            d,
            box,
            { 'data-group': 1 },
            c.lines(left, byy + 12 + name.size, name.lines, name.size, name.leading, {
              'font-weight': 700,
              ...halo(c.ground),
            }),
            c.lines(left, byy + 14 + name.height + small, shares, small, small * 1.18, {
              fill: c.quiet,
              ...halo(c.ground),
            }),
          ),
        )
        // Strings have different lengths, so that wide shapes do not touch.
        const tiers = [
          [0, 2, 1, 1.5, 0.5, 2.5],
          [1, 0, 2, 0.5, 1.5, 2.5],
          [0, 1, 2, 0.5, 1.5, 2.5],
        ][i % 3]
        const room = y0 + high - yy - 24
        of[di].forEach((group, j) => {
          const [gx, gy] = D.at(at[j])
          const f = plate(Math.max(60, load(group) * unit), group.id)
          const label = c.text.place(group.short, {
            width: Math.max(70, cell * 0.58),
            height: 32,
            max: 14 * Math.min(1.1, Math.max(0.75, k)),
            min: 9,
            weight: 600,
            lines: 2,
          })
          const half = Math.max(f.h, label.width / 2)
          const place = (tier: number) => {
            const long = clamp(
              0.05 * high + room * 0.36 * tier,
              12,
              Math.max(14, y0 + high - gy - f.h * 2 - 40),
            )
            const box = { x: gx - half, y: gy + long, width: half * 2, height: f.h * 2 + label.height + 8 }
            return { long, box, clash: sum(taken.map((t) => shared(t, box))) }
          }
          const first = count === 1 ? 1 : tiers[j % 3] + (j > 2 ? 0.5 : 0)
          const { long, box } = [first, ...tiers]
            .map(place)
            .reduce((a, b) => (b.clash < a.clash - 1 ? b : a))
          taken.push(box)
          const cy = gy + long + f.h
          wires.push(wire('M' + n(gx) + ' ' + n(gy) + 'V' + n(gy + long + 4), 1.3))
          shadows.push(
            path(f.d, {
              transform: 'translate(' + n(gx + 22 * k) + ' ' + n(cy + 20 * k) + ')',
              fill: c.ink,
              'fill-opacity': c.theme.dark ? 0.06 : 0.09,
            }),
          )
          shapes.push(
            c.cap(
              group,
              { x: gx - f.h, y: cy - f.h, width: f.h * 2, height: f.h * 2 + label.height },
              { 'data-group': 1 },
              g(
                { transform: 'translate(' + n(gx) + ' ' + n(cy) + ')' },
                path(f.d, { fill: hue }),
                circle(0, -f.h + 7, 1.8, { fill: '#FFFFFF' }),
              ),
              c.lines(gx, cy + f.h + 5 + label.size, label.lines, label.size, label.leading, {
                'text-anchor': 'middle',
                'font-weight': 600,
                ...halo(c.ground),
              }),
            ),
          )
        })
      })
    })
    c.add(shadows, wires, shapes, labels)
    const diff = share.map((q) => ({ ...q, d: q.d, more: q.load - q.fair })).sort((a, b) => b.more - a.more)
    const text = (v: number) => Math.round(v * 100) + '%'
    const high1 = diff[0],
      low1 = diff[diff.length - 1]
    if (high1.more > 0.02)
      c.find(
        high1.d.name +
          ' gets more than its importance: ' +
          text(high1.load) +
          ' of the ' +
          lower(size.label) +
          ' for ' +
          text(high1.fair) +
          ' of the importance.',
        [high1.d],
      )
    if (low1.more < -0.02)
      c.find(
        low1.d.name +
          ' gets less: ' +
          text(low1.load) +
          ' of the ' +
          lower(size.label) +
          ' for ' +
          text(low1.fair) +
          ' of the importance.',
        [low1.d],
      )
    if (!c.findings.length) c.find('The money agrees with the strategy in all domains.')
    c.description =
      'A hanging mobile. A beam turns where ' +
      lower(size.label) +
      ' and ' +
      lower(weight.label) +
      ' do not agree.'
  },
})
