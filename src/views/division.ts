import type { Node } from '../model/types.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { blob, clamp, draw, overlap, polar, random, range, sum, shared } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { mix } from '../scene/color.js'
import { groundOf } from '../scene/theme.js'
import type { Theme } from '../scene/theme.js'
import { alive } from './alive.js'
import { contours } from './division-cell.js'
import { bezier, bunch } from './division-cable.js'
import { beside } from './division-names.js'
import { layout, nameOf, plateOf, signSize, signText } from './division-layout.js'
import type { Organelle } from './division-layout.js'
import { firstSplit, splitsOf } from './division-split.js'
import type { Copy, Split } from './division-split.js'
import { threadTo } from './division-thread.js'
import type { Stone } from './division-thread.js'
import { halo, lower } from './parts.js'
import { realOf } from './real.js'
import { count, defineView, list } from './view.js'
import type { Bound, Context } from './view.js'

/** The colours of a stained slide, and of a cell in dark light with green threads. */
const stains = {
  light: {
    ground: '#F6F2F5',
    ghost: '#EFE7EE',
    ghostCore: '#E7DAE6',
    rim: '#8B5A8C',
    skin: '#EBC9DA',
    body: '#F8E6EE',
    grain: '#DDB2C9',
    core: '#54366F',
    coreEdge: '#A884B8',
    coreInk: '#FFFFFF',
    thread: '#5F3B86',
    fine: '#D3A9C4',
  },
  dark: {
    ground: '#060A16',
    ghost: '#0A1022',
    ghostCore: '#0E1730',
    rim: '#6C7FE0',
    skin: '#1C2654',
    body: '#111938',
    grain: '#2C3B78',
    core: '#2F49C4',
    coreEdge: '#5F78E8',
    coreInk: '#FFFFFF',
    thread: '#4FE39A',
    fine: '#24506A',
  },
}
const stainOf = (t: Theme) => (t.dark ? stains.dark : stains.light)
/** Paper stays white. */
const slide = (t: Theme) =>
  t.name === 'print' ? t.ground : groundOf(t, stains.light.ground, stains.dark.ground)

const kinds = { domain: 'Domain', part: 'Part', product: 'Product', unit: 'Unit' }

