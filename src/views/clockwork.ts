import type { Node } from '../model/types.js'
import { blob, clamp, draw as outline, range, superellipse } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { circle, g, h, n, path } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { alive } from './alive.js'
import {
  around,
  balance,
  follow,
  gold,
  grain,
  metal,
  orange,
  screw,
  shape,
  shell,
  steel,
} from './clockwork-case.js'
import type { Metal } from './clockwork-case.js'
import {
  attach,
  beside,
  discsOf,
  insideFrame,
  planOf,
  ringOf,
  teethOf,
  TIP,
  toothed,
  windows,
} from './clockwork-gears.js'
import type { Disc, Frame, Gear, Part, Plan } from './clockwork-gears.js'
import { waits } from './clockwork-loops.js'
import type { Loop, Waits } from './clockwork-loops.js'
import { halo } from './parts.js'
import { count, defineView, list } from './view.js'
import type { Context, Legend } from './view.js'

interface Movement {
  parts: { loop: Loop; nodes: Node[]; part: Part }[]
  trains: { nodes: Node[]; gears: Gear[] }[]
  plan: Plan
}

/** Make a gear for each capability in a loop, and find a place for all of them. */
function movement(c: Context, w: Waits, frame: Frame): Movement {
  const links = new Map<Node, number>()
  for (const l of c.links) for (const x of [l.from, l.to]) links.set(x, (links.get(x) ?? 0) + 1)
  // A few large gears need smaller teeth, or they look like the gears of a mill.
  const many = w.inside.size + (w.trains[0]?.length ?? 0)
  const fine = many < 7 ? 64 : many < 14 ? 46 : 35
  const teeth = (x: Node) => teethOf(links.get(x) ?? 1, fine)
  const made = w.loops.map((loop) => {
    const part = ringOf(loop.ring.map(teeth), fine)
    // A small ring has no space in the middle, so its number stands beside the first link to cut.
    if ((part.hole?.r ?? 0) < 0.3) part.extra = [beside(part, 0.45)]
    const nodes = [...loop.ring]
    // The other capabilities of the loop touch a gear that they have a link with.
    for (let again = true; again; ) {
      again = false
      for (const x of loop.nodes) {
        if (nodes.includes(x)) continue
        for (const host of nodes) {
          if (!loop.links.some((l) => (l.from === x && l.to === host) || (l.to === x && l.from === host)))
            continue
          const gear = attach(part, nodes.indexOf(host), teeth(x), 3 * TIP)
          if (!gear) continue
          part.gears.push(gear)
          nodes.push(x)
          again = true
          break
        }
      }
    }
    return { loop, nodes, part }
  })
  const chains = w.trains.map((t) => t.slice(0, 24))
  const least = Math.min(frame.rx, frame.ry)
  const wish = {
    trains: chains.map((t) => t.map(teeth)),
    fine,
    gap: clamp(least * 0.03, 5, 13),
    wheel: least * 0.4,
  }
  // When the space is small, the smallest loops go to the rim.
  for (let k = made.length; k >= 0; k = Math.min(k - 1, Math.floor(k * 0.8))) {
    const some = made.slice(0, k)
    const plan = planOf(
      frame,
      { ...wish, parts: some.map((m) => m.part) },
      least * (many < 5 ? 0.46 : 0.36),
      k > 1 ? 17 : 5,
    )
    if (!plan) continue
    const parts = some.map((m, i) => ({ ...m, part: plan.parts[i] }))
    const trains = plan.trains.map((gears, i) => ({ gears, nodes: chains[plan.kept[i]] }))
    return { plan, parts, trains }
  }
  return { plan: { unit: least, parts: [], trains: [], kept: [] }, parts: [], trains: [] }
}

