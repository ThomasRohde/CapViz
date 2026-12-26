import { allOf, levelEnd, levelName, levelsOf, shareOf, shownCount } from '../model/count.js'
import type { Item, ItemSet, Node } from '../model/types.js'
import { g, n, path, rect } from '../scene/node.js'
import type { Child, Mark } from '../scene/node.js'
import { clamp, draw, overlap } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { borderOf, glow, spectroscope } from './spectrum-light.js'
import { areaOf, nameMarks, naming } from './spectrum-names.js'
import type { Names } from './spectrum-names.js'
import { cluster, kin, pickItems } from './spectrum-order.js'
import type { Branch, Kin } from './spectrum-order.js'
import { count, defineView, list } from './view.js'
import type { Context, Data } from './view.js'

const dark = '#0B1F3B'
const plate = '#061428'

const usable = (s: ItemSet) => s.items.filter((i) => i.nodes.length).length > 1
/** The sets that have at least two items to compare. */
const setsOf = (data: Data) => [...data.atlas.sets.values()].filter(usable)

export const spectrum = defineView({
  id: 'spectrum',
  title: 'Spectrum',
  question: 'Who does the same work?',
  family: 'overview',
  limit: 130,
  guide:
    'Each dark strip is one item, such as a unit or a system. A bright line shows each capability that it has. Strips with many equal lines stand together. The white frame and the brackets show how much they share.',
  aspect: 1.6,
  ground: () => dark,
  channels: [
    {
      key: 'set',
      label: 'Strips',
      kind: 'set',
      roles: ['units', 'products', 'systems', 'journeys', 'programmes'],
      any: true,
      accept: usable,
      hint: 'Add a set with two or more items, such as units, products or systems, and the capabilities that each one uses.',
    },
  ],
  params: (data) => [
    {
      key: 'strips',
      label: 'Compare',
      type: 'choice',
      options: setsOf(data).map((s) => ({ value: s.id, label: s.label })),
      default: data.set('set')!.id,
    },
  ],
  draw(c) {
    const set = c.atlas.sets.get(String(c.param('strips'))) ?? c.set('set')!
    const all = set.items.filter((i) => i.nodes.length)
    const ties = kinOf(c, set)
    const scene = c.keep('spectrum ' + set.id, () => arrange(c, set.id, all, ties))
    const { plan, items, order, top, root } = scene
    const other = top.share < weak ? closer(c, set) : undefined
    c.add(
      spectroscope(c, plan, (l) => top.share > 0 && top.both.has(l)),
      strips(c, plan, set, all, items, order, top),
      tree(c, plan, root, order, top),
      headline(c, plan, items, top, other),
    )
    c.legends.push({
      type: 'items',
      items: [
        { label: 'The strip has this capability', color: c.quiet, shape: 'line' },
        ...(top.share > 0
          ? [
              {
                label: 'All strips in the white frame have it',
                color: '#FFFFFF',
                shape: 'line' as const,
              },
            ]
          : []),
      ],
    })
    findings(c, set, all, ties, items, top, other)
    c.description =
      count(items.length, 'dark strip') +
      (items.length < all.length ? ' of ' + all.length : '') +
      ' for the items in ' +
      set.label +
      '. Each bright line is a capability' +
      levelEnd(c.atlas) +
      '. Strips with the same lines are beside each other.'
  },
})

/** Below this part in common, the view tells which other set has more. */
const weak = 0.2

const kinOf = (c: Context, set: ItemSet): Kin =>
  c.atlas.memo('spectrum kin ' + set.id, () => kin(set.items.filter((i) => i.nodes.length)))

/** Two items with a large part in common, at the lowest level that their set names. */
interface Pair {
  set: ItemSet
  names: string
  share: number
  /** The capabilities in both, and the number of them in one or the other. */
  both: Node[]
  all: number
  /** "at level 3", or nothing when the picture has this level. */
  level: string
}
/**
 * The two items of a set that have the most in common. A picture of a high level cannot tell: two units in
 * different parts of one box look the same there. So this looks as deep as the set goes.
 */