export const division = defineView({
  id: 'division',
  title: 'Cell division',
  question: 'What must we cut or copy if one part leaves?',
  family: 'connection',
  inner: true,
  limit: 130,
  most: 700,
  guide:
    'One part leaves in its own cell. Both cells need the capabilities in the middle. A full shape is the original, an empty shape is the copy. A thread with a bead is a link to cut. Many links make one cable, with their number.',
  aspect: 1.6,
  ground: slide,
  channels: [
    {
      key: 'links',
      label: 'Links',
      kind: 'links',
      hint: 'Add links between capabilities, from the one that supplies to the one that needs it.',
    },
    {
      key: 'size',
      label: 'Size',
      kind: 'measure',
      roles: ['cost', 'people'],
      optional: true,
      hint: 'Add a cost or a number of people.',
    },
    {
      key: 'products',
      label: 'Products that can leave',
      kind: 'set',
      roles: ['products'],
      optional: true,
      hint: 'Add a set of products with the capabilities that each one uses.',
    },
    {
      key: 'units',
      label: 'Units that can leave',
      kind: 'set',
      roles: ['units'],
      optional: true,
      hint: 'Add a set of units with the capabilities that each one has.',
    },
  ],
  params: (data) => {
    const splits = splitsOf(data)
    return [
      {
        key: 'part',
        label: 'Part that leaves',
        type: 'choice',
        options: splits.map((s) => ({ value: s.value, label: kinds[s.kind] + ': ' + s.name })),
        default: firstSplit(splits, realOf(data).parts.length).value,
      },
    ]
  },
  draw(c) {
    const real = realOf(c)
    const { parts, home, level } = real
    const splits = splitsOf(c)
    const s = splits.find((x) => x.value === c.param('part')) ?? firstSplit(splits, parts.length)
    const cost = c.maybe('size')
    const stain = stainOf(c.theme)
    const { width, height } = c
    // The cells lie side by side, or one above the other in a tall space.
    const tall = height > width * 1.1
    const along = tall ? height : width
    // In a square space, the cells keep their shape and leave some room beside them.
    const across = Math.min(tall ? width : height, along * 0.82)
    const middle = (tall ? width : height) / 2
    const at = (u: number, v: number): Point => (tall ? [v, u] : [u, v])
    const most = Math.max(...splits.map((x) => x.copies.length))
    const plate = plateOf(c, s, most, tall, along, across)
    const weigh = (l: Node) => Math.max(0, cost ? (cost.of(l) ?? 0) : 1)
    const { bodies, nuclei, far, waistAt, copies, cables, long } = c.keep(
      [s.value, cost?.id].join('|'),
      () => layout(c, s, plate, along, across, middle, weigh, tall),
    )
    // The cells and the list have a least size.
    c.enlarge = (long + 20) / along
    const depth = (x: number, y: number) => -(tall ? far(y, x) : far(x, y))
    const money = (nodes: readonly Node[]) => {
      if (!cost) return ''
      const open = nodes.filter((l) => cost.of(l) === undefined).length
      if (open && open === nodes.length) return lower(cost.label) + ' not known'
      const text = (open ? 'at least ' : '') + cost.text(sum(nodes.map(weigh)))
      return cost.unit ? text : lower(cost.label) + ' ' + text
    }
    const leaving = new Set(s.own)
    const stay = parts.filter((l) => !leaving.has(l))

    // Words stand in the open slide round the cells.
    const words: Mark[] = []
    const taken: Box[] = []
    const open = (b: Box) =>
      b.x >= 0 &&
      b.y >= 0 &&
      b.x + b.width <= width &&
      b.y + b.height <= height &&
      range(9).every((i) =>
        range(9).every((j) => depth(b.x + (b.width * i) / 8, b.y + (b.height * j) / 8) < -14),
      )
    /**
     * A large number and its meaning beside the waist, and a line that shows where to cut. The second
     * text needs more space, so a small picture does not have it.
     */
    const tell = (value: number, first: string, second: readonly string[], way: 1 | -1) => {
      const [mx, my] = at(waistAt, middle)
      for (let size = 66; size >= 24; size -= 3) {
        const small = size > 40 ? 15 : 13
        const more = tall ? second : [second.join(', ')]
        const all = [first, ...more].filter(Boolean).map((t) => c.text.wrap(t, small, tall ? 118 : 290))
        for (const lines of [all.flat(), all[0]]) {
          const w = Math.max(
            ...lines.map((l) => c.text.width(l, small)),
            c.text.width(String(value), size, 700),
          )
          const h = size * 0.76 + lines.length * small * 1.2 + 4
          const box = tall
            ? { x: way < 0 ? 4 : width - w - 4, y: my - h / 2, width: w, height: h }
            : { x: mx - w / 2, y: way < 0 ? 4 : height - h - 4, width: w, height: h }
          if (!open({ ...box, x: box.x - 4, width: w + 8 })) continue
          const x = box.x + w / 2
          words.push(
            c.label(x, box.y + size * 0.74, String(value), size, {
              'text-anchor': 'middle',
              'font-weight': 700,
            }),
            c.lines(x, box.y + size * 0.76 + small * 1.15, lines, small, small * 1.2, {
              'text-anchor': 'middle',
              fill: c.quiet,
            }),
          )
          // From the words to the skin.
          const from = way < 0 ? (tall ? box.x + w : box.y + h) : tall ? box.x : box.y
          let to = from
          while (depth(...at(waistAt, to)) < -7 && Math.abs(to - from) < across) to -= way
          if (Math.abs(to - from) > 30)
            words.push(
              line(...at(waistAt, from - way * 9), ...at(waistAt, to), {
                stroke: stain.rim,
                'stroke-width': 1.6,
                'stroke-dasharray': '7 6',
              }),
            )
          const [bx, by] = at(waistAt - 10, Math.min(from, to))
          const long = Math.abs(to - from)
          taken.push(box, { x: bx, y: by, width: tall ? long : 20, height: tall ? 20 : long })
          return
        }
      }
    }
    const built = s.copies.filter((x) => !x.leaves)
    const rest = s.copies.length - built.length
    const sides = [
      ...(built.length ? [built.length + ' for ' + s.name] : []),
      ...(rest ? [rest + ' for the rest'] : []),
    ]
    tell(s.copies.length, s.copies.length === 1 ? 'copy to make' : 'copies to make', sides, -1)
    tell(s.cuts, s.cuts === 1 ? 'link to cut' : 'links to cut', [], 1)

    /** The same question for the other parts of the same kind. A click opens one. */
    const others = splits
      .filter((x) => x.kind === s.kind && splits.length > 1)
      .sort((x, y) => x.copies.length - y.copies.length || x.part.length - y.part.length)
    const compare = (rows: readonly Split[], right: boolean) => {
      const pitch = 23
      const w = clamp(Math.max(...rows.map((x) => c.text.width(x.name, 13.5, 600))) + 118, 210, 300)
      const h = 24 + rows.length * pitch
      const box = { x: right ? width - w : 0, y: height - h, width: w, height: h }
      if (!open(box) || taken.some((t) => shared(t, { ...box, x: box.x - 10, width: w + 20 }))) return false
      taken.push(box)
      const name = w - 104
      const longest = Math.max(1, ...others.map((x) => x.copies.length))
      words.push(
        c.label(box.x, box.y + 12, 'Copies if this ' + s.kind + ' leaves', 13.5, { fill: c.quiet }),
        ...rows.map((x, i) => {
          const y = box.y + 24 + (i + 0.5) * pitch
          const on = x === s
          return g(
            { 'data-set': 'part=' + x.value },
            rect(box.x, y - pitch / 2, w, pitch, { fill: c.ground, 'fill-opacity': 0 }),
            c.label(box.x, y + 4.8, c.text.cut(x.name, 13.5, name - 8, on ? 700 : 500), 13.5, {
              'font-weight': on ? 700 : 500,
            }),
            rect(box.x + name, y - 4.5, Math.max(2, (74 * x.copies.length) / longest), 9, {
              rx: 4.5,
              fill: on ? stain.thread : stain.fine,
            }),
            c.label(box.x + w, y + 4.8, String(x.copies.length), 13.5, {
              'text-anchor': 'end',
              'font-weight': on ? 700 : 500,
            }),
          )
        }),
      )
      return true
    }
    // All of them, or the ones round the part of now if there is less space.
    const now = others.indexOf(s)
    for (let size = Math.min(12, others.length); size > 2; size--) {
      const first = clamp(now - (size >> 1), 0, others.length - size)
      const rows = others.slice(first, first + size)
      if (compare(rows, true) || (tall && compare(rows, false))) break
    }

    // The slide, both cells with a double skin, and the small grains in them.
    const [outside, body] = contours(depth, width, height, [0, 7]).map((rings) =>
      rings.map((p) => blob(p.filter((_, i) => i % 2 === 0))).join(''),
    )
    const r = random(s.value)
    const grains = range(520).flatMap(() => {
      const x = r() * width,
        y = r() * height
      const [u, v] = tall ? [y, x] : [x, y]
      const hidden = bodies.some((b) => (b.u - u) ** 2 + (b.v - v) ** 2 < b.room * b.room)
      // No grains behind the names in the waist.
      const list =
        Math.abs(u - waistAt) < (plate.depth * plate.step) / 2 && Math.abs(v - middle) < plate.waist / 2
      return depth(x, y) > 13 && !hidden && !list ? ['M' + n(x) + ' ' + n(y) + 'h0'] : []
    })
    c.add(
      ghosts(r, width, height, depth, taken).map(([x, y, size], i) =>
        g(
          alive('drift', { time: 26 + 5 * i, by: 6, delay: 7 * i }),
          path(petal(x, y, size, i), { fill: stain.ghost }),
          circle(x + size * 0.1, y - size * 0.08, size * 0.3, { fill: stain.ghostCore }),
        ),
      ),
      path(outside, { fill: stain.skin, stroke: stain.rim, 'stroke-width': 2.6 }),
      path(body, { fill: stain.body, stroke: stain.rim, 'stroke-width': 1.1, 'stroke-opacity': 0.75 }),
      path(grains.join(''), {
        ...alive('drift', { time: 16, by: 3 }),
        fill: 'none',
        stroke: stain.grain,
        'stroke-width': 3,
        'stroke-linecap': 'round',
      }),
    )

    const placeOf = new Map(bodies.map((b) => [b.side + b.node.id, b]))
    /** The middle of the circle in the picture. */
    const dot = (b: Organelle): Point => {
      const [x, y] = at(b.u, b.v)
      return [x, y - b.lift]
    }
    // The pairs stand in rows, with the name between the original and the copy. The left half looks to
    // the cell that stays, and the right half to the cell that leaves.
    // The last place tells how many copies have no room in the list.
    const hidden = s.copies.length - copies.length
    const unnamed: Copy = { node: parts[0], leaves: false, ends: [] }
    const slot = new Map(
      [...copies, ...(hidden ? [unnamed] : [])].map((x, i) => {
        const [col, row] = [i % plate.depth, Math.floor(i / plate.depth)]
        const u = waistAt + (col - (plate.depth - 1) / 2) * plate.step,
          v = middle + ((row + 0.5) / plate.lanes - 0.5) * plate.waist
        return [x, { col, at: at(u, v) }]
      }),
    )
    const half = plate.name / 2 + 9
    const stones = [0, 1].map((side) => [
      ...bodies
        .filter((b) => b.side === side)
        .map((b): Stone & { id: string } => {
          const [x, y] = dot(b)
          return { id: b.node.id, x, y, r: b.r }
        }),
      (({ u, v, a }) => ({ id: '', x: at(u, v)[0], y: at(u, v)[1], r: a + 6 }))(nuclei[side]),
    ])
    const fits = (x: number, y: number) => depth(x, y) > 9
    const threads = c.keep(['threads', s.value, cost?.id].join('|'), () => {
      const xy = (q: Point) => q.map(n).join(' ')
      /** The way of a thread through the list. `up` is true when its goal is above the name. */
      const leave = (x: Copy, side: 0 | 1, up: boolean) => {
        const way = side ? 1 : -1
        const { col, at: p } = slot.get(x)!
        const start: Point = [p[0] + way * (half + 5), p[1]]
        const lead = 'M' + xy(start)
        // Other names can stand in the way. Then the thread goes between them before it opens.
        const more = side ? plate.depth - 1 - col : col
        const end = waistAt + way * ((plate.depth * plate.step) / 2 + 2)
        if (tall) {
          const lane = p[0] + way * Math.min(plate.lane / 2 - 2, half + 9 + 1.7 * more)
          const turn: Point = [lane, p[1] + way * 9]
          const from: Point = [lane, end]
          return { lead: lead + 'Q' + xy([lane, p[1]]) + ' ' + xy(turn) + 'L' + xy(from), from }
        }
        if (!more) return { lead, from: start }
        const gap = p[1] + (up ? -1 : 1) * (plate.lane / 2)
        const near: Point = [start[0] + way * 12, gap],
          from: Point = [end - way * 12, gap]
        const mid = start[0] + way * 7
        return {
          lead: lead + 'C' + [xy([mid, p[1]]), xy([mid, gap]), xy(near)].join(' ') + 'L' + xy(from),
          from,
        }
      }
      const go = (x: Copy, side: 0 | 1, node: Node) => {
        const way = side ? 1 : -1
        const goal = stones[side].find((q) => q.id === node.id)!
        const { lead, from } = leave(x, side, goal.y <= slot.get(x)!.at[1])
        return threadTo(lead, from, tall ? [0, way] : [way, 0], goal, stones[side], fits)
      }
      /** The start of a cable: one line from each name in the list, as wide as its number of links. */
      const roots = ([0, 1] as const).flatMap((side) => {
        const cable = cables[side]
        if (!cable) return []
        const mine = copies
          .filter((x) => x.leaves === (side === 0) && x.ends.length)
          .map((x) => ({ x, links: x.ends.length }))
        const total = sum(cable.branches.map((b) => b.links))
        const left = total - sum(mine.map((m) => m.links))
        if (left > 0) mine.push({ x: unnamed, links: left })
        // The lines keep the order of the list, so that they do not cross.
        if (tall) mine.sort((p, q) => slot.get(p.x)!.at[0] - slot.get(q.x)!.at[0])
        let v = cable.head[1] - (cable.unit * total) / 2
        return mine.map(({ x, links }) => {
          const wide = cable.unit * links
          const [u, lane] = [cable.head[0], v + wide / 2]
          v += wide
          const { lead, from } = leave(x, side, lane <= slot.get(x)!.at[1])
          const [fu, fv] = tall ? [from[1], from[0]] : from
          const mid = (fu + u) / 2
          const curve = [at(mid, fv), at(mid, lane), at(u, lane)]
          return {
            side,
            wide,
            lead,
            curve: 'M' + xy(from) + 'C' + curve.map(xy).join(' '),
            points: bezier(from, curve[0], curve[1], curve[2]),
          }
        })
      })
      return {
        // From the original, one thread for all the links that pass here.
        whole: copies
          .filter((x) => !cables[x.leaves ? 1 : 0])
          .map((x) => ({ x, ...go(x, x.leaves ? 1 : 0, x.node) })),
        // From the copy, one thread for each link that somebody must cut.
        cuts: copies.flatMap((x) => {
          const side = x.leaves ? 0 : 1
          return cables[side] ? [] : x.ends.map((e) => go(x, side, e))
        }),
        copied: cables[1]
          ? []
          : copies.filter((x) => s.common.includes(x.node)).map((x) => go(x, 1, x.node)),
        roots,
      }
    })
    const strand = { fill: 'none', stroke: stain.thread, 'stroke-linecap': 'round' } as const
    c.add(
      threads.whole.map(({ x, d }) =>
        path(d, {
          ...strand,
          'stroke-width': Math.min(12, 1.4 + 1.1 * x.ends.length),
          'stroke-opacity': 0.26,
        }),
      ),
      path(threads.cuts.map((t) => t.d).join(''), { ...strand, 'stroke-width': 1.7 }),
      path(threads.copied.map((t) => t.d).join(''), {
        ...strand,
        'stroke-width': 1.7,
        'stroke-dasharray': '1 5',
      }),
      cables.map(
        (cable, side) =>
          cable &&
          g(
            { fill: 'none', stroke: stain.thread, 'stroke-linejoin': 'round' },
            threads.roots
              .filter((r) => r.side === side)
              .map((r) => [
                path(r.curve, { 'stroke-width': Math.max(0.9, r.wide) }),
                // Between the names, a line has only the room that they leave.
                path(r.lead, { 'stroke-width': clamp(r.wide, 0.9, plate.depth > 1 ? 3.5 : 30) }),
              ]),
            cable.branches.map((b) =>
              path(
                draw(
                  b.line.map(([u, v]) => at(u, v)),
                  false,
                ),
                { 'stroke-width': b.wide },
              ),
            ),
          ),
      ),
    )

    // The nuclei say what each cell is.
    const core = (side: 0 | 1, over: string, title: string, under: string[]) => {
      const { u, v, a } = nuclei[side]
      const [x, y] = at(u, v)
      // The lines get shorter towards the top and the bottom of the circle. In a small one, the
      // least important lines go.
      const chord = (dy: number) => 2 * Math.sqrt(Math.max(0, (a - 3) ** 2 - dy * dy))
      const lines = [over, ...under.filter(Boolean)]
      const plans = [lines, lines.slice(0, -1), lines.slice(0, 1), ['']].flatMap(([over, ...rest]) =>
        range(9).map((i) => {
          const size = Math.max(9.5, clamp(a * 0.2, 9.5, 14) * (1 - i * 0.04))
          const max = Math.min(side ? 20 : 23, size * 1.6)
          const room = { width: a * 1.7, height: a * 0.8, max, min: 9.5, weight: 700, lines: 3 }
          const name = c.text.place(title, room)
          const h = name.height + (rest.length + 1) * size * 1.2 + 5
          const ok = [over, ...rest].every(
            (l, i, all) =>
              c.text.width(l, size) <= chord(i ? h / 2 - (all.length - i - 1) * size * 1.2 : h / 2),
          )
          return { over, size, name, rest, h, ok }
        }),
      )
      const { over: first, size, name, rest, h } = plans.find((x) => x.ok) ?? plans[plans.length - 1]
      const top = y - h / 2
      return [
        // A cable takes the place of the fine lines round the nucleus.
        !cables[side] &&
          path(
            [8, 14]
              .flatMap((far, k) =>
                range(3).map((i) => {
                  const from = i * 2.1 + k * 0.5 + side
                  return (
                    'M' +
                    polar(x, y, a + far, from)
                      .map(n)
                      .join(' ') +
                    'A' +
                    n(a + far) +
                    ' ' +
                    n(a + far) +
                    ' 0 0 1 ' +
                    polar(x, y, a + far, from + 1.45 - k * 0.3)
                      .map(n)
                      .join(' ')
                  )
                }),
              )
              .join(''),
            {
              fill: 'none',
              stroke: stain.coreEdge,
              'stroke-width': 2.4,
              'stroke-linecap': 'round',
              'stroke-opacity': 0.55,
            },
          ),
        circle(x, y, a, { fill: stain.core }),
        first &&
          c.label(x, top + size * 0.9, first, size, { 'text-anchor': 'middle', fill: stain.coreInk }),
        c.block(x, top + size * 1.2 + 1 + name.height / 2, name, {
          'font-weight': 700,
          fill: stain.coreInk,
        }),
        c.lines(x, top + size * 1.2 + name.height + 5 + size * 0.95, rest, size, size * 1.2, {
          'text-anchor': 'middle',
          fill: stain.coreInk,
        }),
      ]
    }
    c.add(
      core(0, 'This stays', 'All the rest', [count(stay.length, 'capability'), money(stay)]),
      core(1, 'This leaves', s.name, [count(s.own.length, 'capability'), money(s.own)]),
    )

    const bunches = [bunch(s, 0), bunch(s, 1)]
    const extra = c.keep(['names', s.value, cost?.id].join('|'), () => {
      const bare = bodies.filter((b) => !b.tag && (b.side || b.tied))
      const links = new Map(s.copies.map((x) => [x.node, x.ends.length]))
      bare.sort((p, q) => (links.get(q.node) ?? 0) - (links.get(p.node) ?? 0) || q.r - p.r)
      const balls = [
        ...bodies.map((b) => ({ x: dot(b)[0], y: dot(b)[1], r: b.r })),
        // A cable makes a ring round its nucleus.
        ...nuclei.map(({ u, v, a }, side) => ({
          x: at(u, v)[0],
          y: at(u, v)[1],
          r: cables[side]?.outer ?? a,
        })),
        ...cables.flatMap((cable) =>
          (cable?.branches ?? []).flatMap((b) =>
            b.line.map(([u, v]) => ({ x: at(u, v)[0], y: at(u, v)[1], r: b.wide / 2 + 1 })),
          ),
        ),
        ...threads.roots.flatMap((q) => q.points.map(([x, y]) => ({ x, y, r: q.wide / 2 + 3 }))),
      ]
      const boxes = [
        ...bodies.flatMap((b) => {
          if (!b.tag?.below) return []
          const w = Math.max(...b.tag.lines.map((l) => c.text.width(l, b.tag!.size, 600)))
          const [x, y] = dot(b)
          return { x: x - w / 2, y: y + b.r + 2, width: w, height: b.tag.lines.length * b.tag.leading + 2 }
        }),
        ...cables.flatMap((cable) =>
          (cable?.branches ?? []).map(({ sign: { u, v, a, b } }) => {
            const [[x, y], [w, h]] = [at(u, v), at(a, b)]
            return { x: x - w, y: y - h, width: 2 * w, height: 2 * h }
          }),
        ),
        // The list, with some room for the threads that leave it.
        (([x, y], [w, h]) => ({ x: x - w / 2, y: y - h / 2, width: w, height: h }))(
          at(waistAt, middle),
          at(plate.depth * plate.step + 24, plate.waist),
        ),
      ]
      return beside(c, bare, (b) => nameOf(b.node, bunches[b.side]), dot, balls, boxes, fits)
    })
    c.add(
      bodies.map((b) => {
        const hue = c.color(b.node)
        const [x, y] = dot(b)
        const calm = !b.side && !b.tied
        const fill = b.hollow ? stain.body : calm ? mix(hue, stain.body, 0.62) : hue
        const rim = c.rim(hue, stain.body)
        const free = extra.get(b)
        const text = free
          ? c.block(...free.at, free, { 'font-weight': 600, ...halo(stain.body, 3) })
          : b.tag &&
            (b.tag.below
              ? c.lines(x, y + b.r + 3 + b.tag.size * 0.86, b.tag.lines, b.tag.size, b.tag.leading, {
                  'text-anchor': 'middle',
                  'font-weight': 600,
                  ...halo(stain.body, 3),
                })
              : c.block(x, y, b.tag, { 'font-weight': 600, fill: b.hollow ? c.ink : c.on(fill) }))
        const shape = circle(x, y, b.r, {
          fill,
          ...(b.hollow
            ? { stroke: c.thin(hue, stain.body), 'stroke-width': 2, 'stroke-dasharray': '5 3.5' }
            : { stroke: rim && calm ? mix(rim, stain.body, 0.5) : rim }),
        })
        return b.hollow
          ? g({ 'data-cap': home(b.node).id }, shape, text)
          : c.cap(
              home(b.node),
              { x: x - b.r, y: y - b.r, width: 2 * b.r, height: 2 * b.r },
              {},
              shape,
              text,
            )
      }),
    )

    // A bead shows which circle a thread belongs to. Without a bead, the thread goes on behind it.
    c.add(
      threads.cuts.map(({ end: [x, y] }) =>
        circle(x, y, 3.1, { fill: stain.thread, stroke: stain.body, 'stroke-width': 1.3 }),
      ),
    )

    // The signs at the ends of a cable: where its links go, and how many.
    c.add(
      cables.map((cable) =>
        cable?.branches.map(({ node, links, sign }) => {
          const [x, y] = at(sign.u, sign.v)
          const [a, b] = tall ? [sign.b, sign.a] : [sign.a, sign.b]
          const size = signSize(c)
          const box = { x: x - a, y: y - b, width: 2 * a, height: 2 * b }
          return c.cap(
            node,
            box,
            { 'data-group': 1 },
            rect(box.x, box.y, box.width, box.height, {
              rx: b,
              fill: stain.thread,
              stroke: stain.body,
              'stroke-width': 1.4,
            }),
            c.label(x, y + size * 0.35, signText(node, links), size, {
              'text-anchor': 'middle',
              'font-weight': 600,
              fill: c.on(stain.thread),
              'xml:space': 'preserve',
            }),
          )
        }),
      ),
    )

    // The pairs in the waist: a full half for the original, an empty one for the copy.
    const arm = Math.min(8.5, (tall ? plate.step : plate.lane) * 0.31)
    c.add(
      copies.map((x) => {
        const [tx, ty] = slot.get(x)!.at
        const wide = c.text.width(x.node.short, plate.size, 600)
        const size = Math.max(9.5, plate.size * Math.min(1, plate.name / wide))
        const line = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }
        const one = (way: number, full: boolean) => [
          path(wing(tx + way * half, ty, way, arm), {
            ...line,
            stroke: c.thin(c.color(x.node), stain.body),
            'stroke-width': 6.2,
          }),
          !full &&
            path(wing(tx + way * half, ty, way, arm), { ...line, stroke: stain.body, 'stroke-width': 2.8 }),
        ]
        return g(
          { 'data-cap': home(x.node).id },
          one(-1, !x.leaves),
          one(1, x.leaves),
          c.label(tx, ty + size * 0.35, c.text.cut(x.node.short, size, plate.name, 600), size, {
            'text-anchor': 'middle',
            'font-weight': 600,
            ...halo(stain.body, 3.4),
          }),
        )
      }),
    )
    if (hidden) {
      const [x, y] = slot.get(unnamed)!.at
      c.add(
        c.label(x, y + plate.size * 0.35, 'and ' + hidden + ' more', plate.size, {
          'text-anchor': 'middle',
          'font-weight': 600,
          fill: c.quiet,
          ...halo(stain.body, 3.4),
        }),
      )
    }
    c.add(words)

    // On a slide, the picture needs the room of the legend, and each part of the cell has its name.
    if (!c.smallest) c.domainLegend()
    const ink = c.quiet
    c.legends.push(
      {
        type: 'art',
        label: 'Original and copy',
        width: 34,
        height: 22,
        marks: [-1, 1].flatMap((way) => [
          path(wing(17 + way * 10, 11.5, way, 5.5), {
            fill: 'none',
            stroke: ink,
            'stroke-width': 5.4,
            'stroke-linecap': 'round',
          }),
          ...(way > 0
            ? [
                path(wing(17 + way * 10, 11.5, way, 5.5), {
                  fill: 'none',
                  stroke: c.ground,
                  'stroke-width': 2.4,
                  'stroke-linecap': 'round',
                }),
              ]
            : []),
        ]),
      },
      {
        type: 'art',
        label: 'Pale: not tied to the part',
        width: 14,
        height: 22,
        marks: [circle(7, 11.5, 6.5, { fill: mix(c.color(c.atlas.domains[0]), stain.body, 0.62) })],
      },
    )
    if (cables.some(Boolean))
      c.legends.push({
        type: 'art',
        label: 'Links to cut in one part of the model',
        width: 40,
        height: 22,
        marks: [
          path('M0 6C8 6 8 11.5 16 11.5', { fill: 'none', stroke: stain.thread, 'stroke-width': 2.6 }),
          rect(14, 3.5, 26, 16, { rx: 8, fill: stain.thread }),
          c.label(27, 15.2, '9', 11, {
            'text-anchor': 'middle',
            'font-weight': 600,
            fill: c.on(stain.thread),
          }),
        ],
      })
    if (real.hidden)
      c.legends.push({ type: 'items', label: 'Each circle is a capability' + level, items: [] })
    if (cost) {
      const open = parts.filter((l) => cost.of(l) === undefined).length
      c.legends.push({
        type: 'items',
        label: 'Area: ' + lower(cost.label) + (open ? '. ' + open + ' without a value are small' : ''),
        items: [],
      })
    }
    const copied = new Map(s.copies.map((x) => [x.node, x]))
    const cut = new Map<Node, number>()
    for (const x of s.copies)
      for (const e of [...x.ends, ...x.ends.map(() => x.node)]) cut.set(e, (cut.get(e) ?? 0) + 1)
    const about = 'If ' + s.name + ' leaves'
    for (const l of c.atlas.leaves) {
      const own = parts.filter((x) => home(x) === l)
      const cuts = sum(own.map((x) => cut.get(x) ?? 0))
      if (real.hidden) {
        // The parts of a visible capability can go to different sides.
        const all = ' of ' + count(own.length, 'part')
        c.note(l, about, own.filter((x) => leaving.has(x)).length + all + ' leave')
        c.note(l, 'Needs a copy', own.filter((x) => copied.has(x)).length + all)
      } else {
        const copy = copied.get(l)
        c.note(l, about, leaving.has(l) ? 'It leaves' : 'It stays')
        if (copy) c.note(l, 'Needs a copy', copy.leaves ? 'For the rest' : 'For ' + s.name)
      }
      if (cuts) c.note(l, 'Links to cut', String(cuts))
    }
    findings(c, s, splits, cost)
    c.description =
      'A cell that divides. The small cell is ' +
      s.name +
      ', which leaves. The large cell is all that stays.'
  },
})

