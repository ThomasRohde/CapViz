import { Atlas } from '../model/atlas.js'
import { changesBelow, compare, compareValues, ghost, union } from '../model/compare.js'
import type { Change, ValueStep } from '../model/compare.js'
import type { Node } from '../model/types.js'
import { g, n, path, rect } from '../scene/node.js'
import type { Mark } from '../scene/node.js'
import { rounded } from '../scene/geometry.js'
import type { Box } from '../scene/geometry.js'
import { route } from '../scene/route.js'
import { floorPlan, nameSize, titleSize } from './plan.js'
import type { Place } from './plan.js'
import { count, defineView, list } from './view.js'

/** A small change must stay visible, so a number keeps two decimals. */
const exact = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 })

/** A value on a small line. An empty value has a sign, because a word such as `nothing` needs too much room. */
const short = (v: unknown) =>
  v === undefined
    ? '?'
    : typeof v === 'number'
      ? exact(v)
      : Array.isArray(v)
        ? v.join(', ')
        : typeof v === 'object'
          ? 'other values'
          : String(v)
/** One changed value, such as `21.3 to 23.9`. A list that keeps some of its names tells what came and what went. */
function step({ from, to }: ValueStep) {
  if (Array.isArray(from) && Array.isArray(to) && from.some((x) => to.includes(x)))
    return [
      ...to.filter((x) => !from.includes(x)).map((x) => 'with ' + x),
      ...from.filter((x) => !to.includes(x)).map((x) => 'without ' + x),
    ].join(', ')
  return short(from) + ' to ' + short(to)
}

