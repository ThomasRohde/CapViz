import type { Node } from '../model/types.js'
import { path } from '../scene/node.js'
import { clamp } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { stand } from './stadium-bowl.js'
import type { Stand } from './stadium-bowl.js'
import { grass, lookOf, toneOf } from './stadium-field.js'
import type { Look } from './stadium-field.js'
import { lineUp } from './stadium-names.js'
import { modesOf, queue } from './stadium-need.js'
import type { Mode, Queue, Seat } from './stadium-need.js'
import { pins, place, steps } from './stadium-seats.js'
import { corners, facts, signs } from './stadium-wall.js'
import { report } from './stadium-words.js'
import { count, Data, defineView } from './view.js'
import type { Context } from './view.js'

export const stadium = defineView({
  id: 'stadium',
  title: 'Stadium',
  question: 'Which few of all our capabilities need us first?',
  family: 'quality',
  guide:
    'Each seat is a capability. Need is importance times the gap to the target, or the measure that you choose. The highest need sits next to the field, and the field shows the first names. Empty seats have no data.',
  aspect: 1.6,
  least: 800,
  limit: 6000,
  most: 6000,
  ground: (t) => lookOf(t).ground,
  channels: [
    {
      key: 'value',
      label: 'Value now',
      kind: 'measure',
      roles: ['maturity', 'risk'],
      any: 'unknown',
      hint: 'Add a value for each capability, such as its maturity.',
    },
    {
      key: 'target',
      label: 'Target',
      kind: 'measure',
      roles: ['target'],
      optional: true,
      hint: 'Add the target for this value. Without it, the best value of the scale is the target.',
    },
    {
      key: 'importance',
      label: 'Importance',
      kind: 'measure',
      roles: ['importance'],
      optional: true,
      hint: 'Add the importance of each capability. Without it, only the gap decides.',
    },
    {
      key: 'cost',
      label: 'Cost',
      kind: 'measure',
      roles: ['cost', 'people'],
      optional: true,
      hint: 'Add a yearly cost. It decides between capabilities with the same need.',
    },
    {
      key: 'assessed',
      label: 'Last assessment',
      kind: 'measure',
      roles: ['assessed'],
      types: ['date', 'number'],
      optional: true,
      hint: 'Add the date of the last assessment.',
    },
  ],
  params: (data) => {
    const modes = modesOf(data)
    const all = data.atlas.leaves.length
    return [
      {
        key: 'show',
        label: 'The first seats have',
        type: 'choice',
        options: modes,
        default: modes[0].value,
      },
      ...(all > 1
        ? [
            {
              key: 'names',
              label: 'Names on the field',
              type: 'range' as const,
              min: Math.min(5, Math.max(1, all - 1)),
              max: Math.min(20, all),
              step: 1,
              default: clamp(Math.round(all / 5), Math.min(5, all - 1), 16),
            },
          ]
        : []),
    ]
  },
  draw(c) {
    const look = lookOf(c.theme)
    const mode = String(c.param('show')) as Mode
    const q = c.keep('queue ' + mode, () => queue(new Data(c.atlas, c.view, c.encoding), mode))
    const first = q.waiting.slice(0, c.atlas.leaves.length > 1 ? c.range('names') : 1)
    const blocks = blocksOf(c, q)
    const plan = c.keep('arena', () => arena(c, blocks))
    const { oval, depth, ring, track } = plan
    const number = new Map(first.map((s, i) => [s, i + 1]))
    const field: Box = {
      x: oval.cx - oval.width / 2 + track,
      y: oval.cy - oval.height / 2 + track,
      width: oval.width - 2 * track,
      height: oval.height - 2 * track,
    }
    const radius = Math.max(6, oval.radius - track)
    const inset = radius * 0.3 + Math.min(field.width, field.height) * 0.018
    const up = lineUp(c, look, q, first, pad(field, inset + clamp(field.width * 0.02, 8, 34), inset + 4))
    const spots = first.map((s) => {
      const i = blocks.findIndex((b) => b.seats.includes(s))
      return plan.blocks[i].seats[blocks[i].seats.indexOf(s)]
    })
    c.add(
      path(oval.path(depth + ring, 7, 9), { fill: look.shadow }),
      path(oval.path(depth + ring), { fill: look.wall }),
      path(oval.path(depth + ring * 0.12), { fill: look.stand }),
      steps(plan, look),
      signs(c, plan, blocks, look),
      path(oval.path(-1), { fill: look.track }),
      grass(c, look, field, radius, up.stripes),
      blocks.map((b, i) =>
        b.seats.map((s, k) => place(c, look, q, plan, s, plan.blocks[i].seats[k], number.get(s))),
      ),
      plan.pins && pins(c, plan, spots),
      up.marks,
      corners(c, plan, facts(c, q, first), look),
    )
    for (const s of q.known)
      c.note(
        s.node,
        q.noun.replace(/^./, (l) => l.toUpperCase()),
        q.text(s.need!),
      )
    legend(c, q, look)
    report(c, q, first)
    c.description =
      'A stadium from above with ' +
      count(q.seats.length, 'seat') +
      '. Each seat is a capability, and the ones that need us most sit next to the field. The field shows ' +
      count(first.length, 'name') +
      '.'
  },
})

function legend(c: Context, q: Queue, look: Look) {
  if (!q.known.length) return
  c.legends.push({
    type: 'ramp',
    label: q.label,
    colors: [0, 0.25, 0.5, 0.75, 1].map((t) => toneOf(look, t)),
    from: q.text(0),
    to: q.text(q.top),
  })
  if (c.atlas.domains.some((d) => d.children.length) && q.known.some((s) => s.bad))
    c.legends.push({
      type: 'items',
      items: [{ label: 'Count on the wall: ' + q.brief, color: look.plate }],
    })
}

export interface Crowd {
  /** The domain of the block. A list without domains has one block without a name. */
  domain?: Node
  seats: Seat[]
}

function blocksOf(c: Context, q: Queue): Crowd[] {
  if (c.atlas.domains.every((d) => !d.children.length)) return [{ seats: q.seats }]
  const map = new Map<Node, Seat[]>(c.atlas.domains.map((d) => [d, []]))
  for (const s of q.seats) map.get(s.node.domain)!.push(s)
  return [...map].map(([domain, seats]) => ({ domain, seats }))
}

const pad = (b: Box, x: number, y: number): Box => ({
  x: b.x + x,
  y: b.y + y,
  width: b.width - 2 * x,
  height: b.height - 2 * y,
})

export interface Arena extends Stand {
  /** The width of the outer wall. */
  ring: number
  /** The path between the seats and the grass. */
  track: number
  /** True when the seats are too small for a number. Then the numbers stand on the path. */
  pins: boolean
}

function arena(c: Context, blocks: readonly Crowd[]): Arena {
  const side = Math.min(c.width, c.height)
  const ring = clamp(side * 0.036, 20, 34)
  const plan = stand(
    blocks.map((b) => b.seats.length),
    {
      cx: c.width / 2 - 3,
      cy: c.height / 2 - 4,
      width: c.width - 2 * ring - 12,
      height: c.height - 2 * ring - 14,
      depth: (side - 2 * ring) * 0.205,
      most: 110,
    },
  )
  const small = Math.min(plan.seat.width, plan.seat.depth) < 9.5
  return { ...plan, ring, pins: small, track: small ? 15 : clamp(plan.deep * 0.6, 8, 20) }
}
