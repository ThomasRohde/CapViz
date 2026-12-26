import { levelEnd } from '../model/count.js'
import type { Item, Node, Step } from '../model/types.js'
import { clamp } from '../scene/geometry.js'
import { h, line, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { halo } from './parts.js'
import { count, defineView, list } from './view.js'
import type { Data } from './view.js'

const hasTimes = (i: Item) => i.steps.filter((s) => s.start !== undefined && s.end !== undefined).length > 1
const timed = (data: Data): Item[] => data.set('journeys')?.items.filter(hasTimes) ?? []

export const score = defineView({
  id: 'score',
  title: 'Score',
  question: 'Who plays, and when, in one journey?',
  family: 'change',
  guide:
    'This is a music score. Each staff is a domain. Each note is a capability at work. A short thick bar is a rest. A yellow column is a chord, where many domains must play together.',
  aspect: 1.55,
  least: 560,
  limit: 80,
  // The notes of the longest journey.
  counts: (data) => Math.max(0, ...timed(data).map((i) => i.steps.length)),
  channels: [
    {
      key: 'journeys',
      label: 'Journey with times',
      kind: 'set',
      roles: ['journeys', 'programmes'],
      any: true,
      accept: (set) => set.items.some(hasTimes),
      hint: 'Add a journey, and give each step a start and an end.',
    },
  ],
  params: (data) => {
    const items = timed(data)
    return items.length
      ? [
          {
            key: 'journey',
            label: 'Journey',
            type: 'choice',
            options: items.map((i) => ({ value: i.id, label: i.name })),
            default: items[0].id,
          },
        ]
      : []
  },
  draw(c) {
    const items = timed(c)
    const item = items.find((i) => i.id === c.param('journey')) ?? items[0]
    if (!item) {
      c.add(
        c.label(c.width / 2, c.height / 2, 'No journey has times. Give each step a start and an end.', 18, {
          'text-anchor': 'middle',
        }),
      )
      return
    }
    const notes = item.steps.filter(
      (s): s is Step & { start: number; end: number } =>
        s.start !== undefined && s.end !== undefined && s.end >= s.start,
    )
    const stages = (item.data.stages as { name: string; start: number; end: number }[] | undefined) ?? []
    const mood = (item.data.mood as [number, number][] | undefined) ?? []
    const unit = typeof item.data.unit === 'string' ? item.data.unit : 'step'
    const t0 = Math.min(...notes.map((s) => s.start), ...stages.map((s) => s.start)),
      t1 = Math.max(...notes.map((s) => s.end), ...stages.map((s) => s.end))
    const domains = c.atlas.domains.filter((d) => notes.some((s) => s.node.domain === d))
    const side = Math.min(154, c.width * 0.13)
    const x0 = side,
      x1 = c.width
    let start = x0
    const X = (t: number) => start + ((t - t0) / (t1 - t0 || 1)) * (x1 - start - 8)
    const head = stages.length ? 26 : 8
    const moodH = mood.length > 1 ? Math.min(58, c.height * 0.08) : 0
    const chordH = 24
    const y0 = head + moodH + chordH + 24
    // A journey with few domains has large staves, so that the music fills the sheet.
    const full = (c.height - y0 + 26) / domains.length
    const pitch =
      full > 150 ? Math.min(260, (c.height - y0 - 10) / (domains.length - 0.35)) : Math.min(110, full)
    const sp = full > 150 ? Math.min(22, pitch * 0.09) : Math.min(10.5, pitch * 0.118)
    // The head of a large note needs room after the first bar.
    if (full > 150) start += sp * 0.6
    const yEnd = y0 + (domains.length - 1) * pitch + 4 * sp
    // Times when many domains play at the same time.
    const need = Math.max(3, Math.round(domains.length * 0.62))
    const marks: number[] = [...new Set(notes.flatMap((s) => [s.start, s.end]))].sort((a, b) => a - b)
    const chords: { a: number; b: number; domains: Set<Node> }[] = []
    for (let i = 0; i < marks.length - 1; i++) {
      const mid = (marks[i] + marks[i + 1]) / 2
      const on = new Set(notes.filter((s) => s.start <= mid && mid < s.end).map((s) => s.node.domain))
      if (on.size < need) continue
      const last = chords[chords.length - 1]
      if (last && last.b === marks[i]) {
        last.b = marks[i + 1]
        if (on.size > last.domains.size) last.domains = on
      } else chords.push({ a: marks[i], b: marks[i + 1], domains: on })
    }
    const wide = chords.filter((q) => q.b - q.a > (t1 - t0) * 0.03)
    const gold = c.theme.dark ? '#4A3D14' : '#FFE7A8'
    c.add(
      wide.map((q) =>
        rect(X(q.a), head + moodH + 2, X(q.b) - X(q.a), yEnd - head - moodH + 14, { fill: gold }),
      ),
      wide.map((q, i) => {
        const x = (X(q.a) + X(q.b)) / 2
        const near = Math.min(
          ...[wide[i - 1], wide[i + 1]].filter(Boolean).map((o) => Math.abs((X(o.a) + X(o.b)) / 2 - x)),
        )
        const all = count(q.domains.size, c.top)
        const text = c.text.width(all, 13.5, 700) + 6 < near ? all : String(q.domains.size)
        return c.label(x, head + moodH + 18, text, 13.5, {
          'text-anchor': 'middle',
          'font-weight': 700,
          ...halo(gold, 3),
        })
      }),
    )
    const bar = { stroke: c.ink, 'stroke-width': 1.2 }
    for (const s of stages) {
      const w = X(s.end) - X(s.start)
      const name = c.text.place(s.name, {
        width: Math.max(40, w - 4),
        height: 18,
        max: 15,
        min: 9.5,
        weight: 700,
        lines: 1,
      })
      c.add(
        line(X(s.start), head - 2, X(s.start), yEnd, bar),
        c.label((X(s.start) + X(s.end)) / 2, 14, name.lines[0], name.size, {
          'text-anchor': 'middle',
          'font-weight': 700,
        }),
      )
    }
    c.add(
      line(x1 - 8, head - 2, x1 - 8, yEnd, { stroke: c.ink, 'stroke-width': 1.4 }),
      line(x1 - 2, head - 2, x1 - 2, yEnd, { stroke: c.ink, 'stroke-width': 4 }),
      line(x0 - 8, y0, x0 - 8, yEnd, { stroke: c.ink, 'stroke-width': 5 }),
    )
    if (moodH) {
      const values = mood.map((q) => q[1])
      const lo = Math.min(...values),
        hi = Math.max(...values)
      const Y = (v: number) => head + moodH - 8 - ((v - lo) / (hi - lo || 1)) * (moodH - 18)
      let d = 'M' + X(mood[0][0]).toFixed(1) + ' ' + Y(mood[0][1]).toFixed(1)
      for (let i = 1; i < mood.length; i++) {
        const m = (X(mood[i - 1][0]) + X(mood[i][0])) / 2
        d +=
          'C' +
          [m, Y(mood[i - 1][1]), m, Y(mood[i][1]), X(mood[i][0]), Y(mood[i][1])]
            .map((v) => v.toFixed(1))
            .join(' ')
      }
      c.add(
        path(d, { fill: 'none', stroke: c.theme.alert, 'stroke-width': 3, 'stroke-linecap': 'round' }),
        c.label(0, head + moodH / 2 + 5, 'Mood', 15, { 'font-weight': 700, fill: c.theme.alert }),
      )
    }
    const names: Mark[] = []
    domains.forEach((d, i) => {
      const y = y0 + i * pitch
      const hue = c.color(d)
      const name = c.text.place(d.short, {
        width: side - 24,
        height: pitch * 0.7,
        max: full > 150 ? 19 : 16,
        min: 10,
        weight: 700,
        lines: 3,
      })
      c.add(
        c.cap(
          d,
          { x: 0, y: y - 10, width: c.width, height: 4 * sp + 20 },
          { 'data-group': 1 },
          c.block(0, y + 2 * sp, name, { 'text-anchor': 'start', 'font-weight': 700 }),
        ),
        Array.from({ length: 5 }, (_, k) =>
          line(x0 - 8, y + k * sp, x1, y + k * sp, { stroke: c.tint(c.quiet, 0.35) }),
        ),
      )
      const mine = notes.filter((s) => s.node.domain === d).sort((a, b) => a.start - b.start)
      const cells = stages.length ? stages : [{ name: '', start: t0, end: t1 }]
      const tiny = (t1 - t0) * 1e-3
      for (const s of cells)
        if (!mine.some((q) => q.start < s.end - tiny && q.end > s.start + tiny))
          c.add(rect((X(s.start) + X(s.end)) / 2 - 9, y + sp, 18, sp * 0.62, { fill: c.ink }))
      // A note goes on the line of its group, or on the nearest free line.
      const groups = [...new Set(mine.map((s) => s.node.group))]
      const lanes = [0, 1, 2, 3, 4].map(() => -Infinity)
      const size = clamp(sp * 1.42, 8.2, full > 150 ? 17 : 13)
      const placed = mine.map((s) => {
        const xa = X(s.start),
          w = Math.max(18, X(s.end) - xa - 3)
        const tw = c.text.width(s.node.short, size, 600)
        const best = Math.round(
          groups.length > 1 ? (groups.indexOf(s.node.group) * 4) / (groups.length - 1) : 2,
        )
        const order = [0, 1, 2, 3, 4].sort((a, b) => Math.abs(a - best) - Math.abs(b - best))
        // At the end of the sheet, the name stands before its note, if a line has room there.
        const late = xa + 12 + sp + tw > c.width
        const from = late ? xa - 6 - tw : xa
        const free = (k: number, gap: number) =>
          lanes[k] <= from + gap &&
          (k === 0 || lanes[k - 1] <= xa + gap) &&
          (k === 4 || lanes[k + 1] <= xa + gap)
        const first = [0, 1, 2, 3, 4].reduce((a, b) => (lanes[b] < lanes[a] - 1 ? b : a))
        const lane = order.find((k) => free(k, 1)) ?? order.find((k) => lanes[k] <= from + 1) ?? first
        const before = late && lanes[lane] <= from + 1
        lanes[lane] = Math.max(xa + w, before ? 0 : xa + 20 + tw)
        return { s, xa, w, tw, lane, before }
      })
      placed.forEach(({ s, xa, w, tw, lane, before }, i) => {
        const ny = y + lane * sp
        const dark = c.theme.dark ? hue : c.shade(hue, 0.25)
        c.add(
          c.cap(
            s.node,
            { x: xa, y: ny - sp * 0.8, width: w, height: sp * 1.6 },
            {},
            rect(xa + 6, ny - sp * 0.84, w - 6, sp * 1.68, {
              rx: 3,
              fill: c.tint(hue, 0.72),
              'data-mark': 1,
            }),
            h('ellipse', {
              cx: xa + 8,
              cy: ny,
              rx: sp * 0.93,
              ry: sp * 0.71,
              transform: 'rotate(-20 ' + (xa + 8).toFixed(1) + ' ' + ny.toFixed(1) + ')',
              fill: dark,
            }),
            line(xa + 8 + sp * 0.82, ny - 2, xa + 8 + sp * 0.82, ny - sp * 2.8, {
              stroke: dark,
              'stroke-width': 1.8,
            }),
          ),
        )
        // All names stand on top of all notes. A name ends where the next note on its line begins.
        const next = placed.slice(i + 1).find((q) => q.lane === lane)
        const room = before ? tw : (next?.xa ?? c.width) - xa - 12 - sp
        const name = c.text.cut(s.node.short, size, room, 600)
        if (name.length < 4 && name !== s.node.short) return
        names.push(
          c.cap(
            s.node,
            { x: xa, y: ny - sp * 0.8, width: w, height: sp * 1.6 },
            {},
            c.label(before ? xa - 4 : xa + 12 + sp, ny + size * 0.34, name, size, {
              'text-anchor': before ? 'end' : null,
              'font-weight': 600,
              ...(tw + 24 < w ? halo(c.tint(hue, 0.72), 2.4) : halo(c.ground, 3)),
            }),
          ),
        )
      })
    })
    c.add(names)
    c.legends.push({
      type: 'items',
      items: [
        { label: 'Chord: ' + need + ' ' + c.top + 's or more at the same time', color: gold },
        { label: 'Rest', color: c.ink },
      ],
    })
    const top = [...wide].sort((a, b) => b.domains.size - a.domains.size)[0]
    const stageAt = (t: number) => stages.find((s) => s.start <= t && t < s.end)
    if (top) {
      const at = stageAt((top.a + top.b) / 2)
      const equal = wide.filter((x) => x.domains.size === top.domains.size).length > 1
      c.find(
        (equal ? 'One of the hardest moments is ' : 'The hardest moment is ') +
          (at ? '"' + at.name + '"' : unit + ' ' + Math.round(top.a + 1)) +
          '. ' +
          (top.domains.size === c.atlas.domains.length
            ? 'All ' + top.domains.size
            : top.domains.size + ' of ' + c.atlas.domains.length) +
          ' ' +
          c.top +
          's must play together.',
        [...top.domains],
      )
    }
    const plays = domains.map((d) => ({ d, n: notes.filter((s) => s.node.domain === d).length }))
    const most = Math.max(...plays.map((x) => x.n))
    // With four or more that play the same number of notes, nobody plays most.
    const busy = plays.filter((x) => x.n === most)
    c.find(
      item.name +
        ' has ' +
        count(notes.length, 'note') +
        ' in ' +
        count(Math.round(t1 - t0), unit) +
        '.' +
        (busy.length > 3
          ? ''
          : ' ' +
            list(busy.map((x) => x.d.name)) +
            (busy.length > 1 ? ' play most, with ' + most + ' each.' : ' plays most, with ' + most + '.')),
      busy.length > 3 ? [] : busy.map((x) => x.d),
    )
    // A step without a time has no note, but its domain is in the journey.
    const open = item.steps.filter((s) => !notes.some((x) => x === s))
    if (open.length)
      c.find(
        count(open.length, 'step') +
          (open.length === 1
            ? ' has no time, so it has no note: '
            : ' have no time, so they have no note: ') +
          list([...new Set(open.map((s) => s.node.short))], 3) +
          '.',
        [...new Set(open.map((s) => s.node))],
      )
    const silent = c.atlas.domains.filter(
      (d) => !domains.includes(d) && !open.some((s) => s.node.domain === d),
    )
    if (silent.length)
      c.find(
        list(silent.map((d) => d.name)) + (silent.length === 1 ? ' does not play.' : ' do not play.'),
        silent,
      )
    c.description =
      'A music score of ' +
      item.name +
      '. Each note is a capability' +
      levelEnd(c.atlas) +
      '. ' +
      count(domains.length, c.top + ' plays', c.top + 's play') +
      ' over ' +
      count(Math.round(t1 - t0), unit) +
      '.'
  },
})