export const redline = defineView({
  id: 'redline',
  title: 'Redline',
  question: 'What changed in the model?',
  family: 'change',
  guide:
    'Two versions of the model in one drawing. Capabilities without a change are quiet. Changes are loud. Each change has a place on the map, so reviewers can discuss it there. A box with a purple line stays at its place, but has a new value, such as its cost or its owner.',
  limit: 200,
  most: 700,
  counts: (data) => data.atlas.nodes.length,
  channels: [
    {
      key: 'baseline',
      label: 'Earlier version',
      kind: 'baseline',
      hint: 'Add the earlier version of the model as its baseline. Keep the ids the same.',
    },
  ],
  draw(c) {
    const before = c.atlas.baseline!
    const { atlas } = c
    const all = c.keep('changes', () => {
      const { focus, level } = atlas.options
      const old = before.with({ focus: focus && before.full.find(focus) ? focus : undefined, level })
      return {
        old,
        changes: compare(old, atlas),
        both: new Atlas({ roots: union(old, atlas) }),
        below: changesBelow(old, atlas),
        values: compareValues(old, atlas).filter((v) => v.steps.length),
      }
    })
    const { changes, both, below, values } = all
    // What is written in the box of a capability with a new value.
    const news = new Map<string, { label: string; text: string }[]>()
    for (const v of values)
      for (const s of v.steps)
        news.set(s.id, [...(news.get(s.id) ?? []), { label: v.label, text: step(s) }])
    const of = (kind: Change) => changes.filter((q) => q.kind === kind)
    const by = new Map<string, Set<Change>>()
    for (const q of changes) by.set(q.id, (by.get(q.id) ?? new Set()).add(q.kind))
    const names = new Map(changes.filter((q) => q.before).map((q) => [q.id, q.before!]))
    // The engine places the tree with both versions.
    const inner = Object.create(c) as typeof c
    Object.defineProperty(inner, 'atlas', { value: both })
    const plan = floorPlan(inner, c.width, c.height, {
      widths: [100, 112],
      leafHeight: news.size ? 58 : 46,
      padding: 7,
      gap: 6,
      titleHeight: 25,
      key: 'redline',
      grow: true,
    })
    const s = plan.scale
    const ox = (c.width - plan.width * s) / 2,
      oy = (c.height - plan.height * s) / 2
    const room = (p: Place) => ({
      width: p.width - 10,
      height: p.height - 8,
      min: 9,
      weight: 700,
      scale: s,
    })
    const normal = nameSize(c, plan, 12, (node) => c.names(node), room)
    const night = c.theme.dark
    const add = night ? '#2FB59D' : '#087961',
      del = night ? '#F07A6A' : '#C2321B',
      move = night ? '#6FA8E8' : '#1F5FA8',
      name = night ? '#D9A21B' : '#B98500',
      worth = night ? '#B79AF0' : '#6B3FA0'
    const quiet: Mark[] = [],
      loud: Mark[] = []
    const place = new Map<string, Box>()
    for (const p of plan.places) {
      const { x, y, width: w, height: h } = p
      place.set(p.node.id, p)
      const real = atlas.find(p.node.id)
      const id = p.node.id
      const kinds = by.get(id) ?? new Set<Change>()
      const left = id.endsWith('~before')
      const box = { x: ox + x * s, y: oy + y * s, width: w * s, height: h * s }
      const wrap = (marks: (Mark | false)[], list: Mark[], group = false) => {
        const shown = marks.filter((q): q is Mark => !!q)
        list.push(
          real && !left
            ? c.cap(real, box, group ? { 'data-group': 1 } : {}, ...shown)
            : g({ 'data-gone': id }, ...shown),
        )
      }
      if (!p.leaf) {
        const top = p.depth === 1
        const tone = kinds.has('added')
          ? add
          : kinds.has('removed') || left
            ? del
            : kinds.has('renamed')
              ? c.tone(name)
              : undefined
        const size = top ? titleSize(c, plan, 12, 14, 18) : titleSize(c, plan, 11, 12.5, 17)
        const strong = top ? 700 : 600
        const text = kinds.has('renamed')
          ? c.text.cut(p.node.name + ' (was ' + names.get(id) + ')', size, w - 18, strong)
          : c.title(p.node, size, w - 18, strong)
        wrap(
          [
            rect(x, y, w, h, {
              rx: top ? 5 : 4,
              fill: top ? c.tint(c.quiet, 0.86) : c.tint(c.quiet, 0.95),
              stroke: tone ?? null,
              'stroke-width': tone ? 1.6 : null,
            }),
            c.label(x + 10, y + plan.title / 2 + size * 0.34, text, size, {
              'font-weight': strong,
              fill: tone ?? (top ? c.ink : c.quiet),
              'text-decoration': kinds.has('removed') || left ? 'line-through' : null,
            }),
          ],
          quiet,
          true,
        )
        continue
      }
      const change = kinds.size > 0 || left
      // Changes at a level that is not visible. The number says how many there are inside.
      const inside = left ? 0 : (below.get(id) ?? 0)
      const small = 10.5,
        note = inside && small * s >= c.text.floor ? '+' + inside + (w > 96 ? ' inside' : '') : ''
      const at = (fill: string, stroke: string, dash = false) =>
        rect(x + 1, y + 1, w - 2, h - 2, {
          rx: 4,
          fill,
          stroke,
          'stroke-width': change ? 2 : 1,
          'stroke-dasharray': dash ? '5 4' : null,
          'data-mark': 1,
        })
      const text = (fill: string, weight: number, strike = false) =>
        c.block(x + w / 2, y + h / 2, c.name(p.node, { ...room(p), max: normal, weight }), {
          fill,
          'font-weight': weight,
          'text-decoration': strike ? 'line-through' : null,
        })
      if (left) wrap([at(c.ground, move, true), text(move, 500, true)], loud)
      else if (kinds.has('added')) wrap([at(add, add), text(c.on(add), 700)], loud)
      else if (kinds.has('removed')) wrap([at(c.ground, del), text(del, 600, true)], loud)
      else if (kinds.has('moved')) wrap([at(move, move), text(c.on(move), 700)], loud)
      else if (kinds.has('renamed')) {
        const fill = night ? '#3A3013' : '#FFF3D1'
        const was = c.text.cut(names.get(id)!, 10.5, w - 10)
        // The old name goes when the host asks for larger text.
        const old = 10.5 * s >= c.text.floor ? 13 : 0
        const now = c.name(p.node, {
          ...room(p),
          width: w - 8,
          height: h - 7 - old,
          max: normal,
          lines: 2,
        })
        const total = old + now.height
        wrap(
          [
            at(fill, name),
            old > 0 &&
              c.label(x + w / 2, y + (h - total) / 2 + 9.5, was, 10.5, {
                'text-anchor': 'middle',
                'text-decoration': 'line-through',
                fill: night ? '#D8C38A' : '#6B4600',
              }),
            c.lines(x + w / 2, y + (h - total) / 2 + old + now.size, now.lines, now.size, now.leading, {
              'text-anchor': 'middle',
              'font-weight': 700,
              fill: c.on(fill),
            }),
          ],
          loud,
        )
      } else if (inside) {
        const fit = c.name(p.node, {
          ...room(p),
          height: h - 8 - (note ? 13 : 0),
          max: normal,
          weight: 600,
        })
        wrap(
          [
            at(c.theme.surface, move),
            c.block(x + w / 2, y + h / 2 - (note ? 6.5 : 0), fit, { fill: c.ink, 'font-weight': 600 }),
            !!note &&
              c.label(
                x + w / 2,
                y + h / 2 + fit.height / 2 + 5,
                note.slice(1).replace('inside', inside === 1 ? 'change' : 'changes'),
                small,
                {
                  'text-anchor': 'middle',
                  'font-weight': 700,
                  fill: c.tone(move, c.theme.surface),
                },
              ),
          ],
          loud,
        )
      } else if (news.has(id)) {
        const own = news.get(id)!
        const size = 10.5
        const most =
          size * s < c.text.floor ? 0 : Math.min(own.length, Math.max(1, Math.floor((h - 26) / 12.5)))
        const lines = own.slice(0, most).map((v, i) => {
          const more = i === most - 1 && own.length > most ? ' +' + (own.length - most) : ''
          const full = v.label + ' ' + v.text + more
          return c.text.width(full, size, 600) <= w - 10
            ? full
            : c.text.cut(v.text + more, size, w - 10, 600)
        })
        const fit = c.name(p.node, {
          ...room(p),
          height: h - 8 - lines.length * 12.5,
          max: normal,
          weight: 600,
        })
        const top = y + (h - fit.height - lines.length * 12.5) / 2
        wrap(
          [
            rect(x + 1, y + 1, w - 2, h - 2, {
              rx: 4,
              fill: c.theme.surface,
              stroke: worth,
              'stroke-width': 1.6,
              'data-mark': 1,
            }),
            c.block(x + w / 2, top + fit.height / 2, fit, { fill: c.ink, 'font-weight': 600 }),
            ...lines.map((text, i) =>
              c.label(x + w / 2, top + fit.height + 10 + i * 12.5, text, size, {
                'text-anchor': 'middle',
                'font-weight': 600,
                fill: c.tone(worth, c.theme.surface),
              }),
            ),
          ],
          loud,
        )
      } else wrap([at(c.theme.surface, c.theme.line), text(c.quiet, 500)], quiet)
    }
    // An arrow goes from the old place to the new place, through the gutters.
    const leaves = plan.places.filter((p) => p.leaf)
    const titles = plan.places
      .filter((p) => !p.leaf)
      .map((p) => ({
        x: p.x + 6,
        y: p.y + 4,
        width: Math.min(p.width - 12, c.text.width(p.node.name, 14, 700) + 8),
        height: 18,
      }))
    const arrows = of('moved')
      .slice(0, 14)
      .map((q) => {
        const a = place.get(ghost(q.id)),
          b = place.get(q.id)
        if (!a || !b) return []
        const pts = c.keep('way' + q.id, () =>
          route(plan.width, plan.height, a, b, [...leaves, a, b], titles),
        )
        if (pts.length < 2) return []
        const [ex, ey] = pts[pts.length - 1],
          [px, py] = pts[pts.length - 2]
        const long = Math.hypot(ex - px, ey - py) || 1
        const ux = (ex - px) / long,
          uy = (ey - py) / long
        const line = [...pts.slice(0, -1), [ex - ux * 9, ey - uy * 9] as [number, number]]
        const d = rounded(line, 8)
        return [
          path(d, { fill: 'none', stroke: c.ground, 'stroke-width': 6.5 }),
          path(d, { fill: 'none', stroke: move, 'stroke-width': 2.8 }),
          path(
            'M' +
              n(ex) +
              ' ' +
              n(ey) +
              'L' +
              n(ex - ux * 13 - uy * 7) +
              ' ' +
              n(ey - uy * 13 + ux * 7) +
              'L' +
              n(ex - ux * 13 + uy * 7) +
              ' ' +
              n(ey - uy * 13 - ux * 7) +
              'Z',
            { fill: move },
          ),
        ]
      })
    c.add(
      g(
        { transform: 'translate(' + n(ox) + ' ' + n(oy) + ') scale(' + s.toFixed(4) + ')' },
        quiet,
        loud,
        arrows,
      ),
    )
    const number = (kind: Change) => of(kind).length + ' ' + kind
    const deeper = [...below].sort((a, b) => b[1] - a[1])
    c.legends.push({
      type: 'items',
      items: [
        { label: number('added'), color: add },
        { label: number('removed'), color: del, shape: 'ring' },
        { label: number('renamed'), color: name },
        { label: number('moved'), color: move },
        ...(deeper.length ? [{ label: 'Changes inside', color: move, shape: 'ring' as const }] : []),
        ...(news.size
          ? [
              {
                label: count(news.size, 'capability') + ' with a new value',
                color: worth,
                shape: 'ring' as const,
              },
            ]
          : []),
      ],
    })
    const real = (q: { id: string }) => atlas.find(q.id)
    const has = (column: string) => !!(atlas.measures.get(column) ?? atlas.sets.get(column))?.role
    const nodes = (kind: Change) =>
      of(kind)
        .map(real)
        .filter((x): x is Node => !!x)
    if (!changes.length && !deeper.length)
      c.find(
        news.size
          ? 'No capability is new, gone, renamed or moved.'
          : 'The two versions have the same tree.',
      )
    else if (!changes.length) c.find('The two versions are the same at this level.')
    else
      c.find(
        count(changes.length, 'change') +
          ': ' +
          (['added', 'removed', 'renamed', 'moved'] as const)
            .filter((k) => of(k).length)
            .map(number)
            .join(', ') +
          '.',
        nodes('added').concat(nodes('renamed'), nodes('moved')),
      )
    if (of('added').length) c.find('New: ' + list(of('added').map((q) => q.name)) + '.', nodes('added'))
    for (const q of of('moved').slice(0, 2))
      c.find(
        q.name + ' moved from ' + (q.from ?? 'the top level') + ' to ' + (q.to ?? 'the top level') + '.',
        [real(q)].filter((x): x is Node => !!x),
      )
    if (deeper.length) {
      const most = deeper.map(([id]) => atlas.find(id)!)
      c.find(
        count(
          deeper.reduce((a, q) => a + q[1], 0),
          'change',
        ) +
          ' more at deeper levels. Most are in ' +
          list(
            most.map((x) => x.short),
            3,
          ).replace(/ and \d+ more$/, '') +
          '.',
        most.slice(0, 3),
      )
    }
    const said = (s: ValueStep) => s.name + ' ' + step(s)
    // The columns with a role first: they are the ones that the other views use.
    const rolled = [...values].sort((a, b) => Number(!has(a.column)) - Number(!has(b.column)))
    for (const v of rolled.slice(0, 5)) {
      const total =
        v.before === undefined || v.after === undefined || v.before === v.after
          ? ''
          : ', and the ' + v.how + ' goes from ' + exact(v.before) + ' to ' + exact(v.after)
      c.find(
        v.label +
          ': ' +
          count(v.steps.length, 'change') +
          total +
          '. ' +
          (v.steps.length > 3 ? (v.how ? 'The largest: ' : 'Such as ') : '') +
          v.steps.slice(0, 3).map(said).join('; ') +
          '.',
        v.steps
          .slice(0, 3)
          .map((s) => atlas.find(s.id))
          .filter((x): x is Node => !!x),
      )
    }
    for (const [id, own] of news) {
      const node = atlas.find(id)
      if (node) for (const v of own) c.note(node, v.label + ', before and now', v.text)
    }
    c.description = 'The capability map with ' + changes.length + ' changes between two versions.'
  },
})
