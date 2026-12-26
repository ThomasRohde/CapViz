import type { Item, ItemSet, Node } from '../../model/types.js'
import { tiesOf } from '../../views/constellations-ties.js'
import { alike, kin } from '../../views/spectrum-order.js'
import { border, lower } from '../../views/parts.js'
import { highFrom } from '../../views/view.js'
import type { Bound } from '../../views/view.js'
import type { Teller, Telling } from '../tell.js'
import { allLevels, isDeep } from '../../model/count.js'
import {
  amount,
  at,
  cell,
  clean,
  drafts,
  drawn,
  every,
  exactly,
  flat,
  inBands,
  itemsOf,
  last,
  limit,
  none,
  lastOwn,
  same,
  share,
  step,
  stepLimit,
  sum,
  top,
  tops,
  whole,
  word,
  percentOf,
} from './help-a.js'
import type { Draft, Stock } from './help-a.js'
import { capital, itemNoun, join, openedOf, plain } from './words.js'

/** The part with the most capabilities. `all` counts those at each level, also those that are not visible. */
function largest(t: Telling, all: boolean): Draft | undefined {
  // A smaller model counts only its lowest level. When the picture hides that level, the count is for all of them.
  const atlas = all ? t.atlas : allLevels(t.atlas)
  const { domains } = atlas
  if (domains.length < 2 || domains.every((d) => !atlas.size(d))) return undefined
  const inside = (d: Node) => (all ? atlas.size(d) : d.leaves.length)
  const total = all ? atlas.total : atlas.leaves.length
  const { value, all: most } = top(domains, inside)
  const [, parts] = tops(t)
  const n = whole(domains.length)
  const end = whole(value) + ' of ' + whole(total) + ' capabilities'
  const on = all && !isDeep(atlas) ? ' on all levels' : ''
  return {
    text:
      most.length === domains.length
        ? () =>
            domains.length === 2
              ? `both ${parts} have ${whole(value)} ${value === 1 ? 'capability' : 'capabilities'}`
              : `each of the ${n} ${parts} has ${whole(value)} ${value === 1 ? 'capability' : 'capabilities'}`
        : most.length === 1
          ? [
              (name) => `${name(most[0])} is the largest of ${n} ${parts}, with ${end}${on}`,
              (name) => `${name(most[0])} is the largest of ${n} ${parts}: ${end}${on}`,
              (name) => `${name(most[0])} is the largest of ${n} ${parts}, with ${end}`,
            ]
          : most.length < 4
            ? [
                (name) => `${name.list(most)} are the largest of ${n} ${parts}, with ${end} each`,
                (name) => `${name.list(most)} are the largest of ${n} ${parts}, with ${whole(value)} each`,
              ]
            : () => `${whole(most.length)} of ${n} ${parts} are the largest, with ${end} each`,
    nodes: most.length === domains.length ? [] : most,
    how: all
      ? `The number of capabilities inside each of the ${parts}, at all levels. The ${n} ${parts} are capabilities too, so the total of ${whole(total)} has them as well.`
      : `The number of capabilities in each of the ${parts}. Together they have ${whole(total)}.`,
    columns: ['Capabilities'],
    rows: [...domains].sort((x, y) => inside(y) - inside(x)).map((d) => ({ node: d, values: [inside(d)] })),
  }
}