function pairOf(c: Context, id: string): (Pair & { shared: number }) | undefined {
  return c.atlas.memo('spectrum pair ' + id, () => {
    const { level } = c.atlas.options
    const depth = level === undefined ? 0 : c.atlas.with({ level: undefined }).deepest({ set: id })
    const deep = level !== undefined && depth > level && level < c.atlas.levels.length
    const atlas = deep ? c.atlas.with({ level: depth }) : c.atlas
    const set = atlas.sets.get(id)!
    const items = set.items.filter((i) => i.nodes.length)
    const ties = kin(items)
    const pairs = ties.with.flatMap((two, one) => {
      if (two < 0) return []
      const own = new Set(items[two].nodes)
      return [{ one, two, share: ties.best[one], both: items[one].nodes.filter((l) => own.has(l)) }]
    })
    if (!pairs.length) return undefined
    // Two small items with one equal capability say little. A pair with two or more says more.
    const worth = (p: (typeof pairs)[number]) =>
      p.share * (p.both.length > 1 ? 10 : 1) + p.both.length / 1e4
    const most = pairs.reduce((a, b) => (worth(b) > worth(a) ? b : a))
    return {
      set,
      names: list([items[most.one].name, items[most.two].name]),
      share: most.share,
      both: most.both,
      all: items[most.one].nodes.length + items[most.two].nodes.length - most.both.length,
      level: deep ? levelName(atlas) || 'at level ' + levelsOf(atlas).shown : '',
      shared: [...ties.uses.values()].filter((n) => n > 1).length,
    }
  })
}
/** Another set that answers the question better: the one with the most capabilities in two strips or more. */
const closer = (c: Context, set: ItemSet): Pair | undefined =>
  setsOf(c)
    .filter((s) => s !== set)
    .flatMap((s) => pairOf(c, s.id) ?? [])
    .filter((x) => x.share >= weak)
    .sort((a, b) => b.shared - a.shared)[0]
/** The capabilities of the picture that hold the ones that two items share. */
const holders = (c: Context, pair: Pair) => [...new Set(pair.both.map((l) => c.atlas.visible(l.id)!))]

/** The strips to show, their order, and the place of each part. */
interface Scene {
  items: readonly Item[]
  order: readonly number[]
  root: Branch
  top: Twins
  plan: Plan
}
function arrange(c: Context, id: string, all: readonly Item[], ties: Kin): Scene {
  // A strip that is thinner than its name does not help the reader, so a long list shows a part.
  const least = Math.max(9.4, c.text.floor)
  const make = (room: number): Scene => {
    const items = pickItems(all, ties, room)
    const { root, share } = c.atlas.memo('spectrum ' + id + ' ' + items.length, () => cluster(items))
    const top = closest(items, share)
    const uses = items.length === all.length ? ties.uses : kin(items).uses
    return {
      items,
      root,
      order: root.items,
      top,
      plan: layout(c, items.length, items.length < all.length, uses, top.share > 0 ? top.both : new Set()),
    }
  }
  const across = c.height > c.width * 1.1 ? c.width : c.height
  const first = make(Math.max(2, Math.floor(across / least)))
  const { row } = first.plan
  if (row >= least || first.items.length < 3) return first
  return make(Math.max(2, Math.floor((row * first.items.length - 16) / least)))
}

/** The items that have the most in common: two items, or all the ones that are equal. */
interface Twins {
  items: number[]
  share: number
  /** The capabilities that all of them have. */
  both: ReadonlySet<Node>
}
function closest(items: readonly Item[], share: readonly number[][]): Twins {
  let best = { items: [0, 1], share: -1, worth: 0 }
  share.forEach((row, a) =>
    row.forEach((s, b) => {
      if (b <= a) return
      const group = s > 0.9999 ? items.map((_, i) => i).filter((i) => share[a][i] > 0.9999) : [a, b]
      const worth = group.length * 1000 + items[a].nodes.length
      if (s > best.share + 1e-9 || (s > best.share - 1e-9 && worth > best.worth))
        best = { items: group, share: s, worth }
    }),
  )
  const both = items[best.items[0]].nodes.filter((l) => best.items.every((i) => items[i].nodes.includes(l)))
  return { items: best.items, share: best.share, both: new Set(both) }
}

