import type { Node } from '../model/types.js'
import { mix } from '../scene/color.js'
import { circle, g, line, n, path, rect } from '../scene/node.js'
import type { Attrs, Child, Mark } from '../scene/node.js'
import { clamp, polar, range, rounded } from '../scene/geometry.js'
import type { Box, Point } from '../scene/geometry.js'
import { alive } from './alive.js'
import { halo } from './parts.js'
import { amber, ball, cream, deep, night, papers, tableOf, track, wood } from './pinball-parts.js'
import { boxOf, doors, hits, inside, joined, settle, spare, tokens } from './pinball-table.js'
import type { Bumper, Field, Run, Team } from './pinball-table.js'
import { list } from './view.js'
import type { Context } from './view.js'

/** One name beside a bumper, with the numbers of its steps. */
interface Row {
  node: Node
  numbers: number[]
}
const rowsOf = (run: Run, team: Team): Row[] => {
  const rows = new Map<Node, number[]>()
  for (const v of run.visits)
    if (v.team === team) for (const s of v.stops) rows.set(s.node, [...(rows.get(s.node) ?? []), s.number])
  return [...rows].map(([node, numbers]) => ({ node, numbers }))
}
/** What the lamps of a name say, for example "2–3" and "5" when the journey comes to it again. */
function lampsOf({ numbers }: Row) {
  const runs: [number, number][] = []
  for (const v of numbers) {
    const last = runs.at(-1)
    if (last?.[1] === v - 1) last[1] = v
    else runs.push([v, v])
  }
  const text = runs.map(([a, b]) => (a === b ? String(a) : a + '–' + b))
  return text.length > 4 ? [...text.slice(0, 3), '…'] : text
}
/**
 * The place and the width of each lamp of a name, from the ring to the outside. The numbers go from left
 * to right at both sides of a bumper.
 */
function lampRow(c: Context, row: Row, bulb: number, number: number, side = 1) {
  let end = -bulb
  const texts = lampsOf(row)
  const lamps = (side < 0 ? texts.reverse() : texts).map((text) => {
    const width = text.length < 3 ? 2 * bulb : c.text.width(text, number, 700) + bulb * 0.9
    const from = end + (end > -bulb ? bulb * 0.55 : 0)
    end = from + width
    return { text, from, width }
  })
  return { lamps, end }
}

/** The lit lamps stand on a curve at one side of the bumper, one for each name. */
function arc(ring: number, rows: number, pitch: number) {
  const tall = ((rows - 1) * pitch) / 2
  const radius = Math.max(ring, tall / Math.sin(1.08))
  return {
    /** How far the lamps go round the ring, as an angle. */
    end: Math.min(1.35, Math.asin(Math.min(1, tall / ring)) + pitch / ring / 1.4),
    at: (i: number): Point => {
      const dy = (i - (rows - 1) / 2) * pitch
      return [Math.sqrt(radius * radius - dy * dy) - radius + ring, dy]
    },
  }
}

/** A number on the line of the ball. It is one drop with a point, so its border has no seam. */
function token(c: Context, p: Point, r: number, way: number, text: string, back: boolean) {
  const at = (q: number, a: number) =>
    polar(...p, q, way + a)
      .map(n)
      .join(' ')
  const drop =
    'M' + at(r * 1.8, 0) + 'L' + at(r, 0.98) + 'A' + n(r) + ' ' + n(r) + ' 0 1 1 ' + at(r, -0.98) + 'Z'
  return [
    path(drop, { fill: night, stroke: night, 'stroke-width': r * 0.42, 'stroke-linejoin': 'round' }),
    path(drop, {
      fill: back ? amber : night,
      stroke: amber,
      'stroke-width': r * 0.16,
      'stroke-linejoin': 'round',
    }),
    c.label(p[0], p[1] + r * 0.4, text, r * 1.16, {
      'text-anchor': 'middle',
      'font-weight': 700,
      fill: back ? '#241000' : amber,
    }),
  ]
}

