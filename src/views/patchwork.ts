import type { Atlas } from '../model/atlas.js'
import {
  allLevels,
  atLevel,
  isDeep,
  levelEnd,
  levelName,
  levelOfAll,
  levelsOf,
  shareOf,
  shownCount,
  takenFromGroup,
  unitNoun,
} from '../model/count.js'
import { path, rect } from '../scene/node.js'
import { clamp, draw } from '../scene/geometry.js'
import type { Point } from '../scene/geometry.js'
import { count, decimal, defineView, list } from './view.js'
import { groundOf } from '../scene/theme.js'
import type { ItemSet, Node } from '../model/types.js'
import type { Context } from './view.js'
import { lower, rowsOf } from './parts.js'

/** The number of units for each visible capability. */
function unitsIn(atlas: Atlas, set: string): Map<Node, number> {
  const found = new Map(atlas.leaves.map((l) => [l, 0]))
  for (const item of atlas.sets.get(set)!.items)
    for (const node of item.nodes) found.set(node, found.get(node)! + 1)
  return found
}

/**
 * The capabilities that the model itself gives to more than one unit, each with the number of its units. They stand
 * where the model names the owners, so they are the same at each level of the picture. A group with two units in it
 * is not one of them: each of its parts can have one owner.
 */
function sharedIn(atlas: Atlas, set: string): { node: Node; units: number }[] {
  const named = new Map<string, Set<number>>()
  const whole = allLevels(atlas)
  for (const { index, steps } of whole.sets.get(set)!.items)
    for (const { data } of steps) {
      const id = String(data.capability)
      named.set(id, (named.get(id) ?? new Set()).add(index))
    }
  const shared = new Map<Node, number>()
  for (const [leaf, units] of unitsIn(whole, set)) {
    if (units < 2) continue
    const own = atlas.full.find(leaf.id)!
    // The owners can stand at a group above it. Then that group is the shared work, and not each of its parts.
    let node: Node | null = own
    while (node && named.get(node.id)?.size !== units) node = node.parent
    shared.set(node ?? own, units)
  }
  return [...shared].map(([node, units]) => ({ node, units })).sort((a, b) => b.units - a.units)
}

/** What one item of the set is called. A person can also choose the systems or the products for the colours. */
const nounOf = (set: ItemSet): readonly [one: string, more: string] =>
  set.role === 'systems'
    ? ['system', 'systems']
    : set.role === 'products'
      ? ['product', 'products']
      : unitNoun(set)

