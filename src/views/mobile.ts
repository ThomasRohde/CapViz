import { allLevels, eachOf, groupCount, shareOf } from '../model/count.js'
import { circle, g, n, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { blob, clamp, draw, random, range, shared, sum } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import type { Node } from '../model/types.js'
import { belowZero, halo, known, lower, rowsOf } from './parts.js'
import { shareLacking } from './unknown.js'
import { decimal, defineView } from './view.js'
import type { Bound } from './view.js'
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
  least: 500,
  guide:
    'Each shape is a group. Its area shows the money. Each beam hangs from its strategic centre. If the money agrees with the strategy, the beam is level. The low side gets more money than its importance.',
  ground: (t) => groundOf(t, '#F1F5F6'),
  limit: 100,
  counts: 'groups',
  channels: [
    {
      key: 'size',
      label: 'Load',
      kind: 'measure',
      roles: ['cost', 'people'],
      hint: 'Add an amount, such as cost.',
    },
    {
      key: 'weight',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance', 'advantage'],
      hint: 'Add the strategic importance.',
    },
  ],
  draw(c) {
    const size = c.measure('size'),
      weight = c.measure('weight')
    const { domains, groups, leaves } = c.atlas
    const load = (x: Node) => sum(x.leaves.map((l) => size.of(l) ?? 0))
    // A visible capability can stand for many, so the importance comes from those at the lowest level.
    const full = allLevels(c.atlas)
    const inside = (nodes: readonly Node[]) => nodes.flatMap((l) => full.find(l.id)?.leaves ?? [])
    const rate = (l: Node) => full.number(weight.id, l)
    // A capability without an importance counts as the mean of its neighbours. Without that, a domain with holes in
    // its data looks as if it had no strategic value.
    const means = new Map<Node | undefined, number | undefined>()
    const typical = (nodes: readonly Node[], key?: Node) => {
      if (!means.has(key)) {
        const own = nodes.map(rate).filter((v): v is number => v !== undefined)
        means.set(key, own.length ? sum(own) / own.length : undefined)
      }
      return means.get(key)
    }
    const usual = (l: Node) =>
      Math.max(
        0.05,
        rate(l) ??
          typical(l.group.leaves, l.group) ??
          typical(l.domain.leaves, l.domain) ??
          typical(full.leaves) ??
          0,
      )
    const fair = (x: Node) => sum(inside(x.leaves).map(usual))
    const all = load({ leaves } as Node) || 1,
      even = fair({ leaves } as Node)
    // A group without a known amount is not a light one. It hangs as if its amount agrees with its importance.
    const lost = full.leaves.filter((l) => full.number(size.id, l) === undefined)
    const amount = (lost.length ? 'known ' : '') + lower(size.label)
    const has = (x: Node, m: Bound) => x.leaves.some((l) => m.of(l) !== undefined)
    const loads = (nodes: readonly Node[]) => {
      const own = nodes.filter((x) => has(x, size))
      if (own.length === nodes.length) return nodes.map(load)
      const part = sum(own.map(fair)) / (sum(own.map(load)) || 1)
      return nodes.map((x) => (has(x, size) ? load(x) * part : fair(x)))
    }
    const share = domains.map((d) => ({
      d,
      load: load(d) / all,
      fair: fair(d) / even,
      sized: has(d, size),
      rated: has(d, weight),
    }))
    const of = domains.map((d) => groups.filter((q) => q.domain === d))
    // One beam needs columns that are wide enough for a name, and strings that are long enough.
    const good = (n: number) =>
      Math.min(1, (c.width - 52) / Math.ceil(domains.length / n) / 118) * Math.min(1, c.height / n / 340)
    const lanes = range(Math.min(6, domains.length)).reduce(
      (a, i) => (good(i + 1) > good(a) + 0.02 ? i + 1 : a),
      1,
    )
    // With many groups in one domain, the shapes hang in two columns below their beam.
    const many = Math.max(...of.map((q) => q.length)) > 5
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
        lost.length ? loads(row.map((i) => domains[i])) : row.map((i) => share[i].load),
        row.map((i) => share[i].fair),
        17,
        7,
      )
      let by = y0 + 22 * k
      let B = beam(main.hang, by, X, main.angle, 14 * k)
      // The high end of a long beam needs room for the name below it.
      const highest = Math.min(...X.map((x) => B.at(x)[1]))
      if (highest < y0 + 4) {
        by += y0 + 4 - highest
        B = beam(main.hang, by, X, main.angle, 14 * k)
      }
      wires.push(
        wire('M' + n(main.hang) + ' ' + n(lane ? y0 + 4 : -200) + 'V' + n(by), 2),
        wire(B.d, 3.2),
        circle(main.hang, by, 5, { fill: c.ink }),
      )
      // Each beam below the first one hangs from its own hook.
      if (lane) wires.push(wire('M' + n(main.hang - 16) + ' ' + n(y0 + 4) + 'h32', 3.2))
      const top = Math.max(...groups.map((q) => load(q)))
      const crowd = Math.max(...of.map((q) => q.length)) > 4 ? 0.6 : 1
      const tier = (high * 0.68) / Math.ceil(Math.max(...of.map((q) => q.length)) / 2)
      const unit = many
        ? (Math.min(cell * 0.2, tier * 0.3) ** 2 * 2.05) / top
        : (Math.min((cell * 0.46) ** 2 / 0.62, high * high * 0.024) / top) * crowd
      // The two shares have the same form in all domains. Without room, they are in the tooltip only.
      const small = Math.max(10, 13 * Math.min(1, k))
      const forms = [' of ', ' '].map((of) => (q: (typeof share)[number]) => [
        q.sized ? Math.round(q.load * 100) + '%' + of + amount : lower(size.label) + ' ?',
        q.rated ? Math.round(q.fair * 100) + '%' + of + 'importance' : 'importance ?',
      ])
      // The last name has the least room: from its string to the edge of the drawing.
      const side = cell / 2 + edge - 11,
        room = Math.min(cell - 12, side)
      const form =
        forms.find((f) => share.every((q) => f(q).every((t) => c.text.width(t, small) < room))) ??
        (() => [])
      row.forEach((di, i) => {
        const d = domains[di],
          hue = c.color(d)
        const [bx, byy] = B.at(X[i])
        const name = c.text.place(d.short, {
          width: Math.min(cell * 0.62, side),
          height: 40,
          max: 16 * Math.min(1.1, Math.max(0.8, k)),
          min: 9,
          weight: 700,
          lines: 2,
        })
        const shares = form(share[di])
        const under = byy + 14 + name.height + small * 1.2 * shares.length + 8
        const long = Math.max(name.width, ...shares.map((t) => c.text.width(t, small)))
        const count = of[di].length
        const step = Math.min(Math.max(58 * k, 62), (cell * (many ? 0.84 : 0.72)) / Math.max(1, count - 1))
        const xs = range(count).map((j) => (j - (count - 1) / 2) * step)
        const b = balance(xs, loads(of[di]), of[di].map(fair), 34, 24)
        const at = xs.map((x) => bx + x - b.hang)
        // The raised side of the beam stays below the words.
        const turn = count > 1 ? b.angle : 0
        const level = beam(bx, 0, at, turn, 8 * k)
        const rise = -Math.min(0, ...at.map((x) => level.at(x)[1]))
        const yy = Math.max(under + rise, byy + (i % 2 ? 0.24 : 0.118) * high)
        const D = beam(bx, yy, at, turn, 8 * k)
        wires.push(
          wire('M' + n(bx) + ' ' + n(byy) + 'V' + n(yy), 1.8),
          wire(D.d, 2.4),
          circle(bx, yy, 3.6, { fill: c.ink }),
        )
        const left = Math.min(bx + 9, c.width - long - 2)
        const box = {
          x: left,
          y: byy + 8,
          width: long,
          height: name.height + 4 + small * 1.2 * shares.length,
        }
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
          const sized = has(group, size)
          const f = plate(Math.max(60, (sized ? load(group) : top * 0.12) * unit), group.id)
          const label = c.text.place(group.short, {
            width: many ? cell * 0.43 : Math.max(70, cell * 0.58),
            height: many ? Math.max(12, tier * 0.42) : 32,
            max: many ? 12 : 14 * Math.min(1.1, Math.max(0.75, k)),
            min: many ? Math.min(9, Math.max(7.5, tier * 0.16)) : 9,
            weight: 600,
            lines: 2,
          })
          const half = Math.max(f.h, label.width / 2)
          const most = Math.max(14, y0 + high - gy - f.h * 2 - (many ? label.height + 10 : 40))
          const at0 = (long: number) => ({
            long,
            box: { x: gx - half, y: gy + long, width: half * 2, height: f.h * 2 + label.height + 8 },
          })
          let hung
          if (many) {
            const lines = Math.ceil(count / 2)
            const line = (j % lines) + (j < lines ? 0 : 0.5)
            hung = at0(clamp((line * (y0 + high - yy - 12)) / (lines + 0.5) + 12, 10, most))
          } else {
            const place = (tier: number) => {
              const it = at0(clamp(0.05 * high + room * 0.36 * tier, 12, most))
              return { ...it, clash: sum(taken.map((t) => shared(t, it.box))) }
            }
            const first = count === 1 ? 1 : tiers[j % 3] + (j > 2 ? 0.5 : 0)
            hung = [first, ...tiers].map(place).reduce((a, b) => (b.clash < a.clash - 1 ? b : a))
          }
          const { long, box } = hung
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
                path(
                  f.d,
                  sized
                    ? { fill: hue, stroke: c.rim(hue) }
                    : { fill: c.ground, stroke: hue, 'stroke-width': 1.6, 'stroke-dasharray': '4 3' },
                ),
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
    const holes = full.leaves.filter((l) => rate(l) === undefined)
    if (groups.some((q) => !has(q, size)))
      c.legends.push({
        type: 'items',
        items: [{ label: `No ${lower(size.label)} is known`, color: c.quiet, shape: 'dash' }],
      })
    // Only a domain with both values can get more or less than its importance.
    const sure = share.filter((q) => q.sized && q.rated)
    const diff = (sure.length > 1 || sure.length === share.length ? sure : [])
      .map((q) => ({ ...q, d: q.d, more: q.load - q.fair }))
      .sort((a, b) => b.more - a.more)
    const text = (v: number) => Math.round(v * 100) + '%'
    const high1 = diff[0],
      low1 = diff[diff.length - 1]
    const debt = belowZero(full.leaves, size)
    if (high1?.more > 0.02 && !debt)
      c.find(
        high1.d.name +
          ' gets more than its importance: ' +
          text(high1.load) +
          ' of the ' +
          amount +
          ' for ' +
          text(high1.fair) +
          ' of the importance.',
        [high1.d],
      )
    if (low1?.more < -0.02 && !debt)
      c.find(
        low1.d.name +
          ' gets less: ' +
          text(low1.load) +
          ' of the ' +
          amount +
          ' for ' +
          text(low1.fair) +
          ' of the importance.',
        [low1.d],
      )
    // A beam shows the domains. The groups below it can differ much more.
    if (groups.length > domains.length) {
      const [first] = groups
        .filter((q) => !q.implicit && has(q, size) && has(q, weight))
        .map((q) => ({ q, load: load(q) / all, fair: fair(q) / even }))
        .sort((a, b) => b.load - b.fair - (a.load - a.fair))
      const exact = (v: number) => decimal(v * 100) + '%'
      if (first && first.load - first.fair > 0.01 && groups.length > 30)
        c.find(
          `Of the groups, ${first.q.short} gets the most above its importance: ${exact(first.load)} of the ${amount} for ${exact(first.fair)}.`,
          [first.q],
        )
    }
    if (!c.findings.length)
      c.find(
        diff.length
          ? `The money agrees with the strategy in each ${c.top}${sure.length < share.length ? ' with both values' : ''}.`
          : `No two ${c.top}s have both values, so nobody can compare the money with the strategy.`,
      )
    if (holes.length)
      c.find(
        `For ${shareOf(full, holes.length)}, the importance is not known. ` +
          (holes.length === 1
            ? 'It counts as the mean of its group.'
            : 'They count as the mean of their group.'),
        [...new Set(holes.flatMap((l) => c.atlas.visible(l.id) ?? []))],
      )
    if (lost.length)
      c.find(
        shareLacking(
          full,
          lost.length,
          lower(size.label),
          `, so the percentages do not have ${lost.length === 1 ? 'it' : 'them'}`,
        ),
        lost,
      )
    c.description =
      'A hanging mobile with a shape for ' +
      eachOf(groupCount(c.atlas)) +
      '. A beam turns where ' +
      lower(size.label) +
      ' and ' +
      lower(weight.label) +
      ' do not agree.'
  },
})
