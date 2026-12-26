import { atLevel, levelEnd } from '../model/count.js'
import type { Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { line, path, rect } from '../scene/node.js'
import { area, centroid, clamp, dense, draw, flow, overlap, shared } from '../scene/geometry.js'
import type { Box, Point, Polygon } from '../scene/geometry.js'
import { groundOf } from '../scene/theme.js'
import { boxIn } from '../scene/voronoi.js'
import { divideLand, island } from './land.js'
import { belowZero, lower } from './parts.js'
import { count, decimal, defineView, list } from './view.js'

/** Move boxes that cover each other up and down until they are apart. They stay in the drawing. */
function apart(boxes: Box[], width: number, height: number) {
  const gap = 4
  for (const b of boxes) b.x = clamp(b.x, 2, Math.max(2, width - b.width - 2))
  for (let moved = true, i = 0; moved && i < 60; i++) {
    moved = false
    for (const [k, a] of boxes.entries())
      for (const b of boxes.slice(k + 1)) {
        if (!overlap(a, b, gap - 0.1)) continue
        const [high, low] = a.y <= b.y ? [a, b] : [b, a]
        const step = (high.y + high.height + gap - low.y) / 2
        high.y = Math.max(2, high.y - step)
        low.y = Math.min(height - low.height - 2, low.y + step)
        moved = true
      }
  }
}

export const territory = defineView({
  id: 'territory',
  title: 'Territory map',
  question: 'Where does the money go?',
  family: 'strategy',
  least: 480,
  guide:
    'Land area shows the size of the measure. Each country is a domain. Thick lines are the borders of domains. Thin lines are the borders of groups. Point at a small area to see its name.',
  ground: (t) => groundOf(t, '#CFE2E8', '#0B2733'),
  limit: 200,
  channels: [
    {
      key: 'size',
      label: 'Land area',
      kind: 'measure',
      roles: ['cost', 'people'],
      hint: 'Add an amount, such as cost or the number of people.',
    },
    {
      // It has no role, so the land has the colours of the domains until somebody asks for this.
      key: 'color',
      label: 'Colour of the land',
      kind: 'measure',
      optional: true,
      hint: 'Add a score, such as maturity.',
    },
  ],
  draw(c) {
    const m = c.measure('size')
    const tone = c.maybe('color')
    const { domains, groups, leaves } = c.atlas
    const have = leaves.map((l) => m.of(l)).filter((v): v is number => v !== undefined && v > 0)
    const small = (have.length ? Math.min(...have) : 1) * 0.4
    const value = (l: (typeof leaves)[number]) => Math.max(small, m.of(l) ?? 0)
    const total = leaves.reduce((a, l) => a + (m.of(l) ?? 0), 0)
    const names = domains.flatMap((d) => [...d.short.split(' '), m.text(m.of(d))])
    const need = Math.max(...names.map((t) => c.text.width(t, 14, 600))) + 40
    // With very many countries, the sea has no room for their names, and only large ones have a name.
    const crowd = c.crowded
    // In a narrow view, the names of the countries stand on the land.
    const narrow = c.width < 560 || crowd
    const sideX = narrow ? 14 : clamp(need, Math.min(170, c.width * 0.13), c.width * 0.2),
      sideY = narrow ? 14 : Math.max(Math.min(54, c.height * 0.08), Math.min(46, c.height * 0.14))
    const k = Math.min(1, c.height / 700)
    const { land, coast } = c.keep('land' + m.id, () => {
      // The fields keep their places when the size changes a little: the land is divided for the nearest
      // of some shapes, and then stretched. That keeps all areas in proportion.
      const width = c.width - 2 * sideX,
        height = c.height - 2 * sideY
      const step = Math.log(1.2)
      const shape = Math.round(Math.log(width / height) / step)
      const w = 1000 * Math.exp((shape * step) / 2),
        h = 1000 * Math.exp((-shape * step) / 2)
      const { clip, straight } = c.atlas.memo(['land', m.id, shape].join('|'), () => {
        const clip = island(w, h, 0, 0)
        return { clip, straight: divideLand(c, clip, value, 'land') }
      })
      const warp = flow('coast4', 15 * k, k)
      const bend = (p: Polygon) =>
        dense(
          p.map(([x, y]): Point => [sideX + (x / w) * width, sideY + (y / h) * height]),
          5,
        ).map(warp)
      return { land: new Map([...straight].map(([id, p]) => [id, bend(p)])), coast: bend(clip) }
    })
    // The sea becomes deeper near the coast.
    const water = [0.06, 0.125, 0.19].map((part) =>
      mix(c.ground, c.theme.dark ? '#5FA9C4' : '#1F6C8A', part),
    )
    c.add(
      [64, 42, 22].map((w, i) =>
        path(draw(coast), {
          fill: 'none',
          stroke: water[i],
          'stroke-width': w * k,
          'stroke-linejoin': 'round',
        }),
      ),
    )
    const named = new Set<Node>()
    const labels: ReturnType<typeof c.label>[] = []
    // A country without a coast gets its name on a plate inside its border.
    const near = (p: Point, q: Polygon) =>
      q.some((z) => Math.abs(z[0] - p[0]) < 1.5 && Math.abs(z[1] - p[1]) < 1.5)
    const shores = new Map(
      domains.map((d) => [d, narrow ? [] : coast.filter((p) => near(p, land.get(d.id)!))]),
    )
    const big = narrow ? 12.5 : 14
    const plates = domains
      .filter((d) => !shores.get(d)!.length && !(crowd && !d.children.length))
      .flatMap((d) => {
        const text = m.text(m.of(d) ?? 0)
        const w =
          Math.max(c.text.width(d.short, big, 700), c.text.width(text, big - 1.5)) + (narrow ? 10 : 16)
        const at = boxIn(land.get(d.id)!, w, 38)
        if (crowd && !at) return []
        const [x, y] = at ?? centroid(land.get(d.id)!)
        return { d, text, box: { x: x - w / 2, y: y - 19, width: w, height: 38 } }
      })
    apart(
      plates.map((q) => q.box),
      c.width,
      c.height,
    )
    c.add(
      leaves.map((l) => {
        const p = land.get(l.id)!
        const hue = c.color(l)
        const order = groups.filter((q) => q.domain === l.domain).indexOf(l.group)
        const paler = c.tint(hue, (c.theme.dark ? [0.08, 0.26, 0.42] : [0.05, 0.28, 0.5])[order % 3])
        // An own colour is exact in the first group. The next two groups have paler tones of it.
        const own = order % 3 ? c.plate(paler) : hue
        const fill = tone ? c.paint(tone, l) : c.given(hue) ? own : paler
        const a = area(p)
        const least = Math.max(9.5, c.text.floor)
        const max = clamp(Math.sqrt(a) / 6, least, 21)
        let placed = false
        for (let size = max; size >= least && !placed; size -= 0.5)
          for (const width of [170, 120, 85, 60]) {
            const weight = size > 14 ? 600 : 500
            const wrapped = c.text.wrap(l.short, size, width, weight)
            // Below the name: the amount and the score. A small area has only the name.
            if (tone && size >= least + 1.5)
              wrapped.push(
                decimal(m.of(l) ?? 0) + ' · ' + (tone.of(l) === undefined ? '?' : tone.short(tone.of(l)!)),
              )
            const w = Math.max(...wrapped.map((s) => c.text.width(s, size, weight))) + 6
            const at = boxIn(p, w, wrapped.length * size * 1.05 + 4)
            if (!at) continue
            const tall = wrapped.length * size * 1.05
            const box = { x: at[0] - w / 2, y: at[1] - tall / 2, width: w, height: tall }
            if (plates.some((q) => shared(q.box, box))) continue
            labels.push(
              c.block(
                at[0],
                at[1],
                { lines: wrapped, size, leading: size * 1.05 },
                { fill: c.on(fill), 'font-weight': weight, 'pointer-events': 'none' },
              ),
            )
            placed = true
            named.add(l)
            break
          }
        const [x, y] = centroid(p)
        const r = Math.sqrt(a) / 2
        return c.cap(
          l,
          { x: x - r, y: y - r, width: 2 * r, height: 2 * r },
          {},
          path(draw(p), { fill, stroke: '#FFFFFF', 'stroke-opacity': 0.5, 'stroke-width': 0.9 }),
        )
      }),
      groups
        .filter((q) => !q.implicit)
        .map((q) =>
          path(draw(land.get(q.id)!), {
            fill: 'none',
            stroke: '#FFFFFF',
            'stroke-width': 2.2,
            'pointer-events': 'none',
          }),
        ),
      domains.map((d) =>
        path(draw(land.get(d.id)!), {
          fill: 'none',
          stroke: c.theme.dark ? '#081A22' : c.ink,
          'stroke-width': 2.6,
          'stroke-linejoin': 'round',
          'pointer-events': 'none',
        }),
      ),
      labels,
      plates.map(({ d, text, box }) =>
        c.cap(
          d,
          box,
          { 'data-group': 1 },
          rect(box.x, box.y, box.width, box.height, { rx: 4, fill: c.ground }),
          c.label(box.x + box.width / 2, box.y + 16, d.short, big, {
            'text-anchor': 'middle',
            'font-weight': 700,
          }),
          c.label(box.x + box.width / 2, box.y + 32, text, big - 1.5, { 'text-anchor': 'middle' }),
        ),
      ),
    )
    // The names of the countries stand in the sea, beside their coast.
    const cx = c.width / 2,
      cy = c.height / 2
    const spots: { x: number; y: number; w: number; side: number }[] = []
    const edge = dense(coast, 6)
    for (const d of domains) {
      const mine = land.get(d.id)!
      const shore = shores.get(d)!
      // A country with one capability has its name on the land.
      if (!shore.length || named.has(d)) continue
      const share = m.of(d) ?? 0
      const text = m.text(share)
      const [mx, my] = centroid(mine)
      const angle = Math.atan2(my - cy, mx - cx)
      const turn = (p: Point) =>
        Math.abs(
          Math.atan2(
            Math.sin(Math.atan2(p[1] - cy, p[0] - cx) - angle),
            Math.cos(Math.atan2(p[1] - cy, p[0] - cx) - angle),
          ),
        )
      const at = shore.reduce((a, b) => (turn(b) < turn(a) ? b : a))
      const dx = (at[0] - cx) / (c.width / 2),
        dy = (at[1] - cy) / (c.height / 2)
      const side = dx > 0.34 ? 1 : dx < -0.34 ? -1 : 0
      const long = Math.hypot(dx, dy) || 1
      const ex = at[0] + (dx / long) * 28,
        ey = at[1] + (dy / long) * 24
      const width = side ? sideX * 0.92 : 260
      const name = c.text.place(d.short, { width, height: 44, max: 17, min: 11, weight: 700, lines: 2 })
      const w = Math.max(name.width, c.text.width(text, 14))
      let x = ex + side * 6
      const tall = name.height + 17
      let top = side ? ey - tall / 2 : dy < 0 ? ey - tall : ey + 2
      // The full name stays in the sea: it moves away from the land until it is free.
      const free = () => {
        const l = side > 0 ? x : side < 0 ? x - w : x - w / 2
        return !edge.some(
          (p) => p[0] > l - 7 && p[0] < l + w + 7 && p[1] > top - 5 && p[1] < top + tall + 5,
        )
      }
      for (let i = 0; i < 30 && !free(); i++) {
        if (side) x += (dx / long) * 3
        top += (dy / long) * 3
      }
      if (side > 0) x = Math.min(x, c.width - w)
      if (side < 0) x = Math.max(x, w)
      const near = (s: (typeof spots)[number], at = x) =>
        s.side === side &&
        Math.abs(s.y - top) < tall + 4 &&
        (side !== 0 || Math.abs(s.x - at) < (s.w + w) / 2 + 14)
      // Above and below the land, a name moves to the side of the other one. The edge of the picture is too near.
      const beside = spots
        .filter((s) => side === 0 && near(s))
        .flatMap((s) => [-1, 1].map((k) => s.x + k * ((s.w + w) / 2 + 14)))
        .filter(
          (at) => at > w / 2 && at < c.width - w / 2 && !spots.some((s) => s.side === 0 && near(s, at)),
        )
        .sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0]
      if (beside !== undefined) {
        x = beside
        for (let i = 0; i < 12 && !free(); i++) top += Math.sign(dy) * 3
      } else for (const s of spots) if (near(s)) top = s.y + (top >= s.y ? 1 : -1) * (tall + 4)
      top = clamp(top, 0, c.height - tall)
      spots.push({ x, y: top, w, side })
      const anchor = side > 0 ? 'start' : side < 0 ? 'end' : 'middle'
      c.add(
        c.cap(
          d,
          { x: side > 0 ? x : side < 0 ? x - w : x - w / 2, y: top, width: w, height: tall },
          { 'data-group': 1 },
          side !== 0 &&
            line(at[0] - (dx / long) * 6, at[1] - (dy / long) * 6, ex, top + tall / 2, {
              stroke: c.ink,
              'stroke-width': 1.4,
            }),
          c.lines(x, top + name.size, name.lines, name.size, name.leading, {
            'text-anchor': anchor,
            'font-weight': 700,
          }),
          c.label(x, top + name.height + 14, text, 14, { 'text-anchor': anchor }),
        ),
      )
    }
    const rank = leaves.map((l) => ({ l, v: m.of(l) ?? 0 })).sort((a, b) => b.v - a.v)
    const many = leaves.length >= 15
    const top = rank.slice(0, many ? 5 : 1)
    const part = (v: number) =>
      v > 0 && v / total < 0.005 ? 'less than 1%' : Math.round((v / total) * 100) + '%'
    if (tone && leaves.length > 3) {
      const three = rank.slice(0, 3)
      c.find(
        atLevel(
          c.atlas,
          'The three largest areas have ' +
            part(three.reduce((a, t) => a + t.v, 0)) +
            ' of ' +
            lower(m.label) +
            ': ' +
            list(
              three.map(({ l }) => l.short + ' (' + lower(tone.label) + ' ' + tone.text(tone.of(l)) + ')'),
            ) +
            '.',
        ),
        three.map((t) => t.l),
      )
    }
    const unknown = leaves.some((l) => m.of(l) === undefined)
    const most =
      (many ? 'Five capabilities take ' : 'One capability takes ') +
      part(top.reduce((a, t) => a + t.v, 0)) +
      (unknown ? ' of the known total: ' : ' of the total: ') +
      list(
        top.map((t) => t.l.short),
        5,
      ) +
      '.'
    const debt = belowZero(leaves, m)
    if (leaves.length > 1 && !debt)
      c.find(
        c.findings.length ? most : atLevel(c.atlas, most),
        top.map((t) => t.l),
      )
    if (crowd && named.size < leaves.length)
      c.find(
        (named.size ? 'Only ' + named.size : 'None') +
          ' of the ' +
          count(leaves.length, 'capability') +
          (named.size === 1 ? ' has' : ' have') +
          ' room for a name on this page.',
      )
    // The land of a country is that of its parts, also when the domain has another number of its own.
    const ground = new Map(domains.map((d) => [d, 0]))
    for (const l of leaves) ground.set(l.domain, (ground.get(l.domain) ?? 0) + (m.of(l) ?? 0))
    const [first, second] = [...domains].sort((a, b) => ground.get(b)! - ground.get(a)!)
    const share = part(ground.get(first)!)
    if (domains.length > 1 && !debt && ground.get(first) !== ground.get(second))
      c.find(`${first.name} is the largest country, with ${share} of the land.`, [first])
    else if (leaves.length === 1) c.find(`${leaves[0].short} has all of the land.`, leaves)
    c.legends.push({
      type: 'items',
      label:
        'Land area shows ' +
        lower(m.label) +
        '. Total ' +
        decimal(total) +
        (m.unit ? ' ' + m.unit : '') +
        (tone ? '. Numbers: ' + lower(m.label) + ' · ' + lower(tone.label) : ''),
      items: [],
    })
    if (tone) c.scaleLegend(tone)
    c.description =
      'A map. Each capability' +
      levelEnd(c.atlas) +
      ' has an area in proportion to its ' +
      lower(m.label) +
      '.'
  },
})
