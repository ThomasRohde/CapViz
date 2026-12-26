import { levelEnd, levelOfAll, lowestIn } from '../model/count.js'
import type { Atlas } from '../model/atlas.js'
import { chainOf } from '../model/chain.js'
import { ageingText, endText, isDecided, supportOf } from '../model/support.js'
import type { Item, Link, Node } from '../model/types.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { polar, range, sum } from '../scene/geometry.js'
import { hours } from '../scene/wave.js'
import { endingText, lower } from './parts.js'
import { decimal, count, defineView, list } from './view.js'
import type { Context, Data } from './view.js'
import { groundOf } from '../scene/theme.js'

const busiest = (data: Data) =>
  data.atlas.memo('most links', () => {
    const { atlas } = data
    const uses = (x: Node) => sum(Object.values(atlas.wide.degree(atlas.wide.find(x.id) ?? x)))
    return atlas.leaves.reduce((a, b) => (uses(b) > uses(a) ? b : a))
  })

/** All capabilities and groups where the model has a link. */
const endsOf = (wide: Atlas) =>
  wide.memo('ends of links', () => new Set(wide.written.flatMap((l) => [l.from, l.to])))

/**
 * The capability at the centre. A group is there when the model has a link of the group itself, because its
 * neighbours lead to it. For another group, its first capability is there.
 */
function centreOf(wide: Atlas, id: string): Node {
  const found = wide.find(id)
  if (!found) return wide.leaves[0]
  return endsOf(wide).has(found) ? found : found.leaves[0]
}