/** One half of a pair in the waist: a curved wing with its point to the outside. */
const wing = (x: number, y: number, way: number, arm: number) => {
  const p = (dx: number, dy: number) => n(x + way * dx) + ' ' + n(y + dy)
  return (
    'M' + p(-5, -arm) + 'Q' + p(3, -arm * 0.75) + ' ' + p(5, 0) + 'Q' + p(3, arm * 0.75) + ' ' + p(-5, arm)
  )
}

/** Other cells on the slide, far out of the light. They are only the background. */
function ghosts(
  r: () => number,
  width: number,
  height: number,
  depth: (x: number, y: number) => number,
  taken: readonly Box[],
) {
  const out: [number, number, number][] = []
  for (let i = 0; i < 160 && out.length < 9; i++) {
    const size = 20 + 46 * r() ** 2
    const x = size + 10 + r() * (width - 2 * size - 20),
      y = size + 4 + r() * (height - 2 * size - 8)
    const box = { x: x - size, y: y - size, width: 2 * size, height: 2 * size }
    if (depth(x, y) > -size - 14 || taken.some((t) => overlap(t, box, 6))) continue
    if (out.every(([a, b, s]) => Math.hypot(a - x, b - y) > s + size + 10)) out.push([x, y, size])
  }
  return out
}