export const patchwork = defineView({
  id: 'patchwork',
  title: 'Patchwork',
  question: 'Who does this work, and how many times?',
  family: 'overview',
  guide:
    'Each patch is a capability. Each colour is an owner that does the work. A plain patch has one owner. A patch with many triangles has many owners.',
  limit: 200,
  channels: [
    {
      key: 'units',
      label: 'Units',
      kind: 'set',
      roles: ['units', 'systems', 'products'],
      any: 'unknown',
      hint: 'Add a set of organisation units, each with the capabilities that it does.',
    },
  ],
  ground: (t) => groundOf(t, '#E4EAEC'),
  draw(c) {
    const set = c.set('units')!
    const { domains, leaves } = c.atlas
    const owners = new Map(leaves.map((l) => [l.id, set.items.filter((i) => i.nodes.includes(l))]))
    const [unit, units] = nounOf(set)
    /** The line below the name of a domain. */
    const noteOf = (d: Node) => {
      const each = d.leaves.reduce((a, l) => a + owners.get(l.id)!.length, 0) / d.leaves.length
      // When no patch has two units, the mean says less than the number of patches without one.
      const none = d.leaves.filter((l) => !owners.get(l.id)!.length).length
      return none && d.leaves.every((l) => owners.get(l.id)!.length < 2)
        ? none + (none === 1 ? ' has' : ' have') + ' no owner'
        : // A domain that is one patch has some units, and not each of its capabilities has them.
          decimal(each) + ' ' + (each === 1 ? unit : units) + (d.children.length ? ' each' : '')
    }
    /** At level 1, a domain is one patch, and its name is in it. A second name beside it is one too many. */
    const isPatch = (d: Node) => d.leaves.length === 1 && d.leaves[0] === d
    const alone = domains.every(isPatch)
    const noted = Math.max(...domains.map((d) => c.text.width(noteOf(d), 13)))
    // The longest word of a domain needs its room beside the patches, or a small picture has only a few letters of it.
    const least = Math.max(11, c.text.floor)
    const longest = Math.max(
      ...domains.flatMap((d) => d.short.split(/[\s/-]+/).map((w) => c.text.width(w, least, 700))),
    )
    // Many domains stand in two columns or more. Take the grid with the largest patches.
    const gapOf = (s: number) => clamp(s * 0.16, 2.5, 7)
    const between = 26
    const grid = { area: 0, size: 0, wide: 0, per: 1, columns: [domains], label: 0, column: c.width }
    for (let k = 1; k <= Math.min(4, domains.length); k++) {
      const column = (c.width - (k - 1) * between) / k
      const usual = Math.min(180, column * (k > 1 ? 0.24 : 0.16))
      const label = alone
        ? Math.min(usual, noted + 12)
        : Math.max(usual, Math.min(longest + 14, column * 0.45))
      for (let per = 1; per <= Math.max(...domains.map((d) => d.leaves.length)); per++) {
        const lines = (list: readonly Node[]) =>
          list.reduce((a, d) => a + Math.ceil(d.leaves.length / per), 0)
        const columns = rowsOf(
          domains.map((d) => Math.ceil(d.leaves.length / per)),
          k,
        ).map((row) => row.map((i) => domains[i]))
        const room = (column - label) / per
        let size = Infinity
        for (const list of columns) {
          const each = (c.height - (list.length - 1) * 6) / lines(list)
          size = Math.min(size, each - gapOf(each), 118)
        }
        size = Math.min(size, room - gapOf(room))
        const wide = Math.min(size * 1.5, room - gapOf(size))
        // A patch above this size gives no more, so fewer columns win.
        const area = Math.min(size, 60) * Math.min(wide, 84) * (1 - k * 0.04)
        if (area > grid.area + 0.5) Object.assign(grid, { area, size, wide, per, columns, label, column })
      }
    }
    const { size, wide, per, label } = grid
    const gap = gapOf(size)
    const small = wide < 58
    const nameIn = (l: Node) =>
      c.text.place(l.short, {
        width: wide - (small ? 7 : 16),
        height: size - (small ? 5 : 16),
        max: 13,
        min: small ? 7.5 : 8.5,
        weight: 600,
      })
    grid.columns.forEach((list, index) => {
      const left = index * (grid.column + between)
      const lines = list.reduce((a, d) => a + Math.ceil(d.leaves.length / per), 0)
      const extra = Math.max(
        0,
        Math.min(18, (c.height - lines * (size + gap)) / Math.max(1, list.length - 1)),
      )
      let y = 0
      for (const d of list) {
        const rows = Math.ceil(d.leaves.length / per)
        const high = rows * (size + gap) - gap
        const note = noteOf(d)
        const noted = high > 34 && c.text.width(note, 13) < label
        const bare = isPatch(d) && !nameIn(d).cut
        const name = c.text.place(d.short, {
          width: label - 12,
          height: Math.max(12, high - (noted ? 18 : 0) + extra / 2),
          max: 17,
          min: high < 24 ? 9 : 11,
          weight: 700,
        })
        const mid = y + high / 2
        c.add(
          c.cap(
            d,
            { x: left, y, width: grid.column, height: high + gap },
            { 'data-group': 1 },
            !bare &&
              c.block(left, mid - (noted ? 9 : 0), name, { 'text-anchor': 'start', 'font-weight': 700 }),
            noted &&
              c.label(left, bare ? mid + 4.5 : mid + name.height / 2 + 9, note, 13, { fill: c.quiet }),
          ),
        )
        d.leaves.forEach((l, i) => {
          const x = left + label + (i % per) * (wide + gap),
            yy = y + Math.floor(i / per) * (size + gap)
          const list = owners.get(l.id)!
          const C: Point = [x + wide / 2, yy + size / 2]
          const corner: Point[] = [
            [x, yy],
            [x + wide, yy],
            [x + wide, yy + size],
            [x, yy + size],
          ]
          const n = list.length
          const marks = [rect(x, yy, wide, size, { fill: n ? c.member(list[0]) : c.empty })]
          if (n === 2)
            marks.push(path(draw([corner[1], corner[2], corner[3]]), { fill: c.member(list[1]) }))
          else if (n > 2) {
            // Triangles around the centre: three units share four sides, more units share more sides.
            const sides = n === 3 ? [0, 1, 2, 0] : Array.from({ length: Math.max(4, n) }, (_, k) => k)
            const round: Point[] = sides.map((_, k) => {
              const t = (k / sides.length) * 4,
                s = Math.floor(t),
                f = t - s
              const a = corner[s],
                b = corner[(s + 1) % 4]
              return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
            })
            sides.forEach((o, k) => {
              const from = round[k],
                to = round[(k + 1) % sides.length]
              const t0 = Math.floor((k / sides.length) * 4),
                t1 = Math.floor(((k + 1) / sides.length) * 4 - 1e-9)
              const between = t1 > t0 ? [corner[t1]] : []
              marks.push(path(draw([from, ...between, to, C]), { fill: c.member(list[o]) }))
            })
          }
          const fit = nameIn(l)
          const w = Math.min(wide - 2, fit.width + (small ? 4 : 10)),
            h = Math.min(size - 2, fit.height + (small ? 2 : 5))
          // A stub of a name tells nothing, so a very small patch has its colours only.
          const said = !fit.cut || fit.lines.join('').length > 5
          marks.push(
            rect(x + 3, yy + 3, wide - 6, size - 6, {
              fill: 'none',
              stroke: '#FFFFFF',
              'stroke-opacity': 0.85,
              'stroke-width': small ? 0.9 : 1.3,
              'stroke-dasharray': '4 3.4',
            }),
          )
          if (said)
            marks.push(
              rect(C[0] - w / 2, C[1] - h / 2, w, h, { rx: 2, fill: c.theme.surface }),
              c.block(C[0], C[1], fit, { 'font-weight': 600, fill: c.on(c.theme.surface) }),
            )
          c.add(c.cap(l, { x, y: yy, width: wide, height: size }, {}, ...marks))
        })
        y += rows * (size + gap) + extra
      }
    })
    c.legends.push({ type: 'items', items: set.items.map((i) => ({ label: i.name, color: c.member(i) })) })
    tellOwners(c, String(c.encoding.units))
    c.description =
      'A quilt with a patch for each of ' + shownCount(c.atlas) + `. Colours show the ${units} that do it.`
  },
})

