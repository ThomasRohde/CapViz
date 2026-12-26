import type { Atlas } from '../model/atlas.js'
import { allLevels, levelEnd } from '../model/count.js'
import type { Link, Node } from '../model/types.js'
import { circle, line, n, path, rect } from '../scene/node.js'
import { draw } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { ramp } from '../scene/color.js'
import { standsFor } from './inside.js'
import { panel } from './parts.js'
import { realOf } from './real.js'
import { count, defineView, list } from './view.js'
import type { Context } from './view.js'

/** Two neighbours at the top of the picture, and the number of links of the model between them. */
interface Seam {
  before: Node
  after: Node
  links: number
}

/**
 * The links that cross each cut between two neighbours. They are the links as the model has them, so the number at a
 * place is the same at each level of the picture. In a domain, a cut counts the links between its two sides. Where
 * two domains meet, it counts the links between these two. Both ends of a link can be a group, and a cut through
 * that group does not count the link: nobody knows on which side it is.
 */
function cutsOf(atlas: Atlas): number[] {
  const cuts = atlas.leaves.map(() => 0)
  const range = (n: Node) => {
    const { leaves } = atlas.visible(n.id)!
    return [leaves[0].index, leaves[leaves.length - 1].index + 1] as const
  }
  for (const { from, to } of allLevels(atlas).written) {
    const [a, b] = [atlas.visible(from.id)!, atlas.visible(to.id)!]
    const apart = Math.abs(a.domain.tone - b.domain.tone)
    const [one, two] = [
      range(a.domain === b.domain ? a : a.domain),
      range(a.domain === b.domain ? b : b.domain),
    ]
    const [first, second] = one[0] < two[0] ? [one, two] : [two, one]
    if (apart < 2) for (let i = first[1]; i <= second[0]; i++) cuts[i]++
  }
  return cuts
}

/** Two groups in different domains, and the number of links of the model between them. */
interface Contact {
  a: Node
  b: Node
  links: number
}
/** The pairs of groups in different domains that have links, with their number in the model. */
function contactsOf(atlas: Atlas): Contact[] {
  const found = new Map<string, Contact>()
  /** A link of a domain is not a link of one of its groups. */
  const groupOf = (n: Node) =>
    n.group !== n || n.depth > 1 ? n.group : atlas.groups.find((g) => g.implicit && g.domain === n)
  for (const { from, to } of allLevels(atlas).written) {
    const [a, b] = [from, to]
      .map((n) => groupOf(atlas.visible(n.id)!))
      .sort((p, q) => (p?.tone ?? 0) - (q?.tone ?? 0))
    if (!a || !b || a.domain === b.domain) continue
    const key = a.id + '\n' + b.id
    if (!found.has(key)) found.set(key, { a, b, links: 0 })
    found.get(key)!.links++
  }
  return [...found.values()]
}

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
    // On a wide slide, the list of the strong links stands beside the triangle, and not in a corner that is too small.
    const aside = c.smallest && c.width - wide > 340 ? Math.min(460, c.width - wide - 40) : 0
    const x0 = aside ? c.width - wide - 12 : (c.width - wide) / 2
    const named = domains.every(
      (d) => !c.smallest || c.text.width(d.short, c.smallest, 700) < d.leaves.length * s - 4,
    )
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
    // A box of a higher level has many links. There, the strongest pairs give the dark end of the scale.
    const dark = levelEnd(c.atlas) ? Math.max(1.05, highest(field)) : 1.05
    for (let i = 0; i < size; i++)
      for (let j = i + 1; j < size; j++) {
        const v = Math.min(1, field[i][j] / dark)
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
          named &&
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
    const cut = cutsOf(c.atlas)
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
    const seams = domains.slice(1).map((after, i): Seam => {
      return { before: domains[i], after, links: cut[after.leaves[0].index] }
    })
    c.add(
      seams.map((q) => {
        const [x, y] = px(q.after.leaves[0].index)
        return [
          line(x, y, x, foot + 4, { stroke: c.ink }),
          circle(x, y, 4.5, { fill: c.ground, stroke: c.ink, 'stroke-width': 2 }),
        ]
      }),
    )
    // The strongest pairs of groups that are in different domains.
    const contacts = contactsOf(c.atlas)
    const pairs = contacts
      .map(({ a, b, links }) => {
        let v = 0
        for (const i of a.leaves) for (const j of b.leaves) v += field[i.index][j.index]
        return { a, b, links, v: v / (a.leaves.length * b.leaves.length) ** 0.8 }
      })
      .sort((p, q) => q.links - p.links || q.v - p.v)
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
    const w = aside || Math.min(320, free)
    if (w > 170 && pairs.length) {
      const list = panel(
        c,
        0,
        aside ? Math.max(20, (c.height - pairs.length * 28) / 2) : low,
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
    if (!named) c.domainLegend()
    tellSeams(c, seams)
    tellContact(c, contacts)
    c.description =
      'A triangle heat map of the links between ' + size + ' capabilities' + levelEnd(c.atlas) + '.'
  },
})