/**
 * The view has two directions: `u` goes along the capabilities and `v` goes from the light to the
 * last strip. In a tall space, the capabilities go down the page, so that their names stay level.
 */
interface Plan {
  tall: boolean
  /** True when the names of the capabilities are not turned. */
  level: boolean
  /** The start and the end of the capabilities. */
  u0: number
  u1: number
  pitch: number
  /** The start of each capability. */
  at: (l: Node) => number
  /** Where the reference strip starts and ends. */
  ref: readonly [number, number]
  /** Where the strips start, and the room for each one. */
  body: number
  row: number
  gap: number
  /** The names of the capabilities beside the reference strip. */
  told: Names
  /** The room for the names of the strips and for the tree. */
  names: number
  tree: number
  point: (u: number, v: number) => Point
  box: (u: number, v: number, du: number, dv: number) => Box
}

function layout(
  c: Context,
  strips: number,
  /** True when there are more strips than the view shows. A line of text tells it. */
  part: boolean,
  uses: ReadonlyMap<Node, number>,
  both: ReadonlySet<Node>,
): Plan {
  const { leaves, domains } = c.atlas
  const tall = c.height > c.width * 1.1
  const along = tall ? c.height : c.width
  const across = tall ? c.width : c.height
  const names = tall ? 104 : clamp(along * 0.115, 104, 210)
  const tree = tall ? 120 : clamp(along * 0.108, 84, 210)
  const u0 = names + 14,
    u1 = along - tree - 14
  const space = Math.min(4, 40 / domains.length)
  const pitch = (u1 - u0 - space * (domains.length - 1)) / leaves.length
  // Two lines of the smallest text fit in the reference strip.
  const thick = Math.max(tall ? 24 : clamp(across * 0.045, 24, 40), 2.4 * c.text.floor)
  const at = (l: Node) => u0 + l.index * pitch + l.domain.tone * space
  const most = tall ? 126 : Math.max(104, across * 0.19)
  const told = naming(c, { tall, u0, u1, pitch, at }, uses, both, most - 34)
  // With a small number of capabilities, a name fits in the width of its own line.
  const level = !tall && !told.moved && pitch > told.long + 10
  // The names of the capabilities need this much room beside the reference strip.
  const long = level
    ? 40
    : clamp(told.long + told.lead + 12, 60, tall || told.moved ? most : Math.max(104, across * 0.17))
  // Two or three strips do not need all the room, so the light gets more of it.
  const head = tall ? clamp(across * 0.19, 110, 150) : clamp(across * (strips > 12 ? 0.27 : 0.32), 110, 330)
  const foot = 4 + (part ? 16 : 0)
  const row = Math.min((across - head - thick - long - foot) / strips, tall ? 90 : 150)
  const free = across - thick - long - foot - row * strips
  const start = tall ? head : Math.min(free, across * 0.5)
  const ref = [start, start + thick] as const
  return {
    tall,
    level,
    u0,
    u1,
    pitch,
    at,
    told,
    ref,
    body: start + thick + long,
    row,
    gap: clamp(row * 0.2, 1.5, 14),
    names,
    tree,
    point: (u, v) => (tall ? [v, u] : [u, v]),
    box: (u, v, du, dv) =>
      tall ? { x: v, y: u, width: dv, height: du } : { x: u, y: v, width: du, height: dv },
  }
}