/**
 * Who does the same work, and what has one owner or none. These numbers come from the level where the model names
 * the owners. The patch of a group shows all units in it, so a higher picture tells first where the most units are.
 */
function tellOwners(c: Context, set: string) {
  const { atlas } = c
  // An owner can have the group above the part that the picture opens, and the picture does not have this group.
  const seen = (nodes: readonly Node[]) => [...new Set(nodes.flatMap((n) => atlas.visible(n.id) ?? []))]
  /** True for one of these groups, and for all that is in them. */
  const within = (node: Node, groups: readonly Node[]) => {
    for (let n = atlas.full.find(node.id) ?? null; n; n = n.parent) if (groups.includes(n)) return true
    return false
  }
  const { label } = atlas.sets.get(set)!
  // The same word as in the headline: "owners", when the model calls them so.
  const units = /s$/.test(label) ? lower(label) : nounOf(atlas.sets.get(set)!)[1]
  const shared = sharedIn(atlas, set)
  const same = shared.map((s) => s.node)
  const patches = [...unitsIn(atlas, set)].filter(([, n]) => n > 1)
  const most = Math.max(0, ...patches.map(([, n]) => n))
  const full = patches.filter(([, n]) => n === most).map(([l]) => l)
  if (!full.every((l) => within(l, same)))
    c.find(
      atLevel(
        atlas,
        full.length === atlas.leaves.length && full.length > 1
          ? `Each capability has work of ${most} ${units}.`
          : `The most ${units} work in ${list(full.map((l) => l.short))}: ${most}${full.length > 1 ? ' in each' : ''}.`,
      ),
      full,
    )
  const top = shared.filter((s) => s.units === shared[0].units).map((s) => s.node)
  if (top.length) {
    const plain = !isDeep(atlas) && top.every((n) => !n.children.length)
    c.find(
      `${shared[0].units} ${units} do the same work in ${count(top.length, 'capability')}${plain ? '' : levelOfAll(atlas, top)}: ` +
        list(top.map((n) => n.short)) +
        '.',
      seen(top),
    )
  }
  const whole = allLevels(atlas)
  const base = whole.with({ level: whole.deepest({ set }) })
  const owners = [...unitsIn(base, set)]
  const of = (test: (n: number) => boolean) => owners.filter(([, n]) => test(n)).map(([l]) => l)
  const [none, one, more] = [of((n) => !n), of((n) => n === 1), of((n) => n > 1)]
  const place = levelName(base) || (levelEnd(atlas) && 'at level ' + levelsOf(base).shown)
  const others = top.length && !none.length && more.every((l) => within(l, top))
  const taken = takenFromGroup(atlas, atlas.sets.get(set)!).filter((l) => one.includes(l))
  if (one.length)
    c.find(
      (others
        ? `${one.length === 1 ? 'The' : 'Each'} other capability${place && ' ' + place} has one owner.`
        : one.length < owners.length
          ? `${shareOf(base, one.length)} ${one.length === 1 ? 'has' : 'have'} one owner.`
          : one.length > 2
            ? `Each of the ${shownCount(base)} has one owner.`
            : `${one.length === 2 ? 'Both capabilities have' : 'The capability has'} one owner.`) +
        // The number is of the lowest level, so it stands beside others of that level only.
        (taken.length && base.leaves.length === whole.leaves.length
          ? ` ${decimal(taken.length)} of them ${taken.length === 1 ? 'takes the one of its' : 'take the one of their'} group.`
          : ''),
      seen(one),
    )
  if (none.length)
    c.find(
      `${shownCount(base, none.length)} ${none.length === 1 ? 'has' : 'have'} no owner in the model.`,
      seen(none),
    )
}