/** The value that one pair in fifty passes. */
function highest(field: readonly Float64Array[]) {
  const size = field.length
  const cells = new Float64Array((size * (size - 1)) / 2)
  let k = 0
  field.forEach((row, i) => {
    for (let j = i + 1; j < size; j++) cells[k++] = row[j]
  })
  return cells.sort()[Math.ceil(k * 0.98) - 1] ?? 0
}

const between = (q: Seam) => q.before.name + ' and ' + q.after.name
/** More than one pair in a sentence. A name can have an "and" of its own. */
const pairsOf = (pairs: readonly (readonly [Node, Node])[]) =>
  list(pairs.map(([a, b]) => a.short + ' / ' + b.short))
const only = (links: number) => (links === 1 ? 'only 1 link crosses' : count(links, 'link') + ' cross')

/** The seams with the fewest and with the most links. When some have the same number, no single one is the best. */
function tellSeams(c: Context, seams: readonly Seam[]) {
  if (seams.length < 2) return
  const [least, most] = [Math.min(...seams.map((q) => q.links)), Math.max(...seams.map((q) => q.links))]
  const of = (links: number) => seams.filter((q) => q.links === links)
  const tell = (text: string, some: readonly Seam[]) =>
    c.find(text, [...new Set(some.flatMap((q) => [q.before, q.after]))])
  const names = (some: readonly Seam[]) => pairsOf(some.map((q) => [q.before, q.after]))
  const place = `${c.top}s side by side here`
  const [best, worst] = [of(least), of(most)]
  if (least === most) {
    c.find(
      least
        ? `Each seam between ${place} has ${count(least, 'link')}, so none is the best.`
        : `No link crosses a seam between ${place}.`,
    )
    return
  }
  if (!least)
    tell(
      best.length === 1
        ? `No link crosses the seam between ${between(best[0])}.`
        : `No link crosses ${best.length} of the ${seams.length} seams between ${place}: ${names(best)}.`,
      best,
    )
  else
    tell(
      best.length === 1
        ? `Of the ${place}, the best seam is between ${between(best[0])}: ${only(least)} it.`
        : `Of the seams between ${place}, ${best.length} are the best, with ${count(least, 'link')} each: ${names(best)}.`,
      best,
    )
  tell(
    (worst.length === 1
      ? `The weakest seam is between ${between(worst[0])}: ${count(most, 'link')} ${most === 1 ? 'crosses' : 'cross'} it.`
      : `${worst.length} seams are the weakest, with ${count(most, 'link')} each: ${names(worst)}.`) +
      ' Do not split teams there without a plan.',
    worst,
  )
}

/** The two groups, or the two domains, with the most links. */
function tellContact(c: Context, contacts: readonly Contact[]) {
  const most = Math.max(0, ...contacts.map((p) => p.links))
  const top = contacts.filter((p) => p.links === most)
  if (!top.length) return
  // A domain without groups has one that the atlas made. The domain stands for it.
  const pairs = top.map((p) => [standsFor(p.a), standsFor(p.b)] as const)
  const whole = pairs.every((p) => p.every((x) => x.depth === 1))
  const kind = whole ? c.top + 's' : `groups of different ${c.top}s`
  const nodes = [...new Set(pairs.flat())]
  const [[a, b]] = pairs
  if (pairs.length === 1)
    c.find(
      `The strongest contact between two ${kind} is ${a.short} and ${b.short}, with ${count(most, 'link')}.`,
      nodes,
    )
  else if (most > 1)
    c.find(
      `${pairs.length} pairs of ${kind} have the strongest contact, with ${most} links each: ${pairsOf(pairs)}.`,
      nodes,
    )
}
