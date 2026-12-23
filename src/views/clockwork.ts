import type { Link, Node } from '../model/types.js'
import { blob, clamp, draw as outline, range, superellipse } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { circle, g, h, path, rect } from '../scene/node.js'
import type { Attrs, Mark } from '../scene/node.js'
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
import { opened } from './clockwork-cut.js'
import { sizeOf, stepsOf, waiting, waits } from './clockwork-loops.js'
import type { Loop, Step, Waits } from './clockwork-loops.js'
import { halo } from './parts.js'
import { count, defineView, list } from './view.js'
import type { Context, Data, Legend } from './view.js'

/** The loops of a model and the cuts that open them, which no size and no theme can change. */
const loopsOf = (data: Data) =>
  data.atlas.memo('clockwork', () => {
    const w = waits(data.atlas.leaves, data.links)
    return { w, steps: stepsOf(data.atlas.leaves, data.links, w.loops) }
  })

/** The watch after some cuts. */
interface State {
  now: Step
  /** The number of cuts, and the next one. */
  cuts: number
  next?: Step
  /** The links that are still there. */
  links: Link[]
  /** The links that would help as much as the next cut. */
  same: ReadonlySet<Link>
}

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
function rim(c: Context, now: Step, nodes: Node[], f: Frame, bezel: number, named: boolean, colour: Metal) {
  if (!nodes.length) return []
  const by = bezel + (named ? 14 : 11)
  const edge = superellipse(f.cx, f.cy, f.rx - by, f.ry - by, f.power, 360)
  const line = follow([...edge.slice(270), ...edge.slice(0, 270)])
  const pitch = line.all / nodes.length
  let places = nodes.map((_, i) => (i + 0.5) * pitch)
  const names = (max: number) =>
    nodes.map((l, i) => {
      const { ny } = line.at(places[i])
      const word = Math.max(...l.short.split(/\s+/).map((x) => c.text.width(x, max)))
      return c.text.place(l.short, {
        width: Math.min(80, Math.max(word + 1, Math.abs(ny) > 0.9 ? clamp(pitch - 10, 46, 80) : 62)),
        height: 38,
        max,
        min: 9.5,
        lines: 3,
      })
    })
  let texts = named ? names(11.5) : []
  // Each name gets the space that it needs along the rim, and all get the same gap.
  for (let t = 0; t < 6 && named; t++) {
    const need = nodes.map((_, i) => {
      const { nx, ny } = line.at(places[i])
      return Math.max(15, Math.abs(ny) * texts[i].width + Math.abs(nx) * texts[i].height)
    })
    const gap = (line.all - need.reduce((a, b) => a + b, 0)) / nodes.length
    let s = 0
    places = need.map((v) => (s += v + gap) - (v + gap) / 2)
    texts = names(gap < 5 ? 9.5 : gap < 9 ? 10.5 : 11.5)
  }
  const size = clamp(pitch * 0.12, 2.2, 6)
  return nodes.map((l, i) => {
    const { x, y, nx, ny } = line.at(places[i])
    const late = now.behind.has(l) || now.inside.has(l)
    const text = texts[i]
    const far = text ? 11 + (Math.abs(nx) * text.width) / 2 + (Math.abs(ny) * text.height) / 2 : 0
    return c.cap(
      l,
      { x: x - 8, y: y - 8, width: 16, height: 16 },
      {},
      late && [
        circle(x, y, size + clamp(size * 0.75, 1.6, 4.2), { fill: gold.face }),
        circle(x, y, size + clamp(size * 0.28, 0.5, 1.5), { fill: colour.rim }),
      ],
      circle(x, y, late ? size : size * 0.6, { fill: c.color(l), 'data-mark': 1 }),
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
  most: 700,
  guide:
    'Gold gears form a loop: each waits for the one before it, so none can start. Cut the link at the hand, and see what can start. The spring wheel counts all that wait. Large gears have many links.',
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      hint: 'Add links between capabilities. Each link goes from the capability that supplies to the one that needs it.',
    },
  ],
  params: (data) => {
    const most = loopsOf(data).steps.length - 1
    return most
      ? [
          {
            key: 'cuts',
            label: 'Links that we cut',
            type: 'range',
            min: 0,
            max: most,
            step: 1,
            default: 0,
          },
        ]
      : []
  },
  draw(c) {
    const { leaves } = c.atlas
    const { w, steps } = loopsOf(c)
    const state = stateOf(c, steps, w.loops)
    const { now } = state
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
    const depth = less < 1 ? [0, 0] : named ? [94, 61] : [22, 22]
    const inner: Frame = { ...case_, rx: case_.rx - bezel - depth[0], ry: case_.ry - bezel - depth[1] }
    const { parts, trains, plan } = c.keep('movement', () => movement(c, w, inner))
    const { unit } = plan
    const stuck = (x: Node) => now.inside.has(x) || now.behind.has(x)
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
    const cut = parts.map(({ nodes, part }) => {
      const own = discsOf(part, tip)
      // The hub of this loop, and all that belongs to other loops and trains.
      const others = [...discs.filter((d) => own.every((o) => o.x !== d.x || o.y !== d.y)), hubOf(part)]
      return opened(nodes, part, state.links, (x) => !stuck(x), unit, others)
    })
    const all = [...discs, ...cut.flatMap((o) => discsOf(o, tip))]
    const wall = clamp(unit * 0.42, 9, 26)
    const [bridge, hole, seat] = c.keep('openings ' + state.cuts, () => [
      ...around(all, inner, 14, [wall + 6]),
      ...around(all, inner, 8, [6, 6 + wall * 0.5]),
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
    for (const { nodes, gears } of trains)
      c.add(nodes.map((x, i) => wheel(c, x, gears[i], 'free', tip, i % 2 ? 'back' : 'spin')))
    // In a train, a small arrow at each contact points to the capability that needs the other one.
    for (const { gears } of trains)
      c.add(
        gears.slice(1).map((b, i) => {
          const a = gears[i]
          const turn = Math.atan2(b.y - a.y, b.x - a.x)
          const x = a.x + (a.r - tip * 0.2) * Math.cos(turn),
            y = a.y + (a.r - tip * 0.2) * Math.sin(turn)
          return path(pointer(x, y, turn, clamp(unit * 0.06, 3.6, 7)), {
            fill: '#FFFFFF',
            stroke: colour.deep,
            'stroke-width': 2.4,
            'stroke-linejoin': 'round',
            'paint-order': 'stroke',
          })
        }),
      )
    if (plan.balance) c.add(balance(c, plan.balance, colour, sizeOf(now)))
    const flags: Mark[] = []
    parts.forEach((p, i) => {
      const { gears, turns } = cut[i]
      const kind = (x: Node) => (now.inside.has(x) ? 'loop' : now.behind.has(x) ? 'behind' : 'free')
      c.add(p.nodes.map((x, k) => wheel(c, x, gears[k], kind(x), tip, turns.get(x))))
      const { marks, flag } = dial(c, p.loop, p.nodes, p.part, gears, tip, colour, state, discs, inner)
      c.add(marks)
      flags.push(...flag)
    })
    c.add(flags)

    c.add(
      rim(
        c,
        now,
        leaves.filter((l) => !geared.has(l)),
        case_,
        bezel,
        named,
        colour,
      ),
    )
    for (const l of leaves)
      c.note(
        l,
        'State',
        now.inside.has(l) ? 'Waits in a loop' : now.behind.has(l) ? 'Waits behind a loop' : 'Can start',
      )
    report(c, w, steps, state, colour)
  },
})

function stateOf(c: Context, steps: readonly Step[], loops: readonly Loop[]): State {
  const cuts = clamp(Math.round(c.range('cuts')) || 0, 0, steps.length - 1)
  const gone = new Set(steps.slice(1, cuts + 1).map((s) => s.cut))
  const links = c.links.filter((l) => !gone.has(l))
  const next = steps[cuts + 1]
  const loop = loops.find((l) => next && l.links.includes(next.cut!))
  const same = c.keep('same ' + cuts, () => {
    if (!next || !loop) return []
    return loop.ring.flatMap((from, i) => {
      const to = loop.ring[(i + 1) % loop.ring.length]
      const link = links.find((l) => l.from === from && l.to === to)
      if (!link || link === next.cut) return []
      const rest = waiting(
        c.atlas.leaves,
        links.filter((l) => l !== link),
      )
      return sizeOf(rest) <= sizeOf(next) ? [link] : []
    })
  })
  return { now: steps[cuts], cuts, next, links, same: new Set(same) }
}

type Kind = 'loop' | 'behind' | 'free'

/** A gear with the name of its capability. The teeth and the spokes can turn round the name. */
function wheel(c: Context, node: Node, x: Gear, kind: Kind, tip: number, turn?: 'spin' | 'back'): Mark {
  const tone = kind === 'loop' ? gold : steel
  const hue = c.color(node)
  const least = c.width < 1000 ? 7.5 : 9.5
  const nameIn = (face: number, min: number) =>
    c.text.fit(node.short, {
      width: face * 1.76,
      height: face * 1.45,
      max: clamp(x.r * 0.24, 10.5, 20),
      min,
      weight: 600,
      lines: 4,
    })
  // A small gear has a larger middle in place of long spokes, so that its name fits.
  const faces = [x.r < 44 ? 0.74 : 0.67, 0.78, 0.82, 0.86].map((k) => k * x.r)
  const face = faces.find((f) => nameIn(f, 9.5)) ?? faces[faces.length - 1]
  const name =
    nameIn(face, least) ??
    c.text.place(node.short, { width: x.r * 2, height: face * 1.45, max: least, min: least, weight: 600 })
  const collar = Math.max(1.4, x.r * 0.035)
  return c.cap(
    node,
    { x: x.x - face, y: x.y - face, width: 2 * face, height: 2 * face },
    {},
    g(
      turn ? alive(turn, { time: x.teeth * 0.7 }) : {},
      circle(x.x, x.y, x.r + tip, { fill: 'none' }),
      path(
        toothed(x) +
          (face < x.r * 0.8 ? windows(x, x.r * 0.5, x.r * 0.85, x.teeth > 60 ? 6 : 5, x.r * 0.09) : ''),
        { fill: tone.face, 'fill-rule': 'evenodd' },
      ),
      circle(x.x, x.y, x.r * 0.91, { fill: 'none', stroke: tone.dark, 'stroke-width': 1.1 }),
    ),
    // One that waits behind a loop has a gold ring, as its jewel would have.
    kind === 'behind' && circle(x.x, x.y, face + collar + 3, { fill: gold.face }),
    circle(x.x, x.y, face + collar, { fill: tone.light }),
    circle(x.x, x.y, face, { fill: hue, 'data-mark': 1 }),
    c.block(x.x, x.y, name, {
      'font-weight': 600,
      fill: c.on(hue),
      ...(name.width > face * 1.9 ? halo(hue, 2.4) : {}),
    }),
  )
}

/** The disc with the number of a loop: in the middle of the ring, or beside a small ring. */
function hubOf(part: Part): Disc {
  const out = part.extra?.[0]
  const at = out ?? part.hole!
  const r = out ? at.r * 0.82 : clamp(at.r * (at.r < 74 ? 0.58 : 0.4), Math.min(at.r * 0.8, 17), 60)
  return { x: at.x, y: at.y, r }
}

/** The middle of a loop: the number that still waits in it, the direction, and a hand for each cut. */
function dial(
  c: Context,
  loop: Loop,
  nodes: readonly Node[],
  part: Part,
  gears: readonly Gear[],
  tip: number,
  colour: Metal,
  state: State,
  discs: readonly Disc[],
  frame: Frame,
): { marks: Mark[]; flag: Mark[] } {
  const out = part.extra?.[0]
  const at = out ?? part.hole!
  const hub = hubOf(part).r
  const marks: Mark[] = []
  const flag: Mark[] = []
  const left = loop.nodes.filter((x) => state.now.inside.has(x)).length
  /** The point between two gears that touch, or that touched before the cut. */
  const touch = (from: Node, to: Node, list: readonly Gear[]) => {
    const i = nodes.indexOf(from),
      j = nodes.indexOf(to)
    if (i < 0 || j < 0) return undefined
    const [a, b] = [part.gears[i], part.gears[j]]
    if (Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r) > 0.5) return undefined
    const [p, q] = [list[i], list[j]]
    const all = Math.hypot(q.x - p.x, q.y - p.y)
    const t = (p.r + (all - p.r - q.r) / 2) / all
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, turn: Math.atan2(q.y - p.y, q.x - p.x) }
  }
  // An arrow at each contact points to the capability that waits.
  if (!out && at.r > 40 && left) {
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
      const p = touch(from, to, part.gears)
      const link = state.links.find((l) => l.from === from && l.to === to)
      if (!p || !link || state.next?.cut === link) return
      const good = state.same.has(link)
      const s = clamp(at.r * 0.055, 4, 8) * (good ? 1.35 : 1)
      const far = Math.hypot(p.x - at.x, p.y - at.y)
      const k = at.r * 0.86
      const x = at.x + ((p.x - at.x) / far) * k,
        y = at.y + ((p.y - at.y) / far) * k
      const across = Math.atan2(y - at.y, x - at.x)
      // The arrow lies on the circle round the hub, and goes the same way as the link.
      const way = Math.cos(p.turn - across - Math.PI / 2) > 0 ? 1 : -1
      marks.push(
        path(pointer(x, y, across + (way * Math.PI) / 2, s), { fill: good ? orange : colour.light }),
      )
    })
  }
  for (const cut of loop.cuts) {
    const gone = !state.links.includes(cut)
    const first = state.next?.cut === cut
    const p = touch(cut.from, cut.to, gone ? gears : part.gears)
    if (!p) continue
    if (gone) {
      // A small ring shows where a link was. A click brings it back.
      marks.push(
        circle(p.x, p.y, Math.max(3.4, tip), {
          fill: colour.deep,
          stroke: orange,
          'stroke-width': 2,
        }),
      )
      continue
    }
    const tone = first ? orange : later
    // No hand can go through a gear, so a link outside the ring gets a mark on its teeth.
    const inside = loop.ring.includes(cut.from) && loop.ring.includes(cut.to)
    const hand = inside
      ? handTo(at, p, hub, tip, first ? 0.27 : 0.15, { fill: tone, stroke: colour.deep })
      : circle(p.x, p.y, Math.max(4, tip * 1.8), { fill: tone, stroke: colour.deep, 'stroke-width': 1.5 })
    if (!first) {
      marks.push(hand)
      continue
    }
    const click = { 'data-set': 'cuts=' + (state.cuts + 1) }
    marks.push(g(click, hand))
    const start = sizeOf(state.now) - sizeOf(state.next!)
    const words = [state.cuts ? 'Cut next' : 'Cut first', start ? start + ' can start' : '']
    const away = Math.atan2(p.y - at.y, p.x - at.x) + (out ? Math.PI : inside ? 0 : Math.PI)
    const note = flagAt(
      c,
      out ? { x: at.x, y: at.y, r: hub } : { ...p, r: 0 },
      away,
      words,
      colour,
      [...discs.filter((d) => d !== at), ...(out ? [{ x: at.x, y: at.y, r: hub + 2 }] : [])],
      frame,
    )
    if (note) flag.push(g(click, note))
  }
  const waitsHere = left > 0
  marks.push(
    circle(at.x, at.y, hub + 1.5, { fill: colour.deep }),
    circle(at.x, at.y, hub, { fill: waitsHere ? orange : steel.face }),
    c.label(at.x, at.y + hub * 0.42, String(left), hub * 1.2, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: waitsHere ? '#FFFFFF' : '#102B35',
    }),
  )
  return { marks, flag }
}