/** The jewels on the rim: the capabilities without a gear, from the top and to the right. */
function rim(c: Context, w: Waits, nodes: Node[], f: Frame, bezel: number, named: boolean, colour: Metal) {
  if (!nodes.length) return []
  const by = bezel + (named ? 14 : 11)
  const edge = superellipse(f.cx, f.cy, f.rx - by, f.ry - by, f.power, 360)
  const line = follow([...edge.slice(270), ...edge.slice(0, 270)])
  const pitch = line.all / nodes.length
  const late = new Set(w.behind)
  let places = nodes.map((_, i) => (i + 0.5) * pitch)
  const names = (max: number) =>
    nodes.map((l, i) => {
      const { ny } = line.at(places[i])
      const word = Math.max(...l.short.split(/\s+/).map((x) => c.text.width(x, max)))
      return c.text.place(l.short, {
        width: Math.min(74, Math.max(word + 1, Math.abs(ny) > 0.9 ? clamp(pitch - 10, 46, 74) : 58)),
        height: 34,
        max,
        min: 9.5,
        lines: 3,
      })
    })
  let texts = named ? names(10.5) : []
  // Each name gets the space that it needs along the rim, and all get the same gap.
  for (let t = 0; t < 6 && named; t++) {
    const need = nodes.map((_, i) => {
      const { nx, ny } = line.at(places[i])
      return Math.max(15, Math.abs(ny) * texts[i].width + Math.abs(nx) * texts[i].height)
    })
    const gap = (line.all - need.reduce((a, b) => a + b, 0)) / nodes.length
    let s = 0
    places = need.map((v) => (s += v + gap) - (v + gap) / 2)
    texts = names(gap < 5 ? 9.5 : 10.5)
  }
  const size = clamp(pitch * 0.12, 2.2, 6)
  return nodes.map((l, i) => {
    const { x, y, nx, ny } = line.at(places[i])
    const waiting = late.has(l) || w.inside.has(l)
    const text = texts[i]
    const far = text ? 11 + (Math.abs(nx) * text.width) / 2 + (Math.abs(ny) * text.height) / 2 : 0
    return c.cap(
      l,
      { x: x - 8, y: y - 8, width: 16, height: 16 },
      {},
      waiting && circle(x, y, size + Math.min(2.8, size * 0.5), { fill: gold.face }),
      circle(x, y, waiting ? size : size * 0.6, { fill: c.color(l), 'data-mark': 1 }),
      text &&
        c.block(
          // On the left and the right, the lines of a name start at the jewel.
          Math.abs(nx) > 0.85 ? x + Math.sign(nx) * 11.5 : x + nx * far,
          y + ny * far,
          text,
          { fill: colour.text, 'text-anchor': nx > 0.85 ? 'start' : nx < -0.85 ? 'end' : 'middle' },
        ),
    )
  })
}

