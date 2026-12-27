import { levelEnd, shareOf, shownCount } from '../model/count.js'
import { mix } from '../scene/color.js'
import { g, n, path, rect } from '../scene/node.js'
import { sum } from '../scene/geometry.js'
import { At, insideOf } from './inside.js'
import type { Inside } from './inside.js'
import { belowZero, halo, lower } from './parts.js'
import { floorPlan, nameSize, titleSize } from './plan.js'
import type { Place } from './plan.js'
import { count, decimal, defineView, list } from './view.js'
import type { Context } from './view.js'
import { leaders } from './unknown.js'
import { groundOf } from '../scene/theme.js'

export const relief = defineView({
  id: 'relief',
  title: 'Relief',
  question: 'Where is a lot of money on weak ground?',
  family: 'strategy',
  guide:
    'This is the capability map with a second measure. The height of a block shows one measure, and the colour of its roof shows the other. Look for high blocks with a roof at the low end of the scale.',
  ground: (t) => groundOf(t, '#D9E3E7'),
  limit: 130,
  most: 700,
  channels: [
    {
      key: 'height',
      label: 'Height',
      kind: 'measure',
      roles: ['cost', 'people'],
      hint: 'Add an amount, such as cost.',
    },
    {
      key: 'color',
      label: 'Roof colour',
      kind: 'measure',
      roles: ['maturity', 'risk'],
      any: 'unknown',
      hint: 'Add a second measure, such as maturity.',
    },
  ],
  draw(c) {
    const m = c.measure('height'),
      tone = c.measure('color')
    const { leaves } = c.atlas
    const most = Math.max(1e-9, ...leaves.map((l) => m.of(l) ?? 0))
    const title = 24
    let lift = 47
    const up = (v: number) => 4 + (v / most) * lift
    const plan = floorPlan(c, c.width, c.height - 20, {
      widths: [88],
      shapes: [
        [1, 1],
        [1, 0.8],
        [1.2, 1],
        [0.85, 1.1],
      ],
      leafHeight: 30,
      gap: 22,
      padding: 9,
      titleHeight: title,
      fontSize: 11,
      key: 'relief' + m.id,
      order: (a, b) => (a.children.length || b.children.length ? 0 : (m.of(b) ?? 0) - (m.of(a) ?? 0)),
    })
    const lean = 0.3
    const dark = c.theme.dark ? '#050E13' : '#0A2029'
    const floors = [],
      names = []
    // Titles are at the front edge of a floor, because blocks stand on the back.
    const shift = (depth: number) => (depth - 1) * title
    const blocks = plan.places
      .filter((p) => p.leaf)
      .map((p) => ({ ...p, y: p.y - shift(p.depth) }))
      .sort((a, b) => a.y - b.y || b.x - a.x)
    const titles = plan.places
      .filter((p) => !p.leaf)
      .map((p) => {
        const top = p.depth === 1
        const weight = top ? 700 : 600
        const size = top ? titleSize(c, plan, 12, 16.5, 19) : titleSize(c, plan, 11, 13, 17)
        const name = c.title(p.node, size, p.width - 18, weight)
        const long = c.text.width(name, size, weight)
        const y = p.y - shift(p.depth)
        return { ...p, top, weight, size, name, long, y, left: p.x + 10, right: p.x + p.width - 10 - long }
      })
    type Title = (typeof titles)[number]
    /** A high block of the next row can stand in front of a name. */
    const free = (t: Title, x: number) =>
      !blocks.some((b) => {
        const h = up(m.of(b.node) ?? 0)
        const base = b.y + b.height
        const foot = t.y + t.height
        return (
          b.y > foot - 8 &&
          base - h - b.height < foot - 6 &&
          b.x - h * lean < x + t.long &&
          b.x + b.width > x
        )
      })
    // The name goes to the right then. In a small drawing it can have no free place, and all blocks
    // become lower.
    while (lift > 16 && !titles.every((t) => free(t, t.left) || free(t, t.right))) lift *= 0.9
    /** A roof has the name and the numbers of its block, and a high block in front of it hides them. */
    const seen = (b: (typeof blocks)[number]) => {
      const h = up(m.of(b.node) ?? 0)
      return !blocks.some((f) => {
        const high = up(m.of(f.node) ?? 0)
        const across = f.x - high * lean < b.x + b.width - h * lean && f.x + f.width > b.x - h * lean
        return f.y > b.y && across && f.y - high < b.y + b.height - h - 2
      })
    }
    if (!titles.length) while (lift > 16 && !blocks.every(seen)) lift *= 0.9
    // The highest block in the first row must stay below the top edge.
    const peak = Math.max(0, ...blocks.map((b) => up(m.of(b.node) ?? 0) - b.y))
    const s = Math.min(plan.scale, (c.height - 2) / (plan.height + peak))
    const ox = (c.width - plan.width * s) / 2,
      oy = Math.max(peak * s + 1, (c.height - plan.height * s) / 2)
    for (const t of titles) {
      const hue = c.color(t.node)
      const fill = c.tint(hue, t.top ? 0.72 : 0.9)
      floors.push(
        c.cap(
          t.node,
          { x: ox + t.x * s, y: oy + t.y * s, width: t.width * s, height: t.height * s },
          { 'data-group': 1 },
          rect(t.x, t.y, t.width, t.height, { rx: t.top ? 4 : 3, fill }),
        ),
      )
      const x = !free(t, t.left) && free(t, t.right) ? t.right : t.left
      names.push(
        c.label(x, t.y + t.height - 8, t.name, t.size, {
          'font-weight': t.weight,
          fill: c.shade(hue, 0.6),
          'pointer-events': 'none',
          ...halo(fill, 4),
        }),
      )
    }
    const amount = 9
    const roomWith = (values: boolean) => (p: Place) => ({
      width: p.width - 6,
      height: p.height - 3 - (values ? amount + 1 : 0),
      min: 8,
      lines: 2,
      leading: 1.02,
      scale: s,
    })
    // A model with few blocks has room for the two numbers of each one, when all names stay complete.
    const values =
      amount * s >= Math.max(10, c.text.floor) &&
      blocks.every((p) => !c.text.place(p.node.short, { ...roomWith(true)(p), max: 12 }).cut)
    const room = roomWith(values)
    const normal = nameSize(c, plan, 12, (node) => node.short, room)
    const shadows = [],
      solids = []
    for (const p of blocks) {
      const v = m.of(p.node)
      // A block without an amount is flat on the floor. Its height is not known.
      const h = v === undefined ? 0 : up(v),
        dx = h * lean
      const roof = c.paint(tone, p.node)
      const { x, y, width: w, height: q } = p
      const shade = (t: number) => mix(roof, dark, t)
      shadows.push(
        path(
          'M' +
            n(x) +
            ' ' +
            n(y + q) +
            'h' +
            n(w) +
            'l' +
            n(h * 0.75) +
            ' ' +
            n(-h * 0.16) +
            'v' +
            n(-q) +
            'h' +
            n(-w) +
            'z',
          {
            fill: dark,
            'fill-opacity': c.theme.dark ? 0.4 : 0.15,
          },
        ),
      )
      const fit = c.text.place(p.node.short, { ...room(p), max: normal })
      const both = [m, tone]
        .map((q) => (q.of(p.node) === undefined ? '?' : q.short(q.of(p.node)!)))
        .join(' · ')
      const above = values ? (amount + 1) / 2 : 0
      solids.push(
        c.cap(
          p.node,
          { x: ox + (x - dx) * s, y: oy + (y - h) * s, width: (w + dx) * s, height: (q + h) * s },
          {},
          path('M' + n(x) + ' ' + n(y + q) + 'h' + n(w) + 'l' + n(-dx) + ' ' + n(-h) + 'h' + n(-w) + 'z', {
            fill: shade(0.36),
          }),
          path(
            'M' + n(x + w) + ' ' + n(y + q) + 'v' + n(-q) + 'l' + n(-dx) + ' ' + n(-h) + 'v' + n(q) + 'z',
            { fill: shade(0.58) },
          ),
          rect(x - dx, y - h, w, q, {
            'data-mark': 1,
            fill: roof,
            stroke: v === undefined ? c.quiet : c.theme.dark ? '#0C1C24' : '#FFFFFF',
            'stroke-dasharray': v === undefined ? '4 3' : null,
          }),
          c.block(x - dx + w / 2, y - h + q / 2 - above, fit, { fill: c.on(roof) }),
          values &&
            c.label(x - dx + w / 2, y - h + q / 2 + fit.height / 2 + amount * 0.42, both, amount, {
              'text-anchor': 'middle',
              'font-weight': 700,
              fill: c.on(roof),
            }),
        ),
      )
    }
    c.add(
      g(
        { transform: 'translate(' + n(ox) + ' ' + n(oy) + ') scale(' + s.toFixed(4) + ')' },
        floors,
        shadows,
        solids,
        names,
      ),
    )
    c.scaleLegend(tone)
    c.legends.push({
      type: 'art',
      label:
        'Height shows ' +
        lower(m.label) +
        ', to ' +
        m.text(most) +
        (values ? '. Numbers: ' + lower(m.label) + ' · ' + lower(tone.label) : ''),
      width: 26,
      height: 24,
      marks: [
        path('M6 22h14l-4-14h-14z', { fill: c.tint(c.quiet, 0.1) }),
        path('M20 22v-6l-4-14v6z', { fill: c.ink }),
        rect(2, 2, 14, 6, { fill: c.tint(c.quiet, 0.55) }),
      ],
    })
    const flat = leaves.filter((l) => m.of(l) === undefined)
    if (flat.length)
      c.legends.push({
        type: 'items',
        items: [{ label: `No ${lower(m.label)} (${decimal(flat.length)})`, color: c.quiet, shape: 'dash' }],
      })
    const have = leaves.filter((l) => m.of(l) !== undefined && tone.of(l) !== undefined)
    // The part of the amount is true for all levels, because it comes from the lowest one that has the values.
    const inside = insideOf(c, 'height', 'color')
    const money = inside?.data.measure('height') ?? m,
      quality = inside?.data.measure('color') ?? tone
    const single = (inside?.leaves ?? leaves).filter(
      (l) => money.of(l) !== undefined && quality.of(l) !== undefined,
    )
    // The middle value as the sentence writes it, so that a reader can count again.
    const middle = [...single].sort((a, b) => quality.of(a)! - quality.of(b)!)[
      Math.floor(single.length / 2)
    ]
    const limit = middle ? Number(quality.of(middle)!.toFixed(1)) : 0
    const weak = have.filter((l) => tone.of(l)! < limit).sort((a, b) => m.of(b)! - m.of(a)!)
    const costed = leaves.filter((l) => m.of(l) !== undefined)
    const total = costed.reduce((a, l) => a + m.of(l)!, 0)
    const open = (inside?.leaves ?? leaves).length - single.length
    const all = sum(single.map((l) => money.of(l)!)),
      low = single.filter((l) => quality.of(l)! < limit)
    // The blocks of a higher level have their own number. A reader can count them in the picture, so it comes first.
    if (inside && weak.length && !belowZero(have, m))
      c.find(
        `${Math.round((100 * sum(weak.map((l) => m.of(l)!))) / sum(have.map((l) => m.of(l)!)) + 1e-9)}% of ${lower(m.label)} is in the ${shownCount(c.atlas, weak.length)} where the mean ${lower(tone.label)} is below ${tone.text(limit)}.`,
        weak,
      )
    if (low.length && !belowZero(single, money))
      c.find(
        `${open ? 'Where both values are known, ' : ''}${Math.round((sum(low.map((l) => money.of(l)!)) / all) * 100)}% of ${lower(m.label)} is in ${inside ? 'the ' : ''}${count(low.length, 'capability')}${inside ? ' ' + inside.level : ''} where ${lower(tone.label)} is below ${tone.text(limit)}.`,
        inside ? [] : low,
      )
    if (weak.length) {
      const high = leaders(weak, m.of, 3)
      if (high.length)
        c.find(
          (high.length > 1 ? 'The highest blocks' : 'The highest block') +
            ' with low ' +
            lower(tone.label) +
            ': ' +
            list(high.map((l) => l.short + ' (' + m.text(m.of(l)) + ')')) +
            '.',
          high,
        )
      tellInside(c, inside, limit)
    }
    const top = leaders(
      [...costed].sort((a, b) => m.of(b)! - m.of(a)!),
      m.of,
      3,
    )
    if (costed.length > 6 && top.length === 3 && !belowZero(costed, m))
      c.find(
        'The three highest blocks have ' +
          Math.round((top.reduce((a, l) => a + m.of(l)!, 0) / total) * 100) +
          (flat.length ? '% of the known ' : '% of ') +
          lower(m.label) +
          ': ' +
          list(
            top.map(
              (l) =>
                `${l.short} (${lower(tone.label)} ${tone.of(l) === undefined ? 'not known' : tone.text(tone.of(l))})`,
            ),
          ) +
          '.',
        top,
      )
    const [highest] = leaders(top, m.of, 1)
    if (!c.findings.length && highest)
      c.find(
        `The highest block${flat.length ? ' with a value' : ''} is ${highest.short}, with ${m.text(m.of(highest))}.`,
        [highest],
      )
    if (open)
      c.find(
        `For ${shareOf(inside?.atlas ?? c.atlas, open)}, the ${lower(m.label)} or the ${lower(tone.label)} is not known.`,
        inside ? [] : leaves.filter((l) => !have.includes(l)),
      )
    c.description =
      'A map with a block for each capability' +
      levelEnd(c.atlas) +
      '. Height shows ' +
      lower(m.label) +
      ' and colour shows ' +
      lower(tone.label) +
      '.'
  },
})

/** A block is a sum with a mean colour. This names the largest single spend on weak work inside the blocks. */
function tellInside(c: Context, inside: Inside | undefined, limit: number) {
  if (!inside) return
  const m = inside.data.measure('height'),
    tone = inside.data.measure('color')
  const [first] = inside.leaves
    .filter((l) => (tone.of(l) ?? Infinity) < limit && m.of(l) !== undefined)
    .sort((a, b) => m.of(b)! - m.of(a)!)
  if (first)
    c.find(
      `${At(inside)}, the most ${lower(m.label)} with low ${lower(tone.label)} is in ${inside.name(first)}: ${m.text(m.of(first))}, ${lower(tone.label)} ${tone.text(tone.of(first))}.`,
      [inside.holder(first)],
    )
}