const block = (b: Box, attrs: Mark['attrs']) => rect(b.x, b.y, b.width, b.height, attrs)
/** The reference strip with the names, and one strip for each item. */
function strips(
  c: Context,
  p: Plan,
  set: ItemSet,
  all: readonly Item[],
  items: readonly Item[],
  order: readonly number[],
  top: Twins,
): Child[] {
  const { leaves, domains } = c.atlas
  const has = items.map((i) => new Set(i.nodes))
  const users = new Map<Node, string[]>(leaves.map((l) => [l, []]))
  for (const i of all) for (const l of new Set(i.nodes)) users.get(l)?.push(i.name)
  for (const l of leaves) {
    const own = users.get(l)!
    c.note(l, own.length === 1 ? 'In one strip' : 'In ' + own.length + ' strips', list(own, 4) || 'none')
  }
  const tallRow = p.row - p.gap
  const V = (k: number) => p.body + k * p.row + p.gap / 2
  // Equal items are always beside each other, because they join first.
  const near = (k: number) => top.share > 0 && top.items.includes(order[k])
  const both = (l: Node) => top.both.has(l)
  const marks: Mark[] = []
  const written = rowsWithName(c, p, order, items, near)
  order.forEach((i, k) => {
    const item = items[i]
    const strong = near(k)
    marks.push(
      g(
        { 'data-item': set.id + '/' + item.id },
        block(p.box(p.u0 - 5, V(k), p.u1 - p.u0 + 10, tallRow), {
          fill: plate,
          stroke: '#2A3A47',
          'stroke-width': 0.8,
          rx: Math.min(2.5, tallRow / 5),
        }),
        domains.map((d) => {
          const from = p.at(d.leaves[0])
          return block(
            p.box(from, V(k) + 1, p.at(d.leaves[d.leaves.length - 1]) + p.pitch - from, tallRow - 2),
            { fill: glow(c, d), 'fill-opacity': 0.07 },
          )
        }),
        written.has(k) && stripName(c, p, item, V(k) + tallRow / 2, strong),
      ),
    )
  })
  const [v0, v1] = p.ref
  const names = new Map(
    p.told.list.map((label) => {
      const own = label.node.leaves
      const strong = top.share > 0 && own.some(both)
      const used = own.some((l) => users.get(l)!.length > 0)
      return [label.node, nameMarks(c, p, p.told, label, { strong, used })]
    }),
  )
  const edge = Math.min(0.5, p.pitch * 0.12)
  const wide = clamp(p.pitch * 0.42, 1.4, 16)
  const soft = Math.min(p.pitch * 0.92, wide * 2.2)
  return [
    ...marks,
    ...leaves.map((l) => {
      const u = p.at(l),
        mid = u + p.pitch / 2
      const mine = both(l)
      const hue = glow(c, l)
      const thread = c.thin(hue)
      const lines: Mark[] = []
      order.forEach((i, k) => {
        if (!has[i].has(l)) return
        const strong = mine && near(k)
        const on = strong && k + 1 < order.length && near(k + 1)
        lines.push(
          block(p.box(mid - soft / 2, V(k) + 1, soft, tallRow - 2), {
            fill: thread,
            'fill-opacity': strong ? 0.5 : 0.26,
          }),
          block(p.box(mid - wide / 2, V(k) + 1, wide, tallRow - 2), {
            fill: strong ? glow(c, l, 0.72) : thread,
          }),
        )
        // A line goes on to the next strip when both have it.
        if (k + 1 < order.length && has[order[k + 1]].has(l))
          lines.push(
            block(p.box(mid - wide / 2, V(k) + tallRow - 1, wide, p.gap + 2), {
              fill: on ? glow(c, l, 0.72) : thread,
              'fill-opacity': on ? 1 : 0.4,
            }),
          )
      })
      const cell = p.box(u + edge, v0, p.pitch - 2 * edge, v1 - v0)
      return c.cap(l, cell, {}, block(cell, { fill: hue, 'data-mark': 1 }), names.get(l), lines)
    }),
    // The name of a group stands for all its capabilities.
    ...[...names]
      .filter(([node]) => node.children.length)
      .map(([node, mark]) => c.cap(node, areaOf(p, node), { 'data-group': 1 }, mark)),
    ...domainNames(c, p),
    items.length < all.length && rest(c, p, items.length, all.length - items.length),
    !p.tall &&
      c.block(
        0,
        (v0 + v1) / 2,
        c.text.place('All capabilities', {
          width: p.names,
          height: v1 - v0,
          max: 15,
          min: 10,
          weight: 600,
          lines: 2,
        }),
        {
          'text-anchor': 'end',
          'font-weight': 600,
          fill: c.quiet,
          transform: 'translate(' + n(p.names) + ' 0)',
        },
      ),
    top.share > 0 && frame(p, V(order.findIndex((_, k) => near(k))), tallRow, top.items.length),
  ]
}

