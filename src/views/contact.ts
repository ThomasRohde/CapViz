import { levelEnd } from '../model/count.js'
import type { Link, Node } from '../model/types.js'
import { circle, line, n, path, rect } from '../scene/node.js'
import { draw } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { ramp } from '../scene/color.js'
import { lower, panel } from './parts.js'
import { realOf } from './real.js'
import { count, defineView } from './view.js'

export const contact = defineView({
  id: 'contact',
  title: 'Contact map',
  question: 'Where are the natural seams in the organisation?',
  family: 'connection',
  inner: true,
  guide:
    'Read down from two capabilities. The colour of the cell where they meet shows how strong the link is. Coloured triangles are the domains. The top line shows the link traffic across each cut. A low point is a natural seam.',
  aspect: 1.9,
  least: 500,
  limit: 200,
  most: 700,
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      hint: 'Add links between capabilities: from the one that supplies to the one that receives.',
    },
  ],
  draw(c) {
    const { leaves, groups, domains } = c.atlas
    const size = leaves.length
    const headG = 38,
      headD = 24
    const waveH = Math.min(62, c.height * 0.09)
    const y0 = headD + waveH + headG + 12
    const s = Math.min(c.width / size, ((c.height - y0) * 2) / size)
    const wide = s * size
    const x0 = (c.width - wide) / 2
    const half = s / 2
    const { links, home, order } = realOf(c)
    const field = c.keep('contact', () => {
      const M = leaves.map(() => new Float64Array(size))
      const add = (a: number, b: number, v: number) => {
        M[a][b] += v
        if (a !== b) M[b][a] += v
      }
      const power = (l: Link) => (l.weight || 1) / (1 + Math.log2(1 + (l.delay ?? 24)) / 4)
      for (const l of c.links) add(l.from.index, l.to.index, power(l))
      // Two capabilities that work with the same others are also close. In a large model, it must be the same part of
      // the other one.
      const works = leaves.map(() => new Map<Node, number>())
      for (const l of links)
        for (const [one, other] of [
          [l.from, l.to],
          [l.to, l.from],
        ]) {
          const own = works[home(one).index]
          if (home(one) !== home(other)) own.set(other, (own.get(other) ?? 0) + power(l))
        }
      const near = works.map((own) => [...own].sort(([a], [b]) => order.get(a)! - order.get(b)!))
      for (let i = 0; i < size; i++)
        for (let j = i + 1; j < size; j++) {
          let common = 0
          for (const [k, v] of near[i])
            if (home(k) !== leaves[j]) common += Math.min(v, works[j].get(k) ?? 0)
          add(
            i,
            j,
            common * 0.16 +
              (leaves[i].group === leaves[j].group ? 0.34 : 0) +
              (leaves[i].domain === leaves[j].domain ? 0.05 : 0),
          )
        }
      return M.map((_, i) =>
        Float64Array.from({ length: size }, (_, j) => {
          let a = 0,
            w = 0
          for (let p = -1; p <= 1; p++)
            for (let q = -1; q <= 1; q++) {
              const I = i + p,
                J = j + q
              if (I < 0 || J < 0 || I >= size || J >= size || I === J) continue
              const z = p || q ? (p && q ? 0.14 : 0.28) : 1
              a += M[I][J] * z
              w += z
            }
          return a / w
        }),
      )
    })
    const steps = 9
    const colors = Array.from({ length: steps }, (_, i) =>
      ramp(c.theme.scale, 0.04 + (i / (steps - 1)) * 0.96),
    )
    const bins = Array<string>(steps).fill('')
    const f = n(half * 0.96)
    for (let i = 0; i < size; i++)
      for (let j = i + 1; j < size; j++) {
        const v = Math.min(1, field[i][j] / 1.05)
        if (v < 0.035) continue
        const k = Math.min(steps - 1, Math.floor(Math.sqrt(v) * steps))
        bins[k] +=
          'M' +
          n(x0 + (i + j + 1) * half) +
          ' ' +
          n(y0 + (j - i) * half - half) +
          'l' +
          f +
          ' ' +
          f +
          'l-' +
          f +
          ' ' +
          f +
          'l-' +
          f +
          '-' +
          f +
          'z'
      }
    const at = (i: number, j: number): Point => [x0 + (i + j) * half, y0 + (j - i) * half]
    const tri = (a: number, b: number) => draw([at(a, a), at(a, b), at(b, b)])
    const range = (x: Node) => [x.leaves[0].index, x.leaves[x.leaves.length - 1].index + 1] as const
    c.add(
      path(tri(0, size), { fill: c.theme.dark ? c.tint(c.quiet, 0.93) : '#F6F9FA' }),
      bins.map((d, k) => d && path(d, { fill: colors[k] })),
      groups.map((q) => path(tri(...range(q)), { fill: 'none', stroke: c.ground, 'stroke-width': 1.4 })),
    )
    for (const d of domains) {
      const [a, b] = range(d)
      const hue = c.color(d)
      const w = (b - a) * s
      const name = c.text.place(d.short, {
        width: Math.max(w - 6, 40),
        height: 20,
        max: 15,
        min: 9,
        weight: 700,
        lines: 1,
      })
      c.add(
        c.cap(
          d,
          { x: x0 + a * s, y: 0, width: w, height: y0 },
          { 'data-group': 1 },
          path(tri(a, b), { fill: 'none', stroke: hue, 'stroke-width': 2.8 }),
          rect(x0 + a * s + 1.5, y0 - 9, w - 3, 5.5, { fill: hue }),
          c.label(x0 + ((a + b) / 2) * s, 13, name.lines[0], name.size, {
            'text-anchor': 'middle',
            'font-weight': 700,
            fill: c.tone(hue),
          }),
        ),
      )
    }
    // Names of the groups in two heights, so that they have more room.
    const ends = [-Infinity, -Infinity]
    groups.forEach((q, i) => {
      if (q.implicit) return
      const [a, b] = range(q)
      const x = x0 + ((a + b) / 2) * s
      const room = (b - a) * s * 1.75
      const up = i % 2
      const name = c.text.fit(q.short, {
        width: room,
        height: 16,
        max: 13,
        min: c.width < 1000 ? 8.5 : 9.5,
        lines: 1,
      })
      if (!name) return
      const y = y0 - 15 - (up ? 16 : 0)
      const edge = Math.max(name.width / 2, Math.min(c.width - name.width / 2, x))
      if (edge - name.width / 2 < ends[up] + 5) return
      ends[up] = edge + name.width / 2
      c.add(
        up ? line(x, y + 3, x, y0 - 11, { stroke: c.tint(c.quiet, 0.4) }) : false,
        c.label(edge, y, name.lines[0], name.size, { 'text-anchor': 'middle' }),
      )
    })
    c.add(
      leaves.map((l) =>
        c.cap(
          l,
          { x: x0 + l.index * s, y: y0 - 10, width: s, height: s },
          {},
          path(
            'M' +
              at(l.index, l.index).map(n).join(' ') +
              'l' +
              n(s) +
              ' 0l' +
              n(-half) +
              ' ' +
              n(half) +
              'z',
            { fill: c.color(l), 'data-mark': 1 },
          ),
        ),
      ),
    )
    // The link traffic across each cut.
    const reach = Math.max(2, Math.round(size / 14))
    const cut = leaves.map((_, b) => {
      if (!b) return 0
      let v = 0,
        k = 0
      for (let i = Math.max(0, b - reach); i < b; i++)
        for (let j = b; j < Math.min(size, b + reach); j++) ((v += field[i][j]), k++)
      return v / k
    })
    const most = Math.max(1e-9, ...cut)
    const foot = headD + waveH
    const px = (b: number): Point => [x0 + b * s, foot - (cut[b] / most) * (waveH - 6)]
    const curve = leaves.slice(1).map((_, i) => px(i + 1))
    if (curve.length > 1)
      c.add(
        path(draw([...curve, [x0 + (size - 1) * s, foot], [x0 + s, foot]]), {
          fill: c.tint(c.quiet, 0.78),
        }),
        path(draw(curve, false), { fill: 'none', stroke: c.ink, 'stroke-width': 1.8 }),
      )
    const seams = domains
      .slice(1)
      .map((d, i) => ({ d, before: domains[i], b: d.leaves[0].index, v: cut[d.leaves[0].index] / most }))
    c.add(
      seams.map((q) => {
        const [x, y] = px(q.b)
        return [
          line(x, y, x, foot + 4, { stroke: c.ink }),
          circle(x, y, 4.5, { fill: c.ground, stroke: c.ink, 'stroke-width': 2 }),
        ]
      }),
    )
    // The strongest pairs of groups that are in different domains.
    const pairs = groups
      .flatMap((a) =>
        groups
          .filter((b) => b.tone > a.tone)
          .map((b) => {
            let v = 0
            for (const i of a.leaves) for (const j of b.leaves) v += field[i.index][j.index]
            const across = links.filter(
              (l) => (l.from.group === a && l.to.group === b) || (l.from.group === b && l.to.group === a),
            ).length
            return { a, b, links: across, v: v / (a.leaves.length * b.leaves.length) ** 0.8 }
          }),
      )
      .filter((p) => p.links > 0)
      .sort((p, q) => q.v - p.v)
      .slice(0, 6)
      .sort((p, q) => p.a.leaves[0].index + p.b.leaves[0].index - q.a.leaves[0].index - q.b.leaves[0].index)
    const hot = c.theme.dark ? c.theme.alert : '#C24408'
    pairs.forEach((p, k) => {
      const [a0, a1] = range(p.a),
        [b0, b1] = range(p.b)
      const four = [at(a0, b1), at(a1, b1), at(a1, b0), at(a0, b0)]
      const [ex, ey] = four.reduce((m, q) => (q[0] < m[0] ? q : m))
      c.add(
        path(draw(four), { fill: 'none', stroke: hot, 'stroke-width': 2.5 }),
        circle(ex - 5, ey, 10.5, { fill: hot }),
        c.label(ex - 5, ey + 4.8, String(k + 1), 13.5, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: c.on(hot),
        }),
      )
    })
    // The empty corners below the triangle hold the lists.
    const low = c.height - 26 - pairs.length * 28
    const free = low - y0 - 20 - 0
    const w = Math.min(320, free - (c.width - wide) / 2 + (c.width - wide) / 2)
    if (w > 170 && pairs.length) {
      const list = panel(
        c,
        0,
        low,
        w,
        'Strong links across a ' + c.top + ' border',
        pairs.map((p, i) => ({
          name: i + 1 + '  ' + p.a.short + ' and ' + p.b.short,
          value: String(p.links),
        })),
        28,
      )
      c.add(list)
    }
    c.legends.push({
      type: 'ramp',
      label: 'Link',
      colors: [colors[0], colors[2], colors[4], colors[6], colors[8]],
      from: 'weak',
      to: 'strong',
    })
    c.legends.push({
      type: 'items',
      items: [{ label: 'Border of a ' + c.top + ' on the traffic line', color: c.ink, shape: 'ring' }],
    })
    if (seams.length > 1) {
      const order = [...seams].sort((a, b) => a.v - b.v)
      const best = order[0],
        worst = order[order.length - 1]
      c.find(
        'Of the ' +
          c.top +
          's side by side here, the best seam is between ' +
          best.before.name +
          ' and ' +
          best.d.name +
          '. Few links cross it.',
        [best.before, best.d],
      )
      c.find(
        'The weakest seam is between ' +
          worst.before.name +
          ' and ' +
          worst.d.name +
          '. Do not split teams there without a plan.',
        [worst.before, worst.d],
      )
    }
    const top = [...pairs].sort((a, b) => b.links - a.links)[0]
    if (top)
      c.find(
        'The strongest contact between two ' +
          (top.a === top.a.domain || top.a.implicit ? c.top + 's' : 'groups of different ' + c.top + 's') +
          ' is ' +
          top.a.short +
          ' and ' +
          top.b.short +
          ', with ' +
          count(top.links, 'link') +
          '.',
        // A domain without groups has one that the atlas made. The domain stands for it.
        [top.a, top.b].map((x) => (x.implicit ? x.domain : x)),
      )
    c.description =
      'A triangle heat map of the links between ' + size + ' capabilities' + levelEnd(c.atlas) + '.'
  },
})