export const compass = defineView({
  id: 'compass',
  title: 'Compass',
  question: 'What is around this one capability?',
  family: 'connection',
  guide:
    'One capability is at the centre. North shows the products that use it. South shows the technology below it. West shows what it needs. East shows what needs it. Select a neighbour to go there.',
  aspect: 1.75,
  ground: (t) => groundOf(t, '#F2F5F6'),
  follows: 'capability',
  // It shows one capability and what it touches, so the size of the model makes no difference.
  limit: Infinity,
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      whole: true,
      hint: 'Add links between capabilities: from the one that supplies to the one that receives.',
    },
    {
      key: 'north',
      label: 'Products',
      kind: 'set',
      roles: ['products', 'journeys'],
      optional: true,
      hint: 'Add a set of products.',
    },
    {
      key: 'south',
      label: 'Technology',
      kind: 'set',
      roles: ['systems'],
      optional: true,
      hint: 'Add a set of systems.',
    },
  ],
  params: (data) => [
    { key: 'capability', label: 'Capability', type: 'capability', default: busiest(data).id },
  ],
  draw(c) {
    // What is around a capability can also be in another part of the model, so an opened part hides nothing.
    const { wide } = c.atlas
    const me = centreOf(wide, String(c.param('capability') ?? c.atlas.leaves[0].id))
    const isOut = (x: Node) => !c.atlas.find(x.id)
    const own = (x: Node) => c.atlas.find(x.id) ?? x
    // The names stand at both sides of the rose, so the width decides.
    if (c.width < 580) c.enlarge = 580 / c.width
    const cx = c.width / 2,
      cy = c.height / 2
    const big = Math.min(c.width * 0.21, cy - 72)
    const night = c.theme.dark
    const soft = night ? '#1C343F' : '#DCE6EA'
    // The rose.
    c.add(
      circle(cx, cy, big, { fill: 'none', stroke: c.tint(c.quiet, 0.65), 'stroke-width': 1.6 }),
      circle(cx, cy, big * 0.76, { fill: 'none', stroke: c.tint(c.quiet, 0.75) }),
      range(72).map((i) => {
        const a = (i * Math.PI) / 36
        const p = polar(cx, cy, big, a),
          q = polar(cx, cy, big - (i % 6 ? 6 : 14), a)
        return line(p[0], p[1], q[0], q[1], { stroke: c.tint(c.quiet, 0.55), 'stroke-width': 1.2 })
      }),
      range(8).map((i) => {
        const main = i % 2 === 0
        const L = big * (main ? 0.71 : 0.45),
          w = big * (main ? 0.11 : 0.075)
        return g(
          { transform: 'translate(' + n(cx) + ' ' + n(cy) + ') rotate(' + i * 45 + ')' },
          path('M0 ' + n(-L) + 'L' + n(w) + ' ' + n(-w) + 'L0 0Z', {
            fill: main ? c.tint(c.quiet, 0.68) : soft,
          }),
          path('M0 ' + n(-L) + 'L' + n(-w) + ' ' + n(-w) + 'L0 0Z', {
            fill: main ? c.tint(c.quiet, 0.83) : c.tint(soft, 0.5),
          }),
        )
      }),
    )
    const sort = (l: Link[]) => l.sort((a, b) => (a.delay ?? 1e9) - (b.delay ?? 1e9) || b.weight - a.weight)
    const around = wide.linksOf(me)
    const west = sort(around.into),
      east = sort(around.out)
    const cardW = Math.min(262, c.width * 0.2)
    const half = Math.min(126, big * 0.47),
      tall = Math.min(92, big * 0.36)
    const side = (all: Link[], isWest: boolean) => {
      // Many neighbours get low cards with a name on one line.
      const low = all.length > Math.floor((c.height - 40) / 50)
      const pitch = low ? Math.max(25, Math.min(50, (c.height - 40) / all.length)) : 50,
        cardH = low ? Math.min(42, pitch - 4) : 42
      const most = Math.max(1, Math.floor((c.height - 40) / pitch))
      const shown = all.slice(0, all.length > most ? most - 1 : most)
      const rest = all.length - shown.length
      const rows = shown.length + (rest ? 1 : 0)
      const top = cy - (rows * pitch) / 2 + 14
      const x = isWest ? 0 : c.width - cardW
      const title = isWest ? 'Needs' : 'Is needed by'
      const head = c.label(x, top - 14, title, 16.5, { 'font-weight': 700 })
      const num = c.label(x + c.text.width(title + ' ', 16.5, 700) + 4, top - 14, String(all.length), 16.5)
      const marks: Mark[] = [head, num]
      const wires: Mark[] = []
      shown.forEach((l, i) => {
        const node = isWest ? l.from : l.to
        const y = top + i * pitch,
          mid = y + cardH / 2
        const fast =
          (l.delay === undefined ? 3 : l.delay <= 4 ? 5 : l.delay <= 24 ? 3 : 1.5) * (low ? 0.6 : 1)
        const a = isWest ? cardW : cx + half,
          b = isWest ? cx - half : c.width - cardW
        const ya = isWest ? mid : cy,
          yb = isWest ? cy : mid
        const m = (b - a) * 0.5
        wires.push(
          path('M' + n(a) + ' ' + n(ya) + 'C' + [a + m, ya, b - m, yb, b, yb].map(n).join(' '), {
            fill: 'none',
            stroke: isWest ? c.tint(c.quiet, 0.15) : c.theme.alert,
            'stroke-width': fast,
            'stroke-opacity': low ? 0.6 : 0.85,
          }),
        )
        const time = l.delay === undefined ? '' : hours(l.delay)
        const tw = c.text.width(time, 12.5, 700)
        const name = c.text.place(node.short, {
          width: cardW - 46 - tw,
          height: cardH - (low ? 4 : 8),
          max: low ? 13 : 14.5,
          min: 10,
          lines: cardH < 32 ? 1 : 2,
        })
        const dot = isWest ? x + cardW - 15 : x + 15
        marks.push(
          c.cap(
            node,
            { x, y, width: cardW, height: cardH },
            {},
            rect(x, y, cardW, cardH, {
              rx: low ? 4 : 6,
              fill: c.theme.surface,
              stroke: c.tint(c.quiet, 0.6),
              'data-mark': 1,
            }),
            isOut(node)
              ? circle(dot, mid, 5, { fill: c.theme.surface, stroke: c.quiet, 'stroke-width': 2 })
              : circle(dot, mid, 6, { fill: c.color(own(node)), stroke: c.rim(c.color(own(node))) }),
            c.block(isWest ? x + cardW - 29 : x + 29, mid, name, {
              'text-anchor': isWest ? 'end' : 'start',
              fill: c.on(c.theme.surface),
            }),
            time &&
              c.label(isWest ? x + 12 : x + cardW - 12, mid + 4.5, time, 12.5, {
                'text-anchor': isWest ? 'start' : 'end',
                'font-weight': 700,
                fill: c.on(c.theme.surface),
              }),
          ),
        )
      })
      if (rest)
        marks.push(
          c.label(
            isWest ? cardW - 4 : x + 4,
            top + shown.length * pitch + 24,
            'and ' + rest + ' more',
            14,
            { 'text-anchor': isWest ? 'end' : 'start', fill: c.quiet },
          ),
        )
      if (!all.length) marks.push(c.label(x, top + 18, 'No link in the model', 14, { fill: c.quiet }))
      return { marks, wires }
    }
    const L = side(west, true),
      R = side(east, false)
    c.add(L.wires, R.wires, L.marks, R.marks)
    const health = ['#5C8C7A', '#D99A00', '#C63D22', night ? '#050E13' : '#102B35']
    // Chips in the north and the south.
    const chips = (items: Item[], y: number, isSouth: boolean) => {
      const span = c.width - 2 * cardW - 60
      const size = 14
      const rows: { item: Item; name: string; w: number }[][] = [[]]
      let used = 0
      for (const item of items) {
        const w = c.text.width(item.name, size, 600) + (isSouth ? 38 : 24)
        if (used + w > span && used) {
          rows.push([])
          used = 0
        }
        rows[rows.length - 1].push({ item, name: item.name, w })
        used += w + 8
      }
      const shown = rows.slice(0, 1)
      const hidden = items.length - shown.flat().length
      const first = shown[0]
      if (hidden) first[first.length - 1].name = '+ ' + (hidden + 1) + ' more'
      /** The state of a system. The last chip can stand for more of them, and it has the worst one. */
      const stateOf = (i: number) => {
        const own = (hidden && i === first.length - 1 ? items.slice(i) : [items[i]]).map((it) =>
          isSouth && south ? supportOf(wide, south, it) : undefined,
        )
        return own.reduce((a, b) => (b === undefined ? a : Math.max(a ?? 0, b)), undefined)
      }
      return shown.flatMap((row, r): Mark[] => {
        let x = cx - (row.reduce((a, q) => a + q.w + 8, 0) - 8) / 2
        const yy = isSouth ? y + r * 38 : y - (shown.length - 1 - r) * 38
        return row.map(({ item, name, w }, i) => {
          const bad = stateOf(i)
          const fill = isSouth ? c.theme.surface : c.ink
          const mark = g(
            { 'data-item': c.set(isSouth ? 'south' : 'north')!.id + '/' + item.id },
            rect(x, yy, w, 31, {
              rx: isSouth ? 4 : 15.5,
              fill,
              stroke: isSouth ? c.tint(c.quiet, 0.6) : null,
            }),
            isSouth &&
              rect(x + 10, yy + 9.5, 12, 12, {
                rx: 2,
                ...(bad === undefined
                  ? { fill: 'none', stroke: c.quiet, 'stroke-width': 1.5 }
                  : { fill: health[bad] }),
              }),
            c.label(x + (isSouth ? 28 : 12), yy + 20.5, name, size, {
              'font-weight': 600,
              fill: c.on(fill),
            }),
          )
          x += w + 8
          return mark
        })
      })
    }
    // The sets have all their capabilities only in the full model.
    const setOf = (key: string) => wide.sets.get(c.set(key)?.id ?? '')
    const north = setOf('north'),
      south = setOf('south')
    const mine = new Set(me.leaves)
    const uses = north?.items.filter((i) => i.nodes.some((x) => mine.has(x))) ?? []
    const below = south?.items.filter((i) => i.nodes.some((x) => mine.has(x))) ?? []
    const order = south?.layers ?? []
    below.sort((a, b) => order.indexOf(a.layer ?? '') - order.indexOf(b.layer ?? ''))
    if (north) {
      const y = cy - big - 40
      c.add(
        uses.length > 0 &&
          c.label(cx, y - 10, north.label + ' that use it', 14, {
            'text-anchor': 'middle',
            'font-weight': 700,
          }),
      )
      c.add(
        uses.length
          ? chips(uses, y, false)
          : c.label(cx, y + 21, 'No direct ' + lower(north.label).replace(/s$/, ''), 14, {
              'text-anchor': 'middle',
              fill: c.quiet,
            }),
      )
    }
    if (south) {
      const y = cy + big + 32
      c.add(
        below.length > 0 &&
          c.label(cx, y - 9, south.label + ' below it', 14, {
            'text-anchor': 'middle',
            'font-weight': 700,
          }),
      )
      c.add(
        below.length
          ? chips(below, y, true)
          : c.label(cx, y + 21, 'No technology in the model', 14, {
              'text-anchor': 'middle',
              fill: c.quiet,
            }),
      )
    }
    const plain = c.color(own(me))
    const hue = c.plate(night || c.given(plain) ? plain : c.shade(plain, 0.3))
    const ink = c.on(hue)
    const name = c.text.place(me.name, {
      width: half * 2 - 28,
      height: tall * 0.95,
      max: 25,
      min: 12,
      weight: 700,
      lines: 3,
    })
    const facts = [...c.atlas.measures.values()]
      .filter((m) => m.type === 'number' && m.role && m.role !== 'aspect' && m.role !== 'partner')
      .slice(0, 3)
      .map((m) => c.bind(m))
      .filter((m) => m.of(me) !== undefined)
      .map((m) => m.label + ' ' + m.text(m.of(me)))
    const lines = facts.slice(0, tall > 70 ? 3 : 2).map((f) => c.text.cut(f, 13, half * 2 - 16))
    // A small card has room for the name, and then for as many facts as fit.
    while (lines.length && name.height + 22 + lines.length * 17 > tall * 2 - 12) lines.pop()
    const all = name.height + 22 + lines.length * 17
    c.add(
      c.cap(
        me,
        { x: cx - half, y: cy - tall, width: half * 2, height: tall * 2 },
        {},
        rect(cx - half, cy - tall, half * 2, tall * 2, {
          rx: 10,
          fill: hue,
          stroke: c.rim(hue),
          'data-mark': 1,
        }),
        c.label(
          cx,
          cy - all / 2 + 11,
          c.text.cut(
            me.group.implicit ? me.domain.short : me.domain.short + ' / ' + me.group.short,
            12.5,
            half * 2 - 16,
          ),
          12.5,
          { 'text-anchor': 'middle', fill: ink },
        ),
        c.lines(cx, cy - all / 2 + 20 + name.size, name.lines, name.size, name.leading, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: ink,
        }),
        c.lines(cx, cy - all / 2 + 36 + name.height, lines, 13, 17, { 'text-anchor': 'middle', fill: ink }),
      ),
    )
    const poor = below.filter((i) => supportOf(wide, south!, i) === 2)
    const gone = south && endText(wide, south, poor)
    const out = [...new Set([...west.map((l) => l.from), ...east.map((l) => l.to)])].filter(isOut)
    c.legends.push({
      type: 'items',
      items: [
        { label: 'What it needs', color: c.tint(c.quiet, 0.15), shape: 'line' },
        { label: 'What needs it. A wide line is a fast effect', color: c.theme.alert, shape: 'line' },
        ...(out.length
          ? [{ label: 'Outside ' + c.atlas.name, color: c.quiet, shape: 'ring' as const }]
          : []),
        ...(south
          ? ['Supported', ageingText(wide, south), gone!.label, 'No support'].flatMap((label, k) =>
              below.some((i) => supportOf(wide, south, i) === k) ? [{ label, color: health[k] }] : [],
            )
          : []),
      ],
    })
    const away = east.filter((l) => isOut(l.to)).length
    c.find(
      me.name +
        ' needs ' +
        (west.length ? count(west.length, 'capability') : 'no capability') +
        levelAt(
          c.atlas,
          west.map((l) => l.from),
        ) +
        '. ' +
        (east.length ? count(east.length, 'capability') : 'No capability') +
        levelAt(
          c.atlas,
          east.map((l) => l.to),
        ) +
        (east.length < 2 ? ' needs it.' : ' need it.') +
        (away && !isOut(me)
          ? ` ${east.length === 1 ? 'That one' : (away < east.length ? away : away === 2 ? 'Both' : 'All') + ' of them'} ${away === 1 ? 'is' : 'are'} outside ${c.atlas.name}.`
          : ''),
      [me, ...west.map((l) => l.from), ...east.map((l) => l.to)],
    )
    linksAbove(c, wide, me)
    busyPart(c, wide, me, east)
    failure(c, wide, me, east)
    if (poor.length) {
      const ended = poor.filter((i) => !isDecided(wide, south!, i))
      if (ended.length)
        c.find(`It stands on ${list(ended.map((i) => i.name))}, at the end of support.`, [me])
      const decided = poor.filter((i) => !ended.includes(i))
      if (decided.length)
        c.find(
          `It stands on ${list(decided.map((i) => i.name))}. The decision is to remove ${decided.length === 1 ? 'it' : 'them'}.`,
          [me],
        )
    }
    const ending = south && endingText(wide, south, below)
    if (ending) c.find(ending, [me])
    c.description =
      me.name + ' at the centre, with ' + count(west.length + east.length, 'link') + ' around it.'
  },
})