/** The number of strips that have no room in the picture. */
function rest(c: Context, p: Plan, shown: number, hidden: number): Mark {
  const v = p.body + shown * p.row + 12
  const text = 'and ' + count(hidden, 'more strip')
  const attrs = { 'font-weight': 600, fill: c.quiet, 'text-anchor': p.tall ? 'start' : 'end' }
  if (!p.tall) return c.label(p.names, v, text, 11.5, attrs)
  return g(
    { transform: 'translate(' + n(v) + ' ' + n(p.names + 2) + ') rotate(-90)' },
    c.label(0, 0, text, 11.5, attrs),
  )
}

/** One line round the strips that have the most in common. */
function frame(p: Plan, v: number, tallRow: number, count: number): Mark {
  const out = Math.min(4, p.gap * 0.4)
  const long = (count - 1) * p.row + tallRow
  return block(p.box(p.u0 - 5 - out, v - out, p.u1 - p.u0 + 10 + 2 * out, long + 2 * out), {
    fill: 'none',
    stroke: '#FFFFFF',
    'stroke-width': 1.8,
    rx: 4,
    'pointer-events': 'none',
  })
}

/**
 * The strips that get their name. When the strips are thinner than a line of text, the ones in the
 * frame come first, and then the ones with the most capabilities.
 */
function rowsWithName(
  c: Context,
  p: Plan,
  order: readonly number[],
  items: readonly Item[],
  near: (k: number) => boolean,
): ReadonlySet<number> {
  const need = Math.max(9.5, c.text.floor)
  const rows = order.map((_, k) => k)
  if (p.row >= need) return new Set(rows)
  const size = (k: number) => items[order[k]].nodes.length
  const out: number[] = []
  rows.sort((a, b) => Number(near(b)) - Number(near(a)) || size(b) - size(a) || a - b)
  for (const k of rows) if (out.every((o) => Math.abs(o - k) * p.row >= need)) out.push(k)
  return new Set(out)
}

function stripName(c: Context, p: Plan, item: Item, v: number, strong: boolean): Mark {
  const room = p.row - 3
  const weight = strong ? 700 : 600
  const fit = c.text.place(item.name, {
    width: p.names,
    height: Math.max(12, Math.min(room, 36)),
    max: 15,
    min: 9.5,
    weight,
    lines: 2,
  })
  const fill = strong ? '#FFFFFF' : c.quiet
  const more = room > fit.height + 18
  const total = fit.height + (more ? 15 : 0)
  const lines = (x: number, y: number) => [
    c.lines(x, y - total / 2 + fit.size * 0.82, fit.lines, fit.size, fit.leading, {
      'text-anchor': p.tall ? 'start' : 'end',
      'font-weight': weight,
      fill,
    }),
    more &&
      c.label(x, y + total / 2 - 2, count(item.nodes.length, 'capability', 'capabilities'), 11.5, {
        'text-anchor': p.tall ? 'start' : 'end',
        fill: c.quiet,
      }),
  ]
  return p.tall
    ? g({ transform: 'translate(' + n(v) + ' ' + n(p.names + 2) + ') rotate(-90)' }, ...lines(0, 0))
    : g({}, ...lines(p.names, v))
}