export const clockwork = defineView({
  id: 'clockwork',
  title: 'Clockwork',
  question: 'Where do we wait for ourselves?',
  family: 'connection',
  guide:
    'Gold gears form a loop. Each waits for the one before it, so none can start. Grey gears can run. The hands show the links to cut. Jewels with a gold ring wait behind a loop. Large gears have many links.',
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      hint: 'Add links between capabilities. Each link goes from the capability that supplies to the one that needs it.',
    },
  ],
  draw(c) {
    const { leaves } = c.atlas
    const w = c.keep('waits', () => waits(leaves, c.links))
    const colour = metal(c.theme.dark)
    const wide = c.width >= c.height
    const crown = 27
    const bezel = clamp(Math.min(c.width, c.height) * 0.018, 8, 16)
    const case_: Frame = {
      cx: (c.width - (wide ? crown : 0)) / 2,
      cy: (c.height + (wide ? 0 : crown)) / 2,
      rx: (c.width - (wide ? crown : 0)) / 2,
      ry: (c.height - (wide ? 0 : crown)) / 2,
      power: 4,
    }
    const less = leaves.length - w.inside.size - (w.trains[0]?.length ?? 0)
    const pitch = (3.7 * (case_.rx + case_.ry)) / Math.max(1, less)
    const named = pitch > 44
    const depth = less < 1 ? [0, 0] : named ? [90, 58] : [22, 22]
    const inner: Frame = { ...case_, rx: case_.rx - bezel - depth[0], ry: case_.ry - bezel - depth[1] }
    const { parts, trains, plan } = c.keep('movement', () => movement(c, w, inner))
    const { unit } = plan
    const tip = TIP * unit
    const geared = new Set([...parts, ...trains].flatMap((p) => p.nodes))

    c.defs.push(grain(c.uid + '-dots', colour.dots), grain(c.uid + '-grain', colour.grain))
    c.add(
      shell(colour, case_, wide, bezel),
      path(shape(inner), { fill: colour.plate }),
      path(shape(inner), { fill: 'url(#' + c.uid + '-dots)' }),
    )

    // The gears lie in openings of a bridge. The bridge has the wide stripes of a good watch.
    const discs: Disc[] = [
      ...parts.flatMap(({ part }) => discsOf(part, tip)),
      ...trains.flatMap((t) => discsOf(t, tip)),
      ...(plan.balance ? [plan.balance] : []),
    ]
    const wall = clamp(unit * 0.42, 9, 26)
    const [bridge, hole, seat] = c.keep('openings', () => [
      ...around(discs, inner, 14, [wall + 6]),
      ...around(discs, inner, 8, [6, 6 + wall * 0.5]),
    ])
    const clip = c.uid + '-bridge'
    const top = bridge.map(blob).join('')
    const low = hole.map(blob).join('')
    const band = 30
    c.defs.push(h('clipPath', { id: clip }, path(top)))
    c.add(
      path(top, { fill: colour.line, stroke: colour.line, 'stroke-width': 7, 'stroke-linejoin': 'round' }),
      path(top, {
        fill: colour.bridge,
        stroke: colour.edge,
        'stroke-width': 3,
        'stroke-linejoin': 'round',
      }),
      g(
        { 'clip-path': 'url(#' + clip + ')' },
        range(Math.ceil((c.width + c.height) / band / 2)).map((i) => {
          const x = i * band * 2 - c.height * 0.5
          return path(
            outline([
              [x, 0],
              [x + band, 0],
              [x + band + c.height * 0.5, c.height],
              [x + c.height * 0.5, c.height],
            ]),
            { fill: colour.stripe },
          )
        }),
      ),
      path(low, { fill: colour.deep }),
      path(low, { fill: 'url(#' + c.uid + '-grain)' }),
      path(low, { fill: 'none', stroke: colour.edge, 'stroke-width': 5, 'stroke-linejoin': 'round' }),
      path(low, { fill: 'none', stroke: colour.line, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }),
    )
    if (wall > 14) {
      const screws: Point[] = []
      for (const ring of seat)
        for (const p of ring)
          if (
            insideFrame(inner, p[0], p[1], wall * 0.6) &&
            screws.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > unit * 2.3)
          )
            screws.push(p)
      c.add(screws.map(([x, y], i) => screw(x, y, wall * 0.24, i * 1.1 + 0.4, colour)))
    }

    // The rim lies on the bridge.
    c.add(
      path(shape(inner, -4) + shape(inner), { fill: colour.light, 'fill-rule': 'evenodd' }),
      path(shape(inner, -1.6) + shape(inner), { fill: colour.case, 'fill-rule': 'evenodd' }),
      path(shape(case_, bezel) + shape(inner, -4), { fill: colour.rim, 'fill-rule': 'evenodd' }),
    )
    for (const { nodes, part } of parts) c.add(nodes.map((x, i) => wheel(c, x, part.gears[i], gold, tip)))
    for (const { nodes, gears } of trains)
      c.add(nodes.map((x, i) => wheel(c, x, gears[i], steel, tip, i % 2 ? 'back' : 'spin')))
    if (plan.balance) c.add(balance(plan.balance, colour))
    for (const p of parts) c.add(dial(c, p.loop, p.nodes, p.part, tip, colour))

    c.add(
      rim(
        c,
        w,
        leaves.filter((l) => !geared.has(l)),
        case_,
        bezel,
        named,
        colour,
      ),
    )
    report(c, w)
  },
})

/** A gear with the name of its capability. The teeth and the spokes can turn round the name. */
function wheel(
  c: Context,
  node: Node,
  x: Gear,
  tone: typeof gold,
  tip: number,
  turn?: 'spin' | 'back',
): Mark {
  const face = x.r * (x.r < 44 ? 0.74 : 0.67)
  const hue = c.color(node)
  const max = clamp(x.r * 0.24, 10.5, 20)
  const min = c.width < 1000 ? 7.5 : 9.5
  // On a small gear, the name can go over the teeth.
  const inside = { width: face * 1.76, height: face * 1.45, max, min, weight: 600, lines: 4 }
  const name = c.text.fit(node.short, inside) ?? c.text.place(node.short, { ...inside, width: x.r * 2 })
  return c.cap(
    node,
    { x: x.x - face, y: x.y - face, width: 2 * face, height: 2 * face },
    {},
    g(
      turn ? alive(turn, { time: x.teeth * 0.7 }) : {},
      circle(x.x, x.y, x.r + tip, { fill: 'none' }),
      path(toothed(x) + windows(x, x.r * 0.5, x.r * 0.85, x.teeth > 60 ? 6 : 5, x.r * 0.09), {
        fill: tone.face,
        'fill-rule': 'evenodd',
      }),
      circle(x.x, x.y, x.r * 0.91, { fill: 'none', stroke: tone.dark, 'stroke-width': 1.1 }),
    ),
    circle(x.x, x.y, face + Math.max(1.4, x.r * 0.035), { fill: tone.light }),
    circle(x.x, x.y, face, { fill: hue, 'data-mark': 1 }),
    c.block(x.x, x.y, name, {
      'font-weight': 600,
      fill: c.on(hue),
      ...(name.width > face * 1.9 ? halo(hue, 2.4) : {}),
    }),
  )
}

