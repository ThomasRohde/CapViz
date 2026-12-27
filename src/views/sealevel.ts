import { levelEnd } from '../model/count.js'
import { circle, path } from '../scene/node.js'
import { area, centroid, clamp } from '../scene/geometry.js'
import { ramp } from '../scene/color.js'
import { outlines } from '../scene/contour.js'
import { divideLand } from './land.js'
import { insideOf } from './inside.js'
import { halo, lower } from './parts.js'
import { insideLacking, lacking, leaders, shareKnown } from './unknown.js'
import type { Node } from '../model/types.js'
import { decimal, defineView, list } from './view.js'
import type { Context } from './view.js'

const sea = ['#0A3142', '#0C3B4F', '#0F465D', '#13526B', '#185F7A', '#1F6D89', '#2A7D99', '#3A8FAA']
const land = [
  '#F3DE9B',
  '#D8DB8C',
  '#B4CF7F',
  '#8FBE72',
  '#6FAC68',
  '#579A62',
  '#4C8C62',
  '#7FA690',
  '#B9CEC2',
  '#F2F7F5',
]

export const sealevel = defineView({
  id: 'sealevel',
  title: 'Sea level',
  question: 'What still sets us apart when the market catches up?',
  family: 'strategy',
  least: 500,
  guide:
    'Height shows our lead. The sea is what all others can do. Raise the sea. The islands that stay above the water still make a difference. Islands that are close together are from the same group.',
  ground: () => sea[0],
  limit: 130,
  channels: [
    {
      key: 'value',
      label: 'Height',
      kind: 'measure',
      roles: ['advantage', 'maturity'],
      any: 'unknown',
      hint: 'Add your lead over the market for each capability.',
    },
  ],
  params: (data) => {
    const m = data.measure('value')
    const span = m.high - m.low
    const step = span / 50
    const values = data.atlas.leaves
      .map((l) => m.of(l))
      .filter((v): v is number => v !== undefined)
      .sort((a, b) => a - b)
    const middle = values[Math.floor(values.length * 0.6)] ?? m.low
    return [
      {
        key: 'level',
        label: 'Level of the market',
        type: 'range',
        min: m.low,
        max: m.high,
        step: Number(step.toPrecision(3)),
        default: Number((m.low + Math.round((middle - m.low) / step) * step).toPrecision(4)),
        unit: m.unit,
      },
    ]
  },
  draw(c) {
    const m = c.measure('value')
    const { leaves } = c.atlas
    const level = c.range('level')
    const bands = 16
    const step = (m.high - m.low) / bands
    const margin = 40
    const { at, field, nx, ny, grid } = c.keep('islands' + m.id, () => {
      const pad = 26
      const box: [number, number][] = [
        [pad, 6],
        [c.width - pad, 6],
        [c.width - pad, c.height - 26],
        [pad, c.height - 26],
      ]
      const cells = divideLand(c, box, () => 1, 'isle3')
      const at = leaves.map((l) => centroid(cells.get(l.id)!))
      const cell = Math.sqrt((c.width * c.height) / leaves.length)
      const grid = clamp(cell / 13, 4, 12)
      const nx = Math.ceil((c.width + 2 * margin) / grid),
        ny = Math.ceil((c.height + 2 * margin) / grid)
      const field = new Float64Array(nx * ny)
      const near = 2 * (cell * 0.265) ** 2,
        far = 2 * (cell * 0.405) ** 2
      const reach = cell * 2.6
      const goal = leaves.map((l) => m.part(l) ?? 0)
      // A place without a value is not at the ground of the sea. It has no height, so it does not pull the others.
      const has = leaves.map((l) => (m.of(l) === undefined ? 0 : 1))
      const shape = (k: number, x: number, y: number) => {
        const dx = x - at[k][0],
          dy = (y - at[k][1]) * 1.15
        const t = Math.atan2(dy, dx)
        return (dx * dx + dy * dy) * (1 + 0.16 * Math.sin(3 * t + k) + 0.09 * Math.sin(5 * t + k * 2.3))
      }
      // Neighbours pull a peak down. Correct that, so that each peak has its true height.
      const parts = [...goal]
      const pull = at.map(([x, y]) => leaves.map((_, k) => has[k] * Math.exp(-shape(k, x, y) / near)))
      for (let t = 0; t < 5; t++) {
        const now = pull.map(
          (w) => w.reduce((a, v, k) => a + v * parts[k], 0) / w.reduce((a, v) => a + v, 0),
        )
        now.forEach((v, k) => (parts[k] += has[k] && goal[k] - v))
      }
      const weight = new Float64Array(nx * ny),
        peak = new Float64Array(nx * ny)
      leaves.forEach((_, k) => {
        if (!has[k]) return
        const [x, y] = at[k]
        const i0 = Math.max(0, Math.floor((x - reach + margin) / grid)),
          i1 = Math.min(nx - 1, Math.ceil((x + reach + margin) / grid))
        const j0 = Math.max(0, Math.floor((y - reach + margin) / grid)),
          j1 = Math.min(ny - 1, Math.ceil((y + reach + margin) / grid))
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const d = shape(k, i * grid - margin, j * grid - margin)
            const w = Math.exp(-d / near)
            const q = j * nx + i
            weight[q] += w
            field[q] += w * parts[k]
            peak[q] = Math.max(peak[q], Math.exp(-d / far))
          }
      })
      for (let q = 0; q < field.length; q++)
        field[q] =
          weight[q] > 1e-9 ? (field[q] / weight[q]) * (0.3 + 0.7 * peak[q]) * Math.min(1, peak[q] * 2.2) : 0
      return { at, field, nx, ny, grid }
    })
    const ring = (part: number) =>
      c.keep('ring' + m.id + part.toFixed(4), () =>
        outlines(field, nx, ny, part)
          .filter((r) => area(r) > 1.2)
          .map(
            (r) =>
              'M' +
              r
                .map((p) => (p[0] * grid - margin).toFixed(0) + ' ' + (p[1] * grid - margin).toFixed(0))
                .join('L') +
              'Z',
          )
          .join(''),
      )
    const known = leaves.filter((l) => m.of(l) !== undefined)
    const none = leaves.filter((l) => m.of(l) === undefined)
    const dry = known.filter((l) => m.of(l)! > level)
    // The coast is always at the exact level. The other lines keep their place when the sea moves.
    const coast = (level - m.low) / (m.high - m.low)
    const heights = Array.from({ length: bands - 1 }, (_, b) => (b + 1) / bands).filter(
      (v) => Math.abs(v - coast) > 0.25 / bands,
    )
    if (coast > 0) heights.push(coast + 1e-6)
    heights.sort((a, b) => a - b)
    for (const v of heights) {
      const d = ring(v)
      if (!d) continue
      const up = (v - coast) * bands
      const shore = Math.abs(up) < 0.01
      c.add(
        path(d, {
          fill:
            up >= -0.01 ? ramp(land, clamp(up / 9, 0, 1)) : ramp(sea, clamp(1 + (up / 7) * 0.9, 0.08, 1)),
          stroke: shore ? '#FFFFFF' : up > 0 ? '#102B35' : '#FFFFFF',
          'stroke-opacity': shore ? 1 : up > 0 ? 0.16 : 0.1,
        }),
      )
    }
    const wide = Math.sqrt((c.width * c.height) / leaves.length)
    const max = Math.max(clamp(wide * 0.135, 9, 16), c.smallest)
    c.add(
      leaves.map((l, i) => {
        const [x, y] = at[i]
        const up = dry.includes(l)
        const fit = c.text.place(l.short, {
          width: wide * 0.98,
          height: wide * 0.5,
          max,
          min: Math.max(8, c.smallest),
          weight: 600,
        })
        return c.cap(
          l,
          { x: x - wide * 0.3, y: y - wide * 0.2, width: wide * 0.6, height: wide * 0.5 },
          {},
          circle(x, y, wide * 0.3, { fill: '#000000', 'fill-opacity': 0 }),
          up
            ? [
                circle(x, y - 3, 3, { fill: '#0A2C3B' }),
                c.lines(x, y + fit.size, fit.lines, fit.size, fit.leading, {
                  'text-anchor': 'middle',
                  'font-weight': 600,
                  fill: '#FFFFFF',
                  ...halo('#0A2C3B', 3.6),
                }),
              ]
            : m.of(l) !== undefined
              ? [
                  circle(x, y, 2.6, { fill: 'none', stroke: '#8FC3D3', 'stroke-width': 1.2 }),
                  // Nobody can point at a circle on a slide, so the ones below the water have their names too.
                  c.smallest > 0 &&
                    wide > c.smallest * 7 &&
                    c.lines(x, y + 4 + fit.size, fit.lines, fit.size, fit.leading, {
                      'text-anchor': 'middle',
                      fill: '#CFE6EE',
                    }),
                ]
              : [
                  circle(x, y, max * 0.85, {
                    fill: 'none',
                    stroke: '#8FC3D3',
                    'stroke-width': 1.2,
                    'stroke-dasharray': '3 3',
                  }),
                  c.label(x, y + max * 0.35, '?', max, { 'text-anchor': 'middle', fill: '#CFE6EE' }),
                ],
        )
      }),
    )
    if (!dry.length)
      c.add(
        c.label(
          c.width / 2,
          34,
          none.length ? 'Nothing with a value is above the water' : 'Nothing is above the water',
          20,
          {
            'text-anchor': 'middle',
            'font-weight': 700,
            fill: '#FFFFFF',
            ...halo('#0A2C3B', 3.6),
          },
        ),
      )
    c.legends.push({
      type: 'ramp',
      label: m.label,
      colors: [sea[2], sea[5], land[0], land[3], land[5], land[8]],
      from: 'below the sea',
      to: 'high',
    })
    if (none.length)
      c.legends.push({
        type: 'items',
        items: [{ label: 'No value (?): ' + decimal(none.length), color: c.quiet, shape: 'dash' }],
      })
    c.find(
      'At a market level of ' +
        m.text(level) +
        ', ' +
        (known.length === 1 && none.length
          ? 'the only capability with a value ' + (dry.length ? 'stays above' : 'does not stay above')
          : dry.length
            ? shareKnown(c.atlas, dry.length, known.length) +
              (dry.length === 1 ? ' stays' : ' stay') +
              ' above'
            : `no capability${levelEnd(c.atlas)}${none.length ? ' with a value' : ''} stays above`) +
        ' the water.' +
        (none.length ? ' ' + lacking(none.length) : ''),
      dry,
    )
    const high = leaders(
      [...dry].sort((a, b) => m.of(b)! - m.of(a)!),
      m.of,
      3,
    )
    if (high.length)
      c.find(
        (high.length > 1 ? 'The highest islands are ' : 'The highest island is ') +
          list(high.map((l) => l.short)) +
          '.',
        high,
      )
    else if (dry.length) {
      const top = Math.max(...dry.map((l) => m.of(l)!))
      const same = dry.filter((l) => m.of(l) === top)
      c.find(`${decimal(same.length)} islands are the highest, with ${m.text(top)} each.`, same)
    }
    tellInside(c, level, dry)
    const hidden = insideLacking(c, 'value')
    if (hidden) c.find(hidden)
    const next = leaves.filter((l) => (m.of(l) ?? -Infinity) > level && m.of(l)! <= level + step * 2)
    next.sort((a, b) => m.of(a)! - m.of(b)!)
    const byHeight = [...dry].sort((a, b) => m.of(a)! - m.of(b)!)
    const digits = m.high - m.low > 20 ? 0 : 1
    // A list of many names says little. The height at which half of the islands are gone says more.
    if (next.length > 6) {
      const half =
        10 ** -digits * Math.ceil(m.of(byHeight[Math.ceil(byHeight.length / 2) - 1])! * 10 ** digits)
      const first = leaders(next, m.of, 2)
      c.find(
        'If the sea goes up to ' +
          m.text(half) +
          ', ' +
          byHeight.filter((l) => m.of(l)! <= half).length +
          ' of these islands go below it.' +
          (first.length
            ? (first.length > 1 ? ' The first ones are ' : ' The first one is ') +
              list(first.map((l) => l.short)) +
              '.'
            : ''),
        byHeight.filter((l) => m.of(l)! <= half),
      )
    } else if (next.length)
      c.find(
        (next.length > 1 ? 'These go below the water next: ' : 'This goes below the water next: ') +
          list(next.map((l) => l.short)) +
          '.',
        next,
      )
    c.description =
      'Islands show the capabilities' +
      levelEnd(c.atlas) +
      ' with a ' +
      lower(m.label) +
      ' above ' +
      m.text(level) +
      '.' +
      (none.length ? ' ' + lacking(none.length) : '')
  },
})

/** An island is a mean of its parts. Some parts of a capability under the water are still far above it. */
function tellInside(c: Context, sea: number, dry: readonly Node[]) {
  const inside = insideOf(c, 'value')
  if (!inside) return
  const m = inside.data.measure('value')
  const up = new Set(dry)
  const lost = inside.leaves
    .filter((l) => !up.has(inside.holder(l)) && (m.of(l) ?? -Infinity) > sea)
    .sort((a, b) => m.of(b)! - m.of(a)!)
  if (!lost.length) return
  const same = lost.filter((l) => m.of(l) === m.of(lost[0])).length
  c.find(
    `Inside the capabilities under the water, ${decimal(lost.length)} ${inside.level} ${lost.length === 1 ? 'is' : 'are'} above it. ` +
      (same === 1
        ? `The highest is ${inside.name(lost[0])}, with ${m.text(m.of(lost[0]))}.`
        : `${decimal(same)} of them are the highest, with ${m.text(m.of(lost[0]))} each.`),
    lost.map(inside.holder),
  )
}