/** The level of some neighbours in words. One can be a group, when the model has the link there. */
function levelAt(atlas: Atlas, nodes: readonly Node[]): string {
  if (!nodes.some((n) => n.children.length)) return levelEnd(atlas)
  return levelOfAll(atlas, nodes) || ' on different levels'
}

/** The links can stand at a group above the capability. Then nobody knows which part of that group has them. */
function linksAbove(c: Context, wide: Atlas, me: Node) {
  const linked = endsOf(wide)
  const above = wide.path(me).filter((n) => n !== me && linked.has(n))
  if (!above.length) return
  const all = list(above.map((n) => n.short))
  c.find(
    linked.has(me)
      ? `Some of these links are those of all of ${all}, and not of ${me.short} alone.`
      : `The model gives the links of ${all}, and not those of its part ${me.short}. ` +
          `So these are the links of all of ${all}.`,
    [me],
  )
}

/** The part of a visible capability that most others need. A chain starts in one part, and not in all of them. */
function busyPart(c: Context, wide: Atlas, me: Node, east: readonly Link[]) {
  const { unitsOf, needs, home } = chainOf(wide)
  const parts = new Map(unitsOf(me).map((x) => [x, new Set<Node>()]))
  if (parts.size < 2) return
  for (const { from, to } of needs) {
    const other = home(to)
    if (other && other !== me) parts.get(from)?.add(other)
  }
  const most = Math.max(...[...parts.values()].map((users) => users.size))
  if (most < 2) return
  // Two parts can have the same number.
  const top = [...parts].filter(([, users]) => users.size === most)
  const names = list(top.map(([part]) => part.short))
  const one = top.length === 1
  c.find(
    most === east.length
      ? `All of them need its ${one ? 'part' : 'parts'} ${names}.`
      : `Its ${one ? 'part that most others need is' : 'parts that most others need are'} ${names}: ` +
          `${most} of ${east.length}${one ? '' : ' each'}.`,
    [me, ...top.flatMap(([, users]) => [...users])],
  )
}