/** How many capabilities there are, and on how many levels. `all` counts each level. */
function totals(t: Telling, all: boolean): Draft {
  const { atlas } = t
  const levels = atlas.levels.length
  const deep = atlas.with({ level: undefined })
  const each = Array.from({ length: levels }, (_, i) => deep.nodes.filter((n) => n.depth === i + 1))
  const focus = openedOf(atlas)
  const first = focus ? 1 : 0
  const [, parts] = tops(t)
  const total = all ? atlas.total : atlas.leaves.length
  const n = `${whole(total)} ${total === 1 ? 'capability' : 'capabilities'}`
  const domains = atlas.domains.length
  const groups = each[1]?.filter((x) => x.children.length).length ?? 0
  const pure = groups === each[1]?.length && domains === each[0].filter((x) => x.children.length).length
  const more =
    levels === 1
      ? all && total > 1
        ? ', all on one level'
        : ''
      : all
        ? ` on ${levels} levels` +
          (first || domains < 2
            ? ''
            : levels === 3
              ? pure
                ? `: ${domains} ${parts}, ${groups} groups and ${each[2].length} below them`
                : `: ${domains} at level 1, ${each[1].length} at level 2 and ${each[2].length} at level 3`
              : `, in ${domains} ${parts}`)
        : domains > 1 && !flat(t)
          ? ` in ${domains} ${parts}` + (levels === 3 && pure && !first ? ` and ${groups} groups` : '')
          : ''
  return {
    text: focus ? (name) => `${name(focus)} has ${n}${more}` : () => `the model has ${n}${more}`,
    whole: true,
    how: all
      ? 'The number of capabilities at each level, added up.'
      : 'The number of capabilities at the last level of each part.',
    columns: ['Capabilities'],
    rows: all
      ? each.map((x, i) => ({ name: 'Level ' + (i + 1) + (focus ? ' inside it' : ''), values: [x.length] }))
      : atlas.domains.map((d) => ({ node: d, values: [d.leaves.length] })),
  }
}

/**
 * The capabilities with the lowest value, or how many have the same value. With own limits, the bad end can be the
 * high one.
 */
function lowest(t: Telling, s: Stock, m: Bound): Draft | undefined {
  const high = m.bands && m.bands.length > 1 && m.bands[m.bands.length - 1].worst
  const list = s
    .known(m)
    .sort((x, y) => (high ? y.value - x.value : x.value - y.value) || x.node.index - y.node.index)
  if (list.length < 2) return undefined
  const label = s.label(m)
  const end = high ? 'highest' : 'lowest'
  const low = list.filter((x) => same(x.value, list[0].value))
  const nodes = low.map((x) => x.node)
  const value = amount(m, low[0].value)
  const all = low.length === list.length
  const have = nodes.length === 1 ? 'has' : 'have'
  const of = nodes.length === 1 ? ' ' + s.among(list.length) : ''
  const p = s.part(low.length, list.length)
  // Without all values, another one can be lower.
  const sure = list.length < s.leaves.length ? 'known ' : ''
  return {
    text: all
      ? () => `${p.text} have the same ${label}, ${value}`
      : low.length < 4
        ? [
            (name) => `${name.list(nodes)} ${have} the ${end} ${of ? '' : sure}${label}${of}: ${value}`,
            (name) => s.before(`${name.list(nodes)} ${have} the ${end} ${sure}${label}: ${value}`),
            () => `${p.text} ${p.have} the ${end} ${label}: ${value}`,
          ]
        : () => `${p.text} ${p.have} the ${end} ${label}, ${value}`,
    nodes: all ? [] : nodes,
    how:
      `The ${label} of each ${s.one}, the ${end} one first. ${s.count(low.length)} ${p.have} the value ${value}.` +
      s.notes(t, m),
    columns: [s.head(m)],
    rows: list.map((x) => ({ node: x.node, values: [cell(x.value)] })),
  }
}

/** The value of a category that most capabilities have. */
function usual(t: Telling, s: Stock, m: Bound): Draft | undefined {
  const by = new Map<string, Node[]>()
  for (const l of s.leaves) {
    const v = s.atlas.value(m.measure, l)
    if (v !== undefined) by.set(String(v), [...(by.get(String(v)) ?? []), l])
  }
  const total = sum([...by.values()].map((x) => x.length))
  const list = [...by].sort((x, y) => y[1].length - x[1].length)
  if (list.length < 2 || list[0][1].length === list[1][1].length) return undefined
  const label = (v: string) => m.measure.categories.find((c) => c.value === v)?.label ?? v
  const p = s.part(list[0][1].length, total)
  return {
    text: () => `“${label(list[0][0])}” is the most common ${lower(m.label)}: ${p.text}`,
    nodes: list[0][1],
    how: `The number of ${s.many} with each value of ${lower(m.label)}.` + s.notes(t),
    columns: [capital(s.many)],
    rows: list.map(([v, nodes]) => ({ name: label(v), values: [nodes.length] })),
  }
}

/** Do the texts of the picture count the capabilities at all levels, or only those at the lowest one? */
const allCount = ({ atlas }: Telling) => atlas.nodes.length < atlas.total || atlas.levels.length > 3