/** All that the parts of one drawing need. */
interface Play {
  c: Context
  f: Field
  run: Run
  bumpers: Bumper[]
  /** The bumper of each visit. */
  order: Bumper[]
  points: Point[]
  /** Where on its bumper each hit is. */
  angles: number[]
  /** The size of the names, the distance between two names, and the radius of a lamp. */
  size: number
  pitch: number
  bulb: number
  /** A small space, where smaller text is necessary. */
  small: boolean
  /** The size of the numbers in the lamps. */
  number: number
  /** One line for each part of the path, or one for each pair of bumpers in a long journey. */
  lines: [Point, Point][]
  /** The capabilities that have their mark. */
  placed: Set<Node>
}

/** The straight line between two bumpers, from edge to edge. */
function between(a: Bumper, b: Bumper, gap: number): [Point, Point] {
  const way = Math.atan2(b.y - a.y, b.x - a.x)
  return [polar(a.x, a.y, a.r + gap, way), polar(b.x, b.y, b.r + gap, way + Math.PI)]
}

/** Set the table: how large each bumper is, where it stands and where the ball hits it. */
function setUp(c: Context, f: Field, run: Run): Play {
  const { k } = f
  const small = c.width < 1000
  // A short journey has room for large names and bumpers.
  const extra = clamp(Math.sqrt(f.width / (980 * k)), 0.95, 1.2)
  const usual = clamp((16.8 - run.steps * 0.15) * k * extra, small ? 8.4 : 11.5, 19)
  const hitsOf = (t: Team) => run.visits.filter((v) => v.team === t).length
  const most = Math.max(...run.teams.map(hitsOf))
  const unit = Math.max(33, Math.min(clamp(84 - run.teams.length * 7, 40, 70), 88 / Math.sqrt(most))) * k
  const text = (size: number) => ({
    size,
    pitch: size * 1.42,
    bulb: size * 0.64,
    number: Math.max(size * 0.8, small ? 7.4 : 9.6),
  })
  const sized = (part: number, { size, pitch, bulb, number }: ReturnType<typeof text>) =>
    run.teams.map((team): Bumper => {
      // The area of a bumper is in proportion to its hits.
      const r = part * unit * Math.sqrt(hitsOf(team))
      const ring = r + 17 * k
      const rows = rowsOf(run, team)
      const { at } = arc(ring, rows.length, pitch)
      const wide = Math.max(
        ...rows.map(
          (q, i) => at(i)[0] + lampRow(c, q, bulb, number).end + 5 + c.text.width(q.node.short, size, 600),
        ),
      )
      const tall = rows.length * pitch
      const inset = tall / 2 > ring ? Math.max(0, ring - at(0)[0] + bulb - 3) : 0
      return { team, r, ring, wide: wide - ring + 8, tall, inset, x: 0, y: 0, side: 1 }
    })
  // The bumpers and the names may fill about half of the space where the ball plays.
  const need = (list: readonly Bumper[]) =>
    list.reduce((v, b) => v + (2 * b.ring + 12 * k + b.wide) * Math.max(2 * b.ring + 12 * k, b.tall), 0)
  const space = (f.right - f.left) * (f.slingTop - f.gateTop)
  // A small table with free space has larger names.
  const larger = small ? [11, 10.4, 9.8, 9.2].filter((v) => v > usual) : []
  const type = text(larger.find((v) => need(sized(1, text(v))) < space * 0.5) ?? usual)
  const start = sized([1, 0.94, 0.88, 0.82].find((q) => need(sized(q, type)) < space * 0.56) ?? 0.76, type)
  const key = [run.item.id, f.width, f.height, ...run.teams.map((t) => t.id)].join('|')
  // The layout can come from an earlier drawing with other colours, so take the teams of this one.
  const bumpers = c
    .keep('bumpers ' + key, () => settle(f, start, run))
    .map((b, i) => ({ ...b, team: start[i].team }))
  const at = (t: Team) => bumpers.find((b) => b.team === t)!
  const order = run.visits.map((v) => at(v.team))
  const { points, angles } = hits(f, order)
  const lines = joined(run)
    ? run.ties.map(({ a, b }) => between(at(a), at(b), 4 * k))
    : points.slice(1, -2).map((p, i): [Point, Point] => [p, points[i + 2]])
  return {
    c,
    f,
    run,
    bumpers,
    order,
    points,
    angles,
    lines,
    ...type,
    small,
    placed: new Set(),
  }
}