/**
 * What a failure of this capability reaches in four hours: first those that have a link to it, and then
 * those that feel it through others. When the links stand at a group above it, all of that group stops.
 */
function failure(c: Context, wide: Atlas, me: Node, east: readonly Link[]) {
  const { reach } = chainOf(wide)
  const start = wide.supplier(me) ?? me
  const wave = wide.memo('wave ' + start.id, () => reach(start))
  const soon = (l: Node) => (wave.at(l) ?? Infinity) <= 4
  // A supplier can be a group, and one part of it is not enough to stop its customers.
  const near = east.filter((l) => l.delay !== undefined && l.delay <= 4 && soon(l.to)).map((l) => l.to)
  const direct = new Set([start, ...near])
  // A link can go to a group, and another one to a part of it. This part counts once.
  const fast = near.filter((l) => !l.parent || !wide.path(l.parent).some((n) => direct.has(n)))
  // A model without a delay has steps, and not hours.
  const others = east.some((l) => l.delay !== undefined)
    ? wide.leaves.filter((l) => soon(l) && !wide.path(l).some((n) => direct.has(n)))
    : []
  if (!fast.length) return
  const level = levelEnd(c.atlas)
  // Groups and capabilities have no number together, only their parts at the lowest level have one.
  const mixed = fast.some((l) => l.children.length)
  /** The name of the part that feels it first, when the picture shows only the capability above it. */
  const name = (l: Node) => {
    const real = wave.first(l)!.node
    return real.short + (real.id === l.id ? '' : ' in ' + l.short)
  }
  const all = [...fast, ...others]
  const lowest = sum(all.map((l) => wave.parts(l, 4)))
  c.find(
    `A failure ${start === me ? '' : `of all of ${start.short} `}reaches ` +
      list(fast.map(name)) +
      ' in four hours or less.' +
      (others.length && !mixed
        ? ' Through others, it reaches ' + others.length + ' more' + level + '.'
        : '') +
      ((level || mixed) && lowest > all.length
        ? ' At the lowest level, this is ' +
          decimal(lowest) +
          ' of ' +
          decimal(sum(wide.leaves.map((l) => lowestIn(wide, l)))) +
          ' capabilities.'
        : ''),
    all,
  )
}