const map: Teller = (t) => {
  const all = allCount(t)
  const m = t.maybe('color')
  const deep = last(t, 'color')
  const now = drawn(t)
  const about = (s: Stock) =>
    !m || m.measure.type === 'date'
      ? undefined
      : m.measure.type === 'category'
        ? usual(t, s, m)
        : lowest(t, s, s.measure('color'))
  // A picture with a measure as its colour answers with that measure, and the names in the picture come first.
  return drafts(t, [
    ...inBands(t, 'color').slice(0, 1),
    about(now),
    !deep.drawn && about(deep),
    largest(t, all),
    totals(t, all),
  ])
}

const deep: Teller = (t) => {
  const { atlas } = t
  const levels = atlas.levels.length
  const full = atlas.with({ level: undefined })
  const each = Array.from({ length: levels }, (_, i) => full.nodes.filter((n) => n.depth === i + 1).length)
  const { value, all } = top(each, (n) => n)
  return drafts(t, [
    ...inBands(t, 'color').slice(0, 1),
    totals(t, true),
    largest(t, true),
    levels > 3 &&
      !openedOf(atlas) &&
      all.length === 1 && {
        text: () =>
          `level ${each.indexOf(value) + 1} has the most capabilities: ${whole(value)} of ${whole(atlas.total)}`,
        how: 'The number of capabilities at each level.',
        columns: ['Capabilities'],
        rows: each.map((n, i) => ({ name: 'Level ' + (i + 1), values: [n] })),
      },
  ])
}

/** The capabilities that are important and far from their target, in the way that the word map marks them. */
function urgent(t: Telling, s: Stock, again = false): Draft | undefined {
  const size = s.maybe('size'),
    now = s.maybe('now'),
    target = s.maybe('target')
  if (!size || !now || !target || size.measure.role !== 'importance') return undefined
  const both = s.leaves.flatMap((node) => {
    const a = now.of(node),
      b = target.of(node)
    return a === undefined || b === undefined ? [] : [{ node, a, b, gap: b - a }]
  })
  const gaps = both.map((x) => x.gap).filter((v) => v > 1e-9)
  if (!gaps.length) return undefined
  // As in the view, each level has its own border, with one decimal.
  const line = border(gaps, (now.high - now.low) / 2)
  const wide = line < 0.1 ? line : Math.floor(line * 10 + 1e-6) / 10
  const from = highFrom(size)
  // Without its importance, nobody knows if one with a large gap is important.
  const all = both.filter((x) => size.of(x.node) !== undefined)
  if (!all.length) return undefined
  const lost = all.length < s.leaves.length
  const hot = all
    .filter((x) => x.gap >= wide - 1e-9 && size.of(x.node)! >= from)
    .sort((x, y) => y.gap - x.gap || (size.of(y.node) ?? 0) - (size.of(x.node) ?? 0))
  if (again && !hot.length) return undefined
  const p = s.part(hot.length, all.length, lost ? ' with all three values' : '')
  const far = `${stepLimit(now, wide)} or more below ${p.their} target`
  const nodes = hot.map((x) => x.node)
  return {
    text:
      hot.length === 0
        ? lost
          ? () =>
              `of the ${s.count(all.length)} with all three values, no important one is ${stepLimit(now, wide)} or more below target`
          : () => `no important ${s.one} is ${stepLimit(now, wide)} or more below its target`
        : hot.length === 1
          ? [
              (name) =>
                all.length === 1
                  ? `${name(nodes[0])} is important and ${step(now, hot[0].gap)} below its target`
                  : `${s.among(all.length)}, only ${name(nodes[0])} is both important and ${step(now, hot[0].gap)} below target`,
              (name) =>
                s.before(
                  `only ${name(nodes[0])} is both important and ${step(now, hot[0].gap)} below target`,
                ),
              (name) => `${name(nodes[0])} is important and ${step(now, hot[0].gap)} below its target`,
            ]
          : [
              () => `${p.text} are important and ${far}`,
              () => `${whole(hot.length)} important ${s.many} are ${far}`,
              () => `${p.text} are important and far below their target`,
            ],
    nodes,
    how:
      `Important means that the ${s.label(size)} is ${limit(size, from)} or more. The gap is the target minus the ${s.label(now)}. It counts from ${stepLimit(now, wide)}.` +
      s.notes(t, size, now, target),
    columns: [s.head(size), s.head(now), s.head(target), 'Gap'],
    rows: hot.map((x) => ({
      node: x.node,
      values: [cell(size.of(x.node)), cell(x.a), cell(x.b), cell(x.gap)],
    })),
  }
}