/** The colour of a hand for a later cut. */
const later = '#9C5636'

/** The shape of a small arrow with its middle at `x`, `y`. */
const pointer = (x: number, y: number, a: number, s: number) => {
  const q = (u: number, v: number): Point => [
    x + s * (u * Math.cos(a) - v * Math.sin(a)),
    y + s * (u * Math.sin(a) + v * Math.cos(a)),
  ]
  return outline([q(1.5, 0), q(-0.7, 1.1), q(-0.2, 0), q(-0.7, -1.1)])
}

/** A hand of the watch from the hub to the point where two gears touch. */
function handTo(
  at: Disc,
  p: { x: number; y: number },
  hub: number,
  tip: number,
  part: number,
  attrs: Attrs,
) {
  const turn = Math.atan2(p.y - at.y, p.x - at.x)
  const long = Math.hypot(p.x - at.x, p.y - at.y) + tip * 0.5
  const thick = Math.max(2.6, hub * part)
  const wide = Math.max(hub * 1.3, at.r * 0.92)
  const q = (u: number, v: number): Point => [
    at.x + u * Math.cos(turn) - v * Math.sin(turn),
    at.y + u * Math.sin(turn) + v * Math.cos(turn),
  ]
  return path(
    outline([
      q(0, thick * 0.7),
      q(wide, thick),
      q(long, 1.4),
      q(long, -1.4),
      q(wide, -thick),
      q(0, -thick * 0.7),
    ]),
    { 'stroke-width': 1.5, 'stroke-linejoin': 'round', ...attrs },
  )
}

