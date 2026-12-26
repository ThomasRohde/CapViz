import type { Node } from '../model/types.js'
import { clamp } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { n, path, rect } from '../scene/node.js'
import { groundOf } from '../scene/theme.js'
import { exact } from './jigsaw-cut.js'
import {
  article,
  canBeRight,
  complete,
  isWhole,
  kindsOf,
  lowest,
  missing,
  percent,
} from './jigsaw-facts.js'
import type { Fact } from './jigsaw-facts.js'
import { iconPath } from './jigsaw-icons.js'
import { below, cutOf, drawArea, drawHead, tonesOf } from './jigsaw-pieces.js'
import type { Small, Tones } from './jigsaw-pieces.js'
import { grid, puzzleOf } from './jigsaw-plan.js'
import type { Puzzle } from './jigsaw-plan.js'
import { say } from './jigsaw-says.js'
import { drawTrays, loose, planTrays } from './jigsaw-tray.js'
import type { Trays } from './jigsaw-tray.js'
import { count, defineView } from './view.js'
import type { Channel, Context } from './view.js'

/**
 * What a small piece is. It is one fact when each capability of the picture is at the lowest level and its pieces
 * are large enough. In all other pictures it is one capability of the lowest level, which is there when it is
 * complete. So a reader who opens a part of a large model goes from the capabilities to their facts.
 */
type Way = 'facts' | 'capabilities'

/** The places of the kinds of facts must be the same in each area, so one area in the middle decides. */
function factRows(c: Context, puzzle: Puzzle, facts: readonly Fact[]): number[] | undefined {
  if (!isWhole(c)) return undefined
  const boxes = puzzle.areas
    .map((a) => below(a.box))
    .sort((a, b) => a.width * a.height - b.width * b.height)
  const rows = grid(facts.length, boxes[Math.floor(boxes.length / 2)])
  const [least] = boxes
  const size = Math.min(least.width / Math.max(...rows), least.height / rows.length)
  return size >= 13 ? rows : undefined
}

/** The small pieces of one capability. */
function smallOf(
  c: Context,
  node: Node,
  way: Way,
  facts: readonly Fact[],
  good: ReadonlySet<Node>,
): Small[] {
  if (way === 'facts')
    return facts.map((f) => {
      const known = f.known.has(lowest(c, node)[0])
      return { known, icons: [f.icon], title: f.label, value: known ? f.text(node) : 'missing' }
    })
  const inside = lowest(c, node)
  const [only] = facts
  return inside.map((l) => {
    const known = good.has(l)
    // A piece of a large model is too small for the signs. The area has one sign when all of it misses a fact.
    if (facts.length > 1) {
      const icons = inside.length > 1 ? [] : facts.filter((f) => !f.known.has(l)).map((f) => f.icon)
      return { known, icons }
    }
    const value = inside.length > 1 ? undefined : known ? only.text(node) : 'no ' + only.noun
    return { known, icons: [], value }
  })
}

/** The size of the small pieces decides if a text has room on them. */
const wordy = (box: Box) => box.width >= 84 && box.height >= 62

function legends(
  c: Context,
  t: Tones,
  way: Way,
  only: Fact | undefined,
  plan: Trays,
  holes: boolean,
  empty: readonly Fact[],
) {
  const plain = c.theme.dark ? '#5F7A86' : '#C9D3D6'
  const piece = path(loose(12, 12, 14, 'legend', 0), {
    fill: plain,
    stroke: t.cut(plain),
    'stroke-width': 0.8,
  })
  const hole = [
    rect(1, 1, 22, 22, { rx: 3, fill: plain }),
    path(loose(12, 12, 14, 'legend', 0), { fill: t.table }),
  ]
  const [there, gone] = only
    ? ['A capability with ' + article(only.noun), 'No ' + only.noun]
    : way === 'facts'
      ? ['One fact of a capability', 'The model does not have it']
      : ['A capability with all facts', 'One or more facts are missing']
  const add = (label: string, marks: typeof hole) =>
    c.legends.push({ type: 'art', label, width: 24, height: 24, marks })
  add(there, [piece])
  if (!holes) return
  add(gone, hole)
  if (empty.length)
    add('No ' + (empty.length === 1 ? empty[0].noun : 'such fact') + ' in the full group', [
      rect(1, 1, 22, 22, { rx: 3, fill: t.table, stroke: t.rim }),
      path(iconPath(empty[0].icon, 12, 12, 7), { fill: t.print, 'fill-rule': 'evenodd' }),
    ])
  const one = path(loose(12, 12, 13, 'one', 1.3), {
    fill: plain,
    stroke: t.cut(plain),
    'stroke-width': 0.8,
  })
  add(
    'In a tray: ' + (plan.unit === 1 ? 'one missing fact' : 'up to ' + count(plan.unit, 'missing fact')),
    [one],
  )
}

const optional = (
  channel: Pick<Channel, 'key' | 'label' | 'kind' | 'hint'> & Partial<Channel>,
): Channel => ({
  roles: [channel.key],
  optional: true,
  ...channel,
})