/** The names of the domains, in one size, on the reference strip. */
function domainNames(c: Context, p: Plan): Mark[] {
  const [v0, v1] = p.ref
  const places = c.atlas.domains
    .map((d) => {
      const from = p.at(d.leaves[0])
      return { d, from, long: p.at(d.leaves[d.leaves.length - 1]) + p.pitch - from }
    })
    .filter(({ long }) => long >= 40)
  const room = (long: number, max: number) => ({
    width: long - 8,
    height: v1 - v0 - 3,
    max,
    min: 9.5,
    weight: 700,
    lines: 2,
    leading: 1,
  })
  const size = Math.min(...places.map(({ d, long }) => c.text.place(d.short, room(long, 15)).size))
  return places.map(({ d, from, long }) => {
    const hue = glow(c, d)
    const text = c.text.place(d.short, room(long, size))
    const [x, y] = p.point(from + long / 2, (v0 + v1) / 2)
    // The plate covers the small gaps between the capabilities, so that the name stays sharp.
    return g(
      {
        'pointer-events': 'none',
        transform: 'translate(' + n(x) + ' ' + n(y) + ')' + (p.tall ? ' rotate(-90)' : ''),
      },
      rect(-text.width / 2 - 3, -text.height / 2, text.width + 6, text.height, { fill: hue }),
      c.block(0, 0, text, { 'font-weight': 700, fill: c.on(hue) }),
    )
  })
}

/** The brackets at the end of the strips. The distance from the strips shows how much two branches share. */
function tree(c: Context, p: Plan, root: Branch, order: readonly number[], top: Twins): Child[] {
  const start = p.u1 + 14,
    long = p.tree - 16
  // Strong ties are near the strips. The curve gives the weak ones more room.
  const U = (share: number) => start + 4 + (1 - share) ** 1.7 * (long - 4)
  const V = (i: number) => p.body + (order.indexOf(i) + 0.5) * p.row
  const marks: Mark[] = []
  const lines: [Point, Point][] = []
  const labels: { u: number; v: number; share: number; strong: boolean }[] = []
  const go = (b: Branch): { u: number; v: number } => {
    if (!b.parts) return { u: start - 6, v: V(b.items[0]) }
    const ends = b.parts.map(go)
    const u = U(b.share)
    const v = (ends[0].v + ends[1].v) / 2
    // Two branches with nothing in common have no bracket.
    if (b.share < 0.01) return { u, v }
    const strong = top.share > 0 && b.items.every((i) => top.items.includes(i))
    const corners = [
      [ends[0].u, ends[0].v],
      [u, ends[0].v],
      [u, ends[1].v],
      [ends[1].u, ends[1].v],
    ].map(([a, b1]) => p.point(a, b1))
    corners.slice(1).forEach((q, i) => lines.push([corners[i], q]))
    marks.push(
      path(draw(corners, false), {
        fill: 'none',
        stroke: strong ? '#FFFFFF' : '#7F97AE',
        'stroke-width': strong ? 2.6 : 1.3,
        'stroke-linejoin': 'round',
      }),
    )
    labels.push({ u, v, share: b.share, strong })
    return { u, v }
  }
  go(root)
  const title = 'Part in common'
  const head = c.text.width(title, 12.5, 600)
  const titled = !p.tall && marks.length > 0 && head < c.width - p.u1 - 10
  const taken: Box[] = titled ? [{ x: c.width - head, y: p.body - 19, width: head, height: 14 }] : []
  // In a long list, the numbers of the weak brackets stand too near to each other, and say little.
  const least = order.length > 12 ? 0.1 : 0
  labels.sort((a, b) => Number(b.strong) - Number(a.strong) || b.share - a.share)
  const texts = labels.flatMap(({ u, v, share, strong }) => {
    if (share < least) return []
    const size = strong ? 17 : 11.5
    const text = Math.round(share * 100) + '%'
    const width = c.text.width(text, size, strong ? 700 : 600),
      height = size * 0.74
    const [x, y] = p.point(u, v)
    // A number stands beside the middle of its bracket, where it touches no line.
    const free = beside(x, y, width, height, p.tall).find(
      (box) =>
        box.x >= 0 &&
        box.x + width <= c.width &&
        box.y + height <= c.height &&
        !taken.some((t) => overlap(t, box, 2)) &&
        !lines.some(([a, b]) => overlap(box, between(a, b), 1.5)),
    )
    if (!free) return []
    taken.push(free)
    return [
      c.label(free.x, free.y + height, text, size, {
        'font-weight': strong ? 700 : 600,
        fill: strong ? '#FFFFFF' : c.quiet,
      }),
    ]
  })
  return [
    ...marks,
    ...texts,
    titled &&
      c.label(c.width, p.body - 8, title, 12.5, {
        'text-anchor': 'end',
        'font-weight': 600,
        fill: c.quiet,
      }),
  ]
}