/** A small plate that says what a cut gives. In a small space it says less, or lies on some teeth. */
function flagAt(
  c: Context,
  from: Disc,
  away: number,
  words: readonly string[],
  colour: Metal,
  discs: readonly Disc[],
  frame: Frame,
): Mark | undefined {
  const thin = discs.map((d) => ({ ...d, r: d.r * 0.86 }))
  return (
    tag(c, from, away, words, colour, discs, frame) ??
    tag(c, from, away, words, colour, thin, frame) ??
    tag(c, from, away, words.slice(0, 1), colour, discs, frame) ??
    tag(c, from, away, words.slice(0, 1), colour, thin, frame)
  )
}

/** It looks for a free place near the cut. */
function tag(
  c: Context,
  from: Disc,
  away: number,
  words: readonly string[],
  colour: Metal,
  discs: readonly Disc[],
  frame: Frame,
): Mark | undefined {
  const size = c.width < 1000 ? 10.5 : 13
  const lines = words.filter(Boolean)
  const w = Math.max(...lines.map((l, i) => c.text.width(l, size, i ? 500 : 700))) + 14,
    h = lines.length * size * 1.16 + 8
  const spread = from.r ? Math.PI : 1.1
  for (let far = from.r + 8; far < 190; far += 5)
    for (let by = 0; by <= spread; by += 0.12)
      for (const a of by ? [away + by, away - by] : [away]) {
        const [ux, uy] = [Math.cos(a), Math.sin(a)]
        // The distance to the edge of the plate, and then to its middle.
        const half = Math.min(w / 2 / Math.max(1e-6, Math.abs(ux)), h / 2 / Math.max(1e-6, Math.abs(uy)))
        const x = from.x + ux * (far + half),
          y = from.y + uy * (far + half)
        const free = discs.every((d) => {
          const dx = Math.max(0, Math.abs(d.x - x) - w / 2),
            dy = Math.max(0, Math.abs(d.y - y) - h / 2)
          return Math.hypot(dx, dy) > d.r + 3
        })
        const corners = [-1, 1].every((i) =>
          [-1, 1].every((j) => insideFrame(frame, x + (i * w) / 2, y + (j * h) / 2, 4)),
        )
        // The line to the plate must not go through a gear.
        const clear = range(12).every((i) => {
          const t = 12 + ((far - 12) * i) / 11
          return (
            far < 14 ||
            discs.every((d) => Math.hypot(from.x + ux * t - d.x, from.y + uy * t - d.y) > d.r - 9)
          )
        })
        if (!free || !corners || !clear) continue
        const start: Point = [from.x + ux * from.r, from.y + uy * from.r],
          end: Point = [from.x + ux * (far + 2), from.y + uy * (far + 2)]
        return g(
          {},
          path(outline([start, end], false), {
            stroke: colour.deep,
            'stroke-width': 5.6,
          }),
          path(outline([start, end], false), {
            stroke: orange,
            'stroke-width': 2.8,
          }),
          rect(x - w / 2, y - h / 2, w, h, {
            rx: 4,
            fill: orange,
            stroke: colour.deep,
            'stroke-width': 1.5,
          }),
          lines.map((l, i) =>
            c.label(x, y - h / 2 + 4 + size * (0.9 + 1.16 * i), l, size, {
              'text-anchor': 'middle',
              'font-weight': i ? 500 : 700,
              fill: '#FFFFFF',
            }),
          ),
        )
      }
  return undefined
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

function report(c: Context, { loops, trains }: Waits, steps: readonly Step[], state: State, colour: Metal) {
  const { leaves } = c.atlas
  const { now, next, cuts, same } = state
  const behind = [...now.behind]
  // The same signs after each cut, because a change of the legend would move the gears.
  c.domainLegend()
  if (loops.length) {
    c.legends.push(token('In a loop', gold))
    if (steps[0].behind.size)
      c.legends.push({
        type: 'art',
        label: 'Behind a loop',
        width: 18,
        height: 24,
        marks: [
          circle(9, 12, 8.4, { fill: gold.face }),
          circle(9, 12, 6, { fill: colour.rim }),
          circle(9, 12, 4.6, { fill: c.quiet }),
        ],
      })
  }
  c.legends.push(token('Can start', steel))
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

  const waitNow = sizeOf(now)
  const part = Math.round((waitNow / leaves.length) * 100)
  const pair = (l: Link) => l.from.short + ' to ' + l.to.short
  const free = (a: Step, b: Step) =>
    leaves.filter((l) => (a.inside.has(l) || a.behind.has(l)) && !b.inside.has(l) && !b.behind.has(l))
  /** What the next cut gives. */
  const ahead = () => {
    if (!next) return
    const start = free(now, next)
    c.find(
      (cuts ? 'Next, cut' : 'First, cut') +
        ' the link from ' +
        pair(next.cut!) +
        '. ' +
        (start.length
          ? 'Then ' + count(start.length, 'capability') + ' can start.'
          : 'It opens a loop, but no capability can start before the next cut.') +
        (same.size ? ' A cut at an orange arrow has the same result.' : ''),
      start.length ? start : [next.cut!.from, next.cut!.to],
    )
  }
  if (cuts) {
    c.find(
      'After ' +
        count(cuts, 'cut') +
        ', ' +
        (waitNow
          ? count(waitNow, 'capability') + ' still ' + (waitNow === 1 ? 'waits' : 'wait')
          : 'no capability waits') +
        '. Before the cuts, it was ' +
        sizeOf(steps[0]) +
        '.',
      waitNow ? [...now.inside, ...behind] : free(steps[0], now),
    )
    const start = free(steps[cuts - 1], now)
    if (start.length && start.length < 40)
      c.find(
        'The last cut lets ' +
          count(start.length, 'capability') +
          ' start: ' +
          list(start.map((x) => x.short)) +
          '.',
        start,
      )
    ahead()
  } else if (loops.length) {
    const [first] = loops
    c.find(
      count(first.nodes.length, 'capability') +
        ' wait for each other in ' +
        (loops.length > 1 ? 'the largest loop' : 'one loop') +
        ': ' +
        list([...new Set([...first.ring, ...first.nodes])].map((x) => x.short)) +
        '.',
      first.nodes,
    )
    c.find(
      (loops.length > 1 ? 'The model has ' + count(loops.length, 'loop') + '. ' : '') +
        (behind.length
          ? count(behind.length, 'more capability', 'more capabilities') +
            (behind.length === 1 ? ' waits' : ' wait') +
            ' behind ' +
            (loops.length > 1 ? 'them' : 'the loop') +
            '. Together, this is ' +
            part +
            '% of the model.'
          : 'No other capability waits behind ' + (loops.length > 1 ? 'them.' : 'the loop.')),
      behind.length ? behind : first.nodes,
    )
    ahead()
    c.find(
      'Cut ' + (steps.length - 1) + ' of ' + count(c.links.length, 'link') + ', and no loop is left.',
      steps.flatMap(({ cut }) => (cut ? [cut.from, cut.to] : [])),
    )
  } else {
    const [long] = trains
    c.find('This model has no loop. No capability waits for itself, so all gears can turn.')
    if (long)
      c.find(
        'The longest chain has ' +
          count(long.length, 'capability') +
          ', from ' +
          long[0].short +
          ' to ' +
          long[long.length - 1].short +
          '.',
        long,
      )
  }
  c.description =
    'The inside of a watch. ' +
    (waitNow
      ? count(now.inside.size, 'capability') +
        ' in a loop are gold gears that cannot turn. ' +
        count(behind.length, 'capability') +
        (behind.length === 1 ? ' waits' : ' wait') +
        ' behind them.'
      : 'All gears can turn, because no loop is left in the links.')
}