const around = (x: number, y: number, r: number): Box => ({
  x: x - r,
  y: y - r,
  width: 2 * r,
  height: 2 * r,
})

/** A capability gets its mark one time. A second lamp for it, at another unit, only points to it. */
function lamp({ c, placed }: Play, node: Node, box: Box, ...marks: Child[]) {
  if (placed.has(node)) return g({ 'data-cap': node.id }, ...marks)
  placed.add(node)
  return c.cap(node, box, {}, ...marks)
}
/** A small dark lamp: the journey does not use this capability in this team. */
function lampOff(p: Play, node: Node, x: number, y: number, r: number, color: string) {
  const mark = circle(x, y, r, { fill: mix(color, wood, 0.6) })
  return p.run.item.nodes.includes(node)
    ? g({ 'data-cap': node.id }, mark)
    : lamp(p, node, around(x, y, r), mark)
}
function teamMark({ c }: Play, t: Team, box: Box, ...marks: Child[]) {
  if (t.node) return c.cap(t.node, box, { 'data-group': 1 }, ...marks)
  return g(t.item ? { 'data-item': c.set('units')!.id + '/' + t.item.id } : {}, ...marks)
}

/** The teams that this journey does not need. Their bumpers stay dark. */
function darkBumpers(p: Play, teams: readonly Team[]) {
  const { c, f, run } = p
  const { k } = f
  const quiet = teams.filter((t) => !run.teams.includes(t)).slice(0, 14)
  const r = 17 * k
  const size = Math.max(p.small ? 9 : 11, 12 * k)
  const names = quiet.map((t) =>
    c.text.place(t.name, { width: 98 * k, height: 40, max: size, min: size, weight: 600, lines: 2 }),
  )
  const { points } = p
  const ends: [Point, Point][] = joined(run)
    ? doors(f, p.order[0], p.order[p.order.length - 1])
    : [
        [points[0], points[1]],
        [points[points.length - 2], points[points.length - 1]],
      ]
  const free = spare(
    f,
    p.bumpers,
    [...p.lines, ...ends],
    names.map((q) => ({ width: Math.max(q.width, 62 * k), height: 60 * k + q.height + 4 })),
  )
  return quiet.map((t, i) => {
    const place = free[i]
    if (!place) return undefined
    const x = place[0],
      y = place[1] - (names[i].height + 4) / 2
    return [
      t.leaves.map((l, j) => {
        const at = polar(x, y, r + 9 * k, (j * 2 * Math.PI) / t.leaves.length - Math.PI / 2)
        return lampOff(p, l, ...at, Math.min(2.6 * k, (Math.PI * r) / t.leaves.length), t.color)
      }),
      teamMark(
        p,
        t,
        around(x, y, r),
        circle(x, y, r + 3 * k, { fill: deep }),
        circle(x, y, r, { fill: mix(t.color, wood, 0.62), 'data-mark': 1 }),
        circle(x, y, r * 0.55, { fill: mix(t.color, wood, 0.72) }),
        c.block(x, y + 32 * k + names[i].height / 2, names[i], {
          'font-weight': 600,
          fill: '#9C9DBE',
          ...halo(wood, 3),
        }),
      ),
    ]
  })
}