const wordmap: Teller = (t) => {
  const s = last(t, 'size', 'now', 'target')
  const size = t.maybe('size')
  const highest = (): Draft | undefined => {
    const deep = last(t, 'size')
    const m = deep.maybe('size')
    if (!m) return undefined
    const list = deep.known(m).filter((x) => x.value >= m.high - 1e-9)
    if (!list.length) return undefined
    const p = deep.part(list.length, deep.known(m).length)
    return {
      text:
        list.length === 1 && deep.leaves.length > 1
          ? (name) =>
              `${name(list[0].node)} has the highest ${deep.label(m)} ${deep.among(deep.known(m).length)}: ${limit(m, m.high)}`
          : [
              () => `${p.text} ${p.have} the highest ${deep.label(m)}, ${limit(m, m.high)}`,
              () =>
                `${deep.count(list.length)} ${p.have} the highest ${deep.label(m)}, ${limit(m, m.high)}`,
            ],
      nodes: list.map((x) => x.node),
      how: `The ${deep.label(m)} goes from ${limit(m, m.low)} to ${limit(m, m.high)}.` + deep.notes(t, m),
      columns: [deep.head(m)],
      rows: list.map((x) => ({ node: x.node, values: [cell(x.value)] })),
    }
  }
  return drafts(t, [
    urgent(t, s),
    !s.drawn && urgent(t, drawn(t), true),
    size?.measure.aggregate === 'mean' && highest(),
    totals(t, allCount(t)),
  ])
}

const withNodes = (s: Stock, id: string) => s.atlas.sets.get(id)?.items.filter((i) => i.nodes.length) ?? []

const periodic: Teller = (t) => {
  const set = t.set('products')
  const s = lastOwn(t, 'products')
  const items = set ? withNodes(s, set.id) : []
  if (!set || !items.length) return drafts(t, [totals(t, allCount(t))])
  const item = items.find((i) => i.id === t.setting('product')) ?? items[0]
  const uses = new Map<Node, Item[]>()
  for (const i of items) for (const n of i.nodes) uses.set(n, [...(uses.get(n) ?? []), i])
  const shared = item.nodes.filter((n) => uses.get(n)!.length > 1)
  const things = itemsOf(set)
  const has = ['products', 'journeys'].includes(set.role ?? '') ? 'uses' : 'has'
  // A capability is in a product, but it has an owner.
  const owned = set.role === 'units'
  const inside = (many: boolean) => (owned ? (many ? 'have' : 'has') : many ? 'are in' : 'is in')
  const also =
    items.length < 2
      ? ''
      : shared.length === 0
        ? `, and none of them ${inside(false)} other ${things}`
        : shared.length === item.nodes.length
          ? `, and all of them ${owned ? 'also have' : 'are also in'} other ${things}`
          : `, and ${whole(shared.length)} of them ${owned ? 'also ' + inside(shared.length > 1) : shared.length === 1 ? 'is also in' : 'are also in'} other ${things}`
  const others = (n: Node) =>
    uses
      .get(n)!
      .filter((i) => i !== item)
      .map((i) => i.name)
  const often = top([...uses], ([, on]) => on.length)
  const most = often.all.map(([n]) => n).sort((x, y) => x.index - y.index)
  const free = s.leaves.filter((l) => !uses.has(l))
  const n = whole(items.length)
  const p = s.part(free.length, s.leaves.length)
  return drafts(t, [
    {
      text:
        item.nodes.length === 1
          ? (name) => `${plain(item.name)} ${has} one ${s.one}: ${name(item.nodes[0])}`
          : [
              () => `${plain(item.name)} ${has} ${s.count(item.nodes.length)}${also}`,
              () => `${plain(item.name)} ${has} ${s.count(item.nodes.length)}`,
            ],
      nodes: item.nodes,
      how:
        `The ${s.many} that the model gives for ${item.name}, and the other ${things} that have them.` +
        s.notes(t),
      columns: ['Also in'],
      rows: [...item.nodes]
        .sort((x, y) => others(y).length - others(x).length || x.index - y.index)
        .map((node) => ({ node, values: [others(node).join('; ') || 'none'] })),
    },
    often.value > 1 && {
      text:
        often.value === items.length
          ? most.length < 4
            ? (name) => `${name.list(most)} ${inside(most.length > 1)} ${every(items.length, things)}`
            : () =>
                `${s.part(most.length, s.leaves.length).text} ${inside(true)} ${every(items.length, things)}`
          : most.length < 4
            ? (name) =>
                s.before(
                  `${name.list(most)} ${inside(most.length > 1)} the most ${things}: ${often.value} of ${n}`,
                )
            : () =>
                `${s.part(most.length, s.leaves.length).text} ${inside(true)} ${often.value} of ${n} ${things}, and none ${inside(false)} more`,
      nodes: most,
      how:
        `The number of ${things} that have each of the ${s.many}. The highest number is ${often.value}.` +
        s.notes(t),
      columns: [capital(things)],
      rows: [...uses]
        .sort((x, y) => y[1].length - x[1].length || x[0].index - y[0].index)
        .map(([node, on]) => ({ node, values: [on.length] })),
    },
    free.length > 0 && {
      text: () =>
        items.length === 1
          ? `${p.text} ${p.are} not in ${plain(item.name)}`
          : `${p.text} ${owned ? p.have : p.are + ' in'} ${none(items.length, things)}`,
      nodes: free,
      how: `The ${s.many} that no item of ${set.label} has.` + s.notes(t),
      rows: free.map((node) => ({ node, values: [] })),
    },
  ])
}

