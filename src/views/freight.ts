import type { Node } from '../model/types.js'
import { g, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { arrow, curve, engine, glass, link, lookOf, paleOf, stroke, wheels } from './freight-art.js'
import type { Look } from './freight-art.js'
import { tell } from './freight-findings.js'
import { arrows, bold, front, pad, planOf } from './freight-plan.js'
import type { Band, Part, Plan } from './freight-plan.js'
import { degrees, isOut, tiesOf, trainsOf } from './freight-trains.js'
import type { Direction, Train, Wagon } from './freight-trains.js'
import { defineView } from './view.js'
import type { Context, Data } from './view.js'

/** The capability that most others need. */
const hub = (data: Data) =>
  data.atlas.memo('freight hub', () => {
    const { needed } = degrees(tiesOf(data).list)
    return data.atlas.leaves.reduce((a, b) => (needed(b) > needed(a) ? b : a))
  })

/** What each part of the drawing needs. */
interface Yard {
  c: Context
  p: Plan
  look: Look
  /** The capability that has its full colour in each train. */
  lit: Node
}

/** The rails, the sleepers and the switches of one domain, and its sign. */
function tracks({ c, p, look }: Yard, b: Band): Mark[] {
  const { size } = p
  const x0 = b.x + p.sign,
    x1 = b.x + p.width
  const top = b.y - size * 0.15,
    height = b.height + size * 0.1
  const middle = top + height / 2
  let rails = '',
    fan = ''
  for (let i = 0; i < b.rows; i++) {
    const y = railOf(p, b.y + i * p.pitch)
    rails += 'M' + n(x0 + p.fan) + ' ' + n(y) + 'H' + n(x1)
    fan += curve(x0, middle, x0 + p.fan, y)
  }
  const thin = Math.max(1, size * 0.085)
  const marks = [
    rect(x0, top, p.width - p.sign, height, { fill: look.bed }),
    ...sleepers(p, rails, look.sleeper, look.rail),
  ]
  if (!b.domain) return marks
  const fill = c.plate(c.color(b.domain))
  const name = c.text.place(b.domain.short, {
    width: p.sign - size * 1.1,
    height: Math.max(size * 1.2, height - 4),
    max: size + 2.5,
    min: size,
    weight: 700,
    lines: 5,
  })
  return [
    ...marks,
    stroke(fan, look.rail, thin),
    c.cap(
      b.domain,
      { x: b.x, y: top, width: p.sign, height },
      { 'data-group': 1 },
      rect(b.x, top, p.sign, height, { rx: Math.min(4, height * 0.2), fill }),
      c.block(b.x + size * 0.6, middle, name, {
        'text-anchor': 'start',
        'font-weight': 700,
        fill: c.on(fill),
      }),
    ),
  ]
}

/** Empty tracks above and below the trains, when a small model leaves a part of the yard free. */
function empty({ c, p, look }: Yard): Mark[] {
  const out: Mark[] = []
  for (const x of new Set(p.bands.map((b) => b.x))) {
    const own = p.bands.filter((b) => b.x === x)
    const top = own[0].y,
      low = own[own.length - 1].y + own[own.length - 1].height
    let d = ''
    for (let y = top - p.size - p.pitch * 0.5; y > 0; y -= p.pitch)
      d += 'M' + n(x) + ' ' + n(y) + 'h' + n(p.width)
    for (let y = low + p.size + p.pitch * 0.5; y < c.height; y += p.pitch)
      d += 'M' + n(x) + ' ' + n(y) + 'h' + n(p.width)
    if (d) out.push(...sleepers(p, d, c.shade(look.ground, 0.06), c.shade(look.ground, 0.16)))
  }
  return out
}

/** A rail on its sleepers. */
const sleepers = (p: Plan, d: string, sleeper: string, rail: string) => [
  stroke(d, sleeper, p.size * 0.3, { 'stroke-dasharray': n(p.size * 0.28) + ' ' + n(p.size * 0.44) }),
  stroke(d, rail, Math.max(1, p.size * 0.085)),
]

/** The place of the rail for a track that begins at `y`. */
const railOf = (p: Plan, y: number) => y + p.body + p.size * 0.12 + wheelOf(p) * 1.25
const wheelOf = (p: Plan) => Math.min((p.pitch - p.body) * 0.42, p.size * 0.3)

/** The part of a train that stands on one track. */
function partOf(yard: Yard, q: Part): Mark[] {
  const { c, p, look } = yard
  const { size, body } = p
  const step = p.wagon + p.gap
  const cars = q.to - q.from
  const head = q.from ? p.indent : p.engine
  const x0 = q.right ? q.x : q.x + head + p.gap
  /** The place of a wagon. The first one is always next to its locomotive. */
  const at = (i: number) => x0 + (q.right ? cars - 1 - i : i) * step
  const own = q.right ? q.x + cars * step : q.x
  const rail = railOf(p, q.y),
    r = wheelOf(p)
  let round = q.from ? '' : wheels(own, rail, p.engine, r)
  for (let i = 0; i < cars; i++) round += wheels(at(i), rail, p.wagon, r)
  const frame =
    'M' + n(q.right ? x0 : x0 - p.gap) + ' ' + n(q.y + body + size * 0.04) + 'h' + n(cars * step)
  const marks: Mark[] = [
    stroke(round, look.iron, r * 2, { 'stroke-linecap': 'round' }),
    ...(cars ? [stroke(frame, look.iron, Math.max(1, size * 0.1))] : []),
    ...q.train.wagons.slice(q.from, q.to).map((w, i) => wagon(yard, w, at(i), q.y)),
  ]
  if (q.head !== undefined) {
    const d = link(q.x + size * 1.1, q.head + body, q.y + body * 0.5, x0, size * 0.6)
    return [stroke(d, look.engine, Math.max(2, size * 0.24)), ...marks]
  }
  return [...marks, locomotive(yard, q.train, own, q.y, q.right)]
}

function locomotive({ c, p, look, lit }: Yard, train: Train, x: number, y: number, right: boolean): Mark {
  const { size, engine: w } = p
  const { node } = train
  const fill = node === lit ? c.plate(c.color(node)) : look.engine
  // The one in full colour is a little higher, so that the ring of a selection does not cover its name.
  const grow = node === lit ? Math.min(1.6, size * 0.15) : 0
  const h = p.body + 2 * grow
  y -= grow
  const ink = c.on(fill)
  const total = String(train.wagons.length)
  const base = y + h / 2 + size * 0.33
  // The window is in front of the name, and the number of wagons is behind it.
  const nose = h * front + size * 0.35,
    back = size * 0.5
  const left = x + (right ? back : nose),
    room = w - nose - back
  const large = size + bold
  const name = c.title(node, large, room - c.text.width(total, large, 600) - size * 0.4 + 0.01, 700)
  return c.cap(
    node,
    { x, y, width: w, height: h },
    {},
    path(engine(x, y, w, h, right), { fill, 'data-mark': 1 }),
    path(glass(x, y, w, h, right), { fill: look.glass }),
    rect(x + (right ? 0 : h * 0.12), y + h - size * 0.13, w - h * 0.12, size * 0.15, {
      fill: c.color(node),
    }),
    c.label(left, base, name, large, { 'font-weight': 700, fill: ink }),
    c.label(left + room, base, total, large, { 'text-anchor': 'end', 'font-weight': 600, fill: ink }),
  )
}

function wagon({ c, p, look, lit }: Yard, w: Wagon, x: number, y: number): Mark {
  const { size, body } = p
  const on = w.node === lit
  const fill = !w.node ? look.outside : on ? c.plate(c.color(w.node)) : paleOf(look, c.color(w.node))
  const ink = c.on(fill)
  const edge = size * pad
  const width = p.wagon - 2 * edge - (w.both ? size * arrows : 0) + 0.01
  const weight = on ? 600 : 500
  return g(
    w.node ? { 'data-cap': w.node.id } : {},
    // The area for the pointer, and for the ring of a selection. The ring must not cover the name.
    w.node && rect(x, y - size * 0.12, p.wagon, body + size * 0.3, { fill: fill, 'fill-opacity': 0 }),
    rect(x, y, p.wagon, body, { rx: Math.min(3, size * 0.15), fill }),
    c.label(x + edge, y + body / 2 + size * 0.34, c.text.cut(w.name, size, width, weight), size, {
      fill: ink,
      'font-weight': on ? 600 : null,
    }),
    w.both &&
      stroke(arrow(x + p.wagon - edge - size * 0.36, y + body / 2, size), ink, Math.max(1, size * 0.1)),
  )
}

export const freight = defineView({
  id: 'freight',
  title: 'Goods yard',
  question: 'Who needs whom, name by name?',
  family: 'connection',
  guide:
    'Each locomotive is a capability. Its wagons are the capabilities that it needs, in the colour of their domain. The most shared wagon stands first. Select a name to find it in all trains. Two arrows: each one needs the other.',
  aspect: 1.5,
  least: 560,
  ground: (t) => lookOf(t).ground,
  follows: 'capability',
  // The second level of a large model has about this many capabilities, with some hundred links.
  limit: 110,
  most: 700,
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      whole: true,
      hint: 'Add links between capabilities: from the one that supplies to the one that receives.',
    },
  ],
  params: (data) => [
    {
      key: 'direction',
      label: 'Wagons',
      type: 'choice',
      options: [
        { value: 'needs', label: 'What each one needs' },
        { value: 'needed', label: 'Who needs each one' },
      ],
      default: 'needs',
    },
    { key: 'capability', label: 'Wagon in full colour', type: 'capability', default: hub(data).id },
    {
      key: 'order',
      label: 'Trains',
      type: 'choice',
      options: [
        { value: 'long', label: 'Longest first' },
        { value: 'model', label: 'Order of the model' },
      ],
      default: 'long',
    },
  ],
  draw(c) {
    const direction = c.param('direction') as Direction
    const longest = c.param('order') === 'long'
    const ties = tiesOf(c)
    const p = c.keep('yard ' + direction + ' ' + longest, () =>
      planOf(c, trainsOf(c, ties, direction), longest, hub(c)),
    )
    if (p.enlarge > 1) c.enlarge = p.enlarge
    const lit = c.atlas.find(String(c.param('capability')))?.leaves[0] ?? hub(c)
    const yard: Yard = { c, p, look: lookOf(c.theme), lit }
    c.add(
      empty(yard),
      p.bands.map((b) => tracks(yard, b)),
      p.bands.map((b) => b.parts.map((q) => partOf(yard, q))),
    )
    if (ties.list.some(({ from, to }) => isOut(from) || isOut(to)))
      c.legends.push({
        type: 'items',
        items: [{ label: 'A capability in another part of the model', color: yard.look.outside }],
      })
    tell(c, ties, lit, hub(c))
  },
})