/** The box round a level or an upright line. */
const between = (a: Point, b: Point): Box => ({
  x: Math.min(a[0], b[0]),
  y: Math.min(a[1], b[1]),
  width: Math.abs(a[0] - b[0]),
  height: Math.abs(a[1] - b[1]),
})

/** The places for a number at the middle of a bracket, with the best one first. */
function beside(x: number, y: number, width: number, height: number, tall: boolean): Box[] {
  const gap = 4
  const sides = [0, 1].flatMap((far) =>
    tall
      ? [
          [x + gap, y + gap + far * height],
          [x - gap - width, y + gap + far * height],
          [x - width / 2, y - gap - height],
        ]
      : [
          [x + gap, y - gap - height - far * height],
          [x + gap, y + gap + far * height],
          [x - gap - width, y - height / 2 - far * height],
          [x - gap - width, y + height / 2 + far * height],
        ],
  )
  const level = tall ? [x - width / 2, y + gap] : [x + gap, y - height / 2]
  return [level, ...sides].map(([a, b]) => ({ x: a, y: b, width, height }))
}

/** The answer in one large number. */
function headline(c: Context, p: Plan, items: readonly Item[], top: Twins, other: Pair | undefined): Mark {
  const names = list(top.items.map((i) => items[i].name))
  const all = together(items, top)
  const more = other ? ' In ' + other.set.label + ', two strips share ' + percent(other.share) + '.' : ''
  const words =
    (top.share <= 0
      ? 'No two strips have the same capability.'
      : top.share > 0.9999
        ? names + ' have the same ' + count(all, 'capability') + '.'
        : names +
          ': ' +
          top.both.size +
          ' of their ' +
          all +
          ' capabilities ' +
          (top.both.size === 1 ? 'is' : 'are') +
          ' in both.') + more
  const full = p.tall ? p.body - 14 : clamp(c.width * 0.2, 170, 260)
  // The words stay above the last beam of the light.
  const low = (wide: number) => (p.tall ? p.u0 - 6 : borderOf(p, c.width - wide) - 8)
  const widest = (lines: readonly string[]) => Math.max(...lines.map((l) => c.text.width(l, small, 500)))
  let size = p.tall ? 40 : clamp(c.width * 0.064, 42, 96),
    small = p.tall ? 12 : 15,
    room = full,
    text = c.text.wrap(words, small, room)
  while (size > 26 && size * 0.76 + small * (1.6 + 1.2 * text.length) > low(widest(text))) {
    size -= 3
    small = Math.max(10.5, small - 0.5)
    text = c.text.wrap(words, small, room)
  }
  // Lines of almost the same length are easier to read.
  while (room > 90 && c.text.wrap(words, small, room - 6).length === text.length) room -= 6
  text = c.text.wrap(words, small, room)
  const x = p.tall ? 0 : c.width
  const anchor = { 'text-anchor': p.tall ? 'start' : 'end' }
  return g(
    {},
    c.label(x, size * 0.76, Math.round(top.share * 100) + '%', size, {
      ...anchor,
      'font-weight': 700,
      'letter-spacing': '-0.02em',
      fill: '#FFFFFF',
    }),
    c.label(x, size * 0.76 + small * 1.6, 'in common', small * 1.2, {
      ...anchor,
      'font-weight': 700,
      fill: '#FFFFFF',
    }),
    c.lines(x, size * 0.76 + small * 2.95, text, small, small * 1.2, { ...anchor, fill: c.ink }),
  )
}

/** The number of capabilities that at least one of the twins has. */
const together = (items: readonly Item[], top: Twins) =>
  new Set(top.items.flatMap((i) => items[i].nodes)).size

const space = (text: string) => (text ? ' ' + text : '')

const percent = (share: number) => Math.max(share > 0 ? 1 : 0, Math.round(share * 100)) + '%'