/** A capability has an owner, but it is in a unit. */
const owned = (set: ItemSet) => /owner/i.test(set.label)

const patchwork: Teller = (t) => {
  const set = t.set('units')!
  // As in the view, this counts at the level where the model names the owners, also when the picture goes deeper.
  const s = exactly(t, t.atlas.deepest({ set: set.id }))
  const items = s.atlas.sets.get(set.id)!.items
  const busy = withNodes(s, set.id)
  const things = itemsOf(set)
  const owners = new Map<Node, Item[]>(s.leaves.map((l) => [l, []]))
  for (const i of items) for (const n of i.nodes) owners.get(n)?.push(i)
  const all = s.leaves.length
  const on = (test: (n: number) => boolean) => s.leaves.filter((l) => test(owners.get(l)!.length))
  const two = on((n) => n > 1),
    one = on((n) => n === 1),
    free = on((n) => !n)
  const often = top(s.leaves, (l) => owners.get(l)!.length)
  const rows = (nodes: readonly Node[]) =>
    [...nodes]
      .sort((x, y) => owners.get(y)!.length - owners.get(x)!.length || x.index - y.index)
      .map((node) => ({
        node,
        values: [
          owners.get(node)!.length,
          owners
            .get(node)!
            .map((i) => i.name)
            .join('; '),
        ],
      }))
  const how =
    `The model gives the ${s.many} of each item in ${set.label}. This counts the items of each one.` +
    s.notes(t)
  const columns = ['Number of ' + things, set.label]
  const p = s.part(two.length, all),
    q = s.part(one.length, all),
    r = s.part(free.length, all)
  const large = top(busy, (i) => i.nodes.length)
  const own = owned(set)
  // When the model names the owners of a group, the group is the shared work, and the view tells its name.
  const [home] = two.map((l) => l.group)
  const shared =
    two.length > 1 &&
    often.all.length === two.length &&
    two.every((l) => l.group === home) &&
    home.leaves.length === two.length
  const verb = (q: typeof p) => (own ? q.have : q.are + ' in')
  const and = (n: number) => (own ? (n === 1 ? 'has' : 'have') : n === 1 ? 'is in' : 'are in')
  return drafts(t, [
    two.length
      ? {
          text:
            all === 1
              ? (name) => `${name(two[0])} ${verb(p)} ${word(often.value)} ${things}`
              : shared
                ? [
                    (name) => `${word(often.value)} ${things} do the same work in ${name(home)}: ${p.text}`,
                    (name) =>
                      `${word(often.value)} ${itemNoun(set, 'units')[1]} do the same work in ${name(home)}: ${p.text}`,
                  ]
                : often.value === 2
                  ? [
                      () => `${p.text} ${verb(p)} two ${things}, and none ${and(1)} more`,
                      () => `${p.text} ${verb(p)} two ${things}`,
                    ]
                  : often.all.length === two.length
                    ? () => `${p.text} ${verb(p)} ${word(often.value)} ${things}`
                    : [
                        () =>
                          `${p.text} ${verb(p)} two or more ${things}, and ${word(often.all.length)} ${and(often.all.length)} ${word(often.value)}`,
                        () => `${p.text} ${verb(p)} two or more ${things}`,
                      ],
          nodes: two,
          how,
          columns,
          rows: rows(two),
        }
      : one.length > 0 && {
          text: () =>
            busy.length === 1
              ? `${q.text} ${q.are} in one item of ${set.label}: ${plain(busy[0].name)}`
              : one.length === all
                ? `no ${s.one} ${and(1)} two or more ${things}`
                : `${q.text} ${verb(q)} only one of the ${things}, and none ${and(1)} more`,
          nodes: one,
          how,
          columns,
          rows: rows(one),
        },
    free.length > 0 && {
      text: () =>
        items.length === 1
          ? `${r.text} ${r.are} not in ${plain(items[0].name)}`
          : `${r.text} ${verb(r)} ${items.length === 2 ? 'neither of the 2' : 'none of the'} ${things}`,
      nodes: free,
      how,
      columns,
      rows: rows(free),
    },
    two.length > 0 &&
      one.length > 0 && {
        text: () => `${q.text} ${verb(q)} only one of the ${things}`,
        nodes: one,
        how,
        columns,
        rows: rows(one),
      },
    busy.length > 1 &&
      large.all.length === 1 && {
        text: () =>
          large.value === all
            ? `${plain(large.all[0].name)} has ${every(all, s.many)}`
            : `${plain(large.all[0].name)} has the most ${s.many}: ${whole(large.value)} of ${whole(all)}`,
        nodes: large.all[0].nodes,
        how:
          `The number of ${s.many} of each item in ${set.label}. One can be in more than one item.` +
          s.notes(t),
        columns: [capital(s.many)],
        rows: [...busy]
          .sort((x, y) => y.nodes.length - x.nodes.length)
          .map((i) => ({ name: i.name, values: [i.nodes.length] })),
      },
  ])
}