/** The middle of a loop: the number of its capabilities, the direction, and a hand for each cut. */
function dial(
  c: Context,
  loop: Loop,
  nodes: readonly Node[],
  part: Part,
  tip: number,
  colour: Metal,
): Mark[] {
  const out = part.extra?.[0]
  const at = out ?? part.hole!
  const hub = out ? at.r * 0.82 : clamp(at.r * (at.r < 74 ? 0.58 : 0.4), Math.min(at.r * 0.8, 17), 60)
  const marks: Mark[] = []
  const touch = (from: Node, to: Node) => {
    const a = part.gears[nodes.indexOf(from)],
      b = part.gears[nodes.indexOf(to)]
    if (!a || !b || Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r) > 0.5) return undefined
    const t = a.r / (a.r + b.r)
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, turn: Math.atan2(b.y - a.y, b.x - a.x) }
  }
  // An arrow at each contact points to the capability that waits.
  if (!out && at.r > 40) {
    marks.push(
      circle(at.x, at.y, at.r * 0.86, {
        fill: 'none',
        stroke: colour.light,
        'stroke-width': 1,
        'stroke-opacity': 0.55,
      }),
    )
    loop.ring.forEach((from, i) => {
      const to = loop.ring[(i + 1) % loop.ring.length]
      const p = touch(from, to)
      if (!p || loop.cuts.some((l) => l.from === from && l.to === to)) return
      const s = clamp(at.r * 0.055, 4, 8)
      const far = Math.hypot(p.x - at.x, p.y - at.y)
      const k = at.r * 0.86
      const x = at.x + ((p.x - at.x) / far) * k,
        y = at.y + ((p.y - at.y) / far) * k
      const across = Math.atan2(y - at.y, x - at.x)
      // The arrow lies on the circle round the hub, and goes the same way as the link.
      const way = Math.cos(p.turn - across - Math.PI / 2) > 0 ? 1 : -1
      const a = across + (way * Math.PI) / 2
      const q = (u: number, v: number): Point => [
        x + s * (u * Math.cos(a) - v * Math.sin(a)),
        y + s * (u * Math.sin(a) + v * Math.cos(a)),
      ]
      marks.push(
        path(outline([q(1.5, 0), q(-0.7, 1.1), q(-0.2, 0), q(-0.7, -1.1)]), { fill: colour.light }),
      )
    })
  }
  loop.cuts.forEach((cut, k) => {
    const p = touch(cut.from, cut.to)
    if (!p) return
    // No hand can go through a gear, so a link outside the ring gets a mark on its teeth.
    if (!loop.ring.includes(cut.from) || !loop.ring.includes(cut.to)) {
      marks.push(
        circle(p.x, p.y, Math.max(4, tip * 1.8), {
          fill: orange,
          stroke: colour.deep,
          'stroke-width': 1.5,
        }),
      )
      return
    }
    const turn = Math.atan2(p.y - at.y, p.x - at.x)
    const long = Math.hypot(p.x - at.x, p.y - at.y) + tip * 0.5
    const thick = Math.max(2.6, hub * (k ? 0.17 : 0.27))
    const q = (u: number, v: number): Point => [
      at.x + u * Math.cos(turn) - v * Math.sin(turn),
      at.y + u * Math.sin(turn) + v * Math.cos(turn),
    ]
    const wide = Math.max(hub * 1.3, at.r * 0.92)
    marks.push(
      path(
        outline([
          q(0, thick * 0.7),
          q(wide, thick),
          q(long, 1.4),
          q(long, -1.4),
          q(wide, -thick),
          q(0, -thick * 0.7),
        ]),
        {
          fill: orange,
          stroke: colour.deep,
          'stroke-width': 1.5,
          'stroke-linejoin': 'round',
        },
      ),
    )
    if (at.r > 74) {
      const word = 'Cut here'
      const size = Math.min(13, thick * 1.25)
      const back = Math.cos(turn) < 0
      const mid = (hub + wide + thick) / 2
      if (size >= 9.5 && c.text.width(word, size, 700) < wide - hub)
        marks.push(
          c.label(0, 0, word, size, {
            x: null,
            y: null,
            dy: size * 0.35,
            transform:
              'translate(' +
              q(mid, 0).map(n).join(' ') +
              ') rotate(' +
              n((turn * 180) / Math.PI + (back ? 180 : 0)) +
              ')',
            'text-anchor': 'middle',
            'font-weight': 700,
            fill: '#FFFFFF',
          }),
        )
    }
  })
  marks.push(
    circle(at.x, at.y, hub + 1.5, { fill: colour.deep }),
    circle(at.x, at.y, hub, { fill: orange }),
    c.label(at.x, at.y + hub * 0.42, String(loop.nodes.length), hub * 1.2, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: '#FFFFFF',
    }),
  )
  return marks
}

