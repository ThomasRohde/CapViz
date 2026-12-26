import { allOf, eachOf, levelEnd, shownCount } from '../model/count.js'
import { rect } from '../scene/node.js'
import type { Item, Node } from '../model/types.js'
import { At, insideOf } from './inside.js'
import { count, defineView, list, lower } from './view.js'
import type { Context, Data } from './view.js'

/** A short symbol for each capability, in the way of the chemical elements. */
export function symbols(leaves: readonly Node[]) {
  const used = new Set<string>()
  const out = new Map<string, string>()
  for (const l of leaves) {
    const words = l.short
      .normalize('NFKD')
      .replace(/[^\p{L}\p{N} ]/gu, '')
      .split(/\s+/)
      .filter((w) => w && !/^(and|or|of|the|to|for|in|a)$/i.test(w))
    const a = (words[0] ?? l.id)[0]?.toUpperCase() ?? 'X'
    const rest = [
      ...(words[1] ? [words[1][0]] : []),
      ...(words[0] ?? '').slice(1),
      ...words.slice(1).join(''),
      ...'abcdefghijklmnopqrstuvwxyz',
    ]
    let symbol = rest.map((r) => a + r.toLowerCase()).find((s) => !used.has(s))
    for (let i = 1; !symbol; i++) if (!used.has(a + i)) symbol = a + i
    used.add(symbol)
    out.set(l.id, symbol)
  }
  return out
}

const chosen = (data: Data, value: unknown) => {
  const items = data.set('products')?.items.filter((i) => i.nodes.length) ?? []
  return items.find((i) => i.id === value) ?? items[0]
}