/** The ring round a bumper, with a dark lamp for each capability that the journey does not use there. */
function ringOf(p: Play, { x, y, ring, side, team }: Bumper) {
  const rows = rowsOf(p.run, team)
  const { end } = arc(ring, rows.length, p.pitch)
  const off = team.leaves.filter((l) => !rows.some((q) => q.node === l))
  const span = 2 * Math.PI - 2 * end
  const r = Math.min(3.6 * p.f.k, (span * ring) / off.length / 2.6)
  return [
    circle(x, y, ring, { fill: 'none', stroke: mix(team.color, wood, 0.72), 'stroke-width': 1.4 * p.f.k }),
    off.map((l, i) => {
      const a = (side > 0 ? 0 : Math.PI) + end + ((i + 0.5) * span) / off.length
      return lampOff(p, l, ...polar(x, y, ring, a), r, team.color)
    }),
  ]
}

const stroke = (d: string, color: string, width: number, attrs = {}) =>
  path(d, { fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linejoin': 'round', ...attrs })

/** Small sparks run along the way of the ball and show its direction. */
function sparks(d: string, k: number) {
  const far = 64 * k
  return stroke(d, '#FFFFFF', 7 * k, {
    'stroke-linecap': 'round',
    'stroke-dasharray': '0.1 ' + n(far),
    ...alive('run', { time: far / k / 40, by: Math.round(far * 10 + 1) / 10 }),
  })
}

/** The path of the ball: one bright line from the launch lane to the space between the flippers. */
function ballLine({ f, points }: Play) {
  const { k } = f
  const parts = track(f, points)
  return [
    stroke(parts.join(''), cream, 16 * k, { 'stroke-opacity': 0.07 }),
    parts.map((d) => [stroke(d, night, 9.5 * k), stroke(d, cream, 3.8 * k, { 'stroke-linecap': 'round' })]),
    parts.map((d) => sparks(d, k)),
  ]
}

/** The width of a joined line is in proportion to its changes. */
const thick = (p: Play, times: number) =>
  times * Math.min(3.4, 17 / p.run.ties[0].times) * Math.max(p.f.k, 0.6)

/** All changes between two bumpers as one line. The ball comes in and goes out on a thin line. */
function joinedLines(p: Play) {
  const { f, order, run, lines } = p
  const { k } = f
  const first = order[0],
    last = order[order.length - 1]
  const [[gate], [, drain]] = doors(f, first, last)
  const enter = polar(first.x, first.y, first.r + 4 * k, Math.atan2(gate[1] - first.y, gate[0] - first.x))
  const leave = polar(last.x, last.y, last.r + 4 * k, Math.atan2(drain[1] - last.y, drain[0] - last.x))
  const [way] = track(f, [gate, enter])
  const start = way + 'L' + enter.map(n).join(' ')
  const end = rounded([leave, drain, [f.cx, f.y + f.height - 16 * k]], 9 * k)
  const most = run.ties[0].times
  return [
    [start, end].map((d) => [stroke(d, night, 9.5 * k), stroke(d, cream, 3 * k), sparks(d, k)]),
    // The most frequent changes lie on top, so that they stay whole at a crossing.
    [...run.ties]
      .map((t, i) => ({ times: t.times, d: 'M' + lines[i].map((q) => q.map(n).join(' ')).join('L') }))
      .reverse()
      .map(({ times, d }) => [
        stroke(d, night, thick(p, times) + 6 * k),
        stroke(d, mix(cream, wood, 0.5 * (1 - times / most)), thick(p, times)),
      ]),
  ]
}

/** The place of a name that is too long for its bumper: above or below it, where less hides it. */
function outsideAt(p: Play, b: Bumper, name: string, size: number) {
  const wide = p.c.text.width(name, size, 700)
  const gap = b.r + 9 * p.f.k
  const rows = rowsOf(p.run, b.team).length
  const { at } = arc(b.ring, rows, p.pitch)
  const lamps = range(rows).map((i): Point => [b.x + b.side * at(i)[0], b.y + at(i)[1]])
  const places = [0, -b.side * wide * 0.5].flatMap((shift) =>
    [b.y + gap, b.y - gap - size].map((top) => {
      const x = b.x + shift
      const box = { x: x - wide / 2, y: top, width: wide, height: size }
      const meets = (q: Box, pad: number) =>
        q.x < box.x + wide + pad && q.x + q.width > box.x - pad && q.y < top + size && q.y + q.height > top
      // A thick line hides more, and its number is even wider.
      let hidden = shift ? 1 : 0
      p.lines.forEach(([from, to], i) => {
        hidden += inside(from, to, box, 12) * (joined(p.run) ? p.run.ties[i].times : 1)
      })
      for (const l of lamps) if (meets(around(...l, p.bulb), 4)) hidden += 60
      for (const o of p.bumpers)
        if (o !== b && (meets(boxOf(o), 2) || meets(around(o.x, o.y, o.r), 4))) hidden += 90
      return { x, base: top + size * 0.85, hidden }
    }),
  )
  return places.reduce((a, b) => (b.hidden < a.hidden ? b : a))
}

/** The bumper, with its name and three short lines at each hit. */
function capOf(p: Play, b: Bumper) {
  const { c, f, small } = p
  const { k } = f
  const { x, y, r, team } = b
  const bright = c.given(team.color) ? team.color : mix(team.color, '#FFFFFF', 0.12)
  const largest = clamp(r * 0.32, 10, 26)
  const space = { width: r * 1.45, height: r * 1.3, max: largest, weight: 700 }
  // Two lines look better than three, also when they are a little smaller.
  const name =
    c.text.fit(team.name, { ...space, min: Math.max(9.5, largest * 0.8), lines: 2 }) ??
    c.text.place(team.name, { ...space, min: small ? 7.8 : 9.5, lines: 3 })
  const under = small ? 9.6 : 11
  const called = c.text.cut(team.name, under, Math.max(80, 130 * k), 700)
  const free = name.cut ? outsideAt(p, b, called, under) : { x, base: y }
  const round = r * 0.9
  const shine = [polar(x, y, round, 3.4), polar(x, y, round, 4.5)].map((q) => q.map(n).join(' '))
  const flash = joined(p.run) ? [] : p.order.flatMap((o, i) => (o === b ? [p.angles[i]] : []))
  const white = { stroke: '#FFFFFF', 'stroke-linecap': 'round' }
  return [
    circle(x, y, r + 8 * k, { fill: bright, 'fill-opacity': 0.16, ...alive('twinkle', { time: 3 }) }),
    teamMark(
      p,
      team,
      around(x, y, r),
      circle(x, y, r, { fill: deep }),
      circle(x, y, r - 1.5 * k, { fill: bright, stroke: c.rim(bright, deep) }),
      circle(x, y, r * 0.86, { fill: mix(bright, deep, 0.22) }),
      circle(x, y, r * 0.8, { fill: bright, 'data-mark': 1 }),
      path('M' + shine[0] + 'A' + n(round) + ' ' + n(round) + ' 0 0 1 ' + shine[1], {
        fill: 'none',
        ...white,
        'stroke-opacity': 0.55,
        'stroke-width': Math.max(1.5, r * 0.045),
      }),
      name.cut
        ? c.label(free.x, free.base, called, under, {
            'font-weight': 700,
            'text-anchor': 'middle',
            ...halo(wood, 4),
          })
        : c.block(x, y, name, { 'font-weight': 700, fill: c.on(bright) }),
    ),
    flash.map((a) =>
      [-1, 0, 1].map((o) => {
        const turn = a + (o * 9.6 * k) / r
        return line(...polar(x, y, r - k, turn), ...polar(x, y, r - 7 * k, turn), {
          ...white,
          'stroke-width': 2.6 * k,
        })
      }),
    ),
  ]
}

/** The lit lamps of one bumper, with the number of the step and the name. */
function steps(p: Play, b: Bumper) {
  const { c, size, bulb, number } = p
  const { k } = p.f
  const rows = rowsOf(p.run, b.team)
  const { at } = arc(b.ring, rows.length, p.pitch)
  if (b.team.node)
    c.note(b.team.node, 'Times that the work comes here', String(p.order.filter((o) => o === b).length))
  return rows.map((q, i) => {
    if (!p.placed.has(q.node))
      c.note(q.node, q.numbers.length > 1 ? 'Steps' : 'Step', list(q.numbers.map(String), 9))
    const [dx, dy] = at(i)
    const x = b.x + b.side * dx,
      y = b.y + dy
    const { lamps, end } = lampRow(c, q, bulb, number, b.side)
    const long = lamps.length > 1 || lamps[0].width > 2 * bulb
    const pill = (l: (typeof lamps)[number], more: number, attrs: Attrs) =>
      long
        ? rect(
            (b.side > 0 ? x + l.from : x - l.from - l.width) - more,
            y - bulb - more,
            l.width + 2 * more,
            2 * (bulb + more),
            { rx: bulb + more, ...attrs },
          )
        : circle(x, y, bulb + more, attrs)
    return lamp(
      p,
      q.node,
      around(x, y, bulb),
      lamps.map((l) => [
        pill(l, 2.6 * k, { fill: b.team.color, 'fill-opacity': 0.45 }),
        pill(l, 0, {
          fill: mix(b.team.color, '#FFFFFF', 0.62),
          'data-mark': p.placed.has(q.node) ? null : 1,
        }),
        c.label(x + b.side * (l.from + l.width / 2), y + number * 0.35, l.text, number, {
          'text-anchor': 'middle',
          'font-weight': 700,
          fill: night,
        }),
      ]),
      c.label(x + b.side * (end + 6 * k), y + size * 0.34, q.node.short, size, {
        'text-anchor': b.side > 0 ? 'start' : 'end',
        'font-weight': 600,
        ...halo(wood, 4),
      }),
    )
  })
}

/** The changes of hands: the place of each one in the path, or how many there are on a joined line. */
function changes(p: Play) {
  const { c, lines, run } = p
  if (!joined(run)) {
    const r = Math.max(p.small ? 7.6 : 8.6, 12 * p.f.k + 1)
    return tokens(lines, lines.length, p.bumpers, r).map((at, i) => {
      const [a, b] = lines[i]
      return token(c, at, r, Math.atan2(b[1] - a[1], b[0] - a[0]), String(i + 1), run.back[i])
    })
  }
  const many = run.ties.filter((t) => t.times > 1)
  const size = Math.max(p.small ? 9 : 12, 17 * p.f.k)
  const high = size * 1.42
  return tokens(lines, many.length, p.bumpers, high * 0.7).map(([x, y], i) => {
    const text = many[i].times + '×'
    const wide = c.text.width(text, size, 700) + size * 0.75
    return [
      rect(x - wide / 2, y - high / 2, wide, high, {
        rx: high / 2,
        fill: amber,
        stroke: night,
        'stroke-width': 3 * p.f.k,
        'paint-order': 'stroke',
      }),
      c.label(x, y + size * 0.35, text, size, {
        'text-anchor': 'middle',
        'font-weight': 700,
        fill: '#241000',
      }),
    ]
  })
}

/** The table with one journey on it. */
export function playfield(c: Context, f: Field, run: Run, teams: readonly Team[]) {
  const p = setUp(c, f, run)
  const { below, above } = tableOf(c, f)
  const many = (one: string, value: number) => ({ value, word: value === 1 ? one : one + 's' })
  c.add(
    below,
    darkBumpers(p, teams),
    p.bumpers.map((b) => ringOf(p, b)),
    joined(run) ? joinedLines(p) : ballLine(p),
    p.bumpers.map((b) => capOf(p, b)),
    above,
    p.bumpers.map((b) => steps(p, b)),
    changes(p),
    papers(c, f, [many('step', run.steps), many(kindOf(c, run), run.teams.length)]),
    ball(f),
  )
}
export const kindOf = (c: Context, run: Run) => (run.teams[0].node ? c.top : 'unit')