const constellations: Teller = (t) => {
  const s = drawn(t)
  const ties = tiesOf(t)
  if (!ties.length) return []
  const [part, parts] = tops(t)
  const domains = t.atlas.domains.length
  // The groups of the sky come from a method with many steps, so the picture tells which one it is.
  const found = t.scene.findings.find((f) => f.text.startsWith('One group of'))
  const wide = found?.nodes.flatMap((id) => t.atlas.find(id) ?? []) ?? []
  const from = new Set(wide.map((n) => n.domain))
  const together = s.part(wide.length, s.leaves.length).text
  const strength = (list: typeof ties) => sum(list.map((x) => x.weight))
  const cross = ties.filter((x) => x.a.domain !== x.b.domain)
  const strong = cross.length ? top(cross, (x) => x.weight) : undefined
  const tied = new Set(ties.flatMap((x) => [x.a, x.b]))
  const free = s.leaves.filter((l) => !tied.has(l))
  const own = (n: Node) =>
    sum(
      ties
        .filter((x) => (x.a === n && wide.includes(x.b)) || (x.b === n && wide.includes(x.a)))
        .map((x) => x.weight),
    )
  const weights = `A tie of two ${s.many} is a link between them, or a journey, product, programme or system that has both.`
  const source =
    weights +
    ' Its strength is the sum of these: 1 for a link of usual weight, and 1 divided by the number of the others for each item, so an item with few of them counts more.'
  const p = s.part(free.length, s.leaves.length)
  return drafts(t, [
    from.size > 1 && {
      text: flat(t)
        ? [
            (name) =>
              `${together} work closely together${wide.length > 2 ? `, among them ${name(wide[0])} and ${name(wide[1])}` : ''}`,
            () => `${together} work closely together`,
          ]
        : [
            (name) =>
              `${s.count(wide.length)} from ${from.size} ${parts} work closely together, among them ${name(wide[0])} and ${name(wide[1])}`,
            (name) =>
              `${s.count(wide.length)} from ${from.size} ${parts} work together, among them ${name(wide[0])} and ${name(wide[1])}`,
            () =>
              `${s.count(wide.length)} from ${from.size === domains ? every(domains, parts) : `${from.size} of the ${domains} ${parts}`} work closely together`,
          ],
      nodes: wide,
      how: `CapViz puts ${s.many} together when they have more ties with each other than with the rest. Of these sets, this one is from the most ${parts}. ${source}`,
      columns: [capital(part), 'Strength of its ties with the others here'],
      rows: wide
        .map((node) => ({ node, values: [node.domain.name, cell(own(node))] }))
        .sort((x, y) => (y.values[1] as number) - (x.values[1] as number)),
    },
    !flat(t) &&
      cross.length > 0 &&
      cross.length < ties.length && {
        text: [
          () =>
            `${share(strength(cross), strength(ties))} of all ties between ${s.many} cross the border between two ${parts}, by strength`,
          // The part is another one at each level, so the level stays.
          () =>
            s.before(
              `${share(strength(cross), strength(ties))} of all ties cross the border between two ${parts}, by strength`,
            ),
          () =>
            s.before(
              `${share(strength(cross), strength(ties))} of all ties cross the border between two ${parts}`,
            ),
        ],
        how: `The strength of the ties between two ${parts} is ${share(strength(cross), strength(ties))} of the strength of all of them. ${source}`,
        columns: ['Ties', 'Strength'],
        rows: [
          { name: `Between two ${parts}`, values: [cross.length, cell(strength(cross))] },
          {
            name: 'Inside one',
            values: [ties.length - cross.length, cell(strength(ties) - strength(cross))],
          },
        ],
      },
    !flat(t) &&
      cross.length > 0 &&
      cross.length === ties.length && {
        text: () => `each tie between two ${s.many} crosses the border between two ${parts}`,
        how: source,
        columns: ['Ties'],
        rows: [{ name: `Between two ${parts}`, values: [ties.length] }],
      },
    strong?.all.length === 1 && {
      text: (name) =>
        s.before(
          flat(t)
            ? `${name(strong.all[0].a)} and ${name(strong.all[0].b)} have the strongest tie`
            : `the strongest tie between two ${parts} joins ${name(strong.all[0].a)} and ${name(strong.all[0].b)}`,
        ),
      nodes: [strong.all[0].a, strong.all[0].b],
      how: `Each row is a pair${flat(t) ? '' : ` from two ${parts}`}, the strongest one first. ${source}`,
      columns: ['Together with', 'Strength', 'Items that have both'],
      rows: [...cross]
        .sort((x, y) => y.weight - x.weight)
        .map((x) => ({ node: x.a, values: [x.b.name, cell(x.weight), x.items.length] })),
    },
    free.length > 0 && {
      text: () => `${p.text} ${p.have} no tie to another one`,
      nodes: free,
      how: weights,
      rows: free.map((node) => ({ node, values: [] })),
    },
  ])
}