/** A small gear for the legend. */
const token = (label: string, tone: typeof gold): Legend => {
  const x: Gear = { x: 11, y: 12, r: 8.5, teeth: 14, phase: 0 }
  return {
    type: 'art',
    label,
    width: 22,
    height: 24,
    marks: [path(toothed(x), { fill: tone.face }), circle(11, 12, 4.6, { fill: '#5B7480' })],
  }
}

function report(c: Context, { loops, inside, behind, trains }: Waits) {
  c.domainLegend()
  if (loops.length) c.legends.push(token('Waits in a loop', gold))
  if (behind.length)
    c.legends.push({
      type: 'art',
      label: 'Waits behind a loop',
      width: 18,
      height: 24,
      marks: [circle(9, 12, 8, { fill: gold.face }), circle(9, 12, 5.4, { fill: c.quiet })],
    })
  if (trains.length) c.legends.push(token('Can run', steel))
  if (loops.length)
    c.legends.push({
      type: 'art',
      label: 'Link to cut',
      width: 30,
      height: 24,
      marks: [
        circle(6, 12, 5.5, { fill: orange }),
        path('M6 9.5L20 8L30 12L20 16L6 14.5Z', { fill: orange }),
      ],
    })
  const { leaves } = c.atlas
  const [first] = loops
  const long = trains[0] ?? []
  if (first) {
    c.find(
      count(first.nodes.length, 'capability') +
        ' wait for each other in one loop: ' +
        list([...new Set([...first.ring, ...first.nodes])].map((x) => x.short)) +
        '.',
      first.nodes,
    )
    const cuts = loops.flatMap((l) => l.cuts)
    c.find(
      (loops.length > 1 ? 'The model has ' + count(loops.length, 'loop') + '. ' : '') +
        'Cut ' +
        cuts.length +
        ' of ' +
        count(c.links.length, 'link') +
        ', and no loop is left. Start with ' +
        cuts[0].from.short +
        ' to ' +
        cuts[0].to.short +
        '.',
      cuts.flatMap((l) => [l.from, l.to]),
    )
    c.find(
      behind.length
        ? count(behind.length, 'more capability', 'more capabilities') +
            (behind.length === 1 ? ' waits' : ' wait') +
            ' behind ' +
            (loops.length > 1 ? 'the loops' : 'the loop') +
            '. Together, this is ' +
            Math.round(((behind.length + inside.size) / leaves.length) * 100) +
            '% of the model.'
        : 'No other capability waits behind ' + (loops.length > 1 ? 'the loops.' : 'the loop.'),
      behind,
    )
  } else c.find('This model has no loop. No capability waits for itself, so all gears can turn.')
  if (long.length > 1)
    c.find(
      (first ? 'Outside the loops, the' : 'The') +
        ' longest chain has ' +
        count(long.length, 'capability') +
        ', from ' +
        long[0].short +
        ' to ' +
        long[long.length - 1].short +
        '.',
      long,
    )
  c.description =
    'The inside of a watch. ' +
    (first
      ? count(inside.size, 'capability') +
        ' in ' +
        count(loops.length, 'loop') +
        ' are gold gears that cannot turn. ' +
        count(behind.length, 'capability') +
        (behind.length === 1 ? ' waits' : ' wait') +
        ' behind them.'
      : 'All gears can turn, because the links have no loop.')
}