function findings(
  c: Context,
  set: ItemSet,
  all: readonly Item[],
  { best, uses: counts }: Kin,
  items: readonly Item[],
  top: Twins,
  other: Pair | undefined,
) {
  const names = list(top.items.map((i) => items[i].name))
  const shared = [...top.both]
  // The view needs two strips or more, so the plural is always correct.
  const strips = all.length + ' strips'
  if (top.share <= 0)
    c.find(
      all.length === 2
        ? names + ' have no capability' + levelEnd(c.atlas) + ' in common.'
        : 'No two of the ' + strips + ' have a capability' + levelEnd(c.atlas) + ' in common.',
    )
  else if (top.share > 0.9999)
    c.find(names + ' have the same lines: ' + shownCount(c.atlas, shared.length) + '.', shared)
  else
    c.find(
      names +
        ' share ' +
        percent(top.share) +
        ' of their capabilities' +
        levelEnd(c.atlas) +
        ': ' +
        shared.length +
        ' of ' +
        together(items, top) +
        (shared.length === 1 ? ' is' : ' are') +
        ' in both.',
      shared,
    )
  if (other)
    c.find(
      'Another set has more in common. In ' +
        other.set.label +
        ', ' +
        other.names +
        (other.share > 0.9999
          ? ' have the same ' + count(other.both.length, 'capability') + space(other.level) + '.'
          : ' share ' +
            percent(other.share) +
            ' of their capabilities' +
            space(other.level) +
            ': ' +
            other.both.length +
            ' of ' +
            other.all +
            '.'),
      holders(c, other),
    )
  // Two items that meet in one box of the picture can do different work inside it.
  const own = top.share > 0 ? pairOf(c, set.id) : undefined
  if (top.share > 0 && !own)
    c.find(
      `Below this level, ${all.length === 2 ? names + ' have no' : 'no two of the ' + strips + ' have a'} capability in common.`,
    )
  else if (own?.level)
    c.find(
      'A' +
        own.level.slice(1) +
        ', ' +
        own.names +
        (own.share > 0.9999
          ? ' have the same ' + count(own.all, 'capability') + '.'
          : ' share ' + percent(own.share) + ': ' + own.both.length + ' of ' + own.all + '.'),
      holders(c, own),
    )
  const equal = all.filter((_, i) => best[i] > 0.9999)
  if (equal.length > top.items.length)
    c.find(
      (equal.length === all.length ? 'Each strip has' : equal.length + ' of the ' + strips + ' have') +
        ' the same lines as another strip.',
    )
  const uses = c.atlas.leaves.map((l) => ({ l, n: counts.get(l) ?? 0 }))
  const most = Math.max(...uses.map((u) => u.n))
  const common = uses.filter((u) => u.n === most).map((u) => u.l)
  const none = uses.filter((u) => !u.n).map((u) => u.l)
  if (none.length)
    c.find(
      (none.length === 1 ? none[0].short + ' is' : shareOf(c.atlas, none.length) + ' are') +
        ' in no strip.',
      none,
    )
  else if (most > 1 && common.length <= uses.length / 3)
    c.find(
      (common.length < 4
        ? list(common.map((l) => l.short)) + (common.length === 1 ? ' is' : ' are')
        : common.length +
          ' capabilities, such as ' +
          common[0].short +
          ' and ' +
          common[1].short +
          ', are') +
        ' in ' +
        (most === all.length
          ? allOf(most, 'strip', 'strips') + '.'
          : most + ' of the ' + strips + '. That is the most.'),
      common,
    )
  // Two strips can be equally different from all others. With more of them, or when all are the same, none stands out.
  const least = Math.min(...best)
  const alone = all.filter((_, i) => best[i] < least + 1e-9)
  if (all.length > 2 && top.share > 0 && least < 0.9999 && alone.length < 3 && c.findings.length < 4) {
    const one = alone.length === 1
    c.find(
      list(alone.map((i) => i.name)) +
        (one ? ' is the most different. It ' : ' are the most different. Each of them ') +
        (least > 0
          ? 'shares at most ' + percent(least) + ' with another strip.'
          : 'has no capability in common with another strip.'),
      [...new Set(alone.flatMap((i) => i.nodes))],
    )
  }
}