const spectrum: Teller = (t) => {
  const id = String(t.setting('strips') ?? t.set('set')!.id)
  const set = t.atlas.sets.get(id)!
  const s = at(t, t.atlas.deepest({ set: id }))
  const items = withNodes(s, id)
  const things = itemsOf(set)
  if (items.length < 2) return []
  const { best, with: near, uses } = kin(items)
  const pairs = best.flatMap((b, i) => (near[i] < 0 ? [] : [{ i, j: near[i], share: b }]))
  const out: (Draft | false)[] = []
  const shared = (list: readonly Item[]) =>
    list[0].nodes.filter((l) => list.every((i) => i.nodes.includes(l)))
  const n = whole(items.length)
  const be = (k: number) => (owned(set) ? (k === 1 ? 'has' : 'have') : k === 1 ? 'is in' : 'are in')
  if (!pairs.length)
    out.push({
      text: () =>
        items.length === 2
          ? `${join(items.map((i) => plain(i.name)))} have no ${s.one} in common`
          : `no two of the ${n} ${things} have a ${s.one} in common`,
      how:
        `The number of ${s.many} of each item in ${set.label}. Each one is in one item only.` + s.notes(t),
      columns: [capital(s.many)],
      rows: items.map((i) => ({ name: i.name, values: [i.nodes.length] })),
    })
  else {
    const most = top(pairs, (x) => x.share)
    // The picture takes the pair with the most capabilities, when more than one pair has the same part.
    const { i, j } = most.all.reduce((x, y) => (items[y.i].nodes.length > items[x.i].nodes.length ? y : x))
    const twins =
      most.value > 0.9999
        ? items.filter((x) => alike(new Set(items[i].nodes), new Set(x.nodes)) > 0.9999)
        : [items[Math.min(i, j)], items[Math.max(i, j)]]
    const both = shared(twins)
    const all = new Set(twins.flatMap((x) => x.nodes)).size
    const names =
      twins.length < 4
        ? join(twins.map((x) => plain(x.name)))
        : twins.length < items.length
          ? `${twins.length} of ${n} ${things}`
          : `all ${n} ${things}`
    out.push({
      text:
        most.value > 0.9999
          ? both.length === 1
            ? [
                (name) => `${names} have the same ${s.one}: ${name(both[0])}`,
                () => `${names} have the same ${s.one}`,
              ]
            : () => `${names} have the same ${s.count(both.length)}`
          : [
              () =>
                `${names} share ${share(both.length, all)} of their ${s.many}: ${both.length} of ${all}`,
              () => `${names} share ${both.length} of ${s.count(all)}`,
            ],
      nodes: both,
      how:
        `${names} have ${s.count(all)} together, and ${both.length} of them ${both.length === 1 ? 'is' : 'are'} in ${twins.length === 2 ? 'both' : 'each one'}.` +
        s.notes(t),
      rows: both.map((node) => ({ node, values: [] })),
    })
    const often = top([...uses], ([, k]) => k)
    const common = often.all.map(([l]) => l).sort((x, y) => x.index - y.index)
    out.push({
      text:
        often.value === items.length
          ? common.length < 3
            ? (name) => `${name.list(common)} ${be(common.length)} ${every(items.length, things)}`
            : () => `${s.part(common.length, s.leaves.length).text} ${be(2)} ${every(items.length, things)}`
          : common.length < 3
            ? (name) =>
                `${name.list(common)} ${be(common.length)} the most ${things}: ${often.value} of ${n}`
            : () =>
                `${s.part(common.length, s.leaves.length).text} ${be(2)} ${often.value} of ${n} ${things}, and none ${be(1)} more`,
      nodes: common,
      how:
        `The number of items in ${set.label} that have each one. The highest number is ${often.value}.` +
        s.notes(t),
      columns: ['Number of ' + things],
      rows: [...uses]
        .sort((x, y) => y[1] - x[1] || x[0].index - y[0].index)
        .map(([node, k]) => ({ node, values: [k] })),
    })
    const least = top(best, (b) => -b)
    const alone = best.flatMap((b, k) => (same(b, -least.value) ? [items[k]] : []))
    if (items.length > 2 && alone.length === 1)
      out.push({
        text: () =>
          least.value === 0
            ? `${plain(alone[0].name)} has no ${s.one} in common with the other ${things}`
            : `${plain(alone[0].name)} has the least in common with other ${things}: ${share(-least.value, 1)} at most`,
        nodes: alone[0].nodes,
        how:
          `For each item in ${set.label}, the largest part of its ${s.many} that it shares with one other item. The part is what both have, divided by what one or the other has.` +
          s.notes(t),
        columns: ['Most in common with', 'Part (%)'],
        rows: items
          .map((x, k) => ({ x, k }))
          .sort((x, y) => best[x.k] - best[y.k])
          .map(({ x, k }) => ({
            name: x.name,
            values: [items[near[k]]?.name ?? 'none', percentOf(best[k], 1)],
          })),
      })
    const free = s.leaves.filter((l) => !uses.has(l))
    const p = s.part(free.length, s.leaves.length)
    out.push(
      free.length > 0 && {
        text: () => `${p.text} ${be(free.length)} ${none(items.length, things)}`,
        nodes: free,
        how: `The ${s.many} that no item of ${set.label} has.` + s.notes(t),
        rows: free.map((node) => ({ node, values: [] })),
      },
    )
  }
  return drafts(t, out)
}

/** The headlines of the views of the family `overview`, by the id of the view. */
export const overview: Readonly<Record<string, Teller>> = {
  map,
  deep,
  wordmap,
  periodic,
  patchwork,
  constellations,
  spectrum,
}
