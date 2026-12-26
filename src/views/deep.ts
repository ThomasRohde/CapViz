import type { Atlas } from '../model/atlas.js'
import { allOf, sentence } from '../model/count.js'
import type { Node } from '../model/types.js'
import type { Box } from '../scene/geometry.js'
import { g, h, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import type { Fitted } from '../scene/text.js'
import { rowsOf } from './parts.js'
import { count, decimal, defineView, list } from './view.js'
import type { Bound, Context } from './view.js'

/** The part of an opened box that has the name. */
const strip = 0.125
/** The least size on the screen of an average box, before a capability shows what is inside. */
const least = { area: 2700, width: 120, height: 104 }

/**
 * The place of each capability on one sheet. All levels have a place, so a zoom never moves a box.
 * The order is the order of the model: from left to right, and from the top down.
 */
function sheet(atlas: Atlas, width: number, height: number): ReadonlyMap<string, Box> {
  return atlas.memo(['sheet', width, height].join('|'), () => {
    const places = new Map<string, Box>()
    // A capability with many others inside is larger, but not as many times larger.
    const weight = new Map<Node, number>()
    const weigh = (n: Node): number => {
      const w = n.children.length ? n.children.reduce((a, c) => a + weigh(c), 0) ** 0.62 : 1
      weight.set(n, w)
      return w
    }
    atlas.domains.forEach(weigh)
    const fill = (nodes: readonly Node[], box: Box, gap: number) => {
      const sizes = nodes.map((n) => weight.get(n)!)
      const all = sizes.reduce((a, b) => a + b, 0)
      let best = { cost: Infinity, rows: [nodes.map((_, i) => i)] }
      for (let k = 1; k <= nodes.length; k++) {
        const rows = rowsOf(sizes, k)
        if (rows.length < k) continue
        let cost = 0
        for (const row of rows) {
          const sum = row.reduce((a, i) => a + sizes[i], 0)
          const high = (sum / all) * box.height
          for (const i of row)
            cost += (sizes[i] / all) * Math.log(((sizes[i] / sum) * box.width) / high / 1.7) ** 2
        }
        if (cost < best.cost) best = { cost, rows }
      }
      let y = box.y
      for (const row of best.rows) {
        const sum = row.reduce((a, i) => a + sizes[i], 0)
        const high = (sum / all) * box.height
        let x = box.x
        for (const i of row) {
          const wide = (sizes[i] / sum) * box.width
          const own = { x: x + gap / 2, y: y + gap / 2, width: wide - gap, height: high - gap }
          places.set(nodes[i].id, own)
          if (nodes[i].children.length) {
            const inner = Math.min(own.width, own.height) * 0.03
            const top = own.height * strip
            fill(
              nodes[i].children,
              {
                x: own.x + inner / 2,
                y: own.y + top,
                width: own.width - inner,
                height: own.height - top - inner / 2,
              },
              inner,
            )
          }
          x += wide
        }
        y += high
      }
    }
    fill(atlas.domains, { x: 0, y: 0, width, height }, Math.min(width, height) * 0.011)
    return places
  })
}

/** The value of a capability as a part of the scale. A sum is compared with the others of its level. */
function shares(c: Context, m: Bound) {
  if (m.measure.aggregate !== 'sum') return (n: Node) => m.part(n)
  const most = c.atlas.memo('most ' + m.id, () => {
    const list: number[] = []
    for (const n of c.atlas.nodes) list[n.depth] = Math.max(list[n.depth] ?? 0, m.of(n) ?? 0)
    return list
  })
  return (n: Node) => {
    const v = m.of(n)
    return v === undefined ? undefined : Math.max(0, Math.min(1, v / (most[n.depth] || 1)))
  }
}

export const deep = defineView({
  id: 'deep',
  title: 'Deep map',
  question: 'Where is each capability, down to the last level?',
  family: 'overview',
  guide:
    'The full model on one sheet. Zoom in, and each box shows what is inside. A box keeps its place, so you always know where you are. The colour of a box is the value of all that is in it.',
  aspect: 1.6,
  limit: Infinity,
  sheet,
  channels: [
    {
      key: 'color',
      label: 'Colour',
      kind: 'measure',
      roles: ['maturity', 'risk', 'importance'],
      types: ['number', 'category', 'date'],
      any: true,
      optional: true,
      hint: 'Add a number or a category to the capabilities.',
    },
  ],
  draw(c) {
    const { atlas, width: W, height: H, window } = c
    const places = sheet(atlas, W, H)
    const k = W / window.width
    const m = c.maybe('color')
    const category = m?.measure.type === 'category' ? m.measure.categories : undefined
    const colors = category && c.colorsOf(category)
    const part = m && !category ? shares(c, m) : undefined
    const names = atlas.memo(
      'fits ' + c.text.face.family + c.text.floor,
      () => new Map<string, Fitted | null>(),
    )
    const out: Mark[] = []

    /** A name in a box. Steps in the size keep it calm during a zoom. */
    const fit = (n: Node, wide: number, high: number) => {
      const w = Math.floor(wide / 6) * 6,
        t = Math.floor(high / 5) * 5
      const key = n.id + '|' + w + '|' + t
      if (!names.has(key)) {
        const o = { width: w, height: t, max: Math.min(22, 9 + w / 26), min: 8.5, weight: 600 }
        const ok = c.text.fit(c.names(n), o)
        const cut = ok || w < 44 || t < 12 ? undefined : c.text.place(n.short, o)
        // Three letters of a name help no one.
        names.set(key, ok ?? (cut && cut.lines.join('').length > 5 ? cut : null))
      }
      return names.get(key)
    }

    const visit = (n: Node) => {
      const b = places.get(n.id)!
      const x = (b.x - window.x) * k,
        y = (b.y - window.y) * k,
        w = b.width * k,
        t = b.height * k
      if (x > W || y > H || x + w < 0 || y + t < 0 || w < 2.5 || t < 2.5) return
      // Only the visible part of a large box, so that its name is always on the screen.
      const over = 8
      const x0 = Math.max(-over, x),
        y0 = Math.max(-over, y),
        x1 = Math.min(W + over, x + w),
        y1 = Math.min(H + over, y + t)
      const box = { x: Math.max(0, x), y: Math.max(0, y), width: 0, height: 0 }
      box.width = Math.min(W, x + w) - box.x
      box.height = Math.min(H, y + t) - box.y
      const hue = c.color(n)
      const inside = n.children.length
      const open =
        inside &&
        w >= least.width &&
        t >= least.height &&
        (w * t * (1 - strip)) / inside >= Math.max(least.area, (c.text.floor * 5.6) ** 2)
      const r = Math.min(6, w / 14, t / 8)
      if (open) {
        const top = n.depth === 1
        const bar = c.bar(n)
        const high = t * strip
        const size = Math.max(8.5, c.text.floor, Math.min(top ? 24 : 20, high * 0.62))
        const ground = c.tint(hue, top ? 0.84 : n.depth % 2 ? 0.86 : 0.93)
        const left = box.x + Math.min(12, 5 + w * 0.012)
        const name = c.title(n, size, box.x + box.width - left - 4, 700)
        const middle = Math.min(y + high / 2, y1)
        out.push(
          c.cap(
            n,
            box,
            { 'data-group': 1 },
            rect(x0, y0, x1 - x0, y1 - y0, {
              rx: r,
              fill: ground,
              stroke: top ? c.rim(hue) : c.tint(hue, 0.55),
              'data-mark': 1,
            }),
            top &&
              y + high > 0 &&
              path(
                'M' +
                  x0 +
                  ' ' +
                  (y + high) +
                  'V' +
                  (y0 + r) +
                  'q0 ' +
                  -r +
                  ' ' +
                  r +
                  ' ' +
                  -r +
                  'H' +
                  (x1 - r) +
                  'q' +
                  r +
                  ' 0 ' +
                  r +
                  ' ' +
                  r +
                  'V' +
                  (y + high) +
                  'z',
                { fill: bar },
              ),
            middle > size * 0.3 &&
              c.label(left, middle + size * 0.35, name, size, {
                'font-weight': 700,
                fill: top ? c.on(bar) : c.tone(hue, ground),
              }),
          ),
        )
        n.children.forEach(visit)
        return
      }
      const value = m && (category ? atlas.value(m.measure, n) : m.of(n))
      const at = category?.findIndex((q) => q.value === String(value)) ?? -1
      const fill = !m
        ? c.theme.surface
        : category
          ? at < 0
            ? c.empty
            : colors![at]
          : c.paint(m, n, part!(n))
      const ink = c.on(fill)
      const small = Math.max(8.5, c.text.floor, Math.min(13, 7.5 + w / 40))
      const wide = box.width - Math.min(12, w * 0.1)
      let name = fit(n, wide, box.height - 5)
      // The value, and the number of capabilities inside, stand below the name when there is room.
      const facts = [
        m && !category && value !== undefined ? m.short(value as number) : '',
        inside ? decimal(atlas.size(n)) + ' inside' : '',
      ].filter(Boolean)
      const line = facts.join('  ·  ')
      const second = name && line && t > 34 && c.text.width(line, small, 600) < wide ? line : facts[0]
      const room =
        !!name &&
        !!second &&
        !name.cut &&
        name.height + small * 1.5 < box.height - 4 &&
        c.text.width(second, small, 600) < wide
      if (name && !room && name.height > box.height) name = null
      const cx = box.x + box.width / 2,
        cy = box.y + box.height / 2 - (room ? small * 0.62 : 0)
      out.push(
        c.cap(
          n,
          box,
          {},
          rect(x0, y0, x1 - x0, y1 - y0, { rx: r, fill, stroke: c.tint(hue, 0.45), 'data-mark': 1 }),
          name && c.block(cx, cy, name, { fill: ink, 'font-weight': 600 }),
          room &&
            c.label(cx, cy + name!.height / 2 + small * 0.95, second!, small, {
              'text-anchor': 'middle',
              'font-weight': 600,
              fill: ink,
            }),
          // A corner that is folded: there is more inside.
          !!inside &&
            w > 30 &&
            t > 22 &&
            path(
              'M' +
                (x1 - 8) +
                ' ' +
                (y1 - 1.5) +
                'L' +
                (x1 - 1.5) +
                ' ' +
                (y1 - 8) +
                'V' +
                (y1 - r) +
                'q0 ' +
                (r - 1.5) +
                ' ' +
                (1.5 - r) +
                ' ' +
                (r - 1.5) +
                'z',
              {
                fill: ink,
                opacity: 0.55,
              },
            ),
        ),
      )
    }
    atlas.domains.forEach(visit)
    // All boxes are inside the full sheet. Only a window cuts them.
    const cut = window.width < W
    const clip = c.uid + '-sheet'
    if (cut) c.defs.push(h('clipPath', { id: clip }, rect(0, 0, W, H)))
    c.add(g({ class: 'cv-sheet', 'clip-path': cut && 'url(#' + clip + ')' }, ...out))
    if (m && category)
      c.legends.push({
        type: 'items',
        label: m.label,
        items: [
          ...category.map((q, i) => ({ label: q.label, color: colors![i] })),
          ...c.noValue((l) => atlas.value(m.measure, l)),
        ],
      })
    else if (m && m.measure.aggregate === 'sum' && !m.bands)
      c.legends.push({
        type: 'ramp',
        label: m.label,
        colors: [0, 0.25, 0.5, 0.75, 1].map((t) => c.scale(t)),
        from: 'low',
        to: 'the highest at the same level',
      })
    else if (m) c.scaleLegend(m)
    const levels = atlas.levels.length
    const { size } = c.places
    c.description =
      (levels > 1 ? sentence(allOf(levels, 'level', 'levels')) + ' in nested' : 'Nested') +
      ' boxes. ' +
      count(atlas.total, 'capability') +
      '.'
    c.find(
      (atlas.options.focus ? atlas.name : 'The model') +
        ' has ' +
        count(atlas.total, 'capability') +
        (levels > 1 ? ' on ' + count(levels, 'level') : '') +
        '.' +
        (size < atlas.total
          ? ' You see ' + decimal(size) + ' of them now. Zoom in for more.'
          : atlas.total > 1
            ? ' You see ' + (atlas.total === 2 ? 'both' : 'all') + ' of them.'
            : ''),
    )
    const most = Math.max(...atlas.domains.map((d) => atlas.size(d)))
    const large = atlas.domains.filter((d) => atlas.size(d) === most)
    if (large.length < atlas.domains.length)
      c.find(
        large.length === 1
          ? 'The largest ' + c.top + ' is ' + large[0].name + ', with ' + count(most, 'capability') + '.'
          : 'The largest are ' +
              list(large.map((d) => d.name)) +
              ', with ' +
              count(most, 'capability') +
              ' each.',
        large,
      )
  },
})