/** A round shape that is not exact. */
const petal = (x: number, y: number, r: number, turn: number) =>
  blob(
    range(14).map((i) => {
      const a = (i / 14) * 2 * Math.PI
      return polar(x, y, r * (1 + 0.07 * Math.sin(2 * a + turn * 1.7) + 0.04 * Math.sin(3 * a + turn)), a)
    }),
  )

function findings(c: Context, s: Split, splits: readonly Split[], cost?: Bound) {
  const many = s.copies.length
  const { level, nameOf, seen } = realOf(c)
  if (!many)
    c.find(s.name + ' can leave now. No other capability needs it, and it needs no other one.', seen(s.own))
  else
    c.find(
      'If ' +
        (s.kind === 'product' ? '' : 'the ' + s.kind + ' ') +
        s.name +
        ' leaves, ' +
        count(many, 'capability') +
        level +
        (many === 1 ? ' needs' : ' need') +
        ' a copy and ' +
        count(s.cuts, 'link') +
        ' must be cut.',
      seen(s.copies.map((x) => x.node)),
    )
  if (s.common.length)
    c.find(
      s.own.length
        ? 'Only ' +
            s.own.length +
            ' of the ' +
            s.part.length +
            ' capabilities' +
            level +
            ' of ' +
            s.name +
            (s.own.length === 1 ? ' works' : ' work') +
            ' for no other ' +
            s.kind +
            '.'
        : s.name + ' has no capability of its own. Another ' + s.kind + ' uses each one.',
      seen(s.own.length ? s.own : s.common),
    )
  // The surprise: the part takes little with it, and leans on much more that stays.
  const lent = s.copies.filter((x) => !x.leaves).map((x) => x.node)
  const total = (nodes: readonly Node[]) => sum(nodes.map((l) => cost?.of(l) ?? 0))
  const open = (nodes: readonly Node[]) => nodes.some((l) => cost?.of(l) === undefined)
  // The part can take more with it when one of its own amounts is not known.
  if (cost?.unit && s.own.length && !open(s.own) && total(lent) > total(s.own))
    c.find(
      s.name +
        ' takes ' +
        cost.text(total(s.own)) +
        ' of ' +
        lower(cost.label) +
        ' with it. It also needs ' +
        count(lent.length, 'capability') +
        (lent.length === 1 ? ' that stays, which takes ' : ' that stay, which take ') +
        (open(lent) ? 'at least ' : '') +
        cost.text(total(lent)) +
        '.',
      seen(lent),
    )
  const ends = Math.max(0, ...s.copies.map((x) => x.ends.length))
  const strong = s.copies.filter((x) => x.ends.length === ends)
  if (ends > 1 && strong.length < 4 && !(s.loose.length && c.findings.length > 2))
    c.find(
      list(strong.map((x) => nameOf(x.node))) +
        (strong.length > 1 ? ' are the strongest ties. ' : ' is the strongest tie. ') +
        ends +
        ' capabilities on the other side need ' +
        (strong.length > 1 ? 'each of them.' : 'it.'),
      seen(strong.flatMap((x) => [x.node, ...x.ends])),
    )
  if (s.loose.length)
    c.find(
      list(s.loose.map((l) => l.short)) +
        (s.loose.length === 1 ? ' supplies' : ' supply') +
        ' only ' +
        s.name +
        '. ' +
        (s.loose.length === 1 ? 'It' : 'They') +
        ' can leave too.',
      seen(s.loose),
    )
  else {
    const same = splits.filter((x) => x.kind === s.kind && x !== s)
    const few = Math.min(...same.map((x) => x.copies.length))
    const easy = same.filter((x) => x.copies.length === few)
    if (easy.length && few < many && c.findings.length < 4)
      c.find(
        list(easy.map((x) => x.name)) +
          (easy.length > 1 ? ` are the easiest ${s.kind}s` : ` is the easiest ${s.kind}`) +
          ' to separate, with ' +
          (few ? count(few, 'copy', 'copies') : 'no copy') +
          (easy.length > 1 && few ? ' each.' : '.'),
        seen(easy.flatMap((x) => (x.own.length ? x.own : x.common))),
      )
  }
}