export const periodic = defineView({
  id: 'periodic',
  title: 'Periodic table',
  question: 'What is each product made of?',
  family: 'overview',
  guide:
    'Each capability is an element with a short symbol. Each column is a group. A product is a compound of elements. An element that is in many products is a good candidate to share.',
  limit: 130,
  channels: [
    {
      key: 'products',
      label: 'Products',
      kind: 'set',
      roles: ['products', 'journeys', 'units', 'programmes'],
      any: true,
      optional: true,
      hint: 'Add a set of products with their capabilities.',
    },
  ],
  params: (data) => {
    const items = data.set('products')?.items.filter((i) => i.nodes.length) ?? []
    return items.length
      ? [
          {
            key: 'product',
            label: data.set('products')!.label,
            type: 'choice',
            options: items.map((i) => ({ value: i.id, label: i.name })),
            default: items[0].id,
          },
        ]
      : []
  },
  draw(c) {
    const { domains, groups, leaves } = c.atlas
    const set = c.set('products')
    const items = set?.items.filter((i) => i.nodes.length) ?? []
    const item = chosen(c, c.param('product'))
    const inside = new Set(item?.nodes.map((n) => n.id))
    const sym = symbols(leaves)
    // Put the domains in rows so that the cells get as large as possible.
    const cols = domains.map((d) => groups.filter((q) => q.domain === d))
    const deep = (d: number) => Math.max(...cols[d].map((q) => q.leaves.length))
    const headDomain = 26,
      headGroup = 32,
      gap = 14
    const side = item ? Math.min(230, c.width * 0.2) : 0
    const W = c.width - (side ? side + 24 : 0)
    let best = { cell: 0, high: 0, rows: [] as number[][] }
    for (let n = 1; n <= domains.length; n++) {
      // Balance the number of columns over n rows and keep the order.
      const total = groups.length
      const rows: number[][] = [[]]
      let used = 0
      domains.forEach((_, i) => {
        const goal = (rows.length * total) / n
        if (rows.length < n && used >= goal - cols[i].length / 2 && rows[rows.length - 1].length)
          rows.push([])
        rows[rows.length - 1].push(i)
        used += cols[i].length
      })
      const cell = Math.min(
        150,
        ...rows.map((r) => (W - gap * (r.length - 1)) / r.reduce((a, i) => a + cols[i].length, 0)),
      )
      const units = rows.reduce((a, r) => a + Math.max(...r.map(deep)), 0)
      const high = Math.min(cell * 0.86, (c.height - rows.length * (headDomain + headGroup + 12)) / units)
      const size = Math.min(cell, high * 1.35)
      if (size > Math.min(best.cell, best.high * 1.35)) best = { cell, high, rows }
    }
    const { cell, rows } = best
    // When the width sets the size, the cells become taller, and the names in them larger.
    const units = rows.reduce((a, r) => a + Math.max(...r.map(deep)), 0)
    const free = (c.height - rows.length * (headDomain + headGroup + 12)) / units
    const high = free > best.high * 1.15 ? Math.min(free, cell * 1.22) : best.high
    const nameSize = Math.max(Math.min(15, high * 0.2, high > cell ? cell * 0.2 : 15), c.smallest)
    // In a very small cell, only the symbol is readable. So it takes the room of the name.
    const named = c.smallest ? high > nameSize * 3.4 && cell > nameSize * 4.5 : nameSize >= 7.6
    const big = named
      ? Math.max(c.smallest, Math.min(36, high * 0.38, cell * 0.3))
      : Math.min(36, high * 0.6, cell * 0.42)
    // The numbers go when they are too small, or when one of them does not fit beside its symbol.
    const digits = Math.min(11.5, high * 0.19)
    const numbered =
      digits >= Math.max(7.5, c.smallest) &&
      c.atlas.leaves.every(
        (l) =>
          c.text.width(sym.get(l.id)!, big, 700) + c.text.width(String(l.index + 1), digits) < cell - 15,
      )
    const tall = rows.map((r) => Math.max(...r.map(deep)) * high + headDomain + headGroup)
    const spare = Math.max(0, (c.height - tall.reduce((a, b) => a + b, 0)) / rows.length)
    // One size for the names of the domains, in which the longest one fits its columns when that is possible.
    const large = Math.max(
      11,
      Math.min(16, ...domains.map((d, i) => (cols[i].length * cell - 3) / c.text.width(d.short, 1, 700))),
    )
    let y0 = 0
    rows.forEach((row, ri) => {
      const base = y0 + tall[ri]
      let x = 0
      for (const di of row) {
        const d = domains[di],
          hue = c.color(d)
        const w = cols[di].length * cell
        const top = base - deep(di) * high - headGroup
        c.add(
          c.cap(
            d,
            { x, y: top - headDomain, width: w, height: base - top + headDomain },
            { 'data-group': 1 },
            c.label(x + 1, top - 5, c.text.cut(d.short, large, w, 700), large, {
              'font-weight': 700,
              fill: c.tone(hue),
            }),
          ),
        )
        cols[di].forEach((group, gi) => {
          const gx = x + gi * cell
          const n = group.leaves.length
          const head = c.text.place(group.short, {
            width: cell - 6,
            height: 30,
            max: Math.max(12.5, c.smallest),
            min: Math.max(9.5, c.smallest),
            lines: 2,
          })
          if (!(group.implicit && cols[di].length === 1))
            c.add(
              c.lines(
                gx + 2,
                base - n * high - 6 - (head.lines.length - 1) * head.leading,
                head.lines,
                head.size,
                head.leading,
                {
                  fill: c.quiet,
                },
              ),
            )
          group.leaves.forEach((l, i) => {
            const cy = base - (n - i) * high
            const on = inside.has(l.id)
            const fill = !item
              ? c.tint(hue, 0.86)
              : on
                ? c.given(hue)
                  ? hue
                  : c.shade(hue, c.theme.dark ? 0 : 0.42)
                : c.tint(hue, 0.88)
            const ink = c.on(fill)
            const name = c.text.place(l.short, {
              width: cell - 11,
              height: high - big * 1.25 - 5,
              max: nameSize,
              min: Math.max(Math.min(nameSize, 8.5), c.smallest),
              lines: high > cell ? 3 : 2,
            })
            c.add(
              c.cap(
                l,
                { x: gx + 1, y: cy + 1, width: cell - 3, height: high - 3 },
                { opacity: item && !on ? 0.82 : null },
                rect(gx + 1, cy + 1, cell - 3, high - 3, {
                  fill,
                  // An own colour does not get deeper in the chosen cells, so these have a strong line.
                  stroke: item && on && c.given(hue) ? c.ink : c.thin(hue),
                  'stroke-width': item && on && c.given(hue) ? 2.6 : 1.2,
                  rx: 1.5,
                }),
                c.label(
                  gx + 6,
                  named ? cy + big * 1.02 + 2 : cy + high / 2 + big * 0.35,
                  sym.get(l.id)!,
                  big,
                  {
                    'font-weight': 700,
                    fill: ink,
                  },
                ),
                numbered &&
                  c.label(gx + cell - 7, cy + 12.5, String(l.index + 1), digits, {
                    'text-anchor': 'end',
                    fill: ink,
                  }),
                named &&
                  c.lines(gx + 6, cy + big * 1.02 + 4 + name.size, name.lines, name.size, name.leading, {
                    fill: ink,
                  }),
              ),
            )
          })
        })
        x += w + gap
      }
      y0 += tall[ri] + spare
    })
    if (item && side) {
      const x = c.width - side
      const pitch = Math.min(74, (c.height - 30) / items.length)
      const line = c.smallest ? 17 : 19
      c.add(c.label(x, 16, set!.label, 16, { 'font-weight': 700 }))
      const shown = items.slice(0, Math.floor((c.height - 30) / Math.max(46, pitch)))
      if (shown.length < items.length)
        c.leftOut(`${shown.length} of the ${items.length} ${lower(set!.label)} are here`)
      shown.forEach((it, i) => {
        const y = 28 + i * Math.max(46, pitch)
        const h = Math.max(46, pitch) - 8
        const on = it === item
        const fill = on ? c.ink : c.theme.surface
        const formula = c.text.place(it.nodes.map((q) => sym.get(q.id)).join(' '), {
          width: side - 24,
          height: h - 26,
          max: Math.max(14, c.smallest),
          min: Math.max(10, c.smallest),
        })
        c.add({
          tag: 'g',
          attrs: { 'data-set': 'product=' + it.id },
          children: [
            rect(x, y, side, h, { rx: 6, fill, stroke: on ? c.ink : c.tint(c.quiet, 0.4) }),
            c.label(x + 12, y + line, c.text.cut(it.name, 15, side - 24, 700), 15, {
              'font-weight': 700,
              fill: c.on(fill),
            }),
            c.lines(x + 12, y + line + 3 + formula.size, formula.lines, formula.size, formula.leading, {
              fill: c.on(fill),
              opacity: 0.85,
            }),
          ],
        })
      })
    }
    const uses = leaves
      .map((l) => ({ l, n: items.filter((i) => i.nodes.includes(l)).length }))
      .sort((a, b) => b.n - a.n)
    if (item) {
      const shared = item.nodes.filter((l) => items.some((i) => i !== item && i.nodes.includes(l)))
      c.find(
        item.name +
          ' uses ' +
          count(item.nodes.length, 'element') +
          levelEnd(c.atlas) +
          '. ' +
          alsoIn(shared.length, item.nodes.length),
        item.nodes,
      )
      const most = uses.filter((u) => u.n === uses[0].n && u.n > 1)
      if (most.length)
        c.find(
          'Most shared: ' +
            list(most.map((u) => u.l.short)) +
            ', in ' +
            (uses[0].n < items.length
              ? uses[0].n + ' of ' + items.length
              : allOf(items.length, '', '').trim()) +
            '.',
          most.map((u) => u.l),
        )
      tellInside(c, item)
      const none = uses.filter((u) => !u.n)
      if (none.length)
        c.find(
          count(none.length, 'element') + (none.length === 1 ? ' is' : ' are') + ' in no item of this set.',
          none.map((u) => u.l),
        )
    } else c.find('The table has ' + shownCount(c.atlas) + ' in ' + count(groups.length, 'column') + '.')
    if (set && !['products', 'journeys', 'programmes'].includes(set.role ?? ''))
      c.question = `Which capabilities belong to each of the ${lower(set.label)}?`
    c.description =
      'A table with one element for ' +
      eachOf(shownCount(c.atlas)) +
      ', in ' +
      count(groups.length, 'column') +
      '.'
  },
})

/** How many elements of an item are in other items too: "Both of them are also in others." */
const alsoIn = (shared: number, all: number) =>
  all === 1
    ? shared
      ? 'It is also in others.'
      : 'It is in no other one.'
    : !shared
      ? (all === 2 ? 'Neither' : 'None') + ' of them is in others.'
      : `${shared < all ? shared : all === 2 ? 'Both' : 'All'} of them ${shared === 1 ? 'is' : 'are'} also in others.`

/** Two products can use the same element here, and different parts of it. */
function tellInside(c: Context, item: Item) {
  const inside = insideOf(c, 'products')
  const items = inside?.data.set('products')!.items ?? []
  const own = items.find((i) => i.id === item.id)
  if (!inside || !own) return
  const shared = own.nodes.filter((l) => items.some((i) => i !== own && i.nodes.includes(l)))
  c.find(
    `${At(inside)}, ${item.name} uses ${count(own.nodes.length, 'capability')}, and ` +
      (shared.length
        ? `${shared.length} ${shared.length === 1 ? 'is' : 'are'} also in others: ${list(shared.map((l) => l.short))}.`
        : 'no other one uses the same.'),
    own.nodes.map(inside.holder),
  )
}