export const jigsaw = defineView({
  id: 'jigsaw',
  title: 'Jigsaw',
  question: 'What does the model not know yet?',
  family: 'quality',
  guide:
    'The pieces below a name are the capabilities inside it, or its facts when nothing is inside. A hole has something missing. It is a question, not always a fault. Select a tray to see one kind of fact.',
  ground: (t) => groundOf(t, t.name === 'print' ? '#FFFFFF' : '#4E3C31', '#2A211C'),
  limit: 110,
  most: 450,
  channels: [
    optional({
      key: 'units',
      label: 'Owner',
      kind: 'set',
      hint: 'Add the owners or the organisation units, with their capabilities.',
    }),
    optional({ key: 'maturity', label: 'Maturity', kind: 'measure', hint: 'Add a maturity.' }),
    optional({ key: 'target', label: 'Target', kind: 'measure', hint: 'Add a target.' }),
    optional({ key: 'importance', label: 'Importance', kind: 'measure', hint: 'Add an importance.' }),
    optional({ key: 'cost', label: 'Cost', kind: 'measure', hint: 'Add a cost.' }),
    optional({
      key: 'assessed',
      label: 'Last assessment',
      kind: 'measure',
      types: ['date', 'number'],
      hint: 'Add the date of the last assessment.',
    }),
    optional({
      key: 'systems',
      label: 'Systems',
      kind: 'set',
      hint: 'Add the systems, with the capabilities that they support.',
    }),
    optional({
      key: 'links',
      label: 'Links',
      kind: 'links',
      whole: true,
      hint: 'Add links between capabilities.',
    }),
  ],
  params: (data) => [
    {
      key: 'fact',
      label: 'Kind of fact',
      type: 'choice',
      options: [
        { value: 'all', label: 'All facts' },
        ...kindsOf(data).facts.map((f) => ({ value: f.id, label: f.label })),
      ],
      default: 'all',
    },
  ],
  draw(c) {
    const kinds = kindsOf(c)
    const only = kinds.facts.find((f) => f.id === c.param('fact'))
    const facts = only ? [only] : kinds.facts
    const good = complete(c, facts)
    const lost = kinds.facts.map((f) => missing(c, f))
    const t = tonesOf(c)

    const plan = planTrays(c, kinds.facts, lost)
    // In a very small space, there is only the puzzle.
    const small = plan.height > c.height * 0.7
    const trays = small ? { ...plan, height: 0 } : plan
    const box: Box = { x: 2, y: 2, width: exact(c.width - 7), height: exact(c.height - trays.height - 18) }
    const puzzle = c.keep('plan ' + trays.height, () => puzzleOf(c.atlas.domains, box))
    const rows = only ? undefined : factRows(c, puzzle, facts)
    const way: Way = rows ? 'facts' : 'capabilities'
    const cut = c.keep(['cut', way, facts.length, trays.height].join(' '), () =>
      cutOf(puzzle, (i, rest) => rows ?? grid(lowest(c, puzzle.areas[i].node).length, rest), c.atlas.id),
    )

    const holes: string[] = []
    /** The facts that a full group misses. */
    const empty = new Set<Fact>()
    const areas = puzzle.areas.map(({ node, box: place }, i) => {
      const small = smallOf(c, node, way, facts, good)
      const roomy = cut.areas[i].small.every((p) => only || wordy(p.box))
      const inside = lowest(c, node)
      if (!only && inside.length > 1)
        c.note(node, 'Complete', inside.filter((l) => good.has(l)).length + ' of ' + inside.length)
      kinds.facts.forEach((f) => {
        const lacks = inside.filter((l) => !f.known.has(l)).length
        if (lacks) c.note(node, 'No ' + f.noun, inside.length > 1 ? String(lacks) : 'missing')
      })
      const none = inside.length > 1 ? facts.filter((f) => !inside.some((l) => f.known.has(l))) : []
      none.forEach((f) => empty.add(f))
      return drawArea(
        c,
        node,
        place,
        cut.areas[i],
        roomy ? small : small.map((q) => ({ ...q, value: undefined })),
        none.map((f) => f.icon),
        t,
        holes,
      )
    })
    const partOf = (d: Node) => {
      const inside = d.leaves.flatMap((l) => lowest(c, l))
      const known = inside.filter((l) => good.has(l)).length
      return known === inside.length
        ? 'complete'
        : percent(known / inside.length) + (!only ? ' complete' : canBeRight(only) ? ' have one' : ' known')
    }
    const by = clamp(c.height * 0.005, 2.5, 5)
    const some = cut.areas[Math.floor(cut.areas.length / 2)].small[0].box
    const deep = clamp(Math.min(some.width, some.height) * 0.07, 1.3, 4)
    c.add(
      rect(box.x + by * 0.8, box.y + by, box.width, box.height, { fill: t.shade }),
      rect(box.x, box.y, box.width, box.height, { fill: t.shade }),
      // The table is lighter than the shadow that the pieces at the left and above throw into a hole.
      holes.length > 0 &&
        path(holes.join(''), {
          fill: t.table,
          transform: 'translate(' + n(deep * 0.8) + ' ' + n(deep) + ')',
        }),
      areas,
      puzzle.heads.map(({ node }, i) => drawHead(c, node, cut.heads[i], partOf(node), t)),
      !small && drawTrays(c, trays, c.height - trays.height - 1, kinds.facts, lost, t, only),
    )
    for (const group of c.atlas.groups) if (!group.implicit && !c.places.has(group.id)) placeOf(c, group)
    legends(
      c,
      t,
      way,
      only,
      trays,
      lost.some((l) => l.length > 0),
      [...empty],
    )
    say(c, kinds, only)
    c.description =
      'A jigsaw puzzle of ' +
      count(c.atlas.leaves.length, 'capability', 'capabilities') +
      '. A piece is missing where the model misses ' +
      (only ? article(only.noun) : 'a fact') +
      '.' +
      (kinds.others ? ' The model has more kinds of facts: ' + kinds.others + ' have no tray.' : '')
  },
})

/** A group has no piece of its own. Its place is the space of its capabilities. */
function placeOf(c: Context, group: Node) {
  const boxes = group.leaves.map((l) => c.places.get(l.id)!)
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y))
  c.places.set(group.id, {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  })
}
