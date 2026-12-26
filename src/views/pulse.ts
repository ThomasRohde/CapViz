import { allLevels, groupCount, groupWords } from '../model/count.js'
import type { Atlas } from '../model/atlas.js'
import type { Node } from '../model/types.js'
import { circle, n, path, rect } from '../scene/node.js'
import type { Point } from '../scene/geometry.js'
import { standsFor } from './inside.js'
import { halo, lower } from './parts.js'
import { shareLacking } from './unknown.js'
import { count, decimal, defineView, list } from './view.js'

/** A smooth value between two points of a series. */
const between = (v: readonly number[], x: number) => {
  const i = Math.max(0, Math.min(v.length - 1, Math.floor(x)))
  const at = (k: number) => v[Math.max(0, Math.min(v.length - 1, k))]
  const t = x - i
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

export const pulse = defineView({
  id: 'pulse',
  title: 'Pulse',
  question: 'When is each capability busy?',
  family: 'change',
  guide:
    'Each line shows the load on one group. Orange shows a load above the limit. The light columns show the times when no group is above the limit. Use these times for large changes.',
  aspect: 1.6,
  ground: (t) => (t.dark ? '#0A1A22' : '#0E2430'),
  limit: 48,
  counts: 'groups',
  channels: [
    {
      key: 'load',
      label: 'Load',
      kind: 'measure',
      roles: ['load'],
      types: ['series'],
      any: 'unknown',
      hint: 'Add a list of numbers to each group or capability, such as the load for each week. Give the measure a limit.',
    },
  ],
  draw(c) {
    const m = c.measure('load').measure
    const loads = (atlas: Atlas) =>
      atlas.groups.flatMap((group) => {
        const v = atlas.value(m, group)
        return Array.isArray(v) && v.length > 1 ? [{ group, v: v as number[] }] : []
      })
    const data = loads(c.atlas)
    // The mean of a domain hides a busy group in it. The times come from the groups themselves.
    const full = allLevels(c.atlas)
    const all = full === c.atlas ? data : loads(full)
    const inside = all.length > data.length ? all : data
    const deep = inside === all ? full : c.atlas
    // A group without a load is not a quiet one. Nobody knows when it is busy.
    const none = full.leaves.filter((l) => !Array.isArray(full.value(m, l)))
    const sure = none.length ? ' with a value' : ''
    const empty = c.atlas.groups.filter((group) => !data.some((r) => r.group === group))
    const many = data.length > 48
    const rows = many ? data.slice(0, 48) : data
    const steps = Math.max(2, ...rows.map((r) => r.v.length))
    const values = rows.flatMap((r) => r.v)
    const limit = m.limit ?? Infinity
    const low = Math.min(...values),
      high = Math.max(...values, Number.isFinite(limit) ? limit * 1.05 : -Infinity)
    const names = Math.min(
      190,
      c.width * 0.2,
      20 + Math.max(...rows.map((r) => c.text.width(r.group.short, 14, 600))),
    )
    const x0 = names,
      x1 = c.width
    const labels = m.labels ?? []
    // With a name for each time, the values stand below the names. If not, the line goes from side to side.
    const half = labels.length === steps ? 0.5 : 0
    const X = (i: number) => x0 + ((i + half) / (steps - 1 + 2 * half)) * (x1 - x0)
    const head = 28,
      foot = 24
    const tall = c.height - head - foot
    // The mean of a domain is one of many quiet lines. They must stay near to their names.
    const rise = inside === data ? 3.1 : 1.7
    const dots = inside === data ? 0 : 10
    const pitchOf = (into: number) => (tall - dots) / (rows.length + rise - 0.5 - into)
    // The highest value of the first line goes into the head. With few lines, that is only 20 pixels, so nothing is cut.
    const into = Math.min(0.7, 20 / pitchOf(0.7))
    const pitch = pitchOf(into)
    const top = head + dots + pitch * (rise - into)
    const amp = (pitch * rise) / (high - low || 1)
    const size = Math.max(8.5, Math.min(14.5, pitch * 0.56))
    labels.forEach((s, i) => {
      const x = x0 + ((i + 0.5) / labels.length) * (x1 - x0)
      if (c.text.width(s, 14.5, 600) < (x1 - x0) / labels.length + 4 || i % 2 === 0)
        c.add(c.label(x, 14, s, 14.5, { 'text-anchor': 'middle', 'font-weight': 600, fill: '#D6E4E9' }))
    })
    const over = Array.from({ length: steps }, (_, i) => inside.filter((r) => (r.v[i] ?? 0) > limit))
    /** At a higher level, the number of groups inside that are above the limit, for each time. */
    const busy = (group: Node) =>
      inside === data
        ? []
        : over.map((r) => r.filter((q) => c.atlas.visible(q.group.id)?.group === group).length)
    const night = c.ground
    const ridges = rows.map(({ group, v }, i) => {
      const base = top + i * pitch
      const y = (value: number) => base - (value - low) * amp
      const fine: Point[] = []
      const part = Math.max(1, Math.round(240 / steps))
      for (let k = 0; k <= (v.length - 1) * part; k++) fine.push([k / part, between(v, k / part)])
      const curve = fine.map(([k, z]) => n(X(k)) + ' ' + n(y(z))).join('L')
      const end = n(X(v.length - 1))
      let hot = '',
        run: Point[] = []
      const close = () => {
        if (run.length > 1)
          hot +=
            'M' +
            n(X(run[0][0])) +
            ' ' +
            n(y(limit)) +
            'L' +
            run.map(([k, z]) => n(X(k)) + ' ' + n(y(z))).join('L') +
            'L' +
            n(X(run[run.length - 1][0])) +
            ' ' +
            n(y(limit)) +
            'Z'
        run = []
      }
      for (const p of fine)
        if (p[1] > limit) run.push(p)
        else close()
      close()
      return c.cap(
        standsFor(group),
        { x: 0, y: base - pitch, width: c.width, height: pitch },
        { 'data-group': 1 },
        path('M' + n(x0) + ' ' + n(base + 4) + 'L' + curve + 'L' + end + ' ' + n(base + 4) + 'Z', {
          fill: night,
          'fill-opacity': 0.94,
          'data-mark': 1,
        }),
        hot && path(hot, { fill: '#FF8552' }),
        path('M' + curve, { fill: 'none', stroke: '#FFFFFF', 'stroke-width': 1.6 }),
        busy(group).map(
          (k, j) => k > 0 && circle(X(j), y(v[j] ?? low), 2.5 + 1.6 * k, { fill: '#FF8552' }),
        ),
        c.label(x0 - 12, base - pitch * 0.3, c.text.cut(group.short, size, names - 14, 600), size, {
          'text-anchor': 'end',
          'font-weight': hot ? 600 : 500,
          fill: hot ? '#FFFFFF' : '#B9CDD5',
        }),
      )
    })
    c.add(ridges)
    // The longest times without an overload.
    const runs: Point[] = []
    if (Number.isFinite(limit)) {
      let from = -1
      for (let i = 0; i <= steps; i++) {
        const calm = i < steps && !over[i].length && !over[i - 1]?.length && !over[i + 1]?.length
        if (calm && from < 0) from = i
        if (!calm && from >= 0) {
          runs.push([from, i - 1])
          from = -1
        }
      }
    }
    const quiet = runs.sort((a, b) => b[1] - b[0] - (a[1] - a[0])).slice(0, 3)
    const name =
      steps === 52 || steps === 53
        ? 'week'
        : steps === 12
          ? 'month'
          : steps === 4
            ? 'quarter'
            : steps === 24
              ? 'hour'
              : 'step'
    // The model can have a name for each time, such as Jan.
    const named = labels.length === steps && new Set(labels).size === steps
    const span = ([a, b]: Point) =>
      named
        ? labels[a] + (a === b ? '' : ' to ' + labels[b])
        : a === b
          ? name[0].toUpperCase() + name.slice(1) + ' ' + (a + 1)
          : name[0].toUpperCase() + name.slice(1) + 's ' + (a + 1) + ' to ' + (b + 1)
    let right = -Infinity
    for (const q of [...quiet].sort((a, b) => a[0] - b[0])) {
      const xa = X(Math.max(0, q[0] - 0.5)),
        xb = X(Math.min(steps - 1, q[1] + 0.5))
      const mid = (xa + xb) / 2,
        w = c.text.width(span(q), 14, 600)
      c.add(
        rect(xa, head - 4, xb - xa, c.height - head - foot + 6, {
          fill: '#9FD3E6',
          'fill-opacity': 0.17,
          'pointer-events': 'none',
        }),
      )
      if (mid - w / 2 > right + 6) {
        c.add(
          c.label(Math.min(mid, c.width - w / 2), c.height - 6, span(q), 14, {
            'text-anchor': 'middle',
            'font-weight': 600,
            fill: '#CFE8F1',
            ...halo(night, 3),
          }),
        )
        right = mid + w / 2
      }
    }
    c.legends.push({
      type: 'items',
      items: [
        ...(Number.isFinite(limit)
          ? [
              inside === data
                ? { label: 'Above ' + limit + (m.unit ? ' ' + m.unit : ''), color: '#FF8552' }
                : { label: 'Groups inside above the limit', color: '#FF8552', shape: 'dot' as const },
              ...(quiet.length ? [{ label: `No group${sure} is above the limit`, color: '#2F4F5D' }] : []),
            ]
          : []),
        { label: m.label, color: '#FFFFFF', shape: 'line' as const },
        ...(empty.length
          ? [
              {
                label: 'No value: ' + list(empty.map((q) => q.short)),
                color: c.quiet,
                shape: 'dash' as const,
              },
            ]
          : []),
      ],
    })
    // Without a quiet time, the numbers below the lines show the least busy one.
    const calm = over.map((r, i) => ({ i, k: r.length })).sort((a, b) => a.k - b.k)
    const [least] = calm
    if (inside !== data && !quiet.length && Number.isFinite(limit) && (x1 - x0) / steps > 26) {
      c.add(
        c.label(x0 - 12, c.height - 6, 'In total', 13, {
          'text-anchor': 'end',
          'font-weight': 600,
          fill: '#FF9C73',
        }),
        over.map((r, i) =>
          c.label(X(i), c.height - 6, String(r.length), 14, {
            'text-anchor': 'middle',
            'font-weight': 600,
            fill: r.length === least.k ? '#FFFFFF' : '#FF9C73',
          }),
        ),
      )
    }
    const free = quiet.length === 1 && quiet[0][1] - quiet[0][0] === steps - 1
    const timeOf = (q: { i: number }) => (named ? labels[q.i] : name + ' ' + (q.i + 1))
    if (!free && !quiet.length && Number.isFinite(limit)) {
      const same = calm.filter((q) => q.k === least.k)
      // A time without a group above the limit is not a good one when the time before or after it is busy.
      const edge = !least.k && list(same.map(timeOf))
      if (edge)
        c.find(
          `No ${name} is good for a large change. In ${edge}, no group is above the limit, but one is just before or after.`,
        )
      else
        c.find(
          `No ${name} is good for a large change. ` +
            (same.length > 1 ? `The best are ${list(same.map(timeOf))}` : `The best is ${timeOf(least)}`) +
            `, with ${groupCount(deep, least.k)} above the limit.`,
        )
    }
    if (quiet.length && !free) {
      // With more times of the same length than the picture shows, these are not the only best ones.
      const last = quiet[quiet.length - 1]
      const more = runs.filter((q) => q[1] - q[0] === last[1] - last[0]).some((q) => !quiet.includes(q))
      c.find(
        `${more ? 'Good' : 'The best'} times for a large change: ${list(quiet.map((q) => (named ? span(q) : span(q).toLowerCase())))}.`,
      )
    }
    const [peak] = over.map((r, i) => ({ i, r })).sort((a, b) => b.r.length - a.r.length)
    if (peak?.r.length) {
      const same = over.map((r, i) => ({ i, r })).filter((q) => q.r.length === peak.r.length)
      const above = [...new Set(same.flatMap((q) => q.r.map((r) => r.group)))]
      const all = above.length === peak.r.length
      c.find(
        (same.length > 1 ? 'The busiest times are ' : 'The busiest time is ') +
          list(same.map(timeOf)) +
          (same.length > 1 && !all ? '. In each, ' : '. ') +
          groupCount(deep, peak.r.length) +
          (peak.r.length === 1 ? ' is' : ' are') +
          ' above the limit' +
          (all ? ': ' + list(above.map((q) => q.short)) : '') +
          '.',
        above,
      )
    } else if (Number.isFinite(limit))
      c.find(`No ${groupWords(deep)[0]}${sure} is above the limit, at any time.`)
    else {
      const top = rows
        .map((r) => ({ g: r.group as Node, v: Math.max(...r.v) }))
        .sort((a, b) => b.v - a.v)[0]
      c.find('The highest ' + lower(m.label) + ' is ' + decimal(top.v) + ', in ' + top.g.name + '.', [
        top.g,
      ])
    }
    // Many groups can be above the limit for the same number of times. Then the one with the highest load is first.
    const often = inside
      .map((r) => ({
        g: r.group as Node,
        k: r.v.filter((v) => v > limit).length,
        v: Math.max(...r.v),
      }))
      .sort((a, b) => b.k - a.k || b.v - a.v)
    const [worst] = often
    if (worst?.k) {
      const same = often.filter((r) => r.k === worst.k)
      const top = same.filter((r) => r.v === worst.v)
      const times = ' above the limit in ' + worst.k + ' of ' + steps + ' ' + name + 's'
      c.find(
        same.length === 1
          ? worst.g.name + ' is' + times + '.'
          : groupCount(deep, same.length) +
              ' are' +
              times +
              '.' +
              (top.length === 1 ? ` The highest ${lower(m.label)} of these is in ${worst.g.name}.` : ''),
        same.map((r) => r.g),
      )
    }
    if (none.length)
      c.find(
        shareLacking(
          full,
          none.length,
          lower(m.label),
          `, so nobody knows when ${none.length === 1 ? 'it is' : 'they are'} busy`,
        ),
      )
    c.description = 'Ridge lines of ' + lower(m.label) + ' for ' + groupCount(c.atlas, rows.length) + '.'
  },
})
